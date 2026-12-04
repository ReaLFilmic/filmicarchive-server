// shelf3d.js — FILM ARCHIVE 재즈바 웜 텅스텐 실사풍 3D PBR 진열장 (v100)
import * as THREE from "/watchroom/vendor/three/build/three.module.js";

const TEX_BASE = "/watchroom/textures/";
const BD_LOGO_URL = "/shelf-bd-logo.png";
const DVD_LOGO_URL = "/shelf-dvd-logo.png";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function toSameOriginPoster(url) {
  if (!url) return "";
  const s = String(url).trim();
  const m = s.match(/^https?:\/\/image\.tmdb\.org\/t\/p\/(w\d+|original)(\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp))$/i);
  if (m) {
    const sz = (m[1] === "w185" || m[1] === "w342" || m[1] === "w500") ? "w780" : m[1];
    return "/api/watch/tmdb-img/" + sz + m[2];
  }
  return s;
}

/* ── 재즈바 2400K 웜 앰버 텅스텐 환경맵 (흰·청백 조명과 과도한 하이라이트 원천 차단) ── */
function buildJazzBarEnv(renderer, isLight) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 256;
  const g = c.getContext("2d");

  const bg = g.createLinearGradient(0, 0, 0, 256);
  if (isLight) {
    bg.addColorStop(0.0, "#dcd1c2");
    bg.addColorStop(0.45, "#b3a492");
    bg.addColorStop(1.0, "#5c5044");
  } else {
    bg.addColorStop(0.0, "#150e09");
    bg.addColorStop(0.38, "#0c0806");
    bg.addColorStop(0.72, "#070504");
    bg.addColorStop(1.0, "#030202");
  }
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 256);

  const warmPool = (cx, cy, rx, ry, col0, col1, alpha) => {
    g.save();
    g.translate(cx, cy);
    g.scale(rx, ry);
    const gr = g.createRadialGradient(0, 0, 0.04, 0, 0, 1);
    gr.addColorStop(0.0, col0);
    gr.addColorStop(0.5, col1);
    gr.addColorStop(1.0, "rgba(0,0,0,0)");
    g.globalAlpha = alpha;
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };

  // 재즈바 에디슨 전구 톤(2300K~2600K 앰버·코냑 골드)만 저강도로 배치 — 흰 반사 0%
  warmPool(256, 34, 170, 36, "#ffb45c", "rgba(218,128,46,0.32)", isLight ? 0.55 : 0.36);
  warmPool(145, 76, 86, 44, "#ffa246", "rgba(185,98,34,0.22)",  isLight ? 0.40 : 0.26);
  warmPool(366, 82, 82, 42, "#f09c48", "rgba(164,88,32,0.18)",  isLight ? 0.36 : 0.22);
  warmPool(256, 128, 120, 32, "#c87d38", "rgba(110,62,24,0.12)", isLight ? 0.22 : 0.16);

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(tex);
  tex.dispose();
  pmrem.dispose();
  return rt;
}

/* ── 실물 Viva Elite / Amaray 케이스 윤곽선 (얇고 절제된 라운드 코너) ── */
function makeCaseShape(w, h, rTop, rBot) {
  const s = new THREE.Shape();
  const hw = w / 2;
  const rt = Math.min(rTop, hw * 0.42, h * 0.22);
  const rb = Math.min(rBot, hw * 0.42, h * 0.22);
  s.moveTo(-hw + rb, 0);
  s.lineTo(hw - rb, 0);
  s.quadraticCurveTo(hw, 0, hw, rb);
  s.lineTo(hw, h - rt);
  s.quadraticCurveTo(hw, h, hw - rt, h);
  s.lineTo(-hw + rt, h);
  s.quadraticCurveTo(-hw, h, -hw, h - rt);
  s.lineTo(-hw, rb);
  s.quadraticCurveTo(-hw, 0, -hw + rb, 0);
  return s;
}

/* ── 포스터 Clearcoat 전용 미세 투명 PP 비닐 주름 NormalMap & RoughnessMap ── */
function makeVinylFilmMaps(variant = 0) {
  const S = 384;
  const hMap = new Float32Array(S * S);

  const p1 = variant * 1.73 + 0.4;
  const p2 = variant * 2.41 + 1.1;
  const p3 = variant * 3.17 + 0.2;
  const diagSign = (variant % 2 === 0) ? 1 : -1;

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      let h =
        Math.sin(u * 4.8 + v * 2.2 * diagSign + p1) * 0.18 +
        Math.sin(u * 10.6 - v * 6.2 * diagSign + p2) * 0.09 +
        Math.cos(v * 8.8 + u * 2.9 + p3) * 0.11;

      const dTR = Math.hypot((u - 0.96) * 1.15, (v - 0.06) * 1.25);
      const foldTR = Math.exp(-dTR * 5.8) * Math.sin((u * 1.4 - v * 1.1) * 32 + p1) * 0.50;

      const dBL = Math.hypot((u - 0.06) * 1.2, (v - 0.92) * 1.2);
      const foldBL = Math.exp(-dBL * 6.4) * Math.sin((u * 1.2 + v * 1.3) * 28 + p2) * 0.34;

      const dBR = Math.hypot((u - 0.93) * 1.2, (v - 0.90) * 1.2);
      const foldBR = Math.exp(-dBR * 6.2) * Math.sin((u * 1.3 - v * 1.2) * 26 + p3) * 0.30;

      const topLip = Math.exp(-v * 26.0) * (0.34 + 0.16 * Math.sin(u * 24.0 + p1));
      const rightSeam = Math.exp(-(1 - u) * 30.0) * (0.30 + 0.14 * Math.sin(v * 36.0 + p2));
      const leftFold = Math.exp(-u * 28.0) * (0.26 + 0.12 * Math.cos(v * 28.0 + p3));
      const micro = Math.sin(u * 40 + v * 18 + p1) * 0.022 + Math.cos(u * 26 - v * 48 + p2) * 0.018;

      hMap[y * S + x] = h + foldTR + foldBL + foldBR + topLip + rightSeam + leftFold + micro;
    }
  }

  const nCan = document.createElement("canvas");
  nCan.width = S; nCan.height = S;
  const nCtx = nCan.getContext("2d");
  const nImg = nCtx.createImageData(S, S);

  const rCan = document.createElement("canvas");
  rCan.width = S; rCan.height = S;
  const rCtx = rCan.getContext("2d");
  const rImg = rCtx.createImageData(S, S);

  const strength = 2.0;
  for (let y = 0; y < S; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(S - 1, y + 1);
    for (let x = 0; x < S; x++) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(S - 1, x + 1);
      const dx = (hMap[y * S + xp] - hMap[y * S + xm]) * strength;
      const dy = (hMap[yp * S + x] - hMap[ym * S + x]) * strength;
      const inv = 1.0 / Math.hypot(dx, dy, 1.0);
      const idx = (y * S + x) * 4;
      nImg.data[idx]     = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round(( inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;

      // 은은한 세미매트 비닐 거칠기 (88~148/255) -> 눈부신 거울 반사 없이 부드러운 재즈바 윤기만 남김
      const slope = Math.min(1, Math.hypot(dx, dy) * 0.75);
      const grain = Math.abs(Math.sin(x * 12.9898 + y * 78.233 + variant) * 43758.5453) % 1;
      const rough = Math.round(clamp(92 + slope * 38 + grain * 18, 78, 165));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normal = new THREE.CanvasTexture(nCan);
  normal.needsUpdate = true;
  const rough = new THREE.CanvasTexture(rCan);
  rough.needsUpdate = true;
  return { normal, rough };
}

/* ── 사출 성형 플라스틱 미세 질감 노멀맵 (애니풍 매끈한 CG 플라스틱 느낌 제거) ── */
function makePlasticStippleMaps(fine = true) {
  const S = 256;
  const hMap = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) {
    const x = i % S, y = (i / S) | 0;
    const n1 = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    const n2 = Math.abs(Math.sin((x >> 1) * 39.346 + (y >> 1) * 11.135) * 24634.6345) % 1;
    hMap[i] = fine ? (n1 * 0.45 + n2 * 0.55) : (n1 * 0.35 + n2 * 0.65);
  }
  const nCan = document.createElement("canvas");
  nCan.width = S; nCan.height = S;
  const nCtx = nCan.getContext("2d");
  const nImg = nCtx.createImageData(S, S);
  const str = fine ? 0.65 : 1.5;
  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) & (S - 1), yp = (y + 1) & (S - 1);
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) & (S - 1), xp = (x + 1) & (S - 1);
      const dx = (hMap[y * S + xp] - hMap[y * S + xm]) * str;
      const dy = (hMap[yp * S + x] - hMap[ym * S + x]) * str;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const idx = (y * S + x) * 4;
      nImg.data[idx]     = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  const tex = new THREE.CanvasTexture(nCan);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(fine ? 7 : 9, fine ? 9 : 11);
  return tex;
}

/* ── 상단 몰딩 헤더 (차분한 음각 윤곽 + 절제된 은박 로고, 과한 흰 글로우 제거) ── */
function makeHeaderMoldTexture(style, logoImg) {
  const W = 512, H = 96;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.clearRect(0, 0, W, H);

  if (style === "bluray") {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.0, "rgba(74,132,208,0.14)");
    bg.addColorStop(0.22, "rgba(18,62,132,0.12)");
    bg.addColorStop(0.65, "rgba(6,24,62,0.28)");
    bg.addColorStop(1.0, "rgba(4,16,44,0.42)");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // 얇고 차분한 Viva Elite 안쪽 립 라인
    g.strokeStyle = "rgba(145,186,232,0.16)";
    g.lineWidth = 1.6;
    g.beginPath();
    g.roundRect(14, 10, W - 28, H - 18, [18, 18, 3, 3]);
    g.stroke();

    // 투명 포켓 절개 홈
    g.fillStyle = "rgba(0,6,20,0.62)";
    g.fillRect(10, H - 4, W - 20, 2.2);
    g.fillStyle = "rgba(160,196,235,0.18)";
    g.fillRect(10, H - 2, W - 20, 1.2);
  } else if (style === "dvd") {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.0, "rgba(255,235,210,0.03)");
    bg.addColorStop(0.6, "rgba(0,0,0,0.12)");
    bg.addColorStop(1.0, "rgba(0,0,0,0.32)");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(0,0,0,0.65)";
    g.fillRect(10, H - 4, W - 20, 2);
    g.fillStyle = "rgba(255,230,200,0.07)";
    g.fillRect(10, H - 2, W - 20, 1);
  }

  if (logoImg) {
    const lw = style === "dvd" ? 126 : 120;
    const lh = lw * (logoImg.naturalHeight / Math.max(1, logoImg.naturalWidth));
    const lx = (W - lw) / 2;
    const ly = (H - lh) / 2 - 2;
    g.save();
    g.shadowColor = "rgba(0,0,0,0.75)";
    g.shadowBlur = 3;
    g.shadowOffsetY = 1.5;
    // 재즈바 조명 아래 자연스럽게 묻히도록 82% 은박 톤으로 절제
    g.globalAlpha = 0.82;
    g.drawImage(logoImg, lx, ly, lw, lh);
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ── 포스터 종이 엣지 음영 (포켓 내부 자연스러운 깊이감, 흰 사선 번들거림 제거) ── */
function makeSleeveEdgeOverlayTex(style) {
  const W = 256, H = 384;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.clearRect(0, 0, W, H);

  // 상단 포켓 절개부 아래 깊은 그림자
  const topSh = g.createLinearGradient(0, 0, 0, 24);
  topSh.addColorStop(0, "rgba(0,0,0,0.44)");
  topSh.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = topSh;
  g.fillRect(0, 0, W, 24);

  // 좌측 힌지 안쪽 골 그림자
  const leftSh = g.createLinearGradient(0, 0, 20, 0);
  leftSh.addColorStop(0.0, "rgba(0,0,0,0.48)");
  leftSh.addColorStop(0.32, "rgba(0,0,0,0.16)");
  leftSh.addColorStop(1.0, "rgba(0,0,0,0)");
  g.fillStyle = leftSh;
  g.fillRect(0, 0, 20, H);

  // 우측 포켓 테두리 미세 그림자
  const rightSh = g.createLinearGradient(W - 14, 0, W, 0);
  rightSh.addColorStop(0.0, "rgba(0,0,0,0)");
  rightSh.addColorStop(1.0, "rgba(0,0,0,0.38)");
  g.fillStyle = rightSh;
  g.fillRect(W - 14, 0, 14, H);

  // 하단 케이스 턱 그림자
  const botSh = g.createLinearGradient(0, H - 18, 0, H);
  botSh.addColorStop(0, "rgba(0,0,0,0)");
  botSh.addColorStop(1, "rgba(0,0,0,0.42)");
  g.fillStyle = botSh;
  g.fillRect(0, H - 18, W, 18);

  if (style === "bluray") {
    const edgeTint = g.createLinearGradient(0, 0, 10, 0);
    edgeTint.addColorStop(0, "rgba(18,68,145,0.22)");
    edgeTint.addColorStop(1, "rgba(18,68,145,0)");
    g.fillStyle = edgeTint;
    g.fillRect(0, 0, 10, H);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowWashTex() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const g = c.getContext("2d");
  // 재즈바 2400K 웜 앰버 다운라이트 풀
  const gr = g.createRadialGradient(128, 22, 6, 128, 128, 138);
  gr.addColorStop(0.0, "rgba(255,184,96,0.92)");
  gr.addColorStop(0.30, "rgba(235,142,58,0.40)");
  gr.addColorStop(0.64, "rgba(176,92,32,0.11)");
  gr.addColorStop(1.0, "rgba(120,58,18,0.0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeContactAOTex() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 10, 64, 64, 62);
  gr.addColorStop(0.0, "rgba(0,0,0,0.92)");
  gr.addColorStop(0.50, "rgba(0,0,0,0.58)");
  gr.addColorStop(0.80, "rgba(0,0,0,0.16)");
  gr.addColorStop(1.0, "rgba(0,0,0,0.0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeTypoCoverCanvas(film, w = 512, h = 720) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const bg = (film && film.bg) || "#1a191c";
  const fg = (film && film.fg) || "#ede7dc";
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, bg);
  gr.addColorStop(1, "#090809");
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);

  g.strokeStyle = "rgba(255,235,205,0.14)";
  g.lineWidth = 3;
  g.strokeRect(24, 24, w - 48, h - 48);

  g.fillStyle = "rgba(255,235,205,0.44)";
  g.font = "600 20px Archivo, 'Noto Sans KR', sans-serif";
  g.textAlign = "center";
  g.fillText(String((film && film.year) || ""), w / 2, 76);

  const title = String((film && film.ko) || "");
  g.fillStyle = fg;
  const fs = title.length > 14 ? 34 : title.length > 8 ? 44 : 54;
  g.font = `800 ${fs}px 'Noto Sans KR', sans-serif`;
  const words = title.split(" ");
  const lines = [];
  let cur = "";
  for (const wd of words) {
    const nxt = cur ? cur + " " + wd : wd;
    if (g.measureText(nxt).width > w - 88 && cur) {
      lines.push(cur);
      cur = wd;
    } else cur = nxt;
  }
  if (cur) lines.push(cur);
  const lh = fs * 1.28;
  const sy = h * 0.48 - ((lines.length - 1) * lh) / 2;
  lines.slice(0, 4).forEach((ln, idx) => g.fillText(ln, w / 2, sy + idx * lh));

  if (film && film.dir) {
    g.fillStyle = "rgba(255,235,205,0.54)";
    g.font = "500 22px 'Noto Sans KR', sans-serif";
    g.fillText(String(film.dir), w / 2, h - 68);
  }
  return c;
}

function sampleMoodColor(img, fallbackHex) {
  try {
    const c = document.createElement("canvas");
    c.width = 16; c.height = 24;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, 16, 24);
    const d = g.getImageData(0, 0, 16, 24).data;
    let r = 0, gr = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const rr = d[i], gg = d[i + 1], bb = d[i + 2];
      const lum = 0.299 * rr + 0.587 * gg + 0.114 * bb;
      if (lum > 18 && lum < 235) { r += rr; gr += gg; b += bb; n++; }
    }
    if (n > 8) {
      const rr = Math.round((r / n) * 0.46);
      const gg = Math.round((gr / n) * 0.46);
      const bb = Math.round((b / n) * 0.46);
      return `rgb(${rr},${gg},${bb})`;
    }
  } catch (e) {}
  return fallbackHex || "#1a1b20";
}

function makeSpineTexture(film, caseStyle, moodBg, logoImg) {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 768;
  const g = c.getContext("2d");

  const base = moodBg || (film && film.bg) || "#1a1b20";
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 768);

  const cyl = g.createLinearGradient(0, 0, 128, 0);
  cyl.addColorStop(0.0, "rgba(0,0,0,0.54)");
  cyl.addColorStop(0.18, "rgba(255,220,180,0.06)");
  cyl.addColorStop(0.50, "rgba(255,220,180,0.01)");
  cyl.addColorStop(0.82, "rgba(0,0,0,0.22)");
  cyl.addColorStop(1.0, "rgba(0,0,0,0.60)");
  g.fillStyle = cyl;
  g.fillRect(0, 0, 128, 768);

  if (caseStyle === "bluray") {
    const hd = g.createLinearGradient(0, 0, 0, 96);
    hd.addColorStop(0, "#123c7a");
    hd.addColorStop(1, "#081f48");
    g.fillStyle = hd;
    g.fillRect(0, 0, 128, 92);
    g.fillStyle = "rgba(155,196,240,0.22)";
    g.fillRect(0, 91, 128, 2);
  } else if (caseStyle === "dvd") {
    g.fillStyle = "#101115";
    g.fillRect(0, 0, 128, 86);
    g.fillStyle = "rgba(255,235,205,0.10)";
    g.fillRect(0, 85, 128, 2);
  }

  g.save();
  g.translate(64, 412);
  g.rotate(Math.PI / 2);
  g.fillStyle = "#ece6dc";
  const title = String((film && film.ko) || "");
  const fs = title.length > 16 ? 26 : title.length > 10 ? 31 : 36;
  g.font = `700 ${fs}px 'Noto Sans KR', sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "rgba(0,0,0,0.72)";
  g.shadowBlur = 4;
  g.fillText(title.slice(0, 22), 0, 0, 500);
  g.restore();

  g.fillStyle = "rgba(0,0,0,0.40)";
  g.fillRect(0, 672, 128, 96);
  g.fillStyle = "rgba(255,235,205,0.12)";
  g.fillRect(14, 672, 100, 1.5);

  if (logoImg && (caseStyle === "bluray" || caseStyle === "dvd")) {
    const lw = caseStyle === "dvd" ? 76 : 72;
    const lh = lw * (logoImg.naturalHeight / Math.max(1, logoImg.naturalWidth));
    g.save();
    g.globalAlpha = 0.80;
    g.drawImage(logoImg, (128 - lw) / 2, 718 - lh / 2, lw, lh);
    g.restore();
  } else {
    g.fillStyle = "rgba(235,228,216,0.70)";
    g.font = "700 20px Archivo, sans-serif";
    g.textAlign = "center";
    g.fillText(String((film && film.year) || "ARC"), 64, 728);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

class PhotorealShelf3D {
  constructor(mountEl, callbacks) {
    this.mount = mountEl;
    this.cb = callbacks || {};
    this.view = "face";
    this.caseStyle = "bluray";
    this.items = [];
    this.selectedId = null;
    this.removeMode = false;
    this.isLight = false;
    this.disposed = false;

    this.texLoader = new THREE.TextureLoader();
    this.texLoader.setCrossOrigin("anonymous");
    this.posterCache = new Map();
    this.pbrCache = new Map();
    this.logoImg = { bluray: null, dvd: null };
    this.headerTex = { bluray: null, dvd: null };
    this.caseGeos = {};

    this.cases = [];
    this.cabinetGroup = new THREE.Group();
    this.casesGroup = new THREE.Group();
    this.lightsGroup = new THREE.Group();

    this.hovered = null;
    this.pointerNDC = new THREE.Vector2(99, 99);
    this.pointerInside = false;
    this.camParallax = { tx: 0, ty: 0, cx: 0, cy: 0 };
    this.raycaster = new THREE.Raycaster();
    this.dragState = null;

    this._initGL();
    this._initCaseAssets();
    this._loadBrandLogos();
    this._bindEvents();
    this._loop();
  }

  _initGL() {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "shelf3d-canvas";
    this.mount.innerHTML = "";
    this.mount.appendChild(this.canvas);

    // 재즈바 렌즈 비네팅 오버레이
    const vig = document.createElement("div");
    vig.className = "shelf3d-vig";
    vig.setAttribute("aria-hidden", "true");
    this.mount.appendChild(vig);

    this.tipEl = document.createElement("div");
    this.tipEl.className = "shelf3d-tip";
    this.tipEl.hidden = true;
    this.mount.appendChild(this.tipEl);

    const r = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.98;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = r;
    this.maxAniso = Math.min(8, r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 4);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050404);
    this.envRT = buildJazzBarEnv(r, false);
    this.scene.environment = this.envRT.texture;
    if (typeof this.scene.environmentIntensity === "number") {
      this.scene.environmentIntensity = 0.34;
    }

    this.camera = new THREE.PerspectiveCamera(22, 1.2, 0.1, 80);
    this.camBase = new THREE.Vector3(0, 0, 14);
    this.camTarget = new THREE.Vector3(0, 0, 0);

    // ── 재즈바 2400K 웜 앰버 조명 리그 (흰 조명·정면 눈부심 반사 완전 제거) ──
    this.ambLight = new THREE.AmbientLight(0xffcb94, 0.20);
    this.hemiLight = new THREE.HemisphereLight(0xffb466, 0x100a07, 0.24);

    // 위쪽·측면에서 가파르게 내려오는 웜 앰버 키 라이트 (정면 반사 방지 + 깊은 목재/케이스 음영)
    this.keyLight = new THREE.DirectionalLight(0xffa44c, 0.62);
    this.keyLight.position.set(-2.2, 7.8, 4.2);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1.0;
    this.keyLight.shadow.camera.far = 28.0;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.022;
    this.keyLight.shadow.radius = 3.8;

    // 반대편 아주 약한 코냑 앰버 바운스 (그림자 속 디테일만 은은히 살림)
    this.fillLight = new THREE.DirectionalLight(0xd48542, 0.18);
    this.fillLight.position.set(5.4, 2.2, 4.6);

    this.scene.add(
      this.ambLight,
      this.hemiLight,
      this.keyLight,
      this.keyLight.target,
      this.fillLight,
      this.cabinetGroup,
      this.casesGroup,
      this.lightsGroup
    );

    this.glowWashTex = makeGlowWashTex();
    this.contactAOTex = makeContactAOTex();

    // 재즈바 라운지와 동일한 훈제 월넛 · 다크 우드 · 빈티지 브라스 1024px PBR 재질
    this.matWalnut = this._makePbrWood("lounge/walnut", {
      color: 0xa67c5a, roughness: 0.56, metalness: 0.04, normal: 0.68, clearcoat: 0.08, clearcoatRoughness: 0.52, repeat: [2.2, 0.65],
    });
    this.matFrameWood = this._makePbrWood("cinema/dark_wood", {
      color: 0x745640, roughness: 0.68, metalness: 0.03, normal: 0.58, clearcoat: 0.04, clearcoatRoughness: 0.62, repeat: [1.4, 1.8],
    });
    this.matBackWood = this._makePbrWood("cinema/dark_wood", {
      color: 0x4c372a, roughness: 0.78, metalness: 0.02, normal: 0.50, clearcoat: 0.0, clearcoatRoughness: 0.8, repeat: [2.5, 2.2],
    });
    this.matBrass = this._makePbrWood("cinema/brushed_metal", {
      color: 0xb88b48, roughness: 0.34, metalness: 0.82, normal: 0.28, clearcoat: 0.10, clearcoatRoughness: 0.36, repeat: [3.0, 0.3],
    });
    // 재즈바 에디슨 웜 앰버 LED 바 (기존 눈부신 흰색 제거)
    this.matLed = new THREE.MeshBasicMaterial({ color: 0xffb866 });
  }

  _initCaseAssets() {
    this.fineStipple = makePlasticStippleMaps(true);
    this.coarseStipple = makePlasticStippleMaps(false);
    this.vinylVariants = [0, 1, 2, 3].map((v) => makeVinylFilmMaps(v));
    this.edgeOverlay = {
      bluray: makeSleeveEdgeOverlayTex("bluray"),
      dvd: makeSleeveEdgeOverlayTex("dvd"),
      clear: makeSleeveEdgeOverlayTex("clear"),
    };
    this.headerTex.bluray = makeHeaderMoldTexture("bluray", null);
    this.headerTex.dvd = makeHeaderMoldTexture("dvd", null);

    // 1. 실사 재즈바 톤 딥 미드나잇 코발트 블루레이 PP 쉘
    //    (밝은 만화풍 파랑/과한 거울 광택 제거 → 깊고 차분한 반투명 사파이어 + 미세 사출 질감)
    this.matBluOuter = new THREE.MeshPhysicalMaterial({
      color: 0x0d336e,
      roughness: 0.38,
      metalness: 0.02,
      transparent: true,
      opacity: 0.86,
      specularIntensity: 0.42,
      clearcoat: 0.30,
      clearcoatRoughness: 0.28,
      normalMap: this.fineStipple,
      normalScale: new THREE.Vector2(0.12, 0.12),
      envMapIntensity: 0.42,
    });
    this.matBluInner = new THREE.MeshPhysicalMaterial({
      color: 0x05122b,
      roughness: 0.58,
      metalness: 0.02,
      specularIntensity: 0.22,
      clearcoat: 0.08,
      envMapIntensity: 0.25,
    });

    // 2. 실물 매트 페블 Amaray 차콜 블랙 DVD 쉘
    this.matDvdOuter = new THREE.MeshPhysicalMaterial({
      color: 0x111216,
      roughness: 0.68,
      metalness: 0.02,
      specularIntensity: 0.26,
      clearcoat: 0.08,
      clearcoatRoughness: 0.48,
      normalMap: this.coarseStipple,
      normalScale: new THREE.Vector2(0.28, 0.28),
      envMapIntensity: 0.30,
    });

    // 3. 실물 스모크 클리어 Criterion 아크릴 쉘
    this.matClearOuter = new THREE.MeshPhysicalMaterial({
      color: 0xd8d0c4,
      roughness: 0.18,
      metalness: 0.02,
      transparent: true,
      opacity: 0.22,
      specularIntensity: 0.50,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.52,
      depthWrite: false,
    });
    this.matClearInner = new THREE.MeshPhysicalMaterial({
      color: 0x101115,
      roughness: 0.56,
      metalness: 0.02,
      envMapIntensity: 0.28,
    });

    this.matSeam = new THREE.MeshStandardMaterial({ color: 0x040508, roughness: 0.90, metalness: 0.0 });
    this.matContact = new THREE.MeshBasicMaterial({
      map: this.contactAOTex,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });

    // 4. 얇고 정교한 실물 베벨 케이스 3D 지오메트리 (과장된 만화풍 두꺼운 베벨 축소)
    const buildShellGeos = (W, H, D, rTop, rBot, bevT, bevS) => {
      const innerD = Math.max(0.02, D - bevT * 2);
      const outerShape = makeCaseShape(W - bevS * 2, H - bevS * 2, rTop, rBot);
      const outerGeo = new THREE.ExtrudeGeometry(outerShape, {
        depth: innerD,
        bevelEnabled: true,
        bevelThickness: bevT,
        bevelSize: bevS,
        bevelSegments: 4,
        curveSegments: 14,
      });
      outerGeo.translate(0, bevS, -innerD / 2);
      outerGeo.userData.sharedGeo = true;

      const coreShape = makeCaseShape(W - 0.088, H - 0.088, Math.max(0.02, rTop - 0.024), Math.max(0.014, rBot - 0.016));
      const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
        depth: Math.max(0.02, D - 0.048),
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 2,
        curveSegments: 10,
      });
      coreGeo.translate(0, 0.044, -(D - 0.048) / 2);
      coreGeo.userData.sharedGeo = true;

      return { W, H, D, outerGeo, coreGeo };
    };

    this.caseGeos.bluray = buildShellGeos(1.44, 1.82, 0.156, 0.072, 0.036, 0.012, 0.010);
    this.caseGeos.dvd    = buildShellGeos(1.44, 1.98, 0.166, 0.034, 0.028, 0.011, 0.009);
    this.caseGeos.clear  = buildShellGeos(1.44, 1.82, 0.150, 0.036, 0.032, 0.012, 0.010);
  }

  _loadTex(path, isColor, repeat) {
    const key = path + "|" + (isColor ? "c" : "d") + "|" + (repeat ? repeat.join(",") : "");
    if (this.pbrCache.has(key)) return this.pbrCache.get(key);
    const t = this.texLoader.load(TEX_BASE + path);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (repeat) t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = this.maxAniso;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    this.pbrCache.set(key, t);
    return t;
  }

  _makePbrWood(prefix, o) {
    return new THREE.MeshPhysicalMaterial({
      color: o.color,
      map: this._loadTex(prefix + "_albedo.jpg", true, o.repeat),
      normalMap: this._loadTex(prefix + "_normal.jpg", false, o.repeat),
      normalScale: new THREE.Vector2(o.normal, o.normal),
      roughnessMap: this._loadTex(prefix + "_rough.jpg", false, o.repeat),
      aoMap: this._loadTex(prefix + "_ao.jpg", false, o.repeat),
      aoMapIntensity: 0.72,
      roughness: o.roughness,
      metalness: o.metalness,
      clearcoat: o.clearcoat || 0,
      clearcoatRoughness: o.clearcoatRoughness || 0.5,
      envMapIntensity: 0.45,
    });
  }

  _loadBrandLogos() {
    const loadLogo = (key, url) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        this.logoImg[key] = img;
        const nextHdr = makeHeaderMoldTexture(key, img);
        nextHdr.anisotropy = this.maxAniso;
        if (this.headerTex[key]) this.headerTex[key].dispose();
        this.headerTex[key] = nextHdr;

        this.cases.forEach((c) => {
          if (c.headerMat && c.caseStyle === key) {
            c.headerMat.map = nextHdr;
            c.headerMat.needsUpdate = true;
          }
          if (c.spineMat && c.caseStyle === key) {
            const nt = makeSpineTexture(c.film, c.caseStyle, c.moodBg, img);
            if (c.spineMat.map) c.spineMat.map.dispose();
            c.spineMat.map = nt;
            c.spineMat.needsUpdate = true;
          }
        });
      };
      img.src = url;
    };
    loadLogo("bluray", BD_LOGO_URL);
    loadLogo("dvd", DVD_LOGO_URL);
  }

  setLightMode(isLight) {
    const next = !!isLight;
    if (this.isLight === next) return;
    this.isLight = next;
    this.scene.background.setHex(next ? 0xebe6de : 0x050404);
    if (this.envRT) this.envRT.dispose();
    this.envRT = buildJazzBarEnv(this.renderer, next);
    this.scene.environment = this.envRT.texture;
    if (typeof this.scene.environmentIntensity === "number") {
      this.scene.environmentIntensity = next ? 0.55 : 0.34;
    }
    this.ambLight.intensity = next ? 0.48 : 0.20;
    this.hemiLight.intensity = next ? 0.46 : 0.24;
    this.keyLight.intensity = next ? 0.95 : 0.62;
    this.renderer.toneMappingExposure = next ? 1.06 : 0.98;
  }

  _isSharedMat(m) {
    return (
      m === this.matBluOuter || m === this.matBluInner ||
      m === this.matDvdOuter || m === this.matClearOuter || m === this.matClearInner ||
      m === this.matSeam || m === this.matContact
    );
  }

  _clearGroup(grp, keepSharedMats = true) {
    while (grp.children.length) {
      const ch = grp.children.pop();
      ch.traverse((obj) => {
        if (obj.geometry && !obj.userData.sharedGeo) obj.geometry.dispose();
        if (obj.material && !keepSharedMats) {
          const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
          ms.forEach((m) => {
            if (this._isSharedMat(m)) return;
            m.dispose();
          });
        }
      });
    }
  }

  _loadPosterForCase(c, url) {
    const proxied = toSameOriginPoster(url);
    if (!proxied) return;
    const applyImg = (entry) => {
      if (this.disposed || !c.alive) return;
      c.moodBg = entry.mood;
      if (c.coverMat) {
        c.coverMat.map = entry.tex;
        c.coverMat.needsUpdate = true;
      }
      if (c.spineMat) {
        const st = makeSpineTexture(c.film, c.caseStyle, entry.mood, this.logoImg[c.caseStyle]);
        if (c.spineMat.map) c.spineMat.map.dispose();
        c.spineMat.map = st;
        c.spineMat.needsUpdate = true;
      }
    };

    const cached = this.posterCache.get(proxied);
    if (cached && cached.ready) {
      applyImg(cached);
      return;
    }
    if (cached && cached.waiters) {
      cached.waiters.push(applyImg);
      return;
    }
    const rec = { ready: false, tex: null, mood: null, img: null, waiters: [applyImg] };
    this.posterCache.set(proxied, rec);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.maxAniso;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      rec.tex = tex;
      rec.img = img;
      rec.mood = sampleMoodColor(img, c.film && c.film.bg);
      rec.ready = true;
      const ws = rec.waiters;
      rec.waiters = null;
      ws.forEach((fn) => fn(rec));
    };
    img.onerror = () => {
      this.posterCache.delete(proxied);
    };
    img.src = proxied;
  }

  _buildFaceCase(film, style, posterUrl, slotIdx) {
    const isDvd = style === "dvd";
    const isClear = style === "clear";
    const spec = this.caseGeos[style] || this.caseGeos.bluray;
    const { W, H, D, outerGeo, coreGeo } = spec;
    const frontZ = D / 2;
    const headH = isClear ? 0.0 : (isDvd ? 0.195 : 0.215);

    const g = new THREE.Group();

    // 1. 내부 어두운 트레이 코어
    if (!isDvd) {
      const core = new THREE.Mesh(coreGeo, isClear ? this.matClearInner : this.matBluInner);
      core.castShadow = true;
      core.receiveShadow = true;
      g.add(core);
    }

    // 2. 얇은 실물 베벨 사출 쉘
    const shellMat = isDvd ? this.matDvdOuter : (isClear ? this.matClearOuter : this.matBluOuter);
    const shell = new THREE.Mesh(outerGeo, shellMat);
    shell.castShadow = true;
    shell.receiveShadow = true;
    g.add(shell);

    // 3. 우측 클램쉘 개폐 틈
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.008, H - 0.12, 0.016), this.matSeam);
    seam.position.set(W / 2 + 0.001, H / 2, 0);
    g.add(seam);

    // 4. 상단 몰딩 헤더 (절제된 로고 & 포켓 립)
    let headerMat = null;
    if (style === "bluray" || style === "dvd") {
      headerMat = new THREE.MeshPhysicalMaterial({
        map: this.headerTex[style],
        transparent: true,
        roughness: style === "bluray" ? 0.36 : 0.62,
        metalness: 0.04,
        specularIntensity: 0.32,
        clearcoat: style === "bluray" ? 0.24 : 0.08,
        clearcoatRoughness: 0.32,
        envMapIntensity: 0.36,
        depthWrite: false,
      });
      const hdrMesh = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.036, headH), headerMat);
      hdrMesh.position.set(0, H - headH / 2 - 0.008, frontZ + 0.0022);
      g.add(hdrMesh);
    }

    // 5. 실물 오프셋 인쇄 종이 + 물리 Clearcoat 투명 PP 비닐 슬리브 (일체형)
    //    별도 흰 반투명 비닐 면을 덮지 않고 clearcoatNormalMap으로 처리 -> 뿌연 흰 막/과반사 0%
    const marginL = isClear ? 0.032 : 0.056;
    const marginR = isClear ? 0.032 : 0.036;
    const marginB = isClear ? 0.032 : 0.038;
    const marginT = isClear ? 0.032 : (headH + 0.008);
    const artW = W - marginL - marginR;
    const artH = H - marginT - marginB;
    const artCX = (marginL - marginR) * 0.5;
    const artCY = marginB + artH * 0.5;

    const fallbackTex = new THREE.CanvasTexture(makeTypoCoverCanvas(film));
    fallbackTex.colorSpace = THREE.SRGBColorSpace;
    fallbackTex.anisotropy = this.maxAniso;

    const vMaps = this.vinylVariants[slotIdx % this.vinylVariants.length];
    const coverMat = new THREE.MeshPhysicalMaterial({
      map: fallbackTex,
      roughness: 0.68,
      metalness: 0.0,
      specularIntensity: 0.30,
      clearcoat: 0.36,
      clearcoatRoughness: 0.26,
      clearcoatNormalMap: vMaps.normal,
      clearcoatNormalScale: new THREE.Vector2(0.24, 0.24),
      clearcoatRoughnessMap: vMaps.rough,
      envMapIntensity: 0.34,
    });
    const coverMesh = new THREE.Mesh(new THREE.PlaneGeometry(artW, artH), coverMat);
    coverMesh.position.set(artCX, artCY, frontZ + 0.0018);
    coverMesh.receiveShadow = true;
    g.add(coverMesh);

    // 6. 종이 포스터 가장자리 포켓 음영 (안쪽으로 살짝 들어간 입체감)
    const edgeMat = new THREE.MeshBasicMaterial({
      map: this.edgeOverlay[style] || this.edgeOverlay.bluray,
      transparent: true,
      depthWrite: false,
    });
    const edgeMesh = new THREE.Mesh(new THREE.PlaneGeometry(artW, artH), edgeMat);
    edgeMesh.position.set(artCX, artCY, frontZ + 0.0032);
    g.add(edgeMesh);

    // 7. 좌측 리빙 힌지 접힘 홈
    if (!isClear) {
      const hingeLine = new THREE.Mesh(
        new THREE.PlaneGeometry(0.012, H - 0.12),
        new THREE.MeshBasicMaterial({
          color: style === "bluray" ? 0x030e26 : 0x040507,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        })
      );
      hingeLine.position.set(-W / 2 + 0.042, H / 2, frontZ + 0.0036);
      g.add(hingeLine);
    }

    // 8. 좌측 책등 인쇄 스트립
    const spineTex = makeSpineTexture(film, style, film && film.bg, this.logoImg[style]);
    const spineMat = new THREE.MeshPhysicalMaterial({
      map: spineTex,
      roughness: 0.54,
      specularIntensity: 0.28,
      clearcoat: 0.22,
      clearcoatRoughness: 0.34,
      envMapIntensity: 0.32,
    });
    const spineStrip = new THREE.Mesh(new THREE.PlaneGeometry(D - 0.036, H - 0.12), spineMat);
    spineStrip.rotation.y = -Math.PI / 2;
    spineStrip.position.set(-W / 2 - 0.001, H / 2, 0);
    g.add(spineStrip);

    // 9. 선반 위 실물 접촉 AO 그림자
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.18, D * 3.6), this.matContact);
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(0, 0.003, 0.012);
    g.add(ao);

    // 10. 레이캐스팅 히트박스
    const hitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.06, H + 0.04, D + 0.14),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = H / 2;
    g.add(hitMesh);

    const rec = {
      id: film.id,
      film,
      caseStyle: style,
      group: g,
      hitMesh,
      coverMat,
      spineMat,
      headerMat,
      moodBg: film.bg || "#1a1b20",
      alive: true,
    };
    hitMesh.userData.caseRec = rec;
    if (posterUrl) this._loadPosterForCase(rec, posterUrl);
    return rec;
  }

  _buildSpineCase(film, style, posterUrl, hJitter, slotIdx) {
    const isDvd = style === "dvd";
    const isClear = style === "clear";
    const SW = isDvd ? 0.235 : 0.215;
    const SH = (isDvd ? 1.94 : 1.80) + hJitter;
    const SD = 1.44;

    const g = new THREE.Group();
    const shellMat = isDvd ? this.matDvdOuter : (isClear ? this.matClearInner : this.matBluInner);

    const body = new THREE.Mesh(new THREE.BoxGeometry(SW, SH, SD), shellMat);
    body.position.set(0, SH / 2, -SD / 2);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const vMaps = this.vinylVariants[slotIdx % this.vinylVariants.length];
    const spineTex = makeSpineTexture(film, style, film && film.bg, this.logoImg[style]);
    const spineMat = new THREE.MeshPhysicalMaterial({
      map: spineTex,
      roughness: 0.62,
      metalness: 0.0,
      specularIntensity: 0.28,
      clearcoat: 0.26,
      clearcoatRoughness: 0.30,
      clearcoatNormalMap: vMaps.normal,
      clearcoatNormalScale: new THREE.Vector2(0.18, 0.18),
      envMapIntensity: 0.32,
    });
    const front = new THREE.Mesh(new THREE.PlaneGeometry(SW * 0.94, SH - 0.02), spineMat);
    front.position.set(0, SH / 2, 0.002);
    g.add(front);

    const fallbackTex = new THREE.CanvasTexture(makeTypoCoverCanvas(film, 256, 360));
    fallbackTex.colorSpace = THREE.SRGBColorSpace;
    const coverMat = new THREE.MeshPhysicalMaterial({
      map: fallbackTex,
      roughness: 0.62,
      clearcoat: 0.18,
      envMapIntensity: 0.30,
    });
    const sideArt = new THREE.Mesh(new THREE.PlaneGeometry(SD - 0.08, SH - 0.16), coverMat);
    sideArt.rotation.y = Math.PI / 2;
    sideArt.position.set(SW / 2 + 0.003, SH / 2 - 0.04, -SD / 2);
    g.add(sideArt);

    const hitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(SW + 0.01, SH + 0.04, SD + 0.08),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.set(0, SH / 2, -SD / 2);
    g.add(hitMesh);

    const rec = {
      id: film.id,
      film,
      caseStyle: style,
      group: g,
      hitMesh,
      coverMat,
      spineMat,
      headerMat: null,
      moodBg: film.bg || "#1a1b20",
      alive: true,
    };
    hitMesh.userData.caseRec = rec;
    if (posterUrl) this._loadPosterForCase(rec, posterUrl);
    return rec;
  }

  _buildCabinetArchitecture(rows, cabW, rowH, bayDepth) {
    this._clearGroup(this.cabinetGroup, true);
    this._clearGroup(this.lightsGroup, true);

    const plankT = 0.14;
    const sideT = 0.22;
    const topT = 0.22;
    const botT = 0.18;
    const totalH = rows * rowH + topT + botT;
    const topY = totalH / 2;
    const botY = -totalH / 2;
    const backZ = -bayDepth * 0.5;
    const frontZ = bayDepth * 0.5;

    const backPanel = new THREE.Mesh(new THREE.BoxGeometry(cabW, totalH, 0.10), this.matBackWood);
    backPanel.position.set(0, 0, backZ - 0.05);
    backPanel.receiveShadow = true;
    this.cabinetGroup.add(backPanel);

    const slatCount = Math.max(12, Math.floor(cabW / 0.24));
    const slatGeo = new THREE.BoxGeometry(0.14, totalH - topT - botT, 0.055);
    const slats = new THREE.InstancedMesh(slatGeo, this.matFrameWood, slatCount);
    slats.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < slatCount; i++) {
      const frac = (i + 0.5) / slatCount - 0.5;
      dummy.position.set(frac * (cabW - sideT * 2.1), 0, backZ + 0.028);
      dummy.updateMatrix();
      slats.setMatrixAt(i, dummy.matrix);
    }
    slats.instanceMatrix.needsUpdate = true;
    this.cabinetGroup.add(slats);

    const leftSide = new THREE.Mesh(new THREE.BoxGeometry(sideT, totalH, bayDepth + 0.12), this.matFrameWood);
    leftSide.position.set(-cabW / 2 - sideT / 2, 0, 0.04);
    leftSide.castShadow = true; leftSide.receiveShadow = true;
    const rightSide = leftSide.clone();
    rightSide.position.x = cabW / 2 + sideT / 2;
    this.cabinetGroup.add(leftSide, rightSide);

    const topCap = new THREE.Mesh(new THREE.BoxGeometry(cabW + sideT * 2 + 0.14, topT, bayDepth + 0.24), this.matFrameWood);
    topCap.position.set(0, topY - topT / 2, 0.08);
    topCap.castShadow = true; topCap.receiveShadow = true;
    this.cabinetGroup.add(topCap);

    const botBase = new THREE.Mesh(new THREE.BoxGeometry(cabW + sideT * 2 + 0.10, botT, bayDepth + 0.18), this.matFrameWood);
    botBase.position.set(0, botY + botT / 2, 0.06);
    botBase.receiveShadow = true;
    this.cabinetGroup.add(botBase);

    const shelfTopYs = [];
    for (let r = 0; r < rows; r++) {
      const bayTopY = topY - topT - r * rowH;
      const bayBotY = bayTopY - rowH;
      const plankTopY = bayBotY + plankT;
      shelfTopYs.push(plankTopY);

      const plank = new THREE.Mesh(new THREE.BoxGeometry(cabW, plankT, bayDepth + 0.08), this.matWalnut);
      plank.position.set(0, bayBotY + plankT / 2, 0.03);
      plank.castShadow = true;
      plank.receiveShadow = true;
      this.cabinetGroup.add(plank);

      const nose = new THREE.Mesh(
        new THREE.CylinderGeometry(plankT * 0.48, plankT * 0.48, cabW, 12),
        this.matWalnut
      );
      nose.rotation.z = Math.PI / 2;
      nose.position.set(0, bayBotY + plankT / 2, frontZ + 0.065);
      nose.receiveShadow = true;
      this.cabinetGroup.add(nose);

      const brassTrim = new THREE.Mesh(new THREE.BoxGeometry(cabW, 0.015, 0.014), this.matBrass);
      brassTrim.position.set(0, bayBotY + 0.018, frontZ + 0.115);
      this.cabinetGroup.add(brassTrim);

      const ledHousing = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.16, 0.028, 0.065), this.matBrass);
      ledHousing.position.set(0, bayTopY - 0.014, frontZ - 0.28);
      this.cabinetGroup.add(ledHousing);

      const ledStrip = new THREE.Mesh(new THREE.PlaneGeometry(cabW - 0.24, 0.024), this.matLed);
      ledStrip.rotation.x = Math.PI / 2;
      ledStrip.position.set(0, bayTopY - 0.029, frontZ - 0.28);
      this.cabinetGroup.add(ledStrip);

      // 따뜻한 재즈바 2400K 앰버 다운라이트 워시 (백월 우드 루버에 은은하게 번짐)
      const washes = 3;
      for (let w = 0; w < washes; w++) {
        const wx = ((w + 0.5) / washes - 0.5) * (cabW * 0.86);
        const washMat = new THREE.MeshBasicMaterial({
          map: this.glowWashTex,
          color: 0xff9a3c,
          transparent: true,
          opacity: this.isLight ? 0.12 : 0.24,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const wash = new THREE.Mesh(new THREE.PlaneGeometry(cabW * 0.40, rowH * 0.90), washMat);
        wash.position.set(wx, bayTopY - rowH * 0.46, backZ + 0.064);
        this.cabinetGroup.add(wash);
      }

      // 재즈바 2400K 웜 앰버 언더-선반 라이트 (앞으로 너무 튀어나오지 않게 안쪽으로 배치해 정면 눈부심 차단)
      const pt = new THREE.PointLight(0xff9c3e, this.isLight ? 1.5 : 1.75, 7.2, 1.72);
      pt.position.set(0, bayTopY - 0.14, 0.34);
      this.lightsGroup.add(pt);
    }

    const halfW = cabW * 0.65 + 1.2;
    const halfH = totalH * 0.65 + 1.2;
    this.keyLight.shadow.camera.left = -halfW;
    this.keyLight.shadow.camera.right = halfW;
    this.keyLight.shadow.camera.top = halfH;
    this.keyLight.shadow.camera.bottom = -halfH;
    this.keyLight.shadow.camera.updateProjectionMatrix();

    return { shelfTopYs, totalH, cabW, frontZ, backZ };
  }

  update(opts) {
    if (this.disposed) return;
    this.view = opts.view === "spine" ? "spine" : "face";
    this.caseStyle = opts.caseStyle || "bluray";
    this.selectedId = opts.selectedId || null;
    this.removeMode = !!opts.removeMode;
    this.items = Array.isArray(opts.items) ? opts.items : [];
    this.setLightMode(!!opts.isLight);

    this.cases.forEach((c) => { c.alive = false; });
    this._clearGroup(this.casesGroup, false);
    this.cases = [];
    this.hovered = null;
    this.tipEl.hidden = true;

    const isMobile = window.matchMedia("(max-width: 760px)").matches;
    const list = this.items;
    const n = list.length;

    if (this.view === "face") {
      const cols = isMobile ? 2 : 3;
      const rows = Math.max(1, Math.ceil(Math.max(1, n) / cols));
      const cabW = cols === 2 ? 4.35 : 6.45;
      const rowH = this.caseStyle === "dvd" ? 2.50 : 2.38;
      const bayDepth = 1.92;

      const arch = this._buildCabinetArchitecture(rows, cabW, rowH, bayDepth);
      const colStep = (cabW - 0.56) / cols;
      const startX = -((cols - 1) * colStep) / 2;

      list.forEach((entry, idx) => {
        const r = Math.floor(idx / cols);
        const col = idx % cols;
        const c = this._buildFaceCase(entry.film, this.caseStyle, entry.poster, idx);
        const bx = startX + col * colStep;
        const by = arch.shelfTopYs[r];
        const bz = 0.08;
        const baseRotY = cols === 3 ? (col === 0 ? 0.072 : col === 2 ? -0.072 : 0.018) : (col === 0 ? 0.055 : -0.055);
        c.basePos = new THREE.Vector3(bx, by, bz);
        c.baseRotY = baseRotY;
        c.baseRotX = -0.022; // 뒤로 눕히는 각도를 줄여 천장 조명 직반사 최소화
        c.curZ = bz;
        c.curY = by;
        c.curRotY = baseRotY;
        c.slotIdx = idx;
        c.group.position.copy(c.basePos);
        c.group.rotation.set(c.baseRotX, c.baseRotY, 0);
        this.casesGroup.add(c.group);
        this.cases.push(c);
      });

      this._fitCameraAndCanvas(arch.cabW + 0.52, arch.totalH + 0.16, rows, isMobile);
    } else {
      const perRow = isMobile ? 12 : 22;
      const rows = Math.max(1, Math.ceil(Math.max(1, n) / perRow));
      const spW = this.caseStyle === "dvd" ? 0.242 : 0.222;
      const cabW = Math.max(isMobile ? 3.5 : 5.8, perRow * spW + 0.56);
      const rowH = this.caseStyle === "dvd" ? 2.44 : 2.32;
      const bayDepth = 1.92;

      const arch = this._buildCabinetArchitecture(rows, cabW, rowH, bayDepth);
      const startX = -cabW / 2 + 0.34;

      list.forEach((entry, idx) => {
        const r = Math.floor(idx / perRow);
        const col = idx % perRow;
        let hSeed = 0;
        const sid = String(entry.film.id || idx);
        for (let k = 0; k < sid.length; k++) hSeed = (hSeed * 31 + sid.charCodeAt(k)) & 255;
        const hJitter = ((hSeed % 5) - 2) * 0.012;
        const zJitter = ((hSeed % 7) - 3) * 0.012;

        const c = this._buildSpineCase(entry.film, this.caseStyle, entry.poster, hJitter, idx);
        const bx = startX + col * spW + spW * 0.5;
        const by = arch.shelfTopYs[r];
        const bz = 0.62 + zJitter;
        c.basePos = new THREE.Vector3(bx, by, bz);
        c.baseRotY = 0;
        c.baseRotX = 0;
        c.curZ = bz;
        c.curY = by;
        c.curRotY = 0;
        c.slotIdx = idx;
        c.group.position.copy(c.basePos);
        this.casesGroup.add(c.group);
        this.cases.push(c);
      });

      this._fitCameraAndCanvas(arch.cabW + 0.52, arch.totalH + 0.16, rows, isMobile);
    }
  }

  _fitCameraAndCanvas(worldW, worldH, rows, isMobile) {
    const hostW = Math.max(300, this.mount.clientWidth || 720);
    const targetAspect = worldW / Math.max(1.5, worldH);
    const wantH = Math.round(clamp(hostW / targetAspect, isMobile ? 280 : 320, rows <= 1 ? 430 : rows === 2 ? 680 : 940));
    this.mount.style.height = wantH + "px";

    this.renderer.setSize(hostW, wantH, false);
    this.camera.aspect = hostW / wantH;
    this.camera.updateProjectionMatrix();

    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const distV = (worldH / 2) / Math.tan(vFov / 2);
    const distH = (worldW / 2) / Math.tan(hFov / 2);
    const dist = Math.max(distV, distH) * 1.035;

    this.camBase.set(0, 0.06, dist);
    this.camTarget.set(0, 0, 0);
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(this.camTarget);
  }

  _hitTest(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const meshes = this.cases.map((c) => c.hitMesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    return hits.length ? hits[0].object.userData.caseRec : null;
  }

  _bindEvents() {
    const dom = this.canvas;
    dom.addEventListener("pointermove", (e) => {
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      this.pointerInside = true;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.camParallax.tx = clamp(nx * 0.40, -0.40, 0.40);
      this.camParallax.ty = clamp(ny * 0.20, -0.20, 0.20);

      const hit = this._hitTest(e.clientX, e.clientY);
      this.hovered = hit;
      dom.style.cursor = hit ? (this.dragState && this.dragState.moved ? "grabbing" : "pointer") : "default";

      if (this.dragState) {
        const dist = Math.hypot(e.clientX - this.dragState.x, e.clientY - this.dragState.y);
        if (dist > 10 && this.view === "face" && !this.removeMode) {
          this.dragState.moved = true;
        }
      }

      if (hit) {
        const f = hit.film;
        const sc = this.cb.getScore ? this.cb.getScore(f.id) : 0;
        const badge = this.removeMode
          ? "클릭해서 진열장에서 빼기"
          : (sc ? `★ ${Number(sc).toFixed(1)}` : String(f.year || ""));
        this.tipEl.textContent = f.ko + (badge ? " · " + badge : "");
        this.tipEl.classList.toggle("rm", this.removeMode);
        this.tipEl.hidden = false;
      } else {
        this.tipEl.hidden = true;
      }
    });

    dom.addEventListener("pointerleave", () => {
      this.pointerInside = false;
      this.hovered = null;
      this.camParallax.tx = 0;
      this.camParallax.ty = 0;
      this.tipEl.hidden = true;
      dom.style.cursor = "default";
    });

    dom.addEventListener("pointerdown", (e) => {
      if (e.button && e.button !== 0) return;
      const hit = this._hitTest(e.clientX, e.clientY);
      if (!hit) return;
      this.dragState = { fromId: hit.id, x: e.clientX, y: e.clientY, moved: false };
    });

    dom.addEventListener("pointerup", (e) => {
      const ds = this.dragState;
      this.dragState = null;
      if (!ds) return;
      const hit = this._hitTest(e.clientX, e.clientY);
      if (ds.moved && hit && hit.id !== ds.fromId && this.cb.onSwap) {
        this.cb.onSwap(ds.fromId, hit.id);
        return;
      }
      if (!ds.moved && hit && this.cb.onPick) {
        this.cb.onPick(hit.id);
      }
    });

    dom.addEventListener("pointercancel", () => { this.dragState = null; });
  }

  _loop() {
    if (this.disposed) return;
    requestAnimationFrame(() => this._loop());

    const cp = this.camParallax;
    cp.cx += (cp.tx - cp.cx) * 0.08;
    cp.cy += (cp.ty - cp.cy) * 0.08;
    this.camera.position.set(
      this.camBase.x + cp.cx,
      this.camBase.y + cp.cy,
      this.camBase.z
    );
    this.camera.lookAt(this.camTarget);

    const isSpine = this.view === "spine";
    for (let i = 0; i < this.cases.length; i++) {
      const c = this.cases[i];
      const isSel = c.id === this.selectedId;
      const isHov = this.hovered === c;

      const tgtZ = c.basePos.z + (isSel ? (isSpine ? 0.82 : 0.48) : isHov ? (isSpine ? 0.54 : 0.28) : 0);
      const tgtY = c.basePos.y + (isSel ? 0.05 : isHov ? 0.032 : 0);
      const tgtRotY = isSpine
        ? (isSel ? -0.18 : isHov ? -0.06 : 0)
        : (c.baseRotY + (isSel ? 0.24 : isHov ? 0.14 : 0));

      c.curZ += (tgtZ - c.curZ) * 0.14;
      c.curY += (tgtY - c.curY) * 0.14;
      c.curRotY += (tgtRotY - c.curRotY) * 0.14;

      c.group.position.set(c.basePos.x, c.curY, c.curZ);
      c.group.rotation.y = c.curRotY;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.cases.forEach((c) => { c.alive = false; });
    this._clearGroup(this.casesGroup, false);
    this._clearGroup(this.cabinetGroup, true);
    if (this.envRT) this.envRT.dispose();
    if (this.renderer) this.renderer.dispose();
  }
}

window.Shelf3D = {
  mount(el, callbacks) {
    try {
      return new PhotorealShelf3D(el, callbacks);
    } catch (err) {
      console.warn("Shelf3D WebGL fallback:", err);
      return null;
    }
  },
};
if (typeof window.__onShelf3DReady === "function") {
  window.__onShelf3DReady(window.Shelf3D);
}
