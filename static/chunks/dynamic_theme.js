// dynamic_theme.js — 실시간 다이나믹 커스텀 테마 엔진 & 스튜디오 UI (v371)
(function () {
  "use strict";

  var LS_CFG   = "fa-custom-theme-v1";
  var LS_SLOTS = "fa-custom-theme-slots-v1";

  var DEFAULT_CFG = {
    mode: "dark",          // "dark" | "light"
    accent: "#38BDF8",     // 포인트 색상
    bg: "#0B1120",         // 베이스 배경 색상
    surface: "aurora",     // "matte" | "aurora" | "glass"
    tint: 55,              // 배경 색조 강도 (0~100)
    blur: 20,              // 유리 블러 px (0~32)
    grain: false,          // 35mm 미세 필름 그레인 오버레이
    autoAmbient: false     // 현재 열린 작품 포스터 색감 자동 연동
  };

  var CINEMA_PRESETS = [
    { name: "화양연화",   mode: "dark",  accent: "#E11D48", bg: "#1B0B10", surface: "aurora", tint: 72, blur: 20, grain: true  },
    { name: "중경삼림",   mode: "dark",  accent: "#10B981", bg: "#071917", surface: "glass",  tint: 68, blur: 24, grain: true  },
    { name: "헤어질 결심", mode: "dark",  accent: "#38BDF8", bg: "#091521", surface: "aurora", tint: 65, blur: 22, grain: false },
    { name: "콜드 워",    mode: "dark",  accent: "#E5E7EB", bg: "#0C0C0E", surface: "matte",  tint: 25, blur: 12, grain: true  },
    { name: "그랜드 부다", mode: "light", accent: "#DB2777", bg: "#FCE7F3", surface: "glass",  tint: 64, blur: 22, grain: false },
    { name: "코닥 골드",  mode: "light", accent: "#D97706", bg: "#FEF6E4", surface: "aurora", tint: 58, blur: 18, grain: true  },
    { name: "블레이드",   mode: "dark",  accent: "#F97316", bg: "#0B0D17", surface: "aurora", tint: 78, blur: 20, grain: true  },
    { name: "아멜리에",   mode: "light", accent: "#059669", bg: "#ECFDF5", surface: "glass",  tint: 54, blur: 22, grain: false }
  ];

  var ACCENT_SWATCHES = [
    "#38BDF8", "#6366F1", "#A855F7", "#EC4899", "#E11D48",
    "#F97316", "#EAB308", "#10B981", "#14B8A6", "#F4F4F5"
  ];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function normHex(h, fallback) {
    var s = String(h || "").trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(s)) {
      return ("#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
    }
    return fallback || "#38BDF8";
  }

  function hexToRgb(hex) {
    var h = normHex(hex, "#38BDF8").slice(1);
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16)
    ];
  }

  function rgbToHex(r, g, b) {
    function p(n) { return clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0"); }
    return ("#" + p(r) + p(g) + p(b)).toUpperCase();
  }

  function mixRgb(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }

  function rgba(rgb, a) {
    return "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + (Math.round(a * 1000) / 1000) + ")";
  }

  // WCAG 상대 휘도 기반 자동 대비 텍스트 색 (#111114 vs #FFFFFF)
  function relLum(rgb) {
    function c(v) {
      var x = v / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * c(rgb[0]) + 0.7152 * c(rgb[1]) + 0.0722 * c(rgb[2]);
  }

  function bestInkOn(rgb) {
    return relLum(rgb) > 0.42 ? "#111114" : "#FFFFFF";
  }

  function sanitizeCfg(raw) {
    var src = (raw && typeof raw === "object") ? raw : {};
    var mode = (src.mode === "light") ? "light" : "dark";
    var surface = (src.surface === "matte" || src.surface === "glass" || src.surface === "aurora") ? src.surface : "aurora";
    return {
      mode: mode,
      accent: normHex(src.accent, mode === "light" ? "#0284C7" : "#38BDF8"),
      bg: normHex(src.bg, mode === "light" ? "#EEF4FB" : "#0B1120"),
      surface: surface,
      tint: clamp(Math.round(Number(src.tint != null ? src.tint : 55)), 0, 100),
      blur: clamp(Math.round(Number(src.blur != null ? src.blur : 20)), 0, 32),
      grain: !!src.grain,
      autoAmbient: !!src.autoAmbient
    };
  }

  function loadCfg() {
    try {
      var raw = JSON.parse(localStorage.getItem(LS_CFG) || "null");
      if (raw && typeof raw === "object") return sanitizeCfg(raw);
    } catch (e) {}
    return sanitizeCfg(DEFAULT_CFG);
  }

  function saveCfg(cfg) {
    try { localStorage.setItem(LS_CFG, JSON.stringify(sanitizeCfg(cfg))); } catch (e) {}
  }

  function loadSlots() {
    try {
      var arr = JSON.parse(localStorage.getItem(LS_SLOTS) || "[]");
      return Array.isArray(arr) ? arr.slice(0, 6) : [];
    } catch (e) { return []; }
  }

  function saveSlots(arr) {
    try { localStorage.setItem(LS_SLOTS, JSON.stringify((arr || []).slice(0, 6))); } catch (e) {}
  }

  // 핵심: 사용자 커스텀 설정 -> 메인 쉘 & 20개 iframe 공용 완전 팔레트 CSS 생성
  function computeTokens(rawCfg) {
    var c = sanitizeCfg(rawCfg);
    var isL = (c.mode === "light");
    var acc = hexToRgb(c.accent);
    var bgUser = hexToRgb(c.bg);
    var neutralBase = isL ? [246, 247, 250] : [10, 11, 15];
    var t = clamp(c.tint / 100, 0, 1);

    // 배경 색조: 라이트 모드에서 어두운 BG를 골라도 가독성 붕괴되지 않도록 안전 범위 블렌딩
    var safeBg = isL
      ? mixRgb(neutralBase, mixRgb(bgUser, [255, 255, 255], relLum(bgUser) < 0.35 ? 0.72 : 0.15), 0.22 + t * 0.78)
      : mixRgb(neutralBase, mixRgb(bgUser, [0, 0, 0], relLum(bgUser) > 0.28 ? 0.76 : 0.10), 0.25 + t * 0.75);

    var accDeep = mixRgb(acc, isL ? [0, 0, 0] : [0, 0, 0], isL ? 0.22 : 0.18);
    var accSoft = mixRgb(acc, safeBg, isL ? 0.78 : 0.72);
    var accInk  = bestInkOn(acc);
    var barHex  = rgbToHex(safeBg[0], safeBg[1], safeBg[2]);

    // 텍스트 계층 (자동 대비 보장)
    var ink    = isL ? rgbToHex.apply(null, mixRgb([18, 20, 26], accDeep, 0.12)) : "#F4F5F8";
    var mut    = isL ? rgbToHex.apply(null, mixRgb([84, 90, 104], accDeep, 0.14)) : rgbToHex.apply(null, mixRgb([162, 168, 184], acc, 0.12));
    var dim    = isL ? rgbToHex.apply(null, mixRgb([124, 132, 146], accDeep, 0.10)) : rgbToHex.apply(null, mixRgb([112, 118, 134], acc, 0.10));

    // 패널 표면 계산 (matte / aurora / glass)
    var panel, panel2, panel3, edge, edgeHi, ddBg, ddMenu;
    if (c.surface === "glass") {
      panel  = isL ? "rgba(255,255,255,0.58)" : rgba(mixRgb(safeBg, [32, 36, 48], 0.55), 0.56);
      panel2 = isL ? "rgba(255,255,255,0.74)" : rgba(mixRgb(safeBg, [44, 50, 66], 0.62), 0.68);
      panel3 = isL ? rgba(mixRgb([255, 255, 255], acc, 0.08), 0.84) : rgba(mixRgb(safeBg, acc, 0.14), 0.78);
      edge   = isL ? "rgba(255,255,255,0.82)" : "rgba(255,255,255,0.14)";
      edgeHi = rgba(acc, isL ? 0.55 : 0.52);
      ddBg   = isL ? "rgba(255,255,255,0.78)" : rgba(mixRgb(safeBg, [24, 28, 38], 0.75), 0.86);
      ddMenu = isL ? "rgba(255,255,255,0.94)" : rgba(mixRgb(safeBg, [20, 24, 34], 0.82), 0.94);
    } else if (c.surface === "matte") {
      var p1 = isL ? mixRgb([255, 255, 255], safeBg, 0.18) : mixRgb(safeBg, [255, 255, 255], 0.055);
      var p2 = isL ? mixRgb([255, 255, 255], safeBg, 0.36) : mixRgb(safeBg, [255, 255, 255], 0.095);
      var p3 = isL ? mixRgb(safeBg, acc, 0.08) : mixRgb(safeBg, acc, 0.12);
      panel  = rgbToHex(p1[0], p1[1], p1[2]);
      panel2 = rgbToHex(p2[0], p2[1], p2[2]);
      panel3 = rgbToHex(p3[0], p3[1], p3[2]);
      edge   = isL ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.10)";
      edgeHi = rgba(acc, 0.50);
      ddBg   = panel2;
      ddMenu = panel;
    } else {
      // aurora
      panel  = isL ? "rgba(255,255,255,0.76)" : rgba(mixRgb(safeBg, [26, 30, 42], 0.58), 0.76);
      panel2 = isL ? "rgba(255,255,255,0.88)" : rgba(mixRgb(safeBg, [38, 43, 58], 0.65), 0.84);
      panel3 = isL ? rgba(mixRgb([255, 255, 255], acc, 0.10), 0.92) : rgba(mixRgb(safeBg, acc, 0.16), 0.86);
      edge   = isL ? "rgba(0,0,0,0.09)" : "rgba(255,255,255,0.11)";
      edgeHi = rgba(acc, 0.54);
      ddBg   = panel2;
      ddMenu = isL ? "rgba(255,255,255,0.96)" : rgba(mixRgb(safeBg, [22, 26, 36], 0.88), 0.96);
    }

    // 페이지 배경 그라데이션 구성
    var bgCss;
    var g1 = rgba(acc, isL ? (0.16 + t * 0.22) : (0.18 + t * 0.20));
    var g2 = rgba(mixRgb(acc, bgUser, 0.5), isL ? (0.12 + t * 0.16) : (0.14 + t * 0.16));
    if (c.surface === "matte") {
      bgCss = barHex;
    } else if (c.surface === "glass") {
      bgCss = "radial-gradient(115% 75% at 12% 4%," + g1 + " 0%,transparent 58%)," +
              "radial-gradient(95% 75% at 92% 18%," + g2 + " 0%,transparent 60%)," +
              "linear-gradient(180deg," + barHex + " 0%," + rgbToHex.apply(null, mixRgb(safeBg, accSoft, 0.35)) + " 100%)";
    } else {
      bgCss = "radial-gradient(90% 62% at 14% 0%," + g1 + " 0%,transparent 58%)," +
              "radial-gradient(80% 56% at 88% 8%," + g2 + " 0%,transparent 56%)," + barHex;
    }

    var varBlock =
      "--bg:" + barHex + " !important;" +
      "--room:" + barHex + " !important;" +
      "--panel:" + panel + " !important;" +
      "--panel2:" + panel2 + " !important;" +
      "--panel3:" + panel3 + " !important;" +
      "--edge:" + edge + " !important;" +
      "--edge-hi:" + edgeHi + " !important;" +
      "--lamp:" + c.accent + " !important;" +
      "--lamp-deep:" + rgbToHex(accDeep[0], accDeep[1], accDeep[2]) + " !important;" +
      "--accent:" + c.accent + " !important;" +
      "--accent-ink:" + accInk + " !important;" +
      "--paper:" + ink + " !important;" +
      "--ink:" + ink + " !important;" +
      "--fg:" + ink + " !important;" +
      "--text:" + ink + " !important;" +
      "--mut:" + mut + " !important;" +
      "--dim:" + dim + " !important;" +
      "--gold:" + c.accent + " !important;" +
      "--sky:" + c.accent + " !important;" +
      "--rose:" + c.accent + " !important;" +
      "--dd-bg:" + ddBg + " !important;" +
      "--dd-menu:" + ddMenu + " !important;" +
      "--dd-border:" + edge + " !important;" +
      "--lg-rim:" + rgba(acc, isL ? 0.24 : 0.32) + " !important;" +
      "--fa-fg:" + ink + " !important;" +
      "--fa-mut:" + mut + " !important;" +
      "--fa-card:" + panel + " !important;" +
      "--fa-pill:" + panel2 + " !important;" +
      "--fa-edge:" + edge + " !important;" +
      "--fa-edge-hi:" + edgeHi + " !important;" +
      "--fa-kicker:" + c.accent + " !important;" +
      "--fa-inv:" + barHex + " !important;" +
      "--dyn-blur:" + c.blur + "px;";

    var glassCardCss = "";
    if (c.surface === "glass" && c.blur > 0) {
      var gCardBg = isL
        ? "linear-gradient(155deg,rgba(255,255,255,.76) 0%,rgba(255,255,255,.46) 62%,rgba(255,255,255,.64) 100%)"
        : "linear-gradient(155deg," + rgba(mixRgb(safeBg, [44, 50, 68], 0.62), 0.72) + " 0%," + rgba(mixRgb(safeBg, [20, 24, 34], 0.70), 0.50) + " 62%," + rgba(mixRgb(safeBg, acc, 0.14), 0.62) + " 100%)";
      var gCardSh = isL
        ? "0 12px 30px -12px rgba(0,0,0,.12),inset 0 1.5px 1px rgba(255,255,255,.94),inset 0 -1px 1.5px var(--lg-rim)"
        : "0 14px 34px -14px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.16),inset 0 -1px 1.5px var(--lg-rim)";
      glassCardCss =
        'html[data-theme="custom"] :is(.box,.room,.hall-card,.code-bar,.icon-btn,.mob-hall-pick,.card,.post,.side,.sleeve,.done,.chipbtn,.fr-dd-btn,.fr-dd-menu,.empty,.mpromo,.sig-card,.hub-card,.theme-pop,.md-sheet,.msect-sheet,.msearch-sheet):not([aria-pressed="true"]):not([aria-selected="true"]):not([aria-current="true"]):not(.on):not(.active):not(.pri):not(.sel){' +
          "background:" + gCardBg + " !important;" +
          "-webkit-backdrop-filter:blur(" + Math.min(12, c.blur) + "px) saturate(145%) !important;" +
          "backdrop-filter:blur(" + Math.min(12, c.blur) + "px) saturate(145%) !important;" +
          "border-color:" + edge + " !important;" +
          "box-shadow:" + gCardSh + " !important;" +
        "}" +
        '@media (max-width:760px){html[data-theme="custom"] :is(.box,.room,.hall-card,.code-bar,.icon-btn,.mob-hall-pick,.card,.post,.side,.sleeve,.done,.chipbtn,.fr-dd-btn,.fr-dd-menu,.empty,.mpromo,.sig-card,.hub-card){-webkit-backdrop-filter:none !important;backdrop-filter:none !important;}}' +
        'html[data-theme="custom"] :is(.chipbtn,.icon-btn,.pill,.tab,.chip,.cpill,.hub-pill,.stab,.pool-btn):is([aria-pressed="true"],[aria-selected="true"],[aria-current="true"],.on,.active,.pri,.sel){' +
          "background:linear-gradient(155deg," + c.accent + " 0%," + rgbToHex(accDeep[0], accDeep[1], accDeep[2]) + " 100%) !important;" +
          "color:" + accInk + " !important;" +
          "border-color:" + rgbToHex(accDeep[0], accDeep[1], accDeep[2]) + " !important;" +
        "}";
    } else {
      glassCardCss =
        'html[data-theme="custom"] :is(.chipbtn,.cpill,.hub-pill,.stab,.pool-btn):is([aria-pressed="true"],[aria-selected="true"],[aria-current="true"],.on,.active,.pri,.sel){' +
          "background:" + c.accent + " !important;" +
          "color:" + accInk + " !important;" +
          "border-color:" + c.accent + " !important;" +
        "}";
    }

    var grainCss = c.grain
      ? 'html[data-theme="custom"] body::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:9998;opacity:' + (isL ? "0.032" : "0.042") + ';background-image:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'140\' height=\'140\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.85\' numOctaves=\'2\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\'/%3E%3C/svg%3E");}'
      : "";

    var topbarBg = isL
      ? rgba(mixRgb(safeBg, [255, 255, 255], 0.55), c.surface === "matte" ? 0.94 : 0.72)
      : rgba(mixRgb(safeBg, [8, 10, 16], 0.40), c.surface === "matte" ? 0.94 : 0.72);

    var parentCss =
      'html[data-theme="custom"]{' + varBlock + "}\n" +
      'html[data-theme="custom"],html[data-theme="custom"] body{background:' + bgCss + " !important;background-attachment:fixed !important;color:" + ink + " !important;}\n" +
      'html[data-theme="custom"] :is(.topbar,.mtop,.mnav,.msub,.m-subbar,.m-topcats){background:' + topbarBg + " !important;-webkit-backdrop-filter:blur(" + Math.max(12, c.blur) + "px) saturate(170%) !important;backdrop-filter:blur(" + Math.max(12, c.blur) + "px) saturate(170%) !important;border-color:" + edge + " !important;color:" + ink + " !important;}\n" +
      'html[data-theme="custom"] :is(.mark,.mark .wm,.mark .arch,.mtop-title,.head h2,.msect-hd,.msect-hd h3,.mtitle,.mpromo b,.mhome-bar-lbl,.th-opt strong,.dyn-hd){color:' + ink + " !important;}\n" +
      'html[data-theme="custom"] :is(.menu button,.pill:not(.solid),.secnav button:not([aria-pressed="true"]),.msub button:not([aria-pressed="true"]),.mnav button,.gbtn,.mhome-shuffle,.acctmenu button,.th-opt){color:' + ink + " !important;}\n" +
      'html[data-theme="custom"] :is(.menu button[aria-current="true"],.mnav button[aria-current="true"]){color:' + c.accent + " !important;}\n" +
      'html[data-theme="custom"] :is(.mrate,.mpromo span,.msect-more,.acctmenu .who){color:' + mut + " !important;}\n" +
      'html[data-theme="custom"] :is(.gbar,.mood-in){background:' + panel2 + " !important;border-color:" + edge + " !important;color:" + ink + " !important;}\n" +
      'html[data-theme="custom"] :is(.gbar input,.mood-in){color:' + ink + " !important;}\n" +
      'html[data-theme="custom"] :is(.theme-pop,.acctmenu,.sugg){background:' + ddMenu + " !important;color:" + ink + " !important;border-color:" + edge + " !important;}\n" +
      'html[data-theme="custom"] :is(.pill.solid,.mtop-login,.mood-go,.m-subbar button[aria-pressed="true"],.msub button[aria-pressed="true"],.secnav button[aria-pressed="true"]){background:' + c.accent + " !important;color:" + accInk + " !important;border-color:" + c.accent + " !important;}\n" +
      'html[data-theme="custom"] .theme-dot{background:' + c.accent + " !important;box-shadow:0 0 0 2px " + rgba(acc, 0.32) + " !important;}\n" +
      glassCardCss + "\n" + grainCss;

    var iframeCss =
      'html[data-theme="custom"]{' + varBlock + "}\n" +
      'html[data-theme="custom"],html[data-theme="custom"] body{background:transparent !important;color:' + ink + " !important;}\n" +
      glassCardCss;

    return {
      cfg: c,
      mode: c.mode,
      bar: barHex,
      dot: c.accent,
      swatchBg: "linear-gradient(135deg," + barHex + " 0%," + c.accent + " 100%)",
      parentCss: parentCss,
      iframeCss: iframeCss
    };
  }

  // 이미지(포스터/스틸컷/사진)에서 지배 배경색 + 생생한 포인트 색상을 50ms 이내 추출!
  function extractPaletteFromImage(imgEl, modeHint) {
    var cv = document.createElement("canvas");
    cv.width = 48; cv.height = 48;
    var g = cv.getContext("2d");
    g.drawImage(imgEl, 0, 0, 48, 48);
    var d = g.getImageData(0, 0, 48, 48).data;
    var bins = {};
    var sumR = 0, sumG = 0, sumB = 0, cnt = 0;

    for (var i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 120) continue;
      var r = d[i], gr = d[i + 1], b = d[i + 2];
      sumR += r; sumG += gr; sumB += b; cnt++;
      var qr = r >> 5, qg = gr >> 5, qb = b >> 5;
      var k = (qr << 6) | (qg << 3) | qb;
      if (!bins[k]) bins[k] = { r: 0, g: 0, b: 0, n: 0 };
      bins[k].r += r; bins[k].g += gr; bins[k].b += b; bins[k].n++;
    }
    var arr = Object.keys(bins).map(function (k) {
      var o = bins[k];
      var r = o.r / o.n, gr = o.g / o.n, b = o.b / o.n;
      var mx = Math.max(r, gr, b), mn = Math.min(r, gr, b);
      var sat = mx > 0 ? (mx - mn) / mx : 0;
      var lum = (0.299 * r + 0.587 * gr + 0.114 * b) / 255;
      return { r: r, g: gr, b: b, n: o.n, sat: sat, lum: lum };
    });

    // 가장 생생한 포인트 색 선발 (채도 * 적정 밝기 * 빈도)
    var bestAcc = null, bestAccScore = -1;
    arr.forEach(function (c) {
      var lumOk = (c.lum > 0.18 && c.lum < 0.86) ? 1.0 : 0.35;
      var sc = (c.sat * c.sat * 4.5 + 0.08) * Math.log(c.n + 2) * lumOk;
      if (sc > bestAccScore) { bestAccScore = sc; bestAcc = c; }
    });
    // 가장 넓고 차분한 베이스 배경 색 선발
    var avgLum = cnt ? (0.299 * (sumR / cnt) + 0.587 * (sumG / cnt) + 0.114 * (sumB / cnt)) / 255 : 0.2;
    var autoMode = modeHint || (avgLum > 0.56 ? "light" : "dark");
    var baseRgb = cnt ? [sumR / cnt, sumG / cnt, sumB / cnt] : [14, 20, 34];
    var tunedBg = autoMode === "dark"
      ? mixRgb(baseRgb, [8, 10, 16], 0.72)
      : mixRgb(baseRgb, [252, 253, 255], 0.76);

    var accRgb = bestAcc ? [bestAcc.r, bestAcc.g, bestAcc.b] : [56, 189, 248];
    // 다크 모드에서는 포인트가 너무 어둡지 않게, 라이트 모드에서는 너무 하얗지 않게 자동 보정
    if (autoMode === "dark" && relLum(accRgb) < 0.14) accRgb = mixRgb(accRgb, [255, 255, 255], 0.38);
    if (autoMode === "light" && relLum(accRgb) > 0.62) accRgb = mixRgb(accRgb, [0, 0, 0], 0.34);

    return {
      mode: autoMode,
      accent: rgbToHex(accRgb[0], accRgb[1], accRgb[2]),
      bg: rgbToHex(tunedBg[0], tunedBg[1], tunedBg[2])
    };
  }

  function encodeShareCode(cfg) {
    var c = sanitizeCfg(cfg);
    var m = c.mode === "light" ? "L" : "D";
    var s = c.surface === "glass" ? "G" : (c.surface === "matte" ? "M" : "A");
    var g = c.grain ? "1" : "0";
    return "FA-" + m + s + g + "-" + c.accent.slice(1) + "-" + c.bg.slice(1) + "-" + c.tint + "-" + c.blur;
  }

  function decodeShareCode(code) {
    var m = /^FA-([DL])([AMG])([01])-([0-9A-F]{6})-([0-9A-F]{6})-(\d{1,3})-(\d{1,2})$/i.exec(String(code || "").trim());
    if (!m) return null;
    return sanitizeCfg({
      mode: m[1].toUpperCase() === "L" ? "light" : "dark",
      surface: m[2].toUpperCase() === "G" ? "glass" : (m[2].toUpperCase() === "M" ? "matte" : "aurora"),
      grain: m[3] === "1",
      accent: "#" + m[4].toUpperCase(),
      bg: "#" + m[5].toUpperCase(),
      tint: Number(m[6]),
      blur: Number(m[7])
    });
  }

  // 스튜디오 UI CSS 1회 주입
  function injectStudioCss() {
    if (document.getElementById("faDynStudioUiCss")) return;
    var st = document.createElement("style");
    st.id = "faDynStudioUiCss";
    st.textContent =
      ".theme-pop{max-height:min(78dvh,640px) !important;overflow-y:auto !important;overscroll-behavior:contain;width:min(334px,calc(100vw - 24px)) !important;}\n" +
      ".dyn-box{margin-top:10px;padding-top:10px;border-top:1px solid var(--edge,rgba(255,255,255,.12));display:flex;flex-direction:column;gap:9px;font-size:12px;}\n" +
      ".dyn-box[hidden]{display:none !important;}\n" +
      ".dyn-hd{display:flex;align-items:center;justify-content:space-between;font-weight:800;font-size:12px;letter-spacing:-.01em;}\n" +
      ".dyn-hd small{font-weight:600;opacity:.62;font-size:10.5px;}\n" +
      ".dyn-seg{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;}\n" +
      ".dyn-seg.two{grid-template-columns:1fr 1fr;}\n" +
      ".dyn-seg button{height:29px;border-radius:8px;border:1px solid var(--edge,rgba(255,255,255,.14));background:var(--panel2,rgba(255,255,255,.06));color:inherit;font:inherit;font-size:11.5px;font-weight:700;cursor:pointer;}\n" +
      ".dyn-seg button[aria-pressed='true']{background:var(--accent,#38bdf8);color:var(--accent-ink,#06111c);border-color:var(--accent,#38bdf8);}\n" +
      ".dyn-row{display:flex;align-items:center;justify-content:space-between;gap:8px;}\n" +
      ".dyn-lbl{font-size:11px;font-weight:700;opacity:.76;white-space:nowrap;}\n" +
      ".dyn-pick-wrap{display:flex;align-items:center;gap:6px;}\n" +
      ".dyn-color{width:28px;height:24px;padding:0;border:1px solid var(--edge-hi,rgba(255,255,255,.28));border-radius:6px;background:transparent;cursor:pointer;}\n" +
      ".dyn-hex{font-family:ui-monospace,SFMono-Regular,monospace;font-size:11px;opacity:.75;width:58px;text-align:right;}\n" +
      ".dyn-sws{display:flex;gap:5px;flex-wrap:wrap;}\n" +
      ".dyn-sw{width:21px;height:21px;border-radius:50%;border:2px solid rgba(255,255,255,.24);cursor:pointer;padding:0;}\n" +
      ".dyn-sw.on{transform:scale(1.14);border-color:#fff;box-shadow:0 0 0 2px rgba(0,0,0,.35);}\n" +
      ".dyn-range{flex:1;accent-color:var(--accent,#38bdf8);height:4px;cursor:pointer;}\n" +
      ".dyn-chips{display:flex;gap:5px;flex-wrap:wrap;}\n" +
      ".dyn-chip{height:25px;padding:0 8px;border-radius:999px;border:1px solid var(--edge,rgba(255,255,255,.14));background:var(--panel2,rgba(255,255,255,.06));color:inherit;font:inherit;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;}\n" +
      ".dyn-chip i{width:8px;height:8px;border-radius:50%;display:inline-block;}\n" +
      ".dyn-acts{display:grid;grid-template-columns:1fr 1fr;gap:5px;}\n" +
      ".dyn-btn{height:30px;padding:0 9px;border-radius:8px;border:1px solid var(--edge,rgba(255,255,255,.16));background:var(--panel2,rgba(255,255,255,.08));color:inherit;font:inherit;font-size:11.5px;font-weight:700;cursor:pointer;}\n" +
      ".dyn-btn.pri{background:var(--accent,#38bdf8);color:var(--accent-ink,#06111c);border-color:var(--accent,#38bdf8);}\n" +
      ".dyn-slots{display:flex;gap:5px;flex-wrap:wrap;}\n" +
      ".dyn-slot{height:24px;padding:0 7px;border-radius:7px;border:1px solid var(--edge,rgba(255,255,255,.14));background:var(--panel2,rgba(255,255,255,.06));color:inherit;font:inherit;font-size:10.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;}\n" +
      ".dyn-slot em{font-style:normal;opacity:.55;margin-left:2px;}\n" +
      ".dyn-chk{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;font-weight:600;cursor:pointer;}\n" +
      ".dyn-chk input{accent-color:var(--accent,#38bdf8);width:15px;height:15px;}\n" +
      ".dyn-msg{font-size:11px;color:var(--accent,#38bdf8);min-height:14px;font-weight:600;}";
    document.head.appendChild(st);
  }

  var _curCfg = loadCfg();
  var _onApplyCb = null;
  var _rafId = 0;

  function applyLive(nextCfg, persist) {
    _curCfg = sanitizeCfg(nextCfg);
    if (persist) saveCfg(_curCfg);
    if (_rafId) cancelAnimationFrame(_rafId);
    _rafId = requestAnimationFrame(function () {
      _rafId = 0;
      var tok = computeTokens(_curCfg);
      if (typeof _onApplyCb === "function") _onApplyCb(tok, !!persist);
    });
  }

  function mountStudio(containerEl, onApply) {
    if (!containerEl) return;
    _onApplyCb = onApply;
    injectStudioCss();

    containerEl.innerHTML =
      '<div class="dyn-hd"><span>다이나믹 테마 스튜디오</span><small>실시간 반영</small></div>' +
      '<div class="dyn-seg two" id="dynModeSeg">' +
        '<button type="button" data-dmode="dark">다크 베이스</button>' +
        '<button type="button" data-dmode="light">라이트 베이스</button>' +
      '</div>' +
      '<div class="dyn-seg" id="dynSurfSeg">' +
        '<button type="button" data-dsurf="matte">매트</button>' +
        '<button type="button" data-dsurf="aurora">오로라</button>' +
        '<button type="button" data-dsurf="glass">리퀴드 글래스</button>' +
      '</div>' +
      '<div class="dyn-row">' +
        '<span class="dyn-lbl">포인트 색</span>' +
        '<div class="dyn-pick-wrap"><span class="dyn-hex" id="dynAccHex"></span><input type="color" class="dyn-color" id="dynAccIn"></div>' +
      '</div>' +
      '<div class="dyn-sws" id="dynSws"></div>' +
      '<div class="dyn-row">' +
        '<span class="dyn-lbl">배경 톤</span>' +
        '<div class="dyn-pick-wrap"><span class="dyn-hex" id="dynBgHex"></span><input type="color" class="dyn-color" id="dynBgIn"></div>' +
      '</div>' +
      '<div class="dyn-row">' +
        '<span class="dyn-lbl">색조 강도</span>' +
        '<input type="range" class="dyn-range" id="dynTintIn" min="0" max="100" step="1">' +
        '<span class="dyn-hex" id="dynTintVal" style="width:34px"></span>' +
      '</div>' +
      '<div class="dyn-row" id="dynBlurRow">' +
        '<span class="dyn-lbl">유리 블러</span>' +
        '<input type="range" class="dyn-range" id="dynBlurIn" min="0" max="32" step="1">' +
        '<span class="dyn-hex" id="dynBlurVal" style="width:34px"></span>' +
      '</div>' +
      '<label class="dyn-chk"><span>35mm 미세 필름 그레인</span><input type="checkbox" id="dynGrainIn"></label>' +
      '<label class="dyn-chk"><span>작품 상세 열 때 포스터 색감 자동 연동</span><input type="checkbox" id="dynAutoAmbIn"></label>' +
      '<div>' +
        '<div class="dyn-lbl" style="margin-bottom:5px">시네마 무드 프리셋</div>' +
        '<div class="dyn-chips" id="dynMoods"></div>' +
      '</div>' +
      '<div class="dyn-acts">' +
        '<button type="button" class="dyn-btn" id="dynPickImgBtn">🖼 사진에서 색 추출</button>' +
        '<button type="button" class="dyn-btn" id="dynRandBtn">🎲 랜덤 무드</button>' +
        '<button type="button" class="dyn-btn" id="dynSaveSlotBtn">★ 내 프리셋 저장</button>' +
        '<button type="button" class="dyn-btn" id="dynShareBtn">공유 코드 복사/입력</button>' +
      '</div>' +
      '<input type="file" id="dynImgFile" accept="image/*" hidden>' +
      '<div class="dyn-slots" id="dynSlots"></div>' +
      '<div class="dyn-msg" id="dynMsg"></div>';

    var $ = function (id) { return containerEl.querySelector("#" + id); };
    function say(t) {
      var m = $("dynMsg");
      if (!m) return;
      m.textContent = t || "";
      if (t) setTimeout(function () { if (m.textContent === t) m.textContent = ""; }, 2400);
    }

    function syncControls() {
      Array.prototype.forEach.call(containerEl.querySelectorAll("[data-dmode]"), function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-dmode") === _curCfg.mode ? "true" : "false");
      });
      Array.prototype.forEach.call(containerEl.querySelectorAll("[data-dsurf]"), function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-dsurf") === _curCfg.surface ? "true" : "false");
      });
      $("dynAccIn").value = _curCfg.accent;
      $("dynAccHex").textContent = _curCfg.accent;
      $("dynBgIn").value = _curCfg.bg;
      $("dynBgHex").textContent = _curCfg.bg;
      $("dynTintIn").value = _curCfg.tint;
      $("dynTintVal").textContent = _curCfg.tint + "%";
      $("dynBlurIn").value = _curCfg.blur;
      $("dynBlurVal").textContent = _curCfg.blur + "px";
      $("dynBlurRow").style.display = (_curCfg.surface === "matte") ? "none" : "flex";
      $("dynGrainIn").checked = !!_curCfg.grain;
      $("dynAutoAmbIn").checked = !!_curCfg.autoAmbient;
      Array.prototype.forEach.call(containerEl.querySelectorAll(".dyn-sw"), function (s) {
        s.classList.toggle("on", s.getAttribute("data-sw") === _curCfg.accent);
      });
    }

    function renderSlots() {
      var wrap = $("dynSlots");
      if (!wrap) return;
      var slots = loadSlots();
      if (!slots.length) { wrap.innerHTML = ""; return; }
      wrap.innerHTML = slots.map(function (sl, idx) {
        return '<button type="button" class="dyn-slot" data-sl="' + idx + '">' +
          '<i style="width:8px;height:8px;border-radius:50%;background:' + sl.cfg.accent + ';display:inline-block"></i>' +
          '<span>' + String(sl.name || ("프리셋 " + (idx + 1))).replace(/[<>&"]/g, "") + '</span>' +
          '<em data-del-sl="' + idx + '" title="삭제">×</em>' +
        '</button>';
      }).join("");
      Array.prototype.forEach.call(wrap.querySelectorAll("[data-sl]"), function (b) {
        b.onclick = function (ev) {
          var del = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-del-sl");
          var cur = loadSlots();
          if (del != null) {
            ev.stopPropagation();
            cur.splice(Number(del), 1);
            saveSlots(cur);
            renderSlots();
            return;
          }
          var hit = cur[Number(b.getAttribute("data-sl"))];
          if (hit && hit.cfg) {
            applyLive(hit.cfg, true);
            syncControls();
            say("저장된 프리셋을 적용했습니다");
          }
        };
      });
    }

    // 스와치 & 무드 버튼 생성
    $("dynSws").innerHTML = ACCENT_SWATCHES.map(function (hx) {
      return '<button type="button" class="dyn-sw" data-sw="' + hx + '" style="background:' + hx + '" aria-label="' + hx + '"></button>';
    }).join("");
    $("dynMoods").innerHTML = CINEMA_PRESETS.map(function (p, i) {
      return '<button type="button" class="dyn-chip" data-mp="' + i + '"><i style="background:' + p.accent + '"></i>' + p.name + '</button>';
    }).join("");

    // 이벤트 연결
    containerEl.addEventListener("click", function (ev) {
      var bm = ev.target.closest && ev.target.closest("[data-dmode]");
      if (bm) {
        var nm = bm.getAttribute("data-dmode");
        var nextBg = (nm === "light" && relLum(hexToRgb(_curCfg.bg)) < 0.35) ? "#EEF4FB"
          : (nm === "dark" && relLum(hexToRgb(_curCfg.bg)) > 0.45) ? "#0B1120" : _curCfg.bg;
        applyLive(Object.assign({}, _curCfg, { mode: nm, bg: nextBg }), true);
        syncControls();
        return;
      }
      var bs = ev.target.closest && ev.target.closest("[data-dsurf]");
      if (bs) {
        applyLive(Object.assign({}, _curCfg, { surface: bs.getAttribute("data-dsurf") }), true);
        syncControls();
        return;
      }
      var sw = ev.target.closest && ev.target.closest("[data-sw]");
      if (sw) {
        applyLive(Object.assign({}, _curCfg, { accent: sw.getAttribute("data-sw") }), true);
        syncControls();
        return;
      }
      var mp = ev.target.closest && ev.target.closest("[data-mp]");
      if (mp) {
        var pr = CINEMA_PRESETS[Number(mp.getAttribute("data-mp"))];
        if (pr) {
          applyLive(Object.assign({}, _curCfg, pr), true);
          syncControls();
          say("「" + pr.name + "」 무드 적용");
        }
      }
    });

    $("dynAccIn").oninput = function (e) { applyLive(Object.assign({}, _curCfg, { accent: e.target.value }), false); $("dynAccHex").textContent = normHex(e.target.value); };
    $("dynAccIn").onchange = function (e) { applyLive(Object.assign({}, _curCfg, { accent: e.target.value }), true); syncControls(); };
    $("dynBgIn").oninput = function (e) { applyLive(Object.assign({}, _curCfg, { bg: e.target.value }), false); $("dynBgHex").textContent = normHex(e.target.value); };
    $("dynBgIn").onchange = function (e) { applyLive(Object.assign({}, _curCfg, { bg: e.target.value }), true); syncControls(); };
    $("dynTintIn").oninput = function (e) { $("dynTintVal").textContent = e.target.value + "%"; applyLive(Object.assign({}, _curCfg, { tint: Number(e.target.value) }), false); };
    $("dynTintIn").onchange = function (e) { applyLive(Object.assign({}, _curCfg, { tint: Number(e.target.value) }), true); };
    $("dynBlurIn").oninput = function (e) { $("dynBlurVal").textContent = e.target.value + "px"; applyLive(Object.assign({}, _curCfg, { blur: Number(e.target.value) }), false); };
    $("dynBlurIn").onchange = function (e) { applyLive(Object.assign({}, _curCfg, { blur: Number(e.target.value) }), true); };
    $("dynGrainIn").onchange = function (e) { applyLive(Object.assign({}, _curCfg, { grain: !!e.target.checked }), true); };
    $("dynAutoAmbIn").onchange = function (e) { applyLive(Object.assign({}, _curCfg, { autoAmbient: !!e.target.checked }), true); say(e.target.checked ? "작품 상세 포스터 색감 연동 ON" : "포스터 색감 연동 OFF"); };

    $("dynPickImgBtn").onclick = function () { $("dynImgFile").click(); };
    $("dynImgFile").onchange = function (ev) {
      var file = ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (!file) return;
      var u = URL.createObjectURL(file);
      var im = new Image();
      im.onload = function () {
        try {
          var pal = extractPaletteFromImage(im);
          applyLive(Object.assign({}, _curCfg, pal, { tint: 66 }), true);
          syncControls();
          say("사진 색감을 테마에 반영했습니다");
        } catch (err) { say("색상을 읽지 못했습니다"); }
        URL.revokeObjectURL(u);
      };
      im.onerror = function () { URL.revokeObjectURL(u); say("이미지를 열지 못했습니다"); };
      im.src = u;
    };

    $("dynRandBtn").onclick = function () {
      var h = Math.floor(Math.random() * 360);
      var isL = Math.random() < 0.35;
      // HSL -> RGB
      function hsl(H, S, L) {
        var s = S / 100, l = L / 100, k = function (n) { return (n + H / 30) % 12; };
        var a = s * Math.min(l, 1 - l);
        var f = function (n) { return l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); };
        return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
      }
      var surfs = ["aurora", "glass", "matte"];
      applyLive(Object.assign({}, _curCfg, {
        mode: isL ? "light" : "dark",
        accent: hsl(h, 78, isL ? 44 : 60),
        bg: hsl((h + 22) % 360, isL ? 42 : 38, isL ? 94 : 10),
        surface: surfs[Math.floor(Math.random() * surfs.length)],
        tint: 50 + Math.floor(Math.random() * 32)
      }), true);
      syncControls();
      say("새 시네마 무드를 생성했습니다");
    };

    $("dynSaveSlotBtn").onclick = function () {
      var nm = prompt("저장할 테마 이름을 입력하세요 (최대 10자)", "내 테마 " + (loadSlots().length + 1));
      if (!nm) return;
      var slots = loadSlots();
      slots.unshift({ name: String(nm).trim().slice(0, 10), cfg: sanitizeCfg(_curCfg) });
      saveSlots(slots.slice(0, 6));
      renderSlots();
      say("프리셋을 저장했습니다");
    };

    $("dynShareBtn").onclick = function () {
      var code = encodeShareCode(_curCfg);
      try { if (navigator.clipboard) navigator.clipboard.writeText(code); } catch (e) {}
      var inp = prompt("현재 테마 코드가 복사되었습니다.\n다른 기기나 친구의 테마 코드를 붙여넣으면 바로 적용됩니다:", code);
      if (inp && inp.trim() && inp.trim() !== code) {
        var dec = decodeShareCode(inp.trim());
        if (dec) {
          applyLive(dec, true);
          syncControls();
          say("공유 테마 코드를 적용했습니다");
        } else {
          say("올바른 테마 코드(FA-...)가 아닙니다");
        }
      } else {
        say("테마 코드 복사 완료");
      }
    };

    syncControls();
    renderSlots();
  }

  // 작품 상세 모달이 열릴 때 포스터에서 자동으로 색감을 뽑아 배경을 물들이는 앰비언트 훅
  function applyFromPosterUrl(posterUrl) {
    if (!_curCfg.autoAmbient || !posterUrl) return;
    var im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = function () {
      try {
        var pal = extractPaletteFromImage(im, _curCfg.mode);
        applyLive(Object.assign({}, _curCfg, { accent: pal.accent, bg: pal.bg }), false);
      } catch (e) {}
    };
    // TMDB 포스터는 동일 오리진 프록시 경유로 CORS 오류 없이 픽셀 분석
    if (posterUrl.indexOf("https://image.tmdb.org/t/p/") === 0) {
      im.src = "/api/watch/tmdb-img/" + posterUrl.slice("https://image.tmdb.org/t/p/".length).replace(/^w\d+\//, "w185/");
    } else {
      im.src = posterUrl;
    }
  }

  window.__FA_DYN_THEME__ = {
    loadCfg: loadCfg,
    saveCfg: saveCfg,
    computeTokens: computeTokens,
    mountStudio: mountStudio,
    applyFromPosterUrl: applyFromPosterUrl,
    encodeShareCode: encodeShareCode,
    decodeShareCode: decodeShareCode
  };
})();
