// players.js — 영상을 실제로 틀어 주는 두 가지 플레이어와, 둘을 같은 시각에 맞추는 SyncEngine
//
//   VideoPlayer    : <video> 한 개. mp4 · mkv · webm 파일(내 컴퓨터) 이나 영상 주소(URL) 를 재생
//   YouTubePlayer  : 유튜브 IFrame API
//
// 두 플레이어는 같은 메서드를 가져서 SyncEngine 은 어느 쪽인지 몰라도 됩니다.
//   time() duration() playing() buffering() seeking() play() pause() seek(t) setRate(r) setVolume(v) setMuted(b)
//   on("ready" | "ended" | "error" | "warn" | "title" | "blocked", fn)

export class Emitter {
  constructor() { this._h = {}; }
  on(n, f) { (this._h[n] = this._h[n] || []).push(f); return this; }
  emit(n, d) { (this._h[n] || []).forEach((f) => { try { f(d); } catch (e) { console.error(e); } }); }
}

/* ── 유튜브 주소에서 영상 번호와 시작 시각 뽑기 ── */
export function parseYouTube(input) {
  const s = String(input || "").trim();
  if (!s) return null;
  let id = null, tRaw = null;
  if (/^[\w-]{11}$/.test(s)) id = s;
  else {
    let u;
    try { u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s); } catch (e) { return null; }
    const host = u.hostname.replace(/^www\.|^m\.|^music\./, "");
    if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else { const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/); if (m) id = m[1]; }
    }
    tRaw = u.searchParams.get("t") || u.searchParams.get("start") || (u.hash.match(/t=([^&]+)/) || [])[1];
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  let start = 0;
  if (tRaw) {
    const m = String(tRaw).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
    if (m) start = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
  }
  return { id, start };
}

/* ── <video> 플레이어 ── */
export class VideoPlayer extends Emitter {
  constructor(video) {
    super();
    this.kind = "video";
    this.v = video;
    this.ready = false;
    this.blobUrl = null;
    this._audioChecked = false;
    this._frameChecked = false;
    this._failed = false;
    const v = video;
    v.addEventListener("loadedmetadata", () => { this.ready = true; this.emit("ready"); });
    v.addEventListener("ended", () => this.emit("ended"));
    v.addEventListener("error", () => this._fail(this._explain()));
    v.addEventListener("playing", () => { this._watchAudio(); this._watchFrames(); });
  }

  /* 오류를 한 번만 알립니다. (error 이벤트와 아래 화면 검사가 겹쳐서 두 번 울리지 않게) */
  _fail(msg) {
    if (this._failed) return;
    this._failed = true;
    this.emit("error", msg);
  }

  /* 소리는 나오는데 화면이 까맣게 되는 경우를 잡습니다.
     PC Chrome 은 HEVC · 10bit H.264 같은 영상도 풀지만 휴대폰 브라우저는 못 푸는 일이 많은데,
     이때 <video> 는 오류를 내지 않고 소리만 재생하면서 시간만 흘러갑니다.
     재생이 시작되고 몇 초 뒤에도 그려진 화면이 하나도 없으면 실패로 보고, 방에서는 화면 전송 방식으로 바꿉니다. */
  _watchFrames() {
    if (this._frameChecked || !this.expectVideo) return;
    this._frameChecked = true;
    const t0 = this.v.currentTime;
    setTimeout(() => {
      const v = this.v;
      if (this._failed || v.paused || v.ended) { this._frameChecked = false; return; }
      if (document.visibilityState !== "visible") { this._frameChecked = false; return; }   // 숨은 탭은 화면을 안 그립니다
      if (v.currentTime - t0 < 1) { this._frameChecked = false; return; }                      // 버퍼링 중이었으면 다음에 다시
      let frames = -1;
      try { const q = v.getVideoPlaybackQuality && v.getVideoPlaybackQuality(); if (q) frames = q.totalVideoFrames; } catch (e) { /* 무시 */ }
      if (frames < 0 && typeof v.webkitDecodedFrameCount === "number") frames = v.webkitDecodedFrameCount;
      if (!v.videoWidth || frames === 0) {
        this._fail("이 기기는 이 영상의 화면 코덱(HEVC · 10bit 등)을 풀지 못해요. 소리만 재생되고 화면이 나오지 않아요.");
      }
    }, 3000);
  }

  _explain() {
    const e = this.v.error;
    const code = e ? e.code : 0;
    if (code === 4) return "이 브라우저가 이 파일의 형식이나 코덱을 재생하지 못해요 (HEVC·AC3·DTS 등). H.264/AAC mp4 로 변환하거나 최신 Chrome·Edge 에서 열어 보세요.";
    if (code === 3) return "영상을 해독하지 못했어요. 파일이 손상됐거나 지원하지 않는 코덱일 수 있어요.";
    if (code === 2) return "영상을 불러오지 못했어요. 주소나 네트워크를 확인해 주세요.";
    return "영상을 재생하지 못했어요.";
  }

  /* 소리 코덱(AC3·DTS) 을 못 풀면 영상만 나오고 소리가 없습니다. 3초쯤 틀어 보고 알려 줍니다. */
  _watchAudio() {
    if (this._audioChecked) return;
    this._audioChecked = true;
    setTimeout(() => {
      const v = this.v;
      if (v.paused || v.currentTime < 1.5 || !v.videoWidth) return;
      const bad = (typeof v.webkitAudioDecodedByteCount === "number" && v.webkitAudioDecodedByteCount === 0) ||
                  (typeof v.mozHasAudio === "boolean" && !v.mozHasAudio);
      if (bad) this.emit("warn", "영상은 나오는데 소리가 없어요. 소리 코덱(AC3·DTS 등)을 이 브라우저가 지원하지 않을 수 있어요.");
    }, 3500);
  }

  loadUrl(url, opts) { this._reset(); this.expectVideo = !!(opts && opts.video); this.v.src = url; this.v.load(); }
  loadFile(file) {
    this._reset();
    this.expectVideo = true;
    this.blobUrl = URL.createObjectURL(file);
    this.v.src = this.blobUrl;
    this.v.load();
  }
  _reset() {
    this.ready = false;
    this._audioChecked = false;
    this._frameChecked = false;
    this._failed = false;
    try { this.v.pause(); } catch (e) { /* 무시 */ }
    if (this.blobUrl) { URL.revokeObjectURL(this.blobUrl); this.blobUrl = null; }
    this.v.removeAttribute("src");
  }
  unload() { this._reset(); this.v.load(); }

  time() { return this.v.currentTime || 0; }
  duration() { return isFinite(this.v.duration) ? this.v.duration : 0; }
  playing() { return !this.v.paused && !this.v.ended; }
  buffering() { return !this.v.paused && this.v.readyState < 3; }
  seeking() { return this.v.seeking; }
  async play() {
    try { await this.v.play(); return true; } catch (e) {
      if (e && e.name === "NotAllowedError") this.emit("blocked");
      return false;
    }
  }
  pause() { this.v.pause(); }
  seek(t) { try { this.v.currentTime = Math.max(0, t); } catch (e) { /* 아직 준비 전 */ } }
  setRate(r) { if (Math.abs(this.v.playbackRate - r) > 0.001) this.v.playbackRate = r; }
  setVolume(x) { this.v.volume = Math.max(0, Math.min(1, x)); }
  setMuted(b) { this.v.muted = !!b; }
  get supportsNudge() { return true; }
}

/* ── 유튜브 플레이어 ── */
let ytLoading = null;
function loadYTApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (ytLoading) return ytLoading;
  ytLoading = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => { ytLoading = null; reject(new Error("유튜브 플레이어를 불러오지 못했어요. 광고 차단기나 네트워크를 확인해 주세요.")); };
    document.head.appendChild(s);
    setTimeout(() => { if (!(window.YT && window.YT.Player)) { ytLoading = null; reject(new Error("유튜브 플레이어 응답이 없어요.")); } }, 15000);
  });
  return ytLoading;
}

export class YouTubePlayer extends Emitter {
  constructor(mount) {
    super();
    this.kind = "youtube";
    this.mount = mount;
    this.p = null;
    this.ready = false;
    this.state = -1;
    this._vol = 1;
    this._muted = false;
    this._token = 0;
    this._cc = true;           // 유튜브 자체 자막(CC) ON/OFF
    this._ccTouched = false;
    this._ccTrackKey = "auto"; // 선택된 트랙 키 ("auto" | languageCode::vss_id)
    this._ccTrans = "";        // 자동 번역 대상 언어 ("" | "ko" | "en")
    this._ccFontSize = 0;      // 유튜브 자막 글자 크기 (-1 ~ 3)
    this._ccTracks = [];       // 감지된 유튜브 자막 트랙 목록
    this._qual = "auto";       // 요청 화질 ("auto" | "hd2160" | "hd1440" | "hd1080" | "hd720" | "large" | "medium" | "small")
  }

  static QUAL_ORDER = ["hd2160", "hd1440", "hd1080", "hd720", "large", "medium", "small", "tiny"];

  _normQual(q) {
    if (!q || q === "default" || q === "auto") return "auto";
    if (q === "highres") return "hd2160";
    return YouTubePlayer.QUAL_ORDER.includes(q) ? q : "auto";
  }

  _applyQuality(forceFlush = false) {
    if (!this.ready || !this.p) return;
    try {
      const q = this._normQual(this._qual);
      const avail = this.getQualityLevels();
      if (q === "auto") {
        if (typeof this.p.setPlaybackQualityRange === "function") this.p.setPlaybackQualityRange("tiny", "highres");
        const top = avail.length ? avail[0] : "hd2160";
        if (typeof this.p.setPlaybackQuality === "function") this.p.setPlaybackQuality(top === "hd2160" ? "hd2160" : top);
      } else {
        let target = q;
        if (avail.length && !avail.includes(q)) {
          const wantIdx = YouTubePlayer.QUAL_ORDER.indexOf(q);
          const best = avail.find((lv) => YouTubePlayer.QUAL_ORDER.indexOf(lv) >= wantIdx) || avail[0];
          if (best) target = best;
        }
        const hi = target === "hd2160" ? "highres" : target;
        if (typeof this.p.setPlaybackQualityRange === "function") this.p.setPlaybackQualityRange(target, hi);
        if (typeof this.p.setPlaybackQuality === "function") {
          this.p.setPlaybackQuality(target);
          if (target === "hd2160") this.p.setPlaybackQuality("highres");
        }
      }
      if (forceFlush && (this.state === 1 || this.state === 2 || this.state === 3)) {
        const curT = this.time();
        if (curT >= 0 && typeof this.p.seekTo === "function") {
          this.p.seekTo(curT, true);
        }
      }
    } catch (e) { /* 무시 */ }
  }

  setQuality(q, forceFlush = false) {
    this._qual = this._normQual(q);
    this._applyQuality(!!forceFlush);
    this._emitQuality();
    if (forceFlush) {
      const tok = this._token;
      setTimeout(() => { if (tok === this._token) { this._applyQuality(false); this._emitQuality(); } }, 650);
      setTimeout(() => { if (tok === this._token) this._emitQuality(); }, 1800);
    }
  }

  getQuality() {
    if (!this.ready || !this.p) return this._normQual(this._qual);
    try {
      const cur = this.p.getPlaybackQuality() || "auto";
      return cur === "highres" ? "hd2160" : cur;
    } catch (e) { return "auto"; }
  }

  getQualityLevels() {
    if (!this.ready || !this.p) return [];
    try {
      const raw = this.p.getAvailableQualityLevels() || [];
      const set = new Set();
      raw.forEach((lv) => {
        if (lv === "highres") set.add("hd2160");
        else if (YouTubePlayer.QUAL_ORDER.includes(lv)) set.add(lv);
      });
      return YouTubePlayer.QUAL_ORDER.filter((lv) => set.has(lv));
    } catch (e) { return []; }
  }

  _emitQuality() {
    this.emit("quality", {
      selected: this._qual || "auto",
      current: this.getQuality(),
      levels: this.getQualityLevels(),
    });
  }

  _captionMod() {
    if (!this.ready || !this.p || typeof this.p.getOptions !== "function") return "captions";
    try {
      const mods = this.p.getOptions() || [];
      if (mods.includes("captions")) return "captions";
      if (mods.includes("cc")) return "cc";
    } catch (e) {}
    return "captions";
  }

  static trackKeyOf(t) {
    if (!t) return "auto";
    return `${t.languageCode || ""}::${t.vss_id || t.kind || t.name || ""}`;
  }

  getCaptionTracks() {
    if (!this.ready || !this.p) return [];
    try {
      const mod = this._captionMod();
      let list = this.p.getOption(mod, "tracklist");
      if (!Array.isArray(list) || !list.length) {
        const alt = mod === "captions" ? "cc" : "captions";
        list = this.p.getOption(alt, "tracklist");
      }
      if (!Array.isArray(list)) return [];
      const out = list.filter((t) => t && t.languageCode).map((t) => ({
        languageCode: t.languageCode,
        displayName: t.displayName || t.languageName || t.name || t.languageCode,
        name: t.name || "",
        vss_id: t.vss_id || "",
        kind: t.kind || "",
        is_default: !!t.is_default,
        is_translatable: t.is_translatable !== false,
        key: YouTubePlayer.trackKeyOf(t),
      }));
      this._ccTracks = out;
      return out;
    } catch (e) {
      return this._ccTracks || [];
    }
  }

  getCaptionState() {
    return {
      on: !!this._cc,
      trackKey: this._ccTrackKey || "auto",
      translate: this._ccTrans || "",
      fontSize: Number.isFinite(this._ccFontSize) ? this._ccFontSize : 0,
      tracks: this.getCaptionTracks(),
    };
  }

  _emitCaptions() {
    this.emit("captions", this.getCaptionState());
  }

  setCaptions(on) {
    this._cc = !!on;
    this._ccTouched = true;
    this._applyCaptions();
    this._emitCaptions();
  }

  setCaptionOptions(opts = {}) {
    if (typeof opts.on === "boolean") this._cc = opts.on;
    if (typeof opts.trackKey === "string") this._ccTrackKey = opts.trackKey || "auto";
    if (typeof opts.translate === "string") this._ccTrans = opts.translate;
    if (opts.fontSize !== undefined && Number.isFinite(+opts.fontSize)) {
      this._ccFontSize = Math.max(-1, Math.min(3, Math.round(+opts.fontSize)));
    }
    this._ccTouched = true;
    this._applyCaptions();
    this._emitCaptions();
  }

  _applyCaptions() {
    if (!this.ready || !this.p) return;
    try {
      const mod = this._captionMod();
      if (!this._cc) {
        try { this.p.setOption("captions", "track", {}); } catch (e) {}
        try { this.p.setOption("cc", "track", {}); } catch (e) {}
        try { this.p.unloadModule("captions"); } catch (e) {}
        try { this.p.unloadModule("cc"); } catch (e) {}
        return;
      }

      try { this.p.loadModule("captions"); } catch (e) {}
      try { this.p.loadModule("cc"); } catch (e) {}
      try { this.p.setOption(mod, "fontSize", this._ccFontSize); } catch (e) {}
      try { this.p.setOption(mod === "captions" ? "cc" : "captions", "fontSize", this._ccFontSize); } catch (e) {}

      const tracks = this.getCaptionTracks();
      let chosen = null;
      if (this._ccTrackKey && this._ccTrackKey !== "auto") {
        chosen = tracks.find((t) => t.key === this._ccTrackKey) ||
                 tracks.find((t) => t.languageCode === this._ccTrackKey.split("::")[0]) || null;
      }
      if (!chosen && tracks.length) {
        chosen = tracks.find((t) => t.languageCode === "ko" && t.kind !== "asr") ||
                 tracks.find((t) => t.languageCode === "ko") ||
                 tracks.find((t) => t.is_default) ||
                 tracks[0];
      }

      if (chosen) {
        const trackObj = { languageCode: chosen.languageCode };
        if (chosen.name) trackObj.name = chosen.name;
        if (chosen.vss_id) trackObj.vss_id = chosen.vss_id;
        if (this._ccTrans && this._ccTrans !== chosen.languageCode) {
          trackObj.translationLanguage = { languageCode: this._ccTrans };
        }
        try { this.p.setOption(mod, "track", trackObj); } catch (e) {}
        try { this.p.setOption(mod, "reload", true); } catch (e) {}
      } else if (this._ccTrans) {
        try { this.p.setOption(mod, "track", { languageCode: this._ccTrans }); } catch (e) {}
      }
    } catch (e) { /* 이전 API */ }
  }

  async load(id, start = 0) {
    this.unload();
    const token = ++this._token;
    this._ccTracks = [];
    try { await loadYTApi(); } catch (e) { this.emit("error", e.message); return; }
    if (token !== this._token) return;
    const holder = document.createElement("div");
    this.mount.appendChild(holder);
    this.p = new window.YT.Player(holder, {
      width: "3840", height: "2160", videoId: id,
      playerVars: { controls: 0, disablekb: 1, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3,
                    fs: 0, cc_load_policy: this._cc ? 1 : 0, cc_lang_pref: "ko", vq: "hd2160",
                    start: Math.floor(start || 0), origin: location.origin },
      events: {
        onReady: () => {
          if (token !== this._token) return;
          this.ready = true;
          this.p.setVolume(this._vol * 100);
          if (this._muted) this.p.mute();
          this._applyCaptions();
          this._applyQuality(false);
          this.emit("ready");
          this._title();
          this._emitQuality();
          this._emitCaptions();
        },
        onStateChange: (e) => {
          this.state = e.data;
          if (e.data === 0) this.emit("ended");
          if (e.data === 3) {
            this._applyQuality(false);
          }
          if (e.data === 1) {
            this._title();
            this._applyQuality(false);
            this._emitQuality();
            this._applyCaptions();
            this._emitCaptions();
            setTimeout(() => {
              if (token !== this._token) return;
              this._applyQuality(false);
              this._emitQuality();
              this._applyCaptions();
              this._emitCaptions();
            }, 850);
            setTimeout(() => {
              if (token !== this._token) return;
              this._emitQuality();
              this._emitCaptions();
            }, 2200);
          }
        },
        onPlaybackQualityChange: () => {
          if (token !== this._token) return;
          this._emitQuality();
        },
        onError: (e) => {
          const c = e.data;
          const msg = (c === 101 || c === 150) ? "이 영상은 올린 사람이 외부 사이트 재생을 막아 두었어요."
            : (c === 100) ? "삭제됐거나 비공개인 영상이에요."
            : (c === 2) ? "유튜브 주소가 올바르지 않아요."
            : "유튜브 영상을 재생하지 못했어요. (오류 " + c + ")";
          this.emit("error", msg);
        },
      },
    });
  }

  _title() {
    try { const d = this.p.getVideoData(); if (d && d.title) this.emit("title", d.title); } catch (e) { /* 무시 */ }
  }

  unload() {
    this._token++;
    this.ready = false;
    this.state = -1;
    if (this.p) { try { this.p.destroy(); } catch (e) { /* 무시 */ } this.p = null; }
    this.mount.textContent = "";
  }

  time() { try { return this.ready ? this.p.getCurrentTime() || 0 : 0; } catch (e) { return 0; } }
  duration() { try { return this.ready ? this.p.getDuration() || 0 : 0; } catch (e) { return 0; } }
  playing() { return this.ready && this.state === 1; }
  buffering() { return this.ready && this.state === 3; }
  seeking() { return false; }
  async play() { if (!this.ready) return false; try { this.p.playVideo(); return true; } catch (e) { return false; } }
  pause() { if (this.ready) try { this.p.pauseVideo(); } catch (e) { /* 무시 */ } }
  seek(t) { if (this.ready) try { this.p.seekTo(Math.max(0, t), true); } catch (e) { /* 무시 */ } }
  setRate(r) {
    if (!this.ready) return;
    try {
      const ok = this.p.getAvailablePlaybackRates() || [1];
      const near = ok.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a), 1);
      if (this.p.getPlaybackRate() !== near) this.p.setPlaybackRate(near);
    } catch (e) { /* 무시 */ }
  }
  setVolume(x) { this._vol = x; if (this.ready) try { this.p.setVolume(x * 100); } catch (e) { /* 무시 */ } }
  setMuted(b) { this._muted = !!b; if (this.ready) try { b ? this.p.mute() : this.p.unMute(); } catch (e) { /* 무시 */ } }
  get supportsNudge() { return false; }      // 유튜브는 배속이 0.25 단위로만 바뀌어 미세 조정이 안 됩니다
}

/* ── 같은 시각에 맞추기 ──
   서버가 알려 준 "재생 중 / 몇 초 / 언제 기준 / 배속" 으로 지금 있어야 할 위치를 계산하고,
   플레이어가 그보다 어긋나 있으면 고칩니다.
     · 조금(0.2초~) 어긋남 → 배속을 살짝 올리거나 내려 슬며시 따라잡기 (영상 파일만)
     · 많이(1초~)   어긋남 → 그 자리로 이동
   방금 이동한 직후에는 잠시(1.5초) 판단을 쉽니다. 버퍼링 중에 계속 이동하는 되먹임을 막기 위해서입니다. */
export class SyncEngine extends Emitter {
  constructor(nowFn) {
    super();
    this.now = nowFn;
    this.player = null;
    this.target = null;
    this.coolUntil = 0;
    this.timer = null;
    this.playTried = -1e9;
  }

  attach(player) { this.player = player; this.coolUntil = 0; this.playTried = -1e9; }
  setTarget(t) { this.target = t ? { ...t } : null; this.coolUntil = 0; this.playTried = -1e9; this.tick(); }
  start() { if (!this.timer) this.timer = setInterval(() => this.tick(), 250); }
  stop() { clearInterval(this.timer); this.timer = null; }

  expected() {
    const t = this.target;
    if (!t) return 0;
    return t.playing ? t.pos + (this.now() - t.ref) * t.rate : t.pos;
  }

  tick() {
    const p = this.player, t = this.target;
    if (!p || !p.ready || !t) return;
    const nowMs = performance.now();
    const dur = p.duration();
    let want = this.expected();
    if (dur > 0) want = Math.min(want, dur);

    if (t.playing) {
      if (dur > 0 && want >= dur - 0.05) { if (p.playing()) p.pause(); return; }   // 끝까지 갔음
      if (!p.playing() && !p.buffering()) {
        // 재생을 시작시킵니다. 브라우저가 소리 있는 자동재생을 막으면 'blocked' 로 알립니다.
        if (nowMs - this.playTried > 1200) {
          this.playTried = nowMs;
          p.seek(want);
          p.play().then((ok) => { if (!ok) this._maybeBlocked(); });
          this.coolUntil = nowMs + 1500;
        }
        return;
      }
      if (nowMs < this.coolUntil || p.seeking() || p.buffering()) return;
      const drift = p.time() - want;                     // 양수 = 내가 앞서 있음
      const hard = p.kind === "youtube" ? 1.6 : p.streaming ? 3.0 : 1.0;   // 스트리밍은 잦은 이동이 버퍼링을 부릅니다
      if (Math.abs(drift) > hard) {
        p.seek(want + (p.kind === "youtube" ? 0.4 : p.streaming ? 1.0 : 0.1));
        this.coolUntil = nowMs + (p.streaming ? 4000 : 1800);
        p.setRate(t.rate);
        this.emit("resync", drift);
      } else if (p.supportsNudge && Math.abs(drift) > 0.2) {
        const k = Math.max(-0.12, Math.min(0.12, -drift * 0.25));
        p.setRate(t.rate * (1 + k));
      } else {
        p.setRate(t.rate);
      }
    } else {
      if (p.playing()) p.pause();
      if (nowMs >= this.coolUntil && !p.seeking() && Math.abs(p.time() - t.pos) > 0.5) {
        p.seek(t.pos);
        this.coolUntil = nowMs + 1200;
      }
    }
  }

  _maybeBlocked() {
    // play() 가 거절돼도 곧바로 재생이 시작되는 경우가 있어 잠깐 뒤에 한 번 더 확인합니다.
    setTimeout(() => {
      if (this.target && this.target.playing && this.player && !this.player.playing() && !this.player.buffering()) {
        this.emit("blocked");
      }
    }, 1800);
  }
}
