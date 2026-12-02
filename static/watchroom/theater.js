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

/* ── 카페 라운지 테이블 배치 (6테이블 × 4석 = 24석) ── */
const CAFE_TABLES = [
  { x: -5.4, z: 36.2 },
  { x:  5.4, z: 36.2 },
  { x: -5.4, z: 43.2 },
  { x:  5.4, z: 43.2 },
  { x:  0.0, z: 39.7 },
  { x: 12.2, z: 40.0 },
];
const CAFE_CHAIR_ANGLES = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
const CAFE_CHAIR_RADIUS = 1.48;

/* ── 좌석 좌표 (0..1199 상영관, 1200..1223 카페 라운지) ── */
export function seatPose(id) {
  if (id >= THEATER_SEAT_COUNT) {
    const lid = id - THEATER_SEAT_COUNT;
    const ti = Math.floor(lid / 4);
    const ci = lid % 4;
    const tb = CAFE_TABLES[ti] || CAFE_TABLES[0];
    const ang = CAFE_CHAIR_ANGLES[ci];
    const cx = tb.x + Math.cos(ang) * CAFE_CHAIR_RADIUS;
    const cz = tb.z + Math.sin(ang) * CAFE_CHAIR_RADIUS;
    // 테이블 중심을 바라보는 yaw (카메라 기본 정면은 -z 이므로 atan2(-dx, -dz))
    const yaw = Math.atan2(-(tb.x - cx), -(tb.z - cz));
    return { x: cx, y: LOUNGE_FLOOR_Y, z: cz, row: ti, col: ci, yaw, zone: "lounge" };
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

/* 바닥 높이: 상영관 30단 계단 + 카페 라운지 평지 + 라운지 뒤쪽 3단 무대 */
export function groundY(z) {
  if (z >= 49.0) {
    const s = Math.min(3, Math.floor((z - 49.0) / 1.1) + 1);
    return LOUNGE_FLOOR_Y + s * 0.22;
  }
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

/* ──────────────────────────── 절차적 텍스처 생성 ──────────────────────────── */
function makeCanvasTex(size, drawFn, { repeat = [1, 1], color = true, aniso = 4, w = null, h = null } = {}) {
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

function addGrain(g, w, h, amount = 18, step = 2) {
  let seed = 1337;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const v = (rnd() - 0.5) * amount;
      g.fillStyle = v > 0 ? `rgba(255,255,255,${v / 255})` : `rgba(0,0,0,${-v / 255})`;
      g.fillRect(x, y, step, step);
    }
  }
}

function buildThemeTextures(pal, aniso) {
  const list = [];
  const reg = (t) => { list.push(t); return t; };

  // 1. 카펫
  const carpetMap = reg(makeCanvasTex(256, (g, S) => {
    g.fillStyle = hexCss(pal.carpet);
    g.fillRect(0, 0, S, S);
    g.fillStyle = "rgba(0,0,0,0.12)";
    for (let i = 0; i < S; i += 4) g.fillRect(0, i, S, 1);
    g.fillStyle = "rgba(255,255,255,0.035)";
    for (let i = 0; i < S; i += 4) g.fillRect(i, 0, 1, S);
    g.strokeStyle = mixHex(pal.carpet, pal.carpetAcc, 0.72);
    g.lineWidth = 2.2;
    const step = 64;
    for (let y = -step; y <= S + step; y += step) {
      for (let x = -step; x <= S + step; x += step) {
        g.beginPath();
        g.moveTo(x, y - step / 2); g.lineTo(x + step / 2, y);
        g.lineTo(x, y + step / 2); g.lineTo(x - step / 2, y);
        g.closePath(); g.stroke();
        g.fillStyle = mixHex(pal.carpetAcc, pal.accent, 0.18);
        g.fillRect(x - 2, y - 2, 4, 4);
      }
    }
    addGrain(g, S, S, 24, 2);
  }, { repeat: [18, 22], color: true, aniso }));

  const carpetBump = reg(makeCanvasTex(256, (g, S) => {
    g.fillStyle = "#808080";
    g.fillRect(0, 0, S, S);
    g.strokeStyle = "#b0b0b0";
    g.lineWidth = 3;
    const step = 64;
    for (let y = -step; y <= S + step; y += step) {
      for (let x = -step; x <= S + step; x += step) {
        g.beginPath();
        g.moveTo(x, y - step / 2); g.lineTo(x + step / 2, y);
        g.lineTo(x, y + step / 2); g.lineTo(x - step / 2, y);
        g.closePath(); g.stroke();
      }
    }
    addGrain(g, S, S, 44, 2);
  }, { repeat: [18, 22], color: false, aniso }));

  // 2. 흡음 벽체 (IMAX GT관은 매트 차콜 사선/기하학 흡음 배플, 일반관은 세로 리브)
  const wallMap = reg(makeCanvasTex(256, (g, S) => {
    g.fillStyle = hexCss(pal.wall);
    g.fillRect(0, 0, S, S);
    if (pal.imax) {
      // IMAX GT 특유의 기하학 사선 매트 흡음 패널 패턴
      const stripes = 8, sw = S / stripes;
      for (let i = -stripes; i < stripes * 2; i++) {
        g.fillStyle = i % 2 === 0 ? "#181a20" : "#101216";
        g.beginPath();
        g.moveTo(i * sw, 0); g.lineTo((i + 1) * sw, 0);
        g.lineTo((i + 1) * sw - S * 0.25, S); g.lineTo(i * sw - S * 0.25, S);
        g.closePath(); g.fill();
        g.strokeStyle = "rgba(0,0,0,0.65)";
        g.lineWidth = 2.5;
        g.stroke();
      }
      g.strokeStyle = "rgba(255,255,255,0.04)";
      g.lineWidth = 1;
      for (let y = 0; y < S; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
      addGrain(g, S, S, 14, 2);
    } else {
      const slats = 16, w = S / slats;
      for (let i = 0; i < slats; i++) {
        const grad = g.createLinearGradient(i * w, 0, (i + 1) * w, 0);
        grad.addColorStop(0, mixHex(pal.wall, 0x000000, 0.45));
        grad.addColorStop(0.18, mixHex(pal.wall, 0xffffff, 0.08));
        grad.addColorStop(0.5, hexCss(pal.wall));
        grad.addColorStop(0.85, mixHex(pal.wall, pal.wallAlt, 0.5));
        grad.addColorStop(1, mixHex(pal.wall, 0x000000, 0.52));
        g.fillStyle = grad;
        g.fillRect(i * w, 0, w, S);
      }
      g.fillStyle = "rgba(0,0,0,0.22)";
      g.fillRect(0, S / 2, S, 2);
      addGrain(g, S, S, 16, 2);
    }
  }, { repeat: [14, 4], color: true, aniso }));

  const wallBump = reg(makeCanvasTex(256, (g, S) => {
    if (pal.imax) {
      g.fillStyle = "#808080";
      g.fillRect(0, 0, S, S);
      const stripes = 8, sw = S / stripes;
      for (let i = -stripes; i < stripes * 2; i++) {
        g.fillStyle = i % 2 === 0 ? "#b8b8b8" : "#686868";
        g.beginPath();
        g.moveTo(i * sw, 0); g.lineTo((i + 1) * sw, 0);
        g.lineTo((i + 1) * sw - S * 0.25, S); g.lineTo(i * sw - S * 0.25, S);
        g.closePath(); g.fill();
        g.strokeStyle = "#181818"; g.lineWidth = 3; g.stroke();
      }
    } else {
      const slats = 16, w = S / slats;
      for (let i = 0; i < slats; i++) {
        const grad = g.createLinearGradient(i * w, 0, (i + 1) * w, 0);
        grad.addColorStop(0, "#202020");
        grad.addColorStop(0.2, "#c8c8c8");
        grad.addColorStop(0.8, "#b0b0b0");
        grad.addColorStop(1, "#202020");
        g.fillStyle = grad;
        g.fillRect(i * w, 0, w, S);
      }
    }
    addGrain(g, S, S, 20, 2);
  }, { repeat: [14, 4], color: false, aniso }));

  // 3. 좌석 패브릭
  const seatMap = reg(makeCanvasTex(256, (g, S) => {
    const grad = g.createRadialGradient(S * 0.5, S * 0.42, S * 0.08, S * 0.5, S * 0.5, S * 0.72);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.7, "#e2e2e2");
    grad.addColorStop(1, "#b8b8b8");
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
    g.strokeStyle = "rgba(0,0,0,0.16)";
    g.lineWidth = 2;
    for (const x of [S * 0.25, S * 0.5, S * 0.75]) {
      g.beginPath(); g.moveTo(x, 12); g.lineTo(x, S - 12); g.stroke();
    }
    g.strokeStyle = "rgba(0,0,0,0.22)";
    g.lineWidth = 6;
    g.strokeRect(3, 3, S - 6, S - 6);
    addGrain(g, S, S, 26, 2);
  }, { repeat: [1, 1], color: true, aniso }));

  const seatBump = reg(makeCanvasTex(256, (g, S) => {
    g.fillStyle = "#909090";
    g.fillRect(0, 0, S, S);
    g.strokeStyle = "#303030";
    g.lineWidth = 4;
    for (const x of [S * 0.25, S * 0.5, S * 0.75]) {
      g.beginPath(); g.moveTo(x, 10); g.lineTo(x, S - 10); g.stroke();
    }
    addGrain(g, S, S, 52, 2);
  }, { repeat: [1, 1], color: false, aniso }));

  // 4. 커튼
  const curtainMap = reg(makeCanvasTex(256, (g, S) => {
    const folds = 6, fw = S / folds;
    for (let i = 0; i < folds; i++) {
      const grad = g.createLinearGradient(i * fw, 0, (i + 1) * fw, 0);
      grad.addColorStop(0, mixHex(pal.curtain, 0x000000, 0.58));
      grad.addColorStop(0.32, mixHex(pal.curtain, 0xffffff, 0.16));
      grad.addColorStop(0.55, hexCss(pal.curtain));
      grad.addColorStop(0.85, mixHex(pal.curtain, 0x000000, 0.42));
      grad.addColorStop(1, mixHex(pal.curtain, 0x000000, 0.62));
      g.fillStyle = grad;
      g.fillRect(i * fw, 0, fw, S);
    }
    addGrain(g, S, S, 20, 2);
  }, { repeat: [2, 3], color: true, aniso }));

  const curtainBump = reg(makeCanvasTex(256, (g, S) => {
    const folds = 6, fw = S / folds;
    for (let i = 0; i < folds; i++) {
      const grad = g.createLinearGradient(i * fw, 0, (i + 1) * fw, 0);
      grad.addColorStop(0, "#151515");
      grad.addColorStop(0.38, "#f0f0f0");
      grad.addColorStop(1, "#151515");
      g.fillStyle = grad;
      g.fillRect(i * fw, 0, fw, S);
    }
  }, { repeat: [2, 3], color: false, aniso }));

  // 5. 천장 코퍼
  const ceilMap = reg(makeCanvasTex(256, (g, S) => {
    g.fillStyle = hexCss(pal.ceiling);
    g.fillRect(0, 0, S, S);
    g.strokeStyle = mixHex(pal.ceiling, 0xffffff, 0.08);
    g.lineWidth = 4;
    g.strokeRect(4, 4, S - 8, S - 8);
    g.strokeStyle = "rgba(0,0,0,0.45)";
    g.lineWidth = 6;
    g.strokeRect(14, 14, S - 28, S - 28);
    addGrain(g, S, S, 12, 4);
  }, { repeat: [12, 16], color: true, aniso }));

  // 6. 무대 플로어
  const stageMap = reg(makeCanvasTex(256, (g, S) => {
    g.fillStyle = hexCss(pal.stage);
    g.fillRect(0, 0, S, S);
    const planks = 8, ph = S / planks;
    for (let i = 0; i < planks; i++) {
      g.fillStyle = mixHex(pal.stage, i % 2 ? 0xffffff : 0x000000, 0.05 + (i % 3) * 0.02);
      g.fillRect(0, i * ph, S, ph - 1);
      g.fillStyle = "rgba(0,0,0,0.38)";
      g.fillRect(0, (i + 1) * ph - 1, S, 1);
    }
    addGrain(g, S, S, 16, 2);
  }, { repeat: [10, 2], color: true, aniso }));

  return {
    carpetMap, carpetBump, wallMap, wallBump, seatMap, seatBump,
    curtainMap, curtainBump, ceilMap, stageMap,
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
      map: tex.carpetMap, bumpMap: tex.carpetBump, bumpScale: 0.04, roughness: 0.92, metalness: 0.02,
    });
    this.matWall = new THREE.MeshStandardMaterial({
      map: tex.wallMap, bumpMap: tex.wallBump, bumpScale: 0.08, roughness: 0.85, metalness: 0.04,
    });
    this.matCeil = new THREE.MeshStandardMaterial({
      map: tex.ceilMap, roughness: 0.94, metalness: 0.02,
    });
    this.matStage = new THREE.MeshStandardMaterial({
      map: tex.stageMap, roughness: 0.55, metalness: 0.08,
    });
    this.matCurtain = new THREE.MeshStandardMaterial({
      map: tex.curtainMap, bumpMap: tex.curtainBump, bumpScale: 0.09, roughness: 0.88, metalness: 0.03,
    });
    this.matAccentMetal = new THREE.MeshStandardMaterial({
      color: pal.accent, roughness: 0.35, metalness: 0.65,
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
    // 출입구 아래 기단벽 (계단 아래쪽 채우기)
    slab(floorW + 1.0, LOUNGE_FLOOR_Y, 0.5, 0, LOUNGE_FLOOR_Y / 2, ROOM.zMax + 0.25, this.matWall);
    // 출입구 위쪽 상단 벽
    slab(floorW + 1.0, upperH, 0.5, 0, doorTopY + upperH / 2, ROOM.zMax + 0.25, this.matWall);
    // 출입구 사이 3개 기둥 벽
    const leftW = (-8.5 - DOOR_HALF_W) - ROOM.xMin;
    slab(leftW, DOOR_H, 0.5, ROOM.xMin + leftW / 2, LOUNGE_FLOOR_Y + DOOR_H / 2, ROOM.zMax + 0.25, this.matWall);
    const midW = (8.5 - DOOR_HALF_W) - (-8.5 + DOOR_HALF_W);
    slab(midW, DOOR_H, 0.5, 0, LOUNGE_FLOOR_Y + DOOR_H / 2, ROOM.zMax + 0.25, this.matWall);
    const rightW = ROOM.xMax - (8.5 + DOOR_HALF_W);
    slab(rightW, DOOR_H, 0.5, ROOM.xMax - rightW / 2, LOUNGE_FLOOR_Y + DOOR_H / 2, ROOM.zMax + 0.25, this.matWall);

    // 출입구 프레임 + 상단 안내 간판 (상영관 쪽 → CAFE LOUNGE / 라운지 쪽 → 상영관 입장)
    for (const dx of DOOR_XS) {
      slab(0.18, DOOR_H, 0.62, dx - DOOR_HALF_W, LOUNGE_FLOOR_Y + DOOR_H / 2, ROOM.zMax + 0.25, this.matAccentMetal);
      slab(0.18, DOOR_H, 0.62, dx + DOOR_HALF_W, LOUNGE_FLOOR_Y + DOOR_H / 2, ROOM.zMax + 0.25, this.matAccentMetal);
      slab(DOOR_HALF_W * 2 + 0.36, 0.18, 0.62, dx, doorTopY + 0.09, ROOM.zMax + 0.25, this.matAccentMetal);

      const signOut = makeSignPlane("CAFE LOUNGE", "보이스 대화 라운지 ▶", { w: 3.6, h: 0.92, bg: "#0d0f14", fg: "#ffffff", accent: "#3ddc84" });
      signOut.position.set(dx, doorTopY + 0.72, ROOM.zMax - 0.04);
      signOut.rotation.y = Math.PI;
      scene.add(signOut);

      const signIn = makeSignPlane("상영관 입장", "◀ SCREEN AUDITORIUM", { w: 3.6, h: 0.92, bg: "#0d0f14", fg: "#ffffff", accent: "#8fbfff" });
      signIn.position.set(dx, doorTopY + 0.72, ROOM.zMax + 0.54);
      scene.add(signIn);
    }

    // 옆벽 대형 흡음 패널
    const panelCount = 34;
    const panelGeo = new THREE.BoxGeometry(0.24, 15.5, 0.95);
    this.wallPanels = new THREE.InstancedMesh(
      panelGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.wallMap, roughness: 0.82, metalness: 0.05 }),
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

  /* ── 카페 보이스 라운지 (상영관 뒤쪽 z = 28.8..54.0, 출입문으로 바로 연결) ── */
  _buildCafeLounge() {
    const { scene } = this;
    const fy = LOUNGE_FLOOR_Y;
    const lw = LOUNGE.xMax - LOUNGE.xMin;
    const ld = LOUNGE.zMax - LOUNGE.zMin;
    const midZ = (LOUNGE.zMax + LOUNGE.zMin) / 2;
    const ceilY = fy + LOUNGE.h;

    // 1. 카페 라운지 전용 테라조/스톤 바닥 텍스처
    const cafeFloorTex = makeCanvasTex(512, (g, S) => {
      g.fillStyle = "#26282e";
      g.fillRect(0, 0, S, S);
      // 미세 타일 그리드 + 자연스러운 테라조 석재 반점
      g.strokeStyle = "rgba(0,0,0,0.22)";
      g.lineWidth = 2;
      g.strokeRect(1, 1, S - 2, S - 2);
      g.beginPath(); g.moveTo(S / 2, 0); g.lineTo(S / 2, S); g.moveTo(0, S / 2); g.lineTo(S, S / 2); g.stroke();
      let seed = 4242;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      for (let i = 0; i < 420; i++) {
        const x = rnd() * S, y = rnd() * S, rad = 1.5 + rnd() * 5.5;
        const bright = rnd();
        g.fillStyle = bright > 0.65 ? "rgba(215,212,204,0.16)" : (bright > 0.3 ? "rgba(18,19,24,0.28)" : "rgba(130,136,150,0.15)");
        g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
      }
      addGrain(g, S, S, 16, 2);
    }, { repeat: [12, 8], color: true, aniso: this.maxAniso });

    const cafeWallTex = makeCanvasTex(256, (g, S) => {
      g.fillStyle = "#161922";
      g.fillRect(0, 0, S, S);
      const slats = 12, sw = S / slats;
      for (let i = 0; i < slats; i++) {
        g.fillStyle = i % 2 ? "#1a1e29" : "#12151d";
        g.fillRect(i * sw, 0, sw - 2, S);
        g.fillStyle = "rgba(0,0,0,0.45)";
        g.fillRect((i + 1) * sw - 2, 0, 2, S);
      }
      addGrain(g, S, S, 12, 2);
    }, { repeat: [14, 3], color: true, aniso: this.maxAniso });

    const cafeFloorMat = new THREE.MeshStandardMaterial({ map: cafeFloorTex, roughness: 0.78, metalness: 0.08 });
    const cafeWallMat = new THREE.MeshStandardMaterial({ map: cafeWallTex, roughness: 0.82, metalness: 0.08 });
    const cafeCeilMat = new THREE.MeshStandardMaterial({ color: 0x0f1117, roughness: 0.9, metalness: 0.05 });

    const slab = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); scene.add(b); return b; };

    // 바닥 · 벽 · 천장 (라운지는 영화가 재생돼도 항상 따뜻하고 아늑하게 밝은 조명 유지!)
    slab(lw + 0.6, 0.35, ld + 0.4, 0, fy - 0.175, midZ, cafeFloorMat);
    slab(0.5, LOUNGE.h, ld + 0.6, LOUNGE.xMin - 0.25, fy + LOUNGE.h / 2, midZ, cafeWallMat);
    slab(0.5, LOUNGE.h, ld + 0.6, LOUNGE.xMax + 0.25, fy + LOUNGE.h / 2, midZ, cafeWallMat);
    slab(lw + 1.0, LOUNGE.h, 0.5, 0, fy + LOUNGE.h / 2, LOUNGE.zMax + 0.25, cafeWallMat);
    slab(lw + 1.0, 0.4, ld + 1.0, 0, ceilY + 0.2, midZ, cafeCeilMat);

    // 라운지 전용 따뜻한 조명 (상영관 불을 꺼도 카페 라운지는 은은하게 켜져 있음)
    const lLight1 = new THREE.PointLight(0xffe1b8, 95, 38, 1.35);
    lLight1.position.set(-7.5, ceilY - 1.4, 38.5);
    const lLight2 = new THREE.PointLight(0xffe1b8, 95, 38, 1.35);
    lLight2.position.set(7.5, ceilY - 1.4, 38.5);
    const lLight3 = new THREE.PointLight(0xcbdcff, 75, 36, 1.4);
    lLight3.position.set(0, ceilY - 1.6, 48.0);
    scene.add(lLight1, lLight2, lLight3);

    // 2. 왼쪽 카페 바 카운터 (x = -18.8 .. -14.2, z = 34.0 .. 46.5)
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.25, metalness: 0.08 });
    const woodBarMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.65, metalness: 0.05 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xdcb474, roughness: 0.3, metalness: 0.72 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.4, metalness: 0.6 });

    // 카운터 본체 + 대리석 상판 + 하단 간접등
    slab(1.3, 1.08, 12.2, -14.8, fy + 0.54, 40.2, woodBarMat);
    slab(1.55, 0.1, 12.5, -14.8, fy + 1.12, 40.2, marbleMat);
    slab(0.06, 0.06, 12.0, -14.12, fy + 1.02, 40.2, new THREE.MeshBasicMaterial({ color: 0xffd9a0 }));
    // 바 뒤 선반 & 에스프레소 머신
    slab(0.7, 2.6, 10.6, -18.7, fy + 2.4, 40.2, woodBarMat);
    slab(0.75, 0.7, 1.35, -14.9, fy + 1.5, 37.8, darkMetalMat);
    slab(0.5, 0.45, 0.6, -14.9, fy + 1.4, 41.2, brassMat);
    const cafeSign = makeSignPlane("FILM CAFE", "VOICE LOUNGE · ESPRESSO BAR", { w: 6.0, h: 1.3, bg: "#101218", fg: "#f5f5f5", accent: "#e3b874" });
    cafeSign.position.set(-19.15, fy + 5.2, 40.2);
    cafeSign.rotation.y = Math.PI / 2;
    scene.add(cafeSign);

    // 바 스툴 5개
    const stoolTopGeo = new THREE.CylinderGeometry(0.24, 0.22, 0.08, 16);
    const stoolLegGeo = new THREE.CylinderGeometry(0.04, 0.06, 0.76, 10);
    for (let i = 0; i < 5; i++) {
      const sz = 35.6 + i * 2.3;
      const top = new THREE.Mesh(stoolTopGeo, marbleMat);
      top.position.set(-13.3, fy + 0.78, sz);
      const leg = new THREE.Mesh(stoolLegGeo, brassMat);
      leg.position.set(-13.3, fy + 0.38, sz);
      scene.add(top, leg);
    }

    // 3. 중앙 라운지 테이블 6개 + 둥근 화이트 포드 체어 24석 (클릭해서 앉을 수 있음!)
    const tableTopGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.07, 24);
    const tableStemGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.66, 12);
    const tableFootGeo = new THREE.CylinderGeometry(0.36, 0.4, 0.05, 20);
    const lampShadeGeo = new THREE.CylinderGeometry(0.09, 0.14, 0.18, 14);
    const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe4b3 });

    for (const tb of CAFE_TABLES) {
      const tTop = new THREE.Mesh(tableTopGeo, marbleMat);
      tTop.position.set(tb.x, fy + 0.68, tb.z);
      const tStem = new THREE.Mesh(tableStemGeo, brassMat);
      tStem.position.set(tb.x, fy + 0.35, tb.z);
      const tFoot = new THREE.Mesh(tableFootGeo, brassMat);
      tFoot.position.set(tb.x, fy + 0.025, tb.z);
      const lamp = new THREE.Mesh(lampShadeGeo, lampGlowMat);
      lamp.position.set(tb.x, fy + 0.82, tb.z);
      scene.add(tTop, tStem, tFoot, lamp);
    }

    // 24개 카페 라운지 의자 (InstancedMesh — raycaster 로 클릭해 앉기 지원!)
    const podShellGeo = new THREE.SphereGeometry(0.56, 20, 14, 0, Math.PI * 2, Math.PI * 0.22, Math.PI * 0.72);
    podShellGeo.translate(0, 0.66, 0.08);
    const podBaseGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.16, 18);
    podBaseGeo.translate(0, 0.08, 0);
    const podCushionGeo = new THREE.CylinderGeometry(0.42, 0.44, 0.16, 18);
    podCushionGeo.translate(0, 0.42, -0.02);

    this.cafeChairShell = new THREE.InstancedMesh(
      podShellGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.06 }),
      LOUNGE_SEAT_COUNT,
    );
    this.cafeChairCushion = new THREE.InstancedMesh(
      podCushionGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.02 }),
      LOUNGE_SEAT_COUNT,
    );
    const cafeChairBase = new THREE.InstancedMesh(podBaseGeo, brassMat, LOUNGE_SEAT_COUNT);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < LOUNGE_SEAT_COUNT; i++) {
      const s = SEATS[THEATER_SEAT_COUNT + i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.updateMatrix();
      this.cafeChairShell.setMatrixAt(i, dummy.matrix);
      this.cafeChairCushion.setMatrixAt(i, dummy.matrix);
      cafeChairBase.setMatrixAt(i, dummy.matrix);
    }
    this.cafeChairShell.computeBoundingSphere();
    this.cafeChairCushion.computeBoundingSphere();
    scene.add(this.cafeChairShell, this.cafeChairCushion, cafeChairBase);
    this._paintCafeChairs();

    // 4. 뒤쪽 3단 라운지 무대 & 파노라마 아트워크 월 (z = 49.0 .. 54.0)
    for (let st = 0; st < 3; st++) {
      const sh = (st + 1) * 0.22;
      const sz0 = 49.0 + st * 1.1;
      const sd = st === 2 ? (LOUNGE.zMax - sz0) : 1.1;
      slab(26.0, sh, sd, 0, fy + sh / 2, sz0 + sd / 2, cafeWallMat);
      slab(25.8, 0.035, 0.03, 0, fy + sh - 0.03, sz0 + 0.015, new THREE.MeshBasicMaterial({ color: 0x8fbfff }));
    }

    const loungeWallTex = makeCanvasTex(1024, (g, W, H) => {
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "#070a12");
      grad.addColorStop(0.6, "#10182b");
      grad.addColorStop(1, "#1b2230");
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      // 별빛
      let sd = 9001;
      const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
      for (let i = 0; i < 160; i++) {
        g.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.7})`;
        g.fillRect(rnd() * W, rnd() * H * 0.78, 2, 2);
      }
      // 은은한 달/구체 실루엣
      const mg = g.createRadialGradient(W * 0.74, H * 0.36, 12, W * 0.74, H * 0.36, 130);
      mg.addColorStop(0, "rgba(230,236,248,0.88)");
      mg.addColorStop(0.65, "rgba(150,175,215,0.28)");
      mg.addColorStop(1, "rgba(16,24,43,0)");
      g.fillStyle = mg;
      g.beginPath(); g.arc(W * 0.74, H * 0.36, 130, 0, Math.PI * 2); g.fill();
      // 타이틀
      g.fillStyle = "#f2f4f8";
      g.textAlign = "center";
      g.font = "300 68px 'Noto Sans KR', sans-serif";
      g.fillText("FILM ARCHIVE  LOUNGE", W * 0.5, H * 0.44);
      g.fillStyle = "#9ab8e8";
      g.font = "500 28px 'Noto Sans KR', sans-serif";
      g.fillText("상영 후 감상을 나누는 보이스 카페 공간 · 마이크(V)를 켜고 대화해 보세요", W * 0.5, H * 0.64);
    }, { w: 1024, h: 384, repeat: [1, 1], color: true, aniso: this.maxAniso });

    const loungeBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(21.0, 5.6),
      new THREE.MeshBasicMaterial({ map: loungeWallTex }),
    );
    loungeBackdrop.position.set(0, fy + 4.4, LOUNGE.zMax - 0.12);
    loungeBackdrop.rotation.y = Math.PI;
    scene.add(loungeBackdrop);

    // 오른쪽 벽 원형 파노라마 창문 3개 (밤하늘 뷰)
    const winTex = makeCanvasTex(256, (g, S) => {
      const rg = g.createRadialGradient(S * 0.45, S * 0.45, 10, S * 0.5, S * 0.5, S * 0.5);
      rg.addColorStop(0, "#192644");
      rg.addColorStop(1, "#060912");
      g.fillStyle = rg;
      g.fillRect(0, 0, S, S);
      let sd = 314;
      const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
      for (let i = 0; i < 65; i++) {
        g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.7})`;
        g.beginPath(); g.arc(rnd() * S, rnd() * S, 1 + rnd() * 2, 0, Math.PI * 2); g.fill();
      }
    }, { repeat: [1, 1], color: true, aniso: this.maxAniso });
    const winMat = new THREE.MeshBasicMaterial({ map: winTex });
    const winFrameGeo = new THREE.TorusGeometry(1.55, 0.14, 12, 32);
    const winGlassGeo = new THREE.CircleGeometry(1.48, 32);
    for (const wz of [35.0, 41.0, 47.0]) {
      const wf = new THREE.Mesh(winFrameGeo, marbleMat);
      wf.position.set(LOUNGE.xMax - 0.08, fy + 3.8, wz);
      wf.rotation.y = -Math.PI / 2;
      const wg = new THREE.Mesh(winGlassGeo, winMat);
      wg.position.set(LOUNGE.xMax - 0.12, fy + 3.8, wz);
      wg.rotation.y = -Math.PI / 2;
      scene.add(wf, wg);
    }

    // 카페 천장 따뜻한 스트링 라이트 (아치형 전구 줄)
    const bulbs = [];
    for (const bz of [34.5, 40.5, 46.5]) {
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const bx = -16 + t * 32;
        const sag = Math.sin(t * Math.PI) * 1.1;
        bulbs.push(bx, ceilY - 1.3 - sag, bz);
      }
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.Float32BufferAttribute(bulbs, 3));
    scene.add(new THREE.Points(bg, new THREE.PointsMaterial({ color: 0xffe4b0, size: 0.28, sizeAttenuation: true })));
  }

  _paintCafeChairs() {
    if (!this.cafeChairShell) return;
    const sc = new THREE.Color(), cc = new THREE.Color();
    for (let i = 0; i < LOUNGE_SEAT_COUNT; i++) {
      const id = THEATER_SEAT_COUNT + i;
      const taken = this.occupied.has(id);
      if (id === this.hoverSeat && !taken) {
        sc.setHex(0xffffff);
        cc.setHex(0x3ddc84);
      } else if (id === this.mySeat) {
        sc.setHex(0xf5f5f5);
        cc.setHex(0x8fbfff);
      } else {
        sc.setHex(taken ? 0x999aa0 : 0xebeae4);
        cc.setHex(taken ? 0x3b3d44 : 0x5c606b);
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

    this.curtMesh.visible = !isImax;
    this.valanceMesh.visible = !isImax;

    this.glow.position.set(0, y - 0.5, z + 6.0);
    if (this.beam) {
      this.beam.position.set(0, (ROOM.h - 4.4 + y) / 2, (ROOM.zMax + z) / 2);
      this.beam.scale.set(isImax ? 2.45 : 2.05, 1, isImax ? 1.75 : 1.25);
    }

    this.cssObj.position.set(x, y, z);
    this.cssObj.scale.setScalar(w / cssW);
    this.o.screenEl.classList.toggle("is-imax", isImax);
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

  _buildSeats() {
    const { scene, tex } = this;
    const baseGeo = new THREE.BoxGeometry(0.32, 0.36, 0.34); baseGeo.translate(0, 0.18, 0.02);
    const cushionGeo = new THREE.BoxGeometry(0.58, 0.14, 0.54); cushionGeo.translate(0, 0.44, -0.01);
    const backGeo = new THREE.BoxGeometry(0.58, 0.72, 0.12); backGeo.rotateX(-0.14); backGeo.translate(0, 0.86, 0.26);
    const armGeo = new THREE.BoxGeometry(0.065, 0.075, 0.48); armGeo.translate(0, 0.63, 0.0);

    this.seatFabricMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: tex.seatMap, bumpMap: tex.seatBump, bumpScale: 0.035,
      roughness: 0.86, metalness: 0.02,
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
    this.matCarpet.bumpMap = tex.carpetBump;
    this.matCarpet.needsUpdate = true;

    this.matWall.map = tex.wallMap;
    this.matWall.bumpMap = tex.wallBump;
    this.matWall.needsUpdate = true;

    this.wallPanels.material.map = tex.wallMap;
    this.wallPanels.material.needsUpdate = true;
    this._paintWallPanels();

    this.matCeil.map = tex.ceilMap;
    this.matCeil.needsUpdate = true;

    this.matStage.map = tex.stageMap;
    this.matStage.needsUpdate = true;

    this.matCurtain.map = tex.curtainMap;
    this.matCurtain.bumpMap = tex.curtainBump;
    this.matCurtain.needsUpdate = true;

    this.seatFabricMat.map = tex.seatMap;
    this.seatFabricMat.bumpMap = tex.seatBump;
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
          // 카페 바 카운터 충돌 (x < -13.9, z in [33.8, 46.6])
          if (nx < -13.7 && nz > 33.8 && nz < 46.6) nx = -13.7;
          // 카페 테이블 충돌
          for (const tb of CAFE_TABLES) {
            const dx = nx - tb.x, dz = nz - tb.z, d = Math.hypot(dx, dz), R = 0.95;
            if (d < R) { const u = d > 1e-4 ? R / d : 1; nx = tb.x + dx * u; nz = tb.z + (d > 1e-4 ? dz * u : R); }
          }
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
    this.renderer.dispose();
  }
}
