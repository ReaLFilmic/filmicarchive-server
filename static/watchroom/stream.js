// stream.js — 파일 영상 "조각 스트리밍"
//
//   파일은 서버에 올리지 않습니다. 보는 사람의 <video> 가 필요한 부분만 요청하면, 파일을 연 사람의 브라우저가
//   그 조각을 WebRTC 데이터 채널로 보내 줍니다. 화면을 캡처하는 것이 아니라 원본 파일을 그대로 읽으므로
//   보내는 쪽이 일시정지 중이거나 탭이 가려져 있어도 받을 수 있고, 화질이 떨어지지 않습니다.
//
//   <video src="/watch/__p2p__/…">  →  watch-sw.js  →  (이 파일)  →  데이터 채널  →  File.slice()
//
//   연결 신호는 /act {type:"rtc"} 를 live.js 와 함께 쓰고, 종류 이름 앞에 s- 를 붙여 구분합니다.

const BLOCK = 1024 * 1024;           // 요청 단위
const PIECE = 60 * 1024;             // 데이터 채널 메시지 하나의 크기
const PREFETCH = 4;                  // 미리 받아 둘 블록 수
const CACHE_MAX = 48;                // 들고 있을 블록 수 (약 48MB)
const HIGH_WATER = 4 * 1024 * 1024;  // 보내는 쪽 대기열 상한
const OPEN_TIMEOUT = 15000;
const READ_TIMEOUT = 20000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const close = (pc) => { try { pc && pc.close(); } catch (e) { /* 무시 */ } };

export class FileStream {
  constructor(net) {
    this.net = net;
    this.src = null;     // 보내는 쪽 { v, file, peers: Map(uid → {pc, queue, chain}) }
    this.view = null;    // 보는 쪽  { v, from, size, token, pc, dc, opening, cache, pending, nextId }
    net.on("rtc", (m) => {
      if (m && typeof m.kind === "string" && m.kind.startsWith("s-")) this._onSignal(m).catch((e) => console.warn("stream", e));
    });
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (e) => this._onRead(e));
      if (navigator.serviceWorker.startMessages) navigator.serviceWorker.startMessages();
    }
  }

  static supported() { return "serviceWorker" in navigator && !!window.RTCPeerConnection && window.isSecureContext; }

  _send(to, kind, v, data) { return this.net.act("rtc", { to, kind, v, data }, true); }

  /* ════════ 보내는 쪽 ════════ */
  serve(v, file) {
    if (this.src && this.src.v === v && this.src.file === file) return;
    this.stopServe();
    this.src = { v, file, peers: new Map() };
  }

  stopServe() {
    const s = this.src;
    if (!s) return;
    this.src = null;
    for (const p of s.peers.values()) close(p.pc);
  }

  get serving() { return this.src ? [...this.src.peers.values()].filter((p) => p.pc.connectionState === "connected").length : 0; }

  async _accept(s, uid) {
    const old = s.peers.get(uid);
    if (old) close(old.pc);
    const ice = await this.net.iceServers();
    if (this.src !== s) return;
    const pc = new RTCPeerConnection({ iceServers: ice });
    const peer = { pc, chain: Promise.resolve(), queue: Promise.resolve() };
    s.peers.set(uid, peer);
    const dc = pc.createDataChannel("file", { ordered: true });
    dc.binaryType = "arraybuffer";
    dc.bufferedAmountLowThreshold = HIGH_WATER / 2;
    dc.onmessage = (e) => {
      let q;
      try { q = JSON.parse(e.data); } catch (err) { return; }
      if (!Number.isInteger(q.i) || q.i < 0 || q.i * BLOCK >= s.file.size) return;
      peer.queue = peer.queue.then(() => this._sendBlock(s, dc, q.id, q.i)).catch((err) => console.warn("send", err));
    };
    pc.onicecandidate = (e) => { if (e.candidate && this.src === s) this._send(uid, "s-ice", s.v, e.candidate.toJSON()); };
    pc.onconnectionstatechange = () => {
      if ((pc.connectionState === "failed" || pc.connectionState === "closed") && s.peers.get(uid) === peer) {
        s.peers.delete(uid);
        close(pc);
      }
    };
    await pc.setLocalDescription(await pc.createOffer());
    this._send(uid, "s-offer", s.v, { type: "offer", sdp: pc.localDescription.sdp });
  }

  // 메시지 = [요청번호 4바이트][블록 안 위치 4바이트][내용]
  async _sendBlock(s, dc, id, i) {
    const buf = await s.file.slice(i * BLOCK, (i + 1) * BLOCK).arrayBuffer();
    for (let off = 0; off < buf.byteLength; off += PIECE) {
      while (dc.readyState === "open" && dc.bufferedAmount > HIGH_WATER) {
        await new Promise((r) => { const t = setTimeout(r, 1000); dc.onbufferedamountlow = () => { clearTimeout(t); r(); }; });
      }
      if (dc.readyState !== "open" || this.src !== s) return;
      const part = new Uint8Array(buf, off, Math.min(PIECE, buf.byteLength - off));
      const msg = new Uint8Array(8 + part.length);
      const head = new DataView(msg.buffer);
      head.setUint32(0, id); head.setUint32(4, off);
      msg.set(part, 8);
      dc.send(msg);
    }
  }

  /* ════════ 보는 쪽 ════════ */
  /** 연결하고 <video> 에 넣을 주소를 돌려줍니다. 안 되면 예외. */
  async open(v, from, size, name) {
    this.close();
    if (!FileStream.supported() || !(size > 0)) throw new Error("unsupported");
    const w = { v, from, size, token: Math.random().toString(36).slice(2), pc: null, dc: null,
                opening: null, cache: new Map(), pending: new Map(), nextId: 1 };
    this.view = w;
    await this._worker();
    await this._channel(w);
    if (this.view !== w) throw new Error("cancelled");
    const type = /\.(mp4|m4v|mov)$/i.test(name) ? "video/mp4" : /\.ogv$/i.test(name) ? "video/ogg" : "video/webm";
    return `/watch/__p2p__/${w.token}?size=${size}&type=${encodeURIComponent(type)}`;
  }

  close() {
    const w = this.view;
    if (!w) return;
    this.view = null;
    this._drop(w, "closed");
    w.cache.clear();
  }

  async _worker() {
    const sw = navigator.serviceWorker;
    await sw.register("/watch-sw.js", { scope: "/watch/" });
    if (sw.controller) return;
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("no-controller")), 6000);
      sw.addEventListener("controllerchange", () => { clearTimeout(t); resolve(); }, { once: true });
    });
  }

  _drop(w, why) {
    const dc = w.dc, pc = w.pc;
    w.dc = null; w.pc = null;
    if (w.opening) w.opening.reject(new Error(why));
    for (const p of w.pending.values()) p.reject(new Error(why));
    w.pending.clear();
    if (dc) dc.onclose = null;
    close(pc);
  }

  /* 열린 데이터 채널을 돌려줍니다. 끊겨 있으면 새로 연결합니다. */
  _channel(w) {
    if (w.dc && w.dc.readyState === "open") return Promise.resolve(w.dc);
    if (w.opening) return w.opening.promise;
    const o = {};
    o.promise = new Promise((res, rej) => {
      const done = () => { clearTimeout(o.t); clearInterval(o.again); if (w.opening === o) w.opening = null; };
      o.resolve = (dc) => { done(); res(dc); };
      o.reject = (e) => { done(); rej(e); };
    });
    w.opening = o;
    o.t = setTimeout(() => this._drop(w, "timeout"), OPEN_TIMEOUT);
    // 보내는 쪽이 아직 영상을 준비 중일 수 있어, 답(offer)이 올 때까지 가끔 다시 부탁합니다
    const want = () => { if (!w.pc) this._send(w.from, "s-want", w.v); };
    o.again = setInterval(want, 2500);
    want();
    return o.promise;
  }

  _block(w, i) {
    let p = w.cache.get(i);
    if (p) { w.cache.delete(i); w.cache.set(i, p); return p; }       // 최근에 쓴 것을 뒤로
    p = this._fetch(w, i);
    w.cache.set(i, p);
    p.catch(() => { if (w.cache.get(i) === p) w.cache.delete(i); });
    while (w.cache.size > CACHE_MAX) w.cache.delete(w.cache.keys().next().value);
    return p;
  }

  async _fetch(w, i) {
    const dc = await this._channel(w);
    const id = w.nextId++;
    const len = Math.min(BLOCK, w.size - i * BLOCK);
    return new Promise((resolve, reject) => {
      const p = { buf: new Uint8Array(len), got: 0, t: null };
      const arm = () => { clearTimeout(p.t); p.t = setTimeout(() => { if (w.pending.has(id)) this._drop(w, "stalled"); }, READ_TIMEOUT); };
      p.add = (off, part) => {
        p.buf.set(part, off); p.got += part.length;
        if (p.got < len) { arm(); return; }
        clearTimeout(p.t); w.pending.delete(id); resolve(p.buf);
      };
      p.reject = (e) => { clearTimeout(p.t); reject(e); };
      w.pending.set(id, p);
      arm();
      try { dc.send(JSON.stringify({ id, i })); } catch (e) { w.pending.delete(id); p.reject(e); }
    });
  }

  async _read(w, start, end) {
    const i = Math.floor(start / BLOCK);
    for (let tries = 0; ; tries++) {
      if (this.view !== w) throw new Error("closed");
      try {
        const want = this._block(w, i);
        const last = Math.floor((w.size - 1) / BLOCK);
        for (let k = 1; k <= PREFETCH && i + k <= last; k++) this._block(w, i + k).catch(() => { });
        const block = await want;
        const a = start - i * BLOCK;
        return block.slice(a, Math.min(block.length, end - i * BLOCK + 1)).buffer;
      } catch (e) {
        if (tries >= 2) throw e;
        await sleep(1000 * (tries + 1));
      }
    }
  }

  async _onRead(e) {
    const d = e.data, port = e.ports && e.ports[0];
    if (!d || d.type !== "p2p-read" || !port) return;
    const w = this.view;
    try {
      if (!w || w.token !== d.token) throw new Error("stale");
      const buf = await this._read(w, d.start, d.end);
      port.postMessage({ buf }, [buf]);
    } catch (err) {
      port.postMessage({ error: String(err && err.message) });
    }
  }

  /* ════════ 연결 신호 ════════ */
  async _onSignal(m) {
    const s = this.src, w = this.view;
    if (m.kind === "s-want") {
      if (s && s.v === m.v) await this._accept(s, m.from);
      return;
    }
    if (s && s.v === m.v && s.peers.has(m.from)) {          // 보내는 쪽
      const peer = s.peers.get(m.from);
      if (m.kind === "s-answer") peer.chain = peer.chain.then(() => peer.pc.setRemoteDescription(m.data));
      else if (m.kind === "s-ice") peer.chain = peer.chain.then(() => peer.pc.addIceCandidate(m.data)).catch(() => { });
      return;
    }
    if (!w || w.from !== m.from || w.v !== m.v) return;     // 보는 쪽
    if (m.kind === "s-offer") {
      close(w.pc);
      const pc = new RTCPeerConnection({ iceServers: [] });
      w.pc = pc;
      // 이어지는 ice 후보가 앞지르지 않게, 기다림이 생기기 전에 줄을 먼저 만듭니다
      w.chain = (async () => {
        pc.setConfiguration({ iceServers: await this.net.iceServers() });
        pc.ondatachannel = (e) => {
          const dc = e.channel;
          dc.binaryType = "arraybuffer";
          dc.onmessage = (ev) => {
            const head = new DataView(ev.data);
            const p = w.pending.get(head.getUint32(0));
            if (p) p.add(head.getUint32(4), new Uint8Array(ev.data, 8));
          };
          dc.onopen = () => { if (w.pc !== pc) return; w.dc = dc; if (w.opening) w.opening.resolve(dc); };
          dc.onclose = () => { if (w.pc === pc) this._drop(w, "disconnected"); };
        };
        pc.onicecandidate = (e) => { if (e.candidate && w.pc === pc) this._send(w.from, "s-ice", w.v, e.candidate.toJSON()); };
        pc.onconnectionstatechange = () => { if (w.pc === pc && pc.connectionState === "failed") this._drop(w, "failed"); };
        await pc.setRemoteDescription(m.data);
        await pc.setLocalDescription(await pc.createAnswer());
        this._send(w.from, "s-answer", w.v, { type: "answer", sdp: pc.localDescription.sdp });
      })().catch((e) => console.warn("stream offer", e));
    } else if (m.kind === "s-ice" && w.pc) {
      const pc = w.pc;
      w.chain = w.chain.then(() => pc.addIceCandidate(m.data)).catch(() => { });
    }
  }
}
