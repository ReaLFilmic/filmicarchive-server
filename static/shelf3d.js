// shelf3d.js — FILM ARCHIVE 클린 화이트 갤러리 3D PBR 진열장 + 공식 영화 로고 책등 (v102)
import * as THREE from "/watchroom/vendor/three/build/three.module.js";

const TEX_BASE = "/watchroom/textures/";
const BD_LOGO_URL = "/shelf-bd-logo.png";
const DVD_LOGO_URL = "/shelf-dvd-logo.png";
const BD_FRAME_URL = "/shelf-bd-frame.png?v=109";
const DVD_FRAME_URL = "/shelf-dvd-frame.png?v=109";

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

/* ── 표지용 3D 사출 베젤 프레임 (포스터 창이 실제로 오목하게 파인 입체 프레임 + 상단 몰드 헤더) ── */
function makeRecessedBezelGeo(W, H, rTop, rBot, winX, winY, winW, winH, depth, bevT, bevS) {
  const shape = makeCaseShape(W - bevS * 2, H - bevS * 2, rTop, rBot);
  const hole = new THREE.Path();
  const x0 = winX - winW / 2;
  const x1 = winX + winW / 2;
  const y0 = winY - winH / 2 - bevS;
  const y1 = winY + winH / 2 - bevS;
  const hr = 0.012;
  hole.moveTo(x0 + hr, y0);
  hole.lineTo(x1 - hr, y0);
  hole.quadraticCurveTo(x1, y0, x1, y0 + hr);
  hole.lineTo(x1, y1 - hr);
  hole.quadraticCurveTo(x1, y1, x1 - hr, y1);
  hole.lineTo(x0 + hr, y1);
  hole.quadraticCurveTo(x0, y1, x0, y1 - hr);
  hole.lineTo(x0, y0 + hr);
  hole.quadraticCurveTo(x0, y0, x0 + hr, y0);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevT,
    bevelSize: bevS,
    bevelSegments: 4,
    curveSegments: 16,
  });
  geo.translate(0, bevS, 0);
  geo.userData.sharedGeo = true;
  return geo;
}

/* ── 책등용 3D 둥근 반원/타원 아치 본체 (블루레이·DVD의 진짜 동그란 책등 + 둥근 상·하단 캡) ── */
function makeRoundedSpineBodyGeo(SW, SH, SD, bulge, bevT, bevS) {
  const hw = Math.max(0.02, SW * 0.5 - bevS);
  const b = Math.max(0.008, bulge - bevS);
  const backY = Math.max(0.2, SD - bevS);
  const segs = 16;

  // 2D 단면 (sx: 좌우 X, sy: -bulge(앞쪽 둥근 아치) .. +SD(뒤쪽)) -> rotateX(-PI/2) 후 앞쪽이 +Z, 높이가 +Y
  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  for (let i = 1; i <= segs; i++) {
    const t = Math.PI * (1 - i / segs); // PI -> 0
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
    bevelSegments: 4,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevT, 0);
  return geo;
}

/* ── 책등 둥근 앞면에 딱 밀착되는 3D 원통 곡면 슬리브 지오메트리 (정확한 UV + 매끈한 법선) ── */
function makeCurvedSpineFaceGeo(SW, SH, bulge, topTrim, botTrim, segs = 16) {
  const hw = SW * 0.492;
  const y0 = botTrim;
  const y1 = SH - topTrim;
  const eps = 0.0028;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const ang = Math.PI * (1 - u); // PI (좌) -> 0 (우)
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

/* ── 표지 가장자리 중심 미세 투명 PP 비닐 주름 (포스터 중앙은 100% 원본 유지, 모서리·상단 립만 실물 질감) ── */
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
      // 가장자리 가중치: 포스터 중앙은 평탄하게 보존하고, 상단 포켓 입구와 모서리에 실물 비닐 장력 주름 집중
      const edgeW = Math.min(1, Math.max(
        Math.exp(-v * 14.0),
        Math.exp(-(1 - u) * 18.0),
        Math.exp(-u * 18.0),
        Math.exp(-(1 - v) * 16.0)
      ));
      let h =
        (Math.sin(u * 4.6 + v * 2.1 * diagSign + p1) * 0.08 +
         Math.cos(v * 8.2 + u * 2.8 + p2) * 0.05) * (0.28 + 0.72 * edgeW);

      const dTR = Math.hypot((u - 0.96) * 1.15, (v - 0.05) * 1.25);
      h += Math.exp(-dTR * 5.6) * Math.sin((u * 1.4 - v * 1.1) * 30 + p1) * 0.42;
      const dBR = Math.hypot((u - 0.94) * 1.2, (v - 0.93) * 1.2);
      h += Math.exp(-dBR * 6.2) * Math.sin((u * 1.3 - v * 1.2) * 26 + p2) * 0.30;
      const dBL = Math.hypot((u - 0.06) * 1.2, (v - 0.93) * 1.2);
      h += Math.exp(-dBL * 6.6) * Math.sin((u * 1.2 + v * 1.3) * 26 + p1) * 0.24;
      h += Math.exp(-v * 26.0) * (0.26 + 0.14 * Math.sin(u * 24 + p1));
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

  const strength = 1.8;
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

      const rough = Math.round(clamp(74 + Math.hypot(dx, dy) * 52, 58, 152));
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

/* ── 실물 사출 성형 플라스틱 PBR 맵셋 (알베도 미세 변조 + 페블/몰딩 노멀 + 미세 스커프 러프니스) ── */
function makeInjectionPlasticPbrMaps(kind) {
  const S = 256;
  const isDvd = kind === "dvd";
  const hMap = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const idx = y * S + x;
      const n1 = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const n2 = Math.abs(Math.sin((x >> 1) * 39.346 + (y >> 1) * 11.135) * 24634.6345) % 1;
      const n3 = Math.abs(Math.sin((x >> 2) * 93.989 + (y >> 2) * 67.345) * 19283.4712) % 1;
      if (isDvd) {
        // Amaray DVD 특유의 미세 페블 엠보싱 가죽결 폴리프로필렌
        hMap[idx] = n1 * 0.30 + n2 * 0.48 + n3 * 0.22;
      } else {
        // Viva Elite 블루레이 특유의 매끈한 사출 플라스틱 + 아주 미세한 몰드 플로우·생활 스커프
        const flow = Math.sin(x * 0.08 + y * 0.03) * 0.08 + Math.cos(y * 0.11 - x * 0.04) * 0.06;
        hMap[idx] = n1 * 0.18 + n2 * 0.22 + n3 * 0.46 + flow;
      }
    }
  }

  const aCan = document.createElement("canvas"); aCan.width = S; aCan.height = S;
  const nCan = document.createElement("canvas"); nCan.width = S; nCan.height = S;
  const rCan = document.createElement("canvas"); rCan.width = S; rCan.height = S;
  const aCtx = aCan.getContext("2d"), nCtx = nCan.getContext("2d"), rCtx = rCan.getContext("2d");
  const aImg = aCtx.createImageData(S, S);
  const nImg = nCtx.createImageData(S, S);
  const rImg = rCtx.createImageData(S, S);

  const str = isDvd ? 2.1 : 0.48;
  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) & (S - 1), yp = (y + 1) & (S - 1);
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) & (S - 1), xp = (x + 1) & (S - 1);
      const h = hMap[y * S + x];
      const dx = (hMap[y * S + xp] - hMap[y * S + xm]) * str;
      const dy = (hMap[yp * S + x] - hMap[ym * S + x]) * str;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const idx = (y * S + x) * 4;

      // 미세 알베도 변조 (단색 CG 플라스틱 느낌을 깨는 실물 사출 색감 변화)
      if (isDvd) {
        const v = Math.round(clamp(20 + (h - 0.5) * 16, 12, 34));
        aImg.data[idx] = v; aImg.data[idx + 1] = v + 1; aImg.data[idx + 2] = v + 3; aImg.data[idx + 3] = 255;
      } else {
        const br = Math.round(clamp(16 + (h - 0.5) * 12, 8, 28));
        const bg = Math.round(clamp(74 + (h - 0.5) * 24, 54, 96));
        const bb = Math.round(clamp(158 + (h - 0.5) * 32, 130, 188));
        aImg.data[idx] = br; aImg.data[idx + 1] = bg; aImg.data[idx + 2] = bb; aImg.data[idx + 3] = 255;
      }

      nImg.data[idx]     = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round(( inv * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;

      // 러프니스 맵: 미세 생활 스커프·입자감으로 하이라이트가 자연스럽게 부서짐
      const rv = isDvd
        ? Math.round(clamp(145 + (h - 0.5) * 65, 108, 212))
        : Math.round(clamp(62 + (h - 0.5) * 48, 36, 118));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv; rImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const wrap = (can, isColor, rep) => {
    const t = new THREE.CanvasTexture(can);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep[0], rep[1]);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const rep = isDvd ? [7, 9] : [4, 5];
  return {
    map: wrap(aCan, true, rep),
    normalMap: wrap(nCan, false, rep),
    roughnessMap: wrap(rCan, false, rep),
  };
}

/* ── 실물 양각 은박 로고 텍스처 (만화풍 2D 테두리·배경 박스 완전 제거 — 순수 양각 로고만!) ── */
function makeEmbossedLogoTexture(style, logoImg) {
  const W = 512, H = 128;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.clearRect(0, 0, W, H);

  if (logoImg) {
    const natW = Math.max(1, logoImg.naturalWidth || logoImg.width || 1);
    const natH = Math.max(1, logoImg.naturalHeight || logoImg.height || 1);
    const maxW = style === "dvd" ? 236 : 210;
    const maxH = H * 0.80;
    const sc = Math.min(maxW / natW, maxH / natH);
    const lw = natW * sc;
    const lh = natH * sc;
    const lx = (W - lw) / 2;
    const ly = (H - lh) / 2;

    // 1. 실물 음각/양각 플라스틱 섀도우
    g.save();
    g.shadowColor = "rgba(0,0,0,0.72)";
    g.shadowBlur = 4;
    g.shadowOffsetX = 0;
    g.shadowOffsetY = 2;
    g.globalAlpha = style === "dvd" ? 0.84 : 0.90;
    g.drawImage(logoImg, lx, ly, lw, lh);
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ── 포스터 원본 보존용 초미세 포켓 안쪽 음영 + 상단 투명 비닐 절개선 캐치라이트 ── */
function makeSleeveEdgeOverlayTex(style) {
  const W = 256, H = 384;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.clearRect(0, 0, W, H);

  // 상단 3D 헤더 립 바로 아래 미세 그림자 + 얇은 투명 비닐 컷 엣지 하이라이트
  const topSh = g.createLinearGradient(0, 0, 0, 14);
  topSh.addColorStop(0, "rgba(0,0,0,0.28)");
  topSh.addColorStop(0.28, "rgba(0,0,0,0.08)");
  topSh.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = topSh;
  g.fillRect(0, 0, W, 14);

  if (style !== "clear") {
    g.fillStyle = "rgba(255,255,255,0.13)";
    g.fillRect(3, 1.5, W - 6, 1.2);
  }

  // 좌측 힌지 안쪽 미세 깊이 음영
  const leftSh = g.createLinearGradient(0, 0, 12, 0);
  leftSh.addColorStop(0, "rgba(0,0,0,0.24)");
  leftSh.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = leftSh;
  g.fillRect(0, 0, 12, H);

  // 우측·하단 3D 베젤 내벽 미세 접촉 음영
  const rightSh = g.createLinearGradient(W - 9, 0, W, 0);
  rightSh.addColorStop(0, "rgba(0,0,0,0)");
  rightSh.addColorStop(1, "rgba(0,0,0,0.20)");
  g.fillStyle = rightSh;
  g.fillRect(W - 9, 0, 9, H);

  const botSh = g.createLinearGradient(0, H - 10, 0, H);
  botSh.addColorStop(0, "rgba(0,0,0,0)");
  botSh.addColorStop(1, "rgba(0,0,0,0.20)");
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
  const W = 160, H = 960, DPR = 2.0;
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

  // 4. 3D 둥근 원통 셰이딩과 자연스럽게 어우러지는 미세 슬리브 엣지 음영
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
  tex.anisotropy = 16;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/* ── 실물 광학 디스크(Blu-ray / DVD / CD) 원형 외곽 곡선 저작권 문구 렌더링 ── */
function drawCurvedRimText(g, text, cx, cy, radius, startAngle, stepAngle) {
  g.save();
  g.font = "600 11.5px Archivo, 'Noto Sans KR', sans-serif";
  g.fillStyle = "rgba(232,235,242,0.72)";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "rgba(0,0,0,0.85)";
  g.shadowBlur = 2;
  const chars = Array.from(text);
  let ang = startAngle;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    g.save();
    g.translate(cx + Math.cos(ang) * radius, cy + Math.sin(ang) * radius);
    g.rotate(ang + Math.PI / 2);
    g.fillText(ch, 0, 0);
    g.restore();
    ang += stepAngle;
  }
  g.restore();
}

/* ── 1024×1024 극실사 영화 프린팅 디스크 라벨 텍스처 (DRIVE 실물 DVD/BD 프린트 퀄리티) ── */
function makeDiscLabelTexture(film, caseStyle, posterImg, titleLogoCanvas, brandLogoImg) {
  const S = 1024;
  const cx = S / 2, cy = S / 2;
  const outerR = 496;
  const hubR = 172;
  const c = document.createElement("canvas");
  c.width = S; c.height = S;
  const g = c.getContext("2d");

  g.clearRect(0, 0, S, S);
  g.save();
  g.beginPath();
  g.arc(cx, cy, outerR, 0, Math.PI * 2);
  g.clip();

  // 1. 기본 실버 메탈릭 베이스
  const baseGr = g.createRadialGradient(cx, cy, hubR * 0.8, cx, cy, outerR);
  baseGr.addColorStop(0.0, "#1d2028");
  baseGr.addColorStop(0.6, "#13151b");
  baseGr.addColorStop(1.0, "#090a0d");
  g.fillStyle = baseGr;
  g.fillRect(0, 0, S, S);

  // 2. 영화 포스터 실물 프린팅 아트웍 (인물/핵심 구도가 중앙 홀 위쪽·우측에 걸리도록 자연스럽게 크롭)
  if (posterImg && (posterImg.naturalWidth || posterImg.width) > 0) {
    try {
      const iw = posterImg.naturalWidth || posterImg.width;
      const ih = posterImg.naturalHeight || posterImg.height;
      const scale = Math.max(S / iw, S / ih) * 1.06;
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = (S - dw) / 2;
      // 세로 포스터의 상단~중상단 핵심 피사체가 원판 중앙 위쪽에 잘 걸리도록 오프셋
      const dy = Math.min(0, -((dh - S) * 0.24));
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(posterImg, dx, dy, dw, dh);
    } catch (e) {}
  } else {
    // 포스터 미로딩 시 세련된 메탈릭 타이포 베이스
    const fbg = (film && film.bg) || "#1c1e26";
    const gr = g.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, fbg);
    gr.addColorStop(1, "#0b0c10");
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  }

  // 3. 하단 타이틀 영역 가독성 확보용 실물 프린트 다크 그라데이션 + 외곽 미세 비네팅
  const botGrad = g.createLinearGradient(0, S * 0.44, 0, S);
  botGrad.addColorStop(0.0, "rgba(0,0,0,0.0)");
  botGrad.addColorStop(0.32, "rgba(4,5,8,0.44)");
  botGrad.addColorStop(0.66, "rgba(4,5,8,0.82)");
  botGrad.addColorStop(1.0, "rgba(3,4,6,0.95)");
  g.fillStyle = botGrad;
  g.fillRect(0, S * 0.44, S, S * 0.56);

  const rimVig = g.createRadialGradient(cx, cy, outerR * 0.72, cx, cy, outerR);
  rimVig.addColorStop(0.0, "rgba(0,0,0,0)");
  rimVig.addColorStop(0.84, "rgba(0,0,0,0.22)");
  rimVig.addColorStop(1.0, "rgba(0,0,0,0.68)");
  g.fillStyle = rimVig;
  g.fillRect(0, 0, S, S);

  // 4. 미세한 광학 디스크 실크스크린 방사형 광택(Anisotropic radial sheen)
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

  // 5. 하단 중앙 위 감독 크레딧 (예: A CHRISTOPHER NOLAN FILM 느낌의 소형 트래킹)
  const dirStr = film && film.dir ? String(film.dir).toUpperCase() : "";
  const yearStr = film && film.year ? String(film.year) : "";
  if (dirStr) {
    g.save();
    g.font = "700 18px Archivo, 'Noto Sans KR', sans-serif";
    g.fillStyle = "rgba(242,243,246,0.82)";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.shadowColor = "rgba(0,0,0,0.9)";
    g.shadowBlur = 4;
    g.fillText(`DIRECTED BY ${dirStr}`, cx, 672, 460);
    g.restore();
  }

  // 6. 디스크 하단 공식 영화 타이틀 로고 (TMDB 투명 PNG) 또는 Black Han Sans 폴백
  if (titleLogoCanvas && titleLogoCanvas.width > 0 && titleLogoCanvas.height > 0) {
    const lw = titleLogoCanvas.width;
    const lh = titleLogoCanvas.height;
    const maxW = 540;
    const maxH = 128;
    const sc = Math.min(maxW / lw, maxH / lh);
    const dw = lw * sc;
    const dh = lh * sc;
    g.save();
    g.shadowColor = "rgba(0,0,0,0.88)";
    g.shadowBlur = 10;
    g.shadowOffsetY = 3;
    g.drawImage(titleLogoCanvas, cx - dw / 2, 748 - dh / 2, dw, dh);
    g.restore();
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
    g.shadowColor = "rgba(0,0,0,0.9)";
    g.shadowBlur = 8;
    g.strokeText(raw, cx, 748, 560);
    g.fillText(raw, cx, 748, 560);
    g.restore();
  }

  // 7. 하단 포맷 배지 영역 (공식 Blu-ray / DVD VIDEO 로고 + 스펙 마크)
  const badgeY = 868;
  g.save();
  g.strokeStyle = "rgba(255,255,255,0.22)";
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(cx - 170, 826);
  g.lineTo(cx + 170, 826);
  g.stroke();

  if (brandLogoImg && (caseStyle === "bluray" || caseStyle === "dvd")) {
    const bw = caseStyle === "dvd" ? 96 : 92;
    const bh = bw * (brandLogoImg.naturalHeight / Math.max(1, brandLogoImg.naturalWidth));
    g.globalAlpha = 0.90;
    g.shadowColor = "rgba(0,0,0,0.8)";
    g.shadowBlur = 4;
    g.drawImage(brandLogoImg, cx - bw / 2, badgeY - bh / 2, bw, bh);
  } else {
    g.fillStyle = "rgba(235,237,242,0.82)";
    g.font = "700 19px Archivo, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("FILM ARCHIVE · COLLECTOR DISC", cx, badgeY);
  }

  // 좌·우 작은 실물 디스크 사양 표기 (ALL REGION · DOLBY ATMOS / DTS-HD)
  g.globalAlpha = 0.72;
  g.fillStyle = "#e6e8ee";
  g.font = "700 13px Archivo, sans-serif";
  g.textAlign = "right";
  g.fillText(caseStyle === "dvd" ? "NTSC · ALL" : "4K UHD · REGION A", cx - 72, badgeY + 1);
  g.textAlign = "left";
  g.fillText(yearStr ? `${yearStr} EDITION` : "ARCHIVAL MASTER", cx + 72, badgeY + 1);
  g.restore();

  // 8. 실물 디스크 외곽 곡선 마이크로 저작권 문구 (진짜 프린트 CD의 핵심 실사 디테일!)
  const enTitle = String((film && (film.en || film.ko)) || "FILM ARCHIVE").toUpperCase().slice(0, 32);
  const rimMsg = `FILM ARCHIVE COLLECTOR EDITION  ·  ${enTitle}  ·  ${yearStr || "2026"}  ·  ALL RIGHTS RESERVED  ·  UNAUTHORIZED DUPLICATION PROHIBITED  ·  DIGITAL MASTER  `;
  drawCurvedRimText(g, rimMsg, cx, cy, outerR - 18, Math.PI * 0.62, 0.0158);

  // 9. 중앙 클램핑 허브 경계 실버 메탈릭 링 + 미세 프린트 경계선
  g.save();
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

  g.restore(); // end outer clip

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/* ── 실물 3D 광학 디스크 지오메트리 세트 (진짜 가운데 구멍이 뚫린 3D 원판!) ── */
function buildOpticalDiscGeos() {
  const outerR = 0.66;
  const holeR  = 0.095;
  const mirrorInR  = 0.196;
  const labelInR   = 0.222;
  const thickness  = 0.015;

  // 1. 3D 폴리카보네이트 디스크 몸체 (외곽 0.66, 중앙 구멍 0.095)
  const discShape = new THREE.Shape();
  discShape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
  discShape.holes.push(centerHole);

  const bodyGeo = new THREE.ExtrudeGeometry(discShape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.0022,
    bevelSize: 0.0022,
    bevelSegments: 3,
    curveSegments: 64,
  });
  bodyGeo.translate(0, 0, -thickness / 2);
  bodyGeo.userData.sharedGeo = true;

  // 2. 투명 폴리카보네이트 중앙 클램핑 허브 링 (0.095 .. 0.200)
  const hubGeo = new THREE.RingGeometry(holeR, mirrorInR + 0.004, 64, 1);
  hubGeo.userData.sharedGeo = true;

  // 3. 실버 메탈릭 미러 클램핑 밴드 (0.196 .. 0.226)
  const mirrorGeo = new THREE.RingGeometry(mirrorInR, labelInR + 0.004, 64, 1);
  mirrorGeo.userData.sharedGeo = true;

  // 4. 프린팅 라벨 앞면 (0.222 .. 0.654, RingGeometry의 평면 UV와 1:1 정합!)
  const labelGeo = new THREE.RingGeometry(labelInR, outerR - 0.004, 64, 1);
  labelGeo.userData.sharedGeo = true;

  // 5. 뒷면 무지개 광학 데이터 기록면 (0.200 .. 0.654)
  const dataGeo = new THREE.RingGeometry(mirrorInR, outerR - 0.004, 64, 1);
  dataGeo.userData.sharedGeo = true;

  return { outerR, holeR, thickness, bodyGeo, hubGeo, mirrorGeo, labelGeo, dataGeo };
}

function easeOutCubic(t) {
  const k = 1 - clamp(t, 0, 1);
  return 1 - k * k * k;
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
    this.showcaseGroup = new THREE.Group();
    this.showcase = null;
    this._layoutSig = "";
    this._lastTime = performance.now();
    this._rafId = 0;
    this._dirty = true;
    this.frameTex = { bluray: null, dvd: null };
    this.frameMat = { bluray: null, dvd: null };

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

    const r = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    const isMobInit = window.matchMedia("(max-width: 760px)").matches;
    const dpr = window.devicePixelRatio || 1;
    // PC는 1배율 모니터에서도 2× 슈퍼샘플링(SSAA)으로 극선명 렌더링, 모바일은 2× 상한 유지
    r.setPixelRatio(isMobInit ? Math.min(dpr, 2) : Math.min(2.5, Math.max(dpr, 2)));
    // Khronos PBR Neutral Tone Mapping: 원본 포스터 색상·명암·흰색을 왜곡 없이 그대로 보존!
    r.toneMapping = THREE.NeutralToneMapping || THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.04;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    // 정적 그림자 베이크: 매 프레임 60fps 재계산 대신 배치 변경 시 1회만 구워 고해상도에서도 GPU 부하 대폭 절감
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = true;
    this.renderer = r;
    this.maxAniso = Math.min(16, r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 4);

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
      this.lightsGroup,
      this.showcaseGroup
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
    this.bluPbr = makeInjectionPlasticPbrMaps("bluray");
    this.dvdPbr = makeInjectionPlasticPbrMaps("dvd");
    this.vinylVariants = [0, 1, 2, 3].map((v) => makeVinylFilmMaps(v));
    this.edgeOverlay = {
      bluray: makeSleeveEdgeOverlayTex("bluray"),
      dvd: makeSleeveEdgeOverlayTex("dvd"),
      clear: makeSleeveEdgeOverlayTex("clear"),
    };
    this.headerTex.bluray = makeEmbossedLogoTexture("bluray", null);
    this.headerTex.dvd = makeEmbossedLogoTexture("dvd", null);

    // 1. 실물 Viva Elite 반투명 로열-코발트 블루레이 PP 물리 재질
    //    (Fresnel sheen + 유기적 사출 roughnessMap + clearcoat로 플라스틱 엣지 투과광 구현)
    this.matBluOuter = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.bluPbr.map,
      normalMap: this.bluPbr.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: this.bluPbr.roughnessMap,
      roughness: 0.34,
      metalness: 0.02,
      transparent: true,
      opacity: 0.88,
      ior: 1.50,
      specularIntensity: 0.72,
      clearcoat: 0.88,
      clearcoatRoughness: 0.14,
      sheen: 0.72,
      sheenRoughness: 0.38,
      sheenColor: new THREE.Color(0x52a8ff),
      envMapIntensity: 0.78,
    });
    this.matBluInner = new THREE.MeshPhysicalMaterial({
      color: 0x05183c,
      roughness: 0.52,
      metalness: 0.02,
      specularIntensity: 0.28,
      clearcoat: 0.18,
      envMapIntensity: 0.32,
    });
    // 책등용 둥근 반투명 코발트 블루 상단 캡·본체
    this.matBluSpineShell = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.bluPbr.map,
      normalMap: this.bluPbr.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: this.bluPbr.roughnessMap,
      roughness: 0.32,
      metalness: 0.02,
      ior: 1.50,
      specularIntensity: 0.68,
      clearcoat: 0.82,
      clearcoatRoughness: 0.16,
      sheen: 0.55,
      sheenRoughness: 0.42,
      sheenColor: new THREE.Color(0x4ba0f8),
      envMapIntensity: 0.62,
    });

    // 2. 실물 Amaray 매트 페블 차콜 블랙 DVD 사출 폴리프로필렌 재질
    this.matDvdOuter = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.dvdPbr.map,
      normalMap: this.dvdPbr.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: this.dvdPbr.roughnessMap,
      roughness: 0.66,
      metalness: 0.02,
      specularIntensity: 0.44,
      clearcoat: 0.16,
      clearcoatRoughness: 0.42,
      sheen: 0.24,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0x606570),
      envMapIntensity: 0.48,
    });

    // 3. 실물 스모크 클리어 Criterion 아크릴 재질 (기존 호평받은 깔끔한 룩 유지)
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

    // 4. 표지용 3D 케이스 지오메트리 사전 생성 (본체 + 실제 오목한 포스터 창이 파인 3D 몰드 베젤 프레임)
    const buildShellGeos = (W, H, D, rTop, rBot, bevT, bevS, winSpec) => {
      const innerD = Math.max(0.02, D - bevT * 2);
      const outerShape = makeCaseShape(W - bevS * 2, H - bevS * 2, rTop, rBot);
      const outerGeo = new THREE.ExtrudeGeometry(outerShape, {
        depth: innerD,
        bevelEnabled: true,
        bevelThickness: bevT,
        bevelSize: bevS,
        bevelSegments: 5,
        curveSegments: 16,
      });
      outerGeo.translate(0, bevS, -innerD / 2);
      outerGeo.userData.sharedGeo = true;

      const coreShape = makeCaseShape(W - 0.092, H - 0.092, Math.max(0.02, rTop - 0.026), Math.max(0.014, rBot - 0.016));
      const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
        depth: Math.max(0.02, D - 0.052),
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 2,
        curveSegments: 10,
      });
      coreGeo.translate(0, 0.046, -(D - 0.052) / 2);
      coreGeo.userData.sharedGeo = true;

      let bezelGeo = null;
      if (winSpec) {
        bezelGeo = makeRecessedBezelGeo(
          W - 0.008, H - 0.008, Math.max(0.02, rTop - 0.004), Math.max(0.016, rBot - 0.004),
          winSpec.cx, winSpec.cy - 0.004, winSpec.w, winSpec.h,
          0.008, 0.006, 0.005
        );
        bezelGeo.translate(0, 0.004, 0);
      }
      return { W, H, D, outerGeo, coreGeo, bezelGeo, winSpec };
    };

    // 실사 스튜디오 Viva Elite 블루레이 & Amaray DVD 전면 쉘 오버레이 텍스처 (투명 포스터 창 + 다중벽 반투명 굴절/경첩/비닐 주름)
    const loadShellFrame = (key, url, clearcoatVal, roughVal) => {
      const tex = this.texLoader.load(url, () => this._wake());
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.maxAniso;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this.frameTex[key] = tex;
      this.frameMat[key] = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: tex,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 0.26,
        transparent: true,
        roughness: roughVal,
        metalness: 0.02,
        specularIntensity: 0.36,
        clearcoat: clearcoatVal,
        clearcoatRoughness: 0.18,
        envMapIntensity: 0.34,
        depthWrite: false,
      });
    };
    loadShellFrame("bluray", BD_FRAME_URL, 0.42, 0.36);
    loadShellFrame("dvd", DVD_FRAME_URL, 0.18, 0.58);

    // 블루레이: 실사 프레임 PNG(1024x1296)의 정확한 포스터 창 비율(wx0=0.048, wx1=0.968, wy0=0.132, wy1=0.974)과 1:1 정합
    const bluW = 1.44, bluH = 1.82;
    const bluML = bluW * 0.048, bluMR = bluW * 0.032, bluMT = bluH * 0.132, bluMB = bluH * 0.026;
    this.caseGeos.bluray = buildShellGeos(bluW, bluH, 0.156, 0.088, 0.040, 0.014, 0.011, {
      headH: bluMT,
      w: bluW - bluML - bluMR,
      h: bluH - bluMT - bluMB,
      cx: (bluML - bluMR) * 0.5,
      cy: bluMB + (bluH - bluMT - bluMB) * 0.5,
    });

    // DVD: 실사 프레임 PNG(1024x1412)의 정확한 포스터 창 비율(wx0=0.044, wx1=0.968, wy0=0.106, wy1=0.976)과 1:1 정합
    const dvdW = 1.44, dvdH = 1.98;
    const dvdML = dvdW * 0.044, dvdMR = dvdW * 0.032, dvdMT = dvdH * 0.106, dvdMB = dvdH * 0.024;
    this.caseGeos.dvd = buildShellGeos(dvdW, dvdH, 0.166, 0.042, 0.034, 0.013, 0.010, {
      headH: dvdMT,
      w: dvdW - dvdML - dvdMR,
      h: dvdH - dvdMT - dvdMB,
      cx: (dvdML - dvdMR) * 0.5,
      cy: dvdMB + (dvdH - dvdMT - dvdMB) * 0.5,
    });

    // 클리어: 기존 호평받은 미니멀 클리어 프레임 유지
    this.caseGeos.clear = buildShellGeos(1.44, 1.82, 0.150, 0.036, 0.032, 0.012, 0.010, null);

    // 5. 실물 3D 광학 디스크(Blu-ray/DVD/CD) 공용 지오메트리 및 물리 재질
    this.discGeos = buildOpticalDiscGeos();
    this.matDiscPoly = new THREE.MeshPhysicalMaterial({
      color: 0xd8dee8,
      roughness: 0.14,
      metalness: 0.55,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      iridescence: 0.72,
      iridescenceIOR: 1.32,
      envMapIntensity: 0.85,
    });
    this.matDiscHub = new THREE.MeshPhysicalMaterial({
      color: 0xf4f7fc,
      roughness: 0.22,
      metalness: 0.08,
      transparent: true,
      opacity: 0.34,
      clearcoat: 0.92,
      clearcoatRoughness: 0.10,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.matDiscMirror = new THREE.MeshPhysicalMaterial({
      color: 0xd8e0ec,
      roughness: 0.10,
      metalness: 0.94,
      iridescence: 0.62,
      iridescenceIOR: 1.35,
      envMapIntensity: 1.15,
      side: THREE.DoubleSide,
    });
    this.matDiscData = new THREE.MeshPhysicalMaterial({
      color: 0xcbd5e8,
      roughness: 0.12,
      metalness: 0.94,
      iridescence: 1.0,
      iridescenceIOR: 1.38,
      envMapIntensity: 1.20,
    });
    this.matShowcaseBackdrop = new THREE.MeshBasicMaterial({
      color: 0x050507,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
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
      this._wake();
    });
  }

  _loadBrandLogos() {
    const loadLogo = (key, url) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        this.logoImg[key] = img;
        const nextHdr = makeEmbossedLogoTexture(key, img);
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
        if (this.showcase) this._refreshShowcaseDisc();
        this._wake();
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
    this._wake(true);
  }

  _isSharedMat(m) {
    return (
      m === this.matBluOuter || m === this.matBluInner || m === this.matBluSpineShell ||
      m === this.matDvdOuter || m === this.matClearOuter || m === this.matClearInner ||
      m === this.matSeam || m === this.matContact ||
      m === this.matDiscPoly || m === this.matDiscHub || m === this.matDiscMirror ||
      m === this.matDiscData || m === this.matShowcaseBackdrop ||
      m === this.frameMat.bluray || m === this.frameMat.dvd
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
      if (this.showcase && this.showcase.id === c.id) this._refreshShowcaseDisc();
      this._wake();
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
    const { W, H, D, outerGeo, coreGeo, bezelGeo, winSpec } = spec;
    const frontZ = D / 2;

    const g = new THREE.Group();

    // 1. 내부 트레이 코어 (클리어 케이스용)
    if (isClear) {
      const core = new THREE.Mesh(coreGeo, this.matClearInner);
      core.castShadow = true;
      core.receiveShadow = true;
      g.add(core);
    }

    // 2. 일체형 사출 본체 쉘 (좌측 돌출 원통 없이 하나의 매끈한 라운드 실루엣!)
    const shellMat = isDvd ? this.matDvdOuter : (isClear ? this.matClearOuter : this.matBluSpineShell);
    const shell = new THREE.Mesh(outerGeo, shellMat);
    shell.castShadow = true;
    shell.receiveShadow = true;
    g.add(shell);

    // 3. 우측 클램쉘 개폐 틈 & 엄지 열림 홈
    if (!isClear) {
      const notch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.044, D * 0.50, 12),
        this.matSeam
      );
      notch.rotation.x = Math.PI / 2;
      notch.scale.set(0.28, 1.0, 1.0);
      notch.position.set(W / 2 + 0.001, H * 0.50, 0);
      g.add(notch);
    }
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.008, H - 0.14, 0.016), this.matSeam);
    seam.position.set(W / 2 + 0.001, H / 2, 0);
    g.add(seam);

    // 4. 원본 포스터 (정확한 포스터 창 영역에 원본 색감 100% 보존 배치)
    let artW, artH, artCX, artCY;
    const artZ = frontZ + 0.0018;
    if (winSpec) {
      artW = winSpec.w + 0.010;
      artH = winSpec.h + 0.010;
      artCX = winSpec.cx;
      artCY = winSpec.cy;
    } else {
      const m = 0.026;
      artW = W - m * 2;
      artH = H - m * 2;
      artCX = 0;
      artCY = H * 0.5;
    }

    const fallbackTex = new THREE.CanvasTexture(makeTypoCoverCanvas(film));
    fallbackTex.colorSpace = THREE.SRGBColorSpace;
    fallbackTex.anisotropy = this.maxAniso;

    const vMaps = this.vinylVariants[slotIdx % this.vinylVariants.length];
    const coverMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: fallbackTex,
      emissive: 0xffffff,
      emissiveMap: fallbackTex,
      emissiveIntensity: 0.24,
      roughness: 0.78,
      metalness: 0.0,
      specularIntensity: isClear ? 0.12 : 0.16,
      clearcoat: isClear ? 0.14 : 0.22,
      clearcoatRoughness: isClear ? 0.36 : 0.28,
      clearcoatNormalMap: vMaps.normal,
      clearcoatNormalScale: new THREE.Vector2(isClear ? 0.10 : 0.16, isClear ? 0.10 : 0.16),
      clearcoatRoughnessMap: vMaps.rough,
      envMapIntensity: isClear ? 0.16 : 0.20,
    });
    const coverMesh = new THREE.Mesh(new THREE.PlaneGeometry(artW, artH), coverMat);
    coverMesh.position.set(artCX, artCY, artZ);
    coverMesh.receiveShadow = true;
    g.add(coverMesh);

    // 5. 실사 스튜디오 전면 쉘 오버레이 (블루레이 Viva Elite 반투명 이중벽/경첩/포켓/주름 · DVD Amaray 페블 쉘)
    let headerMat = null;
    if (!isClear && this.frameMat[style]) {
      const framePlane = new THREE.Mesh(
        new THREE.PlaneGeometry(W + 0.004, H + 0.004),
        this.frameMat[style]
      );
      framePlane.position.set(0, H / 2, frontZ + 0.0042);
      g.add(framePlane);
    } else {
      const edgeMat = new THREE.MeshBasicMaterial({
        map: this.edgeOverlay.clear,
        transparent: true,
        depthWrite: false,
      });
      const edgeMesh = new THREE.Mesh(new THREE.PlaneGeometry(artW, artH), edgeMat);
      edgeMesh.position.set(artCX, artCY, artZ + 0.0014);
      g.add(edgeMesh);
    }

    // 6. 측면 책등 인쇄 스트립 (살짝 틀어졌을 때 보이는 책등)
    const spineTex = makeSpineTexture(film, style, film && film.bg, this.logoImg[style], null, null);
    const spineMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: spineTex,
      emissive: 0xffffff,
      emissiveMap: spineTex,
      emissiveIntensity: 0.14,
      roughness: 0.62,
      specularIntensity: 0.18,
      clearcoat: 0.22,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.24,
    });
    const spineStrip = new THREE.Mesh(new THREE.PlaneGeometry(D - 0.042, H - 0.14), spineMat);
    spineStrip.rotation.y = -Math.PI / 2;
    spineStrip.position.set(-W / 2 - 0.001, H / 2, 0);
    g.add(spineStrip);

    // 7. 선반 접촉 AO 그림자 + 히트박스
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
    const SW = isDvd ? 0.240 : (isClear ? 0.214 : 0.222);
    const SH = (isDvd ? 1.94 : 1.80) + hJitter;
    const SD = 1.44;

    // 블루레이·DVD는 실물처럼 확연히 동그란 원통 곡률 책등 + 둥근 상·하단 캡, 클리어는 슬림 사각
    const bulge = isClear ? 0.012 : (isDvd ? 0.062 : 0.072);
    const bevT  = isClear ? 0.006 : (isDvd ? 0.020 : 0.024);
    const bevS  = isClear ? 0.005 : (isDvd ? 0.013 : 0.015);

    const g = new THREE.Group();
    const shellMat = isDvd ? this.matDvdOuter : (isClear ? this.matClearInner : this.matBluSpineShell);

    // 1. 둥근 D-아치 단면 3D 책등 본체 (상·하단 캡까지 매끈하게 둥근 실물 사출 성형)
    const bodyGeo = makeRoundedSpineBodyGeo(SW, SH, SD, bulge, bevT, bevS);
    const body = new THREE.Mesh(bodyGeo, shellMat);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // 2. 둥근 책등 곡면에 정확히 감기는 3D 곡면 인쇄 슬리브 (빛이 원통을 따라 부드럽게 감김!)
    const vMaps = this.vinylVariants[slotIdx % this.vinylVariants.length];
    const spineTex = makeSpineTexture(film, style, null, this.logoImg[style], null, null);
    const spineMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: spineTex,
      emissive: 0xffffff,
      emissiveMap: spineTex,
      emissiveIntensity: 0.16,
      roughness: isClear ? 0.68 : (isDvd ? 0.62 : 0.44),
      metalness: 0.0,
      specularIntensity: isClear ? 0.14 : (isDvd ? 0.24 : 0.42),
      clearcoat: isClear ? 0.20 : (isDvd ? 0.26 : 0.56),
      clearcoatRoughness: isClear ? 0.34 : (isDvd ? 0.34 : 0.20),
      clearcoatNormalMap: vMaps.normal,
      clearcoatNormalScale: new THREE.Vector2(0.14, 0.14),
      envMapIntensity: isClear ? 0.18 : 0.38,
    });
    const topTrim = isClear ? 0.008 : (isDvd ? 0.026 : 0.032);
    const botTrim = isClear ? 0.008 : (isDvd ? 0.024 : 0.028);
    const frontGeo = makeCurvedSpineFaceGeo(SW, SH, bulge, topTrim, botTrim, 16);
    const front = new THREE.Mesh(frontGeo, spineMat);
    g.add(front);

    // 3. 살짝 꺼냈을 때 보이는 측면 표지
    const fallbackTex = new THREE.CanvasTexture(makeTypoCoverCanvas(film, 256, 360));
    fallbackTex.colorSpace = THREE.SRGBColorSpace;
    const coverMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: fallbackTex,
      emissive: 0xffffff,
      emissiveMap: fallbackTex,
      emissiveIntensity: 0.20,
      roughness: 0.72,
      clearcoat: 0.14,
      envMapIntensity: 0.18,
    });
    const sideArt = new THREE.Mesh(new THREE.PlaneGeometry(SD - 0.12, SH - 0.16), coverMat);
    sideArt.rotation.y = Math.PI / 2;
    sideArt.position.set(SW / 2 + 0.002, SH / 2 - 0.03, -SD / 2);
    g.add(sideArt);

    const hitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(SW + 0.01, SH + 0.04, SD + bulge + 0.08),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.set(0, SH / 2, (-SD + bulge) / 2);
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

  /* ── 책등 클릭 시: 케이스가 선반에서 나와 앞면으로 회전하며 실물 3D 프린팅 CD가 미끄러져 나오는 쇼케이스 ── */
  _destroyShowcase() {
    if (this.showcase) {
      if (this.showcase.shelfRec && this.showcase.shelfRec.group) {
        this.showcase.shelfRec.group.visible = true;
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
    const tex = makeDiscLabelTexture(
      src.film,
      this.caseStyle,
      src.posterImg,
      src.titleLogoCanvas,
      this.logoImg[this.caseStyle]
    );
    if (sh.discLabelMat.map) sh.discLabelMat.map.dispose();
    sh.discLabelMat.map = tex;
    sh.discLabelMat.emissiveMap = tex;
    sh.discLabelMat.needsUpdate = true;
  }

  _openSpineShowcase(shelfRec) {
    this._destroyShowcase();
    if (!shelfRec) return;

    const entry = this.items[shelfRec.slotIdx] || {};
    const style = this.caseStyle;
    const isDvd = style === "dvd";

    // 1. 포커스용 부드러운 반투명 배경 스크림 (선반 위 다른 책등을 은은하게 눌러 꺼낸 케이스+CD를 돋보이게)
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), this.matShowcaseBackdrop);
    backdrop.position.set(0, 0, 1.35);
    this.showcaseGroup.add(backdrop);

    // 2. 꺼내지는 실물 3D 히어로 어셈블리 (케이스 + 내부에서 미끄러져 나오는 3D 디스크)
    const root = new THREE.Group();
    const caseRec = this._buildFaceCase(shelfRec.film, style, entry.poster || "", entry.tmdbId || 0, shelfRec.slotIdx);
    // 히어로 케이스의 포스터·로고를 이미 로딩된 shelfRec에서 즉시 복제해 0ms로 표시
    if (shelfRec.posterImg && caseRec.coverMat) {
      const proxied = toSameOriginPoster(entry.poster || "");
      const hit = this.posterCache.get(proxied);
      if (hit && hit.tex) {
        caseRec.coverMat.map = hit.tex;
        caseRec.coverMat.emissiveMap = hit.tex;
        caseRec.coverMat.needsUpdate = true;
      }
    }
    if (shelfRec.titleLogoCanvas) {
      caseRec.titleLogoCanvas = shelfRec.titleLogoCanvas;
    }
    // 케이스 바닥 접촉 AO는 공중 쇼케이스에서는 숨김
    caseRec.group.children.forEach((ch) => {
      if (ch.material === this.matContact) ch.visible = false;
    });
    // 케이스 세로 중심이 y=0에 오도록 래핑
    const caseH = isDvd ? 1.98 : 1.82;
    const casePivot = new THREE.Group();
    caseRec.group.position.set(0, -caseH / 2, 0);
    casePivot.add(caseRec.group);
    root.add(casePivot);

    // 3. 진짜 가운데 구멍이 뚫린 3D 프린팅 광학 디스크(CD / Blu-ray / DVD) 조립
    const dg = this.discGeos;
    const discWrap = new THREE.Group();
    const discSpin = new THREE.Group();

    // 3a. 폴리카보네이트 3D 몸체
    const discBody = new THREE.Mesh(dg.bodyGeo, this.matDiscPoly);
    discBody.castShadow = true;
    discBody.receiveShadow = true;
    discSpin.add(discBody);

    // 3b. 중앙 투명 클램핑 허브 링 + 실버 미러 밴드
    const hubF = new THREE.Mesh(dg.hubGeo, this.matDiscHub);
    hubF.position.z = dg.thickness / 2 + 0.0024;
    const hubB = new THREE.Mesh(dg.hubGeo, this.matDiscHub);
    hubB.position.z = -(dg.thickness / 2 + 0.0024);
    const mirF = new THREE.Mesh(dg.mirrorGeo, this.matDiscMirror);
    mirF.position.z = dg.thickness / 2 + 0.0025;
    const mirB = new THREE.Mesh(dg.mirrorGeo, this.matDiscMirror);
    mirB.position.z = -(dg.thickness / 2 + 0.0025);
    discSpin.add(hubF, hubB, mirF, mirB);

    // 3c. 1024×1024 영화 포스터 + 로고 + 원형 저작권 문구가 인쇄된 앞면 라벨
    const discTex = makeDiscLabelTexture(
      shelfRec.film,
      style,
      shelfRec.posterImg,
      shelfRec.titleLogoCanvas,
      this.logoImg[style]
    );
    const discLabelMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: discTex,
      emissive: 0xffffff,
      emissiveMap: discTex,
      emissiveIntensity: 0.24,
      roughness: 0.30,
      metalness: 0.14,
      specularIntensity: 0.42,
      clearcoat: 0.72,
      clearcoatRoughness: 0.14,
      iridescence: 0.26,
      iridescenceIOR: 1.32,
      envMapIntensity: 0.46,
    });
    const labelFront = new THREE.Mesh(dg.labelGeo, discLabelMat);
    labelFront.position.z = dg.thickness / 2 + 0.0028;
    discSpin.add(labelFront);

    // 3d. 뒷면 무지개빛 데이터 기록면
    const dataBack = new THREE.Mesh(dg.dataGeo, this.matDiscData);
    dataBack.rotation.y = Math.PI;
    dataBack.position.z = -(dg.thickness / 2 + 0.0028);
    discSpin.add(dataBack);

    // 3e. 디스크 클릭 판정용 투명 히트메시
    const discHit = new THREE.Mesh(
      new THREE.CylinderGeometry(dg.outerR + 0.04, dg.outerR + 0.04, 0.08, 24),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    discHit.rotation.x = Math.PI / 2;
    discHit.userData.isShowcase = true;
    discSpin.add(discHit);

    discWrap.add(discSpin);
    // 디스크는 케이스 내부(오른쪽 개폐 틈 안쪽)에서 대기하다가 우측(+X)으로 스르륵 미끄러져 나옴!
    discWrap.position.set(0.0, 0.0, -0.012);
    discWrap.visible = false;
    root.add(discWrap);

    caseRec.hitMesh.userData.isShowcase = true;

    // 시작 위치: 클릭된 책등의 정확한 3D 월드 좌표 & 방향(ry = +PI/2 -> 책등이 정면을 향함!)
    const startPos = new THREE.Vector3(
      shelfRec.basePos.x,
      shelfRec.basePos.y + caseH / 2,
      shelfRec.curZ - 0.72
    );
    root.position.copy(startPos);
    root.rotation.set(0, Math.PI / 2, 0);
    this.showcaseGroup.add(root);

    this.showcase = {
      id: shelfRec.id,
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
      caseH,
      progress: 0,
      target: 1,
      idleSpin: 0,
      closing: false,
    };
  }

  _syncSpineShowcase() {
    if (this.view !== "spine" || this.removeMode) {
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
      this._openSpineShowcase(found);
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
    const isMobile = window.matchMedia("(max-width: 760px)").matches;
    const hostW = Math.max(300, this.mount.clientWidth || 720);
    const sig = `${nextView}|${nextStyle}|${isMobile ? 1 : 0}|${Math.round(hostW / 24)}|` +
      nextItems.map((it) => `${it.film && it.film.id}:${it.poster || ""}`).join(",");

    this.setLightMode(!!opts.isLight);

    // ── 빠른 경로: 배치/보기/케이스가 그대로이고 선택 상태만 바뀌었으면 3D 씬을 리셋하지 않고 부드럽게 애니메이션! ──
    if (this._layoutSig === sig && this.cases.length === nextItems.length) {
      this.selectedId = nextSel;
      this.removeMode = nextRm;
      this._syncSpineShowcase();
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
    this.cases.forEach((c) => { c.alive = false; });
    this._clearGroup(this.casesGroup, false);
    this.cases = [];
    this.hovered = null;
    this.tipEl.hidden = true;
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
      const spW = this.caseStyle === "dvd" ? 0.252 : (this.caseStyle === "clear" ? 0.226 : 0.236);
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
      this._syncSpineShowcase();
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
    const meshes = this.cases.filter((c) => c.group.visible).map((c) => c.hitMesh);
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
      this._wake();

      const onShow = this._hitShowcase(e.clientX, e.clientY);
      const hit = onShow ? null : this._hitTest(e.clientX, e.clientY);
      this.hovered = hit;
      dom.style.cursor = (onShow || hit) ? (this.dragState && this.dragState.moved ? "grabbing" : "pointer") : "default";

      if (this.dragState) {
        const dist = Math.hypot(e.clientX - this.dragState.x, e.clientY - this.dragState.y);
        if (dist > 10 && this.view === "face" && !this.removeMode) {
          this.dragState.moved = true;
        }
      }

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
    });

    dom.addEventListener("pointerleave", () => {
      this.pointerInside = false;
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
        this.dragState = { isShowcase: true, x: e.clientX, y: e.clientY, moved: false };
        return;
      }
      const hit = this._hitTest(e.clientX, e.clientY);
      if (!hit) {
        if (this.showcase && !this.showcase.closing) {
          this.dragState = { isBackdrop: true, x: e.clientX, y: e.clientY, moved: false };
        }
        return;
      }
      this.dragState = { fromId: hit.id, x: e.clientX, y: e.clientY, moved: false };
    });

    dom.addEventListener("pointerup", (e) => {
      const ds = this.dragState;
      this.dragState = null;
      if (!ds) return;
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

  _wake(bakeShadows = false) {
    if (this.disposed) return;
    if (bakeShadows && this.renderer) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this._dirty = true;
    if (!this._rafId) {
      this._lastTime = performance.now();
      this._rafId = requestAnimationFrame(() => this._loop());
    }
  }

  _loop() {
    this._rafId = 0;
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this._lastTime) / 1000));
    this._lastTime = now;

    let moving = false;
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

      const dz = tgtZ - c.curZ;
      const dy = tgtY - c.curY;
      const dr = tgtRotY - c.curRotY;
      if (Math.abs(dz) > 0.0006 || Math.abs(dy) > 0.0006 || Math.abs(dr) > 0.0006) {
        c.curZ += dz * 0.15;
        c.curY += dy * 0.15;
        c.curRotY += dr * 0.15;
        moving = true;
      } else {
        c.curZ = tgtZ;
        c.curY = tgtY;
        c.curRotY = tgtRotY;
      }

      c.group.position.set(c.basePos.x, c.curY, c.curZ);
      c.group.rotation.y = c.curRotY;
    }

    // ── 책등 클릭 3D 쇼케이스: 선반 추출 → 앞면 회전 → 정방향 프린팅 CD 이젝트 ──
    if (this.showcase) {
      const sh = this.showcase;
      const speed = sh.target > sh.progress ? 1.50 : 2.25;
      if (sh.target > sh.progress) {
        sh.progress = Math.min(1, sh.progress + dt * speed);
        moving = true;
      } else if (sh.target < sh.progress) {
        sh.progress = Math.max(0, sh.progress - dt * speed);
        moving = true;
      }

      if (sh.shelfRec && sh.shelfRec.group) {
        sh.shelfRec.group.visible = sh.progress < 0.04;
      }

      if (sh.progress <= 0.001 && sh.target === 0) {
        this._destroyShowcase();
        moving = true;
      } else {
        const p = sh.progress;
        const pCase = easeOutCubic(clamp(p / 0.54, 0, 1));
        const pDisc = easeOutCubic(clamp((p - 0.36) / 0.64, 0, 1));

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
          tiltX,
          (Math.PI / 2) * (1 - pCase) + (0.16 + tiltY) * pCase,
          0
        );

        // 디스크가 나오면서 정확히 정방향(0 rad)에 안착 — 영화 포스터와 로고가 뒤집히지 않고 정면으로 선명하게 유지!
        sh.discWrap.visible = pDisc > 0.01;
        sh.discWrap.position.set(0.84 * pDisc, -0.02 * pDisc, -0.012 + 0.010 * pDisc);
        sh.discSpin.rotation.z = -(1 - pDisc) * 2.05 + cp.cx * 0.10 * pDisc;

        sh.backdrop.position.z = showZ - 0.85;
        this.matShowcaseBackdrop.opacity = (this.isLight ? 0.24 : 0.56) * pCase;
      }
    }

    this._dirty = false;
    this.renderer.render(this.scene, this.camera);

    // 움직임이나 보류된 업데이트가 있을 때만 다음 프레임 예약 (정지 시 GPU 0%)
    if (moving || this._dirty) {
      this._rafId = requestAnimationFrame(() => this._loop());
    }
  }

  dispose() {
    this.disposed = true;
    if (this._rafId) { cancelAnimationFrame(this._rafId); this._rafId = 0; }
    if (this._onKeyDown) window.removeEventListener("keydown", this._onKeyDown);
    this._destroyShowcase();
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
