// room.js — 방 화면의 지휘자
//   입장 → 서버 상태 받기 → 극장/사람/영상/자막/채팅을 서로 이어 붙입니다.

import { Theater, THEMES, GFX_PRESETS, AVATAR_COLORS, SEAT_COLS, THEATER_SEAT_COUNT, seatPose } from "/watchroom/theater.js?v=353";
import { VoiceChat } from "/watchroom/voice.js";
import { CinemaAudioEngine, AUDIO_PRESETS, DEFAULT_AUDIO, AUDITORIUM_SPEAKERS, getOrderedSpeakers } from "/watchroom/audio.js?v=353";
import { Net } from "/watchroom/net.js";
import { VideoPlayer, YouTubePlayer, SyncEngine, parseYouTube } from "/watchroom/players.js?v=353";
import { decodeBytes, parseSubtitle, SubTrack, cueHtml } from "/watchroom/subs.js";
import { scanMkv, trackLabel, trackName } from "/watchroom/mkvsubs.js";
import { LivePlayer, LiveShare, LIVE_QUALITY_PRESETS } from "/watchroom/live.js";
import { FileStream } from "/watchroom/stream.js";
import { SlideViewer } from "/watchroom/slides.js";
import { CinemaArchitect, ARCHITECT_CATEGORIES, ARCHITECT_MATERIALS, ARCHITECT_MAT_MAP, ARCHITECT_PARTS } from "/watchroom/architect.js?v=353";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
(function detectTouchRoom() {
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || "");
  const isCoarsePrimary = () => !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  const apply = () => {
    document.body.classList.toggle("is-touch", isMobileUa || isCoarsePrimary());
  };
  apply();
  window.addEventListener("resize", apply);
  window.addEventListener("touchstart", () => document.body.classList.add("is-touch"), { passive: true });
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse" && !isMobileUa && !isCoarsePrimary()) {
      document.body.classList.remove("is-touch");
    }
  }, { passive: true });
})();
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 저장 불가 */ } },
};

const code = location.pathname.split("/").filter(Boolean).pop();
const net = new Net(code);

/* ── 상태 ── */
const S = {
  me: null,             // { uid, name }
  members: new Map(),   // uid → { uid, name, color, seat, host }
  host: null,
  control: "all",
  theme: "classic",
  media: null,
  loungeMusic: null,
  schedule: null,
  play: { playing: false, pos: 0, ref: 0, rate: 1 },
  localFile: null,      // { file, v }  내가 고른 영상 파일
  fileForce: false,
  shared: null,         // { name, v, offset, track }  방이 공유한 자막
  local: null,          // { name, track }             내가 직접 연 자막
  myOffset: 0,
  ccOn: true,
  ytCC: store.get("wr_ytcc", "1") !== "0",          // 유튜브 자체 자막
  lightLevel: (() => {
    try { localStorage.removeItem("wr_light_level"); localStorage.removeItem("wr_lights"); } catch (_) {}
    return 100;
  })(),                                              // 극장 조명 밝기 (매 입장 100% 밝게 시작, 저장 안 함)
  uiLocked: false,                                   // 화면 모든 버튼 완전 잠금
  fileOpenMode: store.get("wr_file_mode", "broadcast") === "local" ? "local" : "broadcast",
  localSolo: null,                                   // 개인 4K 파일 재생 { file, name, size, width, height, is4k, rate }
  roomMediaCache: null,                              // 개인 재생 중 방의 최신 송출 상태 임시 보관
  joined: false,
  roomClosed: false,
  endedSent: false,
};

/* ── 도우미 ── */
const fmtTime = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0");
};
const fmtSize = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + " GB" : b >= 1e6 ? (b / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB");
const canControl = () => S.control === "all" || S.host === (S.me && S.me.uid);
const isHost = () => S.host === (S.me && S.me.uid);

let toastT = null;
function toast(msg, ms = 2600) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("on"), ms);
}

/* 가운데 알림 카드. buttons: [{label, gold, fn}] */
function notice(title, body, buttons = []) {
  $("noticeTitle").textContent = title;
  delete $("noticeTitle").dataset.live;
  $("noticeBody").textContent = body;
  const row = $("noticeBtns");
  row.textContent = "";
  buttons.forEach((b) => {
    const el = document.createElement("button");
    el.className = "chip" + (b.gold ? " gold" : "");
    el.textContent = b.label;
    el.onclick = () => { if (!b.keep) hideNotice(); if (b.fn) b.fn(); };
    row.appendChild(el);
  });
  $("notice").hidden = false;
}
const hideNotice = () => { $("notice").hidden = true; };

/* ── 극장 · 플레이어 · 동기화 엔진 ── */
const screenEl = $("screen");
const vp = new VideoPlayer($("vid"));
const yp = new YouTubePlayer($("yt"));
const lpYt = new YouTubePlayer($("lpYtMount"));
let lpYtLoadedId = null;
let lpVol = Math.max(0, Math.min(100, +store.get("wr_lp_vol", "18")));
const engine = new SyncEngine(() => net.serverNow());
// 파일 영상을 직접 갖고 있지 않은 사람은 파일을 연 사람의 화면을 실시간으로 받아 봅니다 (live.js)
const lp = new LivePlayer($("live"), () => ({ pos: engine.target ? engine.expected() : 0, playing: !!(engine.target && engine.target.playing) }));
const live = new LiveShare(net);
const stream = new FileStream(net);
const voice = new VoiceChat(net);
const cinemaAudio = new CinemaAudioEngine();
let ytCcTrackPref = store.get("wr_ytcc_track", "auto");
let ytCcTransPref = store.get("wr_ytcc_trans", "");
let ytCcSizePref  = Math.max(-1, Math.min(3, Math.round(Number(store.get("wr_ytcc_size", "0")) || 0)));
let ytCcState = { on: S.ytCC, trackKey: ytCcTrackPref, translate: ytCcTransPref, fontSize: ytCcSizePref, tracks: [] };
yp.setCaptionOptions({ on: S.ytCC, trackKey: ytCcTrackPref, translate: ytCcTransPref, fontSize: ytCcSizePref });
yp.on("captions", (st) => { ytCcState = st || ytCcState; paintCcPop(); paintSubUi(); });
let ytQualPref = store.get("wr_yt_qual", "auto");
if (ytQualPref === "highres") ytQualPref = "hd2160";
let ytQualState = { selected: ytQualPref, current: "auto", levels: [] };
yp.setQuality(ytQualPref);
let liveSrcQual = store.get("wr_live_src_qual", "high");
if (!LIVE_QUALITY_PRESETS[liveSrcQual]) liveSrcQual = "high";
live.sourceQuality = liveSrcQual;
let liveViewQual = store.get("wr_live_view_qual", "high");
if (!LIVE_QUALITY_PRESETS[liveViewQual]) liveViewQual = "high";
live.viewQuality = liveViewQual;
yp.on("quality", (q) => { ytQualState = q || ytQualState; paintQualityUi(); });
let player = null;                                 // 지금 쓰는 플레이어(vp 또는 yp)
let autoSlideTimer = null;
let curSlideNotes = "";
const slides = new SlideViewer($("pres"), {
  onTotal(total) {
    if (S.media && S.media.kind === "slides") {
      S.media.total = total;
      net.act("slide_meta", { v: S.media.v, total }, true);
      updatePlayerUi();
    }
  },
  onNotes(txt) {
    curSlideNotes = txt || "";
    const has = !!curSlideNotes;
    if ($("pNotes")) $("pNotes").hidden = !(S.media && S.media.kind === "slides" && has);
    if ($("presNotesBody")) $("presNotesBody").textContent = curSlideNotes;
    if (!has && $("presNotes")) $("presNotes").hidden = true;
  },
  onReady() {
    screenEl.classList.add("playing");
    updatePlayerUi();
  },
  onError(msg) {
    toast(msg || "발표 자료를 불러오지 못했어요", 3500);
  },
});
function stopAutoSlide() {
  if (autoSlideTimer) { clearInterval(autoSlideTimer); autoSlideTimer = null; }
}
let theater = null;

function setScreenMode(mode) {                     // 'none' | 'video' | 'yt' | 'live' | 'pres'
  screenEl.classList.toggle("is-video", mode === "video");
  screenEl.classList.toggle("is-yt", mode === "yt");
  screenEl.classList.toggle("is-live", mode === "live");
  screenEl.classList.toggle("is-pres", mode === "pres");
  document.body.classList.toggle("is-pres", mode === "pres");
  if (mode === "video") {
    cinemaAudio.detachStream();
    cinemaAudio.attachVideo($("vid"));
  } else if (mode !== "live") {
    cinemaAudio.detachStream();
  }
  if (theater) theater.setVideoScreen(mode === "video" ? $("vid") : mode === "live" ? $("live") : null);
  try { paintAudioEmbedNotice(); } catch (_) {}
}
function idle(title, sub) {
  const th = (theater && theater.themeKey) || S.theme;
  if (th === "imax" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "IMAX GT";
    $("idleSub").textContent = "";
  } else if (th === "chanel" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "CHANEL";
    $("idleSub").textContent = "AND CINEMA";
  } else if (th === "sphere" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "SPHERE";
    $("idleSub").textContent = "IMMERSIVE DOME CINEMA";
  } else if (th === "frutiger" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "FRUTIGER AERO";
    $("idleSub").textContent = "OPEN SKY GLASS PAVILION";
  } else if (th === "nostalgia" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "NOSTALGIACORE";
    $("idleSub").textContent = "CLOSED PLAYHALL · LATE 90s MALL";
  } else if (th === "dreamcore" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "DREAMCORE";
    $("idleSub").textContent = "ENDLESS MEADOW · TWILIGHT HORIZON";
  } else if (th === "y2k" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "Y2K · 2003";
    $("idleSub").textContent = "SOFT GIRL · PASTEL GINGHAM ROOM";
  } else if (th === "again2016" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "AGAIN 2016";
    $("idleSub").textContent = "OVERCAST SPRING STREET · 2012–2016";
  } else if (th === "wallgirl" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "GLAM · 2006";
    $("idleSub").textContent = "2000s LOTTERIA WALL-GIRL CORE LOUNGE";
  } else if (th === "hk94" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "HONG KONG · 1994";
    $("idleSub").textContent = "MIDNIGHT EXPRESS · KOWLOON CORRIDOR";
  } else if (th === "y2k_future" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "MILLENNIUM · 2000";
    $("idleSub").textContent = "Y2K FUTURISM · LIQUID CHROME ATRIUM";
  } else if (th === "starwars" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "STAR WARS";
    $("idleSub").textContent = "ORBITAL BATTLEFRONT · COMMAND BRIDGE";
  } else if (th === "dragoninn" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "GOODBYE, DRAGON INN";
    $("idleSub").textContent = "FU-HO GRAND THEATER · TAIPEI 2003";
  } else if (th === "mallsoft" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "MALLSOFT · 1988";
    $("idleSub").textContent = "SUNSET GALLERIA · ATRIUM CONCOURSE";
  } else if (th === "twinpeaks" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "THE RED ROOM";
    $("idleSub").textContent = "TWIN PEAKS · BLACK LODGE WAITING ROOM";
  } else if (th === "poolcore" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "POOLCORE · LIMINAL";
    $("idleSub").textContent = "INDOOR TILED POOLROOM · SUBMERGED HALL";
  } else if (th === "kdept89" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "SEOUL · 1989";
    $("idleSub").textContent = "KOREAN DEPARTMENT STORE · 5F ELECTRONICS";
  } else if (th === "kmart90" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "KOREA MART · 1995";
    $("idleSub").textContent = "1990s WAREHOUSE HYPERMARKET · AISLE 3";
  } else if (th === "allianz" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "ALLIANZ ARENA";
    $("idleSub").textContent = "MÜNCHEN · 75,024 CAPACITY STADIUM";
  } else if (th === "hogwarts" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "THE GREAT HALL";
    $("idleSub").textContent = "HOGWARTS SCHOOL OF WITCHCRAFT AND WIZARDRY";
  } else if (th === "starklab" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "STARK INDUSTRIES";
    $("idleSub").textContent = "AVENGERS TOWER · R&D WORKSHOP LAB-01";
  } else if (th === "jackrabbit" && (title === "온라인 시네마" || title === "상영 대기 중")) {
    $("idleTitle").textContent = "JACK RABBIT SLIM'S";
    $("idleSub").textContent = "PULP FICTION · 1950s DINER & TWIST CONTEST";
  } else {
    $("idleTitle").textContent = title;
    $("idleSub").textContent = sub;
  }
  screenEl.classList.remove("playing");
}

[vp, yp, lp].forEach((p) => {
  p.on("ready", () => {
    if (p !== player) return;
    screenEl.classList.add("playing");
    if (S.localSolo && p === vp) {
      const v = $("vid");
      S.localSolo.width = v.videoWidth || S.localSolo.width;
      S.localSolo.height = v.videoHeight || S.localSolo.height;
      S.localSolo.is4k = S.localSolo.width >= 3840 || S.localSolo.height >= 2160;
      if (theater) theater.set4kMode(S.localSolo.is4k || S.localSolo.width >= 2560);
      vp.setRate(S.localSolo.rate || 1);
      paintRoomBar();
      updatePlayerUi();
      return;
    }
    engine.tick();
    updatePlayerUi();
  });
  p.on("ended", () => {
    if (p !== player) return;
    if (S.localSolo) { updatePlayerUi(); return; }
    if (S.endedSent) return;
    S.endedSent = true;
    net.act("ended", { pos: p.duration() }, true);
  });
  p.on("error", (m) => {
    if (p !== player) return;
    if (p === vp && S.streaming) { fallbackLive(); return; }
    notice("재생할 수 없어요", m, [{ label: "영상 다시 고르기", gold: true, fn: () => openDialog("file") }, { label: "닫기" }]);
  });
  p.on("warn", (m) => toast(m, 6000));
  p.on("blocked", () => needGesture());
  p.on("title", (t) => { if (p === player && S.media && !S.media.title) { S.media.title = t; paintRoomBar(); } });
});
engine.on("blocked", () => needGesture());

let gestureShown = false;
function needGesture() {
  if (gestureShown) return;
  gestureShown = true;
  notice("함께 재생하려면 눌러 주세요", "브라우저가 소리 있는 자동 재생을 막았어요. 버튼을 누르면 바로 같이 재생돼요.",
    [{ label: "▶ 재생 참여", gold: true, fn: () => { gestureShown = false; cinemaAudio.ensure(); cinemaAudio.resume(); if (player) player.play(); if (ytDual.active && ytAudEl) ytAudEl.play().catch(() => {}); engine.tick(); } }]);
}

/* ── 영상 적용 ── */
// 유튜브 시네마 음향 확장 배포 주소 (추후 Chrome 웹 스토어 링크로 이 한 줄만 교체하면 됩니다)
const YT_AUDIO_EXT_URL = "/watchroom/filmic-cinema-audio-ext.zip";
const YT_DUAL_AUTO_ENABLED = false; // Render 클라우드 IP 봇 차단 방지 — 기본은 확장 프로그램 안내 방식

function detectAudioExtEnv() {
  const ua = navigator.userAgent || "";
  const isMobile = /Android|iPhone|iPad|iPod|Mobi/i.test(ua);
  const isEdge = /Edg\//i.test(ua);
  const isWhale = /Whale\//i.test(ua);
  const isChromium = !isMobile && /(Chrome|Chromium|Edg|Whale|OPR|Vivaldi)\//i.test(ua);
  const extPage = isEdge ? "edge://extensions" : (isWhale ? "whale://extensions" : "chrome://extensions");
  return { isMobile, isChromium, extPage };
}

/* ── 전용 크롬 확장(tabCapture) 시네마 음향 실시간 브리지 (방법 B: 차단 0% · 새 창 없음) ── */
const extAudio = {
  installed: false,
  active: false,
  _lastListenerAt: 0,

  pushConfig() {
    if (!this.active) return;
    const inLounge = !!(theater && theater.zone === "lounge");
    const isYt = !!(S.media && S.media.kind === "youtube" && !S.localSolo);
    const playingNow = S.localSolo ? vp.playing() : !!(engine.target && engine.target.playing);
    // 유튜브 재생(극장 내부) + 테스트 미실행일 때만 확장 DSP 적용, 그 외(로컬 영상·라운지 LP·스피커 테스트)엔 원음 바이패스
    const bypass = inLounge || !isYt || spTestRunning || unfoldRunning;
    window.postMessage({
      tag: "fa-ext-config",
      cfg: { ...audioCfg, eq: { ...(audioCfg.eq || DEFAULT_AUDIO.eq) } },
      opts: { inLounge, playing: playingNow },
      bypass,
    }, "*");
  },

  pushListener(x, y, z, yaw, pitch) {
    if (!this.active) return;
    const now = performance.now();
    if (now - this._lastListenerAt < 120) return;
    this._lastListenerAt = now;
    window.postMessage({ tag: "fa-ext-listener", pos: [x, y, z, yaw, pitch] }, "*");
  },

  _fsReqSeq: 0,
  _fsWaiters: new Map(),
  setFullscreen(enter) {
    if (!this.installed) return Promise.resolve({ ok: false });
    const reqId = ++this._fsReqSeq;
    return new Promise((resolve) => {
      const to = setTimeout(() => {
        this._fsWaiters.delete(reqId);
        resolve({ ok: false });
      }, 900);
      this._fsWaiters.set(reqId, (res) => {
        clearTimeout(to);
        resolve(res);
      });
      window.postMessage({ tag: "fa-ext-fullscreen", reqId, enter }, "*");
    });
  },
};

window.addEventListener("message", (e) => {
  if (e.source !== window || !e.data) return;
  if (e.data.tag === "fa-ext-fullscreen-res") {
    const fn = extAudio._fsWaiters.get(e.data.reqId);
    if (fn) {
      extAudio._fsWaiters.delete(e.data.reqId);
      fn({ ok: !!e.data.ok, fullscreen: !!e.data.fullscreen });
    }
    return;
  }
  if (e.data.tag === "fa-ext-win-state-res") {
    if (extFullscreen !== !!e.data.fullscreen) {
      extFullscreen = !!e.data.fullscreen;
      try { syncFullscreenUi(); } catch (_) {}
    }
    return;
  }
  if (e.data.tag !== "fa-ext-status") return;
  const wasActive = extAudio.active;
  extAudio.installed = !!e.data.installed;
  extAudio.active = !!e.data.active;
  if (extAudio.active) {
    // 확장이 켜지면 서버 오디오 분리(ytDual)를 중단하고 확장 DSP 로 전환
    if (typeof ytDual !== "undefined" && (ytDual.active || ytDual.loading || ytDual.failed)) {
      ytDual.stop(false);
    }
    extAudio.pushConfig();
    if (theater) {
      extAudio._lastListenerAt = 0;
      extAudio.pushListener(theater.cam.x, theater.cam.y, theater.cam.z, theater.me.yaw, theater.me.pitch);
    }
    if (!wasActive) toast("시네마 음향 확장이 연결됐어요 — 유튜브에도 입체 음향이 적용됩니다", 2600);
  } else if (wasActive) {
    toast("시네마 음향 확장 연결을 해제했어요", 1800);
  }
  try { applyVolume(); } catch (_) {}
  try { paintAudioEmbedNotice(); } catch (_) {}
});
setTimeout(() => window.postMessage({ tag: "fa-ext-ping" }, "*"), 200);

/* ── 유튜브 듀얼 싱크 시네마 음향 엔진 (방법 A: 유튜브 4K 무음 영상 + 서버 오디오 프록시 → cinemaAudio DSP) ── */
const ytAudEl = $("ytAud");
const ytDual = {
  active: false,
  loading: false,
  failed: false,
  vid: "",
  reason: "",
  via: "",
  token: 0,
  timer: null,
  lastHardSeek: 0,
  stallSince: 0,

  wantsDsp() {
    if (!YT_DUAL_AUTO_ENABLED || extAudio.active) return false;
    return !!(S.media && S.media.kind === "youtube" && !S.localSolo && audioCfg.enabled !== false && audioCfg.preset !== "original");
  },

  stop(keepReason = false) {
    this.token++;
    this.active = false;
    this.loading = false;
    this.stallSince = 0;
    if (!keepReason) { this.failed = false; this.reason = ""; this.vid = ""; this.via = ""; }
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (ytAudEl) {
      try { ytAudEl.pause(); } catch (_) {}
      ytAudEl.oncanplay = ytAudEl.onerror = ytAudEl.onwaiting = ytAudEl.onplaying = null;
      try { ytAudEl.removeAttribute("src"); ytAudEl.load(); } catch (_) {}
    }
    try { applyVolume(); } catch (_) {}
    try { paintAudioEmbedNotice(); } catch (_) {}
  },

  fallback(reason) {
    const vidKeep = this.vid;
    this.stop(true);
    this.vid = vidKeep;
    this.failed = true;
    this.reason = reason || "유튜브 서버 제한으로 원본 사운드로 재생 중이에요";
    try { applyVolume(); } catch (_) {}
    try { paintAudioEmbedNotice(); } catch (_) {}
  },

  async attach(vid) {
    if (!vid || !ytAudEl) return;
    if (!this.wantsDsp()) { this.stop(false); return; }
    if ((this.active || this.loading) && this.vid === vid) return;

    this.stop(false);
    const tok = ++this.token;
    this.vid = vid;
    this.loading = true;
    this.failed = false;
    this.reason = "";
    paintAudioEmbedNotice();

    try {
      const res = await fetch("/api/watch/yt-audio-check/" + encodeURIComponent(vid));
      const d = await res.json().catch(() => null);
      if (tok !== this.token) return;
      if (!res.ok || !d || !d.ok || !d.url) {
        this.fallback((d && d.error) || "이 영상은 유튜브 서버 제한으로 원본 사운드로 재생돼요");
        return;
      }
      this.via = d.via || "";

      cinemaAudio.ensure();
      cinemaAudio.resume();
      cinemaAudio.attachVideo(ytAudEl);
      ytAudEl.volume = 1.0;
      ytAudEl.muted = false;
      ytAudEl.playbackRate = (engine.target && engine.target.rate) || 1;

      const readyOk = await new Promise((resolve) => {
        let settled = false;
        const done = (ok) => { if (!settled) { settled = true; clearTimeout(to); resolve(ok); } };
        const to = setTimeout(() => done(false), 9500);
        ytAudEl.oncanplay = () => done(true);
        ytAudEl.onerror = () => done(false);
        ytAudEl.src = d.url;
        try { ytAudEl.load(); } catch (_) {}
      });

      if (tok !== this.token) return;
      if (!readyOk) {
        this.fallback("오디오 스트림 응답이 지연되어 유튜브 원본 사운드로 재생해요");
        return;
      }

      ytAudEl.onerror = () => {
        if (tok === this.token && this.active) {
          this.fallback("오디오 스트림 연결이 끊어져 유튜브 원본 사운드로 전환했어요");
        }
      };
      ytAudEl.onwaiting = () => { if (tok === this.token && !this.stallSince) this.stallSince = performance.now(); };
      ytAudEl.onplaying = () => { if (tok === this.token) this.stallSince = 0; };

      this.loading = false;
      this.active = true;
      this.lastHardSeek = 0;
      const startT = Math.max(0, yp.time() || (engine.target ? engine.expected() : 0) || 0);
      try { if (Number.isFinite(startT)) ytAudEl.currentTime = startT; } catch (_) {}

      applyVolume();
      paintAudioEmbedNotice();
      this._syncTick();
      this.timer = setInterval(() => this._syncTick(), 180);
      toast("유튜브에 시네마 음향 프로세싱을 연결했어요", 2200);
    } catch (_) {
      if (tok === this.token) this.fallback("유튜브 오디오 연결에 실패해 원본 사운드로 재생해요");
    }
  },

  syncMode() {
    if (!S.media || S.media.kind !== "youtube" || S.localSolo) {
      if (this.active || this.loading || this.failed) this.stop(false);
      return;
    }
    if (this.wantsDsp()) {
      if (!this.active && !this.loading && (!this.failed || this.vid !== S.media.id)) {
        this.attach(S.media.id);
      }
    } else if (this.active || this.loading) {
      this.stop(false);
    }
  },

  _syncTick() {
    if (!this.active || !ytAudEl || !S.media || S.media.kind !== "youtube") return;
    if (!this.wantsDsp()) { this.stop(false); return; }

    const nowMs = performance.now();
    const ytPlaying = yp.playing();
    const ytBuf = yp.buffering();
    const ytT = yp.time();
    const baseRate = (engine.target && engine.target.rate) || 1;
    const inLounge = !!(theater && theater.zone === "lounge");

    yp.setMuted(true);

    if (ytPlaying && !ytBuf) {
      if (ytAudEl.paused) {
        if (Math.abs((ytAudEl.currentTime || 0) - ytT) > 0.22) {
          try { ytAudEl.currentTime = Math.max(0, ytT + 0.04); } catch (_) {}
          this.lastHardSeek = nowMs;
        }
        ytAudEl.playbackRate = baseRate;
        cinemaAudio.resume();
        const pr = ytAudEl.play();
        if (pr && pr.catch) pr.catch(() => {});
      }

      if (this.stallSince && nowMs - this.stallSince > 6500) {
        this.fallback("오디오 버퍼링이 길어져 유튜브 원본 사운드로 전환했어요");
        return;
      }

      const drift = (ytAudEl.currentTime || 0) - ytT;
      if (Math.abs(drift) > 0.38 && nowMs - this.lastHardSeek > 1200) {
        try { ytAudEl.currentTime = Math.max(0, ytT + 0.04); } catch (_) {}
        ytAudEl.playbackRate = baseRate;
        this.lastHardSeek = nowMs;
      } else if (Math.abs(drift) > 0.06) {
        const adj = Math.max(-0.08, Math.min(0.08, -drift * 0.45));
        ytAudEl.playbackRate = baseRate * (1 + adj);
      } else if (ytAudEl.playbackRate !== baseRate) {
        ytAudEl.playbackRate = baseRate;
      }
      ytAudEl.muted = inLounge;
    } else {
      this.stallSince = 0;
      if (!ytAudEl.paused) {
        try { ytAudEl.pause(); } catch (_) {}
      }
      if (!ytBuf && Math.abs((ytAudEl.currentTime || 0) - ytT) > 0.35) {
        try { ytAudEl.currentTime = Math.max(0, ytT); } catch (_) {}
      }
    }
  },
};

["pointerdown", "keydown"].forEach((ev) => {
  window.addEventListener(ev, () => {
    if (ytDual.active && ytAudEl && yp.playing() && ytAudEl.paused) {
      cinemaAudio.resume();
      ytAudEl.play().catch(() => {});
    }
  }, { passive: true });
});

async function applyMedia(media, play) {
  S.roomMediaCache = { media, play: play || S.play };
  if (S.localSolo) {
    S.media = media;
    S.play = play || S.play;
    return;
  }
  S.endedSent = false;
  S.media = media;
  S.play = play || S.play;
  engine.setTarget(null);
  hideNotice();
  gestureShown = false;
  ytDual.stop(false); vp.unload(); yp.unload(); lp.unload();
  theater && theater.setSubtitles([]);
  slides.unload(); stopAutoSlide();
  if ($("presNotes")) $("presNotes").hidden = true;
  live.stopWatch(); live.stopSource();
  stopStreaming(); stream.stopServe();
  player = null; engine.attach(null);
  theater && theater.setPlaying(false);
  paintRoomBar();

  if (!media) {
    S.localFile = null;
    setScreenMode("none");
    if (S.lightLevel < 100 && !(S.schedule && !S.schedule.started)) setLightLevel(100);
    idle("상영 대기 중", canControl() ? "하단 영상 · 발표 메뉴에서 상영할 콘텐츠를 선택하세요" : "상영이 시작되면 화면이 자동으로 켜집니다");
    updatePlayerUi();
    syncMkvProbe();
    return;
  }

  if (media.kind === "youtube") {
    setScreenMode("yt");
    idle("유튜브를 불러오는 중…", "");
    player = yp; engine.attach(yp);
    yp.load(media.id, media.start || 0);
    if (ytDual.wantsDsp()) ytDual.attach(media.id);
  } else if (media.kind === "url") {
    setScreenMode("video");
    idle("영상을 불러오는 중…", media.title || "");
    player = vp; engine.attach(vp);
    vp.loadUrl(media.url);
  } else if (media.kind === "file") {
    const lf = S.localFile;
    if (lf && lf.file.name === media.name && lf.file.size === media.size) {
      lf.v = media.v;
      playLocalFile(lf.file);
    } else {
      S.localFile = null;
      watchStream();
    }
  } else if (media.kind === "slides") {
    setScreenMode("pres");
    slides.load(code, media);
    theater && theater.setPlaying(true);
    updatePlayerUi();
    syncMkvProbe();
    return;
  }
  engine.setTarget(S.play);
  theater && theater.setPlaying(true);
  autoDimForCinemaMedia();
  updatePlayerUi();
  syncMkvProbe();
}

/* ── 파일 영상: 내 파일로 재생 / 실시간으로 받아 보기 ── */
const pickMatchFile = () => { $("fileIn").dataset.mode = "match"; $("fileIn").click(); };

function playLocalFile(file) {
  setScreenMode("video");
  player = vp; engine.attach(vp);
  vp.loadFile(file);
  ensureSource();
}

/* 내가 파일을 갖고 있으면 다른 사람들에게 보내는 쪽이 됩니다.
   보통은 파일을 연 사람이 보내고, 그 사람이 나갔을 때만 같은 파일을 가진 사람이 이어받습니다. */
function ensureSource() {
  const m = S.media;
  if (!m || m.kind !== "file" || !S.localFile || !S.me) return;
  if (m.by === S.me.uid) { startSending(m.v); return; }
  if ((!m.by || !S.members.has(m.by)) && LiveShare.canSend($("vid"))) net.act("source", { v: m.v }, true);
}

/* 파일을 갖고 보내는 쪽: 조각 스트리밍이 기본, 화면 보내기(live)는 파일을 직접 못 트는 사람을 위한 예비 */
function startSending(v) {
  stream.serve(v, S.localFile.file);
  live.startSource(v, $("vid"));
}

function stopStreaming() {
  S.streaming = false;
  vp.streaming = false;
  stream.close();
}

/* 파일 없는 사람: 원본 파일을 필요한 만큼씩 받아 내 브라우저에서 재생 */
async function watchStream() {
  const m = S.media;
  if (!m || m.kind !== "file") return;
  if (!FileStream.supported() || !(m.by && S.me && m.by !== S.me.uid && S.members.has(m.by))) { watchLive(); return; }
  stopStreaming();
  setScreenMode("video");
  player = vp; engine.attach(vp);
  S.streaming = vp.streaming = true;
  idle("스트리밍 연결 중…", `「${m.name}」`);
  const by = m.by;
  const tok = S.streamTok = (S.streamTok || 0) + 1;
  const stale = () => S.streamTok !== tok || S.media !== m || m.by !== by || player !== vp || !S.streaming || S.localFile;
  try {
    const url = await stream.open(m.v, by, m.size, m.name);
    if (stale()) return;
    vp.loadUrl(url, { video: true });
    // 휴대폰 브라우저가 mkv 를 열지도 못하고 오류도 안 내는 경우를 위해, 일정 시간 안에 준비가 안 되면 화면 전송으로 바꿉니다
    setTimeout(() => { if (!stale() && !vp.ready) fallbackLive(); }, 15000);
  } catch (e) {
    console.warn("stream", e);
    if (!stale()) fallbackLive();
  }
}

/* 연결이 안 되거나 이 브라우저가 파일의 코덱을 못 풀면(또는 저화질 스트리밍 선택 시) 화면 받아 보기로 전환 */
function fallbackLive(silent = false) {
  stopStreaming();
  vp.unload();
  screenEl.classList.remove("playing");
  if (!silent) toast("이 기기에서 원본 영상을 못 풀어서, 파일을 연 사람의 화면을 받아 보는 방식으로 바꿔요", 6000);
  watchLive();
  engine.setTarget(S.play);
  paintQualityUi();
}

function watchLive() {
  const m = S.media;
  if (!m || m.kind !== "file") return;
  setScreenMode("live");
  player = lp; engine.attach(lp);
  lp.setDuration(m.duration || 0);
  if (m.by && S.me && m.by !== S.me.uid && S.members.has(m.by)) {
    const who = S.members.get(m.by);
    idle("영상을 받아오는 중…", `${who ? who.name + " 님의 " : ""}「${m.name}」`);
    live.watch(m.v, m.by);
  } else {
    noSource();
  }
}

function noSource() {
  const m = S.media;
  if (!m || (player !== lp && !S.streaming)) return;
  if (S.streaming) { stopStreaming(); vp.unload(); setScreenMode("live"); player = lp; engine.attach(lp); }
  live.stopWatch();
  lp.unload();
  screenEl.classList.remove("playing");
  idle("영상을 보내 줄 사람이 없어요", `「${m.name}」을(를) 연 사람이 나갔어요`);
  notice("파일을 연 사람이 나갔어요",
    "같은 파일을 가진 사람이 방에 있으면 자동으로 이어서 보내 줘요. 내 컴퓨터에 같은 파일이 있다면 직접 골라서 볼 수도 있어요.",
    [{ label: "내 파일 고르기", gold: true, fn: pickMatchFile }, { label: "닫기" }]);
}

live.on("stream", (st) => { if (player === lp) { lp.setStream(st); cinemaAudio.attachStream(st, $("live")); applyVolume(); } });
live.on("count", () => paintRoomBar());
live.on("unsupported", () => toast("이 브라우저는 다른 사람에게 영상을 보낼 수 없어요. Chrome · Edge 로 열어야 파일 없는 사람도 같이 볼 수 있어요", 9000));
live.on("state", (d) => {
  if (player !== lp || !S.media) return;
  const m = S.media;
  if (d.state === "connecting") return;
  if (d.state === "connected") { if (!$("notice").hidden && $("noticeTitle").dataset.live) hideNotice(); return; }
  if (d.state === "retry") {
    if (!lp.ready) $("idleSub").textContent = "연결을 다시 시도하는 중…";
    else toast("연결이 불안정해서 다시 연결하는 중…", 3000);
    return;
  }
  if (d.state === "nosrc" && d.reason === "left") { noSource(); return; }
  const title = d.state === "nosrc" ? "보내는 쪽 브라우저가 지원하지 않아요" : "영상을 받지 못했어요";
  const body = d.state === "nosrc"
    ? "파일을 연 사람의 브라우저(Safari 등)는 영상을 보낼 수 없어요. 그 사람이 Chrome · Edge 로 다시 열거나, 같은 파일을 직접 골라 주세요."
    : "파일을 연 사람과 연결되지 않았어요. 회사·학교 인터넷처럼 막힌 곳이면 연결이 안 될 수 있어요. 다시 시도하거나, 같은 파일이 있으면 직접 골라 주세요.";
  if (!lp.ready) idle(title, m.name);
  notice(title, body, [
    ...(d.state === "failed" ? [{ label: "다시 연결", gold: true, fn: () => { idle("영상을 받아오는 중…", m.name); live.retryNow(); } }] : []),
    { label: "내 파일 고르기", fn: pickMatchFile }, { label: "닫기" }]);
  $("noticeTitle").dataset.live = "1";
});

function useFileForMedia(file) {
  const m = S.media;
  if (!m || m.kind !== "file") return false;
  const same = file.size === m.size;
  const go = () => {
    S.localFile = { file, v: m.v };
    syncMkvProbe();
    hideNotice();
    live.stopWatch(); lp.unload(); stopStreaming();
    screenEl.classList.remove("playing");
    idle("불러오는 중…", file.name);
    playLocalFile(file);
    engine.setTarget(S.play);
    theater && theater.setPlaying(true);
  };
  if (same) { go(); return true; }
  notice("다른 파일 같아요",
    `방에서 쓰는 파일은 ${fmtSize(m.size)}인데 고른 파일은 ${fmtSize(file.size)}이에요. 버전이 다르면 장면이 어긋날 수 있어요.`,
    [{ label: "그래도 재생", gold: true, fn: go }, { label: "다른 파일", fn: () => { $("fileIn").dataset.mode = "match"; $("fileIn").click(); } }, { label: "취소" }]);
  return false;
}

/* 내가 영상을 새로 열 때 (방장 또는 모두 허용 방) */
async function openFileAsNew(file) {
  $("fileErr").textContent = "";
  // 먼저 내 브라우저가 재생할 수 있는지 확인합니다. 안 되는 파일을 방에 알리면 모두가 못 보니까요.
  const probe = document.createElement("video");
  const url = URL.createObjectURL(file);
  const ok = await new Promise((res) => {
    const t = setTimeout(() => res("timeout"), 6000);
    probe.onloadedmetadata = () => { clearTimeout(t); res({ dur: probe.duration, w: probe.videoWidth }); };
    probe.onerror = () => { clearTimeout(t); res(null); };
    probe.preload = "metadata";
    probe.src = url;
  });
  URL.revokeObjectURL(url);
  if (!ok) {
    $("fileErr").textContent = "이 브라우저가 이 파일을 열지 못해요. 형식이나 코덱(HEVC · AC3 · DTS 등)이 맞지 않을 수 있어요. H.264/AAC mp4 로 변환하거나 Chrome · Edge 로 열어 보세요.";
    return;
  }
  if (ok !== "timeout" && !ok.w) {
    $("fileErr").textContent = "영상 화면을 읽지 못했어요. 소리만 있는 파일이거나 코덱이 맞지 않을 수 있어요.";
    return;
  }
  S.localFile = { file, v: null };
  syncMkvProbe();
  clearLocalSoloState();
  const r = await net.act("load", { kind: "file", name: file.name, size: file.size, duration: ok === "timeout" ? 0 : ok.dur });
  if (r.ok) $("openDlg").close();
}

function formatResTag(w, h) {
  if (!(w > 0 && h > 0)) return "원본";
  if (w >= 3840 || h >= 2160) return `4K UHD (${w}×${h})`;
  if (w >= 2560 || h >= 1440) return `QHD (${w}×${h})`;
  if (w >= 1920 || h >= 1080) return `1080p (${w}×${h})`;
  return `${w}×${h}`;
}

function clearLocalSoloState() {
  if (!S.localSolo) return;
  S.localSolo = null;
  if (theater) theater.set4kMode(false);
  paintFileModeUi();
}

/* 개인 파일 재생 (송출·캡처 없이 내 기기 하드웨어 디코더로 최대 4K UHD 재생) */
async function openPersonalLocalFile(file) {
  $("fileErr").textContent = "";
  const probe = document.createElement("video");
  const url = URL.createObjectURL(file);
  const ok = await new Promise((res) => {
    const t = setTimeout(() => res("timeout"), 8000);
    probe.onloadedmetadata = () => { clearTimeout(t); res({ dur: probe.duration, w: probe.videoWidth, h: probe.videoHeight }); };
    probe.onerror = () => { clearTimeout(t); res(null); };
    probe.preload = "metadata";
    probe.src = url;
  });
  URL.revokeObjectURL(url);
  if (!ok) {
    $("fileErr").textContent = "이 브라우저가 이 4K/영상 파일의 코덱을 열지 못해요. Chrome · Edge 최신 버전을 사용하거나 H.264/HEVC/VP9/AV1(AAC) 파일인지 확인해 주세요.";
    return;
  }
  if (ok !== "timeout" && !ok.w) {
    $("fileErr").textContent = "영상 화면을 읽지 못했어요. 소리만 있는 파일이거나 브라우저가 지원하지 않는 비디오 코덱일 수 있어요.";
    return;
  }
  const w = ok === "timeout" ? 0 : (ok.w || 0);
  const h = ok === "timeout" ? 0 : (ok.h || 0);
  const is4k = w >= 3840 || h >= 2160;
  if (!S.localSolo) S.roomMediaCache = { media: S.media, play: S.play };
  engine.setTarget(null);
  hideNotice();
  gestureShown = false;
  ytDual.stop(false); vp.unload(); yp.unload(); lp.unload();
  theater && theater.setSubtitles([]);
  slides.unload(); stopAutoSlide();
  if ($("presNotes")) $("presNotes").hidden = true;
  live.stopWatch(); live.stopSource();
  stopStreaming(); stream.stopServe();
  engine.attach(null);
  S.localSolo = { file, name: file.name, size: file.size, width: w, height: h, is4k, rate: 1 };
  setScreenMode("video");
  player = vp;
  if (theater) {
    theater.set4kMode(is4k || w >= 2560);
    theater.setPlaying(true);
  }
  autoDimForCinemaMedia();
  idle("개인 파일 불러오는 중…", file.name);
  vp.loadFile(file);
  syncMkvProbe();
  paintRoomBar();
  paintFileModeUi();
  updatePlayerUi();
  if ($("openDlg").open) $("openDlg").close();
  vp.play();
  toast(`개인 파일 재생 · ${formatResTag(w, h)} · 송출 꺼짐`, 3000);
}

function exitPersonalLocalMode() {
  if (!S.localSolo) return;
  clearLocalSoloState();
  const cached = S.roomMediaCache || { media: S.media, play: S.play };
  applyMedia(cached.media, cached.play);
  toast("개인 파일 재생을 종료하고 방 화면으로 돌아왔어요", 2200);
}

["play", "pause"].forEach((ev) => {
  $("vid").addEventListener(ev, () => { if (S.localSolo) updatePlayerUi(); });
});

/* ── 자막 ── */
const activeSub = () => (S.local && S.ccOn ? { track: S.local.track, offset: 0 } : (S.shared && S.ccOn ? { track: S.shared.track, offset: S.shared.offset || 0 } : null));
let subMode = store.get("wr_submode", "screen") === "hud" ? "hud" : "screen";
let subSize = +store.get("wr_subsz", "24");
let lastSubHtml = "";
function renderSubs() {
  const el = $("subs");
  const a = activeSub();
  let lines = [];
  if (a && player && player.ready) {
    const t = player.time() - a.offset - S.myOffset;
    lines = a.track.at(t) || [];
  }
  if (subMode === "screen" && theater) {
    theater.setSubtitles(lines, { size: subSize });
    if (lastSubHtml !== "") { el.innerHTML = ""; lastSubHtml = ""; }
    return;
  }
  if (theater) theater.setSubtitles([]);
  const html = lines.map((l) => `<span class="row1"><span class="l">${cueHtml(l)}</span></span>`).join("");
  if (html !== lastSubHtml) { el.innerHTML = html; lastSubHtml = html; }
}
setInterval(renderSubs, 100);

function setSubFromCues(cues, name, shareToRoom) {
  S.local = { name, track: new SubTrack(cues) };
  S.ccOn = true;
  paintSubUi();
  if (shareToRoom && canControl()) {
    net.act("sub", { name, cues, offset: 0 }).then((r) => {
      if (r.ok) { S.local = null; paintSubUi(); toast("자막을 방 모두에게 공유했어요"); }
    });
  }
}

/* ── mkv 안 자막 ──
   mkv 를 열면 먼저 트랙 목록만 가볍게 훑습니다(앞 8MB 만 읽음). 불러오기를 누르면 그때 파일 전체를 한 번 읽어
   글자 자막 트랙을 모두 꺼내 두고, 트랙을 바꿔 고를 땐 다시 읽지 않습니다. 파일은 서버로 가지 않습니다. */
const MKV_RE = /\.(mkv|webm|mka)$/i;
const mkv = { file: null, tracks: [], full: false, busy: false, abort: null };

function syncMkvProbe() {
  const f = (S.localSolo && S.localSolo.file) || (S.localFile && S.localFile.file) || null;
  if (f !== mkv.file) probeMkvSubs(f);
}

async function probeMkvSubs(file) {
  if (mkv.abort) mkv.abort.abort();
  mkv.file = file; mkv.tracks = []; mkv.full = false; mkv.busy = false; mkv.abort = null;
  paintMkvBox();
  if (!file || !MKV_RE.test(file.name)) return;
  let r;
  try { r = await scanMkv(file, { listOnly: true }); } catch (e) { return; }
  if (mkv.file !== file) return;                       // 그 사이 다른 파일로 바뀜
  mkv.tracks = r.tracks;
  paintMkvBox();
  const n = r.tracks.filter((t) => t.supported).length;
  if (n) toast(`mkv 안에 자막 ${n}개가 있어요 — 「영상 · 자막」의 자막 탭에서 불러올 수 있어요`, 7000);
  else if (r.tracks.length) toast("이 mkv 의 자막은 그림 자막(PGS 등)이라 읽을 수 없어요. 자막 파일(srt · smi · ass)을 쓰세요", 7000);
}

function paintMkvBox() {
  const ts = mkv.tracks;
  $("mkvBox").hidden = !ts.length;
  if (!ts.length) { $("mkvTrack").textContent = ""; return; }
  const sel = $("mkvTrack");
  const prev = sel.value;
  sel.textContent = "";
  for (const t of ts) {
    const o = document.createElement("option");
    o.value = String(t.number); o.textContent = trackLabel(t); o.disabled = !t.supported;
    sel.appendChild(o);
  }
  const pick = ts.find((t) => t.supported && /^(kor|ko)/i.test(t.lang)) || ts.find((t) => t.supported && t.isDefault) || ts.find((t) => t.supported);
  const keep = ts.find((t) => String(t.number) === prev && t.supported);
  sel.value = keep ? prev : pick ? String(pick.number) : "";
  sel.disabled = mkv.busy || !pick;
  $("mkvLoad").disabled = !pick;
  $("mkvLoad").textContent = mkv.busy ? "취소" : "불러오기";
  if (!mkv.busy) $("mkvNote").textContent = pick ? (mkv.full ? "" : "처음 불러올 때 파일 전체를 한 번 읽어요 (큰 파일은 잠시 걸려요).") : "그림 자막(PGS · VobSub)뿐이라 읽을 수 없어요. 자막 파일(srt · smi · ass)을 쓰세요.";
}

$("mkvLoad").onclick = async () => {
  if (mkv.busy) { mkv.abort && mkv.abort.abort(); return; }
  const file = mkv.file;
  if (!file) return;
  const num = +$("mkvTrack").value;
  try {
    if (!mkv.full) {
      mkv.busy = true; mkv.abort = new AbortController();
      paintMkvBox();
      $("mkvBar").hidden = false; $("mkvBar").firstElementChild.style.width = "0%";
      $("mkvNote").textContent = "자막을 찾는 중…";
      const r = await scanMkv(file, { signal: mkv.abort.signal, onProgress: (p) => { $("mkvBar").firstElementChild.style.width = Math.round(p * 100) + "%"; } });
      if (mkv.file !== file) return;
      mkv.tracks = r.tracks; mkv.full = true;
    }
    const t = mkv.tracks.find((x) => x.number === num);
    if (!t || !t.cues.length) { $("mkvNote").textContent = "이 트랙에서 읽은 자막 줄이 없어요."; return; }
    setSubFromCues(t.cues, "mkv · " + trackName(t), $("subShare").checked);
    toast(`mkv 자막 ${t.cues.length}줄을 불러왔어요`);
    $("mkvNote").textContent = "";
  } catch (e) {
    if (mkv.file !== file) return;                      // 다른 파일로 바뀐 뒤의 취소·오류는 새 화면에 쓰지 않습니다
    if (e && e.name === "AbortError") $("mkvNote").textContent = "취소했어요.";
    else $("mkvNote").textContent = "mkv 에서 자막을 읽지 못했어요: " + (e && e.message ? e.message : "알 수 없는 오류");
  } finally {
    if (mkv.file === file) { mkv.busy = false; mkv.abort = null; $("mkvBar").hidden = true; paintMkvBox(); }
  }
};

async function loadSubFile(file) {
  $("subErr").textContent = "";
  if (file.size > 6e6) { $("subErr").textContent = "자막 파일이 너무 커요 (6MB 이하)"; return; }
  const buf = await file.arrayBuffer();
  const { text, enc } = decodeBytes(buf);
  const cues = parseSubtitle(text, file.name);
  if (!cues.length) { $("subErr").textContent = "자막 내용을 읽지 못했어요. srt · smi · vtt · ass 형식이 맞는지 확인해 주세요."; return; }
  setSubFromCues(cues, file.name, $("subShare").checked);
  $("subErr").textContent = "";
  toast(`자막 ${cues.length}줄을 불러왔어요 (${enc})`);
}

async function fetchSharedSub(meta) {
  if (!meta) { S.shared = null; paintSubUi(); return; }
  if (S.shared && S.shared.v === meta.v) { S.shared.offset = meta.offset; paintSubUi(); return; }
  const j = await net.getSub();
  if (!j || !j.ok) return;
  S.shared = { name: j.name, v: j.v, offset: j.offset || 0, track: new SubTrack(j.cues) };
  paintSubUi();
  if (!S.local) toast("공유된 자막이 켜졌어요: " + j.name);
}

function paintSubUi() {
  const a = S.local ? S.local.name + " (내 자막)" : S.shared ? S.shared.name + " (방 공유)" : "불러온 자막 없음";
  $("subName").textContent = a;
  const off = (S.shared && !S.local ? S.shared.offset || 0 : 0) + S.myOffset;
  $("subOffVal").textContent = (off >= 0 ? "+" : "") + off.toFixed(1) + "초";
  const ytMode = player === yp;
  $("pCC").classList.toggle("on", (ytMode && S.ytCC) || (!!(S.local || S.shared) && S.ccOn));
  $("pCC").title = ytMode ? "자막 켜기/끄기 (유튜브 자막 포함)" : "자막 켜기/끄기";
  $("subShareNote").textContent = canControl() ? "" : "(방장만 공유할 수 있어요)";
  $("subShare").disabled = !canControl();
  if ($("ccPop") && !$("ccPop").hidden) paintCcPop();
}

/* ── 사람 · 방 정보 화면 ── */
function paintRoomBar() {
  const title = S.title || "";
  $("roomTitle").textContent = title;
  if (S.localSolo) {
    $("roomMeta").textContent = `개인 재생 · ${formatResTag(S.localSolo.width, S.localSolo.height)} · ${S.localSolo.name}`;
  } else {
    const mt = S.media ? (S.media.title || (S.media.kind === "youtube" ? "유튜브" : "")) : "";
    $("roomMeta").textContent = mt ? "송출/재생: " + mt : "영상 없음";
  }
  $("peopleCount").textContent = S.members.size;
  document.title = (title ? title + " · " : "") + "온라인 시네마";
}

function paintPeople() {
  const ul = $("peopleList");
  ul.textContent = "";
  const list = [...S.members.values()].sort((a, b) => (b.uid === S.host) - (a.uid === S.host) || a.name.localeCompare(b.name));
  for (const m of list) {
    const li = document.createElement("li");
    const dot = document.createElement("span"); dot.className = "dot"; dot.style.background = AVATAR_COLORS[m.color % AVATAR_COLORS.length];
    const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = m.name + (S.me && m.uid === S.me.uid ? " (나)" : "");
    li.append(dot, nm);
    if (m.uid === S.host) { const t = document.createElement("span"); t.className = "tag"; t.textContent = "방장"; li.appendChild(t); }
    if (m.seat >= 0) {
      const s = document.createElement("span"); s.className = "seat"; const p = seatPose(m.seat);
      const seatTxt = p.zone === "lounge" ? (p.row === 0 ? "라운지 롱 테이블" : `라운지 ${p.row}번 테이블`) : `${p.row + 1}줄 ${p.col + 1}번`;
      s.textContent = m.mic ? `${seatTxt} · 마이크 켜짐` : seatTxt;
      li.appendChild(s);
    } else if (m.zone === "lounge" || m.mic) {
      const s = document.createElement("span"); s.className = "seat";
      s.textContent = m.zone === "lounge" ? (m.mic ? "라운지 · 마이크 켜짐" : "라운지") : "상영관 · 마이크 켜짐";
      li.appendChild(s);
    }
    if (isHost() && S.me && m.uid !== S.me.uid) {
      const b1 = document.createElement("button"); b1.className = "chip"; b1.textContent = "방장 넘기기";
      b1.onclick = () => { if (confirm(`${m.name} 님에게 방장을 넘길까요?`)) net.act("transfer", { uid: m.uid }); };
      const b2 = document.createElement("button"); b2.className = "chip"; b2.textContent = "내보내기";
      b2.onclick = () => { if (confirm(`${m.name} 님을 내보낼까요?`)) net.act("kick", { uid: m.uid }); };
      li.append(b1, b2);
    }
    ul.appendChild(li);
  }
  $("hostTools").hidden = !isHost();
  $("optHostOnly").checked = S.control === "host";
  $("peopleCount").textContent = S.members.size;
}

function chatLine(name, text, sys) {
  const log = $("chatLog");
  const d = document.createElement("div");
  if (sys) { d.className = "sys"; d.textContent = text; }
  else { const b = document.createElement("b"); b.textContent = name; d.append(b, document.createTextNode(text)); }
  log.appendChild(d);
  while (log.children.length > 40) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
  if (!$("chat").classList.contains("open")) {
    setTimeout(() => { d.style.transition = "opacity 1s"; d.style.opacity = "0"; setTimeout(() => d.remove(), 1100); }, sys ? 6000 : 14000);
  }
}

/* ── 재생 막대 ── */
let seeking = false;
function isPres() { return !!(S.media && S.media.kind === "slides"); }
function gotoSlide(p) {
  if (!isPres() || !canControl()) return;
  const total = Math.max(1, Number(S.media.total) || 1);
  const next = Math.max(1, Math.min(total, Math.round(p)));
  if (next === S.media.page) return;
  S.media.page = next;
  slides.showPage(next);
  updatePlayerUi();
  net.act("slide", { page: next });
}

function updatePlayerUi() {
  const solo = !!S.localSolo;
  const ok = solo || canControl();
  const has = solo || !!S.media;
  const pres = !solo && isPres();
  const playing = solo ? vp.playing() : (pres ? false : (engine.target ? engine.target.playing : false));
  cinemaAudio.apply(null, { playing, inLounge: !!(theater && theater.zone === "lounge") });
  extAudio.pushConfig();
  if ($("pExitLocal")) $("pExitLocal").hidden = !solo;

  const ICO_PLAY = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8.5 5.6c0-.9 1-1.45 1.78-.98l10.2 6.4c.72.45.72 1.51 0 1.96l-10.2 6.4c-.78.47-1.78-.08-1.78-.98V5.6z"/></svg>';
  const ICO_PAUSE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>';
  const ICO_PREV = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>';
  const ICO_NEXT = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>';

  if (pres) {
    const pg = Math.max(1, Number(S.media.page) || 1);
    const tot = Math.max(1, Number(S.media.total) || 1);
    $("pPlay").innerHTML = autoSlideTimer ? ICO_PAUSE : ICO_PLAY;
    $("pPlay").title = autoSlideTimer ? "자동 넘김 정지" : "자동 넘김 (6초 간격)";
    $("pBack").innerHTML = ICO_PREV;
    $("pBack").classList.add("icon-sq");
    $("pBack").title = "이전 슬라이드";
    $("pFwd").innerHTML = ICO_NEXT;
    $("pFwd").classList.add("icon-sq");
    $("pFwd").title = "다음 슬라이드";
    $("pPlay").disabled = !ok || tot <= 1;
    $("pBack").disabled = !ok || pg <= 1;
    $("pFwd").disabled = !ok || pg >= tot;
    $("pSeek").disabled = !ok || tot <= 1;
    $("pSeek").min = "1";
    $("pSeek").max = String(tot);
    $("pCur").textContent = String(pg);
    $("pDur").textContent = String(tot);
    if (!seeking) setRange($("pSeek"), pg);
    if ($("pClosePres")) $("pClosePres").hidden = !ok;
    if ($("pNotes")) $("pNotes").hidden = !curSlideNotes;
  } else {
    const ICO_BACK10 = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><text x="12" y="15.3" text-anchor="middle" font-size="7.4" font-weight="700" fill="currentColor" stroke="none" font-family="Archivo,sans-serif">10</text></svg>';
    const ICO_FWD10 = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/><text x="12" y="15.3" text-anchor="middle" font-size="7.4" font-weight="700" fill="currentColor" stroke="none" font-family="Archivo,sans-serif">10</text></svg>';
    $("pPlay").innerHTML = playing ? ICO_PAUSE : ICO_PLAY;
    $("pPlay").title = "재생 / 일시정지";
    $("pBack").classList.remove("icon-sq");
    $("pBack").innerHTML = ICO_BACK10;
    $("pBack").title = "10초 뒤로";
    $("pFwd").classList.remove("icon-sq");
    $("pFwd").innerHTML = ICO_FWD10;
    $("pFwd").title = "10초 앞으로";
    $("pSeek").min = "0";
    $("pSeek").max = "1000";
    ["pPlay", "pBack", "pFwd", "pSeek", "pRate"].forEach((id) => { $(id).disabled = !ok || !has; });
    if ($("pClosePres")) $("pClosePres").hidden = true;
    if ($("pNotes")) $("pNotes").hidden = true;
  }

  $("pOpen").title = ok ? "영상 · 발표 자료 · 자막 열기" : "이 방은 방장만 영상·발표를 열 수 있어요 (자막은 내 화면에만 열 수 있어요)";
  $("pOpen").disabled = false;
  $("pRate").value = String(S.localSolo ? (S.localSolo.rate || 1) : (S.play.rate || 1));
  $("optHostOnly").checked = S.control === "host";
  paintQualityUi();
  paintSubUi();
}

const YT_QUAL_LABELS = {
  auto: "자동",
  highres: "4K+",
  hd2160: "2160p 4K",
  hd1440: "1440p",
  hd1080: "1080p",
  hd720: "720p",
  large: "480p",
  medium: "360p",
  small: "240p",
  tiny: "144p",
};

function paintQualityUi() {
  const sel = $("pQual");
  if (!sel) return;
  if (S.localSolo) {
    const w = S.localSolo.width, h = S.localSolo.height;
    const tag = formatResTag(w, h);
    const shortTag = (w >= 3840 || h >= 2160) ? "4K UHD"
      : (w >= 2560 || h >= 1440) ? "QHD"
      : (w >= 1920 || h >= 1080) ? "1080p"
      : (w > 0 && h > 0 ? `${w}×${h}` : "원본");
    sel.hidden = false;
    sel.disabled = true;
    sel.title = `개인 파일 원본 재생 · ${tag} (송출 없음)`;
    sel.innerHTML = `<option value="local4k">${shortTag}</option>`;
    sel.value = "local4k";
    return;
  }
  const m = S.media;
  if (!m || m.kind === "slides" || m.kind === "url") {
    sel.hidden = true;
    return;
  }

  if (m.kind === "youtube") {
    const order = ["hd2160", "hd1440", "hd1080", "hd720", "large", "medium", "small"];
    const rawSet = new Set((ytQualState.levels || []).map((lv) => (lv === "highres" ? "hd2160" : lv)).filter((lv) => order.includes(lv)));
    const list = rawSet.size ? order.filter((lv) => lv === "hd2160" || lv === "hd1440" || lv === "hd1080" || rawSet.has(lv)) : order;
    const curNorm = ytQualState.current === "highres" ? "hd2160" : ytQualState.current;
    const curTag = YT_QUAL_LABELS[curNorm] && curNorm !== "auto" ? ` (${YT_QUAL_LABELS[curNorm]})` : " (최대 2160p)";
    const opts = [{ v: "auto", t: `화질 자동${curTag}` }].concat(list.map((lv) => ({ v: lv, t: YT_QUAL_LABELS[lv] || lv })));
    const want = opts.some((o) => o.v === ytQualPref) ? ytQualPref : "auto";
    sel.hidden = false;
    sel.disabled = false;
    sel.title = "유튜브 영상 화질 선택 (최대 2160p 4K)";
    sel.innerHTML = opts.map((o) => `<option value="${o.v}">${o.t}</option>`).join("");
    sel.value = want;
    return;
  }

  if (m.kind === "file") {
    // 1) 보내는 쪽 (내 로컬 파일 재생 중): WebRTC 송출 화질 조정
    if (S.localFile) {
      const opts = Object.entries(LIVE_QUALITY_PRESETS).map(([k, p]) => ({ v: k, t: `송출 ${p.label}` }));
      sel.hidden = false;
      sel.disabled = false;
      sel.title = "참여자에게 실시간 전송하는 스트리밍 화질";
      sel.innerHTML = opts.map((o) => `<option value="${o.v}">${o.t}</option>`).join("");
      sel.value = liveSrcQual;
      return;
    }
    // 2) 보는 쪽 (실시간 스트리밍 또는 원본 조각 스트리밍)
    const opts = [];
    if (FileStream.supported()) opts.push({ v: "orig", t: "원본 화질 (직접)" });
    Object.entries(LIVE_QUALITY_PRESETS).forEach(([k, p]) => opts.push({ v: k, t: p.label }));
    const curVal = S.streaming ? "orig" : liveViewQual;
    sel.hidden = false;
    sel.disabled = false;
    sel.title = "실시간 스트리밍 수신 화질 선택";
    sel.innerHTML = opts.map((o) => `<option value="${o.v}">${o.t}</option>`).join("");
    sel.value = opts.some((o) => o.v === curVal) ? curVal : "high";
    return;
  }

  sel.hidden = true;
}

if ($("pQual")) $("pQual").onchange = (e) => {
  const val = e.target.value;
  const m = S.media;
  if (!m) return;

  if (m.kind === "youtube") {
    ytQualPref = val;
    store.set("wr_yt_qual", val);
    yp.setQuality(val, true);
    const lbl = YT_QUAL_LABELS[val] || val;
    toast(val === "auto" ? "유튜브 화질을 자동으로 설정했어요" : `유튜브 화질 ${lbl} 적용 중… (영상이 4K를 지원하면 전환됩니다)`, 2600);
    return;
  }

  if (m.kind === "file") {
    if (S.localFile) {
      liveSrcQual = val;
      store.set("wr_live_src_qual", val);
      live.setSourceQuality(val);
      toast(`스트리밍 송출 화질: ${(LIVE_QUALITY_PRESETS[val] || {}).label || val}`, 2200);
      return;
    }
    if (val === "orig") {
      if (!S.streaming && FileStream.supported()) {
        live.stopWatch(); lp.unload(); vp.unload();
        screenEl.classList.remove("playing");
        watchStream();
        engine.setTarget(S.play);
        toast("원본 파일 화질로 전환해요", 2200);
      }
      return;
    }
    if (LIVE_QUALITY_PRESETS[val]) {
      liveViewQual = val;
      store.set("wr_live_view_qual", val);
      live.viewQuality = val;
      if (S.streaming) {
        fallbackLive(true);
      } else {
        live.requestQuality(val);
      }
      toast(`스트리밍 화질: ${LIVE_QUALITY_PRESETS[val].label}`, 2200);
    }
  }
};

function tickPlayerUi() {
  if (theater) theater.setLightLevel(S.lightLevel);
  if (S.localSolo) {
    if (!vp.ready) { if (!seeking) { $("pCur").textContent = "0:00"; $("pDur").textContent = "0:00"; setRange($("pSeek"), 0); } return; }
    const dur = vp.duration(), t = vp.time();
    $("pDur").textContent = fmtTime(dur);
    if (!seeking) {
      $("pCur").textContent = fmtTime(t);
      setRange($("pSeek"), dur ? (t / dur) * 1000 : 0);
    }
    return;
  }
  if (isPres()) return;
  if (!player || !player.ready) { if (!seeking) { $("pCur").textContent = "0:00"; $("pDur").textContent = "0:00"; setRange($("pSeek"), 0); } return; }
  const dur = player.duration(), t = engine.target ? Math.min(engine.expected(), dur || 1e9) : player.time();
  $("pDur").textContent = fmtTime(dur);
  if (!seeking) {
    $("pCur").textContent = fmtTime(t);
    setRange($("pSeek"), dur ? (t / dur) * 1000 : 0);
  }
}
function setRange(el, v) {
  const min = Number(el.min || 0), max = Number(el.max || 100);
  el.value = v;
  const pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
  el.style.setProperty("--p", pct + "%");
}
setInterval(tickPlayerUi, 250);

const nowPos = () => (engine.target ? engine.expected() : (player ? player.time() : 0));

$("pPlay").onclick = () => {
  if (S.localSolo) {
    if (vp.playing()) vp.pause(); else vp.play();
    updatePlayerUi();
    return;
  }
  if (!S.media) return;
  if (isPres()) {
    if (!canControl()) return;
    if (autoSlideTimer) {
      stopAutoSlide();
      toast("자동 넘김을 멈췄어요", 1500);
    } else {
      autoSlideTimer = setInterval(() => {
        if (!isPres() || !canControl()) { stopAutoSlide(); updatePlayerUi(); return; }
        const cur = Number(S.media.page) || 1, tot = Number(S.media.total) || 1;
        if (cur >= tot) { stopAutoSlide(); updatePlayerUi(); toast("마지막 슬라이드예요", 1600); return; }
        gotoSlide(cur + 1);
      }, 6000);
      toast("6초마다 슬라이드를 자동으로 넘겨요", 1800);
    }
    updatePlayerUi();
    return;
  }
  const playing = engine.target && engine.target.playing;
  net.act(playing ? "pause" : "play", { pos: nowPos() });
};
$("pBack").onclick = () => {
  if (S.localSolo) { vp.seek(Math.max(0, vp.time() - 10)); return; }
  if (isPres()) { stopAutoSlide(); gotoSlide((Number(S.media.page) || 1) - 1); return; }
  net.act("seek", { pos: Math.max(0, nowPos() - 10) });
};
$("pFwd").onclick = () => {
  if (S.localSolo) { vp.seek(Math.min(vp.duration() || 1e9, vp.time() + 10)); return; }
  if (isPres()) { stopAutoSlide(); gotoSlide((Number(S.media.page) || 1) + 1); return; }
  net.act("seek", { pos: nowPos() + 10 });
};
$("pSeek").addEventListener("input", (e) => {
  seeking = true;
  setRange(e.target, +e.target.value);
  if (!S.localSolo && isPres()) { $("pCur").textContent = String(Math.round(+e.target.value)); return; }
  const d = player ? player.duration() : 0;
  $("pCur").textContent = fmtTime((e.target.value / 1000) * d);
});
$("pSeek").addEventListener("change", (e) => {
  seeking = false;
  if (S.localSolo) { const d = vp.duration(); if (d) vp.seek((e.target.value / 1000) * d); return; }
  if (isPres()) { stopAutoSlide(); gotoSlide(+e.target.value); return; }
  const d = player ? player.duration() : 0;
  if (d) net.act("seek", { pos: (e.target.value / 1000) * d });
});
if ($("pClosePres")) $("pClosePres").onclick = () => {
  if (!canControl()) return;
  stopAutoSlide();
  net.act("unload", {});
};
if ($("pNotes")) $("pNotes").onclick = () => {
  const box = $("presNotes");
  if (!box) return;
  box.hidden = !box.hidden;
  $("pNotes").classList.toggle("on", !box.hidden);
};
if ($("pNotesClose")) $("pNotesClose").onclick = () => {
  if ($("presNotes")) $("presNotes").hidden = true;
  if ($("pNotes")) $("pNotes").classList.remove("on");
};
$("pRate").onchange = (e) => {
  if (S.localSolo) { S.localSolo.rate = +e.target.value; vp.setRate(+e.target.value); return; }
  net.act("rate", { rate: +e.target.value });
};
function closeCcPop() {
  const pop = $("ccPop");
  if (!pop || pop.hidden) return;
  pop.hidden = true;
  if ($("pCC")) $("pCC").setAttribute("aria-expanded", "false");
}
function positionCcPop() {
  const pop = $("ccPop"), btn = $("pCC");
  if (!pop || !btn || pop.hidden) return;
  if (window.innerWidth <= 760) { pop.style.left = "50%"; return; }
  const r = btn.getBoundingClientRect();
  const half = (pop.offsetWidth || 324) / 2;
  const cx = Math.max(half + 12, Math.min(window.innerWidth - half - 12, r.left + r.width / 2));
  pop.style.left = cx + "px";
}
function paintCcPop() {
  const pop = $("ccPop");
  if (!pop) return;
  const ytMode = player === yp;
  const isOn = ytMode ? S.ytCC : (!!(S.local || S.shared) && S.ccOn);
  const tgl = $("ccToggleBtn");
  if (tgl) {
    tgl.setAttribute("aria-pressed", String(isOn));
    tgl.textContent = isOn ? "켜짐" : "꺼짐";
  }
  const ytSec = $("ccYtSec");
  if (ytSec) ytSec.hidden = !ytMode;
  if (ytMode) {
    const tracks = (ytCcState && ytCcState.tracks) || yp.getCaptionTracks() || [];
    const sel = $("ccYtTrack");
    if (sel) {
      const opts = [{ v: "auto", t: "자동 (한국어 우선)" }].concat(
        tracks.map((tr) => ({
          v: tr.key,
          t: tr.displayName + (tr.kind === "asr" ? " (자동 생성)" : ""),
        }))
      );
      const want = opts.some((o) => o.v === ytCcTrackPref) ? ytCcTrackPref : "auto";
      sel.innerHTML = opts.map((o) => `<option value="${esc(o.v)}">${esc(o.t)}</option>`).join("");
      sel.value = want;
    }
    document.querySelectorAll("#ccYtTrans [data-yt-trans]").forEach((b) => {
      b.classList.toggle("on", (b.dataset.ytTrans || "") === ytCcTransPref);
    });
    document.querySelectorAll("#ccYtFsize [data-yt-fsize]").forEach((b) => {
      b.classList.toggle("on", Number(b.dataset.ytFsize) === ytCcSizePref);
    });
    const note = $("ccYtNote");
    if (note) {
      note.textContent = tracks.length
        ? `감지된 자막 트랙 ${tracks.length}개 · 자동 번역·크기를 바로 조절할 수 있어요`
        : "영상 재생 후 자막 트랙이 감지됩니다 (자막이 없는 영상은 외부 .srt 파일을 열 수 있어요)";
    }
  }
  const hasFileSub = !!(S.local || S.shared);
  const flbl = $("ccFileLabel");
  if (flbl) {
    flbl.textContent = S.local ? S.local.name : (S.shared ? S.shared.name + " (공유)" : "외부 자막 (.srt · .vtt)");
  }
  const subCtrls = $("ccSubControls");
  if (subCtrls) subCtrls.hidden = !hasFileSub;
  if (hasFileSub) {
    document.querySelectorAll("#ccPosChips [data-cc-pos]").forEach((b) => {
      b.classList.toggle("on", b.dataset.ccPos === subMode);
    });
    if ($("ccSubSize")) setRange($("ccSubSize"), subSize);
    if ($("ccSubSizeVal")) $("ccSubSizeVal").textContent = subSize + "px";
    const off = (S.shared && !S.local ? S.shared.offset || 0 : 0) + S.myOffset;
    if ($("ccSyncReset")) $("ccSyncReset").textContent = (off >= 0 ? "+" : "") + off.toFixed(1) + "s";
  }
}
function toggleCcPop(force) {
  const pop = $("ccPop");
  if (!pop) return;
  const open = typeof force === "boolean" ? force : pop.hidden;
  if (open) closeLightPop();
  pop.hidden = !open;
  if ($("pCC")) $("pCC").setAttribute("aria-expanded", String(open));
  if (open) {
    if (player === yp) ytCcState = yp.getCaptionState();
    paintCcPop();
    positionCcPop();
    wake();
  }
}
$("pCC").onclick = (e) => {
  e.stopPropagation();
  toggleCcPop();
};
if ($("ccToggleBtn")) $("ccToggleBtn").onclick = () => {
  if (player === yp) {
    S.ytCC = !S.ytCC;
    S.ccOn = S.ytCC;
    store.set("wr_ytcc", S.ytCC ? "1" : "0");
    yp.setCaptionOptions({ on: S.ytCC, trackKey: ytCcTrackPref, translate: ytCcTransPref, fontSize: ytCcSizePref });
    toast(S.ytCC ? "유튜브 자막을 켰어요" : "유튜브 자막을 껐어요", 1600);
  } else {
    S.ccOn = !S.ccOn;
    toast(S.ccOn ? "자막을 켰어요" : "자막을 껐어요", 1600);
  }
  paintSubUi(); paintCcPop(); renderSubs();
};
if ($("ccYtTrack")) $("ccYtTrack").onchange = (e) => {
  ytCcTrackPref = e.target.value || "auto";
  store.set("wr_ytcc_track", ytCcTrackPref);
  S.ytCC = true; store.set("wr_ytcc", "1");
  yp.setCaptionOptions({ on: true, trackKey: ytCcTrackPref, translate: ytCcTransPref, fontSize: ytCcSizePref });
  paintSubUi(); paintCcPop();
  toast("유튜브 자막 언어를 변경했어요", 1600);
};
if ($("ccYtRefresh")) $("ccYtRefresh").onclick = () => {
  ytCcState = yp.getCaptionState();
  paintCcPop();
  toast(ytCcState.tracks.length ? `자막 트랙 ${ytCcState.tracks.length}개를 불러왔어요` : "감지된 유튜브 자막 트랙이 없어요", 1800);
};
document.querySelectorAll("#ccYtTrans [data-yt-trans]").forEach((b) => {
  b.onclick = () => {
    ytCcTransPref = b.dataset.ytTrans || "";
    store.set("wr_ytcc_trans", ytCcTransPref);
    S.ytCC = true; store.set("wr_ytcc", "1");
    yp.setCaptionOptions({ on: true, trackKey: ytCcTrackPref, translate: ytCcTransPref, fontSize: ytCcSizePref });
    paintSubUi(); paintCcPop();
    toast(ytCcTransPref === "ko" ? "유튜브 자막을 한국어로 번역해요" : ytCcTransPref === "en" ? "유튜브 자막을 영어로 번역해요" : "유튜브 원본 자막 언어로 표시해요", 1800);
  };
});
document.querySelectorAll("#ccYtFsize [data-yt-fsize]").forEach((b) => {
  b.onclick = () => {
    ytCcSizePref = Number(b.dataset.ytFsize) || 0;
    store.set("wr_ytcc_size", String(ytCcSizePref));
    S.ytCC = true; store.set("wr_ytcc", "1");
    yp.setCaptionOptions({ on: true, trackKey: ytCcTrackPref, translate: ytCcTransPref, fontSize: ytCcSizePref });
    paintSubUi(); paintCcPop();
  };
});
if ($("ccOpenFileBtn")) $("ccOpenFileBtn").onclick = () => {
  closeCcPop();
  if ($("openDlg")) {
    $("openDlg").showModal();
    const tabBtn = document.querySelector('#openDlg .tab[data-tab="sub"]');
    if (tabBtn) tabBtn.click();
  }
};
document.querySelectorAll("#ccPosChips [data-cc-pos]").forEach((b) => {
  b.onclick = () => {
    subMode = b.dataset.ccPos === "hud" ? "hud" : "screen";
    store.set("wr_submode", subMode);
    if ($("subMode")) $("subMode").value = subMode;
    lastSubHtml = "";
    paintCcPop(); renderSubs();
  };
});
if ($("ccSubSize")) $("ccSubSize").oninput = (e) => {
  subSize = +e.target.value || 24;
  store.set("wr_subsz", String(subSize));
  if ($("subSize")) $("subSize").value = String(subSize);
  $("subs").style.setProperty("--subsz", subSize + "px");
  paintCcPop(); renderSubs();
};
if ($("ccSyncMinus")) $("ccSyncMinus").onclick = () => { if ($("subMinus")) $("subMinus").click(); paintCcPop(); };
if ($("ccSyncPlus"))  $("ccSyncPlus").onclick  = () => { if ($("subPlus"))  $("subPlus").click();  paintCcPop(); };
if ($("ccSyncReset")) $("ccSyncReset").onclick = () => { S.myOffset = 0; paintSubUi(); paintCcPop(); renderSubs(); toast("자막 싱크를 0.0초로 맞췄어요", 1500); };
window.addEventListener("pointerdown", (e) => {
  const pop = $("ccPop");
  if (!pop || pop.hidden) return;
  if (pop.contains(e.target) || ($("pCC") && $("pCC").contains(e.target)) || (e.target.closest && e.target.closest(".fr-dd-menu"))) return;
  closeCcPop();
}, { passive: true });
window.addEventListener("resize", () => { positionCcPop(); }, { passive: true });
function closeLightPop() {
  const pop = $("lightPop");
  if (!pop || pop.hidden) return;
  pop.hidden = true;
  if ($("pLights")) $("pLights").setAttribute("aria-expanded", "false");
}
function positionLightPop() {
  const pop = $("lightPop"), btn = $("pLights");
  if (!pop || !btn || pop.hidden) return;
  if (window.innerWidth <= 760) { pop.style.left = "50%"; return; }
  const r = btn.getBoundingClientRect();
  const half = (pop.offsetWidth || 300) / 2;
  const cx = Math.max(half + 12, Math.min(window.innerWidth - half - 12, r.left + r.width / 2));
  pop.style.left = cx + "px";
}
function toggleLightPop(force) {
  const pop = $("lightPop");
  if (!pop) return;
  const open = typeof force === "boolean" ? force : pop.hidden;
  pop.hidden = !open;
  if ($("pLights")) $("pLights").setAttribute("aria-expanded", String(open));
  if (open) { closeCcPop(); paintLights(); positionLightPop(); wake(); }
}
function paintLights() {
  const lv = S.lightLevel;
  const label = lv === 0 ? "0% (암전)" : lv + "%";
  if ($("pLights")) {
    const ico = lv === 0
      ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
      : '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
    $("pLights").innerHTML = `${ico}<span>${lv === 0 ? "암전" : lv + "%"}</span>`;
    $("pLights").classList.toggle("on", lv < 100);
    $("pLights").title = `극장 조명 ${label} (클릭해서 0~100% 조절)`;
  }
  if ($("pLightRange")) setRange($("pLightRange"), lv);
  if ($("pLightVal")) $("pLightVal").textContent = label;
  if ($("setLightRange")) setRange($("setLightRange"), lv);
  if ($("setLightVal")) $("setLightVal").textContent = label;
  document.querySelectorAll("#lightPresets [data-light-preset]").forEach((b) => {
    b.classList.toggle("on", +b.dataset.lightPreset === lv);
  });
}
function setLightLevel(pct) {
  const lv = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  S.lightLevel = lv;
  if (theater) theater.setLightLevel(lv);
  paintLights();
}
function autoDimForCinemaMedia() {
  // 예약 상영회 대기(라운지) 중이거나 이미 정시 암전(0%)으로 개막된 상태는 유지하고,
  // 일반 영화(로컬/URL/개인 4K)·유튜브 재생 시 자동으로 25% 조명으로 전환
  const schedWait = !!(S.schedule && !S.schedule.started && theater && theater.zone === "lounge");
  const schedBlackout = !!(S.schedule && S.schedule.started && S.lightLevel === 0);
  if (schedWait || schedBlackout) return;
  if (S.lightLevel !== 25) setLightLevel(25);
}
$("pLights").onclick = (e) => {
  e.stopPropagation();
  toggleLightPop();
};
if ($("pLightRange")) $("pLightRange").oninput = (e) => setLightLevel(e.target.value);
if ($("setLightRange")) $("setLightRange").oninput = (e) => setLightLevel(e.target.value);
document.querySelectorAll("#lightPresets [data-light-preset]").forEach((b) => {
  b.onclick = () => {
    const lv = +b.dataset.lightPreset;
    setLightLevel(lv);
    toast(lv === 0 ? "극장 조명을 완전히 껐어요 (0% 암전)" : `극장 조명 밝기 ${lv}%`, 1600);
  };
});
window.addEventListener("pointerdown", (e) => {
  const pop = $("lightPop");
  if (!pop || pop.hidden) return;
  if (pop.contains(e.target) || ($("pLights") && $("pLights").contains(e.target))) return;
  closeLightPop();
}, { passive: true });
window.addEventListener("resize", positionLightPop, { passive: true });
paintLights();
$("pOpen").onclick = () => openDialog("yt");
$("pFocus").onclick = () => theater && theater.focusScreen();

// 소리 기본값 200%: 입장할 때마다 이전 조절값(예: 150%)과 무관하게 항상 200%로 초기화
try { localStorage.removeItem("wr_vol"); } catch (_) {}
let vol = 200;
let lastNonZeroVol = 200;
let audioCfg = (() => {
  try {
    const saved = JSON.parse(store.get("wr_audio_cfg", "null"));
    if (saved && typeof saved === "object") {
      return {
        ...DEFAULT_AUDIO,
        ...saved,
        master: 2.0,
        muted: false,
        eq: { ...DEFAULT_AUDIO.eq, ...(saved.eq || {}) },
      };
    }
  } catch (_) {}
  return { ...DEFAULT_AUDIO, master: 2.0, muted: false, eq: { ...DEFAULT_AUDIO.eq } };
})();

function saveAudioCfg() {
  const { master: _skipMaster, muted: _skipMuted, ...rest } = audioCfg;
  store.set("wr_audio_cfg", JSON.stringify(rest));
}
function applyVolume() {
  const inLounge = !!(theater && theater.zone === "lounge");
  audioCfg.master = vol / 100;
  audioCfg.muted = vol === 0;
  if (vol > 0) lastNonZeroVol = vol;
  const eff = inLounge ? 0 : Math.min(1, (vol / 100) * (audioCfg.movie ?? 1.25));
  if (cinemaAudio.isRouted($("vid"))) {
    vp.setVolume(1.0);
  } else {
    vp.setVolume(eff);
  }
  if (extAudio.active) {
    yp.setVolume(1.0);
    yp.setMuted(inLounge || vol === 0);
    extAudio.pushConfig();
  } else if (ytDual.active) {
    yp.setVolume(0);
    yp.setMuted(true);
    if (ytAudEl) {
      ytAudEl.volume = cinemaAudio.isRouted(ytAudEl) ? 1.0 : eff;
      ytAudEl.muted = inLounge || vol === 0;
    }
  } else {
    yp.setVolume(eff);
    yp.setMuted(inLounge || vol === 0);
  }
  if (cinemaAudio.streamSource) {
    lp.setMuted(true);
  } else {
    lp.setMuted(false);
    lp.setVolume(eff);
  }
  live.setMonitorVolume(eff);
  const playingNow = S.localSolo ? vp.playing() : !!(engine.target && engine.target.playing);
  cinemaAudio.apply(audioCfg, { inLounge, playing: playingNow });
  $("pVol").value = vol; setRange($("pVol"), vol);
  const icoVol = (inLounge || vol === 0)
    ? '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
    : '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  $("pVolBtn").innerHTML = `${icoVol}<span>${inLounge ? "라운지" : (vol === 0 ? "음소거" : vol + "%")}</span>`;
  if ($("aMaster")) $("aMaster").value = String(audioCfg.master);
  if ($("aMasterLbl")) $("aMasterLbl").textContent = `마스터 음량 (${vol}%)`;
}
$("pVol").oninput = (e) => { vol = +e.target.value; applyVolume(); };
$("pVolBtn").onclick = () => { vol = vol === 0 ? lastNonZeroVol : 0; applyVolume(); };
applyVolume();

/* ── 대화상자 ── */
function openDialog(tab) {
  const dlg = $("openDlg");
  selectTab(tab || "yt");
  paintSubUi();
  $("ytSearchErr").textContent = "";
  $("linkErr").textContent = "";
  $("fileErr").textContent = "";
  if ($("presErr")) $("presErr").textContent = "";
  if ($("presStatus")) $("presStatus").textContent = "";
  if ($("presBar")) $("presBar").hidden = true;
  if (!dlg.open) dlg.showModal();
  if (tab === "yt") setTimeout(() => $("ytSearchIn").focus(), 50);
  else if (tab === "link") setTimeout(() => $("linkIn").focus(), 50);
}
function selectTab(t) {
  document.querySelectorAll("#openDlg .tab").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  $("paneYt").classList.toggle("on", t === "yt");
  $("paneLink").classList.toggle("on", t === "link");
  $("paneFile").classList.toggle("on", t === "file");
  if ($("panePres")) $("panePres").classList.toggle("on", t === "pres");
  $("paneSub").classList.toggle("on", t === "sub");
  if (t === "yt") setTimeout(() => $("ytSearchIn").focus(), 30);
  else if (t === "link") setTimeout(() => $("linkIn").focus(), 30);
}
document.querySelectorAll("#openDlg .tab").forEach((b) => { b.onclick = () => selectTab(b.dataset.tab); });

async function playYouTubeResult(item) {
  if (!canControl()) { $("ytSearchErr").textContent = "이 방은 방장만 영상을 고를 수 있어요"; return; }
  $("ytSearchErr").textContent = "";
  clearLocalSoloState();
  const r = await net.act("load", { kind: "youtube", id: item.id, title: item.title, start: 0 }, true);
  if (r.ok) {
    $("openDlg").close();
    $("ytSearchIn").value = "";
    const box = $("ytResults");
    if (box) { box.hidden = true; box.textContent = ""; }
  } else {
    $("ytSearchErr").textContent = r.error || "영상을 열지 못했어요";
  }
}

/* 브라우저 측 보조 검색: 서버 검색이 모두 막혔을 때 TMDB 영화 예고편/클립을 브라우저에서 직접 조회 */
function _normKo(s) {
  return String(s || "").toLowerCase().replace(/[^0-9a-z가-힣]/g, "");
}
function _koQueryVariants(q) {
  const out = [];
  const add = (v) => { const s = String(v || "").replace(/\s+/g, " ").trim(); if (s.length >= 2 && !out.includes(s)) out.push(s); };
  add(q);
  const words = q.trim().split(/\s+/);
  words.forEach((w, i) => {
    if (/^[가-힣]{4}$/.test(w)) {
      add([...words.slice(0, i), w.slice(0, 2), w.slice(2), ...words.slice(i + 1)].join(" "));
    }
  });
  const cores = words.map((w) => w.replace(/(에서|으로|에게|까지|부터|의|은|는|이|가|을|를|에|와|과|로|도|만)$/, "")).filter((w) => w.length >= 2);
  [...cores].sort((a, b) => b.length - a.length).slice(0, 2).forEach(add);
  if (cores.length >= 2) add(cores.join(" "));
  words.forEach((w, i) => {
    if (/^[가-힣]{5,}$/.test(w) && !/(의|은|는|이|가|을|를)$/.test(w)) {
      add([...words.slice(0, i), w.slice(0, 2), w.slice(2), ...words.slice(i + 1)].join(" "));
      add([...words.slice(0, i), w.slice(0, 3), w.slice(3), ...words.slice(i + 1)].join(" "));
    }
  });
  return out.slice(0, 6);
}

async function clientFallbackYtSearch(query) {
  try {
    const targetNorm = _normKo(query);
    const variants = _koQueryVariants(query);
    const cand = [], seenMv = new Set();
    for (const vq of variants) {
      const sr = await fetch(
        "/api/tmdb/search/movie?language=ko-KR&include_adult=false&query=" + encodeURIComponent(vq),
        { credentials: "same-origin" }
      );
      if (!sr.ok) continue;
      const sd = await sr.json();
      for (const mv of (sd.results || [])) {
        if (mv && mv.id && !seenMv.has(mv.id)) { seenMv.add(mv.id); cand.push(mv); }
      }
      if (cand.some((m) => _normKo(m.title) === targetNorm || _normKo(m.original_title) === targetNorm)) break;
    }
    if (cand.length) {
      const score = (m) => {
        const nt = _normKo(m.title), no = _normKo(m.original_title);
        if (nt === targetNorm || no === targetNorm) return 10000 + (m.vote_count || 0) * 0.01;
        if (targetNorm && (nt.includes(targetNorm) || targetNorm.includes(nt))) return 5000 + (m.popularity || 0);
        return m.popularity || 0;
      };
      cand.sort((a, b) => score(b) - score(a));
      const out = [], seen = new Set();
      for (const mv of cand.slice(0, 4)) {
        const yr = String(mv.release_date || "").slice(0, 4);
        const mt = mv.title || mv.original_title || "";
        for (const lang of ["ko-KR", "en-US", ""]) {
          const vr = await fetch(
            `/api/tmdb/movie/${mv.id}/videos` + (lang ? `?language=${lang}` : ""),
            { credentials: "same-origin" }
          );
          if (!vr.ok) continue;
          const vd = await vr.json();
          for (const v of (vd.results || [])) {
            if (v.site !== "YouTube" || !v.key || seen.has(v.key)) continue;
            seen.add(v.key);
            out.push({
              id: v.key,
              title: (yr ? `${mt} (${yr})` : mt) + " — " + (v.name || v.type || "Trailer"),
              channel: "TMDB · " + (v.type || "YouTube"),
              duration: "", views: "",
              thumb: `https://i.ytimg.com/vi/${v.key}/mqdefault.jpg`,
            });
            if (out.length >= 10) return out;
          }
        }
      }
      if (out.length) return out;
    }
  } catch (_) {}
  const nodes = [
    { kind: "inv", url: "https://inv.nadeko.net/api/v1/search?type=video&region=KR&q=" },
    { kind: "inv", url: "https://invidious.nerdvpn.de/api/v1/search?type=video&region=KR&q=" },
    { kind: "piped", url: "https://pipedapi.kavin.rocks/search?filter=videos&q=" },
  ];
  for (const n of nodes) {
    try {
      const ctrl = new AbortController();
      const tmr = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(n.url + encodeURIComponent(query), { signal: ctrl.signal });
      clearTimeout(tmr);
      if (!res.ok) continue;
      const data = await res.json();
      const out = [];
      if (n.kind === "inv" && Array.isArray(data)) {
        for (const it of data) {
          if (!it || !it.videoId || !it.title) continue;
          const s = it.lengthSeconds || 0;
          const dur = s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "";
          out.push({
            id: it.videoId, title: it.title, channel: it.author || "",
            duration: dur, views: "", thumb: `https://i.ytimg.com/vi/${it.videoId}/mqdefault.jpg`,
          });
          if (out.length >= 10) break;
        }
      } else if (n.kind === "piped" && data && Array.isArray(data.items)) {
        for (const it of data.items) {
          const m = String(it.url || "").match(/v=([A-Za-z0-9_-]{11})/);
          if (!m || !it.title) continue;
          const s = it.duration || 0;
          const dur = s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "";
          out.push({
            id: m[1], title: it.title, channel: it.uploaderName || "",
            duration: dur, views: "", thumb: `https://i.ytimg.com/vi/${m[1]}/mqdefault.jpg`,
          });
          if (out.length >= 10) break;
        }
      }
      if (out.length) return out;
    } catch (_) {}
  }
  return [];
}

function renderYtResults(items, query) {
  const box = $("ytResults");
  if (!box) return;
  box.hidden = false;
  box.textContent = "";
  if (!items.length) {
    const p = document.createElement("p");
    p.className = "sub";
    p.style.margin = "6px 2px";
    p.textContent = "검색 결과를 불러오지 못했어요. ";
    const a = document.createElement("a");
    a.href = "https://www.youtube.com/results?search_query=" + encodeURIComponent(query);
    a.target = "_blank"; a.rel = "noopener";
    a.style.color = "#fff"; a.style.textDecoration = "underline";
    a.textContent = "유튜브에서 직접 찾아 링크 복사 ↗";
    p.appendChild(a);
    box.appendChild(p);
    return;
  }
  items.forEach((it) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "yt-item";
    const th = document.createElement("div");
    th.className = "yt-thumb";
    const img = document.createElement("img");
    img.src = it.thumb; img.alt = ""; img.loading = "lazy";
    th.appendChild(img);
    if (it.duration) {
      const d = document.createElement("span");
      d.className = "yt-dur"; d.textContent = it.duration;
      th.appendChild(d);
    }
    const meta = document.createElement("div");
    meta.className = "yt-meta";
    const b = document.createElement("b");
    b.textContent = it.title;
    const sp = document.createElement("span");
    sp.textContent = [it.channel, it.views].filter(Boolean).join(" · ");
    meta.append(b, sp);
    const pl = document.createElement("span");
    pl.className = "yt-play"; pl.textContent = "재생";
    btn.append(th, meta, pl);
    btn.onclick = () => playYouTubeResult(it);
    box.appendChild(btn);
  });
}

async function runYtSearch() {
  const raw = $("ytSearchIn").value.trim();
  $("ytSearchErr").textContent = "";
  if (!raw) return;
  if (!canControl()) { $("ytSearchErr").textContent = "이 방은 방장만 영상을 고를 수 있어요"; return; }
  const directYt = parseYouTube(raw);
  if (directYt) {
    clearLocalSoloState();
    const r = await net.act("load", { kind: "youtube", id: directYt.id, start: directYt.start }, true);
    if (r.ok) { $("openDlg").close(); $("ytSearchIn").value = ""; }
    else $("ytSearchErr").textContent = r.error || "영상을 열지 못했어요";
    return;
  }
  const box = $("ytResults");
  const goBtn = $("ytSearchGo");
  if (box) { box.hidden = false; box.innerHTML = '<p class="sub" style="margin:6px 2px">유튜브에서 검색하는 중…</p>'; }
  if (goBtn) { goBtn.disabled = true; goBtn.textContent = "검색 중…"; }
  try {
    let items = [];
    try {
      const res = await fetch("/api/watch/ytsearch?q=" + encodeURIComponent(raw));
      const j = await res.json();
      if (res.ok && j && j.ok && Array.isArray(j.items)) items = j.items;
    } catch (_) {}
    if (!items.length) {
      items = await clientFallbackYtSearch(raw);
    }
    renderYtResults(items, raw);
  } catch (e) {
    $("ytSearchErr").textContent = "유튜브 검색에 실패했어요. 「주소 붙여넣기」 탭에서 링크를 넣어 보세요.";
    if (box) box.hidden = true;
  } finally {
    if (goBtn) { goBtn.disabled = false; goBtn.textContent = "검색"; }
  }
}

async function submitLink() {
  const raw = $("linkIn").value.trim();
  $("linkErr").textContent = "";
  if (!raw) return;
  if (!canControl()) { $("linkErr").textContent = "이 방은 방장만 영상을 고를 수 있어요"; return; }
  const yt = parseYouTube(raw);
  let body;
  if (yt) body = { kind: "youtube", id: yt.id, start: yt.start };
  else if (/^https?:\/\/(drive|docs)\.google\.com\//i.test(raw)) {
    $("linkErr").textContent = "구글 드라이브 링크는 재생 위치를 맞출 수 없어서 쓸 수 없어요. 파일을 내려받아 「내 파일」 탭에서 같이 고르거나, 유튜브(일부 공개·미등록)로 올려 주세요.";
    return;
  } else if (/^https?:\/\//i.test(raw)) {
    if (location.protocol === "https:" && raw.startsWith("http://")) { $("linkErr").textContent = "https:// 주소만 쓸 수 있어요 (이 사이트가 https 라서 http 영상은 막혀요)"; return; }
    body = { kind: "url", url: raw };
  } else {
    $("linkErr").textContent = "유튜브 링크나 http(s) 영상 주소를 넣어 주세요. 검색하려면 왼쪽 「유튜브 검색」 탭을 쓰세요.";
    return;
  }
  clearLocalSoloState();
  const r = await net.act("load", body, true);
  if (r.ok) { $("openDlg").close(); $("linkIn").value = ""; }
  else $("linkErr").textContent = r.error || "영상을 열지 못했어요";
}
$("ytSearchGo").onclick = runYtSearch;
$("ytSearchIn").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); runYtSearch(); } });
$("linkGo").onclick = submitLink;
$("linkIn").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submitLink(); } });

const VIDEO_RE = /\.(mp4|m4v|mkv|webm|mov|ogv)$/i;
/* 방에서 틀고 있는 파일과 같은 파일이면 "내 파일로 보기", 아니면 "새 영상 열기" */
const sameAsRoom = (f) => !!(f && S.media && S.media.kind === "file" && !S.localFile && f.size === S.media.size);
const dropMode = (f) => (sameAsRoom(f) || (S.media && S.media.kind === "file" && !S.localFile && !canControl()) ? "match" : "new");
function paintFileModeUi() {
  const local = S.fileOpenMode === "local";
  document.querySelectorAll("#fileModeSeg .fm-btn").forEach((b) => {
    const on = b.dataset.fmode === S.fileOpenMode;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", String(on));
  });
  if ($("fileDropTitle")) $("fileDropTitle").textContent = local
    ? "개인 감상할 4K/영상 파일을 끌어다 놓거나 눌러서 고르기"
    : "송출할 영상 파일을 끌어다 놓거나 눌러서 고르기";
  if ($("fileDropSub")) $("fileDropSub").textContent = local
    ? "mp4 · mkv · webm · mov — 송출 없음 · 최대 4K UHD 원본 재생"
    : "mp4 · mkv · webm · mov — 방 참여자와 실시간 공유 (최대 1080p)";
  if ($("fileNotesBroadcast")) $("fileNotesBroadcast").hidden = local;
  if ($("fileNotesLocal")) $("fileNotesLocal").hidden = !local;
  if ($("localFileStatusRow")) {
    $("localFileStatusRow").hidden = !S.localSolo;
    if (S.localSolo && $("localFileBadge")) {
      $("localFileBadge").textContent = `재생 중: ${S.localSolo.name} · ${formatResTag(S.localSolo.width, S.localSolo.height)}`;
    }
  }
}
document.querySelectorAll("#fileModeSeg .fm-btn").forEach((b) => {
  b.onclick = () => {
    S.fileOpenMode = b.dataset.fmode === "local" ? "local" : "broadcast";
    store.set("wr_file_mode", S.fileOpenMode);
    $("fileErr").textContent = "";
    paintFileModeUi();
  };
});
if ($("pExitLocal")) $("pExitLocal").onclick = exitPersonalLocalMode;
if ($("btnStopLocalInDlg")) $("btnStopLocalInDlg").onclick = () => { exitPersonalLocalMode(); $("openDlg").close(); };
paintFileModeUi();

function onVideoFile(file, mode) {
  if (!file) return;
  if (!(file.type.startsWith("video/") || VIDEO_RE.test(file.name))) { $("fileErr").textContent = "영상 파일이 아니에요 (mp4 · mkv · webm · mov)"; return; }
  if (mode !== "match" && S.fileOpenMode === "local") { openPersonalLocalFile(file); return; }
  if (mode === "new" && sameAsRoom(file) && file.name === S.media.name) mode = "match";
  if (mode === "new" && !canControl() && S.media && S.media.kind === "file" && !S.localFile) mode = "match";
  if (mode === "match") { clearLocalSoloState(); $("openDlg").open && $("openDlg").close(); useFileForMedia(file); return; }
  if (!canControl()) { $("fileErr").textContent = "이 방은 방장만 송출 영상을 고를 수 있어요 (개인 파일 재생 모드는 누구나 가능해요)"; return; }
  openFileAsNew(file);
}
async function uploadPresentationFiles(fileList) {
  const files = Array.from(fileList || []).filter(Boolean);
  if (!files.length) return;
  if (!canControl()) { $("presErr").textContent = "이 방은 방장만 발표 자료를 올릴 수 있어요"; return; }
  const totalBytes = files.reduce((s, f) => s + (f.size || 0), 0);
  if (totalBytes > 35 * 1024 * 1024) {
    $("presErr").textContent = "한 번에 최대 35 MB까지 올릴 수 있어요";
    return;
  }
  $("presErr").textContent = "";
  $("presStatus").textContent = files.length > 1
    ? `이미지 ${files.length}장 올리는 중…`
    : `「${files[0].name}」 분석 · 업로드 중…`;
  const bar = $("presBar");
  if (bar) { bar.hidden = false; bar.querySelector("i").style.width = "10%"; }

  const r = await net.uploadSlides(files, (pct) => {
    if (bar) bar.querySelector("i").style.width = Math.max(10, Math.min(96, pct)) + "%";
    if (pct >= 98) $("presStatus").textContent = "슬라이드를 변환하는 중…";
  });

  if (bar) bar.hidden = true;
  if (r.ok) {
    clearLocalSoloState();
    $("presStatus").textContent = "";
    $("openDlg").close();
    toast(`발표 자료를 열었어요 (${r.media.total}장)`, 2400);
  } else {
    $("presStatus").textContent = "";
    $("presErr").textContent = r.error || "발표 자료를 열지 못했어요";
  }
}
if ($("presIn")) $("presIn").onchange = (e) => {
  const fl = e.target.files;
  if (fl && fl.length) uploadPresentationFiles(fl);
  e.target.value = "";
};
if ($("presDrop")) {
  const pd = $("presDrop");
  ["dragenter", "dragover"].forEach((ev) => pd.addEventListener(ev, (e) => { e.preventDefault(); pd.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => pd.addEventListener(ev, (e) => { e.preventDefault(); pd.classList.remove("over"); }));
  pd.addEventListener("drop", (e) => {
    const fl = e.dataTransfer && e.dataTransfer.files;
    if (fl && fl.length) uploadPresentationFiles(fl);
  });
}

$("fileIn").onchange = (e) => { const f = e.target.files[0]; const mode = e.target.dataset.mode || "new"; e.target.value = ""; e.target.dataset.mode = ""; onVideoFile(f, mode); };
function wireDrop(el, handler) {
  ["dragenter", "dragover"].forEach((n) => el.addEventListener(n, (e) => { e.preventDefault(); el.classList.add("over"); }));
  ["dragleave", "drop"].forEach((n) => el.addEventListener(n, (e) => { e.preventDefault(); el.classList.remove("over"); }));
  el.addEventListener("drop", (e) => handler(e.dataTransfer.files[0]));
}
wireDrop($("drop"), (f) => onVideoFile(f, dropMode(f)));
wireDrop($("subDrop"), (f) => f && loadSubFile(f));
$("subIn").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) loadSubFile(f); };

// 방 어디에든 파일을 끌어다 놓을 수 있게
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault();
  const f = e.dataTransfer && e.dataTransfer.files[0];
  if (!f || !S.joined) return;
  if (/\.(srt|vtt|smi|sami|ass|ssa)$/i.test(f.name)) loadSubFile(f);
  else onVideoFile(f, dropMode(f));
});

$("subOff").onclick = () => {
  S.ccOn = false; S.local = null;
  if (canControl() && S.shared) net.act("subclear");
  S.shared = canControl() ? null : S.shared;
  paintSubUi(); renderSubs();
};
function shiftSub(d) {
  const sharedActive = !S.local && S.shared && canControl();
  if (sharedActive) net.act("suboffset", { offset: (S.shared.offset || 0) + d });
  else S.myOffset = Math.round((S.myOffset + d) * 10) / 10;
  paintSubUi();
}
$("subMinus").onclick = () => shiftSub(-0.5);
$("subPlus").onclick = () => shiftSub(0.5);
if ($("subMode")) {
  $("subMode").value = subMode;
  $("subMode").onchange = (e) => {
    subMode = e.target.value === "hud" ? "hud" : "screen";
    store.set("wr_submode", subMode);
    renderSubs();
    toast(subMode === "screen" ? "자막을 3D 스크린에 투사해요" : "자막을 화면 하단에 고정해요", 1800);
  };
}
$("subSize").value = subSize;
const applySubSize = () => {
  document.documentElement.style.setProperty("--sub-size", subSize + "px");
  renderSubs();
};
$("subSize").oninput = (e) => { subSize = +e.target.value; store.set("wr_subsz", subSize); applySubSize(); };
applySubSize();

$("btnPeople").onclick = () => { paintPeople(); $("peopleDlg").showModal(); };
$("optHostOnly").onchange = (e) => net.act("settings", { control: e.target.checked ? "host" : "all" });
$("btnSeatAll").onclick = () => net.act("seatall");
$("btnDelete").onclick = async () => {
  if (!confirm("이 방을 삭제할까요?\n안에 있는 모든 사람이 나가고, 되돌릴 수 없어요.")) return;
  S.roomClosed = true;
  const r = await net.act("close", {}, true);
  if (!r.ok) { S.roomClosed = false; toast(r.error || "방을 삭제하지 못했어요"); return; }
  try { localStorage.removeItem("wr_host_" + code); } catch (e) { /* 무시 */ }
  net.leaveBeacon();
  location.href = "/together";
};
const STYLE_CATS = [
  { id: "all",     label: "전체" },
  { id: "cinema",  label: "시네마 · 아레나", keys: ["classic", "imax", "sphere", "chanel", "allianz", "ivory"] },
  { id: "film",    label: "영화 오마주", keys: ["hk94", "starwars", "hogwarts", "starklab", "jackrabbit", "dragoninn", "twinpeaks"] },
  { id: "aesth",   label: "미학 · 시대", keys: ["frutiger", "y2k", "y2k_future", "again2016", "wallgirl", "mallsoft", "kdept89", "kmart90"] },
  { id: "liminal", label: "리미널",   keys: ["nostalgia", "dreamcore", "poolcore"] },
];
let activeStyleCat = "all";
function paintStyleGrid() {
  const grid = $("styleGrid");
  if (!grid) return;
  const ok = canControl();
  const cur = (theater && theater.themeKey) || S.theme || "classic";
  const catsBox = $("styleCats");
  if (catsBox) {
    catsBox.textContent = "";
    STYLE_CATS.forEach((cat) => {
      const cb = document.createElement("button");
      cb.type = "button";
      cb.className = "style-cat";
      cb.setAttribute("role", "tab");
      cb.setAttribute("aria-selected", String(cat.id === activeStyleCat));
      cb.textContent = cat.id === "all" ? `전체 (${Object.keys(THEMES).length})` : cat.label;
      cb.onclick = () => { activeStyleCat = cat.id; paintStyleGrid(); };
      catsBox.appendChild(cb);
    });
  }
  const catObj = STYLE_CATS.find((c) => c.id === activeStyleCat);
  const entries = Object.entries(THEMES).filter(([k]) => !catObj || !catObj.keys || catObj.keys.includes(k));
  grid.textContent = "";
  entries.forEach(([key, t]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "style-btn";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(key === cur));
    b.disabled = !ok;
    const sw = document.createElement("i");
    sw.style.background = t.swatch;
    const lb = document.createElement("span");
    lb.textContent = t.name;
    b.append(sw, lb);
    b.onclick = async () => {
      if (!canControl() || key === cur || S._themeBusy) return;
      S._themeBusy = true;
      try {
        const r = await net.act("settings", { theme: key }, true);
        if (r.ok) {
          S.theme = key;
          theater && theater.setTheme(key);
          paintVoiceUi();
          if (!S.media && !S.localSolo) idle("상영 대기 중", canControl() ? "하단 영상 · 발표 메뉴에서 상영할 콘텐츠를 선택하세요" : "상영이 시작되면 화면이 자동으로 켜집니다");
          paintStyleGrid();
          toast(`극장 스타일을 「${t.name}」으로 바꿨어요`);
        } else {
          toast(r.error || "스타일을 바꾸지 못했어요");
        }
      } finally {
        S._themeBusy = false;
      }
    };
    grid.appendChild(b);
  });
  const note = $("styleNote");
  if (note) note.textContent = ok ? "상영관마다 인테리어·스크린 비율·좌석 배치가 다르게 바뀝니다. 스피어 시네마는 돔 전체를 채우는 곡면 스크린을 지원해요." : "방장만 극장 스타일을 바꿀 수 있어요.";
}
async function refreshMicList() {
  const sel = $("setMic");
  if (!sel) return;
  const devs = await voice.listMics();
  const cur = voice.deviceId || "";
  sel.textContent = "";
  const def = document.createElement("option");
  def.value = ""; def.textContent = "기본 마이크 (이어폰 자동)";
  sel.appendChild(def);
  devs.forEach((d, idx) => {
    const opt = document.createElement("option");
    opt.value = d.deviceId;
    opt.textContent = d.label || `마이크 ${idx + 1}`;
    sel.appendChild(opt);
  });
  sel.value = cur;
}
function syncGfxUi() {
  if (!theater) return;
  const g = theater.getGraphicsOptions();
  if ($("setQ")) $("setQ").value = g.preset || theater.quality || "high";
  if ($("gfxRes")) $("gfxRes").value = String(g.resScale || "auto");
  if ($("gfxShadow")) $("gfxShadow").value = String(g.shadows || "medium");
  if ($("gfxAniso")) $("gfxAniso").value = String(g.aniso || 4);
  if ($("gfxLight")) $("gfxLight").value = String(g.lighting || "full");
  if ($("gfxBounce")) $("gfxBounce").value = g.dynBounce ? "1" : "0";
  if ($("gfxIbl")) $("gfxIbl").value = String(g.ibl || "high");
  if ($("gfxFx")) $("gfxFx").value = String(g.fx || "high");
  if ($("gfxFpsCap")) $("gfxFpsCap").value = String(g.fpsCap || 0);
  if ($("gfxShowFps")) $("gfxShowFps").checked = !!g.showFps;
  if ($("fpsBadge")) $("fpsBadge").hidden = !g.showFps;
  if ($("gfxSummary")) {
    const rLbl = g.resScale === "auto" ? "자동 해상도" : (g.resScale + "×");
    const sLbl = { off: "그림자 끄기", low: "그림자 낮음", medium: "그림자 보통", high: "그림자 높음" }[g.shadows] || "그림자 보통";
    const fLbl = g.fpsCap ? (g.fpsCap + " FPS") : "무제한 FPS";
    $("gfxSummary").textContent = `${rLbl} · ${sLbl} · ${fLbl}`;
  }
}
function saveGfxStore() {
  if (!theater) return;
  const isMob = /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || "") ||
    (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
    window.innerWidth <= 820;
  const g = theater.getGraphicsOptions();
  store.set(isMob ? "wr_q_mob" : "wr_q", g.preset || theater.quality);
  try { localStorage.setItem(isMob ? "wr_gfx_mob_v2" : "wr_gfx_v2", JSON.stringify(g)); } catch (e) {}
}
function openSettings() {
  syncGfxUi();
  paintStyleGrid();
  refreshMicList();
  $("setDlg").showModal();
}
$("btnSettings").onclick = openSettings;

/* ── 시네마 음향 설정 UI & 43스피커 테스트 · Atmos Unfold · 관객 환호(C) ── */
let spTestRunning = false, spTestCancel = false, spTestingId = null;
let unfoldRunning = false;

function paintAudioEmbedNotice() {
  const el = $("aYtNote");
  const card = $("aYtExtCard");
  if (!el) return;
  const isYt = !!(S.media && S.media.kind === "youtube" && !S.localSolo);
  el.classList.remove("is-ok", "is-warn", "is-info");
  if (!isYt) {
    el.hidden = true;
    if (card) card.hidden = true;
    return;
  }

  if (extAudio.active) {
    if (card) card.hidden = true;
    el.hidden = false;
    el.classList.add("is-ok");
    el.textContent = "시네마 음향 확장 연결됨 — 유튜브에도 HRTF 7.1 · 그랜드 시네마 900 · 6밴드 EQ가 실시간 적용 중이에요.";
    return;
  }

  if (extAudio.installed) {
    if (card) card.hidden = true;
    el.hidden = false;
    el.classList.add("is-warn");
    el.textContent = "확장 프로그램이 설치되어 있어요. 브라우저 우측 상단의 Film Archive 아이콘을 한 번 누르면 유튜브에 시네마 음향이 바로 적용돼요.";
    return;
  }

  const env = detectAudioExtEnv();
  if (env.isChromium && card) {
    el.hidden = true;
    card.hidden = false;
    const dl = $("aYtExtDl");
    const cp = $("aYtExtCopy");
    const addr = $("aYtExtAddr");
    const guide = $("aYtExtGuide");
    const isStore = /^https?:\/\//i.test(YT_AUDIO_EXT_URL);
    if (dl) {
      dl.href = YT_AUDIO_EXT_URL;
      if (isStore) {
        dl.removeAttribute("download");
        dl.target = "_blank";
        dl.rel = "noopener";
        dl.textContent = "확장 프로그램 설치하기 ↗";
      } else {
        dl.setAttribute("download", "filmic-cinema-audio-ext.zip");
        dl.removeAttribute("target");
        dl.textContent = "확장 프로그램 다운로드 (.zip)";
      }
    }
    if (cp) {
      cp.hidden = isStore;
      cp.textContent = `${env.extPage} 복사`;
    }
    if (addr) addr.textContent = env.extPage;
    if (guide) guide.hidden = isStore;
    return;
  }

  if (card) card.hidden = true;
  el.hidden = false;
  el.classList.add("is-info");
  el.textContent = "유튜브 시네마 음향 프로세싱은 PC 크롬·엣지 확장 프로그램에서 지원해요. 내 파일 재생은 현재 기기에서도 바로 적용됩니다.";
}

if ($("aYtExtCopy")) {
  $("aYtExtCopy").onclick = async () => {
    const { extPage } = detectAudioExtEnv();
    try {
      await navigator.clipboard.writeText(extPage);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = extPage;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (__) {}
      ta.remove();
    }
    toast(`${extPage} 주소를 복사했어요 — 새 탭 주소창에 붙여넣어 주세요`, 2600);
  };
}

function triggerCrowdCheer() {
  cinemaAudio.ensure();
  cinemaAudio.resume();
  cinemaAudio.playCrowdCheer(4.2, audioCfg.cheeringVolume ?? 1.0);
  ["🎉", "👏", "✨", "🍿", "🎊", "👏"].forEach((em, idx) => {
    setTimeout(() => floatEmoji(em), idx * 140);
  });
  if (S.joined) net.act("react", { emoji: "👏" }, true);
  toast(`관객 환호성 (${Math.round((audioCfg.cheeringVolume ?? 1.0) * 100)}%)`);
}

function renderSpeakerSvg() {
  const svg = $("aSpeakerSvg");
  if (!svg) return;
  const ns = "http://www.w3.org/2000/svg";
  svg.textContent = "";
  const el = (tag, attrs) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
  };
  svg.appendChild(el("rect", { x: -19.6, y: -25.0, width: 39.2, height: 53.8, fill: "none", stroke: "rgba(255,255,255,0.14)", "stroke-width": 0.35 }));
  svg.appendChild(el("line", { x1: -15.2, y1: -24.2, x2: 15.2, y2: -24.2, stroke: "#f3f4f6", "stroke-width": 0.7, "stroke-linecap": "round" }));

  const colors = { front: "#f3f4f6", side: "#9ca3af", rear: "#9ca3af", overhead: "#60a5fa", sub: "#f59e0b" };
  for (const sp of AUDITORIUM_SPEAKERS) {
    const isHit = spTestingId === sp.id || spTestingId === "ALL" || spTestingId === sp.ch;
    const g = el("g", { class: "sp-dot" });
    const c = el("circle", {
      cx: sp.pos[0], cy: sp.pos[2],
      r: isHit ? 1.55 : 0.92,
      fill: isHit ? "#ef4444" : (colors[sp.group] || "#9ca3af"),
      opacity: sp.group === "overhead" ? 0.82 : 1,
    });
    const ttl = el("title", {});
    ttl.textContent = sp.label;
    c.appendChild(ttl);
    g.appendChild(c);
    g.onclick = () => {
      if (spTestRunning) return;
      cinemaAudio.ensure(); cinemaAudio.resume();
      spTestingId = sp.id;
      renderSpeakerSvg();
      cinemaAudio.testSpeaker(sp);
      toast(`스피커 테스트: ${sp.label}`, 1200);
      setTimeout(() => { if (spTestingId === sp.id) { spTestingId = null; renderSpeakerSvg(); } }, 850);
    };
    svg.appendChild(g);
  }

  const lx = theater ? theater.me.x : 0;
  const lz = theater ? Math.min(28.0, Math.max(-22.0, theater.me.z)) : 12.0;
  svg.appendChild(el("circle", { cx: lx, cy: lz, r: 1.05, fill: "#ef4444" }));
  svg.appendChild(el("circle", { cx: lx, cy: lz, r: 2.3, fill: "none", stroke: "#ef4444", "stroke-width": 0.25, opacity: 0.65 }));

  const note = $("aMapNote");
  if (note && theater) {
    let where = "현재 서 있는 위치";
    if (theater.me.seat >= 0 && theater.me.seat < THEATER_SEAT_COUNT) {
      const p = seatPose(theater.me.seat);
      where = `${p.row + 1}줄 ${p.col + 1}번 좌석`;
    }
    note.textContent = `${where} 기준으로 청취 시점이 맞춰져 있습니다. 스크린 뒤 전면(흰색) · 벽면 서라운드(회색) · 천장 높이(파란색) · 바닥 서브우퍼(주황색) 총 ${AUDITORIUM_SPEAKERS.length}개 가상 스피커가 동작합니다. 점을 누르면 개별 HRTF 테스트음이 재생됩니다.`;
  }
}

function paintAudioUi() {
  const a = audioCfg;
  const preset = AUDIO_PRESETS[a.preset] || AUDIO_PRESETS.theater;
  const active = a.enabled !== false && a.preset !== "original";

  $("aEnabled").checked = a.enabled !== false;

  const pg = $("aPresets");
  pg.textContent = "";
  Object.entries(AUDIO_PRESETS).forEach(([k, p]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "au-preset-btn";
    b.setAttribute("aria-pressed", String(a.preset === k));
    b.innerHTML = `<b>${p.name}</b><span>${p.label}</span>`;
    b.onclick = () => selectAudioPreset(k);
    pg.appendChild(b);
  });
  $("aTagline").textContent = `"${preset.tagline}"`;
  $("aGrandBadge").hidden = a.preset !== "grand_cinema";

  const mv = Math.round((a.master ?? 1.0) * 100);
  const mov = Math.round((a.movie ?? 1.25) * 100);
  $("aMaster").value = String(a.master ?? 1.0);
  if ($("aMasterLbl")) $("aMasterLbl").textContent = `마스터 음량 (${mv}%)`;
  $("aMovie").value = String(a.movie ?? 1.25);
  if ($("aMovieLbl")) $("aMovieLbl").textContent = `영화 음량 증폭 (${mov}%)`;
  $("aVirtual").checked = a.virtualSurround !== false && a.mode !== "stereo" && active;
  $("aVirtual").disabled = !active;

  $("aSurround").value = String(a.surroundIntensity ?? 0.85);
  $("aSurroundLbl").textContent = `서라운드 강도 (${Math.round((a.surroundIntensity ?? 0.85) * 100)}%)`;

  $("aReflections").value = String(a.earlyReflections ?? 0.65);
  $("aReflLbl").textContent = `상영관 벽면 반사음 (${Math.round((a.earlyReflections ?? 0.65) * 100)}%)`;

  $("aBass").value = String(a.bass ?? 0.6);
  $("aBassLbl").textContent = `시네마 저음 임팩트 (${Math.round((a.bass ?? 0.6) * 100)}%)`;

  $("aDialogue").value = String(a.dialogue ?? 0.65);
  $("aDlgLbl").textContent = `대사 및 중음역 명료도 (${Math.round((a.dialogue ?? 0.65) * 100)}%)`;

  $("aTreble").value = String(a.treble ?? 0.5);
  $("aTrebLbl").textContent = `고음역 및 공기감 (${Math.round((a.treble ?? 0.5) * 100)}%)`;

  $("aReverb").value = String(a.reverb ?? 0.16);
  $("aAmbience").checked = !!a.ambience && active;
  $("aAmbience").disabled = !active;

  const cv = Math.round((a.cheeringVolume ?? 1.0) * 100);
  $("aCheerVol").value = String(a.cheeringVolume ?? 1.0);
  $("aCheerLbl").textContent = `관객 환호성 음량 (${cv}%)`;
  $("aCheerUp").textContent = `+ 음량 (${cv}%)`;

  const eq = a.eq || DEFAULT_AUDIO.eq;
  const fmtDb = (v) => (v >= 0 ? "+" : "") + Number(v).toFixed(1) + " dB";
  $("aEqSub").value = String(eq.subBass);     $("aEqSubL").textContent = `초저음 (50 Hz) ${fmtDb(eq.subBass)}`;
  $("aEqBass").value = String(eq.bass);       $("aEqBassL").textContent = `저음 (130 Hz) ${fmtDb(eq.bass)}`;
  $("aEqLowMid").value = String(eq.lowMid);   $("aEqLowMidL").textContent = `중저음 (420 Hz) ${fmtDb(eq.lowMid)}`;
  $("aEqPres").value = String(eq.presence);   $("aEqPresL").textContent = `프레즌스 (2.5 kHz) ${fmtDb(eq.presence)}`;
  $("aEqHighMid").value = String(eq.highMid); $("aEqHighMidL").textContent = `중고음 (5.0 kHz) ${fmtDb(eq.highMid)}`;
  $("aEqTreb").value = String(eq.treble);     $("aEqTrebL").textContent = `고음 / X-커브 (9.5 kHz) ${fmtDb(eq.treble)}`;

  const chs = cinemaAudio.ctx ? cinemaAudio.outputChannels : 2;
  $("aRouteDisc").disabled = !(chs > 2);
  $("aRouteSeg").querySelectorAll("[data-route]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.route === (a.mode || "virtual")));
  });
  $("aHwInfo").textContent = chs > 2
    ? `하드웨어 출력: ${chs}채널 (멀티채널 지원)`
    : "하드웨어 출력: 2채널 (스테레오 헤드폰 · 스피커)";

  paintAudioEmbedNotice();
  renderSpeakerSvg();
}

function patchAudio(p) {
  audioCfg = { ...audioCfg, ...p, eq: { ...(audioCfg.eq || DEFAULT_AUDIO.eq), ...(p.eq || {}) } };
  vol = Math.max(0, Math.min(300, Math.round((audioCfg.master ?? 1.0) * 100)));
  saveAudioCfg();
  ytDual.syncMode();
  applyVolume();
  paintAudioUi();
}

function selectAudioPreset(key) {
  const p = AUDIO_PRESETS[key];
  if (!p) return;
  cinemaAudio.ensure(); cinemaAudio.resume();
  patchAudio({
    preset: key,
    enabled: p.enabled,
    mode: p.mode,
    virtualSurround: p.virtualSurround,
    surroundIntensity: p.surroundIntensity,
    earlyReflections: p.earlyReflections,
    dialogue: p.dialogue,
    bass: p.bass,
    treble: p.treble,
    ambience: p.ambience,
    ambient: p.ambient,
    reverb: p.reverb,
    eq: { ...p.eq },
  });
  toast(`음향 프리셋: ${p.name}`);
}

function stopSpeakerTest() {
  spTestCancel = true;
  spTestRunning = false;
  extAudio.pushConfig();
  spTestingId = null;
  cinemaAudio.stopEffects();
  $("aTestStop").hidden = true;
  $("aTestBanner").hidden = true;
  $("aTestAll").textContent = "전체 스피커 테스트";
  renderSpeakerSvg();
}

async function runSpeakerTestAll() {
  if (spTestRunning) { stopSpeakerTest(); return; }
  spTestRunning = true;
  extAudio.pushConfig();
  spTestCancel = false;
  cinemaAudio.ensure(); cinemaAudio.resume();
  const list = getOrderedSpeakers(AUDITORIUM_SPEAKERS);
  const total = list.length + 1;
  $("aTestStop").hidden = false;
  $("aTestBanner").hidden = false;
  $("aTestAll").textContent = "테스트 중…";

  for (let i = 0; i < list.length; i++) {
    if (spTestCancel) break;
    const sp = list[i];
    spTestingId = sp.id;
    $("aTestName").textContent = `${sp.label} 테스트 중`;
    $("aTestIdx").textContent = `${i + 1} / ${total}`;
    $("aTestBar").style.width = `${Math.round(((i + 1) / total) * 100)}%`;
    renderSpeakerSvg();
    cinemaAudio.testSpeaker(sp);
    await new Promise((r) => setTimeout(r, 420));
  }
  if (!spTestCancel) {
    spTestingId = "ALL";
    $("aTestName").textContent = "전체 43채널 풀 시어터 앙상블";
    $("aTestIdx").textContent = `${total} / ${total}`;
    $("aTestBar").style.width = "100%";
    $("aTestAll").textContent = "풀 앙상블…";
    renderSpeakerSvg();
    cinemaAudio.testEnsemble(AUDITORIUM_SPEAKERS);
    await new Promise((r) => setTimeout(r, 2100));
  }
  const finished = !spTestCancel;
  stopSpeakerTest();
  if (finished) toast(`전체 ${list.length}개 스피커 + 풀 앙상블 테스트를 마쳤어요`);
}

function openAudioDialog() {
  cinemaAudio.ensure();
  window.postMessage({ tag: "fa-ext-ping" }, "*");
  paintAudioUi();
  $("audioDlg").showModal();
}

$("btnAudio").onclick = openAudioDialog;
$("audioDlg").addEventListener("close", () => { if (spTestRunning) stopSpeakerTest(); });

$("aEnabled").onchange = (e) => {
  if (!e.target.checked) selectAudioPreset("original");
  else selectAudioPreset(audioCfg.preset === "original" ? "theater" : audioCfg.preset || "theater");
};
$("aReset").onclick = () => {
  patchAudio({ ...DEFAULT_AUDIO, eq: { ...DEFAULT_AUDIO.eq } });
  toast("기본 시어터 음향 설정으로 초기화했어요");
};
$("aMaster").oninput = (e) => patchAudio({ master: +e.target.value, muted: false });
$("aMovie").oninput = (e) => patchAudio({ movie: +e.target.value });
$("aVirtual").onchange = (e) => patchAudio({ virtualSurround: e.target.checked, mode: e.target.checked ? "virtual" : "stereo" });
$("aSurround").oninput = (e) => patchAudio({ surroundIntensity: +e.target.value });
$("aReflections").oninput = (e) => patchAudio({ earlyReflections: +e.target.value });
$("aBass").oninput = (e) => patchAudio({ bass: +e.target.value });
$("aDialogue").oninput = (e) => patchAudio({ dialogue: +e.target.value });
$("aTreble").oninput = (e) => patchAudio({ treble: +e.target.value });
$("aReverb").oninput = (e) => patchAudio({ reverb: +e.target.value });
$("aAmbience").onchange = (e) => { cinemaAudio.ensure(); cinemaAudio.resume(); patchAudio({ ambience: e.target.checked }); };
$("aCheerVol").oninput = (e) => patchAudio({ cheeringVolume: +e.target.value });
$("aCheerUp").onclick = () => patchAudio({ cheeringVolume: Math.min(2.0, Math.round(((audioCfg.cheeringVolume ?? 1) + 0.15) * 100) / 100) });
$("aCheerDown").onclick = () => patchAudio({ cheeringVolume: Math.max(0.2, Math.round(((audioCfg.cheeringVolume ?? 1) - 0.15) * 100) / 100) });
$("aCheerTest").onclick = triggerCrowdCheer;

$("aEqToggle").onclick = () => {
  const open = $("aEqBody").hidden;
  $("aEqBody").hidden = !open;
  $("aEqToggle").setAttribute("aria-expanded", String(open));
};
$("aEqFlat").onclick = () => patchAudio({ eq: { subBass: 0, bass: 0, lowMid: 0, presence: 0, highMid: 0, treble: 0 } });
[
  ["aEqSub", "subBass"], ["aEqBass", "bass"], ["aEqLowMid", "lowMid"],
  ["aEqPres", "presence"], ["aEqHighMid", "highMid"], ["aEqTreb", "treble"],
].forEach(([id, k]) => {
  $(id).oninput = (e) => patchAudio({ eq: { [k]: +e.target.value } });
});

$("aRouteSeg").onclick = (e) => {
  const b = e.target.closest && e.target.closest("[data-route]");
  if (!b || b.disabled) return;
  const r = b.dataset.route;
  patchAudio({ mode: r, virtualSurround: r !== "stereo" });
};

$("aTestAll").onclick = runSpeakerTestAll;
$("aTestStop").onclick = stopSpeakerTest;

$("aUnfoldBtn").onclick = async () => {
  if (unfoldRunning) {
    unfoldRunning = false;
    cinemaAudio.cancelUnfold();
    $("aUnfoldBtn").classList.remove("on");
    $("aUnfoldBtn").textContent = "언폴드 시연";
    $("aUnfoldBox").hidden = true;
    return;
  }
  unfoldRunning = true;
  if (audioCfg.preset !== "atmos") selectAudioPreset("atmos");
  $("aUnfoldBtn").classList.add("on");
  $("aUnfoldBtn").textContent = "시연 중지";
  $("aUnfoldBox").hidden = false;
  await cinemaAudio.playUnfoldSequence((info) => {
    if (!unfoldRunning) return;
    $("aUnfoldLabel").textContent = info.label;
    const pct = Math.round(info.progress * 100);
    $("aUnfoldPct").textContent = `${pct}%`;
    $("aUnfoldBar").style.width = `${pct}%`;
    $("aUnfoldPhases").querySelectorAll("[data-ph]").forEach((s) => {
      s.classList.toggle("on", +s.dataset.ph <= info.phase);
    });
  });
  unfoldRunning = false;
  $("aUnfoldBtn").classList.remove("on");
  $("aUnfoldBtn").textContent = "언폴드 시연";
  setTimeout(() => { if (!unfoldRunning) $("aUnfoldBox").hidden = true; }, 1600);
};

$("btnStyle").onclick = openSettings;
$("setMic").onchange = async (e) => {
  try {
    await voice.setDevice(e.target.value);
    toast("마이크 장치를 변경했어요");
  } catch (err) {
    toast(err.message || "마이크를 바꾸지 못했어요");
  }
};

/* ── 카페 라운지 & 보이스 대화 ── */
const speakingUids = new Set();
function paintVoiceUi() {
  const inLounge = !!(theater && theater.zone === "lounge");
  const st = voice.status();
  const anyMicOn = st.micOn || [...S.members.values()].some((m) => m && m.mic);
  const bz = $("btnZone"), bv = $("btnVoice"), vb = $("voiceBar"), vm = $("vMicBtn");
  const isAllianzRoom = !!((theater && theater.themeKey === "allianz") || S.theme === "allianz");
  if (bz) {
    bz.textContent = isAllianzRoom ? (inLounge ? "경기장 입장" : "외부 광장") : (inLounge ? "상영관으로" : "라운지");
    bz.title = isAllianzRoom ? "외부 광장 ↔ 경기장 내부 이동" : "독립 라운지로 텔레포트 / 상영관으로 복귀";
    bz.classList.toggle("in-lounge", inLounge);
  }
  const bt = $("btnAlTime"), bf = $("btnAlFacade");
  if (bt) {
    bt.hidden = !isAllianzRoom;
    if (isAllianzRoom) {
      const isDay = !!(theater && theater.allianzTime === "day");
      bt.textContent = isDay ? "낮 · 주간" : "밤 · 야간";
      bt.classList.toggle("on", isDay);
    }
  }
  if (bf) {
    const isDay = !!(theater && theater.allianzTime === "day");
    bf.hidden = !(isAllianzRoom && inLounge && !isDay);
    if (!bf.hidden) {
      const isSil = !!(theater && theater.allianzFacade === "silver");
      bf.textContent = isSil ? "실버 외벽" : "레드 외벽";
      bf.classList.toggle("on", isSil);
    }
  }
  if (bv) {
    bv.classList.toggle("on", st.micOn);
    bv.textContent = st.micOn ? "마이크 켜짐" : "보이스";
    bv.title = st.micOn ? "마이크 끄기 (V)" : "보이스 마이크 켜기 (V) — 상영관·라운지 어디서나 가능";
  }
  if (vb) vb.hidden = !(inLounge || anyMicOn || speakingUids.size > 0);
  if (vm) {
    vm.classList.toggle("on", st.micOn);
    vm.textContent = st.micOn ? "음소거 (V)" : "마이크 켜기 (V)";
  }
  const dot = $("voiceDot");
  if (dot) dot.classList.toggle("live", anyMicOn || speakingUids.size > 0);
  const vt = $("voiceText");
  if (vt) {
    const place = inLounge ? "라운지 보이스" : "상영관 보이스";
    const total = Math.max(1, S.members.size);
    vt.textContent = st.micOn
      ? `${place} · 마이크 켜짐 (${total}명)`
      : (anyMicOn ? `${place} · 대화 듣는 중 (${total}명)` : `${place} · ${total}명 참여 중`);
  }
  const sp = $("voiceSpeakers");
  if (sp) {
    sp.textContent = "";
    speakingUids.forEach((uid) => {
      const m = S.members.get(uid);
      if (!m) return;
      const b = document.createElement("b");
      b.textContent = m.name;
      sp.appendChild(b);
    });
  }
}

async function toggleZone() {
  if (!theater || !S.joined) return;
  if (theater.me.seat >= 0) await standUp();
  const p = theater.zone === "lounge" ? theater.goToTheater() : theater.goToLounge();
  net.act("move", { x: p.x, z: p.z, ry: p.ry, hp: theater.me.pitch, mv: false }, true);
}

async function toggleVoiceMic() {
  if (!theater || !S.joined) return;
  try {
    voice.unlockAudio();
    const on = await voice.toggleMic();
    const meM = S.me && S.members.get(S.me.uid);
    if (meM) meM.mic = on;
    refreshMicList();
    toast(on ? "마이크가 켜졌어요 (V 키로 끌 수 있어요)" : "마이크를 껐어요");
  } catch (e) {
    toast(e.message || "마이크 권한을 허용해 주세요", 4500);
  }
  paintPeople();
  paintVoiceUi();
}

$("btnZone").onclick = toggleZone;
if ($("btnAlTime")) {
  $("btnAlTime").onclick = () => {
    if (!theater || theater.themeKey !== "allianz") return;
    const next = theater.allianzTime === "day" ? "night" : "day";
    theater.setAllianzTime(next);
    paintVoiceUi();
    toast(next === "day" ? "알리안츠 아레나 — 주간(낮) 모드로 전환했어요" : "알리안츠 아레나 — 야간(밤) 모드로 전환했어요", 2200);
  };
}
if ($("btnAlFacade")) {
  $("btnAlFacade").onclick = () => {
    if (!theater || theater.themeKey !== "allianz") return;
    const next = theater.allianzFacade === "silver" ? "red" : "silver";
    theater.setAllianzFacade(next);
    paintVoiceUi();
    toast(next === "silver" ? "외부 유리 외벽 — 실버 화이트 + 블루 로고" : "외부 유리 외벽 — 바이에른 레드 글래스", 2200);
  };
}
$("btnVoice").onclick = toggleVoiceMic;
$("vMicBtn").onclick = toggleVoiceMic;
$("vVol").oninput = (e) => {
  const v = +e.target.value;
  voice.setVolume(v / 100);
  setRange($("vVol"), v);
  $("vVol").title = `보이스 음량 (${v}%)`;
};
setRange($("vVol"), 120);
voice.setVolume(1.2);

/* ── 라운지 LP 바 유튜브 배경 음악 (극장 내부에서는 100% 음소거·정지) ── */
function isInLoungeNow() {
  return !!(theater && theater.zone === "lounge");
}

function lpExpectedPos(m = S.loungeMusic) {
  if (!m) return 0;
  if (!m.playing) return Math.max(0, Number(m.pos) || 0);
  const dt = Math.max(0, net.serverNow() - (Number(m.ref) || 0));
  return Math.max(0, (Number(m.pos) || 0) + dt);
}

function silenceLpForTheater() {
  try {
    lpYt.setMuted(true);
    lpYt.setVolume(0);
    if (lpYt.ready && lpYt.playing()) lpYt.pause();
  } catch (_) {}
}

function applyLpVolume() {
  const inLounge = isInLoungeNow();
  const gain = inLounge ? Math.max(0, Math.min(1, lpVol / 100)) : 0;
  lpYt.setVolume(gain);
  lpYt.setMuted(!inLounge || lpVol === 0);
  if ($("lpVol")) { $("lpVol").value = String(lpVol); setRange($("lpVol"), lpVol); }
  if ($("lpVolLbl")) $("lpVolLbl").textContent = `배경 음량 (${lpVol}%)`;
}

function syncLoungeMusic(forceSeek = false) {
  const m = S.loungeMusic;
  const inLounge = isInLoungeNow();
  if (theater) theater.setLpPlaying(!!(m && m.playing));
  paintLpUi();

  // 극장 안에서는 절대 로드·재생·소리 출력 금지
  if (!inLounge) {
    silenceLpForTheater();
    return;
  }

  if (!m || !m.id) {
    if (lpYtLoadedId) {
      lpYt.unload();
      lpYtLoadedId = null;
    }
    return;
  }

  const targetPos = lpExpectedPos(m);
  if (lpYtLoadedId !== m.id) {
    lpYtLoadedId = m.id;
    lpYt.setVolume(lpVol / 100);
    lpYt.setMuted(lpVol === 0);
    lpYt.load(m.id, targetPos);
    return;
  }

  applyLpVolume();
  if (!lpYt.ready) return;

  const cur = lpYt.time();
  if (forceSeek || Math.abs(cur - targetPos) > 2.5) {
    lpYt.seek(targetPos);
  }
  if (m.playing) {
    if (!lpYt.playing()) lpYt.play();
  } else {
    if (lpYt.playing()) lpYt.pause();
  }
}

lpYt.on("ready", () => {
  if (!isInLoungeNow() || !S.loungeMusic) {
    silenceLpForTheater();
    return;
  }
  applyLpVolume();
  const pos = lpExpectedPos(S.loungeMusic);
  if (pos > 1) lpYt.seek(pos);
  if (S.loungeMusic.playing) lpYt.play();
  else lpYt.pause();
});

lpYt.on("title", (t) => {
  if (S.loungeMusic && t && (!S.loungeMusic.title || S.loungeMusic.title === "라운지 LP 음악")) {
    S.loungeMusic.title = t;
    paintLpUi();
  }
});

lpYt.on("ended", () => {
  if (isInLoungeNow() && S.loungeMusic && S.loungeMusic.playing) {
    lpYt.seek(0);
    lpYt.play();
  }
});

lpYt.on("error", (msg) => {
  if (isInLoungeNow()) toast("LP 음악 재생 오류: " + msg, 3200);
});

function paintLpUi() {
  const m = S.loungeMusic;
  const inLounge = isInLoungeNow();
  const playing = !!(m && m.playing);
  const ok = canControl();

  const btn = $("btnLpBar");
  if (btn) {
    btn.hidden = !inLounge;
    btn.classList.toggle("playing", playing);
    btn.textContent = playing ? "LP 재생 중" : "LP 바";
    btn.title = playing && m.title ? `라운지 LP: ${m.title}` : "라운지 LP 바 배경 음악";
  }
  if ($("lpDiscIcon")) $("lpDiscIcon").classList.toggle("spin", playing);
  if ($("lpNowTitle")) $("lpNowTitle").textContent = m ? (m.title || "라운지 LP 음악") : "재생 중인 곡 없음";
  if ($("lpNowSub")) {
    $("lpNowSub").textContent = m
      ? (playing ? `라운지 배경 음악 재생 중 · 음량 ${lpVol}%` : "일시정지됨")
      : "아래에서 재즈·음악을 검색하거나 유튜브 링크를 넣어 보세요";
  }
  if ($("lpPlayBtn")) {
    $("lpPlayBtn").disabled = !m || !ok;
    $("lpPlayBtn").textContent = playing ? "일시정지" : "재생";
  }
  if ($("lpStopBtn")) $("lpStopBtn").hidden = !m || !ok;
  applyLpVolume();
}

function openLpDialog() {
  if (!isInLoungeNow()) {
    toast("라운지의 LP 바에서만 음악을 틀 수 있어요", 2400);
    return;
  }
  const dlg = $("lpDlg");
  if (!dlg) return;
  if ($("lpErr")) $("lpErr").textContent = "";
  paintLpUi();
  if (!dlg.open) dlg.showModal();
  setTimeout(() => { if ($("lpSearchIn")) $("lpSearchIn").focus(); }, 40);
}

async function playLpYouTube(id, title, start = 0) {
  if (!canControl()) { if ($("lpErr")) $("lpErr").textContent = "이 방은 방장만 곡을 바꿀 수 있어요"; return; }
  if ($("lpErr")) $("lpErr").textContent = "";
  const r = await net.act("lp_load", { id, title: title || "라운지 LP 음악", start: start || 0 }, true);
  if (r.ok) {
    if ($("lpSearchIn")) $("lpSearchIn").value = "";
    if ($("lpResults")) { $("lpResults").hidden = true; $("lpResults").textContent = ""; }
    toast(`라운지 LP 재생: ${title || "유튜브 음악"} (배경 음량 ${lpVol}%)`, 2600);
  } else if ($("lpErr")) {
    $("lpErr").textContent = r.error || "곡을 틀지 못했어요";
  }
}

async function runLpSearch() {
  const inp = $("lpSearchIn"), err = $("lpErr"), box = $("lpResults"), btn = $("lpSearchGo");
  if (!inp) return;
  const raw = inp.value.trim();
  if (err) err.textContent = "";
  if (!raw) return;
  if (!canControl()) { if (err) err.textContent = "이 방은 방장만 곡을 바꿀 수 있어요"; return; }

  const direct = parseYouTube(raw);
  if (direct) {
    await playLpYouTube(direct.id, "", direct.start || 0);
    return;
  }

  if (box) { box.hidden = false; box.innerHTML = '<p class="sub" style="margin:6px 2px">유튜브에서 음악 찾는 중…</p>'; }
  if (btn) { btn.disabled = true; btn.textContent = "검색 중…"; }
  try {
    let items = [];
    try {
      const res = await fetch("/api/watch/ytsearch?q=" + encodeURIComponent(raw));
      const j = await res.json();
      if (res.ok && j && j.ok && Array.isArray(j.items)) items = j.items;
    } catch (_) {}
    if (!items.length) items = await clientFallbackYtSearch(raw);

    if (!box) return;
    box.textContent = "";
    if (!items.length) {
      box.hidden = true;
      if (err) err.textContent = `「${raw}」 검색 결과가 없어요. 유튜브 링크를 직접 붙여넣어 보세요.`;
      return;
    }
    box.hidden = false;
    items.slice(0, 8).forEach((it) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "yt-item";
      const img = document.createElement("img");
      img.src = it.thumb || `https://i.ytimg.com/vi/${it.id}/mqdefault.jpg`;
      img.alt = ""; img.loading = "lazy";
      const meta = document.createElement("div");
      meta.className = "yt-meta";
      const b = document.createElement("b"); b.textContent = it.title || it.id;
      const sp = document.createElement("span");
      sp.textContent = [it.channel, it.duration].filter(Boolean).join(" · ") || "YouTube";
      meta.append(b, sp);
      row.append(img, meta);
      row.onclick = () => playLpYouTube(it.id, it.title || "", 0);
      box.appendChild(row);
    });
  } catch (_) {
    if (err) err.textContent = "검색에 실패했어요. 유튜브 링크를 직접 붙여넣어 보세요.";
    if (box) box.hidden = true;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "검색"; }
  }
}

if ($("btnLpBar")) $("btnLpBar").onclick = openLpDialog;

/* ── 3D 벽면 포스터 액자 교체 모달 ── */
let activePosterSlot = null;
function openPosterDialog(pf) {
  if (!pf || !$("posterDlg")) return;
  if (!canControl()) { toast("방장만 포스터 액자를 바꿀 수 있어요"); return; }
  theater && theater.exitFpsLook();
  activePosterSlot = pf.slot;
  $("posterDlgTitle").textContent = pf.label || "포스터 액자 교체";
  $("posterDlgSub").textContent = `현재 포스터: ${pf.title || "기본 포스터"} — 원하는 영화를 검색해 교체하세요.`;
  $("posterErr").textContent = "";
  $("posterGrid").innerHTML = "";
  $("posterSearchIn").value = "";
  $("posterDlg").showModal();
  setTimeout(() => { $("posterSearchIn") && $("posterSearchIn").focus(); }, 60);
}
async function searchPosterMovies() {
  const q = ($("posterSearchIn").value || "").trim();
  if (!q) { $("posterErr").textContent = "영화 제목을 입력해 주세요"; return; }
  $("posterErr").textContent = "";
  $("posterGrid").innerHTML = '<p class="sub" style="grid-column:1/-1;margin:8px 0">TMDB에서 영화를 찾는 중…</p>';
  try {
    const res = await fetch("/api/watch/tmdb-search?q=" + encodeURIComponent(q));
    const d = await res.json();
    const items = (d && d.items) || [];
    if (!items.length) {
      $("posterGrid").innerHTML = '<p class="sub" style="grid-column:1/-1;margin:8px 0">검색 결과가 없어요. 다른 제목으로 검색해 보세요.</p>';
      return;
    }
    $("posterGrid").innerHTML = "";
    items.forEach((it) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pp-card";
      btn.innerHTML = `<img src="${esc(it.thumb)}" alt="" loading="lazy"><b>${esc(it.title)}</b><span>${esc(it.year || "")}</span>`;
      btn.onclick = async () => {
        if (!activePosterSlot) return;
        const r = await net.act("poster", { slot: activePosterSlot, tmdb_id: it.id, title: it.title, sub: it.year || "" }, true);
        if (r && r.ok) {
          theater && theater.setPoster(activePosterSlot, it.id, it.title, it.year || "");
          $("posterDlg").close();
          toast(`포스터를 《${it.title}》로 교체했어요`);
        } else {
          $("posterErr").textContent = (r && r.error) || "포스터를 바꾸지 못했어요";
        }
      };
      $("posterGrid").appendChild(btn);
    });
  } catch (e) {
    $("posterErr").textContent = "영화 검색 중 오류가 발생했어요";
    $("posterGrid").innerHTML = "";
  }
}
if ($("posterSearchGo")) $("posterSearchGo").onclick = searchPosterMovies;
if ($("posterSearchIn")) $("posterSearchIn").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); searchPosterMovies(); } });
if ($("posterResetBtn")) $("posterResetBtn").onclick = async () => {
  if (!activePosterSlot) return;
  const r = await net.act("poster", { slot: activePosterSlot, tmdb_id: 0 }, true);
  if (r && r.ok) {
    const rec = theater && theater.posterFrames && theater.posterFrames.get(activePosterSlot);
    if (rec) theater.setPoster(activePosterSlot, rec.defaultTmdbId, rec.defaultTitle, rec.defaultSub);
    $("posterDlg").close();
    toast("기본 포스터로 복원했어요");
  }
};
if ($("lpSearchGo")) $("lpSearchGo").onclick = runLpSearch;
if ($("lpSearchIn")) $("lpSearchIn").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); runLpSearch(); }
});
if ($("lpPlayBtn")) $("lpPlayBtn").onclick = () => {
  if (!S.loungeMusic || !canControl()) return;
  const pos = lpYt.ready ? lpYt.time() : lpExpectedPos();
  net.act(S.loungeMusic.playing ? "lp_pause" : "lp_play", { pos }, true);
};
if ($("lpStopBtn")) $("lpStopBtn").onclick = () => {
  if (!canControl()) return;
  net.act("lp_stop", {}, true);
};
if ($("lpVol")) {
  $("lpVol").value = String(lpVol);
  setRange($("lpVol"), lpVol);
  $("lpVol").oninput = (e) => {
    lpVol = Math.max(0, Math.min(100, +e.target.value));
    store.set("wr_lp_vol", lpVol);
    applyLpVolume();
    if ($("lpNowSub") && S.loungeMusic && S.loungeMusic.playing) {
      $("lpNowSub").textContent = `라운지 배경 음악 재생 중 · 음량 ${lpVol}%`;
    }
  };
}
applyLpVolume();

// 안전 감시: 극장 안에 있는 동안 LP 유튜브 오디오가 단 한 순간도 새지 않도록 보장
setInterval(() => {
  if (!isInLoungeNow()) silenceLpForTheater();
}, 500);


voice.on("state", () => paintVoiceUi());
voice.on("speaking", ({ uid, on }) => {
  if (on) speakingUids.add(uid); else speakingUids.delete(uid);
  if (theater && uid !== (S.me && S.me.uid)) theater.setAvatarSpeaking(uid, on);
  paintVoiceUi();
});
setInterval(() => {
  if (!theater) return;
  if (theater.zone === "lounge") voice.updateSpatial(theater.me, theater.avatars);
  cinemaAudio.setListener(theater.cam.x, theater.cam.y, theater.cam.z, theater.me.yaw, theater.me.pitch);
  extAudio.pushListener(theater.cam.x, theater.cam.y, theater.cam.z, theater.me.yaw, theater.me.pitch);
  if ($("audioDlg") && $("audioDlg").open && !spTestRunning) renderSpeakerSvg();
}, 220);
$("setQ").onchange = (e) => {
  const v = e.target.value;
  if (!theater) return;
  if (GFX_PRESETS[v]) {
    theater.setQuality(v);
    syncGfxUi();
    saveGfxStore();
  } else {
    if ($("gfxAdv")) $("gfxAdv").open = true;
  }
};
function applyGfxFromControls() {
  if (!theater) return;
  theater.setGraphicsOptions({
    resScale:  $("gfxRes") ? $("gfxRes").value : "auto",
    shadows:   $("gfxShadow") ? $("gfxShadow").value : "medium",
    aniso:     $("gfxAniso") ? Number($("gfxAniso").value) : 4,
    lighting:  $("gfxLight") ? $("gfxLight").value : "full",
    dynBounce: $("gfxBounce") ? $("gfxBounce").value === "1" : true,
    ibl:       $("gfxIbl") ? $("gfxIbl").value : "high",
    fx:        $("gfxFx") ? $("gfxFx").value : "high",
    fpsCap:    $("gfxFpsCap") ? Number($("gfxFpsCap").value) : 0,
    showFps:   $("gfxShowFps") ? !!$("gfxShowFps").checked : false,
  });
  syncGfxUi();
  saveGfxStore();
}
["gfxRes", "gfxShadow", "gfxAniso", "gfxLight", "gfxBounce", "gfxIbl", "gfxFx", "gfxFpsCap", "gfxShowFps"].forEach((id) => {
  const el = $(id);
  if (el) el.onchange = applyGfxFromControls;
});
if ($("gfxResetBtn")) $("gfxResetBtn").onclick = () => {
  if (!theater) return;
  const isMob = /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || "") ||
    (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
    window.innerWidth <= 820;
  theater.setQuality(isMob ? "low" : "high");
  theater.setGraphicsOptions({ showFps: false }, isMob ? "low" : "high");
  syncGfxUi();
  saveGfxStore();
  toast("그래픽을 기기 권장값으로 복원했어요");
};
$("setTags").onchange = (e) => { store.set("wr_tags", e.target.value); if (theater) theater.showTags(e.target.value === "1"); };

// ── AI 관객 채우기 (0% ~ 100%, 10% 단위) 양쪽 패널 실시간 동기화 (v351) ──
let crowdPctPref = Math.max(0, Math.min(100, Math.round((Number(store.get("wr_crowd_pct", "0")) || 0) / 10) * 10));
function applyCrowdPct(pct, save) {
  crowdPctPref = Math.max(0, Math.min(100, Math.round((Number(pct) || 0) / 10) * 10));
  if (save) store.set("wr_crowd_pct", String(crowdPctPref));
  let st = { pct: crowdPctPref, active: 0, total: 0 };
  if (theater && typeof theater.setCrowdDensity === "function") {
    st = theater.setCrowdDensity(crowdPctPref) || st;
  }
  const badgeTxt = st.active > 0 ? `(${st.active} / ${st.total}석)` : "(빈 객석)";
  ["setCrowd", "setCrowd2"].forEach((id) => { if ($(id)) $(id).value = String(crowdPctPref); });
  ["crowdPctVal", "crowdPctVal2"].forEach((id) => { if ($(id)) $(id).textContent = crowdPctPref + "%"; });
  ["crowdCntBadge", "crowdCntBadge2"].forEach((id) => { if ($(id)) $(id).textContent = badgeTxt; });
  document.querySelectorAll("#setCrowdPills [data-cpct], #setCrowdPills2 [data-cpct]").forEach((b) => {
    b.classList.toggle("on", Number(b.dataset.cpct) === crowdPctPref);
  });
  if (typeof syncAiChatBarUi === "function") syncAiChatBarUi();
}
["setCrowd", "setCrowd2"].forEach((id) => {
  if ($(id)) $(id).oninput = (e) => applyCrowdPct(e.target.value, true);
});
document.querySelectorAll("#setCrowdPills [data-cpct], #setCrowdPills2 [data-cpct]").forEach((b) => {
  b.onclick = () => applyCrowdPct(Number(b.dataset.cpct), true);
});
setTimeout(() => { if (theater) applyCrowdPct(crowdPctPref, false); }, 450);

$("btnInvite").onclick = async () => {
  try { await navigator.clipboard.writeText(location.href); toast("초대 링크를 복사했어요"); }
  catch (e) { prompt("이 링크를 복사해서 친구에게 보내세요", location.href); }
};
let pseudoFullscreen = false;
let extFullscreen = false;
function isFullscreenNow() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement || pseudoFullscreen || extFullscreen);
}
function syncFullscreenUi() {
  const on = isFullscreenNow();
  document.body.classList.toggle("is-fullscreen", on);
  if ($("btnFull")) {
    $("btnFull").classList.toggle("on", on);
    $("btnFull").setAttribute("aria-pressed", String(on));
    $("btnFull").title = on ? "전체 화면 나가기" : "전체 화면";
  }
  if (on) {
    document.body.classList.remove("mob-chat-open");
    if ($("btnMobChat")) { $("btnMobChat").classList.remove("on"); $("btnMobChat").setAttribute("aria-pressed", "false"); }
  }
  if (theater) {
    theater.resize();
    setTimeout(() => { if (theater) theater.resize(); }, 80);
  }
}
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement) {
    pseudoFullscreen = false;
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {}
  }
  syncFullscreenUi();
});
document.addEventListener("webkitfullscreenchange", syncFullscreenUi);

$("btnFull").onclick = async () => {
  const on = isFullscreenNow();
  if (on) {
    pseudoFullscreen = false;
    if (extFullscreen && extAudio.installed) {
      const res = await extAudio.setFullscreen(false);
      if (res && res.ok) extFullscreen = false;
    } else {
      extFullscreen = false;
    }
    try {
      if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (_) {}
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {}
    syncFullscreenUi();
    return;
  }
  // 확장 프로그램(tabCapture)이 켜져 있으면 크롬이 requestFullscreen을 탭 내부로 제한하므로
  // 확장의 chrome.windows.update API로 진짜 OS 전체 화면으로 전환합니다!
  if (extAudio.active && extAudio.installed) {
    const res = await extAudio.setFullscreen(true);
    if (res && res.ok && res.fullscreen) {
      extFullscreen = true;
      syncFullscreenUi();
      return;
    }
  }
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  let enteredNative = false;
  if (req) {
    try {
      const p = req.call(el);
      if (p && typeof p.then === "function") await p;
      enteredNative = !!(document.fullscreenElement || document.webkitFullscreenElement);
    } catch (_) {}
  }
  if (!enteredNative) {
    pseudoFullscreen = true;
    toast("전체 화면 감상 모드로 전환했어요 (F11로 창 전체 화면 가능)", 2200);
  }
  try {
    if (window.matchMedia && window.matchMedia("(pointer:coarse)").matches && screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock("landscape");
    }
  } catch (_) {}
  syncFullscreenUi();
};
window.addEventListener("resize", () => {
  if (extAudio.installed && (extFullscreen || extAudio.active)) {
    window.postMessage({ tag: "fa-ext-win-state" }, "*");
  }
}, { passive: true });
$("btnLeave").onclick = () => { net.leaveBeacon(); location.href = "/together"; };
$("btnStand").onclick = () => doInteract();
if ($("btnMobSit")) $("btnMobSit").onclick = () => doInteract();
if ($("btnMobJump")) $("btnMobJump").onclick = () => { theater && theater.jump(); wake(); };
if ($("btnMobChat")) {
  $("btnMobChat").onclick = () => {
    const open = document.body.classList.toggle("mob-chat-open");
    $("btnMobChat").classList.toggle("on", open);
    $("btnMobChat").setAttribute("aria-pressed", String(open));
    if (open) {
      chatEl.classList.add("open");
      syncMobileHudMetrics();
      wake();
    } else {
      chatEl.classList.remove("open");
      if (document.activeElement === $("chatIn")) $("chatIn").blur();
    }
  };
}
document.querySelectorAll("dialog").forEach((d) => d.addEventListener("click", (e) => { if (e.target === d) d.close(); }));

/* ── 채팅 ── */
const chatEl = $("chat");
$("chatForm").onsubmit = (e) => {
  e.preventDefault();
  const t = $("chatIn").value.trim();
  $("chatIn").value = "";
  if (t) {
    net.act("chat", { text: t });
    triggerAiAudienceReply(t);
  }
  $("chatIn").blur();
};

/* ── AI 관객 무한대 오픈 도메인 실시간 채팅 연동 (v353) ── */
let aiChatEnabled = store.get("wr_ai_chat", "1") !== "0";
let aiChatHistory = []; // [{name, text, is_ai}]
let aiChatKeyHinted = false;
let aiChatInflight = false;

function syncAiChatBarUi() {
  const bar = $("chatAiBar");
  const btn = $("btnAiChatToggle");
  const hasCrowd = !!(theater && theater.getCrowdStatus && theater.getCrowdStatus().active > 0);
  if (bar) bar.hidden = !hasCrowd;
  if (btn) {
    btn.classList.toggle("on", aiChatEnabled);
    btn.textContent = aiChatEnabled ? "AI 관객 대화 ON" : "AI 관객 대화 OFF";
  }
}
if ($("btnAiChatToggle")) {
  $("btnAiChatToggle").onclick = () => {
    aiChatEnabled = !aiChatEnabled;
    store.set("wr_ai_chat", aiChatEnabled ? "1" : "0");
    syncAiChatBarUi();
    toast(aiChatEnabled ? "AI 관객 대화가 켜졌습니다 (어떤 주제든 채팅해 보세요!)" : "AI 관객 대화가 꺼졌습니다", 2000);
  };
}

function appendAiChatLine(reply) {
  const log = $("chatLog");
  if (!log || !reply || !reply.text) return;
  const d = document.createElement("div");
  d.className = "ai-msg";
  if (reply.seat_label) {
    const sl = document.createElement("span");
    sl.className = "ai-seat";
    sl.textContent = `[${reply.seat_label}]`;
    d.appendChild(sl);
  }
  const b = document.createElement("b");
  b.textContent = reply.name + " ";
  b.title = "클릭해서 @" + reply.name + " 에게 직접 말 걸기";
  b.onclick = () => {
    const inp = $("chatIn");
    if (!inp) return;
    $("chat").classList.add("open");
    inp.value = "@" + reply.name + " " + inp.value.replace(/^@\S+\s*/, "");
    inp.focus();
  };
  d.append(b, document.createTextNode(reply.text));
  log.appendChild(d);
  while (log.children.length > 45) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
  if (!$("chat").classList.contains("open")) {
    setTimeout(() => { d.style.transition = "opacity 1s"; d.style.opacity = "0"; setTimeout(() => d.remove(), 1100); }, 16000);
  }
  if (theater && typeof theater.crowdSay === "function") {
    theater.crowdSay(reply.sid, reply.text);
  }
}

function triggerAiAudienceReply(userText) {
  if (!aiChatEnabled || aiChatInflight || !theater || typeof theater.getCrowdRoster !== "function") return;
  const mAt = String(userText || "").match(/^@([가-힣A-Za-z0-9_]{1,16})/);
  const targetName = mAt ? mAt[1] : "";
  const roster = theater.getCrowdRoster(8, targetName);
  if (!roster.length) return;

  aiChatInflight = true;
  const senderName = (S.me && S.me.name) || "나";
  const mediaTitle = (S.media && S.media.title) || "";
  const histSnap = aiChatHistory.slice(-10);
  aiChatHistory.push({ name: senderName, text: userText, is_ai: false });
  if (aiChatHistory.length > 20) aiChatHistory = aiChatHistory.slice(-20);

  const hintEl = $("chatAiHint");
  if (hintEl) hintEl.textContent = "객석 관객이 답장을 입력하는 중…";

  fetch(`/api/watch/${encodeURIComponent(code)}/ai-chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({
      message: userText,
      sender: senderName,
      room_title: S.title || "",
      media_title: mediaTitle,
      theme: (theater && theater.themeKey) || "classic",
      target_name: targetName,
      history: histSnap,
      candidates: roster,
    }),
  }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    aiChatInflight = false;
    if (hintEl) hintEl.textContent = "아무 말이나 걸거나 @이름으로 지목해 보세요";
    if (!d || !d.ok || !Array.isArray(d.replies) || !d.replies.length) return;
    if (d.need_key && !aiChatKeyHinted) {
      aiChatKeyHinted = true;
      chatLine("", "※ 무한대 자유 주제 AI 대화를 쓰려면 서버 환경변수에 GEMINI_API_KEY(또는 OPENAI_API_KEY)를 설정해 주세요.", true);
    }
    d.replies.forEach((rep, idx) => {
      setTimeout(() => {
        appendAiChatLine(rep);
        aiChatHistory.push({ name: rep.name, text: rep.text, is_ai: true });
        if (aiChatHistory.length > 20) aiChatHistory = aiChatHistory.slice(-20);
      }, idx === 0 ? 450 : 1550);
    });
  }).catch(() => {
    aiChatInflight = false;
    if (hintEl) hintEl.textContent = "아무 말이나 걸거나 @이름으로 지목해 보세요";
  });
}

function syncMobileHudMetrics() {
  try {
    const rootStyle = document.documentElement.style;
    const vv = window.visualViewport;
    if (vv && vv.height > 180) {
      rootStyle.setProperty("--vvh", Math.round(vv.height) + "px");
    } else {
      rootStyle.removeProperty("--vvh");
    }
    const pl = $("player");
    if (pl && pl.offsetHeight > 20) {
      rootStyle.setProperty("--mob-player-h", Math.ceil(pl.getBoundingClientRect().height) + "px");
    }
    const rb = $("roomBar");
    if (rb && rb.offsetHeight > 20) {
      rootStyle.setProperty("--mob-roombar-h", Math.ceil(rb.getBoundingClientRect().height) + "px");
    }
  } catch (_) {}
}
window.addEventListener("resize", syncMobileHudMetrics, { passive: true });
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", syncMobileHudMetrics, { passive: true });
}
setTimeout(syncMobileHudMetrics, 200);

$("chatIn").addEventListener("focus", () => {
  chatEl.classList.add("open");
  if (document.body.classList.contains("is-touch") || window.innerWidth <= 760) {
    document.body.classList.add("mob-chat-typing");
  }
  syncMobileHudMetrics();
});
const chatSubmitBtn = $("chatForm") && $("chatForm").querySelector("button[type=submit]");
if (chatSubmitBtn) chatSubmitBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); });
$("chatIn").addEventListener("blur", () => {
  setTimeout(() => {
    if (document.activeElement !== $("chatIn")) {
      document.body.classList.remove("mob-chat-typing");
      if (!document.body.classList.contains("mob-chat-open")) chatEl.classList.remove("open");
      syncMobileHudMetrics();
    }
  }, 120);
});
$("chatIn").addEventListener("keydown", (e) => { if (e.key === "Escape") $("chatIn").blur(); });
const EMOJIS = ["👏", "😂", "😮", "😢", "❤️", "🔥", "👍", "🍿"];
EMOJIS.forEach((em) => {
  const b = document.createElement("button");
  b.textContent = em; b.setAttribute("aria-label", "반응 " + em);
  b.onclick = () => { net.act("react", { emoji: em }, true); floatEmoji(em); };
  $("reacts").appendChild(b);
});
function floatEmoji(em) {
  const s = document.createElement("span");
  s.textContent = em; s.style.left = 30 + Math.random() * 40 + "%";
  $("floats").appendChild(s);
  setTimeout(() => s.remove(), 2500);
}

/* ── 앉기 · 일어나기 ── */
async function sitAt(seat) {
  if (!theater || !S.me) return;
  if (theater.occupied.has(seat) && theater.occupied.get(seat) !== S.me.uid) { toast("이미 다른 사람이 앉아 있어요"); return; }
  const r = await net.act("sit", { seat, ry: 0 }, true);
  if (r.ok) { theater.sitLocal(seat); paintHint(); }
  else toast(r.error || "앉을 수 없어요");
}
async function standUp() {
  if (!theater) return;
  const p = theater.standLocal();
  if (p) { net.act("stand", p, true); paintHint(); }
}
function doInteract() {
  if (!theater) return;
  if (theater.me.seat >= 0) { standUp(); return; }
  if (theater.isNearLpBar && theater.isNearLpBar()) { openLpDialog(); return; }
  const aimPf = theater.fpsLook && theater.pickPoster ? theater.pickPoster(window.innerWidth / 2, window.innerHeight / 2) : null;
  const nearPf = aimPf || (theater.nearestPosterFrame && theater.nearestPosterFrame());
  if (nearPf) { openPosterDialog(nearPf); return; }
  const s = theater.nearestFreeSeat();
  if (s >= 0) sitAt(s);
  else toast("가까운 빈 좌석, 포스터 액자 또는 LP 바가 없어요");
}
function paintHint(hoverSeat = -1) {
  if (!theater) return;
  const seated = theater.me.seat >= 0;
  const fps = theater.fpsLook;
  const inLounge = theater.zone === "lounge";
  document.body.classList.toggle("is-seated", seated);
  if ($("joy")) $("joy").classList.toggle("hide", seated);
  $("btnStand").hidden = !seated;
  const nearPoster = !seated && theater.nearestPosterFrame ? theater.nearestPosterFrame() : null;
  if ($("btnMobSit")) {
    $("btnMobSit").textContent = (inLounge && theater.isNearLpBar && theater.isNearLpBar())
      ? "LP 바" : (nearPoster ? "포스터" : "앉기");
  }
  if (fps) {
    $("hint").textContent = inLounge
      ? "라운지 · 마우스 시야 조작 중 · V 마이크 · E 앉기/일어나기 · ESC 해제"
      : (seated
          ? "마우스로 시야 조작 중 · F 화면 맞추기 · E 일어나기 · ESC 또는 더블클릭으로 해제"
          : "WASD 이동 · Space 점프 · 마우스 시야 조작 중 · E 앉기 · ESC/더블클릭 해제");
    return;
  }
  if (hoverSeat === -2) {
    $("hint").textContent = "클릭해서 라운지 LP 바 유튜브 음악 틀기 · 배경 음량 조절";
    return;
  }
  if (hoverSeat === -3) {
    $("hint").textContent = "포스터 액자 · 클릭 또는 E 키로 영화 포스터 교체";
    return;
  }
  if (hoverSeat >= 0) {
    const p = seatPose(hoverSeat);
    $("hint").textContent = p.zone === "lounge"
      ? (p.row === 0 ? `클릭해서 라운지 롱 테이블 앉기 — ${p.col + 1}번 자리` : `클릭해서 라운지 테이블 앉기 — ${p.row}번 테이블 ${p.col + 1}석`)
      : `클릭해서 앉기 — ${p.row + 1}줄 ${p.col + 1}번`;
    return;
  }
  if (inLounge) {
    if (!seated && theater.isNearLpBar && theater.isNearLpBar()) {
      $("hint").textContent = "LP 바 앞 · E 키 또는 LP 바 클릭으로 라운지 유튜브 배경 음악 틀기";
      return;
    }
    if (nearPoster) {
      $("hint").textContent = `${nearPoster.label} 앞 · 클릭 또는 E 키로 영화 포스터 교체`;
      return;
    }
    $("hint").textContent = seated
      ? "라운지 · V 마이크 켜기/끄기 · E 일어나기"
      : "라운지 · LP 바 클릭/E로 유튜브 음악 · V 마이크 · 의자 앞에서 E 앉기";
    return;
  }
  if (seated) { $("hint").textContent = "드래그로 둘러보기 · F 화면 맞추기 · V 마이크 · E 일어나기"; return; }
  if (nearPoster) { $("hint").textContent = `${nearPoster.label} 앞 · 클릭 또는 E 키로 영화 포스터 교체`; return; }
  $("hint").textContent = "WASD 이동 · Space 점프 · V 마이크 · 좌석 가까이서 E 앉기";
}

/* ── 키보드 ── */
window.addEventListener("keydown", (e) => {
  if (!S.joined) return;
  const a = document.activeElement;
  const typing = a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT");
  if (document.querySelector("dialog[open]")) return;
  if (e.key === "Enter" && !typing && !S.uiLocked) { e.preventDefault(); theater && theater.exitFpsLook(); $("chatIn").focus(); return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.key === "Escape" && $("lightPop") && !$("lightPop").hidden) { e.preventDefault(); closeLightPop(); return; }
  if (e.key === "Escape" && $("ccPop") && !$("ccPop").hidden) { e.preventDefault(); closeCcPop(); return; }
  if (k === "l") { e.preventDefault(); setUiLocked(!S.uiLocked); }
  else if (e.key === "Escape" && S.uiLocked && !(theater && theater.fpsLook)) { e.preventDefault(); setUiLocked(false); }
  else if (k === "f") theater && theater.focusScreen();
  else if (k === "h") document.body.classList.toggle("immersive");
  else if (e.code === "Space" || k === " ") { e.preventDefault(); if (a && a.tagName === "BUTTON") a.blur(); theater && theater.jump(); }
  else if (k === "c") { triggerCrowdCheer(); }
  else if (k === "v") { toggleVoiceMic(); }
  else if (k === "[" ) shiftSub(-0.5);
  else if (k === "]" ) shiftSub(0.5);
  else if (isPres() && canControl()) {
    const cur = Number(S.media.page) || 1;
    const tot = Number(S.media.total) || 1;
    const seated = !!(theater && theater.me && theater.me.seat >= 0);
    if (e.key === "PageDown" || k === "." || (seated && e.key === "ArrowRight")) { e.preventDefault(); stopAutoSlide(); gotoSlide(cur + 1); }
    else if (e.key === "PageUp" || k === "," || (seated && e.key === "ArrowLeft")) { e.preventDefault(); stopAutoSlide(); gotoSlide(cur - 1); }
    else if (e.key === "Home") { e.preventDefault(); stopAutoSlide(); gotoSlide(1); }
    else if (e.key === "End") { e.preventDefault(); stopAutoSlide(); gotoSlide(tot); }
  }
});

/* 마우스를 안 쓰면 메뉴가 사라집니다 */
let unlockPeekT = null;
function setUiLocked(locked) {
  S.uiLocked = !!locked;
  document.body.classList.toggle("ui-locked", S.uiLocked);
  if ($("btnUiLock")) {
    $("btnUiLock").classList.toggle("on", S.uiLocked);
    $("btnUiLock").setAttribute("aria-pressed", String(S.uiLocked));
  }
  if ($("pLock")) {
    $("pLock").classList.toggle("on", S.uiLocked);
    $("pLock").setAttribute("aria-pressed", String(S.uiLocked));
  }
  if ($("btnUiUnlock")) {
    $("btnUiUnlock").hidden = !S.uiLocked;
    $("btnUiUnlock").classList.remove("peek");
  }
  const isTouchUi = document.body.classList.contains("is-touch");
  if (S.uiLocked) {
    closeLightPop();
    closeCcPop();
    document.body.classList.remove("mob-chat-open");
    if ($("btnMobChat")) { $("btnMobChat").classList.remove("on"); $("btnMobChat").setAttribute("aria-pressed", "false"); }
    clearTimeout(idleT);
    if (document.activeElement && typeof document.activeElement.blur === "function") document.activeElement.blur();
    if (isTouchUi) {
      if ($("btnUiUnlock")) {
        $("btnUiUnlock").hidden = false;
        $("btnUiUnlock").classList.add("peek");
        clearTimeout(unlockPeekT);
        unlockPeekT = setTimeout(() => $("btnUiUnlock") && $("btnUiUnlock").classList.remove("peek"), 3200);
      }
      toast("화면 잠금 켜짐 — 화면을 탭한 뒤 우상단 '잠금 해제'를 누르세요", 2600);
    } else {
      // PC에서는 잠금 시 버튼·토스트 등 아무것도 표시하지 않음 (L 또는 ESC로 즉시 해제)
      if ($("btnUiUnlock")) {
        $("btnUiUnlock").hidden = true;
        $("btnUiUnlock").classList.remove("peek");
      }
      if ($("toast")) $("toast").classList.remove("on");
    }
  } else {
    clearTimeout(unlockPeekT);
    wake();
    toast("화면 잠금이 해제됐어요", 1400);
  }
}
function peekUnlockBtn() {
  if (!S.uiLocked || !document.body.classList.contains("is-touch") || !$("btnUiUnlock")) return;
  $("btnUiUnlock").classList.add("peek");
  clearTimeout(unlockPeekT);
  unlockPeekT = setTimeout(() => $("btnUiUnlock") && $("btnUiUnlock").classList.remove("peek"), 4000);
}
if ($("btnUiLock")) $("btnUiLock").onclick = () => setUiLocked(!S.uiLocked);
if ($("pLock")) $("pLock").onclick = () => setUiLocked(!S.uiLocked);
if ($("btnUiUnlock")) {
  const unlockNow = (e) => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    if (S.uiLocked) setUiLocked(false);
  };
  $("btnUiUnlock").addEventListener("pointerdown", (e) => { e.stopPropagation(); });
  $("btnUiUnlock").addEventListener("click", unlockNow);
  $("btnUiUnlock").addEventListener("touchend", unlockNow, { passive: false });
}
window.addEventListener("pointerdown", (e) => {
  if (!S.uiLocked) return;
  if (e.target && e.target.closest && e.target.closest("#btnUiUnlock")) return;
  peekUnlockBtn();
}, { passive: true });

let idleT = null;
function wake() {
  if (S.uiLocked) return;
  document.body.classList.remove("idle");
  clearTimeout(idleT);
  idleT = setTimeout(() => {
    if (!S.joined || S.uiLocked || document.body.classList.contains("joy-active") || document.body.classList.contains("mob-chat-open") || document.querySelector("dialog[open]") || document.activeElement === $("chatIn") || !$("notice").hidden || ($("lightPop") && !$("lightPop").hidden)) return;
    document.body.classList.add("idle");
  }, 4500);
}
["pointermove", "pointerdown", "keydown", "touchstart"].forEach((n) => window.addEventListener(n, wake, { passive: true }));
["pointerdown", "touchstart"].forEach((n) => window.addEventListener(n, () => voice.unlockAudio(), { passive: true }));

/* ── 서버 이벤트 ── */
function addMember(m) {
  S.members.set(m.uid, m);
  if (m.uid !== S.me.uid && theater) theater.addAvatar(m);
}

function loadSnapshot(snap) {
  S.title = snap.title; S.control = snap.control; S.theme = snap.theme || S.theme; S.host = snap.host;
  if (theater) {
    if (snap.theme === "custom" && snap.custom_theater && typeof theater.applyCustomTheater === "function") {
      theater.applyCustomTheater(snap.custom_theater);
      if (window.__architect && snap.custom_theater.config && Array.isArray(snap.custom_theater.config.blocks)) {
        window.__architect.loadCompact(snap.custom_theater.config.blocks);
      }
    } else if (snap.theme) {
      theater.setTheme(snap.theme);
    }
  }
  if (snap.projection && typeof applyProjectionState === "function") applyProjectionState(snap.projection);
  S.members.clear();
  if (theater) [...theater.avatars.keys()].forEach((u) => theater.removeAvatar(u));
  snap.members.forEach((m) => addMember(m));
  if (theater && snap.posters) theater.applyPostersMap(snap.posters);
  const seatMap = {};
  snap.members.forEach((m) => { if (m.seat >= 0) seatMap[m.seat] = m.uid; });
  theater && theater.setOccupancy(seatMap);
  voice.setMyUid(S.me && S.me.uid);
  stream.setMyUid(S.me && S.me.uid);
  stream.updateSwarm(snap.media && snap.media.v, snap.swarm || []);
  voice.setZone(theater ? theater.zone : "theater");
  voice.setActive(true);
  voice.syncMembers(snap.members.map((m) => m.uid));
  S.loungeMusic = snap.lounge_music || null;
  S.schedule = snap.schedule || null;
  syncLoungeMusic(true);
  paintRoomBar(); paintPeople(); updatePlayerUi(); paintVoiceUi(); paintScheduleUi();
}

net.on("move", (d) => {
  const a = theater && theater.avatars.get(d.uid);
  if (a) a.setTarget(d);
  const m = S.members.get(d.uid);
  if (m && d.z !== undefined) {
    const nextZ = d.z > 28.8 ? "lounge" : "theater";
    if (m.zone !== nextZ) { m.zone = nextZ; paintPeople(); }
  }
});
net.on("voice", (d) => {
  const m = S.members.get(d.uid);
  if (m) { m.zone = d.zone || m.zone; m.mic = !!d.mic; }
  paintPeople(); paintVoiceUi();
});
net.on("jump", (d) => { const a = theater && theater.avatars.get(d.uid); if (a) a.jump(); });
net.on("join", (m) => {
  if (S.joined && theater && theater.me && theater.me.seat < 0) { net.act("move", { x: theater.me.x, z: theater.me.z, ry: theater.me.yaw, hp: theater.me.pitch, mv: false }, true); } addMember(m); voice.memberJoined(m.uid); paintRoomBar(); paintVoiceUi(); chatLine("", `${m.name} 님이 입장했어요`, true); });
net.on("leave", (d) => {
  const m = S.members.get(d.uid);
  S.members.delete(d.uid);
  if (S.media && S.media.kind === "file" && d.uid === S.media.by) {
    // 파일을 보내 주던 사람이 나갔어요 → 내가 같은 파일을 갖고 있으면 이어서 보내고, 아니면 기다립니다
    if (S.localFile) ensureSource();
    else if (player === lp || S.streaming) noSource();
  }
  theater && theater.removeAvatar(d.uid);
  voice.memberLeft(d.uid); stream.peerLeft(d.uid); speakingUids.delete(d.uid); paintVoiceUi();
  if (m) chatLine("", `${m.name} 님이 나갔어요`, true);
  paintRoomBar();
  if ($("peopleDlg").open) paintPeople();
});
net.on("seat", (d) => {
  const m = S.members.get(d.uid);
  if (m) m.seat = d.seat;
  if (S.me && d.uid === S.me.uid) {
    if (d.forced && d.seat >= 0) { theater.sitLocal(d.seat); paintHint(); }
    theater.occupied.forEach((u, s) => { if (u === d.uid && s !== d.seat) theater.occupied.delete(s); });
    if (d.seat >= 0) theater.occupied.set(d.seat, d.uid);
    theater._paintSeats();
  } else theater.seatChanged(d.uid, d.seat, d);
  if ($("peopleDlg").open) paintPeople();
});
net.on("chat", (d) => {
  chatLine(d.name, d.text);
  const a = theater && theater.avatars.get(d.uid);
  if (a) a.say(d.text);
});
net.on("react", (d) => { const a = theater && theater.avatars.get(d.uid); if (a) a.react(d.emoji); });
let mediaEvents = 0;     // 서버가 보낸 영상 변경 횟수 — 입장 때 찍어 둔 낡은 스냅샷이 새 영상을 덮지 않게 비교합니다
net.on("media", (d) => { mediaEvents++; applyMedia(d.media, d.play); S.shared = null; paintSubUi(); });
net.on("poster", (d) => {
  if (!theater || !d || !d.slot) return;
  const p = d.poster;
  if (p && p.tmdb_id) theater.setPoster(d.slot, p.tmdb_id, p.title || "", p.sub || "");
  else {
    const rec = theater.posterFrames && theater.posterFrames.get(d.slot);
    if (rec) theater.setPoster(d.slot, rec.defaultTmdbId, rec.defaultTitle, rec.defaultSub);
  }
});
net.on("lounge_music", (d) => {
  S.loungeMusic = (d && d.music) || null;
  syncLoungeMusic(true);
  paintScheduleUi();
});

/* ── 예약 상영회 카운트다운 · 라운지 대기 · 정시 자동 암전 & 상영 연출 ── */
let _schedWarn10 = false;
let _schedPreDimBase = null;
let _cueTimer = null;

function fmtCountdown(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = s % 60;
  return (h ? String(h).padStart(2, "0") + ":" : "") + String(m).padStart(2, "0") + ":" + String(x).padStart(2, "0");
}
function fmtClock(tsSec) {
  try {
    const d = new Date(tsSec * 1000);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  } catch (_) { return ""; }
}

function showCurtainCue(title, sub) {
  const el = $("curtainCue");
  if (!el) return;
  if ($("ccTitle")) $("ccTitle").textContent = title || "상영이 시작됩니다";
  if ($("ccSub")) $("ccSub").textContent = sub || "극장 조명이 서서히 꺼집니다";
  el.hidden = false;
  clearTimeout(_cueTimer);
  _cueTimer = setTimeout(() => { el.hidden = true; }, 2900);
}

function paintScheduleUi() {
  const bar = $("schedBar");
  if (!bar) return;
  const sc = S.schedule;
  if (!sc || sc.started || !S.joined) {
    bar.hidden = true;
    bar.classList.remove("urgent");
    return;
  }
  const rem = sc.start_at - net.serverNow();
  if (rem <= -5) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  const inLounge = !!(theater && theater.zone === "lounge");
  const clk = fmtClock(sc.start_at);
  $("schedCount").textContent = rem > 0 ? fmtCountdown(rem) : "곧 시작";
  $("schedText").textContent = inLounge
    ? (S.loungeMusic && S.loungeMusic.playing
        ? `${clk} 상영회 · 라운지 LP 대기 중`
        : `${clk} 상영회 · 라운지 대기 중`)
    : `${clk} 상영회 대기 중 · 정시 자동 암전`;
  bar.classList.toggle("urgent", rem <= 10);
  if ($("btnSchedLounge")) $("btnSchedLounge").hidden = inLounge;
  if ($("btnSchedStartNow")) $("btnSchedStartNow").hidden = !isHost();

  // 개막 10초 전 카운트다운 알림 및 조명 서서히 감광
  if (rem <= 10 && rem > 0) {
    if (!_schedWarn10) {
      _schedWarn10 = true;
      _schedPreDimBase = S.lightLevel;
      toast("10초 뒤 상영회가 시작됩니다 · 잠시 후 자동 암전됩니다", 3600);
    }
    if (_schedPreDimBase > 15 && theater) {
      const frac = Math.max(0, Math.min(1, rem / 10));
      const lv = Math.round(15 + (_schedPreDimBase - 15) * frac);
      theater.setLightLevel(lv);
    }
  }
}

setInterval(() => {
  if (S.joined && S.schedule && !S.schedule.started) paintScheduleUi();
}, 250);

if ($("btnSchedLounge")) $("btnSchedLounge").onclick = () => {
  if (theater && theater.zone !== "lounge") toggleZone();
};
if ($("btnSchedStartNow")) $("btnSchedStartNow").onclick = () => {
  if (!isHost()) return;
  net.act("start_screening", {}, false);
};

net.on("schedule", (d) => {
  S.schedule = (d && d.schedule) || null;
  _schedWarn10 = false;
  _schedPreDimBase = null;
  paintScheduleUi();
});

net.on("screening_start", (d) => {
  S.schedule = (d && d.schedule) || (S.schedule ? { ...S.schedule, started: true } : null);
  paintScheduleUi();
  S.loungeMusic = null;
  silenceLpForTheater();
  setLightLevel(0);
  if (theater) {
    setTimeout(() => {
      theater.focusScreen(true);
      applyVolume();
      paintHint();
      paintVoiceUi();
    }, 120);
  }
  showCurtainCue("상영회가 시작됩니다", d && d.has_media ? "극장 조명이 꺼지고 상영을 시작합니다" : "극장 조명이 꺼졌습니다 · 곧 영상이 시작됩니다");
  chatLine("", "상영회가 시작되었습니다. 극장 조명이 자동으로 암전됩니다.", true);
  if (!(d && d.has_media) && isHost()) {
    setTimeout(() => toast("정시가 되었습니다! 아래 「영상 · 발표」에서 상영할 파일을 열어주세요", 5000), 2600);
  }
});

net.on("slide", (d) => {
  if (!S.media || S.media.kind !== "slides" || S.media.v !== d.v) return;
  S.media.page = d.page;
  if (d.total) S.media.total = d.total;
  slides.total = S.media.total;
  slides.showPage(d.page);
  updatePlayerUi();
});
net.on("play", (d) => {
  S.play = d.play;
  if (S.roomMediaCache) S.roomMediaCache.play = d.play;
  if (S.localSolo) return;
  S.endedSent = d.mode === "ended";
  engine.setTarget(d.play);
  updatePlayerUi();
  if (d.mode === "play" || d.mode === "pause") {
    const who = S.members.get(d.by);
    if (who && S.me && who.uid !== S.me.uid) toast(`${who.name} 님이 ${d.mode === "play" ? "재생" : "일시정지"}했어요`, 1600);
  }
});
net.on("sub", (d) => fetchSharedSub(d));
net.on("swarm", (d) => { stream.updateSwarm(d && d.v, (d && d.peers) || []); });
net.on("source", (d) => {
  if (S.localSolo) return;
  if (!S.media || S.media.kind !== "file" || S.media.v !== d.v) return;
  S.media.by = d.uid;
  if (S.me && d.uid === S.me.uid) { if (S.localFile) startSending(d.v); return; }
  if (S.localFile) return;
  if (player === lp || S.streaming) {
    if (FileStream.supported()) { hideNotice(); live.stopWatch(); lp.unload(); vp.unload(); screenEl.classList.remove("playing"); watchStream(); engine.setTarget(S.play); return; }
    hideNotice();
    const who = S.members.get(d.uid);
    if (!lp.ready) idle("영상을 받아오는 중…", `${who ? who.name + " 님의 " : ""}「${S.media.name}」`);
    live.watch(d.v, d.uid);
  }
});
net.on("closed", () => {
  if (S.roomClosed) return;            // 내가 지운 경우는 위에서 바로 방 목록으로 갑니다
  S.roomClosed = true;
  gone("방이 삭제됐어요", "방장이 이 방을 삭제했어요.");
});
net.on("suboffset", (d) => { if (S.shared && S.shared.v === d.v) { S.shared.offset = d.offset; paintSubUi(); } });
net.on("settings", (d) => {
  const prevControl = S.control;
  const prevTheme = S.theme;
  S.control = d.control;
  S.title = d.title;
  if ((d.theme && d.theme !== prevTheme) || (d.theme === "custom" && d.custom_theater)) {
    S.theme = d.theme;
    if (theater) {
      if (d.theme === "custom" && d.custom_theater && typeof theater.applyCustomTheater === "function") {
        theater.applyCustomTheater(d.custom_theater);
        if (window.__architect && d.custom_theater.config && Array.isArray(d.custom_theater.config.blocks)) {
          window.__architect.loadCompact(d.custom_theater.config.blocks);
        }
      } else {
        theater.setTheme(d.theme);
      }
    }
    const info = d.custom_theater ? { name: d.custom_theater.name } : THEMES[d.theme];
    if (!S.media && !S.localSolo) idle("상영 대기 중", canControl() ? "하단 영상 · 발표 메뉴에서 상영할 콘텐츠를 선택하세요" : "상영이 시작되면 화면이 자동으로 켜집니다");
    if (info) toast(`극장 스타일이 「${info.name}」으로 바뀌었어요`);
  } else if (d.control && d.control !== prevControl) {
    toast(d.control === "host" ? "이제 방장만 재생을 조작해요" : "모두가 재생을 조작할 수 있어요");
  }
  paintRoomBar(); updatePlayerUi(); paintPeople(); paintStyleGrid(); paintVoiceUi();
});
net.on("host", (d) => {
  S.host = d.uid; paintPeople(); updatePlayerUi();
  const m = S.members.get(d.uid);
  if (m) chatLine("", `${m.name} 님이 방장이에요`, true);
});
net.on("error", (m) => toast(m));
net.on("online", (on) => { if (S.joined) { if (!on) toast("연결이 끊겼어요. 다시 연결하는 중…", 4000); } });
net.on("bye", () => { if (!S.roomClosed) gone("방에서 내보내졌어요", "방장이 이 방에서 내보냈어요."); });
net.on("gone", (m) => S.roomClosed || gone("방을 찾을 수 없어요", m || "방이 닫혔거나 서버와 연결이 끊겼어요."));
net.on("rejoined", (snap) => {
  S.me = { uid: net.uid, name: S.me.name };
  loadSnapshot(snap);
  theater.me.seat = -1; theater.mySeat = -1;
  if (snap.media) { applyMedia(snap.media, snap.play); }
  toast("다시 연결됐어요");
});

function gone(title, body) {
  net.closed = true;
  if (net.es) net.es.close();
  engine.stop(); ytDual.stop(false); vp.unload(); yp.unload(); lp.unload();
  live.stopWatch(); live.stopSource();
  stopStreaming(); stream.stopServe();
  notice(title, body, [{ label: "방 목록으로", gold: true, fn: () => { location.href = "/together"; }, keep: true }]);
}

/* ── 입장 ── */
let color = +store.get("wr_color", String(Math.floor(Math.random() * AVATAR_COLORS.length)));
function paintSwatches() {
  const box = $("swatches");
  box.textContent = "";
  AVATAR_COLORS.forEach((c, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.style.background = c; b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", i === color); b.setAttribute("aria-label", "옷 색 " + (i + 1));
    b.onclick = () => { color = i; paintSwatches(); };
    box.appendChild(b);
  });
}

async function boot() {
  try {
  window.__bootStage = "1/3 방 정보 조회 중";
  paintSwatches();
  let info = null;
  const fetchRoomInfo = async () => {
    const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
    const tmr = ac ? setTimeout(() => ac.abort(), 4500) : 0;
    try {
      const r = await fetch(`/api/watch/${code}`, { signal: ac ? ac.signal : undefined, cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, data: j };
    } finally {
      if (tmr) clearTimeout(tmr);
    }
  };
  try {
    const early = (window.__WR_EARLY__ && window.__WR_EARLY__.code === code) ? window.__WR_EARLY__.info : null;
    if (window.__WR_EARLY__) window.__WR_EARLY__.info = null;
    let res = early ? await early.catch(() => null) : null;
    if (!res) res = await fetchRoomInfo().catch(() => null);
    if (!res) res = await fetchRoomInfo();
    info = res.data;
    if (!res.ok) {
      $("entry").classList.remove("is-loading");
      $("entryTitle").textContent = "상영관을 찾을 수 없습니다";
      $("entryErr").textContent = (info && info.error) || "이미 닫힌 방일 수 있습니다";
      return;
    }
  } catch (e) {
    $("entry").classList.remove("is-loading");
    $("entryTitle").textContent = "상영관 연결 시간이 초과되었습니다";
    $("entryErr").textContent = "서버 응답이 지연되고 있습니다. 새로고침(F5)하거나 상영관 목록으로 돌아가 다시 입장해 주세요.";
    return;
  }

  const isMobRoom = /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || "") ||
    (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
    window.innerWidth <= 820;
  const qKey = isMobRoom ? "wr_q_mob" : "wr_q";
  const gfxKey = isMobRoom ? "wr_gfx_mob_v2" : "wr_gfx_v2";
  let savedGfx = null;
  try { savedGfx = JSON.parse(localStorage.getItem(gfxKey) || "null"); } catch (e) {}
  const qSaved = store.get(qKey, null);
  const initPreset = (savedGfx && savedGfx.preset && GFX_PRESETS[savedGfx.preset])
    ? savedGfx.preset
    : ((qSaved && GFX_PRESETS[qSaved]) ? qSaved : (isMobRoom ? "low" : "high"));
  window.__bootStage = "2/3 3D 상영관 엔진 초기화 중";
  try {
    theater = new Theater({
      canvas: $("gl"), cssHost: $("css3d"), screenEl, theme: info.theme, joystick: $("joy"),
      initialGfx: (savedGfx && typeof savedGfx === "object") ? savedGfx : null,
      initialPreset: initPreset,
    });
  } catch (e) {
    console.error("Theater init error:", e);
    $("entry").classList.remove("is-loading");
    $("entryTitle").textContent = "3D 상영관을 초기화하지 못했습니다";
    $("entryErr").textContent = (e && e.message) || "WebGL 그래픽 초기화 오류입니다. 새로고침해 주세요.";
    return;
  }
  theater.on("fps", (st) => {
    const b = $("fpsBadge");
    if (!b || b.hidden) return;
    b.textContent = `${st.fps} FPS · ${st.ms}ms · ${st.calls} draws`;
  });
  syncGfxUi();
  S.theme = info.theme || "classic";
  idle("상영 대기 중", "영상을 선택하면 상영이 시작됩니다");
  theater.setMe(0, 26.6, 0);
  theater.setLightLevel(S.lightLevel);
  theater.start();
  window.__theater = theater;
  if (typeof theater.setProjectionFx === "function") theater.setProjectionFx(projState);

  $("entry").classList.remove("is-loading");
  $("entryTitle").textContent = info.title;
  if (info.schedule && !info.schedule.started && info.schedule.start_at > Date.now() / 1000) {
    const clk = fmtClock(info.schedule.start_at);
    $("entryInfo").textContent = `예약 상영회 · ${clk} 시작 (라운지에서 LP 대기) · 현재 ${info.count}/${info.max}명`;
  } else {
    $("entryInfo").textContent = `${info.count} / ${info.max}석`;
  }
  $("entryForm").hidden = false;
  let nm = store.get("wr_name", "");
  $("nameIn").value = nm.slice(0, 16);
  if (!nm) {
    const earlyMe = (window.__WR_EARLY__ && window.__WR_EARLY__.me) ? window.__WR_EARLY__.me : null;
    if (window.__WR_EARLY__) window.__WR_EARLY__.me = null;
    (earlyMe || fetch("/me", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null))).then((me) => {
      if (me && me.logged_in && (me.nickname || me.name) && $("nameIn") && !$("nameIn").value.trim()) {
        $("nameIn").value = String(me.nickname || me.name).slice(0, 16);
      }
    }).catch(() => {});
  }
  $("nameIn").focus();
  $("nameIn").addEventListener("keydown", (e) => { if (e.key === "Enter") $("enterBtn").click(); });
  $("enterBtn").onclick = enter;
  window.__bootStage = "3/3 준비 완료";
  window.__ready = true;
  } catch (fatalErr) {
    console.error("Boot fatal error:", fatalErr);
    $("entry").classList.remove("is-loading");
    $("entryTitle").textContent = "상영관 초기화 중 오류가 발생했습니다";
    $("entryErr").textContent = "[" + (window.__bootStage || "boot") + "] " + ((fatalErr && fatalErr.message) || String(fatalErr));
  }
}

let entering = false;
async function enter() {
  if (entering) return;
  entering = true;
  $("entryErr").textContent = "";
  const name = $("nameIn").value.trim() || "손님";
  store.set("wr_name", name); store.set("wr_color", color);
  let cid = store.get("wr_cid", "");
  if (!cid) { cid = Math.random().toString(36).slice(2) + Date.now().toString(36); store.set("wr_cid", cid); }
  try {
    const snap = await net.join({ name, color, cid, host_key: store.get("wr_host_" + code, "") });
    S.me = { uid: net.uid, name };
    S.joined = true;
    loadSnapshot(snap);
    const mine = snap.members.find((m) => m.uid === net.uid);
    theater.setMe(mine.x, mine.z, mine.ry || 0);
    voice.setZone(theater.zone);
    applyVolume();
    syncLoungeMusic(true);
    paintVoiceUi();
    paintScheduleUi();
    net.connect();
    const ev0 = mediaEvents;
    net.syncClock(5).then(() => {
      if (mediaEvents !== ev0) return;        // 시계를 맞추는 동안 누가 영상을 열었다면 그쪽이 더 새 것입니다
      if (snap.media) applyMedia(snap.media, snap.play); else applyMedia(null);
    });
    setInterval(() => net.syncClock(2), 30000);
    if (snap.sub) fetchSharedSub(snap.sub);
    $("entry").hidden = true;
    $("hud").hidden = false;
    requestAnimationFrame(syncMobileHudMetrics);
    engine.start();
    paintHint();
    wake();
    snap.chat.slice(-6).forEach((c) => chatLine(c.name, c.text));
    applyMedia(null);          // 시계가 맞을 때까지 빈 화면, 곧 위 syncClock 이 실제 영상을 적용합니다
    if (S.schedule && !S.schedule.started && theater.zone === "lounge") {
      toast(S.loungeMusic ? "상영회 시작 전 라운지에 입장했어요 — LP 음악과 함께 대기해 보세요" : "상영회 시작 전 라운지에 입장했어요 — 정시에 자동 암전·상영됩니다", 3600);
    }
  } catch (e) {
    $("entryErr").textContent = e.message || "입장하지 못했어요";
    entering = false;
  }
}

theaterWire();
function theaterWire() {
  const wait = setInterval(() => {
    if (!theater) return;
    clearInterval(wait);
    theater.on("move", (m) => {
      // 혼자 관람 중에는 불필요한 이동 POST를 생략해 서버 부하·속도 제한 소모를 0으로 줄임
      if (S.joined && S.members.size > 1) net.act("move", m, true);
      if (theater.zone === "lounge" || (theater.pal && theater.pal.chanel)) paintHint();
    });
    theater.on("lpclick", () => { if (S.joined && !S.uiLocked) openLpDialog(); });
    theater.on("posterclick", (pf) => { if (S.joined && !S.uiLocked && pf) openPosterDialog(pf); });
    theater.on("jump", () => { if (S.joined && S.members.size > 1) net.act("jump", {}, true); });
    // 좌석 클릭 착석 비활성화 (실수 클릭 방지 — E 키 또는 모바일 앉기 버튼으로 착석)
    theater.on("tapblank", () => {
      if (!S.joined || S.uiLocked) return;
      if (document.body.classList.contains("idle")) wake();
      else if (theater && theater.me && theater.me.seat >= 0) {
        clearTimeout(idleT);
        document.body.classList.add("idle");
      }
    });
    theater.on("hover", (seat) => paintHint(seat));
    theater.on("interact", () => { if (S.joined) doInteract(); });
    theater.on("zone", (z) => {
      voice.setZone(z);
      applyVolume();
      syncLoungeMusic(true);
      paintHint();
      paintVoiceUi();
      paintScheduleUi();
      if (theater && theater.themeKey === "allianz") {
        if (z === "lounge") toast("알리안츠 아레나 외부 야경 광장에 나왔어요 — 다이아몬드 ETFE 외벽을 360° 둘러보세요", 3200);
        else toast("알리안츠 아레나 내부 보미토리 터널로 입장했어요 — 계단을 따라 피치까지 걸어 내려갈 수 있어요", 3200);
      } else if (z === "lounge") {
        toast(S.loungeMusic && S.loungeMusic.playing
          ? "라운지에 나왔어요 — LP 배경 음악 재생 · 영화 소리 음소거"
          : "라운지에 나왔어요 — LP 바에서 유튜브 음악을 틀 수 있어요", 2800);
      } else {
        if ($("lpDlg") && $("lpDlg").open) $("lpDlg").close();
        toast("상영관으로 돌아왔어요 — LP 음악 음소거 · 영화 소리 복구", 2400);
      }
    });
    theater.on("fpslook", (on) => {
      document.body.classList.toggle("fps-look", on);
      toast(on ? "FPS 시야 조작 켜짐 (마우스 이동으로 회전 · ESC 또는 더블클릭 해제)" : "FPS 시야 조작 해제");
      paintHint();
    });
  }, 50);
}

window.addEventListener("pagehide", () => { voice.dispose(); net.leaveBeacon(); });
window.__S = S;
window.__dbg = { vp, yp, lp, live, engine, net };
/* Apple(iOS) 스타일 짧은 터치 눌림 피드백 */
(function bindRoomPress() {
  let el = null, pid = null, sx = 0, sy = 0, st = 0, didClick = false;
  document.addEventListener("click", () => { didClick = true; }, true);
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const b = e.target && e.target.closest && e.target.closest("button");
    if (!b || b.disabled) return;
    if (el) el.classList.remove("is-pressed");
    el = b; pid = e.pointerId; sx = e.clientX; sy = e.clientY; st = Date.now(); didClick = false;
    b.classList.add("is-pressed");
  }, { passive: true });
  document.addEventListener("pointermove", (e) => {
    if (!el || e.pointerId !== pid) return;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 14) { el.classList.remove("is-pressed"); el = null; pid = null; }
  }, { passive: true });
  document.addEventListener("pointerup", (e) => {
    if (!el || e.pointerId !== pid) return;
    const cur = el, moved = Math.hypot(e.clientX - sx, e.clientY - sy), dur = Date.now() - st;
    el = null; pid = null;
    cur.classList.remove("is-pressed");
    if (e.pointerType === "mouse" && moved <= 10 && dur < 500 && cur.isConnected && !cur.disabled) {
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      if (hit && (hit === cur || cur.contains(hit))) {
        setTimeout(() => { if (!didClick && cur.isConnected && !cur.disabled) { didClick = true; cur.click(); } }, 40);
      }
    }
  }, { passive: true });
  const drop = () => { if (el) { el.classList.remove("is-pressed"); el = null; pid = null; } document.querySelectorAll(".is-pressed").forEach((x) => x.classList.remove("is-pressed")); };
  document.addEventListener("pointercancel", drop, { passive: true });
  window.addEventListener("blur", drop, { passive: true });
  document.addEventListener("visibilitychange", drop, { passive: true });
})();

/* ── Framer 스타일 커스텀 드롭다운 (뷰포트 포탈 배치 — #player·dialog 클리핑 원천 차단) ── */
(function initRoomFramerSelects() {
  let activePortal = null;

  const closeAll = (exceptWrap) => {
    if (activePortal && activePortal.wrap !== exceptWrap) {
      const { wrap, btn, menu } = activePortal;
      wrap.classList.remove("open");
      menu.classList.remove("open", "is-portal");
      menu.style.left = "";
      menu.style.top = "";
      menu.style.minWidth = "";
      if (menu.parentNode !== wrap) wrap.appendChild(menu);
      if (btn) btn.setAttribute("aria-expanded", "false");
      activePortal = null;
    }
    document.querySelectorAll(".fr-dd.open").forEach((el) => {
      if (el === exceptWrap) return;
      el.classList.remove("open");
      const b = el.querySelector(".fr-dd-btn");
      if (b) b.setAttribute("aria-expanded", "false");
    });
  };

  const placePortal = (wrap, btn, menu) => {
    const isUp = wrap.classList.contains("is-up");
    const r = btn.getBoundingClientRect();
    menu.classList.add("is-portal");
    if (menu.parentNode !== document.body) document.body.appendChild(menu);
    menu.style.minWidth = Math.max(118, Math.round(r.width)) + "px";
    const mw = menu.offsetWidth || Math.max(130, r.width);
    const mh = Math.min(menu.scrollHeight || 220, 300);
    let left = r.left;
    if (left + mw > window.innerWidth - 10) left = Math.max(10, r.right - mw);
    left = Math.max(10, Math.min(window.innerWidth - mw - 10, left));
    let top = isUp ? (r.top - mh - 8) : (r.bottom + 6);
    if (isUp && top < 10) top = Math.min(window.innerHeight - mh - 10, r.bottom + 6);
    if (!isUp && top + mh > window.innerHeight - 10) top = Math.max(10, r.top - mh - 8);
    menu.style.left = Math.round(left) + "px";
    menu.style.top = Math.round(Math.max(10, top)) + "px";
  };

  document.addEventListener("click", (e) => {
    const insideWrap = e.target && e.target.closest && e.target.closest(".fr-dd");
    const insideMenu = e.target && e.target.closest && e.target.closest(".fr-dd-menu");
    if (insideMenu) return;
    closeAll(insideWrap || null);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAll(null); });
  window.addEventListener("resize", () => { if (activePortal) placePortal(activePortal.wrap, activePortal.btn, activePortal.menu); }, { passive: true });

  const enhance = (sel) => {
    if (!sel || sel.dataset.frDone) return;
    sel.dataset.frDone = "1";
    sel.classList.add("fr-native");
    const wrap = document.createElement("div");
    wrap.className = "fr-dd" + (sel.closest("#player") ? " is-up" : "");
    wrap.hidden = sel.hidden;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fr-dd-btn";
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = '<span class="fr-dd-lbl"></span><svg class="fr-dd-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
    const menu = document.createElement("div");
    menu.className = "fr-dd-menu";
    menu.setAttribute("role", "listbox");
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    wrap.appendChild(btn);
    wrap.appendChild(menu);

    const render = () => {
      wrap.hidden = sel.hidden;
      btn.disabled = sel.disabled;
      const opts = Array.from(sel.options);
      const cur = opts[sel.selectedIndex] || opts[0];
      btn.querySelector(".fr-dd-lbl").textContent = cur ? cur.textContent : "";
      menu.innerHTML = "";
      opts.forEach((o, idx) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "fr-dd-opt";
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", idx === sel.selectedIndex ? "true" : "false");
        item.textContent = o.textContent;
        item.onclick = (ev) => {
          ev.stopPropagation();
          sel.selectedIndex = idx;
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          render();
          closeAll(null);
        };
        menu.appendChild(item);
      });
    };

    btn.onclick = (e) => {
      e.stopPropagation();
      if (btn.disabled) return;
      const wasOpen = wrap.classList.contains("open");
      closeAll(null);
      if (!wasOpen) {
        render();
        wrap.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
        if (sel.closest("#player") || sel.closest("#ccPop")) {
          placePortal(wrap, btn, menu);
          menu.classList.add("open");
          activePortal = { wrap, btn, menu };
        }
      }
    };
    sel.addEventListener("change", render);
    new MutationObserver(render).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "disabled"] });
    render();
  };

  document.querySelectorAll("select").forEach(enhance);
})();
boot();


/* ══════════════════════════════════════════════════════════════════════════
   35mm 영사기사(Projectionist) & 라이브 즉흥 연주(Live Score Synth) 컨트롤러 (v301)
   ══════════════════════════════════════════════════════════════════════════ */
const PROJ_PRESETS = {
  digital: { grain: 0.0,  jitter: 0.0,  vignette: 0.0,  focus: 0.0 },
  "35mm":  { grain: 0.52, jitter: 0.18, vignette: 0.38, focus: 0.03 },
  "16mm":  { grain: 0.78, jitter: 0.40, vignette: 0.58, focus: 0.12 },
  vhs:     { grain: 0.68, jitter: 0.46, vignette: 0.44, focus: 0.18 },
  noir:    { grain: 0.62, jitter: 0.20, vignette: 0.68, focus: 0.05 },
};
let projState = { mode: "digital", grain: 0, jitter: 0, vignette: 0, focus: 0, mask: "none" };

function applyProjectionState(p) {
  if (!p) return;
  projState = { ...projState, ...p };
  const scr = $("screen");
  if (scr) {
    scr.classList.remove("pf-digital", "pf-35mm", "pf-16mm", "pf-vhs", "pf-noir", "pf-jit", "pm-239", "pm-185", "pm-133");
    scr.classList.add("pf-" + (projState.mode || "digital"));
    if (projState.jitter > 0.04) scr.classList.add("pf-jit");
    if (projState.mask === "2.39") scr.classList.add("pm-239");
    else if (projState.mask === "1.85") scr.classList.add("pm-185");
    else if (projState.mask === "1.33") scr.classList.add("pm-133");
    scr.style.setProperty("--pf-grain", String(projState.grain || 0));
    scr.style.setProperty("--pf-vig", String(projState.vignette || 0));
    scr.style.setProperty("--pf-jitter", String(projState.jitter || 0));
    scr.style.setProperty("--pf-focus", String(projState.focus || 0));
  }
  // WebGL 스크린(로컬 파일 · MP4 · HLS · 라이브)에도 동일한 35mm/흑백 은염 GLSL 셰이더 즉시 동기화
  if (theater && typeof theater.setProjectionFx === "function") {
    theater.setProjectionFx(projState);
  }
  const syncSl = (id, vid, val) => {
    const el = $(id), v = $(vid);
    const pct = Math.round((val || 0) * 100);
    if (el) el.value = String(pct);
    if (v) v.textContent = pct + "%";
  };
  syncSl("pjGrain", "pjGrainV", projState.grain);
  syncSl("pjJitter", "pjJitterV", projState.jitter);
  syncSl("pjVig", "pjVigV", projState.vignette);
  syncSl("pjFocus", "pjFocusV", projState.focus);
  document.querySelectorAll("#projModes .chip").forEach((b) => b.classList.toggle("on", b.dataset.pmode === projState.mode));
  document.querySelectorAll("#projMasks .chip").forEach((b) => b.classList.toggle("on", b.dataset.pmask === projState.mask));
}

function flashCueMark(byName) {
  const el = $("projCue");
  if (el) {
    el.classList.add("on");
    setTimeout(() => el.classList.remove("on"), 180);
    setTimeout(() => el.classList.add("on"), 460);
    setTimeout(() => el.classList.remove("on"), 680);
  }
  if (byName) toast(`◉ 릴 교체 큐 마크 — 영사기사 ${byName}`, 1800);
}

let _projSendT = 0;
function sendProjState(immediate = false) {
  applyProjectionState(projState);
  const go = () => { _projSendT = 0; net.act("proj_set", projState, true); };
  clearTimeout(_projSendT);
  if (immediate) go();
  else _projSendT = setTimeout(go, 90);
}

/* ── Web Audio 폴리포닉 라이브 스코어 신시사이저 (피아노 · 패드 · 현악 · 벨) ── */
let scoreCtx = null, scoreMaster = null;
let scoreInst = "piano", scoreOct = 4, scoreVol = 0.72;
function ensureScoreAudio() {
  if (!scoreCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    scoreCtx = new AC();
    scoreMaster = scoreCtx.createGain();
    scoreMaster.gain.value = scoreVol * 0.42;
    scoreMaster.connect(scoreCtx.destination);
  }
  if (scoreCtx.state === "suspended") scoreCtx.resume().catch(() => {});
  return scoreCtx;
}
function playScoreNote(midi, inst = "piano", vel = 0.72, dur = 1.2) {
  const ctx = ensureScoreAudio();
  if (!ctx || !scoreMaster) return;
  const now = ctx.currentTime;
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  const g = ctx.createGain();
  const filt = ctx.createBiquadFilter();
  filt.type = "lowpass";
  const v = Math.max(0.04, Math.min(1, vel)) * 0.45;
  const oscs = [];

  if (inst === "pad") {
    filt.frequency.setValueAtTime(1400, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(v * 0.85, now + 0.32);
    g.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(1.8, dur + 0.9));
    [-6, 0, 7].forEach((det) => {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = freq; o.detune.value = det;
      o.connect(filt); oscs.push(o);
    });
  } else if (inst === "strings") {
    filt.frequency.setValueAtTime(2200, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(v * 0.75, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(1.5, dur + 0.6));
    [-9, 9].forEach((det) => {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = freq; o.detune.value = det;
      o.connect(filt); oscs.push(o);
    });
  } else if (inst === "bell") {
    filt.frequency.setValueAtTime(5200, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(v * 0.9, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.9);
    [1, 2.756].forEach((mul, idx) => {
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = freq * mul;
      const og = ctx.createGain(); og.gain.value = idx === 0 ? 1 : 0.28;
      o.connect(og); og.connect(filt); oscs.push(o);
    });
  } else {
    // 그랜드 피아노: 배음 삼각파 + 사인파 + 빠른 어택/자연 감쇠
    filt.frequency.setValueAtTime(3400, now);
    filt.frequency.exponentialRampToValueAtTime(680, now + 1.3);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(v, now + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(1.3, dur));
    [[1, "triangle", 0.72], [2, "sine", 0.22], [3, "sine", 0.08]].forEach(([mul, ty, amp]) => {
      const o = ctx.createOscillator(); o.type = ty; o.frequency.value = freq * mul;
      const og = ctx.createGain(); og.gain.value = amp;
      o.connect(og); og.connect(filt); oscs.push(o);
    });
  }
  filt.connect(g);
  g.connect(scoreMaster);
  const stopAt = now + (inst === "pad" ? 3.2 : 2.2);
  oscs.forEach((o) => { o.start(now); o.stop(stopAt); });
}

(function initProjAndScoreUi() {
  const dlg = $("projDlg");
  const btn = $("btnProj");
  if (!dlg || !btn) return;

  btn.onclick = () => {
    applyProjectionState(projState);
    if (dlg.open) dlg.close();
    else dlg.showModal();
  };

  dlg.querySelectorAll("[data-ptab]").forEach((tb) => {
    tb.onclick = () => {
      const k = tb.dataset.ptab;
      dlg.querySelectorAll("[data-ptab]").forEach((x) => {
        const on = x.dataset.ptab === k;
        x.classList.toggle("on", on);
        x.setAttribute("aria-selected", String(on));
      });
      if ($("projPaneBooth")) $("projPaneBooth").hidden = (k !== "booth");
      if ($("projPaneScore")) $("projPaneScore").hidden = (k !== "score");
    };
  });

  dlg.querySelectorAll("[data-pmode]").forEach((b) => {
    b.onclick = () => {
      const m = b.dataset.pmode;
      const pre = PROJ_PRESETS[m] || PROJ_PRESETS.digital;
      projState = { ...projState, mode: m, ...pre };
      sendProjState(true);
    };
  });
  dlg.querySelectorAll("[data-pmask]").forEach((b) => {
    b.onclick = () => {
      projState.mask = b.dataset.pmask;
      sendProjState(true);
    };
  });
  [["pjGrain", "grain"], ["pjJitter", "jitter"], ["pjVig", "vignette"], ["pjFocus", "focus"]].forEach(([id, key]) => {
    const el = $(id);
    if (el) el.oninput = () => {
      projState[key] = Number(el.value) / 100;
      sendProjState(false);
    };
  });
  if ($("btnProjCue")) $("btnProjCue").onclick = () => {
    flashCueMark(S.me && S.me.name);
    net.act("proj_cue", {}, true);
  };
  // 무안경 3D 팝아웃 (스플릿-뎁스 기준선 + 영상 색채 연동 4DX 입자 · 유튜브/로컬 모두 지원)
  let pop3dState = { mode: "off", bars: true, strength: 0.65 };
  const applyPop3dUi = () => {
    dlg.querySelectorAll("#projPop3dModes [data-p3d]").forEach((b) => b.classList.toggle("on", b.dataset.p3d === pop3dState.mode));
    const bb = $("btnPop3dBars");
    if (bb) { bb.classList.toggle("on", !!pop3dState.bars); bb.textContent = pop3dState.bars ? "스플릿 기준선 ON" : "스플릿 기준선 OFF"; }
    const pct = Math.round((pop3dState.strength || 0.65) * 100);
    if ($("pjPop3dAmt")) $("pjPop3dAmt").value = String(pct);
    if ($("pjPop3dAmtV")) $("pjPop3dAmtV").textContent = pct + "%";
    if (theater && typeof theater.setPopOut3D === "function") theater.setPopOut3D(pop3dState);
  };
  dlg.querySelectorAll("#projPop3dModes [data-p3d]").forEach((b) => {
    b.onclick = () => {
      pop3dState.mode = b.dataset.p3d;
      applyPop3dUi();
      if (pop3dState.mode !== "off") toast("무안경 3D 팝아웃 켜짐 — 입자·자막이 기준선을 뚫고 돌출됩니다", 2200);
    };
  });
  if ($("btnPop3dBars")) $("btnPop3dBars").onclick = () => {
    if (pop3dState.mode === "off") { pop3dState.mode = "ambient"; pop3dState.bars = true; }
    else { pop3dState.bars = !pop3dState.bars; }
    applyPop3dUi();
  };
  if ($("pjPop3dAmt")) $("pjPop3dAmt").oninput = () => {
    if (pop3dState.mode === "off") pop3dState.mode = "ambient";
    pop3dState.strength = Number($("pjPop3dAmt").value) / 100;
    applyPop3dUi();
  };
  if ($("btnProjReset")) $("btnProjReset").onclick = () => {
    projState = { mode: "digital", grain: 0, jitter: 0, vignette: 0, focus: 0, mask: "none" };
    sendProjState(true);
    pop3dState = { mode: "off", bars: true, strength: 0.65 };
    applyPop3dUi();
  };
  if ($("btnProjBoothView")) $("btnProjBoothView").onclick = () => {
    if (!theater || typeof theater.setBoothView !== "function") return;
    const on = theater.setBoothView(!theater._boothView);
    $("btnProjBoothView").classList.toggle("on", on);
    $("btnProjBoothView").textContent = on ? "객석 시점으로 복귀" : "영사실 시점 보기";
    toast(on ? "35mm 영사실 시점으로 이동했어요" : "객석 시점으로 돌아왔어요", 1800);
  };

  // 라이브 즉흥 연주 건반 생성 (C4 ~ E5, 10 흰건반 + 7 검은건반)
  const WHITES = [
    { off: 0, lbl: "C", key: "a" }, { off: 2, lbl: "D", key: "s" }, { off: 4, lbl: "E", key: "d" },
    { off: 5, lbl: "F", key: "f" }, { off: 7, lbl: "G", key: "g" }, { off: 9, lbl: "A", key: "h" },
    { off: 11, lbl: "B", key: "j" }, { off: 12, lbl: "C'", key: "k" }, { off: 14, lbl: "D'", key: "l" },
    { off: 16, lbl: "E'", key: ";" },
  ];
  const BLACKS = [
    { off: 1, left: 6.8, key: "w" }, { off: 3, left: 16.8, key: "e" },
    { off: 6, left: 36.8, key: "t" }, { off: 8, left: 46.8, key: "y" }, { off: 10, left: 56.8, key: "u" },
    { off: 13, left: 76.8, key: "o" }, { off: 15, left: 86.8, key: "p" },
  ];
  const keyToOff = {};
  const kbd = $("scoreKbd");
  const triggerLocalNote = (off, btnEl) => {
    const midi = (scoreOct + 1) * 12 + off;
    playScoreNote(midi, scoreInst, scoreVol, scoreInst === "pad" ? 2.2 : 1.2);
    if (btnEl) {
      btnEl.classList.add("hit");
      setTimeout(() => btnEl.classList.remove("hit"), 160);
    }
    if ($("scoreLive")) $("scoreLive").textContent = `연주 중 · ${scoreInst.toUpperCase()} (MIDI ${midi})`;
    if (S.joined) net.act("score_note", { note: midi, inst: scoreInst, vel: scoreVol, dur: scoreInst === "pad" ? 2.2 : 1.2 }, true);
  };
  if (kbd) {
    WHITES.forEach((w) => {
      keyToOff[w.key] = w.off;
      const b = document.createElement("button");
      b.type = "button"; b.className = "sk-w"; b.dataset.off = String(w.off);
      b.innerHTML = `<span>${w.lbl}</span><small style="opacity:.5">${w.key.toUpperCase()}</small>`;
      b.onpointerdown = (ev) => { ev.preventDefault(); triggerLocalNote(w.off, b); };
      kbd.appendChild(b);
    });
    BLACKS.forEach((bk) => {
      keyToOff[bk.key] = bk.off;
      const b = document.createElement("button");
      b.type = "button"; b.className = "sk-b"; b.style.left = bk.left + "%"; b.dataset.off = String(bk.off);
      b.textContent = bk.key.toUpperCase();
      b.onpointerdown = (ev) => { ev.preventDefault(); ev.stopPropagation(); triggerLocalNote(bk.off, b); };
      kbd.appendChild(b);
    });
  }
  dlg.querySelectorAll("[data-sinst]").forEach((b) => {
    b.onclick = () => {
      scoreInst = b.dataset.sinst;
      dlg.querySelectorAll("[data-sinst]").forEach((x) => x.classList.toggle("on", x.dataset.sinst === scoreInst));
    };
  });
  if ($("scoreVol")) $("scoreVol").oninput = () => {
    scoreVol = Number($("scoreVol").value) / 100;
    if ($("scoreVolV")) $("scoreVolV").textContent = Math.round(scoreVol * 100) + "%";
    if (scoreMaster) scoreMaster.gain.value = scoreVol * 0.42;
  };
  if ($("scoreOctBtn")) $("scoreOctBtn").onclick = () => {
    scoreOct = scoreOct >= 5 ? 3 : scoreOct + 1;
    $("scoreOctBtn").textContent = "옥타브: C" + scoreOct;
  };

  window.addEventListener("keydown", (ev) => {
    if (!dlg.open || ($("projPaneScore") && $("projPaneScore").hidden)) return;
    if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = (ev.key || "").toLowerCase();
    if (keyToOff[k] !== undefined) {
      ev.preventDefault();
      const btnEl = kbd && kbd.querySelector(`[data-off="${keyToOff[k]}"]`);
      triggerLocalNote(keyToOff[k], btnEl);
    }
  });

  net.on("projection", (p) => applyProjectionState(p));
  net.on("proj_cue", (d) => flashCueMark(d && d.by));
  net.on("score_note", (d) => {
    if (!d || d.uid === (S.me && S.me.uid)) return;
    playScoreNote(d.note || 60, d.inst || "piano", d.vel || 0.7, d.dur || 1.2);
    if ($("scoreLive")) $("scoreLive").textContent = `♪ ${d.by || "관객"} 님이 연주 중 (${d.inst || "piano"})`;
  });
})();


/* ══════════════════════════════════════════════════════════════════════════
   마인크래프트식 1인칭 3D 시네마 아키텍트 UI & 220종 PBR 팔레트 컨트롤러 (v302)
   ══════════════════════════════════════════════════════════════════════════ */
(function initArchitectStudio() {
  const btnArch = $("btnArch"), hud = $("archHud"), palDlg = $("archPalDlg"), saveDlg = $("archSaveDlg");
  if (!btnArch || !hud) return;
  let arch = null, activeCat = "all", searchQ = "";

  function swatchStyleOf(m) {
    if (!m) return "background:#334155";
    if (m.alb) return `background-image:url(/watchroom/textures/${m.alb});background-color:${m.col || "#222"}`;
    return `background:${m.sw || m.col || "#334155"}`;
  }

  function ensureArch() {
    if (arch || !theater) return arch;
    arch = new CinemaArchitect(theater, {
      onSync: (msg) => { if (S.joined) net.act("arch_sync", msg, true); },
      onStatus: (st) => paintArchHud(st),
    });
    window.__architect = arch;
    // Populate parts select
    const sel = $("archPartSel");
    if (sel && !sel.options.length) {
      ARCHITECT_PARTS.forEach((p) => {
        const o = document.createElement("option");
        o.value = p.id; o.textContent = p.label;
        sel.appendChild(o);
      });
      sel.onchange = () => arch.setPart(sel.value);
    }
    return arch;
  }

  function paintArchHud(st) {
    if (!st) return;
    hud.hidden = !st.active;
    btnArch.classList.toggle("on", !!st.active);
    if ($("archCount")) $("archCount").textContent = String(st.count || 0);
    if ($("btnArchRot")) $("btnArchRot").textContent = `회전 ${st.rotY * 90}°`;
    if ($("btnArchGrid")) $("btnArchGrid").textContent = `${st.grid.toFixed(1)}m`;
    if ($("archPartSel")) $("archPartSel").value = st.part;
    document.querySelectorAll("#archTools [data-atool]").forEach((b) => b.classList.toggle("on", b.dataset.atool === st.tool));
    const mat = ARCHITECT_MAT_MAP[st.matId];
    if ($("archCurLbl")) {
      $("archCurLbl").textContent = `${mat ? mat.n : st.matId} · WASD 이동 · Space/Shift 비행 · 좌클릭 배치 · 우클릭 삭제 · B 220종 팔레트`;
    }
    const hb = $("archHotbar");
    if (hb) {
      hb.innerHTML = "";
      st.hotbar.forEach((mid, idx) => {
        const m = ARCHITECT_MAT_MAP[mid];
        const b = document.createElement("button");
        b.type = "button"; b.className = "ah-slot" + (idx === st.hotIdx ? " on" : "");
        b.title = `${idx + 1}: ${m ? m.n : mid}`;
        b.innerHTML = `<div class="ah-sw" style="${swatchStyleOf(m)}"></div><span class="ah-k">${idx + 1}</span>`;
        b.onclick = () => arch.selectHotbar(idx);
        hb.appendChild(b);
      });
    }
  }

  function paintPalette() {
    const catsEl = $("archPalCats"), gridEl = $("archPalGrid");
    if (!catsEl || !gridEl) return;
    catsEl.innerHTML = "";
    ARCHITECT_CATEGORIES.forEach((c) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "chip" + (c.id === activeCat ? " on" : "");
      b.textContent = c.label;
      b.onclick = () => { activeCat = c.id; paintPalette(); };
      catsEl.appendChild(b);
    });
    const q = (searchQ || "").trim().toLowerCase();
    const list = ARCHITECT_MATERIALS.filter((m) => {
      if (activeCat !== "all" && m.c !== activeCat) return false;
      if (q && !m.n.toLowerCase().includes(q) && !m.id.toLowerCase().includes(q)) return false;
      return true;
    });
    gridEl.innerHTML = "";
    list.forEach((m) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "am-card" + (arch && arch.matId === m.id ? " on" : "");
      b.innerHTML = `<div class="am-sw" style="${swatchStyleOf(m)}"></div><span class="am-n">${esc(m.n)}</span>`;
      b.onclick = () => {
        const a = ensureArch();
        if (a) a.setMaterial(m.id, true);
        if (palDlg && palDlg.open) palDlg.close();
      };
      gridEl.appendChild(b);
    });
  }

  btnArch.onclick = () => {
    const a = ensureArch();
    if (!a) return;
    const on = a.setActive(!a.active);
    toast(on ? "3D 시네마 아키텍트 모드 시작! (Space/Shift 비행 · B 220종 PBR 재질)" : "3D 건축 모드를 종료했어요", 2600);
  };
  if ($("btnArchExit")) $("btnArchExit").onclick = () => { if (arch) arch.setActive(false); };
  document.querySelectorAll("#archTools [data-atool]").forEach((b) => {
    b.onclick = () => { const a = ensureArch(); if (a) a.setTool(b.dataset.atool); };
  });
  if ($("btnArchRot")) $("btnArchRot").onclick = () => { if (arch) arch.rotate(); };
  if ($("btnArchGrid")) $("btnArchGrid").onclick = () => { if (arch) arch.cycleGrid(); };
  if ($("btnArchUndo")) $("btnArchUndo").onclick = () => { if (arch) arch.undo(); };
  const toggleArchFps = () => {
    const cv = theater && theater.o && theater.o.canvas;
    if (!cv) return;
    if (document.pointerLockElement === cv) document.exitPointerLock && document.exitPointerLock();
    else cv.requestPointerLock && cv.requestPointerLock();
  };
  if ($("btnArchFps")) $("btnArchFps").onclick = toggleArchFps;
  const bindHoldFly = (id, dir) => {
    const b = $(id);
    if (!b) return;
    const start = (ev) => { ev.preventDefault(); if (theater) theater._archFlyDir = dir; };
    const stop  = () => { if (theater && theater._archFlyDir === dir) theater._archFlyDir = 0; };
    b.addEventListener("pointerdown", start);
    b.addEventListener("pointerup", stop);
    b.addEventListener("pointercancel", stop);
    b.addEventListener("pointerleave", stop);
  };
  bindHoldFly("ampUp", 1);
  bindHoldFly("ampDown", -1);
  if ($("ampPlace")) $("ampPlace").onclick = () => { const a = ensureArch(); if (a) a.actCenter("place"); };
  if ($("ampPaint")) $("ampPaint").onclick = () => { const a = ensureArch(); if (a) a.actCenter("paint"); };
  if ($("ampBreak")) $("ampBreak").onclick = () => { const a = ensureArch(); if (a) a.actCenter("break"); };
  setInterval(() => {
    if (arch && arch.active && document.body.classList.contains("is-touch")) arch.updateCenterGhost();
  }, 120);
  if ($("btnArchPal")) $("btnArchPal").onclick = () => {
    paintPalette();
    if (palDlg) palDlg.showModal();
  };
  if ($("archPalSearch")) $("archPalSearch").oninput = (e) => { searchQ = e.target.value; paintPalette(); };

  const applyLiveEnv = (broadcast = true) => {
    const sky = ($("archSkySel") && $("archSkySel").value) || "dark";
    const br = ($("archBright") ? Number($("archBright").value) / 100 : 1.0);
    if (theater && typeof theater.setCustomEnv === "function") theater.setCustomEnv(sky, br);
    if (broadcast && S.joined) net.act("arch_sync", { op: "env", sky, brightness: br }, true);
  };
  if ($("archSkySel")) $("archSkySel").onchange = () => applyLiveEnv(true);
  if ($("archBright")) $("archBright").oninput = () => applyLiveEnv(true);
  if ($("btnArchSave")) $("btnArchSave").onclick = () => {
    if ($("asErr")) $("asErr").textContent = "";
    const curSpec = theater && theater.customSpec;
    if ($("asName") && curSpec && curSpec.name) $("asName").value = curSpec.name;
    else if ($("asName") && !$("asName").value) $("asName").value = (S.title || "나만의 3D 시네마").slice(0, 32);
    if ($("asDesc") && curSpec && curSpec.description) $("asDesc").value = curSpec.description;
    if ($("asOverwrite")) $("asOverwrite").hidden = !(curSpec && curSpec.id > 0);
    if (saveDlg) saveDlg.showModal();
  };
  const saveCustomTheater = async (overwriteId) => {
    const a = ensureArch();
    if (!a) return;
    const name = ($("asName").value || "").trim();
    if (name.length < 2) { $("asErr").textContent = "상영관 이름을 2자 이상 입력해 주세요."; return; }
    const baseCfg = (theater && theater.customSpec && theater.customSpec.config) ? { ...theater.customSpec.config } : {
      shell: "blank", floor: "marble", wall: "plaster", sky: "dark", seat: "classic", mood: "warm", accent: "#38bdf8", seatColor: "#8c2d3b", brightness: 1.0, props: []
    };
    if ($("archSkySel")) baseCfg.sky = $("archSkySel").value;
    if ($("archBright")) baseCfg.brightness = Number($("archBright").value) / 100;
    baseCfg.blocks = a.exportCompact();
    $("asErr").textContent = "";
    try {
      const url = overwriteId ? ("/api/watch/custom-theaters/" + overwriteId) : "/api/watch/custom-theaters";
      const r = await fetch(url, {
        method: overwriteId ? "PUT" : "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description: ($("asDesc").value || "").trim(), is_public: !!$("asPub").checked, config: baseCfg }),
      });
      const j = await r.json();
      if (!j || !j.ok) { $("asErr").textContent = (j && j.error) || "저장에 실패했어요 (로그인 상태를 확인해 주세요)"; return; }
      if (theater) theater.customSpec = { id: j.id, name: j.name, author: j.author, description: ($("asDesc").value || "").trim(), config: j.config || baseCfg };
      if (saveDlg) saveDlg.close();
      toast(`「${j.name}」 (${baseCfg.blocks.length}개 파츠) ${overwriteId ? "수정" : "저장"} 완료!`, 3400);
    } catch (e) {
      $("asErr").textContent = "네트워크 오류가 발생했어요.";
    }
  };
  if ($("asSubmit")) $("asSubmit").onclick = () => saveCustomTheater(0);
  if ($("asOverwrite")) $("asOverwrite").onclick = () => {
    const cid = theater && theater.customSpec && theater.customSpec.id;
    if (cid) saveCustomTheater(cid);
  };

  window.addEventListener("keydown", (e) => {
    if (!arch || !arch.active) return;
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const k = (e.key || "").toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); arch.undo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); arch.redo(); return; }
    if (k >= "1" && k <= "9") { arch.selectHotbar(parseInt(k, 10) - 1); return; }
    if (k === "r") { arch.rotate(); return; }
    if (k === "g") { arch.cycleGrid(); return; }
    if (k === "p") { arch.setTool(arch.tool === "paint" ? "place" : "paint"); return; }
    if (k === "x") { arch.setTool(arch.tool === "break" ? "place" : "break"); return; }
    if (k === "i") { arch.setTool("pick"); return; }
    if (k === "tab") { e.preventDefault(); toggleArchFps(); return; }
    if (k === "b") { e.preventDefault(); paintPalette(); if (palDlg && !palDlg.open) palDlg.showModal(); return; }
  });

  net.on("arch_sync", (msg) => {
    if (msg && msg.op === "env") {
      if ($("archSkySel") && msg.sky) $("archSkySel").value = msg.sky;
      if ($("archBright") && msg.brightness) $("archBright").value = String(Math.round(msg.brightness * 100));
      if (theater && typeof theater.setCustomEnv === "function") theater.setCustomEnv(msg.sky, msg.brightness);
      return;
    }
    const a = ensureArch();
    if (a) a.applyRemote(msg);
  });

  // 페이지 이탈(뒤로가기/삭제 후 재입장) 시 SSE 연결 및 WebGL 컨텍스트 즉시 해제 (연결 고갈·무한로딩 방지)
  window.addEventListener("pagehide", () => {
    try { if (net && net.es) { net.es.close(); net.es = null; } } catch (e) {}
    try { if (theater && theater.renderer) { theater.renderer.dispose(); } } catch (e) {}
  });

  // Auto-open Architect mode if URL has ?architect=1
  const waitJoin = setInterval(() => {
    if (S.joined && theater) {
      clearInterval(waitJoin);
      ensureArch();
      if (new URLSearchParams(location.search).get("architect") === "1") {
        arch.setActive(true);
        toast("1인칭 3D 시네마 아키텍트 스튜디오에 입장했어요! (B: 220종 PBR 재질)", 3200);
      }
    }
  }, 400);
})();
