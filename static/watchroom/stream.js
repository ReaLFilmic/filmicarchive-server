// stream.js — P2P 스웜(분산 릴레이) 파일 스트리밍
//
//   발신자(파일 보유자)가 모든 시청자에게 N배 업로드하는 대신,
//   시청자들끼리 WebRTC 데이터 채널 메시(Swarm)를 맺고 1MB 블록을 서로 릴레이합니다.
//
//   · 블록 소유권 분산: 활성 시청자 목록에서 블록 i 의 1차 담당자(owner = swarm[i % N])만 발신자에게 받고,
//     나머지 시청자는 담당자가 {have} 를 알리는 즉시 이웃 시청자에게 P2P 로 받아 옵니다.
//   · 무중단 폴백: 담당 이웃이 느리거나 연결이 끊기면 즉시 다른 이웃 또는 발신자에게 받아 재생이 끊기지 않습니다.
//   · 결과: 시청자가 늘어나도 발신자 업로드는 약 1배 수준으로 억제되고, 수신자들이 대역폭을 나눠 부담합니다.

import { Emitter } from "/watchroom/players.js";

const BLOCK = 1024 * 1024;           // 요청 단위 (1 MB)
const PIECE = 60 * 1024;             // 데이터 채널 메시지 크기 (60 KB)
const PREFETCH = 6;                  // 미리 받아 둘 블록 수 (시청자 간 분산 릴레이 효율 극대화)
const CACHE_MAX = 96;                // 시청자당 보관할 최근 블록 수 (약 96 MB)
const MAX_SWARM_PEERS = 5;           // 시청자 1명당 최대 이웃 P2P 연결 수
const HIGH_WATER = 4 * 1024 * 1024;  // 송신 버퍼 상한
const OPEN_TIMEOUT = 15000;
const READ_TIMEOUT = 20000;
const PEER_TIMEOUT = 6500;
const OWNER_WAIT_URGENT = 550;       // 현재 재생 블록 대기 상한(ms) — 무끊김 보장
const OWNER_WAIT_PREFETCH = 2200;    // 프리페치 블록 대기 상한(ms) — P2P 릴레이율 극대화

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const closePc = (pc) => { try { pc && pc.close(); } catch (e) { /* 무시 */ } };

export class FileStream extends Emitter {
  constructor(net) {
    super();
    this.net = net;
    this.myUid = null;
    this.src = null;       // 발신자 { v, file, peers: Map(uid → {pc, dc, queue, chain}), uploadedBytes, blocksSent }
    this.view = null;      // 시청자 { v, from, size, token, pc, dc, opening, blocks, inflight, pending, mesh, waiters, nextId, stats }
    this.swarmV = 0;
    this.swarmUids = [];   // 현재 미디어 버전의 스웜 참여 시청자 uid 정렬 목록

    net.on("rtc", (m) => {
      if (m && typeof m.kind === "string" && m.kind.startsWith("s-")) {
        this._onSignal(m).catch((e) => console.warn("stream", e));
      }
    });
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (e) => this._onRead(e));
      if (navigator.serviceWorker.startMessages) navigator.serviceWorker.startMessages();
    }
    this._statTick = 0;
  }

  static supported() {
    return "serviceWorker" in navigator && !!window.RTCPeerConnection && window.isSecureContext;
  }

  setMyUid(uid) {
    this.myUid = uid || null;
  }

  _send(to, kind, v, data) {
    return this.net.act("rtc", { to, kind, v, data }, true);
  }

  _emitStats(force = false) {
    const now = Date.now();
    if (!force && now - this._statTick < 600) return;
    this._statTick = now;
    this.emit("stats", this.stats());
  }

  stats() {
    if (this.src) {
      return {
        role: "seed",
        serving: this.serving,
        swarmCount: this.swarmV === this.src.v ? this.swarmUids.length : this.serving,
        peers: this.serving,
        uploaded: this.src.uploadedBytes,
        fromPeers: 0,
        fromSeeder: 0,
        relayed: 0,
        p2pRatio: 0,
      };
    }
    if (this.view) {
      const w = this.view;
      let openPeers = 0;
      for (const p of w.mesh.values()) { if (p.open && !p.closed) openPeers++; }
      const totalIn = w.stats.fromPeers + w.stats.fromSeeder;
      return {
        role: "view",
        serving: 0,
        swarmCount: this.swarmV === w.v ? this.swarmUids.length : (openPeers + 1),
        peers: openPeers,
        uploaded: w.stats.relayed,
        fromPeers: w.stats.fromPeers,
        fromSeeder: w.stats.fromSeeder,
        relayed: w.stats.relayed,
        p2pRatio: totalIn > 0 ? Math.round((w.stats.fromPeers / totalIn) * 100) : 0,
      };
    }
    return {
      role: "idle", serving: 0, swarmCount: 0, peers: 0,
      uploaded: 0, fromPeers: 0, fromSeeder: 0, relayed: 0, p2pRatio: 0,
    };
  }

  /** 서버(snapshot / swarm 이벤트)가 알려 준 현재 스웜 참여자 목록을 반영합니다. */
  updateSwarm(v, uids) {
    const clean = [...new Set((uids || []).filter(Boolean))].sort();
    this.swarmV = Number(v) || 0;
    this.swarmUids = clean;
    if (this.view && this.view.v === this.swarmV) {
      this._reconcileMesh(this.view);
    }
    this._emitStats(true);
  }

  peerLeft(uid) {
    if (!uid) return;
    this.swarmUids = this.swarmUids.filter((u) => u !== uid);
    if (this.src && this.src.peers.has(uid)) {
      const p = this.src.peers.get(uid);
      this.src.peers.delete(uid);
      closePc(p.pc);
    }
    if (this.view && this.view.mesh.has(uid)) {
      this._dropMeshPeer(this.view, uid, "left");
    }
    this._emitStats(true);
  }

  /* ════════════════ 발신자 (Seeder) ════════════════ */
  serve(v, file) {
    if (this.src && this.src.v === v && this.src.file === file) return;
    this.stopServe();
    this.src = { v, file, peers: new Map(), uploadedBytes: 0, blocksSent: 0 };
    this._emitStats(true);
  }

  stopServe() {
    const s = this.src;
    if (!s) return;
    this.src = null;
    for (const p of s.peers.values()) closePc(p.pc);
    s.peers.clear();
    this._emitStats(true);
  }

  get serving() {
    return this.src ? [...this.src.peers.values()].filter((p) => p.pc.connectionState === "connected").length : 0;
  }

  async _accept(s, uid) {
    const old = s.peers.get(uid);
    if (old) closePc(old.pc);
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
      peer.queue = peer.queue
        .then(() => this._sendBlockFromFile(s, dc, q.id, q.i))
        .catch((err) => console.warn("seed send", err));
    };
    pc.onicecandidate = (e) => { if (e.candidate && this.src === s) this._send(uid, "s-ice", s.v, e.candidate.toJSON()); };
    pc.onconnectionstatechange = () => {
      if ((pc.connectionState === "failed" || pc.connectionState === "closed") && s.peers.get(uid) === peer) {
        s.peers.delete(uid);
        closePc(pc);
      }
      this._emitStats(true);
    };
    await pc.setLocalDescription(await pc.createOffer());
    this._send(uid, "s-offer", s.v, { type: "offer", sdp: pc.localDescription.sdp });
  }

  async _sendBytesChunked(dc, id, u8, isAlive) {
    for (let off = 0; off < u8.byteLength; off += PIECE) {
      while (dc.readyState === "open" && dc.bufferedAmount > HIGH_WATER) {
        await new Promise((r) => {
          const t = setTimeout(r, 800);
          dc.onbufferedamountlow = () => { clearTimeout(t); r(); };
        });
      }
      if (dc.readyState !== "open" || !isAlive()) return false;
      const part = u8.subarray(off, Math.min(off + PIECE, u8.byteLength));
      const msg = new Uint8Array(8 + part.length);
      const head = new DataView(msg.buffer);
      head.setUint32(0, id);
      head.setUint32(4, off);
      msg.set(part, 8);
      dc.send(msg);
    }
    return true;
  }

  async _sendBlockFromFile(s, dc, id, i) {
    const ab = await s.file.slice(i * BLOCK, (i + 1) * BLOCK).arrayBuffer();
    const u8 = new Uint8Array(ab);
    const ok = await this._sendBytesChunked(dc, id, u8, () => this.src === s);
    if (ok && this.src === s) {
      s.uploadedBytes += u8.byteLength;
      s.blocksSent++;
      this._emitStats(false);
    }
  }

  /* ════════════════ 시청자 (Viewer + P2P Swarm Relay) ════════════════ */
  async open(v, from, size, name) {
    this.close();
    if (!FileStream.supported() || !(size > 0)) throw new Error("unsupported");
    const w = {
      v, from, size,
      token: Math.random().toString(36).slice(2),
      pc: null, dc: null, opening: null, chain: Promise.resolve(),
      blocks: new Map(),       // 완료된 블록: blockIdx → Uint8Array (LRU, 최대 CACHE_MAX)
      inflight: new Map(),     // 다운로드 중인 블록: blockIdx → Promise<Uint8Array>
      pending: new Map(),      // 발신자 요청: reqId → { buf, got, t, add, reject }
      mesh: new Map(),         // 이웃 시청자: uid → PeerObj
      waiters: new Map(),      // 블록 도착 대기자: blockIdx → Set<fn>
      nextId: 1,
      stats: { fromPeers: 0, fromSeeder: 0, relayed: 0 },
    };
    this.view = w;
    await this._worker();

    // 스웜에 참여 선언 → 다른 시청자 목록을 즉시 받아 이웃 메시 연결을 병렬로 시작합니다
    this.net.act("swarm", { v, on: true }, true).then((r) => {
      if (this.view === w && r && Array.isArray(r.peers)) {
        this.updateSwarm(v, r.peers);
      }
    }).catch(() => {});

    if (this.swarmV === v && this.swarmUids.length) {
      this._reconcileMesh(w);
    }

    // 발신자 예비 채널도 연결해 두어(첫 블록·폴백 보장) 언제든 끊김 없이 재생 시작
    await this._channel(w);
    if (this.view !== w) throw new Error("cancelled");

    const type = /\.(mp4|m4v|mov)$/i.test(name) ? "video/mp4" : /\.ogv$/i.test(name) ? "video/ogg" : "video/webm";
    this._emitStats(true);
    return `/watch/__p2p__/${w.token}?size=${size}&type=${encodeURIComponent(type)}`;
  }

  close() {
    const w = this.view;
    if (!w) return;
    this.view = null;
    this.net.act("swarm", { v: w.v, on: false }, true).catch(() => {});
    this._dropSeeder(w, "closed");
    for (const uid of [...w.mesh.keys()]) {
      this._send(uid, "s-pbye", w.v);
      this._dropMeshPeer(w, uid, "closed");
    }
    for (const set of w.waiters.values()) {
      for (const fn of set) { try { fn(); } catch (_) {} }
    }
    w.waiters.clear();
    w.inflight.clear();
    w.blocks.clear();
    this._emitStats(true);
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

  _dropSeeder(w, why) {
    const dc = w.dc, pc = w.pc;
    w.dc = null; w.pc = null;
    if (w.opening) w.opening.reject(new Error(why));
    for (const p of w.pending.values()) p.reject(new Error(why));
    w.pending.clear();
    if (dc) dc.onclose = null;
    closePc(pc);
  }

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
    o.t = setTimeout(() => this._dropSeeder(w, "timeout"), OPEN_TIMEOUT);
    const want = () => { if (!w.pc) this._send(w.from, "s-want", w.v); };
    o.again = setInterval(want, 2500);
    want();
    return o.promise;
  }

  /* ── 이웃 시청자 메시(Swarm Mesh) 관리 ── */
  _shouldOfferPeer(uid) {
    return String(this.myUid || "") < String(uid || "");
  }

  _reconcileMesh(w) {
    if (this.view !== w || !this.myUid) return;
    const candidates = this.swarmUids.filter((u) => u && u !== this.myUid && u !== w.from);
    const validSet = new Set(candidates);

    for (const uid of [...w.mesh.keys()]) {
      if (!validSet.has(uid)) this._dropMeshPeer(w, uid, "gone");
    }

    // 내 위치 기준 원형 이웃 우선 선택 (시청자가 많아져도 전체 스웜이 하나의 연결 그래프로 이어짐)
    const allSorted = [...new Set([...candidates, this.myUid])].sort();
    const myIdx = allSorted.indexOf(this.myUid);
    const ordered = [];
    for (let step = 1; step < allSorted.length && ordered.length < MAX_SWARM_PEERS; step++) {
      const nxt = allSorted[(myIdx + step) % allSorted.length];
      if (nxt !== this.myUid && validSet.has(nxt)) ordered.push(nxt);
    }

    for (const uid of ordered) {
      if (w.mesh.size >= MAX_SWARM_PEERS) break;
      if (w.mesh.has(uid)) continue;
      if (this._shouldOfferPeer(uid)) {
        this._connectMeshPeer(w, uid);
      } else {
        this._send(uid, "s-pjoin", w.v);
      }
    }
  }

  async _createMeshPeer(w, uid, initiator) {
    this._dropMeshPeer(w, uid, "reconnect");
    const ice = await this.net.iceServers();
    if (this.view !== w) return null;
    const pc = new RTCPeerConnection({ iceServers: ice });
    const peer = {
      uid, pc, dc: null, open: false, closed: false,
      chain: Promise.resolve(), queue: Promise.resolve(),
      has: new Set(), pending: new Map(), inflight: 0, failCount: 0,
    };
    w.mesh.set(uid, peer);

    const wireDc = (dc) => {
      peer.dc = dc;
      dc.binaryType = "arraybuffer";
      dc.bufferedAmountLowThreshold = HIGH_WATER / 2;
      dc.onopen = () => {
        if (peer.closed || this.view !== w) return;
        peer.open = true;
        // 내가 이미 캐시한 블록 목록을 이웃에게 즉시 공유
        const haveList = [...w.blocks.keys()];
        if (haveList.length) {
          try { dc.send(JSON.stringify({ t: "have", bs: haveList })); } catch (_) {}
        }
        this._emitStats(true);
      };
      dc.onclose = () => {
        if (w.mesh.get(uid) === peer) this._dropMeshPeer(w, uid, "dc-closed");
      };
      dc.onmessage = (ev) => this._onMeshMessage(w, peer, ev.data);
    };

    if (initiator) {
      wireDc(pc.createDataChannel("swarm", { ordered: true }));
    } else {
      pc.ondatachannel = (e) => wireDc(e.channel);
    }

    pc.onicecandidate = (e) => {
      if (e.candidate && !peer.closed && this.view === w) {
        this._send(uid, "s-pice", w.v, e.candidate.toJSON());
      }
    };
    pc.onconnectionstatechange = () => {
      if (peer.closed) return;
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this._dropMeshPeer(w, uid, "pc-" + pc.connectionState);
      }
    };
    return peer;
  }

  async _connectMeshPeer(w, uid) {
    if (this.view !== w || !uid || uid === this.myUid || uid === w.from) return;
    const peer = await this._createMeshPeer(w, uid, true);
    if (!peer || peer.closed) return;
    peer.chain = peer.chain.then(async () => {
      if (peer.closed || this.view !== w) return;
      const off = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(off);
      this._send(uid, "s-poffer", w.v, { type: "offer", sdp: peer.pc.localDescription.sdp });
    }).catch((e) => console.warn("swarm offer", uid, e));
  }

  _dropMeshPeer(w, uid, why) {
    const p = w.mesh.get(uid);
    if (!p) return;
    p.closed = true;
    p.open = false;
    w.mesh.delete(uid);
    for (const req of p.pending.values()) req.reject(new Error(why || "peer-dropped"));
    p.pending.clear();
    if (p.dc) { p.dc.onclose = null; p.dc.onmessage = null; }
    closePc(p.pc);
    this._emitStats(true);
  }

  _onMeshMessage(w, peer, data) {
    if (peer.closed || this.view !== w) return;
    if (typeof data === "string") {
      let msg;
      try { msg = JSON.parse(data); } catch (_) { return; }
      if (msg.t === "have") {
        if (Array.isArray(msg.bs)) {
          for (const b of msg.bs) {
            if (Number.isInteger(b)) { peer.has.add(b); this._wakeWaiters(w, b); }
          }
        } else if (Number.isInteger(msg.b)) {
          peer.has.add(msg.b);
          this._wakeWaiters(w, msg.b);
        }
        return;
      }
      if (msg.t === "drop" && Number.isInteger(msg.b)) {
        peer.has.delete(msg.b);
        return;
      }
      if (msg.t === "miss") {
        const req = peer.pending.get(msg.id);
        if (req) { peer.pending.delete(msg.id); req.reject(new Error("peer-miss")); }
        return;
      }
      if (msg.t === "req" && Number.isInteger(msg.i)) {
        const cached = w.blocks.get(msg.i);
        if (!cached) {
          try { peer.dc && peer.dc.readyState === "open" && peer.dc.send(JSON.stringify({ t: "miss", id: msg.id })); } catch (_) {}
          return;
        }
        // 이웃 시청자에게 내 캐시 블록 릴레이 전송!
        peer.queue = peer.queue.then(async () => {
          if (peer.closed || this.view !== w || !peer.dc || peer.dc.readyState !== "open") return;
          const ok = await this._sendBytesChunked(peer.dc, msg.id, cached, () => !peer.closed && this.view === w);
          if (ok && this.view === w) {
            w.stats.relayed += cached.byteLength;
            this._emitStats(false);
          }
        }).catch(() => {});
      }
      return;
    }

    // Binary payload: [reqId: u32][offset: u32][chunk bytes]
    if (data instanceof ArrayBuffer && data.byteLength >= 8) {
      const head = new DataView(data);
      const req = peer.pending.get(head.getUint32(0));
      if (req) req.add(head.getUint32(4), new Uint8Array(data, 8));
    }
  }

  _gossipHave(w, i) {
    const payload = JSON.stringify({ t: "have", b: i });
    for (const p of w.mesh.values()) {
      if (p.open && !p.closed && p.dc && p.dc.readyState === "open") {
        try { p.dc.send(payload); } catch (_) {}
      }
    }
  }

  _gossipDrop(w, i) {
    const payload = JSON.stringify({ t: "drop", b: i });
    for (const p of w.mesh.values()) {
      if (p.open && !p.closed && p.dc && p.dc.readyState === "open") {
        try { p.dc.send(payload); } catch (_) {}
      }
    }
  }

  _storeBlock(w, i, buf) {
    w.blocks.delete(i);
    w.blocks.set(i, buf);
    while (w.blocks.size > CACHE_MAX) {
      const oldest = w.blocks.keys().next().value;
      w.blocks.delete(oldest);
      this._gossipDrop(w, oldest);
    }
    this._gossipHave(w, i);
  }

  _wakeWaiters(w, i) {
    const set = w.waiters.get(i);
    if (!set) return;
    w.waiters.delete(i);
    for (const fn of set) { try { fn(); } catch (_) {} }
  }

  _waitForPeerHave(w, i, ms) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(t);
        const set = w.waiters.get(i);
        if (set) { set.delete(finish); if (!set.size) w.waiters.delete(i); }
        resolve();
      };
      const t = setTimeout(finish, ms);
      let set = w.waiters.get(i);
      if (!set) { set = new Set(); w.waiters.set(i, set); }
      set.add(finish);
    });
  }

  _pickPeerWith(w, i, exclude) {
    let best = null;
    for (const p of w.mesh.values()) {
      if (!p.open || p.closed || !p.dc || p.dc.readyState !== "open") continue;
      if (exclude && exclude.has(p.uid)) continue;
      if (!p.has.has(i)) continue;
      if (!best || p.inflight < best.inflight || (p.inflight === best.inflight && p.failCount < best.failCount)) {
        best = p;
      }
    }
    return best;
  }

  /** 블록 i 의 1차 발신자-다운로드 담당자(owner)를 결정론적으로 배정 (동시 요청 폭주 방지) */
  _designatedOwner(w, i) {
    if (!this.myUid) return this.myUid;
    const active = [this.myUid];
    for (const p of w.mesh.values()) {
      if (p.open && !p.closed && p.dc && p.dc.readyState === "open") active.push(p.uid);
    }
    if (active.length <= 1) return this.myUid;
    active.sort();
    return active[i % active.length];
  }

  _fetchFromPeer(w, peer, i) {
    const id = w.nextId++;
    const len = Math.min(BLOCK, w.size - i * BLOCK);
    peer.inflight++;
    return new Promise((resolve, reject) => {
      const req = { buf: new Uint8Array(len), got: 0, t: null };
      const cleanup = () => { clearTimeout(req.t); peer.pending.delete(id); peer.inflight = Math.max(0, peer.inflight - 1); };
      const arm = () => {
        clearTimeout(req.t);
        req.t = setTimeout(() => {
          if (peer.pending.has(id)) {
            peer.failCount++;
            cleanup();
            reject(new Error("peer-timeout"));
          }
        }, PEER_TIMEOUT);
      };
      req.add = (off, part) => {
        req.buf.set(part, off);
        req.got += part.length;
        if (req.got < len) { arm(); return; }
        cleanup();
        resolve(req.buf);
      };
      req.reject = (e) => { cleanup(); reject(e); };
      peer.pending.set(id, req);
      arm();
      try {
        peer.dc.send(JSON.stringify({ t: "req", id, i }));
      } catch (e) {
        cleanup();
        reject(e);
      }
    });
  }

  async _fetchFromSeeder(w, i) {
    const dc = await this._channel(w);
    const id = w.nextId++;
    const len = Math.min(BLOCK, w.size - i * BLOCK);
    return new Promise((resolve, reject) => {
      const p = { buf: new Uint8Array(len), got: 0, t: null };
      const arm = () => {
        clearTimeout(p.t);
        p.t = setTimeout(() => { if (w.pending.has(id)) this._dropSeeder(w, "stalled"); }, READ_TIMEOUT);
      };
      p.add = (off, part) => {
        p.buf.set(part, off);
        p.got += part.length;
        if (p.got < len) { arm(); return; }
        clearTimeout(p.t);
        w.pending.delete(id);
        resolve(p.buf);
      };
      p.reject = (e) => { clearTimeout(p.t); reject(e); };
      w.pending.set(id, p);
      arm();
      try { dc.send(JSON.stringify({ id, i })); } catch (e) { w.pending.delete(id); p.reject(e); }
    });
  }

  _block(w, i, urgent = false) {
    const hit = w.blocks.get(i);
    if (hit) {
      w.blocks.delete(i);
      w.blocks.set(i, hit);  // LRU 갱신
      return Promise.resolve(hit);
    }
    let p = w.inflight.get(i);
    if (p) return p;

    p = this._fetch(w, i, urgent)
      .then((buf) => {
        if (this.view === w) this._storeBlock(w, i, buf);
        return buf;
      })
      .finally(() => {
        if (w.inflight.get(i) === p) w.inflight.delete(i);
      });
    w.inflight.set(i, p);
    return p;
  }

  async _fetch(w, i, urgent) {
    const tried = new Set();

    // 1) 이미 블록 i 를 들고 있는 이웃 시청자가 있으면 발신자 대신 이웃에게서 P2P 수신!
    for (let attempt = 0; attempt < 2; attempt++) {
      let peer = this._pickPeerWith(w, i, tried);
      while (peer) {
        tried.add(peer.uid);
        try {
          const buf = await this._fetchFromPeer(w, peer, i);
          if (this.view === w) {
            w.stats.fromPeers += buf.byteLength;
            this._emitStats(false);
          }
          return buf;
        } catch (_) {
          peer.has.delete(i);
          if (this.view !== w) throw new Error("closed");
          peer = this._pickPeerWith(w, i, tried);
        }
      }

      // 2) 아직 아무 이웃도 없다면: 블록 i 의 1차 담당자(owner)가 다른 연결된 이웃이면 잠깐 기다렸다가 P2P 수신!
      if (attempt === 0) {
        const owner = this._designatedOwner(w, i);
        if (owner && owner !== this.myUid && !tried.has(owner)) {
          await this._waitForPeerHave(w, i, urgent ? OWNER_WAIT_URGENT : OWNER_WAIT_PREFETCH);
          if (this.view !== w) throw new Error("closed");
          continue; // 깨어난 뒤 이웃이 가졌는지 다시 확인
        }
      }
      break;
    }

    // 3) 내가 담당자이거나, 담당 이웃이 응답하지 않으면 발신자에게 직접 받아 온 뒤 이웃들에게 공유!
    const buf = await this._fetchFromSeeder(w, i);
    if (this.view === w) {
      w.stats.fromSeeder += buf.byteLength;
      this._emitStats(false);
    }
    return buf;
  }

  async _read(w, start, end) {
    const i = Math.floor(start / BLOCK);
    for (let tries = 0; ; tries++) {
      if (this.view !== w) throw new Error("closed");
      try {
        const want = this._block(w, i, true);
        const last = Math.floor((w.size - 1) / BLOCK);
        for (let k = 1; k <= PREFETCH && i + k <= last; k++) {
          this._block(w, i + k, false).catch(() => {});
        }
        const block = await want;
        const a = start - i * BLOCK;
        return block.slice(a, Math.min(block.length, end - i * BLOCK + 1)).buffer;
      } catch (e) {
        if (tries >= 2) throw e;
        await sleep(900 * (tries + 1));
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

  /* ════════════════ 연결 신호 (Seeder + Swarm Mesh) ════════════════ */
  async _onSignal(m) {
    const s = this.src, w = this.view;

    // 1) Seeder 측 시그널링
    if (m.kind === "s-want") {
      if (s && s.v === m.v) await this._accept(s, m.from);
      return;
    }
    if (s && s.v === m.v && s.peers.has(m.from)) {
      const peer = s.peers.get(m.from);
      if (m.kind === "s-answer") peer.chain = peer.chain.then(() => peer.pc.setRemoteDescription(m.data));
      else if (m.kind === "s-ice") peer.chain = peer.chain.then(() => peer.pc.addIceCandidate(m.data)).catch(() => {});
      return;
    }

    if (!w || w.v !== m.v) return;

    // 2) Viewer ↔ Seeder 시그널링
    if (m.from === w.from) {
      if (m.kind === "s-offer") {
        closePc(w.pc);
        const pc = new RTCPeerConnection({ iceServers: [] });
        w.pc = pc;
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
            dc.onclose = () => { if (w.pc === pc) this._dropSeeder(w, "disconnected"); };
          };
          pc.onicecandidate = (e) => { if (e.candidate && w.pc === pc) this._send(w.from, "s-ice", w.v, e.candidate.toJSON()); };
          pc.onconnectionstatechange = () => { if (w.pc === pc && pc.connectionState === "failed") this._dropSeeder(w, "failed"); };
          await pc.setRemoteDescription(m.data);
          await pc.setLocalDescription(await pc.createAnswer());
          this._send(w.from, "s-answer", w.v, { type: "answer", sdp: pc.localDescription.sdp });
        })().catch((e) => console.warn("stream offer", e));
      } else if (m.kind === "s-ice" && w.pc) {
        const pc = w.pc;
        w.chain = w.chain.then(() => pc.addIceCandidate(m.data)).catch(() => {});
      }
      return;
    }

    // 3) Viewer ↔ Viewer 스웜 메시 시그널링
    const uid = m.from;
    if (!uid || uid === this.myUid) return;

    if (m.kind === "s-pbye") {
      this._dropMeshPeer(w, uid, "bye");
      return;
    }
    if (m.kind === "s-pjoin") {
      if (this._shouldOfferPeer(uid) && !w.mesh.has(uid) && w.mesh.size < MAX_SWARM_PEERS) {
        await this._connectMeshPeer(w, uid);
      }
      return;
    }
    if (m.kind === "s-poffer") {
      const peer = await this._createMeshPeer(w, uid, false);
      if (!peer || peer.closed) return;
      peer.chain = peer.chain.then(async () => {
        if (peer.closed || this.view !== w) return;
        await peer.pc.setRemoteDescription(m.data);
        const ans = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(ans);
        this._send(uid, "s-panswer", w.v, { type: "answer", sdp: peer.pc.localDescription.sdp });
      }).catch((e) => console.warn("swarm answer", uid, e));
      return;
    }
    const mp = w.mesh.get(uid);
    if (!mp || mp.closed) return;
    if (m.kind === "s-panswer") {
      mp.chain = mp.chain.then(() => {
        if (!mp.closed && mp.pc.signalingState === "have-local-offer") {
          return mp.pc.setRemoteDescription(m.data);
        }
      }).catch((e) => console.warn("swarm setAnswer", uid, e));
    } else if (m.kind === "s-pice" && m.data) {
      mp.chain = mp.chain.then(() => {
        if (!mp.closed) return mp.pc.addIceCandidate(m.data);
      }).catch(() => {});
    }
  }
}
