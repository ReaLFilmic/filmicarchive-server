// voice.js — 카페 라운지 실시간 보이스 대화 (WebRTC Mesh Audio)
//
//   · 영화관 상영관 밖 '카페 라운지'에 있을 때 이어폰·마이크로 방 사람들과 대화합니다.
//   · 연결 신호(v-join / v-leave / v-offer / v-answer / v-ice)는 서버 /act {type:"rtc"} 를 사용합니다.
//   · 마이크를 켜지 않아도(듣기 전용) 라운지에 있는 다른 사람의 목소리를 들을 수 있고,
//     마이크를 켜면 즉시 replaceTrack 으로 송출되어 끊김 없이 대화할 수 있습니다.

import { Emitter } from "/watchroom/players.js";

export class VoiceChat extends Emitter {
  constructor(net) {
    super();
    this.net = net;
    this.myUid = null;
    this.inLounge = false;
    this.micOn = false;
    this.deviceId = "";
    this.volume = 1.0;

    this.localStream = null;
    this.localTrack = null;
    this.localAnalyser = null;
    this.localSpeaking = false;

    this.loungeUids = new Set();     // 현재 카페 라운지에 있는 다른 사람들 uid
    this.peers = new Map();          // uid → { pc, sender, audio, chain, analyser, speaking, closed }
    this.audioCtx = null;

    net.on("rtc", (m) => {
      if (m && typeof m.kind === "string" && m.kind.startsWith("v-")) {
        this._onSignal(m).catch((e) => console.warn("voice signal", e));
      }
    });

    // 말하기 감지(초당 ~8회)
    this._meterTimer = setInterval(() => this._pollSpeaking(), 130);
  }

  static supported() {
    return !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  setMyUid(uid) {
    this.myUid = uid;
  }

  _ensureCtx() {
    if (!this.audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.audioCtx = new AC();
    }
    if (this.audioCtx && this.audioCtx.state === "suspended") {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  _send(to, kind, data) {
    return this.net.act("rtc", { to, kind, v: 0, data }, true);
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    for (const p of this.peers.values()) {
      if (p.audio) p.audio.volume = this.volume * (p.distGain ?? 1);
    }
  }

  async listMics() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      return devs.filter((d) => d.kind === "audioinput");
    } catch (e) {
      return [];
    }
  }

  async setDevice(deviceId) {
    this.deviceId = deviceId || "";
    if (this.micOn) {
      await this._acquireMic(true);
      await this._pushTrackToPeers();
    }
  }

  async _acquireMic(forceNew = false) {
    if (!VoiceChat.supported()) throw new Error("이 브라우저는 마이크 음성 대화를 지원하지 않아요 (HTTPS 환경 필요)");
    if (this.localTrack && this.localTrack.readyState === "live" && !forceNew) {
      this.localTrack.enabled = true;
      return this.localTrack;
    }
    this._releaseMic();
    const audioOpt = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };
    if (this.deviceId) audioOpt.deviceId = { ideal: this.deviceId };
    const stream = await navigator.mediaDevices.getUserMedia({ audio: audioOpt, video: false });
    const track = stream.getAudioTracks()[0];
    if (!track) throw new Error("사용할 수 있는 마이크를 찾지 못했어요");
    this.localStream = stream;
    this.localTrack = track;
    this._attachLocalAnalyser(stream);
    return track;
  }

  _attachLocalAnalyser(stream) {
    try {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      src.connect(an);
      this.localAnalyser = { src, an, buf: new Uint8Array(an.frequencyBinCount) };
    } catch (e) { /* 무시 */ }
  }

  _releaseMic() {
    if (this.localAnalyser) {
      try { this.localAnalyser.src.disconnect(); } catch (e) {}
      this.localAnalyser = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
    }
    this.localStream = null;
    this.localTrack = null;
    if (this.localSpeaking) {
      this.localSpeaking = false;
      this.emit("speaking", { uid: this.myUid, on: false });
    }
  }

  async _pushTrackToPeers() {
    const track = this.micOn ? this.localTrack : null;
    for (const [uid, p] of this.peers) {
      if (p.closed || !p.sender) continue;
      try {
        await p.sender.replaceTrack(track);
      } catch (e) {
        console.warn("voice replaceTrack", uid, e);
      }
    }
  }

  async setMic(on) {
    const want = !!on;
    if (want && !this.inLounge) {
      throw new Error("카페 라운지에서만 마이크를 켤 수 있어요");
    }
    if (want) {
      this._ensureCtx();
      await this._acquireMic(false);
      this.localTrack.enabled = true;
      this.micOn = true;
      await this._pushTrackToPeers();
    } else {
      this.micOn = false;
      if (this.localTrack) this.localTrack.enabled = false;
      if (this.localSpeaking) {
        this.localSpeaking = false;
        this.emit("speaking", { uid: this.myUid, on: false });
      }
    }
    this.net.act("voice", { zone: this.inLounge ? "lounge" : "theater", mic: this.micOn }, true);
    this.emit("state", this.status());
    return this.micOn;
  }

  async toggleMic() {
    return this.setMic(!this.micOn);
  }

  /** 서버 스냅샷/이벤트로 다른 사람의 구역(lounge/theater) 변경을 알립니다. */
  syncLoungeMembers(uids) {
    const next = new Set(uids.filter((u) => u && u !== this.myUid));
    for (const u of [...this.loungeUids]) {
      if (!next.has(u)) {
        this.loungeUids.delete(u);
        this._dropPeer(u);
      }
    }
    for (const u of next) {
      this.loungeUids.add(u);
      if (this.inLounge && !this.peers.has(u)) this._connectPeer(u);
    }
    this.emit("state", this.status());
  }

  memberZone(uid, zone) {
    if (!uid || uid === this.myUid) return;
    if (zone === "lounge") {
      this.loungeUids.add(uid);
      if (this.inLounge && !this.peers.has(uid)) this._connectPeer(uid);
    } else {
      this.loungeUids.delete(uid);
      this._dropPeer(uid);
    }
    this.emit("state", this.status());
  }

  memberLeft(uid) {
    this.loungeUids.delete(uid);
    this._dropPeer(uid);
    this.emit("state", this.status());
  }

  /** 카페 라운지 입장(true) / 상영관 복귀(false) */
  setInLounge(on) {
    const next = !!on;
    if (next === this.inLounge) return;
    this.inLounge = next;
    if (next) {
      this._ensureCtx();
      this.net.act("voice", { zone: "lounge", mic: this.micOn }, true);
      for (const uid of this.loungeUids) {
        this._connectPeer(uid);
      }
    } else {
      this.micOn = false;
      this._releaseMic();
      for (const uid of [...this.peers.keys()]) {
        this._send(uid, "v-leave");
        this._dropPeer(uid);
      }
      this.net.act("voice", { zone: "theater", mic: false }, true);
    }
    this.emit("state", this.status());
  }

  /** 거리에 따라 라운지 안 상대 음량을 자연스럽게(0.55~1.0) 조절합니다. */
  updateSpatial(myPos, avatars) {
    if (!this.inLounge || !myPos) return;
    for (const [uid, p] of this.peers) {
      if (!p.audio) continue;
      const a = avatars.get(uid);
      if (!a) { p.distGain = 1; p.audio.volume = this.volume; continue; }
      const d = Math.hypot(myPos.x - a.pos.x, myPos.z - a.pos.z);
      const g = Math.max(0.55, Math.min(1.0, 1.15 - d / 36));
      p.distGain = g;
      p.audio.volume = this.volume * g;
    }
  }

  status() {
    return {
      inLounge: this.inLounge,
      micOn: this.micOn,
      peers: this.loungeUids.size,
      connected: [...this.peers.values()].filter((p) => p.pc && p.pc.connectionState === "connected").length,
    };
  }

  /* ── WebRTC Peer 관리 ── */
  _shouldOffer(uid) {
    return String(this.myUid || "") < String(uid || "");
  }

  async _createPeer(uid) {
    this._dropPeer(uid);
    const ice = await this.net.iceServers();
    if (!this.inLounge) return null;

    const pc = new RTCPeerConnection({ iceServers: ice });
    const tr = pc.addTransceiver("audio", { direction: "sendrecv" });
    const sender = tr.sender;
    if (this.micOn && this.localTrack && this.localTrack.readyState === "live") {
      try { await sender.replaceTrack(this.localTrack); } catch (e) {}
    }

    const audio = document.createElement("audio");
    audio.autoplay = true;
    audio.playsInline = true;
    audio.volume = this.volume;

    const peer = { pc, sender, audio, chain: Promise.resolve(), analyser: null, speaking: false, distGain: 1, closed: false };
    this.peers.set(uid, peer);

    pc.onicecandidate = (e) => {
      if (e.candidate && !peer.closed) this._send(uid, "v-ice", e.candidate.toJSON());
    };
    pc.ontrack = (e) => {
      if (peer.closed) return;
      const st = (e.streams && e.streams[0]) || new MediaStream([e.track]);
      audio.srcObject = st;
      audio.play().catch(() => {});
      this._attachRemoteAnalyser(peer, st);
    };
    pc.onconnectionstatechange = () => {
      if (peer.closed) return;
      if (pc.connectionState === "failed") {
        this._dropPeer(uid);
        if (this.inLounge && this.loungeUids.has(uid)) {
          setTimeout(() => { if (this.inLounge && this.loungeUids.has(uid)) this._connectPeer(uid); }, 2500);
        }
      }
      this.emit("state", this.status());
    };

    return peer;
  }

  _attachRemoteAnalyser(peer, stream) {
    try {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      src.connect(an);
      peer.analyser = { src, an, buf: new Uint8Array(an.frequencyBinCount) };
    } catch (e) { /* 무시 */ }
  }

  async _connectPeer(uid) {
    if (!this.inLounge || !uid || uid === this.myUid) return;
    if (this._shouldOffer(uid)) {
      const peer = await this._createPeer(uid);
      if (!peer || peer.closed) return;
      peer.chain = peer.chain.then(async () => {
        if (peer.closed) return;
        const off = await peer.pc.createOffer();
        await peer.pc.setLocalDescription(off);
        this._send(uid, "v-offer", { type: "offer", sdp: peer.pc.localDescription.sdp });
      }).catch((e) => console.warn("voice offer", e));
    } else {
      // 상대(작은 uid)가 offer 를 보내도록 알림
      this._send(uid, "v-join");
    }
  }

  async _onSignal(m) {
    const uid = m.from;
    if (!uid || uid === this.myUid) return;

    if (m.kind === "v-leave") {
      this._dropPeer(uid);
      this.emit("state", this.status());
      return;
    }

    if (!this.inLounge) return;
    this.loungeUids.add(uid);

    if (m.kind === "v-join") {
      if (this._shouldOffer(uid)) {
        await this._connectPeer(uid);
      }
      return;
    }

    if (m.kind === "v-offer") {
      const peer = await this._createPeer(uid);
      if (!peer || peer.closed) return;
      peer.chain = peer.chain.then(async () => {
        if (peer.closed) return;
        await peer.pc.setRemoteDescription(m.data);
        const ans = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(ans);
        this._send(uid, "v-answer", { type: "answer", sdp: peer.pc.localDescription.sdp });
      }).catch((e) => console.warn("voice answer", e));
      return;
    }

    const peer = this.peers.get(uid);
    if (!peer || peer.closed) return;

    if (m.kind === "v-answer") {
      peer.chain = peer.chain.then(() => {
        if (!peer.closed && peer.pc.signalingState === "have-local-offer") {
          return peer.pc.setRemoteDescription(m.data);
        }
      }).catch((e) => console.warn("voice setAnswer", e));
    } else if (m.kind === "v-ice" && m.data) {
      peer.chain = peer.chain.then(() => {
        if (!peer.closed) return peer.pc.addIceCandidate(m.data);
      }).catch(() => {});
    }
  }

  _dropPeer(uid) {
    const p = this.peers.get(uid);
    if (!p) return;
    p.closed = true;
    this.peers.delete(uid);
    if (p.speaking) this.emit("speaking", { uid, on: false });
    if (p.analyser) { try { p.analyser.src.disconnect(); } catch (e) {} }
    if (p.audio) { try { p.audio.pause(); p.audio.srcObject = null; } catch (e) {} }
    try { p.pc.close(); } catch (e) {}
  }

  _pollSpeaking() {
    if (!this.inLounge) return;
    const measure = (an, buf) => {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const d = (buf[i] - 128) / 128;
        sum += d * d;
      }
      return Math.sqrt(sum / buf.length);
    };

    if (this.micOn && this.localAnalyser) {
      const sp = measure(this.localAnalyser.an, this.localAnalyser.buf) > 0.028;
      if (sp !== this.localSpeaking) {
        this.localSpeaking = sp;
        this.emit("speaking", { uid: this.myUid, on: sp });
      }
    }
    for (const [uid, p] of this.peers) {
      if (!p.analyser || p.closed) continue;
      const sp = measure(p.analyser.an, p.analyser.buf) > 0.024;
      if (sp !== p.speaking) {
        p.speaking = sp;
        this.emit("speaking", { uid, on: sp });
      }
    }
  }

  dispose() {
    clearInterval(this._meterTimer);
    this.setInLounge(false);
    if (this.audioCtx) { try { this.audioCtx.close(); } catch (e) {} this.audioCtx = null; }
  }
}
