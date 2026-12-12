/* cut.js — FILM ARCHIVE CUT ROOM (v429) */
(() => {
  "use strict";

  const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  const YT_URL_RE = /(?:youtube\.com\/(?:watch\?[^\s]*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;
  const CUT_CODE_RE = /^[a-z0-9]{6,12}$/;
  const ASPECT_VALS = { "16:9": 16 / 9, "1.85:1": 1.85, "2.39:1": 2.39, "4:3": 4 / 3, "1:1": 1 };
  const RATES = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
  const CARD_BGS = ["#000000", "#0d0d10", "#f3f0e8"];
  const MAX_CLIPS = 60;
  const MAX_SUBS = 160;
  const MAX_TOTAL_SEC = 600;
  const MAX_ZOOM = 1.8;
  const DRAFT_KEY = "fa_cut_draft_v1";
  const HEAD_W = 66;
  const FADE_CUT_DUR = 0.42;
  const FADE_EDGE_DUR = 0.70;
  const BUF_GRACE_MS = 4500;

  const $ = (id) => document.getElementById(id);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round1 = (v) => Math.round(v * 10) / 10;
  const round2 = (v) => Math.round(v * 100) / 100;

  function parseYtId(raw) {
    const s = String(raw || "").trim();
    if (!s) return null;
    if (YT_ID_RE.test(s)) return s;
    const m = YT_URL_RE.exec(s);
    if (m) return m[1];
    try {
      const u = new URL(s);
      const v = u.searchParams.get("v") || "";
      if (YT_ID_RE.test(v)) return v;
    } catch (_) {}
    return null;
  }

  function parseYtTimestampParam(raw) {
    try {
      const u = new URL(String(raw || "").trim());
      const t = (u.searchParams.get("t") || u.searchParams.get("start") || "").trim();
      if (!t) return null;
      if (/^\d+$/.test(t)) return clamp(parseInt(t, 10), 0, 43200);
      const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(t);
      if (m && (m[1] || m[2] || m[3])) {
        return clamp(
          parseInt(m[1] || "0", 10) * 3600 + parseInt(m[2] || "0", 10) * 60 + parseInt(m[3] || "0", 10),
          0,
          43200
        );
      }
    } catch (_) {}
    return null;
  }

  function parseTimeInput(raw, fallback = 0) {
    const s = String(raw == null ? "" : raw).trim();
    if (!s) return fallback;
    if (/^\d+(?:\.\d+)?$/.test(s)) return Math.max(0, parseFloat(s));
    const parts = s.split(":").map((p) => p.trim());
    if (parts.length === 2 || parts.length === 3) {
      let acc = 0;
      for (let i = 0; i < parts.length; i++) {
        const n = parseFloat(parts[i]);
        if (!Number.isFinite(n) || n < 0) return fallback;
        acc = acc * 60 + n;
      }
      return acc;
    }
    const f = parseFloat(s);
    return Number.isFinite(f) && f >= 0 ? f : fallback;
  }

  function fmtTc(sec, withDec = true) {
    const s = Math.max(0, Number.isFinite(sec) ? sec : 0);
    const m = Math.floor(s / 60);
    const r = s - m * 60;
    const whole = Math.floor(r);
    const dec = Math.floor((r - whole) * 10 + 1e-4);
    if (dec === 10) return fmtTc(Math.ceil(s), withDec);
    const mm = String(m).padStart(2, "0");
    const ss = String(whole).padStart(2, "0");
    return withDec ? `${mm}:${ss}.${dec}` : `${mm}:${ss}`;
  }

  function snapRate(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 1.0;
    return RATES.reduce((best, r) => (Math.abs(r - n) < Math.abs(best - n) ? r : best), 1.0);
  }

  function defaultConfig() {
    return {
      v: 1,
      aspect: "16:9",
      tone: "none",
      grain: 0,
      fadeEdges: false,
      clips: [],
      subs: [],
      bgm: { kind: "none", vid: "", title: "", start: 0, offset: 0, endAt: 0, vol: 55, loop: true },
    };
  }

  function sanitizeConfig(raw) {
    const d = raw && typeof raw === "object" ? raw : {};
    const cfg = defaultConfig();
    if (ASPECT_VALS[d.aspect]) cfg.aspect = d.aspect;
    if (["none", "bw", "bw_hi", "warm", "cold", "faded"].includes(d.tone)) cfg.tone = d.tone;
    cfg.grain = round2(clamp(Number(d.grain) || 0, 0, 0.35));
    cfg.fadeEdges = !!d.fadeEdges;

    let total = 0;
    const rawClips = Array.isArray(d.clips) ? d.clips : [];
    for (const c of rawClips) {
      if (cfg.clips.length >= MAX_CLIPS || !c || typeof c !== "object") continue;
      const rem = MAX_TOTAL_SEC - total;
      if (rem < 0.3) break;
      const trans = c.trans === "fade" ? "fade" : "cut";
      if (c.kind === "card") {
        const dur = round1(clamp(Number(c.dur) || 2.0, 0.4, Math.min(60, rem)));
        const bg = CARD_BGS.includes(String(c.bg || "").toLowerCase()) ? String(c.bg).toLowerCase() : "#000000";
        cfg.clips.push({
          kind: "card",
          dur,
          bg,
          sub: String(c.sub || "").replace(/[<>]/g, "").trim().slice(0, 80),
          text: String(c.text || "").replace(/\r\n?/g, "\n").replace(/[<>]/g, "").split("\n").slice(0, 3).join("\n").trim().slice(0, 140),
          trans,
        });
        total += dur;
      } else {
        const vid = parseYtId(c.vid || c.url);
        if (!vid) continue;
        const rate = snapRate(c.rate);
        const start = round1(clamp(Number(c.start) || 0, 0, 43200));
        const maxSpan = Math.min(600, rem * rate);
        const rawEnd = Number.isFinite(Number(c.end)) ? Number(c.end) : start + 5;
        const end = round1(clamp(rawEnd, start + 0.3, start + maxSpan));
        if (end - start < 0.3) continue;
        cfg.clips.push({
          kind: "youtube",
          vid,
          title: String(c.title || "").replace(/[<>]/g, "").trim().slice(0, 90) || `YouTube (${vid})`,
          start,
          end,
          rate,
          vol: Math.round(clamp(Number.isFinite(Number(c.vol)) ? Number(c.vol) : 100, 0, 100)),
          mute: !!c.mute,
          zoom: round2(clamp(Number(c.zoom) || 1.0, 1.0, MAX_ZOOM)),
          trans,
          note: String(c.note || "").replace(/[<>]/g, "").trim().slice(0, 80),
        });
        total += (end - start) / rate;
      }
    }

    const capT = Math.max(total, 0.5);
    const rawSubs = Array.isArray(d.subs) ? d.subs : [];
    for (const s of rawSubs) {
      if (cfg.subs.length >= MAX_SUBS || !s || typeof s !== "object") continue;
      const text = String(s.text || "").replace(/\r\n?/g, "\n").replace(/[<>]/g, "").split("\n").slice(0, 3).join("\n").trim().slice(0, 160);
      if (!text) continue;
      const t0 = round1(clamp(Number(s.t0) || 0, 0, Math.max(0, capT - 0.2)));
      const t1 = round1(clamp(Number.isFinite(Number(s.t1)) ? Number(s.t1) : t0 + 2.5, t0 + 0.2, capT));
      if (t1 - t0 < 0.2) continue;
      const pos = ["bottom", "center", "top"].includes(s.pos) ? s.pos : "bottom";
      const style = ["cinema", "box", "serif"].includes(s.style) ? s.style : "cinema";
      cfg.subs.push({ t0, t1, text, pos, style });
    }
    cfg.subs.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);

    const b = d.bgm && typeof d.bgm === "object" ? d.bgm : {};
    const bvid = b.kind === "youtube" ? parseYtId(b.vid || b.url) : null;
    if (b.kind === "youtube" && bvid) {
      const offset = round1(clamp(Number(b.offset) || 0, 0, MAX_TOTAL_SEC));
      let endAt = round1(clamp(Number(b.endAt) || 0, 0, MAX_TOTAL_SEC));
      if (endAt > 0 && endAt <= offset) endAt = 0;
      cfg.bgm = {
        kind: "youtube",
        vid: bvid,
        title: String(b.title || "").replace(/[<>]/g, "").trim().slice(0, 90) || `BGM (${bvid})`,
        start: round1(clamp(Number(b.start) || 0, 0, 43200)),
        offset,
        endAt,
        vol: Math.round(clamp(Number.isFinite(Number(b.vol)) ? Number(b.vol) : 55, 0, 100)),
        loop: b.loop !== false,
      };
    } else if (b.kind === "local" && state && state.localAudioUrl) {
      const offset = round1(clamp(Number(b.offset) || 0, 0, MAX_TOTAL_SEC));
      let endAt = round1(clamp(Number(b.endAt) || 0, 0, MAX_TOTAL_SEC));
      if (endAt > 0 && endAt <= offset) endAt = 0;
      cfg.bgm = {
        kind: "local",
        vid: "",
        title: state.localAudioName || "로컬 오디오",
        start: round1(clamp(Number(b.start) || 0, 0, 43200)),
        offset,
        endAt,
        vol: Math.round(clamp(Number.isFinite(Number(b.vol)) ? Number(b.vol) : 55, 0, 100)),
        loop: b.loop !== false,
      };
    }
    return cfg;
  }

  function encodeHashEdl(metaTitle, metaDesc, cfg) {
    const cleanBgm = cfg.bgm.kind === "local" ? defaultConfig().bgm : cfg.bgm;
    const payload = JSON.stringify({ t: metaTitle, d: metaDesc, c: { ...cfg, bgm: cleanBgm } });
    const bytes = new TextEncoder().encode(payload);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeHashEdl(token) {
    try {
      const b64 = token.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((token.length + 3) % 4);
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const obj = JSON.parse(new TextDecoder().decode(bytes));
      if (!obj || typeof obj !== "object") return null;
      return {
        title: String(obj.t || "").slice(0, 60),
        desc: String(obj.d || "").slice(0, 200),
        config: sanitizeConfig(obj.c),
      };
    } catch (_) {
      return null;
    }
  }

  // ── App State ──
  const state = {
    code: null,
    parentCode: null,
    author: "",
    isOwner: false,
    isPublic: true,
    viewCount: 0,
    likeCount: 0,
    liked: false,
    loggedIn: false,
    title: "무제 편집본",
    desc: "",
    dirty: false,
    mode: "edit",
    cfg: defaultConfig(),
    segs: [],
    total: 0,
    sel: null,
    pxPerSec: 38,
    loop: true,
    playing: false,
    t: 0,
    lastPerf: 0,
    activeSegIdx: -1,
    activeSlotIdx: 0,
    holdForBuffer: false,
    bufSince: 0,
    lastDriftCheck: 0,
    lastSeekPerf: 0,
    lastBgmDriftCheck: 0,
    bgmMuted: false,
    erroredVids: new Set(),
    ytReady: false,
    pendingPlay: false,
    localAudioUrl: "",
    localAudioName: "",
    galTab: "public",
    galSort: "recent",
    trimTarget: null,
    trimPlayer: null,
    trimReady: false,
    trimLooping: false,
    trimTimer: 0,
    rafId: 0,
    scrubbing: false,
    dragClipIdx: -1,
    subDrag: null,
    saveDraftTimer: 0,
    toastTimer: 0,
    lastSubKey: "",
    lastCardKey: "",
    lastErrKey: "",
    lastHudCut: "",
    lastFade: "",
    lastTcNow: "",
    lastScrubQ: -1,
    lastBmState: "",
  };

  // Dual fixed YouTube slots + dedicated visible BGM player
  const slots = [
    { key: "A", elId: "ytSlotA", layer: $("ytLayerA"), player: null, ready: false, vid: "", state: -1, lastAudioKey: "", lastZoom: "" },
    { key: "B", elId: "ytSlotB", layer: $("ytLayerB"), player: null, ready: false, vid: "", state: -1, lastAudioKey: "", lastZoom: "" },
  ];
  const bgmYt = { player: null, ready: false, vid: "", state: -1, lastAudioKey: "" };
  const localAudio = $("localAudio");

  function toast(msg, ms = 2500) {
    const el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  function makeGrainDataUrl() {
    const cv = document.createElement("canvas");
    cv.width = 128; cv.height = 128;
    const ctx = cv.getContext("2d");
    const img = ctx.createImageData(128, 128);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv.toDataURL("image/png");
  }

  // ── Segments Calculation ──
  function rebuildSegments() {
    const segs = [];
    let cur = 0;
    for (let i = 0; i < state.cfg.clips.length; i++) {
      const c = state.cfg.clips[i];
      const dur = c.kind === "card" ? c.dur : (c.end - c.start) / (c.rate || 1);
      segs.push({ idx: i, clip: c, t0: cur, t1: cur + dur, dur });
      cur += dur;
    }
    state.segs = segs;
    state.total = round2(cur);
    if (state.t > state.total) state.t = state.total;
    $("miniScrub").max = String(Math.max(0.1, state.total));
    $("tcTot").textContent = fmtTc(state.total);
    $("tlStat").textContent = `${segs.length}컷 · ${fmtTc(state.total)} / 10:00`;
    $("emptyLayer").hidden = segs.length > 0;
    $("stageHud").hidden = segs.length === 0;
  }

  function segAt(t) {
    const segs = state.segs;
    if (!segs.length) return null;
    if (t <= 0) return segs[0];
    for (let i = 0; i < segs.length; i++) {
      if (t < segs[i].t1 - 1e-4) return segs[i];
    }
    return segs[segs.length - 1];
  }

  function markDirty(saveDraft = true) {
    state.dirty = true;
    $("dirtyDot").hidden = false;
    if (saveDraft) {
      clearTimeout(state.saveDraftTimer);
      state.saveDraftTimer = setTimeout(() => {
        try {
          const cleanBgm = state.cfg.bgm.kind === "local" ? defaultConfig().bgm : state.cfg.bgm;
          localStorage.setItem(DRAFT_KEY, JSON.stringify({
            title: state.title,
            desc: state.desc,
            isPublic: state.isPublic,
            config: { ...state.cfg, bgm: cleanBgm },
          }));
        } catch (_) {}
      }, 350);
    }
  }

  function setClean() {
    state.dirty = false;
    $("dirtyDot").hidden = true;
  }

  // ── Viewport Fitting ──
  function fitViewport() {
    const box = document.querySelector(".stage-center");
    const vp = $("stageViewport");
    if (!box || !vp) return;
    const cs = getComputedStyle(box);
    const cw = Math.max(120, box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
    const ch = Math.max(90, box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
    const ratio = ASPECT_VALS[state.cfg.aspect] || (16 / 9);
    let w = cw;
    let h = w / ratio;
    if (h > ch) {
      h = ch;
      w = h * ratio;
    }
    vp.style.width = `${Math.floor(w)}px`;
    vp.style.height = `${Math.floor(h)}px`;
  }

  function applyLook() {
    $("stageViewport").dataset.aspect = state.cfg.aspect;
    $("ytWrap").dataset.tone = state.cfg.tone;
    const gr = $("grainLayer");
    if (state.cfg.grain > 0 && !gr.style.backgroundImage) {
      gr.style.backgroundImage = `url("${makeGrainDataUrl()}")`;
    }
    gr.style.opacity = String(state.cfg.grain);
    $("grainRng").value = String(state.cfg.grain);
    $("grainVal").textContent = `${Math.round(state.cfg.grain * 100)}%`;
    $("fadeEdges").checked = !!state.cfg.fadeEdges;
    document.querySelectorAll("#aspectRow button").forEach((b) => b.classList.toggle("is-on", b.dataset.aspect === state.cfg.aspect));
    document.querySelectorAll("#toneRow button").forEach((b) => b.classList.toggle("is-on", b.dataset.tone === state.cfg.tone));
    fitViewport();
  }

  // ── YouTube IFrame API ──
  function loadYtApi() {
    if (window.YT && window.YT.Player) {
      initYtPlayers();
      return;
    }
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === "function") try { prev(); } catch (_) {}
      initYtPlayers();
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    document.head.appendChild(s);
  }

  function initYtPlayers() {
    if (state.ytReady) return;
    state.ytReady = true;
    const commonVars = {
      autoplay: 0,
      controls: 0,
      disablekb: 1,
      fs: 0,
      iv_load_policy: 3,
      modestbranding: 1,
      playsinline: 1,
      rel: 0,
      origin: location.origin,
    };
    slots.forEach((slot, sIdx) => {
      slot.player = new YT.Player(slot.elId, {
        width: "100%",
        height: "100%",
        playerVars: commonVars,
        events: {
          onReady: () => {
            slot.ready = true;
            if (sIdx === state.activeSlotIdx && state.segs.length) {
              syncVisualAtTime(state.t, true);
            }
            if (state.pendingPlay && slots[0].ready && slots[1].ready) {
              state.pendingPlay = false;
              startPlayback();
            }
          },
          onStateChange: (ev) => {
            slot.state = ev.data;
            if (sIdx === state.activeSlotIdx && state.playing && state.holdForBuffer && ev.data === YT.PlayerState.PLAYING) {
              state.holdForBuffer = false;
              state.lastPerf = performance.now();
              state.lastSeekPerf = state.lastPerf;
              $("hudBuf").hidden = true;
              syncBgm(true);
            }
          },
          onError: () => {
            if (slot.vid) {
              state.erroredVids.add(slot.vid);
              if (sIdx === state.activeSlotIdx) {
                state.holdForBuffer = false;
                $("hudBuf").hidden = true;
                syncVisualAtTime(state.t, true);
                if (state.playing) syncBgm(true);
              }
              renderTimeline();
            }
          },
        },
      });
    });

    if (state.cfg.bgm.kind === "youtube" && state.cfg.bgm.vid) {
      ensureBgmYtPlayer(state.cfg.bgm.vid);
    }
  }

  function ensureBgmYtPlayer(vid) {
    const mon = $("bgmMonitor");
    if (state.cfg.bgm.kind !== "youtube" || !vid) {
      mon.hidden = true;
      if (bgmYt.ready) {
        try { bgmYt.player.pauseVideo(); } catch (_) {}
      }
      return;
    }
    mon.hidden = false;
    if (!state.ytReady) return;
    if (!bgmYt.player) {
      bgmYt.vid = vid;
      bgmYt.player = new YT.Player("ytBgmSlot", {
        width: "204",
        height: "204",
        videoId: vid,
        playerVars: {
          autoplay: 0,
          controls: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          origin: location.origin,
        },
        events: {
          onReady: () => {
            bgmYt.ready = true;
            try {
              bgmYt.player.setVolume(state.bgmMuted ? 0 : state.cfg.bgm.vol);
              bgmYt.player.cueVideoById({ videoId: state.cfg.bgm.vid, startSeconds: state.cfg.bgm.start });
            } catch (_) {}
            if (state.playing) syncBgm(true);
          },
          onStateChange: (ev) => { bgmYt.state = ev.data; },
          onError: () => {
            $("bmState").textContent = "재생 불가";
            toast("선택한 유튜브 배경음악은 외부 재생이 차단되어 있어요.");
          },
        },
      });
    } else if (bgmYt.ready && bgmYt.vid !== vid) {
      bgmYt.vid = vid;
      try {
        bgmYt.player.cueVideoById({ videoId: vid, startSeconds: state.cfg.bgm.start });
      } catch (_) {}
    }
  }

  function setBmState(txt) {
    if (state.lastBmState === txt) return;
    state.lastBmState = txt;
    $("bmState").textContent = txt;
  }

  function setSlotZoom(slot, zoom) {
    const zStr = `scale(${zoom || 1})`;
    if (slot.lastZoom !== zStr) {
      slot.lastZoom = zStr;
      slot.layer.style.transform = zStr;
    }
  }

  function safePauseSlot(slot) {
    if (!slot || !slot.ready) return;
    slot.lastAudioKey = "";
    try {
      slot.player.pauseVideo();
      slot.player.mute();
    } catch (_) {}
  }

  function applySlotAudio(slot, clip, force = false) {
    if (!slot || !slot.ready) return;
    const muted = !!(clip.mute || clip.vol <= 0);
    const vol = muted ? 0 : (clip.vol || 0);
    const r = clip.rate || 1;
    const aKey = `${muted ? 1 : 0}|${vol}|${r}`;
    if (!force && slot.lastAudioKey === aKey) return;
    slot.lastAudioKey = aKey;
    try {
      if (muted) {
        slot.player.mute();
      } else {
        slot.player.unMute();
        slot.player.setVolume(vol);
      }
      if (typeof slot.player.getPlaybackRate === "function" && slot.player.getPlaybackRate() !== r) {
        slot.player.setPlaybackRate(r);
      }
    } catch (_) {}
  }

  function preCueNext(fromIdx) {
    const standby = slots[1 - state.activeSlotIdx];
    if (!standby || !standby.ready) return;
    const n = state.segs.length;
    if (n <= 1) return;
    for (let step = 1; step < n; step++) {
      const candIdx = fromIdx + step;
      if (candIdx >= n && !state.loop) return;
      const seg = state.segs[candIdx % n];
      if (seg.clip.kind === "youtube" && !state.erroredVids.has(seg.clip.vid)) {
        try {
          const curT = standby.vid === seg.clip.vid && typeof standby.player.getCurrentTime === "function"
            ? standby.player.getCurrentTime() : -999;
          if (standby.vid !== seg.clip.vid || Math.abs(curT - seg.clip.start) > 0.35) {
            standby.vid = seg.clip.vid;
            standby.player.mute();
            standby.player.cueVideoById({ videoId: seg.clip.vid, startSeconds: seg.clip.start });
          }
        } catch (_) {}
        return;
      }
    }
  }

  function syncVisualAtTime(t, forceCue = false) {
    const seg = segAt(t);
    if (!seg) {
      slots.forEach((s) => { s.layer.classList.remove("is-live"); safePauseSlot(s); });
      $("cardLayer").hidden = true;
      $("errLayer").hidden = true;
      $("subLayer").hidden = true;
      $("fadeCurtain").style.opacity = "0";
      state.activeSegIdx = -1;
      return;
    }

    const hudTxt = `${String(seg.idx + 1).padStart(2, "0")} / ${String(state.segs.length).padStart(2, "0")}`;
    if (state.lastHudCut !== hudTxt) { state.lastHudCut = hudTxt; $("hudCut").textContent = hudTxt; }
    const prevIdx = state.activeSegIdx;
    const prevSeg = prevIdx >= 0 ? state.segs[prevIdx] : null;
    const changed = seg.idx !== prevIdx;
    state.activeSegIdx = seg.idx;
    const clip = seg.clip;
    const localT = clamp(t - seg.t0, 0, seg.dur);

    // 1) Card clip
    if (clip.kind === "card") {
      slots.forEach((s) => { s.layer.classList.remove("is-live"); if (changed || forceCue) safePauseSlot(s); });
      $("errLayer").hidden = true;
      state.holdForBuffer = false;
      $("hudBuf").hidden = true;
      const cKey = `${clip.bg}|${clip.sub}|${clip.text}`;
      if (state.lastCardKey !== cKey || $("cardLayer").hidden) {
        state.lastCardKey = cKey;
        const cl = $("cardLayer");
        cl.style.backgroundColor = clip.bg;
        cl.classList.toggle("is-light", clip.bg === "#f3f0e8");
        $("cardSub").textContent = clip.sub || "";
        $("cardSub").hidden = !clip.sub;
        $("cardText").textContent = clip.text || "";
        $("cardText").hidden = !clip.text;
        cl.hidden = false;
      }
      if (changed || forceCue) preCueNext(seg.idx);
    } else if (state.erroredVids.has(clip.vid)) {
      // 2) Embed-blocked / missing fallback slate
      slots.forEach((s) => { s.layer.classList.remove("is-live"); if (changed || forceCue) safePauseSlot(s); });
      $("cardLayer").hidden = true;
      state.holdForBuffer = false;
      $("hudBuf").hidden = true;
      const eKey = `${clip.vid}|${clip.title}|${clip.note}`;
      if (state.lastErrKey !== eKey || $("errLayer").hidden) {
        state.lastErrKey = eKey;
        $("errTitle").textContent = clip.title || `YouTube (${clip.vid})`;
        $("errNote").textContent = clip.note || `외부 퍼가기가 제한되었거나 삭제된 영상입니다. (${fmtTc(seg.dur)} 후 다음 컷으로 넘어갑니다)`;
        $("errLink").href = `https://www.youtube.com/watch?v=${encodeURIComponent(clip.vid)}&t=${Math.floor(clip.start)}`;
        $("errLayer").hidden = false;
      }
      if (changed || forceCue) preCueNext(seg.idx);
    } else {
      // 3) YouTube video clip
      $("cardLayer").hidden = true;
      $("errLayer").hidden = true;
      const wantSrc = clip.start + localT * (clip.rate || 1);
      const seamlessCont = !forceCue && state.playing && changed && prevSeg && prevSeg.clip.kind === "youtube"
        && prevSeg.clip.vid === clip.vid
        && Math.abs(prevSeg.clip.end - clip.start) < 0.09
        && (prevSeg.clip.rate || 1) === (clip.rate || 1)
        && clip.trans === "cut"
        && slots[state.activeSlotIdx].vid === clip.vid;

      if (seamlessCont) {
        const cur = slots[state.activeSlotIdx];
        cur.layer.style.transform = `scale(${clip.zoom || 1})`;
        applySlotAudio(cur, clip);
        preCueNext(seg.idx);
      } else if (changed || forceCue) {
        let targetIdx = state.activeSlotIdx;
        if (changed && !forceCue && slots[1 - state.activeSlotIdx].vid === clip.vid && slots[1 - state.activeSlotIdx].ready) {
          targetIdx = 1 - state.activeSlotIdx;
        }
        const prevSlot = slots[1 - targetIdx];
        state.activeSlotIdx = targetIdx;
        const slot = slots[targetIdx];

        prevSlot.layer.classList.remove("is-live");
        safePauseSlot(prevSlot);
        slot.layer.style.transform = `scale(${clip.zoom || 1})`;
        slot.layer.classList.add("is-live");

        if (slot.ready) {
          try {
            const sameVid = slot.vid === clip.vid;
            slot.vid = clip.vid;
            if (state.playing) {
              applySlotAudio(slot, clip, true);
              if (sameVid) {
                const ct = typeof slot.player.getCurrentTime === "function" ? slot.player.getCurrentTime() : -999;
                if (Math.abs(ct - wantSrc) > 0.32) slot.player.seekTo(wantSrc, true);
                slot.player.playVideo();
              } else {
                slot.player.loadVideoById({ videoId: clip.vid, startSeconds: wantSrc });
              }
              const st = typeof slot.player.getPlayerState === "function" ? slot.player.getPlayerState() : -1;
              slot.state = st;
              if (st !== YT.PlayerState.PLAYING) {
                state.holdForBuffer = true;
                state.bufSince = performance.now();
                $("hudBuf").hidden = false;
                pauseBgmOnly();
              } else {
                state.holdForBuffer = false;
                $("hudBuf").hidden = true;
              }
              state.lastSeekPerf = performance.now();
            } else {
              slot.player.mute();
              if (sameVid) {
                slot.player.seekTo(wantSrc, true);
                slot.player.pauseVideo();
              } else {
                slot.player.cueVideoById({ videoId: clip.vid, startSeconds: wantSrc });
              }
            }
          } catch (_) {}
        }
        preCueNext(seg.idx);
      } else {
        const slot = slots[state.activeSlotIdx];
        setSlotZoom(slot, clip.zoom);
        if (!slot.layer.classList.contains("is-live")) slot.layer.classList.add("is-live");
        if (state.playing && slot.ready) {
          applySlotAudio(slot, clip, false);
        }
      }
    }

    // 4) Fade curtain (dip-to-black transitions & project edges)
    let fade = 0;
    if (clip.trans === "fade" && localT < FADE_CUT_DUR) {
      fade = Math.max(fade, 1 - localT / FADE_CUT_DUR);
    }
    const nextSeg = state.segs[seg.idx + 1];
    if (nextSeg && nextSeg.clip.trans === "fade") {
      const toEnd = seg.t1 - t;
      if (toEnd < FADE_CUT_DUR) fade = Math.max(fade, 1 - toEnd / FADE_CUT_DUR);
    }
    if (state.cfg.fadeEdges && state.total > 1.2) {
      if (t < FADE_EDGE_DUR) fade = Math.max(fade, 1 - t / FADE_EDGE_DUR);
      if (state.total - t < FADE_EDGE_DUR) fade = Math.max(fade, 1 - (state.total - t) / FADE_EDGE_DUR);
    }
    const fadeStr = String(round2(clamp(fade, 0, 1)));
    if (state.lastFade !== fadeStr) { state.lastFade = fadeStr; $("fadeCurtain").style.opacity = fadeStr; }

    // 5) Active subtitle cue
    let activeSub = null;
    for (let i = state.cfg.subs.length - 1; i >= 0; i--) {
      const sc = state.cfg.subs[i];
      if (t >= sc.t0 && t <= sc.t1) { activeSub = sc; break; }
    }
    const subL = $("subLayer");
    if (activeSub) {
      const sk = `${activeSub.pos}|${activeSub.style}|${activeSub.text}`;
      if (state.lastSubKey !== sk || subL.hidden) {
        state.lastSubKey = sk;
        subL.dataset.pos = activeSub.pos;
        subL.dataset.style = activeSub.style;
        $("subText").textContent = activeSub.text;
        subL.hidden = false;
      }
    } else if (!subL.hidden) {
      subL.hidden = true;
      state.lastSubKey = "";
    }
  }

  function pauseBgmOnly() {
    if (bgmYt.ready) {
      try { bgmYt.player.pauseVideo(); } catch (_) {}
    }
    if (!localAudio.paused) {
      try { localAudio.pause(); } catch (_) {}
    }
    if (state.cfg.bgm.kind === "youtube") {
      $("bmState").textContent = state.holdForBuffer ? "동기화 대기" : "일시정지";
    }
  }

  function syncBgm(forceSeek = false) {
    const b = state.cfg.bgm;
    if (b.kind === "none") return;
    const inWin = state.t >= b.offset && (b.endAt <= 0 || state.t < b.endAt);
    const vol = state.bgmMuted ? 0 : b.vol;

    if (b.kind === "local" && state.localAudioUrl) {
      if (bgmYt.ready) try { bgmYt.player.pauseVideo(); } catch (_) {}
      localAudio.volume = clamp(vol / 100, 0, 1);
      if (!state.playing || state.holdForBuffer || !inWin) {
        if (!localAudio.paused) localAudio.pause();
        return;
      }
      let want = b.start + (state.t - b.offset);
      const dur = localAudio.duration;
      if (Number.isFinite(dur) && dur > 0.5) {
        if (b.loop) want = want % dur;
        else if (want >= dur) { localAudio.pause(); return; }
      }
      if (forceSeek || Math.abs((localAudio.currentTime || 0) - want) > 0.35) {
        try { localAudio.currentTime = want; } catch (_) {}
      }
      if (localAudio.paused) localAudio.play().catch(() => {});
      return;
    }

    if (b.kind === "youtube" && b.vid) {
      if (!localAudio.paused) localAudio.pause();
      if (!bgmYt.ready) return;
      const bKey = `${vol === 0 ? 1 : 0}|${vol}`;
      if (forceSeek || bgmYt.lastAudioKey !== bKey) {
        bgmYt.lastAudioKey = bKey;
        try {
          bgmYt.player.setVolume(vol);
          if (vol === 0) bgmYt.player.mute();
          else bgmYt.player.unMute();
        } catch (_) {}
      }
      if (!state.playing || state.holdForBuffer || !inWin) {
        try {
          if (bgmYt.state === YT.PlayerState.PLAYING) bgmYt.player.pauseVideo();
        } catch (_) {}
        setBmState(!inWin && state.playing ? "무음 구간" : (state.holdForBuffer ? "동기화 대기" : "대기"));
        return;
      }
      setBmState(b.title || "재생 중");
      const now = performance.now();
      let want = b.start + (state.t - b.offset);
      try {
        const dur = typeof bgmYt.player.getDuration === "function" ? bgmYt.player.getDuration() : 0;
        if (dur > 0.5) {
          if (b.loop) want = want % dur;
          else if (want >= dur) { bgmYt.player.pauseVideo(); $("bmState").textContent = "종료"; return; }
        }
        const cur = typeof bgmYt.player.getCurrentTime === "function" ? bgmYt.player.getCurrentTime() : want;
        if (forceSeek || (now - state.lastBgmDriftCheck > 1800 && Math.abs(cur - want) > 0.65)) {
          state.lastBgmDriftCheck = now;
          if (Math.abs(cur - want) > 0.45) bgmYt.player.seekTo(want, true);
        }
        if (bgmYt.state !== YT.PlayerState.PLAYING && bgmYt.state !== YT.PlayerState.BUFFERING) {
          bgmYt.player.playVideo();
        }
      } catch (_) {}
    }
  }

  function updatePlayheadUI(autoScroll = false) {
    const tcStr = fmtTc(state.t);
    if (state.lastTcNow !== tcStr) { state.lastTcNow = tcStr; $("tcNow").textContent = tcStr; }
    if (!state.scrubbing) {
      const sq = Math.round(state.t * 20);
      if (state.lastScrubQ !== sq) { state.lastScrubQ = sq; $("miniScrub").value = String(sq / 20); }
    }
    const x = state.t * state.pxPerSec;
    $("playhead").style.transform = `translateX(${x.toFixed(1)}px)`;
    if (autoScroll && state.mode === "edit") {
      const sc = $("tlScroll");
      const viewW = sc.clientWidth - HEAD_W;
      if (x < sc.scrollLeft || x > sc.scrollLeft + viewW - 24) {
        sc.scrollLeft = Math.max(0, x - viewW * 0.25);
      }
    }
  }

  function updatePlayBtnUI() {
    $("icoPlay").hidden = state.playing;
    $("icoPause").hidden = !state.playing;
    $("btnPlay").setAttribute("aria-label", state.playing ? "일시정지" : "재생");
  }

  function tick(now) {
    if (!state.playing) return;
    if (state.holdForBuffer) {
      if (now - state.bufSince > BUF_GRACE_MS) {
        state.holdForBuffer = false;
        state.lastPerf = now;
        $("hudBuf").hidden = true;
        syncBgm(true);
      } else {
        state.rafId = requestAnimationFrame(tick);
        return;
      }
    }
    const dt = Math.min(0.12, Math.max(0, (now - state.lastPerf) / 1000));
    state.lastPerf = now;
    state.t += dt;
    if (state.t >= state.total) {
      if (state.loop && state.total > 0) {
        state.t = 0;
        syncVisualAtTime(0, true);
        syncBgm(true);
      } else {
        state.t = state.total;
        pausePlayback();
        syncVisualAtTime(state.t, false);
        updatePlayheadUI(false);
        return;
      }
    } else {
      syncVisualAtTime(state.t, false);
      if (now - state.lastDriftCheck > 1200 && now - state.lastSeekPerf > 1600) {
        state.lastDriftCheck = now;
        const seg = segAt(state.t);
        const slot = slots[state.activeSlotIdx];
        if (seg && seg.clip.kind === "youtube" && !state.erroredVids.has(seg.clip.vid) && slot.ready && slot.state === YT.PlayerState.PLAYING) {
          try {
            const want = seg.clip.start + (state.t - seg.t0) * (seg.clip.rate || 1);
            const cur = slot.player.getCurrentTime();
            if (Math.abs(cur - want) > 0.55) {
              slot.player.seekTo(want, true);
              state.lastSeekPerf = now;
            }
          } catch (_) {}
        }
      }
      syncBgm(false);
    }
    updatePlayheadUI(true);
    state.rafId = requestAnimationFrame(tick);
  }

  function startPlayback() {
    if (!state.segs.length) {
      toast("먼저 타임라인에 클립이나 카드를 추가해 주세요.");
      return;
    }
    const hasYt = state.segs.some((s) => s.clip.kind === "youtube");
    if (hasYt && (!slots[0].ready || !slots[1].ready)) {
      state.pendingPlay = true;
      toast("유튜브 플레이어를 준비하고 있어요…", 1800);
      return;
    }
    if (state.t >= state.total - 0.05) state.t = 0;
    state.playing = true;
    state.holdForBuffer = false;
    state.lastPerf = performance.now();
    updatePlayBtnUI();
    syncVisualAtTime(state.t, true);
    if (!state.holdForBuffer) syncBgm(true);
    cancelAnimationFrame(state.rafId);
    state.rafId = requestAnimationFrame(tick);
  }

  function pausePlayback() {
    state.playing = false;
    state.pendingPlay = false;
    state.holdForBuffer = false;
    $("hudBuf").hidden = true;
    cancelAnimationFrame(state.rafId);
    slots.forEach(safePauseSlot);
    pauseBgmOnly();
    updatePlayBtnUI();
  }

  function togglePlayback() {
    if (state.playing) pausePlayback();
    else startPlayback();
  }

  function seekTo(sec, forceCue = true) {
    state.t = clamp(sec, 0, state.total);
    state.lastPerf = performance.now();
    syncVisualAtTime(state.t, forceCue);
    if (state.playing && !state.holdForBuffer) syncBgm(true);
    updatePlayheadUI(false);
  }

  // ── Timeline Rendering ──
  function renderTimeline() {
    const px = state.pxPerSec;
    const minW = Math.max(480, $("tlScroll").clientWidth - HEAD_W - 2);
    const laneW = Math.max(minW, Math.ceil((state.total + 8) * px));
    $("tlCanvas").style.width = `${HEAD_W + laneW}px`;

    // Ruler
    const ruler = $("tlRuler");
    ruler.textContent = "";
    const step = px >= 64 ? 1 : px >= 32 ? 2 : px >= 18 ? 5 : 10;
    const maxSec = Math.ceil(laneW / px);
    const fragR = document.createDocumentFragment();
    for (let s = 0; s <= maxSec; s += step) {
      const tk = document.createElement("div");
      const isMaj = step === 1 ? s % 5 === 0 : step === 2 ? s % 10 === 0 : true;
      tk.className = isMaj ? "tick is-maj" : "tick is-min";
      tk.style.left = `${s * px}px`;
      if (isMaj) {
        const b = document.createElement("b");
        b.textContent = fmtTc(s, false);
        tk.appendChild(b);
      }
      fragR.appendChild(tk);
    }
    ruler.appendChild(fragR);

    // V1 Clips
    const vLane = $("tlVideo");
    vLane.textContent = "";
    const fragV = document.createDocumentFragment();
    for (const seg of state.segs) {
      const c = seg.clip;
      const el = document.createElement("div");
      const isSel = state.sel && state.sel.type === "clip" && state.sel.idx === seg.idx;
      el.className = "clip-blk"
        + (c.kind === "card" ? " is-card" + (c.bg === "#f3f0e8" ? " is-light" : "") : "")
        + (isSel ? " is-sel" : "")
        + (c.kind === "youtube" && state.erroredVids.has(c.vid) ? " is-err" : "");
      el.style.left = `${seg.t0 * px}px`;
      el.style.width = `${Math.max(8, seg.dur * px - 2)}px`;
      el.draggable = true;
      el.dataset.idx = String(seg.idx);

      if (c.kind === "youtube" && YT_ID_RE.test(c.vid)) {
        const bg = document.createElement("div");
        bg.className = "clip-bg";
        bg.style.backgroundImage = `url("https://i.ytimg.com/vi/${c.vid}/mqdefault.jpg")`;
        el.appendChild(bg);
      }

      const top = document.createElement("div");
      top.className = "clip-top";
      const nm = document.createElement("span");
      nm.className = "clip-name";
      nm.textContent = c.kind === "card" ? (c.text || "암전") : c.title;
      const dr = document.createElement("span");
      dr.className = "clip-dur";
      dr.textContent = `${round1(seg.dur)}s`;
      top.append(nm, dr);
      el.appendChild(top);

      const bot = document.createElement("div");
      bot.className = "clip-bot";
      const flags = document.createElement("div");
      flags.className = "clip-flags";
      const addFlag = (txt) => {
        const f = document.createElement("span");
        f.className = "clip-flag";
        f.textContent = txt;
        flags.appendChild(f);
      };
      if (c.trans === "fade") addFlag("FADE");
      if (c.kind === "card") addFlag(c.text ? "TITLE" : "BLACK");
      else {
        if (state.erroredVids.has(c.vid)) addFlag("ERR");
        if (c.mute || c.vol === 0) addFlag("MUTE");
        if (c.rate && c.rate !== 1) addFlag(`${c.rate}×`);
        if (c.zoom && c.zoom > 1.01) addFlag(`${c.zoom.toFixed(1)}z`);
      }
      bot.appendChild(flags);
      el.appendChild(bot);

      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        selectItem({ type: "clip", idx: seg.idx }, true);
        if (!state.playing) seekTo(seg.t0 + 0.01, true);
      });
      el.addEventListener("dblclick", (ev) => {
        ev.stopPropagation();
        if (c.kind === "youtube") openTrimmer({ mode: "edit", idx: seg.idx, vid: c.vid, title: c.title, start: c.start, end: c.end });
      });
      el.addEventListener("dragstart", (ev) => {
        state.dragClipIdx = seg.idx;
        ev.dataTransfer.effectAllowed = "move";
        try { ev.dataTransfer.setData("text/plain", String(seg.idx)); } catch (_) {}
      });
      el.addEventListener("dragover", (ev) => {
        if (state.dragClipIdx < 0 || state.dragClipIdx === seg.idx) return;
        ev.preventDefault();
        el.classList.add("is-drag-over");
      });
      el.addEventListener("dragleave", () => el.classList.remove("is-drag-over"));
      el.addEventListener("drop", (ev) => {
        ev.preventDefault();
        el.classList.remove("is-drag-over");
        const from = state.dragClipIdx;
        state.dragClipIdx = -1;
        if (from >= 0 && from !== seg.idx) moveClip(from, seg.idx);
      });
      el.addEventListener("dragend", () => { state.dragClipIdx = -1; });
      fragV.appendChild(el);
    }
    vLane.appendChild(fragV);

    // T1 Subtitles
    const tLane = $("tlSubs");
    tLane.textContent = "";
    const fragT = document.createDocumentFragment();
    state.cfg.subs.forEach((sc, idx) => {
      const el = document.createElement("div");
      const isSel = state.sel && state.sel.type === "sub" && state.sel.idx === idx;
      el.className = "sub-blk" + (isSel ? " is-sel" : "");
      el.style.left = `${sc.t0 * px}px`;
      el.style.width = `${Math.max(10, (sc.t1 - sc.t0) * px)}px`;
      const sp = document.createElement("span");
      sp.className = "sub-blk-txt";
      sp.textContent = sc.text.replace(/\n/g, " / ");
      const hL = document.createElement("div"); hL.className = "sub-hdl l";
      const hR = document.createElement("div"); hR.className = "sub-hdl r";
      el.append(hL, sp, hR);

      el.dataset.sidx = String(idx);
      const startDrag = (kind, ev) => {
        ev.stopPropagation();
        selectItem({ type: "sub", idx }, true);
        const liveEl = $("tlSubs").querySelector(`.sub-blk[data-sidx="${idx}"]`) || el;
        state.subDrag = { kind, idx, el: liveEl, startX: ev.clientX, orig0: sc.t0, orig1: sc.t1 };
        try { liveEl.setPointerCapture?.(ev.pointerId); } catch (_) {}
      };
      hL.addEventListener("pointerdown", (ev) => startDrag("l", ev));
      hR.addEventListener("pointerdown", (ev) => startDrag("r", ev));
      el.addEventListener("pointerdown", (ev) => {
        if (ev.target === hL || ev.target === hR) return;
        startDrag("move", ev);
      });
      fragT.appendChild(el);
    });
    tLane.appendChild(fragT);

    // A1 BGM span
    const aLane = $("tlAudio");
    aLane.textContent = "";
    const b = state.cfg.bgm;
    if (b.kind !== "none" && state.total > 0) {
      const a0 = clamp(b.offset, 0, state.total);
      const a1 = b.endAt > a0 ? Math.min(b.endAt, state.total) : state.total;
      const el = document.createElement("div");
      el.className = "bgm-blk";
      el.style.left = `${a0 * px}px`;
      el.style.width = `${Math.max(16, (a1 - a0) * px)}px`;
      const tSpan = document.createElement("span");
      tSpan.textContent = (b.kind === "local" ? "[로컬] " : "[YT] ") + (b.title || b.vid);
      const vSpan = document.createElement("span");
      vSpan.className = "mono";
      vSpan.textContent = `${state.bgmMuted ? 0 : b.vol}%`;
      el.append(tSpan, vSpan);
      el.addEventListener("click", () => switchTab("bgm"));
      aLane.appendChild(el);
    }

    updatePlayheadUI(false);
  }

  function fitTimeline() {
    const viewW = Math.max(320, $("tlScroll").clientWidth - HEAD_W - 32);
    if (state.total <= 0.5) return;
    state.pxPerSec = clamp(Math.floor(viewW / state.total), 10, 96);
    $("tlZoom").value = String(state.pxPerSec);
    renderTimeline();
  }

  // ── Inspector & Tabs ──
  function switchTab(name) {
    document.querySelectorAll(".ins-tab").forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll(".ins-pane").forEach((p) => p.classList.toggle("is-on", p.dataset.pane === name));
  }

  function selectItem(sel, openEditTab = false) {
    state.sel = sel;
    if (openEditTab && sel) switchTab("edit");
    renderInspector();
    renderTimeline();
  }

  function renderInspector() {
    $("insNone").hidden = true;
    $("insYt").hidden = true;
    $("insCard").hidden = true;
    $("insSub").hidden = true;

    const sel = state.sel;
    if (!sel) {
      $("insNone").hidden = false;
      return;
    }
    if (sel.type === "clip") {
      const c = state.cfg.clips[sel.idx];
      if (!c) { state.sel = null; $("insNone").hidden = false; return; }
      if (c.kind === "youtube") {
        $("insYt").hidden = false;
        $("cTitle").value = c.title || "";
        $("cYtLink").href = `https://www.youtube.com/watch?v=${encodeURIComponent(c.vid)}&t=${Math.floor(c.start)}`;
        $("cStart").value = fmtTc(c.start);
        $("cEnd").value = fmtTc(c.end);
        $("cDurBadge").textContent = `${round1((c.end - c.start) / (c.rate || 1))}s`;
        $("cVol").value = String(c.vol);
        $("cVolVal").textContent = `${c.vol}%`;
        $("cMute").classList.toggle("is-on", !!c.mute);
        $("cMute").textContent = c.mute ? "음소거됨" : "음소거";
        document.querySelectorAll("#cRateRow button").forEach((b) => b.classList.toggle("is-on", parseFloat(b.dataset.rate) === (c.rate || 1)));
        $("cZoom").value = String(c.zoom || 1);
        $("cZoomVal").textContent = `${(c.zoom || 1).toFixed(2)}×`;
        document.querySelectorAll("#cTransRow button").forEach((b) => b.classList.toggle("is-on", b.dataset.trans === (c.trans || "cut")));
        $("cNote").value = c.note || "";
      } else {
        $("insCard").hidden = false;
        $("kDur").value = String(c.dur);
        document.querySelectorAll("#kBgRow button").forEach((b) => b.classList.toggle("is-on", b.dataset.bg === c.bg));
        $("kSub").value = c.sub || "";
        $("kText").value = c.text || "";
        document.querySelectorAll("#kTransRow button").forEach((b) => b.classList.toggle("is-on", b.dataset.trans === (c.trans || "cut")));
      }
      return;
    }
    if (sel.type === "sub") {
      const sc = state.cfg.subs[sel.idx];
      if (!sc) { state.sel = null; $("insNone").hidden = false; return; }
      $("insSub").hidden = false;
      $("sT0").value = fmtTc(sc.t0);
      $("sT1").value = fmtTc(sc.t1);
      $("sText").value = sc.text;
      document.querySelectorAll("#sPosRow button").forEach((b) => b.classList.toggle("is-on", b.dataset.pos === sc.pos));
      document.querySelectorAll("#sStyleRow button").forEach((b) => b.classList.toggle("is-on", b.dataset.style === sc.style));
    }
  }

  function renderBgmPanel() {
    const b = state.cfg.bgm;
    document.querySelectorAll("#bgmKindRow button").forEach((btn) => btn.classList.toggle("is-on", btn.dataset.kind === b.kind));
    $("bgmYtBox").hidden = b.kind !== "youtube";
    $("bgmLocalBox").hidden = b.kind !== "local";
    $("bgmCtrlBox").hidden = b.kind === "none";
    $("bgmUrl").value = b.kind === "youtube" ? b.vid : "";
    $("bgmTitleRead").textContent = b.kind === "youtube" && b.vid ? `적용됨: ${b.title || b.vid}` : "";
    $("bgmLocalRead").textContent = state.localAudioName ? `선택됨: ${state.localAudioName}` : "";
    $("bgmVol").value = String(b.vol);
    $("bgmVolVal").textContent = `${b.vol}%`;
    $("bgmStart").value = fmtTc(b.start);
    $("bgmOffset").value = fmtTc(b.offset);
    $("bgmEndAt").value = b.endAt > 0 ? fmtTc(b.endAt) : "0";
    $("bgmLoop").checked = b.loop !== false;
    $("bmMute").textContent = state.bgmMuted ? "꺼짐" : "소리";
    ensureBgmYtPlayer(b.kind === "youtube" ? b.vid : "");
  }

  function renderMeta() {
    $("projTitle").value = state.title;
    $("projDesc").value = state.desc;
    $("projPublic").checked = state.isPublic;
    $("btnDeleteProj").hidden = !(state.code && state.isOwner);
    document.title = `${state.title || "무제"} · CUT ROOM · FILM ARCHIVE`;

    $("vmTitle").textContent = state.title || "무제 편집본";
    const parts = [];
    if (state.author) parts.push(`by ${state.author}`);
    parts.push(`${state.segs.length}컷 · ${fmtTc(state.total)}`);
    if (state.code) parts.push(`조회 ${state.viewCount}`);
    $("vmSub").textContent = parts.join("  ·  ");
    $("vmDesc").textContent = state.desc || "";
    $("vmDesc").hidden = !state.desc;
    const pEl = $("vmParent");
    if (state.parentCode) {
      pEl.textContent = "← 원본 리컷 보기";
      pEl.href = `/cut/${state.parentCode}`;
      pEl.hidden = false;
    } else {
      pEl.hidden = true;
    }
    const lk = $("vmLike");
    lk.hidden = !state.code;
    lk.classList.toggle("is-liked", !!state.liked);
    $("vmLikeIco").textContent = state.liked ? "♥" : "♡";
    $("vmLikeCnt").textContent = String(state.likeCount || 0);
  }

  function setMode(mode) {
    state.mode = mode === "view" ? "view" : "edit";
    document.body.classList.toggle("mode-view", state.mode === "view");
    document.body.classList.toggle("mode-edit", state.mode === "edit");
    $("btnModeEdit").classList.toggle("is-on", state.mode === "edit");
    $("btnModeView").classList.toggle("is-on", state.mode === "view");
    $("btnModeEdit").setAttribute("aria-selected", state.mode === "edit" ? "true" : "false");
    $("btnModeView").setAttribute("aria-selected", state.mode === "view" ? "true" : "false");
    renderMeta();
    requestAnimationFrame(() => { fitViewport(); if (state.mode === "edit") renderTimeline(); });
  }

  function refreshAll(forceCue = false, dirty = false) {
    rebuildSegments();
    applyLook();
    renderBgmPanel();
    renderInspector();
    renderTimeline();
    renderMeta();
    syncVisualAtTime(state.t, forceCue);
    if (dirty) markDirty(true);
  }

  // ── Clip & Subtitle Mutations ──
  function addYoutubeClip(vid, title, start = 10, end = 15) {
    if (state.cfg.clips.length >= MAX_CLIPS) return toast(`최대 ${MAX_CLIPS}컷까지 추가할 수 있어요.`);
    const rem = MAX_TOTAL_SEC - state.total;
    if (rem < 0.4) return toast("최대 길이(10분)에 도달했어요.");
    const st = round1(Math.max(0, start));
    const en = round1(clamp(end > st + 0.3 ? end : st + 5, st + 0.3, st + rem));
    state.cfg.clips.push({
      kind: "youtube",
      vid,
      title: String(title || `YouTube (${vid})`).slice(0, 90),
      start: st,
      end: en,
      rate: 1.0,
      vol: 100,
      mute: false,
      zoom: 1.0,
      trans: "cut",
      note: "",
    });
    const idx = state.cfg.clips.length - 1;
    state.sel = { type: "clip", idx };
    refreshAll(true, true);
    switchTab("edit");
    seekTo(state.segs[idx].t0, true);
    toast("클립을 추가했어요.");
  }

  function addCardClip(text = "", sub = "", dur = 1.5, bg = "#000000") {
    if (state.cfg.clips.length >= MAX_CLIPS) return toast(`최대 ${MAX_CLIPS}컷까지 추가할 수 있어요.`);
    if (MAX_TOTAL_SEC - state.total < 0.4) return toast("최대 길이(10분)에 도달했어요.");
    state.cfg.clips.push({
      kind: "card",
      dur: round1(clamp(dur, 0.4, Math.min(60, MAX_TOTAL_SEC - state.total))),
      bg,
      sub,
      text,
      trans: "cut",
    });
    const idx = state.cfg.clips.length - 1;
    state.sel = { type: "clip", idx };
    refreshAll(true, true);
    switchTab("edit");
    seekTo(state.segs[idx].t0, true);
  }

  function addSubtitleAtPlayhead(text = "자막을 입력하세요") {
    if (!state.segs.length) return toast("먼저 클립이나 카드를 1개 이상 추가해 주세요.");
    if (state.cfg.subs.length >= MAX_SUBS) return toast(`자막은 최대 ${MAX_SUBS}개까지 넣을 수 있어요.`);
    const t0 = round1(clamp(state.t, 0, Math.max(0, state.total - 0.2)));
    const t1 = round1(clamp(t0 + 2.5, t0 + 0.2, state.total));
    const cue = { t0, t1, text, pos: "bottom", style: "cinema" };
    state.cfg.subs.push(cue);
    state.cfg.subs.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
    const idx = state.cfg.subs.indexOf(cue);
    state.sel = { type: "sub", idx };
    refreshAll(false, true);
    switchTab("edit");
    $("sText").focus();
    $("sText").select();
  }

  function moveClip(from, to) {
    const arr = state.cfg.clips;
    if (to < 0 || to >= arr.length || from === to) return;
    const [item] = arr.splice(from, 1);
    arr.splice(to, 0, item);
    state.sel = { type: "clip", idx: to };
    refreshAll(true, true);
  }

  function splitAtPlayhead() {
    const seg = segAt(state.t);
    if (!seg) return;
    if (state.cfg.clips.length >= MAX_CLIPS) return toast(`최대 ${MAX_CLIPS}컷까지 분할할 수 있어요.`);
    const rel = state.t - seg.t0;
    if (rel < 0.35 || seg.dur - rel < 0.35) {
      return toast("클립 경계에서 0.4초 이상 안쪽에서 분할해 주세요.");
    }
    const c = seg.clip;
    if (c.kind === "card") {
      const d1 = round1(rel);
      const d2 = round1(c.dur - d1);
      c.dur = d1;
      state.cfg.clips.splice(seg.idx + 1, 0, { ...c, dur: d2 });
    } else {
      const mid = round1(c.start + rel * (c.rate || 1));
      if (mid - c.start < 0.3 || c.end - mid < 0.3) return toast("조금 더 긴 구간에서 분할해 주세요.");
      const right = { ...c, start: mid };
      c.end = mid;
      state.cfg.clips.splice(seg.idx + 1, 0, right);
    }
    state.sel = { type: "clip", idx: seg.idx + 1 };
    refreshAll(false, true);
    toast("클립을 분할했어요.");
  }

  function duplicateSelected() {
    const sel = state.sel;
    if (!sel) return;
    if (sel.type === "clip") {
      if (state.cfg.clips.length >= MAX_CLIPS) return toast(`최대 ${MAX_CLIPS}컷까지 추가할 수 있어요.`);
      const orig = state.cfg.clips[sel.idx];
      const d = orig.kind === "card" ? orig.dur : (orig.end - orig.start) / (orig.rate || 1);
      if (state.total + d > MAX_TOTAL_SEC) return toast("최대 길이(10분)를 초과해요.");
      state.cfg.clips.splice(sel.idx + 1, 0, { ...orig });
      state.sel = { type: "clip", idx: sel.idx + 1 };
      refreshAll(false, true);
    } else if (sel.type === "sub") {
      if (state.cfg.subs.length >= MAX_SUBS) return;
      const sc = state.cfg.subs[sel.idx];
      const len = sc.t1 - sc.t0;
      const t0 = round1(clamp(sc.t1 + 0.1, 0, Math.max(0, state.total - 0.2)));
      const t1 = round1(clamp(t0 + len, t0 + 0.2, state.total));
      const copy = { ...sc, t0, t1 };
      state.cfg.subs.push(copy);
      state.cfg.subs.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
      state.sel = { type: "sub", idx: state.cfg.subs.indexOf(copy) };
      refreshAll(false, true);
    }
  }

  function deleteSelected() {
    const sel = state.sel;
    if (!sel) return;
    if (sel.type === "clip") {
      state.cfg.clips.splice(sel.idx, 1);
      state.sel = state.cfg.clips.length ? { type: "clip", idx: Math.min(sel.idx, state.cfg.clips.length - 1) } : null;
      refreshAll(true, true);
    } else if (sel.type === "sub") {
      state.cfg.subs.splice(sel.idx, 1);
      state.sel = null;
      refreshAll(false, true);
    }
  }

  // ── Modals ──
  function openModal(id) { $(id).hidden = false; }
  function closeModal(id) {
    $(id).hidden = true;
    if (id === "trimModal") stopTrimmer();
  }

  // ── Trimmer Modal ──
  function updateTrimDur() {
    const tIn = parseTimeInput($("trIn").value, 0);
    const tOut = parseTimeInput($("trOut").value, tIn + 5);
    const d = Math.max(0, round1(tOut - tIn));
    $("trDur").textContent = `${d.toFixed(1)}s`;
  }

  function openTrimmer(target) {
    pausePlayback();
    state.trimTarget = target;
    state.trimLooping = false;
    $("trimName").textContent = target.title || target.vid;
    $("trIn").value = fmtTc(target.start ?? 0);
    $("trOut").value = fmtTc(target.end ?? (target.start ?? 0) + 5);
    $("trCur").textContent = fmtTc(target.start ?? 0);
    updateTrimDur();
    openModal("trimModal");

    const initOrLoad = () => {
      if (!state.trimPlayer) {
        state.trimPlayer = new YT.Player("ytTrimSlot", {
          width: "100%",
          height: "100%",
          videoId: target.vid,
          playerVars: { autoplay: 1, controls: 1, fs: 0, modestbranding: 1, playsinline: 1, rel: 0, start: Math.floor(target.start || 0), origin: location.origin },
          events: {
            onReady: () => {
              state.trimReady = true;
              try {
                state.trimPlayer.seekTo(target.start || 0, true);
                state.trimPlayer.playVideo();
              } catch (_) {}
            },
            onError: () => toast("이 영상은 외부 재생이 차단되어 있어요."),
          },
        });
      } else if (state.trimReady) {
        try {
          state.trimPlayer.loadVideoById({ videoId: target.vid, startSeconds: target.start || 0 });
        } catch (_) {}
      }
      clearInterval(state.trimTimer);
      state.trimTimer = setInterval(() => {
        if (!state.trimReady || $("trimModal").hidden) return;
        try {
          const cur = state.trimPlayer.getCurrentTime() || 0;
          $("trCur").textContent = fmtTc(cur);
          if (state.trimLooping) {
            const tIn = parseTimeInput($("trIn").value, 0);
            const tOut = parseTimeInput($("trOut").value, tIn + 5);
            if (cur >= tOut) state.trimPlayer.seekTo(tIn, true);
          }
        } catch (_) {}
      }, 90);
    };
    if (window.YT && window.YT.Player) initOrLoad();
    else toast("유튜브 플레이어를 불러오는 중이에요…");
  }

  function stopTrimmer() {
    state.trimLooping = false;
    clearInterval(state.trimTimer);
    if (state.trimReady && state.trimPlayer) {
      try { state.trimPlayer.pauseVideo(); } catch (_) {}
    }
  }

  function applyTrimmer() {
    const tgt = state.trimTarget;
    if (!tgt) return;
    const tIn = round1(parseTimeInput($("trIn").value, 0));
    const tOut = round1(parseTimeInput($("trOut").value, tIn + 5));
    if (tOut - tIn < 0.3) return toast("끝 시점은 시작 시점보다 최소 0.3초 뒤여야 해요.");
    if (tgt.mode === "new") {
      closeModal("trimModal");
      addYoutubeClip(tgt.vid, tgt.title, tIn, tOut);
      $("urlIn").value = "";
    } else {
      const c = state.cfg.clips[tgt.idx];
      if (c && c.kind === "youtube") {
        c.start = tIn;
        c.end = tOut;
        const otherDur = state.segs.reduce((a, s) => a + (s.idx === tgt.idx ? 0 : s.dur), 0);
        const maxSpan = Math.max(0.3, (MAX_TOTAL_SEC - otherDur) * (c.rate || 1));
        if (c.end - c.start > maxSpan) {
          c.end = round1(c.start + maxSpan);
          toast("총 길이 10분 제한에 맞춰 OUT 시점을 조정했어요.");
        }
        state.sel = { type: "clip", idx: tgt.idx };
        closeModal("trimModal");
        refreshAll(true, true);
        seekTo(state.segs[tgt.idx].t0, true);
      }
    }
  }

  // ── YouTube Search (/api/watch/ytsearch) ──
  async function runYtSearch(q) {
    const query = String(q || "").trim();
    if (!query) return;
    const box = $("ytResults");
    box.textContent = "";
    const loading = document.createElement("p");
    loading.className = "hint";
    loading.textContent = "검색 중…";
    box.appendChild(loading);
    $("btnYtSearch").disabled = true;
    try {
      const r = await fetch(`/api/watch/ytsearch?q=${encodeURIComponent(query)}`, { credentials: "same-origin" });
      const data = await r.json();
      box.textContent = "";
      const items = data && data.ok && Array.isArray(data.items) ? data.items : [];
      if (!items.length) {
        const p = document.createElement("p");
        p.className = "hint";
        p.textContent = "검색 결과가 없습니다. 다른 검색어나 유튜브 링크를 직접 붙여 넣어 보세요.";
        box.appendChild(p);
        return;
      }
      const frag = document.createDocumentFragment();
      for (const it of items) {
        const vid = parseYtId(it.id);
        if (!vid) continue;
        const row = document.createElement("div");
        row.className = "yt-item";
        const img = document.createElement("img");
        img.src = `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`;
        img.alt = "";
        img.loading = "lazy";
        const info = document.createElement("div");
        info.className = "yt-info";
        const b = document.createElement("b");
        b.textContent = it.title || vid;
        const sp = document.createElement("span");
        sp.textContent = [it.channel, it.duration].filter(Boolean).join(" · ");
        info.append(b, sp);
        const acts = document.createElement("div");
        acts.className = "yt-acts";
        const bAdd = document.createElement("button");
        bAdd.type = "button";
        bAdd.className = "btn btn-xs btn-accent";
        bAdd.textContent = "구간+";
        bAdd.title = "원본에서 IN/OUT 고른 뒤 추가";
        bAdd.addEventListener("click", () => openTrimmer({ mode: "new", vid, title: it.title || vid, start: 10, end: 15 }));
        const bBgm = document.createElement("button");
        bBgm.type = "button";
        bBgm.className = "btn btn-xs";
        bBgm.textContent = "BGM";
        bBgm.title = "배경음악으로 지정";
        bBgm.addEventListener("click", () => {
          state.cfg.bgm = { ...state.cfg.bgm, kind: "youtube", vid, title: String(it.title || vid).slice(0, 90) };
          refreshAll(false, true);
          switchTab("bgm");
          toast("배경음악으로 지정했어요.");
        });
        acts.append(bAdd, bBgm);
        row.append(img, info, acts);
        frag.appendChild(row);
      }
      box.appendChild(frag);
    } catch (_) {
      box.textContent = "";
      const p = document.createElement("p");
      p.className = "hint warn";
      p.textContent = "검색 요청에 실패했어요. 잠시 후 다시 시도하거나 링크를 직접 넣어 주세요.";
      box.appendChild(p);
    } finally {
      $("btnYtSearch").disabled = false;
    }
  }

  // ── Server Persistence & Sharing ──
  async function loadGallery() {
    const grid = $("galGrid");
    grid.textContent = "";
    const msg = document.createElement("p");
    msg.className = "hint";
    msg.textContent = "목록을 불러오는 중…";
    grid.appendChild(msg);
    try {
      const r = await fetch(`/api/watch/cuts?tab=${encodeURIComponent(state.galTab)}&sort=${encodeURIComponent(state.galSort)}`, { credentials: "same-origin" });
      const d = await r.json();
      state.loggedIn = !!d.logged_in;
      grid.textContent = "";
      if (state.galTab === "mine" && !d.logged_in) {
        const p = document.createElement("p");
        p.className = "hint";
        p.textContent = "내 편집본을 보려면 로그인해 주세요.";
        grid.appendChild(p);
        return;
      }
      const items = Array.isArray(d.items) ? d.items : [];
      if (!items.length) {
        const p = document.createElement("p");
        p.className = "hint";
        p.textContent = state.galTab === "mine" ? "아직 저장한 편집본이 없어요." : "아직 공개된 작품이 없어요. 첫 번째 편집본을 남겨 보세요.";
        grid.appendChild(p);
        return;
      }
      const frag = document.createDocumentFragment();
      for (const it of items) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "gal-card";
        const th = document.createElement("div");
        th.className = "gal-th";
        if (it.thumb_vid && YT_ID_RE.test(it.thumb_vid)) {
          th.style.backgroundImage = `url("https://i.ytimg.com/vi/${it.thumb_vid}/mqdefault.jpg")`;
        } else {
          th.textContent = "TEXT / SILENCE";
        }
        if (!it.is_public) {
          const pv = document.createElement("span");
          pv.className = "gal-priv";
          pv.textContent = "링크 공개";
          th.appendChild(pv);
        }
        const du = document.createElement("span");
        du.className = "gal-dur";
        du.textContent = fmtTc(it.total_sec, false);
        th.appendChild(du);
        const meta = document.createElement("div");
        meta.className = "gal-meta";
        const b = document.createElement("b");
        b.textContent = it.title;
        const sp = document.createElement("span");
        sp.textContent = `${it.author} · ${it.clip_count}컷 · ♥ ${it.like_count} · 조회 ${it.view_count}`;
        meta.append(b, sp);
        card.append(th, meta);
        card.addEventListener("click", () => {
          closeModal("galleryModal");
          loadProjectByCode(it.code, true, "view");
        });
        frag.appendChild(card);
      }
      grid.appendChild(frag);
    } catch (_) {
      grid.textContent = "";
      const p = document.createElement("p");
      p.className = "hint warn";
      p.textContent = "작품 목록을 불러오지 못했어요.";
      grid.appendChild(p);
    }
  }

  async function loadProjectByCode(code, pushUrl = false, targetMode = "view") {
    pausePlayback();
    try {
      const r = await fetch(`/api/watch/cuts/${encodeURIComponent(code)}`, { credentials: "same-origin" });
      const d = await r.json();
      if (!r.ok || !d.ok || !d.item) {
        toast((d && d.error) || "편집본을 찾을 수 없어요.");
        return false;
      }
      const it = d.item;
      state.loggedIn = !!d.logged_in;
      state.code = it.code;
      state.parentCode = it.parent_code || null;
      state.author = it.author || "";
      state.isOwner = !!it.is_owner;
      state.isPublic = !!it.is_public;
      state.viewCount = it.view_count || 0;
      state.likeCount = it.like_count || 0;
      state.liked = !!it.liked;
      state.title = it.title || "무제 편집본";
      state.desc = it.description || "";
      state.cfg = sanitizeConfig(it.config);
      state.sel = state.cfg.clips.length ? { type: "clip", idx: 0 } : null;
      state.t = 0;
      state.activeSegIdx = -1;
      setClean();
      if (pushUrl) history.pushState({ code: it.code }, "", `/cut/${it.code}`);
      refreshAll(true, false);
      setMode(targetMode);
      fitTimeline();
      return true;
    } catch (_) {
      toast("편집본을 불러오는 중 오류가 났어요.");
      return false;
    }
  }

  function openSaveModal() {
    $("svTitle").value = state.title || "";
    $("svDesc").value = state.desc || "";
    $("svPublic").checked = state.isPublic;
    $("svErr").textContent = "";
    $("svLocalWarn").hidden = state.cfg.bgm.kind !== "local";
    $("svUpdate").hidden = !(state.code && state.isOwner);
    $("saveLoginNote").hidden = state.loggedIn;
    const lnk = $("saveLoginLink");
    if (lnk) lnk.href = "/login?next=" + encodeURIComponent(state.code ? `/cut/${state.code}` : "/cut");
    openModal("saveModal");
  }

  async function saveToServer(asNew) {
    const title = $("svTitle").value.trim();
    const desc = $("svDesc").value.trim();
    const isPublic = $("svPublic").checked;
    if (title.length < 2) { $("svErr").textContent = "제목을 2자 이상 입력해 주세요."; return; }
    if (!state.cfg.clips.length) { $("svErr").textContent = "최소 1개 이상의 클립이나 카드를 추가해 주세요."; return; }
    const cleanBgm = state.cfg.bgm.kind === "local" ? defaultConfig().bgm : state.cfg.bgm;
    const payload = {
      title,
      description: desc,
      is_public: isPublic,
      parent_code: asNew ? (state.code || state.parentCode) : state.parentCode,
      config: { ...state.cfg, bgm: cleanBgm },
    };
    const url = !asNew && state.code && state.isOwner ? `/api/watch/cuts/${encodeURIComponent(state.code)}` : "/api/watch/cuts";
    const method = !asNew && state.code && state.isOwner ? "PUT" : "POST";
    $("svSaveNew").disabled = true;
    $("svUpdate").disabled = true;
    $("svErr").textContent = "";
    try {
      const r = await fetch(url, {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (r.status === 401) {
        state.loggedIn = false;
        $("saveLoginNote").hidden = false;
        $("svErr").textContent = d.error || "로그인이 필요합니다.";
        return;
      }
      if (!r.ok || !d.ok) {
        $("svErr").textContent = (d && d.error) || "저장에 실패했어요.";
        return;
      }
      state.loggedIn = true;
      state.code = d.code;
      state.author = d.author || state.author;
      state.isOwner = true;
      state.title = d.title;
      state.desc = desc;
      state.isPublic = isPublic;
      if (asNew) { state.viewCount = 0; state.likeCount = 0; state.liked = false; }
      history.replaceState({ code: d.code }, "", `/cut/${d.code}`);
      setClean();
      renderMeta();
      closeModal("saveModal");
      await copyText(`${location.origin}/cut/${d.code}`);
      toast("저장하고 공유 링크를 복사했어요.");
    } catch (_) {
      $("svErr").textContent = "서버 통신 중 오류가 났어요.";
    } finally {
      $("svSaveNew").disabled = false;
      $("svUpdate").disabled = false;
    }
  }

  async function copyText(str) {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = str;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (__) {}
      ta.remove();
      return true;
    }
  }

  async function copyHashLink() {
    if (!state.cfg.clips.length) return toast("먼저 클립이나 카드를 추가해 주세요.");
    const tok = encodeHashEdl(state.title, state.desc, state.cfg);
    if (tok.length > 6000) return toast("컷이 많아 임시 URL이 길어졌어요. 서버 저장이나 JSON 내보내기를 이용해 주세요.");
    await copyText(`${location.origin}/cut#d=${tok}`);
    toast("임시 공유 링크를 복사했어요.");
  }

  function forkCurrent() {
    const src = state.code;
    state.parentCode = src;
    state.code = null;
    state.isOwner = false;
    state.author = "";
    state.viewCount = 0;
    state.likeCount = 0;
    state.liked = false;
    state.title = state.title.endsWith("(리컷)") ? state.title : `${state.title} (리컷)`.slice(0, 60);
    history.pushState({}, "", "/cut");
    markDirty(true);
    setMode("edit");
    toast("복제했어요. 원하는 컷만 바꿔 새 링크로 저장해 보세요.");
  }

  function resetNewProject() {
    if (state.dirty && state.cfg.clips.length && !confirm("저장하지 않은 변경 사항이 있어요. 새 프로젝트를 시작할까요?")) return;
    pausePlayback();
    state.code = null;
    state.parentCode = null;
    state.author = "";
    state.isOwner = false;
    state.isPublic = true;
    state.viewCount = 0;
    state.likeCount = 0;
    state.liked = false;
    state.title = "무제 편집본";
    state.desc = "";
    state.cfg = defaultConfig();
    state.sel = null;
    state.t = 0;
    state.activeSegIdx = -1;
    state.erroredVids.clear();
    localStorage.removeItem(DRAFT_KEY);
    history.pushState({}, "", "/cut");
    setClean();
    refreshAll(true, false);
    setMode("edit");
    switchTab("source");
  }

  // ── Event Binding ──
  function bindEvents() {
    new ResizeObserver(() => fitViewport()).observe(document.querySelector(".stage-center"));
    document.addEventListener("fullscreenchange", () => setTimeout(fitViewport, 60));

    $("projTitle").addEventListener("input", (e) => {
      state.title = e.target.value;
      document.title = `${state.title || "무제"} · CUT ROOM · FILM ARCHIVE`;
      markDirty(true);
    });
    $("projDesc").addEventListener("input", (e) => { state.desc = e.target.value; markDirty(true); });
    $("projPublic").addEventListener("change", (e) => { state.isPublic = e.target.checked; markDirty(true); });

    $("btnModeEdit").addEventListener("click", () => setMode("edit"));
    $("btnModeView").addEventListener("click", () => setMode("view"));
    $("vmEdit").addEventListener("click", () => setMode("edit"));
    $("vmFork").addEventListener("click", forkCurrent);
    $("vmParent").addEventListener("click", (e) => {
      if (!state.parentCode) return;
      e.preventDefault();
      loadProjectByCode(state.parentCode, true, "view");
    });
    $("vmLike").addEventListener("click", async () => {
      if (!state.code) return;
      try {
        const r = await fetch(`/api/watch/cuts/${encodeURIComponent(state.code)}/like`, { method: state.liked ? "DELETE" : "POST", credentials: "same-origin" });
        const d = await r.json();
        if (r.status === 401) return toast("좋아요를 누르려면 로그인이 필요해요.");
        if (d && d.ok) { state.liked = !!d.liked; state.likeCount = d.like_count; renderMeta(); }
      } catch (_) {}
    });

    $("btnGallery").addEventListener("click", () => { openModal("galleryModal"); loadGallery(); });
    $("eBrowse").addEventListener("click", () => { openModal("galleryModal"); loadGallery(); });
    $("gTabPub").addEventListener("click", () => { state.galTab = "public"; $("gTabPub").classList.add("is-on"); $("gTabMine").classList.remove("is-on"); loadGallery(); });
    $("gTabMine").addEventListener("click", () => { state.galTab = "mine"; $("gTabMine").classList.add("is-on"); $("gTabPub").classList.remove("is-on"); loadGallery(); });
    $("gSort").addEventListener("change", (e) => { state.galSort = e.target.value; loadGallery(); });

    $("btnSave").addEventListener("click", openSaveModal);
    $("svSaveNew").addEventListener("click", () => saveToServer(true));
    $("svUpdate").addEventListener("click", () => saveToServer(false));
    $("svCopyHash").addEventListener("click", copyHashLink);
    $("btnShare").addEventListener("click", async () => {
      if (state.code && !state.dirty) {
        await copyText(`${location.origin}/cut/${state.code}`);
        toast("공유 링크를 복사했어요.");
      } else if (state.code && state.dirty) {
        openSaveModal();
      } else {
        copyHashLink();
      }
    });

    $("btnDeleteProj").addEventListener("click", async () => {
      if (!state.code || !state.isOwner) return;
      if (!confirm("저장된 편집본을 영구 삭제할까요?")) return;
      try {
        const r = await fetch(`/api/watch/cuts/${encodeURIComponent(state.code)}`, { method: "DELETE", credentials: "same-origin" });
        const d = await r.json();
        if (d && d.ok) {
          state.dirty = false;
          resetNewProject();
          toast("편집본을 삭제했어요.");
        }
      } catch (_) { toast("삭제 중 오류가 났어요."); }
    });

    // More menu
    $("btnMore").addEventListener("click", (e) => {
      e.stopPropagation();
      const open = $("moreMenu").hidden;
      $("moreMenu").hidden = !open;
      $("btnMore").setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("click", () => {
      $("moreMenu").hidden = true;
      $("btnMore").setAttribute("aria-expanded", "false");
    });
    $("mNew").addEventListener("click", resetNewProject);
    $("mFork").addEventListener("click", forkCurrent);
    $("mHelp").addEventListener("click", () => openModal("helpModal"));
    $("mExport").addEventListener("click", () => {
      const cleanBgm = state.cfg.bgm.kind === "local" ? defaultConfig().bgm : state.cfg.bgm;
      const blob = new Blob([JSON.stringify({ title: state.title, description: state.desc, config: { ...state.cfg, bgm: cleanBgm } }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      const safe = (state.title || "cut").replace(/[\\/:*?"<>|]/g, "_").slice(0, 40);
      a.download = `${safe}.facut.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    });
    $("mImport").addEventListener("click", () => $("importFile").click());
    $("importFile").addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      try {
        const obj = JSON.parse(await f.text());
        state.code = null; state.isOwner = false;
        state.title = String(obj.title || f.name.replace(/\.facut\.json$|\.json$/i, "")).slice(0, 60);
        state.desc = String(obj.description || "").slice(0, 200);
        state.cfg = sanitizeConfig(obj.config || obj);
        state.sel = state.cfg.clips.length ? { type: "clip", idx: 0 } : null;
        state.t = 0; state.activeSegIdx = -1;
        state.erroredVids.clear();
        history.pushState({}, "", "/cut");
        refreshAll(true, true);
        toast("프로젝트 파일을 불러왔어요.");
      } catch (_) { toast("올바른 JSON 프로젝트 파일이 아니에요."); }
    });

    // Empty slate CTAs
    $("eAddClip").addEventListener("click", () => { switchTab("source"); $("urlIn").focus(); });
    $("eAddCard").addEventListener("click", () => addCardClip("무제", "PART I", 2.5, "#000000"));
    $("brandLink").addEventListener("click", (e) => { e.preventDefault(); resetNewProject(); });

    // Transport
    $("btnPlay").addEventListener("click", togglePlayback);
    $("stageClick").addEventListener("click", () => { if (state.segs.length) togglePlayback(); });
    $("btnPrev").addEventListener("click", () => {
      const cur = segAt(state.t);
      if (!cur) return;
      if (state.t - cur.t0 > 0.6) seekTo(cur.t0, true);
      else seekTo(cur.idx > 0 ? state.segs[cur.idx - 1].t0 : 0, true);
    });
    $("btnNext").addEventListener("click", () => {
      const cur = segAt(state.t);
      if (!cur) return;
      if (cur.idx + 1 < state.segs.length) seekTo(state.segs[cur.idx + 1].t0, true);
      else seekTo(state.total, true);
    });
    $("miniScrub").addEventListener("input", (e) => {
      state.scrubbing = true;
      seekTo(parseFloat(e.target.value) || 0, false);
    });
    $("miniScrub").addEventListener("change", (e) => {
      state.scrubbing = false;
      seekTo(parseFloat(e.target.value) || 0, true);
    });
    $("btnLoop").addEventListener("click", () => {
      state.loop = !state.loop;
      $("btnLoop").classList.toggle("is-on", state.loop);
    });
    $("btnYtInteract").addEventListener("click", () => {
      const on = document.body.classList.toggle("yt-unlocked");
      $("btnYtInteract").classList.toggle("is-on", on);
      if (on) toast("유튜브 플레이어 직접 클릭을 켰어요. 다시 누르면 잠깁니다.");
    });
    $("btnFs").addEventListener("click", () => {
      const sh = $("stageShell");
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else sh.requestFullscreen?.().catch(() => {});
    });

    // Inspector Tabs
    document.querySelectorAll(".ins-tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

    // Source Tab (auto-fill start/end if URL includes ?t= or ?start=)
    $("urlIn").addEventListener("change", () => {
      const ts = parseYtTimestampParam($("urlIn").value);
      if (ts !== null) {
        $("urlStart").value = fmtTc(ts, false);
        $("urlEnd").value = fmtTc(ts + 5, false);
      }
    });
    $("btnAddUrl").addEventListener("click", () => {
      const vid = parseYtId($("urlIn").value);
      if (!vid) return toast("유튜브 주소나 11자리 영상 ID를 확인해 주세요.");
      const ts = parseYtTimestampParam($("urlIn").value);
      const st = ts !== null && $("urlStart").value.trim() === "0:10" && $("urlEnd").value.trim() === "0:15"
        ? ts : parseTimeInput($("urlStart").value, 0);
      const en = ts !== null && $("urlStart").value.trim() === "0:10" && $("urlEnd").value.trim() === "0:15"
        ? ts + 5 : parseTimeInput($("urlEnd").value, st + 5);
      addYoutubeClip(vid, `YouTube (${vid})`, st, en > st + 0.3 ? en : st + 5);
      $("urlIn").value = "";
    });
    $("btnUrlTrim").addEventListener("click", () => {
      const vid = parseYtId($("urlIn").value);
      if (!vid) return toast("먼저 유튜브 주소를 입력해 주세요.");
      const ts = parseYtTimestampParam($("urlIn").value);
      const st = ts !== null ? ts : parseTimeInput($("urlStart").value, 0);
      const en = ts !== null ? ts + 5 : parseTimeInput($("urlEnd").value, st + 5);
      openTrimmer({ mode: "new", vid, title: `YouTube (${vid})`, start: st, end: en > st + 0.3 ? en : st + 5 });
    });
    $("ytSearchForm").addEventListener("submit", (e) => { e.preventDefault(); runYtSearch($("ytQ").value); });
    $("qAddBlack").addEventListener("click", () => addCardClip("", "", 1.5, "#000000"));
    $("qAddTitle").addEventListener("click", () => addCardClip("장면 1", "CUT ROOM", 2.5, "#000000"));
    $("qAddSub").addEventListener("click", () => addSubtitleAtPlayhead());
    $("qTplEssay").addEventListener("click", () => {
      if (state.cfg.clips.length && !confirm("현재 클립 뒤에 타이틀과 엔딩 카드를 추가할까요?")) return;
      state.cfg.aspect = "4:3";
      state.cfg.tone = "bw_hi";
      state.cfg.fadeEdges = true;
      state.cfg.clips.push(
        { kind: "card", dur: 2.5, bg: "#000000", sub: "ESSAY", text: "제목을 입력하세요", trans: "fade" },
        { kind: "card", dur: 1.2, bg: "#000000", sub: "", text: "", trans: "cut" },
        { kind: "card", dur: 2.5, bg: "#000000", sub: "", text: "끝.", trans: "fade" },
      );
      state.sel = { type: "clip", idx: state.cfg.clips.length - 3 };
      refreshAll(true, true);
      toast("뼈대 카드를 넣었어요. 사이에 유튜브 클립을 드래그해 끼워 보세요.");
    });

    // YouTube Clip Inspector
    const curClip = () => (state.sel && state.sel.type === "clip" ? state.cfg.clips[state.sel.idx] : null);
    $("cTitle").addEventListener("input", (e) => { const c = curClip(); if (c) { c.title = e.target.value; renderTimeline(); markDirty(true); } });
    $("cOpenTrim").addEventListener("click", () => {
      const c = curClip();
      if (c && c.kind === "youtube") openTrimmer({ mode: "edit", idx: state.sel.idx, vid: c.vid, title: c.title, start: c.start, end: c.end });
    });
    const commitClipTimes = (st, en) => {
      const c = curClip();
      if (!c || c.kind !== "youtube") return;
      const other = state.segs.reduce((a, s) => a + (s.idx === state.sel.idx ? 0 : s.dur), 0);
      const maxSpan = Math.max(0.3, (MAX_TOTAL_SEC - other) * (c.rate || 1));
      c.start = round1(clamp(st, 0, 43200));
      c.end = round1(clamp(en, c.start + 0.3, c.start + maxSpan));
      refreshAll(true, true);
    };
    $("cStart").addEventListener("change", () => { const c = curClip(); if (c) commitClipTimes(parseTimeInput($("cStart").value, c.start), c.end); });
    $("cEnd").addEventListener("change", () => { const c = curClip(); if (c) commitClipTimes(c.start, parseTimeInput($("cEnd").value, c.end)); });
    document.querySelectorAll("[data-nudge]").forEach((b) => {
      b.addEventListener("click", () => {
        const c = curClip();
        if (!c || c.kind !== "youtube") return;
        const [field, delta] = b.dataset.nudge.split(":");
        const d = parseFloat(delta);
        if (field === "start") commitClipTimes(c.start + d, Math.max(c.end, c.start + d + 0.3));
        else commitClipTimes(c.start, c.end + d);
      });
    });
    $("cVol").addEventListener("input", (e) => {
      const c = curClip(); if (!c) return;
      c.vol = parseInt(e.target.value, 10) || 0;
      if (c.vol > 0) c.mute = false;
      $("cVolVal").textContent = `${c.vol}%`;
      $("cMute").classList.toggle("is-on", !!c.mute);
      if (state.activeSegIdx === state.sel.idx) applySlotAudio(slots[state.activeSlotIdx], c);
      renderTimeline(); markDirty(true);
    });
    $("cMute").addEventListener("click", () => {
      const c = curClip(); if (!c) return;
      c.mute = !c.mute;
      if (state.activeSegIdx === state.sel.idx) applySlotAudio(slots[state.activeSlotIdx], c);
      renderInspector(); renderTimeline(); markDirty(true);
    });
    document.querySelectorAll("#cRateRow button").forEach((b) => {
      b.addEventListener("click", () => {
        const c = curClip(); if (!c || c.kind !== "youtube") return;
        c.rate = snapRate(b.dataset.rate);
        commitClipTimes(c.start, c.end);
      });
    });
    $("cZoom").addEventListener("input", (e) => {
      const c = curClip(); if (!c) return;
      c.zoom = round2(clamp(parseFloat(e.target.value) || 1, 1.0, MAX_ZOOM));
      $("cZoomVal").textContent = `${c.zoom.toFixed(2)}×`;
      if (state.activeSegIdx === state.sel.idx) slots[state.activeSlotIdx].layer.style.transform = `scale(${c.zoom})`;
      renderTimeline(); markDirty(true);
    });
    document.querySelectorAll("#cTransRow button").forEach((b) => {
      b.addEventListener("click", () => { const c = curClip(); if (c) { c.trans = b.dataset.trans; renderInspector(); renderTimeline(); syncVisualAtTime(state.t, false); markDirty(true); } });
    });
    $("cNote").addEventListener("input", (e) => { const c = curClip(); if (c) { c.note = e.target.value; markDirty(true); } });
    $("cMoveL").addEventListener("click", () => { if (state.sel?.type === "clip") moveClip(state.sel.idx, state.sel.idx - 1); });
    $("cMoveR").addEventListener("click", () => { if (state.sel?.type === "clip") moveClip(state.sel.idx, state.sel.idx + 1); });
    $("cSplit").addEventListener("click", splitAtPlayhead);
    $("cDup").addEventListener("click", duplicateSelected);
    $("cDel").addEventListener("click", deleteSelected);

    // Card Inspector
    const setCardDur = (v) => {
      const c = curClip(); if (!c || c.kind !== "card") return;
      const other = state.segs.reduce((a, s) => a + (s.idx === state.sel.idx ? 0 : s.dur), 0);
      c.dur = round1(clamp(parseFloat(v) || 1.5, 0.4, Math.min(60, Math.max(0.4, MAX_TOTAL_SEC - other))));
      refreshAll(false, true);
    };
    $("kDur").addEventListener("change", (e) => setCardDur(e.target.value));
    document.querySelectorAll("[data-kdur]").forEach((b) => b.addEventListener("click", () => setCardDur(b.dataset.kdur)));
    document.querySelectorAll("#kBgRow button").forEach((b) => {
      b.addEventListener("click", () => { const c = curClip(); if (c) { c.bg = b.dataset.bg; refreshAll(false, true); } });
    });
    $("kSub").addEventListener("input", (e) => { const c = curClip(); if (c) { c.sub = e.target.value; syncVisualAtTime(state.t, false); markDirty(true); } });
    $("kText").addEventListener("input", (e) => { const c = curClip(); if (c) { c.text = e.target.value; renderTimeline(); syncVisualAtTime(state.t, false); markDirty(true); } });
    document.querySelectorAll("#kTransRow button").forEach((b) => {
      b.addEventListener("click", () => { const c = curClip(); if (c) { c.trans = b.dataset.trans; renderInspector(); renderTimeline(); syncVisualAtTime(state.t, false); markDirty(true); } });
    });
    $("kMoveL").addEventListener("click", () => { if (state.sel?.type === "clip") moveClip(state.sel.idx, state.sel.idx - 1); });
    $("kMoveR").addEventListener("click", () => { if (state.sel?.type === "clip") moveClip(state.sel.idx, state.sel.idx + 1); });
    $("kDup").addEventListener("click", duplicateSelected);
    $("kDel").addEventListener("click", deleteSelected);

    // Subtitle Inspector
    const curSub = () => (state.sel && state.sel.type === "sub" ? state.cfg.subs[state.sel.idx] : null);
    const updateSubRange = (t0, t1) => {
      const sc = curSub(); if (!sc) return;
      sc.t0 = round1(clamp(t0, 0, Math.max(0, state.total - 0.2)));
      sc.t1 = round1(clamp(t1, sc.t0 + 0.2, Math.max(sc.t0 + 0.2, state.total)));
      state.cfg.subs.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
      state.sel = { type: "sub", idx: state.cfg.subs.indexOf(sc) };
      renderInspector(); renderTimeline(); syncVisualAtTime(state.t, false); markDirty(true);
    };
    $("sT0").addEventListener("change", () => { const sc = curSub(); if (sc) updateSubRange(parseTimeInput($("sT0").value, sc.t0), sc.t1); });
    $("sT1").addEventListener("change", () => { const sc = curSub(); if (sc) updateSubRange(sc.t0, parseTimeInput($("sT1").value, sc.t1)); });
    $("sSnap0").addEventListener("click", () => { const sc = curSub(); if (sc) updateSubRange(state.t, Math.max(sc.t1, state.t + 0.5)); });
    $("sSnap1").addEventListener("click", () => { const sc = curSub(); if (sc) updateSubRange(sc.t0, Math.max(sc.t0 + 0.3, state.t)); });
    $("sText").addEventListener("input", (e) => { const sc = curSub(); if (sc) { sc.text = e.target.value; renderTimeline(); syncVisualAtTime(state.t, false); markDirty(true); } });
    document.querySelectorAll("#sPosRow button").forEach((b) => {
      b.addEventListener("click", () => { const sc = curSub(); if (sc) { sc.pos = b.dataset.pos; renderInspector(); syncVisualAtTime(state.t, false); markDirty(true); } });
    });
    document.querySelectorAll("#sStyleRow button").forEach((b) => {
      b.addEventListener("click", () => { const sc = curSub(); if (sc) { sc.style = b.dataset.style; renderInspector(); syncVisualAtTime(state.t, false); markDirty(true); } });
    });
    $("sDup").addEventListener("click", duplicateSelected);
    $("sDel").addEventListener("click", deleteSelected);

    // BGM Panel
    document.querySelectorAll("#bgmKindRow button").forEach((b) => {
      b.addEventListener("click", () => {
        state.cfg.bgm.kind = b.dataset.kind;
        if (b.dataset.kind !== "local" && !localAudio.paused) localAudio.pause();
        renderBgmPanel(); renderTimeline(); syncBgm(true); markDirty(true);
      });
    });
    $("btnSetBgm").addEventListener("click", () => {
      const raw = $("bgmUrl").value;
      const vid = parseYtId(raw);
      if (!vid) return toast("유튜브 주소나 11자리 영상 ID를 확인해 주세요.");
      const ts = parseYtTimestampParam(raw);
      state.cfg.bgm.kind = "youtube";
      state.cfg.bgm.vid = vid;
      state.cfg.bgm.title = `BGM (${vid})`;
      if (ts !== null) state.cfg.bgm.start = round1(ts);
      renderBgmPanel(); renderTimeline(); syncBgm(true); markDirty(true);
      toast("배경음악을 적용했어요.");
    });
    $("bgmFile").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      if (state.localAudioUrl) URL.revokeObjectURL(state.localAudioUrl);
      state.localAudioUrl = URL.createObjectURL(f);
      state.localAudioName = f.name.slice(0, 80);
      localAudio.src = state.localAudioUrl;
      state.cfg.bgm.kind = "local";
      state.cfg.bgm.title = state.localAudioName;
      renderBgmPanel(); renderTimeline(); syncBgm(true);
      toast("로컬 오디오를 불러왔어요. (미리보기 전용)");
    });
    $("bgmVol").addEventListener("input", (e) => {
      state.cfg.bgm.vol = parseInt(e.target.value, 10) || 0;
      $("bgmVolVal").textContent = `${state.cfg.bgm.vol}%`;
      renderTimeline(); syncBgm(false); markDirty(true);
    });
    $("bgmStart").addEventListener("change", (e) => { state.cfg.bgm.start = round1(parseTimeInput(e.target.value, 0)); renderBgmPanel(); syncBgm(true); markDirty(true); });
    $("bgmOffset").addEventListener("change", (e) => { state.cfg.bgm.offset = round1(clamp(parseTimeInput(e.target.value, 0), 0, MAX_TOTAL_SEC)); renderBgmPanel(); renderTimeline(); syncBgm(true); markDirty(true); });
    $("bgmEndAt").addEventListener("change", (e) => {
      const v = round1(clamp(parseTimeInput(e.target.value, 0), 0, MAX_TOTAL_SEC));
      state.cfg.bgm.endAt = v > state.cfg.bgm.offset ? v : 0;
      renderBgmPanel(); renderTimeline(); syncBgm(true); markDirty(true);
    });
    $("bgmSnapIn").addEventListener("click", () => { state.cfg.bgm.offset = round1(state.t); renderBgmPanel(); renderTimeline(); syncBgm(true); markDirty(true); });
    $("bgmSnapOut").addEventListener("click", () => {
      state.cfg.bgm.endAt = state.t > state.cfg.bgm.offset ? round1(state.t) : 0;
      renderBgmPanel(); renderTimeline(); syncBgm(true); markDirty(true);
    });
    $("bgmLoop").addEventListener("change", (e) => { state.cfg.bgm.loop = e.target.checked; markDirty(true); });
    $("bmMute").addEventListener("click", () => { state.bgmMuted = !state.bgmMuted; renderBgmPanel(); renderTimeline(); syncBgm(false); });
    $("btnMuteAllClips").addEventListener("click", () => {
      state.cfg.clips.forEach((c) => { if (c.kind === "youtube") c.mute = true; });
      const seg = segAt(state.t);
      if (seg && seg.clip.kind === "youtube") applySlotAudio(slots[state.activeSlotIdx], seg.clip);
      renderInspector(); renderTimeline(); markDirty(true);
      toast("모든 영상 클립을 음소거했어요.");
    });

    // Look Panel
    document.querySelectorAll("#aspectRow button").forEach((b) => {
      b.addEventListener("click", () => { state.cfg.aspect = b.dataset.aspect; applyLook(); markDirty(true); });
    });
    document.querySelectorAll("#toneRow button").forEach((b) => {
      b.addEventListener("click", () => { state.cfg.tone = b.dataset.tone; applyLook(); markDirty(true); });
    });
    $("grainRng").addEventListener("input", (e) => { state.cfg.grain = round2(parseFloat(e.target.value) || 0); applyLook(); markDirty(true); });
    $("fadeEdges").addEventListener("change", (e) => { state.cfg.fadeEdges = e.target.checked; syncVisualAtTime(state.t, false); markDirty(true); });

    // Timeline Toolbar & Scrubbing
    $("tlAddClip").addEventListener("click", () => { switchTab("source"); $("ytQ").focus(); });
    $("tlAddBlack").addEventListener("click", () => addCardClip("", "", 1.2, "#000000"));
    $("tlAddCard").addEventListener("click", () => addCardClip("장면 제목", "", 2.5, "#000000"));
    $("tlAddSub").addEventListener("click", () => addSubtitleAtPlayhead());
    $("tlSplit").addEventListener("click", splitAtPlayhead);
    $("tlFit").addEventListener("click", fitTimeline);
    $("tlZoom").addEventListener("input", (e) => { state.pxPerSec = parseInt(e.target.value, 10) || 38; renderTimeline(); });

    const clientXToTime = (clientX) => {
      const rect = $("tlRuler").getBoundingClientRect();
      return clamp((clientX - rect.left) / state.pxPerSec, 0, state.total);
    };
    let rulerDrag = false;
    $("tlRuler").addEventListener("pointerdown", (e) => {
      rulerDrag = true;
      state.scrubbing = true;
      $("tlRuler").setPointerCapture?.(e.pointerId);
      seekTo(clientXToTime(e.clientX), false);
    });
    window.addEventListener("pointermove", (e) => {
      if (rulerDrag) {
        seekTo(clientXToTime(e.clientX), false);
      } else if (state.subDrag) {
        const sd = state.subDrag;
        const sc = state.cfg.subs[sd.idx];
        if (!sc) return;
        const dt = (e.clientX - sd.startX) / state.pxPerSec;
        if (sd.kind === "move") {
          const len = sd.orig1 - sd.orig0;
          sc.t0 = round1(clamp(sd.orig0 + dt, 0, Math.max(0, state.total - len)));
          sc.t1 = round1(sc.t0 + len);
        } else if (sd.kind === "l") {
          sc.t0 = round1(clamp(sd.orig0 + dt, 0, sc.t1 - 0.2));
        } else if (sd.kind === "r") {
          sc.t1 = round1(clamp(sd.orig1 + dt, sc.t0 + 0.2, state.total));
        }
        if (sd.el) {
          sd.el.style.left = `${sc.t0 * state.pxPerSec}px`;
          sd.el.style.width = `${Math.max(10, (sc.t1 - sc.t0) * state.pxPerSec)}px`;
        }
        $("sT0").value = fmtTc(sc.t0);
        $("sT1").value = fmtTc(sc.t1);
        syncVisualAtTime(state.t, false);
      }
    });
    const finishPointerDrag = () => {
      if (rulerDrag) {
        rulerDrag = false;
        state.scrubbing = false;
        seekTo(state.t, true);
      }
      if (state.subDrag) {
        const sc = state.cfg.subs[state.subDrag.idx];
        state.subDrag = null;
        if (sc) {
          state.cfg.subs.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
          state.sel = { type: "sub", idx: state.cfg.subs.indexOf(sc) };
          renderInspector();
          renderTimeline();
          markDirty(true);
        }
      }
    };
    window.addEventListener("pointerup", finishPointerDrag);
    window.addEventListener("pointercancel", finishPointerDrag);
    $("tlVideo").addEventListener("click", (e) => { if (e.target === $("tlVideo")) selectItem(null, false); });
    $("tlSubs").addEventListener("click", (e) => { if (e.target === $("tlSubs")) seekTo(clientXToTime(e.clientX), true); });

    // Trimmer controls
    $("trPlay").addEventListener("click", () => {
      if (!state.trimReady) return;
      state.trimLooping = false;
      try {
        const st = state.trimPlayer.getPlayerState();
        if (st === YT.PlayerState.PLAYING) state.trimPlayer.pauseVideo();
        else state.trimPlayer.playVideo();
      } catch (_) {}
    });
    const nudgeTrim = (dt) => {
      if (!state.trimReady) return;
      try { state.trimPlayer.seekTo(Math.max(0, (state.trimPlayer.getCurrentTime() || 0) + dt), true); } catch (_) {}
    };
    $("trBack1").addEventListener("click", () => nudgeTrim(-1));
    $("trFwd1").addEventListener("click", () => nudgeTrim(1));
    $("trSetIn").addEventListener("click", () => {
      if (!state.trimReady) return;
      const cur = round1(state.trimPlayer.getCurrentTime() || 0);
      $("trIn").value = fmtTc(cur);
      if (parseTimeInput($("trOut").value, 0) <= cur + 0.3) $("trOut").value = fmtTc(cur + 4);
      updateTrimDur();
    });
    $("trSetOut").addEventListener("click", () => {
      if (!state.trimReady) return;
      const cur = round1(state.trimPlayer.getCurrentTime() || 0);
      $("trOut").value = fmtTc(cur);
      updateTrimDur();
    });
    $("trPreview").addEventListener("click", () => {
      if (!state.trimReady) return;
      const tIn = parseTimeInput($("trIn").value, 0);
      state.trimLooping = true;
      try { state.trimPlayer.seekTo(tIn, true); state.trimPlayer.playVideo(); } catch (_) {}
    });
    $("trIn").addEventListener("input", updateTrimDur);
    $("trOut").addEventListener("input", updateTrimDur);
    $("trApply").addEventListener("click", applyTrimmer);

    // Modal close buttons & backdrop click
    document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => closeModal(b.dataset.close)));
    document.querySelectorAll(".modal").forEach((m) => {
      m.addEventListener("click", (e) => { if (e.target === m) closeModal(m.id); });
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable;
      if (e.key === "Escape") {
        ["trimModal", "galleryModal", "saveModal", "helpModal"].forEach((id) => { if (!$(id).hidden) closeModal(id); });
        $("moreMenu").hidden = true;
        return;
      }
      if (!$("trimModal").hidden && !typing) {
        if (e.code === "Space") { e.preventDefault(); $("trPlay").click(); }
        else if (e.key === "i" || e.key === "I") { e.preventDefault(); $("trSetIn").click(); }
        else if (e.key === "o" || e.key === "O") { e.preventDefault(); $("trSetOut").click(); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); nudgeTrim(e.shiftKey ? -0.1 : -1); }
        else if (e.key === "ArrowRight") { e.preventDefault(); nudgeTrim(e.shiftKey ? 0.1 : 1); }
        else if (e.key === "Enter") { e.preventDefault(); applyTrimmer(); }
        return;
      }
      if (typing) return;
      if (e.code === "Space") { e.preventDefault(); togglePlayback(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); seekTo(state.t - (e.shiftKey ? 1 : 0.2), true); }
      else if (e.key === "ArrowRight") { e.preventDefault(); seekTo(state.t + (e.shiftKey ? 1 : 0.2), true); }
      else if (e.key === "j" || e.key === "J") { e.preventDefault(); seekTo(state.t - 2, true); }
      else if (e.key === "k" || e.key === "K") { e.preventDefault(); pausePlayback(); }
      else if (e.key === "l" || e.key === "L") { e.preventDefault(); seekTo(state.t + 2, true); }
      else if (e.key === "[") { e.preventDefault(); $("btnPrev").click(); }
      else if (e.key === "]") { e.preventDefault(); $("btnNext").click(); }
      else if ((e.key === "s" || e.key === "S") && !e.ctrlKey && !e.metaKey && state.mode === "edit") { e.preventDefault(); splitAtPlayhead(); }
      else if ((e.key === "s" || e.key === "S") && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openSaveModal(); }
      else if ((e.key === "t" || e.key === "T") && state.mode === "edit") { e.preventDefault(); addSubtitleAtPlayhead(); }
      else if (e.key === "m" || e.key === "M") { e.preventDefault(); $("btnFs").click(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && state.mode === "edit" && state.sel) { e.preventDefault(); deleteSelected(); }
    });

    window.addEventListener("popstate", () => {
      const m = /^\/cut\/([a-z0-9]{6,12})\/?$/i.exec(location.pathname);
      if (m) loadProjectByCode(m[1].toLowerCase(), false, "view");
      else if (/^\/cut\/?$/i.test(location.pathname)) { pausePlayback(); setMode("edit"); }
    });
    window.addEventListener("pagehide", () => {
      pausePlayback();
      if (state.localAudioUrl) { try { URL.revokeObjectURL(state.localAudioUrl); } catch (_) {} state.localAudioUrl = ""; }
    });
    window.addEventListener("beforeunload", (e) => {
      if (state.dirty && state.cfg.clips.length) { e.preventDefault(); e.returnValue = ""; }
    });
  }

  // ── Bootstrap ──
  async function boot() {
    bindEvents();
    applyLook();
    loadYtApi();

    const m = /^\/cut\/([a-z0-9]{6,12})\/?$/i.exec(location.pathname);
    if (m && CUT_CODE_RE.test(m[1].toLowerCase())) {
      const ok = await loadProjectByCode(m[1].toLowerCase(), false, "view");
      if (ok) return;
    }

    fetch("/me", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d) state.loggedIn = !!d.logged_in;
    }).catch(() => {});

    const hm = /^#d=([A-Za-z0-9_-]+)$/.exec(location.hash || "");
    if (hm) {
      const parsed = decodeHashEdl(hm[1]);
      if (parsed) {
        state.title = parsed.title || "공유된 임시 편집본";
        state.desc = parsed.desc || "";
        state.cfg = parsed.config;
        state.sel = state.cfg.clips.length ? { type: "clip", idx: 0 } : null;
        refreshAll(true, false);
        setMode("view");
        fitTimeline();
        return;
      }
    }

    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && d.config) {
          state.title = String(d.title || "무제 편집본").slice(0, 60);
          state.desc = String(d.desc || "").slice(0, 200);
          state.isPublic = d.isPublic !== false;
          state.cfg = sanitizeConfig(d.config);
          state.sel = state.cfg.clips.length ? { type: "clip", idx: 0 } : null;
        }
      }
    } catch (_) {}

    refreshAll(true, false);
    setMode("edit");
  }

  boot();
})();
