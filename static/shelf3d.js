// shelf3d.js — FILM ARCHIVE 초경량 모바일·PC 극실사 3D PBR 진열장 (v112)
import * as THREE from "/watchroom/vendor/three/build/three.module.js";

const TEX_BASE = "/watchroom/textures/";
const BD_LOGO_URL = "/shelf-bd-logo.png";
const DVD_LOGO_URL = "/shelf-dvd-logo.png";
const BD_FRAME_PC = "/shelf-bd-frame.webp?v=112";
const BD_FRAME_MOB = "/shelf-bd-frame-m.webp?v=112";
const BD_FRAME_PNG = "/shelf-bd-frame.png?v=112";
const DVD_FRAME_PC = "/shelf-dvd-frame.webp?v=112";
const DVD_FRAME_MOB = "/shelf-dvd-frame-m.webp?v=112";
const DVD_FRAME_PNG = "/shelf-dvd-frame.png?v=112";
const CLEAR_FRAME_PC = "/shelf-clear-frame.webp?v=177";
const CLEAR_FRAME_MOB = "/shelf-clear-frame-m.webp?v=177";
const CLEAR_FRAME_PNG = "/shelf-clear-frame.png?v=177";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function toSameOriginPoster(url, targetSz = "w500") {
  if (!url) return "";
  const s = String(url).trim();
  const m = s.match(/^https?:\/\/image\.tmdb\.org\/t\/p\/(w\d+|original)(\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp))$/i);
  if (m) {
    return "/api/watch/tmdb-img/" + targetSz + m[2];
  }
  return s;
}

/* ── 클린 뉴트럴 화이트 갤러리 IBL 환경맵 (모바일 256×128 초경량 / PC 512×256) ── */
function buildCleanGalleryEnv(renderer, isLight, isMobile) {
  const c = document.createElement("canvas");
  c.width = isMobile ? 256 : 512;
  c.height = isMobile ? 128 : 256;
  const w = c.width, h = c.height;
  const g = c.getContext("2d");

  const bg = g.createLinearGradient(0, 0, 0, h);
  if (isLight) {
    bg.addColorStop(0.0, "#ececec");
    bg.addColorStop(0.45, "#cccccc");
    bg.addColorStop(1.0, "#7a7a7a");
  } else {
    bg.addColorStop(0.0, "#1d1d20");
    bg.addColorStop(0.40, "#121215");
    bg.addColorStop(0.75, "#09090b");
    bg.addColorStop(1.0, "#040405");
  }
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  const softPool = (cx, cy, rx, ry, col0, col1, alpha) => {
    g.save();
    g.translate(cx * w, cy * h);
    g.scale(rx * w, ry * h);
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

  softPool(0.50, 0.14, 0.34, 0.15, "#ffffff", "rgba(235,235,238,0.28)", isLight ? 0.52 : 0.36);
  softPool(0.28, 0.33, 0.17, 0.17, "#f4f4f6", "rgba(210,210,214,0.18)", isLight ? 0.36 : 0.24);
  softPool(0.72, 0.33, 0.17, 0.17, "#f4f4f6", "rgba(210,210,214,0.18)", isLight ? 0.36 : 0.24);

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

/* ── 실물 케이스 윤곽선 (비대칭 라운드 코너) ── */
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

/* ── 책등용 3D 둥근 반원/타원 아치 본체 (공유 지오메트리) ── */
function makeRoundedSpineBodyGeo(SW, SH, SD, bulge, bevT, bevS, isMobile) {
  const hw = Math.max(0.02, SW * 0.5 - bevS);
  const b = Math.max(0.008, bulge - bevS);
  const backY = Math.max(0.2, SD - bevS);
  const segs = isMobile ? 8 : 12;

  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  for (let i = 1; i <= segs; i++) {
    const t = Math.PI * (1 - i / segs);
    s.lineTo(hw * Math.cos(t), -b * Math.sin(t));
  }
  s.lineTo(hw, backY);
  s.lineTo(-hw, backY);
  s.closePath();

  const bodyH = Math.max(0.1, SH - bevT * 2);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: bodyH,
    bevelEnabled: true,
    bevelThickness: bevT,
    bevelSize: bevS,
    bevelSegments: isMobile ? 2 : 3,
    curveSegments: isMobile ? 6 : 10,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevT, 0);
  return geo;
}

/* ── 책등 둥근 앞면 원통 곡면 슬리브 지오메트리 (공유) ── */
function makeCurvedSpineFaceGeo(SW, SH, bulge, topTrim, botTrim, segs = 10) {
  const hw = SW * 0.492;
  const y0 = botTrim;
  const y1 = SH - topTrim;
  const eps = 0.0028;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const ang = Math.PI * (1 - u);
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    let nx = bulge * ca;
    let nz = hw * sa;
    const nlen = Math.hypot(nx, nz) || 1;
    nx /= nlen; nz /= nlen;

    const x = hw * ca + nx * eps;
    const z = bulge * sa + nz * eps;

    positions.push(x, y0, z);
    uvs.push(u, 0);
    positions.push(x, y1, z);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segs; i++) {
    const bl = i * 2;
    const tl = bl + 1;
    const br = bl + 2;
    const tr = bl + 3;
    indices.push(bl, br, tr, bl, tr, tl);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* ── 클리어 케이스 포스터 엣지 음영 오버레이 ── */
function makeClearEdgeOverlayTex() {
  const W = 128, H = 192;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.clearRect(0, 0, W, H);

  const topSh = g.createLinearGradient(0, 0, 0, 8);
  topSh.addColorStop(0, "rgba(0,0,0,0.22)");
  topSh.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = topSh; g.fillRect(0, 0, W, 8);

  const leftSh = g.createLinearGradient(0, 0, 7, 0);
  leftSh.addColorStop(0, "rgba(0,0,0,0.20)");
  leftSh.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = leftSh; g.fillRect(0, 0, 7, H);

  const rightSh = g.createLinearGradient(W - 6, 0, W, 0);
  rightSh.addColorStop(0, "rgba(0,0,0,0)");
  rightSh.addColorStop(1, "rgba(0,0,0,0.18)");
  g.fillStyle = rightSh; g.fillRect(W - 6, 0, 6, H);

  const botSh = g.createLinearGradient(0, H - 7, 0, H);
  botSh.addColorStop(0, "rgba(0,0,0,0)");
  botSh.addColorStop(1, "rgba(0,0,0,0.18)");
  g.fillStyle = botSh; g.fillRect(0, H - 7, W, 7);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowWashTex() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 11, 3, 64, 64, 69);
  gr.addColorStop(0.0, "rgba(255,255,255,0.88)");
  gr.addColorStop(0.32, "rgba(244,244,246,0.36)");
  gr.addColorStop(0.65, "rgba(232,232,236,0.09)");
  gr.addColorStop(1.0, "rgba(220,220,224,0.0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeContactAOTex() {
  const c = document.createElement("canvas");
  c.width = 96; c.height = 96;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(48, 48, 8, 48, 48, 46);
  gr.addColorStop(0.0, "rgba(0,0,0,0.90)");
  gr.addColorStop(0.52, "rgba(0,0,0,0.52)");
  gr.addColorStop(0.82, "rgba(0,0,0,0.14)");
  gr.addColorStop(1.0, "rgba(0,0,0,0.0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 96, 96);
  return new THREE.CanvasTexture(c);
}

/* ── 모바일용 무지개빛 광학 데이터면 텍스처 (MeshPhysicalMaterial 없이도 실물 CD 뒷면 광택 구현) ── */
function makeDiscBackDataTexture() {
  const S = 256, cx = S / 2, cy = S / 2;
  const c = document.createElement("canvas");
  c.width = S; c.height = S;
  const g = c.getContext("2d");
  g.fillStyle = "#bcc6d6";
  g.fillRect(0, 0, S, S);
  const colors = [
    "rgba(110,185,255,0.36)",
    "rgba(180,120,255,0.30)",
    "rgba(110,240,210,0.34)",
    "rgba(255,215,130,0.26)",
  ];
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate(cx, cy);
    g.rotate(i * (Math.PI / 2) + 0.35);
    const gr = g.createLinearGradient(-cx, -40, cx, 40);
    gr.addColorStop(0.0, "rgba(255,255,255,0)");
    gr.addColorStop(0.45, colors[i]);
    gr.addColorStop(0.55, "rgba(255,255,255,0.38)");
    gr.addColorStop(1.0, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, cx, -0.55, 0.55);
    g.closePath();
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeTypoCoverCanvas(film, w = 320, h = 450) {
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
  g.lineWidth = 2;
  g.strokeRect(16, 16, w - 32, h - 32);

  g.fillStyle = "rgba(255,255,255,0.46)";
  g.font = "600 14px Archivo, 'Noto Sans KR', sans-serif";
  g.textAlign = "center";
  g.fillText(String((film && film.year) || ""), w / 2, 52);

  const title = String((film && film.ko) || "");
  g.fillStyle = fg;
  const fs = title.length > 14 ? 22 : title.length > 8 ? 28 : 34;
  g.font = `800 ${fs}px 'Noto Sans KR', sans-serif`;
  const words = title.split(" ");
  const lines = [];
  let cur = "";
  for (const wd of words) {
    const nxt = cur ? cur + " " + wd : wd;
    if (g.measureText(nxt).width > w - 56 && cur) {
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
    g.font = "500 15px 'Noto Sans KR', sans-serif";
    g.fillText(String(film.dir), w / 2, h - 46);
  }
  return c;
}

/* ── 공유 스크래치 캔버스 (책등/색상 샘플링 시 임시 캔버스 중복 할당 0회) ── */
let _SPINE_PAPER_GRAIN = null;
let _SCRATCH_BLUR = null;
let _SCRATCH_MOOD = null;

function getSpinePaperGrain() {
  if (_SPINE_PAPER_GRAIN) return _SPINE_PAPER_GRAIN;
  const c = document.createElement("canvas");
  c.width = 128; c.height = 256;
  const g = c.getContext("2d");
  const id = g.createImageData(128, 256);
  const d = id.data;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 128; x++) {
      const idx = (y * 128 + x) * 4;
      const n1 = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const v = Math.abs(n1);
      d[idx] = d[idx + 1] = d[idx + 2] = v > 0.5 ? 255 : 0;
      d[idx + 3] = Math.round(Math.abs(v - 0.5) * 24);
    }
  }
  g.putImageData(id, 0, 0);
  _SPINE_PAPER_GRAIN = c;
  return c;
}

function getScratchBlur() {
  if (!_SCRATCH_BLUR) {
    _SCRATCH_BLUR = document.createElement("canvas");
    _SCRATCH_BLUR.width = 12;
    _SCRATCH_BLUR.height = 72;
  }
  return _SCRATCH_BLUR;
}

function sampleMoodColor(img) {
  try {
    if (!_SCRATCH_MOOD) {
      _SCRATCH_MOOD = document.createElement("canvas");
      _SCRATCH_MOOD.width = 12;
      _SCRATCH_MOOD.height = 18;
    }
    const g = _SCRATCH_MOOD.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, 12, 18);
    const d = g.getImageData(0, 0, 12, 18).data;
    let r = 0, gr = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const rr = d[i], gg = d[i + 1], bb = d[i + 2];
      const lum = 0.299 * rr + 0.587 * gg + 0.114 * bb;
      if (lum > 14 && lum < 240) { r += rr; gr += gg; b += bb; n++; }
    }
    if (n > 6) {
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

/* ── TMDB 공식 영화 타이틀 로고 PNG 후처리: 여백 크롭 + 검정 로고 자동 화이트 변환 ── */
function prepareSpineTitleLogo(img, maxDim = 384) {
  try {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return null;

    const sc = Math.min(1, maxDim / Math.max(iw, ih));
    const cw = Math.max(1, Math.round(iw * sc));
    const ch = Math.max(1, Math.round(ih * sc));
    const tmp = document.createElement("canvas");
    tmp.width = cw; tmp.height = ch;
    const g = tmp.getContext("2d", { willReadFrequently: true });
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
            lumSum += lum;
            satSum += (mx > 0 ? (mx - mn) / mx : 0);
            pxCount++;
          }
        }
      }
    }
    if (maxX < minX || maxY < minY || pxCount < 8) return null;

    const avgLum = lumSum / pxCount;
    const avgSat = satSum / pxCount;
    if (avgLum < 78 && avgSat < 0.24) {
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 0) { d[i] = 244; d[i + 1] = 243; d[i + 2] = 240; }
      }
      g.putImageData(idata, 0, 0);
    } else if (avgLum < 56 && avgSat >= 0.24) {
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

/* ── 초고속 실사 책등 텍스처 생성 (가우시안 블러 제거 + 모바일 120×720 / PC 160×960) ── */
function makeSpineTexture(film, caseStyle, moodBg, brandLogoImg, titleLogoCanvas, posterImg, isMobile, maxAniso) {
  const W = 160, H = 960;
  const scale = isMobile ? 0.75 : 1.0;
  const c = document.createElement("canvas");
  c.width = Math.round(W * scale);
  c.height = Math.round(H * scale);
  const g = c.getContext("2d");
  if (scale !== 1.0) g.scale(scale, scale);

  const baseCol = (moodBg && moodBg.startsWith("rgb")) ? moodBg : "#16171b";
  const baseGrad = g.createLinearGradient(0, 0, 0, H);
  baseGrad.addColorStop(0.0, "#101114");
  baseGrad.addColorStop(0.28, baseCol);
  baseGrad.addColorStop(0.76, baseCol);
  baseGrad.addColorStop(1.0, "#0c0d10");
  g.fillStyle = baseGrad;
  g.fillRect(0, 0, W, H);

  if (posterImg && (posterImg.naturalWidth || posterImg.width) > 0) {
    try {
      const iw = posterImg.naturalWidth || posterImg.width;
      const ih = posterImg.naturalHeight || posterImg.height;
      const blurC = getScratchBlur();
      const bgCtx = blurC.getContext("2d");
      bgCtx.imageSmoothingEnabled = true;
      bgCtx.drawImage(posterImg, 0, 0, iw, ih, 0, 0, 12, 72);

      g.save();
      g.imageSmoothingEnabled = true;
      g.globalAlpha = 0.62;
      g.drawImage(blurC, 0, 0, 12, 72, 0, 0, W, H);

      const sliceW = Math.max(12, Math.round(iw * 0.22));
      g.globalAlpha = 0.24;
      g.drawImage(posterImg, 0, 0, sliceW, ih, 0, 0, W, H);
      g.restore();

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

  if (!isMobile) {
    const grain = getSpinePaperGrain();
    for (let gy = 0; gy < H; gy += grain.height) {
      g.drawImage(grain, 0, 0, grain.width, grain.height, 0, gy, W, grain.height);
    }
  }

  const isRoundSpine = (caseStyle === "bluray" || caseStyle === "dvd");
  const cyl = g.createLinearGradient(0, 0, W, 0);
  cyl.addColorStop(0.0,  isRoundSpine ? "rgba(0,0,0,0.42)" : "rgba(0,0,0,0.62)");
  cyl.addColorStop(0.08, isRoundSpine ? "rgba(0,0,0,0.14)" : "rgba(0,0,0,0.24)");
  cyl.addColorStop(0.18, "rgba(255,255,255,0.05)");
  cyl.addColorStop(0.50, "rgba(255,255,255,0.02)");
  cyl.addColorStop(0.82, "rgba(0,0,0,0.04)");
  cyl.addColorStop(0.92, isRoundSpine ? "rgba(0,0,0,0.16)" : "rgba(0,0,0,0.26)");
  cyl.addColorStop(1.0,  isRoundSpine ? "rgba(0,0,0,0.46)" : "rgba(0,0,0,0.66)");
  g.fillStyle = cyl;
  g.fillRect(0, 0, W, H);

  g.fillStyle = "rgba(255,255,255,0.05)";
  g.fillRect(5, 8, 1, H - 16);
  g.fillRect(W - 6, 8, 1, H - 16);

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
    // 스카나보 클리어 케이스 특유의 상/하 투명 아크릴 엔드캡 굴절 + 얇은 PP 필름 세로 하이라이트
    const topRim = g.createLinearGradient(0, 0, 0, 28);
    topRim.addColorStop(0.0, "rgba(18,22,28,0.82)");
    topRim.addColorStop(0.18, "rgba(218,226,236,0.28)");
    topRim.addColorStop(0.38, "rgba(10,12,16,0.48)");
    topRim.addColorStop(1.0, "rgba(0,0,0,0)");
    g.fillStyle = topRim;
    g.fillRect(0, 0, W, 28);
    const botRim = g.createLinearGradient(0, H - 26, 0, H);
    botRim.addColorStop(0.0, "rgba(0,0,0,0)");
    botRim.addColorStop(0.62, "rgba(10,12,16,0.44)");
    botRim.addColorStop(0.84, "rgba(212,220,230,0.22)");
    botRim.addColorStop(1.0, "rgba(12,14,18,0.84)");
    g.fillStyle = botRim;
    g.fillRect(0, H - 26, W, 26);
    const sheen = g.createLinearGradient(0, 0, W, 0);
    sheen.addColorStop(0.0, "rgba(255,255,255,0)");
    sheen.addColorStop(0.22, "rgba(235,242,250,0.10)");
    sheen.addColorStop(0.32, "rgba(255,255,255,0.03)");
    sheen.addColorStop(0.78, "rgba(220,230,242,0.05)");
    sheen.addColorStop(1.0, "rgba(255,255,255,0)");
    g.fillStyle = sheen;
    g.fillRect(0, 0, W, H);
  }

  const titleCenterY = caseStyle === "clear" ? 462 : 486;
  if (titleLogoCanvas && titleLogoCanvas.width > 0 && titleLogoCanvas.height > 0) {
    const lw = titleLogoCanvas.width;
    const lh = titleLogoCanvas.height;
    const ar = lw / lh;
    g.save();
    if (ar >= 0.85) {
      g.translate(W / 2, titleCenterY);
      g.rotate(Math.PI / 2);
      const sc = Math.min(620 / lw, 108 / lh);
      const dw = lw * sc, dh = lh * sc;
      g.drawImage(titleLogoCanvas, -dw / 2, -dh / 2, dw, dh);
    } else {
      const sc = Math.min(114 / lw, 440 / lh);
      const dw = lw * sc, dh = lh * sc;
      g.drawImage(titleLogoCanvas, W / 2 - dw / 2, titleCenterY - dh / 2, dw, dh);
    }
    g.restore();
  } else {
    g.save();
    g.translate(W / 2, titleCenterY);
    g.rotate(Math.PI / 2);
    const rawTitle = String((film && film.ko) || "").trim().slice(0, 28);
    const maxLen = 640;
    const displayFont = (sz) => `400 ${sz}px "Black Han Sans", "Noto Sans KR", "Apple SD Gothic Neo", sans-serif`;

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
      g.strokeStyle = "rgba(0,0,0,0.68)";
      g.lineWidth = Math.max(3, fs * 0.065);
      const inkGrad = g.createLinearGradient(0, yOff - fs * 0.55, 0, yOff + fs * 0.55);
      inkGrad.addColorStop(0.0, "#ffffff");
      inkGrad.addColorStop(0.55, "#f0efe9");
      inkGrad.addColorStop(1.0, "#d7d6cf");
      g.fillStyle = inkGrad;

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

  g.fillStyle = "rgba(255,255,255,0.07)";
  g.fillRect(0, H - 4, W, 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso || 4;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/* ── 광학 디스크 외곽 곡선 저작권 문구 ── */
function drawCurvedRimText(g, text, cx, cy, radius, startAngle, stepAngle) {
  g.save();
  g.font = "600 11.5px Archivo, 'Noto Sans KR', sans-serif";
  g.fillStyle = "rgba(232,235,242,0.72)";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const chars = Array.from(text);
  let ang = startAngle;
  for (let i = 0; i < chars.length; i++) {
    g.save();
    g.translate(cx + Math.cos(ang) * radius, cy + Math.sin(ang) * radius);
    g.rotate(ang + Math.PI / 2);
    g.fillText(chars[i], 0, 0);
    g.restore();
    ang += stepAngle;
  }
  g.restore();
}

/* ── 영화 프린팅 디스크 라벨 텍스처 (모바일 512×512 고속 / PC 1024×1024 고선명) ── */
function makeDiscLabelTexture(film, caseStyle, posterImg, titleLogoCanvas, brandLogoImg, isMobile, maxAniso) {
  const LOG = 1024;
  const sc = isMobile ? 0.5 : 1.0;
  const cx = LOG / 2, cy = LOG / 2;
  const outerR = 496;
  const hubR = 172;
  const c = document.createElement("canvas");
  c.width = Math.round(LOG * sc);
  c.height = Math.round(LOG * sc);
  const g = c.getContext("2d");
  if (sc !== 1.0) g.scale(sc, sc);

  g.clearRect(0, 0, LOG, LOG);
  g.save();
  g.beginPath();
  g.arc(cx, cy, outerR, 0, Math.PI * 2);
  g.clip();

  const baseGr = g.createRadialGradient(cx, cy, hubR * 0.8, cx, cy, outerR);
  baseGr.addColorStop(0.0, "#1d2028");
  baseGr.addColorStop(0.6, "#13151b");
  baseGr.addColorStop(1.0, "#090a0d");
  g.fillStyle = baseGr;
  g.fillRect(0, 0, LOG, LOG);

  if (posterImg && (posterImg.naturalWidth || posterImg.width) > 0) {
    try {
      const iw = posterImg.naturalWidth || posterImg.width;
      const ih = posterImg.naturalHeight || posterImg.height;
      const scale = Math.max(LOG / iw, LOG / ih) * 1.06;
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = (LOG - dw) / 2;
      const dy = Math.min(0, -((dh - LOG) * 0.24));
      g.imageSmoothingEnabled = true;
      g.drawImage(posterImg, dx, dy, dw, dh);
    } catch (e) {}
  } else {
    const fbg = (film && film.bg) || "#1c1e26";
    const gr = g.createLinearGradient(0, 0, 0, LOG);
    gr.addColorStop(0, fbg);
    gr.addColorStop(1, "#0b0c10");
    g.fillStyle = gr;
    g.fillRect(0, 0, LOG, LOG);
  }

  const botGrad = g.createLinearGradient(0, LOG * 0.44, 0, LOG);
  botGrad.addColorStop(0.0, "rgba(0,0,0,0.0)");
  botGrad.addColorStop(0.32, "rgba(4,5,8,0.44)");
  botGrad.addColorStop(0.66, "rgba(4,5,8,0.82)");
  botGrad.addColorStop(1.0, "rgba(3,4,6,0.95)");
  g.fillStyle = botGrad;
  g.fillRect(0, LOG * 0.44, LOG, LOG * 0.56);

  const rimVig = g.createRadialGradient(cx, cy, outerR * 0.72, cx, cy, outerR);
  rimVig.addColorStop(0.0, "rgba(0,0,0,0)");
  rimVig.addColorStop(0.84, "rgba(0,0,0,0.22)");
  rimVig.addColorStop(1.0, "rgba(0,0,0,0.68)");
  g.fillStyle = rimVig;
  g.fillRect(0, 0, LOG, LOG);

  g.save();
  g.translate(cx, cy);
  for (let i = 0; i < 2; i++) {
    g.save();
    g.rotate(i * Math.PI + 0.58);
    const cone = g.createLinearGradient(-outerR, -120, outerR, 120);
    cone.addColorStop(0.0, "rgba(255,255,255,0)");
    cone.addColorStop(0.46, "rgba(255,255,255,0.03)");
    cone.addColorStop(0.50, "rgba(255,255,255,0.11)");
    cone.addColorStop(0.54, "rgba(255,255,255,0.03)");
    cone.addColorStop(1.0, "rgba(255,255,255,0)");
    g.fillStyle = cone;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, outerR, -0.45, 0.45);
    g.closePath();
    g.fill();
    g.restore();
  }
  g.restore();

  const dirStr = film && film.dir ? String(film.dir).toUpperCase() : "";
  const yearStr = film && film.year ? String(film.year) : "";
  if (dirStr) {
    g.save();
    g.font = "700 18px Archivo, 'Noto Sans KR', sans-serif";
    g.fillStyle = "rgba(242,243,246,0.82)";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(`DIRECTED BY ${dirStr}`, cx, 672, 460);
    g.restore();
  }

  if (titleLogoCanvas && titleLogoCanvas.width > 0 && titleLogoCanvas.height > 0) {
    const lw = titleLogoCanvas.width;
    const lh = titleLogoCanvas.height;
    const lsc = Math.min(540 / lw, 128 / lh);
    const dw = lw * lsc, dh = lh * lsc;
    g.drawImage(titleLogoCanvas, cx - dw / 2, 748 - dh / 2, dw, dh);
  } else {
    const raw = String((film && film.ko) || "").trim().slice(0, 18);
    const fs = raw.length <= 4 ? 76 : raw.length <= 8 ? 64 : raw.length <= 12 ? 52 : 42;
    g.save();
    g.font = `400 ${fs}px "Black Han Sans", "Noto Sans KR", sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.strokeStyle = "rgba(0,0,0,0.72)";
    g.lineWidth = Math.max(3, fs * 0.06);
    g.fillStyle = "#f5f4ef";
    g.strokeText(raw, cx, 748, 560);
    g.fillText(raw, cx, 748, 560);
    g.restore();
  }

  const badgeY = 868;
  g.save();
  g.strokeStyle = "rgba(255,255,255,0.22)";
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(cx - 170, 826);
  g.lineTo(cx + 170, 826);
  g.stroke();

  if (brandLogoImg) {
    const bw = caseStyle === "dvd" ? 96 : 92;
    const bh = bw * (brandLogoImg.naturalHeight / Math.max(1, brandLogoImg.naturalWidth));
    g.globalAlpha = 0.90;
    g.drawImage(brandLogoImg, cx - bw / 2, badgeY - bh / 2, bw, bh);
  } else {
    g.fillStyle = "rgba(235,237,242,0.82)";
    g.font = "700 19px Archivo, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("FILM ARCHIVE · COLLECTOR DISC", cx, badgeY);
  }

  g.globalAlpha = 0.72;
  g.fillStyle = "#e6e8ee";
  g.font = "700 13px Archivo, sans-serif";
  g.textAlign = "right";
  g.fillText(caseStyle === "dvd" ? "NTSC · ALL" : "4K UHD · REGION A", cx - 72, badgeY + 1);
  g.textAlign = "left";
  g.fillText(yearStr ? `${yearStr} EDITION` : "ARCHIVAL MASTER", cx + 72, badgeY + 1);
  g.restore();

  if (!isMobile) {
    const enTitle = String((film && (film.en || film.ko)) || "FILM ARCHIVE").toUpperCase().slice(0, 32);
    const rimMsg = `FILM ARCHIVE COLLECTOR EDITION  ·  ${enTitle}  ·  ${yearStr || "2026"}  ·  ALL RIGHTS RESERVED  ·  UNAUTHORIZED DUPLICATION PROHIBITED  ·  DIGITAL MASTER  `;
    drawCurvedRimText(g, rimMsg, cx, cy, outerR - 18, Math.PI * 0.62, 0.0158);
  }

  g.strokeStyle = "rgba(235,240,248,0.58)";
  g.lineWidth = 4;
  g.beginPath();
  g.arc(cx, cy, hubR + 3, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = "rgba(255,255,255,0.28)";
  g.lineWidth = 2;
  g.beginPath();
  g.arc(cx, cy, outerR - 2, 0, Math.PI * 2);
  g.stroke();

  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso || 4;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/* ── 실물 3D 광학 디스크 공용 지오메트리 (모바일 40세그먼트 / PC 64세그먼트) ── */
function buildOpticalDiscGeos(isMobile) {
  const outerR = 0.66;
  const holeR  = 0.095;
  const mirrorInR  = 0.196;
  const labelInR   = 0.222;
  const thickness  = 0.015;
  const segs = isMobile ? 40 : 64;

  const discShape = new THREE.Shape();
  discShape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
  discShape.holes.push(centerHole);

  const bodyGeo = new THREE.ExtrudeGeometry(discShape, {
    depth: thickness,
    bevelEnabled: !isMobile,
    bevelThickness: 0.0022,
    bevelSize: 0.0022,
    bevelSegments: 2,
    curveSegments: segs,
  });
  bodyGeo.translate(0, 0, -thickness / 2);
  bodyGeo.userData.sharedGeo = true;

  const hubGeo = new THREE.RingGeometry(holeR, mirrorInR + 0.004, segs, 1);
  hubGeo.userData.sharedGeo = true;
  const mirrorGeo = new THREE.RingGeometry(mirrorInR, labelInR + 0.004, segs, 1);
  mirrorGeo.userData.sharedGeo = true;
  const labelGeo = new THREE.RingGeometry(labelInR, outerR - 0.004, segs, 1);
  labelGeo.userData.sharedGeo = true;
  const dataGeo = new THREE.RingGeometry(mirrorInR, outerR - 0.004, segs, 1);
  dataGeo.userData.sharedGeo = true;
  const hitGeo = new THREE.CylinderGeometry(outerR + 0.04, outerR + 0.04, 0.08, 18);
  hitGeo.rotateX(Math.PI / 2);
  hitGeo.userData.sharedGeo = true;

  return { outerR, holeR, thickness, bodyGeo, hubGeo, mirrorGeo, labelGeo, dataGeo, hitGeo };
}

function easeOutCubic(t) {
  const k = 1 - clamp(t, 0, 1);
  return 1 - k * k * k;
}

class PhotorealShelf3D {
  constructor(mountEl, callbacks) {
    this.mount = mountEl;
    this.cb = callbacks || {};
    this.isMobile = window.matchMedia("(max-width: 760px)").matches || ("ontouchstart" in window && navigator.maxTouchPoints > 0 && window.innerWidth <= 900);
    this.view = "face";
    this.caseStyle = "clear";
    this.items = [];
    this.selectedId = null;
    this.removeMode = false;
    this.isLight = false;
    this.themeName = "dark";
    this.disposed = false;
    this.inViewport = true;
    this.docVisible = !document.hidden;
    this.contextLost = false;

    this.texLoader = new THREE.TextureLoader();
    this.texLoader.setCrossOrigin("anonymous");
    this.posterCache = new Map();
    this.spineImgCache = new Map();
    this.titleLogoCache = new Map();
    this.logoQueue = [];
    this.logoActive = 0;
    this.spineRedrawQueue = [];
    this.pbrCache = new Map();
    this.logoImg = { bluray: null, dvd: null };
    this.caseGeos = {};
    this.frameTex = { bluray: null, dvd: null, clear: null };
    this.frameMat = { bluray: null, dvd: null, clear: null };

    this.cases = [];
    this.spineInst = null;
    this._dummyObj = new THREE.Object3D();
    this.cabinetGroup = new THREE.Group();
    this.casesGroup = new THREE.Group();
    this.showcaseGroup = new THREE.Group();
    this.showcase = null;
    this._layoutSig = "";
    this._lastTime = performance.now();
    this._rafId = 0;
    this._dirty = true;

    this.hovered = null;
    this.pointerNDC = new THREE.Vector2(99, 99);
    this.camParallax = { tx: 0, ty: 0, cx: 0, cy: 0 };
    this.raycaster = new THREE.Raycaster();
    this.dragState = null;
    this._pendingPtr = null;

    this._initGL();
    this._initCaseAssets();
    this._loadBrandLogos();
    this._ensureDisplayFont();
    this._bindEvents();
    this._bindLifecycle();
    this._wake(true);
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

    const isMob = this.isMobile;
    const dpr = window.devicePixelRatio || 1;
    const r = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !isMob,
      alpha: false,
      powerPreference: isMob ? "default" : "high-performance",
      stencil: false,
    });
    r.setPixelRatio(isMob ? Math.min(dpr, 1.5) : Math.min(2.0, Math.max(dpr, 1.5)));
    r.toneMapping = THREE.NeutralToneMapping || THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = !isMob;
    if (!isMob) {
      r.shadowMap.type = THREE.PCFShadowMap;
      r.shadowMap.autoUpdate = false;
      r.shadowMap.needsUpdate = true;
    }
    this.renderer = r;
    this.maxAniso = isMob ? Math.min(4, r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 2)
                          : Math.min(8, r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 4);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050506);
    this.envRT = buildCleanGalleryEnv(r, false, isMob);
    this.scene.environment = this.envRT.texture;
    if (typeof this.scene.environmentIntensity === "number") {
      this.scene.environmentIntensity = 0.26;
    }

    this.camera = new THREE.PerspectiveCamera(22, 1.2, 0.1, 80);
    this.camBase = new THREE.Vector3(0, 0, 14);
    this.camTarget = new THREE.Vector3(0, 0, 0);

    this.ambLight = new THREE.AmbientLight(0xffffff, 0.78);
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x2a2623, 0.48);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.05);
    this.keyLight.position.set(-1.8, 6.4, 8.2);
    if (!isMob) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.near = 1.0;
      this.keyLight.shadow.camera.far = 28.0;
      this.keyLight.shadow.bias = -0.0006;
      this.keyLight.shadow.normalBias = 0.025;
    }

    this.fillLight = new THREE.DirectionalLight(0xf6f7fa, 0.38);
    this.fillLight.position.set(5.0, 2.6, 6.0);

    this.scene.add(
      this.ambLight,
      this.hemiLight,
      this.keyLight,
      this.keyLight.target,
      this.fillLight,
      this.cabinetGroup,
      this.casesGroup,
      this.showcaseGroup
    );

    this.glowWashTex = makeGlowWashTex();
    this.contactAOTex = makeContactAOTex();

    this.blankTex = new THREE.DataTexture(new Uint8Array([18, 19, 24, 255]), 1, 1);
    this.blankTex.colorSpace = THREE.SRGBColorSpace;
    this.blankTex.needsUpdate = true;

    this.matWalnut = this._makePbrWood("lounge/walnut", {
      color: 0x9c785c, roughness: 0.56, metalness: 0.03, normal: 0.65, repeat: [2.2, 0.65],
    });
    this.matFrameWood = this._makePbrWood("cinema/dark_wood", {
      color: 0x6b5240, roughness: 0.68, metalness: 0.03, normal: 0.56, repeat: [1.4, 1.8],
    });
    this.matBackWood = this._makePbrWood("cinema/dark_wood", {
      color: 0x453429, roughness: 0.78, metalness: 0.02, normal: 0.48, repeat: [2.5, 2.2],
    });
    this.matBrass = this._makePbrWood("cinema/brushed_metal", {
      color: 0xb4a48a, roughness: 0.36, metalness: 0.78, normal: 0.26, repeat: [3.0, 0.3],
    });
    this.matLed = new THREE.MeshBasicMaterial({ color: 0xf4f4f6 });
    this.matHitHidden = new THREE.MeshBasicMaterial({ visible: false });
  }

  _initCaseAssets() {
    const isMob = this.isMobile;
    this.clearEdgeTex = makeClearEdgeOverlayTex();
    this.matClearEdge = new THREE.MeshBasicMaterial({
      map: this.clearEdgeTex,
      transparent: true,
      depthWrite: false,
    });

    this.matBluSpineShell = new THREE.MeshStandardMaterial({
      color: 0x1652a4,
      roughness: 0.28,
      metalness: 0.06,
      envMapIntensity: 0.72,
    });
    this.matDvdOuter = new THREE.MeshStandardMaterial({
      color: 0x18191e,
      roughness: 0.64,
      metalness: 0.04,
      envMapIntensity: 0.40,
    });
    this.matClearOuter = isMob
      ? new THREE.MeshStandardMaterial({
          color: 0xd4dde8,
          roughness: 0.09,
          metalness: 0.12,
          transparent: true,
          opacity: 0.22,
          envMapIntensity: 0.92,
          depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xdce4ef,
          roughness: 0.055,
          metalness: 0.02,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          ior: 1.49,
          specularIntensity: 0.95,
          transparent: true,
          opacity: 0.23,
          envMapIntensity: 1.25,
          depthWrite: false,
        });
    this.matClearInner = new THREE.MeshStandardMaterial({
      color: 0x171a20,
      roughness: 0.34,
      metalness: 0.06,
      envMapIntensity: 0.42,
    });
    this.matSeam = new THREE.MeshStandardMaterial({ color: 0x040507, roughness: 0.90, metalness: 0.0 });
    this.matContact = new THREE.MeshBasicMaterial({
      map: this.contactAOTex,
      transparent: true,
      opacity: 0.80,
      depthWrite: false,
    });

    const loadShellFrame = (key, primaryUrl, fallbackPng, roughVal) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 0.34,
        transparent: true,
        opacity: 0.0,
        roughness: roughVal,
        metalness: 0.04,
        envMapIntensity: 0.22,
        depthWrite: false,
      });
      this.frameMat[key] = mat;
      const applyTex = (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.maxAniso;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        this.frameTex[key] = tex;
        mat.map = tex;
        mat.emissiveMap = tex;
        mat.opacity = 1.0;
        mat.needsUpdate = true;
        this._wake();
      };
      this.texLoader.load(primaryUrl, applyTex, undefined, () => {
        this.texLoader.load(fallbackPng, applyTex);
      });
    };
    loadShellFrame("bluray", isMob ? BD_FRAME_MOB : BD_FRAME_PC, BD_FRAME_PNG, 0.38);
    loadShellFrame("dvd", isMob ? DVD_FRAME_MOB : DVD_FRAME_PC, DVD_FRAME_PNG, 0.62);
    loadShellFrame("clear", isMob ? CLEAR_FRAME_MOB : CLEAR_FRAME_PC, CLEAR_FRAME_PNG, 0.14);
    if (this.frameMat.clear) {
      this.frameMat.clear.emissiveIntensity = 0.12;
      this.frameMat.clear.metalness = 0.08;
      this.frameMat.clear.envMapIntensity = 0.72;
    }

    const buildShellGeos = (W, H, D, rTop, rBot, bevT, bevS, winSpec) => {
      const innerD = Math.max(0.02, D - bevT * 2);
      const outerShape = makeCaseShape(W - bevS * 2, H - bevS * 2, rTop, rBot);
      const outerGeo = new THREE.ExtrudeGeometry(outerShape, {
        depth: innerD,
        bevelEnabled: true,
        bevelThickness: bevT,
        bevelSize: bevS,
        bevelSegments: isMob ? 2 : 3,
        curveSegments: isMob ? 8 : 12,
      });
      outerGeo.translate(0, bevS, -innerD / 2);
      outerGeo.userData.sharedGeo = true;

      let coreGeo = null;
      if (!winSpec) {
        const coreShape = makeCaseShape(W - 0.070, H - 0.070, Math.max(0.018, rTop - 0.020), Math.max(0.014, rBot - 0.014));
        coreGeo = new THREE.ExtrudeGeometry(coreShape, {
          depth: Math.max(0.02, D - 0.042),
          bevelEnabled: false,
          curveSegments: isMob ? 6 : 8,
        });
        coreGeo.translate(0, 0.035, -(D - 0.042) / 2);
        coreGeo.userData.sharedGeo = true;
      }

      const artW = winSpec ? (winSpec.w + 0.010) : (W - 0.052);
      const artH = winSpec ? (winSpec.h + 0.010) : (H - 0.052);
      const artGeo = new THREE.PlaneGeometry(artW, artH);
      artGeo.userData.sharedGeo = true;

      const frameGeo = new THREE.PlaneGeometry(W + 0.004, H + 0.004);
      frameGeo.userData.sharedGeo = true;

      const sideSpineGeo = new THREE.PlaneGeometry(D - 0.042, H - 0.14);
      sideSpineGeo.rotateY(-Math.PI / 2);
      sideSpineGeo.userData.sharedGeo = true;

      const aoGeo = new THREE.PlaneGeometry(W * 1.18, D * 3.6);
      aoGeo.rotateX(-Math.PI / 2);
      aoGeo.userData.sharedGeo = true;

      const seamGeo = new THREE.BoxGeometry(0.008, H - 0.14, 0.016);
      seamGeo.userData.sharedGeo = true;

      const notchGeo = new THREE.CylinderGeometry(0.044, 0.044, D * 0.50, 8);
      notchGeo.rotateX(Math.PI / 2);
      notchGeo.scale(0.28, 1.0, 1.0);
      notchGeo.userData.sharedGeo = true;

      const hitGeo = new THREE.BoxGeometry(W + 0.06, H + 0.04, D + 0.14);
      hitGeo.translate(0, H / 2, 0);
      hitGeo.userData.sharedGeo = true;

      return { W, H, D, outerGeo, coreGeo, artGeo, frameGeo, sideSpineGeo, aoGeo, seamGeo, notchGeo, hitGeo, winSpec };
    };

    const bluW = 1.44, bluH = 1.82;
    const bluML = bluW * (36 / 768), bluMR = bluW * (26 / 768), bluMT = bluH * (132 / 972), bluMB = bluH * (27 / 972);
    this.caseGeos.bluray = buildShellGeos(bluW, bluH, 0.156, 0.088, 0.040, 0.014, 0.011, {
      headH: bluMT, w: bluW - bluML - bluMR, h: bluH - bluMT - bluMB,
      cx: (bluML - bluMR) * 0.5, cy: bluMB + (bluH - bluMT - bluMB) * 0.5,
    });

    const dvdW = 1.44, dvdH = 1.98;
    const dvdML = dvdW * (36 / 768), dvdMR = dvdW * (26 / 768), dvdMT = dvdH * (118 / 1059), dvdMB = dvdH * (29 / 1059);
    this.caseGeos.dvd = buildShellGeos(dvdW, dvdH, 0.166, 0.042, 0.034, 0.013, 0.010, {
      headH: dvdMT, w: dvdW - dvdML - dvdMR, h: dvdH - dvdMT - dvdMB,
      cx: (dvdML - dvdMR) * 0.5, cy: dvdMB + (dvdH - dvdMT - dvdMB) * 0.5,
    });

    const clrW = 1.44, clrH = 1.82;
    const clrML = clrW * (27 / 768), clrMR = clrW * (19 / 768), clrMT = clrH * (19 / 972), clrMB = clrH * (19 / 972);
    this.caseGeos.clear = buildShellGeos(clrW, clrH, 0.152, 0.034, 0.030, 0.012, 0.010, null);
    this.caseGeos.clear.artClearShift = { cx: (clrML - clrMR) * 0.5, cy: clrMB + (clrH - clrMT - clrMB) * 0.5 };

    this.spineGeos = {};
    const buildSharedSpine = (SW, baseH, SD, bulge, bevT, bevS, topTrim, botTrim, winRatio) => {
      const bodyGeo = makeRoundedSpineBodyGeo(SW, baseH, SD, bulge, bevT, bevS, isMob);
      bodyGeo.userData.sharedGeo = true;
      const frontGeo = makeCurvedSpineFaceGeo(SW, baseH, bulge, topTrim, botTrim, isMob ? 8 : 12);
      frontGeo.userData.sharedGeo = true;
      const hitGeo = new THREE.BoxGeometry(SW + 0.01, baseH + 0.04, SD + bulge + 0.06);
      hitGeo.translate(0, baseH / 2, (-SD + bulge) / 2);
      hitGeo.userData.sharedGeo = true;

      // 책등 우측(+X) 실물 앞표지 지오메트리 (rotateY(+PI/2) → u=0이 책등 z=0, u=1이 개폐쪽 z=-SD, 법선 +X!)
      let artW, artH, artZ, artY;
      if (winRatio) {
        const ml = SD * winRatio.ml, mr = SD * winRatio.mr;
        const mt = baseH * winRatio.mt, mb = baseH * winRatio.mb;
        artW = (SD - ml - mr) + 0.012;
        artH = (baseH - mt - mb) + 0.012;
        artZ = -(ml + (SD - ml - mr) * 0.5);
        artY = mb + (baseH - mt - mb) * 0.5;
      } else {
        const m = 0.026;
        artW = SD - m * 2;
        artH = baseH - m * 2;
        artZ = -SD * 0.5;
        artY = baseH * 0.5;
      }
      const sideArtGeo = new THREE.PlaneGeometry(artW, artH);
      sideArtGeo.rotateY(Math.PI / 2);
      sideArtGeo.translate(SW / 2 + 0.0018, artY, artZ);
      sideArtGeo.userData.sharedGeo = true;

      const sideFrameGeo = new THREE.PlaneGeometry(SD - 0.006, baseH - 0.006);
      sideFrameGeo.rotateY(Math.PI / 2);
      sideFrameGeo.translate(SW / 2 + 0.0036, baseH * 0.5, -SD * 0.5);
      sideFrameGeo.userData.sharedGeo = true;

      const sideEdgeGeo = new THREE.PlaneGeometry(artW, artH);
      sideEdgeGeo.rotateY(Math.PI / 2);
      sideEdgeGeo.translate(SW / 2 + 0.0030, artY, artZ);
      sideEdgeGeo.userData.sharedGeo = true;

      return { SW, baseH, SD, bulge, bodyGeo, frontGeo, hitGeo, sideArtGeo, sideFrameGeo, sideEdgeGeo };
    };
    this.spineGeos.bluray = buildSharedSpine(0.222, 1.80, 1.44, 0.072, 0.022, 0.014, 0.030, 0.026, {
      ml: 36 / 768, mr: 26 / 768, mt: 132 / 972, mb: 27 / 972,
    });
    this.spineGeos.dvd    = buildSharedSpine(0.240, 1.94, 1.44, 0.062, 0.018, 0.012, 0.024, 0.022, {
      ml: 36 / 768, mr: 26 / 768, mt: 118 / 1059, mb: 29 / 1059,
    });
    this.spineGeos.clear  = buildSharedSpine(0.216, 1.80, 1.44, 0.034, 0.011, 0.008, 0.014, 0.014, null);

    this.discGeos = buildOpticalDiscGeos(isMob);
    this.discBackTex = isMob ? makeDiscBackDataTexture() : null;

    this.matDiscPoly = isMob
      ? new THREE.MeshStandardMaterial({ color: 0xd8dee8, roughness: 0.16, metalness: 0.62, envMapIntensity: 0.80 })
      : new THREE.MeshPhysicalMaterial({ color: 0xd8dee8, roughness: 0.14, metalness: 0.55, clearcoat: 0.90, clearcoatRoughness: 0.08, iridescence: 0.65, iridescenceIOR: 1.32, envMapIntensity: 0.80 });

    this.matDiscHub = new THREE.MeshStandardMaterial({
      color: 0xf4f7fc, roughness: 0.22, metalness: 0.10, transparent: true, opacity: 0.34,
      side: THREE.DoubleSide, depthWrite: false,
    });

    this.matDiscMirror = isMob
      ? new THREE.MeshStandardMaterial({ color: 0xd8e0ec, roughness: 0.14, metalness: 0.90, envMapIntensity: 0.95, side: THREE.DoubleSide })
      : new THREE.MeshPhysicalMaterial({ color: 0xd8e0ec, roughness: 0.12, metalness: 0.92, iridescence: 0.55, iridescenceIOR: 1.35, envMapIntensity: 1.0, side: THREE.DoubleSide });

    this.matDiscData = isMob
      ? new THREE.MeshStandardMaterial({ color: 0xffffff, map: this.discBackTex, roughness: 0.16, metalness: 0.86, envMapIntensity: 1.0 })
      : new THREE.MeshPhysicalMaterial({ color: 0xcbd5e8, roughness: 0.12, metalness: 0.94, iridescence: 1.0, iridescenceIOR: 1.38, envMapIntensity: 1.10 });

    this.matShowcaseBackdrop = new THREE.MeshBasicMaterial({
      color: 0x050507, transparent: true, opacity: 0.0, depthWrite: false,
    });
  }

  _loadTex(path, isColor, repeat) {
    const key = path + "|" + (isColor ? "c" : "d") + "|" + (repeat ? repeat.join(",") : "");
    if (this.pbrCache.has(key)) return this.pbrCache.get(key);
    const t = this.texLoader.load(TEX_BASE + path, () => this._wake());
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (repeat) t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = this.maxAniso;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    this.pbrCache.set(key, t);
    return t;
  }

  _makePbrWood(prefix, o) {
    if (this.isMobile) {
      return new THREE.MeshStandardMaterial({
        color: o.color,
        map: this._loadTex(prefix + "_albedo.jpg", true, o.repeat),
        roughness: o.roughness,
        metalness: o.metalness,
        envMapIntensity: 0.34,
      });
    }
    return new THREE.MeshStandardMaterial({
      color: o.color,
      map: this._loadTex(prefix + "_albedo.jpg", true, o.repeat),
      normalMap: this._loadTex(prefix + "_normal.jpg", false, o.repeat),
      normalScale: new THREE.Vector2(o.normal, o.normal),
      roughnessMap: this._loadTex(prefix + "_rough.jpg", false, o.repeat),
      aoMap: this._loadTex(prefix + "_ao.jpg", false, o.repeat),
      aoMapIntensity: 0.72,
      roughness: o.roughness,
      metalness: o.metalness,
      envMapIntensity: 0.42,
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
        this._queueSpineRedraw(c);
      });
    });
  }

  _loadBrandLogos() {
    const loadLogo = (key, url) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        this.logoImg[key] = img;
        this.cases.forEach((c) => {
          if (c.spineMat && c.caseStyle === key) this._queueSpineRedraw(c);
        });
        if (this.showcase) this._refreshShowcaseDisc();
        this._wake();
      };
      img.src = url;
    };
    loadLogo("bluray", BD_LOGO_URL);
    loadLogo("dvd", DVD_LOGO_URL);
  }

  _loadTitleLogoForCase(c, tmdbId) {
    const tid = parseInt(tmdbId, 10);
    if (!tid || tid <= 0) return;

    const applyLogo = (logoCanvas) => {
      if (this.disposed || !c.alive || !logoCanvas) return;
      c.titleLogoCanvas = logoCanvas;
      if (c.spineMat) this._queueSpineRedraw(c);
      if (this.showcase && this.showcase.id === c.id) this._refreshShowcaseDisc();
      this._wake();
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
    const maxConc = this.isMobile ? 3 : 6;
    while (this.logoActive < maxConc && this.logoQueue.length > 0) {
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
            const prepared = prepareSpineTitleLogo(img, this.isMobile ? 280 : 400);
            URL.revokeObjectURL(objUrl);
            finish(prepared);
          };
          img.onerror = () => { URL.revokeObjectURL(objUrl); finish(null); };
          img.src = objUrl;
        })
        .catch(() => finish(null));
    }
  }

  _queueSpineRedraw(c) {
    if (!c || !c.alive || !c.spineMat || c._queuedRedraw) return;
    c._queuedRedraw = true;
    this.spineRedrawQueue.push(c);
    this._wake();
  }

  _flushSpineQueue() {
    if (!this.spineRedrawQueue.length) return false;
    const budget = this.isMobile ? 4 : 8;
    let done = 0;
    while (done < budget && this.spineRedrawQueue.length > 0) {
      const c = this.spineRedrawQueue.shift();
      c._queuedRedraw = false;
      if (!c.alive || !c.spineMat) continue;
      const st = makeSpineTexture(
        c.film, c.caseStyle, c.moodBg,
        this.logoImg[c.caseStyle], c.titleLogoCanvas, c.posterImg,
        this.isMobile, this.maxAniso
      );
      if (c.spineMat.map && c.spineMat.map !== this.blankTex) c.spineMat.map.dispose();
      c.spineMat.map = st;
      if ("emissiveMap" in c.spineMat) c.spineMat.emissiveMap = st;
      c.spineMat.needsUpdate = true;
      done++;
    }
    return this.spineRedrawQueue.length > 0;
  }

  setLightMode(isLight) {
    const next = !!isLight;
    if (this.isLight === next) return;
    this.isLight = next;
    this.scene.background.setHex(next ? 0xf2f2f4 : 0x050506);
    if (this.envRT) this.envRT.dispose();
    this.envRT = buildCleanGalleryEnv(this.renderer, next, this.isMobile);
    this.scene.environment = this.envRT.texture;
    if (typeof this.scene.environmentIntensity === "number") {
      this.scene.environmentIntensity = next ? 0.40 : 0.26;
    }
    this.ambLight.intensity = next ? 0.90 : 0.78;
    this.hemiLight.intensity = next ? 0.56 : 0.48;
    this.keyLight.intensity = next ? 1.15 : 1.05;
    this.renderer.toneMappingExposure = next ? 1.06 : 1.05;
    this._applyThemeAtmosphere();
    this._wake(true);
  }

  setTheme(theme) {
    const t = String(theme || (this.isLight ? "light" : "dark"));
    if (this.themeName === t) return;
    this.themeName = t;
    const isLightTheme = (t === "light" || t === "ghibli" || t === "wesanderson");
    if (this.isLight !== isLightTheme) {
      this.setLightMode(isLightTheme);
      return;
    }
    this._applyThemeAtmosphere();
    this._wake(true);
  }

  _applyThemeAtmosphere() {
    const presets = {
      dark:        { bg: 0x050506, key: 0xffffff, fill: 0xf6f7fa, hemiSky: 0xffffff, hemiGnd: 0x2a2623, led: 0xf4f4f6 },
      light:       { bg: 0xf2f2f4, key: 0xffffff, fill: 0xf6f7fa, hemiSky: 0xffffff, hemiGnd: 0x504c48, led: 0xf4f4f6 },
      starwars:    { bg: 0x05070e, key: 0xf2f6ff, fill: 0x9bd2ff, hemiSky: 0xdbeafe, hemiGnd: 0x111827, led: 0xffe869 },
      harrypotter: { bg: 0x0f0b09, key: 0xffe9c8, fill: 0xd8a86a, hemiSky: 0xfff0d6, hemiGnd: 0x2b1812, led: 0xffd280 },
      disney:      { bg: 0x071024, key: 0xf0f4ff, fill: 0xa6c8ff, hemiSky: 0xe6efff, hemiGnd: 0x152242, led: 0xf4d88a },
      marvel:      { bg: 0x0c0b0e, key: 0xffffff, fill: 0xffb8bc, hemiSky: 0xf8f8fa, hemiGnd: 0x2a1216, led: 0xff464c },
      ghibli:      { bg: 0xf2ece0, key: 0xfff8eb, fill: 0xdbe8d8, hemiSky: 0xfffdf6, hemiGnd: 0x5c6b58, led: 0xfff6dc },
      wesanderson: { bg: 0xf7e9e3, key: 0xfff5f0, fill: 0xd8ecea, hemiSky: 0xfff8f4, hemiGnd: 0x7a5c5e, led: 0xffe9b0 },
      a24:         { bg: 0x0a0a08, key: 0xf7f3e8, fill: 0xd6cdb8, hemiSky: 0xf4f1e6, hemiGnd: 0x24221e, led: 0xe2c78c },
    };
    const p = presets[this.themeName] || (this.isLight ? presets.light : presets.dark);
    if (this.scene && this.scene.background) this.scene.background.setHex(p.bg);
    if (this.keyLight) this.keyLight.color.setHex(p.key);
    if (this.fillLight) this.fillLight.color.setHex(p.fill);
    if (this.hemiLight) {
      this.hemiLight.color.setHex(p.hemiSky);
      this.hemiLight.groundColor.setHex(p.hemiGnd);
    }
    if (this.matLed) this.matLed.color.setHex(p.led);
  }

  _isSharedMat(m) {
    return (
      m === this.matBluSpineShell || m === this.matDvdOuter ||
      m === this.matClearOuter || m === this.matClearInner || m === this.matClearEdge ||
      m === this.matSeam || m === this.matContact || m === this.matHitHidden ||
      m === this.matDiscPoly || m === this.matDiscHub || m === this.matDiscMirror ||
      m === this.matDiscData || m === this.matShowcaseBackdrop ||
      m === this.frameMat.bluray || m === this.frameMat.dvd ||
      m === this.matWalnut || m === this.matFrameWood || m === this.matBackWood ||
      m === this.matBrass || m === this.matLed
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
            if (m.map && m.map !== this.blankTex && !m.map.userData.cachedPoster) {
              m.map.dispose();
            }
            m.dispose();
          });
        }
      });
    }
  }

  _evictPosterLRU() {
    const maxCap = this.isMobile ? 20 : 44;
    if (this.posterCache.size <= maxCap) return;
    const activeTex = new Set();
    this.cases.forEach((c) => { if (c.coverMat && c.coverMat.map) activeTex.add(c.coverMat.map); });
    if (this.showcase && this.showcase.caseRec && this.showcase.caseRec.coverMat) {
      activeTex.add(this.showcase.caseRec.coverMat.map);
    }
    for (const [k, rec] of this.posterCache) {
      if (this.posterCache.size <= maxCap) break;
      if (rec.ready && rec.tex && !activeTex.has(rec.tex)) {
        rec.tex.dispose();
        this.posterCache.delete(k);
      }
    }
  }

  _loadSpinePosterImg(c, url) {
    const proxied = toSameOriginPoster(url, "w185");
    if (!proxied) return;
    const apply = (entry) => {
      if (this.disposed || !c.alive) return;
      c.moodBg = entry.mood;
      c.posterImg = entry.img;
      if (c.spineMat) this._queueSpineRedraw(c);
      if (this.showcase && this.showcase.id === c.id && !this.showcase.hiPosterReady) {
        this._refreshShowcaseDisc();
      }
      this._wake();
    };
    const cached = this.spineImgCache.get(proxied);
    if (cached && cached.ready) { apply(cached); return; }
    if (cached && cached.waiters) { cached.waiters.push(apply); return; }
    if (this.spineImgCache.size > 140) {
      const oldestKey = this.spineImgCache.keys().next().value;
      if (oldestKey) this.spineImgCache.delete(oldestKey);
    }
    const rec = { ready: false, mood: null, img: null, waiters: [apply] };
    this.spineImgCache.set(proxied, rec);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      rec.img = img;
      rec.mood = sampleMoodColor(img);
      rec.ready = true;
      const ws = rec.waiters;
      rec.waiters = null;
      if (ws) ws.forEach((fn) => fn(rec));
    };
    img.onerror = () => { this.spineImgCache.delete(proxied); };
    img.src = proxied;
  }

  _loadPosterForCase(c, url, sizeOverride) {
    const wantSz = sizeOverride || (this.isMobile ? "w342" : "w500");
    const proxied = toSameOriginPoster(url, wantSz);
    if (!proxied) {
      if (c.coverMat && (!c.coverMat.map || c.coverMat.map === this.blankTex)) {
        const ft = new THREE.CanvasTexture(makeTypoCoverCanvas(c.film));
        ft.colorSpace = THREE.SRGBColorSpace;
        c.coverMat.map = ft;
        c.coverMat.emissiveMap = ft;
        c.coverMat.needsUpdate = true;
      }
      return;
    }

    const applyImg = (entry) => {
      if (this.disposed || !c.alive) return;
      c.moodBg = entry.mood;
      c.posterImg = entry.img;
      if (c.coverMat) {
        if (c.coverMat.map && c.coverMat.map !== this.blankTex && !c.coverMat.map.userData.cachedPoster) {
          c.coverMat.map.dispose();
        }
        c.coverMat.map = entry.tex;
        c.coverMat.emissiveMap = entry.tex;
        c.coverMat.needsUpdate = true;
      }
      if (c.spineMat) this._queueSpineRedraw(c);
      if (this.showcase && this.showcase.id === c.id) {
        this.showcase.hiPosterReady = true;
        if (this.showcase.caseRec && this.showcase.caseRec.coverMat) {
          this.showcase.caseRec.coverMat.map = entry.tex;
          this.showcase.caseRec.coverMat.emissiveMap = entry.tex;
          this.showcase.caseRec.coverMat.needsUpdate = true;
        }
        this._refreshShowcaseDisc();
      }
      this._wake();
    };

    const cached = this.posterCache.get(proxied);
    if (cached && cached.ready) {
      this.posterCache.delete(proxied);
      this.posterCache.set(proxied, cached);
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
    img.decoding = "async";
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.maxAniso;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.userData.cachedPoster = true;
      tex.needsUpdate = true;
      rec.tex = tex;
      rec.img = img;
      rec.mood = sampleMoodColor(img);
      rec.ready = true;
      const ws = rec.waiters;
      rec.waiters = null;
      if (ws) ws.forEach((fn) => fn(rec));
      this._evictPosterLRU();
    };
    img.onerror = () => {
      this.posterCache.delete(proxied);
      if (c.alive && c.coverMat && c.coverMat.map === this.blankTex) {
        const ft = new THREE.CanvasTexture(makeTypoCoverCanvas(c.film));
        ft.colorSpace = THREE.SRGBColorSpace;
        c.coverMat.map = ft;
        c.coverMat.emissiveMap = ft;
        c.coverMat.needsUpdate = true;
        this._wake();
      }
    };
    img.src = proxied;
  }

  _buildFaceCase(film, style, posterUrl, tmdbId, slotIdx, isHero = false) {
    const isDvd = style === "dvd";
    const isClear = style === "clear";
    const isMob = this.isMobile;
    const spec = this.caseGeos[style] || this.caseGeos.clear;
    const { W, H, D, outerGeo, coreGeo, artGeo, frameGeo, sideSpineGeo, aoGeo, seamGeo, notchGeo, hitGeo, winSpec } = spec;
    const frontZ = D / 2;

    const g = new THREE.Group();

    if (isClear && coreGeo) {
      const core = new THREE.Mesh(coreGeo, this.matClearInner);
      g.add(core);
    }

    const shellMat = isDvd ? this.matDvdOuter : (isClear ? this.matClearOuter : this.matBluSpineShell);
    const shell = new THREE.Mesh(outerGeo, shellMat);
    if (!isMob) { shell.castShadow = true; shell.receiveShadow = true; }
    g.add(shell);

    if (!isMob || isHero) {
      if (!isClear) {
        const notch = new THREE.Mesh(notchGeo, this.matSeam);
        notch.position.set(W / 2 + 0.001, H * 0.50, 0);
        g.add(notch);
      }
      const seam = new THREE.Mesh(seamGeo, this.matSeam);
      seam.position.set(W / 2 + 0.001, H / 2, 0);
      g.add(seam);
    }

    const artCX = winSpec ? winSpec.cx : (spec.artClearShift ? spec.artClearShift.cx : 0);
    const artCY = winSpec ? winSpec.cy : (spec.artClearShift ? spec.artClearShift.cy : H * 0.5);
    const artZ = frontZ + 0.0018;

    const wantSz = isHero ? (isMob ? "w500" : "w780") : (isMob ? "w342" : "w500");
    const cachedHit = posterUrl ? this.posterCache.get(toSameOriginPoster(posterUrl, wantSz)) : null;
    const initTex = (cachedHit && cachedHit.ready) ? cachedHit.tex : this.blankTex;

    const coverMat = (isClear && !isMob)
      ? new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          map: initTex,
          emissive: 0xffffff,
          emissiveMap: initTex,
          emissiveIntensity: 0.13,
          roughness: 0.26,
          metalness: 0.0,
          clearcoat: 0.90,
          clearcoatRoughness: 0.08,
          specularIntensity: 0.55,
          envMapIntensity: 0.46,
        })
      : new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: initTex,
          emissive: 0xffffff,
          emissiveMap: initTex,
          emissiveIntensity: isClear ? 0.15 : 0.24,
          roughness: isClear ? 0.30 : 0.78,
          metalness: isClear ? 0.04 : 0.0,
          envMapIntensity: isClear ? 0.38 : 0.16,
        });
    const coverMesh = new THREE.Mesh(artGeo, coverMat);
    coverMesh.position.set(artCX, artCY, artZ);
    if (!isMob) coverMesh.receiveShadow = true;
    g.add(coverMesh);

    if (this.frameMat[style]) {
      const framePlane = new THREE.Mesh(frameGeo, this.frameMat[style]);
      framePlane.position.set(0, H / 2, frontZ + 0.0042);
      g.add(framePlane);
    } else {
      const edgeMesh = new THREE.Mesh(artGeo, this.matClearEdge);
      edgeMesh.position.set(artCX, artCY, artZ + 0.0014);
      g.add(edgeMesh);
    }

    let spineMat = null;
    if (!isMob || isHero) {
      const spineTex = makeSpineTexture(film, style, film && film.bg, this.logoImg[style], null, null, isMob, this.maxAniso);
      spineMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: spineTex,
        emissive: 0xffffff,
        emissiveMap: spineTex,
        emissiveIntensity: 0.14,
        roughness: 0.56,
        metalness: 0.02,
        envMapIntensity: 0.26,
      });
      const spineStrip = new THREE.Mesh(sideSpineGeo, spineMat);
      spineStrip.position.set(-W / 2 - 0.001, H / 2, 0);
      g.add(spineStrip);
    }

    if (!isHero) {
      const ao = new THREE.Mesh(aoGeo, this.matContact);
      ao.position.set(0, 0.003, 0.012);
      g.add(ao);
    }

    const hitMesh = new THREE.Mesh(hitGeo, this.matHitHidden);
    g.add(hitMesh);

    const rec = {
      id: film.id,
      film,
      caseStyle: style,
      group: g,
      hitMesh,
      coverMat,
      spineMat,
      moodBg: (cachedHit && cachedHit.mood) || film.bg || "#1b1c21",
      titleLogoCanvas: null,
      posterImg: (cachedHit && cachedHit.img) || null,
      posterUrl: posterUrl || "",
      tmdbId: tmdbId || 0,
      _queuedRedraw: false,
      alive: true,
    };
    hitMesh.userData.caseRec = rec;
    this._loadPosterForCase(rec, posterUrl, wantSz);
    if (isHero && tmdbId) this._loadTitleLogoForCase(rec, tmdbId);
    return rec;
  }

  _ensureSpineSideCover(c) {
    if (!c || !c.alive || !c.sideWrap) return;
    if (!c.sideWrap.visible) c.sideWrap.visible = true;
    if (c._sidePosterLoaded) return;
    c._sidePosterLoaded = true;
    // 이미 캐시된 고화질 포스터가 있으면 즉시 쓰고, 없으면 경량 w342/w500 로드 (노출/호버 시에만 온디맨드!)
    if (c.posterUrl) {
      this._loadPosterForCase(c, c.posterUrl, this.isMobile ? "w342" : "w500");
    } else if (c.coverMat && c.coverMat.map === this.blankTex) {
      const ft = new THREE.CanvasTexture(makeTypoCoverCanvas(c.film));
      ft.colorSpace = THREE.SRGBColorSpace;
      c.coverMat.map = ft;
      c.coverMat.emissiveMap = ft;
      c.coverMat.needsUpdate = true;
    }
  }

  _buildSpineCase(film, style, posterUrl, tmdbId, hJitter, slotIdx, sideExposed = false) {
    const isDvd = style === "dvd";
    const isClear = style === "clear";
    const sg = this.spineGeos[style] || this.spineGeos.clear;
    const scaleY = (sg.baseH + hJitter) / sg.baseH;

    const g = new THREE.Group();

    const spineTex = makeSpineTexture(film, style, null, this.logoImg[style], null, null, this.isMobile, this.maxAniso);
    const spineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: spineTex,
      emissive: 0xffffff,
      emissiveMap: spineTex,
      emissiveIntensity: 0.16,
      roughness: isClear ? 0.26 : (isDvd ? 0.58 : 0.36),
      metalness: isClear ? 0.06 : 0.04,
      envMapIntensity: isClear ? 0.54 : 0.42,
    });
    const front = new THREE.Mesh(sg.frontGeo, spineMat);
    front.scale.y = scaleY;
    g.add(front);

    // 우측(+X) 실물 앞표지 (포스터 + 실사 블루레이/DVD 쉘 프레임): 노출된 끝 케이스나 호버·추출 시 즉시 표시!
    const wantSz = this.isMobile ? "w342" : "w500";
    const cachedHit = posterUrl ? this.posterCache.get(toSameOriginPoster(posterUrl, wantSz)) : null;
    const initTex = (cachedHit && cachedHit.ready) ? cachedHit.tex : this.blankTex;

    const sideWrap = new THREE.Group();
    sideWrap.scale.y = scaleY;
    sideWrap.visible = !!sideExposed;

    const coverMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: initTex,
      emissive: 0xffffff,
      emissiveMap: initTex,
      emissiveIntensity: isClear ? 0.15 : 0.24,
      roughness: isClear ? 0.28 : 0.78,
      metalness: isClear ? 0.04 : 0.0,
      envMapIntensity: isClear ? 0.42 : 0.16,
    });
    const sideArt = new THREE.Mesh(sg.sideArtGeo, coverMat);
    sideWrap.add(sideArt);

    if (this.frameMat[style]) {
      const sideFrame = new THREE.Mesh(sg.sideFrameGeo, this.frameMat[style]);
      sideWrap.add(sideFrame);
    } else {
      const sideEdge = new THREE.Mesh(sg.sideEdgeGeo, this.matClearEdge);
      sideWrap.add(sideEdge);
    }
    g.add(sideWrap);

    const hitMesh = new THREE.Mesh(sg.hitGeo, this.matHitHidden);
    hitMesh.scale.y = scaleY;
    g.add(hitMesh);

    const rec = {
      id: film.id,
      film,
      caseStyle: style,
      group: g,
      hitMesh,
      sideWrap,
      sideExposed: !!sideExposed,
      _sidePosterLoaded: false,
      coverMat,
      spineMat,
      scaleY,
      instIdx: slotIdx,
      moodBg: (cachedHit && cachedHit.mood) || film.bg || "#1b1c21",
      titleLogoCanvas: null,
      posterImg: (cachedHit && cachedHit.img) || null,
      posterUrl: posterUrl || "",
      tmdbId: tmdbId || 0,
      _queuedRedraw: false,
      alive: true,
    };
    hitMesh.userData.caseRec = rec;

    if (sideExposed) {
      // 우측 면이 바로 보이는 끝 케이스는 고화질 앞표지를 즉시 로드 (책등 배경도 함께 채워짐)
      this._ensureSpineSideCover(rec);
    } else if (posterUrl) {
      // 안쪽 책등은 초경량 w185만 로드해 VRAM 절약 (호버 시 앞표지 온디맨드 로드)
      this._loadSpinePosterImg(rec, posterUrl);
    }
    if (tmdbId) this._loadTitleLogoForCase(rec, tmdbId);
    return rec;
  }

  _updateSpineInstance(c, visible = true) {
    if (!this.spineInst || typeof c.instIdx !== "number") return;
    const d = this._dummyObj;
    if (!visible) {
      d.position.set(0, -999, 0);
      d.rotation.set(0, 0, 0);
      d.scale.set(0.0001, 0.0001, 0.0001);
    } else {
      d.position.set(c.basePos.x, c.curY, c.curZ);
      d.rotation.set(0, c.curRotY, 0);
      d.scale.set(1, c.scaleY || 1, 1);
    }
    d.updateMatrix();
    this.spineInst.setMatrixAt(c.instIdx, d.matrix);
    this.spineInst.instanceMatrix.needsUpdate = true;
  }

  _buildCabinetArchitecture(rows, cabW, rowH, bayDepth) {
    this._clearGroup(this.cabinetGroup, true);
    const isMob = this.isMobile;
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
    if (!isMob) backPanel.receiveShadow = true;
    this.cabinetGroup.add(backPanel);

    const slatCount = Math.max(10, Math.floor(cabW / (isMob ? 0.30 : 0.24)));
    const slatGeo = new THREE.BoxGeometry(0.14, totalH - topT - botT, 0.055);
    const slats = new THREE.InstancedMesh(slatGeo, this.matFrameWood, slatCount);
    if (!isMob) slats.receiveShadow = true;
    const dummy = this._dummyObj;
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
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
    const rightSide = leftSide.clone();
    rightSide.position.x = cabW / 2 + sideT / 2;
    this.cabinetGroup.add(leftSide, rightSide);

    const topCap = new THREE.Mesh(new THREE.BoxGeometry(cabW + sideT * 2 + 0.14, topT, bayDepth + 0.24), this.matFrameWood);
    topCap.position.set(0, topY - topT / 2, 0.08);
    const botBase = new THREE.Mesh(new THREE.BoxGeometry(cabW + sideT * 2 + 0.10, botT, bayDepth + 0.18), this.matFrameWood);
    botBase.position.set(0, botY + botT / 2, 0.06);
    this.cabinetGroup.add(topCap, botBase);

    const washMat = new THREE.MeshBasicMaterial({
      map: this.glowWashTex,
      color: 0xf4f4f6,
      transparent: true,
      opacity: this.isLight ? 0.07 : 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const washGeo = new THREE.PlaneGeometry(cabW * 0.40, rowH * 0.90);
    const plankGeo = new THREE.BoxGeometry(cabW, plankT, bayDepth + 0.08);
    const noseGeo = new THREE.CylinderGeometry(plankT * 0.48, plankT * 0.48, cabW, isMob ? 6 : 10);
    noseGeo.rotateZ(Math.PI / 2);
    const trimGeo = new THREE.BoxGeometry(cabW, 0.014, 0.014);
    const ledHGeo = new THREE.BoxGeometry(cabW - 0.16, 0.026, 0.060);
    const ledSGeo = new THREE.PlaneGeometry(cabW - 0.24, 0.022);
    ledSGeo.rotateX(Math.PI / 2);

    const shelfTopYs = [];
    for (let r = 0; r < rows; r++) {
      const bayTopY = topY - topT - r * rowH;
      const bayBotY = bayTopY - rowH;
      shelfTopYs.push(bayBotY + plankT);

      const plank = new THREE.Mesh(plankGeo, this.matWalnut);
      plank.position.set(0, bayBotY + plankT / 2, 0.03);
      if (!isMob) { plank.castShadow = true; plank.receiveShadow = true; }
      this.cabinetGroup.add(plank);

      const nose = new THREE.Mesh(noseGeo, this.matWalnut);
      nose.position.set(0, bayBotY + plankT / 2, frontZ + 0.065);
      this.cabinetGroup.add(nose);

      const brassTrim = new THREE.Mesh(trimGeo, this.matBrass);
      brassTrim.position.set(0, bayBotY + 0.018, frontZ + 0.115);
      this.cabinetGroup.add(brassTrim);

      const ledHousing = new THREE.Mesh(ledHGeo, this.matBrass);
      ledHousing.position.set(0, bayTopY - 0.013, frontZ - 0.28);
      this.cabinetGroup.add(ledHousing);

      const ledStrip = new THREE.Mesh(ledSGeo, this.matLed);
      ledStrip.position.set(0, bayTopY - 0.027, frontZ - 0.28);
      this.cabinetGroup.add(ledStrip);

      const washes = isMob ? 2 : 3;
      for (let w = 0; w < washes; w++) {
        const wx = ((w + 0.5) / washes - 0.5) * (cabW * 0.84);
        const wash = new THREE.Mesh(washGeo, washMat);
        wash.position.set(wx, bayTopY - rowH * 0.46, backZ + 0.064);
        this.cabinetGroup.add(wash);
      }
    }

    if (!isMob) {
      const halfW = cabW * 0.65 + 1.2;
      const halfH = totalH * 0.65 + 1.2;
      this.keyLight.shadow.camera.left = -halfW;
      this.keyLight.shadow.camera.right = halfW;
      this.keyLight.shadow.camera.top = halfH;
      this.keyLight.shadow.camera.bottom = -halfH;
      this.keyLight.shadow.camera.updateProjectionMatrix();
    }

    return { shelfTopYs, totalH, cabW, frontZ, backZ };
  }

  _destroyShowcase() {
    if (this.showcase) {
      if (this.showcase.shelfRec && this.showcase.shelfRec.group) {
        this.showcase.shelfRec.group.visible = true;
        if (this.view === "spine") this._updateSpineInstance(this.showcase.shelfRec, true);
      }
      if (this.showcase.caseRec) this.showcase.caseRec.alive = false;
      if (this.showcase.discLabelMat && this.showcase.discLabelMat.map) {
        this.showcase.discLabelMat.map.dispose();
      }
      this.showcase = null;
    }
    this._clearGroup(this.showcaseGroup, false);
  }

  _refreshShowcaseDisc() {
    const sh = this.showcase;
    if (!sh || !sh.discLabelMat || !sh.shelfRec) return;
    const src = sh.shelfRec;
    const posterImg = (sh.caseRec && sh.caseRec.posterImg) || src.posterImg;
    const titleLogo = (sh.caseRec && sh.caseRec.titleLogoCanvas) || src.titleLogoCanvas;
    const tex = makeDiscLabelTexture(
      src.film,
      this.caseStyle,
      posterImg,
      titleLogo,
      this.logoImg[this.caseStyle === "dvd" ? "dvd" : "bluray"],
      this.isMobile,
      this.maxAniso
    );
    if (sh.discLabelMat.map) sh.discLabelMat.map.dispose();
    sh.discLabelMat.map = tex;
    sh.discLabelMat.emissiveMap = tex;
    sh.discLabelMat.needsUpdate = true;
  }

  _openShowcase(shelfRec) {
    this._destroyShowcase();
    if (!shelfRec) return;

    const entry = this.items[shelfRec.slotIdx] || {};
    const style = this.caseStyle;
    const isDvd = style === "dvd";
    const isMob = this.isMobile;

    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), this.matShowcaseBackdrop);
    backdrop.position.set(0, 0, 1.35);
    this.showcaseGroup.add(backdrop);

    const root = new THREE.Group();
    const caseRec = this._buildFaceCase(shelfRec.film, style, entry.poster || "", entry.tmdbId || 0, shelfRec.slotIdx, true);
    if (shelfRec.titleLogoCanvas) {
      caseRec.titleLogoCanvas = shelfRec.titleLogoCanvas;
    } else if (entry.tmdbId) {
      this._loadTitleLogoForCase(shelfRec, entry.tmdbId);
    }

    const caseH = isDvd ? 1.98 : 1.82;
    const casePivot = new THREE.Group();
    caseRec.group.position.set(0, -caseH / 2, 0);
    casePivot.add(caseRec.group);
    root.add(casePivot);

    const dg = this.discGeos;
    const discWrap = new THREE.Group();
    const discSpin = new THREE.Group();

    const discBody = new THREE.Mesh(dg.bodyGeo, this.matDiscPoly);
    discSpin.add(discBody);

    const hubF = new THREE.Mesh(dg.hubGeo, this.matDiscHub);
    hubF.position.z = dg.thickness / 2 + 0.0024;
    const hubB = new THREE.Mesh(dg.hubGeo, this.matDiscHub);
    hubB.position.z = -(dg.thickness / 2 + 0.0024);
    const mirF = new THREE.Mesh(dg.mirrorGeo, this.matDiscMirror);
    mirF.position.z = dg.thickness / 2 + 0.0025;
    const mirB = new THREE.Mesh(dg.mirrorGeo, this.matDiscMirror);
    mirB.position.z = -(dg.thickness / 2 + 0.0025);
    discSpin.add(hubF, hubB, mirF, mirB);

    const discTex = makeDiscLabelTexture(
      shelfRec.film,
      style,
      caseRec.posterImg || shelfRec.posterImg,
      caseRec.titleLogoCanvas || shelfRec.titleLogoCanvas,
      this.logoImg[style === "dvd" ? "dvd" : "bluray"],
      isMob,
      this.maxAniso
    );
    const discLabelMat = isMob
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff, map: discTex, emissive: 0xffffff, emissiveMap: discTex,
          emissiveIntensity: 0.24, roughness: 0.30, metalness: 0.16, envMapIntensity: 0.45,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xffffff, map: discTex, emissive: 0xffffff, emissiveMap: discTex,
          emissiveIntensity: 0.24, roughness: 0.30, metalness: 0.14,
          specularIntensity: 0.42, clearcoat: 0.72, clearcoatRoughness: 0.14,
          iridescence: 0.26, iridescenceIOR: 1.32, envMapIntensity: 0.46,
        });
    const labelFront = new THREE.Mesh(dg.labelGeo, discLabelMat);
    labelFront.position.z = dg.thickness / 2 + 0.0028;
    discSpin.add(labelFront);

    const dataBack = new THREE.Mesh(dg.dataGeo, this.matDiscData);
    dataBack.rotation.y = Math.PI;
    dataBack.position.z = -(dg.thickness / 2 + 0.0028);
    discSpin.add(dataBack);

    const discHit = new THREE.Mesh(dg.hitGeo, this.matHitHidden);
    discHit.userData.isShowcase = true;
    discSpin.add(discHit);

    discWrap.add(discSpin);
    discWrap.position.set(0.0, 0.0, -0.012);
    discWrap.visible = false;
    root.add(discWrap);

    caseRec.hitMesh.userData.isShowcase = true;

    const fromFace = (this.view === "face");
    const startPos = fromFace
      ? new THREE.Vector3(shelfRec.basePos.x, shelfRec.curY + caseH / 2, shelfRec.curZ)
      : new THREE.Vector3(shelfRec.basePos.x, shelfRec.basePos.y + caseH / 2, shelfRec.curZ - 0.72);
    const startRotX = fromFace ? (shelfRec.baseRotX || 0) : 0;
    const startRotY = fromFace ? (shelfRec.curRotY || 0) : (Math.PI / 2);
    root.position.copy(startPos);
    root.rotation.set(startRotX, startRotY, 0);
    this.showcaseGroup.add(root);

    this.showcase = {
      id: shelfRec.id,
      fromFace,
      shelfRec,
      caseRec,
      root,
      casePivot,
      discWrap,
      discSpin,
      discLabelMat,
      backdrop,
      hitMeshes: [caseRec.hitMesh, discHit],
      startPos,
      startRotX,
      startRotY,
      caseH,
      progress: 0,
      target: 1,
      closing: false,
      hiPosterReady: false,
    };
  }

  _syncShowcase() {
    if (this.removeMode) {
      if (this.showcase) this._destroyShowcase();
      return;
    }
    if (!this.selectedId) {
      if (this.showcase) {
        this.showcase.target = 0;
        this.showcase.closing = true;
      }
      return;
    }
    if (this.showcase && this.showcase.id === this.selectedId) {
      this.showcase.target = 1;
      this.showcase.closing = false;
      return;
    }
    const found = this.cases.find((c) => c.id === this.selectedId);
    if (found) {
      this._openShowcase(found);
    } else if (this.showcase) {
      this._destroyShowcase();
    }
  }

  update(opts) {
    if (this.disposed) return;
    const nextView = opts.view === "spine" ? "spine" : "face";
    const nextStyle = opts.caseStyle || "clear";
    const nextSel = opts.selectedId || null;
    const nextRm = !!opts.removeMode;
    const nextItems = Array.isArray(opts.items) ? opts.items : [];
    const isMob = window.matchMedia("(max-width: 760px)").matches;
    const hostW = Math.max(300, this.mount.clientWidth || 720);
    const sig = `${nextView}|${nextStyle}|${isMob ? 1 : 0}|${Math.round(hostW / 24)}|` +
      nextItems.map((it) => `${it.film && it.film.id}:${it.poster || ""}`).join(",");

    if (opts.theme) this.setTheme(opts.theme);
    else this.setLightMode(!!opts.isLight);

    if (this._layoutSig === sig && this.cases.length === nextItems.length) {
      this.selectedId = nextSel;
      this.removeMode = nextRm;
      this._syncShowcase();
      this._wake();
      return;
    }

    this._layoutSig = sig;
    this.view = nextView;
    this.caseStyle = nextStyle;
    this.selectedId = nextSel;
    this.removeMode = nextRm;
    this.items = nextItems;

    this._destroyShowcase();
    this.spineRedrawQueue = [];
    this.cases.forEach((c) => { c.alive = false; });
    this._clearGroup(this.casesGroup, false);
    this.spineInst = null;
    this.cases = [];
    this.hovered = null;
    this.tipEl.hidden = true;

    const list = this.items;
    const n = list.length;

    if (this.view === "face") {
      const cols = isMob ? 2 : 3;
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
        const c = this._buildFaceCase(entry.film, this.caseStyle, entry.poster, entry.tmdbId, idx, false);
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

      this._fitCameraAndCanvas(arch.cabW + 0.52, arch.totalH + 0.16, rows, isMob);
      this._syncShowcase();
    } else {
      const perRow = isMob ? 12 : 22;
      const rows = Math.max(1, Math.ceil(Math.max(1, n) / perRow));
      const spW = this.caseStyle === "dvd" ? 0.252 : (this.caseStyle === "clear" ? 0.226 : 0.236);
      const cabW = Math.max(isMob ? 3.5 : 5.8, perRow * spW + 0.56);
      const rowH = this.caseStyle === "dvd" ? 2.44 : 2.32;
      const bayDepth = 1.92;

      const arch = this._buildCabinetArchitecture(rows, cabW, rowH, bayDepth);
      const startX = -cabW / 2 + 0.34;

      const sg = this.spineGeos[this.caseStyle] || this.spineGeos.clear;
      const shellMat = this.caseStyle === "dvd" ? this.matDvdOuter
                     : (this.caseStyle === "clear" ? this.matClearInner : this.matBluSpineShell);
      const inst = new THREE.InstancedMesh(sg.bodyGeo, shellMat, Math.max(1, n));
      if (!isMob) { inst.castShadow = true; inst.receiveShadow = true; }
      this.spineInst = inst;
      this.casesGroup.add(inst);

      list.forEach((entry, idx) => {
        const r = Math.floor(idx / perRow);
        const col = idx % perRow;
        let hSeed = 0;
        const sid = String(entry.film.id || idx);
        for (let k = 0; k < sid.length; k++) hSeed = (hSeed * 31 + sid.charCodeAt(k)) & 255;
        const hJitter = ((hSeed % 5) - 2) * 0.012;
        const zJitter = ((hSeed % 7) - 3) * 0.012;

        const sideExposed = (col === perRow - 1) || (idx === n - 1);
        const c = this._buildSpineCase(entry.film, this.caseStyle, entry.poster, entry.tmdbId, hJitter, idx, sideExposed);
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
        this._updateSpineInstance(c, true);
      });

      this._fitCameraAndCanvas(arch.cabW + 0.52, arch.totalH + 0.16, rows, isMob);
      this._syncShowcase();
    }
  }

  _fitCameraAndCanvas(worldW, worldH, rows, isMob) {
    const hostW = Math.max(300, this.mount.clientWidth || 720);
    const targetAspect = worldW / Math.max(1.5, worldH);
    const wantH = Math.round(clamp(hostW / targetAspect, isMob ? 260 : 320, rows <= 1 ? 430 : rows === 2 ? 680 : 940));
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
    this._wake(true);
  }

  _hitShowcase(clientX, clientY) {
    if (!this.showcase || this.showcase.closing || this.showcase.progress < 0.15) return false;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    return this.raycaster.intersectObjects(this.showcase.hitMeshes, false).length > 0;
  }

  _hitTest(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const meshes = [];
    for (let i = 0; i < this.cases.length; i++) {
      if (this.cases[i].group.visible) meshes.push(this.cases[i].hitMesh);
    }
    const hits = this.raycaster.intersectObjects(meshes, false);
    return hits.length ? hits[0].object.userData.caseRec : null;
  }

  _bindEvents() {
    const dom = this.canvas;
    dom.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") {
        if (this.dragState) {
          const dist = Math.hypot(e.clientX - this.dragState.x, e.clientY - this.dragState.y);
          if (dist > 10) this.dragState.scrolled = true;
        }
        return;
      }
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.camParallax.tx = clamp(nx * 0.36, -0.36, 0.36);
      this.camParallax.ty = clamp(ny * 0.18, -0.18, 0.18);
      if (this.dragState) {
        const dist = Math.hypot(e.clientX - this.dragState.x, e.clientY - this.dragState.y);
        if (dist > 10 && this.view === "face" && !this.removeMode) {
          this.dragState.moved = true;
        }
      }
      this._pendingPtr = { x: e.clientX, y: e.clientY };
      this._wake();
    }, { passive: true });

    dom.addEventListener("pointerleave", () => {
      this._pendingPtr = null;
      this.hovered = null;
      this.camParallax.tx = 0;
      this.camParallax.ty = 0;
      this.tipEl.hidden = true;
      dom.style.cursor = "default";
      this._wake();
    });

    dom.addEventListener("pointerdown", (e) => {
      if (e.button && e.button !== 0) return;
      if (this._hitShowcase(e.clientX, e.clientY)) {
        this.dragState = { isShowcase: true, x: e.clientX, y: e.clientY, moved: false, scrolled: false };
        return;
      }
      const hit = this._hitTest(e.clientX, e.clientY);
      if (!hit) {
        if (this.showcase && !this.showcase.closing) {
          this.dragState = { isBackdrop: true, x: e.clientX, y: e.clientY, moved: false, scrolled: false };
        }
        return;
      }
      this.dragState = { fromId: hit.id, x: e.clientX, y: e.clientY, moved: false, scrolled: false };
    }, { passive: true });

    dom.addEventListener("pointerup", (e) => {
      const ds = this.dragState;
      this.dragState = null;
      if (!ds || ds.scrolled) return;
      if ((ds.isShowcase || ds.isBackdrop) && this.showcase && this.cb.onPick) {
        this.cb.onPick(this.showcase.id);
        return;
      }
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

    this._onKeyDown = (e) => {
      if ((e.key === "Escape" || e.key === "Esc") && this.showcase && !this.showcase.closing && this.cb.onPick) {
        this.cb.onPick(this.showcase.id);
      }
    };
    window.addEventListener("keydown", this._onKeyDown);
  }

  _bindLifecycle() {
    this._onVis = () => {
      this.docVisible = !document.hidden;
      if (this.docVisible && this.inViewport) this._wake();
    };
    document.addEventListener("visibilitychange", this._onVis);

    if (typeof IntersectionObserver === "function") {
      this._io = new IntersectionObserver((entries) => {
        const vis = entries.some((en) => en.isIntersecting);
        this.inViewport = vis;
        if (vis && this.docVisible) this._wake();
      }, { rootMargin: "120px" });
      this._io.observe(this.mount);
    }

    this._onCtxLost = (e) => {
      e.preventDefault();
      this.contextLost = true;
      if (this._rafId) { cancelAnimationFrame(this._rafId); this._rafId = 0; }
    };
    this._onCtxRestored = () => {
      this.contextLost = false;
      this._layoutSig = "";
      this._wake(true);
    };
    this.canvas.addEventListener("webglcontextlost", this._onCtxLost, false);
    this.canvas.addEventListener("webglcontextrestored", this._onCtxRestored, false);
  }

  _wake(bakeShadows = false) {
    if (this.disposed || this.contextLost) return;
    if (bakeShadows && this.renderer && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this._dirty = true;
    if (!this.inViewport || !this.docVisible) return;
    if (!this._rafId) {
      this._lastTime = performance.now();
      this._rafId = requestAnimationFrame(() => this._loop());
    }
  }

  _loop() {
    this._rafId = 0;
    if (this.disposed || this.contextLost || !this.inViewport || !this.docVisible) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this._lastTime) / 1000));
    this._lastTime = now;

    let moving = this._flushSpineQueue();

    if (this._pendingPtr) {
      const pt = this._pendingPtr;
      this._pendingPtr = null;
      const onShow = this._hitShowcase(pt.x, pt.y);
      const hit = onShow ? null : this._hitTest(pt.x, pt.y);
      this.hovered = hit;
      this.canvas.style.cursor = (onShow || hit) ? (this.dragState && this.dragState.moved ? "grabbing" : "pointer") : "default";
      if (onShow && this.showcase && this.showcase.shelfRec) {
        this.tipEl.textContent = this.showcase.shelfRec.film.ko + " · 클릭 또는 ESC로 다시 꽂아두기";
        this.tipEl.classList.remove("rm");
        this.tipEl.hidden = false;
      } else if (hit) {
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
    }

    const cp = this.camParallax;
    const dcx = cp.tx - cp.cx;
    const dcy = cp.ty - cp.cy;
    if (Math.abs(dcx) > 0.0005 || Math.abs(dcy) > 0.0005) {
      cp.cx += dcx * 0.10;
      cp.cy += dcy * 0.10;
      moving = true;
    } else {
      cp.cx = cp.tx;
      cp.cy = cp.ty;
    }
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

      const tgtZ = c.basePos.z + (isSel ? (isSpine ? 0.52 : 0.48) : isHov ? (isSpine ? 0.46 : 0.28) : 0);
      const tgtY = c.basePos.y + (isSel ? 0.05 : isHov ? 0.032 : 0);
      const tgtRotY = isSpine
        ? (isHov ? -0.05 : 0)
        : (c.baseRotY + (isSel ? 0.24 : isHov ? 0.14 : 0));

      if (isSpine && c.sideWrap && !c.sideExposed) {
        const showSide = isHov || isSel || (c.curZ > c.basePos.z + 0.02);
        if (showSide) this._ensureSpineSideCover(c);
        else if (c.sideWrap.visible) c.sideWrap.visible = false;
      }

      const dz = tgtZ - c.curZ;
      const dy = tgtY - c.curY;
      const dr = tgtRotY - c.curRotY;
      if (Math.abs(dz) > 0.0006 || Math.abs(dy) > 0.0006 || Math.abs(dr) > 0.0006) {
        c.curZ += dz * 0.16;
        c.curY += dy * 0.16;
        c.curRotY += dr * 0.16;
        moving = true;
        c.group.position.set(c.basePos.x, c.curY, c.curZ);
        c.group.rotation.y = c.curRotY;
        if (isSpine && c.group.visible) this._updateSpineInstance(c, true);
      } else if (c.curZ !== tgtZ || c.curY !== tgtY || c.curRotY !== tgtRotY) {
        c.curZ = tgtZ;
        c.curY = tgtY;
        c.curRotY = tgtRotY;
        c.group.position.set(c.basePos.x, c.curY, c.curZ);
        c.group.rotation.y = c.curRotY;
        if (isSpine && c.group.visible) this._updateSpineInstance(c, true);
      }
    }

    if (this.showcase) {
      const sh = this.showcase;
      const speed = sh.target > sh.progress ? 1.55 : 2.30;
      if (sh.target > sh.progress) {
        sh.progress = Math.min(1, sh.progress + dt * speed);
        moving = true;
      } else if (sh.target < sh.progress) {
        sh.progress = Math.max(0, sh.progress - dt * speed);
        moving = true;
      }

      if (sh.shelfRec && sh.shelfRec.group) {
        const wantVis = sh.progress < 0.04;
        if (sh.shelfRec.group.visible !== wantVis) {
          sh.shelfRec.group.visible = wantVis;
          if (isSpine) this._updateSpineInstance(sh.shelfRec, wantVis);
        }
      }

      if (sh.progress <= 0.001 && sh.target === 0) {
        this._destroyShowcase();
        moving = true;
      } else {
        const p = sh.progress;
        const pCase = easeOutCubic(clamp(p / (sh.fromFace ? 0.46 : 0.54), 0, 1));
        const pDisc = easeOutCubic(clamp((p - (sh.fromFace ? 0.22 : 0.36)) / (sh.fromFace ? 0.78 : 0.64), 0, 1));

        const showZ = Math.max(2.35, this.camBase.z - 6.6);
        const showDist = Math.max(2.6, this.camBase.z - showZ);
        const vFov = THREE.MathUtils.degToRad(this.camera.fov);
        const visH = 2 * showDist * Math.tan(vFov / 2);
        const visW = visH * this.camera.aspect;
        const heroScale = clamp(Math.min((visW * 0.80) / 2.38, (visH * 0.78) / 2.04), 0.72, 1.55);

        const targetX = -0.38 * heroScale;
        const targetY = 0.02;
        const curScale = 1 + (heroScale - 1) * pCase;

        sh.root.position.set(
          sh.startPos.x + (targetX - sh.startPos.x) * pCase,
          sh.startPos.y + (targetY - sh.startPos.y) * pCase,
          sh.startPos.z + (showZ - sh.startPos.z) * pCase
        );
        sh.root.scale.setScalar(curScale);

        const tiltY = cp.cx * 0.24 * pCase;
        const tiltX = -cp.cy * 0.16 * pCase;
        sh.root.rotation.set(
          sh.startRotX * (1 - pCase) + tiltX,
          sh.startRotY * (1 - pCase) + (0.16 + tiltY) * pCase,
          0
        );

        sh.discWrap.visible = pDisc > 0.01;
        sh.discWrap.position.set(0.84 * pDisc, -0.02 * pDisc, -0.012 + 0.010 * pDisc);
        sh.discSpin.rotation.z = -(1 - pDisc) * 2.05 + cp.cx * 0.10 * pDisc;

        sh.backdrop.position.z = showZ - 0.85;
        this.matShowcaseBackdrop.opacity = (this.isLight ? 0.24 : 0.56) * pCase;
      }
    }

    this._dirty = false;
    this.renderer.render(this.scene, this.camera);

    if (moving || this._dirty) {
      this._rafId = requestAnimationFrame(() => this._loop());
    }
  }

  dispose() {
    this.disposed = true;
    if (this._rafId) { cancelAnimationFrame(this._rafId); this._rafId = 0; }
    if (this._onKeyDown) window.removeEventListener("keydown", this._onKeyDown);
    if (this._onVis) document.removeEventListener("visibilitychange", this._onVis);
    if (this._io) this._io.disconnect();
    if (this.canvas) {
      this.canvas.removeEventListener("webglcontextlost", this._onCtxLost);
      this.canvas.removeEventListener("webglcontextrestored", this._onCtxRestored);
    }
    this._destroyShowcase();
    this.cases.forEach((c) => { c.alive = false; });
    this._clearGroup(this.casesGroup, false);
    this._clearGroup(this.cabinetGroup, true);
    this.posterCache.forEach((rec) => { if (rec.tex) rec.tex.dispose(); });
    this.posterCache.clear();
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
