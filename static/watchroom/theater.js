// theater.js — 3D 초대형 극장 (1,200석 + IMAX GT 1.43:1 + 카페 보이스 라운지)
//
//   · three.js 로 1,200석 상영관과 뒤쪽 출입문으로 바로 이어지는 '카페 라운지'를 그립니다.
//   · 'imax' 스타일 선택 시 화면비가 실제 IMAX GT Laser(1.43:1) 비율의 초대형 스크린으로 전환됩니다.
//   · 상영관 뒤쪽 출입문(x = ±8.5, z = 28.8)으로 걸어 나가거나 상단 '☕ 라운지' 버튼을 누르면
//     카페 라운지로 이동해 보이스(이어폰·마이크)로 대화할 수 있습니다.

import * as THREE from "three";
import { CSS3DRenderer, CSS3DObject } from "three/addons/renderers/CSS3DRenderer.js";

export const SEAT_ROWS = 16;
export const SEAT_COLS = 18;
export const THEATER_SEAT_COUNT = SEAT_ROWS * SEAT_COLS;   // 288석 (프리미엄 리클라이너 상영관)
export const LOUNGE_SEAT_COUNT = 24;                       // 24석 (재즈 라운지)
export const SEAT_COUNT = THEATER_SEAT_COUNT + LOUNGE_SEAT_COUNT;

export const SCREEN_169    = { w: 30.4, h: 17.1, x: 0, y: 10.8, z: -24.2, cssW: 1280, cssH: 720 };
export const SCREEN_IMAX   = { w: 36.2, h: 25.3, x: 0, y: 13.3, z: -24.2, cssW: 1280, cssH: 895 }; // 1.43:1
export const SCREEN_SPHERE = { w: 56.0, h: 38.0, x: 0, y: 20.0, z: -7.2, tilt: 0.49, cssW: 1280, cssH: 868 }; // 천장까지 올라가는 돔 채움 초대형 스크린
export const SCREEN = { ...SCREEN_169 };

const ROOM = { xMin: -19.6, xMax: 19.6, zMin: -25.0, zMax: 28.8, h: 26.8 };
const LOUNGE = { xMin: -19.6, xMax: 19.6, zMin: 28.8, zMax: 54.0, h: 9.2 };
const BOUNDS = { x0: -19.0, x1: 19.0, z0: -21.5, z1: 53.2 };
const DOOR_XS = [-8.5, 8.5];
const DOOR_HALF_W = 1.65;
const DOOR_H = 3.8;

const TIER = 0.68;
const ROW_PITCH = 2.20;
const ROW0_Z = -10.0;
const LOUNGE_FLOOR_Y = (SEAT_ROWS - 1) * TIER;             // 10.20m (16열과 완벽히 수평 연결)
const EYE_STAND = 1.62;
const EYE_SEAT = 1.22;

export const THEMES = {
  classic: {
    name: "클래식 (와인)",
    swatch: "#7e1826",
    wall: 0x2b1116, wallAlt: 0x1e0b0f, carpet: 0x38131a, carpetAcc: 0x5c202c,
    seat: 0x801a28, hover: 0xc94254, accent: 0xd4a964, ceiling: 0x12090b,
    curtain: 0x5f131f, stage: 0x1f1510, sconce: 0xffd296, light: 0xffbe73,
    hemiSky: 0xc8d2f2, hemiGround: 0x321418,
  },
  chanel: {
    name: "샤넬 시네마",
    swatch: "#8f131b",
    chanel: true,
    wall: 0x16171a, wallAlt: 0x101114, carpet: 0x761018, carpetAcc: 0x991822,
    seat: 0xd8c2c5, hover: 0xd94854, accent: 0xe6c486, ceiling: 0x141518,
    curtain: 0x5c0c14, stage: 0x7c121a, sconce: 0xffe0aa, light: 0xffcf8a,
    hemiSky: 0xdfd8cf, hemiGround: 0x3b0c12,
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
  sphere: {
    name: "스피어 시네마 (돔 채움)",
    swatch: "#1b4a7a",
    sphere: true,
    wall: 0x0b0c10, wallAlt: 0x07080b, carpet: 0x101218, carpetAcc: 0x1d222e,
    seat: 0x1d2028, hover: 0x5ca8ff, accent: 0xf5b14c, ceiling: 0x050608,
    curtain: 0x0c0e14, stage: 0x0b0c10, sconce: 0xffd084, light: 0x9ec8ff,
    hemiSky: 0x9ec8ff, hemiGround: 0x0d1018,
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

/* ── 8개 상영관별 시그니처 좌석 재질 프로파일 (벨벳 · 마틀라쎄 퀄팅 가죽 · 퍼포레이티드 나파 · 풀그레인 · 헤링본 울) ── */
const SEAT_MATERIAL_PROFILES = {
  classic:  { base: "/watchroom/textures/cinema/", prefix: "velvet_seat",     repeat: [1.0, 1.0], roughness: 0.90, metalness: 0.01, clearcoat: 0.00, clearcoatRoughness: 0.40, sheen: 0.48, sheenRoughness: 0.68, sheenColor: 0x8f1c2e, normalScale: 1.35, aoIntensity: 0.72, envMapIntensity: 0.36 },
  chanel:   { base: "/watchroom/textures/chanel/", prefix: "quilted_oxblood", normalPrefix: "quilted_leather", repeat: [0.92, 0.92], roughness: 0.40, metalness: 0.06, clearcoat: 0.44, clearcoatRoughness: 0.24, sheen: 0.24, sheenRoughness: 0.56, sheenColor: 0x8c1f2e, normalScale: 1.72, aoIntensity: 0.88, envMapIntensity: 0.94 },
  imax:     { base: "/watchroom/textures/cinema/", prefix: "seat_nappa_perf", repeat: [1.15, 1.15], roughness: 0.52, metalness: 0.04, clearcoat: 0.28, clearcoatRoughness: 0.38, sheen: 0.00, sheenRoughness: 0.76, sheenColor: 0x3b4860, normalScale: 1.35, aoIntensity: 0.78, envMapIntensity: 0.68 },
  sphere:   { base: "/watchroom/textures/cinema/", prefix: "seat_nappa_perf", repeat: [1.15, 1.15], roughness: 0.48, metalness: 0.05, clearcoat: 0.32, clearcoatRoughness: 0.34, sheen: 0.00, sheenRoughness: 0.74, sheenColor: 0x455a7c, normalScale: 1.35, aoIntensity: 0.78, envMapIntensity: 0.72 },
  noir:     { base: "/watchroom/textures/cinema/", prefix: "seat_fullgrain",  repeat: [1.05, 1.05], roughness: 0.48, metalness: 0.04, clearcoat: 0.30, clearcoatRoughness: 0.36, sheen: 0.00, sheenRoughness: 0.75, sheenColor: 0x484b54, normalScale: 1.30, aoIntensity: 0.72, envMapIntensity: 0.68 },
  midnight: { base: "/watchroom/textures/cinema/", prefix: "velvet_seat",     repeat: [1.0, 1.0], roughness: 0.90, metalness: 0.01, clearcoat: 0.00, clearcoatRoughness: 0.40, sheen: 0.46, sheenRoughness: 0.68, sheenColor: 0x2c56a6, normalScale: 1.35, aoIntensity: 0.72, envMapIntensity: 0.36 },
  emerald:  { base: "/watchroom/textures/cinema/", prefix: "velvet_seat",     repeat: [1.0, 1.0], roughness: 0.90, metalness: 0.01, clearcoat: 0.00, clearcoatRoughness: 0.40, sheen: 0.48, sheenRoughness: 0.68, sheenColor: 0x206e50, normalScale: 1.35, aoIntensity: 0.72, envMapIntensity: 0.36 },
  ivory:    { base: "/watchroom/textures/cinema/", prefix: "seat_wool_weave", repeat: [1.1, 1.1], roughness: 0.94, metalness: 0.01, clearcoat: 0.00, clearcoatRoughness: 0.45, sheen: 0.30, sheenRoughness: 0.82, sheenColor: 0x6c7582, normalScale: 1.40, aoIntensity: 0.78, envMapIntensity: 0.30 },
};

/* ── 상영관별 시네마 포토그래픽 빛 설계 프로파일 ── */
const LIGHTING_PROFILES = {
  classic: {
    ambOn: 0.11, ambOff: 0.022, hemiOn: 0.24, hemiOff: 0.032, keyOn: 0.78, keyOff: 0.08,
    keyColor: 0xffdfba, sconceOn: 46, washOn: 0.56,
    glowOn: 145, glowOff: 165, sideOn: 62, sideOff: 78, ceilOn: 68, ceilOff: 84,
    screenC: 0xffe4c2, screenL: 0xd4e4ff, screenR: 0xffd7ad,
    fogColor: 0x0b0507, fogDensity: 0.0068, expOn: 1.06, expOff: 0.92,
  },
  chanel: {
    ambOn: 0.13, ambOff: 0.024, hemiOn: 0.26, hemiOff: 0.032, keyOn: 0.88, keyOff: 0.09,
    keyColor: 0xffe4c4, sconceOn: 42, washOn: 0.50,
    glowOn: 148, glowOff: 165, sideOn: 64, sideOff: 80, ceilOn: 74, ceilOff: 90,
    screenC: 0xfff0dc, screenL: 0xffe2c8, screenR: 0xffdfc4,
    fogColor: 0x090709, fogDensity: 0.0062, expOn: 1.08, expOff: 0.93,
  },
  imax: {
    ambOn: 0.06, ambOff: 0.015, hemiOn: 0.16, hemiOff: 0.022, keyOn: 0.64, keyOff: 0.06,
    keyColor: 0xd6e8ff, sconceOn: 36, washOn: 0.44,
    glowOn: 170, glowOff: 195, sideOn: 76, sideOff: 92, ceilOn: 90, ceilOff: 112,
    screenC: 0xdceeff, screenL: 0xb8dcff, screenR: 0xd2e8ff,
    fogColor: 0x04060b, fogDensity: 0.0065, expOn: 1.05, expOff: 0.94,
  },
  sphere: {
    ambOn: 0.07, ambOff: 0.016, hemiOn: 0.18, hemiOff: 0.024, keyOn: 0.56, keyOff: 0.05,
    keyColor: 0xdbe8ff, sconceOn: 24, washOn: 0.34,
    glowOn: 165, glowOff: 205, sideOn: 74, sideOff: 96, ceilOn: 88, ceilOff: 116,
    screenC: 0xd6e8ff, screenL: 0xb6d8ff, screenR: 0xdcebff,
    fogColor: 0x040509, fogDensity: 0.0052, expOn: 1.04, expOff: 0.94,
  },
  noir: {
    ambOn: 0.08, ambOff: 0.016, hemiOn: 0.20, hemiOff: 0.025, keyOn: 0.84, keyOff: 0.07,
    keyColor: 0xeef2fa, sconceOn: 40, washOn: 0.52,
    glowOn: 155, glowOff: 178, sideOn: 66, sideOff: 84, ceilOn: 76, ceilOff: 96,
    screenC: 0xe8edf5, screenL: 0xd4dceb, screenR: 0xe2e7f0,
    fogColor: 0x060608, fogDensity: 0.0074, expOn: 1.04, expOff: 0.91,
  },
  midnight: {
    ambOn: 0.09, ambOff: 0.018, hemiOn: 0.22, hemiOff: 0.028, keyOn: 0.72, keyOff: 0.07,
    keyColor: 0xcce0ff, sconceOn: 42, washOn: 0.52,
    glowOn: 152, glowOff: 176, sideOn: 68, sideOff: 86, ceilOn: 76, ceilOff: 96,
    screenC: 0xcfe4ff, screenL: 0x9ecaff, screenR: 0xc8e0ff,
    fogColor: 0x040812, fogDensity: 0.0070, expOn: 1.06, expOff: 0.92,
  },
  emerald: {
    ambOn: 0.10, ambOff: 0.020, hemiOn: 0.22, hemiOff: 0.028, keyOn: 0.76, keyOff: 0.07,
    keyColor: 0xffe4bd, sconceOn: 46, washOn: 0.56,
    glowOn: 146, glowOff: 168, sideOn: 62, sideOff: 78, ceilOn: 68, ceilOff: 86,
    screenC: 0xffe9ca, screenL: 0xc8ebd8, screenR: 0xffdeb4,
    fogColor: 0x040b08, fogDensity: 0.0068, expOn: 1.06, expOff: 0.92,
  },
  ivory: {
    ambOn: 0.15, ambOff: 0.025, hemiOn: 0.28, hemiOff: 0.034, keyOn: 0.86, keyOff: 0.08,
    keyColor: 0xffe7c6, sconceOn: 48, washOn: 0.58,
    glowOn: 142, glowOff: 162, sideOn: 60, sideOff: 76, ceilOn: 66, ceilOff: 82,
    screenC: 0xffebd0, screenL: 0xf4dec0, screenR: 0xffe3be,
    fogColor: 0x0f0b08, fogDensity: 0.0060, expOn: 1.08, expOff: 0.92,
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

/* ── 상영관별 고유 좌석 배치 스펙 (모두 16열×18석=288석 유지, 16열은 라운지 바닥 10.20m 와 수평 연결) ── */
const SEAT_LAYOUTS = {
  classic:  { label: "4-10-4 대극장 2통로",     blocks: [4, 10, 4],    pitch: 1.42, aisle: 2.75, rowPitch: 2.20, tier: 0.68, curve: 0.000, z15: 23.0 },
  chanel:   { label: "2-14-2 꾸뛰르 와이드",     blocks: [2, 14, 2],    pitch: 1.46, aisle: 3.10, rowPitch: 2.22, tier: 0.66, curve: 0.000, z15: 23.3 },
  imax:     { label: "0-18-0 IMAX 급경사 무통로", blocks: [18],          pitch: 1.44, aisle: 0.00, rowPitch: 1.92, tier: 0.78, curve: 0.000, z15: 25.4 },
  sphere:   { label: "6-6-6 원형 돔 급경사 아레나", blocks: [6, 6, 6],   pitch: 1.40, aisle: 2.35, rowPitch: 1.62, tier: 0.84, curve: 0.022, z15: 25.4, sphere: true },
  noir:     { label: "9-0-9 중앙 대통로",        blocks: [9, 9],        pitch: 1.42, aisle: 3.00, rowPitch: 2.20, tier: 0.68, curve: 0.000, z15: 23.0 },
  midnight: { label: "3-6-6-3 4블록 부티크",     blocks: [3, 6, 6, 3],  pitch: 1.38, aisle: 1.95, rowPitch: 2.12, tier: 0.70, curve: 0.011, z15: 23.8 },
  emerald:  { label: "4-10-4 오케스트라 아크",    blocks: [4, 10, 4],    pitch: 1.44, aisle: 2.50, rowPitch: 2.15, tier: 0.68, curve: 0.017, z15: 23.6 },
  ivory:    { label: "0-14-4 아트하우스 비대칭",  blocks: [14, 4],       pitch: 1.40, aisle: 2.80, rowPitch: 2.08, tier: 0.66, curve: 0.000, z15: 23.8 },
};

let ACTIVE_THEME_KEY = "classic";
let ACTIVE_LAYOUT = SEAT_LAYOUTS.classic;

function computeColumnXs(spec) {
  const xs = [];
  const aisles = [];
  let cursor = 0;
  spec.blocks.forEach((cnt, bi) => {
    for (let i = 0; i < cnt; i++) {
      xs.push(cursor);
      cursor += spec.pitch;
    }
    if (bi < spec.blocks.length - 1) {
      const gap = Math.max(0, spec.aisle - spec.pitch);
      aisles.push(cursor - spec.pitch / 2 + gap / 2);
      cursor += gap;
    }
  });
  const mid = (xs[0] + xs[xs.length - 1]) / 2;
  const centeredXs = xs.map((x) => x - mid);
  const centeredAisles = aisles.map((a) => a - mid);
  // IMAX 무통로 등 통로가 없는 경우 양옆 외곽 계단에 유도등 배치
  if (!centeredAisles.length) {
    centeredAisles.push(centeredXs[0] - 1.45, centeredXs[centeredXs.length - 1] + 1.45);
  }
  return { xs: centeredXs, aisles: centeredAisles };
}

function rowBaseY(spec, row) {
  return LOUNGE_FLOOR_Y - (SEAT_ROWS - 1 - row) * spec.tier;
}
function rowBaseZ(spec, row) {
  return spec.z15 - (SEAT_ROWS - 1 - row) * spec.rowPitch;
}

function buildSeatPoseForTheme(id, themeKey) {
  if (id >= THEATER_SEAT_COUNT) {
    const lid = id - THEATER_SEAT_COUNT;
    if (lid < 8) {
      const side = lid < 4 ? -1 : 1;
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
  const spec = SEAT_LAYOUTS[themeKey] || SEAT_LAYOUTS.classic;
  const colInfo = spec._colInfo || (spec._colInfo = computeColumnXs(spec));
  const row = Math.floor(id / SEAT_COLS), col = id % SEAT_COLS;
  const x = colInfo.xs[col];
  const y = rowBaseY(spec, row);
  // 곡선형 상영관(스피어·에메랄드·미드나잇)은 양 끝 좌석이 스크린 쪽으로 감싸듯 휘어지며 중앙을 향해 회전합니다.
  const zCurve = spec.curve ? -(x * x * spec.curve) : 0;
  const z = rowBaseZ(spec, row) + zCurve;
  const yaw = spec.curve ? clamp(-Math.atan(2 * spec.curve * x), -0.58, 0.58) : 0;
  return { x, y, z, row, col, yaw, zone: "theater" };
}

const SEATS = Array.from({ length: SEAT_COUNT }, (_, i) => buildSeatPoseForTheme(i, "classic"));

function applySeatLayout(themeKey) {
  ACTIVE_THEME_KEY = SEAT_LAYOUTS[themeKey] ? themeKey : "classic";
  ACTIVE_LAYOUT = SEAT_LAYOUTS[ACTIVE_THEME_KEY];
  for (let i = 0; i < THEATER_SEAT_COUNT; i++) {
    SEATS[i] = buildSeatPoseForTheme(i, ACTIVE_THEME_KEY);
  }
}

export function seatPose(id) {
  return SEATS[id] || buildSeatPoseForTheme(id, ACTIVE_THEME_KEY);
}

/* 바닥 높이: 현재 상영관의 계단 경사 + 라운지 평지 */
export function groundY(z, x = 0) {
  if (z >= ROOM.zMax) return LOUNGE_FLOOR_Y;
  const spec = ACTIVE_LAYOUT || SEAT_LAYOUTS.classic;
  const z0 = rowBaseZ(spec, 0);
  const zAdj = spec.curve ? (z + x * x * spec.curve) : z;
  const rel = (zAdj - (z0 - spec.rowPitch / 2)) / spec.rowPitch;
  if (rel < 0) return rowBaseY(spec, 0);
  const r = Math.min(SEAT_ROWS - 1, Math.floor(rel));
  return rowBaseY(spec, r);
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

/** 연속 광학 IES 벽등 워시 텍스처 — 칼선(하드 컷오프) 없이 가우시안·코사인 감쇠로 벽면에 자연스럽게 스며드는 빛 퍼짐 */
function makeSconceWashTex() {
  const W = 256, H = 512;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const img = g.createImageData(W, H);
  const d = img.data;
  const smoothstep = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  for (let y = 0; y < H; y++) {
    const dy = ((y + 0.5) / H - 0.5) * 2.0; // -1..1
    const ay = Math.abs(dy);
    const edgeY = smoothstep(0.0, 0.24, 1.0 - ay);
    // 상·하 개구부에서 멀어질수록 부드럽게 벌어지는 연속 광학 확산 폭
    const lobeRise = smoothstep(0.06, 0.27, ay);
    const lobeDist = Math.max(0.0, ay - 0.20);
    const spreadX = 0.22 + Math.pow(lobeDist, 0.82) * 0.62;
    const lobeDecayY = Math.exp(-Math.pow(lobeDist / 0.44, 1.55));
    // 유리관 본체 양옆으로 은은하게 퍼지는 연속 산란광
    const tubeSpread = 0.28 + ay * 0.26;
    const tubeY = Math.exp(-Math.pow(ay / 0.48, 2.0));

    for (let x = 0; x < W; x++) {
      const dx = ((x + 0.5) / W - 0.5) * 2.0; // -1..1
      const ax = Math.abs(dx);
      const edgeX = smoothstep(0.0, 0.26, 1.0 - ax);

      // 1) 상·하향 소프트 IES 로브 (경계선이 없는 순수 가우시안 광속)
      const gaussX = Math.exp(-Math.pow(ax / spreadX, 2.0) * 1.95);
      const wideScatter = Math.exp(-Math.pow(ax / (spreadX * 1.65), 2.0) * 1.6) * 0.24;
      const lobe = lobeRise * lobeDecayY * (gaussX * 0.78 + wideScatter);

      // 2) 유리관 바로 뒤쪽·양옆 부드러운 백글로우
      const tube = tubeY * Math.exp(-Math.pow(ax / tubeSpread, 2.0) * 2.2) * 0.46;

      // 3) 전체를 감싸는 미세한 간접 확산 후광
      const halo = Math.exp(-(ax * ax * 2.8 + ay * ay * 1.9)) * 0.22;

      const intensity = Math.min(1.0, (lobe + tube + halo) * edgeX * edgeY);
      // 중심은 따뜻한 크림화이트, 바깥쪽은 더 깊은 앰버 톤으로 자연 감쇠
      const warm = Math.pow(intensity, 0.65);
      const idx = (y * W + x) * 4;
      d[idx]     = 255;
      d[idx + 1] = Math.round(222 + 31 * warm);
      d[idx + 2] = Math.round(176 + 64 * warm);
      d[idx + 3] = Math.round(intensity * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 통로·좌석 옆 매립형 루버 스텝등에서 카펫 바닥으로 비대칭으로 퍼지는 소프트 바닥 빛 텍스처 */
function makeFloorSpillTex() {
  const W = 256, H = 256;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const img = g.createImageData(W, H);
  const d = img.data;
  const smoothstep = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < H; y++) {
    // v=0(뒤쪽 등기구 출구) -> v=1(앞쪽 통로 바닥)
    const v = (y + 0.5) / H;
    const edgeY = smoothstep(0.0, 0.14, v) * smoothstep(0.0, 0.28, 1.0 - v);
    const decayV = Math.exp(-Math.pow(Math.max(0, v - 0.12) / 0.42, 1.45));
    const widthU = 0.24 + Math.pow(v, 0.72) * 0.52;
    for (let x = 0; x < W; x++) {
      const du = Math.abs((x + 0.5) / W - 0.5) * 2.0;
      const edgeX = smoothstep(0.0, 0.24, 1.0 - du);
      const gx = Math.exp(-Math.pow(du / widthU, 2.0) * 2.1);
      const val = Math.min(1.0, decayV * gx * edgeX * edgeY);
      const idx = (y * W + x) * 4;
      d[idx]     = 255;
      d[idx + 1] = Math.round(228 + 25 * val);
      d[idx + 2] = Math.round(182 + 54 * val);
      d[idx + 3] = Math.round(val * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 계단 코(Nosing) 하부 간접 LED에서 아래 카펫/라이저로 은은하게 떨어지는 선형 소프트 글로우 텍스처 */
function makeUnderStepGlowTex() {
  const W = 64, H = 128;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.00, "rgba(255,248,232,0.0)");
  grad.addColorStop(0.08, "rgba(255,245,222,0.85)");
  grad.addColorStop(0.28, "rgba(255,235,200,0.34)");
  grad.addColorStop(0.62, "rgba(255,225,180,0.09)");
  grad.addColorStop(1.00, "rgba(255,215,165,0.0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 영사기 볼류메트릭 빛줄기 텍스처 (영사실 창에서 강하게 출발해 스크린으로 갈수록 자연스럽게 감쇠) */
function makeBeamTex() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 512;
  const g = c.getContext("2d");
  const W = c.width, H = c.height;
  // ConeGeometry: v=1(y=0, 위쪽 꼭짓점=영사실) → v=0(y=H, 아래쪽 넓은 면=스크린)
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0.0, "rgba(255,255,255,0.0)");
  grd.addColorStop(0.04, "rgba(255,255,255,0.92)");
  grd.addColorStop(0.28, "rgba(255,255,255,0.42)");
  grd.addColorStop(0.72, "rgba(255,255,255,0.12)");
  grd.addColorStop(1.0, "rgba(255,255,255,0.0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);

  // 미세한 공기 중 먼지·광속 결
  let sd = 31337;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  for (let i = 0; i < 24; i++) {
    const x = rnd() * W;
    const lg = g.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0.05, "rgba(255,255,255,0.14)");
    lg.addColorStop(0.85, "rgba(255,255,255,0.0)");
    g.fillStyle = lg;
    g.fillRect(x, 0, 2 + rnd() * 5, H);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 천장 매입형 다운라이트 글로우 텍스처 (각진 점 대신 실제 광원 조리개와 부드러운 헤일로) */
function makeDownlightTex() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  grd.addColorStop(0.0, "rgba(255,255,255,1.0)");
  grd.addColorStop(0.18, "rgba(255,248,236,0.92)");
  grd.addColorStop(0.32, "rgba(255,235,205,0.34)");
  grd.addColorStop(0.65, "rgba(255,220,180,0.08)");
  grd.addColorStop(1.0, "rgba(255,220,180,0.0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const PBR_TEX_VER = "pbr93";

/** 상영관 테마의 광원 색온도·스크린·벽등·다운라이트 반사를 반영한 실사 PMREM 환경맵 */
function buildCinemaEnvMap(renderer, pal) {
  if (!THREE.PMREMGenerator) return null;
  const prof = LIGHTING_PROFILES[(pal && pal.imax) ? "imax" : (pal && pal.sphere) ? "sphere" : (pal && pal.chanel) ? "chanel" : "classic"] || LIGHTING_PROFILES.classic;
  const sconceHex = (pal && pal.sconce) || 0xffd79e;
  const scrHex = prof.screenC || 0xdce8ff;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(prof.fogColor || 0x08080b);

  // 대형 스크린 발광면 (앞쪽 금속·대리석·가죽·벨벳 스페큘러 하이라이트의 핵심)
  const scrMat = new THREE.MeshBasicMaterial({ color: scrHex, side: THREE.DoubleSide });
  scrMat.color.multiplyScalar(1.35);
  const scrPlane = new THREE.Mesh(new THREE.PlaneGeometry(24, 13), scrMat);
  scrPlane.position.set(0, 3.6, -12);
  envScene.add(scrPlane);

  // 좌우 벽등 워시 띠 (따뜻한 유리 브래킷 반사)
  const sconceStripMat = new THREE.MeshBasicMaterial({ color: sconceHex, side: THREE.DoubleSide });
  sconceStripMat.color.multiplyScalar(1.15);
  for (const sx of [-1, 1]) {
    for (const z of [-8, -3, 2, 7, 11]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 4.6), sconceStripMat);
      strip.position.set(sx * 10.5, 2.4, z);
      strip.rotation.y = sx * Math.PI / 2;
      envScene.add(strip);
    }
  }
  // 천장 다운라이트 어레이 (대리석·월넛·가죽 clearcoat 상단 하이라이트)
  const dlMat = new THREE.MeshBasicMaterial({ color: sconceHex, side: THREE.DoubleSide });
  dlMat.color.multiplyScalar(0.95);
  const dlGeo = new THREE.CircleGeometry(0.75, 16);
  for (const dx of [-5.5, 0, 5.5]) {
    for (const dz of [-6, 0, 6]) {
      const dl = new THREE.Mesh(dlGeo, dlMat);
      dl.position.set(dx, 9.8, dz);
      dl.rotation.x = Math.PI / 2;
      envScene.add(dl);
    }
  }
  // 천장 은은한 반사광 띠 + 바닥 난반사
  const ceilBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 14),
    new THREE.MeshBasicMaterial({ color: scrHex, side: THREE.DoubleSide }),
  );
  ceilBounce.material.color.multiplyScalar(0.26);
  ceilBounce.position.set(0, 9.5, -4);
  ceilBounce.rotation.x = Math.PI / 2;
  envScene.add(ceilBounce);

  const floorBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 20),
    new THREE.MeshBasicMaterial({ color: (pal && pal.hemiGround) || 0x1a1214, side: THREE.DoubleSide }),
  );
  floorBounce.material.color.multiplyScalar(0.45);
  floorBounce.position.set(0, -6.0, 0);
  floorBounce.rotation.x = -Math.PI / 2;
  envScene.add(floorBounce);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt;
}

const _pbrLoader = new THREE.TextureLoader();
const _pbrBaseCache = new Map(); // URL -> base THREE.Texture (이미지 디코딩·GPU 소스 1회만 공유)
const _pbrTexCache = new Map();  // URL|rx|ry|color -> THREE.Texture (동일 repeat 인스턴스 재사용)
function loadPbrTex(url, { repeat = [1, 1], color = true, aniso = 4 } = {}) {
  const rx = Number(repeat[0]) || 1;
  const ry = Number(repeat[1]) || 1;
  const key = `${url}|${rx}|${ry}|${color ? 1 : 0}`;
  const cached = _pbrTexCache.get(key);
  if (cached) {
    if (aniso && cached.anisotropy !== aniso) {
      cached.anisotropy = aniso;
      cached.needsUpdate = true;
    }
    return cached;
  }
  const sep = url.includes("?") ? "&" : "?";
  const fullUrl = url + sep + "v=" + PBR_TEX_VER;
  let base = _pbrBaseCache.get(url);
  if (!base) {
    base = _pbrLoader.load(fullUrl, () => {
      for (const [k, t] of _pbrTexCache) {
        if (k.startsWith(url + "|") && t !== base) {
          t.image = base.image;
          t.needsUpdate = true;
        }
      }
    });
    base.wrapS = base.wrapT = THREE.RepeatWrapping;
    base.channel = 0;
    base.anisotropy = aniso;
    if (color) base.colorSpace = THREE.SRGBColorSpace;
    _pbrBaseCache.set(url, base);
  }
  const tex = (rx === 1 && ry === 1 && ((color && base.colorSpace === THREE.SRGBColorSpace) || (!color && base.colorSpace !== THREE.SRGBColorSpace)))
    ? base
    : base.clone();
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = aniso;
  tex.channel = 0;
  tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (base.image) tex.needsUpdate = true;
  _pbrTexCache.set(key, tex);
  return tex;
}

/** BoxGeometry 각 면의 UV 를 실제 월드 치수(미터) 비율로 맞춰 늘림·뭉개짐을 없앱니다. */
function makeWorldBoxGeo(w, h, d, tileU = 2.4, tileV = 2.4) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  // BoxGeometry 6면 순서: +X(d×h), -X(d×h), +Y(w×d), -Y(w×d), +Z(w×h), -Z(w×h)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let face = 0; face < 6; face++) {
    const [fw, fh] = dims[face];
    const su = fw / tileU, sv = fh / tileV;
    const baseIdx = face * 4;
    for (let k = 0; k < 4; k++) {
      uv.setXY(baseIdx + k, uv.getX(baseIdx + k) * su, uv.getY(baseIdx + k) * sv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/** ExtrudeGeometry 등 곡면·베벨 지오메트리에 (1) 저폴리곤에서도 각짐 없이 매끄러운 크리즈 보간 법선과 (2) 실측 미터 트라이플래너 UV 를 입힙니다. */
function applyBoxUV(geo, tileU = 0.42, tileV = 0.42, smoothNormals = true) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const pos = g.attributes.position;
  const nrm = g.attributes.normal;
  const count = pos.count;

  const uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i)), az = Math.abs(nrm.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = x / tileU; v = z / tileV; }
    else if (ax >= ay && ax >= az) { u = z / tileU; v = y / tileV; }
    else { u = x / tileU; v = y / tileV; }
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));

  if (smoothNormals) {
    const buckets = new Map();
    for (let i = 0; i < count; i++) {
      const key = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
      let arr = buckets.get(key);
      if (!arr) { arr = []; buckets.set(key, arr); }
      arr.push(i);
    }
    const cosLimit = Math.cos(62 * Math.PI / 180);
    const outN = new Float32Array(count * 3);
    for (const idxs of buckets.values()) {
      for (let a = 0; a < idxs.length; a++) {
        const ia = idxs[a];
        const ax = nrm.getX(ia), ay = nrm.getY(ia), az = nrm.getZ(ia);
        let sx = ax, sy = ay, sz = az;
        for (let b = 0; b < idxs.length; b++) {
          if (a === b) continue;
          const ib = idxs[b];
          const bx = nrm.getX(ib), by = nrm.getY(ib), bz = nrm.getZ(ib);
          if (ax * bx + ay * by + az * bz >= cosLimit) {
            sx += bx; sy += by; sz += bz;
          }
        }
        const len = Math.hypot(sx, sy, sz) || 1;
        outN[ia * 3] = sx / len;
        outN[ia * 3 + 1] = sy / len;
        outN[ia * 3 + 2] = sz / len;
      }
    }
    g.setAttribute("normal", new THREE.BufferAttribute(outN, 3));
  }
  return g;
}

/** 좌석 쿠션·등받이·팔걸이 접합부 및 하단에 정적 Contact AO 를 버텍스 컬러로 베이크합니다 (GPU 부하 0%). */
function bakeSeatContactAO(geo, mode) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const count = pos.count;
  const cols = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ny = nrm ? nrm.getY(i) : 0;
    const nz = nrm ? nrm.getZ(i) : 0;
    let ao = 1.0;
    if (mode === "cushion") {
      // 쿠션 바닥면·좌우 팔걸이 인접부·등받이 틈새 깊은 음영 + 중앙 착석부 미세 음영
      const bot = clamp((y - 0.31) / 0.18, 0, 1);
      const side = 1.0 - Math.pow(clamp((Math.abs(x) - 0.34) / 0.14, 0, 1), 2) * 0.28;
      const rear = 1.0 - Math.pow(clamp((z - 0.12) / 0.25, 0, 1), 1.6) * 0.36;
      const down = ny < -0.15 ? 0.62 : 1.0;
      const seatDip = 1.0 - Math.exp(-(x * x / 0.08 + (z + 0.02) * (z + 0.02) / 0.07)) * 0.09;
      ao = (0.58 + 0.42 * bot) * side * rear * down * seatDip;
    } else if (mode === "back") {
      // 등받이 하단 요추 틈새·양옆 볼스터 음영·뒷면 자연 감쇠
      const bot = clamp((y - 0.46) / 0.34, 0, 1);
      const topShadow = 1.0 - Math.pow(clamp((y - 1.14) / 0.16, 0, 1), 2) * 0.14;
      const side = 1.0 - Math.pow(clamp((Math.abs(x) - 0.35) / 0.15, 0, 1), 2) * 0.24;
      const backFace = nz > 0.35 ? 0.86 : 1.0;
      ao = (0.56 + 0.44 * bot) * topShadow * side * backFace;
    } else if (mode === "head") {
      // 헤드레스트 목 틈새 하부 음영 + 윗면 소프트 하이라이트
      const bot = clamp((y - 1.13) / 0.16, 0, 1);
      const side = 1.0 - Math.pow(clamp((Math.abs(x) - 0.30) / 0.14, 0, 1), 2) * 0.20;
      ao = (0.64 + 0.36 * bot) * side;
    } else if (mode === "arm") {
      // 팔걸이 바닥 접지 음영 + 상단 컵홀더 주변 소프트 하이라이트
      const bot = clamp((y - 0.14) / 0.44, 0, 1);
      const down = ny < -0.15 ? 0.55 : 1.0;
      ao = (0.52 + 0.48 * bot) * down;
    }
    const v = clamp(ao, 0.32, 1.0);
    cols[i * 3] = v;
    cols[i * 3 + 1] = v;
    cols[i * 3 + 2] = v;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return geo;
}

/** 실제 영화관 비상구 유도등 텍스처 (백라이트 + 픽토그램 + EXIT · 비상구) */
function makeExitSignTexture({ red = false, aniso = 4 } = {}) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 200;
  const g = c.getContext("2d");
  const W = c.width, H = c.height;

  g.fillStyle = "#101214";
  g.fillRect(0, 0, W, H);

  const pad = 14;
  const grad = g.createRadialGradient(W * 0.5, H * 0.48, 20, W * 0.5, H * 0.5, W * 0.55);
  if (red) {
    grad.addColorStop(0, "#ff4d5a");
    grad.addColorStop(0.65, "#c91c28");
    grad.addColorStop(1, "#7c0f18");
  } else {
    grad.addColorStop(0, "#24c974");
    grad.addColorStop(0.65, "#0e8f4c");
    grad.addColorStop(1, "#08572d");
  }
  g.fillStyle = grad;
  g.fillRect(pad, pad, W - pad * 2, H - pad * 2);

  g.strokeStyle = "rgba(255,255,255,0.42)";
  g.lineWidth = 3;
  g.strokeRect(pad + 6, pad + 6, W - (pad + 6) * 2, H - (pad + 6) * 2);

  g.fillStyle = "#f4fff8";
  g.strokeStyle = "#f4fff8";
  g.lineCap = "round";
  g.lineJoin = "round";
  g.lineWidth = 5;
  g.strokeRect(46, 38, 86, 124);
  g.beginPath(); g.arc(106, 68, 10, 0, Math.PI * 2); g.fill();
  g.lineWidth = 9;
  g.beginPath(); g.moveTo(100, 82); g.lineTo(86, 114); g.stroke();
  g.lineWidth = 7;
  g.beginPath(); g.moveTo(96, 90); g.lineTo(118, 98); g.lineTo(126, 86); g.stroke();
  g.beginPath(); g.moveTo(96, 90); g.lineTo(74, 96); g.lineTo(66, 110); g.stroke();
  g.beginPath(); g.moveTo(86, 114); g.lineTo(108, 128); g.lineTo(114, 152); g.stroke();
  g.beginPath(); g.moveTo(86, 114); g.lineTo(66, 134); g.lineTo(56, 150); g.stroke();

  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = '800 72px "Archivo", "Noto Sans KR", sans-serif';
  g.fillText("EXIT", 316, 86);
  g.font = '700 32px "Noto Sans KR", sans-serif';
  g.fillStyle = "rgba(255,255,255,0.92)";
  g.fillText("비상구", 316, 146);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  return tex;
}

function buildChanelTextures(aniso) {
  const list = [];
  const reg = (t) => { list.push(t); return t; };
  const B = "/watchroom/textures/chanel/";

  const carpetMap    = reg(loadPbrTex(B + "crimson_carpet_albedo.jpg",  { repeat: [1, 1], color: true,  aniso }));
  const carpetNormal = reg(loadPbrTex(B + "crimson_carpet_normal.jpg",  { repeat: [1, 1], color: false, aniso }));
  const carpetRough  = reg(loadPbrTex(B + "crimson_carpet_rough.jpg",   { repeat: [1, 1], color: false, aniso }));
  const carpetAo     = reg(loadPbrTex(B + "crimson_carpet_ao.jpg",      { repeat: [1, 1], color: false, aniso }));

  const wallMap      = reg(loadPbrTex(B + "vault_concrete_albedo.jpg",  { repeat: [1, 1], color: true,  aniso }));
  const wallNormal   = reg(loadPbrTex(B + "vault_concrete_normal.jpg",  { repeat: [1, 1], color: false, aniso }));
  const wallRough    = reg(loadPbrTex(B + "vault_concrete_rough.jpg",   { repeat: [1, 1], color: false, aniso }));
  const wallAo       = reg(loadPbrTex(B + "vault_concrete_ao.jpg",      { repeat: [1, 1], color: false, aniso }));

  // 실제 샤넬 마틀라쎄 퀄팅 가죽 (좌석: 딥 옥스블러드 버건디 퀄팅 가죽 + 박음질 AO, 트라이플래너 UV 정밀 스케일)
  const seatMap      = reg(loadPbrTex(B + "quilted_oxblood_albedo.jpg", { repeat: [0.95, 0.95], color: true,  aniso }));
  const seatNormal   = reg(loadPbrTex(B + "quilted_leather_normal.jpg", { repeat: [0.95, 0.95], color: false, aniso }));
  const seatRough    = reg(loadPbrTex(B + "quilted_leather_rough.jpg",  { repeat: [0.95, 0.95], color: false, aniso }));
  const seatAo       = reg(loadPbrTex(B + "quilted_leather_ao.jpg",     { repeat: [0.95, 0.95], color: false, aniso }));

  const ceilMap      = reg(loadPbrTex(B + "vault_concrete_albedo.jpg",  { repeat: [6, 8],   color: true,  aniso }));
  const ceilNormal   = reg(loadPbrTex(B + "vault_concrete_normal.jpg",  { repeat: [6, 8],   color: false, aniso }));
  const ceilRough    = reg(loadPbrTex(B + "vault_concrete_rough.jpg",   { repeat: [6, 8],   color: false, aniso }));
  const ceilAo       = reg(loadPbrTex(B + "vault_concrete_ao.jpg",      { repeat: [6, 8],   color: false, aniso }));

  // 무대도 사진과 동일한 크림슨 레드 플러시 카펫 마감
  const stageMap     = reg(loadPbrTex(B + "crimson_carpet_albedo.jpg",  { repeat: [10, 2],  color: true,  aniso }));
  const stageNormal  = reg(loadPbrTex(B + "crimson_carpet_normal.jpg",  { repeat: [10, 2],  color: false, aniso }));
  const stageRough   = reg(loadPbrTex(B + "crimson_carpet_rough.jpg",   { repeat: [10, 2],  color: false, aniso }));
  const stageAo      = reg(loadPbrTex(B + "crimson_carpet_ao.jpg",      { repeat: [10, 2],  color: false, aniso }));

  const curtainMap    = reg(loadPbrTex(B + "crimson_canopy_albedo.jpg", { repeat: [2, 2],   color: true,  aniso }));
  const curtainNormal = reg(loadPbrTex(B + "crimson_canopy_normal.jpg", { repeat: [2, 2],   color: false, aniso }));
  const curtainRough  = reg(loadPbrTex(B + "crimson_canopy_rough.jpg",  { repeat: [2, 2],   color: false, aniso }));
  const curtainAo     = reg(loadPbrTex(B + "crimson_canopy_ao.jpg",     { repeat: [2, 2],   color: false, aniso }));

  return {
    carpetMap, carpetNormal, carpetRough, carpetAo,
    wallMap, wallNormal, wallRough, wallAo,
    seatMap, seatNormal, seatRough, seatAo,
    curtainMap, curtainNormal, curtainRough, curtainAo,
    ceilMap, ceilNormal, ceilRough, ceilAo,
    stageMap, stageNormal, stageRough, stageAo,
    dispose() {},
  };
}

function buildThemeTextures(pal, aniso, themeKey = "classic") {
  if (pal && pal.chanel) return buildChanelTextures(aniso);
  const list = [];
  const reg = (t) => { list.push(t); return t; };
  const C = "/watchroom/textures/cinema/";
  const sp = SEAT_MATERIAL_PROFILES[themeKey] || SEAT_MATERIAL_PROFILES.classic;
  const sBase = sp.base || C;
  const sPre = sp.prefix || "velvet_seat";
  const sNrmPre = sp.normalPrefix || sPre;
  const sRep = sp.repeat || [1.0, 1.0];

  // 1024×1024 포토리얼 PBR 4종 맵 (Albedo + NormalGL + Roughness + AmbientOcclusion)
  const carpetMap    = reg(loadPbrTex(C + "cinema_carpet_albedo.jpg", { repeat: [1, 1], color: true,  aniso }));
  const carpetNormal = reg(loadPbrTex(C + "cinema_carpet_normal.jpg", { repeat: [1, 1], color: false, aniso }));
  const carpetRough  = reg(loadPbrTex(C + "cinema_carpet_rough.jpg",  { repeat: [1, 1], color: false, aniso }));
  const carpetAo     = reg(loadPbrTex(C + "cinema_carpet_ao.jpg",     { repeat: [1, 1], color: false, aniso }));

  const wallMap      = reg(loadPbrTex(C + "plaster_wall_albedo.jpg",  { repeat: [1, 1], color: true,  aniso }));
  const wallNormal   = reg(loadPbrTex(C + "plaster_wall_normal.jpg",  { repeat: [1, 1], color: false, aniso }));
  const wallRough    = reg(loadPbrTex(C + "plaster_wall_rough.jpg",   { repeat: [1, 1], color: false, aniso }));
  const wallAo       = reg(loadPbrTex(C + "plaster_wall_ao.jpg",      { repeat: [1, 1], color: false, aniso }));

  // 관별 시그니처 좌석 재질 (벨벳 / 퍼포레이티드 나파 / 풀그레인 가죽 / 헤링본 울)
  const seatMap      = reg(loadPbrTex(sBase + sPre + "_albedo.jpg",    { repeat: sRep, color: true,  aniso }));
  const seatNormal   = reg(loadPbrTex(sBase + sNrmPre + "_normal.jpg", { repeat: sRep, color: false, aniso }));
  const seatRough    = reg(loadPbrTex(sBase + sNrmPre + "_rough.jpg",  { repeat: sRep, color: false, aniso }));
  const seatAo       = reg(loadPbrTex(sBase + sNrmPre + "_ao.jpg",     { repeat: sRep, color: false, aniso }));

  const ceilMap      = reg(loadPbrTex(C + "ceiling_grid_albedo.jpg",  { repeat: [9, 13],  color: true,  aniso }));
  const ceilNormal   = reg(loadPbrTex(C + "ceiling_grid_normal.jpg",  { repeat: [9, 13],  color: false, aniso }));
  const ceilRough    = reg(loadPbrTex(C + "ceiling_grid_rough.jpg",   { repeat: [9, 13],  color: false, aniso }));
  const ceilAo       = reg(loadPbrTex(C + "ceiling_grid_ao.jpg",      { repeat: [9, 13],  color: false, aniso }));

  const stageMap     = reg(loadPbrTex(C + "dark_wood_albedo.jpg",     { repeat: [10, 2],  color: true,  aniso }));
  const stageNormal  = reg(loadPbrTex(C + "dark_wood_normal.jpg",     { repeat: [10, 2],  color: false, aniso }));
  const stageRough   = reg(loadPbrTex(C + "dark_wood_rough.jpg",      { repeat: [10, 2],  color: false, aniso }));
  const stageAo      = reg(loadPbrTex(C + "dark_wood_ao.jpg",         { repeat: [10, 2],  color: false, aniso }));

  const curtainMap    = reg(loadPbrTex(C + "velvet_seat_albedo.jpg",  { repeat: [4, 4],   color: true,  aniso }));
  const curtainNormal = reg(loadPbrTex(C + "velvet_seat_normal.jpg",  { repeat: [4, 4],   color: false, aniso }));
  const curtainRough  = reg(loadPbrTex(C + "velvet_seat_rough.jpg",   { repeat: [4, 4],   color: false, aniso }));
  const curtainAo     = reg(loadPbrTex(C + "velvet_seat_ao.jpg",      { repeat: [4, 4],   color: false, aniso }));

  return {
    carpetMap, carpetNormal, carpetRough, carpetAo,
    wallMap, wallNormal, wallRough, wallAo,
    seatMap, seatNormal, seatRough, seatAo,
    curtainMap, curtainNormal, curtainRough, curtainAo,
    ceilMap, ceilNormal, ceilRough, ceilAo,
    stageMap, stageNormal, stageRough, stageAo,
    dispose() {},
  };
}

function makeSignPlane(title, sub, { w = 4.6, h = 1.0, bg = "#0e0c0a", fg = "#f2e6d0", accent = "#c69c58" } = {}) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = Math.max(160, Math.round(1024 * (h / w)));
  const g = c.getContext("2d");
  const W = c.width, H = c.height;

  // 1) 다크 아노다이징 브론즈 / 브러시드 옵시디언 베이스 + 상단 스포트라이트 그라데이션
  const bgGrad = g.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, "#1c1815");
  bgGrad.addColorStop(0.45, bg);
  bgGrad.addColorStop(1, "#070606");
  g.fillStyle = bgGrad;
  g.fillRect(0, 0, W, H);

  // 2) 가로 미세 브러시드 메탈 결
  g.fillStyle = "rgba(255,255,255,0.022)";
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  g.fillStyle = "rgba(0,0,0,0.12)";
  for (let y = 1; y < H; y += 4) g.fillRect(0, y, W, 1);

  // 3) 중앙 상단 은은한 갤러리 조명 광택
  const sheen = g.createRadialGradient(W * 0.5, H * 0.12, 10, W * 0.5, H * 0.25, W * 0.55);
  sheen.addColorStop(0, "rgba(255,232,190,0.14)");
  sheen.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = sheen;
  g.fillRect(0, 0, W, H);

  // 4) 이중 헤어라인 브라스 인레이 테두리 + 모서리 브라스 리벳 4개
  g.strokeStyle = "rgba(206,166,104,0.68)";
  g.lineWidth = 3;
  g.strokeRect(18, 16, W - 36, H - 32);
  g.strokeStyle = "rgba(206,166,104,0.24)";
  g.lineWidth = 1.5;
  g.strokeRect(26, 24, W - 52, H - 48);
  for (const [rx, ry] of [[38, 36], [W - 38, 36], [38, H - 36], [W - 38, H - 36]]) {
    const rg = g.createRadialGradient(rx - 2, ry - 2, 1, rx, ry, 7);
    rg.addColorStop(0, "#f5d79c");
    rg.addColorStop(0.6, "#9c7438");
    rg.addColorStop(1, "#2a1e0e");
    g.fillStyle = rg;
    g.beginPath(); g.arc(rx, ry, 6.5, 0, Math.PI * 2); g.fill();
  }

  // 5) 음각 그림자 + Archivo / Noto Sans KR 볼드 타이포그래피
  g.textAlign = "center";
  g.textBaseline = "middle";
  const titleSize = sub ? Math.round(H * 0.30) : Math.round(H * 0.42);
  g.font = `800 ${titleSize}px 'Archivo', 'Noto Sans KR', sans-serif`;
  g.shadowColor = "rgba(0,0,0,0.75)";
  g.shadowBlur = 8;
  g.shadowOffsetY = 3;
  g.fillStyle = fg;
  g.fillText(title, W / 2, sub ? H * 0.42 : H * 0.52);

  if (sub) {
    g.shadowBlur = 4;
    g.shadowOffsetY = 2;
    g.fillStyle = accent;
    g.font = `700 ${Math.round(H * 0.145)}px 'Archivo', 'Noto Sans KR', sans-serif`;
    g.fillText(sub, W / 2, H * 0.74);
  }
  g.shadowColor = "transparent";

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  // 3D 브러시드 브라스 베젤 프레임 + 리세스드 메탈 명판
  const grp = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xb88e4c, roughness: 0.28, metalness: 0.86, envMapIntensity: 1.2 });
  const faceMat = new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.36, metalness: 0.32, envMapIntensity: 0.75,
    emissive: new THREE.Color(0x221a12), emissiveMap: tex, emissiveIntensity: 0.28,
  });
  const backing = new THREE.Mesh(new THREE.BoxGeometry(w + 0.10, h + 0.10, 0.08), frameMat);
  backing.position.z = -0.04;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), faceMat);
  face.position.z = 0.004;
  grp.add(backing, face);
  grp.userData.faceMat = faceMat;
  return grp;
}

/* ──────────────────────────── 글자 스프라이트 ──────────────────────────── */
function textSprite(text, { font = "700 30px 'Archivo', 'Noto Sans KR', sans-serif", color = "#fff", bg = "rgba(0,0,0,.55)", pad = 14, maxW = 420, lines = 1, scale = 0.0052 } = {}) {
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
    applySeatLayout(this.themeKey);
    this.screen = { ...(this.pal.sphere ? SCREEN_SPHERE : this.pal.imax ? SCREEN_IMAX : SCREEN_169) };

    this.avatars = new Map();
    this.occupied = new Map();
    this.hoverSeat = -1;
    this.hoverLp = false;
    this.lpPlaying = false;
    this.lpMeshes = [];
    this.lpPos = { x: 3.2, z: 52.2 };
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
    r.toneMappingExposure = 1.06;
    r.shadowMap.enabled = !mobile;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false; // 정적 극장 그림자 1회 베이크(매 프레임 섀도우 패스 0ms!)
    r.shadowMap.needsUpdate = true;
    this.renderer = r;
    this.maxAniso = Math.min(4, r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 4);

    this.cssRenderer = new CSS3DRenderer({ element: o.cssHost });
    this.scene = new THREE.Scene();
    const initProf = LIGHTING_PROFILES[this.themeKey] || LIGHTING_PROFILES.classic;
    this.lightProf = initProf;
    this.scene.fog = new THREE.FogExp2(initProf.fogColor, initProf.fogDensity);
    this.cssScene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, 1, 0.08, 220);
    this.camera.rotation.order = "YXZ";
    this.baseFov = 68;

    this.me = { x: 0, z: 26.6, yaw: 0, pitch: -0.06, seat: -1, jy: 0, vy: 0 };
    this.baseCamY = groundY(26.6) + EYE_STAND;
    this.cam = new THREE.Vector3(0, this.baseCamY, 26.6);

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    this.envRT = buildCinemaEnvMap(r, this.pal);
    if (this.envRT) this.scene.environment = this.envRT.texture;
    this.glowSpriteTex = makeGlowSpriteTex();
    this.sconceWashTex = makeSconceWashTex();
    this.beamTex = makeBeamTex();
    this.downlightTex = makeDownlightTex();
    // 실시간 영상 프레임 색·밝기 샘플러 (스크린 반사광 동적 동기화)
    this._sampCanvas = document.createElement("canvas");
    this._sampCanvas.width = 16;
    this._sampCanvas.height = 9;
    this._sampCtx = this._sampCanvas.getContext("2d", { willReadFrequently: true });
    this._sampLast = 0;
    this._dynScr = {
      c: new THREE.Color(initProf.screenC),
      l: new THREE.Color(initProf.screenL),
      r: new THREE.Color(initProf.screenR),
      t: new THREE.Color(initProf.screenC),
      lum: 1.0,
      tgtC: new THREE.Color(initProf.screenC),
      tgtL: new THREE.Color(initProf.screenL),
      tgtR: new THREE.Color(initProf.screenR),
      tgtT: new THREE.Color(initProf.screenC),
      tgtLum: 1.0,
    };
    this.floorSpillTex = makeFloorSpillTex();
    this.underStepGlowTex = makeUnderStepGlowTex();
    this.tex = buildThemeTextures(this.pal, this.maxAniso, this.themeKey);
    this._build();
    this._buildCafeLounge();
    this._applyScreenLayout();
    this._forceDimSync = true;
    this._applyDim(0.016);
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

    const lp = this.lightProf || LIGHTING_PROFILES.classic;
    this.ambient = new THREE.AmbientLight(0xdce2f0, lp.ambOn);
    this.hemi = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, lp.hemiOn);
    // 그림자를 드리우는 주 건축 키 라이트 (좌석·팔걸이·계단에 자연스러운 접촉 음영 형성)
    this.dirLight = new THREE.DirectionalLight(lp.keyColor, lp.keyOn);
    this.dirLight.position.set(3, 25, -18);
    this.dirLight.target.position.set(0, 4.5, 8);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.left = -22;
    this.dirLight.shadow.camera.right = 22;
    this.dirLight.shadow.camera.top = 24;
    this.dirLight.shadow.camera.bottom = -20;
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 72;
    this.dirLight.shadow.bias = -0.0006;
    this.dirLight.shadow.normalBias = 0.04;
    scene.add(this.ambient, this.hemi, this.dirLight, this.dirLight.target);
    this.glowMats = [];
    this.dimFixedMats = [];
    this.dimSignMats = [];
    this.chanelLights = [];
    this.loungeLights = [];

    // 최적화된 시네마 스크린 반사광 3-포인트 리그 (중앙 키·천장 통합 + 좌/우 스테레오 벽면 림)
    this.glow = new THREE.PointLight(lp.screenC, lp.glowOn, 88, 1.42);
    this.glow.position.set(0, this.screen.y + 1.4, this.screen.z + 7.6);
    this.glowL = new THREE.PointLight(lp.screenL, lp.sideOn, 58, 1.58);
    this.glowL.position.set(-11.5, this.screen.y - 0.6, this.screen.z + 6.4);
    this.glowR = new THREE.PointLight(lp.screenR, lp.sideOn, 58, 1.58);
    this.glowR.position.set(11.5, this.screen.y - 0.6, this.screen.z + 6.4);
    this.ceilBounce = null;
    scene.add(this.glow, this.glowL, this.glowR);

    // 벽등 포인트 라이트 최적화 (8개 → 4개 + 18개 IES 워시 평면 조합으로 GPU 셰이더 부하 대폭 절감)
    this.sconceLights = [];
    for (const sx of [-1, 1]) {
      for (const z of [-7, 13]) {
        const pl = new THREE.PointLight(pal.light, lp.sconceOn * 1.18, 30, 1.68);
        pl.position.set(sx * (ROOM.xMax - 1.35), groundY(z) + 5.0, z);
        scene.add(pl);
        this.sconceLights.push(pl);
      }
    }

    const floorW = ROOM.xMax - ROOM.xMin;
    const depth = ROOM.zMax - ROOM.zMin;
    const midZ = (ROOM.zMax + ROOM.zMin) / 2;

    const isCh = !!pal.chanel;
    this.matCarpet = new THREE.MeshStandardMaterial({
      color: isCh ? 0xffffff : pal.carpet,
      map: tex.carpetMap, normalMap: tex.carpetNormal, normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: tex.carpetRough, aoMap: tex.carpetAo, aoMapIntensity: 0.72,
      roughness: 0.94, metalness: 0.01, envMapIntensity: 0.24,
    });
    this.matWall = new THREE.MeshStandardMaterial({
      color: isCh ? 0xffffff : pal.wall,
      map: tex.wallMap, normalMap: tex.wallNormal, normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: tex.wallRough, aoMap: tex.wallAo, aoMapIntensity: 0.82,
      roughness: 0.94, metalness: 0.01, envMapIntensity: 0.18,
    });
    this.matCeil = new THREE.MeshStandardMaterial({
      color: isCh ? 0xffffff : 0x7a7e88,
      map: tex.ceilMap, normalMap: tex.ceilNormal, normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: tex.ceilRough || null, aoMap: tex.ceilAo || null, aoMapIntensity: 0.85,
      roughness: 0.94, metalness: 0.04, envMapIntensity: 0.22,
    });
    this.matStage = new THREE.MeshStandardMaterial({
      color: isCh ? 0xffffff : pal.stage,
      map: tex.stageMap, normalMap: tex.stageNormal, normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: tex.stageRough, aoMap: tex.stageAo, aoMapIntensity: 0.65,
      roughness: isCh ? 0.92 : 0.46, metalness: isCh ? 0.02 : 0.08, envMapIntensity: isCh ? 0.26 : 0.72,
    });
    this.matCurtain = new THREE.MeshStandardMaterial({
      color: isCh ? 0xffffff : pal.curtain,
      map: tex.curtainMap, normalMap: tex.curtainNormal, normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: tex.curtainRough, aoMap: tex.curtainAo, aoMapIntensity: 0.75,
      roughness: 0.88, metalness: 0.02, envMapIntensity: 0.30,
    });
    const C_TEX = "/watchroom/textures/cinema/";
    const brushedMap   = loadPbrTex(C_TEX + "brushed_metal_albedo.jpg", { repeat: [1, 3], color: true,  aniso: this.maxAniso });
    const brushedNorm  = loadPbrTex(C_TEX + "brushed_metal_normal.jpg", { repeat: [1, 3], color: false, aniso: this.maxAniso });
    const brushedRough = loadPbrTex(C_TEX + "brushed_metal_rough.jpg",  { repeat: [1, 3], color: false, aniso: this.maxAniso });
    const brushedAo    = loadPbrTex(C_TEX + "brushed_metal_ao.jpg",     { repeat: [1, 3], color: false, aniso: this.maxAniso });
    this._brushedPbr = { map: brushedMap, normalMap: brushedNorm, roughnessMap: brushedRough, aoMap: brushedAo };
    this.matAccentMetal = new THREE.MeshStandardMaterial({
      color: pal.accent,
      map: brushedMap, normalMap: brushedNorm, normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: brushedRough, aoMap: brushedAo, aoMapIntensity: 0.45,
      roughness: 0.34, metalness: 0.85, envMapIntensity: 1.15,
    });

    // 상영관별 동적 계단·유도등 그룹 (테마 전환 시 좌석 배치와 함께 자동 재구성)
    this.stepStripMat = new THREE.MeshBasicMaterial({ color: pal.accent });
    this.glowMats.push({ m: this.stepStripMat, base: new THREE.Color(pal.accent), low: 0.0, kind: "accent" });
    this.stepGroup = new THREE.Group();
    scene.add(this.stepGroup);
    this._rebuildSteps();

    const m4 = new THREE.Matrix4();

    // 일반 직사각형 극장 외피 (스피어 돔 시네마 선택 시 숨기고 원형 돔 아키텍처로 전환)
    this.boxShellGroup = new THREE.Group();
    scene.add(this.boxShellGroup);

    const slab = (w, h, d, x, y, z, m, parent = scene) => {
      const geo = (m === this.matWall) ? makeWorldBoxGeo(w, h, d, 4.4, 4.4)
                : (m === this.matCarpet) ? makeWorldBoxGeo(w, h, d, 2.4, 2.4)
                : new THREE.BoxGeometry(w, h, d);
      const b = new THREE.Mesh(geo, m);
      b.position.set(x, y, z);
      if (m === this.matWall || m === this.matCarpet || m === this.matStage) b.receiveShadow = true;
      parent.add(b);
      return b;
    };
    slab(0.5, ROOM.h, depth, ROOM.xMin - 0.25, ROOM.h / 2, midZ, this.matWall, this.boxShellGroup);
    slab(0.5, ROOM.h, depth, ROOM.xMax + 0.25, ROOM.h / 2, midZ, this.matWall, this.boxShellGroup);
    slab(floorW + 1.0, ROOM.h, 0.5, 0, ROOM.h / 2, ROOM.zMin - 0.25, this.matWall, this.boxShellGroup);
    slab(floorW + 1.0, 0.5, depth + 1.0, 0, ROOM.h + 0.25, midZ, this.matCeil, this.boxShellGroup);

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
    const doorFrameDark = new THREE.MeshStandardMaterial({
      color: 0x1b1918, map: brushedMap, normalMap: brushedNorm, normalScale: new THREE.Vector2(0.3, 0.3),
      roughnessMap: brushedRough, roughness: 0.48, metalness: 0.62, envMapIntensity: 0.85,
    });
    const doorWoodAlb = loadPbrTex(C_TEX + "dark_wood_albedo.jpg", { repeat: [1, 1], color: true,  aniso: this.maxAniso });
    const doorWoodNrm = loadPbrTex(C_TEX + "dark_wood_normal.jpg", { repeat: [1, 1], color: false, aniso: this.maxAniso });
    const doorWoodRgh = loadPbrTex(C_TEX + "dark_wood_rough.jpg",  { repeat: [1, 1], color: false, aniso: this.maxAniso });
    const doorWoodAo  = loadPbrTex(C_TEX + "dark_wood_ao.jpg",     { repeat: [1, 1], color: false, aniso: this.maxAniso });
    const doorWalnutMat = new THREE.MeshStandardMaterial({
      color: 0xdccbb8,
      map: doorWoodAlb, normalMap: doorWoodNrm, normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: doorWoodRgh, aoMap: doorWoodAo, aoMapIntensity: 0.6,
      roughness: 0.44, metalness: 0.06, envMapIntensity: 0.75,
    });
    const doorMoldMat = new THREE.MeshStandardMaterial({
      color: 0x9c8876,
      map: doorWoodAlb, normalMap: doorWoodNrm, normalScale: new THREE.Vector2(0.78, 0.78),
      roughnessMap: doorWoodRgh, aoMap: doorWoodAo, aoMapIntensity: 0.65,
      roughness: 0.52, metalness: 0.06, envMapIntensity: 0.60,
    });
    const doorBrassMat = new THREE.MeshStandardMaterial({
      color: 0xc8a060,
      map: brushedMap, normalMap: brushedNorm, normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: brushedRough, aoMap: brushedAo, aoMapIntensity: 0.4,
      roughness: 0.26, metalness: 0.90, envMapIntensity: 1.35,
    });
    const sillMat = new THREE.MeshStandardMaterial({
      color: 0x26211e, map: brushedMap, normalMap: brushedNorm, normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: brushedRough, roughness: 0.40, metalness: 0.55, envMapIntensity: 0.85,
    });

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
      if (signOut.userData.faceMat) this.dimSignMats.push({ m: signOut.userData.faceMat, baseEmissive: 0.28 });
      scene.add(signOut);

      // 라운지 쪽 간판: "THEATER"
      const signIn = makeSignPlane("THEATER", "", { w: 2.8, h: 0.68, bg: "#12100f", fg: "#e8d5b5", accent: "#a88248" });
      signIn.position.set(dx, doorTopY + 0.66, ROOM.zMax + 0.56);
      scene.add(signIn);
    }

    // 옆벽: 모던 수평 어쿠스틱 릴리프 바 (벽등 +5.49 · 측면 스피커 +6.42 상단 위로 1m 이상 안전 이격)
    this._stripSpecs = [
      [-14.0, 12.6, 5.2], [-8.0, 14.2, 6.4], [-1.5, 11.4, 7.2], [5.8, 13.6, 5.6], [12.5, 15.4, 6.2],
      [-12.5, 9.2, 4.6],  [-4.2, 8.6, 5.8],  [3.4, 10.2, 6.8],  [10.2, 12.0, 5.2], [17.0, 14.0, 5.8],
      [-6.5, 16.4, 5.4],  [1.2, 15.8, 6.0],  [8.4, 17.2, 5.0],  [-15.2, 15.2, 4.4],
    ];
    const stripGeo = new THREE.BoxGeometry(0.14, 0.24, 1.0);
    this.wallPanelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.wallMap, normalMap: tex.wallNormal, normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: tex.wallRough, aoMap: tex.wallAo, aoMapIntensity: 0.72,
      roughness: 0.90, metalness: 0.04, envMapIntensity: 0.24,
    });
    this.wallPanels = new THREE.InstancedMesh(stripGeo, this.wallPanelMat, 2 * this._stripSpecs.length);
    this.boxShellGroup.add(this.wallPanels);
    this._paintWallPanels();

    // 하부 다크 월넛 웨인스코팅 몰딩 & 좌우 앞쪽 원목 비상구 문 (무대 끝선 z=-20.40 및 첫 벽등 z=-16.40 과 비충돌 배치 z=-18.55!)
    this._woodDadoMat = new THREE.MeshStandardMaterial({
      map: doorWoodAlb, normalMap: doorWoodNrm, normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: doorWoodRgh, aoMap: doorWoodAo, aoMapIntensity: 0.65,
      roughness: 0.46, metalness: 0.06, envMapIntensity: 0.65,
    });
    this._doorFrameDark = doorFrameDark;
    const exitDoorMat = new THREE.MeshStandardMaterial({
      map: doorWoodAlb, normalMap: doorWoodNrm, normalScale: new THREE.Vector2(0.84, 0.84),
      roughnessMap: doorWoodRgh, aoMap: doorWoodAo, aoMapIntensity: 0.65,
      roughness: 0.44, metalness: 0.06, envMapIntensity: 0.68,
    });
    const steelBarMat = new THREE.MeshStandardMaterial({
      color: 0xd0d4dc, map: brushedMap, normalMap: brushedNorm, normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: brushedRough, aoMap: brushedAo, aoMapIntensity: 0.35,
      roughness: 0.22, metalness: 0.92, envMapIntensity: 1.35,
    });
    const exitHousingMat = new THREE.MeshStandardMaterial({
      color: 0x16181c, map: brushedMap, normalMap: brushedNorm, normalScale: new THREE.Vector2(0.25, 0.25),
      roughnessMap: brushedRough, roughness: 0.40, metalness: 0.70, envMapIntensity: 0.85,
    });
    const exitGreenTex = makeExitSignTexture({ red: false, aniso: this.maxAniso });
    const exitGreenFaceMat = new THREE.MeshBasicMaterial({ map: exitGreenTex, color: 0xffffff });
    this.dimFixedMats.push({ m: exitGreenFaceMat, base: new THREE.Color(0xffffff) });
    this.stdArchGroup = new THREE.Group();
    this.stdExitParts = [];
    for (const sx of [-1, 1]) {
      const zExit = -18.55; // 무대 z=-20.40 에서 +0.84m, 첫 벽등 z=-16.40 에서 -1.10m 완전 분리!
      const exitGrp = new THREE.Group();
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.16, 1.62), exitDoorMat);
      door.position.set(sx * (ROOM.xMax - 0.08), 1.60, zExit);
      const topTrim = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.14, 1.86), doorFrameDark);
      topTrim.position.set(sx * (ROOM.xMax - 0.10), 3.25, zExit);
      const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.20, 3.20, 0.12), doorFrameDark);
      jambL.position.set(sx * (ROOM.xMax - 0.10), 1.60, zExit - 0.87);
      const jambR = new THREE.Mesh(new THREE.BoxGeometry(0.20, 3.20, 0.12), doorFrameDark);
      jambR.position.set(sx * (ROOM.xMax - 0.10), 1.60, zExit + 0.87);
      const kick = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.26, 1.54), steelBarMat);
      kick.position.set(sx * (ROOM.xMax - 0.16), 0.15, zExit);
      const panicBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 1.18), steelBarMat);
      panicBar.position.set(sx * (ROOM.xMax - 0.20), 1.22, zExit);

      const signCase = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.34, 0.86), exitHousingMat);
      signCase.position.set(sx * (ROOM.xMax - 0.12), 3.66, zExit);
      const signFace = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.30), exitGreenFaceMat);
      signFace.position.set(sx * (ROOM.xMax - 0.175), 3.66, zExit);
      signFace.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;

      exitGrp.add(door, topTrim, jambL, jambR, kick, panicBar, signCase, signFace);
      this.stdArchGroup.add(exitGrp);
      this.stdExitParts.push(exitGrp);
    }
    this.woodDadoGroup = new THREE.Group();
    this.stdArchGroup.add(this.woodDadoGroup);
    this.stdArchGroup.visible = !pal.chanel;
    scene.add(this.stdArchGroup);

    // 건축용 플루티드 알라바스터 유리 벽등 (비상구 z=-18.55 와 1.1m 이상 분리된 z=-16.4 부터 9기 배치)
    const sconceCount = 9;
    this._sconceCount = sconceCount;
    const sconceGlassMap  = loadPbrTex(C_TEX + "sconce_glass_albedo.jpg", { repeat: [1, 1], color: true,  aniso: this.maxAniso });
    const sconceGlassNorm = loadPbrTex(C_TEX + "sconce_glass_normal.jpg", { repeat: [1, 1], color: false, aniso: this.maxAniso });
    const sconceGeo = new THREE.CylinderGeometry(0.085, 0.085, 2.08, 16, 1, false);
    this.sconceMat = new THREE.MeshStandardMaterial({
      color: pal.sconce,
      map: sconceGlassMap,
      normalMap: sconceGlassNorm,
      normalScale: new THREE.Vector2(1.05, 1.05),
      emissive: new THREE.Color(pal.sconce),
      emissiveMap: sconceGlassMap,
      emissiveIntensity: 1.08,
      roughness: 0.24,
      metalness: 0.05,
      envMapIntensity: 0.90,
    });
    this.glowMats.push({ m: this.sconceMat, base: new THREE.Color(pal.sconce), low: 0.0, kind: "sconce" });
    this.sconceMesh = new THREE.InstancedMesh(sconceGeo, this.sconceMat, 2 * sconceCount);

    const backplateGeo = new THREE.BoxGeometry(0.10, 2.28, 0.28);
    const capGeo = new THREE.BoxGeometry(0.24, 0.09, 0.26);
    this.bracketMesh = new THREE.InstancedMesh(backplateGeo, this.matAccentMetal, 2 * sconceCount);
    this.capsMesh = new THREE.InstancedMesh(capGeo, this.matAccentMetal, 4 * sconceCount);
    this.boxShellGroup.add(this.bracketMesh, this.capsMesh, this.sconceMesh);

    // 연속 광학 IES 벽면 라이트 워시 — 칼선 없이 부드러운 타원·벨(bell) 광속으로 어쿠스틱 벽면에 스며듦
    const washGeo = new THREE.PlaneGeometry(4.6, 8.2);
    this.sconceWashMat = new THREE.MeshBasicMaterial({
      map: this.sconceWashTex,
      color: pal.sconce,
      transparent: true,
      opacity: lp.washOn * 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.glowMats.push({ m: this.sconceWashMat, base: new THREE.Color(pal.sconce), low: 0.0, kind: "sconce" });
    this.sconceWashMesh = new THREE.InstancedMesh(washGeo, this.sconceWashMat, 2 * sconceCount);
    this.boxShellGroup.add(this.sconceWashMesh);

    // 유리관 바로 주위의 정밀 광학 블룸 (과한 뭉개짐 대신 또렷한 실사 헤일로)
    this.sconceHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: pal.sconce, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    this.glowMats.push({ m: this.sconceHaloMat, base: new THREE.Color(pal.sconce), low: 0.0, kind: "sconce" });
    this.sconceHalos = [];
    for (let k = 0; k < 2 * sconceCount; k++) {
      const halo = new THREE.Sprite(this.sconceHaloMat);
      halo.scale.set(1.85, 3.3, 1);
      this.boxShellGroup.add(halo);
      this.sconceHalos.push(halo);
    }
    this._buildSpeakers3D();
    this._updateSideWallFixtures();
    this._buildChanelArchitecture();
    this._buildSphereArchitecture();

    // 스크린 어셈블리 (16:9 ↔ 1.43:1 IMAX GT 실시간 전환 가능하도록 단위 기하 + 스케일 구성)
    this.hole = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0, blending: THREE.NoBlending, side: THREE.DoubleSide, fog: false }),
    );
    scene.add(this.hole);

    // 화면비 불일치 시 위·아래(레터박스) 및 좌·우(필러박스)를 완전한 순수 검은색(#000000)으로 채우는 매트 배경
    this.vscreenMatte = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false, fog: false }),
    );
    this.vscreenMatte.visible = false;
    scene.add(this.vscreenMatte);

    this.vscreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }),
    );
    this.vscreen.visible = false;
    scene.add(this.vscreen);
    this.vtex = null;
    this.vel = null;

    // 3D 스크린 표면 자막 투사 레이어 (유튜브 CSS3D · 로컬 파일/스트리밍 WebGL 모두 위로 정확히 합성)
    this.subCanvas = document.createElement("canvas");
    this.subCanvas.width = 2048;
    this.subCanvas.height = 484;
    this.subCtx = this.subCanvas.getContext("2d");
    this.subTex = new THREE.CanvasTexture(this.subCanvas);
    this.subTex.colorSpace = THREE.SRGBColorSpace;
    this.subTex.minFilter = THREE.LinearFilter;
    this.subTex.magFilter = THREE.LinearFilter;
    this.subTex.generateMipmaps = false;
    this.subPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.subTex,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    this.subPlane.visible = false;
    this.subPlane.renderOrder = 20;
    scene.add(this.subPlane);
    if (this.sphereSubMesh && this.sphereSubMesh.material) {
      this.sphereSubMesh.material.map = this.subTex;
      this.sphereSubMesh.material.needsUpdate = true;
    }
    this._subState = { key: "", lines: [], size: 24 };

    this.screenBack = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    scene.add(this.screenBack);

    const frameMat = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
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

    // 무대 앞단 (황동 노징을 무대 앞모서리 z=-20.36 바깥에 밀착해 Z-fighting·관통 제거)
    slab(floorW, 0.36, 4.6, 0, 0.18, ROOM.zMin + 2.3, this.matStage, this.boxShellGroup);
    slab(floorW, 0.045, 0.075, 0, 0.365, ROOM.zMin + 4.64, this.matAccentMetal, this.boxShellGroup);

    // 양옆 대형 벨벳 커튼 (무대 상판 y=0.36 위에 정확히 안착해 바닥 관통 0%)
    const curtPerSide = 8;
    const curtH = ROOM.h - 1.56;
    const curtGeo = new THREE.CylinderGeometry(0.42, 0.42, curtH, 12, 1, false, 0, Math.PI);
    this.curtMesh = new THREE.InstancedMesh(curtGeo, this.matCurtain, 2 * curtPerSide);
    const dummy = new THREE.Object3D();
    let ci = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < curtPerSide; i++) {
        const cx = sx * (SCREEN_169.w / 2 + 0.95 + i * 0.52);
        dummy.position.set(cx, 0.36 + curtH / 2, ROOM.zMin + 0.55);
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
    this.dotMat = new THREE.PointsMaterial({
      color: pal.sconce, map: this.downlightTex, size: 0.72, sizeAttenuation: true,
      transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    this.glowMats.push({ m: this.dotMat, base: new THREE.Color(pal.sconce), low: 0.0, kind: "sconce" });
    this.boxShellGroup.add(new THREE.Points(dg, this.dotMat));

    // 영사실 부스 & 유리창 (뒷벽 상단)
    slab(6.4, 2.4, 0.2, 0, ROOM.h - 4.4, ROOM.zMax - 0.08, new THREE.MeshBasicMaterial({ color: 0x000000 }));
    this.boothGlassMat = new THREE.MeshBasicMaterial({ color: 0xaac8ff, transparent: true, opacity: 0.22 });
    const boothGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.5),
      this.boothGlassMat,
    );
    boothGlass.position.set(0, ROOM.h - 4.4, ROOM.zMax - 0.2);
    boothGlass.rotation.y = Math.PI;
    scene.add(boothGlass);

    this._buildSeats();

    // 영사기 볼류메트릭 빛줄기(광속 콘) 비활성화 — 화면 시야 방해 제거
    this.beam = null;

    // CSS3D 스크린
    this.cssObj = new CSS3DObject(this.o.screenEl);
    this.cssScene.add(this.cssObj);
  }

  /* ── 실사풍 1024px PBR 재즈바 / 바이닐 라운지 (z = 29.3..54.0) ── */
  _buildCafeLounge() {
    const rootScene = this.scene;
    const scene = new THREE.Group();
    this.loungeGroup = scene;
    rootScene.add(scene);
    const fy = LOUNGE_FLOOR_Y;
    const lw = LOUNGE.xMax - LOUNGE.xMin;
    const zStart = ROOM.zMax + 0.50;
    const zEnd = LOUNGE.zMax;
    const ld = zEnd - zStart;
    const midZ = (zStart + zEnd) / 2;
    const ceilY = fy + LOUNGE.h;
    const aniso = this.maxAniso;
    const L = "/watchroom/textures/lounge/";
    const C = "/watchroom/textures/chanel/";

    const slab = (w, h, d, x, y, z, m) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      scene.add(b);
      return b;
    };

    // 1. 1024×1024 포토리얼 PBR 물리 재질 (헤리티지 벽돌 · 네로 마르퀴나 골드 대리석 · 훈제 월넛 · 퀄팅 가죽 + AO/Clearcoat/Sheen)
    const bp = this._brushedPbr || {};
    const brickMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(L + "brick_albedo.jpg", { repeat: [7, 2.6], color: true, aniso }),
      normalMap: loadPbrTex(L + "brick_normal.jpg", { repeat: [7, 2.6], color: false, aniso }),
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: loadPbrTex(L + "brick_rough.jpg", { repeat: [7, 2.6], color: false, aniso }),
      aoMap: loadPbrTex(L + "brick_ao.jpg", { repeat: [7, 2.6], color: false, aniso }),
      aoMapIntensity: 0.85,
      roughness: 0.92, metalness: 0.02, envMapIntensity: 0.28,
    });
    const walnutMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(L + "walnut_albedo.jpg", { repeat: [3, 2], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.jpg", { repeat: [3, 2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: loadPbrTex(L + "walnut_rough.jpg", { repeat: [3, 2], color: false, aniso }),
      aoMap: loadPbrTex(L + "walnut_ao.jpg", { repeat: [3, 2], color: false, aniso }),
      aoMapIntensity: 0.62,
      roughness: 0.42, metalness: 0.06, envMapIntensity: 0.82,
    });
    const walnutDarkMat = new THREE.MeshStandardMaterial({
      color: 0xbda898,
      map: loadPbrTex(L + "walnut_albedo.jpg", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.jpg", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: loadPbrTex(L + "walnut_rough.jpg", { repeat: [1, 1], color: false, aniso }),
      aoMap: loadPbrTex(L + "walnut_ao.jpg", { repeat: [1, 1], color: false, aniso }),
      aoMapIntensity: 0.62,
      roughness: 0.46, metalness: 0.06, envMapIntensity: 0.70,
    });
    const pillarWalnutMat = new THREE.MeshStandardMaterial({
      color: 0xb69e8a,
      map: loadPbrTex(L + "walnut_albedo.jpg", { repeat: [1, 3], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.jpg", { repeat: [1, 3], color: false, aniso }),
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: loadPbrTex(L + "walnut_rough.jpg", { repeat: [1, 3], color: false, aniso }),
      aoMap: loadPbrTex(L + "walnut_ao.jpg", { repeat: [1, 3], color: false, aniso }),
      aoMapIntensity: 0.62,
      roughness: 0.44, metalness: 0.06, envMapIntensity: 0.72,
    });
    const marbleMat = new THREE.MeshPhysicalMaterial({
      map: loadPbrTex(L + "marble_albedo.jpg", { repeat: [1.5, 4.5], color: true, aniso }),
      normalMap: loadPbrTex(L + "marble_normal.jpg", { repeat: [1.5, 4.5], color: false, aniso }),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: loadPbrTex(L + "marble_rough.jpg", { repeat: [1.5, 4.5], color: false, aniso }),
      aoMap: loadPbrTex(L + "marble_ao.jpg", { repeat: [1.5, 4.5], color: false, aniso }),
      aoMapIntensity: 0.45,
      roughness: 0.20, metalness: 0.08, clearcoat: 0.90, clearcoatRoughness: 0.08, envMapIntensity: 1.35,
    });
    const blackLeatherMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(C + "quilted_black_albedo.jpg", { repeat: [8, 1.4], color: true, aniso }),
      normalMap: loadPbrTex(C + "quilted_leather_normal.jpg", { repeat: [8, 1.4], color: false, aniso }),
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: loadPbrTex(C + "quilted_leather_rough.jpg", { repeat: [8, 1.4], color: false, aniso }),
      aoMap: loadPbrTex(C + "quilted_leather_ao.jpg", { repeat: [8, 1.4], color: false, aniso }),
      aoMapIntensity: 0.82,
      roughness: 0.44, metalness: 0.10, envMapIntensity: 0.95,
    });
    const blackIronMat = new THREE.MeshStandardMaterial({
      color: 0x1c1e22, map: bp.map || null, normalMap: bp.normalMap || null, normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: bp.roughnessMap || null, roughness: 0.40, metalness: 0.78, envMapIntensity: 0.92,
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce0e6, roughness: 0.14, metalness: 0.96, envMapIntensity: 1.45 });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc99c56, map: bp.map || null, normalMap: bp.normalMap || null, normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: bp.roughnessMap || null, roughness: 0.24, metalness: 0.90, envMapIntensity: 1.35,
    });
    const ceilDarkMat = new THREE.MeshStandardMaterial({
      color: 0x181513,
      map: loadPbrTex("/watchroom/textures/cinema/plaster_wall_albedo.jpg", { repeat: [8, 6], color: true, aniso }),
      normalMap: loadPbrTex("/watchroom/textures/cinema/plaster_wall_normal.jpg", { repeat: [8, 6], color: false, aniso }),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: loadPbrTex("/watchroom/textures/cinema/plaster_wall_rough.jpg", { repeat: [8, 6], color: false, aniso }),
      aoMap: loadPbrTex("/watchroom/textures/cinema/plaster_wall_ao.jpg", { repeat: [8, 6], color: false, aniso }),
      aoMapIntensity: 0.65,
      roughness: 0.94, metalness: 0.03,
    });
    const velvetStageMat = new THREE.MeshStandardMaterial({
      color: 0x45151c,
      map: loadPbrTex("/watchroom/textures/cinema/velvet_seat_albedo.jpg", { repeat: [4, 4], color: true, aniso }),
      normalMap: loadPbrTex("/watchroom/textures/cinema/velvet_seat_normal.jpg", { repeat: [4, 4], color: false, aniso }),
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: loadPbrTex("/watchroom/textures/cinema/velvet_seat_rough.jpg", { repeat: [4, 4], color: false, aniso }),
      aoMap: loadPbrTex("/watchroom/textures/cinema/velvet_seat_ao.jpg", { repeat: [4, 4], color: false, aniso }),
      aoMapIntensity: 0.72,
      roughness: 0.88, metalness: 0.02, envMapIntensity: 0.30,
    });
    const amberGlowMat = new THREE.MeshBasicMaterial({ color: 0xffc070 });
    const warmBulbMat = new THREE.MeshBasicMaterial({ color: 0xffd99e });
    const warmHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xffb862, transparent: true, opacity: 0.36,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });

    // 2. 바닥 · 천장 · 벽체 (극장 카펫과 동일한 2.4m 월드 UV로 완벽히 이어짐)
    const loungeFloor = new THREE.Mesh(makeWorldBoxGeo(lw, 0.35, ld, 2.4, 2.4), this.matCarpet);
    loungeFloor.position.set(0, fy - 0.175, midZ);
    scene.add(loungeFloor);
    slab(lw + 1.0, 0.4, ld + 1.2, 0, ceilY + 0.2, midZ, ceilDarkMat);

    // 왼쪽 벽 · 뒤쪽 벽: 실사 다크 헤리티지 벽돌 + 하단 훈제 월넛 웨인스코팅 + 황동 몰딩
    slab(0.5, LOUNGE.h, ld + 0.8, LOUNGE.xMin - 0.25, fy + LOUNGE.h / 2, midZ, brickMat);
    slab(lw + 1.0, LOUNGE.h, 0.5, 0, fy + LOUNGE.h / 2, zEnd + 0.25, brickMat);
    slab(0.14, 1.35, ld, LOUNGE.xMin + 0.07, fy + 0.675, midZ, walnutDarkMat);
    slab(lw, 1.35, 0.14, 0, fy + 0.675, zEnd - 0.07, walnutDarkMat);
    slab(0.18, 0.06, ld, LOUNGE.xMin + 0.09, fy + 1.36, midZ, brassMat);
    slab(lw, 0.06, 0.18, 0, fy + 1.36, zEnd - 0.09, brassMat);

    // 노출 천장 훈제 월넛 들보 & 블랙 철골 빔
    for (const bz of [33.0, 37.8, 42.6, 47.4, 52.0]) {
      slab(lw, 0.34, 0.28, 0, ceilY - 0.17, bz, walnutDarkMat);
    }
    for (const bx of [-12.5, -5.0, 5.0, 12.5]) {
      slab(0.24, 0.24, ld, bx, ceilY - 0.24, midZ, blackIronMat);
    }

    // 3. 오른쪽 벽: 비 오는 밤 도시 스카이라인 통유리 창문
    const nightCityTex = makeCanvasTex(1024, (g, W, H) => {
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#05070d");
      sky.addColorStop(0.55, "#0b101d");
      sky.addColorStop(1, "#12151f");
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H);
      let sd = 7741;
      const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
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
      for (let i = 0; i < 36; i++) {
        const cx = rnd() * W, cy = H * (0.62 + rnd() * 0.34), rad = 6 + rnd() * 18;
        const rg = g.createRadialGradient(cx, cy, 1, cx, cy, rad);
        rg.addColorStop(0, rnd() > 0.3 ? "rgba(255,172,82,0.34)" : "rgba(130,175,235,0.22)");
        rg.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = rg;
        g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fill();
      }
      g.strokeStyle = "rgba(180,200,230,0.06)";
      g.lineWidth = 1;
      for (let i = 0; i < 120; i++) {
        const rx = rnd() * W, ry = rnd() * H;
        g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx - 8, ry + 34); g.stroke();
      }
    }, { w: 1024, h: 512, repeat: [1, 1], color: true, aniso });

    const nightView = new THREE.Mesh(
      new THREE.PlaneGeometry(ld - 0.6, LOUNGE.h - 1.6),
      new THREE.MeshBasicMaterial({ map: nightCityTex }),
    );
    nightView.position.set(LOUNGE.xMax - 0.04, fy + LOUNGE.h / 2 + 0.3, midZ);
    nightView.rotation.y = -Math.PI / 2;
    scene.add(nightView);
    slab(0.22, 1.15, ld, LOUNGE.xMax - 0.12, fy + 0.575, midZ, walnutDarkMat);
    const mCnt = 10;
    for (let i = 0; i <= mCnt; i++) {
      const mz = zStart + 0.3 + i * ((ld - 0.6) / mCnt);
      slab(0.18, LOUNGE.h, 0.14, LOUNGE.xMax - 0.14, fy + LOUNGE.h / 2, mz, blackIronMat);
    }
    for (const my of [fy + 1.15, fy + 3.8, fy + 6.5, ceilY - 0.2]) {
      slab(0.18, 0.12, ld, LOUNGE.xMax - 0.14, my, midZ, blackIronMat);
    }

    // 4. 훈제 월넛 기둥 4개 + 브라스 링 + 글로우 벽등
    const sconceBarGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.62, 10);
    for (const pl of CAFE_PILLARS) {
      slab(0.95, LOUNGE.h, 0.95, pl.x, fy + LOUNGE.h / 2, pl.z, pillarWalnutMat);
      slab(1.04, 0.18, 1.04, pl.x, fy + 0.09, pl.z, blackIronMat);
      slab(1.02, 0.06, 1.02, pl.x, fy + 1.4, pl.z, brassMat);
      const sx = pl.x < 0 ? pl.x + 0.51 : pl.x - 0.51;
      const sb = new THREE.Mesh(sconceBarGeo, amberGlowMat);
      sb.position.set(sx, fy + 2.55, pl.z);
      const sh = new THREE.Sprite(warmHaloMat);
      sh.position.set(sx + (pl.x < 0 ? 0.12 : -0.12), fy + 2.55, pl.z);
      sh.scale.set(2.4, 3.0, 1);
      scene.add(sb, sh);
    }

    // 5. 왼쪽 재즈바 & 에스프레소 카운터 (블랙 퀄팅 가죽 전면 + 네로 마르퀴나 골드 대리석 상판 + 황동 발걸이)
    slab(1.42, 1.04, 14.4, -14.8, fy + 0.52, 41.2, blackLeatherMat);
    slab(1.78, 0.11, 14.7, -14.8, fy + 1.10, 41.2, marbleMat);
    slab(1.48, 0.06, 14.5, -14.8, fy + 0.03, 41.2, brassMat);
    slab(0.035, 0.035, 14.1, -14.04, fy + 1.02, 41.2, amberGlowMat);
    const footRail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 14.2, 12), brassMat);
    footRail.rotation.x = Math.PI / 2;
    footRail.position.set(-13.85, fy + 0.22, 41.2);
    scene.add(footRail);

    // 백바 카운터 & 월넛 보틀 선반 3단 (선반 뒤 따뜻한 간접 백라이트)
    slab(0.72, 1.04, 13.8, -18.75, fy + 0.52, 41.2, walnutDarkMat);
    slab(0.78, 0.08, 14.0, -18.75, fy + 1.08, 41.2, marbleMat);
    for (const sy of [2.10, 3.00, 3.90]) {
      slab(0.46, 0.06, 12.6, -18.84, fy + sy, 41.2, walnutMat);
      slab(0.03, 0.03, 12.3, -19.04, fy + sy + 0.055, 41.2, amberGlowMat);
    }

    // 실사풍 곡선 유리 위스키 · 와인 보틀 (LatheGeometry 로 몸체·어깨·목·마개 구현 + 종이 라벨)
    const winePts = [
      new THREE.Vector2(0.001, 0.00), new THREE.Vector2(0.058, 0.00),
      new THREE.Vector2(0.058, 0.22), new THREE.Vector2(0.052, 0.27),
      new THREE.Vector2(0.022, 0.32), new THREE.Vector2(0.020, 0.41),
      new THREE.Vector2(0.024, 0.42), new THREE.Vector2(0.020, 0.44),
      new THREE.Vector2(0.001, 0.44),
    ];
    const whiskeyPts = [
      new THREE.Vector2(0.001, 0.00), new THREE.Vector2(0.068, 0.00),
      new THREE.Vector2(0.070, 0.19), new THREE.Vector2(0.060, 0.23),
      new THREE.Vector2(0.024, 0.27), new THREE.Vector2(0.024, 0.34),
      new THREE.Vector2(0.029, 0.36), new THREE.Vector2(0.001, 0.36),
    ];
    const wineGeo = new THREE.LatheGeometry(winePts, 14);
    const whiskeyGeo = new THREE.LatheGeometry(whiskeyPts, 14);
    const labelGeo = new THREE.CylinderGeometry(0.060, 0.060, 0.11, 14, 1, true);
    const labelMat = new THREE.MeshStandardMaterial({ color: 0xe6dbc4, roughness: 0.78, metalness: 0.02 });
    const glassColors = [0x9e561c, 0x1b4d33, 0x5c1816, 0xc47e28, 0x263829, 0x7a3818, 0x3b1e14];
    const glassMats = glassColors.map((hex) => new THREE.MeshStandardMaterial({
      color: hex, roughness: 0.11, metalness: 0.14, envMapIntensity: 1.5,
    }));

    let bSeed = 505;
    const bRnd = () => { bSeed = (bSeed * 16807) % 2147483647; return (bSeed - 1) / 2147483646; };
    for (let row = 0; row < 3; row++) {
      const by = fy + [2.13, 3.03, 3.93][row];
      for (let i = 0; i < 20; i++) {
        if (bRnd() < 0.16) continue; // 자연스러운 빈 틈
        const isWhiskey = (i + row) % 2 === 0;
        const bz = 35.3 + i * 0.61 + (bRnd() - 0.5) * 0.14;
        const bx = -18.78 + (bRnd() - 0.5) * 0.12;
        const sc = 0.88 + bRnd() * 0.26;
        const bm = new THREE.Mesh(isWhiskey ? whiskeyGeo : wineGeo, glassMats[(i * 3 + row) % glassMats.length]);
        bm.position.set(bx, by, bz);
        bm.scale.set(sc, sc, sc);
        scene.add(bm);
        // 병 앞면 종이 라벨
        const lbl = new THREE.Mesh(labelGeo, labelMat);
        lbl.position.set(bx, by + (isWhiskey ? 0.10 : 0.12) * sc, bz);
        lbl.scale.set((isWhiskey ? 1.18 : 1.0) * sc, sc, (isWhiskey ? 1.18 : 1.0) * sc);
        scene.add(lbl);
      }
    }

    // 이탈리안 듀얼 그룹 크롬 & 브라스 에스프레소 머신 + 글래스 호퍼 그라인더
    const emZ = 37.6;
    slab(0.76, 0.10, 1.38, -14.85, fy + 1.20, emZ, blackIronMat);     // 드립 트레이 베이스
    slab(0.68, 0.56, 1.32, -14.92, fy + 1.53, emZ, chromeMat);        // 스테인리스 본체
    slab(0.14, 0.18, 1.24, -14.54, fy + 1.68, emZ, brassMat);         // 전면 브라스 그룹헤드 패널
    slab(0.60, 0.04, 1.26, -14.92, fy + 1.88, emZ, brassMat);         // 상단 컵 워머 레일
    for (const gz of [-0.34, 0.34]) {
      const grp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 14), chromeMat);
      grp.position.set(-14.50, fy + 1.52, emZ + gz);
      const pf = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.24, 10), walnutMat);
      pf.rotation.z = Math.PI / 2;
      pf.position.set(-14.34, fy + 1.46, emZ + gz);
      scene.add(grp, pf);
    }
    // 원두 그라인더 (크롬 바디 + 상단 원뿔 호퍼)
    const grBody = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.38, 16), blackIronMat);
    grBody.position.set(-14.82, fy + 1.34, 39.25);
    const grCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 16), brassMat);
    grCollar.position.set(-14.82, fy + 1.55, 39.25);
    const grHopper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.06, 0.28, 16),
      new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.22, metalness: 0.08 }),
    );
    grHopper.position.set(-14.82, fy + 1.71, 39.25);
    scene.add(grBody, grCollar, grHopper);

    // 바 상단 빈티지 브라스 사인
    const barSign = makeSignPlane("BLUE NOTE LOUNGE", "ESPRESSO · VINYL · COCKTAIL", {
      w: 5.8, h: 1.15, bg: "#120d0a", fg: "#e8cfa2", accent: "#a87d43",
    });
    barSign.position.set(-19.02, fy + 5.25, 41.2);
    barSign.rotation.y = Math.PI / 2;
    scene.add(barSign);

    // 바 위 브러시드 브라스 돔 펜던트 조명 5개 + 따뜻한 방사광 후광
    const domeGeo = new THREE.SphereGeometry(0.28, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const pendBulbGeo = new THREE.SphereGeometry(0.08, 12, 10);
    for (let i = 0; i < 5; i++) {
      const pz = 35.6 + i * 2.8;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 4.55, 6), blackIronMat);
      cord.position.set(-14.7, ceilY - 2.28, pz);
      const shade = new THREE.Mesh(domeGeo, brassMat);
      shade.position.set(-14.7, ceilY - 4.72, pz);
      const bulb = new THREE.Mesh(pendBulbGeo, warmBulbMat);
      bulb.position.set(-14.7, ceilY - 4.66, pz);
      const halo = new THREE.Sprite(warmHaloMat);
      halo.position.set(-14.7, ceilY - 4.74, pz);
      halo.scale.set(2.6, 2.6, 1);
      scene.add(cord, shade, bulb, halo);
    }

    // 다크 버건디 퀄팅 가죽 바 스툴 5개 (등받이 링 + 황동 발받침 링)
    const stoolCushMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(C + "quilted_oxblood_albedo.jpg", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "quilted_leather_normal.jpg", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: loadPbrTex(C + "quilted_leather_rough.jpg", { repeat: [1, 1], color: false, aniso }),
      aoMap: loadPbrTex(C + "quilted_leather_ao.jpg", { repeat: [1, 1], color: false, aniso }),
      aoMapIntensity: 0.80,
      roughness: 0.45, metalness: 0.08, envMapIntensity: 0.88,
    });
    const stoolTopGeo = new THREE.CylinderGeometry(0.24, 0.22, 0.11, 20);
    const stoolLegGeo = new THREE.CylinderGeometry(0.032, 0.045, 0.74, 12);
    const stoolRingGeo = new THREE.TorusGeometry(0.18, 0.016, 8, 20);
    stoolRingGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 5; i++) {
      const sz = 35.6 + i * 2.8;
      const top = new THREE.Mesh(stoolTopGeo, stoolCushMat);
      top.position.set(-13.25, fy + 0.78, sz);
      const leg = new THREE.Mesh(stoolLegGeo, brassMat);
      leg.position.set(-13.25, fy + 0.37, sz);
      const ring = new THREE.Mesh(stoolRingGeo, brassMat);
      ring.position.set(-13.25, fy + 0.26, sz);
      scene.add(top, leg, ring);
    }

    // 6. 뒤쪽 벽: 작은 재즈 스테이지 코너 (업라이트 피아노 · 스탠드 마이크 · 턴테이블 · 진공관 앰프)
    const stageZ = 51.6;
    slab(11.6, 0.24, 4.2, 0, fy + 0.12, stageZ, walnutMat);
    slab(11.64, 0.03, 0.04, 0, fy + 0.24, stageZ - 2.1, amberGlowMat);
    const jCurtGeo = new THREE.CylinderGeometry(0.32, 0.32, 6.2, 12, 1, false, 0, Math.PI);
    for (let i = 0; i < 18; i++) {
      const c = new THREE.Mesh(jCurtGeo, velvetStageMat);
      c.position.set(-5.4 + i * 0.635, fy + 3.3, zEnd - 0.26);
      c.rotation.y = Math.PI;
      scene.add(c);
    }
    const pianoMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c0b0e, roughness: 0.10, metalness: 0.08,
      clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.45,
    });
    slab(2.2, 1.38, 0.68, -2.8, fy + 0.24 + 0.69, 52.3, pianoMat);
    slab(2.16, 0.12, 0.44, -2.8, fy + 0.24 + 0.74, 51.82, pianoMat);
    slab(1.92, 0.04, 0.26, -2.8, fy + 0.24 + 0.81, 51.78, new THREE.MeshStandardMaterial({ color: 0xe2d8c5, roughness: 0.35 }));
    slab(0.85, 0.48, 0.38, -2.8, fy + 0.24 + 0.24, 51.05, stoolCushMat);

    const micBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.04, 16), blackIronMat);
    micBase.position.set(0.2, fy + 0.26, 51.2);
    const micPole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.55, 8), brassMat);
    micPole.position.set(0.2, fy + 1.03, 51.2);
    const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 12), chromeMat);
    micHead.position.set(0.2, fy + 1.82, 51.2);
    scene.add(micBase, micPole, micHead);

    const lpCabinet = slab(2.6, 0.88, 0.82, 3.2, fy + 0.24 + 0.44, 52.2, walnutDarkMat);
    const lpDiscGroup = new THREE.Group();
    lpDiscGroup.position.set(2.65, fy + 0.24 + 0.90, 52.2);
    const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.028, 28), blackIronMat);
    const labelDot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.033, 18), new THREE.MeshBasicMaterial({ color: 0xc27b2b }));
    const labelMark = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.036, 0.014), new THREE.MeshBasicMaterial({ color: 0xf7e3b5 }));
    labelMark.position.set(0.03, 0, 0);
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 8), chromeMat);
    lpDiscGroup.add(platter, labelDot, labelMark, spindle);
    scene.add(lpDiscGroup);
    this.lpDiscGroup = lpDiscGroup;

    const armPivot = new THREE.Group();
    armPivot.position.set(2.36, fy + 0.24 + 0.94, 52.42);
    const armBase = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.05, 12), brassMat);
    const armStick = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.30, 8), chromeMat);
    armStick.rotation.x = Math.PI / 2;
    armStick.position.set(0, 0.02, -0.14);
    const cartridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.018, 0.04), blackIronMat);
    cartridge.position.set(0, 0.012, -0.29);
    armPivot.add(armBase, armStick, cartridge);
    armPivot.rotation.y = 0.24;
    scene.add(armPivot);
    this.lpArmPivot = armPivot;

    const ampBox = slab(0.75, 0.24, 0.45, 3.8, fy + 0.24 + 1.0, 52.2, blackIronMat);
    this.lpTubeMat = new THREE.MeshBasicMaterial({ color: 0x9c6e3a });
    const lpTubes = [];
    for (let t = 0; t < 4; t++) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.11, 8), this.lpTubeMat);
      tube.position.set(3.55 + t * 0.16, fy + 0.24 + 1.17, 52.2);
      scene.add(tube);
      lpTubes.push(tube);
    }
    this.lpGlowLight = null;
    this.lpMeshes = [lpCabinet, platter, labelDot, ampBox, ...lpTubes];

    // 6-2. 라운지 뒷벽 갤러리 영화 포스터 액자 (대부 · 다크 나이트 — TMDB 공식 포스터 + 상단 브라스 픽처 램프)
    this.loungePosterTexs = [];
    const posterLoader = new THREE.TextureLoader();
    const makeMoviePosterFrame = (tmdbId, title, sub) => {
      // 로딩 중 또는 오프라인용 미니멀 에디토리얼 폴백 캔버스 (LP 그림 제거)
      const fallbackTex = makeCanvasTex(512, (g, W, H) => {
        const bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, "#141315");
        bg.addColorStop(1, "#08080a");
        g.fillStyle = bg;
        g.fillRect(0, 0, W, H);
        g.strokeStyle = "rgba(205,168,110,0.38)";
        g.lineWidth = 2;
        g.strokeRect(26, 26, W - 52, H - 52);
        g.textAlign = "center";
        g.fillStyle = "#f2ebe0";
        g.font = "800 40px 'Archivo', 'Noto Sans KR', sans-serif";
        g.fillText(title, W / 2, H * 0.48);
        g.fillStyle = "#b89662";
        g.font = "600 18px 'Archivo', 'Noto Sans KR', sans-serif";
        g.fillText(sub, W / 2, H * 0.55);
      }, { w: 512, h: 768, repeat: [1, 1], color: true, aniso });

      const grp = new THREE.Group();
      // 3D 월넛 갤러리 프레임 + 내부 브라스 필렛 + 2:3 공식 포스터 프린트
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.46, 3.58, 0.10), walnutDarkMat);
      frame.position.z = -0.05;
      const fillet = new THREE.Mesh(new THREE.BoxGeometry(2.30, 3.42, 0.04), brassMat);
      fillet.position.z = -0.016;

      const artMat = new THREE.MeshStandardMaterial({
        map: fallbackTex,
        roughness: 0.22,
        metalness: 0.05,
        envMapIntensity: 0.85,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: fallbackTex,
        emissiveIntensity: 0.28,
      });
      const art = new THREE.Mesh(new THREE.PlaneGeometry(2.22, 3.33), artMat);
      art.position.z = 0.009;

      // 액자 상단 브라스 갤러리 픽처 램프 (포스터를 위에서 은은하게 비추는 디테일)
      const lampBar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.08, 12), brassMat);
      lampBar.rotation.z = Math.PI / 2;
      lampBar.position.set(0, 1.92, 0.26);
      const lampBulb = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.02, 0.03), warmBulbMat);
      lampBulb.position.set(0, 1.895, 0.25);
      for (const bx of [-0.36, 0.36]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.28), brassMat);
        arm.position.set(bx, 1.92, 0.12);
        const wallMount = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.03), brassMat);
        wallMount.position.set(bx, 1.92, -0.02);
        grp.add(arm, wallMount);
      }

      grp.add(frame, fillet, art, lampBar, lampBulb);

      // 동일 출처 프록시(/api/watch/poster/<tmdbId>)에서 공식 극장 포스터 로드
      posterLoader.load(
        `/api/watch/poster/${tmdbId}`,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = aniso;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.needsUpdate = true;
          artMat.map = tex;
          artMat.emissiveMap = tex;
          artMat.emissiveIntensity = 0.32;
          artMat.needsUpdate = true;
          fallbackTex.dispose();
          this.loungePosterTexs.push(tex);
        },
        undefined,
        () => {
          this.loungePosterTexs.push(fallbackTex);
        },
      );

      return grp;
    };

    const pL = makeMoviePosterFrame(238, "THE GODFATHER", "1972 · FRANCIS FORD COPPOLA");
    pL.position.set(-9.5, fy + 3.8, zEnd - 0.14);
    pL.rotation.y = Math.PI;
    const pR = makeMoviePosterFrame(155, "THE DARK KNIGHT", "2008 · CHRISTOPHER NOLAN");
    pR.position.set(9.5, fy + 3.8, zEnd - 0.14);
    pR.rotation.y = Math.PI;
    scene.add(pL, pR);

    // 7. 중앙 훈제 월넛 롱 테이블 + 4개 대리석/월넛 비스트로 테이블 + 무드 램프(글로우 포함)
    slab(COMMUNAL_TABLE.w, 0.09, COMMUNAL_TABLE.d, COMMUNAL_TABLE.x, fy + 0.76, COMMUNAL_TABLE.z, walnutMat);
    for (const lx of [-3.15, 0, 3.15]) {
      slab(0.10, 0.74, 1.25, COMMUNAL_TABLE.x + lx, fy + 0.37, COMMUNAL_TABLE.z, blackIronMat);
    }
    const lampBaseGeo = new THREE.CylinderGeometry(0.08, 0.10, 0.04, 16);
    const lampStemGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.26, 10);
    const lampDomeGeo = new THREE.SphereGeometry(0.13, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
    const addTableLamp = (lx, lz, topY = fy + 0.805) => {
      const lb = new THREE.Mesh(lampBaseGeo, brassMat); lb.position.set(lx, topY + 0.02, lz);
      const ls = new THREE.Mesh(lampStemGeo, brassMat); ls.position.set(lx, topY + 0.145, lz);
      const ld2 = new THREE.Mesh(lampDomeGeo, brassMat); ld2.position.set(lx, topY + 0.265, lz);
      const hl = new THREE.Sprite(warmHaloMat); hl.position.set(lx, topY + 0.215, lz); hl.scale.set(1.2, 1.2, 1);
      scene.add(lb, ls, ld2, hl);
    };
    addTableLamp(-1.9, COMMUNAL_TABLE.z, fy + 0.805);
    addTableLamp(1.9, COMMUNAL_TABLE.z, fy + 0.805);

    const rTableTopGeo = new THREE.CylinderGeometry(0.76, 0.76, 0.07, 28);
    const rTableStemGeo = new THREE.CylinderGeometry(0.055, 0.075, 0.68, 14);
    const rTableFootGeo = new THREE.CylinderGeometry(0.38, 0.42, 0.05, 22);
    for (const tb of CAFE_TABLES) {
      const top = new THREE.Mesh(rTableTopGeo, marbleMat);
      top.position.set(tb.x, fy + 0.71, tb.z);
      const stem = new THREE.Mesh(rTableStemGeo, blackIronMat);
      stem.position.set(tb.x, fy + 0.36, tb.z);
      const foot = new THREE.Mesh(rTableFootGeo, brassMat);
      foot.position.set(tb.x, fy + 0.025, tb.z);
      scene.add(top, stem, foot);
      addTableLamp(tb.x, tb.z, fy + 0.745);
    }

    // 8. 24개 하이엔드 파리지앵 재즈 라운지 클럽 암체어
    //    (감싸는 곡면 배럴 등받이 · 2단 퀼팅 가죽 쿠션 & 요추 필로우 · 월넛 하부 프레임 & 4각 테이퍼드 다리 · 샴페인 브라스 사보/파이핑 · 바닥 Contact AO)
    const rr = (w, h, r) => {
      const s = new THREE.Shape(), hw = w / 2, hh = h / 2;
      s.moveTo(-hw + r, -hh); s.lineTo(hw - r, -hh); s.quadraticCurveTo(hw, -hh, hw, -hh + r);
      s.lineTo(hw, hh - r); s.quadraticCurveTo(hw, hh, hw - r, hh);
      s.lineTo(-hw + r, hh); s.quadraticCurveTo(-hw, hh, -hw, hh - r);
      s.lineTo(-hw, -hh + r); s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
      return s;
    };

    // 8-1) 곡면 말굽형 배럴 등받이 + 일체형 암레스트 쉘 (뒷면이 높고 팔걸이 쪽으로 우아하게 내려오는 라운지 암체어 실루엣)
    const buildClubBarrelGeo = () => {
      const segs = 26, rOut = 0.42, rIn = 0.325, yBot = 0.34;
      const maxAng = Math.PI * 0.56; // 뒤쪽(+Z) 중심에서 좌우 팔걸이 앞쪽까지 감싸는 202° 곡선
      const pos = [], nrm = [], idx = [];
      const hAt = (t) => {
        // t: 0(중앙 등받이 최고점) -> 1(양쪽 팔걸이 끝)
        const curve = Math.cos(t * Math.PI * 0.5);
        return 0.64 + 0.28 * Math.pow(Math.max(0, curve), 1.35);
      };
      // 각 각도 단면의 4개 링 버텍스: [0] 하단외부, [1] 상단외부, [2] 상단내부, [3] 하단내부
      // (둥근 상단 크레스트를 위해 6포인트 프로파일로 부드럽게 말아 올림)
      const profCount = 6;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const ang = -maxAng + u * (maxAng * 2); // 0 => +Z(뒤), ±PI/2 => ±X
        const sx = Math.sin(ang), cz = Math.cos(ang);
        const t = Math.abs(ang) / maxAng;
        const yTop = hAt(t);
        const rMid = (rOut + rIn) * 0.5;
        const halfT = (rOut - rIn) * 0.5;
        // 뒤쪽으로 갈수록 미세하게 6도 젖혀진 착좌감
        const lean = (yTop - yBot) * 0.14 * Math.max(0, cz);
        const pts = [
          [rOut * sx,                 yBot,                  rOut * cz],
          [rOut * sx,                 yTop - halfT * 0.85,   rOut * cz + lean * 0.88],
          [(rMid + halfT * 0.45) * sx, yTop,                 (rMid + halfT * 0.45) * cz + lean],
          [(rMid - halfT * 0.45) * sx, yTop,                 (rMid - halfT * 0.45) * cz + lean],
          [rIn * sx,                  yTop - halfT * 0.85,   rIn * cz + lean * 0.88],
          [rIn * sx,                  yBot,                  rIn * cz],
        ];
        const ns = [
          [sx, -0.08, cz],
          [sx,  0.22, cz],
          [sx * 0.35, 0.94, cz * 0.35],
          [-sx * 0.35, 0.94, -cz * 0.35],
          [-sx,  0.22, -cz],
          [-sx, -0.08, -cz],
        ];
        for (let p = 0; p < profCount; p++) {
          pos.push(pts[p][0], pts[p][1], pts[p][2]);
          const nl = Math.hypot(ns[p][0], ns[p][1], ns[p][2]) || 1;
          nrm.push(ns[p][0] / nl, ns[p][1] / nl, ns[p][2] / nl);
        }
      }
      for (let i = 0; i < segs; i++) {
        for (let p = 0; p < profCount; p++) {
          const pn = (p + 1) % profCount;
          const a = i * profCount + p;
          const b = (i + 1) * profCount + p;
          const c = (i + 1) * profCount + pn;
          const d = i * profCount + pn;
          idx.push(a, b, c, a, c, d);
        }
      }
      // 좌·우 팔걸이 앞쪽 마감 캡
      const capEnd = (ringIdx, flip) => {
        const base = ringIdx * profCount;
        const tris = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]];
        for (const [a, b, c] of tris) {
          if (flip) idx.push(base + a, base + c, base + b);
          else idx.push(base + a, base + b, base + c);
        }
      };
      capEnd(0, true);
      capEnd(segs, false);

      let geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
      geo.setIndex(idx);
      geo = applyBoxUV(geo, 0.48, 0.48, false);
      geo.computeVertexNormals();
      return geo;
    };

    const clubShellGeo = buildClubBarrelGeo();

    // 8-2) 도톰한 라운드 시트 쿠션 + 허리를 받쳐주는 독립 퀼팅 요추 필로우
    let clubCushGeo = new THREE.ExtrudeGeometry(rr(0.60, 0.13, 0.055), {
      depth: 0.52, curveSegments: 8, bevelEnabled: true, bevelThickness: 0.042, bevelSize: 0.036, bevelSegments: 3,
    });
    clubCushGeo = applyBoxUV(clubCushGeo, 0.48, 0.48, true);
    clubCushGeo.translate(0, 0.43, -0.26);

    let clubPillowGeo = new THREE.ExtrudeGeometry(rr(0.46, 0.24, 0.075), {
      depth: 0.09, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.036, bevelSize: 0.032, bevelSegments: 3,
    });
    clubPillowGeo = applyBoxUV(clubPillowGeo, 0.44, 0.44, true);
    clubPillowGeo.rotateX(-0.20);
    clubPillowGeo.translate(0, 0.62, 0.21);

    // 8-3) 월넛 원목 하부 에이프런 프레임 & 샴페인 브라스 테두리 파이핑 몰딩
    const clubApronGeo = new THREE.CylinderGeometry(0.39, 0.37, 0.075, 24);
    clubApronGeo.translate(0, 0.335, 0.0);
    const clubBrassTrimGeo = new THREE.TorusGeometry(0.395, 0.011, 8, 28);
    clubBrassTrimGeo.rotateX(Math.PI / 2);
    clubBrassTrimGeo.translate(0, 0.305, 0.0);

    // 8-4) 우아하게 바깥으로 뻗은 테이퍼드 월넛 다리 4개 + 샴페인 브라스 사보(발끝 금속 캡)
    const legUpperGeo = new THREE.CylinderGeometry(0.023, 0.016, 0.27, 10);
    legUpperGeo.translate(0, 0.195, 0);
    const legFerruleGeo = new THREE.CylinderGeometry(0.0165, 0.014, 0.075, 10);
    legFerruleGeo.translate(0, 0.0375, 0);

    // 8-5) 라운지 체어 바닥 Contact AO 그림자
    const cAoCan = document.createElement("canvas");
    cAoCan.width = cAoCan.height = 128;
    const cAoCtx = cAoCan.getContext("2d");
    const cAoGrd = cAoCtx.createRadialGradient(64, 64, 12, 64, 64, 60);
    cAoGrd.addColorStop(0.0, "rgba(0,0,0,0.68)");
    cAoGrd.addColorStop(0.55, "rgba(0,0,0,0.34)");
    cAoGrd.addColorStop(1.0, "rgba(0,0,0,0.0)");
    cAoCtx.fillStyle = cAoGrd;
    cAoCtx.fillRect(0, 0, 128, 128);
    const clubAoGeo = new THREE.PlaneGeometry(1.06, 1.06);
    clubAoGeo.rotateX(-Math.PI / 2);
    clubAoGeo.translate(0, 0.008, 0.02);
    const clubAoMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(cAoCan), transparent: true, opacity: 0.84, depthWrite: false, fog: true,
    });

    const clubLeatherMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: loadPbrTex(C + "quilted_oxblood_albedo.jpg", { repeat: [1.15, 1.15], color: true, aniso }),
      normalMap: loadPbrTex(C + "quilted_leather_normal.jpg", { repeat: [1.15, 1.15], color: false, aniso }),
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: loadPbrTex(C + "quilted_leather_rough.jpg", { repeat: [1.15, 1.15], color: false, aniso }),
      aoMap: loadPbrTex(C + "quilted_leather_ao.jpg", { repeat: [1.15, 1.15], color: false, aniso }),
      aoMapIntensity: 0.85,
      roughness: 0.42, metalness: 0.06,
      clearcoat: 0.34, clearcoatRoughness: 0.28,
      sheen: 0.20, sheenRoughness: 0.58, sheenColor: new THREE.Color(0x9a5c3c),
      envMapIntensity: 0.96,
    });

    this.cafeChairShell    = new THREE.InstancedMesh(clubShellGeo, clubLeatherMat, LOUNGE_SEAT_COUNT);
    this.cafeChairCushion  = new THREE.InstancedMesh(clubCushGeo, clubLeatherMat, LOUNGE_SEAT_COUNT);
    this.cafeChairPillow   = new THREE.InstancedMesh(clubPillowGeo, clubLeatherMat, LOUNGE_SEAT_COUNT);
    const cafeChairApron   = new THREE.InstancedMesh(clubApronGeo, walnutDarkMat, LOUNGE_SEAT_COUNT);
    const cafeChairTrim    = new THREE.InstancedMesh(clubBrassTrimGeo, brassMat, LOUNGE_SEAT_COUNT);
    const cafeChairLegs    = new THREE.InstancedMesh(legUpperGeo, walnutDarkMat, LOUNGE_SEAT_COUNT * 4);
    const cafeChairSabots  = new THREE.InstancedMesh(legFerruleGeo, brassMat, LOUNGE_SEAT_COUNT * 4);
    const cafeChairAO      = new THREE.InstancedMesh(clubAoGeo, clubAoMat, LOUNGE_SEAT_COUNT);

    const dummy = new THREE.Object3D();
    const legDummy = new THREE.Object3D();
    const legCorners = [
      [-0.27, -0.25,  0.11, -0.11],
      [ 0.27, -0.25,  0.11,  0.11],
      [-0.27,  0.25, -0.11, -0.11],
      [ 0.27,  0.25, -0.11,  0.11],
    ];
    for (let i = 0; i < LOUNGE_SEAT_COUNT; i++) {
      const s = SEATS[THEATER_SEAT_COUNT + i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.cafeChairShell.setMatrixAt(i, dummy.matrix);
      this.cafeChairCushion.setMatrixAt(i, dummy.matrix);
      this.cafeChairPillow.setMatrixAt(i, dummy.matrix);
      cafeChairApron.setMatrixAt(i, dummy.matrix);
      cafeChairTrim.setMatrixAt(i, dummy.matrix);
      cafeChairAO.setMatrixAt(i, dummy.matrix);

      for (let li = 0; li < 4; li++) {
        const [lx, lz, rx, rz] = legCorners[li];
        legDummy.position.set(lx, 0, lz);
        legDummy.rotation.set(rx, 0, rz);
        legDummy.scale.set(1, 1, 1);
        legDummy.updateMatrix();
        legDummy.matrix.premultiply(dummy.matrix);
        cafeChairLegs.setMatrixAt(i * 4 + li, legDummy.matrix);
        cafeChairSabots.setMatrixAt(i * 4 + li, legDummy.matrix);
      }
    }
    this.cafeChairShell.computeBoundingSphere();
    this.cafeChairCushion.computeBoundingSphere();
    this.cafeChairPillow.computeBoundingSphere();
    scene.add(
      this.cafeChairShell, this.cafeChairCushion, this.cafeChairPillow,
      cafeChairApron, cafeChairTrim, cafeChairLegs, cafeChairSabots, cafeChairAO
    );
    this._paintCafeChairs();

    // 9. 최적화된 재즈바 2-포인트 앰버 조명 (6개 → 2개 통합, rootScene 배치로 라운지 컬링 시 셰이더 재컴파일 방지)
    const jazzBarLight = new THREE.PointLight(0xffa44a, 66, 32, 1.48);
    jazzBarLight.position.set(-8.8, fy + 3.8, 40.4);
    const jazzStageLight = new THREE.PointLight(0xff9f42, 60, 32, 1.48);
    jazzStageLight.position.set(4.5, fy + 4.2, 46.8);
    rootScene.add(jazzBarLight, jazzStageLight);
    this.loungeLights = [
      { l: jazzBarLight, base: 66 },
      { l: jazzStageLight, base: 60 },
    ];
  }

  _paintCafeChairs() {
    if (!this.cafeChairShell || !this.cafeChairCushion) return;
    const sc = new THREE.Color(), cc = new THREE.Color(), pc = new THREE.Color();
    for (let i = 0; i < LOUNGE_SEAT_COUNT; i++) {
      const id = THEATER_SEAT_COUNT + i;
      const s = SEATS[id];
      const taken = this.occupied.has(id);
      // 파리지앵 재즈 라운지: 코냑 새들 레더(롱테이블) · 딥 보르도 옥스블러드(우측 라운지) · 에스프레소 타바코(무대 앞)
      const baseHex = s.chairKind === "wood" ? 0xd4a47c : (s.chairKind === "leather" ? 0xebcdd2 : 0xb38b6d);
      const pillHex = s.chairKind === "wood" ? 0xe5be99 : (s.chairKind === "leather" ? 0xf6dce0 : 0xc9a385);
      const mul = id === this.mySeat ? 1.18 : (taken ? 0.62 : 1.0);
      sc.setHex(baseHex).multiplyScalar(mul);
      cc.setHex(baseHex).multiplyScalar(mul * 0.94);
      pc.setHex(pillHex).multiplyScalar(mul * 1.04);
      this.cafeChairShell.setColorAt(i, sc);
      this.cafeChairCushion.setColorAt(i, cc);
      if (this.cafeChairPillow) this.cafeChairPillow.setColorAt(i, pc);
    }
    this.cafeChairShell.instanceColor.needsUpdate = true;
    this.cafeChairCushion.instanceColor.needsUpdate = true;
    if (this.cafeChairPillow) this.cafeChairPillow.instanceColor.needsUpdate = true;
  }

  /* ── 16:9 ↔ IMAX GT 1.43:1 스크린 레이아웃 동적 반영 ── */
  _applyScreenLayout() {
    const isImax = !!this.pal.imax;
    const isChanel = !!this.pal.chanel;
    const isSphere = !!this.pal.sphere;
    const spec = isSphere ? SCREEN_SPHERE : (isImax ? SCREEN_IMAX : SCREEN_169);
    this.screen = { ...spec };
    Object.assign(SCREEN, spec);

    const { w, h, x, y, z, cssW } = this.screen;
    const tilt = this.screen.tilt || 0;
    const fT = isImax ? 0.32 : 0.65;
    const trimT = isImax ? 0.06 : 0.1;

    this.hole.scale.set(w, h, 1);
    this.hole.position.set(x, y, z + 0.03);
    this.hole.rotation.set(tilt, 0, 0);

    if (this.vscreenMatte) {
      this.vscreenMatte.position.set(x, y, z + 0.036);
      this.vscreenMatte.scale.set(w, h, 1);
      this.vscreenMatte.rotation.set(0, 0, 0);
    }
    this.vscreen.position.set(x, y, z + 0.045);
    this.vscreen.scale.set(w, h, 1);
    this.vscreen.rotation.set(0, 0, 0);

    if (this.subPlane) {
      const stripH = h * (isSphere ? 0.30 : 0.42);
      const localY = -h * 0.5 + stripH * 0.5 + (isSphere ? 1.8 : 0);
      const localZ = 0.068;
      this.subPlane.position.set(
        x,
        y + localY * Math.cos(tilt) - localZ * Math.sin(tilt),
        z + localY * Math.sin(tilt) + localZ * Math.cos(tilt),
      );
      const subW = isSphere ? w * 0.72 : w;
      this.subPlane.rotation.set(tilt, 0, 0);
      this.subPlane.scale.set(subW, stripH, 1);
      const useCurvedSub = isSphere && !!(this.sphereScreen && this.sphereScreen.visible);
      const wantH = useCurvedSub ? 500 : Math.max(360, Math.round(2048 * (stripH / subW)));
      if (this.subCanvas.height !== wantH) {
        this._rebuildSubTexture(wantH);
      } else if (this._subState && this._subState.lines && this._subState.lines.length) {
        this._subState.key = "";
        this.setSubtitles(this._subState.lines, { size: this._subState.size });
      }
      const hasSub = !!(this._subState && this._subState.lines && this._subState.lines.length);
      this.subPlane.visible = hasSub && !useCurvedSub;
      if (this.sphereSubMesh) this.sphereSubMesh.visible = hasSub && useCurvedSub;
    }

    const showFlatFrame = !isSphere;
    this.screenBack.visible = showFlatFrame;
    this.screenBack.scale.set(w + 2.6, h + 2.6, 1);
    this.screenBack.position.set(x, y, z - 0.3);

    const setBox = (mesh, bw, bh, bd, ox, oy, oz) => {
      mesh.visible = showFlatFrame;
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

    const darkHide = !!this._darkCulled;
    this.curtMesh.visible = !darkHide && !isImax && !isChanel && !isSphere;
    this.valanceMesh.visible = !darkHide && !isImax && !isChanel && !isSphere;
    if (this.boxShellGroup) this.boxShellGroup.visible = !darkHide && !isSphere;
    if (this.wallPanels) this.wallPanels.visible = !darkHide && !isChanel && !isSphere;
    if (this.chanelGroup) this.chanelGroup.visible = !darkHide && isChanel;
    if (this.chanelSeatGroup) this.chanelSeatGroup.visible = !darkHide && isChanel;
    if (this.stdArchGroup) this.stdArchGroup.visible = !darkHide && !isChanel && !isSphere;
    if (this.sphereGroup) this.sphereGroup.visible = isSphere;
    if (this.sphereScreen && !isSphere) this.sphereScreen.visible = false;

    this.glow.position.set(0, isSphere ? 14.5 : y + 0.4, z + 7.2);
    if (this.glowL) this.glowL.position.set(isSphere ? -14.0 : -11.5, isSphere ? 12.5 : y - 0.8, z + 6.2);
    if (this.glowR) this.glowR.position.set(isSphere ?  14.0 :  11.5, isSphere ? 12.5 : y - 0.8, z + 6.2);
    if (this.ceilBounce) this.ceilBounce.position.set(0, isSphere ? 28.5 : ROOM.h - 2.4, isSphere ? 2.5 : z + 9.0);
    if (this.beam) {
      this.beam.position.set(0, (ROOM.h - 4.4 + y) / 2, (ROOM.zMax + z) / 2);
      this.beam.scale.set(isImax ? 2.45 : 2.05, 1, isImax ? 1.75 : 1.25);
      this.beam.visible = this.beamOn && !isSphere;
    }

    this.cssObj.position.set(x, y, z);
    this.cssObj.rotation.set(tilt, 0, 0);
    this.cssObj.scale.setScalar(w / cssW);
    this.hole.visible = true;
    this.cssObj.visible = true;
    this.o.screenEl.classList.toggle("is-imax", isImax);
    this.o.screenEl.classList.toggle("is-chanel", isChanel);
    this.o.screenEl.classList.toggle("is-sphere", isSphere);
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

    const bp = this._brushedPbr || {};
    const vaultAlb = loadPbrTex(B + "vault_concrete_albedo.jpg", { repeat: [6, 8], color: true, aniso });
    const vaultNrm = loadPbrTex(B + "vault_concrete_normal.jpg", { repeat: [6, 8], color: false, aniso });
    const vaultRgh = loadPbrTex(B + "vault_concrete_rough.jpg",  { repeat: [6, 8], color: false, aniso });
    const vaultAo  = loadPbrTex(B + "vault_concrete_ao.jpg",     { repeat: [6, 8], color: false, aniso });
    const vaultMat = new THREE.MeshStandardMaterial({
      map: vaultAlb, normalMap: vaultNrm, normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: vaultRgh, aoMap: vaultAo, aoMapIntensity: 0.75,
      roughness: 0.95, metalness: 0.02, side: THREE.BackSide, envMapIntensity: 0.20,
    });

    // 1. 아치형 배럴 볼트 천장 (rotateX(-PI/2) 로 위쪽 천장(y=18.0..26.7)으로만 아치형 곡면 형성, 좌석 침범 0%)
    const vaultR = 19.8;
    const vaultLen = ROOM.zMax - ROOM.zMin;
    const vaultGeo = new THREE.CylinderGeometry(vaultR, vaultR, vaultLen, 40, 1, true, -Math.PI / 2, Math.PI);
    vaultGeo.rotateX(-Math.PI / 2);
    const vaultMesh = new THREE.Mesh(vaultGeo, vaultMat);
    vaultMesh.scale.set(1.0, 0.44, 1.0);
    vaultMesh.position.set(0, 18.0, (ROOM.zMin + ROOM.zMax) / 2);
    g.add(vaultMesh);

    // 2. 스크린 위 상징적인 비대칭 크림슨 삼각 어쿠스틱 캐노피 (사진 중앙 상단!)
    const canAlb = loadPbrTex(B + "crimson_canopy_albedo.jpg", { repeat: [0.16, 0.16], color: true, aniso });
    const canNrm = loadPbrTex(B + "crimson_canopy_normal.jpg", { repeat: [0.16, 0.16], color: false, aniso });
    const canRgh = loadPbrTex(B + "crimson_canopy_rough.jpg",  { repeat: [0.16, 0.16], color: false, aniso });
    const canAo  = loadPbrTex(B + "crimson_canopy_ao.jpg",     { repeat: [0.16, 0.16], color: false, aniso });
    const canopyMat = new THREE.MeshStandardMaterial({
      map: canAlb, normalMap: canNrm, normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: canRgh, aoMap: canAo, aoMapIntensity: 0.75,
      roughness: 0.86, metalness: 0.02, envMapIntensity: 0.38,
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
    const qAo     = loadPbrTex(B + "quilted_leather_ao.jpg",     { repeat: [12, 2.2], color: false, aniso });
    const qBlkMat = new THREE.MeshStandardMaterial({
      map: qBlkAlb, normalMap: qNrm, normalScale: new THREE.Vector2(1.65, 1.65),
      roughnessMap: qRgh, aoMap: qAo, aoMapIntensity: 0.85,
      roughness: 0.44, metalness: 0.10, envMapIntensity: 0.95,
    });
    const redDadoMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: loadPbrTex(B + "crimson_carpet_albedo.jpg", { repeat: [14, 1], color: true, aniso }),
      normalMap: loadPbrTex(B + "crimson_carpet_normal.jpg", { repeat: [14, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: loadPbrTex(B + "crimson_carpet_rough.jpg", { repeat: [14, 1], color: false, aniso }),
      aoMap: loadPbrTex(B + "crimson_carpet_ao.jpg", { repeat: [14, 1], color: false, aniso }),
      aoMapIntensity: 0.72,
      roughness: 0.90, metalness: 0.02, envMapIntensity: 0.28,
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x1e2024, map: bp.map || null, normalMap: bp.normalMap || null, normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: bp.roughnessMap || null, roughness: 0.36, metalness: 0.78, envMapIntensity: 0.95,
    });

    // 벽면 퀄팅·하부 몰딩을 구조벽(xMax - 0.028)에 밀착하고 비상구(z=-19.6..-17.6)·우측 타공 패널(z=-16.8..-3.2)과 영역 완전 분리
    for (const sx of [-1, 1]) {
      const dadoLen = sx > 0 ? 41.8 : 46.0;
      const dadoZ   = sx > 0 ? 4.1  : 2.0; // 우측은 비상구 뒤(z=-16.8..25.0)부터 시작해 비상구 관통 0%
      const dado = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.2, dadoLen), redDadoMat);
      dado.position.set(sx * (ROOM.xMax - 0.028), 4.2, dadoZ);
      g.add(dado);

      const qLen = sx > 0 ? 28.0 : 38.0;
      const qZ   = sx > 0 ? 11.0 : 6.0; // 우측은 타공 패널 끝(z=-3.0..25.0)부터 이어져 패널 겹침 0%
      const qWall = new THREE.Mesh(new THREE.BoxGeometry(0.05, 4.4, qLen), qBlkMat);
      qWall.position.set(sx * (ROOM.xMax - 0.028), 8.2, qZ);
      g.add(qWall);
    }

    // 4. 오른쪽 벽: 따뜻한 조명이 비치는 타공 어쿠스틱 패널 + 블랙 스틸 비상구 문 + 빨간 소화기 (구조벽 밀착 + 무대 비충돌 z=-18.60)
    const perfAlb = loadPbrTex(B + "perf_panel_albedo.jpg", { repeat: [5, 4], color: true, aniso });
    const perfNrm = loadPbrTex(B + "perf_panel_normal.jpg", { repeat: [5, 4], color: false, aniso });
    const perfRgh = loadPbrTex(B + "perf_panel_rough.jpg",  { repeat: [5, 4], color: false, aniso });
    const perfAo  = loadPbrTex(B + "perf_panel_ao.jpg",     { repeat: [5, 4], color: false, aniso });
    const perfMat = new THREE.MeshStandardMaterial({
      map: perfAlb, normalMap: perfNrm, normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: perfRgh, aoMap: perfAo, aoMapIntensity: 0.85,
      roughness: 0.58, metalness: 0.45, envMapIntensity: 0.85,
    });
    const perfPanel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 7.6, 13.6), perfMat);
    perfPanel.position.set(ROOM.xMax - 0.026, 10.6, -10.0);
    g.add(perfPanel);

    // 우측 앞쪽 블랙 스틸 비상구 문 (무대 z=-20.40 에서 +0.70m 이격된 z=-18.60) + 붉은 비상구 표시등 + 빨간 소화기
    const zChExit = -18.60;
    const exitDoor = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.4, 2.0), darkMetal);
    exitDoor.position.set(ROOM.xMax - 0.08, 2.20, zChExit);
    g.add(exitDoor);
    const chExitCase = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.34, 0.86), darkMetal);
    chExitCase.position.set(ROOM.xMax - 0.12, 4.78, zChExit);
    const chExitFaceMat = new THREE.MeshBasicMaterial({ map: makeExitSignTexture({ red: true, aniso: this.maxAniso }), color: 0xffffff });
    this.dimFixedMats.push({ m: chExitFaceMat, base: new THREE.Color(0xffffff) });
    const chExitFace = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.30), chExitFaceMat);
    chExitFace.position.set(ROOM.xMax - 0.175, 4.78, zChExit);
    chExitFace.rotation.y = -Math.PI / 2;
    g.add(chExitCase, chExitFace);

    const extMat = new THREE.MeshStandardMaterial({ color: 0xc81d25, roughness: 0.32, metalness: 0.35 });
    const extBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.72, 14), extMat);
    extBody.position.set(ROOM.xMax - 0.36, 0.85, -17.15);
    const extTop = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.16, 10), darkMetal);
    extTop.position.set(ROOM.xMax - 0.36, 1.28, -17.15);
    g.add(extBody, extTop);

    // 5. 좌측 벽 앞쪽: 무대용 블랙 스포트라이트 리그 4기 (사진 좌측 디테일!)
    const rigPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.5, 10), darkMetal);
    rigPipe.position.set(ROOM.xMin + 0.55, 11.2, -20.2);
    g.add(rigPipe);
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xffe4b3 });
    this.dimFixedMats.push({ m: lensMat, base: new THREE.Color(0xffe4b3) });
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

    // 5-B. 샤넬 오뜨 꾸뛰르 아키텍처 디테일: 샴페인 골드 아치 볼트 리브 · 벽면 브라스 몰딩 · 플루티드 필라스터 · 웜 코브 업라이트
    const chanelGoldMat = new THREE.MeshStandardMaterial({
      color: 0xdcb97a,
      map: bp.map || null, normalMap: bp.normalMap || null, normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: bp.roughnessMap || null,
      roughness: 0.22, metalness: 0.92, envMapIntensity: 1.45,
    });
    const chanelLacquerMat = new THREE.MeshPhysicalMaterial({
      color: 0x0e0f12, roughness: 0.16, metalness: 0.18,
      clearcoat: 0.95, clearcoatRoughness: 0.10, envMapIntensity: 1.25,
    });
    const coveGlowMat = new THREE.MeshBasicMaterial({ color: 0xffdfa8 });
    this.dimFixedMats.push({ m: coveGlowMat, base: new THREE.Color(0xffdfa8) });

    // 8개의 배럴 볼트 천장 구조 리브 아치 (블랙 래커 리브 + 내측 샴페인 골드 엣지)
    const ribArcGeo = new THREE.TorusGeometry(vaultR - 0.16, 0.20, 8, 40, Math.PI);
    const ribGoldGeo = new THREE.TorusGeometry(vaultR - 0.34, 0.055, 8, 40, Math.PI);
    for (const rz of [-18.5, -12.0, -5.5, 1.0, 7.5, 14.0, 20.5, 26.2]) {
      const rib = new THREE.Mesh(ribArcGeo, chanelLacquerMat);
      rib.scale.set(1.0, 0.44, 1.0);
      rib.position.set(0, 18.0, rz);
      const ribG = new THREE.Mesh(ribGoldGeo, chanelGoldMat);
      ribG.scale.set(1.0, 0.44, 1.0);
      ribG.position.set(0, 18.0, rz);
      g.add(rib, ribG);
    }

    // 양옆 벽면 아치 스프링라인(y=17.9) 샴페인 골드 코니스 + 은은한 웜 코브 간접 조명 띠
    for (const sx of [-1, 1]) {
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, vaultLen - 0.8), chanelLacquerMat);
      cornice.position.set(sx * (ROOM.xMax - 0.18), 17.88, (ROOM.zMin + ROOM.zMax) / 2);
      const corniceGold = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, vaultLen - 0.8), chanelGoldMat);
      corniceGold.position.set(sx * (ROOM.xMax - 0.34), 17.78, (ROOM.zMin + ROOM.zMax) / 2);
      const coveStrip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, vaultLen - 2.0), coveGlowMat);
      coveStrip.position.set(sx * (ROOM.xMax - 0.22), 18.06, (ROOM.zMin + ROOM.zMax) / 2);
      g.add(cornice, corniceGold, coveStrip);

      // 하부 크림슨 카펫 몰딩 ↔ 블랙 마틀라쎄 퀄팅 ↔ 상부 콘크리트 경계 샴페인 골드 체어레일
      const railLen = sx > 0 ? 28.0 : 38.0;
      const railZ   = sx > 0 ? 11.0 : 6.0;
      const lowRail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.085, sx > 0 ? 41.8 : 46.0), chanelGoldMat);
      lowRail.position.set(sx * (ROOM.xMax - 0.045), 5.34, sx > 0 ? 4.1 : 2.0);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.095, railLen), chanelGoldMat);
      midRail.position.set(sx * (ROOM.xMax - 0.048), 10.44, railZ);
      g.add(lowRail, midRail);

      // 리듬감 있는 블랙 래커 & 샴페인 골드 수직 필라스터 + 아르데코 벽등 (우측 타공 패널/비상구와 비충돌)
      const pilZs = sx > 0 ? [-1.5, 4.5, 10.5, 16.5, 22.5] : [-13.5, -7.5, -1.5, 4.5, 10.5, 16.5, 22.5];
      for (const pz of pilZs) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.16, 12.2, 0.42), chanelLacquerMat);
        pil.position.set(sx * (ROOM.xMax - 0.08), 11.6, pz);
        const trimL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 12.2, 0.038), chanelGoldMat);
        trimL.position.set(sx * (ROOM.xMax - 0.085), 11.6, pz - 0.19);
        const trimR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 12.2, 0.038), chanelGoldMat);
        trimR.position.set(sx * (ROOM.xMax - 0.085), 11.6, pz + 0.19);
        const lampBar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.35, 0.055), coveGlowMat);
        lampBar.position.set(sx * (ROOM.xMax - 0.175), 12.2, pz);
        const lampCapT = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.13), chanelGoldMat);
        lampCapT.position.set(sx * (ROOM.xMax - 0.16), 12.90, pz);
        const lampCapB = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.13), chanelGoldMat);
        lampCapB.position.set(sx * (ROOM.xMax - 0.16), 11.50, pz);
        g.add(pil, trimL, trimR, lampBar, lampCapT, lampCapB);
      }
    }

    // 비대칭 크림슨 삼각 어쿠스틱 캐노피 하단 샴페인 골드 스컬프처 몰딩 & 프로시니엄 골드 프레임
    const canopyGoldBar = new THREE.Mesh(new THREE.BoxGeometry(32.6, 0.14, 1.02), chanelGoldMat);
    canopyGoldBar.position.set(0, SCREEN_169.y + SCREEN_169.h / 2 + 0.28, SCREEN_169.z + 0.36);
    const stageGoldLip = new THREE.Mesh(new THREE.BoxGeometry(ROOM.xMax * 2 - 0.6, 0.08, 0.12), chanelGoldMat);
    stageGoldLip.position.set(0, 1.42, -20.36);
    g.add(canopyGoldBar, stageGoldLip);

    // 6. 샤넬 시네마 전용 스크린 하단 웜 샴페인 골드 무대 조명 + 아치 천장 워시 조명
    const stageWarm = new THREE.PointLight(0xffd28e, 86, 38, 1.35);
    stageWarm.position.set(0, 4.4, -19.8);
    const vaultWarm = new THREE.PointLight(0xffe0b0, 46, 46, 1.45);
    vaultWarm.position.set(0, 16.4, 6.0);
    g.add(stageWarm, vaultWarm);
    this.chanelLights.push({ l: stageWarm, base: 86 }, { l: vaultWarm, base: 46 });

    g.visible = !!this.pal.chanel;
    this.scene.add(g);
    this.chanelGroup = g;
  }


  /** 현재 상영관 테마의 좌석 배치(SEAT_LAYOUTS)에 맞춰 16단 계단 · 유도등 · 스피어 유리 난간을 동적으로 재구성합니다. */
  _rebuildSteps() {
    if (!this.stepGroup) return;
    while (this.stepGroup.children.length) {
      const ch = this.stepGroup.children[0];
      this.stepGroup.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
    }

    const spec = ACTIVE_LAYOUT || SEAT_LAYOUTS.classic;
    const colInfo = spec._colInfo || (spec._colInfo = computeColumnXs(spec));
    const floorW = ROOM.xMax - ROOM.xMin;
    const depth = ROOM.zMax - ROOM.zMin;
    const midZ = (ROOM.zMax + ROOM.zMin) / 2;
    const baseFloorY = rowBaseY(spec, 0);
    const isSphere = !!spec.sphere;

    // 1) 최하부 바닥판 (뒷변이 정확히 ROOM.zMax 에서 끝나도록 정렬 → 라운지 침범 0)
    const frontPad = isSphere ? 10 : 0;
    const floorD = depth + frontPad;
    const floorCenterZ = ROOM.zMax - floorD / 2;
    const baseFloor = new THREE.Mesh(makeWorldBoxGeo(floorW + (isSphere ? 28 : 0), 0.4, floorD, 2.4, 2.4), this.matCarpet);
    baseFloor.position.set(0, baseFloorY - 0.2, floorCenterZ);
    baseFloor.receiveShadow = true;
    this.stepGroup.add(baseFloor);

    const m4 = new THREE.Matrix4();
    const dum = new THREE.Object3D();

    // 공유 건축용 매립 하우징·간접광 재질 (최초 1회 생성)
    if (!this.stepHousingMat) {
      const bp = this._brushedPbr || {};
      this.stepHousingMat = new THREE.MeshStandardMaterial({
        color: 0x1b1d22,
        map: bp.map || null, normalMap: bp.normalMap || null, normalScale: new THREE.Vector2(0.35, 0.35),
        roughnessMap: bp.roughnessMap || null, roughness: 0.38, metalness: 0.82, envMapIntensity: 1.0,
      });
    }
    if (!this.stepSpillMat) {
      this.stepSpillMat = new THREE.MeshBasicMaterial({
        map: this.floorSpillTex,
        color: this.pal.accent,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      this.glowMats.push({ m: this.stepSpillMat, base: new THREE.Color(this.pal.accent), low: 0.0, kind: "accent" });
    }
    if (!this.stepUnderGlowMat) {
      this.stepUnderGlowMat = new THREE.MeshBasicMaterial({
        map: this.underStepGlowTex,
        color: this.pal.accent,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      this.glowMats.push({ m: this.stepUnderGlowMat, base: new THREE.Color(this.pal.accent), low: 0.0, kind: "accent" });
    }

    // 계단 코(Nosing) 알루미늄 몰딩 + 하부 매립 초슬림 LED 스트립 + 라이저 하향 간접 워시
    const nosingTrim = new THREE.InstancedMesh(new THREE.BoxGeometry(floorW - 0.6, 0.026, 0.046), this.stepHousingMat, SEAT_ROWS - 1);
    const stepStrips = new THREE.InstancedMesh(new THREE.BoxGeometry(floorW - 0.8, 0.011, 0.014), this.stepStripMat, SEAT_ROWS - 1);
    const underGlowGeo = new THREE.PlaneGeometry(floorW - 0.8, 0.34);
    const stepUnderGlows = new THREE.InstancedMesh(underGlowGeo, this.stepUnderGlowMat, SEAT_ROWS - 1);

    // 2) 16단 계단식 라이저 (곡선 상영관은 세그먼트 아크로 깎아 좌석 곡률과 정확히 일치!)
    for (let r = 1; r < SEAT_ROWS; r++) {
      const topY = rowBaseY(spec, r);
      const stepH = Math.max(0.2, topY - baseFloorY);
      const zFrontCenter = rowBaseZ(spec, r) - spec.rowPitch / 2;
      const zBackCenter = (r === SEAT_ROWS - 1) ? ROOM.zMax : (zFrontCenter + spec.rowPitch);

      if (spec.curve > 0.004) {
        // 7분할 곡면 계단 (양끝 좌석 곡률에 정확히 맞춤)
        const segs = 7;
        const segW = floorW / segs;
        for (let si = 0; si < segs; si++) {
          const sx = ROOM.xMin + (si + 0.5) * segW;
          const zShift = -(sx * sx * spec.curve);
          const z0 = zFrontCenter + zShift;
          const z1 = (r === SEAT_ROWS - 1) ? ROOM.zMax : (zBackCenter + zShift + 0.35);
          const dSeg = Math.max(0.5, z1 - z0);
          const box = new THREE.Mesh(makeWorldBoxGeo(segW + 0.06, stepH, dSeg, 2.4, 2.4), this.matCarpet);
          box.position.set(sx, baseFloorY + stepH / 2, (z0 + z1) / 2);
          box.receiveShadow = true;
          this.stepGroup.add(box);
        }
      } else {
        const dSeg = Math.max(0.5, zBackCenter - zFrontCenter);
        const step = new THREE.Mesh(makeWorldBoxGeo(floorW, stepH, dSeg, 2.4, 2.4), this.matCarpet);
        step.position.set(0, baseFloorY + stepH / 2, (zFrontCenter + zBackCenter) / 2);
        step.receiveShadow = true;
        this.stepGroup.add(step);
      }

      if (!spec.curve) {
        // 브러시드 다크 알루미늄 계단 코 몰딩
        m4.makeTranslation(0, topY - 0.009, zFrontCenter + 0.006);
        nosingTrim.setMatrixAt(r - 1, m4);
        // 몰딩 턱 바로 아래 숨겨진 초슬림 LED 라인
        m4.makeTranslation(0, topY - 0.028, zFrontCenter - 0.005);
        stepStrips.setMatrixAt(r - 1, m4);
        // 라이저 앞면으로 은은하게 흘러내리는 간접광 워시
        dum.position.set(0, topY - 0.19, zFrontCenter - 0.008);
        dum.rotation.set(0, Math.PI, 0);
        dum.scale.set(1, 1, 1);
        dum.updateMatrix();
        stepUnderGlows.setMatrixAt(r - 1, dum.matrix);
      } else {
        m4.makeScale(0, 0, 0);
        nosingTrim.setMatrixAt(r - 1, m4);
        stepStrips.setMatrixAt(r - 1, m4);
        stepUnderGlows.setMatrixAt(r - 1, m4);
      }
    }
    this.stepGroup.add(nosingTrim, stepStrips, stepUnderGlows);

    // 3) 프리미엄 건축용 매립형 루버 통로 유도등 (다크 알루미늄 차광 후드 + 매립 슬림 LED 슬롯 + 카펫 바닥 소프트 스필)
    const aisleXs = colInfo.aisles || [-8.5, 8.5];
    if (isSphere && !this.sphereGuideMat) {
      this.sphereGuideMat = new THREE.MeshBasicMaterial({ color: 0xffb84d });
      this.dimFixedMats.push({ m: this.sphereGuideMat, base: new THREE.Color(0xffb84d) });
    }
    const guideMat = isSphere ? this.sphereGuideMat : this.stepStripMat;
    if (isSphere && this.stepSpillMat) {
      this.stepSpillMat.color.setHex(0xffb84d);
    }

    // 좌석 측 통로 경계에 매립되는 비대칭 루버 등기구 (local +Z 방향 = 통로 중앙으로 빛 방출)
    const bezelGeo = new THREE.BoxGeometry(0.24, 0.010, 0.072);
    const hoodGeo  = new THREE.BoxGeometry(0.22, 0.022, 0.044);
    const lensGeo  = new THREE.BoxGeometry(0.185, 0.008, 0.012);
    const spillGeo = new THREE.PlaneGeometry(0.56, 0.68);
    spillGeo.rotateX(-Math.PI / 2);

    const guideItems = [];
    for (let r = 0; r < SEAT_ROWS; r++) {
      const ry = rowBaseY(spec, r);
      const rzBase = rowBaseZ(spec, r) - spec.rowPitch * 0.44;
      for (const ax of aisleXs) {
        const zc = spec.curve ? (rzBase - ax * ax * spec.curve) : rzBase;
        // 통로 왼쪽 경계(ax - 0.48) -> +X(통로 안쪽)으로 비춤 (yaw = +PI/2)
        guideItems.push({ x: ax - 0.48, y: ry, z: zc, yaw: Math.PI / 2 });
        // 통로 오른쪽 경계(ax + 0.48) -> -X(통로 안쪽)으로 비춤 (yaw = -PI/2)
        guideItems.push({ x: ax + 0.48, y: ry, z: zc, yaw: -Math.PI / 2 });
      }
    }
    if (guideItems.length) {
      const n = guideItems.length;
      const bezels = new THREE.InstancedMesh(bezelGeo, this.stepHousingMat, n);
      const hoods  = new THREE.InstancedMesh(hoodGeo, this.stepHousingMat, n);
      const lenses = new THREE.InstancedMesh(lensGeo, guideMat, n);
      const spills = new THREE.InstancedMesh(spillGeo, this.stepSpillMat, n);

      guideItems.forEach(({ x, y, z, yaw }, idx) => {
        const dirX = Math.sin(yaw); // +1 or -1 toward aisle center
        // 1) 매립 베젤 플레이트
        dum.position.set(x, y + 0.005, z);
        dum.rotation.set(0, yaw, 0);
        dum.scale.set(1, 1, 1);
        dum.updateMatrix();
        bezels.setMatrixAt(idx, dum.matrix);

        // 2) 상단 차광 루버 후드 (뒤쪽으로 치우쳐 앞쪽 슬롯만 은은히 노출)
        dum.position.set(x - dirX * 0.012, y + 0.019, z);
        dum.rotation.set(0, yaw, 0);
        dum.updateMatrix();
        hoods.setMatrixAt(idx, dum.matrix);

        // 3) 후드 안쪽 슬림 리니어 LED 디퓨저 바
        dum.position.set(x + dirX * 0.012, y + 0.012, z);
        dum.rotation.set(0, yaw, 0);
        dum.updateMatrix();
        lenses.setMatrixAt(idx, dum.matrix);

        // 4) 카펫 바닥 위 소프트 부채꼴 빛 퍼짐 (통로 중앙 쪽으로 뻗음)
        dum.position.set(x + dirX * 0.33, y + 0.004, z);
        dum.rotation.set(0, yaw, 0);
        dum.updateMatrix();
        spills.setMatrixAt(idx, dum.matrix);
      });
      this.stepGroup.add(bezels, hoods, lenses, spills);
    }

    // 4) 스피어 시네마 전용: 급경사 통로 강화유리 안전 난간 + 알루미늄 핸드레일
    if (isSphere) {
      const railMetal = new THREE.MeshStandardMaterial({ color: 0x8e95a2, roughness: 0.28, metalness: 0.86, envMapIntensity: 1.1 });
      const railGlass = new THREE.MeshStandardMaterial({
        color: 0xb8d4f0, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.24, side: THREE.DoubleSide,
      });
      const zStart = rowBaseZ(spec, 0), zEnd = rowBaseZ(spec, SEAT_ROWS - 1);
      const yStart = rowBaseY(spec, 0), yEnd = rowBaseY(spec, SEAT_ROWS - 1);
      const slopeLen = Math.hypot(zEnd - zStart, yEnd - yStart);
      const slopeAng = Math.atan2(yEnd - yStart, zEnd - zStart);
      for (const ax of aisleXs) {
        const zOff = -(ax * ax * spec.curve);
        const midY = (yStart + yEnd) / 2 + 0.92;
        const midZ = (zStart + zEnd) / 2 + zOff;
        // 상단 브러시드 알루미늄 핸드레일
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, slopeLen, 10), railMetal);
        bar.rotation.x = Math.PI / 2 - slopeAng;
        bar.position.set(ax, midY, midZ);
        // 하부 강화유리 가드 패널
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.68, slopeLen), railGlass);
        glass.rotation.x = -slopeAng;
        glass.position.set(ax, midY - 0.36, midZ);
        this.stepGroup.add(bar, glass);
      }
    }
  }

  /** 라스베이거스 스피어(Sphere) 스타일 — 구형 아키텍처 립·위도링·천장 오큘러스 + 천장까지 꽉 채우는 곡면 LED 돔 스크린 (라운지 침범 0) */
  _buildSphereArchitecture() {
    const g = new THREE.Group();
    const DOME_CX = 0, DOME_CY = 5.5, DOME_CZ = 9.5;
    const R_OUTER = 35.0;
    const R_RIB   = 34.72;
    const R_VIDEO = 34.10;
    const R_SUB   = 33.40;
    const CLIP_WORLD_Z = ROOM.zMax - 0.12;          // 28.68m — 라운지 문(28.80m) 앞쪽에서 정확히 절단
    const CLIP_LOCAL_Z = CLIP_WORLD_Z - DOME_CZ;    // 19.18m

    // 삼각형 정밀 클리핑: local z > maxZ 영역을 완벽히 잘라내 문/라운지로 1mm 도 튀어나오지 않게 차단
    const clipGeoMaxZ = (srcGeo, maxZ) => {
      const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      const outPos = [], outUv = [];

      const lerpV = (a, b, t) => [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
        a[3] + (b[3] - a[3]) * t,
        a[4] + (b[4] - a[4]) * t,
      ];
      const pushTri = (p0, p1, p2) => {
        outPos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
        outUv.push(p0[3], p0[4], p1[3], p1[4], p2[3], p2[4]);
      };

      for (let i = 0; i < pos.count; i += 3) {
        const verts = [0, 1, 2].map((k) => [
          pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k),
          uv ? uv.getX(i + k) : 0, uv ? uv.getY(i + k) : 0,
        ]);
        const inside = verts.map((v) => v[2] <= maxZ);
        const cnt = (inside[0] ? 1 : 0) + (inside[1] ? 1 : 0) + (inside[2] ? 1 : 0);
        if (cnt === 0) continue;
        if (cnt === 3) { pushTri(verts[0], verts[1], verts[2]); continue; }

        const poly = [];
        for (let e = 0; e < 3; e++) {
          const cur = verts[e], nxt = verts[(e + 1) % 3];
          const cIn = inside[e], nIn = inside[(e + 1) % 3];
          if (cIn) poly.push(cur);
          if (cIn !== nIn) {
            const dz = nxt[2] - cur[2];
            const t = Math.abs(dz) > 1e-6 ? (maxZ - cur[2]) / dz : 0;
            poly.push(lerpV(cur, nxt, t));
          }
        }
        if (poly.length >= 3) pushTri(poly[0], poly[1], poly[2]);
        if (poly.length === 4) pushTri(poly[0], poly[2], poly[3]);
      }

      const out = new THREE.BufferGeometry();
      out.setAttribute("position", new THREE.Float32BufferAttribute(outPos, 3));
      out.setAttribute("uv", new THREE.Float32BufferAttribute(outUv, 2));
      out.computeVertexNormals();
      geo.dispose();
      return out;
    };

    // 1) 스크린 바깥 영역: 별빛 없이 구면 입체감이 뚜렷한 무광 어쿠스틱 차콜 가림막 돔
    const mattePanelTex = makeCanvasTex(512, (ctx, W, H) => {
      ctx.fillStyle = "#181b23";
      ctx.fillRect(0, 0, W, H);
      // 미세한 건축 흡음 패널 분할(위도·경도 방향 세그먼트 음영)
      const cols = 4, rows = 4, cw = W / cols, ch = H / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const shade = ((r + c) % 2 === 0) ? "#1b1e27" : "#161921";
          ctx.fillStyle = shade;
          ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
          ctx.strokeStyle = "rgba(0,0,0,0.55)";
          ctx.lineWidth = 3;
          ctx.strokeRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
          ctx.strokeStyle = "rgba(255,255,255,0.035)";
          ctx.lineWidth = 1;
          ctx.strokeRect(c * cw + 3, r * ch + 3, cw - 6, ch - 6);
        }
      }
    }, { w: 512, h: 512, repeat: [12, 6], color: true, aniso: this.maxAniso });

    const matteMaskMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: mattePanelTex,
      roughness: 0.94,
      metalness: 0.05,
      envMapIntensity: 0.22,
      side: THREE.BackSide,
    });
    const matteWallMat = new THREE.MeshStandardMaterial({
      color: 0x13161d,
      map: mattePanelTex,
      roughness: 0.95,
      metalness: 0.04,
      envMapIntensity: 0.18,
    });

    const rawOuter = new THREE.SphereGeometry(R_OUTER, 64, 40, 0, Math.PI * 2, 0, Math.PI * 0.72);
    const outerDomeGeo = clipGeoMaxZ(rawOuter, CLIP_LOCAL_Z);
    rawOuter.dispose();
    const outerDome = new THREE.Mesh(outerDomeGeo, matteMaskMat);
    outerDome.position.set(DOME_CX, DOME_CY, DOME_CZ);
    g.add(outerDome);

    // 2) 실제 3D 구형 구조 립 (9개 동심 위도 링 + 16개 경도 아치 립 + 천장 원형 오큘러스) — 구 모양 입체감을 단번에 인지!
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x2c3240,
      roughness: 0.62,
      metalness: 0.42,
      envMapIntensity: 0.65,
    });
    const oculusRimMat = new THREE.MeshBasicMaterial({ color: 0x7b8ea8 });
    this.glowMats.push({ m: oculusRimMat, base: new THREE.Color(0x7b8ea8), low: 0.0, kind: "sconce" });

    // 구면 위의 점 (theta: 천장 0 ~ 적도 pi/2, phi: 방위각)
    const ptOnSphere = (rad, th, ph) => new THREE.Vector3(
      -rad * Math.cos(ph) * Math.sin(th),
       rad * Math.cos(th),
       rad * Math.sin(ph) * Math.sin(th),
    );
    // 클리핑 경계(z <= CLIP_LOCAL_Z) 안쪽 구간만 3D 튜브 립으로 생성
    const addClippedArcRib = (points, radius, mat) => {
      let seg = [];
      const flush = () => {
        if (seg.length >= 3) {
          const curve = new THREE.CatmullRomCurve3(seg);
          const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, seg.length * 2), radius, 6, false), mat);
          tube.position.set(DOME_CX, DOME_CY, DOME_CZ);
          g.add(tube);
        }
        seg = [];
      };
      for (const p of points) {
        if (p.z <= CLIP_LOCAL_Z - 0.15) seg.push(p);
        else flush();
      }
      flush();
    };

    // 9개 수평 위도 링 (천장으로 올라갈수록 원이 좁아지며 구형 천장 원근 형성)
    const latThetas = [0.16, 0.32, 0.48, 0.64, 0.80, 0.96, 1.12, 1.28, 1.44];
    for (const th of latThetas) {
      const pts = [];
      const steps = 72;
      for (let i = 0; i <= steps; i++) {
        pts.push(ptOnSphere(R_RIB, th, (i / steps) * Math.PI * 2));
      }
      addClippedArcRib(pts, th < 0.25 ? 0.22 : 0.15, ribMat);
    }
    // 천장 정점 원형 오큘러스 은은한 간접 링
    const oculusPts = [];
    for (let i = 0; i <= 48; i++) oculusPts.push(ptOnSphere(R_RIB - 0.14, 0.16, (i / 48) * Math.PI * 2));
    addClippedArcRib(oculusPts, 0.06, oculusRimMat);

    // 16개 수직 경도 아치 립 (바닥에서 천장 오큘러스로 수렴)
    for (let m = 0; m < 16; m++) {
      const ph = (m / 16) * Math.PI * 2;
      const pts = [];
      for (let i = 0; i <= 32; i++) {
        const th = 0.16 + (i / 32) * (1.72 - 0.16);
        pts.push(ptOnSphere(R_RIB, th, ph));
      }
      addClippedArcRib(pts, 0.16, ribMat);
    }

    // 3) 뒷벽 확장 무광 가림막 (x ∈ ±19.6 바깥쪽 & y > 26.8 상단부만 마감 — 라운지 문 100% 개방)
    const addRearMask = (w, h, x, y) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), matteWallMat);
      m.position.set(x, y, CLIP_WORLD_Z);
      m.rotation.y = Math.PI;
      g.add(m);
    };
    addRearMask(24.0, 72.0, -(ROOM.xMax + 12.0), 22.0);
    addRearMask(24.0, 72.0,  (ROOM.xMax + 12.0), 22.0);
    addRearMask(90.0, 32.0,  0, ROOM.h + 15.8);

    // 4) 로컬 영상·실시간 스트리밍용 — 바닥에서 천장 정점(theta=0.02)까지 완전히 감싸는 곡면 LED 돔 스크린!
    //    천장 극점 왜곡(pinch)이 없는 방위각 등거리(Azimuthal Equidistant) 돔 UV 매핑 적용
    const phiLen = 3.22;                    // 좌우 185° 풀 반구 랩
    const phiStart = Math.PI * 1.5 - phiLen / 2;
    const thetaStart = 0.02;                // 천장 최상단 정점까지 빈틈없이 도달!
    const thetaLen = 1.76;                  // 바닥 지평선 아래까지
    const domeScreenGeo = new THREE.SphereGeometry(R_VIDEO, 64, 44, phiStart, phiLen, thetaStart, thetaLen);
    const dPos = domeScreenGeo.attributes.position;
    const dUv = domeScreenGeo.attributes.uv;
    const p0 = 0.66, cosP0 = Math.cos(p0), sinP0 = Math.sin(p0);
    const fovH = 2.70, fovV = 1.78;
    for (let i = 0; i < dPos.count; i++) {
      const vx = dPos.getX(i), vy = dPos.getY(i), vz = dPos.getZ(i);
      const len = Math.hypot(vx, vy, vz) || 1;
      const nx = vx / len, ny = vy / len, nz = vz / len;
      const px = nx;
      const py = ny * cosP0 + nz * sinP0;
      const pz = ny * sinP0 - nz * cosP0;
      const ang = Math.acos(clamp(pz, -1, 1));
      const r2 = Math.hypot(px, py);
      const sc = r2 > 1e-6 ? ang / r2 : 1.0;
      dUv.setXY(i, 0.5 + (px * sc) / fovH, 0.5 + (py * sc) / fovV);
    }
    dUv.needsUpdate = true;

    this.sphereIdleDome = null;
    this.sphereScreen = new THREE.Mesh(
      domeScreenGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide, toneMapped: false, fog: false }),
    );
    this.sphereScreen.position.set(DOME_CX, DOME_CY, DOME_CZ);
    this.sphereScreen.visible = false;
    g.add(this.sphereScreen);

    // 5) 스피어 곡면 자막 아크 스트립 (subTex 공유 — WebGL 돔 영상 시 사용)
    const subPhiLen = 1.15;
    const subPhiStart = Math.PI * 1.5 - subPhiLen / 2;
    const subGeo = new THREE.SphereGeometry(R_SUB, 36, 10, subPhiStart, subPhiLen, 1.34, 0.28);
    const suv = subGeo.attributes.uv;
    for (let i = 0; i < suv.count; i++) suv.setX(i, 1.0 - suv.getX(i));
    suv.needsUpdate = true;
    this.sphereSubMesh = new THREE.Mesh(
      subGeo,
      new THREE.MeshBasicMaterial({
        map: this.subTex, transparent: true, side: THREE.BackSide,
        depthTest: true, depthWrite: false, toneMapped: false, fog: false,
      }),
    );
    this.sphereSubMesh.position.set(DOME_CX, DOME_CY, DOME_CZ);
    this.sphereSubMesh.visible = false;
    this.sphereSubMesh.renderOrder = 20;
    g.add(this.sphereSubMesh);

    // 6) 후면 매트 블랙 발코니 파사드 & 섹터 번호판 (101 · 201 · 301 · 401 — 라운지 침범 없도록 얇게 밀착)
    const fasciaMat = new THREE.MeshStandardMaterial({ color: 0x0f1117, roughness: 0.85, metalness: 0.18 });
    const rearBeam = new THREE.Mesh(new THREE.BoxGeometry(ROOM.xMax * 2, 1.05, 0.32), fasciaMat);
    rearBeam.position.set(0, LOUNGE_FLOOR_Y + DOOR_H + 1.45, ROOM.zMax - 0.22);
    g.add(rearBeam);

    const makeSecBadge = (numStr) => {
      const tex = makeCanvasTex(128, (ctx, W, H) => {
        ctx.fillStyle = "#0b0c10";
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = "rgba(255,255,255,0.28)";
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, W - 8, H - 8);
        ctx.fillStyle = "#f2f4f8";
        ctx.font = '800 58px "Archivo", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(numStr, W / 2, H / 2 + 2);
      }, { w: 128, h: 72, repeat: [1, 1], color: true, aniso: this.maxAniso });
      const bMat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff });
      this.dimFixedMats.push({ m: bMat, base: new THREE.Color(0xffffff) });
      return new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.56), bMat);
    };
    [["101", -14.2], ["201", -4.5], ["301", 4.5], ["401", 14.2]].forEach(([lbl, bx]) => {
      const badge = makeSecBadge(lbl);
      badge.position.set(bx, LOUNGE_FLOOR_Y + DOOR_H + 1.45, ROOM.zMax - 0.41);
      badge.rotation.y = Math.PI;
      g.add(badge);
    });

    // 7) 돔 구면 립과 매트 곡면 음영을 또렷하게 살려 주는 건축 간접 조명 (재생 중 조명 끄면 자동 어두워짐)
    this.sphereLights = [];
    [
      [0,     30.0,  9.5, 0xd2def2, 165, 62],   // 천장 오큘러스 통합 워시
      [0,     15.0, 21.0, 0xf2dfc4,  85, 46],   // 후면 발코니 은은한 웜 워시
    ].forEach(([lx, ly, lz, col, inten, dist]) => {
      const pl = new THREE.PointLight(col, inten, dist, 1.35);
      pl.position.set(lx, ly, lz);
      g.add(pl);
      this.sphereLights.push({ l: pl, base: inten });
    });

    g.visible = !!this.pal.sphere;
    this.scene.add(g);
    this.sphereGroup = g;
  }

  /** 43채널 음향 배치와 시각적으로 일치하는 실사 3D 상영관 스피커 (텍스처 폴리우레아 인클로저 + 타공 그릴/우퍼/혼 + 뒷벽 간판 비겹침 배치) */
  _buildSpeakers3D() {
    const { scene } = this;
    const C = "/watchroom/textures/cinema/";
    const aniso = this.maxAniso;
    const cabMat = new THREE.MeshStandardMaterial({
      color: 0xd8dce4,
      map: loadPbrTex(C + "speaker_cab_albedo.jpg", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "speaker_cab_normal.jpg", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: loadPbrTex(C + "speaker_cab_rough.jpg", { repeat: [1, 1], color: false, aniso }),
      aoMap: loadPbrTex(C + "speaker_cab_ao.jpg", { repeat: [1, 1], color: false, aniso }),
      aoMapIntensity: 0.65,
      roughness: 0.80, metalness: 0.16, envMapIntensity: 0.45,
    });
    const grilleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: loadPbrTex(C + "speaker_grille_albedo.jpg", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "speaker_grille_normal.jpg", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: loadPbrTex(C + "speaker_grille_rough.jpg", { repeat: [1, 1], color: false, aniso }),
      aoMap: loadPbrTex(C + "speaker_grille_ao.jpg", { repeat: [1, 1], color: false, aniso }),
      aoMapIntensity: 0.82,
      roughness: 0.58, metalness: 0.52, envMapIntensity: 0.65,
    });

    const sideCabGeo = new THREE.BoxGeometry(0.42, 0.88, 0.58);
    const sideGrilleGeo = new THREE.PlaneGeometry(0.50, 0.78);
    this.sideCabs = new THREE.InstancedMesh(sideCabGeo, cabMat, 16);
    this.sideGrilles = new THREE.InstancedMesh(sideGrilleGeo, grilleMat, 16);
    const dummy = new THREE.Object3D();
    (this.boxShellGroup || scene).add(this.sideCabs, this.sideGrilles);

    // 후면 서라운드 스피커: LOUNGE 간판(y=14.66) 위로 충분히 띄워(y=16.55) 겹침 원천 제거
    const rearCabs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.58, 0.84, 0.42), cabMat, 8);
    const rearGrilles = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.50, 0.74), grilleMat, 8);
    let ri = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = 3.2 + (i / 3) * (ROOM.xMax - 4.8);
        dummy.position.set(sx * x, 16.55, ROOM.zMax - 0.24);
        dummy.rotation.set(0.22, 0, 0);
        dummy.updateMatrix();
        rearCabs.setMatrixAt(ri, dummy.matrix);
        dummy.position.set(sx * x, 16.55 - 0.214 * Math.sin(0.22), ROOM.zMax - 0.24 - 0.214 * Math.cos(0.22));
        dummy.rotation.set(-0.22, Math.PI, 0);
        dummy.updateMatrix();
        rearGrilles.setMatrixAt(ri, dummy.matrix);
        ri++;
      }
    }
    (this.boxShellGroup || scene).add(rearCabs, rearGrilles);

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
    (this.boxShellGroup || scene).add(overCabs);

    const subGeo = new THREE.BoxGeometry(1.55, 0.92, 0.85);
    const subMesh = new THREE.InstancedMesh(subGeo, cabMat, 4);
    [-9.6, -3.2, 3.2, 9.6].forEach((x, i) => {
      dummy.position.set(x, 0.82, ROOM.zMin + 1.45);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      subMesh.setMatrixAt(i, dummy.matrix);
    });
    (this.boxShellGroup || scene).add(subMesh);
  }

  /** 테마 전환 시 벽등·IES 워시·측면 스피커·수평 릴리프 바·하부 월넛 몰딩을 현재 계단 경사(groundY)에 맞춰 충돌 0%로 자동 정렬합니다. */
  _updateSideWallFixtures() {
    const spec = ACTIVE_LAYOUT || SEAT_LAYOUTS.classic;
    const baseFloorY = rowBaseY(spec, 0);
    const m4 = new THREE.Matrix4();
    const dum = new THREE.Object3D();
    const wallY = (z, sx) => groundY(z, sx * (ROOM.xMax - 0.8));

    // 1) 벽등 9기/측 (z = -16.4 + i*4.75, y = wallY + 4.35 -> y 범위 +3.21..+5.49)
    const sconceCount = this._sconceCount || 9;
    let si = 0, capIdx = 0, wi = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < sconceCount; i++) {
        const z = -16.4 + i * 4.75;
        const y = wallY(z, sx) + 4.35;
        if (this.sconceMesh) {
          m4.makeTranslation(sx * (ROOM.xMax - 0.20), y, z);
          this.sconceMesh.setMatrixAt(si, m4);
        }
        if (this.bracketMesh) {
          m4.makeTranslation(sx * (ROOM.xMax - 0.11), y, z);
          this.bracketMesh.setMatrixAt(si, m4);
        }
        if (this.capsMesh) {
          m4.makeTranslation(sx * (ROOM.xMax - 0.18), y + 1.09, z);
          this.capsMesh.setMatrixAt(capIdx++, m4);
          m4.makeTranslation(sx * (ROOM.xMax - 0.18), y - 1.09, z);
          this.capsMesh.setMatrixAt(capIdx++, m4);
        }
        if (this.sconceWashMesh) {
          dum.position.set(sx * (ROOM.xMax - 0.062), y + 0.07, z);
          dum.rotation.set(0, sx > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
          dum.scale.set(1, 1, 1);
          dum.updateMatrix();
          this.sconceWashMesh.setMatrixAt(wi, dum.matrix);
        }
        if (this.sconceHalos && this.sconceHalos[wi]) {
          this.sconceHalos[wi].position.set(sx * (ROOM.xMax - 0.36), y, z);
        }
        si++; wi++;
      }
    }
    if (this.sconceMesh) this.sconceMesh.instanceMatrix.needsUpdate = true;
    if (this.bracketMesh) this.bracketMesh.instanceMatrix.needsUpdate = true;
    if (this.capsMesh) this.capsMesh.instanceMatrix.needsUpdate = true;
    if (this.sconceWashMesh) this.sconceWashMesh.instanceMatrix.needsUpdate = true;

    // 2) 측면 서라운드 스피커 8기/측 — 벽등 9기의 정확한 중간 지점(z = -16.4 + (i+0.5)*4.75, 2.375m 이격) + 상부 배치(y = wallY + 5.95)
    if (this.sideCabs && this.sideGrilles) {
      let idx = 0;
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 8; i++) {
          const z = -16.4 + (i + 0.5) * 4.75;
          const y = wallY(z, sx) + 5.95;
          const tilt = sx * 0.18;
          dum.position.set(sx * (ROOM.xMax - 0.275), y, z);
          dum.rotation.set(0, 0, tilt);
          dum.scale.set(1, 1, 1);
          dum.updateMatrix();
          this.sideCabs.setMatrixAt(idx, dum.matrix);

          const offX = -sx * 0.214 * Math.cos(tilt);
          const offY = -0.214 * Math.sin(Math.abs(tilt));
          dum.position.set(sx * (ROOM.xMax - 0.275) + offX, y + offY, z);
          dum.rotation.order = "ZYX";
          dum.rotation.set(0, sx > 0 ? -Math.PI / 2 : Math.PI / 2, tilt);
          dum.updateMatrix();
          this.sideGrilles.setMatrixAt(idx, dum.matrix);
          dum.rotation.order = "XYZ";
          idx++;
        }
      }
      this.sideCabs.instanceMatrix.needsUpdate = true;
      this.sideGrilles.instanceMatrix.needsUpdate = true;
    }

    // 3) 상부 수평 어쿠스틱 릴리프 바 (스피커 상단 +6.42 위로 1m 이상 안전 이격: wallY + 7.45)
    if (this.wallPanels && this._stripSpecs) {
      let pi = 0;
      for (const sx of [-1, 1]) {
        for (const [sz, sy, slen] of this._stripSpecs) {
          const safeY = Math.max(sy, wallY(sz, sx) + 7.45);
          dum.position.set(sx * (ROOM.xMax - 0.08), safeY, sz);
          dum.scale.set(1, 1, slen);
          dum.rotation.set(0, 0, 0);
          dum.updateMatrix();
          this.wallPanels.setMatrixAt(pi++, dum.matrix);
        }
      }
      this.wallPanels.instanceMatrix.needsUpdate = true;
    }

    // 4) 앞쪽 비상구 수직 높이도 현재 레이아웃 최하단 바닥(baseFloorY)에 밀착
    if (this.stdExitParts) {
      for (const eg of this.stdExitParts) eg.position.y = baseFloorY;
    }

    // 5) 하부 월넛 웨인스코팅 몰딩을 현재 레이아웃 계단 경사에 정확히 맞춰 재구성
    if (this.woodDadoGroup && this._woodDadoMat && this._doorFrameDark) {
      while (this.woodDadoGroup.children.length) {
        const ch = this.woodDadoGroup.children[0];
        this.woodDadoGroup.remove(ch);
        if (ch.geometry) ch.geometry.dispose();
      }
      const dadoW = spec.rowPitch + 0.05;
      for (const sx of [-1, 1]) {
        for (let r = 0; r < SEAT_ROWS; r++) {
          const zc = rowBaseZ(spec, r);
          const yc = rowBaseY(spec, r) + 1.15;
          const wSlab = new THREE.Mesh(makeWorldBoxGeo(0.10, 2.3, dadoW, 1.8, 2.3), this._woodDadoMat);
          wSlab.position.set(sx * (ROOM.xMax - 0.055), yc, zc);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.06, dadoW), this._doorFrameDark);
          rail.position.set(sx * (ROOM.xMax - 0.070), yc + 1.17, zc);
          this.woodDadoGroup.add(wSlab, rail);
        }
      }
    }
  }

  /** 두 번째 이미지처럼 둥근 헤드레스트 · 곡선 등받이 · 두툼한 쿠션 · 컵홀더 팔걸이를 갖춘 프리미엄 리클라이너 좌석 (288석) */
  _buildSeats() {
    const { scene, tex } = this;

    // 도우미: 둥근 모서리 사각형 Shape 생성
    const roundRect = (w, h, r) => {
      const s = new THREE.Shape();
      const hw = w / 2, hh = h / 2;
      s.moveTo(-hw + r, -hh);
      s.lineTo(hw - r, -hh);
      s.quadraticCurveTo(hw, -hh, hw, -hh + r);
      s.lineTo(hw, hh - r);
      s.quadraticCurveTo(hw, hh, hw - r, hh);
      s.lineTo(-hw + r, hh);
      s.quadraticCurveTo(-hw, hh, -hw, hh - r);
      s.lineTo(-hw, -hh + r);
      s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
      return s;
    };

    // 1) 하부 강철 받침대 & 발판
    const baseGeo = new THREE.BoxGeometry(0.68, 0.34, 0.56);
    baseGeo.translate(0, 0.17, 0.04);

    // 2) 두툼한 라운드 좌석 쿠션 (크리즈 스무딩 법선 + 최적화 베벨로 5.5배 경량화, 곡면 매끄러움 유지!)
    const cushShape = roundRect(0.84, 0.16, 0.065);
    let cushionGeo = new THREE.ExtrudeGeometry(cushShape, {
      depth: 0.66, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.058, bevelSize: 0.046, bevelSegments: 3,
    });
    cushionGeo = applyBoxUV(cushionGeo, 0.58, 0.58, true);
    cushionGeo.translate(0, 0.44, -0.35);
    bakeSeatContactAO(cushionGeo, "cushion");

    // 3) 인체공학적으로 뒤로 14도 젖혀진 둥근 등받이
    const backShape = roundRect(0.86, 0.72, 0.095);
    let backGeo = new THREE.ExtrudeGeometry(backShape, {
      depth: 0.13, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.058, bevelSize: 0.052, bevelSegments: 3,
    });
    backGeo = applyBoxUV(backGeo, 0.58, 0.58, true);
    backGeo.rotateX(-0.22);
    backGeo.translate(0, 0.86, 0.25);
    bakeSeatContactAO(backGeo, "back");

    // 4) 상단 독립 둥근 헤드레스트 베개
    const headShape = roundRect(0.76, 0.24, 0.105);
    let headGeo = new THREE.ExtrudeGeometry(headShape, {
      depth: 0.12, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.052, bevelSize: 0.046, bevelSegments: 3,
    });
    headGeo = applyBoxUV(headGeo, 0.54, 0.54, true);
    headGeo.rotateX(-0.12);
    headGeo.translate(0, 1.30, 0.33);
    bakeSeatContactAO(headGeo, "head");

    // 5) 와이드 측면 팔걸이 날개 패널 (좌·우 각 1개, 경량 스무딩 베벨 + Contact AO)
    const armShape = roundRect(0.15, 0.54, 0.045);
    let armGeo = new THREE.ExtrudeGeometry(armShape, {
      depth: 0.74, curveSegments: 5, bevelEnabled: true, bevelThickness: 0.032, bevelSize: 0.026, bevelSegments: 2,
    });
    armGeo = applyBoxUV(armGeo, 0.46, 0.46, true);
    armGeo.translate(0, 0.44, -0.34);
    bakeSeatContactAO(armGeo, "arm");

    // 6) 팔걸이 앞쪽 컵홀더 링
    const cupGeo = new THREE.CylinderGeometry(0.052, 0.046, 0.05, 10);
    cupGeo.translate(0, 0.725, -0.22);

    const sp = SEAT_MATERIAL_PROFILES[this.themeKey] || SEAT_MATERIAL_PROFILES.classic;
    const bpSeat = this._brushedPbr || {};
    this.seatFabricMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: tex.seatMap, normalMap: tex.seatNormal, normalScale: new THREE.Vector2(sp.normalScale, sp.normalScale),
      roughnessMap: tex.seatRough, aoMap: tex.seatAo, aoMapIntensity: sp.aoIntensity,
      roughness: sp.roughness, metalness: sp.metalness,
      clearcoat: sp.clearcoat, clearcoatRoughness: sp.clearcoatRoughness,
      sheen: sp.sheen, sheenRoughness: sp.sheenRoughness,
      sheenColor: new THREE.Color(sp.sheenColor),
      envMapIntensity: sp.envMapIntensity,
    });
    const C_ARM = "/watchroom/textures/cinema/";
    this.seatArmMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: loadPbrTex(C_ARM + "leather_arm_albedo.jpg", { repeat: [1, 1], color: true, aniso: this.maxAniso }),
      normalMap: loadPbrTex(C_ARM + "leather_arm_normal.jpg", { repeat: [1, 1], color: false, aniso: this.maxAniso }),
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: loadPbrTex(C_ARM + "leather_arm_rough.jpg", { repeat: [1, 1], color: false, aniso: this.maxAniso }),
      aoMap: loadPbrTex(C_ARM + "leather_arm_ao.jpg", { repeat: [1, 1], color: false, aniso: this.maxAniso }),
      aoMapIntensity: 0.78,
      roughness: 0.56, metalness: 0.05, envMapIntensity: 0.55,
    });
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x15161a, map: bpSeat.map || null, normalMap: bpSeat.normalMap || null, normalScale: new THREE.Vector2(0.25, 0.25),
      roughnessMap: bpSeat.roughnessMap || null, roughness: 0.52, metalness: 0.55, envMapIntensity: 0.65,
    });
    const cupMat = new THREE.MeshStandardMaterial({
      color: 0x0d0e12, map: bpSeat.map || null, normalMap: bpSeat.normalMap || null, normalScale: new THREE.Vector2(0.2, 0.2),
      roughnessMap: bpSeat.roughnessMap || null, roughness: 0.30, metalness: 0.75, envMapIntensity: 0.9,
    });

    this.seatCushion = new THREE.InstancedMesh(cushionGeo, this.seatFabricMat, THEATER_SEAT_COUNT);
    this.seatBack = new THREE.InstancedMesh(backGeo, this.seatFabricMat, THEATER_SEAT_COUNT);
    this.seatHead = new THREE.InstancedMesh(headGeo, this.seatFabricMat, THEATER_SEAT_COUNT);
    this.seatBase = new THREE.InstancedMesh(baseGeo, baseMat, THEATER_SEAT_COUNT);
    this.seatArms = new THREE.InstancedMesh(armGeo, this.seatArmMat, THEATER_SEAT_COUNT * 2);
    this.seatCups = new THREE.InstancedMesh(cupGeo, cupMat, THEATER_SEAT_COUNT * 2);

    // 7) 좌석 바닥 1-드로우콜 Contact AO 그림자 (카펫 위 의자 들뜸 완전 제거)
    const aoCan = document.createElement("canvas");
    aoCan.width = aoCan.height = 128;
    const aoCtx = aoCan.getContext("2d");
    const aoGrd = aoCtx.createRadialGradient(64, 64, 14, 64, 64, 62);
    aoGrd.addColorStop(0.0, "rgba(0,0,0,0.74)");
    aoGrd.addColorStop(0.55, "rgba(0,0,0,0.44)");
    aoGrd.addColorStop(0.82, "rgba(0,0,0,0.14)");
    aoGrd.addColorStop(1.0, "rgba(0,0,0,0.0)");
    aoCtx.fillStyle = aoGrd;
    aoCtx.fillRect(0, 0, 128, 128);
    const floorAoTex = new THREE.CanvasTexture(aoCan);
    const floorAoGeo = new THREE.PlaneGeometry(1.34, 1.18);
    floorAoGeo.rotateX(-Math.PI / 2);
    floorAoGeo.translate(0, 0.008, 0.04);
    const floorAoMat = new THREE.MeshBasicMaterial({
      map: floorAoTex, transparent: true, opacity: 0.88, depthWrite: false, fog: true,
    });
    this.seatFloorAO = new THREE.InstancedMesh(floorAoGeo, floorAoMat, THEATER_SEAT_COUNT);
    [this.seatCushion, this.seatBack, this.seatHead].forEach((im) => {
      im.castShadow = true;
      im.receiveShadow = true;
    });
    [this.seatBase, this.seatArms].forEach((im) => {
      im.castShadow = false;
      im.receiveShadow = true;
    });

    // 8) 샤넬 시네마 전용 오뜨 꾸뛰르 샴페인 골드 좌석 트림 (헤드레스트 골드 크레스트 · 팔걸이 골드 인레이 · 브라스 컵홀더 링)
    const chGoldMat = new THREE.MeshStandardMaterial({
      color: 0xe0bd7d,
      map: bpSeat.map || null, normalMap: bpSeat.normalMap || null, normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: bpSeat.roughnessMap || null,
      roughness: 0.22, metalness: 0.92, envMapIntensity: 1.45,
    });
    const crestGeo = new THREE.BoxGeometry(0.68, 0.026, 0.042);
    crestGeo.translate(0, 1.445, 0.34);
    const armTrimGeo = new THREE.BoxGeometry(0.022, 0.018, 0.68);
    armTrimGeo.translate(0, 0.728, -0.02);
    const cupGoldGeo = new THREE.TorusGeometry(0.054, 0.0085, 8, 16);
    cupGoldGeo.rotateX(Math.PI / 2);
    cupGoldGeo.translate(0, 0.752, -0.22);

    this.chanelSeatCrest = new THREE.InstancedMesh(crestGeo, chGoldMat, THEATER_SEAT_COUNT);
    this.chanelSeatArmTrim = new THREE.InstancedMesh(armTrimGeo, chGoldMat, THEATER_SEAT_COUNT * 2);
    this.chanelSeatCupGold = new THREE.InstancedMesh(cupGoldGeo, chGoldMat, THEATER_SEAT_COUNT * 2);
    this.chanelSeatGroup = new THREE.Group();
    this.chanelSeatGroup.add(this.chanelSeatCrest, this.chanelSeatArmTrim, this.chanelSeatCupGold);
    this.chanelSeatGroup.visible = !!(this.pal && this.pal.chanel);

    // 샤넬 팔걸이 전용 블랙 마틀라쎄 퀄팅 가죽 맵 준비
    this._stdArmMaps = {
      map: this.seatArmMat.map,
      normalMap: this.seatArmMat.normalMap,
      roughnessMap: this.seatArmMat.roughnessMap,
      aoMap: this.seatArmMat.aoMap,
    };
    const CH_B = "/watchroom/textures/chanel/";
    this._chanelArmMaps = {
      map: loadPbrTex(CH_B + "quilted_black_albedo.jpg", { repeat: [0.85, 0.85], color: true, aniso: this.maxAniso }),
      normalMap: loadPbrTex(CH_B + "quilted_leather_normal.jpg", { repeat: [0.85, 0.85], color: false, aniso: this.maxAniso }),
      roughnessMap: loadPbrTex(CH_B + "quilted_leather_rough.jpg", { repeat: [0.85, 0.85], color: false, aniso: this.maxAniso }),
      aoMap: loadPbrTex(CH_B + "quilted_leather_ao.jpg", { repeat: [0.85, 0.85], color: false, aniso: this.maxAniso }),
    };
    this._syncSeatArmStyle(!!(this.pal && this.pal.chanel));

    this._applySeatMatrices();
    scene.add(
      this.seatCushion, this.seatBack, this.seatHead, this.seatBase,
      this.seatArms, this.seatCups, this.seatFloorAO, this.chanelSeatGroup
    );
    this._paintSeats();
  }

  _syncSeatArmStyle(isChanel) {
    if (!this.seatArmMat || !this._stdArmMaps || !this._chanelArmMaps) return;
    const m = isChanel ? this._chanelArmMaps : this._stdArmMaps;
    this.seatArmMat.map = m.map;
    this.seatArmMat.normalMap = m.normalMap;
    this.seatArmMat.roughnessMap = m.roughnessMap;
    this.seatArmMat.aoMap = m.aoMap;
    this.seatArmMat.roughness = isChanel ? 0.36 : 0.56;
    this.seatArmMat.metalness = isChanel ? 0.08 : 0.05;
    this.seatArmMat.envMapIntensity = isChanel ? 0.92 : 0.55;
    this.seatArmMat.needsUpdate = true;
  }

  /** 현재 상영관의 SEATS 좌표·회전(yaw)을 모든 좌석 인스턴스에 즉시 반영합니다. */
  _applySeatMatrices() {
    if (!this.seatCushion) return;
    const dum = new THREE.Object3D();
    for (let i = 0; i < THEATER_SEAT_COUNT; i++) {
      const s = SEATS[i];
      const yaw = s.yaw || 0;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      dum.position.set(s.x, s.y, s.z);
      dum.rotation.set(0, yaw, 0);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      this.seatCushion.setMatrixAt(i, dum.matrix);
      this.seatBack.setMatrixAt(i, dum.matrix);
      this.seatHead.setMatrixAt(i, dum.matrix);
      if (this.seatBase) this.seatBase.setMatrixAt(i, dum.matrix);
      if (this.seatFloorAO) this.seatFloorAO.setMatrixAt(i, dum.matrix);
      if (this.chanelSeatCrest) this.chanelSeatCrest.setMatrixAt(i, dum.matrix);

      // 좌·우 팔걸이 & 컵홀더 & 샤넬 골드 트림도 좌석 회전각에 맞춰 정확히 회전 배치
      dum.position.set(s.x - 0.52 * cos, s.y, s.z + 0.52 * sin);
      dum.updateMatrix();
      this.seatArms.setMatrixAt(i * 2, dum.matrix);
      if (this.seatCups) this.seatCups.setMatrixAt(i * 2, dum.matrix);
      if (this.chanelSeatArmTrim) this.chanelSeatArmTrim.setMatrixAt(i * 2, dum.matrix);
      if (this.chanelSeatCupGold) this.chanelSeatCupGold.setMatrixAt(i * 2, dum.matrix);

      dum.position.set(s.x + 0.52 * cos, s.y, s.z - 0.52 * sin);
      dum.updateMatrix();
      this.seatArms.setMatrixAt(i * 2 + 1, dum.matrix);
      if (this.seatCups) this.seatCups.setMatrixAt(i * 2 + 1, dum.matrix);
      if (this.chanelSeatArmTrim) this.chanelSeatArmTrim.setMatrixAt(i * 2 + 1, dum.matrix);
      if (this.chanelSeatCupGold) this.chanelSeatCupGold.setMatrixAt(i * 2 + 1, dum.matrix);
    }
    this.seatCushion.instanceMatrix.needsUpdate = true;
    this.seatBack.instanceMatrix.needsUpdate = true;
    this.seatHead.instanceMatrix.needsUpdate = true;
    if (this.seatBase) this.seatBase.instanceMatrix.needsUpdate = true;
    if (this.seatFloorAO) this.seatFloorAO.instanceMatrix.needsUpdate = true;
    this.seatArms.instanceMatrix.needsUpdate = true;
    if (this.seatCups) this.seatCups.instanceMatrix.needsUpdate = true;
    if (this.chanelSeatCrest) this.chanelSeatCrest.instanceMatrix.needsUpdate = true;
    if (this.chanelSeatArmTrim) this.chanelSeatArmTrim.instanceMatrix.needsUpdate = true;
    if (this.chanelSeatCupGold) this.chanelSeatCupGold.instanceMatrix.needsUpdate = true;
    this.seatCushion.computeBoundingSphere();
    this.seatBack.computeBoundingSphere();
    this.seatHead.computeBoundingSphere();
  }

  _paintSeats() {
    const c = new THREE.Color();
    for (let i = 0; i < THEATER_SEAT_COUNT; i++) {
      const taken = this.occupied.has(i);
      const vSeed = ((i * 2654435761) >>> 0) % 100 / 100; // 결정론적 좌석별 미세 사용감/결 편차
      const jitter = 0.93 + vSeed * 0.12;
      if (i === this.hoverSeat && !taken) c.setHex(this.pal.hover);
      else if (i === this.mySeat) c.setHex(this.pal.seat).multiplyScalar(1.08);
      else c.setHex(this.pal.seat).multiplyScalar((taken ? 0.45 : 1) * jitter);
      this.seatCushion.setColorAt(i, c);
      this.seatBack.setColorAt(i, c);
      if (this.seatHead) this.seatHead.setColorAt(i, c);
    }
    this.seatCushion.instanceColor.needsUpdate = true;
    this.seatBack.instanceColor.needsUpdate = true;
    if (this.seatHead) this.seatHead.instanceColor.needsUpdate = true;
    this._paintCafeChairs();
  }

  /** 방을 만든 뒤에도 실시간으로 극장 스타일(16:9 ↔ IMAX GT 1.43:1 포함)을 바꿉니다. */
  setTheme(key) {
    if (!THEMES[key] || key === this.themeKey) return false;
    this.themeKey = key;
    this.pal = THEMES[key];
    const pal = this.pal;

    const oldTex = this.tex;
    const tex = buildThemeTextures(pal, this.maxAniso, key);
    this.tex = tex;

    const isCh = !!pal.chanel;
    this.matCarpet.color.setHex(isCh ? 0xffffff : pal.carpet);
    this.matCarpet.map = tex.carpetMap;
    this.matCarpet.normalMap = tex.carpetNormal;
    this.matCarpet.roughnessMap = tex.carpetRough;
    this.matCarpet.aoMap = tex.carpetAo || null;
    if (this.matCarpet.sheenColor) this.matCarpet.sheenColor.setHex(isCh ? 0xb8242b : pal.carpetAcc);
    this.matCarpet.needsUpdate = true;

    this.matWall.color.setHex(isCh ? 0xffffff : pal.wall);
    this.matWall.map = tex.wallMap;
    this.matWall.normalMap = tex.wallNormal;
    this.matWall.roughnessMap = tex.wallRough;
    this.matWall.aoMap = tex.wallAo || null;
    this.matWall.needsUpdate = true;

    if (this.wallPanelMat) {
      this.wallPanelMat.map = tex.wallMap;
      this.wallPanelMat.normalMap = tex.wallNormal;
      this.wallPanelMat.roughnessMap = tex.wallRough;
      this.wallPanelMat.aoMap = tex.wallAo || null;
      this.wallPanelMat.needsUpdate = true;
    }
    this._paintWallPanels();

    this.matCeil.color.setHex(isCh ? 0xffffff : 0x7a7e88);
    this.matCeil.map = tex.ceilMap;
    this.matCeil.normalMap = tex.ceilNormal;
    this.matCeil.roughnessMap = tex.ceilRough || null;
    this.matCeil.aoMap = tex.ceilAo || null;
    this.matCeil.needsUpdate = true;

    this.matStage.color.setHex(isCh ? 0xffffff : pal.stage);
    this.matStage.roughness = isCh ? 0.92 : 0.46;
    this.matStage.metalness = isCh ? 0.02 : 0.08;
    this.matStage.envMapIntensity = isCh ? 0.26 : 0.72;
    this.matStage.map = tex.stageMap;
    this.matStage.normalMap = tex.stageNormal;
    this.matStage.roughnessMap = tex.stageRough;
    this.matStage.aoMap = tex.stageAo || null;
    this.matStage.needsUpdate = true;

    this.matCurtain.color.setHex(isCh ? 0xffffff : pal.curtain);
    this.matCurtain.map = tex.curtainMap;
    this.matCurtain.normalMap = tex.curtainNormal;
    this.matCurtain.roughnessMap = tex.curtainRough;
    this.matCurtain.aoMap = tex.curtainAo || null;
    if (this.matCurtain.sheenColor) this.matCurtain.sheenColor.setHex(isCh ? 0xc4222c : pal.seat);
    this.matCurtain.needsUpdate = true;

    const sp = SEAT_MATERIAL_PROFILES[key] || SEAT_MATERIAL_PROFILES.classic;
    this.seatFabricMat.map = tex.seatMap;
    this.seatFabricMat.normalMap = tex.seatNormal;
    this.seatFabricMat.normalScale.set(sp.normalScale, sp.normalScale);
    this.seatFabricMat.roughnessMap = tex.seatRough;
    this.seatFabricMat.aoMap = tex.seatAo || null;
    this.seatFabricMat.aoMapIntensity = sp.aoIntensity;
    this.seatFabricMat.roughness = sp.roughness;
    this.seatFabricMat.metalness = sp.metalness;
    this.seatFabricMat.clearcoat = sp.clearcoat;
    this.seatFabricMat.clearcoatRoughness = sp.clearcoatRoughness;
    this.seatFabricMat.sheen = sp.sheen;
    this.seatFabricMat.sheenRoughness = sp.sheenRoughness;
    if (this.seatFabricMat.sheenColor) this.seatFabricMat.sheenColor.setHex(sp.sheenColor);
    this.seatFabricMat.envMapIntensity = sp.envMapIntensity;
    this.seatFabricMat.needsUpdate = true;
    this._syncSeatArmStyle(isCh);

    const lp = LIGHTING_PROFILES[key] || LIGHTING_PROFILES.classic;
    this.lightProf = lp;
    if (this.scene.fog) {
      this.scene.fog.color.setHex(lp.fogColor);
      this.scene.fog.density = lp.fogDensity;
    }
    if (this._dynScr) {
      this._dynScr.tgtC.setHex(lp.screenC);
      this._dynScr.tgtL.setHex(lp.screenL);
      this._dynScr.tgtR.setHex(lp.screenR);
      this._dynScr.tgtT.setHex(lp.screenC);
    }
    const oldEnv = this.envRT;
    this.envRT = buildCinemaEnvMap(this.renderer, pal);
    if (this.envRT) this.scene.environment = this.envRT.texture;
    if (oldEnv) oldEnv.dispose();

    this.matAccentMetal.color.setHex(pal.accent);
    this.hemi.color.setHex(pal.hemiSky);
    this.hemi.groundColor.setHex(pal.hemiGround);
    this.dirLight.color.setHex(lp.keyColor);
    this.sconceLights.forEach((l) => l.color.setHex(pal.light));
    const themeOn = this.dim >= 0.996 ? 0 : Math.pow(Math.max(0, 1 - this.dim), 1.5);
    if (this.sconceWashMat) this.sconceWashMat.opacity = lp.washOn * 0.78 * themeOn;
    if (this.stepSpillMat) this.stepSpillMat.opacity = 0.42 * themeOn;
    if (this.stepUnderGlowMat) this.stepUnderGlowMat.opacity = 0.28 * themeOn;
    this._forceDimSync = true;

    for (const g of this.glowMats) {
      const hex = g.kind === "accent" ? pal.accent : pal.sconce;
      g.base.setHex(hex);
      g.m.color.copy(g.base).multiplyScalar(themeOn);
      if (g.m.emissive) {
        g.m.emissive.copy(g.base);
        g.m.emissiveIntensity = 1.25 * themeOn;
      }
    }

    applySeatLayout(key);
    this._rebuildSteps();
    this._updateSideWallFixtures();
    this._applySeatMatrices();
    if (this.me.seat >= 0 && this.me.seat < THEATER_SEAT_COUNT) {
      const ns = SEATS[this.me.seat];
      if (ns) {
        this.me.x = ns.x; this.me.z = ns.z + 0.02;
        this.cam.y = ns.y + EYE_SEAT;
        this.focusScreen(true);
      }
    } else if (this.zone === "theater") {
      this.baseCamY = groundY(this.me.z, this.me.x) + EYE_STAND;
    }
    this.avatars.forEach((a) => {
      if (a.seat >= 0 && a.seat < THEATER_SEAT_COUNT) a.sit(a.seat, false);
    });

    this._applyScreenLayout();
    this._fitVideoState = "";
    this._fitVideoScreen();
    this._paintSeats();
    this._bakeShadows();
    if (oldTex) oldTex.dispose();
    return true;
  }

  /* ── 화질 ── */
  setVideoScreen(el) {
    if (this.vel === el) return;
    this._fitVideoState = "";
    if (this.vtex) { this.vtex.dispose(); this.vtex = null; }
    this.vel = el || null;
    this.vscreen.visible = false;
    this.vscreen.material.map = null;
    this.vscreen.material.needsUpdate = true;
    if (this.sphereScreen) {
      this.sphereScreen.visible = false;
      this.sphereScreen.material.map = null;
      this.sphereScreen.material.needsUpdate = true;
    }
    if (!el) {
      this._fitVideoScreen();
      return;
    }
    const tex = new THREE.VideoTexture(el);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.anisotropy = this.maxAniso || 4;
    this.vtex = tex;
    this.vscreen.material.map = tex;
    this.vscreen.material.needsUpdate = true;
    if (this.sphereScreen) {
      this.sphereScreen.material.map = tex;
      this.sphereScreen.material.needsUpdate = true;
    }
    this._fitVideoScreen();
  }

  /** WebGL2 불변 텍스처(texStorage2D) 제약 대응: 자막 캔버스 높이가 바뀔 때 CanvasTexture 를 안전하게 재생성합니다. */
  _rebuildSubTexture(wantH) {
    if (!this.subCanvas || !this.subPlane) return;
    const prevLines = (this._subState && this._subState.lines) ? this._subState.lines.slice() : [];
    const prevSize = (this._subState && this._subState.size) || 24;
    this.subCanvas.height = wantH;
    this.subCtx = this.subCanvas.getContext("2d");

    const oldTex = this.subTex;
    const nextTex = new THREE.CanvasTexture(this.subCanvas);
    nextTex.colorSpace = THREE.SRGBColorSpace;
    nextTex.minFilter = THREE.LinearFilter;
    nextTex.magFilter = THREE.LinearFilter;
    nextTex.generateMipmaps = false;
    this.subTex = nextTex;

    this.subPlane.material.map = nextTex;
    this.subPlane.material.needsUpdate = true;
    if (this.sphereSubMesh && this.sphereSubMesh.material) {
      this.sphereSubMesh.material.map = nextTex;
      this.sphereSubMesh.material.needsUpdate = true;
    }
    if (oldTex) oldTex.dispose();

    this._subState = { key: "", lines: [], size: prevSize };
    if (prevLines.length) {
      this.setSubtitles(prevLines, { size: prevSize });
    }
  }

  /** 3D 스크린 하단에 영화관 영사기처럼 자막을 직접 투사합니다 (유튜브 · 로컬 파일 · 스트리밍 공통). */
  setSubtitles(lines, { size = 24 } = {}) {
    if (!this.subPlane || !this.subCtx) return;
    const arr = Array.isArray(lines) ? lines.filter((s) => s && String(s).trim()) : [];
    const sz = Math.max(14, Math.min(44, Number(size) || 24));
    const key = arr.length ? (sz + "|" + this.subCanvas.height + "|" + arr.join("\u001f")) : "";
    if (key === this._subState.key) return;
    this._subState = { key, lines: arr, size: sz };

    const cv = this.subCanvas, g = this.subCtx;
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    if (!arr.length) {
      this.subPlane.visible = false;
      if (this.sphereSubMesh) this.sphereSubMesh.visible = false;
      return;
    }

    // {i} {b} {u} 서식 파싱
    const parseStyled = (raw) => {
      const outLines = [];
      let curRuns = [];
      let stI = false, stB = false, stU = false;
      const pushText = (txt) => {
        if (!txt) return;
        const parts = txt.split("\n");
        parts.forEach((part, pi) => {
          if (pi > 0) { outLines.push(curRuns); curRuns = []; }
          if (part) curRuns.push({ t: part, i: stI, b: stB, u: stU });
        });
      };
      const re = /\{(\/?)(i|b|u)\}/gi;
      let last = 0, m;
      while ((m = re.exec(raw))) {
        pushText(raw.slice(last, m.index));
        const on = !m[1], tag = m[2].toLowerCase();
        if (tag === "i") stI = on;
        else if (tag === "b") stB = on;
        else if (tag === "u") stU = on;
        last = re.lastIndex;
      }
      pushText(raw.slice(last));
      if (curRuns.length) outLines.push(curRuns);
      return outLines;
    };

    const px = Math.round(sz * 2.55);
    const fontOf = (r) => `${r.i ? "italic " : ""}${r.b ? "800" : "600"} ${px}px "Noto Sans KR", "Archivo", system-ui, sans-serif`;
    const maxW = W * 0.88;

    // 너무 긴 줄은 스크린 폭(88%)에 맞춰 자동 줄바꿈
    const wrappedLines = [];
    for (const cue of arr) {
      for (const runs of parseStyled(String(cue))) {
        let cur = [], curW = 0;
        const flush = () => { if (cur.length) { wrappedLines.push({ runs: cur, width: curW }); cur = []; curW = 0; } };
        for (const r of runs) {
          g.font = fontOf(r);
          const tokens = r.t.split(/(\s+)/);
          for (const tok of tokens) {
            if (!tok) continue;
            const tw = g.measureText(tok).width;
            if (curW > 0 && curW + tw > maxW) {
              flush();
              const trimmed = tok.replace(/^\s+/, "");
              if (!trimmed) continue;
              const tw2 = g.measureText(trimmed).width;
              if (tw2 <= maxW) {
                cur.push({ t: trimmed, i: r.i, b: r.b, u: r.u, w: tw2 });
                curW = tw2;
              } else {
                // 공백 없는 긴 문장은 글자 단위로 분할
                let chunk = "", cw = 0;
                for (const ch of trimmed) {
                  const chw = g.measureText(ch).width;
                  if (cw > 0 && cw + chw > maxW) {
                    cur.push({ t: chunk, i: r.i, b: r.b, u: r.u, w: cw });
                    curW += cw;
                    flush();
                    chunk = ch; cw = chw;
                  } else { chunk += ch; cw += chw; }
                }
                if (chunk) { cur.push({ t: chunk, i: r.i, b: r.b, u: r.u, w: cw }); curW += cw; }
              }
            } else {
              cur.push({ t: tok, i: r.i, b: r.b, u: r.u, w: tw });
              curW += tw;
            }
          }
        }
        flush();
      }
    }

    if (!wrappedLines.length) {
      this.subPlane.visible = false;
      if (this.sphereSubMesh) this.sphereSubMesh.visible = false;
      return;
    }

    // 최대 4줄까지 하단 정렬해 극장 스크린 하단 안전 영역에 투사
    const showLines = wrappedLines.slice(-4);
    const lineH = Math.round(px * 1.34);
    const bottomPad = Math.max(42, Math.round(H * 0.11));
    let y = H - bottomPad - (showLines.length - 1) * lineH;

    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.lineJoin = "round";
    g.miterLimit = 2;

    for (const ln of showLines) {
      let x = (W - ln.width) * 0.5;
      for (const r of ln.runs) {
        g.font = fontOf(r);
        // 1) 부드러운 시네마 드롭 섀도우 + 외곽선 (밝은 장면에서도 선명한 가독성)
        g.save();
        g.shadowColor = "rgba(0, 0, 0, 0.92)";
        g.shadowBlur = Math.max(8, Math.round(px * 0.22));
        g.shadowOffsetX = 0;
        g.shadowOffsetY = Math.max(2, Math.round(px * 0.06));
        g.strokeStyle = "rgba(0, 0, 0, 0.86)";
        g.lineWidth = Math.max(4, Math.round(px * 0.11));
        g.strokeText(r.t, x, y);
        g.fillStyle = "#F7F7F5";
        g.fillText(r.t, x, y);
        g.restore();

        if (r.u) {
          g.fillStyle = "#F7F7F5";
          g.fillRect(x, y + Math.round(px * 0.10), r.w, Math.max(2, Math.round(px * 0.055)));
        }
        x += r.w;
      }
      y += lineH;
    }

    this.subTex.needsUpdate = true;
    const useCurvedSub = !!(this.pal && this.pal.sphere && this.sphereScreen && this.sphereScreen.visible);
    this.subPlane.visible = !useCurvedSub;
    if (this.sphereSubMesh) this.sphereSubMesh.visible = useCurvedSub;
  }

  _fitVideoScreen() {
    const isSphere = !!(this.pal && this.pal.sphere);
    const v = this.vel, m = this.vscreen;
    const ok = !!(v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0);
    const hasSub = !!(this._subState && this._subState.lines && this._subState.lines.length);
    const stateKey = `${isSphere ? 1 : 0}|${ok ? 1 : 0}|${ok ? v.videoWidth : 0}|${ok ? v.videoHeight : 0}|${hasSub ? 1 : 0}|${this.screen.w}|${this.screen.h}`;
    if (this._fitVideoState === stateKey) return;
    this._fitVideoState = stateKey;

    if (isSphere) {
      m.visible = false;
      if (this.vscreenMatte) this.vscreenMatte.visible = false;
      if (this.sphereScreen) this.sphereScreen.visible = ok;
      // 로컬/스트리밍(ok)은 곡면 돔 전체 채움, 유튜브·발표·대기는 초대형 54m×30.4m 평면 스크린으로 가림 없이 출력
      this.hole.visible = !ok;
      this.cssObj.visible = !ok;
      const hasSub = !!(this._subState && this._subState.lines && this._subState.lines.length);
      const wantH = ok ? 500 : Math.max(360, Math.round(2048 * ((this.screen.h * 0.30) / (this.screen.w * 0.72))));
      if (this.subCanvas && this.subCanvas.height !== wantH) this._rebuildSubTexture(wantH);
      if (this.subPlane) this.subPlane.visible = hasSub && !ok;
      if (this.sphereSubMesh) this.sphereSubMesh.visible = hasSub && ok;
      if (ok && this.vtex) {
        const ar = v.videoWidth / v.videoHeight;
        const domeAr = 1.52;
        if (ar > domeAr) {
          const rx = domeAr / ar;
          this.vtex.repeat.set(rx, 1);
          this.vtex.offset.set((1 - rx) / 2, 0);
        } else {
          const ry = ar / domeAr;
          this.vtex.repeat.set(1, ry);
          this.vtex.offset.set(0, (1 - ry) / 2);
        }
      }
      return;
    }

    if (this.sphereScreen) this.sphereScreen.visible = false;
    const hasSubFlat = !!(this._subState && this._subState.lines && this._subState.lines.length);
    if (this.sphereSubMesh) this.sphereSubMesh.visible = false;
    if (this.subPlane) this.subPlane.visible = hasSubFlat;
    // WebGL 영상(ok)이 재생 중이면 전체 스크린을 순수 검은색(#000) 매트로 덮고 CSS3D 투과 구멍을 닫아
    // 화면비가 다를 때 위·아래(레터박스) 및 좌·우(필러박스)가 배경 비침 없이 완전한 검은색으로 보이게 함
    if (this.vscreenMatte) this.vscreenMatte.visible = ok;
    this.hole.visible = !ok;
    this.cssObj.visible = !ok;
    if (this.vtex) {
      this.vtex.repeat.set(1, 1);
      this.vtex.offset.set(0, 0);
    }
    m.visible = ok;
    if (!ok) return;
    const ar = v.videoWidth / v.videoHeight;
    const sa = this.screen.w / this.screen.h;
    const sx = ar > sa ? this.screen.w : this.screen.h * ar;
    const sy = ar > sa ? this.screen.w / ar : this.screen.h;
    m.scale.set(sx, sy, 1);
  }

  set4kMode(on) {
    const next = !!on;
    if (this._is4kMode === next) return;
    this._is4kMode = next;
    this.setQuality(this.quality);
  }

  _bakeShadows() {
    if (this.renderer && this.renderer.shadowMap && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  setQuality(q) {
    const mode = (q === "low" || q === "medium" || q === "high") ? q : "high";
    this.quality = mode;
    const dpr = window.devicePixelRatio || 1;
    let targetDpr;
    if (mode === "high") {
      targetDpr = Math.min(dpr, this._is4kMode ? 2.0 : 1.5);
    } else if (mode === "medium") {
      targetDpr = Math.min(dpr, this._is4kMode ? 1.5 : 1.25);
    } else {
      targetDpr = this._is4kMode ? Math.min(dpr, 1.25) : 1.0;
    }
    this.renderer.setPixelRatio(targetDpr);
    const shadowsOn = mode !== "low";
    this.renderer.shadowMap.enabled = shadowsOn;
    if (this.dirLight) this.dirLight.castShadow = shadowsOn;
    const sconceLightsOn = mode === "high";
    this.sconceLights.forEach((l) => { l.visible = sconceLightsOn; });
    this._bakeShadows();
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
      this._forceDimSync = true;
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
    document.body.classList.add("is-seated");
    if (this.o.joystick) this.o.joystick.classList.add("hide");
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
    document.body.classList.remove("is-seated");
    if (this.o.joystick) this.o.joystick.classList.remove("hide");
    return { x: nx, z: nz };
  }

  _startDisp(nx, nz) {
    this.disp.set(this.cam.x - nx, 0, this.cam.z - nz);
  }

  /** 시점을 스크린 한가운데로 돌리고 화면에 꽉 차게 맞춥니다 (IMAX GT 1.43:1 포함). */
  focusScreen(soft) {
    if (this.zone === "lounge") return;
    const eye = this.me.seat >= 0 ? SEATS[this.me.seat].y + EYE_SEAT : groundY(this.me.z, this.me.x) + EYE_STAND;
    if (this.pal && this.pal.sphere) {
      const dx = this.screen.x - this.me.x, dz = this.screen.z - this.me.z, dy = (this.screen.y - 1.2) - eye;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.25, 0.72);
      this.focusAnim = { yaw, pitch, fov: 84, t: 0, dur: soft ? 0.9 : 0.6, y0: this.me.yaw, p0: this.me.pitch, f0: this.camera.fov };
      return;
    }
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

  setPlaying(on) { this.beamOn = !!on; if (this.beam) this.beam.visible = this.beamOn && !(this.pal && this.pal.sphere); }

  setLightLevel(pct) {
    const n = Number(pct);
    const p = clamp(Number.isFinite(n) ? n : 100, 0, 100);
    this.dimTarget = 1 - p / 100;
  }

  setLightsOff(off) { this.setLightLevel(off ? 0 : 100); }

  /** 재생 중인 영상 프레임을 초경량 16×9 캔버스로 샘플링해 스크린 반사광·벽면 림·천장·영사기 빛줄기 색을 실시간 동기화합니다. */
  _sampleScreenLight(dt) {
    const ds = this._dynScr;
    const lp = this.lightProf || LIGHTING_PROFILES.classic;
    if (!ds) return;
    if (this.dim >= 0.996) {
      if (this.glow.intensity !== 0) {
        this.glow.intensity = 0;
        if (this.glowL) this.glowL.intensity = 0;
        if (this.glowR) this.glowR.intensity = 0;
        if (this.beam) this.beam.visible = false;
        if (this.sphereLights) this.sphereLights.forEach((sl) => { sl.l.intensity = 0; });
      }
      return;
    }
    const now = performance.now();
    const v = this.vel;
    const canSample = !!(v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0 && !v.paused && this._sampCtx);

    const sampInterval = (v && v.videoWidth >= 2560) ? 240 : 70;
    if (this.dim < 0.985 && now - this._sampLast > sampInterval) {
      this._sampLast = now;
      let sampled = false;
      if (canSample) {
        try {
          const ctx = this._sampCtx;
          ctx.drawImage(v, 0, 0, 16, 9);
          const data = ctx.getImageData(0, 0, 16, 9).data;
          let lr = 0, lg = 0, lb = 0, ln = 0;
          let cr = 0, cg = 0, cb = 0, cn = 0;
          let rr = 0, rg = 0, rb = 0, rn = 0;
          let tr = 0, tg = 0, tb = 0, tn = 0;
          for (let y = 0; y < 9; y++) {
            for (let x = 0; x < 16; x++) {
              const i = (y * 16 + x) * 4;
              const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
              if (x < 5) { lr += r; lg += g; lb += b; ln++; }
              else if (x > 10) { rr += r; rg += g; rb += b; rn++; }
              else { cr += r; cg += g; cb += b; cn++; }
              if (y < 4) { tr += r; tg += g; tb += b; tn++; }
            }
          }
          const avgCol = (r, g, b, n, target) => {
            const nr = r / n, ng = g / n, nb = b / n;
            // 어두운 장면에서도 색온도 정체성을 잃지 않도록 최소 채도·하한 보정
            const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
            const boost = lum > 0.04 ? Math.min(2.2, 0.82 / Math.max(0.22, lum)) : 1.0;
            target.setRGB(
              clamp(nr * boost * 0.82 + 0.12, 0.08, 1.0),
              clamp(ng * boost * 0.82 + 0.12, 0.08, 1.0),
              clamp(nb * boost * 0.82 + 0.12, 0.08, 1.0),
            );
            return lum;
          };
          const lumC = avgCol(cr, cg, cb, cn, ds.tgtC);
          const lumL = avgCol(lr, lg, lb, ln, ds.tgtL);
          const lumR = avgCol(rr, rg, rb, rn, ds.tgtR);
          avgCol(tr, tg, tb, tn, ds.tgtT);
          const meanLum = (lumC * 0.5 + lumL * 0.25 + lumR * 0.25);
          ds.tgtLum = clamp(0.28 + meanLum * 1.45, 0.28, 1.48);
          sampled = true;
        } catch (_) {
          // CORS 외부 URL 영상은 기본 시네마 영사 색온도로 자연 폴백
        }
      }
      if (!sampled) {
        ds.tgtC.setHex(lp.screenC);
        ds.tgtL.setHex(lp.screenL);
        ds.tgtR.setHex(lp.screenR);
        ds.tgtT.setHex(lp.screenC);
        ds.tgtLum = this.beamOn ? (0.94 + Math.sin(now / 1150) * 0.06) : 0.72;
      }
    }

    const k = 1 - Math.exp(-5.2 * dt);
    ds.c.lerp(ds.tgtC, k);
    ds.l.lerp(ds.tgtL, k);
    ds.r.lerp(ds.tgtR, k);
    ds.t.lerp(ds.tgtT, k);
    ds.lum += (ds.tgtLum - ds.lum) * k;

    const d = this.dim, on = Math.max(0, 1 - d);
    const darkOn = on <= 0.004 ? 0 : Math.pow(on, 1.5);
    const isSphere = !!(this.pal && this.pal.sphere);
    const bounceMult = ds.lum * darkOn;
    this.glow.color.copy(ds.c);
    this.glow.intensity = lp.glowOn * bounceMult;
    if (this.glowL) {
      this.glowL.color.copy(ds.l);
      this.glowL.intensity = lp.sideOn * bounceMult;
    }
    if (this.glowR) {
      this.glowR.color.copy(ds.r);
      this.glowR.intensity = lp.sideOn * bounceMult;
    }
    if (this.ceilBounce) {
      this.ceilBounce.color.copy(ds.t);
      this.ceilBounce.intensity = lp.ceilOn * bounceMult;
    }
    if (this.beam) {
      const showBeam = this.beamOn && !isSphere && darkOn > 0.01;
      this.beam.visible = showBeam;
      if (showBeam) {
        this.beam.material.color.copy(ds.c);
        this.beam.material.opacity = (0.068 * clamp(ds.lum, 0.55, 1.25) + Math.sin(now / 750) * 0.005) * darkOn;
      }
    }
    if (isSphere && this.sphereLights) {
      this.sphereLights.forEach((sl, idx) => {
        const col = idx === 1 ? ds.l : (idx === 2 ? ds.r : ds.c);
        sl.l.color.copy(col);
        sl.l.intensity = sl.base * 0.85 * darkOn;
      });
    }
  }

  _applyDim(dt) {
    const lp = this.lightProf || LIGHTING_PROFILES.classic;
    const moving = Math.abs(this.dim - this.dimTarget) >= 0.002;
    if (moving) {
      this.dim += (this.dimTarget - this.dim) * (1 - Math.exp(-6.0 * dt));
    } else if (this.dim !== this.dimTarget || this._forceDimSync) {
      this.dim = this.dimTarget;
    } else {
      return;
    }
    this._forceDimSync = false;

    const d = this.dim, on = Math.max(0, 1 - d);
    const darkOn = on <= 0.004 ? 0 : Math.pow(on, 1.5);
    const inLounge = this.zone === "lounge";
    const theaterOn = inLounge ? 1 : darkOn;

    // 상영관 주 조명 및 환경광 완전 암전 (0까지 소등)
    this.ambient.intensity = lp.ambOn * theaterOn;
    this.hemi.intensity = lp.hemiOn * theaterOn;
    this.dirLight.intensity = lp.keyOn * darkOn;
    if (typeof this.scene.environmentIntensity === "number") {
      this.scene.environmentIntensity = theaterOn;
    }
    if (this.scene.fog) {
      this.scene.fog.color.setHex(lp.fogColor).multiplyScalar(theaterOn);
    }
    const isSphere = !!(this.pal && this.pal.sphere);
    this.sconceLights.forEach((l) => { l.intensity = (isSphere ? 0 : lp.sconceOn) * darkOn; });
    if (this.chanelLights) {
      this.chanelLights.forEach((cl) => { cl.l.intensity = cl.base * darkOn; });
    }
    if (this.loungeLights) {
      this.loungeLights.forEach((ll) => { ll.l.intensity = inLounge ? ll.base : ll.base * darkOn; });
    }
    if (this.sconceWashMat) {
      this.sconceWashMat.opacity = lp.washOn * 0.78 * darkOn;
      this.sconceWashMat.visible = darkOn > 0.005;
    }
    if (this.stepSpillMat) {
      this.stepSpillMat.opacity = 0.42 * darkOn;
      this.stepSpillMat.visible = darkOn > 0.005;
    }
    if (this.stepUnderGlowMat) {
      this.stepUnderGlowMat.opacity = 0.28 * darkOn;
      this.stepUnderGlowMat.visible = darkOn > 0.005;
    }
    if (this.sconceHaloMat) {
      this.sconceHaloMat.opacity = 0.24 * darkOn;
      this.sconceHaloMat.visible = darkOn > 0.005;
    }
    if (this.dotMat) {
      this.dotMat.opacity = 0.85 * darkOn;
      this.dotMat.visible = darkOn > 0.005;
    }
    if (this.boothGlassMat) {
      this.boothGlassMat.opacity = 0.22 * darkOn;
      this.boothGlassMat.visible = darkOn > 0.005;
    }
    for (const g of this.glowMats) {
      const k = darkOn;
      g.m.color.copy(g.base).multiplyScalar(k);
      if (g.m.emissive) {
        g.m.emissive.copy(g.base);
        g.m.emissiveIntensity = 1.25 * k;
      }
    }
    if (this.dimFixedMats) {
      for (const fm of this.dimFixedMats) {
        fm.m.color.copy(fm.base).multiplyScalar(darkOn);
      }
    }
    if (this.dimSignMats) {
      for (const sm of this.dimSignMats) {
        sm.m.emissiveIntensity = sm.baseEmissive * darkOn;
      }
    }
    this.renderer.toneMappingExposure = lp.expOn * theaterOn + lp.expOff * (1 - theaterOn);

    // 0% 완전 암전 시청 모드: 빛이 0인 모든 객석·벽체·라운지 지오메트리를 컬링해 4K 60fps 재생 시 GPU 부하 95% 절감
    const darkCull = (darkOn === 0 && !inLounge);
    this._setDarkRoomCull(darkCull);
  }

  _setDarkRoomCull(hide) {
    if (this._darkCulled === hide) return;
    this._darkCulled = hide;
    const isSphere = !!(this.pal && this.pal.sphere);
    const isChanel = !!(this.pal && this.pal.chanel);
    const isImax = !!(this.pal && this.pal.imax);
    if (this.boxShellGroup) this.boxShellGroup.visible = !hide && !isSphere;
    if (this.wallPanels) this.wallPanels.visible = !hide && !isChanel && !isSphere;
    if (this.stdArchGroup) this.stdArchGroup.visible = !hide && !isChanel && !isSphere;
    if (this.chanelGroup) this.chanelGroup.visible = !hide && isChanel;
    if (this.chanelSeatGroup) this.chanelSeatGroup.visible = !hide && isChanel;
    if (this.stepGroup) this.stepGroup.visible = !hide;
    if (this.seatCushion) this.seatCushion.visible = !hide;
    if (this.seatBack) this.seatBack.visible = !hide;
    if (this.seatHead) this.seatHead.visible = !hide;
    if (this.seatBase) this.seatBase.visible = !hide;
    if (this.seatArms) this.seatArms.visible = !hide;
    if (this.seatCups) this.seatCups.visible = !hide;
    if (this.seatFloorAO) this.seatFloorAO.visible = !hide;
    if (typeof document !== "undefined" && document.body) {
      document.body.classList.toggle("dark-theater", !!hide);
    }
    if (this.curtMesh) this.curtMesh.visible = !hide && !isImax && !isChanel && !isSphere;
    if (this.valanceMesh) this.valanceMesh.visible = !hide && !isImax && !isChanel && !isSphere;
    if (this.loungeGroup) this.loungeGroup.visible = !hide && (this.me.z > 20.5);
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
      if (this.me.seat >= 0 && (k === "arrowleft" || k === "arrowright")) return;
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k)) { this.keys.add(k); if (k.startsWith("arrow")) e.preventDefault(); }
      if (k === "e") this.emit("interact");
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener("blur", () => this.keys.clear());

    // ── 데스크톱 마우스 시점 회전 · 클릭 (pointerType === "mouse" 전용) ──
    cv.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || this.fpsLook) return;
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: 0 };
    });
    cv.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || this.fpsLook) return;
      if (this.drag && this.drag.id === e.pointerId) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        this.drag.x = e.clientX; this.drag.y = e.clientY;
        this.drag.moved += Math.abs(dx) + Math.abs(dy);
        const sens = (this.camera.fov / 72) * 0.0042;
        this._look(-dx * sens, -dy * sens);
        this.focusAnim = null;
      } else {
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
    const mouseUp = (e) => {
      if (e.pointerType !== "mouse" || this.fpsLook) return;
      if (!this.drag || this.drag.id !== e.pointerId) return;
      const d = this.drag; this.drag = null;
      if (d.moved < 8) {
        if (document.body.classList.contains("ui-locked")) return;
        if (this.zone === "lounge" && this.pickLpBar(e.clientX, e.clientY)) this.emit("lpclick");
      }
    };
    cv.addEventListener("pointerup", mouseUp);
    cv.addEventListener("pointercancel", (e) => { if (e.pointerType === "mouse") this.drag = null; });

    // ── 모바일 네이티브 멀티터치 (좌측 조이스틱 + 우측 시점 회전 동시 지원 + 2손가락 핀치 줌) ──
    const lookTouches = new Map(); // touch.identifier -> { x, y }
    let lookDrag = null;           // { id, x, y, sx, sy, moved }
    let pinchDist0 = 0, pinchFov0 = 68;

    const handleCanvasTouchStart = (e) => {
      if (this.fpsLook) return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (this.joy.id === t.identifier) continue;
        lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
      if (lookTouches.size >= 2) {
        const pts = [...lookTouches.values()];
        pinchDist0 = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        pinchFov0 = this.camera.fov;
        lookDrag = null;
      } else if (lookTouches.size === 1 && !lookDrag) {
        const [id, pt] = [...lookTouches.entries()][0];
        lookDrag = { id, x: pt.x, y: pt.y, sx: pt.x, sy: pt.y, moved: 0 };
      }
    };
    const handleCanvasTouchMove = (e) => {
      let relevant = false;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (!lookTouches.has(t.identifier)) continue;
        relevant = true;
        lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
        if (lookTouches.size === 1 && lookDrag && lookDrag.id === t.identifier) {
          const dx = t.clientX - lookDrag.x, dy = t.clientY - lookDrag.y;
          lookDrag.x = t.clientX; lookDrag.y = t.clientY;
          lookDrag.moved += Math.abs(dx) + Math.abs(dy);
          const sens = (this.camera.fov / 72) * 0.0056;
          this._look(-dx * sens, -dy * sens);
          this.focusAnim = null;
        }
      }
      if (!relevant) return;
      e.preventDefault();
      if (lookTouches.size >= 2 && pinchDist0 > 0) {
        const pts = [...lookTouches.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        this.camera.fov = clamp(pinchFov0 * (pinchDist0 / dist), 22, 92);
        this.camera.updateProjectionMatrix();
        this.focusAnim = null;
      }
    };
    const handleCanvasTouchEnd = (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (!lookTouches.has(t.identifier)) continue;
        lookTouches.delete(t.identifier);
        if (lookDrag && lookDrag.id === t.identifier) {
          const d = lookDrag; lookDrag = null;
          if (d.moved < 16 && !document.body.classList.contains("ui-locked")) {
            if (this.zone === "lounge" && this.pickLpBar(t.clientX, t.clientY)) {
              this.emit("lpclick");
            } else {
              this.emit("tapblank");
            }
          }
        }
      }
      if (lookTouches.size < 2) pinchDist0 = 0;
      if (lookTouches.size === 1 && !lookDrag) {
        const [id, pt] = [...lookTouches.entries()][0];
        lookDrag = { id, x: pt.x, y: pt.y, sx: pt.x, sy: pt.y, moved: 99 };
      }
    };
    cv.addEventListener("touchstart", handleCanvasTouchStart, { passive: false });
    window.addEventListener("touchmove", handleCanvasTouchMove, { passive: false });
    window.addEventListener("touchend", handleCanvasTouchEnd, { passive: true });
    window.addEventListener("touchcancel", handleCanvasTouchEnd, { passive: true });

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

    // ── 가상 조이스틱 (네이티브 Touch Events + 데스크톱 Mouse 폴백, window 전역 추적) ──
    const j = this.o.joystick;
    if (j) {
      const knob = j.querySelector(".knob");
      let joyCenter = { x: 0, y: 0, R: 40 };
      const updateJoyCenter = () => {
        const r = j.getBoundingClientRect();
        joyCenter.x = r.left + r.width / 2;
        joyCenter.y = r.top + r.height / 2;
        joyCenter.R = Math.max(30, r.width * 0.42);
      };
      const applyJoyXY = (cx, cy) => {
        let dx = cx - joyCenter.x, dy = cy - joyCenter.y;
        const len = Math.hypot(dx, dy);
        if (len > joyCenter.R) { dx = (dx / len) * joyCenter.R; dy = (dy / len) * joyCenter.R; }
        const dead = 4;
        this.joy.x = len < dead ? 0 : dx / joyCenter.R;
        this.joy.y = len < dead ? 0 : dy / joyCenter.R;
        if (knob) knob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      };
      const resetJoy = () => {
        this.joy.id = null;
        this.joy.x = 0;
        this.joy.y = 0;
        if (knob) knob.style.transform = "";
        document.body.classList.remove("joy-active");
      };

      j.addEventListener("touchstart", (e) => {
        if (this.joy.id !== null) return;
        const t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        e.preventDefault();
        e.stopPropagation();
        this.joy.id = t.identifier;
        updateJoyCenter();
        document.body.classList.add("joy-active");
        applyJoyXY(t.clientX, t.clientY);
      }, { passive: false });

      window.addEventListener("touchmove", (e) => {
        if (this.joy.id === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.joy.id) {
            e.preventDefault();
            applyJoyXY(t.clientX, t.clientY);
            break;
          }
        }
      }, { passive: false });

      const onJoyTouchEnd = (e) => {
        if (this.joy.id === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this.joy.id) { resetJoy(); break; }
        }
      };
      window.addEventListener("touchend", onJoyTouchEnd, { passive: true });
      window.addEventListener("touchcancel", onJoyTouchEnd, { passive: true });

      // 데스크톱/테스트용 마우스 폴백
      let joyMouseDown = false;
      j.addEventListener("mousedown", (e) => {
        e.preventDefault(); e.stopPropagation();
        joyMouseDown = true;
        updateJoyCenter();
        document.body.classList.add("joy-active");
        applyJoyXY(e.clientX, e.clientY);
      });
      window.addEventListener("mousemove", (e) => { if (joyMouseDown) applyJoyXY(e.clientX, e.clientY); });
      window.addEventListener("mouseup", () => { if (joyMouseDown) { joyMouseDown = false; resetJoy(); } });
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
    if (!rect.width || !rect.height) return -1;
    this.ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const ray = this.raycaster.ray;
    const ox = ray.origin.x, oy = ray.origin.y, oz = ray.origin.z;
    const dx = ray.direction.x, dy = ray.direction.y, dz = ray.direction.z;
    const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invY = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
    const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

    // 수십만 폴리곤 메시 레이캐스팅 대신 좌석 AABB 고속 해석 교차 판정 (<0.05ms, 마우스 이동 렉 0%)
    const start = this.zone === "lounge" ? THEATER_SEAT_COUNT : 0;
    const end = this.zone === "lounge" ? SEAT_COUNT : THEATER_SEAT_COUNT;
    let bestId = -1, bestT = 48;
    for (let i = start; i < end; i++) {
      const s = SEATS[i];
      const hw = s.zone === "lounge" ? 0.36 : 0.48;
      const hd = s.zone === "lounge" ? 0.36 : 0.46;
      const yMin = s.y + 0.25;
      const yMax = s.y + (s.zone === "lounge" ? 1.05 : 1.48);

      let tx1 = (s.x - hw - ox) * invX, tx2 = (s.x + hw - ox) * invX;
      let tmin = tx1 < tx2 ? tx1 : tx2, tmax = tx1 < tx2 ? tx2 : tx1;
      let ty1 = (yMin - oy) * invY, ty2 = (yMax - oy) * invY;
      tmin = Math.max(tmin, ty1 < ty2 ? ty1 : ty2);
      tmax = Math.min(tmax, ty1 < ty2 ? ty2 : ty1);
      if (tmax < tmin || tmax < 0 || tmin > bestT) continue;
      let tz1 = (s.z - hd - oz) * invZ, tz2 = (s.z + hd - oz) * invZ;
      tmin = Math.max(tmin, tz1 < tz2 ? tz1 : tz2);
      tmax = Math.min(tmax, tz1 < tz2 ? tz2 : tz1);
      if (tmax >= Math.max(0, tmin) && tmin < bestT) {
        bestT = tmin > 0 ? tmin : tmax;
        bestId = i;
      }
    }
    return bestId;
  }

  pickLpBar(cx, cy) {
    if (!this.lpMeshes || !this.lpMeshes.length) return false;
    const rect = this.o.canvas.getBoundingClientRect();
    this.ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.lpMeshes, false);
    return hits.length > 0 && hits[0].distance < 22;
  }

  isNearLpBar(maxDist = 5.8) {
    if (this.zone !== "lounge") return false;
    return Math.hypot(this.me.x - this.lpPos.x, this.me.z - this.lpPos.z) <= maxDist;
  }

  setLpPlaying(on) {
    this.lpPlaying = !!on;
    if (this.lpTubeMat) this.lpTubeMat.color.setHex(on ? 0xffcf7a : 0x9c6e3a);
    if (this.loungeLights && this.loungeLights[1]) { this.loungeLights[1].base = on ? 72 : 60; this._forceDimSync = true; }
  }

  _hover(cx, cy) {
    const now = performance.now();
    if (this._lastHoverAt && now - this._lastHoverAt < 55) return;
    this._lastHoverAt = now;
    if (this._darkCulled) return;
    const onLp = this.zone === "lounge" && this.pickLpBar(cx, cy);
    if (this.hoverSeat !== -1 || onLp !== this.hoverLp) {
      this.hoverSeat = -1;
      this.hoverLp = onLp;
      this.o.canvas.style.cursor = onLp ? "pointer" : "";
      this.emit("hover", onLp ? -2 : -1);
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
      if (document.hidden) { last = now; return; }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      this.update(dt);
      this._fitVideoScreen();
      if (this.loungeGroup && !this._darkCulled) {
        const showLounge = this.me.z > 20.5;
        if (this.loungeGroup.visible !== showLounge) this.loungeGroup.visible = showLounge;
      }
      this.renderer.render(this.scene, this.camera);
      if (this.cssObj && this.cssObj.visible) {
        this.cssRenderer.render(this.cssScene, this.camera);
      }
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
          // 상영관 좌석 충돌 (현재 상영관의 동적 좌석 피치 기준 인근 3줄 검사)
          const sp = ACTIVE_LAYOUT || SEAT_LAYOUTS.classic;
          const approxRow = Math.round((nz - rowBaseZ(sp, 0)) / sp.rowPitch);
          const rMin = Math.max(0, approxRow - 1), rMax = Math.min(SEAT_ROWS - 1, approxRow + 1);
          for (let r = rMin; r <= rMax; r++) {
            const rowOff = r * SEAT_COLS;
            for (let c = 0; c < SEAT_COLS; c++) {
              const s = SEATS[rowOff + c];
              if (Math.abs(s.x - nx) > 0.95 || Math.abs(s.z - nz) > 0.95) continue;
              const dx = nx - s.x, dz = nz - (s.z + 0.06), d = Math.hypot(dx, dz), R = 0.56;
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

    if (this.lpDiscGroup) {
      if (this.lpPlaying) this.lpDiscGroup.rotation.y -= dt * 3.2;
      if (this.lpArmPivot) {
        const targetAng = this.lpPlaying ? -0.46 : 0.24;
        this.lpArmPivot.rotation.y += (targetAng - this.lpArmPivot.rotation.y) * Math.min(1, dt * 5);
      }
    }

    if (seated) {
      me.jy = 0; me.vy = 0;
    } else if (me.jy > 0 || me.vy > 0) {
      me.vy -= 16.0 * dt;
      me.jy += me.vy * dt;
      if (me.jy <= 0) { me.jy = 0; me.vy = 0; }
    }

    const eye = seated ? SEATS[me.seat].y + EYE_SEAT : groundY(me.z, me.x) + EYE_STAND;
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

    this._applyDim(dt);
    this._sampleScreenLight(dt);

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
    if (this.sconceWashTex) this.sconceWashTex.dispose();
    if (this.beamTex) this.beamTex.dispose();
    if (this.downlightTex) this.downlightTex.dispose();
    if (this.subTex) this.subTex.dispose();
    if (this.loungePosterTexs) this.loungePosterTexs.forEach((t) => { try { t.dispose(); } catch (_) {} });
    this.renderer.dispose();
  }
}
