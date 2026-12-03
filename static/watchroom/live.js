// live.js — 파일 영상 "실시간 보내기"
//
//   mp4 · mkv 같은 내 컴퓨터 파일은 서버에 올리지 않습니다. 대신 파일을 연 사람(보내는 쪽)의 브라우저가
//   재생 중인 화면과 소리를 WebRTC 로 방 사람들에게 바로 보내 줍니다. 그래서 보는 사람은 파일이 없어도
//   방에 들어오기만 하면 같은 장면을 봅니다.
//
//   · 보내는 쪽 : <video>.captureStream() 으로 화면+소리를 잡아 사람마다 RTCPeerConnection 을 하나씩 엽니다.
//   · 보는 쪽   : 받은 MediaStream 을 <video id="live"> 에 틀기만 합니다. 재생·일시정지·이동은 보내는 쪽이 하므로
//                 보는 쪽은 따로 맞출 게 없습니다(LivePlayer 는 SyncEngine 에게 "늘 맞아 있음" 이라고 답합니다).
//   · 연결 신호(offer/answer/ice)는 서버의 /act {type:"rtc"} 가 상대에게 전달만 합니다.

import { Emitter } from "/watchroom/players.js";

const LAG = 0.35;                    // 실시간 전송이 보내는 쪽보다 늦게 보이는 정도(초). 자막 맞출 때 씁니다.
const CONNECT_TIMEOUT = 15000;
const MAX_TRIES = 5;

export const LIVE_QUALITY_PRESETS = {
  max:  { label: "1080p 최고 (12M)", bps: 12_000_000, scale: 1.0,  fps: 60, deg: "maintain-resolution" },
  high: { label: "1080p 고화질 (6M)", bps: 6_000_000,  scale: 1.0,  fps: 30, deg: "maintain-resolution" },
  mid:  { label: "720p 보통 (2.5M)",  bps: 2_500_000,  scale: 1.5,  fps: 30, deg: "balanced" },
  low:  { label: "480p 절약 (1M)",    bps: 1_000_000,  scale: 2.25, fps: 24, deg: "maintain-framerate" },
};

/* ── 보는 쪽 플레이어 ── */
export class LivePlayer extends Emitter {
  /** @param clock () => ({ pos, playing })  방 기준 지금 재생 위치 */
  constructor(video, clock) {
    super();
    this.kind = "live";
    this.v = video;
    this.clock = clock;
    this.ready = false;
    this.dur = 0;
    this.stream = null;
    this._vol = 1;
    this._muted = false;
    video.addEventListener("loadedmetadata", () => {
      if (this.stream && !this.ready) { this.ready = true; this.emit("ready"); }
    });
  }

  setDuration(d) { this.dur = d > 0 ? d : 0; }

  setStream(stream) {
    if (this.stream === stream) return;
    this.stream = stream;
    this.ready = false;
    this.v.srcObject = stream;
    this.v.volume = this._vol;
    this.v.muted = this._muted;
    this.play();
  }

  unload() {
    this.ready = false;
    this.stream = null;
    try { this.v.pause(); } catch (e) { /* 무시 */ }
    this.v.srcObject = null;
  }

  time() { const c = this.clock(); return Math.max(0, c.playing ? c.pos - LAG : c.pos); }
  duration() { return this.dur; }
  playing() { return !!this.stream && !this.v.paused; }
  buffering() { return false; }
  seeking() { return false; }
  async play() {
    if (!this.stream) return false;
    try { await this.v.play(); return true; } catch (e) {
      if (e && e.name === "NotAllowedError") this.emit("blocked");
      return false;
    }
  }
  pause() { /* 멈춤·이동은 보내는 쪽이 합니다. 받는 화면은 계속 틀어 둡니다 */ }
  seek() { }
  setRate() { }
  setVolume(x) { this._vol = Math.max(0, Math.min(1, x)); this.v.volume = this._vol; }
  setMuted(b) { this._muted = !!b; this.v.muted = this._muted; }
  get supportsNudge() { return false; }
}

/* ── SDP 손보기 ──
   상대가 보낸 answer 에 "스테레오로 받고 싶어요" 를 적어 두면 보내는 쪽이 소리를 스테레오로 보냅니다.
   (기본값은 모노라서 영화 소리가 답답해집니다) 상대가 보낸 설명만 고치므로 브라우저 제약에 걸리지 않습니다. */
function stereoOpus(sdp) {
  const m = sdp.match(/a=rtpmap:(\d+) opus\/48000\/2/i);
  if (!m) return sdp;
  const pt = m[1];
  const re = new RegExp("a=fmtp:" + pt + " ([^\\r\\n]*)");
  const add = ["stereo=1", "sprop-stereo=1", "maxaveragebitrate=256000"];
  if (re.test(sdp)) {
    return sdp.replace(re, (_, p) => {
      const parts = p.split(";").map((x) => x.trim()).filter((x) => x && !/^(stereo|sprop-stereo|maxaveragebitrate)=/.test(x));
      return "a=fmtp:" + pt + " " + parts.concat(add).join(";");
    });
  }
  return sdp.replace(m[0], m[0] + "\r\na=fmtp:" + pt + " " + add.join(";"));
}

/* ── 연결 관리 ── */
export class LiveShare extends Emitter {
  constructor(net) {
    super();
    this.net = net;
    this.src = null;      // 내가 보내는 쪽일 때 { v, video, stream, pcs: Map(uid → pc), pending: Set(uid) }
    this.view = null;     // 내가 보는 쪽일 때   { v, from, pc, chain, tries, timer }
    this.monitor = null;  // Firefox 에서 내 스피커로 소리를 다시 내 주는 <audio>
    this._monVol = 1;
    this.sourceQuality = "high";
    this.viewQuality = "high";
    net.on("rtc", (m) => { try { this._onSignal(m); } catch (e) { console.error("rtc", e); } });
  }

  static canSend(video) { return !!(video && (video.captureStream || video.mozCaptureStream)); }

  _send(to, kind, v, data) {
    return this.net.act("rtc", { to, kind, v, data }, true);
  }

  /* ════════ 보내는 쪽 ════════ */
  get sending() { return this.src ? [...this.src.pcs.values()].filter((pc) => pc.connectionState === "connected").length : 0; }

  startSource(v, video) {
    if (this.src && this.src.v === v && this.src.video === video) return;
    this.stopSource();
    const s = { v, video, stream: null, pcs: new Map(), peerQual: new Map(), pending: new Set(), unsupported: false, t: null, off: [] };
    this.src = s;

    const flush = () => {
      clearTimeout(s.t);
      // 소리 트랙이 영상 트랙보다 조금 늦게 생기는 일이 있어 잠깐 모았다가 한 번에 보냅니다
      s.t = setTimeout(() => {
        if (this.src !== s || !s.stream || !s.stream.getTracks().length) return;
        for (const uid of s.pending) this._offer(s, uid);
        s.pending.clear();
      }, 300);
    };

    const grab = () => {
      if (this.src !== s || s.stream || video.readyState < 1) return;
      const fn = video.captureStream || video.mozCaptureStream;
      let st = null;
      try { st = fn ? fn.call(video) : null; } catch (e) { st = null; }
      if (!st) {
        s.unsupported = true;
        for (const uid of s.pending) this._send(uid, "nosrc", v, { reason: "unsupported" });
        s.pending.clear();
        this.emit("unsupported");
        return;
      }
      s.stream = st;
      if (!video.captureStream && video.mozCaptureStream) this._monitor(st);   // Firefox 는 잡아간 소리를 내 스피커에서 빼 버립니다
      // 트랙이 나중에 생기거나 바뀌면(다른 파일을 다시 연 경우 등) 이미 연결된 사람에게도 새로 보냅니다
      st.addEventListener("addtrack", () => {
        if (this.src !== s) return;
        for (const uid of s.pcs.keys()) s.pending.add(uid);
        if (!video.captureStream && video.mozCaptureStream) this._monitor(st);
        flush();
      });
      flush();
    };
    s.grab = grab;
    for (const ev of ["loadeddata", "playing", "canplay"]) {
      video.addEventListener(ev, grab);
      s.off.push(() => video.removeEventListener(ev, grab));
    }
    grab();
    this.emit("count", 0);
  }

  stopSource() {
    const s = this.src;
    if (!s) return;
    this.src = null;
    clearTimeout(s.t);
    s.off.forEach((f) => f());
    for (const [uid, pc] of s.pcs) { try { pc.close(); } catch (e) { /* 무시 */ } this._send(uid, "bye", s.v); }
    s.pcs.clear();
    if (this.monitor) { try { this.monitor.pause(); } catch (e) { /* 무시 */ } this.monitor.srcObject = null; this.monitor = null; }
    this.emit("count", 0);
  }

  _monitor(st) {
    const tracks = st.getAudioTracks();
    if (!tracks.length) return;
    if (!this.monitor) this.monitor = new Audio();
    this.monitor.srcObject = new MediaStream(tracks);
    this.monitor.volume = this._monVol;
    this.monitor.play().catch(() => { /* 무시 */ });
  }

  setMonitorVolume(x) { this._monVol = Math.max(0, Math.min(1, x)); if (this.monitor) this.monitor.volume = this._monVol; }

  async _applyPeerParams(pc, qKey) {
    const preset = LIVE_QUALITY_PRESETS[qKey] || LIVE_QUALITY_PRESETS.high;
    for (const sender of pc.getSenders()) {
      if (!sender.track || sender.track.kind !== "video") continue;
      try {
        const p = sender.getParameters();
        if (!p.encodings || !p.encodings.length) p.encodings = [{}];
        p.encodings[0].maxBitrate = preset.bps;
        p.encodings[0].scaleResolutionDownBy = preset.scale;
        p.encodings[0].maxFramerate = preset.fps;
        p.degradationPreference = preset.deg;
        await sender.setParameters(p);
      } catch (e) { /* 일부 브라우저는 일부 인코딩 파라미터를 지원하지 않습니다 */ }
    }
  }

  /** 보내는 쪽: 기본 송출 화질을 실시간 변경 (개별 요청 없는 참여자 전원에게 즉시 적용) */
  setSourceQuality(qKey) {
    if (!LIVE_QUALITY_PRESETS[qKey]) return;
    this.sourceQuality = qKey;
    const s = this.src;
    if (!s) return;
    for (const [uid, pc] of s.pcs) {
      if (!s.peerQual.has(uid)) this._applyPeerParams(pc, qKey);
    }
  }

  /** 보는 쪽: 보내는 사람에게 내 수신 화질 변경을 실시간 요청 */
  requestQuality(qKey) {
    if (!LIVE_QUALITY_PRESETS[qKey]) return;
    this.viewQuality = qKey;
    const w = this.view;
    if (w && !w.dead) this._send(w.from, "qual", w.v, { q: qKey });
  }

  async _offer(s, uid) {
    const old = s.pcs.get(uid);
    if (old) { try { old.close(); } catch (e) { /* 무시 */ } }
    const ice = await this.net.iceServers();
    if (this.src !== s) return;
    const pc = new RTCPeerConnection({ iceServers: ice });
    pc._chain = Promise.resolve();
    s.pcs.set(uid, pc);
    pc.onicecandidate = (e) => { if (e.candidate && this.src === s) this._send(uid, "ice", s.v, e.candidate.toJSON()); };
    pc.onconnectionstatechange = () => {
      if ((pc.connectionState === "failed" || pc.connectionState === "closed") && s.pcs.get(uid) === pc) {
        s.pcs.delete(uid);
        try { pc.close(); } catch (e) { /* 무시 */ }
      }
      if (this.src === s) this.emit("count", this.sending);
    };
    for (const t of s.stream.getTracks()) {
      if (t.kind === "video") { try { t.contentHint = "motion"; } catch (e) { /* 무시 */ } }
      pc.addTrack(t, s.stream);
    }
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await this._applyPeerParams(pc, s.peerQual.get(uid) || this.sourceQuality);
      if (this.src !== s || s.pcs.get(uid) !== pc) return;
      this._send(uid, "offer", s.v, { type: "offer", sdp: pc.localDescription.sdp });
    } catch (e) {
      console.error("offer", e);
    }
  }

  /* ════════ 보는 쪽 ════════ */
  watch(v, from) {
    if (this.view && this.view.v === v && this.view.from === from && !this.view.dead) return;
    this.stopWatch();
    const w = { v, from, pc: null, chain: Promise.resolve(), tries: 0, timer: null, dead: false };
    this.view = w;
    this.emit("state", { state: "connecting" });
    this._want(w);
  }

  stopWatch() {
    const w = this.view;
    if (!w) return;
    this.view = null;
    w.dead = true;
    clearTimeout(w.timer);
    if (w.pc) { try { w.pc.close(); } catch (e) { /* 무시 */ } this._send(w.from, "bye", w.v); }
  }

  async _want(w) {
    if (this.view !== w) return;
    w.tries++;
    clearTimeout(w.timer);
    w.timer = setTimeout(() => this._retry(w, "timeout"), CONNECT_TIMEOUT);
    const r = await this._send(w.from, "want", w.v);
    if (this.view !== w) return;
    if (r && r.status === 404) {               // 보내는 사람이 방에 없어요
      clearTimeout(w.timer);
      w.dead = true;
      this.emit("state", { state: "nosrc", reason: "left" });
    }
  }

  _retry(w, why) {
    if (this.view !== w || w.dead) return;
    clearTimeout(w.timer);
    if (w.pc) { try { w.pc.close(); } catch (e) { /* 무시 */ } w.pc = null; }
    if (w.tries >= MAX_TRIES) {
      w.dead = true;
      this.emit("state", { state: "failed", reason: why });
      return;
    }
    this.emit("state", { state: "retry", reason: why });
    w.timer = setTimeout(() => this._want(w), 1500 + w.tries * 1000);
  }

  /** 끊긴 뒤 다시 시도 (사용자가 "다시 연결" 을 눌렀을 때) */
  retryNow() {
    const w = this.view;
    if (!w) return;
    w.tries = 0; w.dead = false;
    this.emit("state", { state: "connecting" });
    this._want(w);
  }

  async _onSignal(m) {
    if (!m || !m.kind) return;
    const s = this.src, w = this.view;

    // ── 보내는 쪽이 받는 신호 ──
    if (m.kind === "want") {
      if (!s || s.v !== m.v) { this._send(m.from, "nosrc", m.v, { reason: "stale" }); return; }
      if (s.unsupported) { this._send(m.from, "nosrc", m.v, { reason: "unsupported" }); return; }
      s.pending.add(m.from);
      if (s.stream && s.stream.getTracks().length) { s.pending.delete(m.from); this._offer(s, m.from); }
      else if (s.grab) s.grab();
      return;
    }
    if (m.kind === "answer" && s && s.v === m.v) {
      const pc = s.pcs.get(m.from);
      if (!pc || !m.data || !m.data.sdp) return;
      pc._chain = pc._chain.then(() => pc.setRemoteDescription({ type: "answer", sdp: stereoOpus(m.data.sdp) })).catch((e) => console.warn("answer", e));
      return;
    }
    if (m.kind === "qual" && s && s.v === m.v) {
      const qk = m.data && m.data.q;
      if (qk && LIVE_QUALITY_PRESETS[qk]) {
        s.peerQual.set(m.from, qk);
        const pc = s.pcs.get(m.from);
        if (pc) this._applyPeerParams(pc, qk);
      }
      return;
    }
    if (m.kind === "ice" && s && s.v === m.v && s.pcs.has(m.from)) {
      const pc = s.pcs.get(m.from);
      pc._chain = pc._chain.then(() => pc.addIceCandidate(m.data)).catch(() => { /* 지난 연결의 후보 */ });
      return;
    }
    if (m.kind === "bye" && s && s.pcs.has(m.from)) {
      const pc = s.pcs.get(m.from);
      s.pcs.delete(m.from);
      try { pc.close(); } catch (e) { /* 무시 */ }
      this.emit("count", this.sending);
      // 보는 쪽에게서 온 bye 면 여기서 끝, 아래(보는 쪽 처리)로 내려가지 않습니다
      if (!w || w.from !== m.from) return;
    }

    // ── 보는 쪽이 받는 신호 ──
    if (!w || w.from !== m.from || w.v !== m.v) return;
    if (m.kind === "offer") {
      if (!m.data || !m.data.sdp) return;
      if (w.pc) { try { w.pc.close(); } catch (e) { /* 무시 */ } }
      const ice = await this.net.iceServers();
      if (this.view !== w) return;
      const pc = new RTCPeerConnection({ iceServers: ice });
      w.pc = pc;
      w.chain = Promise.resolve();
      pc.ontrack = (e) => {
        if (w.pc !== pc) return;
        let st = e.streams && e.streams[0];
        if (!st) { st = pc._ms || (pc._ms = new MediaStream()); st.addTrack(e.track); }
        if (pc._emitted !== st) { pc._emitted = st; this.emit("stream", st); }
      };
      pc.onicecandidate = (e) => { if (e.candidate && w.pc === pc) this._send(w.from, "ice", w.v, e.candidate.toJSON()); };
      pc.onconnectionstatechange = () => {
        if (w.pc !== pc) return;
        const st = pc.connectionState;
        if (st === "connected") {
          clearTimeout(w.timer); w.tries = 0;
          if (this.viewQuality && LIVE_QUALITY_PRESETS[this.viewQuality]) {
            this._send(w.from, "qual", w.v, { q: this.viewQuality });
          }
          this.emit("state", { state: "connected" });
        }
        else if (st === "failed") this._retry(w, "failed");
        else if (st === "disconnected") {
          // 잠깐 끊겼다가 스스로 돌아오는 일이 많아 몇 초 기다려 봅니다
          clearTimeout(w.timer);
          w.timer = setTimeout(() => { if (w.pc === pc && pc.connectionState !== "connected") this._retry(w, "disconnected"); }, 6000);
        }
      };
      w.chain = w.chain.then(async () => {
        await pc.setRemoteDescription({ type: "offer", sdp: m.data.sdp });
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        if (w.pc === pc) this._send(w.from, "answer", w.v, { type: "answer", sdp: pc.localDescription.sdp });
      }).catch((e) => { console.warn("offer", e); this._retry(w, "sdp"); });
      return;
    }
    if (m.kind === "ice") {
      const pc = w.pc;
      if (!pc) return;
      w.chain = w.chain.then(() => pc.addIceCandidate(m.data)).catch(() => { /* 지난 연결의 후보 */ });
      return;
    }
    if (m.kind === "nosrc") {
      if (m.data && m.data.reason === "unsupported") {
        clearTimeout(w.timer); w.dead = true;
        this.emit("state", { state: "nosrc", reason: "unsupported" });
      } else {
        // 보내는 쪽이 아직 영상을 준비하는 중일 수 있어요. 조금 뒤에 다시 부탁합니다.
        clearTimeout(w.timer);
        if (w.tries >= MAX_TRIES * 3) { w.dead = true; this.emit("state", { state: "failed", reason: "stale" }); return; }
        w.timer = setTimeout(() => this._want(w), 2000);
      }
      return;
    }
    if (m.kind === "bye") {
      // 보내는 쪽이 연결을 끊었어요(다른 영상으로 바뀌었거나 새로 연결하려는 중). 잠시 뒤 다시 부탁해 봅니다.
      if (w.pc) { try { w.pc.close(); } catch (e) { /* 무시 */ } w.pc = null; }
      clearTimeout(w.timer);
      w.timer = setTimeout(() => this._want(w), 2500);
    }
  }
}
