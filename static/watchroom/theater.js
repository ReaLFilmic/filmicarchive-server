// theater.js — 3D 초대형 극장 (1,200석 + IMAX GT 1.43:1 + 카페 보이스 라운지)
//
//   · three.js 로 1,200석 상영관과 뒤쪽 출입문으로 바로 이어지는 '카페 라운지'를 그립니다.
//   · 'imax' 스타일 선택 시 화면비가 실제 IMAX GT Laser(1.43:1) 비율의 초대형 스크린으로 전환됩니다.
//   · 상영관 뒤쪽 출입문(x = ±8.5, z = 28.8)으로 걸어 나가거나 상단 '☕ 라운지' 버튼을 누르면
//     카페 라운지로 이동해 보이스(이어폰·마이크)로 대화할 수 있습니다.

import * as THREE from "three";
import { CSS3DRenderer, CSS3DObject } from "three/addons/renderers/CSS3DRenderer.js";

export const SEAT_ROWS = 30;
export const SEAT_COLS = 40;
export const THEATER_SEAT_COUNT = SEAT_ROWS * SEAT_COLS;   // 1,200석 (상영관)
export const LOUNGE_SEAT_COUNT = 24;                       // 24석 (카페 라운지 6테이블 × 4석)
export const SEAT_COUNT = THEATER_SEAT_COUNT + LOUNGE_SEAT_COUNT;

export const SCREEN_169 = { w: 30.4, h: 17.1, x: 0, y: 10.8, z: -24.2, cssW: 1280, cssH: 720 };
export const SCREEN_IMAX = { w: 36.2, h: 25.3, x: 0, y: 13.3, z: -24.2, cssW: 1280, cssH: 895 }; // 1.43:1
export const SCREEN = { ...SCREEN_169 };

const ROOM = { xMin: -19.6, xMax: 19.6, zMin: -25.0, zMax: 28.8, h: 26.8 };
const LOUNGE = { xMin: -19.6, xMax: 19.6, zMin: 28.8, zMax: 54.0, h: 9.2 };
const BOUNDS = { x0: -19.0, x1: 19.0, z0: -21.5, z1: 53.2 };
const DOOR_XS = [-8.5, 8.5];
const DOOR_HALF_W = 1.65;
const DOOR_H = 3.8;

const TIER = 0.36;
const ROW_PITCH = 1.25;
const ROW0_Z = -12.0;
const LOUNGE_FLOOR_Y = (SEAT_ROWS - 1) * TIER;             // 10.44m (30열과 완벽히 수평 연결)
const EYE_STAND = 1.62;
const EYE_SEAT = 1.22;

export const THEMES = {
  classic: {
    name: "클래식 (와인)",
    swatch: "#8c1d2c",
    wall: 0x341117, wallAlt: 0x240b10, carpet: 0x43151e, carpetAcc: 0x6b2633,
    seat: 0x9c2132, hover: 0xe35469, accent: 0xe0b56d, ceiling: 0x160a0d,
    curtain: 0x731826, stage: 0x221712, sconce: 0xffd79e, light: 0xffc47d,
    hemiSky: 0xd0d8ff, hemiGround: 0x3b181c,
  },
  chanel: {
    name: "샤넬 시네마",
    swatch: "#8f131b",
    chanel: true,
    wall: 0x1c1d20, wallAlt: 0x141518, carpet: 0x8e1316, carpetAcc: 0xb01b1e,
    seat: 0xffffff, hover: 0xd94854, accent: 0xf4c97a, ceiling: 0x1a1b1e,
    curtain: 0x6b0d14, stage: 0x9c1618, sconce: 0xffd599, light: 0xffc67c,
    hemiSky: 0xd8dce8, hemiGround: 0x450d10,
  },
  imax: {
    name: "IMAX GT관 (1.43:1)",
    swatch: "#1258b8",
    imax: true,
    wall: 0x131519, wallAlt: 0x0b0c0f, carpet: 0x15171c, carpetAcc: 0x222630,
    seat: 0x242730, hover: 0x5c96ff, accent: 0x3b82f6, ceiling: 0x08090c,
    curtain: 0x101216, stage: 0x0d0e11, sconce: 0xbad7ff, light: 0x9ac4ff,
    hemiSky: 0xd2e4ff, hemiGround: 0x101218,
  },
  noir: {
    name: "누아르 (모노크롬)",
    swatch: "#26262a",
    wall: 0x18181b, wallAlt: 0x101012, carpet: 0x1c1c20, carpetAcc: 0x2e2e35,
    seat: 0x36363e, hover: 0x868696, accent: 0xe8e8ec, ceiling: 0x0b0b0d,
    curtain: 0x222228, stage: 0x141417, sconce: 0xf0f2f7, light: 0xdce4f5,
    hemiSky: 0xd8e0f0, hemiGround: 0x18181c,
  },
  midnight: {
    name: "미드나잇 (딥 블루)",
    swatch: "#1b3668",
    wall: 0x101b33, wallAlt: 0x0a1122, carpet: 0x132242, carpetAcc: 0x213a6e,
    seat: 0x294c8e, hover: 0x6798f0, accent: 0x94c4ff, ceiling: 0x070d1b,
    curtain: 0x172b54, stage: 0x111722, sconce: 0xcbe2ff, light: 0x9ac6ff,
    hemiSky: 0xbcd4ff, hemiGround: 0x111d36,
  },
  emerald: {
    name: "에메랄드 (벨벳 그린)",
    swatch: "#16503c",
    wall: 0x0f2720, wallAlt: 0x0a1a15, carpet: 0x123228, carpetAcc: 0x205242,
    seat: 0x1f6950, hover: 0x4eb893, accent: 0xdfc184, ceiling: 0x081410,
    curtain: 0x154636, stage: 0x1d1712, sconce: 0xffe2b3, light: 0xffd18f,
    hemiSky: 0xcce8dd, hemiGround: 0x122b22,
  },
  ivory: {
    name: "아트하우스 (오크 우드)",
    swatch: "#7c5a3c",
    wall: 0x453222, wallAlt: 0x2f2116, carpet: 0x242220, carpetAcc: 0x3a3631,
    seat: 0x4a525c, hover: 0x8996a6, accent: 0xe6cfa8, ceiling: 0x171412,
    curtain: 0x362a21, stage: 0x3a281a, sconce: 0xffe4bd, light: 0xffd49a,
    hemiSky: 0xf2e8d8, hemiGround: 0x2e2319,
  },
};

export const AVATAR_COLORS = ["#e5484d", "#f76b15", "#ffb224", "#30a46c", "#12a594", "#0091ff", "#6e56cf", "#d6409f", "#8d8d8d", "#e3b168"];
const SKINS = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#ffdbac"];
const HAIRS = ["#1b1b1b", "#3b2a1d", "#6b4a2b", "#b8893f", "#2a2f4a", "#7a3b2e"];

/* ── 스타벅스 스타일 카페 좌석 배치 (총 24석: 커뮤니티 원목 테이블 8석 + 라운지 테이블 4개 × 4석) ── */
const COMMUNAL_TABLE = { x: 0.0, z: 37.2, w: 7.4, d: 1.55 };
const COMMUNAL_XS = [-2.55, -0.85, 0.85, 2.55];
const CAFE_TABLES = [
  { x: 12.8, z: 36.6, style: "leather" },
  { x: 12.8, z: 45.2, style: "leather" },
  { x: -5.2, z: 45.8, style: "sage" },
  { x:  4.6, z: 45.8, style: "sage" },
];
const CAFE_CHAIR_ANGLES = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
const CAFE_CHAIR_RADIUS = 1.42;
const CAFE_PILLARS = [
  { x: -6.8, z: 34.4 },
  { x:  6.8, z: 34.4 },
  { x: -6.8, z: 41.6 },
  { x:  6.8, z: 41.6 },
];

/* ── 좌석 좌표 (0..1199 상영관, 1200..1207 원목 커뮤니티 테이블, 1208..1223 라운지 테이블 4곳) ── */
export function seatPose(id) {
  if (id >= THEATER_SEAT_COUNT) {
    const lid = id - THEATER_SEAT_COUNT;
    if (lid < 8) {
      const side = lid < 4 ? -1 : 1; // -1 = 앞쪽(-z)에 앉아 +z 바라봄, +1 = 뒤쪽(+z)에 앉아 -z 바라봄
      const col = lid % 4;
      const cx = COMMUNAL_TABLE.x + COMMUNAL_XS[col];
      const cz = COMMUNAL_TABLE.z + side * 1.22;
      const yaw = side < 0 ? Math.PI : 0;
      return { x: cx, y: LOUNGE_FLOOR_Y, z: cz, row: 0, col: lid, yaw, zone: "lounge", chairKind: "wood" };
    }
    const rid = lid - 8;
    const ti = Math.floor(rid / 4);
    const ci = rid % 4;
    const tb = CAFE_TABLES[ti] || CAFE_TABLES[0];
    const ang = CAFE_CHAIR_ANGLES[ci];
    const cx = tb.x + Math.cos(ang) * CAFE_CHAIR_RADIUS;
    const cz = tb.z + Math.sin(ang) * CAFE_CHAIR_RADIUS;
    const yaw = Math.atan2(-(tb.x - cx), -(tb.z - cz));
    return { x: cx, y: LOUNGE_FLOOR_Y, z: cz, row: ti + 1, col: ci, yaw, zone: "lounge", chairKind: tb.style };
  }
  const row = Math.floor(id / SEAT_COLS), col = id % SEAT_COLS;
  const pitch = 0.78;
  let x;
  if (col < 10) x = -(9.61 + (9 - col) * pitch);
  else if (col < 30) x = (col - 19.5) * pitch;
  else x = 9.61 + (col - 30) * pitch;
  return { x, y: row * TIER, z: ROW0_Z + row * ROW_PITCH, row, col, yaw: 0, zone: "theater" };
}
const SEATS = Array.from({ length: SEAT_COUNT }, (_, i) => seatPose(i));

/* 바닥 높이: 상영관 30단 계단 + 라운지 평지 */
export function groundY(z) {
  if (z >= ROOM.zMax) return LOUNGE_FLOOR_Y;
  const rel = (z - (ROW0_Z - ROW_PITCH / 2)) / ROW_PITCH;
  if (rel < 0) return 0;
  return Math.min(SEAT_ROWS - 1, Math.floor(rel)) * TIER;
}

const store0 = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * t; };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const hexCss = (n) => "#" + n.toString(16).padStart(6, "0");
const mixHex = (a, b, t) => {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t), g = Math.round(ag + (bg - ag) * t), bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r},${g},${bl})`;
};

/* ──────────────────────────── 실사풍 PBR 텍스처 생성 (Albedo + Normal + Roughness) ──────────────────────────── */
function makeCanvasTex(size, drawFn, { repeat = [1, 1], color = true, aniso = 8, w = null, h = null } = {}) {
  const c = document.createElement("canvas");
  c.width = w || size;
  c.height = h || size;
  drawFn(c.getContext("2d"), c.width, c.height);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = aniso;
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 높이맵 캔버스에서 Sobel 필터로 탄젠트 공간 Normal Map 을 생성합니다 (입체적 실사 질감의 핵심). */
function heightCanvasToNormalTex(srcCanvas, { strength = 2.6, repeat = [1, 1], aniso = 8 } = {}) {
  const w = srcCanvas.width, h = srcCanvas.height;
  const sData = srcCanvas.getContext("2d").getImageData(0, 0, w, h).data;
  const outC = document.createElement("canvas");
  outC.width = w; outC.height = h;
  const oCtx = outC.getContext("2d");
  const oImg = oCtx.createImageData(w, h);
  const oData = oImg.data;
  const H = (x, y) => sData[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = H(x - 1, y - 1), tc = H(x, y - 1), tr = H(x + 1, y - 1);
      const ml = H(x - 1, y),                       mr = H(x + 1, y);
      const bl = H(x - 1, y + 1), bc = H(x, y + 1), br = H(x + 1, y + 1);
      const dx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const idx = (y * w + x) * 4;
      oData[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      oData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      oData[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      oData[idx + 3] = 255;
    }
  }
  oCtx.putImageData(oImg, 0, 0);
  const tex = new THREE.CanvasTexture(outC);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = aniso;
  return tex;
}

function addGrain(g, w, h, amount = 18, step = 1) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  let seed = 1337;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const v = (rnd() - 0.5) * amount;
      for (let sy = 0; sy < step && y + sy < h; sy++) {
        for (let sx = 0; sx < step && x + sx < w; sx++) {
          const idx = ((y + sy) * w + (x + sx)) * 4;
          d[idx]     = Math.max(0, Math.min(255, d[idx] + v));
          d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + v));
          d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + v));
        }
      }
    }
  }
  g.putImageData(img, 0, 0);
}

/** 부드러운 원형 방사광 글로우 텍스처 (벽 조명 · 천장 다운라이트 후광용) */
function makeGlowSpriteTex() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,0.95)");
  grd.addColorStop(0.22, "rgba(255,255,255,0.42)");
  grd.addColorStop(0.58, "rgba(255,255,255,0.10)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 영화관 실내 반사용 경량 프로시저럴 환경맵 (PMREM) */
function buildCinemaEnvMap(renderer) {
  if (!THREE.PMREMGenerator) return null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0c0b0e);
  const scrPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 10),
    new THREE.MeshBasicMaterial({ color: 0x7a92b8, side: THREE.DoubleSide }),
  );
  scrPlane.position.set(0, 3, -12);
  envScene.add(scrPlane);
  for (const sx of [-1, 1]) {
    for (const z of [-6, 0, 6]) {
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(1.2, 4.5),
        new THREE.MeshBasicMaterial({ color: 0xd9ab72, side: THREE.DoubleSide }),
      );
      strip.position.set(sx * 10, 2, z);
      strip.rotation.y = sx * Math.PI / 2;
      envScene.add(strip);
    }
  }
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt;
}

function loadPbrTex(url, { repeat = [1, 1], color = true, aniso = 8 } = {}) {
  const loader = new THREE.TextureLoader();
  const tex = loader.load(url);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = aniso;
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildChanelTextures(aniso) {
  const list = [];
  const reg = (t) => { list.push(t); return t; };
  const B = "/watchroom/textures/chanel/";

  const carpetMap    = reg(loadPbrTex(B + "crimson_carpet_albedo.jpg",  { repeat: [14, 18], color: true,  aniso }));
  const carpetNormal = reg(loadPbrTex(B + "crimson_carpet_normal.jpg",  { repeat: [14, 18], color: false, aniso }));
  const carpetRough  = reg(loadPbrTex(B + "crimson_carpet_rough.jpg",   { repeat: [14, 18], color: false, aniso }));

  const wallMap      = reg(loadPbrTex(B + "vault_concrete_albedo.jpg",  { repeat: [8, 3],   color: true,  aniso }));
  const wallNormal   = reg(loadPbrTex(B + "vault_concrete_normal.jpg",  { repeat: [8, 3],   color: false, aniso }));
  const wallRough    = reg(loadPbrTex(B + "vault_concrete_rough.jpg",   { repeat: [8, 3],   color: false, aniso }));

  // 실제 샤넬 마틀라쎄 퀄팅 가죽 (좌석: 딥 옥스블러드 버건디 퀄팅 가죽)
  const seatMap      = reg(loadPbrTex(B + "quilted_oxblood_albedo.jpg", { repeat: [1.3, 1.3], color: true,  aniso }));
  const seatNormal   = reg(loadPbrTex(B + "quilted_leather_normal.jpg", { repeat: [1.3, 1.3], color: false, aniso }));
  const seatRough    = reg(loadPbrTex(B + "quilted_leather_rough.jpg",  { repeat: [1.3, 1.3], color: false, aniso }));

  const ceilMap      = reg(loadPbrTex(B + "vault_concrete_albedo.jpg",  { repeat: [6, 8],   color: true,  aniso }));
  const ceilNormal   = reg(loadPbrTex(B + "vault_concrete_normal.jpg",  { repeat: [6, 8],   color: false, aniso }));

  // 무대도 사진과 동일한 크림슨 레드 플러시 카펫 마감
  const stageMap     = reg(loadPbrTex(B + "crimson_carpet_albedo.jpg",  { repeat: [10, 2],  color: true,  aniso }));
  const stageNormal  = reg(loadPbrTex(B + "crimson_carpet_normal.jpg",  { repeat: [10, 2],  color: false, aniso }));
  const stageRough   = reg(loadPbrTex(B + "crimson_carpet_rough.jpg",   { repeat: [10, 2],  color: false, aniso }));

  const curtainMap    = reg(loadPbrTex(B + "crimson_canopy_albedo.jpg", { repeat: [2, 2],   color: true,  aniso }));
  const curtainNormal = reg(loadPbrTex(B + "crimson_canopy_normal.jpg", { repeat: [2, 2],   color: false, aniso }));
  const curtainRough  = reg(loadPbrTex(B + "crimson_carpet_rough.jpg",  { repeat: [2, 2],   color: false, aniso }));

  return {
    carpetMap, carpetNormal, carpetRough,
    wallMap, wallNormal, wallRough,
    seatMap, seatNormal, seatRough,
    curtainMap, curtainNormal, curtainRough,
    ceilMap, ceilNormal,
    stageMap, stageNormal, stageRough,
    dispose() { list.forEach((t) => t.dispose()); },
  };
}

function buildThemeTextures(pal, aniso) {
  if (pal && pal.chanel) return buildChanelTextures(aniso);
  const list = [];
  const reg = (t) => { list.push(t); return t; };
  const S = 512;

  // ── 1. 실사풍 직조 시네마 카펫 (512px Albedo + Normal + Roughness) ──
  const carpetHCanvas = document.createElement("canvas");
  carpetHCanvas.width = carpetHCanvas.height = S;
  const carpetMap = reg(makeCanvasTex(S, (g) => {
    g.fillStyle = hexCss(pal.carpet);
    g.fillRect(0, 0, S, S);
    const hg = carpetHCanvas.getContext("2d");
    hg.fillStyle = "#767676";
    hg.fillRect(0, 0, S, S);

    let sd = 9182;
    const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
    for (let y = 0; y < S; y += 2) {
      for (let x = 0; x < S; x += 2) {
        const n = rnd();
        if (n > 0.65) {
          g.fillStyle = "rgba(255,255,255,0.045)";
          g.fillRect(x, y, 2, 1);
          hg.fillStyle = "#9e9e9e";
          hg.fillRect(x, y, 2, 2);
        } else if (n < 0.35) {
          g.fillStyle = "rgba(0,0,0,0.10)";
          g.fillRect(x, y, 2, 2);
          hg.fillStyle = "#525252";
          hg.fillRect(x, y, 2, 2);
        }
      }
    }

    const step = 128;
    for (let y = -step; y <= S + step; y += step) {
      for (let x = -step; x <= S + step; x += step) {
        g.strokeStyle = mixHex(pal.carpet, pal.carpetAcc, 0.58);
        g.lineWidth = 3.2;
        g.beginPath();
        g.moveTo(x, y - step * 0.48); g.lineTo(x + step * 0.48, y);
        g.lineTo(x, y + step * 0.48); g.lineTo(x - step * 0.48, y);
        g.closePath(); g.stroke();

        hg.strokeStyle = "#b4b4b4";
        hg.lineWidth = 3.6;
        hg.stroke();

        g.strokeStyle = mixHex(pal.carpet, pal.accent, 0.14);
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(x, y - step * 0.28); g.lineTo(x + step * 0.28, y);
        g.lineTo(x, y + step * 0.28); g.lineTo(x - step * 0.28, y);
        g.closePath(); g.stroke();

        g.fillStyle = mixHex(pal.carpetAcc, pal.accent, 0.20);
        g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill();
      }
    }
    const vig = g.createRadialGradient(S * 0.5, S * 0.5, 20, S * 0.5, S * 0.5, S * 0.72);
    vig.addColorStop(0, "rgba(255,255,255,0.03)");
    vig.addColorStop(1, "rgba(0,0,0,0.07)");
    g.fillStyle = vig;
    g.fillRect(0, 0, S, S);
    addGrain(g, S, S, 18, 1);
  }, { repeat: [16, 20], color: true, aniso }));

  const carpetNormal = reg(heightCanvasToNormalTex(carpetHCanvas, { strength: 2.4, repeat: [16, 20], aniso }));
  const carpetRough = reg(makeCanvasTex(256, (g, R) => {
    g.fillStyle = "#e6e6e6";
    g.fillRect(0, 0, R, R);
    addGrain(g, R, R, 28, 2);
  }, { repeat: [16, 20], color: false, aniso }));

  // ── 2. 실사풍 건축 흡음 벽체 (512px Albedo + Normal + Roughness) ──
  const wallHCanvas = document.createElement("canvas");
  wallHCanvas.width = wallHCanvas.height = S;
  const wallMap = reg(makeCanvasTex(S, (g) => {
    const hg = wallHCanvas.getContext("2d");
    g.fillStyle = hexCss(pal.wall);
    g.fillRect(0, 0, S, S);
    hg.fillStyle = "#808080";
    hg.fillRect(0, 0, S, S);

    if (pal.imax) {
      const stripes = 6, sw = S / stripes;
      for (let i = -stripes; i < stripes * 2; i++) {
        const x0 = i * sw;
        const grad = g.createLinearGradient(x0, 0, x0 + sw, 0);
        grad.addColorStop(0, "#0b0c10");
        grad.addColorStop(0.14, "#1c1f26");
        grad.addColorStop(0.55, "#15171d");
        grad.addColorStop(0.92, "#0e1015");
        grad.addColorStop(1, "#07080b");
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(x0, 0); g.lineTo(x0 + sw, 0);
        g.lineTo(x0 + sw - S * 0.25, S); g.lineTo(x0 - S * 0.25, S);
        g.closePath(); g.fill();

        hg.fillStyle = i % 2 === 0 ? "#bcbcbc" : "#868686";
        hg.beginPath();
        hg.moveTo(x0, 0); hg.lineTo(x0 + sw, 0);
        hg.lineTo(x0 + sw - S * 0.25, S); hg.lineTo(x0 - S * 0.25, S);
        hg.closePath(); hg.fill();
        hg.strokeStyle = "#121212"; hg.lineWidth = 5; hg.stroke();
      }
      g.fillStyle = "rgba(0,0,0,0.42)";
      hg.fillStyle = "#363636";
      for (let y = 6; y < S; y += 12) {
        for (let x = 6; x < S; x += 12) {
          g.fillRect(x, y, 2, 2);
          hg.fillRect(x, y, 2, 2);
        }
      }
      g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = 3;
      for (let y = 128; y < S; y += 128) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
      addGrain(g, S, S, 12, 1);
    } else if (pal.wall === 0x453222) {
      g.fillStyle = "#161210";
      g.fillRect(0, 0, S, S);
      hg.fillStyle = "#1c1c1c";
      hg.fillRect(0, 0, S, S);
      const slats = 12, pitch = S / slats, slatW = pitch * 0.72;
      for (let i = 0; i < slats; i++) {
        const x0 = i * pitch + (pitch - slatW) * 0.5;
        const grad = g.createLinearGradient(x0, 0, x0 + slatW, 0);
        grad.addColorStop(0, "#382618");
        grad.addColorStop(0.15, "#6b4b32");
        grad.addColorStop(0.55, "#5a3d27");
        grad.addColorStop(0.88, "#472f1d");
        grad.addColorStop(1, "#2a1b10");
        g.fillStyle = grad;
        g.fillRect(x0, 0, slatW, S);
        g.strokeStyle = "rgba(25,14,6,0.22)";
        g.lineWidth = 1;
        for (let k = 0; k < 5; k++) {
          const gx = x0 + 4 + k * (slatW - 8) / 4;
          g.beginPath(); g.moveTo(gx, 0);
          for (let y = 0; y <= S; y += 32) g.lineTo(gx + Math.sin(y * 0.02 + i * 2.1 + k) * 1.8, y);
          g.stroke();
        }
        hg.fillStyle = "#d8d8d8";
        hg.fillRect(x0 + 2, 0, slatW - 4, S);
      }
      addGrain(g, S, S, 14, 1);
    } else {
      const slats = 14, w = S / slats;
      for (let i = 0; i < slats; i++) {
        const x0 = i * w;
        const grad = g.createLinearGradient(x0, 0, x0 + w, 0);
        grad.addColorStop(0, mixHex(pal.wall, 0x000000, 0.58));
        grad.addColorStop(0.16, mixHex(pal.wall, 0xffffff, 0.11));
        grad.addColorStop(0.48, hexCss(pal.wall));
        grad.addColorStop(0.84, mixHex(pal.wall, pal.wallAlt, 0.55));
        grad.addColorStop(1, mixHex(pal.wall, 0x000000, 0.62));
        g.fillStyle = grad;
        g.fillRect(x0, 0, w, S);

        const hGrad = hg.createLinearGradient(x0, 0, x0 + w, 0);
        hGrad.addColorStop(0, "#141414");
        hGrad.addColorStop(0.18, "#d2d2d2");
        hGrad.addColorStop(0.5, "#e6e6e6");
        hGrad.addColorStop(0.82, "#c0c0c0");
        hGrad.addColorStop(1, "#141414");
        hg.fillStyle = hGrad;
        hg.fillRect(x0, 0, w, S);
      }
      g.fillStyle = "rgba(255,255,255,0.025)";
      for (let y = 0; y < S; y += 3) g.fillRect(0, y, S, 1);
      g.fillStyle = "rgba(0,0,0,0.06)";
      for (let x = 0; x < S; x += 3) g.fillRect(x, 0, 1, S);
      g.fillStyle = "rgba(0,0,0,0.44)";
      g.fillRect(0, S * 0.5 - 2, S, 4);
      hg.fillStyle = "#181818";
      hg.fillRect(0, S * 0.5 - 2, S, 4);
      addGrain(g, S, S, 14, 1);
    }
  }, { repeat: [12, 3.5], color: true, aniso }));

  const wallNormal = reg(heightCanvasToNormalTex(wallHCanvas, { strength: 3.0, repeat: [12, 3.5], aniso }));
  const wallRough = reg(makeCanvasTex(256, (g, R) => {
    g.fillStyle = pal.imax ? "#f0f0f0" : (pal.wall === 0x453222 ? "#a8a8a8" : "#d8d8d8");
    g.fillRect(0, 0, R, R);
    addGrain(g, R, R, 22, 2);
  }, { repeat: [12, 3.5], color: false, aniso }));

  // ── 3. 실사풍 플러시 벨벳/가죽 시네마 좌석 (512px Albedo + Normal + Roughness) ──
  const seatHCanvas = document.createElement("canvas");
  seatHCanvas.width = seatHCanvas.height = S;
  const seatMap = reg(makeCanvasTex(S, (g) => {
    const hg = seatHCanvas.getContext("2d");
    const grad = g.createRadialGradient(S * 0.5, S * 0.42, S * 0.06, S * 0.5, S * 0.5, S * 0.72);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.55, "#e6e6e6");
    grad.addColorStop(0.86, "#c2c2c2");
    grad.addColorStop(1, "#9a9a9a");
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);

    const hGrad = hg.createRadialGradient(S * 0.5, S * 0.46, S * 0.05, S * 0.5, S * 0.5, S * 0.7);
    hGrad.addColorStop(0, "#e8e8e8");
    hGrad.addColorStop(0.8, "#b0b0b0");
    hGrad.addColorStop(1, "#555555");
    hg.fillStyle = hGrad;
    hg.fillRect(0, 0, S, S);

    for (const frac of [0.24, 0.50, 0.76]) {
      const sx = S * frac;
      const sg = g.createLinearGradient(sx - 10, 0, sx + 10, 0);
      sg.addColorStop(0, "rgba(0,0,0,0)");
      sg.addColorStop(0.5, "rgba(0,0,0,0.28)");
      sg.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = sg;
      g.fillRect(sx - 10, 26, 20, S - 52);

      g.strokeStyle = "rgba(255,255,255,0.22)";
      g.lineWidth = 1.5;
      g.setLineDash([5, 5]);
      g.beginPath(); g.moveTo(sx + 3, 28); g.lineTo(sx + 3, S - 28); g.stroke();
      g.setLineDash([]);

      hg.strokeStyle = "#202020";
      hg.lineWidth = 7;
      hg.beginPath(); hg.moveTo(sx, 24); hg.lineTo(sx, S - 24); hg.stroke();
    }
    g.fillStyle = "rgba(0,0,0,0.22)";
    g.fillRect(24, S * 0.22, S - 48, 4);
    hg.fillStyle = "#282828";
    hg.fillRect(24, S * 0.22 - 2, S - 48, 8);

    g.strokeStyle = "rgba(0,0,0,0.34)";
    g.lineWidth = 12;
    g.strokeRect(6, 6, S - 12, S - 12);

    g.fillStyle = "rgba(255,255,255,0.03)";
    for (let y = 0; y < S; y += 2) g.fillRect(0, y, S, 1);
    addGrain(g, S, S, 20, 1);
    addGrain(hg, S, S, 24, 2);
  }, { repeat: [1, 1], color: true, aniso }));

  const seatNormal = reg(heightCanvasToNormalTex(seatHCanvas, { strength: 2.5, repeat: [1, 1], aniso }));
  const seatRough = reg(makeCanvasTex(256, (g, R) => {
    const gr = g.createRadialGradient(R * 0.5, R * 0.45, 10, R * 0.5, R * 0.5, R * 0.65);
    gr.addColorStop(0, "#c8c8c8");
    gr.addColorStop(1, "#ebebeb");
    g.fillStyle = gr;
    g.fillRect(0, 0, R, R);
    addGrain(g, R, R, 24, 2);
  }, { repeat: [1, 1], color: false, aniso }));

  // ── 4. 실사풍 중후한 플리트 벨벳 무대 커튼 (512px Albedo + Normal + Roughness) ──
  const curtHCanvas = document.createElement("canvas");
  curtHCanvas.width = curtHCanvas.height = S;
  const curtainMap = reg(makeCanvasTex(S, (g) => {
    const hg = curtHCanvas.getContext("2d");
    const img = g.createImageData(S, S);
    const himg = hg.createImageData(S, S);
    const cr = (pal.curtain >> 16) & 255, cg = (pal.curtain >> 8) & 255, cb = pal.curtain & 255;
    for (let x = 0; x < S; x++) {
      const u = (x / S) * Math.PI * 2;
      const fold = 0.5 + 0.36 * Math.sin(u * 5.0) + 0.14 * Math.sin(u * 10.0 + 0.7);
      const sheen = Math.pow(Math.max(0, fold), 2.4) * 0.34;
      const ao = 0.28 + 0.72 * fold;
      const hv = Math.round(fold * 255);
      for (let y = 0; y < S; y++) {
        const sway = 0.96 + 0.04 * Math.sin((y / S) * Math.PI * 2 + x * 0.03);
        const idx = (y * S + x) * 4;
        img.data[idx]     = Math.min(255, Math.round((cr * ao + 255 * sheen) * sway));
        img.data[idx + 1] = Math.min(255, Math.round((cg * ao + 240 * sheen) * sway));
        img.data[idx + 2] = Math.min(255, Math.round((cb * ao + 235 * sheen) * sway));
        img.data[idx + 3] = 255;
        himg.data[idx] = himg.data[idx + 1] = himg.data[idx + 2] = hv;
        himg.data[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    hg.putImageData(himg, 0, 0);
    addGrain(g, S, S, 16, 1);
  }, { repeat: [2, 2.5], color: true, aniso }));

  const curtainNormal = reg(heightCanvasToNormalTex(curtHCanvas, { strength: 3.4, repeat: [2, 2.5], aniso }));
  const curtainRough = reg(makeCanvasTex(256, (g, R) => {
    g.fillStyle = "#d4d4d4";
    g.fillRect(0, 0, R, R);
    addGrain(g, R, R, 20, 2);
  }, { repeat: [2, 2.5], color: false, aniso }));

  // ── 5. 실사풍 흡음 천장 코퍼 타일 (512px Albedo + Normal) ──
  const ceilHCanvas = document.createElement("canvas");
  ceilHCanvas.width = ceilHCanvas.height = S;
  const ceilMap = reg(makeCanvasTex(S, (g) => {
    const hg = ceilHCanvas.getContext("2d");
    g.fillStyle = hexCss(pal.ceiling);
    g.fillRect(0, 0, S, S);
    hg.fillStyle = "#909090";
    hg.fillRect(0, 0, S, S);

    const tile = S / 2;
    for (let ty = 0; ty < 2; ty++) {
      for (let tx = 0; tx < 2; tx++) {
        const x0 = tx * tile, y0 = ty * tile;
        g.strokeStyle = mixHex(pal.ceiling, 0xffffff, 0.11);
        g.lineWidth = 4;
        g.strokeRect(x0 + 3, y0 + 3, tile - 6, tile - 6);
        g.strokeStyle = "rgba(0,0,0,0.62)";
        g.lineWidth = 10;
        g.strokeRect(x0 + 14, y0 + 14, tile - 28, tile - 28);

        hg.strokeStyle = "#e0e0e0";
        hg.lineWidth = 6;
        hg.strokeRect(x0 + 4, y0 + 4, tile - 8, tile - 8);
        hg.strokeStyle = "#353535";
        hg.lineWidth = 10;
        hg.strokeRect(x0 + 16, y0 + 16, tile - 32, tile - 32);
      }
    }
    g.fillStyle = "rgba(0,0,0,0.28)";
    let sd = 331;
    const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
    for (let i = 0; i < 900; i++) {
      g.fillRect(rnd() * S, rnd() * S, 2, 2);
    }
    addGrain(g, S, S, 10, 2);
  }, { repeat: [10, 14], color: true, aniso }));

  const ceilNormal = reg(heightCanvasToNormalTex(ceilHCanvas, { strength: 2.2, repeat: [10, 14], aniso }));

  // ── 6. 실사풍 원목 무대 마루 (512px Albedo + Normal + Roughness) ──
  const stageHCanvas = document.createElement("canvas");
  stageHCanvas.width = stageHCanvas.height = S;
  const stageMap = reg(makeCanvasTex(S, (g) => {
    const hg = stageHCanvas.getContext("2d");
    const planks = 8, ph = S / planks;
    let sd = 7711;
    const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };

    for (let i = 0; i < planks; i++) {
      const y0 = i * ph;
      const tone = 0.88 + rnd() * 0.24;
      const sr = Math.min(255, Math.round(((pal.stage >> 16) & 255) * tone));
      const sg = Math.min(255, Math.round(((pal.stage >> 8) & 255) * tone));
      const sb = Math.min(255, Math.round((pal.stage & 255) * tone));
      g.fillStyle = `rgb(${sr},${sg},${sb})`;
      g.fillRect(0, y0, S, ph);
      hg.fillStyle = "#b4b4b4";
      hg.fillRect(0, y0, S, ph);

      for (let k = 0; k < 18; k++) {
        g.strokeStyle = k % 2 ? "rgba(0,0,0,0.18)" : "rgba(255,230,200,0.06)";
        g.lineWidth = 1.2;
        g.beginPath();
        const by = y0 + (k + 0.5) * (ph / 18);
        g.moveTo(0, by);
        for (let x = 0; x <= S; x += 24) {
          g.lineTo(x, by + Math.sin(x * 0.02 + i * 2.3 + k * 0.6) * 2.4);
        }
        g.stroke();
      }
      g.fillStyle = "rgba(0,0,0,0.58)";
      g.fillRect(0, y0 + ph - 2.5, S, 2.5);
      g.fillStyle = "rgba(255,255,255,0.06)";
      g.fillRect(0, y0 + 1, S, 1.5);
      hg.fillStyle = "#181818";
      hg.fillRect(0, y0 + ph - 3, S, 3);
    }
    addGrain(g, S, S, 12, 1);
  }, { repeat: [9, 2], color: true, aniso }));

  const stageNormal = reg(heightCanvasToNormalTex(stageHCanvas, { strength: 2.2, repeat: [9, 2], aniso }));
  const stageRough = reg(makeCanvasTex(256, (g, R) => {
    g.fillStyle = "#7a7a7a";
    g.fillRect(0, 0, R, R);
    const planks = 8, ph = R / planks;
    for (let i = 0; i < planks; i++) {
      g.fillStyle = i % 2 ? "#707070" : "#868686";
      g.fillRect(0, i * ph, R, ph - 2);
      g.fillStyle = "#dcdcdc";
      g.fillRect(0, (i + 1) * ph - 2, R, 2);
    }
    addGrain(g, R, R, 16, 2);
  }, { repeat: [9, 2], color: false, aniso }));

  return {
    carpetMap, carpetNormal, carpetRough,
    wallMap, wallNormal, wallRough,
    seatMap, seatNormal, seatRough,
    curtainMap, curtainNormal, curtainRough,
    ceilMap, ceilNormal,
    stageMap, stageNormal, stageRough,
    dispose() { list.forEach((t) => t.dispose()); },
  };
}

function makeSignPlane(title, sub, { w = 4.6, h = 1.0, bg = "#0c0d10", fg = "#f4f4f4", accent = "#8fbfff" } = {}) {
  const c = document.createElement("canvas");
  c.width = 768; c.height = Math.round(768 * (h / w));
  const g = c.getContext("2d");
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = accent;
  g.lineWidth = 6;
  g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "700 54px 'Noto Sans KR', sans-serif";
  g.fillText(title, c.width / 2, sub ? c.height * 0.42 : c.height * 0.52);
  if (sub) {
    g.fillStyle = accent;
    g.font = "500 30px 'Noto Sans KR', sans-serif";
    g.fillText(sub, c.width / 2, c.height * 0.76);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide }),
  );
}

/* ──────────────────────────── 글자 스프라이트 ──────────────────────────── */
function textSprite(text, { font = "600 30px sans-serif", color = "#fff", bg = "rgba(0,0,0,.55)", pad = 14, maxW = 420, lines = 1, scale = 0.0052 } = {}) {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  g.font = font;
  const rows = [];
  let cur = "";
  for (const ch of text) {
    if (g.measureText(cur + ch).width > maxW && cur) { rows.push(cur); cur = ch; } else cur += ch;
  }
  if (cur) rows.push(cur);
  const shown = rows.slice(0, lines);
  if (rows.length > lines) shown[lines - 1] = shown[lines - 1].replace(/.$/, "…");
  const lh = parseInt(font.match(/(\d+)px/)[1], 10) * 1.3;
  const w = Math.ceil(Math.max(...shown.map((r) => g.measureText(r).width)) + pad * 2);
  const h = Math.ceil(lh * shown.length + pad * 1.2);
  c.width = w; c.height = h;
  g.font = font;
  g.fillStyle = bg;
  const r = 16;
  g.beginPath();
  g.moveTo(r, 0); g.arcTo(w, 0, w, h, r); g.arcTo(w, h, 0, h, r); g.arcTo(0, h, 0, 0, r); g.arcTo(0, 0, w, 0, r);
  g.fill();
  g.fillStyle = color;
  g.textBaseline = "middle";
  shown.forEach((row, i) => g.fillText(row, pad, pad * 0.6 + lh * (i + 0.5)));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(w * scale, h * scale, 1);
  sp.renderOrder = 20;
  sp.userData.dispose = () => { tex.dispose(); mat.dispose(); };
  return sp;
}

function emojiSprite(emoji) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.font = "96px 'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(emoji, 64, 70);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(0.65, 0.65, 1);
  sp.renderOrder = 21;
  sp.userData.dispose = () => { tex.dispose(); mat.dispose(); };
  return sp;
}

/* ──────────────────────────── 아바타 ──────────────────────────── */
const matCache = new Map();
const lambert = (hex) => {
  if (!matCache.has(hex)) matCache.set(hex, new THREE.MeshLambertMaterial({ color: hex }));
  return matCache.get(hex);
};

class Avatar {
  constructor(theater, info) {
    this.th = theater;
    this.uid = info.uid;
    this.name = info.name || "";
    const h = hash(info.uid);
    const shirt = AVATAR_COLORS[(info.color ?? h) % AVATAR_COLORS.length];
    const skin = SKINS[h % SKINS.length], hair = HAIRS[(h >> 3) % HAIRS.length];

    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 4, 10), lambert(shirt));
    torso.position.y = 1.18;
    this.body.add(torso);

    this.head = new THREE.Group();
    this.head.position.y = 1.62;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), lambert(skin));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), lambert(hair));
    cap.rotation.x = -0.25; cap.position.set(0, 0.015, 0.012);
    this.head.add(skull, cap);
    this.body.add(this.head);

    const eyeM = lambert("#161616");
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), eyeM);
      eye.position.set(s * 0.055, 0.02, -0.145);
      this.head.add(eye);
    }

    const pants = lambert("#222530");
    this.legs = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(s * 0.1, 0.82, 0);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.28, 4, 8), pants);
      thigh.position.y = -0.2;
      const shin = new THREE.Group(); shin.position.y = -0.4;
      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.28, 4, 8), pants);
      calf.position.y = -0.2;
      shin.add(calf); hip.add(thigh, shin);
      this.body.add(hip);
      this.legs.push({ thigh: hip, shin });
    }
    this.arms = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 0.27, 1.38, 0);
      const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.36, 4, 8), lambert(shirt));
      a.position.y = -0.22;
      sh.add(a); this.body.add(sh);
      this.arms.push(sh);
    }

    // 말하기 표시 링 (카페 라운지 보이스 대화 시 초록 링 발광)
    const ringGeo = new THREE.RingGeometry(0.32, 0.42, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.speakRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x3ddc84, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    this.speakRing.position.y = 0.04;
    this.speakRing.visible = false;
    this.root.add(this.speakRing);
    this.speaking = false;

    this.tag = textSprite(this.name, { font: "600 30px sans-serif", maxW: 360 });
    this.tag.position.y = 2.08;
    this.root.add(this.tag);
    this.bubble = null; this.bubbleT = 0;
    this.floaters = [];

    this.pos = new THREE.Vector3(info.x ?? 0, groundY(info.z ?? 26.6), info.z ?? 26.6);
    this.target = { x: info.x ?? 0, z: info.z ?? 26.6, ry: info.ry ?? 0, hp: info.hp ?? 0 };
    this.yaw = info.ry ?? 0;
    this.seat = -1;
    this.moving = false;
    this.movingUntil = 0;
    this.phase = Math.random() * 6;
    this.sitBlend = 0;
    this.jy = 0;
    this.vy = 0;
    if (info.seat >= 0 && info.seat < SEAT_COUNT) this.sit(info.seat, true);
    this._apply(0);
  }

  setSpeaking(on) {
    this.speaking = !!on;
    this.speakRing.visible = this.speaking;
  }

  setTarget(p) {
    this.target.x = p.x ?? this.target.x;
    this.target.z = p.z ?? this.target.z;
    this.target.ry = p.ry ?? this.target.ry;
    this.target.hp = p.hp ?? this.target.hp;
    if (p.mv) this.movingUntil = performance.now() + 450;
  }

  sit(seat, instant) {
    this.seat = seat;
    const s = SEATS[seat];
    if (!s) return;
    this.target.x = s.x; this.target.z = s.z + (s.zone === "lounge" ? 0 : 0.04);
    this.yaw = s.yaw || 0;
    if (instant) { this.pos.set(this.target.x, s.y, this.target.z); this.sitBlend = 1; }
  }

  stand(x, z) {
    this.seat = -1;
    if (x !== undefined) { this.target.x = x; this.target.z = z; }
  }

  jump() {
    if (this.seat >= 0 || this.jy > 0.02) return;
    this.vy = 5.6;
  }

  say(text) {
    if (this.bubble) { this.root.remove(this.bubble); this.bubble.userData.dispose(); }
    this.bubble = textSprite(text, { font: "500 28px sans-serif", maxW: 380, lines: 3, bg: "rgba(255,255,255,.94)", color: "#141414", scale: 0.0048 });
    this.bubble.position.y = 2.38 + this.bubble.scale.y / 2;
    this.root.add(this.bubble);
    this.bubbleT = 6.5;
  }

  react(emoji) {
    const sp = emojiSprite(emoji);
    sp.position.set((Math.random() - 0.5) * 0.4, 2.2, 0);
    this.root.add(sp);
    this.floaters.push({ sp, t: 0 });
  }

  update(dt, camPos) {
    const k = 1 - Math.exp(-11 * dt);
    const seated = this.seat >= 0;
    const s = seated ? SEATS[this.seat] : null;
    const tx = seated && s ? s.x : this.target.x;
    const tz = seated && s ? s.z + (s.zone === "lounge" ? 0 : 0.04) : this.target.z;
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const dist = Math.hypot(dx, dz);
    this.pos.x += dx * k; this.pos.z += dz * k;
    const walking = !seated && (dist > 0.05 || performance.now() < this.movingUntil);
    const targetY = seated && s ? s.y : groundY(this.pos.z);
    this.pos.y += (targetY - this.pos.y) * (1 - Math.exp(-9 * dt));
    if (seated) {
      this.jy = 0; this.vy = 0;
    } else if (this.jy > 0 || this.vy > 0) {
      this.vy -= 16.0 * dt;
      this.jy += this.vy * dt;
      if (this.jy <= 0) { this.jy = 0; this.vy = 0; }
    }

    this.sitBlend += ((seated ? 1 : 0) - this.sitBlend) * (1 - Math.exp(-10 * dt));
    if (seated && s) {
      const baseYaw = s.yaw || 0;
      this.body.rotation.y = lerpAngle(this.body.rotation.y, baseYaw, k);
      const relYaw = ((this.target.ry - baseYaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      this.head.rotation.y = lerpAngle(this.head.rotation.y, clamp(relYaw, -1.2, 1.2), k);
    } else {
      this.yaw = lerpAngle(this.yaw, this.target.ry, k);
      this.body.rotation.y = this.yaw;
      this.head.rotation.y = lerpAngle(this.head.rotation.y, 0, k);
    }
    this.head.rotation.x += (clamp(this.target.hp, -0.9, 0.9) - this.head.rotation.x) * k;
    this.apply(dt, walking);

    if (this.speaking) {
      const pulse = 1 + Math.sin(performance.now() * 0.012) * 0.14;
      this.speakRing.scale.set(pulse, pulse, 1);
      this.speakRing.position.y = 0.05 + 0.38 * this.sitBlend;
    }

    if (camPos) {
      const d = Math.hypot(camPos.x - this.pos.x, camPos.z - this.pos.z);
      this.tag.material.opacity = clamp(1.35 - d / 26, 0, 1);
      this.tag.visible = this.th.tagsOn && this.tag.material.opacity > 0.03;
    }
    if (this.bubble) {
      this.bubbleT -= dt;
      if (this.bubbleT <= 0) { this.root.remove(this.bubble); this.bubble.userData.dispose(); this.bubble = null; }
      else this.bubble.material.opacity = Math.min(1, this.bubbleT * 1.5);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      f.sp.position.y = 2.2 + f.t * 0.9;
      f.sp.material.opacity = clamp(1.6 - f.t * 0.7, 0, 1);
      if (f.t > 2.3) { this.root.remove(f.sp); f.sp.userData.dispose(); this.floaters.splice(i, 1); }
    }
  }

  apply(dt, walking) { this._apply(dt, walking); }

  _apply(dt, walking = false) {
    const sb = this.sitBlend;
    this.root.position.set(this.pos.x, this.pos.y + this.jy - 0.38 * sb, this.pos.z);
    this.phase += dt * 9 * (walking ? 1 : 0);
    const sw = walking && sb < 0.5 ? Math.sin(this.phase) * 0.7 : 0;
    this.legs[0].thigh.rotation.x = sw * (1 - sb) + (Math.PI / 2) * sb;
    this.legs[1].thigh.rotation.x = -sw * (1 - sb) + (Math.PI / 2) * sb;
    this.legs[0].shin.rotation.x = -(Math.PI / 2) * sb + (sw > 0 ? 0 : Math.abs(sw) * 0.5) * (1 - sb);
    this.legs[1].shin.rotation.x = -(Math.PI / 2) * sb + (-sw > 0 ? 0 : Math.abs(sw) * 0.5) * (1 - sb);
    this.arms[0].rotation.x = -sw * 0.6 * (1 - sb) - 0.3 * sb;
    this.arms[1].rotation.x = sw * 0.6 * (1 - sb) - 0.3 * sb;
    this.body.position.y = walking && sb < 0.5 ? Math.abs(Math.sin(this.phase)) * 0.03 : 0;
  }

  dispose() {
    this.root.removeFromParent();
    this.tag.userData.dispose();
    if (this.bubble) this.bubble.userData.dispose();
    this.floaters.forEach((f) => f.sp.userData.dispose());
  }
}

/* ──────────────────────────── 1,200석 극장 + IMAX GT + 카페 라운지 ──────────────────────────── */
export class Theater {
  constructor(o) {
    this.o = o;
    this.themeKey = THEMES[o.theme] ? o.theme : "classic";
    this.pal = THEMES[this.themeKey];
    this.screen = { ...(this.pal.imax ? SCREEN_IMAX : SCREEN_169) };

    this.avatars = new Map();
    this.occupied = new Map();
    this.hoverSeat = -1;
    this.mySeat = -1;
    this.zone = "theater";
    this.handlers = {};
    this.keys = new Set();
    this.joy = { x: 0, y: 0, id: null };
    this.drag = null;
    this.fpsLook = false;
    this.lastSent = { x: 1e9, z: 1e9, yaw: 1e9, pitch: 1e9, at: 0, mv: false };
    this.running = false;
    this.focusAnim = null;
    this.disp = new THREE.Vector3();
    this.beamOn = false;
    this.dim = 0;
    this.dimTarget = 0;
    this.quality = "high";
    this.tagsOn = store0("wr_tags") !== "0";

    const mobile = matchMedia("(pointer: coarse)").matches;
    const r = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: !mobile, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.15;
    this.renderer = r;
    this.maxAniso = Math.min(8, r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 4);

    this.cssRenderer = new CSS3DRenderer({ element: o.cssHost });
    this.scene = new THREE.Scene();
    this.cssScene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, 1, 0.08, 220);
    this.camera.rotation.order = "YXZ";
    this.baseFov = 68;

    this.me = { x: 0, z: 26.6, yaw: 0, pitch: -0.06, seat: -1, jy: 0, vy: 0 };
    this.baseCamY = groundY(26.6) + EYE_STAND;
    this.cam = new THREE.Vector3(0, this.baseCamY, 26.6);

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    this.envRT = buildCinemaEnvMap(r);
    if (this.envRT) this.scene.environment = this.envRT.texture;
    this.glowSpriteTex = makeGlowSpriteTex();
    this.tex = buildThemeTextures(this.pal, this.maxAniso);
    this._build();
    this._buildCafeLounge();
    this._applyScreenLayout();
    this._bindInput();
    this.setQuality(mobile ? "low" : "high");
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
  }

  on(n, f) { (this.handlers[n] = this.handlers[n] || []).push(f); return this; }
  emit(n, d) { (this.handlers[n] || []).forEach((f) => f(d)); }
  showTags(on) { this.tagsOn = !!on; }

  /* ── 상영관 만들기 ── */
  _build() {
    const { scene, pal, tex } = this;

    this.ambient = new THREE.AmbientLight(0xffffff, 0.58);
    this.hemi = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, 0.62);
    this.dirLight = new THREE.DirectionalLight(0xfff4e4, 0.42);
    this.dirLight.position.set(8, 24, 14);
    scene.add(this.ambient, this.hemi, this.dirLight);
    this.glowMats = [];

    this.glow = new THREE.PointLight(0xd2e0ff, 130, 90, 1.35);
    this.glow.position.set(0, this.screen.y - 0.5, this.screen.z + 6.0);
    scene.add(this.glow);

    this.sconceLights = [];
    for (const sx of [-1, 1]) {
      for (const z of [-14, -2, 10, 22]) {
        const pl = new THREE.PointLight(pal.light, 42, 34, 1.5);
        pl.position.set(sx * (ROOM.xMax - 1.4), groundY(z) + 5.2, z);
        scene.add(pl);
        this.sconceLights.push(pl);
      }
    }

    const floorW = ROOM.xMax - ROOM.xMin;
    const depth = ROOM.zMax - ROOM.zMin;
    const midZ = (ROOM.zMax + ROOM.zMin) / 2;

    this.matCarpet = new THREE.MeshStandardMaterial({
      map: tex.carpetMap, normalMap: tex.carpetNormal, normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: tex.carpetRough, roughness: 0.94, metalness: 0.02, envMapIntensity: 0.32,
    });
    this.matWall = new THREE.MeshStandardMaterial({
      map: tex.wallMap, normalMap: tex.wallNormal, normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: tex.wallRough, roughness: 0.88, metalness: 0.05, envMapIntensity: 0.42,
    });
    this.matCeil = new THREE.MeshStandardMaterial({
      map: tex.ceilMap, normalMap: tex.ceilNormal, normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.94, metalness: 0.04, envMapIntensity: 0.25,
    });
    this.matStage = new THREE.MeshStandardMaterial({
      map: tex.stageMap, normalMap: tex.stageNormal, normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: tex.stageRough, roughness: 0.52, metalness: 0.12, envMapIntensity: 0.78,
    });
    this.matCurtain = new THREE.MeshStandardMaterial({
      map: tex.curtainMap, normalMap: tex.curtainNormal, normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: tex.curtainRough, roughness: 0.86, metalness: 0.04, envMapIntensity: 0.45,
    });
    this.matAccentMetal = new THREE.MeshStandardMaterial({
      color: pal.accent, roughness: 0.28, metalness: 0.78, envMapIntensity: 1.05,
    });

    // 바닥 + 30단 계단식 객석
    const floor = new THREE.Mesh(new THREE.BoxGeometry(floorW, 0.3, depth), this.matCarpet);
    floor.position.set(0, -0.15, midZ);
    scene.add(floor);

    this.stepStripMat = new THREE.MeshBasicMaterial({ color: pal.accent });
    this.glowMats.push({ m: this.stepStripMat, base: new THREE.Color(pal.accent), low: 0.35, kind: "accent" });

    const stepStripGeo = new THREE.BoxGeometry(floorW - 0.8, 0.04, 0.035);
    const stepStrips = new THREE.InstancedMesh(stepStripGeo, this.stepStripMat, SEAT_ROWS - 1);
    const m4 = new THREE.Matrix4();

    for (let r = 1; r < SEAT_ROWS; r++) {
      const z0 = ROW0_Z - ROW_PITCH / 2 + r * ROW_PITCH;
      const zEnd = r === SEAT_ROWS - 1 ? ROOM.zMax : z0 + ROW_PITCH;
      const stepH = r * TIER;
      const step = new THREE.Mesh(new THREE.BoxGeometry(floorW, stepH, zEnd - z0), this.matCarpet);
      step.position.set(0, stepH / 2, (z0 + zEnd) / 2);
      scene.add(step);

      m4.makeTranslation(0, stepH - 0.04, z0 + 0.018);
      stepStrips.setMatrixAt(r - 1, m4);
    }
    scene.add(stepStrips);

    // 통로 유도등
    const guideGeo = new THREE.BoxGeometry(0.14, 0.025, 0.14);
    const guides = new THREE.InstancedMesh(guideGeo, this.stepStripMat, SEAT_ROWS * 4);
    let gi = 0;
    for (let r = 0; r < SEAT_ROWS; r++) {
      const z = ROW0_Z + r * ROW_PITCH - 0.45;
      const y = r * TIER + 0.014;
      for (const gx of [-9.12, -7.88, 7.88, 9.12]) {
        m4.makeTranslation(gx, y, z);
        guides.setMatrixAt(gi++, m4);
      }
    }
    scene.add(guides);

    // 옆벽 · 앞벽 · 천장
    const slab = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); scene.add(b); return b; };
    slab(0.5, ROOM.h, depth, ROOM.xMin - 0.25, ROOM.h / 2, midZ, this.matWall);
    slab(0.5, ROOM.h, depth, ROOM.xMax + 0.25, ROOM.h / 2, midZ, this.matWall);
    slab(floorW + 1.0, ROOM.h, 0.5, 0, ROOM.h / 2, ROOM.zMin - 0.25, this.matWall);
    slab(floorW + 1.0, 0.5, depth + 1.0, 0, ROOM.h + 0.25, midZ, this.matCeil);

    // 뒷벽(z = ROOM.zMax): x = ±8.5 에 실제 걸어 나갈 수 있는 오픈 출입구 2개 구성!
    const doorTopY = LOUNGE_FLOOR_Y + DOOR_H;
    const upperH = ROOM.h - doorTopY;
    // 출입구 아래 기단벽 (바닥판 두께 0.35m 아래까지만 올려 Z-fighting 원천 차단)
    const underH = LOUNGE_FLOOR_Y - 0.35;
    slab(floorW + 1.0, underH, 0.5, 0, underH / 2, ROOM.zMax + 0.25, this.matWall);
    // 출입구 위쪽 상단 벽
    slab(floorW + 1.0, upperH, 0.5, 0, doorTopY + upperH / 2, ROOM.zMax + 0.25, this.matWall);
    // 출입구 사이 3개 기둥 벽
    const leftW = (-8.5 - DOOR_HALF_W) - ROOM.xMin;
    slab(leftW, DOOR_H, 0.5, ROOM.xMin + leftW / 2, LOUNGE_FLOOR_Y + DOOR_H / 2, ROOM.zMax + 0.25, this.matWall);
    const midW = (8.5 - DOOR_HALF_W) - (-8.5 + DOOR_HALF_W);
    slab(midW, DOOR_H, 0.5, 0, LOUNGE_FLOOR_Y + DOOR_H / 2, ROOM.zMax + 0.25, this.matWall);
    const rightW = ROOM.xMax - (8.5 + DOOR_HALF_W);
    slab(rightW, DOOR_H, 0.5, ROOM.xMax - rightW / 2, LOUNGE_FLOOR_Y + DOOR_H / 2, ROOM.zMax + 0.25, this.matWall);

    // 출입구 프레임 + 100% 불투명 방음 원목 양개문 (Z-fighting 방지 비겹침 설계 + 황동 손잡이)
    this.cafeDoors = [];
    const doorFrameDark = new THREE.MeshStandardMaterial({ color: 0x161413, roughness: 0.52, metalness: 0.45 });
    const doorWalnutMat = new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.62, metalness: 0.08 });
    const doorMoldMat = new THREE.MeshStandardMaterial({ color: 0x1d110b, roughness: 0.58, metalness: 0.12 });
    const doorBrassMat = new THREE.MeshStandardMaterial({ color: 0xb89254, roughness: 0.32, metalness: 0.72 });
    const sillMat = new THREE.MeshStandardMaterial({ color: 0x1e1a17, roughness: 0.48, metalness: 0.35 });

    // 문턱: 상영관 끝(z=28.80)과 라운지 바닥(z=29.30) 사이(z=28.80..29.30)를 깔끔하게 잇는 단차 없는 브론즈 스톤 문턱
    slab(floorW, 0.35, 0.50, 0, LOUNGE_FLOOR_Y - 0.175, ROOM.zMax + 0.25, this.matCarpet);
    for (const dx of DOOR_XS) {
      slab(DOOR_HALF_W * 2 - 0.16, 0.016, 0.48, dx, LOUNGE_FLOOR_Y + 0.008, ROOM.zMax + 0.25, sillMat);
    }

    const makeDoorLeaf = (side) => {
      // side = -1 (왼쪽 경첩 → +x), +1 (오른쪽 경첩 → -x)
      const leafW = DOOR_HALF_W - 0.09;
      const leafH = DOOR_H - 0.08;
      const pivot = new THREE.Group();
      const dir = -side;
      const cx = dir * (leafW / 2);

      // 단일 100% 불투명 중후한 원목 방음 문짝 본체 (두께 0.09m, 면 겹침 없음)
      const core = new THREE.Mesh(new THREE.BoxGeometry(leafW, leafH, 0.09), doorWalnutMat);
      core.position.set(cx, leafH / 2 + 0.02, 0);
      pivot.add(core);

      // 양면 입체 클래식 몰딩 패널 (본체 표면 ±0.045 바깥쪽으로 0.014m 돌출 → Z-fighting 제로)
      const insetW = leafW - 0.34;
      for (const fz of [-0.052, 0.052]) {
        const lowerPanel = new THREE.Mesh(new THREE.BoxGeometry(insetW, 1.15, 0.014), doorMoldMat);
        lowerPanel.position.set(cx, 0.78, fz);
        const upperPanel = new THREE.Mesh(new THREE.BoxGeometry(insetW, 1.72, 0.014), doorMoldMat);
        upperPanel.position.set(cx, 2.48, fz);
        pivot.add(lowerPanel, upperPanel);
      }

      // 하단 황동 킥플레이트 (본체보다 0.008m 바깥)
      for (const fz of [-0.049, 0.049]) {
        const kickPlate = new THREE.Mesh(new THREE.BoxGeometry(leafW - 0.06, 0.24, 0.008), doorBrassMat);
        kickPlate.position.set(cx, 0.16, fz);
        pivot.add(kickPlate);
      }

      // 양면 세로 황동 풀 핸들 바
      const hx = dir * (leafW - 0.22);
      for (const hz of [-0.115, 0.115]) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.88, 10), doorBrassMat);
        bar.position.set(hx, 1.28, hz);
        pivot.add(bar);
        for (const hy of [0.96, 1.60]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.07), doorBrassMat);
          post.position.set(hx, hy, hz > 0 ? 0.08 : -0.08);
          pivot.add(post);
        }
      }
      return pivot;
    };

    for (const dx of DOOR_XS) {
      slab(0.18, DOOR_H, 0.66, dx - DOOR_HALF_W, LOUNGE_FLOOR_Y + DOOR_H / 2, ROOM.zMax + 0.25, doorFrameDark);
      slab(0.18, DOOR_H, 0.66, dx + DOOR_HALF_W, LOUNGE_FLOOR_Y + DOOR_H / 2, ROOM.zMax + 0.25, doorFrameDark);
      slab(DOOR_HALF_W * 2 + 0.36, 0.18, 0.66, dx, doorTopY + 0.09, ROOM.zMax + 0.25, doorFrameDark);

      const leftLeaf = makeDoorLeaf(-1);
      leftLeaf.position.set(dx - DOOR_HALF_W + 0.08, LOUNGE_FLOOR_Y, ROOM.zMax + 0.25);
      const rightLeaf = makeDoorLeaf(1);
      rightLeaf.position.set(dx + DOOR_HALF_W - 0.08, LOUNGE_FLOOR_Y, ROOM.zMax + 0.25);
      scene.add(leftLeaf, rightLeaf);
      this.cafeDoors.push({ x: dx, z: ROOM.zMax + 0.25, left: leftLeaf, right: rightLeaf, open: 0 });

      // 상영관 쪽 간판: "LOUNGE"
      const signOut = makeSignPlane("LOUNGE", "", { w: 2.8, h: 0.68, bg: "#12100f", fg: "#e8d5b5", accent: "#a88248" });
      signOut.position.set(dx, doorTopY + 0.66, ROOM.zMax - 0.04);
      signOut.rotation.y = Math.PI;
      scene.add(signOut);

      // 라운지 쪽 간판: "THEATER"
      const signIn = makeSignPlane("THEATER", "", { w: 2.8, h: 0.68, bg: "#12100f", fg: "#e8d5b5", accent: "#a88248" });
      signIn.position.set(dx, doorTopY + 0.66, ROOM.zMax + 0.56);
      scene.add(signIn);
    }

    // 옆벽 대형 흡음 패널
    const panelCount = 34;
    const panelGeo = new THREE.BoxGeometry(0.24, 15.5, 0.95);
    this.wallPanels = new THREE.InstancedMesh(
      panelGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.wallMap, normalMap: tex.wallNormal, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.84, metalness: 0.05, envMapIntensity: 0.42 }),
      2 * panelCount,
    );
    let pi = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < panelCount; i++) {
        const z = ROOM.zMin + 2.2 + i * 1.48;
        const baseY = Math.max(0, groundY(z) * 0.55);
        m4.makeTranslation(sx * (ROOM.xMax - 0.12), baseY + 8.4, z);
        this.wallPanels.setMatrixAt(pi++, m4);
      }
    }
    scene.add(this.wallPanels);
    this._paintWallPanels();

    // 벽 조명 장식
    const sconceCount = 10;
    const sconceGeo = new THREE.BoxGeometry(0.1, 2.2, 0.18);
    this.sconceMat = new THREE.MeshBasicMaterial({ color: pal.sconce });
    this.glowMats.push({ m: this.sconceMat, base: new THREE.Color(pal.sconce), low: 0.08, kind: "sconce" });
    const sconceMesh = new THREE.InstancedMesh(sconceGeo, this.sconceMat, 2 * sconceCount);
    const bracketGeo = new THREE.BoxGeometry(0.16, 2.45, 0.28);
    const bracketMesh = new THREE.InstancedMesh(bracketGeo, this.matAccentMetal, 2 * sconceCount);
    let si = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < sconceCount; i++) {
        const z = ROOM.zMin + 4.5 + i * 4.8;
        const y = groundY(z) + 4.3;
        m4.makeTranslation(sx * (ROOM.xMax - 0.26), y, z);
        sconceMesh.setMatrixAt(si, m4);
        m4.makeTranslation(sx * (ROOM.xMax - 0.18), y, z);
        bracketMesh.setMatrixAt(si, m4);
        si++;
      }
    }
    scene.add(bracketMesh, sconceMesh);
    this.sconceHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: pal.sconce, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.glowMats.push({ m: this.sconceHaloMat, base: new THREE.Color(pal.sconce), low: 0.06, kind: "sconce" });
    for (const sx of [-1, 1]) {
      for (let i = 0; i < sconceCount; i++) {
        const z = ROOM.zMin + 4.5 + i * 4.8;
        const y = groundY(z) + 4.3;
        const halo = new THREE.Sprite(this.sconceHaloMat);
        halo.position.set(sx * (ROOM.xMax - 0.52), y, z);
        halo.scale.set(4.8, 6.2, 1);
        scene.add(halo);
      }
    }
    this._buildSpeakers3D();
    this._buildChanelArchitecture();

    // 스크린 어셈블리 (16:9 ↔ 1.43:1 IMAX GT 실시간 전환 가능하도록 단위 기하 + 스케일 구성)
    this.hole = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0, blending: THREE.NoBlending, side: THREE.DoubleSide }),
    );
    scene.add(this.hole);

    this.vscreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    );
    this.vscreen.visible = false;
    scene.add(this.vscreen);
    this.vtex = null;
    this.vel = null;

    this.screenBack = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    scene.add(this.screenBack);

    const frameMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.frameTop = new THREE.Mesh(unitBox, frameMat);
    this.frameBot = new THREE.Mesh(unitBox, frameMat);
    this.frameLeft = new THREE.Mesh(unitBox, frameMat);
    this.frameRight = new THREE.Mesh(unitBox, frameMat);
    this.trimTop = new THREE.Mesh(unitBox, this.matAccentMetal);
    this.trimBot = new THREE.Mesh(unitBox, this.matAccentMetal);
    this.trimLeft = new THREE.Mesh(unitBox, this.matAccentMetal);
    this.trimRight = new THREE.Mesh(unitBox, this.matAccentMetal);
    scene.add(
      this.frameTop, this.frameBot, this.frameLeft, this.frameRight,
      this.trimTop, this.trimBot, this.trimLeft, this.trimRight,
    );

    // 무대 앞단
    slab(floorW, 0.36, 4.6, 0, 0.18, ROOM.zMin + 2.3, this.matStage);
    slab(floorW, 0.05, 0.08, 0, 0.37, ROOM.zMin + 4.6, this.matAccentMetal);

    // 양옆 대형 벨벳 커튼 (IMAX GT관에서는 자동으로 숨겨 벽-대-벽 초대형 스크린 구현)
    const curtPerSide = 8;
    const curtGeo = new THREE.CylinderGeometry(0.42, 0.42, ROOM.h - 1.2, 12, 1, false, 0, Math.PI);
    this.curtMesh = new THREE.InstancedMesh(curtGeo, this.matCurtain, 2 * curtPerSide);
    const dummy = new THREE.Object3D();
    let ci = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < curtPerSide; i++) {
        const cx = sx * (SCREEN_169.w / 2 + 0.95 + i * 0.52);
        dummy.position.set(cx, (ROOM.h - 1.2) / 2, ROOM.zMin + 0.55);
        dummy.rotation.set(0, Math.PI, 0);
        dummy.updateMatrix();
        this.curtMesh.setMatrixAt(ci++, dummy.matrix);
      }
    }
    scene.add(this.curtMesh);
    this.valanceMesh = slab(floorW - 0.4, 2.5, 0.85, 0, ROOM.h - 1.25, ROOM.zMin + 0.65, this.matCurtain);

    // 천장 다운라이트
    const dots = [];
    for (let x = -16.5; x <= 16.5; x += 4.125) {
      for (let z = -20; z <= 25; z += 4.5) dots.push(x, ROOM.h - 0.06, z);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.Float32BufferAttribute(dots, 3));
    this.dotMat = new THREE.PointsMaterial({ color: pal.sconce, size: 0.24, sizeAttenuation: true });
    this.glowMats.push({ m: this.dotMat, base: new THREE.Color(pal.sconce), low: 0.04, kind: "sconce" });
    scene.add(new THREE.Points(dg, this.dotMat));

    // 영사실 부스 & 유리창 (뒷벽 상단)
    slab(6.4, 2.4, 0.2, 0, ROOM.h - 4.4, ROOM.zMax - 0.08, new THREE.MeshBasicMaterial({ color: 0x09090b }));
    const boothGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.5),
      new THREE.MeshBasicMaterial({ color: 0xaac8ff, transparent: true, opacity: 0.22 }),
    );
    boothGlass.position.set(0, ROOM.h - 4.4, ROOM.zMax - 0.2);
    boothGlass.rotation.y = Math.PI;
    scene.add(boothGlass);

    this._buildSeats();

    // 영사기 빛줄기
    const beamLen = ROOM.zMax - this.screen.z - 0.6;
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(7.6, beamLen, 28, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xc2d6ff, transparent: true, opacity: 0.036,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    beam.rotation.x = -Math.PI / 2;
    beam.scale.set(2.05, 1, 1.25);
    beam.position.set(0, (ROOM.h - 4.4 + this.screen.y) / 2, (ROOM.zMax + this.screen.z) / 2);
    beam.visible = false;
    scene.add(beam);
    this.beam = beam;

    // CSS3D 스크린
    this.cssObj = new CSS3DObject(this.o.screenEl);
    this.cssScene.add(this.cssObj);
  }

  /* ── 어둡고 분위기 있는 재즈바 / 바이닐 라운지 (z = 29.3..54.0, 극장 바닥과 자연 연결 · 흰색 배제) ── */
  _buildCafeLounge() {
    const { scene } = this;
    const fy = LOUNGE_FLOOR_Y;
    const lw = LOUNGE.xMax - LOUNGE.xMin;
    const zStart = ROOM.zMax + 0.50;         // 29.30 — 상영관·문턱과 단 1mm도 겹치지 않아 Z-fighting 완전 제거
    const zEnd = LOUNGE.zMax;                // 54.00
    const ld = zEnd - zStart;
    const midZ = (zStart + zEnd) / 2;
    const ceilY = fy + LOUNGE.h;

    const slab = (w, h, d, x, y, z, m) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      scene.add(b);
      return b;
    };

    // 1. 재즈바 전용 텍스처 (다크 빈티지 벽돌 · 훈제 월넛 원목 · 밤비 내리는 시티뷰 — 흰색 0%)
    const darkBrickTex = makeCanvasTex(512, (g, S) => {
      g.fillStyle = "#17110e";
      g.fillRect(0, 0, S, S);
      const rows = 12, cols = 6;
      const rh = S / rows, cw = S / cols;
      let sd = 4111;
      const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + off;
          const y = r * rh;
          const shade = rnd();
          const rv = Math.round(38 + shade * 24);
          const gv = Math.round(22 + shade * 14);
          const bv = Math.round(18 + shade * 11);
          g.fillStyle = `rgb(${rv},${gv},${bv})`;
          g.fillRect(x + 2, y + 2, cw - 4, rh - 4);
          g.fillStyle = "rgba(0,0,0,0.28)";
          g.fillRect(x + 2, y + rh - 5, cw - 4, 3);
        }
      }
      addGrain(g, S, S, 18, 2);
    }, { repeat: [10, 3], color: true, aniso: this.maxAniso });

    const darkBrickBump = makeCanvasTex(512, (g, S) => {
      g.fillStyle = "#222222";
      g.fillRect(0, 0, S, S);
      const rows = 12, cols = 6;
      const rh = S / rows, cw = S / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols; c++) {
          g.fillStyle = "#b8b8b8";
          g.fillRect(c * cw + off + 3, r * rh + 3, cw - 6, rh - 6);
        }
      }
      addGrain(g, S, S, 24, 2);
    }, { repeat: [10, 3], color: false, aniso: this.maxAniso });

    const smokedWalnutTex = makeCanvasTex(512, (g, S) => {
      g.fillStyle = "#261810";
      g.fillRect(0, 0, S, S);
      const planks = 8, ph = S / planks;
      for (let i = 0; i < planks; i++) {
        const y0 = i * ph;
        const grad = g.createLinearGradient(0, y0, 0, y0 + ph);
        grad.addColorStop(0, i % 2 ? "#2d1c13" : "#24160f");
        grad.addColorStop(0.5, i % 2 ? "#362217" : "#2b1a11");
        grad.addColorStop(1, "#1e120c");
        g.fillStyle = grad;
        g.fillRect(0, y0, S, ph);
        for (let k = 0; k < 12; k++) {
          g.strokeStyle = k % 2 ? "rgba(0,0,0,0.28)" : "rgba(180,126,76,0.08)";
          g.lineWidth = 1.2;
          g.beginPath();
          const by = y0 + (k + 0.5) * (ph / 12);
          g.moveTo(0, by);
          for (let x = 0; x <= S; x += 32) g.lineTo(x, by + Math.sin(x * 0.025 + i * 1.7 + k) * 2.2);
          g.stroke();
        }
        g.fillStyle = "rgba(0,0,0,0.48)";
        g.fillRect(0, y0 + ph - 2, S, 2);
      }
      addGrain(g, S, S, 12, 2);
    }, { repeat: [2, 2], color: true, aniso: this.maxAniso });

    const walnutRibTex = makeCanvasTex(256, (g, S) => {
      const slats = 14, sw = S / slats;
      for (let i = 0; i < slats; i++) {
        const grad = g.createLinearGradient(i * sw, 0, (i + 1) * sw, 0);
        grad.addColorStop(0, "#120a07");
        grad.addColorStop(0.22, "#382317");
        grad.addColorStop(0.55, "#2b1a11");
        grad.addColorStop(0.88, "#1e120b");
        grad.addColorStop(1, "#0e0805");
        g.fillStyle = grad;
        g.fillRect(i * sw, 0, sw, S);
      }
      addGrain(g, S, S, 10, 2);
    }, { repeat: [5, 1], color: true, aniso: this.maxAniso });

    const brickMat = new THREE.MeshStandardMaterial({ map: darkBrickTex, bumpMap: darkBrickBump, bumpScale: 0.06, roughness: 0.9, metalness: 0.04 });
    const walnutMat = new THREE.MeshStandardMaterial({ map: smokedWalnutTex, roughness: 0.52, metalness: 0.08 });
    const walnutDarkMat = new THREE.MeshStandardMaterial({ map: smokedWalnutTex, color: 0xb89e8a, roughness: 0.6, metalness: 0.06 });
    const walnutRibMat = new THREE.MeshStandardMaterial({ map: walnutRibTex, roughness: 0.58, metalness: 0.08 });
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.34, metalness: 0.25 });
    const blackIronMat = new THREE.MeshStandardMaterial({ color: 0x131315, roughness: 0.45, metalness: 0.62 });
    const ceilDarkMat = new THREE.MeshStandardMaterial({ color: 0x0d0b0a, roughness: 0.92, metalness: 0.05 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc29855, roughness: 0.3, metalness: 0.78 });
    const velvetStageMat = new THREE.MeshStandardMaterial({ color: 0x2a1014, roughness: 0.9, metalness: 0.04 });
    const amberGlowMat = new THREE.MeshBasicMaterial({ color: 0xffb866 });
    const warmBulbMat = new THREE.MeshBasicMaterial({ color: 0xffcf88 });

    // 2. 바닥 · 천장 · 벽체
    //    ★ 극장과 동일한 카펫 재질(this.matCarpet)을 사용해 바닥 색/질감이 완벽히 통일되며,
    //      zStart(29.30)부터 시작해 상영관/문턱과 절대 겹치지 않습니다!
    slab(lw, 0.35, ld, 0, fy - 0.175, midZ, this.matCarpet);
    slab(lw + 1.0, 0.4, ld + 1.2, 0, ceilY + 0.2, midZ, ceilDarkMat);

    // 왼쪽 벽(에스프레소·위스키 바 뒤) + 뒤쪽 벽(재즈 코너 뒤): 다크 빈티지 벽돌 + 하단 월넛 웨인스코팅
    slab(0.5, LOUNGE.h, ld + 0.8, LOUNGE.xMin - 0.25, fy + LOUNGE.h / 2, midZ, brickMat);
    slab(lw + 1.0, LOUNGE.h, 0.5, 0, fy + LOUNGE.h / 2, zEnd + 0.25, brickMat);
    slab(0.12, 1.35, ld, LOUNGE.xMin + 0.06, fy + 0.675, midZ, walnutRibMat);
    slab(lw, 1.35, 0.12, 0, fy + 0.675, zEnd - 0.06, walnutRibMat);

    // 노출 천장 다크 월넛 들보 & 블랙 철골 빔
    for (const bz of [33.0, 37.8, 42.6, 47.4, 52.0]) {
      slab(lw, 0.34, 0.28, 0, ceilY - 0.17, bz, walnutDarkMat);
    }
    for (const bx of [-12.5, -5.0, 5.0, 12.5]) {
      slab(0.24, 0.24, ld, bx, ceilY - 0.24, midZ, blackIronMat);
    }

    // 3. 오른쪽 벽: 비 오는 밤 도시 스카이라인 통유리 창문 (어둡고 차분한 재즈바 야경)
    const nightCityTex = makeCanvasTex(1024, (g, W, H) => {
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#05070d");
      sky.addColorStop(0.55, "#0b101d");
      sky.addColorStop(1, "#12151f");
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H);
      let sd = 7741;
      const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
      // 어두운 도시 빌딩 실루엣 + 은은한 호박색 창문 불빛
      for (let i = 0; i < 22; i++) {
        const bx = i * 50 - 10 + rnd() * 12;
        const bw = 34 + rnd() * 32;
        const bh = 110 + rnd() * 230;
        const by = H - bh;
        g.fillStyle = i % 2 ? "#090c14" : "#0d111b";
        g.fillRect(bx, by, bw, bh);
        for (let wy = by + 16; wy < H - 24; wy += 16) {
          for (let wx = bx + 6; wx < bx + bw - 8; wx += 10) {
            if (rnd() > 0.78) {
              g.fillStyle = rnd() > 0.25 ? "rgba(255,186,102,0.55)" : "rgba(145,186,230,0.42)";
              g.fillRect(wx, wy, 5, 7);
            }
          }
        }
      }
      // 먼 거리 따뜻한 야경 보케
      for (let i = 0; i < 36; i++) {
        const cx = rnd() * W, cy = H * (0.62 + rnd() * 0.34), rad = 6 + rnd() * 18;
        const rg = g.createRadialGradient(cx, cy, 1, cx, cy, rad);
        rg.addColorStop(0, rnd() > 0.3 ? "rgba(255,172,82,0.34)" : "rgba(130,175,235,0.22)");
        rg.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = rg;
        g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fill();
      }
      // 은은한 빗줄기 사선
      g.strokeStyle = "rgba(180,200,230,0.06)";
      g.lineWidth = 1;
      for (let i = 0; i < 120; i++) {
        const rx = rnd() * W, ry = rnd() * H;
        g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx - 8, ry + 34); g.stroke();
      }
    }, { w: 1024, h: 512, repeat: [1, 1], color: true, aniso: this.maxAniso });

    // 오른쪽 창문 벽(야경 배경 + 블랙 철제 격자 멀리온)
    const nightView = new THREE.Mesh(
      new THREE.PlaneGeometry(ld - 0.6, LOUNGE.h - 1.6),
      new THREE.MeshBasicMaterial({ map: nightCityTex }),
    );
    nightView.position.set(LOUNGE.xMax - 0.04, fy + LOUNGE.h / 2 + 0.3, midZ);
    nightView.rotation.y = -Math.PI / 2;
    scene.add(nightView);
    slab(0.22, 1.15, ld, LOUNGE.xMax - 0.12, fy + 0.575, midZ, walnutRibMat);
    const mCnt = 10;
    for (let i = 0; i <= mCnt; i++) {
      const mz = zStart + 0.3 + i * ((ld - 0.6) / mCnt);
      slab(0.18, LOUNGE.h, 0.14, LOUNGE.xMax - 0.14, fy + LOUNGE.h / 2, mz, blackIronMat);
    }
    for (const my of [fy + 1.15, fy + 3.8, fy + 6.5, ceilY - 0.2]) {
      slab(0.18, 0.12, ld, LOUNGE.xMax - 0.14, my, midZ, blackIronMat);
    }

    // 4. 다크 월넛 기둥 4개 + 따뜻한 황동 벽등
    const sconceBarGeo = new THREE.BoxGeometry(0.06, 0.55, 0.06);
    for (const pl of CAFE_PILLARS) {
      slab(0.95, LOUNGE.h, 0.95, pl.x, fy + LOUNGE.h / 2, pl.z, walnutDarkMat);
      slab(1.04, 0.18, 1.04, pl.x, fy + 0.09, pl.z, blackIronMat);
      slab(1.02, 0.06, 1.02, pl.x, fy + 1.4, pl.z, brassMat);
      // 기둥 안쪽 따뜻한 벽등
      const sx = pl.x < 0 ? pl.x + 0.51 : pl.x - 0.51;
      const sb = new THREE.Mesh(sconceBarGeo, amberGlowMat);
      sb.position.set(sx, fy + 2.55, pl.z);
      scene.add(sb);
    }

    // 5. 왼쪽 재즈바 & 에스프레소 카운터 (다크 월넛 + 블랙 슬레이트 상판 + 백라이트 위스키/LP 선반)
    slab(1.45, 1.06, 14.4, -14.8, fy + 0.53, 41.2, walnutRibMat);
    slab(1.74, 0.10, 14.7, -14.8, fy + 1.10, 41.2, slateMat);
    // 카운터 하단 따뜻한 간접등 + 황동 발걸이 레일
    slab(0.04, 0.04, 14.0, -14.05, fy + 1.01, 41.2, amberGlowMat);
    const footRail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 14.2, 10), brassMat);
    footRail.rotation.x = Math.PI / 2;
    footRail.position.set(-13.85, fy + 0.22, 41.2);
    scene.add(footRail);

    // 백바 (어두운 선반 + 따뜻한 앰버 백라이트 + 유리병 실루엣 + 에스프레소 머신)
    slab(0.68, 1.05, 13.8, -18.75, fy + 0.525, 41.2, walnutDarkMat);
    slab(0.74, 0.08, 14.0, -18.75, fy + 1.08, 41.2, slateMat);
    for (const sy of [2.15, 3.05, 3.95]) {
      slab(0.42, 0.06, 12.6, -18.85, fy + sy, 41.2, walnutMat);
      slab(0.03, 0.03, 12.2, -19.04, fy + sy + 0.06, 41.2, amberGlowMat);
    }
    // 유리병들 (호박색/루비/에메랄드 톤)
    const bottleGeo = new THREE.CylinderGeometry(0.055, 0.062, 0.36, 10);
    const bottleCols = [0x9e561c, 0x6b221a, 0x1b4d33, 0xc27b2b, 0x452216, 0x82441c];
    for (let row = 0; row < 3; row++) {
      const by = fy + [2.36, 3.26, 4.16][row];
      for (let i = 0; i < 18; i++) {
        const b = new THREE.Mesh(
          bottleGeo,
          new THREE.MeshStandardMaterial({
            color: bottleCols[(i + row * 2) % bottleCols.length],
            roughness: 0.18, metalness: 0.12,
          }),
        );
        b.position.set(-18.82, by, 35.4 + i * 0.68);
        scene.add(b);
      }
    }
    // 다크 에스프레소 머신 & 황동 그라인더
    slab(0.76, 0.68, 1.45, -14.85, fy + 1.49, 37.6, blackIronMat);
    slab(0.18, 0.14, 1.15, -14.48, fy + 1.56, 37.6, brassMat);
    slab(0.28, 0.52, 0.28, -14.85, fy + 1.41, 39.4, brassMat);

    // 바 상단 심플 빈티지 브라스 사인
    const barSign = makeSignPlane("BLUE NOTE LOUNGE", "ESPRESSO · VINYL · COCKTAIL", {
      w: 5.8, h: 1.15, bg: "#120d0a", fg: "#e8cfa2", accent: "#a87d43",
    });
    barSign.position.set(-19.02, fy + 5.25, 41.2);
    barSign.rotation.y = Math.PI / 2;
    scene.add(barSign);

    // 바 위 낮게 내려온 따뜻한 앰버 펜던트 조명 5개
    const pendShadeGeo = new THREE.ConeGeometry(0.24, 0.28, 16, 1, true);
    const pendBulbGeo = new THREE.SphereGeometry(0.075, 10, 8);
    for (let i = 0; i < 5; i++) {
      const pz = 35.6 + i * 2.8;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 4.7, 6), blackIronMat);
      cord.position.set(-14.7, ceilY - 2.35, pz);
      const shade = new THREE.Mesh(pendShadeGeo, brassMat);
      shade.position.set(-14.7, ceilY - 4.7, pz);
      const bulb = new THREE.Mesh(pendBulbGeo, warmBulbMat);
      bulb.position.set(-14.7, ceilY - 4.78, pz);
      scene.add(cord, shade, bulb);
    }

    // 다크 버건디 가죽 바 스툴 5개
    const stoolCushMat = new THREE.MeshStandardMaterial({ color: 0x4a1d1b, roughness: 0.72, metalness: 0.05 });
    const stoolTopGeo = new THREE.CylinderGeometry(0.22, 0.21, 0.08, 16);
    const stoolLegGeo = new THREE.CylinderGeometry(0.032, 0.05, 0.74, 10);
    for (let i = 0; i < 5; i++) {
      const sz = 35.6 + i * 2.8;
      const top = new THREE.Mesh(stoolTopGeo, stoolCushMat);
      top.position.set(-13.25, fy + 0.77, sz);
      const leg = new THREE.Mesh(stoolLegGeo, brassMat);
      leg.position.set(-13.25, fy + 0.37, sz);
      scene.add(top, leg);
    }

    // 6. 뒤쪽 벽: 작은 재즈 스테이지 코너 (업라이트 피아노 · 콘트라베이스 · 턴테이블 · 벨벳 커튼)
    const stageZ = 51.6;
    slab(11.6, 0.24, 4.2, 0, fy + 0.12, stageZ, walnutMat);
    slab(11.64, 0.03, 0.04, 0, fy + 0.24, stageZ - 2.1, amberGlowMat);
    // 뒤쪽 딥 버건디 벨벳 커튼 드레이프
    const jCurtGeo = new THREE.CylinderGeometry(0.32, 0.32, 6.2, 10, 1, false, 0, Math.PI);
    for (let i = 0; i < 18; i++) {
      const c = new THREE.Mesh(jCurtGeo, velvetStageMat);
      c.position.set(-5.4 + i * 0.635, fy + 3.3, zEnd - 0.26);
      c.rotation.y = Math.PI;
      scene.add(c);
    }
    // 다크 유광 업라이트 피아노 (무대 왼쪽)
    const pianoMat = new THREE.MeshStandardMaterial({ color: 0x100f10, roughness: 0.22, metalness: 0.18 });
    slab(2.2, 1.38, 0.68, -2.8, fy + 0.24 + 0.69, 52.3, pianoMat);
    slab(2.16, 0.12, 0.44, -2.8, fy + 0.24 + 0.74, 51.82, pianoMat);
    slab(1.92, 0.04, 0.26, -2.8, fy + 0.24 + 0.81, 51.78, new THREE.MeshStandardMaterial({ color: 0xd8cdb8, roughness: 0.4 }));
    slab(0.85, 0.48, 0.38, -2.8, fy + 0.24 + 0.24, 51.05, stoolCushMat); // 피아노 의자
    // 빈티지 스탠드 마이크 (무대 중앙)
    const micBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.04, 16), blackIronMat);
    micBase.position.set(0.2, fy + 0.26, 51.2);
    const micPole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.55, 8), brassMat);
    micPole.position.set(0.2, fy + 1.03, 51.2);
    const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), brassMat);
    micHead.position.set(0.2, fy + 1.82, 51.2);
    scene.add(micBase, micPole, micHead);
    // 턴테이블 & 바이닐 리스닝 콘솔 (무대 오른쪽)
    slab(2.6, 0.88, 0.82, 3.2, fy + 0.24 + 0.44, 52.2, walnutDarkMat);
    const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 20), slateMat);
    platter.position.set(2.65, fy + 0.24 + 0.90, 52.2);
    const labelDot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.035, 14), new THREE.MeshBasicMaterial({ color: 0xc27b2b }));
    labelDot.position.set(2.65, fy + 0.24 + 0.905, 52.2);
    // 빈티지 진공관 앰프 (은은한 주황빛)
    slab(0.75, 0.24, 0.45, 3.8, fy + 0.24 + 1.0, 52.2, blackIronMat);
    for (let t = 0; t < 4; t++) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.11, 8), amberGlowMat);
      tube.position.set(3.55 + t * 0.16, fy + 0.24 + 1.17, 52.2);
      scene.add(tube);
    }
    scene.add(platter, labelDot);

    // 뒤쪽 양옆 액자 (모노크롬 필름/재즈 아트워크)
    const makeJazzPoster = (title, sub, seed) => {
      const tex = makeCanvasTex(320, (g, W, H) => {
        g.fillStyle = "#161311";
        g.fillRect(0, 0, W, H);
        g.strokeStyle = "#8a6838"; g.lineWidth = 4; g.strokeRect(12, 12, W - 24, H - 24);
        // 바이닐 레코드 그래픽
        g.fillStyle = "#0b0a0a";
        g.beginPath(); g.arc(W / 2, H * 0.42, W * 0.32, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "rgba(255,220,170,0.12)"; g.lineWidth = 2;
        for (let r = 34; r < W * 0.30; r += 10) {
          g.beginPath(); g.arc(W / 2, H * 0.42, r, 0, Math.PI * 2); g.stroke();
        }
        g.fillStyle = seed % 2 ? "#7a2c24" : "#8c6230";
        g.beginPath(); g.arc(W / 2, H * 0.42, W * 0.11, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#e4d2b4";
        g.textAlign = "center";
        g.font = "700 26px 'Noto Sans KR', sans-serif";
        g.fillText(title, W / 2, H * 0.80);
        g.fillStyle = "#9e8868";
        g.font = "500 16px 'Noto Sans KR', sans-serif";
        g.fillText(sub, W / 2, H * 0.88);
      }, { w: 320, h: 480, repeat: [1, 1], color: true, aniso: this.maxAniso });
      return new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.3), new THREE.MeshBasicMaterial({ map: tex }));
    };
    const pL = makeJazzPoster("MIDNIGHT JAZZ", "LATE NIGHT SESSION", 1);
    pL.position.set(-9.5, fy + 3.8, zEnd - 0.14); pL.rotation.y = Math.PI;
    const pR = makeJazzPoster("CINEMA NOIR", "35MM SOUNDTRACKS", 2);
    pR.position.set(9.5, fy + 3.8, zEnd - 0.14); pR.rotation.y = Math.PI;
    scene.add(pL, pR);

    // 7. 중앙 다크 월넛 롱 테이블 + 4개 라운지 비스트로 테이블 + 각 테이블 무드 램프
    slab(COMMUNAL_TABLE.w, 0.09, COMMUNAL_TABLE.d, COMMUNAL_TABLE.x, fy + 0.76, COMMUNAL_TABLE.z, walnutMat);
    for (const lx of [-3.15, 0, 3.15]) {
      slab(0.10, 0.74, 1.25, COMMUNAL_TABLE.x + lx, fy + 0.37, COMMUNAL_TABLE.z, blackIronMat);
    }
    const lampBaseGeo = new THREE.CylinderGeometry(0.08, 0.10, 0.04, 14);
    const lampStemGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.24, 8);
    const lampDomeGeo = new THREE.CylinderGeometry(0.09, 0.14, 0.13, 14);
    const addTableLamp = (lx, lz) => {
      const lb = new THREE.Mesh(lampBaseGeo, brassMat); lb.position.set(lx, fy + 0.825, lz);
      const ls = new THREE.Mesh(lampStemGeo, brassMat); ls.position.set(lx, fy + 0.94, lz);
      const ld2 = new THREE.Mesh(lampDomeGeo, amberGlowMat); ld2.position.set(lx, fy + 1.07, lz);
      scene.add(lb, ls, ld2);
    };
    addTableLamp(-1.9, COMMUNAL_TABLE.z);
    addTableLamp(1.9, COMMUNAL_TABLE.z);

    const rTableTopGeo = new THREE.CylinderGeometry(0.76, 0.76, 0.07, 24);
    const rTableStemGeo = new THREE.CylinderGeometry(0.055, 0.075, 0.68, 12);
    const rTableFootGeo = new THREE.CylinderGeometry(0.38, 0.42, 0.05, 20);
    for (const tb of CAFE_TABLES) {
      const top = new THREE.Mesh(rTableTopGeo, walnutMat);
      top.position.set(tb.x, fy + 0.71, tb.z);
      const stem = new THREE.Mesh(rTableStemGeo, blackIronMat);
      stem.position.set(tb.x, fy + 0.36, tb.z);
      const foot = new THREE.Mesh(rTableFootGeo, brassMat);
      foot.position.set(tb.x, fy + 0.025, tb.z);
      scene.add(top, stem, foot);
      addTableLamp(tb.x, tb.z);
    }

    // 8. 24개 다크 버건디 / 에스프레소 코냑 가죽 라운지 체어 (클릭 착석!)
    const seatBaseGeo = new THREE.BoxGeometry(0.56, 0.12, 0.54);
    seatBaseGeo.translate(0, 0.45, 0);
    const seatBackGeo = new THREE.BoxGeometry(0.56, 0.50, 0.11);
    seatBackGeo.rotateX(-0.14);
    seatBackGeo.translate(0, 0.75, 0.25);
    const armGeo = new THREE.BoxGeometry(0.06, 0.58, 0.54);
    armGeo.translate(0, 0.34, 0);

    this.cafeChairCushion = new THREE.InstancedMesh(
      seatBaseGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.06 }),
      LOUNGE_SEAT_COUNT,
    );
    this.cafeChairShell = new THREE.InstancedMesh(
      seatBackGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.06 }),
      LOUNGE_SEAT_COUNT,
    );
    const cafeChairArms = new THREE.InstancedMesh(armGeo, walnutDarkMat, LOUNGE_SEAT_COUNT * 2);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < LOUNGE_SEAT_COUNT; i++) {
      const s = SEATS[THEATER_SEAT_COUNT + i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.updateMatrix();
      this.cafeChairCushion.setMatrixAt(i, dummy.matrix);
      this.cafeChairShell.setMatrixAt(i, dummy.matrix);

      const cos = Math.cos(s.yaw), sin = Math.sin(s.yaw);
      for (let side = 0; side < 2; side++) {
        const ox = side === 0 ? -0.30 : 0.30;
        dummy.position.set(s.x + ox * cos, s.y, s.z - ox * sin);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.updateMatrix();
        cafeChairArms.setMatrixAt(i * 2 + side, dummy.matrix);
      }
    }
    this.cafeChairCushion.computeBoundingSphere();
    this.cafeChairShell.computeBoundingSphere();
    scene.add(this.cafeChairCushion, this.cafeChairShell, cafeChairArms);
    this._paintCafeChairs();

    // 9. 은은하고 아늑한 재즈바 저조도 앰버 조명 (눈부신 흰 빛 배제, 깊은 그림자와 따뜻한 호박빛 무드)
    const jazzBarLight = new THREE.PointLight(0xffa44a, 34, 24, 1.55);
    jazzBarLight.position.set(-13.2, fy + 3.4, 41.2);
    const jazzCenterLight = new THREE.PointLight(0xffaa55, 32, 26, 1.55);
    jazzCenterLight.position.set(0.0, fy + 3.6, 37.4);
    const jazzWindowLight = new THREE.PointLight(0xff9f45, 26, 24, 1.6);
    jazzWindowLight.position.set(11.5, fy + 3.4, 41.5);
    const jazzStageLight = new THREE.PointLight(0xff9b3d, 36, 22, 1.5);
    jazzStageLight.position.set(0.0, fy + 4.4, 50.2);
    scene.add(jazzBarLight, jazzCenterLight, jazzWindowLight, jazzStageLight);
  }

  _paintCafeChairs() {
    if (!this.cafeChairShell || !this.cafeChairCushion) return;
    const sc = new THREE.Color(), cc = new THREE.Color();
    for (let i = 0; i < LOUNGE_SEAT_COUNT; i++) {
      const id = THEATER_SEAT_COUNT + i;
      const s = SEATS[id];
      const taken = this.occupied.has(id);
      // 재즈바 다크 코냑 가죽 / 딥 버건디 / 다크 에스프레소
      const baseHex = s.chairKind === "wood" ? 0x54311e : (s.chairKind === "leather" ? 0x5c2320 : 0x3b2a22);
      if (id === this.hoverSeat && !taken) {
        sc.setHex(0xc29252);
        cc.setHex(0xd4a462);
      } else if (id === this.mySeat) {
        sc.setHex(baseHex).multiplyScalar(1.28);
        cc.setHex(baseHex).multiplyScalar(1.28);
      } else {
        sc.setHex(baseHex).multiplyScalar(taken ? 0.55 : 1.0);
        cc.setHex(baseHex).multiplyScalar(taken ? 0.55 : 0.92);
      }
      this.cafeChairShell.setColorAt(i, sc);
      this.cafeChairCushion.setColorAt(i, cc);
    }
    this.cafeChairShell.instanceColor.needsUpdate = true;
    this.cafeChairCushion.instanceColor.needsUpdate = true;
  }

  /* ── 16:9 ↔ IMAX GT 1.43:1 스크린 레이아웃 동적 반영 ── */
  _applyScreenLayout() {
    const isImax = !!this.pal.imax;
    const spec = isImax ? SCREEN_IMAX : SCREEN_169;
    this.screen = { ...spec };
    Object.assign(SCREEN, spec);

    const { w, h, x, y, z, cssW } = this.screen;
    const fT = isImax ? 0.32 : 0.65;
    const trimT = isImax ? 0.06 : 0.1;

    this.hole.scale.set(w, h, 1);
    this.hole.position.set(x, y, z + 0.03);

    this.vscreen.position.set(x, y, z + 0.045);
    this.vscreen.scale.set(w, h, 1);

    this.screenBack.scale.set(w + 2.6, h + 2.6, 1);
    this.screenBack.position.set(x, y, z - 0.3);

    const setBox = (mesh, bw, bh, bd, ox, oy, oz) => {
      mesh.scale.set(bw, bh, bd);
      mesh.position.set(x + ox, y + oy, z + oz);
    };
    setBox(this.frameTop, w + fT * 2, fT, 0.42, 0, h / 2 + fT / 2, -0.04);
    setBox(this.frameBot, w + fT * 2, fT, 0.42, 0, -h / 2 - fT / 2, -0.04);
    setBox(this.frameLeft, fT, h, 0.42, -w / 2 - fT / 2, 0, -0.04);
    setBox(this.frameRight, fT, h, 0.42, w / 2 + fT / 2, 0, -0.04);

    setBox(this.trimTop, w + fT * 2 + trimT * 2, trimT, 0.46, 0, h / 2 + fT + trimT / 2, -0.02);
    setBox(this.trimBot, w + fT * 2 + trimT * 2, trimT, 0.46, 0, -h / 2 - fT - trimT / 2, -0.02);
    setBox(this.trimLeft, trimT, h + fT * 2, 0.46, -w / 2 - fT - trimT / 2, 0, -0.02);
    setBox(this.trimRight, trimT, h + fT * 2, 0.46, w / 2 + fT + trimT / 2, 0, -0.02);

    const isChanel = !!this.pal.chanel;
    this.curtMesh.visible = !isImax && !isChanel;
    this.valanceMesh.visible = !isImax && !isChanel;
    if (this.chanelGroup) this.chanelGroup.visible = isChanel;

    this.glow.position.set(0, y - 0.5, z + 6.0);
    if (this.beam) {
      this.beam.position.set(0, (ROOM.h - 4.4 + y) / 2, (ROOM.zMax + z) / 2);
      this.beam.scale.set(isImax ? 2.45 : 2.05, 1, isImax ? 1.75 : 1.25);
    }

    this.cssObj.position.set(x, y, z);
    this.cssObj.scale.setScalar(w / cssW);
    this.o.screenEl.classList.toggle("is-imax", isImax);
    this.o.screenEl.classList.toggle("is-chanel", isChanel);
  }

  _paintWallPanels() {
    const col = new THREE.Color();
    const n = this.wallPanels.count;
    for (let i = 0; i < n; i++) {
      col.setHex(i % 2 ? this.pal.wall : this.pal.wallAlt).multiplyScalar(i % 2 ? 1.22 : 0.95);
      this.wallPanels.setColorAt(i, col);
    }
    this.wallPanels.instanceColor.needsUpdate = true;
  }

  /** 샤넬 시네마 전용 3D 건축 (아치형 볼트 천장 · 비대칭 크림슨 삼각 어쿠스틱 캐노피 · 블랙 퀄팅 가죽 웨인스코팅 · 좌측 스포트라이트 리그 · 우측 타공 패널/비상구/소화기) */
  _buildChanelArchitecture() {
    const g = new THREE.Group();
    const B = "/watchroom/textures/chanel/";
    const aniso = this.maxAniso;

    const vaultAlb = loadPbrTex(B + "vault_concrete_albedo.jpg", { repeat: [6, 8], color: true, aniso });
    const vaultNrm = loadPbrTex(B + "vault_concrete_normal.jpg", { repeat: [6, 8], color: false, aniso });
    const vaultRgh = loadPbrTex(B + "vault_concrete_rough.jpg",  { repeat: [6, 8], color: false, aniso });
    const vaultMat = new THREE.MeshStandardMaterial({
      map: vaultAlb, normalMap: vaultNrm, normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: vaultRgh, roughness: 0.86, metalness: 0.06, side: THREE.BackSide, envMapIntensity: 0.5,
    });

    // 1. 아치형 배럴 볼트 천장 (사진 상단의 회색 곡면 아치 천장)
    const vaultR = 20.0;
    const vaultLen = ROOM.zMax - ROOM.zMin;
    const vaultGeo = new THREE.CylinderGeometry(vaultR, vaultR, vaultLen, 36, 1, true, -Math.PI / 2, Math.PI);
    vaultGeo.rotateZ(Math.PI / 2);
    vaultGeo.rotateY(Math.PI / 2);
    const vaultMesh = new THREE.Mesh(vaultGeo, vaultMat);
    vaultMesh.scale.set(1.0, 0.52, 1.0);
    vaultMesh.position.set(0, 16.5, (ROOM.zMin + ROOM.zMax) / 2);
    g.add(vaultMesh);

    // 2. 스크린 위 상징적인 비대칭 크림슨 삼각 어쿠스틱 캐노피 (사진 중앙 상단!)
    const canAlb = loadPbrTex(B + "crimson_canopy_albedo.jpg", { repeat: [0.16, 0.16], color: true, aniso });
    const canNrm = loadPbrTex(B + "crimson_canopy_normal.jpg", { repeat: [0.16, 0.16], color: false, aniso });
    const canopyMat = new THREE.MeshStandardMaterial({
      map: canAlb, normalMap: canNrm, normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.84, metalness: 0.04, envMapIntensity: 0.4,
    });
    const triShape = new THREE.Shape();
    triShape.moveTo(-16.2, 0);
    triShape.lineTo(16.2, 0);
    triShape.lineTo(4.2, 8.8); // 사진처럼 오른쪽으로 치우친 비대칭 꼭짓점!
    triShape.closePath();
    const triGeo = new THREE.ExtrudeGeometry(triShape, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
    const triMesh = new THREE.Mesh(triGeo, canopyMat);
    triMesh.position.set(0, SCREEN_169.y + SCREEN_169.h / 2 + 0.35, SCREEN_169.z - 0.1);
    g.add(triMesh);

    // 3. 양옆 벽면 하단 샤넬 블랙 마틀라쎄 퀄팅 가죽 웨인스코팅 + 크림슨 하부 몰딩
    const qBlkAlb = loadPbrTex(B + "quilted_black_albedo.jpg",   { repeat: [12, 2.2], color: true, aniso });
    const qNrm    = loadPbrTex(B + "quilted_leather_normal.jpg", { repeat: [12, 2.2], color: false, aniso });
    const qRgh    = loadPbrTex(B + "quilted_leather_rough.jpg",  { repeat: [12, 2.2], color: false, aniso });
    const qBlkMat = new THREE.MeshStandardMaterial({
      map: qBlkAlb, normalMap: qNrm, normalScale: new THREE.Vector2(1.6, 1.6),
      roughnessMap: qRgh, roughness: 0.52, metalness: 0.12, envMapIntensity: 0.85,
    });
    const redDadoMat = new THREE.MeshStandardMaterial({ color: 0x6e0b10, roughness: 0.82, metalness: 0.04 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.38, metalness: 0.72, envMapIntensity: 0.9 });

    for (const sx of [-1, 1]) {
      const dado = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 46), redDadoMat);
      dado.position.set(sx * (ROOM.xMax - 0.28), 4.2, 2.0);
      g.add(dado);

      const qWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.4, 38), qBlkMat);
      qWall.position.set(sx * (ROOM.xMax - 0.26), 8.2, 6.0);
      g.add(qWall);
    }

    // 4. 오른쪽 벽: 따뜻한 조명이 비치는 타공 어쿠스틱 패널 + 블랙 스틸 비상구 문 + 빨간 소화기 (사진 우측 디테일!)
    const perfAlb = loadPbrTex(B + "perf_panel_albedo.jpg", { repeat: [5, 4], color: true, aniso });
    const perfNrm = loadPbrTex(B + "perf_panel_normal.jpg", { repeat: [5, 4], color: false, aniso });
    const perfMat = new THREE.MeshStandardMaterial({
      map: perfAlb, normalMap: perfNrm, normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.76, metalness: 0.05,
    });
    const perfPanel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 7.6, 14.0), perfMat);
    perfPanel.position.set(ROOM.xMax - 0.24, 9.5, -10.0);
    g.add(perfPanel);

    const perfLight = new THREE.PointLight(0xffcf8b, 48, 20, 1.5);
    perfLight.position.set(ROOM.xMax - 1.6, 12.6, -10.0);
    g.add(perfLight);

    // 우측 앞쪽 블랙 스틸 비상구 문 + 붉은 비상구 표시등 + 빨간 소화기
    const exitDoor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.6, 2.2), darkMetal);
    exitDoor.position.set(ROOM.xMax - 0.24, 2.5, -20.5);
    g.add(exitDoor);
    const exitSign = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.85), new THREE.MeshBasicMaterial({ color: 0xe63946 }));
    exitSign.position.set(ROOM.xMax - 0.32, 5.15, -20.5);
    g.add(exitSign);

    const extMat = new THREE.MeshStandardMaterial({ color: 0xc81d25, roughness: 0.32, metalness: 0.35 });
    const extBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.72, 14), extMat);
    extBody.position.set(ROOM.xMax - 0.45, 1.15, -18.5);
    const extTop = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.16, 10), darkMetal);
    extTop.position.set(ROOM.xMax - 0.45, 1.58, -18.5);
    g.add(extBody, extTop);

    // 5. 좌측 벽 앞쪽: 무대용 블랙 스포트라이트 리그 4기 (사진 좌측 디테일!)
    const rigPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.5, 10), darkMetal);
    rigPipe.position.set(ROOM.xMin + 0.55, 11.2, -20.2);
    g.add(rigPipe);
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xffe4b3 });
    for (let i = 0; i < 4; i++) {
      const sy = 8.4 + i * 1.65;
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.68, 14), darkMetal);
      can.position.set(ROOM.xMin + 0.95, sy, -20.0);
      can.rotation.set(0.15, 0, -1.15);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.20, 14), lensMat);
      lens.position.set(ROOM.xMin + 1.24, sy - 0.14, -19.95);
      lens.rotation.y = Math.PI / 2;
      g.add(can, lens);
    }

    // 6. 샤넬 시네마 전용 스크린 하단 웜 골드 무대 조명
    const stageWarm = new THREE.PointLight(0xffcb78, 95, 36, 1.35);
    stageWarm.position.set(0, 4.2, -20.0);
    g.add(stageWarm);

    g.visible = !!this.pal.chanel;
    this.scene.add(g);
    this.chanelGroup = g;
  }

  /** 43채널 음향 배치와 시각적으로 일치하는 3D 상영관 스피커 캐비닛(측면·후면·천장 Atmos·바닥 서브우퍼) */
  _buildSpeakers3D() {
    const { scene } = this;
    const cabMat = new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.62, metalness: 0.35, envMapIntensity: 0.6 });
    const grilleMat = new THREE.MeshStandardMaterial({ color: 0x202228, roughness: 0.48, metalness: 0.62, envMapIntensity: 0.85 });

    const sideCabGeo = new THREE.BoxGeometry(0.42, 0.86, 0.56);
    const sideGrilleGeo = new THREE.BoxGeometry(0.05, 0.74, 0.46);
    const sideCabs = new THREE.InstancedMesh(sideCabGeo, cabMat, 16);
    const sideGrilles = new THREE.InstancedMesh(sideGrilleGeo, grilleMat, 16);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        const z = -11.5 + t * 37.5;
        const y = Math.max(4.8, (t * 29) * 0.36 + 5.0);
        dummy.position.set(sx * (ROOM.xMax - 0.25), y, z);
        dummy.rotation.set(0, 0, sx * 0.18);
        dummy.updateMatrix();
        sideCabs.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(sx * (ROOM.xMax - 0.46), y - 0.04, z);
        dummy.updateMatrix();
        sideGrilles.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
    }
    scene.add(sideCabs, sideGrilles);

    const rearCabs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.56, 0.82, 0.42), cabMat, 8);
    let ri = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = 3.2 + (i / 3) * (ROOM.xMax - 4.8);
        dummy.position.set(sx * x, 15.2, ROOM.zMax - 0.24);
        dummy.rotation.set(0.22, 0, 0);
        dummy.updateMatrix();
        rearCabs.setMatrixAt(ri++, dummy.matrix);
      }
    }
    scene.add(rearCabs);

    const overCabs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.68, 0.38, 0.68), cabMat, 12);
    let oi = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const z = -9.0 + (i / 5) * 32.0;
        dummy.position.set(sx * 9.2, ROOM.h - 0.24, z);
        dummy.rotation.set(0, 0, sx * 0.14);
        dummy.updateMatrix();
        overCabs.setMatrixAt(oi++, dummy.matrix);
      }
    }
    scene.add(overCabs);

    const subGeo = new THREE.BoxGeometry(1.55, 0.92, 0.85);
    const subMesh = new THREE.InstancedMesh(subGeo, cabMat, 4);
    [-9.6, -3.2, 3.2, 9.6].forEach((x, i) => {
      dummy.position.set(x, 0.82, ROOM.zMin + 1.45);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      subMesh.setMatrixAt(i, dummy.matrix);
    });
    scene.add(subMesh);
  }

  _buildSeats() {
    const { scene, tex } = this;
    const baseGeo = new THREE.BoxGeometry(0.32, 0.36, 0.34); baseGeo.translate(0, 0.18, 0.02);
    const cushionGeo = new THREE.BoxGeometry(0.58, 0.14, 0.54); cushionGeo.translate(0, 0.44, -0.01);
    const backGeo = new THREE.BoxGeometry(0.58, 0.72, 0.12); backGeo.rotateX(-0.14); backGeo.translate(0, 0.86, 0.26);
    const armGeo = new THREE.BoxGeometry(0.065, 0.075, 0.48); armGeo.translate(0, 0.63, 0.0);

    this.seatFabricMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: tex.seatMap, normalMap: tex.seatNormal, normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: tex.seatRough, roughness: 0.84, metalness: 0.03, envMapIntensity: 0.45,
    });
    this.seatCushion = new THREE.InstancedMesh(cushionGeo, this.seatFabricMat, THEATER_SEAT_COUNT);
    this.seatBack = new THREE.InstancedMesh(backGeo, this.seatFabricMat, THEATER_SEAT_COUNT);
    const baseMesh = new THREE.InstancedMesh(
      baseGeo,
      new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.6, metalness: 0.35 }),
      THEATER_SEAT_COUNT,
    );
    this.seatArms = new THREE.InstancedMesh(armGeo, this.matAccentMetal, THEATER_SEAT_COUNT * 2);

    const m = new THREE.Matrix4();
    for (let i = 0; i < THEATER_SEAT_COUNT; i++) {
      const s = SEATS[i];
      m.makeTranslation(s.x, s.y, s.z);
      this.seatCushion.setMatrixAt(i, m);
      this.seatBack.setMatrixAt(i, m);
      baseMesh.setMatrixAt(i, m);
      m.makeTranslation(s.x - 0.32, s.y, s.z); this.seatArms.setMatrixAt(i * 2, m);
      m.makeTranslation(s.x + 0.32, s.y, s.z); this.seatArms.setMatrixAt(i * 2 + 1, m);
    }
    this.seatCushion.computeBoundingSphere();
    this.seatBack.computeBoundingSphere();
    scene.add(this.seatCushion, this.seatBack, baseMesh, this.seatArms);
    this._paintSeats();
  }

  _paintSeats() {
    const c = new THREE.Color();
    for (let i = 0; i < THEATER_SEAT_COUNT; i++) {
      const taken = this.occupied.has(i);
      if (i === this.hoverSeat && !taken) c.setHex(this.pal.hover);
      else if (i === this.mySeat) c.setHex(this.pal.seat).multiplyScalar(1.08);
      else c.setHex(this.pal.seat).multiplyScalar(taken ? 0.45 : 1);
      this.seatCushion.setColorAt(i, c);
      this.seatBack.setColorAt(i, c);
    }
    this.seatCushion.instanceColor.needsUpdate = true;
    this.seatBack.instanceColor.needsUpdate = true;
    this._paintCafeChairs();
  }

  /** 방을 만든 뒤에도 실시간으로 극장 스타일(16:9 ↔ IMAX GT 1.43:1 포함)을 바꿉니다. */
  setTheme(key) {
    if (!THEMES[key] || key === this.themeKey) return false;
    this.themeKey = key;
    this.pal = THEMES[key];
    const pal = this.pal;

    const oldTex = this.tex;
    const tex = buildThemeTextures(pal, this.maxAniso);
    this.tex = tex;

    this.matCarpet.map = tex.carpetMap;
    this.matCarpet.normalMap = tex.carpetNormal;
    this.matCarpet.roughnessMap = tex.carpetRough;
    this.matCarpet.needsUpdate = true;

    this.matWall.map = tex.wallMap;
    this.matWall.normalMap = tex.wallNormal;
    this.matWall.roughnessMap = tex.wallRough;
    this.matWall.needsUpdate = true;

    this.wallPanels.material.map = tex.wallMap;
    this.wallPanels.material.normalMap = tex.wallNormal;
    this.wallPanels.material.needsUpdate = true;
    this._paintWallPanels();

    this.matCeil.map = tex.ceilMap;
    this.matCeil.normalMap = tex.ceilNormal;
    this.matCeil.needsUpdate = true;

    this.matStage.map = tex.stageMap;
    this.matStage.normalMap = tex.stageNormal;
    this.matStage.roughnessMap = tex.stageRough;
    this.matStage.needsUpdate = true;

    this.matCurtain.map = tex.curtainMap;
    this.matCurtain.normalMap = tex.curtainNormal;
    this.matCurtain.roughnessMap = tex.curtainRough;
    this.matCurtain.needsUpdate = true;

    this.seatFabricMat.map = tex.seatMap;
    this.seatFabricMat.normalMap = tex.seatNormal;
    this.seatFabricMat.roughnessMap = tex.seatRough;
    this.seatFabricMat.needsUpdate = true;

    this.matAccentMetal.color.setHex(pal.accent);
    this.hemi.color.setHex(pal.hemiSky);
    this.hemi.groundColor.setHex(pal.hemiGround);
    this.sconceLights.forEach((l) => l.color.setHex(pal.light));

    for (const g of this.glowMats) {
      const hex = g.kind === "accent" ? pal.accent : pal.sconce;
      g.base.setHex(hex);
      const on = 1 - this.dim;
      g.m.color.copy(g.base).multiplyScalar(on + g.low * this.dim);
    }

    this._applyScreenLayout();
    this._paintSeats();
    if (oldTex) oldTex.dispose();
    return true;
  }

  /* ── 화질 ── */
  setVideoScreen(el) {
    if (this.vel === el) return;
    if (this.vtex) { this.vtex.dispose(); this.vtex = null; }
    this.vel = el || null;
    this.vscreen.visible = false;
    this.vscreen.material.map = null;
    this.vscreen.material.needsUpdate = true;
    if (!el) return;
    const tex = new THREE.VideoTexture(el);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    this.vtex = tex;
    this.vscreen.material.map = tex;
    this.vscreen.material.needsUpdate = true;
  }

  _fitVideoScreen() {
    const v = this.vel, m = this.vscreen;
    if (!v) return;
    const ok = v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0;
    m.visible = ok;
    if (!ok) return;
    const ar = v.videoWidth / v.videoHeight;
    const sa = this.screen.w / this.screen.h;
    const sx = ar > sa ? this.screen.w : this.screen.h * ar;
    const sy = ar > sa ? this.screen.w / ar : this.screen.h;
    m.scale.set(sx, sy, 1);
  }

  setQuality(q) {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(q === "high" ? Math.min(dpr, 2) : 1);
    this.sconceLights.forEach((l) => { l.visible = q === "high"; });
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.cssRenderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.w = w; this.h = h;
  }

  /* ── 사람들 ── */
  addAvatar(info) {
    if (this.avatars.has(info.uid)) this.removeAvatar(info.uid);
    const a = new Avatar(this, info);
    this.avatars.set(info.uid, a);
    this.scene.add(a.root);
    if (info.seat >= 0 && info.seat < SEAT_COUNT) this.occupied.set(info.seat, info.uid);
    this._paintSeats();
    return a;
  }

  removeAvatar(uid) {
    const a = this.avatars.get(uid);
    if (!a) return;
    a.dispose();
    this.avatars.delete(uid);
    for (const [s, u] of this.occupied) if (u === uid) this.occupied.delete(s);
    this._paintSeats();
  }

  setOccupancy(map) {
    this.occupied = new Map(Object.entries(map).map(([s, u]) => [+s, u]));
    this._paintSeats();
  }

  seatChanged(uid, seat, extra = {}) {
    for (const [s, u] of this.occupied) if (u === uid) this.occupied.delete(s);
    if (seat >= 0 && seat < SEAT_COUNT) this.occupied.set(seat, uid);
    const a = this.avatars.get(uid);
    if (a) {
      if (seat >= 0 && seat < SEAT_COUNT) a.sit(seat); else a.stand(extra.x, extra.z);
    }
    this._paintSeats();
  }

  setAvatarSpeaking(uid, on) {
    const a = this.avatars.get(uid);
    if (a) a.setSpeaking(on);
  }

  /* ── 나 자신 & 구역 이동 (상영관 ↔ 카페 라운지) ── */
  _syncZone() {
    const next = this.me.z > ROOM.zMax ? "lounge" : "theater";
    if (next !== this.zone) {
      this.zone = next;
      this.emit("zone", next);
    }
  }

  setMe(x, z, yaw = 0) {
    this.me.x = clamp(x, BOUNDS.x0, BOUNDS.x1);
    this.me.z = clamp(z, BOUNDS.z0, BOUNDS.z1);
    this.me.yaw = yaw;
    this.me.pitch = this.me.z > ROOM.zMax ? -0.04 : (this.me.z > 14 ? -0.06 : 0.02);
    this.me.jy = 0; this.me.vy = 0;
    this.baseCamY = groundY(this.me.z) + EYE_STAND;
    this.cam.set(this.me.x, this.baseCamY, this.me.z);
    this._syncZone();
  }

  goToLounge() {
    this.focusAnim = null;
    this.setMe(0, 32.0, Math.PI);
    this.lastSent.at = 0;
    return { x: this.me.x, z: this.me.z, ry: this.me.yaw };
  }

  goToTheater() {
    this.focusAnim = null;
    this.setMe(0, 26.2, 0);
    this.lastSent.at = 0;
    return { x: this.me.x, z: this.me.z, ry: this.me.yaw };
  }

  jump() {
    if (this.me.seat >= 0) return false;
    if (this.me.jy > 0.02) return false;
    this.me.vy = 5.6;
    this.emit("jump");
    return true;
  }

  sitLocal(seat) {
    const s = SEATS[seat];
    if (!s) return;
    this._startDisp(s.x, s.z);
    this.me.seat = seat; this.mySeat = seat;
    this.me.x = s.x; this.me.z = s.z + (s.zone === "lounge" ? 0 : 0.02);
    if (s.zone === "lounge") {
      this.me.yaw = s.yaw;
      this.me.pitch = -0.05;
      this.focusAnim = null;
    } else {
      this.me.yaw = clamp(this.me.yaw, -1.2, 1.2);
      this.focusScreen(true);
    }
    this._paintSeats();
    this._syncZone();
  }

  standLocal() {
    if (this.me.seat < 0) return null;
    const s = SEATS[this.me.seat];
    let nx = s.x, nz = s.z;
    if (s.zone === "lounge") {
      // 테이블 바깥쪽으로 자연스럽게 일어나기
      nx = clamp(s.x + Math.sin(s.yaw) * 0.75, BOUNDS.x0, BOUNDS.x1);
      nz = clamp(s.z + Math.cos(s.yaw) * 0.75, ROOM.zMax + 0.6, BOUNDS.z1);
    } else {
      nz = clamp(s.z - 0.62, BOUNDS.z0, ROOM.zMax - 0.5);
    }
    this._startDisp(nx, nz);
    this.me.seat = -1; this.mySeat = -1;
    this.me.x = nx; this.me.z = nz;
    this._paintSeats();
    this._syncZone();
    return { x: nx, z: nz };
  }

  _startDisp(nx, nz) {
    this.disp.set(this.cam.x - nx, 0, this.cam.z - nz);
  }

  /** 시점을 스크린 한가운데로 돌리고 화면에 꽉 차게 맞춥니다 (IMAX GT 1.43:1 포함). */
  focusScreen(soft) {
    if (this.zone === "lounge") return;
    const eye = this.me.seat >= 0 ? SEATS[this.me.seat].y + EYE_SEAT : groundY(this.me.z) + EYE_STAND;
    const dx = this.screen.x - this.me.x, dz = this.screen.z - this.me.z, dy = this.screen.y - eye;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    const dist = Math.max(4, Math.hypot(dx, dz));
    const hfov = 2 * Math.atan((this.screen.w / 2) / dist) / 0.88;
    const vfovFromW = 2 * Math.atan(Math.tan(hfov / 2) / this.camera.aspect) * 180 / Math.PI;
    const vfovFromH = 2 * Math.atan((this.screen.h / 2) / dist) / 0.88 * 180 / Math.PI;
    const fov = clamp(Math.max(vfovFromW, vfovFromH), 26, 88);
    this.focusAnim = { yaw, pitch: clamp(pitch, -0.45, 0.75), fov, t: 0, dur: soft ? 0.9 : 0.6, y0: this.me.yaw, p0: this.me.pitch, f0: this.camera.fov };
  }

  setPlaying(on) { this.beamOn = !!on; if (this.beam) this.beam.visible = this.beamOn; }

  setLightsOff(off) { this.dimTarget = off ? 1 : 0; }

  _applyDim(dt) {
    if (Math.abs(this.dim - this.dimTarget) < 0.002) { if (this.dim === this.dimTarget) return; this.dim = this.dimTarget; }
    else this.dim += (this.dimTarget - this.dim) * (1 - Math.exp(-2.2 * dt));
    const d = this.dim, on = 1 - d;
    this.ambient.intensity = 0.58 * on + 0.07 * d;
    this.hemi.intensity = 0.62 * on + 0.06 * d;
    this.dirLight.intensity = 0.42 * on + 0.03 * d;
    this.sconceLights.forEach((l) => { l.intensity = 42 * on; });
    this.glow.intensity = 130 * on + 90 * d;
    for (const g of this.glowMats) g.m.color.copy(g.base).multiplyScalar(on + g.low * d);
    this.renderer.toneMappingExposure = 1.15 * on + 0.92 * d;
  }

  /* ── 입력 ── */
  exitFpsLook() {
    if (document.pointerLockElement === this.o.canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  _typing() {
    const a = document.activeElement;
    return a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable);
  }

  _bindInput() {
    const cv = this.o.canvas;
    window.addEventListener("keydown", (e) => {
      if (this._typing() || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k)) { this.keys.add(k); if (k.startsWith("arrow")) e.preventDefault(); }
      if (k === "e") this.emit("interact");
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener("blur", () => this.keys.clear());

    cv.addEventListener("pointerdown", (e) => {
      if (this.fpsLook) return;
      if (e.pointerType === "touch" && this.joy.id === e.pointerId) return;
      cv.setPointerCapture(e.pointerId);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: 0 };
    });
    cv.addEventListener("pointermove", (e) => {
      if (this.fpsLook) return;
      if (this.drag && this.drag.id === e.pointerId) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        this.drag.x = e.clientX; this.drag.y = e.clientY;
        this.drag.moved += Math.abs(dx) + Math.abs(dy);
        const sens = (this.camera.fov / 72) * 0.0042;
        this._look(-dx * sens, -dy * sens);
        this.focusAnim = null;
      } else if (e.pointerType === "mouse") {
        this._hover(e.clientX, e.clientY);
      }
    });
    document.addEventListener("mousemove", (e) => {
      if (!this.fpsLook) return;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      if (Math.abs(dx) > 300 || Math.abs(dy) > 300) return;
      const sens = (this.camera.fov / 72) * 0.0022;
      this._look(-dx * sens, -dy * sens);
      this.focusAnim = null;
    });
    const up = (e) => {
      if (this.fpsLook) return;
      if (!this.drag || this.drag.id !== e.pointerId) return;
      const d = this.drag; this.drag = null;
      if (d.moved < 8) this.emit("click", this.pickSeat(e.clientX, e.clientY));
    };
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", () => { this.drag = null; });
    cv.addEventListener("dblclick", (e) => {
      e.preventDefault();
      this.focusAnim = null;
      if (document.pointerLockElement === cv) {
        if (document.exitPointerLock) document.exitPointerLock();
      } else if (cv.requestPointerLock) {
        try {
          const p = cv.requestPointerLock();
          if (p && typeof p.catch === "function") p.catch(() => {});
        } catch (_) {}
      }
    });
    document.addEventListener("pointerlockchange", () => {
      const on = document.pointerLockElement === cv;
      if (on === this.fpsLook) return;
      this.fpsLook = on;
      this.drag = null;
      if (on) {
        this.hoverSeat = -1;
        this._paintSeats();
      }
      this.emit("fpslook", on);
    });
    cv.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.camera.fov = clamp(this.camera.fov + e.deltaY * 0.03, 22, 92);
      this.camera.updateProjectionMatrix();
      this.focusAnim = null;
    }, { passive: false });

    const j = this.o.joystick;
    if (j) {
      const knob = j.querySelector(".knob");
      const R = 46;
      const set = (e) => {
        const r = j.getBoundingClientRect();
        let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        const len = Math.hypot(dx, dy);
        if (len > R) { dx = dx / len * R; dy = dy / len * R; }
        this.joy.x = dx / R; this.joy.y = dy / R;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
      };
      j.addEventListener("pointerdown", (e) => { e.preventDefault(); j.setPointerCapture(e.pointerId); this.joy.id = e.pointerId; set(e); });
      j.addEventListener("pointermove", (e) => { if (this.joy.id === e.pointerId) set(e); });
      const end = (e) => { if (this.joy.id !== e.pointerId) return; this.joy.id = null; this.joy.x = this.joy.y = 0; knob.style.transform = ""; };
      j.addEventListener("pointerup", end);
      j.addEventListener("pointercancel", end);
    }
  }

  _look(dyaw, dpitch) {
    const seated = this.me.seat >= 0;
    const inLoungeSeat = seated && this.me.seat >= THEATER_SEAT_COUNT;
    this.me.yaw += dyaw;
    this.me.pitch += dpitch;
    if (seated && !inLoungeSeat) {
      this.me.yaw = clamp(this.me.yaw, -1.35, 1.35);
      this.me.pitch = clamp(this.me.pitch, -0.75, 0.85);
    } else {
      this.me.yaw = ((this.me.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      this.me.pitch = clamp(this.me.pitch, -1.25, 1.25);
    }
  }

  pickSeat(cx, cy) {
    const rect = this.o.canvas.getBoundingClientRect();
    this.ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const targets = [this.seatCushion, this.seatBack, this.cafeChairShell, this.cafeChairCushion].filter(Boolean);
    const hits = this.raycaster.intersectObjects(targets, false);
    for (const h of hits) {
      if (h.instanceId === undefined) continue;
      if (h.object === this.cafeChairShell || h.object === this.cafeChairCushion) {
        return THEATER_SEAT_COUNT + h.instanceId;
      }
      return h.instanceId;
    }
    return -1;
  }

  _hover(cx, cy) {
    const s = this.pickSeat(cx, cy);
    const next = s >= 0 && !this.occupied.has(s) && s !== this.mySeat ? s : -1;
    if (next !== this.hoverSeat) {
      this.hoverSeat = next;
      this._paintSeats();
      this.o.canvas.style.cursor = next >= 0 ? "pointer" : "";
      this.emit("hover", next);
    }
  }

  nearestFreeSeat(maxDist = 4.2) {
    let best = -1, bd = maxDist;
    const start = this.zone === "lounge" ? THEATER_SEAT_COUNT : 0;
    const end = this.zone === "lounge" ? SEAT_COUNT : THEATER_SEAT_COUNT;
    for (let i = start; i < end; i++) {
      if (this.occupied.has(i)) continue;
      const s = SEATS[i];
      const d = Math.hypot(s.x - this.me.x, s.z - this.me.z);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  /* ── 매 프레임 ── */
  start() {
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      this.update(dt);
      this._fitVideoScreen();
      this.renderer.render(this.scene, this.camera);
      this.cssRenderer.render(this.cssScene, this.camera);
    };
    requestAnimationFrame(loop);
  }

  update(dt) {
    const me = this.me;
    const seated = me.seat >= 0;

    if (this.focusAnim) {
      const f = this.focusAnim;
      f.t += dt / f.dur;
      const e = f.t >= 1 ? 1 : 1 - Math.pow(1 - f.t, 3);
      me.yaw = lerpAngle(f.y0, f.yaw, e);
      me.pitch = f.p0 + (f.pitch - f.p0) * e;
      this.camera.fov = f.f0 + (f.fov - f.f0) * e;
      this.camera.updateProjectionMatrix();
      if (f.t >= 1) this.focusAnim = null;
    }

    let moving = false;
    if (!seated) {
      const k = this.keys;
      let fx = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0);
      let sx = (k.has("d") ? 1 : 0) - (k.has("a") ? 1 : 0);
      if (k.has("arrowleft")) this._look(2.0 * dt, 0);
      if (k.has("arrowright")) this._look(-2.0 * dt, 0);
      fx += -this.joy.y; sx += this.joy.x;
      const len = Math.hypot(fx, sx);
      if (len > 0.05) {
        if (len > 1) { fx /= len; sx /= len; }
        const speed = (k.has("shift") ? 9.6 : 4.8);
        const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
        let nx = me.x + (-sin * fx + cos * sx) * speed * dt;
        let nz = me.z + (-cos * fx - sin * sx) * speed * dt;
        nx = clamp(nx, BOUNDS.x0, BOUNDS.x1);
        nz = clamp(nz, BOUNDS.z0, BOUNDS.z1);

        // 뒷벽(z = 28.8) 출입구(x = ±8.5)만 통과 가능하도록 벽 충돌 처리
        const wallZ = ROOM.zMax + 0.25;
        const inDoor = DOOR_XS.some((dx) => Math.abs(nx - dx) < DOOR_HALF_W - 0.28);
        if (!inDoor && Math.abs(nz - wallZ) < 0.65) {
          nz = me.z <= wallZ ? wallZ - 0.65 : wallZ + 0.65;
        }

        if (nz < ROOM.zMax) {
          // 상영관 좌석 충돌 (인근 3줄만 검사)
          const approxRow = Math.round((nz - ROW0_Z) / ROW_PITCH);
          const rMin = Math.max(0, approxRow - 1), rMax = Math.min(SEAT_ROWS - 1, approxRow + 1);
          for (let r = rMin; r <= rMax; r++) {
            const rowOff = r * SEAT_COLS;
            for (let c = 0; c < SEAT_COLS; c++) {
              const s = SEATS[rowOff + c];
              if (Math.abs(s.x - nx) > 0.65 || Math.abs(s.z - nz) > 0.65) continue;
              const dx = nx - s.x, dz = nz - (s.z + 0.04), d = Math.hypot(dx, dz), R = 0.36;
              if (d < R) { const u = d > 1e-4 ? R / d : 1; nx = s.x + dx * u; nz = s.z + 0.04 + (d > 1e-4 ? dz * u : R); }
            }
          }
        } else {
          // 카페 바 카운터 충돌
          if (nx < -13.6 && nz > 33.6 && nz < 48.8) nx = -13.6;
          // 중앙 긴 원목 커뮤니티 테이블 충돌
          const cMinX = COMMUNAL_TABLE.x - COMMUNAL_TABLE.w / 2 - 0.35;
          const cMaxX = COMMUNAL_TABLE.x + COMMUNAL_TABLE.w / 2 + 0.35;
          const cMinZ = COMMUNAL_TABLE.z - COMMUNAL_TABLE.d / 2 - 0.35;
          const cMaxZ = COMMUNAL_TABLE.z + COMMUNAL_TABLE.d / 2 + 0.35;
          if (nx > cMinX && nx < cMaxX && nz > cMinZ && nz < cMaxZ) {
            const dL = Math.abs(nx - cMinX), dR = Math.abs(cMaxX - nx);
            const dT = Math.abs(nz - cMinZ), dB = Math.abs(cMaxZ - nz);
            const m = Math.min(dL, dR, dT, dB);
            if (m === dL) nx = cMinX;
            else if (m === dR) nx = cMaxX;
            else if (m === dT) nz = cMinZ;
            else nz = cMaxZ;
          }
          // 우드 기둥 4개 충돌
          for (const pl of CAFE_PILLARS) {
            const dx = nx - pl.x, dz = nz - pl.z, d = Math.hypot(dx, dz), R = 0.88;
            if (d < R) { const u = d > 1e-4 ? R / d : 1; nx = pl.x + dx * u; nz = pl.z + (d > 1e-4 ? dz * u : R); }
          }
          // 라운지 테이블 4개 충돌
          for (const tb of CAFE_TABLES) {
            const dx = nx - tb.x, dz = nz - tb.z, d = Math.hypot(dx, dz), R = 1.02;
            if (d < R) { const u = d > 1e-4 ? R / d : 1; nx = tb.x + dx * u; nz = tb.z + (d > 1e-4 ? dz * u : R); }
          }
          // 뒤쪽 재즈 스테이지 단 충돌
          if (nz > 49.2 && Math.abs(nx) < 6.1) nz = 49.2;
        }

        me.x = nx; me.z = nz;
        moving = true;
        this._syncZone();
      }
    }

    if (seated) {
      me.jy = 0; me.vy = 0;
    } else if (me.jy > 0 || me.vy > 0) {
      me.vy -= 16.0 * dt;
      me.jy += me.vy * dt;
      if (me.jy <= 0) { me.jy = 0; me.vy = 0; }
    }

    const eye = seated ? SEATS[me.seat].y + EYE_SEAT : groundY(me.z) + EYE_STAND;
    this.baseCamY += (eye - this.baseCamY) * (1 - Math.exp(-10 * dt));
    this.cam.y = this.baseCamY + me.jy;
    this.disp.multiplyScalar(Math.exp(-7 * dt));
    this.cam.x = me.x + this.disp.x;
    this.cam.z = me.z + this.disp.z;
    this.camera.position.copy(this.cam);
    this.camera.rotation.set(me.pitch, me.yaw, 0, "YXZ");

    for (const a of this.avatars.values()) a.update(dt, this.cam);

    // 카페 출입문 자동 여닫이 (가까이 가면 양개 문이 부드럽게 열림)
    if (this.cafeDoors && this.cafeDoors.length) {
      const kDoor = 1 - Math.exp(-6.5 * dt);
      for (const dr of this.cafeDoors) {
        let near = Math.hypot(me.x - dr.x, me.z - dr.z) < 4.0;
        if (!near) {
          for (const a of this.avatars.values()) {
            if (Math.hypot(a.pos.x - dr.x, a.pos.z - dr.z) < 4.0) { near = true; break; }
          }
        }
        dr.open += ((near ? 1 : 0) - dr.open) * kDoor;
        const ang = dr.open * 1.42;
        dr.left.rotation.y = -ang;
        dr.right.rotation.y = ang;
      }
    }

    if (this.beam && this.beam.visible) this.beam.material.opacity = (0.022 + this.dim * 0.005) + Math.sin(performance.now() / 700) * 0.004;
    this._applyDim(dt);

    this._broadcastMove(moving);
  }

  _broadcastMove(moving) {
    const L = this.lastSent, me = this.me, now = performance.now();
    const changed = Math.hypot(me.x - L.x, me.z - L.z) > 0.04 || Math.abs(me.yaw - L.yaw) > 0.05 || Math.abs(me.pitch - L.pitch) > 0.05;
    const stopped = L.mv && !moving;
    if ((changed || stopped) && now - L.at > 200) {
      L.x = me.x; L.z = me.z; L.yaw = me.yaw; L.pitch = me.pitch; L.at = now; L.mv = moving;
      this.emit("move", { x: me.x, z: me.z, ry: me.yaw, hp: me.pitch, mv: moving });
    }
  }

  dispose() {
    this.running = false;
    window.removeEventListener("resize", this._onResize);
    if (this.tex) this.tex.dispose();
    if (this.envRT) this.envRT.dispose();
    if (this.glowSpriteTex) this.glowSpriteTex.dispose();
    this.renderer.dispose();
  }
}
