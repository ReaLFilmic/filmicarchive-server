// shelf3d.js — FILM ARCHIVE 클린 화이트 갤러리 3D PBR 진열장 + 공식 영화 로고 책등 (v102)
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

/* ── 클린 뉴트럴 화이트(5500K CRI 98) 갤러리 환경맵 — 포스터 색 왜곡·과반사 0% ── */
function buildCleanGalleryEnv(renderer, isLight) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 256;
  const g = c.getContext("2d");

  const bg = g.createLinearGradient(0, 0, 0, 256);
  if (isLight) {
    bg.addColorStop(0.0, "#ececec");
    bg.addColorStop(0.45, "#cccccc");
    bg.addColorStop(1.0, "#7a7a7a");
  } else {
    bg.addColorStop(0.0, "#1c1c1e");
    bg.addColorStop(0.40, "#111113");
    bg.addColorStop(0.75, "#09090b");
    bg.addColorStop(1.0, "#040405");
  }
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 256);

  const softPool = (cx, cy, rx, ry, col0, col1, alpha) => {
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

  // 저강도 중성 화이트 디퓨저만 배치 (포스터 위 눈부신 반사광 없이 원색 보존)
  softPool(256, 36, 170, 38, "#ffffff", "rgba(235,235,238,0.28)", isLight ? 0.52 : 0.34);
  softPool(148, 84, 88, 44, "#f4f4f6", "rgba(210,210,214,0.18)", isLight ? 0.36 : 0.22);
  softPool(364, 84, 88, 44, "#f4f4f6", "rgba(210,210,214,0.18)", isLight ? 0.36 : 0.22);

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

/* ── 실물 케이스 윤곽선 (얇고 절제된 라운드 코너) ── */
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

/* ── 포스터 Clearcoat용 아주 미세한 보호 필름 질감 (원본 포스터 손상 제로) ── */
function makeVinylFilmMaps(variant = 0) {
  const S = 256;
  const hMap = new Float32Array(S * S);
  const p1 = variant * 1.73 + 0.4;
  const p2 = variant * 2.41 + 1.1;
  const diagSign = (variant % 2 === 0) ? 1 : -1;

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      let h =
        Math.sin(u * 4.2 + v * 2.0 * diagSign + p1) * 0.10 +
        Math.cos(v * 7.6 + u * 2.6 + p2) * 0.06;
      const dTR = Math.hypot((u - 0.96) * 1.15, (v - 0.06) * 1.25);
      h += Math.exp(-dTR * 6.5) * Math.sin((u * 1.3 - v * 1.1) * 26 + p1) * 0.24;
      const dBL = Math.hypot((u - 0.06) * 1.2, (v - 0.92) * 1.2);
      h += Math.exp(-dBL * 7.0) * Math.sin((u * 1.2 + v * 1.2) * 24 + p2) * 0.18;
      hMap[y * S + x] = h;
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

  const strength = 1.3;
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

      const rough = Math.round(clamp(108 + Math.hypot(dx, dy) * 32, 95, 165));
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

/* ── 사출 성형 플라스틱 미세 질감 노멀맵 ── */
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
  const str = fine ? 0.6 : 1.4;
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

/* ── 상단 몰딩 헤더 (클린 블루레이 / DVD 로고) ── */
function makeHeaderMoldTexture(style, logoImg) {
  const W = 512, H = 96;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.clearRect(0, 0, W, H);

  if (style === "bluray") {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.0, "rgba(110,175,248,0.16)");
    bg.addColorStop(0.25, "rgba(22,78,162,0.12)");
    bg.addColorStop(0.75, "rgba(8,32,82,0.24)");
    bg.addColorStop(1.0, "rgba(6,22,58,0.34)");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    g.strokeStyle = "rgba(175,214,255,0.18)";
    g.lineWidth = 1.6;
    g.beginPath();
    g.roundRect(14, 10, W - 28, H - 18, [18, 18, 3, 3]);
    g.stroke();

    g.fillStyle = "rgba(0,10,30,0.45)";
    g.fillRect(10, H - 4, W - 20, 2.0);
    g.fillStyle = "rgba(195,225,255,0.22)";
    g.fillRect(10, H - 2, W - 20, 1.2);
  } else if (style === "dvd") {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0.0, "rgba(255,255,255,0.04)");
    bg.addColorStop(0.6, "rgba(0,0,0,0.08)");
    bg.addColorStop(1.0, "rgba(0,0,0,0.22)");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(0,0,0,0.48)";
    g.fillRect(10, H - 4, W - 20, 2);
    g.fillStyle = "rgba(255,255,255,0.10)";
    g.fillRect(10, H - 2, W - 20, 1);
  }

  if (logoImg) {
    const lw = style === "dvd" ? 126 : 120;
    const lh = lw * (logoImg.naturalHeight / Math.max(1, logoImg.naturalWidth));
    const lx = (W - lw) / 2;
    const ly = (H - lh) / 2 - 2;
    g.save();
    g.shadowColor = "rgba(0,0,0,0.62)";
    g.shadowBlur = 3;
    g.shadowOffsetY = 1.5;
    g.globalAlpha = 0.90;
    g.drawImage(logoImg, lx, ly, lw, lh);
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ── 포스터 원본 보존용 초미세 엣지 음영 (하단 제목·상단 아트웍 전혀 어둡게 만들지 않음) ── */
function makeSleeveEdgeOverlayTex(style) {
  const W = 256, H = 384;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.clearRect(0, 0, W, H);

  // 아주 얇고 옅은 림 음영만 넣어 종이가 케이스 안에 담긴 느낌만 살림
  const topSh = g.createLinearGradient(0, 0, 0, 12);
  topSh.addColorStop(0, "rgba(0,0,0,0.16)");
  topSh.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = topSh;
  g.fillRect(0, 0, W, 12);

  const leftSh = g.createLinearGradient(0, 0, 10, 0);
  leftSh.addColorStop(0, "rgba(0,0,0,0.18)");
  leftSh.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = leftSh;
  g.fillRect(0, 0, 10, H);

  const rightSh = g.createLinearGradient(W - 8, 0, W, 0);
  rightSh.addColorStop(0, "rgba(0,0,0,0)");
  rightSh.addColorStop(1, "rgba(0,0,0,0.14)");
  g.fillStyle = rightSh;
  g.fillRect(W - 8, 0, 8, H);

  const botSh = g.createLinearGradient(0, H - 10, 0, H);
  botSh.addColorStop(0, "rgba(0,0,0,0)");
  botSh.addColorStop(1, "rgba(0,0,0,0.14)");
  g.fillStyle = botSh;
  g.fillRect(0, H - 10, W, 10);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowWashTex() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const g = c.getContext("2d");
  // 클린 뉴트럴 화이트 뮤지엄 다운라이트 워시
  const gr = g.createRadialGradient(128, 22, 6, 128, 128, 138);
  gr.addColorStop(0.0, "rgba(255,255,255,0.88)");
  gr.addColorStop(0.32, "rgba(244,244,246,0.36)");
  gr.addColorStop(0.65, "rgba(232,232,236,0.09)");
  gr.addColorStop(1.0, "rgba(220,220,224,0.0)");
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
  gr.addColorStop(0.0, "rgba(0,0,0,0.88)");
  gr.addColorStop(0.50, "rgba(0,0,0,0.52)");
  gr.addColorStop(0.80, "rgba(0,0,0,0.14)");
  gr.addColorStop(1.0, "rgba(0,0,0,0.0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeTypoCoverCanvas(film, w = 512, h = 720) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const bg = (film && film.bg) || "#1a1b1f";
  const fg = (film && film.fg) || "#f2f2f4";
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, bg);
  gr.addColorStop(1, "#0a0a0c");
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);

  g.strokeStyle = "rgba(255,255,255,0.15)";
  g.lineWidth = 3;
  g.strokeRect(24, 24, w - 48, h - 48);

  g.fillStyle = "rgba(255,255,255,0.46)";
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
    g.fillStyle = "rgba(255,255,255,0.56)";
    g.font = "500 22px 'Noto Sans KR', sans-serif";
    g.fillText(String(film.dir), w / 2, h - 68);
  }
  return c;
}

/* ── 실물 아트하우스 인쇄지 그레인 오버레이 캔버스 (1회 생성 후 모든 책등에 재사용) ── */
let _SPINE_PAPER_GRAIN = null;
function getSpinePaperGrain() {
  if (_SPINE_PAPER_GRAIN) return _SPINE_PAPER_GRAIN;
  const c = document.createElement("canvas");
  c.width = 160; c.height = 256;
  const g = c.getContext("2d");
  const id = g.createImageData(160, 256);
  const d = id.data;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 160; x++) {
      const idx = (y * 160 + x) * 4;
      // 미세한 종이 섬유 + 오프셋 망점 느낌의 단색 그레인
      const n1 = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const n2 = (Math.sin((x * 0.5) * 39.346 + (y * 0.5) * 11.135) * 24634.6345) % 1;
      const v = Math.abs(n1) * 0.65 + Math.abs(n2) * 0.35;
      const shade = v > 0.5 ? 255 : 0;
      d[idx] = d[idx + 1] = d[idx + 2] = shade;
      d[idx + 3] = Math.round(Math.abs(v - 0.5) * 26); // 아주 은은한 실물 코팅지 질감
    }
  }
  g.putImageData(id, 0, 0);
  _SPINE_PAPER_GRAIN = c;
  return c;
}

function sampleMoodColor(img, fallbackHex) {
  // 탁한 올리브/갈색 단색을 피하고, 포스터 색조를 극도로 절제한 딥 차콜-슬레이트 기반 톤으로 추출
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
      if (lum > 14 && lum < 240) { r += rr; gr += gg; b += bb; n++; }
    }
    if (n > 8) {
      const ar = r / n, ag = gr / n, ab = b / n;
      const luma = 0.299 * ar + 0.587 * ag + 0.114 * ab;
      const desatR = luma + (ar - luma) * 0.32;
      const desatG = luma + (ag - luma) * 0.32;
      const desatB = luma + (ab - luma) * 0.32;
      const rr = Math.round(clamp(desatR * 0.24 + 13, 14, 54));
      const gg = Math.round(clamp(desatG * 0.24 + 13, 14, 54));
      const bb = Math.round(clamp(desatB * 0.24 + 14, 15, 58));
      return `rgb(${rr},${gg},${bb})`;
    }
  } catch (e) {}
  return "#16171b";
}

/* ── TMDB 공식 영화 타이틀 로고 PNG 후처리: 투명 여백 크롭 + 어두운 검정 로고 자동 화이트 인쇄 변환 ── */
function prepareSpineTitleLogo(img) {
  try {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return null;

    // 1. 적당한 작업 해상도로 그리기
    const maxDim = 512;
    const sc = Math.min(1, maxDim / Math.max(iw, ih));
    const cw = Math.max(1, Math.round(iw * sc));
    const ch = Math.max(1, Math.round(ih * sc));
    const tmp = document.createElement("canvas");
    tmp.width = cw; tmp.height = ch;
    const g = tmp.getContext("2d");
    g.drawImage(img, 0, 0, cw, ch);

    const idata = g.getImageData(0, 0, cw, ch);
    const d = idata.data;
    let minX = cw, minY = ch, maxX = -1, maxY = -1;
    let lumSum = 0, satSum = 0, pxCount = 0;

    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const idx = (y * cw + x) * 4;
        const a = d[idx + 3];
        if (a > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (a > 64) {
            const r = d[idx], gr = d[idx + 1], b = d[idx + 2];
            const lum = 0.299 * r + 0.587 * gr + 0.114 * b;
            const mx = Math.max(r, gr, b), mn = Math.min(r, gr, b);
            const sat = mx > 0 ? (mx - mn) / mx : 0;
            lumSum += lum;
            satSum += sat;
            pxCount++;
          }
        }
      }
    }
    if (maxX < minX || maxY < minY || pxCount < 8) return null;

    const avgLum = lumSum / pxCount;
    const avgSat = satSum / pxCount;

    // 어두운 무채색(검정) 공식 로고(예: 흰 배경 포스터용 검정 인터스텔라 로고)는 책등 위에서 선명한 실버-화이트로 변환!
    if (avgLum < 78 && avgSat < 0.24) {
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 0) {
          d[i]     = 244;
          d[i + 1] = 243;
          d[i + 2] = 240;
        }
      }
      g.putImageData(idata, 0, 0);
    } else if (avgLum < 56 && avgSat >= 0.24) {
      // 너무 어두운 유채색 로고는 고유 색감을 살리면서 살짝 밝힘
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 0) {
          d[i]     = Math.min(255, Math.round(d[i] * 1.55 + 26));
          d[i + 1] = Math.min(255, Math.round(d[i + 1] * 1.55 + 26));
          d[i + 2] = Math.min(255, Math.round(d[i + 2] * 1.55 + 26));
        }
      }
      g.putImageData(idata, 0, 0);
    }

    const pad = 2;
    const bx = Math.max(0, minX - pad);
    const by = Math.max(0, minY - pad);
    const bw = Math.min(cw - bx, (maxX - minX + 1) + pad * 2);
    const bh = Math.min(ch - by, (maxY - minY + 1) + pad * 2);

    const out = document.createElement("canvas");
    out.width = bw; out.height = bh;
    out.getContext("2d").drawImage(tmp, bx, by, bw, bh, 0, 0, bw, bh);
    return out;
  } catch (e) {
    return null;
  }
}

function makeSpineTexture(film, caseStyle, moodBg, brandLogoImg, titleLogoCanvas, posterImg) {
  const W = 160, H = 960, DPR = 1.5;
  const c = document.createElement("canvas");
  c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
  const g = c.getContext("2d");
  g.scale(DPR, DPR);

  // 1. 기본 딥 차콜 인쇄지 바탕 (만화풍 단색 올리브/보라 제거)
  const baseCol = (moodBg && moodBg.startsWith("rgb")) ? moodBg : "#16171b";
  const baseGrad = g.createLinearGradient(0, 0, 0, H);
  baseGrad.addColorStop(0.0, "#101114");
  baseGrad.addColorStop(0.28, baseCol);
  baseGrad.addColorStop(0.76, baseCol);
  baseGrad.addColorStop(1.0, "#0c0d10");
  g.fillStyle = baseGrad;
  g.fillRect(0, 0, W, H);

  // 2. 실물 포스터 아트워크 랩핑 (실제 영화 포스터의 사진 색감·빛·분위기를 책등에 자연스럽게 감쌈)
  if (posterImg && (posterImg.naturalWidth || posterImg.width) > 0) {
    try {
      const iw = posterImg.naturalWidth || posterImg.width;
      const ih = posterImg.naturalHeight || posterImg.height;

      // 저해상도 소프트 다운샘플로 포스터 전체의 자연스러운 사진 그라데이션·빛 분위기 추출
      const blurC = document.createElement("canvas");
      blurC.width = 12; blurC.height = 72;
      const bgCtx = blurC.getContext("2d");
      bgCtx.imageSmoothingEnabled = true;
      bgCtx.imageSmoothingQuality = "high";
      bgCtx.drawImage(posterImg, 0, 0, iw, ih, 0, 0, 12, 72);

      g.save();
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.globalAlpha = 0.62;
      g.drawImage(blurC, 0, 0, 12, 72, 0, 0, W, H);

      // 포스터 좌측 가장자리 실제 사진 텍스처를 은은하게 블렌딩 (실물 슬리브가 접혀 넘어가는 디테일)
      const sliceW = Math.max(12, Math.round(iw * 0.22));
      g.globalAlpha = 0.24;
      g.drawImage(posterImg, 0, 0, sliceW, ih, 0, 0, W, H);
      g.restore();

      // 채도를 차분하게 정리하고 로고 가독성을 살리는 실물 다크 아트하우스 스크림
      const scrim = g.createLinearGradient(0, 0, 0, H);
      scrim.addColorStop(0.0,  "rgba(10,11,13,0.72)");
      scrim.addColorStop(0.18, "rgba(11,12,15,0.54)");
      scrim.addColorStop(0.50, "rgba(12,13,16,0.50)");
      scrim.addColorStop(0.84, "rgba(10,11,14,0.62)");
      scrim.addColorStop(1.0,  "rgba(7,8,10,0.82)");
      g.fillStyle = scrim;
      g.fillRect(0, 0, W, H);
    } catch (e) {}
  }

  // 3. 실제 코팅 인쇄지 미세 종이 섬유 그레인
  const grain = getSpinePaperGrain();
  for (let gy = 0; gy < H; gy += grain.height) {
    g.drawImage(grain, 0, gy);
  }

  // 4. 실물 종이 슬리브 양쪽 접힘 엣지 음영 + 미세한 가장자리 마모 하이라이트
  const cyl = g.createLinearGradient(0, 0, W, 0);
  cyl.addColorStop(0.0,  "rgba(0,0,0,0.68)");
  cyl.addColorStop(0.06, "rgba(0,0,0,0.28)");
  cyl.addColorStop(0.12, "rgba(255,255,255,0.06)");
  cyl.addColorStop(0.24, "rgba(255,255,255,0.01)");
  cyl.addColorStop(0.76, "rgba(0,0,0,0.02)");
  cyl.addColorStop(0.89, "rgba(255,255,255,0.04)");
  cyl.addColorStop(0.94, "rgba(0,0,0,0.30)");
  cyl.addColorStop(1.0,  "rgba(0,0,0,0.72)");
  g.fillStyle = cyl;
  g.fillRect(0, 0, W, H);

  // 아주 얇은 좌·우 1px 실물 종이 접힘선
  g.fillStyle = "rgba(255,255,255,0.05)";
  g.fillRect(5, 8, 1, H - 16);
  g.fillRect(W - 6, 8, 1, H - 16);

  // 5. 케이스 타입별 상단 실물 헤더 (블루레이 코발트 몰드 / DVD 블랙 캡 / 클리어 투명 림)
  if (caseStyle === "bluray") {
    const hd = g.createLinearGradient(0, 0, 0, 108);
    hd.addColorStop(0, "rgba(22,74,152,0.92)");
    hd.addColorStop(0.85, "rgba(10,38,88,0.96)");
    hd.addColorStop(1, "rgba(6,22,54,0.98)");
    g.fillStyle = hd;
    g.fillRect(0, 0, W, 106);
    g.fillStyle = "rgba(185,220,255,0.22)";
    g.fillRect(0, 105, W, 1.5);
    g.fillStyle = "rgba(0,0,0,0.45)";
    g.fillRect(0, 106.5, W, 3);
  } else if (caseStyle === "dvd") {
    const hd = g.createLinearGradient(0, 0, 0, 96);
    hd.addColorStop(0, "#15161a");
    hd.addColorStop(1, "#0b0c0f");
    g.fillStyle = hd;
    g.fillRect(0, 0, W, 94);
    g.fillStyle = "rgba(255,255,255,0.09)";
    g.fillRect(0, 93, W, 1.5);
  } else {
    const topRim = g.createLinearGradient(0, 0, 0, 22);
    topRim.addColorStop(0, "rgba(255,255,255,0.12)");
    topRim.addColorStop(0.28, "rgba(0,0,0,0.34)");
    topRim.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = topRim;
    g.fillRect(0, 0, W, 22);
  }

  // 6. 중앙 공식 영화 타이틀 로고 (TMDB 투명 PNG) 또는 타이포 폴백
  const titleCenterY = caseStyle === "clear" ? 462 : 486;
  if (titleLogoCanvas && titleLogoCanvas.width > 0 && titleLogoCanvas.height > 0) {
    const lw = titleLogoCanvas.width;
    const lh = titleLogoCanvas.height;
    const ar = lw / lh;
    g.save();
    g.shadowColor = "rgba(0,0,0,0.72)";
    g.shadowBlur = 7;
    g.shadowOffsetX = 0;
    g.shadowOffsetY = 1;
    if (ar >= 0.85) {
      g.translate(W / 2, titleCenterY);
      g.rotate(Math.PI / 2);
      const maxLen = 620;
      const maxThick = 108;
      const sc = Math.min(maxLen / lw, maxThick / lh);
      const dw = lw * sc;
      const dh = lh * sc;
      g.drawImage(titleLogoCanvas, -dw / 2, -dh / 2, dw, dh);
    } else {
      const maxW = 114;
      const maxH = 440;
      const sc = Math.min(maxW / lw, maxH / lh);
      const dw = lw * sc;
      const dh = lh * sc;
      g.drawImage(titleLogoCanvas, W / 2 - dw / 2, titleCenterY - dh / 2, dw, dh);
    }
    g.restore();
  } else {
    // 공식 로고가 없는 작품: 'Black Han Sans' 굵은 포스터 디스플레이 서체로 선명하게 렌더링
    g.save();
    g.translate(W / 2, titleCenterY);
    g.rotate(Math.PI / 2);
    const rawTitle = String((film && film.ko) || "").trim().slice(0, 28);
    const maxLen = 640;
    const displayFont = (sz) => `400 ${sz}px "Black Han Sans", "Noto Sans KR", "Apple SD Gothic Neo", sans-serif`;

    // 13자 이상 긴 제목만 균형 잡힌 2줄로 나누고, 12자 이하(예: 전지적 독자 시점)는 굵은 1줄로 강렬하게 배치
    let lines = [rawTitle];
    if (rawTitle.length >= 13 && rawTitle.includes(" ")) {
      const mid = rawTitle.length / 2;
      let bestIdx = -1, bestDist = 999;
      for (let i = 1; i < rawTitle.length - 1; i++) {
        if (rawTitle[i] === " ") {
          const dist = Math.abs(i - mid);
          if (dist < bestDist) { bestDist = dist; bestIdx = i; }
        }
      }
      if (bestIdx > 0) {
        const l1 = rawTitle.slice(0, bestIdx).trim();
        const l2 = rawTitle.slice(bestIdx + 1).trim();
        if (l1 && l2) lines = [l1, l2];
      }
    }

    const drawTrackedLine = (txt, yOff, fs, track) => {
      g.font = displayFont(fs);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineJoin = "round";
      g.strokeStyle = "rgba(0,0,0,0.58)";
      g.lineWidth = Math.max(2.5, fs * 0.055);
      // 실물 은박/화이트 인쇄 톤
      const inkGrad = g.createLinearGradient(0, yOff - fs * 0.55, 0, yOff + fs * 0.55);
      inkGrad.addColorStop(0.0, "#ffffff");
      inkGrad.addColorStop(0.55, "#f0efe9");
      inkGrad.addColorStop(1.0, "#d7d6cf");
      g.fillStyle = inkGrad;
      g.shadowColor = "rgba(0,0,0,0.88)";
      g.shadowBlur = 7;
      g.shadowOffsetX = 0;
      g.shadowOffsetY = 2;

      if (track > 0 && txt.length >= 2 && txt.length <= 7) {
        const chars = Array.from(txt);
        const ws = chars.map((ch) => g.measureText(ch).width);
        const totalW = ws.reduce((a, b) => a + b, 0) + track * (chars.length - 1);
        const fitScale = totalW > maxLen ? (maxLen / totalW) : 1;
        g.save();
        g.scale(fitScale, 1);
        let cx = -totalW / 2;
        for (let i = 0; i < chars.length; i++) {
          const px = cx + ws[i] / 2;
          g.strokeText(chars[i], px, yOff);
          g.fillText(chars[i], px, yOff);
          cx += ws[i] + track;
        }
        g.restore();
      } else {
        const tw = g.measureText(txt).width;
        const useW = tw > maxLen ? maxLen : undefined;
        g.strokeText(txt, 0, yOff, useW);
        g.fillText(txt, 0, yOff, useW);
      }
    };

    if (lines.length === 2) {
      const longest = Math.max(lines[0].length, lines[1].length);
      let fs = longest <= 6 ? 58 : longest <= 9 ? 54 : longest <= 12 ? 48 : 44;
      g.font = displayFont(fs);
      const maxTw = Math.max(g.measureText(lines[0]).width, g.measureText(lines[1]).width);
      if (maxTw > maxLen) fs = Math.max(36, Math.floor(fs * (maxLen / maxTw)));
      const gap = fs * 1.06;
      drawTrackedLine(lines[0], -gap / 2, fs, 0);
      drawTrackedLine(lines[1],  gap / 2, fs, 0);
    } else {
      const len = rawTitle.length;
      let fs = len <= 2 ? 108 : len <= 3 ? 102 : len <= 5 ? 96 : len <= 8 ? 88 : 80;
      const track = len <= 2 ? 18 : len <= 3 ? 10 : len <= 6 ? 4 : 0;
      g.font = displayFont(fs);
      const tw = g.measureText(rawTitle).width + track * Math.max(0, len - 1);
      if (tw > maxLen) fs = Math.max(54, Math.floor(fs * (maxLen / tw)));
      drawTrackedLine(rawTitle, 0, fs, track);
    }
    g.restore();
  }
  // 7. 하단 절제된 컬렉터 풋터 (투박한 회색 블록 대신 투명 페이드 + 얇은 헤어라인 + 작은 연도/로고)
  const footGrad = g.createLinearGradient(0, 825, 0, H);
  footGrad.addColorStop(0, "rgba(0,0,0,0)");
  footGrad.addColorStop(0.45, "rgba(0,0,0,0.28)");
  footGrad.addColorStop(1, "rgba(0,0,0,0.56)");
  g.fillStyle = footGrad;
  g.fillRect(0, 825, W, H - 825);

  g.fillStyle = "rgba(255,255,255,0.12)";
  g.fillRect(36, 862, W - 72, 1);

  if (brandLogoImg && (caseStyle === "bluray" || caseStyle === "dvd")) {
    const bw = caseStyle === "dvd" ? 84 : 80;
    const bh = bw * (brandLogoImg.naturalHeight / Math.max(1, brandLogoImg.naturalWidth));
    g.save();
    g.globalAlpha = 0.80;
    g.drawImage(brandLogoImg, (W - bw) / 2, 906 - bh / 2, bw, bh);
    g.restore();
  } else {
    g.fillStyle = "rgba(235,235,240,0.58)";
    g.font = "600 20px Archivo, sans-serif";
    g.textAlign = "center";
    g.fillText(String((film && film.year) || ""), W / 2, 914);
  }

  // 하단 케이스 플라스틱 림 미세 하이라이트
  g.fillStyle = "rgba(255,255,255,0.07)";
  g.fillRect(0, H - 4, W, 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

class PhotorealShelf3D {
  constructor(mountEl, callbacks) {
    this.mount = mountEl;
    this.cb = callbacks || {};
    this.view = "face";
    this.caseStyle = "clear";
    this.items = [];
    this.selectedId = null;
    this.removeMode = false;
    this.isLight = false;
    this.disposed = false;

    this.texLoader = new THREE.TextureLoader();
    this.texLoader.setCrossOrigin("anonymous");
    this.posterCache = new Map();
    this.titleLogoCache = new Map(); // tmdbId -> { ready, canvas, waiters }
    this.logoQueue = [];
    this.logoActive = 0;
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
    this._ensureDisplayFont();
    this._bindEvents();
    this._loop();
  }

  _initGL() {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "shelf3d-canvas";
    this.mount.innerHTML = "";
    this.mount.appendChild(this.canvas);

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
    // Khronos PBR Neutral Tone Mapping: 원본 포스터 색상·명암·흰색을 왜곡 없이 그대로 보존!
    r.toneMapping = THREE.NeutralToneMapping || THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.04;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = r;
    this.maxAniso = Math.min(8, r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 4);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050506);
    this.envRT = buildCleanGalleryEnv(r, false);
    this.scene.environment = this.envRT.texture;
    if (typeof this.scene.environmentIntensity === "number") {
      this.scene.environmentIntensity = 0.24;
    }

    this.camera = new THREE.PerspectiveCamera(22, 1.2, 0.1, 80);
    this.camBase = new THREE.Vector3(0, 0, 14);
    this.camTarget = new THREE.Vector3(0, 0, 0);

    // ── 클린 뉴트럴 화이트 뮤지엄 조명 (포스터 원본 색감 100% 보존 + 자연스러운 입체 음영) ──
    this.ambLight = new THREE.AmbientLight(0xffffff, 0.56);
    this.hemiLight = new THREE.HemisphereLight(0xfdfcfa, 0x262422, 0.38);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 0.72);
    this.keyLight.position.set(-1.8, 6.4, 7.6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1.0;
    this.keyLight.shadow.camera.far = 28.0;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.022;
    this.keyLight.shadow.radius = 3.6;

    this.fillLight = new THREE.DirectionalLight(0xf8f8fa, 0.22);
    this.fillLight.position.set(5.2, 2.4, 5.4);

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

    // 1024px 실사 PBR 월넛 · 다크 우드 · 브러시드 메탈
    this.matWalnut = this._makePbrWood("lounge/walnut", {
      color: 0x9c785c, roughness: 0.56, metalness: 0.03, normal: 0.65, clearcoat: 0.08, clearcoatRoughness: 0.52, repeat: [2.2, 0.65],
    });
    this.matFrameWood = this._makePbrWood("cinema/dark_wood", {
      color: 0x6b5240, roughness: 0.68, metalness: 0.03, normal: 0.56, clearcoat: 0.04, clearcoatRoughness: 0.62, repeat: [1.4, 1.8],
    });
    this.matBackWood = this._makePbrWood("cinema/dark_wood", {
      color: 0x453429, roughness: 0.78, metalness: 0.02, normal: 0.48, clearcoat: 0.0, clearcoatRoughness: 0.8, repeat: [2.5, 2.2],
    });
    this.matBrass = this._makePbrWood("cinema/brushed_metal", {
      color: 0xb4a48a, roughness: 0.36, metalness: 0.78, normal: 0.26, clearcoat: 0.10, clearcoatRoughness: 0.36, repeat: [3.0, 0.3],
    });
    // 클린 소프트 화이트 갤러리 LED 바
    this.matLed = new THREE.MeshBasicMaterial({ color: 0xf4f4f6 });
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

    // 클린 화이트 조명 아래 실물 블루레이 / DVD / 클리어 케이스 물리 재질
    this.matBluOuter = new THREE.MeshPhysicalMaterial({
      color: 0x10489e,
      roughness: 0.36,
      metalness: 0.02,
      transparent: true,
      opacity: 0.86,
      specularIntensity: 0.34,
      clearcoat: 0.28,
      clearcoatRoughness: 0.28,
      normalMap: this.fineStipple,
      normalScale: new THREE.Vector2(0.10, 0.10),
      envMapIntensity: 0.34,
    });
    this.matBluInner = new THREE.MeshPhysicalMaterial({
      color: 0x06193d,
      roughness: 0.56,
      metalness: 0.02,
      specularIntensity: 0.20,
      clearcoat: 0.08,
      envMapIntensity: 0.22,
    });

    this.matDvdOuter = new THREE.MeshPhysicalMaterial({
      color: 0x15161a,
      roughness: 0.66,
      metalness: 0.02,
      specularIntensity: 0.22,
      clearcoat: 0.08,
      clearcoatRoughness: 0.48,
      normalMap: this.coarseStipple,
      normalScale: new THREE.Vector2(0.24, 0.24),
      envMapIntensity: 0.26,
    });

    this.matClearOuter = new THREE.MeshPhysicalMaterial({
      color: 0xf0f2f5,
      roughness: 0.18,
      metalness: 0.02,
      transparent: true,
      opacity: 0.20,
      specularIntensity: 0.34,
      clearcoat: 0.44,
      clearcoatRoughness: 0.20,
      envMapIntensity: 0.36,
      depthWrite: false,
    });
    this.matClearInner = new THREE.MeshPhysicalMaterial({
      color: 0x111215,
      roughness: 0.72,
      metalness: 0.02,
      specularIntensity: 0.18,
      envMapIntensity: 0.16,
    });

    this.matSeam = new THREE.MeshStandardMaterial({ color: 0x040507, roughness: 0.90, metalness: 0.0 });
    this.matContact = new THREE.MeshBasicMaterial({
      map: this.contactAOTex,
      transparent: true,
      opacity: 0.80,
      depthWrite: false,
    });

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
      envMapIntensity: 0.36,
    });
  }

  _ensureDisplayFont() {
    if (!document.fonts || typeof document.fonts.load !== "function") return;
    Promise.allSettled([
      document.fonts.load('400 84px "Black Han Sans"', "전지적독자시점영화"),
      document.fonts.ready,
    ]).then(() => {
      if (this.disposed) return;
      this.cases.forEach((c) => {
        if (!c.alive || !c.spineMat || c.titleLogoCanvas) return;
        const st = makeSpineTexture(c.film, c.caseStyle, c.moodBg, this.logoImg[c.caseStyle], null, c.posterImg);
        if (c.spineMat.map) c.spineMat.map.dispose();
        c.spineMat.map = st;
        if ("emissiveMap" in c.spineMat) c.spineMat.emissiveMap = st;
        c.spineMat.needsUpdate = true;
      });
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
            const nt = makeSpineTexture(c.film, c.caseStyle, c.moodBg, img, c.titleLogoCanvas, c.posterImg);
            if (c.spineMat.map) c.spineMat.map.dispose();
            c.spineMat.map = nt;
            if ("emissiveMap" in c.spineMat) c.spineMat.emissiveMap = nt;
            c.spineMat.needsUpdate = true;
          }
        });
      };
      img.src = url;
    };
    loadLogo("bluray", BD_LOGO_URL);
    loadLogo("dvd", DVD_LOGO_URL);
  }

  /* ── 책등(Spine)용 TMDB 공식 영화 타이틀 로고 비동기 로더 (동시 6건 제한 큐) ── */
  _loadTitleLogoForCase(c, tmdbId) {
    const tid = parseInt(tmdbId, 10);
    if (!tid || tid <= 0) return;

    const applyLogo = (logoCanvas) => {
      if (this.disposed || !c.alive || !logoCanvas) return;
      c.titleLogoCanvas = logoCanvas;
      if (c.spineMat) {
        const st = makeSpineTexture(c.film, c.caseStyle, c.moodBg, this.logoImg[c.caseStyle], logoCanvas, c.posterImg);
        if (c.spineMat.map) c.spineMat.map.dispose();
        c.spineMat.map = st;
        if ("emissiveMap" in c.spineMat) c.spineMat.emissiveMap = st;
        c.spineMat.needsUpdate = true;
      }
    };

    const cached = this.titleLogoCache.get(tid);
    if (cached && cached.ready) {
      if (cached.canvas) applyLogo(cached.canvas);
      return;
    }
    if (cached && cached.waiters) {
      cached.waiters.push(applyLogo);
      return;
    }
    const rec = { ready: false, canvas: null, waiters: [applyLogo] };
    this.titleLogoCache.set(tid, rec);
    this.logoQueue.push({ tid, rec });
    this._pumpLogoQueue();
  }

  _pumpLogoQueue() {
    while (this.logoActive < 6 && this.logoQueue.length > 0) {
      const job = this.logoQueue.shift();
      this.logoActive++;
      const finish = (canvas) => {
        job.rec.canvas = canvas || null;
        job.rec.ready = true;
        const ws = job.rec.waiters || [];
        job.rec.waiters = null;
        if (canvas) ws.forEach((fn) => fn(canvas));
        this.logoActive--;
        this._pumpLogoQueue();
      };
      fetch(`/api/watch/logo/${job.tid}`)
        .then((res) => (res.status === 200 ? res.blob() : null))
        .then((blob) => {
          if (!blob || !blob.size) { finish(null); return; }
          const objUrl = URL.createObjectURL(blob);
          const img = new Image();
          img.onload = () => {
            const prepared = prepareSpineTitleLogo(img);
            URL.revokeObjectURL(objUrl);
            finish(prepared);
          };
          img.onerror = () => {
            URL.revokeObjectURL(objUrl);
            finish(null);
          };
          img.src = objUrl;
        })
        .catch(() => finish(null));
    }
  }

  setLightMode(isLight) {
    const next = !!isLight;
    if (this.isLight === next) return;
    this.isLight = next;
    this.scene.background.setHex(next ? 0xf2f2f4 : 0x050506);
    if (this.envRT) this.envRT.dispose();
    this.envRT = buildCleanGalleryEnv(this.renderer, next);
    this.scene.environment = this.envRT.texture;
    if (typeof this.scene.environmentIntensity === "number") {
      this.scene.environmentIntensity = next ? 0.40 : 0.24;
    }
    this.ambLight.intensity = next ? 0.72 : 0.56;
    this.hemiLight.intensity = next ? 0.52 : 0.38;
    this.keyLight.intensity = next ? 0.86 : 0.72;
    this.renderer.toneMappingExposure = next ? 1.06 : 1.04;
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
      c.posterImg = entry.img;
      if (c.coverMat) {
        c.coverMat.map = entry.tex;
        if ("emissiveMap" in c.coverMat) c.coverMat.emissiveMap = entry.tex;
        c.coverMat.needsUpdate = true;
      }
      if (c.spineMat) {
        const st = makeSpineTexture(c.film, c.caseStyle, entry.mood, this.logoImg[c.caseStyle], c.titleLogoCanvas, entry.img);
        if (c.spineMat.map) c.spineMat.map.dispose();
        c.spineMat.map = st;
        if ("emissiveMap" in c.spineMat) c.spineMat.emissiveMap = st;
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

  _buildFaceCase(film, style, posterUrl, tmdbId, slotIdx) {
    const isDvd = style === "dvd";
    const isClear = style === "clear";
    const spec = this.caseGeos[style] || this.caseGeos.clear;
    const { W, H, D, outerGeo, coreGeo } = spec;
    const frontZ = D / 2;
    const headH = isClear ? 0.0 : (isDvd ? 0.195 : 0.215);

    const g = new THREE.Group();

    if (!isDvd) {
      const core = new THREE.Mesh(coreGeo, isClear ? this.matClearInner : this.matBluInner);
      core.castShadow = true;
      core.receiveShadow = true;
      g.add(core);
    }

    const shellMat = isDvd ? this.matDvdOuter : (isClear ? this.matClearOuter : this.matBluOuter);
    const shell = new THREE.Mesh(outerGeo, shellMat);
    shell.castShadow = true;
    shell.receiveShadow = true;
    g.add(shell);

    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.008, H - 0.12, 0.016), this.matSeam);
    seam.position.set(W / 2 + 0.001, H / 2, 0);
    g.add(seam);

    let headerMat = null;
    if (style === "bluray" || style === "dvd") {
      headerMat = new THREE.MeshPhysicalMaterial({
        map: this.headerTex[style],
        transparent: true,
        roughness: style === "bluray" ? 0.36 : 0.62,
        metalness: 0.04,
        specularIntensity: 0.26,
        clearcoat: style === "bluray" ? 0.20 : 0.08,
        clearcoatRoughness: 0.34,
        envMapIntensity: 0.28,
        depthWrite: false,
      });
      const hdrMesh = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.036, headH), headerMat);
      hdrMesh.position.set(0, H - headH / 2 - 0.008, frontZ + 0.0022);
      g.add(hdrMesh);
    }

    // ── 원본 포스터 색감 100% 보존 + 극미세 보호 필름 ──
    const marginL = isClear ? 0.026 : 0.056;
    const marginR = isClear ? 0.026 : 0.036;
    const marginB = isClear ? 0.026 : 0.038;
    const marginT = isClear ? 0.026 : (headH + 0.008);
    const artW = W - marginL - marginR;
    const artH = H - marginT - marginB;
    const artCX = (marginL - marginR) * 0.5;
    const artCY = marginB + artH * 0.5;

    const fallbackTex = new THREE.CanvasTexture(makeTypoCoverCanvas(film));
    fallbackTex.colorSpace = THREE.SRGBColorSpace;
    fallbackTex.anisotropy = this.maxAniso;

    const vMaps = this.vinylVariants[slotIdx % this.vinylVariants.length];
    const coverMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: fallbackTex,
      // 원본 포스터 보존 리프트(0.24): 어두운 포스터도 원본 명암·색상 그대로 또렷하게 유지하면서 3D 조명과 조화
      emissive: 0xffffff,
      emissiveMap: fallbackTex,
      emissiveIntensity: 0.24,
      roughness: 0.80,
      metalness: 0.0,
      specularIntensity: 0.12,
      clearcoat: 0.14,
      clearcoatRoughness: 0.36,
      clearcoatNormalMap: vMaps.normal,
      clearcoatNormalScale: new THREE.Vector2(0.10, 0.10),
      clearcoatRoughnessMap: vMaps.rough,
      envMapIntensity: 0.16,
    });
    const coverMesh = new THREE.Mesh(new THREE.PlaneGeometry(artW, artH), coverMat);
    coverMesh.position.set(artCX, artCY, frontZ + 0.0018);
    coverMesh.receiveShadow = true;
    g.add(coverMesh);

    const edgeMat = new THREE.MeshBasicMaterial({
      map: this.edgeOverlay[style] || this.edgeOverlay.clear,
      transparent: true,
      depthWrite: false,
    });
    const edgeMesh = new THREE.Mesh(new THREE.PlaneGeometry(artW, artH), edgeMat);
    edgeMesh.position.set(artCX, artCY, frontZ + 0.0032);
    g.add(edgeMesh);

    if (!isClear) {
      const hingeLine = new THREE.Mesh(
        new THREE.PlaneGeometry(0.012, H - 0.12),
        new THREE.MeshBasicMaterial({
          color: style === "bluray" ? 0x030e26 : 0x040507,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        })
      );
      hingeLine.position.set(-W / 2 + 0.042, H / 2, frontZ + 0.0036);
      g.add(hingeLine);
    }

    // 측면 책등 스트립 (공식 타이틀 로고 지원)
    const spineTex = makeSpineTexture(film, style, film && film.bg, this.logoImg[style], null);
    const spineMat = new THREE.MeshPhysicalMaterial({
      map: spineTex,
      roughness: 0.62,
      specularIntensity: 0.18,
      clearcoat: 0.16,
      clearcoatRoughness: 0.36,
      envMapIntensity: 0.22,
    });
    const spineStrip = new THREE.Mesh(new THREE.PlaneGeometry(D - 0.036, H - 0.12), spineMat);
    spineStrip.rotation.y = -Math.PI / 2;
    spineStrip.position.set(-W / 2 - 0.001, H / 2, 0);
    g.add(spineStrip);

    const ao = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.18, D * 3.6), this.matContact);
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(0, 0.003, 0.012);
    g.add(ao);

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
      moodBg: film.bg || "#1b1c21",
      titleLogoCanvas: null,
      posterImg: null,
      alive: true,
    };
    hitMesh.userData.caseRec = rec;
    if (posterUrl) this._loadPosterForCase(rec, posterUrl);
    if (tmdbId) this._loadTitleLogoForCase(rec, tmdbId);
    return rec;
  }

  _buildSpineCase(film, style, posterUrl, tmdbId, hJitter, slotIdx) {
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
    const spineTex = makeSpineTexture(film, style, null, this.logoImg[style], null, null);
    const spineMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: spineTex,
      emissive: 0xffffff,
      emissiveMap: spineTex,
      emissiveIntensity: 0.16,
      roughness: 0.72,
      metalness: 0.0,
      specularIntensity: 0.14,
      clearcoat: 0.20,
      clearcoatRoughness: 0.34,
      clearcoatNormalMap: vMaps.normal,
      clearcoatNormalScale: new THREE.Vector2(0.12, 0.12),
      envMapIntensity: 0.18,
    });
    const front = new THREE.Mesh(new THREE.PlaneGeometry(SW * 0.96, SH - 0.016), spineMat);
    front.position.set(0, SH / 2, 0.002);
    g.add(front);

    const fallbackTex = new THREE.CanvasTexture(makeTypoCoverCanvas(film, 256, 360));
    fallbackTex.colorSpace = THREE.SRGBColorSpace;
    const coverMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: fallbackTex,
      emissive: 0xffffff,
      emissiveMap: fallbackTex,
      emissiveIntensity: 0.20,
      roughness: 0.72,
      clearcoat: 0.12,
      envMapIntensity: 0.18,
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
      moodBg: film.bg || "#1b1c21",
      titleLogoCanvas: null,
      posterImg: null,
      alive: true,
    };
    hitMesh.userData.caseRec = rec;
    if (posterUrl) this._loadPosterForCase(rec, posterUrl);
    if (tmdbId) this._loadTitleLogoForCase(rec, tmdbId);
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

      const brassTrim = new THREE.Mesh(new THREE.BoxGeometry(cabW, 0.014, 0.014), this.matBrass);
      brassTrim.position.set(0, bayBotY + 0.018, frontZ + 0.115);
      this.cabinetGroup.add(brassTrim);

      const ledHousing = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.16, 0.026, 0.060), this.matBrass);
      ledHousing.position.set(0, bayTopY - 0.013, frontZ - 0.28);
      this.cabinetGroup.add(ledHousing);

      const ledStrip = new THREE.Mesh(new THREE.PlaneGeometry(cabW - 0.24, 0.022), this.matLed);
      ledStrip.rotation.x = Math.PI / 2;
      ledStrip.position.set(0, bayTopY - 0.027, frontZ - 0.28);
      this.cabinetGroup.add(ledStrip);

      // 클린 뉴트럴 화이트 다운라이트 워시 (백월 우드 루버 질감을 은은히 비춤)
      const washes = 3;
      for (let w = 0; w < washes; w++) {
        const wx = ((w + 0.5) / washes - 0.5) * (cabW * 0.86);
        const washMat = new THREE.MeshBasicMaterial({
          map: this.glowWashTex,
          color: 0xf4f4f6,
          transparent: true,
          opacity: this.isLight ? 0.07 : 0.11,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const wash = new THREE.Mesh(new THREE.PlaneGeometry(cabW * 0.40, rowH * 0.90), washMat);
        wash.position.set(wx, bayTopY - rowH * 0.46, backZ + 0.064);
        this.cabinetGroup.add(wash);
      }

      // 각 층 3-포인트 균일 분산 갤러리 언더-선반 조명 (중앙 과노출 핫스팟 제거, 좌·우 끝까지 자연스러운 조도)
      const lxs = [-cabW * 0.34, 0, cabW * 0.34];
      const lInt = this.isLight ? 0.62 : 0.68;
      for (let li = 0; li < lxs.length; li++) {
        const pt = new THREE.PointLight(0xfcfbfa, lInt, 7.6, 1.45);
        pt.position.set(lxs[li], bayTopY - 0.14, 0.52);
        this.lightsGroup.add(pt);
      }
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
    this.caseStyle = opts.caseStyle || "clear";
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
        const c = this._buildFaceCase(entry.film, this.caseStyle, entry.poster, entry.tmdbId, idx);
        const bx = startX + col * colStep;
        const by = arch.shelfTopYs[r];
        const bz = 0.08;
        const baseRotY = cols === 3 ? (col === 0 ? 0.064 : col === 2 ? -0.064 : 0.014) : (col === 0 ? 0.05 : -0.05);
        c.basePos = new THREE.Vector3(bx, by, bz);
        c.baseRotY = baseRotY;
        c.baseRotX = -0.018;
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
      const spW = this.caseStyle === "dvd" ? 0.248 : 0.228;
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

        const c = this._buildSpineCase(entry.film, this.caseStyle, entry.poster, entry.tmdbId, hJitter, idx);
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
      this.camParallax.tx = clamp(nx * 0.36, -0.36, 0.36);
      this.camParallax.ty = clamp(ny * 0.18, -0.18, 0.18);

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
