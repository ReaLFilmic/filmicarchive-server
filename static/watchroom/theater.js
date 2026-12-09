// theater.js — 3D 초대형 극장 (1,200석 + IMAX GT 1.43:1 + 카페 보이스 라운지)
//
//   · three.js 로 1,200석 상영관과 뒤쪽 출입문으로 바로 이어지는 '카페 라운지'를 그립니다.
//   · 'imax' 스타일 선택 시 화면비가 실제 IMAX GT Laser(1.43:1) 비율의 초대형 스크린으로 전환됩니다.
//   · 상영관 뒤쪽 출입문(x = ±8.5, z = 28.8)으로 걸어 나가거나 상단 '☕ 라운지' 버튼을 누르면
//     카페 라운지로 이동해 보이스(이어폰·마이크)로 대화할 수 있습니다.

import * as THREE from "/watchroom/vendor/three/build/three.module.js";
import { CSS3DRenderer, CSS3DObject } from "/watchroom/vendor/three/examples/jsm/renderers/CSS3DRenderer.js";

export const SEAT_ROWS = 16;
export const SEAT_COLS = 18;
export const THEATER_SEAT_COUNT = SEAT_ROWS * SEAT_COLS;   // 288석 (프리미엄 리클라이너 상영관)
export const LOUNGE_SEAT_COUNT = 24;                       // 24석 (재즈 라운지)
export const SEAT_COUNT = THEATER_SEAT_COUNT + LOUNGE_SEAT_COUNT;

export const SCREEN_169    = { w: 30.4, h: 17.1, x: 0, y: 10.8, z: -24.2, cssW: 1280, cssH: 720 };
export const SCREEN_CHANEL = { w: 28.4, h: 16.0, x: 0, y: 15.0, z: -24.2, cssW: 1280, cssH: 720 };
export const SCREEN_IMAX   = { w: 36.2, h: 25.3, x: 0, y: 13.3, z: -24.2, cssW: 1280, cssH: 895 }; // 1.43:1
export const SCREEN_SPHERE = { w: 72.0, h: 40.5, x: 0, y: 19.6, z: -9.8, tilt: 0.36, cssW: 1280, cssH: 720 }; // 돔 내부 전체를 채우는 초대형 16:9 파노라마 스크린 (모서리 잘림 0%)
export const SCREEN_PLAZA  = { w: 23.0, h: 12.94, x: 0, y: 18.4, z: -23.4, cssW: 1280, cssH: 720 }; // 평면 광장·아트리움 공중 현수 미디어 스크린
export const SCREEN_POOL   = { w: 20.4, h: 11.48, x: 0, y: 16.9, z: -23.4, cssW: 1280, cssH: 720 }; // 풀코어 리미널 수영장 전용 수면 위 현수 스크린 (천장 간섭 0%)
export const SCREEN_ALLIANZ    = { w: 22.4, h: 12.60, x: 0, y: 29.8, z: -61.55, tilt: 0.15, cssW: 1280, cssH: 720 }; // 알리안츠 아레나 북측 16:9 초대형 전광판 스크린
export const SCREEN_HOGWARTS   = { w: 16.8, h:  9.45, x: 0, y: 18.2, z: -18.80, tilt: 0.00, cssW: 1280, cssH: 720 }; // 호그와트 연회장 고딕 황동 현수 16:9 스크린
export const SCREEN_STARKLAB   = { w: 16.0, h:  9.00, x: 0, y: 17.6, z: -18.40, tilt: 0.00, cssW: 1280, cssH: 720 }; // 토니 스타크 연구소 티타늄 시네마 16:9 스크린
export const SCREEN_JACKRABBIT = { w: 14.8, h:  8.32, x: 0, y: 18.0, z: -19.60, tilt: 0.00, cssW: 1280, cssH: 720 }; // 잭 래빗 슬림스 구기 마퀴 16:9 스크린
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

import { THEMES, SEAT_MATERIAL_PROFILES, LIGHTING_PROFILES, AVATAR_COLORS } from "/watchroom/theater_themes.js?v=354";
export { THEMES, SEAT_MATERIAL_PROFILES, LIGHTING_PROFILES, AVATAR_COLORS };
const SKINS = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#ffdbac"];
const HAIRS = ["#1b1b1b", "#3b2a1d", "#6b4a2b", "#b8893f", "#2a2f4a", "#7a3b2e"];

/* ── 파리지앵 와인·재즈 라운지 좌석 배치 (총 24석: 우측 뱅켓 비스트로 6석 + 중앙 테이블 2석 + 원형 비스트로 16석) ── */
const COMMUNAL_TABLE = { x: -1.6, z: 37.2, w: 6.2, d: 1.45 };
const COMMUNAL_XS = [-2.2, -0.75, 0.75, 2.2];
const BANQUETTE_ZS = [33.4, 36.2, 39.0, 41.8, 44.6, 47.4];
const CAFE_TABLES = [
  { x:  7.8, z: 36.4, style: "bistro" },
  { x:  7.8, z: 44.6, style: "bistro" },
  { x: -5.4, z: 45.4, style: "bistro" },
  { x:  1.4, z: 45.4, style: "bistro" },
];
const CAFE_CHAIR_ANGLES = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
const CAFE_CHAIR_RADIUS = 1.24;
const CAFE_PILLARS = [
  { x: -8.6, z: 34.4 },
  { x:  4.2, z: 34.4 },
  { x: -8.6, z: 42.2 },
  { x:  4.2, z: 42.2 },
];

/* ── 상영관별 고유 좌석 배치 스펙 (샤넬은 프라이빗 VIP 5열×6석=30석, 일반관은 16열×18석=288석) ── */
const SEAT_LAYOUTS = {
  classic:  { label: "4-10-4 대극장 2통로",     blocks: [4, 10, 4],    pitch: 1.42, aisle: 2.75, rowPitch: 2.20, tier: 0.68, curve: 0.000, z15: 23.0 },
  chanel:   { label: "2-2-2 VIP 프라이빗 30석",  blocks: [2, 2, 2],     pitch: 1.78, aisle: 4.10, rowPitch: 4.50, tier: 1.05, curve: 0.000, z15: 23.2, vip: true, rows: 5, cols: 6 },
  hk94:     { label: "4-10-4 심야 홍콩 시네마",    blocks: [4, 10, 4],    pitch: 1.42, aisle: 2.75, rowPitch: 2.20, tier: 0.68, curve: 0.000, z15: 23.0 },
  imax:     { label: "0-18-0 IMAX 급경사 무통로", blocks: [18],          pitch: 1.44, aisle: 0.00, rowPitch: 1.92, tier: 0.78, curve: 0.000, z15: 25.4 },
  sphere:   { label: "6-6-6 원형 돔 급경사 아레나", blocks: [6, 6, 6],   pitch: 1.40, aisle: 2.35, rowPitch: 1.62, tier: 0.84, curve: 0.022, z15: 25.4, sphere: true },
  frutiger:  { label: "프루티거 유리 아트리움 라운지 포드 (24석)", blocks: [4, 4], rows: 3, cols: 8, pitch: 1.90, aisle: 6.00, rowPitch: 5.80, tier: 0.0, curve: 0.000, z15: 20.4, flatPlaza: true, customSeats: true },
  nostalgia: { label: "90s 놀이방 원색 스툴 · 큐브 오토만 (24석)", blocks: [4, 4], rows: 3, cols: 8, pitch: 1.85, aisle: 5.80, rowPitch: 5.60, tier: 0.0, curve: 0.000, z15: 20.6, flatPlaza: true, customSeats: true },
  dreamcore: { label: "드림코어 무한 초원 모노블록 의자 (24석)",   blocks: [4, 4], rows: 3, cols: 8, pitch: 1.95, aisle: 6.20, rowPitch: 6.40, tier: 0.0, curve: 0.000, z15: 20.6, flatPlaza: true, customSeats: true },
  wallgirl:  { label: "2000s 롯데리아 몰딩 체어 · 테이블 (24석)",   blocks: [4, 4], rows: 3, cols: 8, pitch: 1.85, aisle: 5.60, rowPitch: 5.40, tier: 0.0, curve: 0.000, z15: 20.6, flatPlaza: true, customSeats: true },
  y2k:       { label: "Y2K 반투명 에어체어 · 빈백 라운지 (24석)",   blocks: [4, 4], rows: 3, cols: 8, pitch: 1.85, aisle: 5.60, rowPitch: 5.40, tier: 0.0, curve: 0.000, z15: 20.6, flatPlaza: true, customSeats: true },
  y2k_future:{ label: "크롬 아트리움 스페이스 라운지 체어 (24석)",  blocks: [4, 4], rows: 3, cols: 8, pitch: 1.88, aisle: 5.80, rowPitch: 5.40, tier: 0.0, curve: 0.000, z15: 20.6, flatPlaza: true, customSeats: true },
  starwars:  { label: "제국 함교 스톰트루퍼 커맨드 체어 (32석)",    blocks: [4, 4], rows: 4, cols: 8, pitch: 1.56, aisle: 5.40, rowPitch: 4.80, tier: 0.36, curve: 0.000, z15: 22.8, customSeats: true },
  dragoninn: { label: "4-10-4 복화대희원 대극장",    blocks: [4, 10, 4],    pitch: 1.42, aisle: 2.75, rowPitch: 2.20, tier: 0.68, curve: 0.000, z15: 23.0 },
  mallsoft:  { label: "1988 아트리움 플라자 벤치 (32석)", blocks: [4, 4], rows: 4, cols: 8, pitch: 1.50, aisle: 6.20, rowPitch: 4.80, tier: 0.0, curve: 0.000, z15: 20.5, flatPlaza: true, customSeats: true },
  twinpeaks: { label: "블랙 롯지 클럽 암체어 (24석)",   blocks: [4, 4], rows: 3, cols: 8, pitch: 2.00, aisle: 4.80, rowPitch: 5.40, tier: 0.0, curve: 0.000, z15: 20.4, flatPlaza: true, customSeats: true },
  poolcore:  { label: "리미널 풀사이드 데크 라운저 (24석)", blocks: [4, 4], rows: 3, cols: 8, pitch: 1.85, aisle: 5.40, rowPitch: 5.20, tier: 0.0, curve: 0.000, z15: 20.4, flatPlaza: true, customSeats: true },
  kdept89:   { label: "1989 백화점 매장 휴게 벤치 (24석)", blocks: [4, 4], rows: 3, cols: 8, pitch: 1.80, aisle: 5.80, rowPitch: 5.00, tier: 0.0, curve: 0.000, z15: 20.8, flatPlaza: true, customSeats: true },
  kmart90:   { label: "1990s 대형마트 쉼터 벤치 (24석)",  blocks: [4, 4], rows: 3, cols: 8, pitch: 1.80, aisle: 5.80, rowPitch: 5.00, tier: 0.0, curve: 0.000, z15: 20.8, flatPlaza: true, customSeats: true },
  again2016:{ label: "2016 북카페 테라스 비스트로 체어 (24석)", blocks: [4, 4], rows: 3, cols: 8, pitch: 1.85, aisle: 5.80, rowPitch: 5.40, tier: 0.0, curve: 0.000, z15: 20.6, flatPlaza: true, customSeats: true },
  jackrabbit: { label: "잭 래빗 슬림스 클래식카 부스 (24석)", blocks: [4, 4], rows: 3, cols: 8, pitch: 1.45, aisle: 10.6, rowPitch: 8.6, tier: 0.0, curve: 0.000, z15: 20.0, flatPlaza: true, customSeats: true, jackrabbit: true },
  custom:     { label: "시네마 아키텍트 커스텀관 (24석)", blocks: [4, 4], rows: 3, cols: 8, pitch: 1.85, aisle: 5.20, rowPitch: 5.20, tier: 0.0, curve: 0.000, z15: 20.4, flatPlaza: true, customSeats: true },
  starklab: { label: "어벤져스 타워 랩 체어 (32석)", blocks: [4, 4], rows: 4, cols: 8, pitch: 1.48, aisle: 5.60, rowPitch: 3.10, tier: 0.0, curve: 0.000, z15: 22.8, flatPlaza: true, customSeats: true, starklab: true },
  hogwarts: { label: "호그와트 연회장 기숙사 벤치 (32석)", blocks: [4, 4], rows: 4, cols: 8, pitch: 0.95, aisle: 5.80, rowPitch: 5.40, tier: 0.0, curve: 0.000, z15: 20.6, flatPlaza: true, customSeats: true, hogwarts: true },
  allianz:  { label: "알리안츠 아레나 남측 스탠드 (32석)", blocks: [4, 4], rows: 4, cols: 8, pitch: 1.35, aisle: 4.80, rowPitch: 1.65, tier: 0.72, curve: 0.000, z15: 32.8, customSeats: true, allianz: true },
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
  const rc = spec.rows || SEAT_ROWS;
  return LOUNGE_FLOOR_Y - (rc - 1 - row) * spec.tier;
}
function rowBaseZ(spec, row) {
  const rc = spec.rows || SEAT_ROWS;
  return spec.z15 - (rc - 1 - row) * spec.rowPitch;
}

function buildSeatPoseForTheme(id, themeKey) {
  if (id >= THEATER_SEAT_COUNT) {
    const lid = id - THEATER_SEAT_COUNT;
    if (lid < 6) {
      const bz = BANQUETTE_ZS[lid];
      return { x: 15.85, y: LOUNGE_FLOOR_Y, z: bz, row: 0, col: lid, yaw: -Math.PI / 2, zone: "lounge", chairKind: "bentwood" };
    }
    if (lid < 8) {
      const side = lid === 6 ? -1 : 1;
      return { x: COMMUNAL_TABLE.x + side * 1.45, y: LOUNGE_FLOOR_Y, z: COMMUNAL_TABLE.z + 1.18, row: 0, col: lid, yaw: 0, zone: "lounge", chairKind: "bentwood" };
    }
    const rid = lid - 8;
    const ti = Math.floor(rid / 4);
    const ci = rid % 4;
    const tb = CAFE_TABLES[ti] || CAFE_TABLES[0];
    const ang = CAFE_CHAIR_ANGLES[ci];
    const cx = tb.x + Math.cos(ang) * CAFE_CHAIR_RADIUS;
    const cz = tb.z + Math.sin(ang) * CAFE_CHAIR_RADIUS;
    const yaw = Math.atan2(-(tb.x - cx), -(tb.z - cz));
    return { x: cx, y: LOUNGE_FLOOR_Y, z: cz, row: ti + 1, col: ci, yaw, zone: "lounge", chairKind: "bentwood" };
  }
  const spec = SEAT_LAYOUTS[themeKey] || SEAT_LAYOUTS.classic;
  const colInfo = spec._colInfo || (spec._colInfo = computeColumnXs(spec));
  const rc = spec.rows || SEAT_ROWS;
  const cc = spec.cols || SEAT_COLS;
  const activeCount = rc * cc;
  if (id >= activeCount) {
    return { x: 0, y: -999, z: 0, row: 0, col: 0, yaw: 0, zone: "theater", hidden: true };
  }
  const row = Math.floor(id / cc), col = id % cc;
  const x = colInfo.xs[col];
  const y = rowBaseY(spec, row);
  const zCurve = spec.curve ? -(x * x * spec.curve) : 0;
  const z = rowBaseZ(spec, row) + zCurve;
  const yaw = spec.curve ? clamp(-Math.atan(2 * spec.curve * x), -0.58, 0.58) : 0;
  return { x, y, z, row, col, yaw, zone: "theater", hidden: false };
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
  const rc = spec.rows || SEAT_ROWS;
  const z0 = rowBaseZ(spec, 0);
  const zAdj = spec.curve ? (z + x * x * spec.curve) : z;
  const rel = (zAdj - (z0 - spec.rowPitch / 2)) / spec.rowPitch;
  if (rel < 0) return rowBaseY(spec, 0);
  const r = Math.min(rc - 1, Math.floor(rel));
  return rowBaseY(spec, r);
}

export function dreamcoreTerrainY(px, pz) {
  const dx = Math.max(0, Math.abs(px) - 21.5);
  const dz = Math.max(0, pz < -26 ? (-26 - pz) : (pz > 56 ? (pz - 56) : 0));
  const edgeDist = Math.hypot(dx, dz);
  const blend = Math.min(1.0, edgeDist / 24.0);
  const smooth = blend * blend * (3.0 - 2.0 * blend);
  const swell =
    Math.sin(px * 0.032 + 0.4) * Math.cos(pz * 0.028 - 0.5) * 4.8 +
    Math.sin((px - pz) * 0.019) * 3.4 +
    Math.cos(px * 0.065 + pz * 0.052) * 1.3 +
    Math.min(7.5, edgeDist * 0.055);
  return (LOUNGE_FLOOR_Y - 0.02) + smooth * swell;
}

/* 알리안츠 아레나 통합 지형/계단 높이 함수 (내부 경기장 z < 105 / 외부 야경 광장 z >= 105) */
/* 알리안츠 아레나 둥근 직사각형(Rounded-Rectangle) 정확 부호거리(SDF): 3D 계단 지오메트리와 100% 일치! */

/* 프루티거 에어로: 실내 아트리움 + 3방향 유리 보드워크 브리지 + 야외 블리스 초원 구릉 연속 지형 높이 */
export function frutigerTerrainY(px, pz) {
  const yF = LOUNGE_FLOOR_Y;
  // 1) 아트리움 내부 플라자
  if (Math.abs(px) <= ROOM.xMax + 0.6 && pz >= ROOM.zMin - 5.2 && pz <= ROOM.zMax + 0.6) {
    return yF;
  }
  // 2) 좌·우·후면 3방향 유리 보드워크 브리지 (아트리움 <-> 야외 블리스 언덕 직결!)
  if (Math.abs(px) <= 4.4 && pz > ROOM.zMax && pz <= 46.0) return yF;
  if (Math.abs(pz - 6.0) <= 3.6 && Math.abs(px) > ROOM.xMax && Math.abs(px) <= 46.0) return yF;

  // 3) 야외 블리스(Bliss) 구릉 & 얕은 아쿠아 라군 수면
  const dist = Math.hypot(px, pz - 2.0);
  if (dist < 40.0) {
    return yF - 0.35; // 얕은 크리스탈 반사 수면 위 보행 가능
  }
  const ang = Math.atan2(pz - 2.0, px);
  const radialT = Math.max(0, Math.min(1, (dist - 40.0) / 110.0));
  const undul =
    Math.sin(ang * 3.0 + 0.4) * 2.4 +
    Math.cos(ang * 5.0 - 0.8) * 1.3 +
    Math.sin(dist * 0.06 + ang * 2.0) * 1.6;
  const hillH = Math.pow(radialT, 1.25) * 11.5 + undul * Math.sin(radialT * Math.PI);
  return yF - 0.12 + Math.max(0, hillH);
}

function allianzBowlDist(px, pz) {
  // 내부 스타디움 중심 (0, -22), 1층 시작 링: hw0=32.8, hl0=44.8, r0=9.5
  const adx = Math.abs(px);
  const adz = Math.abs(pz + 22.0);
  const cr = 9.5;
  const sw = 32.8 - cr; // 23.3
  const sl = 44.8 - cr; // 35.3
  const qx = adx - sw;
  const qz = adz - sl;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
  const inside  = Math.min(Math.max(qx, qz), 0);
  return outside + inside - cr; // <= 0: 피치/에이프런 내부, > 0: 1층 계단 시작선으로부터의 정확한 수직 거리(m)
}

export function allianzFloorY(px, pz) {
  if (pz >= 100.0) {
    // 외부 광장: 전체 평탄한 실사 콘크리트 에스플러네이드 광장(y = 0.0) — 단차 걸림·떠보임 0%!
    return 0.0;
  }
  // 내부 남측 보미토리 터널(z=36.0..45.5, |x|<=4.2) -> 1층 최상단 콘코스(y = 10.23m)
  if (pz >= 36.0 && Math.abs(px) <= 4.2) return 10.26;
  const d = allianzBowlDist(px, pz);
  if (d <= 0.0) return 0.0; // 잔디 피치 & 에이프런
  // 1층 16단 계단 (dr=0.84, dy=0.555, y0=1.35 -> 최상단 10.23m): 계단 위 발판과 1:1 일치 (+0.04m 여유)
  const stepIdx = Math.min(16, Math.floor(d / 0.84) + 1);
  return 1.35 + stepIdx * 0.555 + 0.04;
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

const PBR_TEX_VER = "pbr281";

/** 상영관 테마의 광원 색온도·스크린·벽등·다운라이트 반사를 반영한 실사 PMREM 환경맵 */
function buildCinemaEnvMap(renderer, pal) {
  if (!THREE.PMREMGenerator) return null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  // 실사 건축 환경맵 (프루티거 에어로 · 노스탤지어코어 · 드림코어 전용 광학 HDRI)
  // Y2K 소프트걸 · 코케트 핑크 드림룸 전용 파스텔 펄 HDRI (뽀얀 밀키 크림 천장 + 베이비핑크/파스텔 스카이 소프트 채광)
  if (pal && pal.jackrabbit) {
    const cv = document.createElement("canvas");
    cv.width = 256; cv.height = 128;
    const ctx = cv.getContext("2d");
    const gr = ctx.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0.00, "#0b1630");
    gr.addColorStop(0.34, "#1e3a72");
    gr.addColorStop(0.50, "#7c2624");
    gr.addColorStop(0.72, "#3a1e16");
    gr.addColorStop(1.00, "#160d0b");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 256, 128);
    // Warm tungsten twist-stage spotlight + bright backlit bar mirror reflection for car chrome!
    const gBar = ctx.createRadialGradient(128, 56, 4, 128, 56, 44);
    gBar.addColorStop(0, "rgba(255,244,218,0.96)");
    gBar.addColorStop(0.55, "rgba(255,168,92,0.42)");
    gBar.addColorStop(1, "rgba(255,168,92,0)");
    ctx.fillStyle = gBar; ctx.fillRect(0, 0, 256, 128);
    const gBlue = ctx.createRadialGradient(128, 30, 3, 128, 30, 34);
    gBlue.addColorStop(0, "rgba(92,168,255,0.88)");
    gBlue.addColorStop(1, "rgba(92,168,255,0)");
    ctx.fillStyle = gBlue; ctx.fillRect(0, 0, 256, 128);
    const envTex = new THREE.CanvasTexture(cv);
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(24, 32, 16),
      new THREE.MeshBasicMaterial({ map: envTex, side: THREE.BackSide })
    );
    envScene.add(dome);
    const rt = pmrem.fromScene(envScene, 0.03);
    envTex.dispose(); dome.geometry.dispose(); dome.material.dispose(); pmrem.dispose();
    return rt;
  }
  if (pal && pal.starklab) {
    const cv = document.createElement("canvas");
    cv.width = 256; cv.height = 128;
    const ctx = cv.getContext("2d");
    const gr = ctx.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0.00, "#102030");
    gr.addColorStop(0.28, "#3e7098");
    gr.addColorStop(0.48, "#d4c8b4");
    gr.addColorStop(0.56, "#2c3e52");
    gr.addColorStop(0.80, "#121a24");
    gr.addColorStop(1.00, "#090e14");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 256, 128);
    // Cool cyan overhead skylight strips + warm Manhattan twilight window reflection
    const gTop = ctx.createRadialGradient(128, 16, 4, 128, 16, 56);
    gTop.addColorStop(0, "rgba(186,244,255,0.92)");
    gTop.addColorStop(1, "rgba(186,244,255,0)");
    ctx.fillStyle = gTop; ctx.fillRect(0, 0, 256, 128);
    const gSun = ctx.createRadialGradient(128, 56, 4, 128, 56, 48);
    gSun.addColorStop(0, "rgba(255,212,158,0.85)");
    gSun.addColorStop(1, "rgba(255,212,158,0)");
    ctx.fillStyle = gSun; ctx.fillRect(0, 0, 256, 128);
    const envTex = new THREE.CanvasTexture(cv);
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(24, 32, 16),
      new THREE.MeshBasicMaterial({ map: envTex, side: THREE.BackSide })
    );
    envScene.add(dome);
    const rt = pmrem.fromScene(envScene, 0.025);
    envTex.dispose(); dome.geometry.dispose(); dome.material.dispose(); pmrem.dispose();
    return rt;
  }
  if (pal && pal.hogwarts) {
    const cv = document.createElement("canvas");
    cv.width = 256; cv.height = 128;
    const ctx = cv.getContext("2d");
    const gr = ctx.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0.00, "#090d1a");
    gr.addColorStop(0.32, "#1c2a44");
    gr.addColorStop(0.50, "#4a3320");
    gr.addColorStop(0.72, "#2b1c10");
    gr.addColorStop(1.00, "#120c08");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 256, 128);
    // 북측 고딕 스테인드글라스 쿨 블루 달빛 리플렉션
    const gMoon = ctx.createRadialGradient(128, 44, 4, 128, 44, 46);
    gMoon.addColorStop(0, "rgba(155,196,255,0.92)");
    gMoon.addColorStop(0.55, "rgba(74,112,175,0.35)");
    gMoon.addColorStop(1, "rgba(74,112,175,0)");
    ctx.fillStyle = gMoon; ctx.fillRect(0, 0, 256, 128);
    // 좌·우 벽면 화로·부유 촛불 웜 앰버 리플렉션 (황금 식기·참나무 반사용!)
    for (const cxW of [42, 214]) {
      const gFire = ctx.createRadialGradient(cxW, 66, 3, cxW, 66, 38);
      gFire.addColorStop(0, "rgba(255,188,104,0.88)");
      gFire.addColorStop(0.55, "rgba(210,118,46,0.32)");
      gFire.addColorStop(1, "rgba(210,118,46,0)");
      ctx.fillStyle = gFire; ctx.fillRect(0, 0, 256, 128);
    }
    const envTex = new THREE.CanvasTexture(cv);
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(24, 32, 16),
      new THREE.MeshBasicMaterial({ map: envTex, side: THREE.BackSide })
    );
    envScene.add(dome);
    const rt = pmrem.fromScene(envScene, 0.03);
    envTex.dispose(); dome.geometry.dispose(); dome.material.dispose(); pmrem.dispose();
    return rt;
  }
  if (pal && pal.allianz) {
    // 부드러운 그라데이션 건축 글래스 HDRI 돔 — 모든 ETFE 유리 쿠션에 매끈하고 고급스러운 유리 광택 반사 생성!
    const cv = document.createElement("canvas");
    cv.width = 256; cv.height = 128;
    const ctx = cv.getContext("2d");
    const gr = ctx.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0.00, "#243b5c");
    gr.addColorStop(0.28, "#6b92bf");
    gr.addColorStop(0.44, "#dce9f8");
    gr.addColorStop(0.50, "#f2f6fc");
    gr.addColorStop(0.54, "#586474");
    gr.addColorStop(0.75, "#262b32");
    gr.addColorStop(1.00, "#14171c");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 256, 128);
    // 은은한 소프트 스튜디오 하이라이트 밴드 2개 (곡면 유리 쿠션에 매끄러운 리퀴드 글래스 스펙큘러!)
    const g1 = ctx.createRadialGradient(64, 34, 2, 64, 34, 42);
    g1.addColorStop(0, "rgba(255,248,236,0.92)");
    g1.addColorStop(0.5, "rgba(220,236,255,0.35)");
    g1.addColorStop(1, "rgba(220,236,255,0)");
    ctx.fillStyle = g1; ctx.fillRect(0, 0, 256, 128);
    const g2 = ctx.createRadialGradient(196, 42, 2, 196, 42, 38);
    g2.addColorStop(0, "rgba(186,218,255,0.68)");
    g2.addColorStop(1, "rgba(186,218,255,0)");
    ctx.fillStyle = g2; ctx.fillRect(0, 0, 256, 128);
    const envTex = new THREE.CanvasTexture(cv);
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(24, 32, 16),
      new THREE.MeshBasicMaterial({ map: envTex, side: THREE.BackSide })
    );
    envScene.add(dome);
    const rt = pmrem.fromScene(envScene, 0.02);
    envTex.dispose();
    dome.geometry.dispose();
    dome.material.dispose();
    pmrem.dispose();
    return rt;
  }
  if (pal && pal.y2k) {
    envScene.background = new THREE.Color(0x9a788a);
    const topMat = new THREE.MeshBasicMaterial({ color: 0xfff4f8, side: THREE.DoubleSide });
    topMat.color.multiplyScalar(1.32);
    const topPl = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), topMat);
    topPl.position.set(0, 10.0, 0); topPl.rotation.x = Math.PI / 2;
    envScene.add(topPl);

    const sideL = new THREE.MeshBasicMaterial({ color: 0xffcde4, side: THREE.DoubleSide });
    sideL.color.multiplyScalar(1.22);
    const sideR = new THREE.MeshBasicMaterial({ color: 0xdceeff, side: THREE.DoubleSide });
    sideR.color.multiplyScalar(1.16);
    const pL = new THREE.Mesh(new THREE.PlaneGeometry(20, 7.0), sideL);
    pL.position.set(-10.5, 2.8, 0); pL.rotation.y = Math.PI / 2;
    const pR = new THREE.Mesh(new THREE.PlaneGeometry(20, 7.0), sideR);
    pR.position.set(10.5, 2.8, 0); pR.rotation.y = -Math.PI / 2;
    envScene.add(pL, pR);

    const dotMat = new THREE.MeshBasicMaterial({ color: 0xfff8f0, side: THREE.DoubleSide });
    dotMat.color.multiplyScalar(2.0);
    const dGeo = new THREE.CircleGeometry(0.45, 10);
    for (const dx of [-5, 0, 5]) {
      for (const dz of [-6, 0, 6]) {
        const d = new THREE.Mesh(dGeo, dotMat);
        d.position.set(dx, 9.2, dz); d.rotation.x = Math.PI / 2;
        envScene.add(d);
      }
    }

    const flMat = new THREE.MeshBasicMaterial({ color: 0xc2a2b2, side: THREE.DoubleSide });
    const flPl = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), flMat);
    flPl.position.set(0, -6.0, 0); flPl.rotation.x = -Math.PI / 2;
    envScene.add(flPl);

    const rt = pmrem.fromScene(envScene, 0.036);
    pmrem.dispose();
    return rt;
  }

  // 프루티거 에어로 전용 360° 야외 자연광 HDRI (코발트 푸른 하늘 + 강렬한 태양광 반사점 + 에메랄드 초원 바운스!)
  if (pal && pal.frutiger) {
    envScene.background = new THREE.Color(0x2ea6ec);
    // 1) 상단 맑은 파란 하늘 돔 + 하단 푸른 초원·에메랄드 수면 반사 반구
    const skyHem = new THREE.Mesh(
      new THREE.SphereGeometry(20, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshBasicMaterial({ color: 0x38b6ff, side: THREE.BackSide }),
    );
    skyHem.material.color.multiplyScalar(1.35);
    // 하부 반구를 뉴트럴 스톤-스카이 톤으로 잡아 아치 아랫면이 촌스러운 형광 초록으로 반사되지 않게 보정!
    const groundHem = new THREE.Mesh(
      new THREE.SphereGeometry(20, 24, 16, 0, Math.PI * 2, Math.PI * 0.50, Math.PI * 0.50),
      new THREE.MeshBasicMaterial({ color: 0x86aec2, side: THREE.BackSide }),
    );
    groundHem.material.color.multiplyScalar(0.88);
    // 수평선 밝은 아쿠아 대기 띠 (유리·크롬 수평 반사선!)
    const horBand = new THREE.Mesh(
      new THREE.CylinderGeometry(19.5, 19.5, 4.4, 32, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xbef4ff, side: THREE.BackSide }),
    );
    horBand.material.color.multiplyScalar(1.55);
    horBand.position.y = 0.6;
    // 강렬한 정오 태양 원반 (크롬 아치·아쿠아 유리·물방울 위에 쨍한 스페큘러 글린트 생성!)
    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 20),
      new THREE.MeshBasicMaterial({ color: 0xfffce8, side: THREE.DoubleSide }),
    );
    sunDisc.material.color.multiplyScalar(5.2);
    sunDisc.position.set(-10.5, 10.8, -11.5);
    sunDisc.lookAt(0, 0, 0);
    // 몽글한 흰 구름 반사 패치 4개
    const clMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    clMat.color.multiplyScalar(2.0);
    [[-12, 6, 4], [11, 7, -5], [6, 9, 10], [-4, 11, -10]].forEach(([cx, cy, cz]) => {
      const cp = new THREE.Mesh(new THREE.CircleGeometry(4.2, 16), clMat);
      cp.position.set(cx, cy, cz);
      cp.lookAt(0, 0, 0);
      envScene.add(cp);
    });
    envScene.add(skyHem, groundHem, horBand, sunDisc);
    const rt = pmrem.fromScene(envScene, 0.022);
    pmrem.dispose();
    return rt;
  }

  // 드림코어 전용 흐린 연보라 황혼 확산광 HDRI (광원 방향이 모호한 균일 오버캐스트 — 날카로운 하이라이트·그림자 0%)
  if (pal && pal.dreamcore) {
    envScene.background = new THREE.Color(0xc8c2d8);
    const skyHem = new THREE.Mesh(
      new THREE.SphereGeometry(20, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.54),
      new THREE.MeshBasicMaterial({ color: 0xbcb6d8, side: THREE.BackSide }),
    );
    skyHem.material.color.multiplyScalar(1.08);
    const groundHem = new THREE.Mesh(
      new THREE.SphereGeometry(20, 24, 16, 0, Math.PI * 2, Math.PI * 0.50, Math.PI * 0.50),
      new THREE.MeshBasicMaterial({ color: 0x5c6a58, side: THREE.BackSide }),
    );
    groundHem.material.color.multiplyScalar(0.82);
    const mistBand = new THREE.Mesh(
      new THREE.CylinderGeometry(19.5, 19.5, 5.2, 32, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xd8d0e4, side: THREE.BackSide }),
    );
    mistBand.material.color.multiplyScalar(1.12);
    mistBand.position.y = 0.8;
    envScene.add(skyHem, groundHem, mistBand);
    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt;
  }

  // AGAIN 2016 전용 2013 흐린 봄 오후 백화 역광 HDRI (우윳빛 하늘 + 바랜 베이지 석재 바운스 — 쨍한 색·네온 0%)
  if (pal && pal.again2016) {
    envScene.background = new THREE.Color(0xcfd4d6);
    const skyHem = new THREE.Mesh(
      new THREE.SphereGeometry(20, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.54),
      new THREE.MeshBasicMaterial({ color: 0xd4dce0, side: THREE.BackSide }),
    );
    skyHem.material.color.multiplyScalar(1.06);
    const groundHem = new THREE.Mesh(
      new THREE.SphereGeometry(20, 24, 16, 0, Math.PI * 2, Math.PI * 0.50, Math.PI * 0.50),
      new THREE.MeshBasicMaterial({ color: 0x8a8272, side: THREE.BackSide }),
    );
    groundHem.material.color.multiplyScalar(0.86);
    const hazeBloom = new THREE.Mesh(
      new THREE.CircleGeometry(9.0, 20),
      new THREE.MeshBasicMaterial({ color: 0xfffaf0, side: THREE.DoubleSide }),
    );
    hazeBloom.material.color.multiplyScalar(1.65);
    hazeBloom.position.set(-10.0, 9.5, -10.5);
    hazeBloom.lookAt(0, 0, 0);
    envScene.add(skyHem, groundHem, hazeBloom);
    const rt = pmrem.fromScene(envScene, 0.042);
    pmrem.dispose();
    return rt;
  }

  // 벽지 언니 코어(2000s 롯데리아 · 글램 라운지) 전용 웜 할로겐 다운라이트 + 글로시 아크릴 반사 HDRI
  if (pal && pal.hk94) {
    envScene.background = new THREE.Color(0x060a08);
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0x9cd6bf, side: THREE.DoubleSide });
    tubeMat.color.multiplyScalar(1.85);
    for (const tz of [-7, -1, 5]) {
      const tb = new THREE.Mesh(new THREE.PlaneGeometry(12.0, 0.38), tubeMat);
      tb.position.set(0, 9.6, tz); tb.rotation.x = Math.PI / 2;
      envScene.add(tb);
    }
    const ambL = new THREE.Mesh(new THREE.PlaneGeometry(18, 4.0), new THREE.MeshBasicMaterial({ color: 0xd48642, side: THREE.DoubleSide }));
    ambL.material.color.multiplyScalar(0.85);
    ambL.position.set(-10.5, 1.5, 0); ambL.rotation.y = Math.PI / 2;
    const ambR = new THREE.Mesh(new THREE.PlaneGeometry(18, 4.0), new THREE.MeshBasicMaterial({ color: 0xc27038, side: THREE.DoubleSide }));
    ambR.material.color.multiplyScalar(0.75);
    ambR.position.set(10.5, 1.5, 0); ambR.rotation.y = -Math.PI / 2;
    const flP = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ color: 0x0e1512, side: THREE.DoubleSide }));
    flP.position.set(0, -6.0, 0); flP.rotation.x = -Math.PI / 2;
    envScene.add(ambL, ambR, flP);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.032);
    pmrem.dispose();
    return rt;
  }

  if (pal && pal.y2kFuture) {
    envScene.background = new THREE.Color(0x0b1626);
    const topStrip = new THREE.MeshBasicMaterial({ color: 0xeaf8ff, side: THREE.DoubleSide });
    topStrip.color.multiplyScalar(4.4);
    for (const tz of [-8, -2, 4, 9]) {
      const sb = new THREE.Mesh(new THREE.PlaneGeometry(18.0, 1.2), topStrip);
      sb.position.set(0, 9.6, tz); sb.rotation.x = Math.PI / 2;
      envScene.add(sb);
    }
    const cyanBand = new THREE.MeshBasicMaterial({ color: 0x32b8ff, side: THREE.DoubleSide });
    cyanBand.color.multiplyScalar(2.2);
    for (const sx of [-1, 1]) {
      const sb = new THREE.Mesh(new THREE.PlaneGeometry(24, 3.8), cyanBand);
      sb.position.set(sx * 10.6, 2.2, 0); sb.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      envScene.add(sb);
    }
    const flP = new THREE.Mesh(new THREE.PlaneGeometry(28, 28), new THREE.MeshBasicMaterial({ color: 0x1c324c, side: THREE.DoubleSide }));
    flP.position.set(0, -6.0, 0); flP.rotation.x = -Math.PI / 2;
    envScene.add(flP);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.016);
    pmrem.dispose();
    return rt;
  }

  if (pal && pal.starwars) {
    // 스타워즈 제국 함교 HDRI: 궤도 행성 푸른 림라이트 + 좌우 백색 수직 월 슬릿 반사!
    envScene.background = new THREE.Color(0x030710);
    const planetGlow = new THREE.Mesh(new THREE.PlaneGeometry(28, 11), new THREE.MeshBasicMaterial({ color: 0x38a4f8, side: THREE.DoubleSide }));
    planetGlow.material.color.multiplyScalar(2.6);
    planetGlow.position.set(0, 2.2, -10.5);
    envScene.add(planetGlow);
    const slitMat = new THREE.MeshBasicMaterial({ color: 0xe6f4ff, side: THREE.DoubleSide });
    slitMat.color.multiplyScalar(3.4);
    for (const sx of [-1, 1]) {
      for (const sz of [-6, -2, 2, 6]) {
        const s = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 3.2), slitMat);
        s.position.set(sx * 10.6, 1.5, sz); s.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        envScene.add(s);
      }
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.020);
    pmrem.dispose();
    return rt;
  }

  if (pal && pal.dragoninn) {
    // 안녕 용문객잔(복화대희원) HDRI: 청록 습기 회랑 반사 + 전방 좌측 따뜻한 복도 텅스텐 + 후방 붉은 간판 스필
    envScene.background = new THREE.Color(0x061011);
    const tealTop = new THREE.Mesh(new THREE.PlaneGeometry(18, 12), new THREE.MeshBasicMaterial({ color: 0x4ca6a0, side: THREE.DoubleSide }));
    tealTop.material.color.multiplyScalar(1.35);
    tealTop.position.set(0, 9.5, 0); tealTop.rotation.x = Math.PI / 2;
    const warmL = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), new THREE.MeshBasicMaterial({ color: 0xdf9850, side: THREE.DoubleSide }));
    warmL.material.color.multiplyScalar(1.45);
    warmL.position.set(-10.5, 1.8, -5); warmL.rotation.y = Math.PI / 2;
    const redB = new THREE.Mesh(new THREE.PlaneGeometry(12, 4), new THREE.MeshBasicMaterial({ color: 0xd94426, side: THREE.DoubleSide }));
    redB.material.color.multiplyScalar(1.20);
    redB.position.set(0, 4.0, 10.5); redB.rotation.y = Math.PI;
    envScene.add(tealTop, warmL, redB);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.030);
    pmrem.dispose();
    return rt;
  }

  if (pal && pal.mallsoft) {
    // 1988 석양 몰소프트 실사 박명 HDRI (과포화 핑크 제거 → 묵직한 저녁 하늘 + 따뜻한 부티크 할로겐 + 절제된 로즈 네온!)
    envScene.background = new THREE.Color(0x160c12);
    const skyBar = new THREE.MeshBasicMaterial({ color: 0x9e84b4, side: THREE.DoubleSide });
    skyBar.color.multiplyScalar(1.9);
    const roofP = new THREE.Mesh(new THREE.PlaneGeometry(13.0, 26.0), skyBar);
    roofP.position.set(0, 9.6, 0); roofP.rotation.x = Math.PI / 2;
    envScene.add(roofP);
    const roseNeon = new THREE.MeshBasicMaterial({ color: 0xd96488, side: THREE.DoubleSide });
    roseNeon.color.multiplyScalar(1.55);
    const warmShop = new THREE.MeshBasicMaterial({ color: 0xd9844c, side: THREE.DoubleSide });
    warmShop.color.multiplyScalar(1.45);
    for (const sx of [-1, 1]) {
      const pn = new THREE.Mesh(new THREE.PlaneGeometry(24, 1.1), roseNeon);
      pn.position.set(sx * 10.6, 4.4, 0); pn.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      const ws = new THREE.Mesh(new THREE.PlaneGeometry(24, 3.2), warmShop);
      ws.position.set(sx * 10.6, 0.8, 0); ws.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      envScene.add(pn, ws);
    }
    const flP = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ color: 0x261312, side: THREE.DoubleSide }));
    flP.position.set(0, -6.0, 0); flP.rotation.x = -Math.PI / 2;
    envScene.add(flP);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.028);
    pmrem.dispose();
    return rt;
  }

  if (pal && pal.twinpeaks) {
    // 트윈 픽스 레드 룸(블랙 롯지) HDRI: 암흑 천장 + 4면 짙은 진홍 벨벳 바운스 + 토르셰르 웜 텅스텐 업라이트!
    envScene.background = new THREE.Color(0x090203);
    const redBounce = new THREE.MeshBasicMaterial({ color: 0x82101a, side: THREE.DoubleSide });
    redBounce.color.multiplyScalar(1.15);
    for (const [px, pz, ry] of [[-10.5, 0, Math.PI/2], [10.5, 0, -Math.PI/2], [0, -10.5, 0], [0, 10.5, Math.PI]]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(22, 12), redBounce);
      w.position.set(px, 2.0, pz); w.rotation.y = ry;
      envScene.add(w);
    }
    const warmPool = new THREE.MeshBasicMaterial({ color: 0xffcf90, side: THREE.DoubleSide });
    warmPool.color.multiplyScalar(2.6);
    for (const [lx, lz] of [[-6, -5], [6, -5], [-6, 5], [6, 5]]) {
      const sp = new THREE.Mesh(new THREE.CircleGeometry(1.6, 16), warmPool);
      sp.position.set(lx, 7.2, lz); sp.rotation.x = Math.PI / 2;
      envScene.add(sp);
    }
    const flP = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ color: 0x2a1a14, side: THREE.DoubleSide }));
    flP.position.set(0, -6.0, 0); flP.rotation.x = -Math.PI / 2;
    envScene.add(flP);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.026);
    pmrem.dispose();
    return rt;
  }

  if (pal && pal.poolcore) {
    // 풀코어 리미널 수영장 HDRI (스파클링 억제용 부드러운 광원 확산 + 깊은 에메랄드 수면 바운스!)
    envScene.background = new THREE.Color(0x040d0f);
    const shaftMat = new THREE.MeshBasicMaterial({ color: 0xd4ecea, side: THREE.DoubleSide });
    shaftMat.color.multiplyScalar(2.1);
    for (const sz of [-6.5, 0.0, 6.5]) {
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 10.5), shaftMat);
      sh.position.set(-10.6, 3.0, sz); sh.rotation.y = Math.PI / 2;
      envScene.add(sh);
    }
    const poolBounce = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ color: 0x124c50, side: THREE.DoubleSide }));
    poolBounce.material.color.multiplyScalar(1.0);
    poolBounce.position.set(0, -6.0, 0); poolBounce.rotation.x = -Math.PI / 2;
    envScene.add(poolBounce);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.045);
    pmrem.dispose();
    return rt;
  }

  if (pal && pal.kdept89) {
    // 1989 한국 백화점 HDRI: 형광등 백화점 평천장 확산광 + CRT 가전 청백색 + 따뜻한 쇼케이스 할로겐!
    envScene.background = new THREE.Color(0x1c2220);
    const ceilFl = new THREE.MeshBasicMaterial({ color: 0xe6eee4, side: THREE.DoubleSide });
    ceilFl.color.multiplyScalar(2.4);
    for (const tz of [-7, -2, 3, 8]) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(16.0, 1.4), ceilFl);
      bar.position.set(0, 9.6, tz); bar.rotation.x = Math.PI / 2;
      envScene.add(bar);
    }
    const crtGlow = new THREE.MeshBasicMaterial({ color: 0x7cb0c4, side: THREE.DoubleSide });
    crtGlow.color.multiplyScalar(1.25);
    const leftW = new THREE.Mesh(new THREE.PlaneGeometry(22, 5.5), crtGlow);
    leftW.position.set(-10.5, 1.8, 0); leftW.rotation.y = Math.PI / 2;
    const warmW = new THREE.Mesh(new THREE.PlaneGeometry(22, 5.5), new THREE.MeshBasicMaterial({ color: 0xd6c49e, side: THREE.DoubleSide }));
    warmW.material.color.multiplyScalar(1.15);
    warmW.position.set(10.5, 1.8, 0); warmW.rotation.y = -Math.PI / 2;
    const flP = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ color: 0x3a423e, side: THREE.DoubleSide }));
    flP.position.set(0, -6.0, 0); flP.rotation.x = -Math.PI / 2;
    envScene.add(leftW, warmW, flP);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.036);
    pmrem.dispose();
    return rt;
  }

  if (pal && pal.kmart90) {
    // 1990s 한국 창고형 마트 HDRI: 천장 줄형광등 5열 + 차가운 콘크리트 바닥 바운스
    envScene.background = new THREE.Color(0x161a19);
    const tubeM = new THREE.MeshBasicMaterial({ color: 0xf0f6f0, side: THREE.DoubleSide });
    tubeM.color.multiplyScalar(2.6);
    for (const tz of [-8, -4, 0, 4, 8]) {
      const tb = new THREE.Mesh(new THREE.PlaneGeometry(18.0, 0.75), tubeM);
      tb.position.set(0, 9.6, tz); tb.rotation.x = Math.PI / 2;
      envScene.add(tb);
    }
    const warmSide = new THREE.MeshBasicMaterial({ color: 0xd4c28e, side: THREE.DoubleSide });
    warmSide.color.multiplyScalar(1.0);
    for (const sx of [-1, 1]) {
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(22, 5.0), warmSide);
      sw.position.set(sx * 10.5, 1.8, 0); sw.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      envScene.add(sw);
    }
    const flP = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ color: 0x3a3e3c, side: THREE.DoubleSide }));
    flP.position.set(0, -6.0, 0); flP.rotation.x = -Math.PI / 2;
    envScene.add(flP);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.036);
    pmrem.dispose();
    return rt;
  }

  if (pal && pal.wallgirl) {
    envScene.background = new THREE.Color(0x3a2c24);
    const topPl = new THREE.Mesh(
      new THREE.PlaneGeometry(22, 22),
      new THREE.MeshBasicMaterial({ color: 0xfff2e2, side: THREE.DoubleSide }),
    );
    topPl.material.color.multiplyScalar(1.22);
    topPl.position.set(0, 10.0, 0); topPl.rotation.x = Math.PI / 2;
    envScene.add(topPl);

    // 실제 롯데리아 천장 원형 할로겐 스포트라이트 12개 (아크릴 벽화 유리면 & 스테인리스 볼트 위 쨍한 반사점!)
    const spotMat = new THREE.MeshBasicMaterial({ color: 0xfff8eb, side: THREE.DoubleSide });
    spotMat.color.multiplyScalar(3.6);
    const sGeo = new THREE.CircleGeometry(0.62, 14);
    for (const sx of [-7, -2.5, 2.5, 7]) {
      for (const sz of [-6, 0, 6]) {
        const sp = new THREE.Mesh(sGeo, spotMat);
        sp.position.set(sx, 9.4, sz); sp.rotation.x = Math.PI / 2;
        envScene.add(sp);
      }
    }
    // 좌·우 은은한 핫핑크/라임 아크릴 바운스 반사
    const pL = new THREE.Mesh(new THREE.PlaneGeometry(18, 6.0), new THREE.MeshBasicMaterial({ color: 0xe66aa8, side: THREE.DoubleSide }));
    pL.material.color.multiplyScalar(0.85);
    pL.position.set(-10.5, 2.5, 0); pL.rotation.y = Math.PI / 2;
    const pR = new THREE.Mesh(new THREE.PlaneGeometry(18, 6.0), new THREE.MeshBasicMaterial({ color: 0xb4ca54, side: THREE.DoubleSide }));
    pR.material.color.multiplyScalar(0.85);
    pR.position.set(10.5, 2.5, 0); pR.rotation.y = -Math.PI / 2;
    const flPl = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ color: 0x6e5c4c, side: THREE.DoubleSide }));
    flPl.position.set(0, -6.0, 0); flPl.rotation.x = -Math.PI / 2;
    envScene.add(pL, pR, flPl);

    const rt = pmrem.fromScene(envScene, 0.026);
    pmrem.dispose();
    return rt;
  }

  // 노스탤지어코어 전용 폐장 후 깊은 어둠 + 희미한 누런 형광등·나트륨등 반사 HDRI
  if (pal && pal.nostalgia) {
    envScene.background = new THREE.Color(0x0a0b0d);
    const flMat = new THREE.MeshBasicMaterial({ color: 0xf0eba8, side: THREE.DoubleSide });
    flMat.color.multiplyScalar(1.35);
    for (const [fx, fz] of [[-4, -3], [5, 5], [-3, 10]]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.4), flMat);
      strip.position.set(fx, 9.6, fz);
      strip.rotation.x = Math.PI / 2;
      envScene.add(strip);
    }
    const sodMat = new THREE.MeshBasicMaterial({ color: 0xffa838, side: THREE.DoubleSide });
    sodMat.color.multiplyScalar(0.75);
    const s1 = new THREE.Mesh(new THREE.CircleGeometry(1.4, 14), sodMat);
    s1.position.set(-8, 6.5, -2); s1.lookAt(0, 0, 0);
    const s2 = new THREE.Mesh(new THREE.CircleGeometry(1.4, 14), sodMat);
    s2.position.set(8, 6.5, 8); s2.lookAt(0, 0, 0);
    envScene.add(s1, s2);
    const rt = pmrem.fromScene(envScene, 0.045);
    pmrem.dispose();
    return rt;
  }

  const prof = LIGHTING_PROFILES[(pal && pal.imax) ? "imax" : (pal && pal.sphere) ? "sphere" : (pal && pal.chanel) ? "chanel" : "classic"] || LIGHTING_PROFILES.classic;
  const sconceHex = (pal && pal.sconce) || 0xffd79e;
  const scrHex = prof.screenC || 0xdce8ff;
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

const _envRtCache = new Map();
function getCachedCinemaEnvMap(renderer, pal, key) {
  const k = key || "classic";
  if (_envRtCache.has(k)) {
    const hit = _envRtCache.get(k);
    _envRtCache.delete(k);
    _envRtCache.set(k, hit);
    return hit;
  }
  const rt = buildCinemaEnvMap(renderer, pal);
  if (rt) {
    _envRtCache.set(k, rt);
    while (_envRtCache.size > 6) {
      const oldestK = _envRtCache.keys().next().value;
      const oldestRt = _envRtCache.get(oldestK);
      _envRtCache.delete(oldestK);
      try { if (oldestRt && oldestRt.dispose) oldestRt.dispose(); } catch (_) {}
    }
  }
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
/* ── 실사 디자이너 가구 공용 고해상도 곡면 지오메트리 빌더 (v285: 부유 부품 0% · 다각형 각짐 0%) ── */
function makeBeveledPadGeo(w, d, h, r, bev = 0.024, segs = 10) {
  const rr = Math.min(r, w * 0.45, d * 0.45);
  const hw = w * 0.5, hd = d * 0.5;
  const sh = new THREE.Shape();
  sh.moveTo(-hw + rr, -hd);
  sh.lineTo( hw - rr, -hd);
  sh.quadraticCurveTo( hw, -hd,  hw, -hd + rr);
  sh.lineTo( hw,  hd - rr);
  sh.quadraticCurveTo( hw,  hd,  hw - rr,  hd);
  sh.lineTo(-hw + rr,  hd);
  sh.quadraticCurveTo(-hw,  hd, -hw,  hd - rr);
  sh.lineTo(-hw, -hd + rr);
  sh.quadraticCurveTo(-hw, -hd, -hw + rr, -hd);
  const innerH = Math.max(0.008, h - bev * 2);
  let geo = new THREE.ExtrudeGeometry(sh, {
    depth: innerH,
    curveSegments: segs,
    bevelEnabled: true,
    bevelThickness: bev,
    bevelSize: bev * 0.92,
    bevelSegments: 4,
  });
  geo.rotateX(-Math.PI / 2); // 이제 XZ가 수평, Y가 두께(0..h)!
  geo.translate(0, bev, 0);
  geo = applyBoxUV(geo, 0.55, 0.55, true);
  return geo;
}

function makeCurvedBackGeo(radius, height, arcRad, thick = 0.052, segs = 24) {
  // XZ 평면에서 +Z(등 뒤) 방향으로 휘어진 두꺼운 인체공학 곡면 등받이 (+Y로 압출 + 상하단 부드러운 베벨!)
  const rOut = radius + thick * 0.5;
  const rIn  = Math.max(0.05, radius - thick * 0.5);
  const a0 = -arcRad * 0.5;
  const a1 =  arcRad * 0.5;
  const sh = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = a0 + (i / segs) * (a1 - a0);
    const x = Math.sin(a) * rOut;
    const y = Math.cos(a) * rOut;
    if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = a0 + (i / segs) * (a1 - a0);
    sh.lineTo(Math.sin(a) * rIn, Math.cos(a) * rIn);
  }
  sh.closePath();
  const bev = Math.min(0.018, thick * 0.36);
  const innerH = Math.max(0.04, height - bev * 2);
  let geo = new THREE.ExtrudeGeometry(sh, {
    depth: innerH,
    bevelEnabled: true,
    bevelThickness: bev,
    bevelSize: bev * 0.85,
    bevelSegments: 3,
    curveSegments: 8,
  });
  // ExtrudeGeometry(sh)는 XY 평면에 있고 +Z로 압출됨.
  // rotateX(-PI/2) 적용 시: local(x, y, z) -> world(x, z, -y) 이므로
  // +Y가 높이(0..height), -Z로 휘어지므로 rotateY(PI)로 +Z(의자 등 뒤)에 정렬!
  geo.rotateX(-Math.PI / 2);
  geo.rotateY(Math.PI);
  geo.translate(0, bev, 0);
  geo = applyBoxUV(geo, 0.55, 0.55, true);
  return geo;
}

function makeTubeCurveGeo(pts, rad = 0.017, tubSegs = 20, radSegs = 10) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return new THREE.TubeGeometry(curve, tubSegs, rad, radSegs, false);
}

function makeTulipBaseGeo(rFoot, rWaist, rTop, height, segs = 32) {
  const pts = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = t * height;
    let r;
    if (t < 0.08) {
      r = rFoot * (0.98 + 0.02 * Math.sin((t / 0.08) * Math.PI * 0.5));
    } else if (t < 0.52) {
      const u = (t - 0.08) / 0.44;
      const e = 1 - Math.pow(1 - u, 2.4);
      r = rFoot + (rWaist - rFoot) * e;
    } else {
      const u = (t - 0.52) / 0.48;
      const e = Math.pow(u, 2.1);
      r = rWaist + (rTop - rWaist) * e;
    }
    pts.push(new THREE.Vector2(Math.max(0.02, r), y));
  }
  return new THREE.LatheGeometry(pts, segs);
}

function makeSculptedBowlGeo(rBot, rRim, height, segs = 32) {
  const pts = [];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = rBot + (rRim - rBot) * Math.pow(Math.sin(t * Math.PI * 0.5), 0.78);
    pts.push(new THREE.Vector2(r, t * height));
  }
  // 둥근 림 상단 테두리 안쪽으로 살짝 말아 두께감 표현
  pts.push(new THREE.Vector2(rRim - 0.028, height + 0.012));
  pts.push(new THREE.Vector2(rRim - 0.045, height - 0.020));
  return new THREE.LatheGeometry(pts, segs);
}

let _chairContactTex = null;
function getChairContactShadowMat() {
  if (!_chairContactTex) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 128;
    const ctx = cv.getContext("2d");
    const gr = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    gr.addColorStop(0.00, "rgba(0,0,0,0.48)");
    gr.addColorStop(0.55, "rgba(0,0,0,0.22)");
    gr.addColorStop(1.00, "rgba(0,0,0,0.00)");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 128, 128);
    _chairContactTex = new THREE.CanvasTexture(cv);
  }
  return new THREE.MeshBasicMaterial({
    map: _chairContactTex, transparent: true, opacity: 0.85, depthWrite: false, fog: true,
  });
}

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

  const carpetMap    = reg(loadPbrTex(B + "crimson_carpet_albedo.webp",  { repeat: [1, 1], color: true,  aniso }));
  const carpetNormal = reg(loadPbrTex(B + "crimson_carpet_normal.webp",  { repeat: [1, 1], color: false, aniso }));
  const carpetRough  = reg(loadPbrTex(B + "crimson_carpet_rough.webp",   { repeat: [1, 1], color: false, aniso }));
  const carpetAo     = reg(loadPbrTex(B + "crimson_carpet_ao.webp",      { repeat: [1, 1], color: false, aniso }));

  const wallMap      = reg(loadPbrTex(B + "vault_concrete_albedo.webp",  { repeat: [1, 1], color: true,  aniso }));
  const wallNormal   = reg(loadPbrTex(B + "vault_concrete_normal.webp",  { repeat: [1, 1], color: false, aniso }));
  const wallRough    = reg(loadPbrTex(B + "vault_concrete_rough.webp",   { repeat: [1, 1], color: false, aniso }));
  const wallAo       = reg(loadPbrTex(B + "vault_concrete_ao.webp",      { repeat: [1, 1], color: false, aniso }));

  // 실제 샤넬 마틀라쎄 퀄팅 가죽 (좌석: 딥 옥스블러드 버건디 퀄팅 가죽 + 박음질 AO, 트라이플래너 UV 정밀 스케일)
  const seatMap      = reg(loadPbrTex(B + "quilted_oxblood_albedo.webp", { repeat: [0.95, 0.95], color: true,  aniso }));
  const seatNormal   = reg(loadPbrTex(B + "quilted_leather_normal.webp", { repeat: [0.95, 0.95], color: false, aniso }));
  const seatRough    = reg(loadPbrTex(B + "quilted_leather_rough.webp",  { repeat: [0.95, 0.95], color: false, aniso }));
  const seatAo       = reg(loadPbrTex(B + "quilted_leather_ao.webp",     { repeat: [0.95, 0.95], color: false, aniso }));

  const ceilMap      = reg(loadPbrTex(B + "vault_concrete_albedo.webp",  { repeat: [6, 8],   color: true,  aniso }));
  const ceilNormal   = reg(loadPbrTex(B + "vault_concrete_normal.webp",  { repeat: [6, 8],   color: false, aniso }));
  const ceilRough    = reg(loadPbrTex(B + "vault_concrete_rough.webp",   { repeat: [6, 8],   color: false, aniso }));
  const ceilAo       = reg(loadPbrTex(B + "vault_concrete_ao.webp",      { repeat: [6, 8],   color: false, aniso }));

  // 무대도 사진과 동일한 크림슨 레드 플러시 카펫 마감
  const stageMap     = reg(loadPbrTex(B + "crimson_carpet_albedo.webp",  { repeat: [10, 2],  color: true,  aniso }));
  const stageNormal  = reg(loadPbrTex(B + "crimson_carpet_normal.webp",  { repeat: [10, 2],  color: false, aniso }));
  const stageRough   = reg(loadPbrTex(B + "crimson_carpet_rough.webp",   { repeat: [10, 2],  color: false, aniso }));
  const stageAo      = reg(loadPbrTex(B + "crimson_carpet_ao.webp",      { repeat: [10, 2],  color: false, aniso }));

  const curtainMap    = reg(loadPbrTex(B + "crimson_canopy_albedo.webp", { repeat: [2, 2],   color: true,  aniso }));
  const curtainNormal = reg(loadPbrTex(B + "crimson_canopy_normal.webp", { repeat: [2, 2],   color: false, aniso }));
  const curtainRough  = reg(loadPbrTex(B + "crimson_canopy_rough.webp",  { repeat: [2, 2],   color: false, aniso }));
  const curtainAo     = reg(loadPbrTex(B + "crimson_canopy_ao.webp",     { repeat: [2, 2],   color: false, aniso }));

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
  // 자체 완결형 아키텍처 4개관(알리안츠·호그와트·스타크랩·잭래빗)은 기본 극장 PBR 24장을 전혀 쓰지 않으므로 0바이트 스킵!
  if (pal && (pal.allianz || pal.hogwarts || pal.starklab || pal.jackrabbit)) {
    return {
      carpetMap: null, carpetNormal: null, carpetRough: null, carpetAo: null,
      wallMap: null, wallNormal: null, wallRough: null, wallAo: null,
      seatMap: null, seatNormal: null, seatRough: null, seatAo: null,
      curtainMap: null, curtainNormal: null, curtainRough: null, curtainAo: null,
      ceilMap: null, ceilNormal: null, ceilRough: null, ceilAo: null,
      stageMap: null, stageNormal: null, stageRough: null, stageAo: null,
      dispose() {},
    };
  }
  const list = [];
  const reg = (t) => { list.push(t); return t; };
  const C = "/watchroom/textures/cinema/";
  const sp = SEAT_MATERIAL_PROFILES[themeKey] || SEAT_MATERIAL_PROFILES.classic;
  const sBase = sp.base || C;
  const sPre = sp.prefix || "velvet_seat";
  const sNrmPre = sp.normalPrefix || sPre;
  const sRep = sp.repeat || [1.0, 1.0];

  // 1024×1024 포토리얼 PBR 4종 맵 (프루티거 · 노스탤지어 · 드림코어 전용 실사 텍스처 매핑!)
  const L = "/watchroom/textures/lounge/";
  const W = "/watchroom/textures/wonder/";
  const isF = !!(pal && pal.frutiger);
  const isN = !!(pal && pal.nostalgia);
  const isD = !!(pal && pal.dreamcore);
  const isY = !!(pal && pal.y2k);
  const isA = !!(pal && pal.again2016);
  const isW = !!(pal && pal.wallgirl);
  const isH = !!(pal && pal.hk94);
  const isYF = !!(pal && pal.y2kFuture);
  const isSW = !!(pal && pal.starwars);
  const isDI = !!(pal && pal.dragoninn);
  const isMS = !!(pal && pal.mallsoft);
  const isTP = !!(pal && pal.twinpeaks);
  const isPC = !!(pal && pal.poolcore);
  const isKD = !!(pal && pal.kdept89);
  const isKM = !!(pal && pal.kmart90);

  const CH = "/watchroom/textures/chanel/";
  const carpetMap    = reg(loadPbrTex(isF ? (W + "fa_floor_albedo.webp") : isKM ? (W + "km90_floor_albedo.webp") : isKD ? (W + "kd89_floor_albedo.webp") : isPC ? (W + "pc_submerged_albedo.webp") : isTP ? (W + "tp_chevron_albedo.webp") : isMS ? (W + "ms_tile_albedo.webp") : isSW ? (W + "sw_floor_albedo.webp") : isDI ? (W + "di_floor_albedo.webp") : isYF ? (W + "y2kf_floor_albedo.webp") : isH ? (W + "hk_floor_albedo.webp") : isW ? (W + "wg_tile_floor_albedo.webp") : isA ? (W + "a16_pavement_albedo.webp") : isY ? (W + "y2k_carpet_albedo.webp") : isN ? (W + "nc_checker_albedo.webp") : isD ? (W + "dc_meadow_grass.webp") : (C + "cinema_carpet_albedo.webp"), { repeat: [1, 1], color: true,  aniso }));
  const carpetNormal = reg(loadPbrTex(isF ? (W + "fa_resin_normal.webp") : isKM ? (W + "km90_floor_normal.webp") : isKD ? (W + "kd89_floor_normal.webp") : isPC ? (W + "pc_tile_normal.webp") : isTP ? (W + "tp_chevron_normal.webp") : isMS ? (W + "ms_tile_normal.webp") : isSW ? (W + "sw_floor_normal.webp") : isDI ? (W + "di_floor_normal.webp") : isYF ? (W + "y2kf_floor_normal.webp") : isH ? (W + "hk_floor_normal.webp") : isW ? (W + "wg_tile_floor_normal.webp") : isA ? (W + "a16_pavement_normal.webp") : isN ? (W + "nc_checker_normal.webp") : isD ? (W + "dc_meadow_grass_nrm.webp") : (C + "cinema_carpet_normal.webp"), { repeat: [1, 1], color: false, aniso }));
  const carpetRough  = isD ? null : reg(loadPbrTex(isF ? (W + "fa_resin_rough.webp") : isKM ? (W + "km90_floor_rough.webp") : isKD ? (W + "kd89_floor_rough.webp") : isPC ? (W + "pc_tile_rough.webp") : isTP ? (W + "tp_chevron_rough.webp") : isMS ? (W + "ms_tile_rough.webp") : isSW ? (W + "sw_floor_rough.webp") : isDI ? (W + "di_floor_rough.webp") : isYF ? (W + "y2kf_floor_rough.webp") : isH ? (W + "hk_floor_rough.webp") : isW ? (W + "wg_tile_floor_rough.webp") : isA ? (W + "a16_pavement_rough.webp") : isN ? (W + "nc_checker_rough.webp") : (C + "cinema_carpet_rough.webp"), { repeat: [1, 1], color: false, aniso }));
  const carpetAo     = isF ? reg(loadPbrTex(W + "fa_floor_ao.webp", { repeat: [1, 1], color: false, aniso })) : isKD ? reg(loadPbrTex(W + "kd89_floor_ao.webp", { repeat: [1, 1], color: false, aniso })) : isPC ? reg(loadPbrTex(W + "pc_tile_ao.webp", { repeat: [1, 1], color: false, aniso })) : isTP ? reg(loadPbrTex(W + "tp_chevron_ao.webp", { repeat: [1, 1], color: false, aniso })) : isMS ? reg(loadPbrTex(W + "ms_tile_ao.webp", { repeat: [1, 1], color: false, aniso })) : isH ? reg(loadPbrTex(W + "hk_floor_ao.webp", { repeat: [1, 1], color: false, aniso })) : isW ? reg(loadPbrTex(W + "wg_tile_floor_ao.webp", { repeat: [1, 1], color: false, aniso })) : isA ? reg(loadPbrTex(W + "a16_pavement_ao.webp", { repeat: [1, 1], color: false, aniso })) : ((isD || isN || isYF || isSW || isDI) ? null : reg(loadPbrTex(C + "cinema_carpet_ao.webp", { repeat: [1, 1], color: false, aniso })));

  const wallMap      = reg(loadPbrTex(isY ? (W + "y2k_room_wall_albedo.webp") : isKM ? (W + "km90_cinderblock_albedo.webp") : isKD ? (W + "kd89_travertine_albedo.webp") : isPC ? (W + "pc_tile_albedo.webp") : isTP ? (W + "tp_velvet_albedo.webp") : isMS ? (W + "ms_plaster_albedo.webp") : isDI ? (W + "di_wall_albedo.webp") : isYF ? (W + "y2kf_panel_albedo.webp") : isH ? (W + "hk_plaster_albedo.webp") : isW ? (W + "wg_base_acrylic.webp") : isA ? (W + "a16_ashlar_albedo.webp") : isF ? (W + "fa_wall_albedo.webp") : isD ? (W + "dc_plaster_albedo.webp") : (C + "plaster_wall_albedo.webp"),  { repeat: [1, 1], color: true,  aniso }));
  const wallNormal   = reg(loadPbrTex(isF ? (W + "fa_wall_normal.webp") : isKM ? (W + "km90_cinderblock_normal.webp") : isKD ? (W + "kd89_travertine_normal.webp") : isPC ? (W + "pc_tile_normal.webp") : isTP ? (W + "tp_velvet_normal.webp") : isMS ? (W + "ms_plaster_normal.webp") : isDI ? (W + "di_dado_normal.webp") : isYF ? (W + "y2kf_panel_normal.webp") : isH ? (W + "hk_plaster_normal.webp") : isW ? (W + "fa_resin_normal.webp") : isA ? (W + "a16_ashlar_normal.webp") : isY ? (W + "y2k_room_wall_normal.webp") : isN ? (W + "nc_drywall_normal.webp") : isD ? (W + "dc_plaster_normal.webp") : (C + "plaster_wall_normal.webp"), { repeat: [1, 1], color: false, aniso }));
  const wallRough    = isD ? null : reg(loadPbrTex(isF ? (W + "fa_wall_rough.webp") : isKM ? (W + "km90_cinderblock_rough.webp") : isKD ? (W + "kd89_travertine_rough.webp") : isPC ? (W + "pc_tile_rough.webp") : isTP ? (W + "tp_velvet_rough.webp") : isMS ? (W + "ms_plaster_rough.webp") : isDI ? (W + "di_wall_rough.webp") : isYF ? (W + "y2kf_panel_rough.webp") : isH ? (W + "hk_plaster_rough.webp") : isW ? (W + "fa_resin_rough.webp") : isA ? (W + "a16_ashlar_rough.webp") : isY ? (W + "y2k_room_wall_rough.webp") : (C + "plaster_wall_rough.webp"), { repeat: [1, 1], color: false, aniso }));
  const wallAo       = isF ? reg(loadPbrTex(W + "fa_wall_ao.webp", { repeat: [1, 1], color: false, aniso })) : isH ? reg(loadPbrTex(W + "hk_plaster_ao.webp", { repeat: [1, 1], color: false, aniso })) : isA ? reg(loadPbrTex(W + "a16_ashlar_ao.webp", { repeat: [1, 1], color: false, aniso })) : isY ? reg(loadPbrTex(W + "y2k_room_wall_ao.webp", { repeat: [1, 1], color: false, aniso })) : ((isD || isN || isW || isYF || isSW || isDI) ? null : reg(loadPbrTex(C + "plaster_wall_ao.webp", { repeat: [1, 1], color: false, aniso })));

  // 커스텀 좌석 전용관(몰소프트·트윈픽스·풀코어·백화점·마트)은 숨겨지는 기본 벨벳 좌석 텍스처 4장 스킵!
  const skipStdSeats = isMS || isTP || isPC || isKD || isKM || isSW || isD || isF || isN || isY || isYF || isA || isW;
  const seatMap      = skipStdSeats ? null : reg(loadPbrTex(sBase + sPre + "_albedo.webp",    { repeat: sRep, color: true,  aniso }));
  const seatNormal   = skipStdSeats ? null : reg(loadPbrTex(sBase + sNrmPre + "_normal.webp", { repeat: sRep, color: false, aniso }));
  const seatRough    = skipStdSeats ? null : reg(loadPbrTex(sBase + sNrmPre + "_rough.webp",  { repeat: sRep, color: false, aniso }));
  const seatAo       = (skipStdSeats || sBase.includes("/wonder/")) ? null : reg(loadPbrTex(sBase + sNrmPre + "_ao.webp", { repeat: sRep, color: false, aniso }));

  // 오픈에어 관(프루티거·드림코어·AGAIN2016·스타워즈·몰소프트)은 숨겨지는 기본 천장 텍스처 4장 스킵!
  const skipStdCeil  = isF || isD || isA || isSW || isMS;
  const ceilMap      = skipStdCeil ? null : reg(loadPbrTex(C + "ceiling_grid_albedo.webp",  { repeat: [9, 13],  color: true,  aniso }));
  const ceilNormal   = skipStdCeil ? null : reg(loadPbrTex(C + "ceiling_grid_normal.webp",  { repeat: [9, 13],  color: false, aniso }));
  const ceilRough    = skipStdCeil ? null : reg(loadPbrTex(C + "ceiling_grid_rough.webp",   { repeat: [9, 13],  color: false, aniso }));
  const ceilAo       = skipStdCeil ? null : reg(loadPbrTex(C + "ceiling_grid_ao.webp",      { repeat: [9, 13],  color: false, aniso }));

  const isWonderTex = isF || isN || isD || isY || isA || isW || isH || isYF || isSW || isDI || isMS || isTP || isPC || isKD || isKM;
  // 원더 테마 15개관은 일반 무대/커튼을 숨기므로 불필요한 8장 PBR 텍스처 다운로드·GPU 업로드를 생략!
  const stageMap     = isWonderTex ? carpetMap    : reg(loadPbrTex(C + "dark_wood_albedo.webp", { repeat: [10, 2], color: true,  aniso }));
  const stageNormal  = isWonderTex ? carpetNormal : reg(loadPbrTex(C + "dark_wood_normal.webp", { repeat: [10, 2], color: false, aniso }));
  const stageRough   = isWonderTex ? carpetRough  : reg(loadPbrTex(C + "dark_wood_rough.webp",  { repeat: [10, 2], color: false, aniso }));
  const stageAo      = isWonderTex ? carpetAo     : reg(loadPbrTex(C + "dark_wood_ao.webp",     { repeat: [10, 2], color: false, aniso }));

  const curtainMap    = isWonderTex ? null : reg(loadPbrTex(C + "velvet_seat_albedo.webp",  { repeat: [4, 4],   color: true,  aniso }));
  const curtainNormal = isWonderTex ? null : reg(loadPbrTex(C + "velvet_seat_normal.webp",  { repeat: [4, 4],   color: false, aniso }));
  const curtainRough  = isWonderTex ? null : reg(loadPbrTex(C + "velvet_seat_rough.webp",   { repeat: [4, 4],   color: false, aniso }));
  const curtainAo     = isWonderTex ? null : reg(loadPbrTex(C + "velvet_seat_ao.webp",      { repeat: [4, 4],   color: false, aniso }));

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

/* ──────────────────────────── 포토리얼 3D 조형 휴먼 & 제로-클리핑 AI 관객 엔진 (v354) ──────────────────────────── */
const HUMAN_SKINS = ["#f3d1b7", "#eac19f", "#ddb18d", "#c7926a", "#9f6c48", "#754b2f"];
const HUMAN_HAIRS = ["#161415", "#241b16", "#3d291c", "#5b3d28", "#865c39", "#bc9662", "#5d6068"];
const HUMAN_PANTS = ["#1d212a", "#2b3546", "#4b4338", "#655c50", "#cfd0cc", "#22242a", "#32455f"];
const HUMAN_SHOES = ["#18181c", "#2d221b", "#8a5f3c", "#2e333c", "#d8d6d0"];

const HUMAN_OUTFITS = [
  { kind: "stripe",   c1: "#d5d6d9", c2: "#585c64", collar: "#efeee9", style: "knit" },
  { kind: "stripe",   c1: "#7f848d", c2: "#4b4166", collar: "#e4e7ee", style: "vneck" },
  { kind: "solid",    c1: "#eceae3", c2: "#dbd8ce", collar: "#eceae3", style: "blouse" },
  { kind: "cardigan", c1: "#b82428", c2: "#951b1e", collar: "#e49ea5", style: "cardigan" },
  { kind: "oxford",   c1: "#8aa3ca", c2: "#708ab3", collar: "#99b1d6", style: "shirt" },
  { kind: "oxford",   c1: "#246c8c", c2: "#1b5570", collar: "#2f7da0", style: "shirt" },
  { kind: "solid",    c1: "#212329", c2: "#2f323b", collar: "#2c2f37", style: "knit" },
  { kind: "oxford",   c1: "#eaecef", c2: "#d6dae2", collar: "#f3f4f6", style: "shirt" },
  { kind: "pattern",  c1: "#b3c7d3", c2: "#546978", collar: "#c3d5e0", style: "blouse" },
  { kind: "plaid",    c1: "#2d3b60", c2: "#792d49", collar: "#d5d3d7", style: "shirt" },
  { kind: "solid",    c1: "#3a493d", c2: "#2b372e", collar: "#e5e3dc", style: "knit" },
  { kind: "solid",    c1: "#5c4839", c2: "#47372b", collar: "#ded8cd", style: "vneck" },
];

let _HUMAN_GEO = null;
const _HUMAN_MAT_POOL  = new Map();
const _FACE_MAT_POOL   = new Map();
const _EYE_MAT_POOL    = new Map();
const _FABRIC_MAT_POOL = new Map();
const _HAIR_MAT_POOL   = new Map();

function _humanMat(hex, rough = 0.78, metal = 0.02) {
  const key = `${hex}|${rough}|${metal}`;
  let m = _HUMAN_MAT_POOL.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: hex, roughness: rough, metalness: metal, envMapIntensity: 0.34,
    });
    _HUMAN_MAT_POOL.set(key, m);
  }
  return m;
}

/** 높이 맵(Canvas) → 탄젠트 공간 RGB NormalMap CanvasTexture 변환기 */
function _heightCanvasToNormalTex(srcCanvas, strength = 2.0, repeat = false) {
  const W = srcCanvas.width, H = srcCanvas.height;
  const sCtx = srcCanvas.getContext("2d");
  const src = sCtx.getImageData(0, 0, W, H).data;
  const outCv = document.createElement("canvas");
  outCv.width = W; outCv.height = H;
  const oCtx = outCv.getContext("2d");
  const dst = oCtx.createImageData(W, H);
  const dd = dst.data;

  const hAt = (x, y) => {
    const cx = repeat ? ((x + W) % W) : Math.max(0, Math.min(W - 1, x));
    const cy = repeat ? ((y + H) % H) : Math.max(0, Math.min(H - 1, y));
    return src[(cy * W + cx) * 4] / 255.0;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (hAt(x + 1, y) - hAt(x - 1, y)) * strength;
      const dy = (hAt(x, y + 1) - hAt(x, y - 1)) * strength;
      let nx = -dx, ny = -dy, nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const idx = (y * W + x) * 4;
      dd[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      dd[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dd[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dd[idx + 3] = 255;
    }
  }
  oCtx.putImageData(dst, 0, 0);
  const tex = new THREE.CanvasTexture(outCv);
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** 64×48 고밀도 해부학 3D 조형 두상 (코·콧날·안와·광대·볼·인중·입술·턱선·두개골 실제 3D 스컬프팅!) */
function _buildPhotorealHeadGeo(isFem) {
  const geo = new THREE.SphereGeometry(0.116, 56, 42);
  const pos = geo.attributes.position;
  const g2 = (a, b, sa, sb) => Math.exp(-0.5 * ((a / sa) * (a / sa) + (b / sb) * (b / sb)));

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = Math.hypot(x, y, z) || 1e-6;
    // SphereGeometry에서 u=0.5 정면은 +X 방향! (배치 시 skull.rotation.y = +PI/2 로 -Z 정면 정렬)
    const pitch = Math.asin(clamp(y / r, -1, 1));        // -pi/2(턱 아래) .. +pi/2(정수리)
    const yaw   = Math.atan2(z, x);                      // 0 = 코 정중앙, ± = 좌/우 볼
    const ay    = Math.abs(yaw);

    // 1) 전체 두개골·안면 해부학 비례
    let sx = 0.99, sy = isFem ? 1.11 : 1.14, sz = isFem ? 0.85 : 0.89;
    let nx = x * sx, ny = y * sy, nz = z * sz;

    // 뒤통수 볼륨 & 턱선 자연스러운 V/U 테이퍼
    if (x < 0 && y > -0.02) nx *= 1.05;
    if (y < 0) {
      const t = clamp(-y / 0.116, 0, 1);
      const taper = 1.0 - t * (isFem ? 0.30 : 0.22);
      nz *= taper;
      if (x > 0) nx *= (1.0 - t * 0.05);
      else nx *= (1.0 - t * 0.24);
    }

    // 2) 전면 안면 해부학 3D 스컬프팅 (코·안와·눈썹뼈·광대·입술·턱)
    if (ay < 1.38 && pitch > -1.25 && pitch < 1.15) {
      let disp = 0;
      // 이마 & 눈썹뼈(Brow ridge)
      disp += (isFem ? 0.0038 : 0.0068) * g2(yaw, pitch - 0.23, 0.36, 0.085);
      // 안와(눈구멍) 깊은 함몰 — 3D 안구가 자연스럽게 안착!
      disp -= 0.0115 * g2(ay - 0.31, pitch - 0.05, 0.145, 0.105);
      // 윗눈꺼풀 / 아랫눈꺼풀 입체 주름
      disp += 0.0035 * g2(ay - 0.31, pitch - 0.125, 0.12, 0.032);
      disp += 0.0024 * g2(ay - 0.31, pitch + 0.025, 0.115, 0.030);
      // 콧등(Nasal bridge) + 코끝(Tip) + 콧볼(Alae) + 콧구멍 오목
      disp += 0.0145 * g2(yaw, pitch + 0.04, 0.075, 0.13);
      disp += 0.0210 * g2(yaw, pitch + 0.175, 0.085, 0.070);
      disp += 0.0095 * g2(ay - 0.105, pitch + 0.205, 0.060, 0.052);
      disp -= 0.0040 * g2(ay - 0.070, pitch + 0.245, 0.045, 0.028);
      // 광대뼈(Cheekbones) & 볼 윤곽
      disp += (isFem ? 0.0085 : 0.0072) * g2(ay - 0.49, pitch + 0.11, 0.20, 0.14);
      disp -= 0.0035 * g2(ay - 0.56, pitch + 0.38, 0.17, 0.15); // 턱 아래 볼 패임
      // 인중(Philtrum) & 상·하 입술(3D 볼륨) & 입술선
      disp -= 0.0028 * g2(yaw, pitch + 0.315, 0.050, 0.042);
      disp += 0.0095 * g2(yaw, pitch + 0.395, 0.155, 0.042);
      disp -= 0.0048 * g2(yaw, pitch + 0.448, 0.165, 0.018);
      disp += 0.0105 * g2(yaw, pitch + 0.500, 0.145, 0.046);
      // 턱 주름 & 턱끝(Chin prominence)
      disp -= 0.0042 * g2(yaw, pitch + 0.605, 0.16, 0.045);
      disp += (isFem ? 0.0075 : 0.0105) * g2(yaw, pitch + 0.725, 0.17, 0.095);
      // 사각 턱각(Jaw angle)
      disp += (isFem ? 0.002 : 0.0055) * g2(ay - 0.92, pitch + 0.48, 0.22, 0.14);

      // 전면 법선 방향으로 부드럽게 돌출/함몰 적용
      nx += (x / r) * disp;
      ny += (y / r) * disp * 0.45;
      nz += (z / r) * disp * 0.72;
    }

    pos.setXYZ(i, nx, ny, nz);
  }
  geo.computeVertexNormals();
  return geo;
}

/** 1024×1024 포토리얼 PBR 피부 Albedo + Normal + Roughness 텍스처 세트 (모공·주근깨·홍조·눈썹결·속눈썹·입술결) */
function _getPhotorealFaceMat(skinHex, hairHex, isFem, hasBeard, seedIdx) {
  const key = `${skinHex}|${hairHex}|${isFem ? 1 : 0}|${hasBeard ? 1 : 0}|${seedIdx % 4}`;
  let m = _FACE_MAT_POOL.get(key);
  if (m) return m;

  const S = 1024;
  const cAlb = document.createElement("canvas"); cAlb.width = S; cAlb.height = S;
  const cHgt = document.createElement("canvas"); cHgt.width = S; cHgt.height = S;
  const cRgh = document.createElement("canvas"); cRgh.width = S; cRgh.height = S;
  const g  = cAlb.getContext("2d");
  const hg = cHgt.getContext("2d");
  const rg = cRgh.getContext("2d");

  // 1) 베이스 채우기
  g.fillStyle = skinHex; g.fillRect(0, 0, S, S);
  hg.fillStyle = "#808080"; hg.fillRect(0, 0, S, S);
  rg.fillStyle = "#a6a6a6"; rg.fillRect(0, 0, S, S); // 기본 피부 거칠기 ~0.65

  let st = (seedIdx * 1103515245 + 12345) & 0x7fffffff;
  const rnd = () => { st = (st * 1664525 + 1013904223) & 0x7fffffff; return st / 0x7fffffff; };

  // Spherial UV → Canvas 좌표 매핑 (u = 0.5 - yaw/(2π), v_canvas = 0.5 - pitch/π)
  const uvX = (yaw)   => (0.5 - yaw / (Math.PI * 2)) * S;
  const uvY = (pitch) => (0.5 - pitch / Math.PI) * S;
  const cx = uvX(0);

  // 2) 해부학 피부 색조 구역 (이마 황빛 · 볼/코끝 혈색 · 턱선/안와 차가운 그림자 — 실제 인체 피부의 3색존!)
  const fZone = g.createRadialGradient(cx, uvY(0.42), 10, cx, uvY(0.38), 115);
  fZone.addColorStop(0, "rgba(255,244,225,0.14)");
  fZone.addColorStop(1, "rgba(255,244,225,0)");
  g.fillStyle = fZone; g.fillRect(cx - 140, uvY(0.75), 280, 220);

  // T-존(이마·코·턱) 약한 피지 광택 (Roughness 낮춤 -> 실사 스페큘러!)
  const tRgh = rg.createRadialGradient(cx, uvY(0.05), 14, cx, uvY(0.05), 110);
  tRgh.addColorStop(0, "rgba(105,105,105,0.85)");
  tRgh.addColorStop(1, "rgba(166,166,166,0)");
  rg.fillStyle = tRgh; rg.fillRect(cx - 120, uvY(0.55), 240, 280);

  // 양 볼 & 콧등 자연 혈색 (Subsurface Warmth) + 옅은 주근깨
  for (const side of [-1, 1]) {
    const chx = uvX(side * 0.45), chy = uvY(-0.14);
    const ch = g.createRadialGradient(chx, chy, 6, chx, chy, 68);
    ch.addColorStop(0, isFem ? "rgba(216,105,94,0.26)" : "rgba(198,108,92,0.16)");
    ch.addColorStop(1, "rgba(216,105,94,0)");
    g.fillStyle = ch; g.beginPath(); g.arc(chx, chy, 68, 0, Math.PI * 2); g.fill();
  }
  const nTip = g.createRadialGradient(cx, uvY(-0.18), 3, cx, uvY(-0.18), 30);
  nTip.addColorStop(0, "rgba(215,110,96,0.20)");
  nTip.addColorStop(1, "rgba(215,110,96,0)");
  g.fillStyle = nTip; g.beginPath(); g.arc(cx, uvY(-0.18), 30, 0, Math.PI * 2); g.fill();

  // 피부 미세 모공 & 자연스러운 얼룩 (Albedo + Heightfield 동시 기록 -> 실제 NormalMap으로 변환!)
  for (let i = 0; i < 14000; i++) {
    const px = cx + (rnd() - 0.5) * 460;
    const py = uvY(0.65) + rnd() * (uvY(-0.85) - uvY(0.65));
    const dark = rnd() > 0.45;
    g.fillStyle = dark ? "rgba(92,50,34,0.05)" : "rgba(255,245,235,0.04)";
    g.fillRect(px, py, 2, 2);
    hg.fillStyle = dark ? "rgba(102,102,102,0.45)" : "rgba(148,148,148,0.40)";
    hg.fillRect(px, py, 2, 2);
  }
  // 옅은 자연 주근깨 (일부 개체)
  if ((seedIdx % 3) === 0) {
    for (let i = 0; i < 110; i++) {
      const fx = cx + (rnd() - 0.5) * 155;
      const fy = uvY(-0.08) + (rnd() - 0.5) * 58;
      g.fillStyle = `rgba(128,74,48,${0.08 + rnd() * 0.14})`;
      g.beginPath(); g.arc(fx, fy, 1.0 + rnd() * 1.4, 0, Math.PI * 2); g.fill();
    }
  }

  // 3) 눈와 AO 그림자 + 쌍꺼풀 주름 + 정교한 속눈썹·눈썹 한 올씩 묘사
  for (const side of [-1, 1]) {
    const ex = uvX(side * 0.31), ey = uvY(0.05);
    // 안와 소프트 그림자
    const ao = g.createRadialGradient(ex, ey, 6, ex, ey, 38);
    ao.addColorStop(0, "rgba(62,36,28,0.34)");
    ao.addColorStop(0.65, "rgba(75,44,35,0.14)");
    ao.addColorStop(1, "rgba(75,44,35,0)");
    g.fillStyle = ao; g.beginPath(); g.arc(ex, ey, 38, 0, Math.PI * 2); g.fill();

    // 눈꺼풀 열린 윤곽 (내부 어두운 음영으로 3D 안구와 자연스럽게 연결)
    g.fillStyle = "rgba(38,24,22,0.52)";
    g.beginPath();
    g.ellipse(ex, ey + 1, 16, 7.5, 0, 0, Math.PI * 2);
    g.fill();

    // 윗속눈썹 & 아이라인 + 쌍꺼풀 라인(Heightfield 주름 포함)
    g.strokeStyle = isFem ? "rgba(22,16,16,0.88)" : "rgba(36,24,20,0.72)";
    g.lineWidth = isFem ? 3.2 : 2.1;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(ex - 18, ey + 2);
    g.quadraticCurveTo(ex, ey - 10, ex + 18, ey + 2);
    g.stroke();

    // 쌍꺼풀 크리즈
    g.strokeStyle = "rgba(86,52,38,0.42)";
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(ex - 16, ey - 8);
    g.quadraticCurveTo(ex, ey - 17, ex + 16, ey - 7);
    g.stroke();
    hg.strokeStyle = "#484848"; hg.lineWidth = 2.5;
    hg.beginPath();
    hg.moveTo(ex - 16, ey - 8);
    hg.quadraticCurveTo(ex, ey - 17, ex + 16, ey - 7);
    hg.stroke();

    // 눈썹: 35가닥 미세 털 스트로크 (직선 블록 금지!)
    const bStart = ex - 22 * side, bEnd = ex + 25 * side, bY = uvY(0.19);
    g.lineCap = "round";
    for (let k = 0; k < 38; k++) {
      const t = k / 37;
      const bx = bStart + (bEnd - bStart) * t;
      const arch = Math.sin(t * Math.PI) * (isFem ? 8.5 : 5.5);
      const thick = (1 - Math.abs(t - 0.35) * 0.85) * (isFem ? 4.8 : 7.8);
      const by = bY - arch + (rnd() - 0.5) * thick;
      g.strokeStyle = hairHex;
      g.globalAlpha = 0.42 + rnd() * 0.45;
      g.lineWidth = 1.2 + rnd() * 1.1;
      g.beginPath();
      g.moveTo(bx, by + 2.5);
      g.lineTo(bx + side * 5.5, by - 3.5);
      g.stroke();
      hg.strokeStyle = "#b8b8b8"; hg.lineWidth = 1.5;
      hg.beginPath(); hg.moveTo(bx, by + 2); hg.lineTo(bx + side * 5, by - 3); hg.stroke();
    }
    g.globalAlpha = 1;
  }

  // 4) 콧구멍 그림자 & 팔자주름 미세 음영
  for (const side of [-1, 1]) {
    g.fillStyle = "rgba(55,28,20,0.48)";
    g.beginPath();
    g.ellipse(uvX(side * 0.068), uvY(-0.235), 6.5, 3.6, side * 0.25, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(92,54,40,0.15)";
    g.lineWidth = 3.0;
    g.beginPath();
    g.moveTo(uvX(side * 0.14), uvY(-0.22));
    g.quadraticCurveTo(uvX(side * 0.24), uvY(-0.34), uvX(side * 0.22), uvY(-0.48));
    g.stroke();
  }

  // 5) 포토리얼 입술 (큐피드 보우·그라데이션 혈색·수직 미세 주름·촉촉한 Roughness!)
  const ly = uvY(-0.445);
  const lipGrad = g.createLinearGradient(cx, ly - 16, cx, ly + 22);
  lipGrad.addColorStop(0.0, isFem ? "#c66160" : "#ae6d63");
  lipGrad.addColorStop(0.45, isFem ? "#b04c4e" : "#9c5e56");
  lipGrad.addColorStop(0.55, isFem ? "#d67572" : "#ba786d");
  lipGrad.addColorStop(1.0, isFem ? "#c46866" : "#a86c62");
  g.save();
  g.beginPath();
  g.moveTo(cx - 32, ly + 1);
  g.quadraticCurveTo(cx - 12, ly - 13, cx, ly - 6.5);
  g.quadraticCurveTo(cx + 12, ly - 13, cx + 32, ly + 1);
  g.quadraticCurveTo(cx + 14, ly + 20, cx, ly + 21);
  g.quadraticCurveTo(cx - 14, ly + 20, cx - 32, ly + 1);
  g.closePath();
  g.fillStyle = lipGrad;
  g.fill();
  g.clip();
  // 입술 수직 잔주름 (Albedo + Normal Height)
  for (let x = cx - 28; x <= cx + 28; x += 4.5) {
    g.strokeStyle = "rgba(85,30,28,0.18)"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, ly - 10); g.lineTo(x + (x - cx) * 0.08, ly + 18); g.stroke();
    hg.strokeStyle = "#5a5a5a"; hg.lineWidth = 1.4;
    hg.beginPath(); hg.moveTo(x, ly - 10); hg.lineTo(x, ly + 18); hg.stroke();
  }
  // 입술 경계선 음영
  g.strokeStyle = "rgba(58,20,20,0.68)"; g.lineWidth = 2.0;
  g.beginPath(); g.moveTo(cx - 31, ly + 1); g.quadraticCurveTo(cx, ly + 4, cx + 31, ly + 1); g.stroke();
  g.restore();

  // 입술 촉촉한 거칠기(0.28)
  rg.fillStyle = "#484848";
  rg.beginPath(); rg.ellipse(cx, ly + 3, 30, 14, 0, 0, Math.PI * 2); rg.fill();

  // 6) 남성 턱수염/수염결 (선택)
  if (!isFem && hasBeard) {
    for (let i = 0; i < 2400; i++) {
      const a = (rnd() - 0.5) * 1.4;
      const bx = uvX(a * 0.55);
      const by = uvY(-0.50 - rnd() * 0.42);
      if (Math.abs(bx - cx) < 34 && Math.abs(by - ly) < 16) continue;
      g.fillStyle = hairHex;
      g.globalAlpha = 0.16 + rnd() * 0.24;
      g.fillRect(bx, by, 1.8, 3.0);
      hg.fillStyle = "#b0b0b0";
      hg.fillRect(bx, by, 1.5, 2.5);
    }
    g.globalAlpha = 1;
  }

  const map  = new THREE.CanvasTexture(cAlb); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const norm = _heightCanvasToNormalTex(cHgt, 1.45, false);
  const rgh  = new THREE.CanvasTexture(cRgh);

  m = new THREE.MeshPhysicalMaterial({
    map,
    normalMap: norm,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: rgh,
    roughness: 0.72,
    metalness: 0.0,
    sheen: 0.36,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color("#e89b84"), // 인체 피부 서브서피스(SSS) 웜 림 산란!
    envMapIntensity: 0.36,
  });
  _FACE_MAT_POOL.set(key, m);
  return m;
}

/** 256×256 포토리얼 3D 안구 (홍채 방사형 섬유 + 각막 Clearcoat 1.0 반사광) */
function _getEyeballMat(seedIdx) {
  const palette = [
    ["#2f2017", "#5c3d28"], ["#221a15", "#443227"], ["#2e463b", "#5c8570"],
    ["#2b4358", "#5984a6"], ["#49361d", "#876634"],
  ];
  const idx = Math.abs(seedIdx) % palette.length;
  let m = _EYE_MAT_POOL.get(idx);
  if (m) return m;

  const S = 256;
  const cv = document.createElement("canvas"); cv.width = S; cv.height = S;
  const g = cv.getContext("2d");
  g.fillStyle = "#eceae5"; g.fillRect(0, 0, S, S);
  // 공막(흰자) 가장자리 미세 혈색
  const sc = g.createRadialGradient(128, 128, 22, 128, 128, 120);
  sc.addColorStop(0, "rgba(255,255,255,0)");
  sc.addColorStop(0.75, "rgba(215,175,165,0.16)");
  sc.addColorStop(1, "rgba(180,120,115,0.34)");
  g.fillStyle = sc; g.fillRect(0, 0, S, S);

  // 정면(u=0.5 -> x=128, y=128) 홍채 + 림발 링 + 방사형 섬유 + 동공
  const [cDark, cMid] = palette[idx];
  const ir = g.createRadialGradient(128, 128, 6, 128, 128, 26);
  ir.addColorStop(0, "#141010");
  ir.addColorStop(0.40, cMid);
  ir.addColorStop(0.84, cDark);
  ir.addColorStop(1.0, "#151214");
  g.fillStyle = ir; g.beginPath(); g.arc(128, 128, 26, 0, Math.PI * 2); g.fill();
  for (let a = 0; a < 48; a++) {
    const rad = (a / 48) * Math.PI * 2;
    g.strokeStyle = (a & 1) ? "rgba(255,240,210,0.22)" : "rgba(15,10,8,0.28)";
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(128 + Math.cos(rad) * 10, 128 + Math.sin(rad) * 10);
    g.lineTo(128 + Math.cos(rad) * 24, 128 + Math.sin(rad) * 24);
    g.stroke();
  }
  g.fillStyle = "#08080a"; g.beginPath(); g.arc(128, 128, 11.5, 0, Math.PI * 2); g.fill();

  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  m = new THREE.MeshPhysicalMaterial({
    map: tex,
    roughness: 0.08,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.2,
  });
  _EYE_MAT_POOL.set(idx, m);
  return m;
}

/** 512×512 실사 직물 PBR (Albedo + Tangent NormalMap + Roughness) */
function _getFabricMat(outfit, part = "top", pantsHex = "#242832") {
  const key = part === "top" ? `top|${outfit.kind}|${outfit.c1}|${outfit.c2}` : `bot|${pantsHex}`;
  let m = _FABRIC_MAT_POOL.get(key);
  if (m) return m;

  const S = 512;
  const cAlb = document.createElement("canvas"); cAlb.width = S; cAlb.height = S;
  const cHgt = document.createElement("canvas"); cHgt.width = S; cHgt.height = S;
  const g = cAlb.getContext("2d"), b = cHgt.getContext("2d");
  b.fillStyle = "#808080"; b.fillRect(0, 0, S, S);

  if (part === "top") {
    g.fillStyle = outfit.c1; g.fillRect(0, 0, S, S);
    if (outfit.kind === "stripe") {
      g.fillStyle = outfit.c2;
      for (let y = 0; y < S; y += 52) g.fillRect(0, y, S, 24);
      for (let x = 0; x < S; x += 6) {
        b.fillStyle = (x % 12 === 0) ? "#9e9e9e" : "#646464";
        b.fillRect(x, 0, 3, S);
      }
    } else if (outfit.kind === "plaid") {
      g.fillStyle = outfit.c2;
      for (let y = 0; y < S; y += 84) { g.globalAlpha = 0.62; g.fillRect(0, y, S, 34); }
      for (let x = 0; x < S; x += 84) { g.globalAlpha = 0.56; g.fillRect(x, 0, 34, S); }
      g.globalAlpha = 0.34; g.fillStyle = "#161b26";
      for (let y = 40; y < S; y += 84) g.fillRect(0, y, S, 6);
      for (let x = 40; x < S; x += 84) g.fillRect(x, 0, 6, S);
      g.globalAlpha = 1;
    } else if (outfit.kind === "pattern") {
      g.fillStyle = outfit.c2;
      for (let y = 14; y < S; y += 34) {
        for (let x = 14; x < S; x += 34) {
          g.beginPath(); g.arc(x + ((y / 34) % 2) * 14, y, 5.2, 0, Math.PI * 2); g.fill();
        }
      }
    } else {
      // 미세 옥스포드·울 교차 직조
      for (let x = 0; x < S; x += 4) {
        g.fillStyle = (x & 4) ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.045)";
        g.fillRect(x, 0, 2, S);
        b.fillStyle = (x & 4) ? "#909090" : "#707070";
        b.fillRect(x, 0, 2, S);
      }
      for (let y = 0; y < S; y += 4) {
        g.fillStyle = (y & 4) ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.035)";
        g.fillRect(0, y, S, 2);
      }
    }
  } else {
    // 데님/슬랙스 사선 트윌 직조
    g.fillStyle = pantsHex; g.fillRect(0, 0, S, S);
    g.strokeStyle = "rgba(255,255,255,0.055)"; g.lineWidth = 1.5;
    b.strokeStyle = "#949494"; b.lineWidth = 1.5;
    for (let i = -S; i < S * 2; i += 8) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke();
      b.beginPath(); b.moveTo(i, 0); b.lineTo(i + S, S); b.stroke();
    }
  }

  // 자연스러운 옷 주름 폴드 (Albedo 음영 + NormalMap 높이)
  for (let k = 0; k < 12; k++) {
    const y0 = (k / 12) * S;
    const grdA = g.createLinearGradient(0, y0, S * 0.35, y0 + 44);
    grdA.addColorStop(0.0, "rgba(0,0,0,0)");
    grdA.addColorStop(0.45, "rgba(0,0,0,0.13)");
    grdA.addColorStop(0.72, "rgba(255,255,255,0.07)");
    grdA.addColorStop(1.0, "rgba(0,0,0,0)");
    g.fillStyle = grdA; g.fillRect(0, y0, S, 46);

    const grdB = b.createLinearGradient(0, y0, S * 0.35, y0 + 44);
    grdB.addColorStop(0.0, "rgba(128,128,128,0)");
    grdB.addColorStop(0.45, "rgba(42,42,42,0.58)");
    grdB.addColorStop(0.75, "rgba(218,218,218,0.48)");
    grdB.addColorStop(1.0, "rgba(128,128,128,0)");
    b.fillStyle = grdB; b.fillRect(0, y0, S, 46);
  }

  const map  = new THREE.CanvasTexture(cAlb); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 2;
  const norm = _heightCanvasToNormalTex(cHgt, 1.85, true);

  m = new THREE.MeshStandardMaterial({
    map,
    normalMap: norm,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: part === "top" ? 0.88 : 0.92,
    metalness: 0.01,
    envMapIntensity: 0.25,
  });
  _FABRIC_MAT_POOL.set(key, m);
  return m;
}

/** 512×512 실사 헤어 PBR (미세 스트랜드 NormalMap + 부드러운 광택) */
function _getHairMat(hairHex) {
  let m = _HAIR_MAT_POOL.get(hairHex);
  if (m) return m;
  const S = 512;
  const cA = document.createElement("canvas"); cA.width = S; cA.height = S;
  const cH = document.createElement("canvas"); cH.width = S; cH.height = S;
  const g = cA.getContext("2d"), b = cH.getContext("2d");
  g.fillStyle = hairHex; g.fillRect(0, 0, S, S);
  b.fillStyle = "#808080"; b.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 2) {
    const s1 = Math.sin(x * 0.45) * 0.5 + 0.5;
    const s2 = Math.sin(x * 1.9 + 1.3) * 0.5 + 0.5;
    const v = s1 * 0.6 + s2 * 0.4;
    g.fillStyle = v > 0.52 ? `rgba(255,244,228,${0.06 + (v - 0.5) * 0.14})` : `rgba(0,0,0,${0.08 + (0.5 - v) * 0.22})`;
    g.fillRect(x, 0, 1.5, S);
    const hv = Math.round(70 + v * 120);
    b.fillStyle = `rgb(${hv},${hv},${hv})`;
    b.fillRect(x, 0, 1.5, S);
  }
  const map  = new THREE.CanvasTexture(cA); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const norm = _heightCanvasToNormalTex(cH, 2.2, true);
  m = new THREE.MeshPhysicalMaterial({
    map, normalMap: norm, normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.42, metalness: 0.04, sheen: 0.45, sheenRoughness: 0.45,
    sheenColor: new THREE.Color(hairHex).lerp(new THREE.Color(0xffffff), 0.35),
    envMapIntensity: 0.52,
  });
  _HAIR_MAT_POOL.set(hairHex, m);
  return m;
}

/** 유기적 로프팅 상체(골반→허리→갈비뼈→가슴→경사 어깨→목선) — 통조림 실린더·흰 원반 완전 폐기! */
function _buildLoftedTorsoGeo(isFem) {
  // 각 링: [y, rx(좌우반지름), rzF(앞-Z), rzB(뒤+Z), zCenter]
  const rings = isFem ? [
    [-0.06, 0.165, 0.105, 0.125,  0.005],
    [ 0.02, 0.145, 0.095, 0.105,  0.005],
    [ 0.10, 0.132, 0.092, 0.095,  0.002], // 허리 잘록
    [ 0.18, 0.148, 0.105, 0.102, -0.002],
    [ 0.27, 0.168, 0.132, 0.108, -0.010], // 가슴 볼륨
    [ 0.34, 0.172, 0.122, 0.112, -0.006],
    [ 0.41, 0.186, 0.095, 0.098,  0.000], // 어깨선
    [ 0.455,0.135, 0.078, 0.082,  0.004], // 승모근 경사
    [ 0.485,0.068, 0.064, 0.068,  0.005], // 목깃 개구부
  ] : [
    [-0.06, 0.168, 0.112, 0.122,  0.005],
    [ 0.03, 0.160, 0.108, 0.110,  0.004],
    [ 0.12, 0.158, 0.106, 0.108,  0.002],
    [ 0.22, 0.178, 0.118, 0.114, -0.004],
    [ 0.32, 0.196, 0.126, 0.118, -0.006], // 흉곽·가슴
    [ 0.40, 0.214, 0.106, 0.108,  0.000], // 넓은 어깨
    [ 0.455,0.148, 0.082, 0.088,  0.004], // 승모근 경사
    [ 0.490,0.074, 0.068, 0.072,  0.005], // 목깃 개구부
  ];
  const seg = 28;
  const verts = [], uvs = [], idx = [];
  for (let r = 0; r < rings.length; r++) {
    const [y, rx, rzF, rzB, zc] = rings[r];
    const v = r / (rings.length - 1);
    for (let s = 0; s <= seg; s++) {
      const u = s / seg;
      const th = u * Math.PI * 2;
      const ct = Math.cos(th), st = Math.sin(th);
      const rz = st < 0 ? rzF : rzB;
      // 옷감 자연 주름 미세 변형
      const fold = 1.0 + Math.sin(th * 5 + v * 9) * 0.018 * Math.sin(v * Math.PI);
      const px = ct * rx * fold;
      const pz = zc + st * rz * fold;
      verts.push(px, y, pz);
      uvs.push(u * 2.0, v * 1.4);
    }
  }
  const stride = seg + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < seg; s++) {
      const a = r * stride + s, b = a + 1, c = (r + 1) * stride + s, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** 유기적 로프팅 사지 (근육 곡선 테이퍼: 상완·하완·허벅지·종아리 — 파이프 금지!) */
function _buildLoftedLimbGeo(len, profile) {
  // profile: [[t (0..1), rx, rz], ...]
  const seg = 16;
  const verts = [], uvs = [], idx = [];
  for (let r = 0; r < profile.length; r++) {
    const [t, rx, rz] = profile[r];
    const y = -t * len;
    for (let s = 0; s <= seg; s++) {
      const u = s / seg, th = u * Math.PI * 2;
      verts.push(Math.cos(th) * rx, y, Math.sin(th) * rz);
      uvs.push(u, t * 1.2);
    }
  }
  const stride = seg + 1;
  for (let r = 0; r < profile.length - 1; r++) {
    for (let s = 0; s < seg; s++) {
      const a = r * stride + s, b = a + 1, c = (r + 1) * stride + s, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** 해부학적 손(손바닥 + 살짝 굽은 손가락 실루엣 + 엄지) */
function _buildSculptedHandGeo() {
  const geo = new THREE.SphereGeometry(0.036, 12, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    x *= 0.88;
    y *= 1.55;
    z *= 0.42;
    if (y < 0) { x *= (1 + y * 2.2); z -= y * 0.25; } // 손가락 끝 부드러운 곡률
    pos.setXYZ(i, x, y - 0.032, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** 실사 구두/스니커즈 형태 (둥근 앞코 + 발등 경사 + 뒤꿈치) */
function _buildSculptedShoeGeo() {
  const geo = new THREE.SphereGeometry(0.06, 14, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    x *= 0.78;
    y *= 0.62;
    z *= 1.95;
    if (y < -0.020) y = -0.028; // 평평한 밑창
    if (z < -0.03) y *= 0.72;   // 앞코 낮게
    pos.setXYZ(i, x, y, z - 0.052);
  }
  geo.computeVertexNormals();
  return geo;
}

/** 유기적 멀티-스트랜드 3D 헤어 생성기 (네모 판자 0개 · 앞가슴 뚫는 원통 0개 · 완벽한 뒷머리 + 곡선 앞머리!) */
function _buildOrganicHairGroup(hairStyle, matHair, isFem) {
  const grp = new THREE.Group();

  // 1) 두개골 밀착 돔 (앞쪽 이마 위에서 부드럽게 뒤로 감싸며 얼굴 정면을 절대 침범하지 않음!)
  const crownGeo = new THREE.SphereGeometry(0.123, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const cp = crownGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    let x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
    x *= isFem ? 0.90 : 0.93;
    y *= 1.13;
    z *= 1.03;
    // 앞이마(z < 0) 쪽 가장자리를 부드럽게 위로 끌어올려 자연스러운 헤어라인 형성
    if (z < -0.04 && y < 0.06) y += (-z - 0.04) * 0.42;
    cp.setXYZ(i, x, y, z);
  }
  crownGeo.computeVertexNormals();
  const crown = new THREE.Mesh(crownGeo, matHair);
  crown.position.set(0, 0.014, 0.012);
  crown.rotation.x = -0.26;
  grp.add(crown);

  // 도우미: 부드러운 테이퍼드 머리카락 튜브(CatmullRomCurve3)
  const addLock = (pts, rStart, rEnd) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const tube = new THREE.TubeGeometry(curve, 12, rStart, 7, false);
    const tp = tube.attributes.position;
    const center = new THREE.Vector3();
    for (let i = 0; i < tp.count; i++) {
      const ringIdx = Math.floor(i / 8);
      const t = ringIdx / 12;
      curve.getPointAt(clamp(t, 0, 1), center);
      const sc = 1.0 + (rEnd / rStart - 1.0) * t;
      tp.setXYZ(
        i,
        center.x + (tp.getX(i) - center.x) * sc,
        center.y + (tp.getY(i) - center.y) * sc,
        center.z + (tp.getZ(i) - center.z) * sc,
      );
    }
    tube.computeVertexNormals();
    grp.add(new THREE.Mesh(tube, matHair));
  };

  if (hairStyle === 0) {
    // 남성 깔끔한 숏 크롭 (윗머리 볼륨 + 귀 뒤 자연 테이퍼)
    const topVol = new THREE.Mesh(new THREE.SphereGeometry(0.106, 16, 10), matHair);
    topVol.scale.set(0.86, 0.46, 0.98);
    topVol.position.set(0, 0.108, -0.004);
    grp.add(topVol);
    for (const s of [-1, 1]) {
      addLock([[s * 0.04, 0.115, -0.055], [s * 0.088, 0.095, -0.032], [s * 0.102, 0.035, 0.015]], 0.024, 0.012);
    }
  } else if (hairStyle === 1) {
    // 남성/중성 가르마 사이드 스위프
    addLock([[-0.035, 0.125, -0.02], [0.025, 0.120, -0.072], [0.088, 0.088, -0.055], [0.105, 0.025, 0.010]], 0.032, 0.014);
    addLock([[-0.045, 0.122, -0.03], [-0.088, 0.095, -0.048], [-0.104, 0.030, 0.012]], 0.028, 0.014);
    const backFill = new THREE.Mesh(new THREE.SphereGeometry(0.112, 14, 10), matHair);
    backFill.scale.set(0.88, 0.92, 0.78);
    backFill.position.set(0, 0.015, 0.048);
    grp.add(backFill);
  } else if (hairStyle === 2) {
    // 여성 레이어드 단발(보브): 귀 옆으로 곡선 흐름 + 오직 뒤통수(+Z)로만 감싸 목/가슴 침범 0%!
    for (let k = -4; k <= 4; k++) {
      const ang = (k / 4) * 1.42; // -81° .. +81° -> cos(ang) >= 0.15 -> 100% 뒤쪽/옆쪽!
      const sx = Math.sin(ang), cz = Math.cos(ang);
      addLock([
        [sx * 0.098,  0.075, cz * 0.098 + 0.01],
        [sx * 0.122, -0.025, cz * 0.122 + 0.018],
        [sx * 0.112, -0.140, cz * 0.118 + 0.035],
      ], 0.034, 0.018);
    }
    // 이마 자연스러운 가르마 사이드 뱅 (눈 위에서 양옆으로 부드럽게 넘김)
    for (const s of [-1, 1]) {
      addLock([[s * 0.015, 0.122, -0.062], [s * 0.072, 0.092, -0.085], [s * 0.106, 0.005, -0.035], [s * 0.114, -0.10, 0.025]], 0.026, 0.014);
    }
  } else if (hairStyle === 3) {
    // 여성 긴 생머리: 등 뒤(+Z = +0.06..+0.15)로만 우아하게 내려오며 앞가슴·목 클리핑 완전 0%!
    for (let k = -5; k <= 5; k++) {
      const ang = (k / 5) * 1.45; // STRICTLY BACK HEMISPHERE (+Z)!
      const sx = Math.sin(ang), cz = Math.cos(ang);
      addLock([
        [sx * 0.095,  0.075, cz * 0.096 + 0.012],
        [sx * 0.125, -0.045, cz * 0.122 + 0.028],
        [sx * 0.132, -0.185, cz * 0.125 + 0.055],
        [sx * 0.122, -0.310, cz * 0.118 + 0.078],
      ], 0.035, 0.016);
    }
    // 앞쪽 가르마 커튼 뱅 -> 귀 뒤로 자연스럽게 연결
    for (const s of [-1, 1]) {
      addLock([[s * 0.012, 0.125, -0.058], [s * 0.075, 0.092, -0.082], [s * 0.108, -0.010, -0.028], [s * 0.118, -0.155, 0.042]], 0.027, 0.015);
    }
  } else {
    // 여성 깔끔한 로우 번 / 업스타일
    for (const s of [-1, 1]) {
      addLock([[s * 0.015, 0.122, -0.058], [s * 0.085, 0.088, -0.060], [s * 0.098, 0.025, 0.035], [s * 0.035, 0.035, 0.118]], 0.025, 0.018);
    }
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 10), matHair);
    bun.scale.set(1.08, 0.92, 0.95);
    bun.position.set(0, 0.032, 0.132);
    grp.add(bun);
  }
  return grp;
}

function _getHumanGeo() {
  if (_HUMAN_GEO) return _HUMAN_GEO;
  _HUMAN_GEO = {
    headM:     _buildPhotorealHeadGeo(false),
    headF:     _buildPhotorealHeadGeo(true),
    eyeball:   new THREE.SphereGeometry(0.0145, 14, 10),
    ear:       new THREE.SphereGeometry(0.021, 10, 8),
    neck:      _buildLoftedLimbGeo(0.12, [[0, 0.048, 0.048], [0.5, 0.050, 0.052], [1, 0.058, 0.058]]),
    torsoM:    _buildLoftedTorsoGeo(false),
    torsoF:    _buildLoftedTorsoGeo(true),
    pelvis:    new THREE.SphereGeometry(0.165, 16, 12),
    skirt:     _buildLoftedLimbGeo(0.36, [[0, 0.155, 0.125], [0.45, 0.175, 0.145], [1, 0.192, 0.165]]),
    collar:    new THREE.TorusGeometry(0.068, 0.016, 8, 18),
    shoulder:  new THREE.SphereGeometry(0.066, 12, 10),
    upperArm:  _buildLoftedLimbGeo(0.28, [[0, 0.054, 0.054], [0.35, 0.052, 0.050], [0.8, 0.045, 0.044], [1, 0.042, 0.042]]),
    elbow:     new THREE.SphereGeometry(0.042, 10, 8),
    foreArm:   _buildLoftedLimbGeo(0.25, [[0, 0.043, 0.042], [0.3, 0.044, 0.041], [0.85, 0.032, 0.029], [1, 0.029, 0.026]]),
    hand:      _buildSculptedHandGeo(),
    thigh:     _buildLoftedLimbGeo(0.45, [[0, 0.086, 0.088], [0.35, 0.080, 0.082], [0.8, 0.066, 0.068], [1, 0.060, 0.062]]),
    knee:      new THREE.SphereGeometry(0.059, 10, 8),
    shin:      _buildLoftedLimbGeo(0.50, [[0, 0.058, 0.060], [0.28, 0.062, 0.066], [0.75, 0.044, 0.046], [1, 0.038, 0.040]]),
    shoe:      _buildSculptedShoeGeo(),
    glassRim:  new THREE.TorusGeometry(0.022, 0.0030, 6, 14),
    glassBrg:  new THREE.BoxGeometry(0.018, 0.0035, 0.0035),
    popTub:    new THREE.CylinderGeometry(0.082, 0.056, 0.17, 14),
    popTop:    new THREE.DodecahedronGeometry(0.074, 1),
    cupBody:   new THREE.CylinderGeometry(0.040, 0.030, 0.135, 14),
    cupLid:    new THREE.CylinderGeometry(0.043, 0.043, 0.012, 14),
    cupStraw:  new THREE.CylinderGeometry(0.0034, 0.0034, 0.075, 6),
  };
  return _HUMAN_GEO;
}

function buildRealisticHuman(seed, opts = {}) {
  const G = _getHumanGeo();
  const h = (typeof seed === "number") ? (Math.abs(seed) | 0) : hash(String(seed));
  const skinHex  = HUMAN_SKINS[h % HUMAN_SKINS.length];
  const hairHex  = HUMAN_HAIRS[(h >> 3) % HUMAN_HAIRS.length];
  const outfit   = opts.shirtHex
    ? { kind: "oxford", c1: opts.shirtHex, c2: opts.shirtHex, collar: "#eceae4", style: "shirt" }
    : HUMAN_OUTFITS[(h >> 6) % HUMAN_OUTFITS.length];
  const pantsHex = HUMAN_PANTS[(h >> 10) % HUMAN_PANTS.length];
  const shoeHex  = HUMAN_SHOES[(h >> 13) % HUMAN_SHOES.length];

  const isFem     = ((h >> 2) & 1) === 1;
  const hasBeard  = !isFem && (((h >> 5) % 3) === 0);
  const heightSc  = 0.94 + ((h >> 4) % 11) * 0.009;
  const hairStyle = isFem ? (2 + ((h >> 7) % 3)) : ((h >> 7) % 2);
  const hasGlass  = ((h >> 11) % 5) === 0;
  const wearSkirt = isFem && (((h >> 14) % 2) === 0);
  const poseKind  = opts.allowProps ? ((h >> 15) % 5) : 0; // 0=팔짱, 1=무릎위 손, 2=다리꼬기, 3=팝콘, 4=음료

  const matSkin   = _humanMat(skinHex, 0.64, 0.01);
  const matFace   = _getPhotorealFaceMat(skinHex, hairHex, isFem, hasBeard, h);
  const matEye    = _getEyeballMat(h);
  const matHair   = _getHairMat(hairHex);
  const matTop    = _getFabricMat(outfit, "top");
  const matCollar = _humanMat(outfit.collar, 0.80, 0.01);
  const matPants  = _getFabricMat(outfit, "bot", pantsHex);
  const matLeg    = wearSkirt ? (((h >> 17) & 1) ? _humanMat("#251d1e", 0.72, 0.02) : matSkin) : matPants;
  const matShoe   = _humanMat(shoeHex, 0.36, 0.08);

  const body = new THREE.Group();
  body.scale.set(heightSc, heightSc, heightSc);

  // ── 골반 (부드러운 구형 힙 — 흰 원반 없음!) ──
  const pelvis = new THREE.Mesh(G.pelvis, matPants);
  pelvis.position.set(0, 0.88, 0.005);
  pelvis.scale.set(isFem ? 1.04 : 1.00, 0.62, 0.78);
  body.add(pelvis);

  if (wearSkirt) {
    const sk = new THREE.Mesh(G.skirt, matPants);
    sk.position.set(0, 0.92, -0.02);
    sk.rotation.x = Math.PI * 0.14;
    body.add(sk);
  }

  // ── 유기적 로프팅 상체 ──
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.91, 0);
  body.add(upperBody);

  const torso = new THREE.Mesh(isFem ? G.torsoF : G.torsoM, matTop);
  upperBody.add(torso);

  const collar = new THREE.Mesh(G.collar, matCollar);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.478, 0.005);
  upperBody.add(collar);

  // ── 목 & 포토리얼 3D 조형 두상 + 3D 안구 + 유기적 멀티-스트랜드 헤어 ──
  const neck = new THREE.Mesh(G.neck, matSkin);
  neck.position.set(0, 0.595, 0.004);
  upperBody.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.675, -0.004);
  upperBody.add(head);

  const skull = new THREE.Mesh(isFem ? G.headF : G.headM, matFace);
  skull.rotation.y = Math.PI / 2; // u=0.5 정면 얼굴이 -Z(스크린 방향)를 정확히 향함!
  head.add(skull);

  // 안와 안에 깊이감 있게 안착한 광택 3D 안구 2개 (스크린 반사 하이라이트 포착!)
  for (const s of [-1, 1]) {
    const eb = new THREE.Mesh(G.eyeball, matEye);
    eb.rotation.y = Math.PI / 2;
    eb.position.set(s * 0.0315, 0.007, -0.0955);
    head.add(eb);

    const ear = new THREE.Mesh(G.ear, matSkin);
    ear.position.set(s * 0.100, -0.006, 0.010);
    ear.scale.set(0.42, 1.18, 0.82);
    head.add(ear);
  }

  head.add(_buildOrganicHairGroup(hairStyle, matHair, isFem));

  if (hasGlass) {
    const matGlass = _humanMat("#22252d", 0.22, 0.80);
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(G.glassRim, matGlass);
      rim.position.set(s * 0.034, 0.008, -0.118);
      head.add(rim);
    }
    const brg = new THREE.Mesh(G.glassBrg, matGlass);
    brg.position.set(0, 0.010, -0.118);
    head.add(brg);
  }

  // ── 유기적 관절 팔 (어깨 → 상완 → 팔꿈치 → 하완 → 조형 손) ──
  const arms = [];
  const shX = isFem ? 0.192 : 0.218;
  const shortSleeve = isFem && outfit.style === "blouse";
  for (const s of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(s * shX, 0.405, 0.0);
    sh.add(new THREE.Mesh(G.shoulder, shortSleeve ? matSkin : matTop));
    sh.add(new THREE.Mesh(G.upperArm, shortSleeve ? matSkin : matTop));

    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    elbow.add(new THREE.Mesh(G.elbow, shortSleeve ? matSkin : matTop));
    elbow.add(new THREE.Mesh(G.foreArm, shortSleeve ? matSkin : matTop));

    const hand = new THREE.Mesh(G.hand, matSkin);
    hand.position.y = -0.255;
    elbow.add(hand);

    sh.add(elbow);
    upperBody.add(sh);
    arms.push({ shoulder: sh, elbow, hand });
  }

  // ── 유기적 관절 다리 (고관절 → 허벅지 → 무릎 → 종아리 → 조형 신발) ──
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(s * 0.102, 0.86, -0.01);
    hip.add(new THREE.Mesh(G.thigh, wearSkirt ? matLeg : matPants));

    const shin = new THREE.Group();
    shin.position.y = -0.45;
    shin.add(new THREE.Mesh(G.knee, matLeg));
    shin.add(new THREE.Mesh(G.shin, matLeg));

    const shoe = new THREE.Mesh(G.shoe, matShoe);
    shoe.position.set(0, -0.50, 0.0);
    shin.add(shoe);

    hip.add(shin);
    body.add(hip);
    legs.push({ thigh: hip, shin });
  }

  // ── 소품: 무릎 위 팝콘 통 / 똑바로 선 음료 컵 (빨대 무조건 위쪽 +Y!) ──
  let propType = "none";
  let drinkCup = null;
  if (poseKind === 3) {
    propType = "popcorn";
    const tub = new THREE.Mesh(G.popTub, _humanMat("#b6322d", 0.72, 0.02));
    tub.position.set(0.0, 0.09, -0.28);
    const top = new THREE.Mesh(G.popTop, _humanMat("#ebd690", 0.90, 0.0));
    top.position.set(0, 0.092, 0);
    top.scale.set(1.02, 0.60, 1.02);
    tub.add(top);
    upperBody.add(tub);
  } else if (poseKind === 4) {
    propType = "drink";
    const cupGrp = new THREE.Group();
    const cup = new THREE.Mesh(G.cupBody, _humanMat("#214a70", 0.42, 0.06));
    const lid = new THREE.Mesh(G.cupLid, _humanMat("#ecece8", 0.35, 0.02));
    lid.position.y = 0.072;
    const straw = new THREE.Mesh(G.cupStraw, _humanMat("#f2f2f2", 0.30, 0.0));
    straw.position.y = 0.105;
    cupGrp.add(cup, lid, straw);
    cupGrp.position.set(0, -0.255, -0.025);
    // 팔이 앞으로 뻗었을 때 컵이 항상 세계 수직(+Y)으로 똑바로 서도록 역회전 적용!
    cupGrp.rotation.x = -1.58;
    arms[1].elbow.add(cupGrp);
    drinkCup = cupGrp;
  }

  return { body, upperBody, head, arms, legs, propType, poseKind, drinkCup, heightSc };
}

class Avatar {
  constructor(theater, info) {
    this.th = theater;
    this.uid = info.uid;
    this.name = info.name || "";
    const h = hash(info.uid);
    const shirt = AVATAR_COLORS[(info.color ?? h) % AVATAR_COLORS.length];

    this.root = new THREE.Group();
    const rig = buildRealisticHuman(h, { shirtHex: shirt, allowProps: false });
    this.body = rig.body;
    this.upperBody = rig.upperBody;
    this.head = rig.head;
    this.arms = rig.arms;
    this.legs = rig.legs;
    this.heightSc = rig.heightSc;
    this.root.add(this.body);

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
    this.breathPhase = Math.random() * 6.28;
    this.sitBlend = 0;
    this.jy = 0;
    this.vy = 0;
    if (info.seat >= 0 && info.seat < SEAT_COUNT) this.sit(info.seat, true);
    this._apply(0);
  }

  setSpeaking(on) { this.speaking = !!on; this.speakRing.visible = this.speaking; }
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
    this.target.x = s.x; this.target.z = s.z + (s.zone === "lounge" ? 0 : -0.02);
    this.yaw = s.yaw || 0;
    if (instant) { this.pos.set(this.target.x, s.y, this.target.z); this.sitBlend = 1; }
  }
  stand(x, z) { this.seat = -1; if (x !== undefined) { this.target.x = x; this.target.z = z; } }
  jump() { if (this.seat >= 0 || this.jy > 0.02) return; this.vy = 5.6; }
  say(text) {
    if (this.bubble) { this.root.remove(this.bubble); this.bubble.userData.dispose(); }
    this.bubble = textSprite(text, { font: "500 28px sans-serif", maxW: 380, lines: 3, bg: "rgba(255,255,255,.94)", color: "#141414", scale: 0.0048 });
    this.bubble.position.y = 2.32 + this.bubble.scale.y / 2;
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
    const tz = seated && s ? s.z + (s.zone === "lounge" ? 0 : -0.02) : this.target.z;
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const dist = Math.hypot(dx, dz);
    this.pos.x += dx * k; this.pos.z += dz * k;
    const walking = !seated && (dist > 0.05 || performance.now() < this.movingUntil);
    const targetY = seated && s ? s.y : groundY(this.pos.z);
    this.pos.y += (targetY - this.pos.y) * (1 - Math.exp(-9 * dt));
    if (seated) { this.jy = 0; this.vy = 0; }
    else if (this.jy > 0 || this.vy > 0) {
      this.vy -= 16.0 * dt; this.jy += this.vy * dt;
      if (this.jy <= 0) { this.jy = 0; this.vy = 0; }
    }
    this.sitBlend += ((seated ? 1 : 0) - this.sitBlend) * (1 - Math.exp(-10 * dt));
    if (seated && s) {
      const baseYaw = s.yaw || 0;
      this.body.rotation.y = lerpAngle(this.body.rotation.y, baseYaw, k);
      const relYaw = ((this.target.ry - baseYaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      this.head.rotation.y = lerpAngle(this.head.rotation.y, clamp(relYaw, -1.05, 1.05), k);
    } else {
      this.yaw = lerpAngle(this.yaw, this.target.ry, k);
      this.body.rotation.y = this.yaw;
      this.head.rotation.y = lerpAngle(this.head.rotation.y, 0, k);
    }
    this.head.rotation.x += (clamp(this.target.hp, -0.75, 0.75) - this.head.rotation.x) * k;
    this.apply(dt, walking);

    if (this.speaking) {
      const pulse = 1 + Math.sin(performance.now() * 0.012) * 0.14;
      this.speakRing.scale.set(pulse, pulse, 1);
      this.speakRing.position.y = 0.05 + 0.18 * this.sitBlend;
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
    // 착석 시 고관절 중심(0.86*heightSc)이 정확히 시트 쿠션 위(s.y + 0.655)에 올라가 다리·허벅지 클리핑 0%!
    const sitDrop = (0.86 * (this.heightSc || 1)) - 0.655;
    this.root.position.set(this.pos.x, this.pos.y + this.jy - sitDrop * sb, this.pos.z);
    this.phase += dt * 9 * (walking ? 1 : 0);
    this.breathPhase += dt * 1.85;
    const br = Math.sin(this.breathPhase);
    const sw = walking && sb < 0.5 ? Math.sin(this.phase) * 0.62 : 0;

    this.legs[0].thigh.rotation.x = sw * (1 - sb) + (Math.PI * 0.49) * sb;
    this.legs[1].thigh.rotation.x = -sw * (1 - sb) + (Math.PI * 0.49) * sb;
    this.legs[0].shin.rotation.x = -(Math.PI * 0.46) * sb + (sw > 0 ? 0 : Math.abs(sw) * 0.52) * (1 - sb);
    this.legs[1].shin.rotation.x = -(Math.PI * 0.46) * sb + (-sw > 0 ? 0 : Math.abs(sw) * 0.52) * (1 - sb);

    this.arms[0].shoulder.rotation.x = -sw * 0.52 * (1 - sb) + (0.24 + br * 0.014) * sb;
    this.arms[1].shoulder.rotation.x =  sw * 0.52 * (1 - sb) + (0.24 - br * 0.014) * sb;
    this.arms[0].shoulder.rotation.z =  0.07 * (1 - sb) + 0.12 * sb;
    this.arms[1].shoulder.rotation.z = -0.07 * (1 - sb) - 0.12 * sb;
    this.arms[0].elbow.rotation.x = (0.16 + Math.max(0, sw) * 0.34) * (1 - sb) + 1.08 * sb;
    this.arms[1].elbow.rotation.x = (0.16 + Math.max(0, -sw) * 0.34) * (1 - sb) + 1.08 * sb;

    this.upperBody.position.y = 0.91 + br * 0.006;
    this.upperBody.rotation.x = 0.12 * sb + br * 0.010; // 등받이 쪽(+Z)으로 편안히 기댐!
    this.body.position.y = walking && sb < 0.5 ? Math.abs(Math.sin(this.phase)) * 0.025 : 0;
  }
  dispose() {
    this.root.removeFromParent();
    this.tag.userData.dispose();
    if (this.bubble) this.bubble.userData.dispose();
    this.floaters.forEach((f) => f.sp.userData.dispose());
  }
}

/* ──────────────────────────── 1,200석 극장 + IMAX GT + 카페 라운지 ──────────────────────────── */

/** 정적 장식 메시 자동 배칭기: 동일 재질·그림자 속성의 정적 Mesh 들을 1개의 BufferGeometry 로 병합해 드로우 콜을 50~70% 절감합니다. */
function batchStaticGroup(rootGroup, excludeList = []) {
  if (!rootGroup) return;
  rootGroup.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();

  const excluded = new Set();
  const markExclude = (obj) => {
    if (!obj || excluded.has(obj)) return;
    excluded.add(obj);
    if (obj.children && obj.children.length) {
      for (let i = 0; i < obj.children.length; i++) markExclude(obj.children[i]);
    }
  };
  for (let i = 0; i < excludeList.length; i++) markExclude(excludeList[i]);

  const geoRefCount = new Map();
  const allMeshes = [];
  rootGroup.traverse((o) => {
    if (o.isMesh && o.geometry) {
      geoRefCount.set(o.geometry, (geoRefCount.get(o.geometry) || 0) + 1);
      allMeshes.push(o);
    }
  });

  const buckets = new Map();
  const localMat = new THREE.Matrix4();
  const singleStatics = [];

  for (let i = 0; i < allMeshes.length; i++) {
    const m = allMeshes[i];
    if (excluded.has(m)) continue;
    if (m.isInstancedMesh || m.isSkinnedMesh) continue;
    if (!m.material || Array.isArray(m.material)) { singleStatics.push(m); continue; }
    const g = m.geometry;
    if (!g || !g.attributes || !g.attributes.position) continue;
    if (g.attributes.color || (g.morphAttributes && Object.keys(g.morphAttributes).length)) { singleStatics.push(m); continue; }
    localMat.multiplyMatrices(invRoot, m.matrixWorld);
    if (localMat.determinant() < 0) { singleStatics.push(m); continue; }

    const hasNrm = !!g.attributes.normal;
    const hasUv  = !!g.attributes.uv;
    const key = `${m.material.uuid}|${m.castShadow ? 1 : 0}|${m.receiveShadow ? 1 : 0}|${m.renderOrder || 0}|${hasNrm ? 1 : 0}|${hasUv ? 1 : 0}`;
    let b = buckets.get(key);
    if (!b) {
      b = { mat: m.material, cast: !!m.castShadow, recv: !!m.receiveShadow, order: m.renderOrder || 0, hasNrm, hasUv, items: [] };
      buckets.set(key, b);
    }
    b.items.push({ mesh: m, mat4: localMat.clone() });
  }

  const mergedGeoUse = new Map();
  const toRemove = [];

  for (const b of buckets.values()) {
    if (b.items.length < 2) {
      if (b.items.length === 1) singleStatics.push(b.items[0].mesh);
      continue;
    }
    let totalVerts = 0;
    const prepared = [];
    let ok = true;
    for (let i = 0; i < b.items.length; i++) {
      const it = b.items[i];
      const src = it.mesh.geometry;
      const g2 = src.index ? src.toNonIndexed() : src.clone();
      g2.applyMatrix4(it.mat4);
      const pos = g2.attributes.position;
      if (!pos || pos.itemSize !== 3) { g2.dispose(); ok = false; break; }
      if (b.hasNrm && (!g2.attributes.normal || g2.attributes.normal.count !== pos.count)) {
        g2.computeVertexNormals();
      }
      if (b.hasUv && (!g2.attributes.uv || g2.attributes.uv.count !== pos.count)) {
        g2.dispose(); ok = false; break;
      }
      totalVerts += pos.count;
      prepared.push(g2);
    }
    if (!ok || totalVerts === 0) {
      for (const g2 of prepared) g2.dispose();
      continue;
    }

    const posArr = new Float32Array(totalVerts * 3);
    const nrmArr = b.hasNrm ? new Float32Array(totalVerts * 3) : null;
    const uvArr  = b.hasUv  ? new Float32Array(totalVerts * 2) : null;
    let off = 0;
    for (let i = 0; i < prepared.length; i++) {
      const g2 = prepared[i];
      const p = g2.attributes.position;
      const cnt = p.count;
      posArr.set(p.array.subarray(0, cnt * 3), off * 3);
      if (nrmArr) nrmArr.set(g2.attributes.normal.array.subarray(0, cnt * 3), off * 3);
      if (uvArr)  uvArr.set(g2.attributes.uv.array.subarray(0, cnt * 2), off * 2);
      off += cnt;
      g2.dispose();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    if (nrmArr) merged.setAttribute("normal", new THREE.BufferAttribute(nrmArr, 3));
    if (uvArr)  merged.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
    merged.computeBoundingSphere();

    merged.computeBoundingSphere();
    const batchMesh = new THREE.Mesh(merged, b.mat);
    batchMesh.castShadow = b.cast;
    batchMesh.receiveShadow = b.recv;
    batchMesh.renderOrder = b.order;
    batchMesh.matrixAutoUpdate = false;
    batchMesh.updateMatrix();
    rootGroup.add(batchMesh);

    for (let i = 0; i < b.items.length; i++) {
      const m = b.items[i].mesh;
      toRemove.push(m);
      mergedGeoUse.set(m.geometry, (mergedGeoUse.get(m.geometry) || 0) + 1);
    }
  }

  for (let i = 0; i < toRemove.length; i++) {
    const m = toRemove[i];
    if (m.parent) m.parent.remove(m);
  }
  for (const [geo, cnt] of mergedGeoUse.entries()) {
    if (geoRefCount.get(geo) === cnt) geo.dispose();
  }
  for (let i = 0; i < singleStatics.length; i++) {
    const m = singleStatics[i];
    if (m.parent === rootGroup) {
      m.updateMatrix();
      m.matrixAutoUpdate = false;
    }
  }
}

export const GFX_PRESETS = {
  ultra:  { label: "최고화질",       resScale: "auto", shadows: "high",   aniso: 8, lighting: "full", dynBounce: true,  ibl: "high",   fx: "high", fpsCap: 0  },
  high:   { label: "고화질",         resScale: "auto", shadows: "medium", aniso: 4, lighting: "full", dynBounce: true,  ibl: "high",   fx: "high", fpsCap: 0  },
  medium: { label: "균형 (추천)",    resScale: "1.25", shadows: "low",    aniso: 4, lighting: "std",  dynBounce: true,  ibl: "medium", fx: "low",  fpsCap: 60 },
  low:    { label: "가볍게 (모바일)", resScale: "1.0",  shadows: "off",    aniso: 2, lighting: "min",  dynBounce: false, ibl: "off",    fx: "low",  fpsCap: 60 },
  potato: { label: "초경량 (절전)",  resScale: "0.75", shadows: "off",    aniso: 1, lighting: "min",  dynBounce: false, ibl: "off",    fx: "off",  fpsCap: 30 },
};

export class Theater {
  constructor(o) {
    this.o = o;
    const reqTh = (o.theme === "opera") ? "hk94" : o.theme;
    this.themeKey = THEMES[reqTh] ? reqTh : "classic";
    this.pal = THEMES[this.themeKey];
    applySeatLayout(this.themeKey);
    this.screen = { ...(this.pal.allianz ? SCREEN_ALLIANZ : this.pal.hogwarts ? SCREEN_HOGWARTS : this.pal.starklab ? SCREEN_STARKLAB : this.pal.jackrabbit ? SCREEN_JACKRABBIT : this.pal.sphere ? SCREEN_SPHERE : this.pal.imax ? SCREEN_IMAX : this.pal.chanel ? SCREEN_CHANEL : (this.pal.poolcore || this.pal.kdept89 || this.pal.kmart90 || this.pal.nostalgia || this.pal.y2k || this.pal.wallgirl) ? SCREEN_POOL : (this.pal.mallsoft || this.pal.twinpeaks || this.pal.starwars || this.pal.dreamcore || this.pal.frutiger || this.pal.y2kFuture || this.pal.again2016) ? SCREEN_PLAZA : SCREEN_169) };

    this.avatars = new Map();
    this.occupied = new Map();
    this.hoverSeat = -1;
    this.hoverLp = false;
    this.lpPlaying = false;
    this.lpMeshes = [];
    this.lpPos = { x: 3.2, z: 52.2 };
    this.mySeat = -1;
    this.zone = "theater";
    this._inLounge = false;
    this._preLoungePos = null;
    this.customGroup = null;
    this.customSpec = null;
    this._boothView = false;
    this._archFly = false;
    this._archFlyY = 12.2;
    this._archFlyDir = 0;
    this._preBoothPos = null;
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
    this.gfx = { ...GFX_PRESETS.high, showFps: false };
    this._fpsFrames = 0;
    this._fpsLastAt = 0;
    this._fpsRenderMsAcc = 0;
    this._lastFrameTs = 0;
    this.tagsOn = store0("wr_tags") !== "0";

    const mobile = matchMedia("(pointer: coarse)").matches || /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || "");
    this.isMobile = !!mobile;
    const r = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: !mobile, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.06;
    r.shadowMap.enabled = !mobile;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false; // 정적 극장 그림자 1회 베이크(매 프레임 섀도우 패스 0ms!)
    r.shadowMap.needsUpdate = true;
    this.renderer = r;
    this._gpuMaxAniso = r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 4;
    this.maxAniso = mobile ? 1 : Math.min(4, this._gpuMaxAniso);

    this.cssRenderer = new CSS3DRenderer({ element: o.cssHost });
    this.scene = new THREE.Scene();
    const initProf = LIGHTING_PROFILES[this.themeKey] || LIGHTING_PROFILES.classic;
    this.lightProf = initProf;
    this.scene.fog = new THREE.FogExp2(initProf.fogColor, initProf.fogDensity);
    this.cssScene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, 1, 0.12, 950);
    this.camera.rotation.order = "YXZ";
    this.baseFov = 68;

    this.me = { x: 0, z: 26.6, yaw: 0, pitch: -0.06, seat: -1, jy: 0, vy: 0 };
    this.baseCamY = groundY(26.6) + EYE_STAND;
    this.cam = new THREE.Vector3(0, this.baseCamY, 26.6);

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    this.envRT = getCachedCinemaEnvMap(r, this.pal, this.themeKey);
    this.loungeEnvRT = null; // 라운지 진입 시 지연 생성 (초기 입장 GPU 셰이더 컴파일 1회 절약!)
    if (this.envRT) this.scene.environment = (this.gfx && this.gfx.ibl === "off") ? null : this.envRT.texture;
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
    // 라운지(12+ PBR 텍스처 · 포스터 6회 HTTP 요청 · 24석 의자)는 실제 라운지 접근 시 온디맨드 지연 구축!
    this.loungeGroup = null;
    this._loungeBuilt = false;
    this._pendingPosters = {};
    this._applyScreenLayout();
    this._forceDimSync = true;
    this._applyDim(0.016);
    this._bindInput();
    if (o.initialGfx && typeof o.initialGfx === "object") {
      this.setGraphicsOptions(o.initialGfx, o.initialPreset || null);
    } else {
      this.setQuality(o.initialPreset || (mobile ? "low" : "high"));
    }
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
    this.hk94Group = null;
    this.hk94Fans = [];
    this.y2kFutureGroup = null;
    this.y2kFutureOrbs = [];
    this.starwarsGroup = null;
    this.swBolts = [];
    this.allianzGroup = null;
    this.allianzIntGroup = null;
    this.allianzExtGroup = null;
    this.allianzExtEnvRT = null;
    this._al = null;
    this.hogwartsGroup = null;
    this.hogwartsCandleClusters = [];
    this.hogwartsFireLights = [];
    this.hogwartsSkyTex = null;
    this.starklabGroup = null;
    this.starkSpinners = [];
    this.starkArms = [];
    this.starkWeldLight = null;
    this.starkWeldFlare = null;
    this.jackrabbitGroup = null;
    this.jrSputnik = null;
    this.jrNeonFlicker = null;
    this.allianzTime = (store0("wr_allianz_time") === "day") ? "day" : "night";
    this.allianzFacade = (store0("wr_allianz_facade") === "silver") ? "silver" : "red";
    this.dragoninnGroup = null;
    this.mallsoftGroup = null;
    this.mallsoftJets = [];
    this.twinpeaksGroup = null;
    this.poolcoreGroup = null;
    this.kdept89Group = null;
    this.kmart90Group = null;
    this.poolcoreFlickerLight = null;
    this.poolcoreWaterTex = null;
    this.poolcorePourTex = null;
    this.mallsoftSprayTex = null;
    this._archLru = [];
    this.wonderLights = [];
    this.wonderFadeMats = [];
    this.frutigerGroup = null;
    this.nostalgiaGroup = null;
    this.dreamcoreGroup = null;
    this.y2kGroup = null;
    this.again2016Group = null;
    this.wallgirlGroup = null;
    this.again2016Candles = [];
    this.again2016Petals = null;
    this.frutigerBubbles = [];
    this.frutigerFish = [];
    this.frutigerWaterNorm = null;
    this.frutigerCausticTex = null;
    this.nostalgiaFlicker = [];
    this.dreamcoreIrTex = null;
    this.y2kDiscs = [];
    this.y2kMirrorball = null;
    this._wonderClock = 0;
    this.posterFrames = new Map();
    this.posterMeshes = [];
    this.hoverPoster = null;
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

    // PC/모바일 셰이더 컴파일 프리징 차단: 중복 벽등 점광원 4기 제거 (벽면 워시 + 하우스 라이트 2기가 커버)
    this.sconceLights = [];

    // 객석 중앙 상단 하우스 라이트 2기 (광원 수 50% 절감 + 도달 거리 확대)
    this.houseLights = [];
    for (const hz of [-1.5, 14.5]) {
      const hl = new THREE.PointLight(lp.keyColor, (lp.houseOn != null ? lp.houseOn : 82) * 1.18, 56, 1.24);
      hl.position.set(0, ROOM.h - 2.4, hz);
      scene.add(hl);
      this.houseLights.push(hl);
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
      map: tex.wallMap, normalMap: tex.wallNormal, normalScale: new THREE.Vector2(1.38, 1.38),
      roughnessMap: tex.wallRough, aoMap: tex.wallAo, aoMapIntensity: 0.90,
      roughness: 0.88, metalness: 0.02, envMapIntensity: 0.36,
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
    this._applyShellMaterialProfile(pal);
    const C_TEX = "/watchroom/textures/cinema/";
    const brushedMap   = loadPbrTex(C_TEX + "brushed_metal_albedo.webp", { repeat: [1, 3], color: true,  aniso: this.maxAniso });
    const brushedNorm  = loadPbrTex(C_TEX + "brushed_metal_normal.webp", { repeat: [1, 3], color: false, aniso: this.maxAniso });
    const brushedRough = loadPbrTex(C_TEX + "brushed_metal_rough.webp",  { repeat: [1, 3], color: false, aniso: this.maxAniso });
    const brushedAo    = loadPbrTex(C_TEX + "brushed_metal_ao.webp",     { repeat: [1, 3], color: false, aniso: this.maxAniso });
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
      const geo = (m === this.matWall) ? makeWorldBoxGeo(w, h, d, 2.2, 2.2)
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

    // 뒷벽(z = ROOM.zMax): 전 맵에서 라운지 출입문·LOUNGE 간판 완전 제거! (라운지는 텔레포트 전용 독립 공간)
    // 밀폐형 극장(boxShellGroup)만 매끈한 단일 뒷벽으로 마감하고, 오픈에어 맵은 360° 완전 개방!
    this.rearDoorWallGroup = new THREE.Group();
    this.openAirHideGroup = new THREE.Group();
    scene.add(this.openAirHideGroup);
    slab(floorW + 1.0, ROOM.h, 0.5, 0, ROOM.h / 2, ROOM.zMax + 0.25, this.matWall, this.boxShellGroup);
    this.cafeDoors = [];

    // 측면 비상구 문용 공용 원목 PBR 텍스처 & 다크 메탈 문틀 재질
    const doorFrameDark = new THREE.MeshStandardMaterial({
      color: 0x1b1918, map: brushedMap, normalMap: brushedNorm, normalScale: new THREE.Vector2(0.3, 0.3),
      roughnessMap: brushedRough, roughness: 0.48, metalness: 0.62, envMapIntensity: 0.85,
    });
    const doorWoodAlb = loadPbrTex(C_TEX + "dark_wood_albedo.webp", { repeat: [1, 1], color: true,  aniso: this.maxAniso });
    const doorWoodNrm = loadPbrTex(C_TEX + "dark_wood_normal.webp", { repeat: [1, 1], color: false, aniso: this.maxAniso });
    const doorWoodRgh = loadPbrTex(C_TEX + "dark_wood_rough.webp",  { repeat: [1, 1], color: false, aniso: this.maxAniso });
    const doorWoodAo  = loadPbrTex(C_TEX + "dark_wood_ao.webp",     { repeat: [1, 1], color: false, aniso: this.maxAniso });
    const doorBrassMat = new THREE.MeshStandardMaterial({
      color: 0xc8a060,
      map: brushedMap, normalMap: brushedNorm, normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: brushedRough, aoMap: brushedAo, aoMapIntensity: 0.4,
      roughness: 0.26, metalness: 0.90, envMapIntensity: 1.35,
    });

    // 옆벽: 모던 수평 어쿠스틱 릴리프 바 (벽등 +5.49 · 측면 스피커 +6.42 상단 위로 1m 이상 안전 이격)
    this._stripSpecs = [
      [-14.0, 12.6, 5.2], [-8.0, 14.2, 6.4], [-1.5, 11.4, 7.2], [5.8, 13.6, 5.6], [12.5, 15.4, 6.2],
      [-12.5, 9.2, 4.6],  [-4.2, 8.6, 5.8],  [3.4, 10.2, 6.8],  [10.2, 12.0, 5.2], [17.0, 14.0, 5.8],
      [-6.5, 16.4, 5.4],  [1.2, 15.8, 6.0],  [8.4, 17.2, 5.0],  [-15.2, 15.2, 4.4],
    ];
    const stripGeo = new THREE.BoxGeometry(0.14, 0.24, 1.0);
    this.wallPanelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.wallMap, normalMap: tex.wallNormal, normalScale: new THREE.Vector2(1.20, 1.20),
      roughnessMap: tex.wallRough, aoMap: tex.wallAo, aoMapIntensity: 0.82,
      roughness: 0.86, metalness: 0.03, envMapIntensity: 0.34,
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
    const sconceGlassMap  = loadPbrTex(C_TEX + "sconce_glass_albedo.webp", { repeat: [1, 1], color: true,  aniso: this.maxAniso });
    const sconceGlassNorm = loadPbrTex(C_TEX + "sconce_glass_normal.webp", { repeat: [1, 1], color: false, aniso: this.maxAniso });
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
    this.stdArchGroup.add(this.bracketMesh, this.capsMesh, this.sconceMesh);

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
    this.stdArchGroup.add(this.sconceWashMesh);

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
      this.stdArchGroup.add(halo);
      this.sconceHalos.push(halo);
    }
    this._buildSpeakers3D();
    this._updateSideWallFixtures();
    this.chanelGroup = null;
    this.sphereGroup = null;
    this.sphereScreen = null;
    this._ensureThemeArch(pal);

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

    this._projFxState = { mode: "digital", grain: 0, jitter: 0, vignette: 0, focus: 0, mask: "none" };
    this.vscreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      this._createFilmScreenMaterial(THREE.FrontSide),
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
    slab(floorW, 0.36, 4.6, 0, 0.18, ROOM.zMin + 2.3, this.matStage, this.stdArchGroup);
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

    // 영사실 부스 & 유리창 (뒷벽 상단 — 오픈에어 맵에서는 자동 숨김)
    slab(6.4, 2.4, 0.2, 0, ROOM.h - 4.4, ROOM.zMax - 0.08, new THREE.MeshBasicMaterial({ color: 0x000000 }), this.openAirHideGroup);
    this.boothGlassMat = new THREE.MeshBasicMaterial({ color: 0xaac8ff, transparent: true, opacity: 0.22 });
    const boothGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.5),
      this.boothGlassMat,
    );
    boothGlass.position.set(0, ROOM.h - 4.4, ROOM.zMax - 0.2);
    boothGlass.rotation.y = Math.PI;
    this.openAirHideGroup.add(boothGlass);

    this._buildSeats();
    this.scene.traverse((o) => { if (o.isInstancedMesh) o.frustumCulled = false; });

    // 영사기 볼류메트릭 빛줄기(광속 콘) 비활성화 — 화면 시야 방해 제거
    this.beam = null;

    // CSS3D 스크린
    this.cssObj = new CSS3DObject(this.o.screenEl);
    this.cssScene.add(this.cssObj);
  }

  /* ── 하이엔드 다크 와인바 & 파리지앵 재즈 라운지 (z = 29.3..54.0) ──
     · 바닥: 1024px 포토리얼 다크 스모크드 월넛 원목 플랭크 (군복 테라조 완전 제거!)
     · 벽면: 딥 스모크드 에스프레소 벽돌 + 월넛 웨인스코팅 + 플루티드 월넛 필라스터 + 브라스 트림 + 웜 앰버 벽등
     · 천장: 딥 보르도 와인 하이글로스 래커 천장 + 다크 월넛 코니스
     · 좌측: 매트 블랙 & 브러시드 골드 대각 다이아몬드 + 수직 아키텍처럴 와인 진열벽 + 네로 마르퀴나 대리석 바
     · 우측: 딥 옥스블러드 가죽 뱅켓 + 린넨 브라스 벽등 + 파리지앵 토넷 벤우드 체어 24석 ── */
  _ensureCafeLounge() {
    if (this._loungeBuilt) return;
    this._loungeBuilt = true;
    if (!this.loungeEnvRT && this.renderer) {
      this.loungeEnvRT = buildCinemaEnvMap(this.renderer, THEMES.classic);
    }
    this._buildCafeLounge();
    if (this._pendingPosters && Object.keys(this._pendingPosters).length) {
      this.applyPostersMap(this._pendingPosters);
    }
    if (this.lpPlaying) this.setLpPlaying(true);
    this._paintSeats();
  }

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
    const bp = this._brushedPbr || {};

    const slab = (w, h, d, x, y, z, m) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      scene.add(b);
      return b;
    };

    // 1. 1024px 포토리얼 다크 와인바 PBR 재질
    // 1-1) 깊은 보르도 와인 하이글로스 래커 천장 (눈부신 토마토 레드 → 무드 있는 딥 와인 래커)
    const wineLacquerCeilMat = new THREE.MeshPhysicalMaterial({
      color: 0x4a080d,
      roughness: 0.11, metalness: 0.08,
      clearcoat: 1.0, clearcoatRoughness: 0.05,
      envMapIntensity: 1.65,
    });
    // 1-2) 실사 1024px 다크 스모크드 월넛 원목 바닥재 (군복 무늬 캔버스 완전 제거!)
    const smokedWoodFloorMat = new THREE.MeshPhysicalMaterial({
      color: 0x624a3a,
      map: loadPbrTex(L + "walnut_albedo.webp", { repeat: [7, 5], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.webp", { repeat: [7, 5], color: false, aniso }),
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: loadPbrTex(L + "walnut_rough.webp", { repeat: [7, 5], color: false, aniso }),
      aoMap: loadPbrTex(L + "walnut_ao.webp", { repeat: [7, 5], color: false, aniso }),
      aoMapIntensity: 0.65,
      roughness: 0.42, metalness: 0.05,
      clearcoat: 0.30, clearcoatRoughness: 0.24,
      envMapIntensity: 0.85,
    });
    // 1-3) 다크 와인바 헤리티지 벽돌 벽면 (하얗고 밋밋한 석고벽 완전 제거!)
    const wineBarBrickMat = new THREE.MeshStandardMaterial({
      color: 0x523f37,
      map: loadPbrTex(L + "brick_albedo.webp", { repeat: [8, 2.4], color: true, aniso }),
      normalMap: loadPbrTex(L + "brick_normal.webp", { repeat: [8, 2.4], color: false, aniso }),
      normalScale: new THREE.Vector2(1.38, 1.38),
      roughnessMap: loadPbrTex(L + "brick_rough.webp", { repeat: [8, 2.4], color: false, aniso }),
      aoMap: loadPbrTex(L + "brick_ao.webp", { repeat: [8, 2.4], color: false, aniso }),
      aoMapIntensity: 0.82,
      roughness: 0.90, metalness: 0.02, envMapIntensity: 0.28,
    });
    const backWallBrickMat = new THREE.MeshStandardMaterial({
      color: 0x453530,
      map: loadPbrTex(L + "brick_albedo.webp", { repeat: [10, 2.4], color: true, aniso }),
      normalMap: loadPbrTex(L + "brick_normal.webp", { repeat: [10, 2.4], color: false, aniso }),
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: loadPbrTex(L + "brick_rough.webp", { repeat: [10, 2.4], color: false, aniso }),
      aoMap: loadPbrTex(L + "brick_ao.webp", { repeat: [10, 2.4], color: false, aniso }),
      aoMapIntensity: 0.82,
      roughness: 0.90, metalness: 0.02, envMapIntensity: 0.26,
    });
    const darkSoffitMat = new THREE.MeshStandardMaterial({
      color: 0x1b1513, roughness: 0.72, metalness: 0.08, envMapIntensity: 0.45,
    });
    const matteObsidianMat = new THREE.MeshStandardMaterial({
      color: 0x111215,
      map: bp.map || null, normalMap: bp.normalMap || null, normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: bp.roughnessMap || null,
      roughness: 0.44, metalness: 0.18, envMapIntensity: 0.65,
    });
    const walnutMat = new THREE.MeshStandardMaterial({
      color: 0x9c7458,
      map: loadPbrTex(L + "walnut_albedo.webp", { repeat: [2, 2], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.webp", { repeat: [2, 2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: loadPbrTex(L + "walnut_rough.webp", { repeat: [2, 2], color: false, aniso }),
      roughness: 0.38, metalness: 0.05, envMapIntensity: 0.80,
    });
    const walnutDarkMat = new THREE.MeshStandardMaterial({
      color: 0x52362a,
      map: loadPbrTex(L + "walnut_albedo.webp", { repeat: [2, 1], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.webp", { repeat: [2, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: loadPbrTex(L + "walnut_rough.webp", { repeat: [2, 1], color: false, aniso }),
      roughness: 0.42, metalness: 0.05, envMapIntensity: 0.70,
    });
    const mahoganyBentwoodMat = new THREE.MeshPhysicalMaterial({
      color: 0x5a181e, roughness: 0.26, metalness: 0.04,
      clearcoat: 0.65, clearcoatRoughness: 0.18, envMapIntensity: 0.95,
    });
    const saddleLeatherMat = new THREE.MeshPhysicalMaterial({
      color: 0x965429,
      map: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_albedo.webp", { repeat: [1.4, 1.4], color: true, aniso }),
      normalMap: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_normal.webp", { repeat: [1.4, 1.4], color: false, aniso }),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_rough.webp", { repeat: [1.4, 1.4], color: false, aniso }),
      roughness: 0.56, metalness: 0.03, clearcoat: 0.16, clearcoatRoughness: 0.38, envMapIntensity: 0.65,
    });
    const banquetteLeatherMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b1517,
      map: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_albedo.webp", { repeat: [6, 1.2], color: true, aniso }),
      normalMap: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_normal.webp", { repeat: [6, 1.2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_rough.webp", { repeat: [6, 1.2], color: false, aniso }),
      roughness: 0.52, metalness: 0.04, clearcoat: 0.18, clearcoatRoughness: 0.34, envMapIntensity: 0.68,
    });
    const velvetDrapeMat = new THREE.MeshPhysicalMaterial({
      color: 0x3e0d14,
      map: loadPbrTex("/watchroom/textures/cinema/velvet_seat_albedo.webp", { repeat: [4, 3], color: true, aniso }),
      normalMap: loadPbrTex("/watchroom/textures/cinema/velvet_seat_normal.webp", { repeat: [4, 3], color: false, aniso }),
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.90, metalness: 0.02, sheen: 0.45, sheenRoughness: 0.68, sheenColor: new THREE.Color(0x7c1c2a),
    });
    const marbleMat = new THREE.MeshPhysicalMaterial({
      map: loadPbrTex(L + "marble_albedo.webp", { repeat: [1.5, 4.5], color: true, aniso }),
      normalMap: loadPbrTex(L + "marble_normal.webp", { repeat: [1.5, 4.5], color: false, aniso }),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: loadPbrTex(L + "marble_rough.webp", { repeat: [1.5, 4.5], color: false, aniso }),
      aoMap: loadPbrTex(L + "marble_ao.webp", { repeat: [1.5, 4.5], color: false, aniso }),
      aoMapIntensity: 0.45,
      roughness: 0.16, metalness: 0.08, clearcoat: 0.95, clearcoatRoughness: 0.06, envMapIntensity: 1.45,
    });
    const blackIronMat = new THREE.MeshStandardMaterial({
      color: 0x16171b, map: bp.map || null, normalMap: bp.normalMap || null, normalScale: new THREE.Vector2(0.3, 0.3),
      roughnessMap: bp.roughnessMap || null, roughness: 0.38, metalness: 0.78, envMapIntensity: 0.88,
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce0e6, roughness: 0.14, metalness: 0.96, envMapIntensity: 1.45 });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4aa62, map: bp.map || null, normalMap: bp.normalMap || null, normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: bp.roughnessMap || null, roughness: 0.22, metalness: 0.92, envMapIntensity: 1.45,
    });
    const linenShadeMat = new THREE.MeshStandardMaterial({
      color: 0xffe4b8, emissive: new THREE.Color(0xffb454), emissiveIntensity: 0.78,
      roughness: 0.85, metalness: 0.0, side: THREE.DoubleSide,
    });
    const amberGlowMat = new THREE.MeshBasicMaterial({ color: 0xffc06a });
    const warmBulbMat = new THREE.MeshBasicMaterial({ color: 0xffdca2 });
    const warmHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xffb054, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const ceilReflMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xff8c38, transparent: true, opacity: 0.20,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });

    // 2. 다크 스모크드 월넛 바닥 · 딥 보르도 와인 래커 천장 · 다크 와인바 벽돌 벽 & 월넛 웨인스코팅
    const loungeFloor = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.35, ld), smokedWoodFloorMat);
    loungeFloor.position.set(0, fy - 0.175, midZ);
    loungeFloor.receiveShadow = true;
    scene.add(loungeFloor);
    // 극장 출입구 경계 샴페인 브라스 엣지 바 & 와인바 앞 네로 마르퀴나 대리석 워크웨이
    slab(lw, 0.015, 0.09, 0, fy + 0.008, zStart + 0.04, brassMat);
    const barRunner = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 16.0), marbleMat);
    barRunner.rotation.x = -Math.PI / 2;
    barRunner.position.set(-15.8, fy + 0.006, 41.2);
    scene.add(barRunner);

    // 딥 보르도 하이글로스 와인 래커 천장 + 다크 월넛 들보 트림
    const redCeil = new THREE.Mesh(new THREE.PlaneGeometry(lw + 0.4, ld + 0.4), wineLacquerCeilMat);
    redCeil.rotation.x = Math.PI / 2;
    redCeil.position.set(0, ceilY - 0.02, midZ);
    scene.add(redCeil);
    slab(lw + 1.0, 0.35, ld + 1.2, 0, ceilY + 0.18, midZ, matteObsidianMat);

    // 4면 완전 독립 밀폐 벽체 (텔레포트 전용 독립 재즈·와인 라운지 — 전방 벽체까지 100% 자체 마감!)
    slab(0.5, LOUNGE.h, ld + 0.8, LOUNGE.xMin - 0.25, fy + LOUNGE.h / 2, midZ, matteObsidianMat);
    slab(lw + 1.0, LOUNGE.h, 0.5, 0, fy + LOUNGE.h / 2, zEnd + 0.25, backWallBrickMat);
    slab(0.5, LOUNGE.h, ld + 0.8, LOUNGE.xMax + 0.25, fy + LOUNGE.h / 2, midZ, wineBarBrickMat);
    slab(lw + 1.0, LOUNGE.h, 0.5, 0, fy + LOUNGE.h / 2, zStart - 0.25, backWallBrickMat);
    slab(lw, 1.48, 0.12, 0, fy + 0.74, zStart + 0.06, walnutDarkMat);
    slab(lw, 0.055, 0.16, 0, fy + 1.50, zStart + 0.08, brassMat);
    slab(lw, 0.42, 0.56, 0, ceilY - 0.21, zStart + 0.28, darkSoffitMat);
    slab(lw, 0.045, 0.05, 0, ceilY - 0.44, zStart + 0.55, brassMat);
    const loungeFrontSign = makeSignPlane("FILM ARCHIVE", "JAZZ & WINE LOUNGE", { w: 4.8, h: 1.08, bg: "#120d0c", fg: "#f0dec0", accent: "#c49a58" });
    loungeFrontSign.position.set(0, fy + 3.55, zStart + 0.08);
    scene.add(loungeFrontSign);

    // 뒤쪽 벽 전체 다크 월넛 웨인스코팅 + 상단 브라스 체어레일 + 수직 필라스터 (하얀 벽 완전 소멸!)
    slab(lw, 1.48, 0.12, 0, fy + 0.74, zEnd - 0.06, walnutDarkMat);
    slab(lw, 0.055, 0.16, 0, fy + 1.50, zEnd - 0.08, brassMat);
    slab(lw, 0.42, 0.56, 0, ceilY - 0.21, zEnd - 0.28, darkSoffitMat);
    slab(lw, 0.045, 0.05, 0, ceilY - 0.44, zEnd - 0.55, brassMat);
    for (const px of [-14.2, -6.4, 6.4, 14.2]) {
      slab(0.46, LOUNGE.h, 0.18, px, fy + LOUNGE.h / 2, zEnd - 0.09, walnutDarkMat);
      slab(0.04, LOUNGE.h, 0.20, px - 0.24, fy + LOUNGE.h / 2, zEnd - 0.10, brassMat);
      slab(0.04, LOUNGE.h, 0.20, px + 0.24, fy + LOUNGE.h / 2, zEnd - 0.10, brassMat);
    }

    // 좌·우 상단 다크 월넛/옵시디언 소핏 + 샴페인 브라스 코니스 몰딩
    slab(1.10, 0.65, ld, LOUNGE.xMax - 0.55, ceilY - 0.32, midZ, darkSoffitMat);
    slab(0.05, 0.05, ld, LOUNGE.xMax - 1.10, ceilY - 0.65, midZ, brassMat);
    slab(1.10, 0.65, ld, LOUNGE.xMin + 0.55, ceilY - 0.32, midZ, matteObsidianMat);
    slab(0.05, 0.05, ld, LOUNGE.xMin + 1.10, ceilY - 0.65, midZ, brassMat);

    // 3. 우측 뱅켓 비스트로 월 (다크 벽돌 + 딥 옥스블러드 가죽 뱅켓 + 린넨 브라스 벽등 9기 + 갤러리 액자)
    const banqLen = 19.6, banqZ = 40.6;
    slab(1.12, 0.34, banqLen, LOUNGE.xMax - 0.62, fy + 0.17, banqZ, walnutDarkMat);
    slab(1.22, 0.14, banqLen, LOUNGE.xMax - 0.66, fy + 0.41, banqZ, banquetteLeatherMat);
    slab(0.24, 0.68, banqLen, LOUNGE.xMax - 0.16, fy + 0.82, banqZ, banquetteLeatherMat);
    slab(1.16, 0.04, banqLen, LOUNGE.xMax - 0.64, fy + 0.02, banqZ, brassMat);
    slab(0.06, 0.05, banqLen, LOUNGE.xMax - 0.05, fy + 1.24, banqZ, brassMat);

    const sconceShadeGeo = new THREE.CylinderGeometry(0.11, 0.18, 0.28, 16, 1, true);
    const sconcePlateGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.03, 14);
    sconcePlateGeo.rotateZ(Math.PI / 2);
    for (let i = 0; i < 9; i++) {
      const sz = 31.8 + i * 2.2;
      const plate = new THREE.Mesh(sconcePlateGeo, brassMat);
      plate.position.set(LOUNGE.xMax - 0.03, fy + 2.22, sz);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.026, 0.026), brassMat);
      arm.position.set(LOUNGE.xMax - 0.15, fy + 2.22, sz);
      const shade = new THREE.Mesh(sconceShadeGeo, linenShadeMat);
      shade.position.set(LOUNGE.xMax - 0.27, fy + 2.38, sz);
      const halo = new THREE.Sprite(warmHaloMat);
      halo.position.set(LOUNGE.xMax - 0.34, fy + 2.38, sz);
      halo.scale.set(1.8, 1.8, 1);
      const refl = new THREE.Sprite(ceilReflMat);
      refl.position.set(LOUNGE.xMax - 1.6, ceilY - 0.18, sz);
      refl.scale.set(2.8, 1.8, 1);
      scene.add(plate, arm, shade, halo, refl);
    }

    const artSpecs = [
      { z: 34.0, w: 1.5, h: 1.9, frame: 0x7a161c, bg1: "#211512", bg2: "#4d231c", acc: "#d8a868" },
      { z: 38.4, w: 1.2, h: 1.5, frame: 0x16171a, bg1: "#18181c", bg2: "#33323a", acc: "#e2ddd4" },
      { z: 42.8, w: 1.5, h: 1.9, frame: 0x7a161c, bg1: "#161d24", bg2: "#34221e", acc: "#e0be86" },
      { z: 47.2, w: 1.2, h: 1.5, frame: 0x16171a, bg1: "#1d1916", bg2: "#3f322a", acc: "#d4c2a8" },
    ];
    artSpecs.forEach((a) => {
      const frMat = new THREE.MeshStandardMaterial({ color: a.frame, roughness: 0.32, metalness: 0.15 });
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.08, a.h + 0.16, a.w + 0.16), frMat);
      fr.position.set(LOUNGE.xMax - 0.05, fy + 2.55, a.z);
      const artTex = makeCanvasTex(256, (g, W, H) => {
        const grd = g.createLinearGradient(0, 0, W, H);
        grd.addColorStop(0, a.bg1); grd.addColorStop(1, a.bg2);
        g.fillStyle = grd; g.fillRect(0, 0, W, H);
        g.fillStyle = a.acc; g.globalAlpha = 0.28;
        g.beginPath(); g.arc(W * 0.5, H * 0.44, W * 0.28, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 0.65; g.strokeStyle = a.acc; g.lineWidth = 3;
        g.strokeRect(24, 24, W - 48, H - 48);
      }, { color: true, aniso });
      const cv = new THREE.Mesh(new THREE.PlaneGeometry(a.w, a.h), new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.5 }));
      cv.rotation.y = -Math.PI / 2;
      cv.position.set(LOUNGE.xMax - 0.095, fy + 2.55, a.z);
      scene.add(fr, cv);
    });

    const bistroTopGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.055, 24);
    const bistroStemGeo = new THREE.CylinderGeometry(0.042, 0.052, 0.70, 12);
    const bistroFootGeo = new THREE.CylinderGeometry(0.28, 0.32, 0.04, 18);
    const candleGlassGeo = new THREE.CylinderGeometry(0.042, 0.036, 0.095, 12);
    const addCandle = (cx, cz, topY) => {
      const cup = new THREE.Mesh(candleGlassGeo, new THREE.MeshPhysicalMaterial({
        color: 0xffd49a, emissive: new THREE.Color(0xff9d3b), emissiveIntensity: 0.95,
        roughness: 0.15, transparent: true, opacity: 0.85,
      }));
      cup.position.set(cx, topY + 0.048, cz);
      const hl = new THREE.Sprite(warmHaloMat);
      hl.position.set(cx, topY + 0.11, cz);
      hl.scale.set(0.68, 0.68, 1);
      scene.add(cup, hl);
    };
    for (const bz of BANQUETTE_ZS) {
      const tx = 17.35;
      const top = new THREE.Mesh(bistroTopGeo, walnutMat); top.position.set(tx, fy + 0.72, bz);
      const stem = new THREE.Mesh(bistroStemGeo, blackIronMat); stem.position.set(tx, fy + 0.36, bz);
      const foot = new THREE.Mesh(bistroFootGeo, blackIronMat); foot.position.set(tx, fy + 0.02, bz);
      scene.add(top, stem, foot);
      addCandle(tx + 0.18, bz, fy + 0.748);
    }

    // 4. 슬림 옵시디언 & 브라스 라운지 기둥 4개
    const sconceBarGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.56, 10);
    for (const pl of CAFE_PILLARS) {
      slab(0.76, LOUNGE.h, 0.76, pl.x, fy + LOUNGE.h / 2, pl.z, matteObsidianMat);
      slab(0.84, 0.16, 0.84, pl.x, fy + 0.08, pl.z, brassMat);
      slab(0.82, 0.05, 0.82, pl.x, fy + 1.38, pl.z, brassMat);
      const sx = pl.x < 0 ? pl.x + 0.42 : pl.x - 0.42;
      const sb = new THREE.Mesh(sconceBarGeo, amberGlowMat);
      sb.position.set(sx, fy + 2.55, pl.z);
      const sh = new THREE.Sprite(warmHaloMat);
      sh.position.set(sx + (pl.x < 0 ? 0.10 : -0.10), fy + 2.55, pl.z);
      sh.scale.set(1.8, 2.2, 1);
      scene.add(sb, sh);
    }

    // 5. 왼쪽 건축적 와인 & 칵테일 바 (매트 블랙 & 브러시드 골드 대각 다이아몬드 + 수직 와인 진열벽)
    slab(1.38, 1.04, 15.2, -14.8, fy + 0.52, 41.2, matteObsidianMat);
    slab(1.82, 0.10, 15.6, -14.8, fy + 1.09, 41.2, marbleMat);
    slab(1.44, 0.06, 15.3, -14.8, fy + 0.03, 41.2, brassMat);
    slab(0.03, 0.03, 14.9, -14.08, fy + 1.01, 41.2, amberGlowMat);
    for (let i = 0; i < 36; i++) {
      slab(0.03, 0.92, 0.06, -14.09, fy + 0.53, 33.9 + i * 0.415, blackIronMat);
    }
    const footRail = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 15.0, 12), brassMat);
    footRail.rotation.x = Math.PI / 2;
    footRail.position.set(-13.86, fy + 0.22, 41.2);
    scene.add(footRail);

    slab(0.76, 1.04, 15.2, -18.75, fy + 0.52, 41.2, matteObsidianMat);
    slab(0.84, 0.08, 15.4, -18.75, fy + 1.08, 41.2, marbleMat);
    slab(0.10, 4.35, 14.8, -19.12, fy + 3.30, 41.2, matteObsidianMat);

    const winePts = [
      new THREE.Vector2(0.001, 0.00), new THREE.Vector2(0.056, 0.00),
      new THREE.Vector2(0.056, 0.22), new THREE.Vector2(0.050, 0.27),
      new THREE.Vector2(0.021, 0.32), new THREE.Vector2(0.019, 0.41),
      new THREE.Vector2(0.023, 0.42), new THREE.Vector2(0.019, 0.44),
      new THREE.Vector2(0.001, 0.44),
    ];
    const wineGeo = new THREE.LatheGeometry(winePts, 14);
    const labelGeo = new THREE.CylinderGeometry(0.058, 0.058, 0.11, 14, 1, true);
    const labelMat = new THREE.MeshStandardMaterial({ color: 0xeee6d6, roughness: 0.72, metalness: 0.02 });
    const glassColors = [0x143322, 0x3b1014, 0x1c2920, 0x4a1814, 0x22281c, 0x5c2418];
    const glassMats = glassColors.map((hex) => new THREE.MeshPhysicalMaterial({
      color: hex, roughness: 0.10, metalness: 0.08, clearcoat: 0.9, clearcoatRoughness: 0.08, envMapIntensity: 1.5,
    }));
    const crystalGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaf0f8, roughness: 0.05, metalness: 0.05, transparent: true, opacity: 0.46,
      clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.8,
    });

    const diagGroup = new THREE.Group();
    const diagLen = 4.6;
    const diagBarGeo = new THREE.BoxGeometry(0.46, 0.065, diagLen);
    const diagGoldGeo = new THREE.BoxGeometry(0.03, 0.068, diagLen * 0.45);
    for (let i = 0; i < 7; i++) {
      const zc = 34.8 + i * 0.98;
      const b1 = new THREE.Mesh(diagBarGeo, matteObsidianMat);
      b1.position.set(-18.84, fy + 3.25, zc); b1.rotation.x = Math.PI / 4;
      const g1 = new THREE.Mesh(diagGoldGeo, brassMat);
      g1.position.set(-18.60, fy + 3.25, zc); g1.rotation.x = Math.PI / 4;
      const b2 = new THREE.Mesh(diagBarGeo, matteObsidianMat);
      b2.position.set(-18.84, fy + 3.25, zc); b2.rotation.x = -Math.PI / 4;
      const g2 = new THREE.Mesh(diagGoldGeo, brassMat);
      g2.position.set(-18.60, fy + 3.25, zc); g2.rotation.x = -Math.PI / 4;
      diagGroup.add(b1, g1, b2, g2);

      for (const dy of [-1.05, 0.0, 1.05]) {
        const bm = new THREE.Mesh(wineGeo, glassMats[(i + Math.abs(Math.round(dy * 2))) % glassMats.length]);
        bm.position.set(-18.78, fy + 3.25 + dy - 0.14, zc + (dy === 0 ? -0.18 : 0.16));
        bm.rotation.x = dy === 0 ? -Math.PI / 4 : Math.PI / 4;
        bm.scale.setScalar(1.22);
        const lbl = new THREE.Mesh(labelGeo, labelMat);
        lbl.position.copy(bm.position); lbl.rotation.copy(bm.rotation);
        lbl.translateY(0.14); lbl.scale.setScalar(1.22);
        diagGroup.add(bm, lbl);
      }
    }
    slab(0.50, 0.10, 7.6, -18.84, fy + 1.24, 37.7, matteObsidianMat);
    slab(0.50, 0.10, 7.6, -18.84, fy + 5.26, 37.7, matteObsidianMat);
    scene.add(diagGroup);

    const colCount = 9, colStep = 0.76;
    for (let c = 0; c <= colCount; c++) {
      slab(0.46, 4.10, 0.055, -18.84, fy + 3.25, 41.8 + c * colStep, matteObsidianMat);
    }
    for (let c = 0; c < colCount; c++) {
      const cz = 41.8 + (c + 0.5) * colStep;
      const offset = (c % 2) * 0.42;
      for (let r = 0; r < 3; r++) {
        const sy = fy + 1.65 + r * 1.18 + offset;
        if (sy > fy + 4.95) continue;
        slab(0.44, 0.045, colStep - 0.06, -18.84, sy, cz, matteObsidianMat);
        slab(0.032, 0.048, colStep - 0.06, -18.61, sy, cz, brassMat);
        const bm = new THREE.Mesh(wineGeo, glassMats[(c * 3 + r) % glassMats.length]);
        bm.position.set(-18.78, sy + 0.025, cz); bm.scale.setScalar(1.18);
        const lbl = new THREE.Mesh(labelGeo, labelMat);
        lbl.position.set(-18.78, sy + 0.17, cz); lbl.scale.setScalar(1.18);
        scene.add(bm, lbl);
      }
    }
    slab(0.03, 0.03, 14.4, -19.04, fy + 5.20, 41.2, amberGlowMat);
    slab(0.03, 0.03, 14.4, -19.04, fy + 1.28, 41.2, amberGlowMat);

    const stemBowlGeo = new THREE.CylinderGeometry(0.058, 0.036, 0.12, 14, 1, true);
    const stemNeckGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.12, 8);
    const stemBaseGeo = new THREE.CylinderGeometry(0.042, 0.044, 0.008, 14);
    const addWineGlass = (gx, gy, gz, upsideDown = false) => {
      const grp = new THREE.Group();
      const bowl = new THREE.Mesh(stemBowlGeo, crystalGlassMat); bowl.position.y = 0.18;
      const neck = new THREE.Mesh(stemNeckGeo, crystalGlassMat); neck.position.y = 0.07;
      const base = new THREE.Mesh(stemBaseGeo, crystalGlassMat); base.position.y = 0.005;
      grp.add(bowl, neck, base);
      grp.position.set(gx, gy, gz);
      if (upsideDown) grp.rotation.x = Math.PI;
      scene.add(grp);
    };
    for (const gz of [36.8, 41.2, 45.6]) {
      addWineGlass(-14.65, fy + 1.14, gz - 0.14, false);
      addWineGlass(-14.65, fy + 1.14, gz + 0.14, false);
      const rb = new THREE.Mesh(wineGeo, new THREE.MeshPhysicalMaterial({
        color: 0xd99b84, roughness: 0.10, transparent: true, opacity: 0.78, clearcoat: 1.0,
      }));
      rb.position.set(-14.88, fy + 1.14, gz - 0.36);
      scene.add(rb);
    }
    slab(0.62, 0.045, 7.6, -14.8, fy + 2.86, 41.2, matteObsidianMat);
    slab(0.64, 0.025, 7.62, -14.8, fy + 2.84, 41.2, brassMat);
    for (const rz of [37.8, 44.6]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, ceilY - (fy + 2.86), 8), brassMat);
      rod.position.set(-14.8, (ceilY + fy + 2.86) / 2, rz);
      scene.add(rod);
    }
    for (let i = 0; i < 10; i++) addWineGlass(-14.78, fy + 2.82, 38.0 + i * 0.70, true);

    const globeGeo = new THREE.SphereGeometry(0.17, 18, 14);
    const globeGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffc878, emissive: new THREE.Color(0xff9a38), emissiveIntensity: 1.05,
      roughness: 0.14, transparent: true, opacity: 0.88,
    });
    for (let i = 0; i < 7; i++) {
      const pz = 34.4 + i * 2.25;
      const drop = 2.6 + (i % 3) * 0.45;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, drop, 6), blackIronMat);
      cord.position.set(-14.55, ceilY - drop / 2, pz);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.09, 12), brassMat);
      cap.position.set(-14.55, ceilY - drop - 0.03, pz);
      const globe = new THREE.Mesh(globeGeo, globeGlassMat);
      globe.position.set(-14.55, ceilY - drop - 0.20, pz);
      const halo = new THREE.Sprite(warmHaloMat);
      halo.position.set(-14.55, ceilY - drop - 0.20, pz); halo.scale.set(2.0, 2.0, 1);
      const refl = new THREE.Sprite(ceilReflMat);
      refl.position.set(-14.55, ceilY - 0.16, pz); refl.scale.set(3.0, 2.0, 1);
      scene.add(cord, cap, globe, halo, refl);
    }

    const stoolTopGeo = new THREE.CylinderGeometry(0.21, 0.20, 0.075, 20);
    const stoolLegGeo = new THREE.CylinderGeometry(0.018, 0.014, 0.76, 8);
    const stoolRingGeo = new THREE.TorusGeometry(0.18, 0.012, 8, 20);
    stoolRingGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 7; i++) {
      const sz = 34.6 + i * 2.20, sx = -13.28;
      const top = new THREE.Mesh(stoolTopGeo, mahoganyBentwoodMat); top.position.set(sx, fy + 0.77, sz);
      const ring = new THREE.Mesh(stoolRingGeo, brassMat); ring.position.set(sx, fy + 0.27, sz);
      scene.add(top, ring);
      for (const [lx, lz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) {
        const lg = new THREE.Mesh(stoolLegGeo, mahoganyBentwoodMat);
        lg.position.set(sx + lx, fy + 0.38, sz + lz);
        lg.rotation.set(lz * 0.45, 0, -lx * 0.45);
        scene.add(lg);
      }
    }

    // 6. 뒤쪽 벽: 다크 버건디 벨벳 커튼 재즈 스테이지 + LP 바 + 교체 가능한 영화 포스터 액자 2점
    const stageZ = 51.8;
    slab(11.6, 0.22, 3.8, 0, fy + 0.11, stageZ, walnutDarkMat);
    slab(11.64, 0.03, 0.04, 0, fy + 0.22, stageZ - 1.9, brassMat);
    // 재즈 스테이지 뒤 딥 버건디 벨벳 드레이프 커튼
    const jCurtGeo = new THREE.CylinderGeometry(0.32, 0.32, 6.6, 12, 1, false, 0, Math.PI);
    for (let i = 0; i < 18; i++) {
      const c = new THREE.Mesh(jCurtGeo, velvetDrapeMat);
      c.position.set(-5.4 + i * 0.635, fy + 3.5, zEnd - 0.26);
      c.rotation.y = Math.PI;
      scene.add(c);
    }
    const pianoMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c0b0e, roughness: 0.08, metalness: 0.08,
      clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.5,
    });
    slab(2.2, 1.38, 0.68, -2.8, fy + 0.22 + 0.69, 52.3, pianoMat);
    slab(2.16, 0.12, 0.44, -2.8, fy + 0.22 + 0.74, 51.82, pianoMat);
    slab(1.92, 0.04, 0.26, -2.8, fy + 0.22 + 0.81, 51.78, new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.35 }));
    slab(0.85, 0.48, 0.38, -2.8, fy + 0.22 + 0.24, 51.05, banquetteLeatherMat);

    const micBase = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 0.04, 16), blackIronMat);
    micBase.position.set(0.2, fy + 0.24, 51.2);
    const micPole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.020, 1.55, 8), brassMat);
    micPole.position.set(0.2, fy + 1.01, 51.2);
    const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 12), chromeMat);
    micHead.position.set(0.2, fy + 1.80, 51.2);
    scene.add(micBase, micPole, micHead);

    const lpCabinet = slab(2.6, 0.88, 0.82, 3.2, fy + 0.22 + 0.44, 52.2, matteObsidianMat);
    slab(2.64, 0.06, 0.86, 3.2, fy + 0.22 + 0.89, 52.2, marbleMat);
    const lpDiscGroup = new THREE.Group();
    lpDiscGroup.position.set(2.65, fy + 0.22 + 0.93, 52.2);
    const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.028, 28), blackIronMat);
    const labelDot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.033, 18), new THREE.MeshBasicMaterial({ color: 0xc27b2b }));
    const labelMark = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.036, 0.014), new THREE.MeshBasicMaterial({ color: 0xf7e3b5 }));
    labelMark.position.set(0.03, 0, 0);
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 8), chromeMat);
    lpDiscGroup.add(platter, labelDot, labelMark, spindle);
    scene.add(lpDiscGroup);
    this.lpDiscGroup = lpDiscGroup;

    const armPivot = new THREE.Group();
    armPivot.position.set(2.36, fy + 0.22 + 0.97, 52.42);
    const armBase = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.05, 12), brassMat);
    const armStick = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.30, 8), chromeMat);
    armStick.rotation.x = Math.PI / 2; armStick.position.set(0, 0.02, -0.14);
    const cartridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.018, 0.04), blackIronMat);
    cartridge.position.set(0, 0.012, -0.29);
    armPivot.add(armBase, armStick, cartridge);
    armPivot.rotation.y = 0.24;
    scene.add(armPivot);
    this.lpArmPivot = armPivot;

    const ampBox = slab(0.75, 0.24, 0.45, 3.8, fy + 0.22 + 1.03, 52.2, blackIronMat);
    this.lpTubeMat = new THREE.MeshBasicMaterial({ color: 0x9c6e3a });
    const lpTubes = [];
    for (let t = 0; t < 4; t++) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.11, 8), this.lpTubeMat);
      tube.position.set(3.55 + t * 0.16, fy + 0.22 + 1.20, 52.2);
      scene.add(tube); lpTubes.push(tube);
    }
    this.lpGlowLight = null;
    this.lpMeshes = [lpCabinet, platter, labelDot, ampBox, ...lpTubes];

    // 6-2. 라운지 뒷벽 교체 가능 영화 포스터 액자 2점 (클릭해 원하는 영화로 교체!)
    this.loungePosterTexs = [];
    const makeLoungePosterFrame = (slot, label, tmdbId, title, sub) => {
      const grp = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.50, 3.64, 0.11), walnutDarkMat);
      frame.position.z = -0.055;
      const fillet = new THREE.Mesh(new THREE.BoxGeometry(2.32, 3.46, 0.04), brassMat);
      fillet.position.z = -0.016;
      const artMat = new THREE.MeshStandardMaterial({
        color: 0x161517, roughness: 0.22, metalness: 0.05, envMapIntensity: 0.85,
        emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.28,
      });
      const art = new THREE.Mesh(new THREE.PlaneGeometry(2.22, 3.33), artMat);
      art.position.z = 0.012;
      art.userData.posterSlot = slot;
      frame.userData.posterSlot = slot;

      const lampBar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.08, 12), brassMat);
      lampBar.rotation.z = Math.PI / 2; lampBar.position.set(0, 1.96, 0.26);
      const lampBulb = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.02, 0.03), warmBulbMat);
      lampBulb.position.set(0, 1.935, 0.25);
      for (const bx of [-0.36, 0.36]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.28), brassMat);
        arm.position.set(bx, 1.96, 0.12); grp.add(arm);
      }
      grp.add(frame, fillet, art, lampBar, lampBulb);
      this._registerPosterFrame(slot, label, "lounge", art, artMat, tmdbId, title, sub);
      return grp;
    };
    const pL = makeLoungePosterFrame("lg_l", "라운지 왼쪽 포스터 액자", 238, "THE GODFATHER", "1972");
    pL.position.set(-10.3, fy + 4.1, zEnd - 0.14); pL.rotation.y = Math.PI;
    const pR = makeLoungePosterFrame("lg_r", "라운지 오른쪽 포스터 액자", 155, "THE DARK KNIGHT", "2008");
    pR.position.set(10.3, fy + 4.1, zEnd - 0.14); pR.rotation.y = Math.PI;
    scene.add(pL, pR);

    // 7. 중앙 네로 마르퀴나 대리석 테이블 + 4개 원형 비스트로 테이블 + 캔들
    slab(COMMUNAL_TABLE.w, 0.08, COMMUNAL_TABLE.d, COMMUNAL_TABLE.x, fy + 0.75, COMMUNAL_TABLE.z, marbleMat);
    slab(COMMUNAL_TABLE.w + 0.04, 0.025, COMMUNAL_TABLE.d + 0.04, COMMUNAL_TABLE.x, fy + 0.71, COMMUNAL_TABLE.z, brassMat);
    for (const lx of [-2.4, 2.4]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.72, 16), blackIronMat);
      leg.position.set(COMMUNAL_TABLE.x + lx, fy + 0.36, COMMUNAL_TABLE.z);
      scene.add(leg);
    }
    addCandle(COMMUNAL_TABLE.x - 1.5, COMMUNAL_TABLE.z, fy + 0.79);
    addCandle(COMMUNAL_TABLE.x + 1.5, COMMUNAL_TABLE.z, fy + 0.79);

    const rTableTopGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.06, 26);
    const rTableEdgeGeo = new THREE.TorusGeometry(0.685, 0.012, 8, 28);
    rTableEdgeGeo.rotateX(Math.PI / 2);
    for (const tb of CAFE_TABLES) {
      const top = new THREE.Mesh(rTableTopGeo, walnutMat); top.position.set(tb.x, fy + 0.72, tb.z);
      const edge = new THREE.Mesh(rTableEdgeGeo, brassMat); edge.position.set(tb.x, fy + 0.72, tb.z);
      const stem = new THREE.Mesh(bistroStemGeo, blackIronMat); stem.position.set(tb.x, fy + 0.36, tb.z);
      const foot = new THREE.Mesh(bistroFootGeo, brassMat); foot.position.set(tb.x, fy + 0.02, tb.z);
      scene.add(top, edge, stem, foot);
      addCandle(tb.x, tb.z, fy + 0.75);
    }

    // 8. 24개 파리지앵 토넷(Thonet No.14) 벤우드 비스트로 체어
    const seatPadGeo = new THREE.CylinderGeometry(0.245, 0.255, 0.055, 24);
    seatPadGeo.translate(0, 0.46, 0);
    const seatRimGeo = new THREE.TorusGeometry(0.255, 0.018, 10, 24);
    seatRimGeo.rotateX(Math.PI / 2);
    seatRimGeo.translate(0, 0.445, 0);

    const outerHoopCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.20, 0.44, 0.16),
      new THREE.Vector3(-0.21, 0.68, 0.21),
      new THREE.Vector3(-0.14, 0.87, 0.245),
      new THREE.Vector3( 0.00, 0.915, 0.255),
      new THREE.Vector3( 0.14, 0.87, 0.245),
      new THREE.Vector3( 0.21, 0.68, 0.21),
      new THREE.Vector3( 0.20, 0.44, 0.16),
    ]);
    const innerHoopCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.11, 0.45, 0.18),
      new THREE.Vector3(-0.11, 0.66, 0.215),
      new THREE.Vector3(-0.07, 0.79, 0.235),
      new THREE.Vector3( 0.00, 0.82, 0.242),
      new THREE.Vector3( 0.07, 0.79, 0.235),
      new THREE.Vector3( 0.11, 0.66, 0.215),
      new THREE.Vector3( 0.11, 0.45, 0.18),
    ]);
    const outerHoopGeo = new THREE.TubeGeometry(outerHoopCurve, 26, 0.016, 8, false);
    const innerHoopGeo = new THREE.TubeGeometry(innerHoopCurve, 22, 0.013, 8, false);

    const bLegGeo = new THREE.CylinderGeometry(0.016, 0.012, 0.45, 8);
    bLegGeo.translate(0, 0.225, 0);
    const bRingGeo = new THREE.TorusGeometry(0.19, 0.011, 8, 22);
    bRingGeo.rotateX(Math.PI / 2);
    bRingGeo.translate(0, 0.17, 0);
    const bFootGeo = new THREE.CylinderGeometry(0.013, 0.012, 0.04, 8);
    bFootGeo.translate(0, 0.02, 0);

    const cAoCan = document.createElement("canvas");
    cAoCan.width = cAoCan.height = 128;
    const cAoCtx = cAoCan.getContext("2d");
    const cAoGrd = cAoCtx.createRadialGradient(64, 64, 10, 64, 64, 58);
    cAoGrd.addColorStop(0.0, "rgba(0,0,0,0.52)");
    cAoGrd.addColorStop(0.6, "rgba(0,0,0,0.22)");
    cAoGrd.addColorStop(1.0, "rgba(0,0,0,0.0)");
    cAoCtx.fillStyle = cAoGrd; cAoCtx.fillRect(0, 0, 128, 128);
    const bAoGeo = new THREE.PlaneGeometry(0.84, 0.84);
    bAoGeo.rotateX(-Math.PI / 2); bAoGeo.translate(0, 0.008, 0.02);
    const bAoMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(cAoCan), transparent: true, opacity: 0.82, depthWrite: false, fog: true,
    });

    this.cafeChairCushion = new THREE.InstancedMesh(seatPadGeo, saddleLeatherMat, LOUNGE_SEAT_COUNT);
    this.cafeChairShell   = new THREE.InstancedMesh(outerHoopGeo, mahoganyBentwoodMat, LOUNGE_SEAT_COUNT);
    const cafeInnerHoop   = new THREE.InstancedMesh(innerHoopGeo, mahoganyBentwoodMat, LOUNGE_SEAT_COUNT);
    const cafeSeatRim     = new THREE.InstancedMesh(seatRimGeo, mahoganyBentwoodMat, LOUNGE_SEAT_COUNT);
    const cafeStretcher   = new THREE.InstancedMesh(bRingGeo, mahoganyBentwoodMat, LOUNGE_SEAT_COUNT);
    const cafeLegs        = new THREE.InstancedMesh(bLegGeo, mahoganyBentwoodMat, LOUNGE_SEAT_COUNT * 4);
    const cafeFerrules    = new THREE.InstancedMesh(bFootGeo, brassMat, LOUNGE_SEAT_COUNT * 4);
    const cafeChairAO     = new THREE.InstancedMesh(bAoGeo, bAoMat, LOUNGE_SEAT_COUNT);

    const dummy = new THREE.Object3D();
    const legDum = new THREE.Object3D();
    const legOffsets = [
      [-0.175, -0.175,  0.09, -0.09],
      [ 0.175, -0.175,  0.09,  0.09],
      [-0.175,  0.175, -0.09, -0.09],
      [ 0.175,  0.175, -0.09,  0.09],
    ];
    for (let i = 0; i < LOUNGE_SEAT_COUNT; i++) {
      const s = SEATS[THEATER_SEAT_COUNT + i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.cafeChairCushion.setMatrixAt(i, dummy.matrix);
      this.cafeChairShell.setMatrixAt(i, dummy.matrix);
      cafeInnerHoop.setMatrixAt(i, dummy.matrix);
      cafeSeatRim.setMatrixAt(i, dummy.matrix);
      cafeStretcher.setMatrixAt(i, dummy.matrix);
      cafeChairAO.setMatrixAt(i, dummy.matrix);

      for (let li = 0; li < 4; li++) {
        const [lx, lz, rx, rz] = legOffsets[li];
        legDum.position.set(lx, 0, lz);
        legDum.rotation.set(rx, 0, rz);
        legDum.scale.set(1, 1, 1);
        legDum.updateMatrix();
        legDum.matrix.premultiply(dummy.matrix);
        cafeLegs.setMatrixAt(i * 4 + li, legDum.matrix);
        cafeFerrules.setMatrixAt(i * 4 + li, legDum.matrix);
      }
    }
    this.cafeChairCushion.computeBoundingSphere();
    this.cafeChairShell.computeBoundingSphere();
    scene.add(
      this.cafeChairCushion, this.cafeChairShell, cafeInnerHoop, cafeSeatRim,
      cafeStretcher, cafeLegs, cafeFerrules, cafeChairAO
    );
    this._paintCafeChairs();

    // 9. 무드 있는 재즈·와인바 웜 앰버 조명 (과도한 노출 억제 → 깊이감 있는 와인바 분위기!)
    const jazzBarLight = new THREE.PointLight(0xffa64d, 52, 32, 1.48);
    jazzBarLight.position.set(-10.5, fy + 4.2, 41.2);
    const bistroLight = new THREE.PointLight(0xffad58, 44, 32, 1.48);
    bistroLight.position.set(9.8, fy + 4.2, 41.2);
    rootScene.add(jazzBarLight, bistroLight);
    this.loungeLights = [
      { l: jazzBarLight, base: 52 },
      { l: bistroLight, base: 44 },
    ];
    scene.traverse((o) => {
      if (!o.material) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (let i = 0; i < ms.length; i++) {
        if (ms[i] && ms[i].isMeshPhysicalMaterial) {
          ms[i].clearcoat = 0; ms[i].sheen = 0; ms[i].transmission = 0;
        }
      }
    });
    batchStaticGroup(scene, [this.lpDiscGroup, this.lpArmPivot, ...this.lpMeshes, ...this.posterMeshes]);
  }

  _paintCafeChairs() {
    if (!this.cafeChairShell || !this.cafeChairCushion) return;
    const sc = new THREE.Color(), cc = new THREE.Color();
    for (let i = 0; i < LOUNGE_SEAT_COUNT; i++) {
      const id = THEATER_SEAT_COUNT + i;
      const taken = this.occupied.has(id);
      const mul = id === this.mySeat ? 1.15 : (taken ? 0.68 : 1.0);
      sc.setHex(0xffffff).multiplyScalar(mul);
      cc.setHex(0xffffff).multiplyScalar(mul);
      this.cafeChairShell.setColorAt(i, sc);
      this.cafeChairCushion.setColorAt(i, cc);
    }
    this.cafeChairShell.instanceColor.needsUpdate = true;
    this.cafeChairCushion.instanceColor.needsUpdate = true;
  }

  /* ── 16:9 ↔ IMAX GT 1.43:1 스크린 레이아웃 동적 반영 ── */
  _applyScreenLayout() {
    const isImax = !!this.pal.imax;
    const isChanel = !!this.pal.chanel;
    const isSphere = !!this.pal.sphere;
    const isPoolScr  = !!(this.pal && (this.pal.poolcore || this.pal.kdept89 || this.pal.kmart90 || this.pal.nostalgia || this.pal.y2k || this.pal.wallgirl));
    const isPlazaScr = !!(this.pal && (this.pal.mallsoft || this.pal.twinpeaks || this.pal.starwars || this.pal.dreamcore || this.pal.frutiger || this.pal.y2kFuture || this.pal.again2016 || this.pal.custom));
    const isAllianz = !!(this.pal && this.pal.allianz);
    const isHogwarts = !!(this.pal && this.pal.hogwarts);
    const isStarkLab = !!(this.pal && this.pal.starklab);
    const isJackRabbit = !!(this.pal && this.pal.jackrabbit);
    const isCustom = !!(this.pal && this.pal.custom);
    const spec = isAllianz ? SCREEN_ALLIANZ : (isHogwarts ? SCREEN_HOGWARTS : (isStarkLab ? SCREEN_STARKLAB : (isJackRabbit ? SCREEN_JACKRABBIT : (isSphere ? SCREEN_SPHERE : (isImax ? SCREEN_IMAX : (isChanel ? SCREEN_CHANEL : (isPoolScr ? SCREEN_POOL : (isPlazaScr ? SCREEN_PLAZA : SCREEN_169))))))));
    this.screen = { ...spec };
    Object.assign(SCREEN, spec);

    const { w, h, x, y, z, cssW } = this.screen;
    const tilt = this.screen.tilt || 0;
    const fT = isImax ? 0.32 : 0.65;
    const trimT = isImax ? 0.06 : 0.1;

    const nyOff = -Math.sin(tilt), nzOff = Math.cos(tilt);
    this.hole.scale.set(w, h, 1);
    this.hole.position.set(x, y + nyOff * 0.03, z + nzOff * 0.03);
    this.hole.rotation.set(tilt, 0, 0);
    this.hole.renderOrder = isSphere ? -5 : 0;

    if (this.vscreenMatte) {
      this.vscreenMatte.position.set(x, y + nyOff * 0.036, z + nzOff * 0.036);
      this.vscreenMatte.scale.set(w, h, 1);
      this.vscreenMatte.rotation.set(tilt, 0, 0);
    }
    this.vscreen.position.set(x, y + nyOff * 0.045, z + nzOff * 0.045);
    this.vscreen.scale.set(w, h, 1);
    this.vscreen.rotation.set(tilt, 0, 0);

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

    const showFlatFrame = !isSphere && !isAllianz && !isHogwarts && !isStarkLab && !isJackRabbit;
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
    if (this._pop3dGroup) this._syncPopOut3DLayout();

    const isFrutiger  = !!(this.pal && this.pal.frutiger);
    const isNostalgia = !!(this.pal && this.pal.nostalgia);
    const isDreamcore = !!(this.pal && this.pal.dreamcore);
    const isY2k       = !!(this.pal && this.pal.y2k);
    const isAgain2016 = !!(this.pal && this.pal.again2016);
    const isWallGirl  = !!(this.pal && this.pal.wallgirl);
    const isHk94      = !!(this.pal && this.pal.hk94);
    const isY2kFuture = !!(this.pal && this.pal.y2kFuture);
    const isStarWars  = !!(this.pal && this.pal.starwars);
    const isDragonInn = !!(this.pal && this.pal.dragoninn);
    const isMallsoft  = !!(this.pal && this.pal.mallsoft);
    const isTwinPeaks = !!(this.pal && this.pal.twinpeaks);
    const isPoolcore  = !!(this.pal && this.pal.poolcore);
    const isKdept89   = !!(this.pal && this.pal.kdept89);
    const isKmart90   = !!(this.pal && this.pal.kmart90);
    const isWonder    = isFrutiger || isNostalgia || isDreamcore || isY2k || isAgain2016 || isWallGirl || isHk94 || isY2kFuture || isStarWars || isDragonInn || isMallsoft || isTwinPeaks || isPoolcore || isKdept89 || isKmart90 || isAllianz || isHogwarts || isStarkLab || isJackRabbit || isCustom;
    const inStandaloneLounge = !!(this._inLounge && !isAllianz);
    const darkHide = !!this._darkCulled || inStandaloneLounge;
    this.curtMesh.visible = !darkHide && !isImax && !isChanel && !isSphere && !isWonder;
    this.valanceMesh.visible = !darkHide && !isImax && !isChanel && !isSphere && !isWonder;
    const isOpenAir = isFrutiger || isDreamcore || isAgain2016 || isStarWars || isMallsoft || isAllianz || isHogwarts || isStarkLab || isJackRabbit || isCustom;
    if (this.boxShellGroup) this.boxShellGroup.visible = !darkHide && !isSphere && !isOpenAir;
    if (this.openAirHideGroup) this.openAirHideGroup.visible = !darkHide && !isSphere && !isOpenAir;
    if (this.wallPanels) this.wallPanels.visible = !darkHide && !isChanel && !isSphere && !isWonder;
    if (this.chanelGroup) this.chanelGroup.visible = !darkHide && isChanel;
    if (this.hk94Group) this.hk94Group.visible = !darkHide && isHk94;
    if (this.frutigerGroup) this.frutigerGroup.visible = !darkHide && isFrutiger;
    if (this.nostalgiaGroup) this.nostalgiaGroup.visible = !darkHide && isNostalgia;
    if (this.dreamcoreGroup) this.dreamcoreGroup.visible = !darkHide && isDreamcore;
    if (this.y2kGroup) this.y2kGroup.visible = !darkHide && isY2k;
    if (this.y2kFutureGroup) this.y2kFutureGroup.visible = !darkHide && isY2kFuture;
    if (this.starwarsGroup) this.starwarsGroup.visible = !darkHide && isStarWars;
    if (this.dragoninnGroup) this.dragoninnGroup.visible = !darkHide && isDragonInn;
    if (this.mallsoftGroup) this.mallsoftGroup.visible = !darkHide && isMallsoft;
    if (this.twinpeaksGroup) this.twinpeaksGroup.visible = !darkHide && isTwinPeaks;
    if (this.poolcoreGroup) this.poolcoreGroup.visible = !darkHide && isPoolcore;
    if (this.kdept89Group) this.kdept89Group.visible = !darkHide && isKdept89;
    if (this.kmart90Group) this.kmart90Group.visible = !darkHide && isKmart90;
    if (this.again2016Group) this.again2016Group.visible = !darkHide && isAgain2016;
    if (this.wallgirlGroup) this.wallgirlGroup.visible = !darkHide && isWallGirl;
    if (this.allianzGroup) this.allianzGroup.visible = isAllianz;
    if (this.hogwartsGroup) this.hogwartsGroup.visible = !darkHide && isHogwarts;
    if (this.starklabGroup) this.starklabGroup.visible = !darkHide && isStarkLab;
    if (this.jackrabbitGroup) this.jackrabbitGroup.visible = !darkHide && isJackRabbit;
    if (this.customGroup) this.customGroup.visible = !darkHide && isCustom;
    if (this.stepGroup) this.stepGroup.visible = !darkHide && !isAllianz && !isHogwarts && !isStarkLab && !isJackRabbit && !isDreamcore;
    if (this.rearDoorWallGroup) this.rearDoorWallGroup.visible = !darkHide && !isAllianz;
    this._syncVipSeatVisibility();
    if (this.stdArchGroup) this.stdArchGroup.visible = !darkHide && !isChanel && !isSphere && !isWonder;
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
    const inAlOutdoor = isAllianz && this.zone === "lounge";
    const showStandbyScreen = !inAlOutdoor && !inStandaloneLounge;
    if (this.loungeGroup) this.loungeGroup.visible = inStandaloneLounge;
    this.hole.visible = showStandbyScreen;
    this.cssObj.visible = showStandbyScreen;
    if (this.o && this.o.screenEl) this.o.screenEl.style.display = showStandbyScreen ? "" : "none";
    if (this.o && this.o.cssHost) this.o.cssHost.style.display = showStandbyScreen ? "" : "none";
    if (this.beam && (isAllianz || isHogwarts || isStarkLab || isJackRabbit)) this.beam.visible = false;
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

  /** 포스터 액자 슬롯 등록 및 실시간 TMDB 공식 포스터 교체 엔진 */
  _registerPosterFrame(slot, label, zone, artMesh, artMat, defaultTmdbId, defaultTitle, defaultSub, theme = "chanel") {
    const rec = {
      slot, label, zone, theme, mesh: artMesh, artMat,
      defaultTmdbId, defaultTitle, defaultSub,
      tmdbId: defaultTmdbId, title: defaultTitle, sub: defaultSub,
      tex: null,
    };
    this.posterFrames.set(slot, rec);
    this.posterMeshes.push(artMesh);
    this.setPoster(slot, defaultTmdbId, defaultTitle, defaultSub);
  }

  setPoster(slot, tmdbId, title = "", sub = "") {
    if (!this._pendingPosters) this._pendingPosters = {};
    this._pendingPosters[slot] = { tmdb_id: Number(tmdbId) || 0, title, sub };
    const rec = this.posterFrames.get(slot);
    if (!rec) return;
    const tid = Number(tmdbId) > 0 ? Number(tmdbId) : rec.defaultTmdbId;
    const ttl = title || (tid === rec.defaultTmdbId ? rec.defaultTitle : "MOVIE");
    const sb  = sub || (tid === rec.defaultTmdbId ? rec.defaultSub : "");
    rec.tmdbId = tid;
    rec.title = ttl;
    rec.sub = sb;

    if (!this._posterTexLoader) this._posterTexLoader = new THREE.TextureLoader();
    const fallbackTex = makeCanvasTex(512, (g, W, H) => {
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#151417"); bg.addColorStop(1, "#09090b");
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.strokeStyle = "rgba(212,172,106,0.42)"; g.lineWidth = 2;
      g.strokeRect(26, 26, W - 52, H - 52);
      g.textAlign = "center"; g.fillStyle = "#f2ebe0";
      g.font = "800 34px 'Archivo', 'Noto Sans KR', sans-serif";
      g.fillText(String(ttl).slice(0, 22), W / 2, H * 0.48);
      if (sb) {
        g.fillStyle = "#c8a369"; g.font = "600 18px 'Archivo', 'Noto Sans KR', sans-serif";
        g.fillText(String(sb).slice(0, 28), W / 2, H * 0.56);
      }
    }, { w: 512, h: 768, repeat: [1, 1], color: true, aniso: this.maxAniso });

    const setMatTex = (t, inten) => {
      if (rec.tex && rec.tex !== t) { try { rec.tex.dispose(); } catch (_) {} }
      rec.tex = t;
      rec.artMat.color.setHex(0xffffff);
      rec.artMat.map = t;
      rec.artMat.emissiveMap = t;
      rec.artMat.emissiveIntensity = inten;
      rec.artMat.needsUpdate = true;
    };
    setMatTex(fallbackTex, 0.26);

    const loadToken = (rec._tok = (rec._tok || 0) + 1);
    this._posterTexLoader.load(
      `/api/watch/poster/${tid}?lang=ko`,
      (tex) => {
        if (rec._tok !== loadToken) { tex.dispose(); return; }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.maxAniso;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        setMatTex(tex, 0.30);
      },
      undefined,
      () => {}
    );
  }

  applyPostersMap(map) {
    if (!map || typeof map !== "object") return;
    this._pendingPosters = { ...(this._pendingPosters || {}), ...map };
    for (const [slot, rec] of this.posterFrames) {
      const p = map[slot];
      if (p && Number(p.tmdb_id) > 0) {
        this.setPoster(slot, Number(p.tmdb_id), p.title || "", p.sub || "");
      } else {
        this.setPoster(slot, rec.defaultTmdbId, rec.defaultTitle, rec.defaultSub);
      }
    }
  }

  pickPoster(cx, cy) {
    if (!this.posterMeshes.length) return null;
    const rect = this.o.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const active = this.posterMeshes.filter((m) => {
      const slot = m.userData.posterSlot;
      const rec = this.posterFrames.get(slot);
      if (!rec) return false;
      if (rec.zone === "lounge") return this.zone === "lounge";
      return this.zone === "theater" && !!(this.pal && this.pal.chanel);
    });
    if (!active.length) return null;
    const hits = this.raycaster.intersectObjects(active, false);
    if (!hits.length || hits[0].distance > 26) return null;
    const slot = hits[0].object.userData.posterSlot;
    return this.posterFrames.get(slot) || null;
  }

  nearestPosterFrame(maxDist = 6.8) {
    if (!this.posterFrames || !this.posterFrames.size) return null;
    const wp = new THREE.Vector3();
    let best = null, bd = maxDist;
    for (const rec of this.posterFrames.values()) {
      if (rec.zone === "lounge" && this.zone !== "lounge") continue;
      if (rec.zone === "theater") {
        if (this.zone !== "theater") continue;
        if (!(this.pal && this.pal.chanel)) continue;
      }
      rec.mesh.getWorldPosition(wp);
      const d = Math.hypot(wp.x - this.me.x, wp.z - this.me.z);
      if (d < bd) { bd = d; best = rec; }
    }
    return best;
  }

  /** 샤넬 프라이빗 VIP 시네마 전용 3D 건축 (겹침 0% 정렬 · 별빛 천장 26.2m · 네이비 벨벳 패널 · 웜 우드 기둥 · 교체 가능 포스터 4점) */
  /* 모바일 GPU(Adreno/Mali/Apple) 셰이더 컴파일 프리징 방지: 무거운 clearcoat/transmission/sheen 제거 */
  _optimizeMobileMaterials(grp) {
    if (!this.isMobile || !grp) return;
    const seen = new Set();
    grp.traverse((o) => {
      if (!o.material) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (!m || seen.has(m)) continue;
        seen.add(m);
        if (m.isMeshPhysicalMaterial) {
          m.clearcoat = 0;
          m.sheen = 0;
          m.transmission = 0;
          m.iridescence = 0;
          m.ior = 1.4;
          m.needsUpdate = true;
        }
      }
    });
  }

  _disposeGroupResources(grp, kindKey) {
    if (!grp) return;
    const keepTex = new Set([this.glowSpriteTex, this.sconceWashTex, this.beamTex, this.downlightTex, this.subTex, this.vtex, this._aoStripTex]);
    const mats = new Set();
    const texs = new Set();
    const geos = new Set();
    grp.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) {
        const list = Array.isArray(o.material) ? o.material : [o.material];
        list.forEach((m) => {
          if (!m || m === this._aoStripMat) return;
          mats.add(m);
          for (const k of ["map", "normalMap", "roughnessMap", "aoMap", "emissiveMap", "alphaMap", "bumpMap"]) {
            if (m[k] && m[k].isTexture && !keepTex.has(m[k])) texs.add(m[k]);
          }
        });
      }
    });
    if (grp.parent) grp.parent.remove(grp);
    geos.forEach((g0) => { try { g0.dispose(); } catch (_) {} });
    mats.forEach((m0) => { try { m0.dispose(); } catch (_) {} });
    texs.forEach((t0) => { try { t0.dispose(); } catch (_) {} });
    if (kindKey) {
      if (this.wonderLights) this.wonderLights = this.wonderLights.filter((w) => w.kind !== kindKey);
      if (this.wonderFadeMats) this.wonderFadeMats = this.wonderFadeMats.filter((w) => w.kind !== kindKey);
      if (this.dimFixedMats) this.dimFixedMats = this.dimFixedMats.filter((w) => !mats.has(w.m));
    }
  }

  _touchThemeArch(propName, kindKey) {
    if (!this._archLru) this._archLru = [];
    this._archLru = this._archLru.filter((e) => e.prop !== propName);
    this._archLru.push({ prop: propName, kind: kindKey });
    const maxCached = this.isMobile ? 1 : 3;
    while (this._archLru.length > maxCached) {
      const victim = this._archLru.shift();
      if (!victim || victim.prop === propName) continue;
      // 포스터·스피어 비디오 공유 메시는 안전하게 유지하고, 무거운 전용 테마 아키텍처만 VRAM 회수!
      if (victim.prop === "sphereGroup" || victim.prop === "y2kGroup") continue;
      const vg = this[victim.prop];
      if (vg) {
        this._disposeGroupResources(vg, victim.kind);
        this[victim.prop] = null;
        if (victim.prop === "hk94Group") this.hk94Fans = [];
        else if (victim.prop === "y2kFutureGroup") this.y2kFutureOrbs = [];
        else if (victim.prop === "starwarsGroup") this.swBolts = [];
        else if (victim.prop === "mallsoftGroup") { this.mallsoftJets = []; this.mallsoftSprayTex = null; }
        else if (victim.prop === "poolcoreGroup") { this.poolcoreWaterTex = null; this.poolcorePourTex = null; this.poolcoreFlickerLight = null; }
        else if (victim.prop === "frutigerGroup") { this.frutigerBubbles = []; this.frutigerWaterTex = null; this.frutigerWaterNorm = null; if (this.frutigerCausticTex) { this.frutigerCausticTex.dispose(); this.frutigerCausticTex = null; } this.frutigerGrassUniforms = null; }
        else if (victim.prop === "allianzGroup") { this.allianzIntGroup = null; this.allianzExtGroup = null; this._al = null; }
        else if (victim.prop === "hogwartsGroup") { this.hogwartsCandleClusters = []; this.hogwartsFireLights = []; this.hogwartsSkyTex = null; }
        else if (victim.prop === "starklabGroup") { this.starkSpinners = []; this.starkArms = []; this.starkWeldLight = null; this.starkWeldFlare = null; }
        else if (victim.prop === "jackrabbitGroup") { this.jrSputnik = null; this.jrNeonFlicker = null; }
      }
    }
  }

  _ensureThemeArch(pal) {
    if (!pal) return;
    if (pal.custom) {
      if (!this.customGroup) this._buildCustomArchitecture(this.customSpec);
      return;
    }
    if (pal.chanel) {
      if (!this.chanelGroup) this._buildChanelArchitecture();
      this._touchThemeArch("chanelGroup", "chanel");
    } else if (pal.hk94) {
      if (!this.hk94Group) this._buildHk94Architecture();
      this._touchThemeArch("hk94Group", "hk94");
    } else if (pal.y2kFuture) {
      if (!this.y2kFutureGroup) this._buildY2kFutureArchitecture();
      this._touchThemeArch("y2kFutureGroup", "y2kFuture");
    } else if (pal.starwars) {
      if (!this.starwarsGroup) this._buildStarWarsArchitecture();
      this._touchThemeArch("starwarsGroup", "starwars");
    } else if (pal.dragoninn) {
      if (!this.dragoninnGroup) this._buildDragonInnArchitecture();
      this._touchThemeArch("dragoninnGroup", "dragoninn");
    } else if (pal.mallsoft) {
      if (!this.mallsoftGroup) this._buildMallsoftArchitecture();
      this._touchThemeArch("mallsoftGroup", "mallsoft");
    } else if (pal.twinpeaks) {
      if (!this.twinpeaksGroup) this._buildTwinPeaksArchitecture();
      this._touchThemeArch("twinpeaksGroup", "twinpeaks");
    } else if (pal.poolcore) {
      if (!this.poolcoreGroup) this._buildPoolcoreArchitecture();
      this._touchThemeArch("poolcoreGroup", "poolcore");
    } else if (pal.kdept89) {
      if (!this.kdept89Group) this._buildKdept89Architecture();
      this._touchThemeArch("kdept89Group", "kdept89");
    } else if (pal.kmart90) {
      if (!this.kmart90Group) this._buildKmart90Architecture();
      this._touchThemeArch("kmart90Group", "kmart90");
    } else if (pal.sphere) {
      if (!this.sphereGroup) {
        this._buildSphereArchitecture();
        if (this.sphereScreen && this.vtex) {
          this.sphereScreen.material.uniforms.uMap.value = this.vtex;
          this.sphereScreen.material.uniforms.uHasMap.value = 1.0;
        }
        if (this.sphereScreen && this._projFxState) this.setProjectionFx(this._projFxState);
      }
    } else if (pal.frutiger) {
      if (!this.frutigerGroup) this._buildFrutigerArchitecture();
      this._touchThemeArch("frutigerGroup", "frutiger");
    } else if (pal.nostalgia) {
      if (!this.nostalgiaGroup) this._buildNostalgiaArchitecture();
      this._touchThemeArch("nostalgiaGroup", "nostalgia");
    } else if (pal.dreamcore) {
      if (!this.dreamcoreGroup) this._buildDreamcoreArchitecture();
      this._touchThemeArch("dreamcoreGroup", "dreamcore");
    } else if (pal.y2k) {
      if (!this.y2kGroup) this._buildY2kArchitecture();
    } else if (pal.again2016) {
      if (!this.again2016Group) this._buildAgain2016Architecture();
      this._touchThemeArch("again2016Group", "again2016");
    } else if (pal.wallgirl) {
      if (!this.wallgirlGroup) this._buildWallGirlArchitecture();
      this._touchThemeArch("wallgirlGroup", "wallgirl");
    } else if (pal.allianz) {
      if (!this.allianzGroup) this._buildAllianzArchitecture();
      this._touchThemeArch("allianzGroup", "allianz");
    } else if (pal.hogwarts) {
      if (!this.hogwartsGroup) this._buildHogwartsArchitecture();
      this._touchThemeArch("hogwartsGroup", "hogwarts");
    } else if (pal.starklab) {
      if (!this.starklabGroup) this._buildStarkLabArchitecture();
      this._touchThemeArch("starklabGroup", "starklab");
    } else if (pal.jackrabbit) {
      if (!this.jackrabbitGroup) this._buildJackRabbitArchitecture();
      this._touchThemeArch("jackrabbitGroup", "jackrabbit");
    }
  }

  /* ── 신 맵 3종 실사 건축 표면 PBR 프로파일 적용 (광택 에폭시·90s 레트로 카펫·지하철 세라믹 타일) ── */
  _applyShellMaterialProfile(pal) {
    if (typeof document !== "undefined" && document.body) {
      document.body.dataset.wrTheme = this.themeKey || "classic";
    }
    if (!pal || !this.matCarpet || !this.matWall || !this.matCeil || !this.matStage) return;
    const isCh = !!pal.chanel;
    if (this.dirLight) {
      if (pal.frutiger) this.dirLight.position.set(-24, 34, -18);
      else if (pal.again2016) this.dirLight.position.set(-26, 28, -22);
      else if (pal.allianz) this.dirLight.position.set(-54, 62, 34);
      else if (pal.hogwarts) this.dirLight.position.set(-10, 34, -38);
      else if (pal.starklab) this.dirLight.position.set(16, 26, -34);
      else if (pal.jackrabbit) this.dirLight.position.set(0, 26, -2);
      else this.dirLight.position.set(3, 25, -18);
      if (this.renderer && this.renderer.shadowMap) this.renderer.shadowMap.needsUpdate = true;
    }
    if (pal.frutiger) {
      // 오픈 유리 아트리움 테라스: 자연광 IBL 반사를 받는 아쿠아-테라조 석재 바닥 (천장 점광원 0%)
      this.matCarpet.color.setHex(0xedf8fb);
      this.matCarpet.roughness = 0.22;
      this.matCarpet.metalness = 0.04;
      this.matCarpet.envMapIntensity = 1.15;
      this.matCarpet.normalScale.set(0.58, 0.58);
      this.matCarpet.aoMapIntensity = 0.62;

      // 하단 뒷벽 기단부(라운지 연결부)만 깔끔한 밝은 아쿠아-화이트 스톤 마감
      this.matWall.color.setHex(0xdff4f8);
      this.matWall.roughness = 0.30;
      this.matWall.metalness = 0.03;
      this.matWall.clearcoat = 0.45;
      this.matWall.clearcoatRoughness = 0.18;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.95;
      this.matWall.normalScale.set(0.42, 0.42);
      this.matWall.aoMapIntensity = 0.52;

      this.matCeil.color.setHex(0xd4eef5);
      this.matCeil.roughness = 0.28;
      this.matCeil.metalness = 0.03;
      this.matCeil.envMapIntensity = 0.90;
      this.matCeil.normalScale.set(0.32, 0.32);

      this.matStage.color.setHex(0xedf8fb);
      this.matStage.roughness = 0.20;
      this.matStage.metalness = 0.04;
      this.matStage.envMapIntensity = 1.25;
    } else if (pal.nostalgia) {
      // 폐장 후 오래된 복합상가·놀이방: 낡은 왁스 체크 비닐 바닥 + 어두운 슬레이트 회벽 (스팟 아래만 희미하게 번들거림!)
      this.matCarpet.color.setHex(0xe8e4dc);
      this.matCarpet.roughness = 0.42;
      this.matCarpet.metalness = 0.03;
      this.matCarpet.envMapIntensity = 0.55;
      this.matCarpet.normalScale.set(0.75, 0.75);
      this.matCarpet.aoMapIntensity = 0.0;

      this.matWall.color.setHex(0x3a3630);
      this.matWall.roughness = 0.88;
      this.matWall.metalness = 0.01;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.14;
      this.matWall.normalScale.set(0.28, 0.28);
      this.matWall.aoMapIntensity = 0.0;

      this.matCeil.color.setHex(0x181816);
      this.matCeil.roughness = 0.95;
      this.matCeil.metalness = 0.0;
      this.matCeil.envMapIntensity = 0.08;
      this.matCeil.normalScale.set(0.65, 0.65);

      this.matStage.color.setHex(0xd8d4cc);
      this.matStage.roughness = 0.44;
      this.matStage.metalness = 0.03;
      this.matStage.envMapIntensity = 0.48;
    } else if (pal.dreamcore) {
      // 드림코어 오픈 무한 초원: 객석 계단 바닥까지 잔디가 그대로 이어지는 초현실 무광 메도우 + 흐린 무광 백색 회벽!
      this.matCarpet.color.setHex(0xffffff);
      this.matCarpet.roughness = 0.96;
      this.matCarpet.metalness = 0.0;
      this.matCarpet.envMapIntensity = 0.30;
      this.matCarpet.normalScale.set(1.05, 1.05);
      this.matCarpet.aoMapIntensity = 0.0;

      this.matWall.color.setHex(0xf2eff6);
      this.matWall.roughness = 0.88;
      this.matWall.metalness = 0.0;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.32;
      this.matWall.normalScale.set(0.42, 0.42);
      this.matWall.aoMapIntensity = 0.0;

      this.matCeil.color.setHex(0xc8c2d8);
      this.matCeil.roughness = 0.95;
      this.matCeil.metalness = 0.0;
      this.matCeil.envMapIntensity = 0.25;
      this.matCeil.normalScale.set(0.15, 0.15);

      this.matStage.color.setHex(0xffffff);
      this.matStage.roughness = 0.96;
      this.matStage.metalness = 0.0;
      this.matStage.envMapIntensity = 0.30;
    } else if (pal.y2k) {
      // 2000s 소녀소녀 소프트걸 · 코케트 룸: 파스텔 베이비핑크 깅엄 체크 패브릭 벽지 + 밀키 블러시 플러시 카펫 + 크림-핑크 천장!
      this.matCarpet.color.setHex(0xf7eaf0);
      this.matCarpet.roughness = 0.92;
      this.matCarpet.metalness = 0.0;
      this.matCarpet.envMapIntensity = 0.24;
      this.matCarpet.normalScale.set(0.85, 0.85);
      this.matCarpet.aoMapIntensity = 0.62;

      // 2000s 파스텔 베이비핑크 실크-린넨 엠보 벽지 (선명한 패브릭 직조 노멀 + 새틴 실크 광택 + 미세 음영 AO!)
      this.matWall.color.setHex(0xffffff);
      this.matWall.roughness = 0.74;
      this.matWall.metalness = 0.0;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.48;
      this.matWall.sheenRoughness = 0.52;
      if (this.matWall.sheenColor) this.matWall.sheenColor.setHex(0xffeaf6);
      this.matWall.envMapIntensity = 0.48;
      this.matWall.normalScale.set(1.28, 1.28);
      this.matWall.aoMapIntensity = 0.62;

      this.matCeil.color.setHex(0xf2dfe8);
      this.matCeil.roughness = 0.88;
      this.matCeil.metalness = 0.0;
      this.matCeil.envMapIntensity = 0.32;
      this.matCeil.normalScale.set(0.32, 0.32);

      this.matStage.color.setHex(0xf4e4ec);
      this.matStage.roughness = 0.90;
      this.matStage.metalness = 0.0;
      this.matStage.envMapIntensity = 0.26;
    } else if (pal.again2016) {
      // AGAIN 2016 (흐린 봄 오후 거리 중정): 낡은 회색 보도블록 바닥 + 바랜 베이지 석재 파사드!
      this.matCarpet.color.setHex(0xe8e4dc);
      this.matCarpet.roughness = 0.86;
      this.matCarpet.metalness = 0.01;
      this.matCarpet.envMapIntensity = 0.34;
      this.matCarpet.normalScale.set(0.82, 0.82);
      this.matCarpet.aoMapIntensity = 0.62;

      this.matWall.color.setHex(0xe2d8c6);
      this.matWall.roughness = 0.88;
      this.matWall.metalness = 0.0;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.24;
      this.matWall.normalScale.set(1.10, 1.10);
      this.matWall.aoMapIntensity = 0.78;

      this.matCeil.color.setHex(0xe4e0d4);
      this.matCeil.roughness = 0.92;
      this.matCeil.metalness = 0.0;
      this.matCeil.envMapIntensity = 0.24;
      this.matCeil.normalScale.set(0.2, 0.2);

      this.matStage.color.setHex(0xe4e0d8);
      this.matStage.roughness = 0.86;
      this.matStage.metalness = 0.01;
      this.matStage.envMapIntensity = 0.34;
    } else if (pal.hk94) {
      this.matCarpet.color.setHex(0xd4ded8);
      this.matCarpet.roughness = 0.34;
      this.matCarpet.metalness = 0.05;
      this.matCarpet.envMapIntensity = 1.10;
      this.matCarpet.normalScale.set(0.95, 0.95);
      this.matCarpet.aoMapIntensity = 0.65;

      this.matWall.color.setHex(0xd0c8b8);
      this.matWall.roughness = 0.86;
      this.matWall.metalness = 0.0;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.44;
      this.matWall.normalScale.set(1.16, 1.16);
      this.matWall.aoMapIntensity = 0.62;
    } else if (pal.y2kFuture) {
      this.matCarpet.color.setHex(0xd6e4f2);
      this.matCarpet.roughness = 0.24;
      this.matCarpet.metalness = 0.16;
      this.matCarpet.envMapIntensity = 1.42;
      this.matCarpet.normalScale.set(0.55, 0.55);
      this.matCarpet.aoMapIntensity = 0.40;

      this.matWall.color.setHex(0xd8e4f0);
      this.matWall.roughness = 0.28;
      this.matWall.metalness = 0.58;
      this.matWall.clearcoat = 0.35;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 1.48;
      this.matWall.normalScale.set(0.75, 0.75);
      this.matWall.aoMapIntensity = 0.45;
    } else if (pal.starwars) {
      // 스타워즈 제국 함교: 궤도 푸른 빛이 길게 반사되는 흑요석 유광 메탈 데크 바닥
      this.matCarpet.color.setHex(0xc8d8ea);
      this.matCarpet.roughness = 0.16;
      this.matCarpet.metalness = 0.32;
      this.matCarpet.envMapIntensity = 1.65;
      this.matCarpet.normalScale.set(0.55, 0.55);
      this.matCarpet.aoMapIntensity = 0.45;

      this.matWall.color.setHex(0x161d28);
      this.matWall.roughness = 0.36;
      this.matWall.metalness = 0.68;
      this.matWall.clearcoat = 0.25;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 1.15;
    } else if (pal.dragoninn) {
      // 안녕 용문객잔 (복화대희원): 빗물 습기 찬 낡은 테라조 바닥 + 세월이 밴 회청록 회반죽 벽체
      this.matCarpet.color.setHex(0xcfdad6);
      this.matCarpet.roughness = 0.36;
      this.matCarpet.metalness = 0.04;
      this.matCarpet.envMapIntensity = 1.05;
      this.matCarpet.normalScale.set(0.90, 0.90);
      this.matCarpet.aoMapIntensity = 0.65;

      this.matWall.color.setHex(0xc2c6be);
      this.matWall.roughness = 0.90;
      this.matWall.metalness = 0.0;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.38;
      this.matWall.normalScale.set(1.18, 1.18);
      this.matWall.aoMapIntensity = 0.72;
    } else if (pal.mallsoft) {
      // 1988 석양 몰소프트 실사: 묵직한 브릭-테라코타 왁스 타일 반사
      this.matCarpet.color.setHex(0xdcbcb6);
      this.matCarpet.roughness = 0.26;
      this.matCarpet.metalness = 0.05;
      this.matCarpet.envMapIntensity = 1.38;
      this.matCarpet.normalScale.set(0.88, 0.88);
      this.matCarpet.aoMapIntensity = 0.72;

      this.matWall.color.setHex(0xb8968e);
      this.matWall.roughness = 0.86;
      this.matWall.metalness = 0.0;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.36;
    } else if (pal.twinpeaks) {
      // 트윈 픽스 레드 룸(블랙 롯지): 왁스 광택 쉐브론 지그재그 바닥 + 깊은 진홍 벨벳 벽체!
      this.matCarpet.color.setHex(0xf0e4d8);
      this.matCarpet.roughness = 0.28;
      this.matCarpet.metalness = 0.04;
      this.matCarpet.envMapIntensity = 1.24;
      this.matCarpet.normalScale.set(0.72, 0.72);
      this.matCarpet.aoMapIntensity = 0.62;

      this.matWall.color.setHex(0xd8b4b8);
      this.matWall.roughness = 0.90;
      this.matWall.metalness = 0.0;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.82;
      if (this.matWall.sheenColor) this.matWall.sheenColor.setHex(0xa81622);
      this.matWall.envMapIntensity = 0.34;
      this.matWall.normalScale.set(1.35, 1.35);
    } else if (pal.poolcore) {
      // 풀코어: 반짝임(스파클링) 완전 차단 — 매트-새틴 습기 도자기 타일 벽 + 수중 청록 바닥!
      this.matCarpet.color.setHex(0xc8e4e2);
      this.matCarpet.roughness = 0.36;
      this.matCarpet.metalness = 0.02;
      this.matCarpet.envMapIntensity = 0.72;
      this.matCarpet.normalScale.set(0.50, 0.50);
      this.matCarpet.aoMapIntensity = 0.75;

      this.matWall.color.setHex(0xb8cccb);
      this.matWall.roughness = 0.48;
      this.matWall.metalness = 0.01;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.55;
      this.matWall.normalScale.set(0.42, 0.42);
    } else if (pal.kdept89) {
      // 1989 한국 백화점: 에이징 연민트-아이보리 테라조 반사 + 베이지 트래버틴 석재 벽체
      this.matCarpet.color.setHex(0xdfe4dc);
      this.matCarpet.roughness = 0.26;
      this.matCarpet.metalness = 0.04;
      this.matCarpet.envMapIntensity = 1.15;
      this.matCarpet.normalScale.set(0.55, 0.55);
      this.matCarpet.aoMapIntensity = 0.68;

      this.matWall.color.setHex(0xc8c2b4);
      this.matWall.roughness = 0.68;
      this.matWall.metalness = 0.01;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.42;
      this.matWall.normalScale.set(0.95, 0.95);
    } else if (pal.kmart90) {
      // 1990s 한국 창고형 마트: 에폭시 폴리싱 콘크리트 바닥 + 시멘트 블록(Cinderblock) 창고 외벽!
      this.matCarpet.color.setHex(0xd4dad6);
      this.matCarpet.roughness = 0.28;
      this.matCarpet.metalness = 0.04;
      this.matCarpet.envMapIntensity = 1.08;
      this.matCarpet.normalScale.set(0.45, 0.45);
      this.matCarpet.aoMapIntensity = 0.64;

      this.matWall.color.setHex(0xb8bebc);
      this.matWall.roughness = 0.88;
      this.matWall.metalness = 0.0;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.26;
      this.matWall.normalScale.set(1.18, 1.18);

      this.matCeil.color.setHex(0x16221e);
      this.matCeil.roughness = 0.90;
      this.matCeil.metalness = 0.05;
      this.matCeil.envMapIntensity = 0.30;
      this.matCeil.normalScale.set(0.55, 0.55);

      this.matStage.color.setHex(0xc8dad2);
    } else if (pal.wallgirl) {
      // 벽지 언니 코어(2000s 롯데리아 벽지녀): 4면 벽 전체를 빈틈없이 채우는 유광 아크릴 벽지녀 벽화 + 크림 포세린 바닥!
      this.matCarpet.color.setHex(0xf4eee4);
      this.matCarpet.roughness = 0.28;
      this.matCarpet.metalness = 0.03;
      this.matCarpet.envMapIntensity = 0.82;
      this.matCarpet.normalScale.set(0.55, 0.55);
      this.matCarpet.aoMapIntensity = 0.55;

      this.matWall.color.setHex(0xffffff);
      this.matWall.roughness = 0.14;
      this.matWall.metalness = 0.04;
      this.matWall.clearcoat = 1.0;
      this.matWall.clearcoatRoughness = 0.06;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 1.32;
      this.matWall.normalScale.set(0.85, 0.85);
      this.matWall.aoMapIntensity = 0.62;

      this.matCeil.color.setHex(0xeae2d8);
      this.matCeil.roughness = 0.88;
      this.matCeil.metalness = 0.02;
      this.matCeil.envMapIntensity = 0.28;
      this.matCeil.normalScale.set(0.45, 0.45);

      this.matStage.color.setHex(0xf0e8dc);
      this.matStage.roughness = 0.28;
      this.matStage.metalness = 0.03;
      this.matStage.envMapIntensity = 0.88;
    } else {
      this.matCarpet.color.setHex(isCh ? 0xffffff : pal.carpet);
      this.matCarpet.roughness = 0.94;
      this.matCarpet.metalness = 0.01;
      this.matCarpet.envMapIntensity = 0.24;
      this.matCarpet.normalScale.set(0.95, 0.95);
      this.matCarpet.aoMapIntensity = 0.72;

      this.matWall.color.setHex(isCh ? 0xffffff : pal.wall);
      this.matWall.roughness = 0.88;
      this.matWall.metalness = 0.02;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.42;
      this.matWall.envMapIntensity = 0.36;
      this.matWall.normalScale.set(1.38, 1.38);
      this.matWall.aoMapIntensity = 0.90;

      this.matCeil.color.setHex(isCh ? 0xffffff : 0x7a7e88);
      this.matCeil.roughness = 0.94;
      this.matCeil.metalness = 0.04;
      this.matCeil.envMapIntensity = 0.22;
      this.matCeil.normalScale.set(1.15, 1.15);

      this.matStage.color.setHex(isCh ? 0xffffff : pal.stage);
      this.matStage.roughness = isCh ? 0.92 : 0.46;
      this.matStage.metalness = isCh ? 0.02 : 0.08;
      this.matStage.envMapIntensity = isCh ? 0.26 : 0.72;
    }
    this.matCarpet.needsUpdate = true;
    this.matWall.needsUpdate = true;
    this.matCeil.needsUpdate = true;
    this.matStage.needsUpdate = true;
  }

  /* ── 실사 접촉 그림자(Ambient Occlusion) 띠 헬퍼 — 벽/바닥/기둥 경계의 붕 뜬 느낌 완전 제거! ── */
  _getAoStripMat() {
    if (!this._aoStripMat) {
      const t = makeCanvasTex(128, (c, w, h) => {
        const g = c.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0.0, "rgba(0,0,0,0.62)");
        g.addColorStop(0.28, "rgba(0,0,0,0.26)");
        g.addColorStop(0.70, "rgba(0,0,0,0.06)");
        g.addColorStop(1.0, "rgba(0,0,0,0.0)");
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }, { color: false, aniso: 2 });
      this._aoStripMat = new THREE.MeshBasicMaterial({
        map: t, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide,
      });
    }
    return this._aoStripMat;
  }

  /* ── 실사 브러시드 스테인리스 지하철 벤치 (레퍼런스 1·2번 드림코어 시그니처!) ── */
  _makeStainlessBench(metalMat, width = 3.2) {
    const grp = new THREE.Group();
    // 벽면 브래킷 + 유려한 벤치 좌판 + 등받이 + 3열 슬랫
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, width), metalMat);
    seat.position.set(0.32, 0.48, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, width), metalMat);
    back.position.set(0.06, 0.74, 0);
    back.rotation.z = -0.10;
    grp.add(seat, back);
    for (const lz of [-width * 0.38, 0, width * 0.38]) {
      const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.48, 10), metalMat);
      legF.position.set(0.54, 0.24, lz);
      const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.48, 10), metalMat);
      legB.position.set(0.10, 0.24, lz);
      grp.add(legF, legB);
    }
    // 바닥 접촉 그림자
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.85, width + 0.3), this._getAoStripMat());
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(0.36, 0.015, 0);
    grp.add(sh);
    return grp;
  }

  /* ── 발광 LED 표지판 (EXIT / 비상구 / NEXT TRAIN 도트매트릭스) ── */
  _makeNeonSign(text, { w = 1.6, h = 0.48, bg = "#0b080a", fg = "#ff3b30", glow = "#ff2d20", dotMatrix = false } = {}) {
    const tex = makeCanvasTex(512, (c, cw, ch) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, cw, ch);
      c.strokeStyle = "rgba(255,255,255,0.22)";
      c.lineWidth = 6;
      c.strokeRect(6, 6, cw - 12, ch - 12);
      c.shadowColor = glow;
      c.shadowBlur = 22;
      c.fillStyle = fg;
      c.font = (dotMatrix ? "700 72px 'Courier New', monospace" : "900 84px 'Noto Sans KR', sans-serif");
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(text, cw / 2, ch / 2 + 2);
      if (dotMatrix) {
        c.shadowBlur = 0;
        c.fillStyle = "rgba(0,0,0,0.38)";
        for (let x = 0; x < cw; x += 8) c.fillRect(x, 0, 2, ch);
        for (let y = 0; y < ch; y += 8) c.fillRect(0, y, cw, 2);
      }
    }, { color: true, aniso: 4, w: 512, h: Math.round(512 * (h / w)) });
    const mat = new THREE.MeshStandardMaterial({
      map: tex, color: 0xffffff, emissive: new THREE.Color(fg), emissiveMap: tex, emissiveIntensity: 1.45,
      roughness: 0.24, metalness: 0.15, transparent: true, opacity: 1.0,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), mat);
    return { mesh: box, mat };
  }

  /* ── 실제 영화 포스터(/api/watch/poster/{tmdbId})를 실사 라이트박스 머티리얼에 비동기 적용 (클립아트 0%) ── */
  _bindRealPoster(mat, tmdbId) {
    if (!mat || !tmdbId) return;
    const loader = this._posterTexLoader || (this._posterTexLoader = new THREE.TextureLoader());
    loader.load(
      `/api/watch/poster/${tmdbId}?lang=ko&sz=w500`,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.maxAniso;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        mat.map = tex;
        mat.emissiveMap = tex;
        mat.needsUpdate = true;
      },
      undefined,
      () => {},
    );
  }

  /* ── 신 맵 1: 프루티거 에어로 — 실사 건축 오픈 글래스 컨서버토리 · 자연광 초원 & 터콰이즈 라군 · 브러시드 알루미늄 더블트러스 · 광학 유리 물방울 ── */
  _buildFrutigerArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const midZ = (ROOM.zMax + ROOM.zMin) / 2;
    const yF = LOUNGE_FLOOR_Y;

    // 1. 360° 맑고 푸른 하늘 · 흰 뭉게구름 스카이 돔
    const skyTex = loadPbrTex(W + "fa_skydome_360.webp", { repeat: [1, 1], color: true, aniso });
    skyTex.wrapS = THREE.RepeatWrapping;
    skyTex.wrapT = THREE.ClampToEdgeWrapping;
    const skyDomeMat = new THREE.MeshBasicMaterial({
      map: skyTex, color: 0xffffff, side: THREE.BackSide, fog: false, depthWrite: false,
    });
    this.dimFixedMats.push({ m: skyDomeMat, base: new THREE.Color(0xffffff) });
    this.wonderFadeMats.push({ m: skyDomeMat, base: 1.0, kind: "frutiger" });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(185, 48, 32), skyDomeMat);
    skyDome.position.set(0, 6.0, 4.0);
    g.add(skyDome);

    // 2. 신비로운 수중 커스틱(Water Caustic) 빛결 캔버스 텍스처 생성 (바닥·곡면 벽에 일렁이는 물결 빛!)
    const makeCausticTex = () => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 256;
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, 256, 256);
      // 겹치는 부드러운 원형/타원 수중 굴절 광원 패턴
      for (let i = 0; i < 42; i++) {
        const cx = ((i * 73) % 256);
        const cy = ((i * 137) % 256);
        const r = 18 + (i % 5) * 9;
        for (const ox of [-256, 0, 256]) {
          for (const oy of [-256, 0, 256]) {
            const gr = ctx.createRadialGradient(cx + ox, cy + oy, r * 0.45, cx + ox, cy + oy, r);
            gr.addColorStop(0.0, "rgba(0,0,0,0)");
            gr.addColorStop(0.72, "rgba(110,235,255,0.22)");
            gr.addColorStop(0.88, "rgba(215,252,255,0.42)");
            gr.addColorStop(1.0, "rgba(0,0,0,0)");
            ctx.fillStyle = gr;
            ctx.beginPath();
            ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      const tx = new THREE.CanvasTexture(cv);
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
      tx.repeat.set(5, 7);
      return tx;
    };
    const causticTex = makeCausticTex();
    this.frutigerCausticTex = causticTex;
    const causticOverlayMat = new THREE.MeshBasicMaterial({
      map: causticTex, color: 0x8ef2ff, transparent: true, opacity: 0.24,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.wonderFadeMats.push({ m: causticOverlayMat, base: 0.24, kind: "frutiger" });

    // 3. 핵심 포토리얼리스틱 프루티거 에어로 재질 팔레트
    const glossWhiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7fcff, roughness: 0.06, metalness: 0.03,
      clearcoat: 1.0, clearcoatRoughness: 0.025, envMapIntensity: 1.72,
    });
    const glossAquaWallMat = new THREE.MeshPhysicalMaterial({
      color: 0x1ea8ec, roughness: 0.07, metalness: 0.04,
      clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.68,
    });
    const glossLimeMat = new THREE.MeshPhysicalMaterial({
      color: 0x76e038, roughness: 0.08, metalness: 0.03,
      clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.50,
    });
    const acrylicBlueMat = new THREE.MeshPhysicalMaterial({
      color: 0x1eb8ff, emissive: 0x064c7a, emissiveIntensity: 0.34,
      roughness: 0.04, metalness: 0.04,
      clearcoat: 1.0, clearcoatRoughness: 0.02, iridescence: 0.45, iridescenceIOR: 1.33,
      transparent: true, opacity: 0.62, envMapIntensity: 2.1,
    });
    const satinChromeMat = new THREE.MeshStandardMaterial({
      color: 0xeef7ff, roughness: 0.10, metalness: 0.96, envMapIntensity: 1.70,
    });
    const cyanHaloMat = new THREE.MeshStandardMaterial({
      color: 0x9cf4ff, emissive: 0x38d8ff, emissiveIntensity: 1.65,
      roughness: 0.12, metalness: 0.08,
    });
    const limeHaloMat = new THREE.MeshStandardMaterial({
      color: 0xbaff6e, emissive: 0x6ae830, emissiveIntensity: 1.35,
      roughness: 0.14, metalness: 0.06,
    });
    const cobaltOrbMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c66f5, emissive: 0x0a4ad8, emissiveIntensity: 0.95,
      roughness: 0.04, metalness: 0.08, clearcoat: 1.0, envMapIntensity: 2.2,
    });
    const emeraldOrbMat = new THREE.MeshPhysicalMaterial({
      color: 0x22d864, emissive: 0x14a848, emissiveIntensity: 0.85,
      roughness: 0.04, metalness: 0.08, clearcoat: 1.0, envMapIntensity: 2.1,
    });
    const aeroGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xb2f2ff, roughness: 0.02, metalness: 0.04,
      clearcoat: 1.0, clearcoatRoughness: 0.02, iridescence: 0.50, iridescenceIOR: 1.33,
      envMapIntensity: 2.1, transparent: true, opacity: 0.20, depthWrite: false, side: THREE.DoubleSide,
    });
    const glossyFloorMat = new THREE.MeshPhysicalMaterial({
      color: 0xedf9ff,
      map: loadPbrTex(W + "fa_floor_albedo.webp", { repeat: [8, 12], color: true, aniso }),
      roughnessMap: loadPbrTex(W + "fa_resin_rough.webp", { repeat: [8, 12], color: false, aniso }),
      roughness: 0.06, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.85,
    });
    this.wonderFadeMats.push(
      { m: aeroGlassMat, base: 0.20, kind: "frutiger" },
      { m: acrylicBlueMat, base: 0.62, baseEmissive: 0.34, kind: "frutiger" },
      { m: cyanHaloMat, base: 1.0, baseEmissive: 1.65, kind: "frutiger" },
      { m: limeHaloMat, base: 1.0, baseEmissive: 1.35, kind: "frutiger" },
      { m: cobaltOrbMat, base: 1.0, baseEmissive: 0.95, kind: "frutiger" },
      { m: emeraldOrbMat, base: 1.0, baseEmissive: 0.85, kind: "frutiger" },
    );

    // 4. 실내 바닥 위 수중 커스틱 일렁임 레이어 (ss_1e361f6e 레퍼런스!)
    const floorCaustic = new THREE.Mesh(new THREE.PlaneGeometry(wallW - 1.2, ROOM.zMax - ROOM.zMin - 2.0), causticOverlayMat);
    floorCaustic.rotation.x = -Math.PI / 2;
    floorCaustic.position.set(0, yF + 0.022, midZ);
    g.add(floorCaustic);

    // 5. ★ 오가닉 유광 화이트 + 아쿠아 블루 천장 캐노피 & 3대 발광 타원 스카이라이트 + 플로팅 헤일로 링! ★
    //    (레퍼런스 3·6·8번: 구름 낀 푸른 하늘이 뚫려 보이는 유광 화이트 돔 천장 + 매달린 빛의 고리들!)
    const ceilY = yF + 14.2;
    // 천장 좌·우·전방·후방 유광 화이트 오가닉 쉘 (중앙은 하늘이 시원하게 뚫린 거대 타원 스카이라이트!)
    for (const sx of [-1, 1]) {
      const sideCeil = new THREE.Mesh(makeBeveledPadGeo(7.6, 52.0, 0.55, 2.2, 0.14, 10), glossWhiteMat);
      sideCeil.position.set(sx * (ROOM.xMax - 3.6), ceilY, midZ);
      g.add(sideCeil);
      // 천장 안쪽 아쿠아 블루 글로스 리본 띠
      const blueRib = new THREE.Mesh(makeBeveledPadGeo(1.8, 48.0, 0.24, 0.8, 0.06, 8), glossAquaWallMat);
      blueRib.position.set(sx * (ROOM.xMax - 7.1), ceilY - 0.18, midZ);
      g.add(blueRib);
    }
    // 중앙 3개의 거대한 발광 타원형 스카이라이트 링 + 매달린 플로팅 시안/화이트 헤일로 링 샹들리에!
    [-10.5, 4.5, 19.5].forEach((sz, idx) => {
      const skyRing = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.36, 16, 48), glossWhiteMat);
      skyRing.rotation.x = Math.PI / 2;
      skyRing.scale.set(1.22, 0.82, 1.0);
      skyRing.position.set(0, ceilY - 0.05, sz);
      const skyGlow = new THREE.Mesh(new THREE.TorusGeometry(6.48, 0.09, 10, 48), idx === 1 ? limeHaloMat : cyanHaloMat);
      skyGlow.rotation.x = Math.PI / 2;
      skyGlow.scale.set(1.22, 0.82, 1.0);
      skyGlow.position.set(0, ceilY - 0.18, sz);
      g.add(skyRing, skyGlow);

      // 스카이라이트 아래로 길게 내려오는 신비로운 플로팅 빛의 고리 2단 (ss_1e361f6e!)
      for (let hi = 0; hi < 2; hi++) {
        const hr = 2.8 + hi * 1.45;
        const hy = ceilY - 2.6 - hi * 1.35;
        const halo = new THREE.Mesh(new THREE.TorusGeometry(hr, 0.055, 10, 40), hi === 0 ? cyanHaloMat : glossWhiteMat);
        halo.rotation.x = Math.PI / 2 + (hi === 0 ? 0.06 : -0.05);
        halo.position.set((hi === 0 ? -0.9 : 0.9) * (idx === 1 ? -1 : 1), hy, sz + (hi === 0 ? -0.6 : 0.7));
        g.add(halo);
      }
    });

    // 6. ★ 좌·우 오가닉 곡면 파빌리온 벽체 + 대형 산호초 아쿠아리움 창 + 발광 코발트/에메랄드 오브 니치! ★
    //    (중앙 z = 2.0..10.0 구간은 야외 블리스 초원으로 걸어 나가는 대형 아치형 출입구로 100% 개방!)
    const reefTex = loadPbrTex(W + "dc_aquarium_real.webp", { repeat: [1, 1], color: true, aniso });
    const reefMat = new THREE.MeshStandardMaterial({
      map: reefTex, color: 0x34788c, emissive: 0x38d8ff, emissiveMap: reefTex, emissiveIntensity: 1.08,
      roughness: 0.14, metalness: 0.0, transparent: true, opacity: 1.0,
    });
    this.wonderFadeMats.push({ m: reefMat, base: 1.0, baseEmissive: 1.08, kind: "frutiger" });

    for (const sx of [-1, 1]) {
      const wx = sx * (ROOM.xMax - 0.45);
      // 6-A) 전방 대형 파노라마 산호초 아쿠아리움 벽면 (z = -18.5 .. -2.5) — 레퍼런스 3·8번!
      const aqGroup = new THREE.Group();
      const aqFrame = new THREE.Mesh(makeBeveledPadGeo(1.15, 15.2, 6.4, 1.4, 0.24, 12), glossWhiteMat);
      aqFrame.position.set(0, 0, 0);
      const aqTrim = new THREE.Mesh(makeBeveledPadGeo(1.26, 13.6, 4.8, 1.1, 0.12, 10), glossAquaWallMat);
      aqTrim.position.set(0, 0.8, 0);
      const aqWater = new THREE.Mesh(new THREE.BoxGeometry(1.32, 4.35, 12.9), reefMat);
      aqWater.position.set(0, 3.0, 0);
      const aqGlowBar = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 13.2), cyanHaloMat);
      aqGlowBar.position.set(0, 0.78, 0);
      aqGroup.add(aqFrame, aqTrim, aqWater, aqGlowBar);
      aqGroup.position.set(wx, yF, -10.5);
      g.add(aqGroup);

      // 아쿠아리움 앞 곡선 단차(ss_1e361f6e)
      const aqStep = new THREE.Mesh(makeBeveledPadGeo(1.6, 14.4, 0.24, 0.55, 0.06, 10), glossWhiteMat);
      aqStep.position.set(sx * (ROOM.xMax - 1.55), yF, -10.5);
      g.add(aqStep);

      // 6-B) 후방 오가닉 곡면 화이트 벽체 + 발광 코발트/에메랄드 유리 오브 니치 6구 (d71b6984 레퍼런스!)
      const nicheWall = new THREE.Mesh(makeBeveledPadGeo(1.05, 15.4, 8.2, 1.2, 0.22, 10), glossWhiteMat);
      nicheWall.position.set(wx, yF, 18.8);
      g.add(nicheWall);
      const nicheCoords = [
        [13.4, 2.2, 0], [16.6, 2.2, 1], [19.8, 2.2, 0], [23.0, 2.2, 1],
        [15.0, 4.8, 1], [18.2, 4.8, 0], [21.4, 4.8, 1],
      ];
      nicheCoords.forEach(([nz, ny, isGreen]) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.12, 12, 28), isGreen ? glossLimeMat : glossAquaWallMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(sx * (ROOM.xMax - 0.98), yF + ny, nz);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), isGreen ? emeraldOrbMat : cobaltOrbMat);
        orb.position.set(sx * (ROOM.xMax - 0.92), yF + ny, nz);
        g.add(ring, orb);
      });

      // 6-C) 중앙 야외 출입 대형 오가닉 아치 포털 (z = 2.0 .. 10.0) -> 밖으로 바로 걸어 나감!
      const portalArch = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.42, 14, 36, Math.PI), glossWhiteMat);
      portalArch.rotation.y = Math.PI / 2;
      portalArch.position.set(wx, yF + 3.6, 6.0);
      const portalGlow = new THREE.Mesh(new THREE.TorusGeometry(3.88, 0.07, 10, 36, Math.PI), cyanHaloMat);
      portalGlow.rotation.y = Math.PI / 2;
      portalGlow.position.set(wx, yF + 3.6, 6.0);
      g.add(portalArch, portalGlow);

      // 좌·우 야외 연결 유리 보드워크 브리지 (x = ±19.6 -> ±45.5, z = 6.0)
      const brLen = 26.5;
      const brX = sx * (ROOM.xMax + brLen * 0.5 - 0.2);
      const brDeck = new THREE.Mesh(makeBeveledPadGeo(brLen, 6.8, 0.28, 0.18, 0.03, 8), glossyFloorMat);
      brDeck.position.set(brX, yF - 0.26, 6.0);
      const brG1 = new THREE.Mesh(new THREE.BoxGeometry(brLen - 0.4, 0.05, 0.07), cyanHaloMat);
      brG1.position.set(brX, yF + 0.02, 2.68);
      const brG2 = brG1.clone(); brG2.position.z = 9.32;
      g.add(brDeck, brG1, brG2);
    }

    // 후면 대형 파노라마 오픈 아치 + 야외 블리스 초원 연결 메인 유리 브리지 (z = 28.8 -> 45.5)
    const rearArch = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.44, 14, 36, Math.PI), glossWhiteMat);
    rearArch.position.set(0, yF + 3.8, ROOM.zMax - 0.2);
    const rearGlow = new THREE.Mesh(new THREE.TorusGeometry(4.26, 0.075, 10, 36, Math.PI), cyanHaloMat);
    rearGlow.position.set(0, yF + 3.8, ROOM.zMax - 0.2);
    const rearBrLen = 17.5;
    const rearBrZ = ROOM.zMax + rearBrLen * 0.5 - 0.3;
    const rearBrDeck = new THREE.Mesh(makeBeveledPadGeo(8.6, rearBrLen, 0.28, 0.20, 0.03, 8), glossyFloorMat);
    rearBrDeck.position.set(0, yF - 0.26, rearBrZ);
    const rearBrG1 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, rearBrLen - 0.4), cyanHaloMat);
    rearBrG1.position.set(-4.22, yF + 0.02, rearBrZ);
    const rearBrG2 = rearBrG1.clone(); rearBrG2.position.x = 4.22;
    g.add(rearArch, rearGlow, rearBrDeck, rearBrG1, rearBrG2);

    // 7. ★ 시그니처 프루티거 에어로 라운지 오브제: 투명 아크릴 블루 곡선 소파 + 발광 타원 테이블 + 매달린 투명 버블 체어! ★
    //    (레퍼런스 1·6번: 투명 시안 아크릴 라운지 + 공중에 매달린 투명 구형 버블 체어 4기!)
    for (const sx of [-1, 1]) {
      // 좌·우 뒤쪽 코너(x = ±14.2, z = 22.8) 투명 시안 아크릴 반원 소파 + 화이트 발광 타원 테이블
      const sofaArc = makeCurvedBackGeo(2.35, 0.82, Math.PI * 0.85, 0.56, 22);
      const sofaMesh = new THREE.Mesh(sofaArc, acrylicBlueMat);
      sofaMesh.position.set(sx * 13.6, yF + 0.04, 23.2);
      sofaMesh.rotation.y = sx > 0 ? -Math.PI * 0.72 : Math.PI * 0.72;
      const tbl = new THREE.Mesh(makeBeveledPadGeo(1.85, 1.15, 0.42, 0.52, 0.14, 14), glossWhiteMat);
      tbl.position.set(sx * 12.6, yF + 0.02, 22.2);
      const tblGlow = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.032, 8, 28), cyanHaloMat);
      tblGlow.rotation.x = Math.PI / 2;
      tblGlow.scale.set(1.25, 0.78, 1.0);
      tblGlow.position.set(sx * 12.6, yF + 0.24, 22.2);
      g.add(sofaMesh, tbl, tblGlow);

      // 좌·우 파노라마 아치 옆 천장에 매달린 투명 크리스탈 버블 체어 (KakaoTalk_261208_111810_21_2!)
      const bChairG = new THREE.Group();
      const bShell = new THREE.Mesh(new THREE.SphereGeometry(0.92, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.72), aeroGlassMat);
      bShell.rotation.x = Math.PI * 0.52;
      const bRim = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.038, 10, 32), satinChromeMat);
      bRim.rotation.y = Math.PI / 2;
      const bCush = new THREE.Mesh(makeBeveledPadGeo(0.95, 0.88, 0.18, 0.40, 0.06, 12), glossWhiteMat);
      bCush.position.set(0, -0.46, 0);
      const bCable = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 10.5, 6), satinChromeMat);
      bCable.position.set(0, 6.1, 0);
      bChairG.add(bShell, bRim, bCush, bCable);
      bChairG.position.set(sx * 15.2, yF + 1.55, 6.0);
      bChairG.rotation.y = sx > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
      g.add(bChairG);
    }

    // 8. 전면 플로팅 스크린 모뉴먼트 (순백 유광 아치 프레임 + 아쿠아 발광 엣지 + 크리스탈 유리 윙)
    const frontDeck = new THREE.Mesh(makeBeveledPadGeo(wallW + 4.4, 9.2, 0.42, 0.6, 0.05, 10), glossyFloorMat);
    frontDeck.position.set(0, yF - 0.40, ROOM.zMin - 2.0);
    g.add(frontDeck);
    for (const sx of [-1, 1]) {
      const strut = new THREE.Mesh(makeBeveledPadGeo(0.48, 0.62, 16.0, 0.14, 0.04, 8), glossWhiteMat);
      strut.position.set(sx * 16.35, yF, ROOM.zMin + 0.55);
      const ledEdge = new THREE.Mesh(new THREE.BoxGeometry(0.065, 15.2, 0.065), cyanHaloMat);
      ledEdge.position.set(sx * 16.10, yF + 7.8, ROOM.zMin + 0.86);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 14.8, 0.10), aeroGlassMat);
      wing.position.set(sx * 17.85, yF + 7.6, ROOM.zMin + 0.55);
      wing.rotation.y = sx * 0.20;
      g.add(strut, ledEdge, wing);
    }

    // 9. 야외: 맑은 에메랄드-아쿠아 라군 수면 + 걸어 다닐 수 있는 블리스(Bliss) 초원 + 3D 실사 풀잎 6,000가닥 + 지오데식 바이오돔 3기 + 원경 에코-퓨처 스카이라인!
    const waterNorm = loadPbrTex(W + "fa_water_normal.webp", { repeat: [28, 28], color: false, aniso });
    this.frutigerWaterNorm = waterNorm;
    const lagoonMat = new THREE.MeshPhysicalMaterial({
      color: 0x20c4ee, emissive: 0x0c668a, emissiveIntensity: 0.24,
      normalMap: waterNorm, normalScale: new THREE.Vector2(0.26, 0.26),
      roughness: 0.04, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.85,
    });
    this.wonderFadeMats.push({ m: lagoonMat, base: 1.0, baseEmissive: 0.24, kind: "frutiger" });
    const lagoon = new THREE.Mesh(new THREE.CircleGeometry(165, 64), lagoonMat);
    lagoon.rotation.x = -Math.PI / 2;
    lagoon.position.set(0, yF - 0.42, 2.0);
    g.add(lagoon);

    const grassTex = loadPbrTex(W + "fa_bliss_grass.webp", { repeat: [22, 10], color: true, aniso });
    const grassNrm = loadPbrTex(W + "fa_bliss_grass_nrm.webp", { repeat: [22, 10], color: false, aniso });
    const hillMat = new THREE.MeshStandardMaterial({
      map: grassTex, normalMap: grassNrm, normalScale: new THREE.Vector2(0.92, 0.92),
      color: 0xbcf274, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.44,
    });
    const hillGeo = new THREE.RingGeometry(40, 154, 80, 24);
    hillGeo.rotateX(-Math.PI / 2);
    const hPos = hillGeo.attributes.position, hUv = hillGeo.attributes.uv;
    for (let i = 0; i < hPos.count; i++) {
      const px = hPos.getX(i), pz = hPos.getZ(i) + 2.0;
      const dist = Math.hypot(px, pz - 2.0);
      const ang = Math.atan2(pz - 2.0, px);
      const radialT = Math.max(0, Math.min(1, (dist - 40.0) / 110.0));
      const undul = Math.sin(ang * 3.0 + 0.4) * 2.4 + Math.cos(ang * 5.0 - 0.8) * 1.3 + Math.sin(dist * 0.06 + ang * 2.0) * 1.6;
      const hillH = Math.pow(radialT, 1.25) * 11.5 + undul * Math.sin(radialT * Math.PI);
      hPos.setY(i, Math.max(-0.35, hillH));
      hUv.setXY(i, (ang / (Math.PI * 2) + 0.5) * 10.0, radialT * 5.0);
    }
    hillGeo.computeVertexNormals();
    const hillMesh = new THREE.Mesh(hillGeo, hillMat);
    hillMesh.position.set(0, yF - 0.12, 2.0);
    g.add(hillMesh);

    // 야외 블리스 초원 3D 바람 흔들림 풀잎 6,000가닥 (단 1 Draw Call!)
    const segsB = 3, bPos = [], bCol = [], bIdx = [];
    for (let s = 0; s <= segsB; s++) {
      const t = s / segsB, w = 0.048 * (1 - Math.pow(t, 1.3)), y = t * 0.36, bz = t * t * 0.11;
      const r = 0.18 + 0.60 * t, gr = 0.42 + 0.54 * t, bl = 0.09 + 0.22 * t;
      if (s < segsB) { bPos.push(-w, y, bz, w, y, bz); bCol.push(r, gr, bl, r, gr, bl); }
      else { bPos.push(0, y, bz); bCol.push(r, gr, bl); }
    }
    for (let s = 0; s < segsB - 1; s++) {
      const a = s * 2; bIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    bIdx.push((segsB - 1) * 2, (segsB - 1) * 2 + 1, segsB * 2);
    const bladeGeo = new THREE.BufferGeometry();
    bladeGeo.setAttribute("position", new THREE.Float32BufferAttribute(bPos, 3));
    bladeGeo.setAttribute("color", new THREE.Float32BufferAttribute(bCol, 3));
    bladeGeo.setIndex(bIdx);
    bladeGeo.computeVertexNormals();

    const grassUniforms = { uTime: { value: 0 } };
    this.frutigerGrassUniforms = grassUniforms;
    const grassBladeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, roughness: 0.56, metalness: 0.0, side: THREE.DoubleSide,
    });
    grassBladeMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = grassUniforms.uTime;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float hm = clamp(position.y / 0.36, 0.0, 1.0);
        vec3 iw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float sw = sin(uTime * 1.7 + iw.x * 0.4 + iw.z * 0.35) * 0.08 * hm * hm;
        transformed.x += sw; transformed.z += sw * 0.5;`
      );
    };
    const outBladeCnt = 6000;
    const outGrassMesh = new THREE.InstancedMesh(bladeGeo, grassBladeMat, outBladeCnt);
    let gSeed = 20070130;
    const gRand = () => { gSeed = (gSeed * 1664525 + 1013904223) >>> 0; return gSeed / 4294967296; };
    const gDum = new THREE.Object3D(), gCol = new THREE.Color();
    for (let k = 0; k < outBladeCnt; k++) {
      const ang = gRand() * Math.PI * 2;
      const dist = 41.0 + Math.pow(gRand(), 0.72) * 52.0;
      const px = Math.cos(ang) * dist, pz = 2.0 + Math.sin(ang) * dist;
      gDum.position.set(px, frutigerTerrainY(px, pz) - 0.04, pz);
      gDum.rotation.set((gRand() - 0.5) * 0.28, gRand() * Math.PI * 2, (gRand() - 0.5) * 0.26);
      const sy = 1.0 + gRand() * 1.15, sx = 1.1 + gRand() * 0.85;
      gDum.scale.set(sx, sy, sx); gDum.updateMatrix();
      outGrassMesh.setMatrixAt(k, gDum.matrix);
      gCol.setHSL(0.245 + (gRand() - 0.5) * 0.04, 0.65 + gRand() * 0.16, 0.48 + gRand() * 0.16);
      outGrassMesh.setColorAt(k, gCol);
    }
    outGrassMesh.instanceMatrix.needsUpdate = true;
    outGrassMesh.instanceColor.needsUpdate = true;
    g.add(outGrassMesh);

    // 야외 지오데식 유리 바이오돔 3기 + 원경 에코-퓨처 글래스 타워 실루엣 6기 (레퍼런스 1·3번!)
    const bioWireMat = new THREE.MeshPhysicalMaterial({
      color: 0xf0fbff, roughness: 0.08, metalness: 0.65, clearcoat: 1.0, wireframe: true, transparent: true, opacity: 0.62,
    });
    const bioTreeTex = loadPbrTex(W + "a16_spring_tree.webp", { repeat: [1, 1], color: true, aniso });
    bioTreeTex.wrapS = bioTreeTex.wrapT = THREE.ClampToEdgeWrapping;
    const bioTreeMat = new THREE.MeshStandardMaterial({
      map: bioTreeTex, color: 0x9cf068, alphaTest: 0.28, transparent: true, opacity: 1.0, roughness: 0.78, side: THREE.DoubleSide,
    });
    [[-56, -24, 11.5], [58, -18, 13.0], [48, 38, 11.0]].forEach(([dx, dz, rad]) => {
      const dg = new THREE.Group();
      dg.add(
        new THREE.Mesh(new THREE.SphereGeometry(rad, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), aeroGlassMat),
        new THREE.Mesh(new THREE.IcosahedronGeometry(rad * 1.006, 2), bioWireMat)
      );
      const tGeo = new THREE.PlaneGeometry(rad * 1.25, rad * 1.25);
      for (let k = 0; k < 2; k++) {
        const tp = new THREE.Mesh(tGeo, bioTreeMat);
        tp.position.y = rad * 0.56; tp.rotation.y = k * (Math.PI / 2) + 0.4;
        dg.add(tp);
      }
      dg.position.set(dx, frutigerTerrainY(dx, dz) - 0.15, dz);
      g.add(dg);
    });

    // 원경 맑은 유리-화이트 에코 퓨처 스카이라인 타워 (레퍼런스 1·3번 창밖 도시 실루엣!)
    const ecoTowerGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x72d4ff, roughness: 0.08, metalness: 0.35, clearcoat: 1.0, envMapIntensity: 1.8,
    });
    [[-96, -78, 7.5, 42], [-78, -94, 6.2, 54], [84, -88, 7.0, 48], [104, -68, 6.4, 38], [-92, 68, 7.2, 44], [94, 74, 6.8, 50]].forEach(([tx, tz, tr, thH]) => {
      const ty = frutigerTerrainY(tx, tz) - 1.0;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.72, tr, thH, 20), ecoTowerGlassMat);
      body.position.set(tx, ty + thH * 0.5, tz);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(tr * 0.72, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), glossWhiteMat);
      cap.position.set(tx, ty + thH, tz);
      const band = new THREE.Mesh(new THREE.TorusGeometry(tr * 0.86, 0.32, 8, 24), glossWhiteMat);
      band.rotation.x = Math.PI / 2; band.position.set(tx, ty + thH * 0.55, tz);
      g.add(body, cap, band);
    });

    // 10. 크리스탈 이리데슨스 물방울 렌즈 스피어 22기 (실내·야외 부유)
    const orbGeo = new THREE.SphereGeometry(1, 32, 24);
    const waterDropMat = new THREE.MeshPhysicalMaterial({
      color: 0xf0fcff, roughness: 0.01, metalness: 0.08,
      clearcoat: 1.0, clearcoatRoughness: 0.01,
      iridescence: 0.95, iridescenceIOR: 1.33, iridescenceThicknessRange: [180, 480],
      envMapIntensity: 2.8, transparent: true, opacity: 0.30, depthWrite: false,
    });
    this.wonderFadeMats.push({ m: waterDropMat, base: 0.30, kind: "frutiger" });
    this.frutigerBubbles = [];
    this.frutigerFish = [];
    [
      [-15.2, yF + 2.4, -10.5, 0.76], [ 15.2, yF + 2.8, -9.5, 0.80],
      [-14.8, yF + 6.4,  -1.5, 0.62], [ 14.8, yF + 6.8,  0.5, 0.66],
      [-15.4, yF + 3.6,  14.5, 0.72], [ 15.4, yF + 4.0, 15.8, 0.68],
      [-10.2, yF + 10.2, -5.0, 0.88], [ 10.2, yF + 10.6, -3.0, 0.92],
      [ -5.8, yF + 11.4,  6.5, 0.74], [  5.8, yF + 11.8,  8.5, 0.78],
      [  0.0, yF + 12.2,  3.5, 0.96], [  0.0, yF + 11.2, 18.5, 0.82],
      [-28.0, yF + 3.4,   6.0, 0.90], [ 28.0, yF + 3.8,   6.0, 0.94],
      [-46.0, yF + 5.0,   2.0, 1.15], [ 46.0, yF + 5.4,   8.0, 1.20],
      [  0.0, yF + 4.4,  42.0, 1.12], [-14.0, yF + 5.6,  48.0, 0.98],
      [ 16.0, yF + 5.2,  46.0, 1.06], [  0.0, yF + 7.5,  58.0, 1.28],
    ].forEach(([bx, by, bz, rad], i) => {
      const m = new THREE.Mesh(orbGeo, waterDropMat);
      m.position.set(bx, by, bz); m.scale.setScalar(rad);
      g.add(m);
      this.frutigerBubbles.push({ mesh: m, baseY: by, amp: 0.30, speed: 0.42 + (i % 5) * 0.09, phase: i * 0.95 });
    });

    // 11. ★ 프루티거 에어로 전용: 32분할 미러 크롬 튤립 베이스 + 순백 유광 에그 쉘 & 아쿠아·라임 쿠션 24석 ★
    const faWhiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.06, metalness: 0.03, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.70,
    });
    const faCushMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: loadPbrTex(C + "seat_fullgrain_albedo.webp", { repeat: [1.2, 1.2], color: true, aniso }),
      normalMap: loadPbrTex(C + "seat_fullgrain_normal.webp", { repeat: [1.2, 1.2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.24, metalness: 0.04, clearcoat: 0.65, clearcoatRoughness: 0.14, envMapIntensity: 1.25,
    });
    const faCnt = 24;
    const faDum = new THREE.Object3D();
    const faCol = new THREE.Color();
    const faPal = [0x30d4f8, 0x72e444, 0x26bdf6, 0x5ce09a];
    const faPedGeo  = makeTulipBaseGeo(0.35, 0.075, 0.24, 0.36, 32);
    const faBowlGeo = makeSculptedBowlGeo(0.22, 0.48, 0.22, 32);
    const faBackGeo = makeCurvedBackGeo(0.45, 0.66, Math.PI * 1.12, 0.055, 28);
    const faCushGeo = makeBeveledPadGeo(0.68, 0.62, 0.11, 0.28, 0.032, 14);
    const faShdGeo  = new THREE.PlaneGeometry(1.10, 1.10); faShdGeo.rotateX(-Math.PI / 2);

    const faBase = new THREE.InstancedMesh(faPedGeo,  satinChromeMat, faCnt);
    const faBowl = new THREE.InstancedMesh(faBowlGeo, faWhiteMat, faCnt);
    const faBack = new THREE.InstancedMesh(faBackGeo, faWhiteMat, faCnt);
    const faCush = new THREE.InstancedMesh(faCushGeo, faCushMat, faCnt);
    const faShd  = new THREE.InstancedMesh(faShdGeo,  getChairContactShadowMat(), faCnt);
    for (let i = 0; i < faCnt; i++) {
      const sp = buildSeatPoseForTheme(i, "frutiger");
      faCol.setHex(faPal[i % faPal.length]);
      faDum.rotation.set(0, 0, 0); faDum.scale.set(1, 1, 1);
      faDum.position.set(sp.x, sp.y + 0.008, sp.z); faDum.updateMatrix(); faShd.setMatrixAt(i, faDum.matrix);
      faDum.position.set(sp.x, sp.y, sp.z); faDum.updateMatrix(); faBase.setMatrixAt(i, faDum.matrix);
      faDum.position.set(sp.x, sp.y + 0.34, sp.z); faDum.updateMatrix(); faBowl.setMatrixAt(i, faDum.matrix);
      faDum.position.set(sp.x, sp.y + 0.45, sp.z - 0.02); faDum.updateMatrix();
      faCush.setMatrixAt(i, faDum.matrix); faCush.setColorAt(i, faCol);
      faDum.position.set(sp.x, sp.y + 0.50, sp.z); faDum.rotation.set(-0.10, 0, 0); faDum.updateMatrix(); faBack.setMatrixAt(i, faDum.matrix);
    }
    [faBase, faBowl, faBack, faCush, faShd].forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    g.add(faBase, faBowl, faBack, faCush, faShd);

    // 12. 은은한 아쿠아 수중 산란광 2기 (셰이더 프리징 없이 신비로운 푸른빛 깊이감 연출!)
    const faAqL = new THREE.PointLight(0x38d8ff, 34, 48, 1.5);
    faAqL.position.set(-14.5, yF + 4.8, -10.5);
    const faAqR = new THREE.PointLight(0x38d8ff, 34, 48, 1.5);
    faAqR.position.set( 14.5, yF + 4.8, -10.5);
    g.add(faAqL, faAqR);
    this.wonderLights.push(
      { l: faAqL, base: 34, kind: "frutiger" },
      { l: faAqR, base: 34, kind: "frutiger" },
    );

    g.visible = !!(this.pal && this.pal.frutiger);
    batchStaticGroup(g);
    this.scene.add(g);
    this.frutigerGroup = g;
  }

  /* ── 신 맵 2: 노스탤지어코어 — 천장이 낮은 폐장 후 실내 놀이방 · 오래된 복합상가 (극단적 스팟 명암비 · 깊은 어둠 · 바랜 원색 플라스틱 · 낡은 체크 바닥) ── */
  _buildNostalgiaArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const midZ = (ROOM.zMax + ROOM.zMin) / 2;

    // 1. 실제 천장을 대폭 낮춘 3단 서스펜디드 어쿠스틱 드롭 천장 (앞 y=20.05m -> 중 y=17.60m -> 뒤 y=14.95m!)
    const ceilTileMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "nc_ceil_tile_albedo.webp", { repeat: [6, 4], color: true, aniso }),
      normalMap: loadPbrTex(W + "nc_ceil_tile_normal.webp", { repeat: [6, 4], color: false, aniso }),
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: loadPbrTex(W + "nc_ceil_tile_rough.webp", { repeat: [6, 4], color: false, aniso }),
      color: 0xdad5c8, roughness: 0.90, metalness: 0.04, envMapIntensity: 0.14,
    });
    const soffitMat = new THREE.MeshStandardMaterial({
      color: 0x262522, roughness: 0.92, metalness: 0.02, envMapIntensity: 0.08,
    });

    const ceilTiers = [
      { z0: -25.0, z1: -5.5, y: 23.80 },
      { z0:  -5.5, z1: 10.5, y: 22.60 },
      { z0:  10.5, z1: 28.8, y: 21.40 },
    ];
    ceilTiers.forEach((ct, ci) => {
      const len = ct.z1 - ct.z0;
      const cz = (ct.z0 + ct.z1) / 2;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(wallW + 0.4, 0.24, len), ceilTileMat);
      slab.position.set(0, ct.y + 0.12, cz);
      g.add(slab);
      if (ci > 0) {
        const prevY = ceilTiers[ci - 1].y;
        const dropH = prevY - ct.y;
        const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(wallW + 0.4, dropH + 0.2, 0.32), soffitMat);
        bulkhead.position.set(0, ct.y + dropH / 2, ct.z0);
        g.add(bulkhead);
      }
    });

    // 2. 좌·우 오래된 복합상가 페인트 벽면
    const mallWallMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "nc_arcade_wall_albedo.webp", { repeat: [4, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "nc_drywall_normal.webp", { repeat: [8, 3], color: false, aniso }),
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.88, metalness: 0.01, envMapIntensity: 0.12,
    });
    for (const sx of [-1, 1]) {
      const wMesh = new THREE.Mesh(new THREE.PlaneGeometry(52.0, 15.0), mallWallMat);
      wMesh.position.set(sx * (ROOM.xMax - 0.12), 17.2, midZ);
      wMesh.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      wMesh.receiveShadow = true;
      g.add(wMesh);
    }

    // 3. 낮은 천장 아래 어두운 녹색 노출 공조 HVAC 에어덕트 & 낡은 강철 배관
    const oldGreenDuctMat = new THREE.MeshStandardMaterial({
      color: 0x205a2d,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [5, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.46, metalness: 0.48, envMapIntensity: 0.45,
    });
    const rustyPipeMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.72, metalness: 0.55 });
    const ventGrilleMat = new THREE.MeshStandardMaterial({ color: 0x7a7668, roughness: 0.65, metalness: 0.30 });

    for (const dx of [-13.2, 13.2]) {
      ceilTiers.forEach((ct) => {
        const len = ct.z1 - ct.z0 - 0.4;
        const cz = (ct.z0 + ct.z1) / 2;
        const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, len, 14), oldGreenDuctMat);
        duct.rotation.x = Math.PI / 2;
        duct.position.set(dx, ct.y - 0.78, cz);
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.62), ventGrilleMat);
        vent.position.set(dx - Math.sign(dx) * 0.52, ct.y - 0.78, cz);
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, len, 8), rustyPipeMat);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(dx - Math.sign(dx) * 1.15, ct.y - 0.32, cz);
        g.add(duct, vent, pipe);
      });
    }

    // 4. 낡은 90s 복합상가 기둥 6기
    const pillarMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "nc_pillar_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "nc_drywall_normal.webp", { repeat: [1, 3], color: false, aniso }),
      normalScale: new THREE.Vector2(0.24, 0.24),
      color: 0xc2b8a8, roughness: 0.84, metalness: 0.02, envMapIntensity: 0.14,
    });
    const bumperMat = new THREE.MeshStandardMaterial({ color: 0x12141a, roughness: 0.78, metalness: 0.06 });
    const portholeRingMat = new THREE.MeshStandardMaterial({ color: 0x8f762b, roughness: 0.55, metalness: 0.35 });
    const portholeGlassMat = new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.18, metalness: 0.25, envMapIntensity: 0.55 });

    for (const sx of [-1, 1]) {
      // 각 기둥을 계단 평탄부 중앙(row 0 앞 -12.0, row 6 중앙 3.2, row 12 중앙 16.4)에 안착하고,
      // 기둥·하단 범퍼 기단이 양 끝 계단 최저 높이보다 0.16m 아래까지 파고들도록 고정해 공중 부유 0%!
      for (const [pz, topY] of [[-12.0, 20.05], [3.2, 17.60], [16.4, 14.95]]) {
        const px = sx * (ROOM.xMax - 0.88);
        const byTop = groundY(pz, px);
        const byMin = Math.min(groundY(pz - 0.82, px), byTop, groundY(pz + 0.82, px)) - 0.16;
        const pH = Math.max(2.0, topY - byMin);
        const pCol = new THREE.Mesh(new THREE.BoxGeometry(1.38, pH, 1.38), pillarMat);
        pCol.position.set(px, byMin + pH / 2, pz);
        const plinthTop = byTop + 0.42;
        const plinthH = Math.max(0.42, plinthTop - byMin);
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.56, plinthH, 1.56), bumperMat);
        plinth.position.set(px, byMin + plinthH / 2, pz);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.07, 10, 20), portholeRingMat);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(sx * (ROOM.xMax - 1.58), byTop + 2.85, pz);
        const glass = new THREE.Mesh(new THREE.CircleGeometry(0.35, 18), portholeGlassMat);
        glass.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        glass.position.set(sx * (ROOM.xMax - 1.57), byTop + 2.85, pz);
        g.add(pCol, plinth, ring, glass);
      }
    }

    // 5. 반복 이미지 창문 전면 삭제 -> 실제 90s 폐장 상가 철제 주름 셔터 2기 + 철망 불투명 복도 유리문 2기 (100% 실사 건축 PBR!)
    const shutterMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "nc_shutter_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "nc_shutter_normal.webp", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: loadPbrTex(W + "nc_shutter_rough.webp", { repeat: [1, 1], color: false, aniso }),
      roughness: 0.52, metalness: 0.56, envMapIntensity: 0.62,
    });
    const wiredGlassTex = loadPbrTex(W + "nc_wired_glass.webp", { repeat: [2, 1], color: true, aniso });
    const wiredGlassMat = new THREE.MeshStandardMaterial({
      map: wiredGlassTex, color: 0x3a3e38, emissive: 0xd8deb0, emissiveMap: wiredGlassTex, emissiveIntensity: 0.42,
      roughness: 0.22, metalness: 0.12, envMapIntensity: 0.72, transparent: true, opacity: 1.0,
    });
    const mullionDarkMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.48, metalness: 0.65 });
    const shutterBoxMat  = new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.64, metalness: 0.42 });
    this.wonderFadeMats.push({ m: wiredGlassMat, base: 1.0, baseEmissive: 0.42, kind: "nostalgia" });

    [[-1, -4.5], [1, 10.2]].forEach(([sx, wz]) => {
      const wx = sx * (ROOM.xMax - 1.0);
      const sw = 6.2;
      const byTop = Math.max(groundY(wz - sw / 2, wx), groundY(wz + sw / 2, wx));
      const byMin = Math.min(groundY(wz - sw / 2, wx), groundY(wz, wx), groundY(wz + sw / 2, wx)) - 0.12;
      const shTop = byTop + 3.1;
      const sh = Math.max(3.5, shTop - byMin);
      const shMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, sh, sw), shutterMat);
      shMesh.position.set(sx * (ROOM.xMax - 0.18), byMin + sh / 2, wz);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, sw + 0.32), shutterBoxMat);
      hood.position.set(sx * (ROOM.xMax - 0.24), shTop + 0.22, wz);
      g.add(shMesh, hood);
      for (const mz of [-sw / 2 - 0.08, sw / 2 + 0.08]) {
        const track = new THREE.Mesh(new THREE.BoxGeometry(0.22, sh + 0.1, 0.14), mullionDarkMat);
        track.position.set(sx * (ROOM.xMax - 0.20), byMin + sh / 2, wz + mz);
        g.add(track);
      }
    });

    [[-1, 10.2], [1, -4.5]].forEach(([sx, wz]) => {
      const by = groundY(wz, sx * (ROOM.xMax - 1.0));
      const ww = 5.6, wh = 3.1, wy = by + 2.45;
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), wiredGlassMat);
      pane.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      pane.position.set(sx * (ROOM.xMax - 0.18), wy, wz);
      const topF = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, ww + 0.28), mullionDarkMat);
      topF.position.set(sx * (ROOM.xMax - 0.22), wy + wh / 2 + 0.06, wz);
      const botF = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, ww + 0.28), mullionDarkMat);
      botF.position.set(sx * (ROOM.xMax - 0.22), wy - wh / 2 - 0.06, wz);
      g.add(pane, topF, botF);
      for (const mz of [-ww / 2, -ww / 6, ww / 6, ww / 2]) {
        const mul = new THREE.Mesh(new THREE.BoxGeometry(0.22, wh + 0.14, 0.10), mullionDarkMat);
        mul.position.set(sx * (ROOM.xMax - 0.22), wy, wz + mz);
        g.add(mul);
      }
    });

    // 6. 바랜 원색 플라스틱 실내 놀이방 구조물
    const fadedRedMat   = new THREE.MeshStandardMaterial({ color: 0x943235, roughness: 0.44, metalness: 0.02, envMapIntensity: 0.32 });
    const fadedBlueMat  = new THREE.MeshStandardMaterial({ color: 0x264a7e, roughness: 0.46, metalness: 0.02, envMapIntensity: 0.32 });
    const fadedYelMat   = new THREE.MeshStandardMaterial({ color: 0xa68128, roughness: 0.46, metalness: 0.02, envMapIntensity: 0.32 });
    const fadedGreenMat = new THREE.MeshStandardMaterial({ color: 0x25623a, roughness: 0.46, metalness: 0.02, envMapIntensity: 0.32 });
    const playMats = [fadedRedMat, fadedBlueMat, fadedGreenMat, fadedYelMat];
    const foamMatBlue = new THREE.MeshStandardMaterial({ color: 0x1e385c, roughness: 0.88 });

    const makeAbandonedPlayhouse = (sx) => {
      const pg = new THREE.Group();
      const mat = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, 5.2), foamMatBlue);
      mat.position.set(0, 0.03, 0);
      pg.add(mat);
      for (const [px, pz] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.85, 0.18), fadedGreenMat);
        post.position.set(px, 0.96, pz);
        pg.add(post);
      }
      const wallY = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.45, 1.5), fadedYelMat);
      wallY.position.set(sx * 0.72, 0.78, 0);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.38, 0.65, 4), fadedBlueMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(0, 2.18, 0);
      const chute = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.10, 2.15), fadedRedMat);
      chute.position.set(0, 0.62, 1.65);
      chute.rotation.x = 0.44;
      for (const rx of [-0.40, 0.40]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 2.15), fadedRedMat);
        rail.position.set(rx, 0.72, 1.65);
        rail.rotation.x = 0.44;
        pg.add(rail);
      }
      const ball1 = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), fadedGreenMat);
      ball1.position.set(-sx * 0.95, 0.26, 2.15);
      const ball2 = new THREE.Mesh(new THREE.SphereGeometry(0.20, 14, 12), fadedRedMat);
      ball2.position.set(-sx * 0.65, 0.22, -1.75);
      pg.add(wallY, roof, chute, ball1, ball2);
      return pg;
    };
    for (const sx of [-1, 1]) {
      const ph = makeAbandonedPlayhouse(sx);
      ph.position.set(sx * (ROOM.xMax - 2.0), groundY(-16.2), -16.2);
      g.add(ph);
    }

    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        // 각 울타리 패널을 classic 계단(row 0~3: -10.0, -7.8, -5.6, -3.4) 중앙에 정확히 정렬!
        const fz = -10.0 + i * 2.2;
        const fx = sx * (ROOM.xMax - 1.35);
        const by = groundY(fz, fx);
        const fm = playMats[(i + (sx > 0 ? 1 : 0)) % playMats.length];
        const railT = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 2.02), fm);
        railT.position.set(fx, by + 0.88, fz);
        const railB = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 2.02), fm);
        railB.position.set(fx, by + 0.18, fz);
        g.add(railT, railB);
        for (let pk = -3; pk <= 3; pk++) {
          const pkZ = fz + pk * 0.28;
          const pkBy = Math.min(by, groundY(pkZ, fx)) - 0.08;
          const pkH = (by + 1.03) - pkBy;
          const picket = new THREE.Mesh(new THREE.BoxGeometry(0.07, pkH, 0.15), fm);
          picket.position.set(fx, pkBy + pkH / 2, pkZ);
          g.add(picket);
        }
      }
    }

    const deadCabMat = new THREE.MeshStandardMaterial({ color: 0x16151c, roughness: 0.78, metalness: 0.10 });
    const deadCrtMat = new THREE.MeshStandardMaterial({ color: 0x0b1014, roughness: 0.16, metalness: 0.20, envMapIntensity: 0.65 });
    for (let ai = 0; ai < 2; ai++) {
      // row 13(z=18.6) & row 14(z=20.8) 평탄부 중앙에 안착!
      const az = 18.6 + ai * 2.2;
      const ax = -(ROOM.xMax - 1.05);
      const by = groundY(az, ax);
      const byMin = Math.min(groundY(az - 0.45, ax), by, groundY(az + 0.45, ax)) - 0.08;
      const cabH = (by + 1.92) - byMin;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.92, cabH, 0.86), deadCabMat);
      cab.position.set(ax, byMin + cabH / 2, az);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.50), deadCrtMat);
      scr.rotation.y = Math.PI / 2; scr.rotation.z = -0.14;
      scr.position.set(-(ROOM.xMax - 1.52), by + 1.26, az);
      g.add(cab, scr);
    }

    const exitRed = this._makeNeonSign("EXIT", { w: 1.25, h: 0.42, bg: "#180506", fg: "#ff3328", glow: "#ff1810" });
    exitRed.mesh.rotation.y = Math.PI;
    exitRed.mesh.position.set(-8.5, LOUNGE_FLOOR_Y + 4.35, ROOM.zMax - 0.24);
    const exitGreen = this._makeNeonSign("비상구 EXIT", { w: 1.58, h: 0.42, bg: "#04160e", fg: "#26c485", glow: "#10b981" });
    exitGreen.mesh.rotation.y = Math.PI;
    exitGreen.mesh.position.set(8.5, LOUNGE_FLOOR_Y + 4.35, ROOM.zMax - 0.24);
    g.add(exitRed.mesh, exitGreen.mesh);
    this.wonderFadeMats.push(
      { m: exitRed.mat,   base: 1.0, baseEmissive: 1.15, kind: "nostalgia" },
      { m: exitGreen.mat, base: 1.0, baseEmissive: 1.15, kind: "nostalgia" },
    );

    // 7. 군데군데만 켜진 누런 형광등 & 나트륨등 SpotLight (나머지 9개는 소등된 폐장 상태!)
    const deadTrofferMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.55, metalness: 0.20 });
    const yellowFlMat = new THREE.MeshStandardMaterial({
      color: 0xf4f0b8, emissive: 0xe6de96, emissiveIntensity: 1.45, roughness: 0.25, transparent: true, opacity: 0.96,
    });
    const flickerFlMat = new THREE.MeshStandardMaterial({
      color: 0xeaf0c0, emissive: 0xdbe69c, emissiveIntensity: 1.35, roughness: 0.25, transparent: true, opacity: 0.96,
    });
    const sodiumGlobeMat = new THREE.MeshStandardMaterial({
      color: 0xffe2a4, emissive: 0xffa838, emissiveIntensity: 1.65, roughness: 0.24, transparent: true, opacity: 0.96,
    });
    // 만화 같은 원뿔 콘(ConeGeometry) 전면 삭제 -> 부드러운 광학 방사형 글로우 스프라이트 + 실제 금속 전등 갓!
    const flGlowSpriteMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xf4ea9c, transparent: true, opacity: 0.24,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    const sodGlowSpriteMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xffb85c, transparent: true, opacity: 0.34,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    const lampShadeMat = new THREE.MeshStandardMaterial({ color: 0x242624, roughness: 0.48, metalness: 0.65, side: THREE.DoubleSide });
    this.wonderFadeMats.push(
      { m: yellowFlMat,      base: 0.96, baseEmissive: 1.45, kind: "nostalgia" },
      { m: flickerFlMat,     base: 0.96, baseEmissive: 1.35, kind: "nostalgia" },
      { m: sodiumGlobeMat,   base: 0.96, baseEmissive: 1.65, kind: "nostalgia" },
      { m: flGlowSpriteMat,  base: 0.24, kind: "nostalgia" },
      { m: sodGlowSpriteMat, base: 0.34, kind: "nostalgia" },
    );

    const trofferGrid = [
      [-9.5, -14.0, 20.05, 0], [ 0.0, -14.0, 20.05, 0], [ 9.5, -14.0, 20.05, 1],
      [-9.5,  -1.5, 17.60, 1], [ 0.0,  -1.5, 17.60, 0], [ 9.5,  -1.5, 17.60, 0],
      [-9.5,   7.5, 17.60, 0], [ 0.0,   7.5, 17.60, 2], [ 9.5,   7.5, 17.60, 0],
      [-9.5,  19.5, 14.95, 0], [ 0.0,  19.5, 14.95, 0], [ 9.5,  19.5, 14.95, 1],
    ];
    this.nostalgiaFlicker = [];
    this.nostalgiaFlickerMat = flickerFlMat;

    trofferGrid.forEach(([tx, tz, ty, state]) => {
      const m = state === 1 ? yellowFlMat : (state === 2 ? flickerFlMat : deadTrofferMat);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.08, 2.72), mullionDarkMat);
      frame.position.set(tx, ty - 0.03, tz);
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.06, 2.56), m);
      box.position.set(tx, ty - 0.06, tz);
      g.add(frame, box);
      if (state > 0) {
        const spInt = state === 2 ? 210 : 250;
        const sp = new THREE.SpotLight(state === 2 ? 0xe8ee9e : 0xf6e69c, spInt, 42, 0.80, 0.78, 1.30);
        sp.position.set(tx, ty - 0.25, tz);
        const tgt = new THREE.Object3D();
        tgt.position.set(tx, groundY(tz, tx), tz);
        g.add(sp, tgt);
        sp.target = tgt;
        this.wonderLights.push({ l: sp, base: spInt, kind: "nostalgia" });
        if (state === 2) this.nostalgiaFlicker.push(sp);
        const halo = new THREE.Sprite(flGlowSpriteMat);
        halo.position.set(tx, ty - 0.35, tz);
        halo.scale.set(5.4, 3.6, 1);
        g.add(halo);
      }
    });

    const gGeo = new THREE.SphereGeometry(0.18, 14, 12);
    const shadeGeo = new THREE.ConeGeometry(0.52, 0.28, 18, 1, true);
    [
      [-15.2, -14.8, 20.05, 240],
      [ 14.8,   5.2, 17.60, 235],
    ].forEach(([gx, gz, ty, inten]) => {
      const dropLen = 2.8;
      const ly = ty - dropLen;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, dropLen, 6), rustyPipeMat);
      cord.position.set(gx, ty - dropLen / 2, gz);
      const shade = new THREE.Mesh(shadeGeo, lampShadeMat);
      shade.position.set(gx, ly + 0.14, gz);
      const orb = new THREE.Mesh(gGeo, sodiumGlobeMat);
      orb.position.set(gx, ly - 0.04, gz);
      const halo = new THREE.Sprite(sodGlowSpriteMat);
      halo.position.set(gx, ly - 0.06, gz);
      halo.scale.set(2.8, 2.8, 1);
      const sp = new THREE.SpotLight(0xffb24c, inten, 38, 0.84, 0.74, 1.30);
      sp.position.set(gx, ly - 0.18, gz);
      const tgt = new THREE.Object3D();
      tgt.position.set(gx * 0.92, groundY(gz, gx), gz);
      g.add(cord, shade, orb, halo, sp, tgt);
      sp.target = tgt;
      this.wonderLights.push({ l: sp, base: inten, kind: "nostalgia" });
    });

    // 9. ★ 노스탤지어코어 전용: 90s 놀이방 실사 풀그레인 비닐 가죽 라운드 큐브 오토만 24석 (파이핑 심 + 러버 베이스 + 컨택트 AO!) ★
    const ncSeatMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: loadPbrTex(C + "seat_fullgrain_albedo.webp", { repeat: [1.4, 1.4], color: true, aniso }),
      normalMap: loadPbrTex(C + "seat_fullgrain_normal.webp", { repeat: [1.4, 1.4], color: false, aniso }),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: loadPbrTex(C + "seat_fullgrain_rough.webp", { repeat: [1.4, 1.4], color: false, aniso }),
      roughness: 0.48, metalness: 0.04, envMapIntensity: 0.44,
    });
    const ncLegMat = new THREE.MeshStandardMaterial({ color: 0x1d1d1c, roughness: 0.72, metalness: 0.25 });
    const ncCols = [0x9e3632, 0xb88b2e, 0x2c5c8a, 0x2f7048];
    const ncCnt = 24;
    const ncDum = new THREE.Object3D();
    const ncCol = new THREE.Color();
    const ncBodyGeo = makeBeveledPadGeo(0.70, 0.70, 0.40, 0.14, 0.055, 12);
    const ncTopGeo  = makeBeveledPadGeo(0.64, 0.64, 0.07, 0.12, 0.025, 10);
    const ncBaseGeo = makeBeveledPadGeo(0.60, 0.60, 0.05, 0.10, 0.012, 8);
    const ncShdGeo  = new THREE.PlaneGeometry(1.05, 1.05); ncShdGeo.rotateX(-Math.PI / 2);

    const ncCube = new THREE.InstancedMesh(ncBodyGeo, ncSeatMat, ncCnt);
    const ncTop  = new THREE.InstancedMesh(ncTopGeo,  ncSeatMat, ncCnt);
    const ncTrim = new THREE.InstancedMesh(ncBaseGeo, ncLegMat, ncCnt);
    const ncShd  = new THREE.InstancedMesh(ncShdGeo,  getChairContactShadowMat(), ncCnt);
    for (let i = 0; i < ncCnt; i++) {
      const sp = buildSeatPoseForTheme(i, "nostalgia");
      const jY = (((i * 19) % 7) - 3) * 0.05;
      ncCol.setHex(ncCols[i % ncCols.length]);
      ncDum.rotation.set(0, jY, 0); ncDum.scale.set(1, 1, 1);
      ncDum.position.set(sp.x, sp.y + 0.008, sp.z); ncDum.updateMatrix(); ncShd.setMatrixAt(i, ncDum.matrix);
      ncDum.position.set(sp.x, sp.y, sp.z); ncDum.updateMatrix(); ncTrim.setMatrixAt(i, ncDum.matrix);
      ncDum.position.set(sp.x, sp.y + 0.045, sp.z); ncDum.updateMatrix();
      ncCube.setMatrixAt(i, ncDum.matrix); ncCube.setColorAt(i, ncCol);
      ncDum.position.set(sp.x, sp.y + 0.415, sp.z); ncDum.updateMatrix();
      ncTop.setMatrixAt(i, ncDum.matrix); ncTop.setColorAt(i, ncCol);
    }
    [ncCube, ncTop, ncTrim, ncShd].forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    g.add(ncCube, ncTop, ncTrim, ncShd);

    g.visible = !!(this.pal && this.pal.nostalgia);
    batchStaticGroup(g);
    this.scene.add(g);
    this.nostalgiaGroup = g;
  }

  /* ── 신 맵 3: 드림코어 — 벽·수족관 0% · 끝없는 초원 & 연보라 황혼 구름 하늘 한가운데 덩그러니 놓인 흰 아치와 문 (모호한 확산광 + 옅은 안개) ── */
  _buildDreamcoreArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const wallW = ROOM.xMax - ROOM.xMin;

    // 1. 360° 연보라 황혼 · 흐린 구름 스카이 돔 (광원 출처가 모호한 몽환적 확산 하늘 — 암전 시 0% 소등)
    const skyTex = loadPbrTex(W + "dc_skydome_360.webp", { repeat: [1, 1], color: true, aniso });
    skyTex.wrapS = THREE.RepeatWrapping;
    skyTex.wrapT = THREE.ClampToEdgeWrapping;
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex, color: 0xffffff, side: THREE.BackSide, fog: false, depthWrite: false,
    });
    this.dimFixedMats.push({ m: skyMat, base: new THREE.Color(0xffffff) });
    this.wonderFadeMats.push({ m: skyMat, base: 1.0, kind: "dreamcore" });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), skyMat);
    skyDome.position.set(0, 6.0, 4.0);
    g.add(skyDome);

    // 2. 사방 끝없이 펼쳐져 연보라 안개 속으로 사라지는 무한 초원 지형 (물/수족관 0%!)
    const grassTex = loadPbrTex(W + "dc_meadow_grass.webp", { repeat: [46, 46], color: true, aniso });
    const grassNrm = loadPbrTex(W + "dc_meadow_grass_nrm.webp", { repeat: [46, 46], color: false, aniso });
    const meadowMat = new THREE.MeshStandardMaterial({
      map: grassTex, normalMap: grassNrm, normalScale: new THREE.Vector2(1.05, 1.05),
      color: 0xffffff, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.30,
    });

    // 중앙 좌석 주변은 평탄하게 안착(y=-0.22m), 외곽(r>26m)으로 갈수록 완만하고 몽환적인 초원 구릉으로 뻗어 나감
    const terrainGeo = new THREE.PlaneGeometry(360, 360, 72, 72);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position;
    const terrainHeightAt = (px, pz) => {
      // 객석 직사각형 영역(x in -21..21, z in -26..56) 바깥으로 갈수록 부드럽게 기복 시작
      const dx = Math.max(0, Math.abs(px) - 21.5);
      const dz = Math.max(0, pz < -26 ? (-26 - pz) : (pz > 56 ? (pz - 56) : 0));
      const edgeDist = Math.hypot(dx, dz);
      const blend = Math.min(1.0, edgeDist / 24.0);
      const smooth = blend * blend * (3.0 - 2.0 * blend);
      const swell =
        Math.sin(px * 0.032 + 0.4) * Math.cos(pz * 0.028 - 0.5) * 4.8 +
        Math.sin((px - pz) * 0.019) * 3.4 +
        Math.cos(px * 0.065 + pz * 0.052) * 1.3 +
        Math.min(7.5, edgeDist * 0.055);
      return (LOUNGE_FLOOR_Y - 0.02) + smooth * swell;
    };
    for (let i = 0; i < tPos.count; i++) {
      const px = tPos.getX(i);
      const pz = tPos.getZ(i);
      tPos.setY(i, terrainHeightAt(px, pz));
    }
    terrainGeo.computeVertexNormals();
    const terrainMesh = new THREE.Mesh(terrainGeo, meadowMat);
    terrainMesh.receiveShadow = true;
    g.add(terrainMesh);

    // 3. 공용 매트 오프화이트 회벽 재질 (뜬금없이 초원에 덩그러니 놓인 흰 아치 & 문 프레임)
    const plasterMat = new THREE.MeshStandardMaterial({
      color: 0xf4f1f8,
      map: loadPbrTex(W + "dc_plaster_albedo.webp", { repeat: [2, 2], color: true, aniso }),
      normalMap: loadPbrTex(W + "dc_plaster_normal.webp", { repeat: [2, 2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.88, metalness: 0.0, envMapIntensity: 0.30,
    });
    const doorWoodWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xeae5ef, roughness: 0.78, metalness: 0.02, envMapIntensity: 0.34,
    });
    const brassKnobMat = new THREE.MeshStandardMaterial({
      color: 0xd4c29a, roughness: 0.38, metalness: 0.76, envMapIntensity: 0.85,
    });
    const spaceTex = loadPbrTex(W + "dc_space_void.webp", { repeat: [1, 1], color: true, aniso });
    const voidDoorMat = new THREE.MeshBasicMaterial({ map: spaceTex, color: 0xffffff, fog: true });
    const palePortalMat = new THREE.MeshBasicMaterial({ color: 0xece6f8, fog: true });
    this.dimFixedMats.push(
      { m: voidDoorMat, base: new THREE.Color(0xffffff) },
      { m: palePortalMat, base: new THREE.Color(0xece6f8) },
    );

    // 4. 초원 한가운데 뜬금없이 덩그러니 서 있는 독립형 흰색 아치 8기 (건물 없음 · 크기와 방향이 제각각인 초현실 조형!)
    const makeLoneArch = (w, h, r, thick) => {
      const sh = new THREE.Shape();
      const springY = h - r - 1.05;
      sh.moveTo(-w / 2, 0);
      sh.lineTo(-w / 2, h);
      sh.lineTo(w / 2, h);
      sh.lineTo(w / 2, 0);
      sh.lineTo(r, 0);
      sh.lineTo(r, springY);
      sh.absarc(0, springY, r, 0, Math.PI, false);
      sh.lineTo(-r, 0);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2 });
      geo.translate(0, 0, -thick / 2);
      applyBoxUV(geo, 2.4, 2.4, false);
      const m = new THREE.Mesh(geo, plasterMat);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    // 근경·중경·원경 안개 속까지 고립감이 느껴지도록 비대칭 배치
    [
      // [x, z, rotY, width, height, radius, depth]
      [-26.5,  -8.0,  1.28, 5.6,  8.6, 1.95, 0.95],
      [ 27.5,   4.5, -1.42, 6.2,  9.4, 2.15, 1.05],
      [-34.0,  16.5,  0.85, 5.2,  7.8, 1.75, 0.88],
      [ 36.0, -21.0, -0.62, 6.8, 10.6, 2.35, 1.10],
      [-46.0, -34.0,  0.42, 7.6, 11.8, 2.65, 1.20],
      [ 54.0,  26.0, -1.05, 7.0, 10.4, 2.40, 1.10],
      [-18.0, -48.0,  0.14, 8.2, 12.2, 2.85, 1.25],
      [ 22.0, -56.0, -0.22, 6.4,  9.6, 2.15, 1.00],
    ].forEach(([ax, az, rotY, aw, ah, ar, ad]) => {
      const arch = makeLoneArch(aw, ah, ar, ad);
      arch.position.set(ax, terrainHeightAt(ax, az) - 0.35, az);
      arch.rotation.y = rotY;
      g.add(arch);
    });

    // 5. 초원 한가운데 벽 없이 덩그러니 서 있는 흰색 문(Doors to Nowhere) 6기!
    const makeStandaloneDoor = (mode = "ajar") => {
      const dg = new THREE.Group();
      const dw = 1.65, dh = 3.15, fT = 0.16, fD = 0.28;
      // 3면 흰색 문틀 (좌·우·상단 + 얇은 문턱)
      const postL = new THREE.Mesh(new THREE.BoxGeometry(fT, dh, fD), plasterMat);
      postL.position.set(-dw / 2 - fT / 2, dh / 2, 0);
      const postR = new THREE.Mesh(new THREE.BoxGeometry(fT, dh, fD), plasterMat);
      postR.position.set(dw / 2 + fT / 2, dh / 2, 0);
      const head = new THREE.Mesh(new THREE.BoxGeometry(dw + fT * 2 + 0.14, fT + 0.04, fD + 0.04), plasterMat);
      head.position.set(0, dh + fT / 2, 0);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(dw + fT * 2 + 0.10, 0.10, fD + 0.12), plasterMat);
      sill.position.set(0, 0.05, 0);
      dg.add(postL, postR, head, sill);

      if (mode === "void" || mode === "glow") {
        // 문틀 안쪽이 칠흑 같은 별빛 우주 or 몽환적인 연보라 빛으로 채워진 초현실 포털 문!
        const portal = new THREE.Mesh(new THREE.PlaneGeometry(dw - 0.04, dh - 0.06), mode === "void" ? voidDoorMat : palePortalMat);
        portal.position.set(0, dh / 2, 0);
        portal.material.side = THREE.DoubleSide;
        dg.add(portal);
      }
      // 실제 살짝 열려 있거나 닫혀 있는 흰색 패널 문짝 + 둥근 황동 손잡이
      const pivot = new THREE.Group();
      pivot.position.set(-dw / 2, 0.08, 0);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(dw - 0.04, dh - 0.10, 0.08), doorWoodWhiteMat);
      leaf.position.set(dw / 2 - 0.02, (dh - 0.10) / 2, 0);
      // 문짝 상·하단 릴리프 몰딩 패널
      for (const py of [0.78, 2.08]) {
        const inset = new THREE.Mesh(new THREE.BoxGeometry(dw - 0.44, 0.96, 0.11), plasterMat);
        inset.position.set(dw / 2 - 0.02, py, 0);
        pivot.add(inset);
      }
      const knobF = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), brassKnobMat);
      knobF.position.set(dw - 0.22, 1.32, 0.08);
      const knobB = knobF.clone();
      knobB.position.z = -0.08;
      pivot.add(leaf, knobF, knobB);
      pivot.rotation.y = mode === "void" ? 1.18 : (mode === "glow" ? -0.95 : 0.48);
      dg.add(pivot);
      return dg;
    };

    [
      [-23.5,  10.2,  1.15, "ajar"],
      [ 24.0, -11.5, -1.25, "void"],
      [-31.5, -24.0,  0.55, "glow"],
      [ 32.5,  19.0, -0.78, "ajar"],
      [-42.0,   1.5,  1.65, "ajar"],
      [ 46.0,  -4.0, -1.52, "void"],
    ].forEach(([dx, dz, rotY, mode]) => {
      const door = makeStandaloneDoor(mode);
      door.position.set(dx, terrainHeightAt(dx, dz) - 0.18, dz);
      door.rotation.y = rotY;
      g.add(door);
    });

    // 6. 안개 낀 먼 초원 언덕 위 기울어진 거울 모노리스 3기 (구름과 연보라 하늘을 조용히 반사)
    const mirrorMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6e4f2, roughness: 0.04, metalness: 0.96, clearcoat: 1.0, envMapIntensity: 1.55,
    });
    [
      [-58, -42, 7.5, 9.5,  0.22,  0.14],
      [ 64, -36, 8.2, 10.5, -0.35, -0.16],
      [ 52,  46, 6.8, 8.8,  0.48,  0.12],
    ].forEach(([mx, mz, mw, mh, ry, rz]) => {
      const mono = new THREE.Mesh(new THREE.BoxGeometry(mw, mh, 0.45), mirrorMat);
      mono.position.set(mx, terrainHeightAt(mx, mz) + mh * 0.42, mz);
      mono.rotation.set(0.06, ry, rz);
      g.add(mono);
    });

    // 7. 플로팅 스크린을 초원에 조용히 세워 두는 얇은 오프화이트 콘크리트 모놀리스 받침대 2기 + 후면 문 상단 얇은 캐노피
    for (const sx of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 19.6, 0.55), plasterMat);
      pylon.position.set(sx * 16.0, 9.6, ROOM.zMin + 0.55);
      g.add(pylon);
    }
    // (라운지 텔레포트 독립화: 초원 한가운데 떠 있던 rearCap 제거)

    // 8. 고립감을 더하는 단 하나의 외로운 벤치 & 먼 들판의 외등 1기 (과밀 금지 · 미니멀 여백 유지!)
    const stainlessMat = new THREE.MeshStandardMaterial({
      color: 0xd4d8e2,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [2, 1], color: true, aniso }),
      roughness: 0.34, metalness: 0.80, envMapIntensity: 0.95,
    });
    const loneBench = this._makeStainlessBench(stainlessMat, 3.0);
    loneBench.position.set(-25.2, terrainHeightAt(-25.2, 2.5) - 0.12, 2.5);
    loneBench.rotation.y = -0.35;
    g.add(loneBench);

    const poleX = 29.0, poleZ = -28.0;
    const poleY = terrainHeightAt(poleX, poleZ) - 0.2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 7.6, 10), plasterMat);
    pole.position.set(poleX, poleY + 3.8, poleZ);
    const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xf6ebd4, transparent: true, opacity: 0.90 });
    this.wonderFadeMats.push({ m: lampBulbMat, base: 0.90, kind: "dreamcore" });
    const lampGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), lampBulbMat);
    lampGlobe.position.set(poleX, poleY + 7.72, poleZ);
    const lampLight = new THREE.PointLight(0xf6e6c4, 24, 22, 1.8);
    lampLight.position.set(poleX, poleY + 7.4, poleZ);
    this.wonderLights.push({ l: lampLight, base: 24, kind: "dreamcore" });
    g.add(pole, lampGlobe, lampLight);

    // 7. ★ 드림코어 초원 전용: 실물 일체형 화이트 수지 모노블록 야외 의자 24석 (곡선 팔걸이·5단 등받이 살·벌어진 4다리 완전 결합!) ★
    const monoWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf3f1f6, roughness: 0.36, metalness: 0.02, envMapIntensity: 0.56,
    });
    const dcCnt = 24;
    const dcDum = new THREE.Object3D();
    const dcSeatGeo  = makeBeveledPadGeo(0.54, 0.50, 0.055, 0.09, 0.016, 10);
    const dcCrestGeo = makeCurvedBackGeo(0.52, 0.12, 0.98, 0.034, 18);
    // 좌·우 일체형 앞다리 -> 곡선 팔걸이 -> 뒷등받이 프레임 연속 튜브 + 뒷다리 2개!
    const dcFrameL = makeTubeCurveGeo([[-0.25, 0.0, -0.24], [-0.24, 0.44, -0.22], [-0.25, 0.65, -0.20], [-0.26, 0.66, 0.18], [-0.25, 0.96, 0.27]], 0.022, 24, 10);
    const dcFrameR = makeTubeCurveGeo([[ 0.25, 0.0, -0.24], [ 0.24, 0.44, -0.22], [ 0.25, 0.65, -0.20], [ 0.26, 0.66, 0.18], [ 0.25, 0.96, 0.27]], 0.022, 24, 10);
    const dcRearL  = makeTubeCurveGeo([[-0.26, 0.0, 0.26], [-0.23, 0.44, 0.21], [-0.25, 0.66, 0.22]], 0.022, 12, 10);
    const dcRearR  = makeTubeCurveGeo([[ 0.26, 0.0, 0.26], [ 0.23, 0.44, 0.21], [ 0.25, 0.66, 0.22]], 0.022, 12, 10);
    const dcSlatGeo = makeTubeCurveGeo([[0, 0.45, 0.21], [0, 0.68, 0.24], [0, 0.93, 0.28]], 0.016, 10, 8);
    const dcShdGeo  = new THREE.PlaneGeometry(0.95, 0.95); dcShdGeo.rotateX(-Math.PI / 2);

    const dcSeat  = new THREE.InstancedMesh(dcSeatGeo,  monoWhiteMat, dcCnt);
    const dcCrest = new THREE.InstancedMesh(dcCrestGeo, monoWhiteMat, dcCnt);
    const dcFL    = new THREE.InstancedMesh(dcFrameL,   monoWhiteMat, dcCnt);
    const dcFR    = new THREE.InstancedMesh(dcFrameR,   monoWhiteMat, dcCnt);
    const dcRL    = new THREE.InstancedMesh(dcRearL,    monoWhiteMat, dcCnt);
    const dcRR    = new THREE.InstancedMesh(dcRearR,    monoWhiteMat, dcCnt);
    const dcSlats = new THREE.InstancedMesh(dcSlatGeo,  monoWhiteMat, dcCnt * 5);
    const dcShd   = new THREE.InstancedMesh(dcShdGeo,   getChairContactShadowMat(), dcCnt);
    let dcSI = 0;
    for (let i = 0; i < dcCnt; i++) {
      const sp = buildSeatPoseForTheme(i, "dreamcore");
      const jYaw = (((i * 37) % 11) - 5) * 0.045;
      const cos = Math.cos(jYaw), sin = Math.sin(jYaw);
      dcDum.rotation.set(0, jYaw, 0); dcDum.scale.set(1, 1, 1);
      dcDum.position.set(sp.x, sp.y + 0.008, sp.z); dcDum.updateMatrix(); dcShd.setMatrixAt(i, dcDum.matrix);
      dcDum.position.set(sp.x, sp.y, sp.z); dcDum.updateMatrix();
      dcFL.setMatrixAt(i, dcDum.matrix); dcFR.setMatrixAt(i, dcDum.matrix);
      dcRL.setMatrixAt(i, dcDum.matrix); dcRR.setMatrixAt(i, dcDum.matrix);
      dcDum.position.set(sp.x, sp.y + 0.42, sp.z); dcDum.updateMatrix(); dcSeat.setMatrixAt(i, dcDum.matrix);
      dcDum.position.set(sp.x - sin * 0.24, sp.y + 0.88, sp.z - cos * 0.24); dcDum.updateMatrix(); dcCrest.setMatrixAt(i, dcDum.matrix);
      for (const slx of [-0.15, -0.075, 0, 0.075, 0.15]) {
        dcDum.position.set(sp.x + slx * cos, sp.y, sp.z - slx * sin);
        dcDum.rotation.set(0, jYaw, 0); dcDum.updateMatrix();
        dcSlats.setMatrixAt(dcSI++, dcDum.matrix);
      }
    }
    [dcSeat, dcCrest, dcFL, dcFR, dcRL, dcRR, dcSlats, dcShd].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    g.add(dcSeat, dcCrest, dcFL, dcFR, dcRL, dcRR, dcSlats, dcShd);

    this.dreamcoreIrTex = null;
    g.visible = !!(this.pal && this.pal.dreamcore);
    batchStaticGroup(g);
    this.scene.add(g);
    this.dreamcoreGroup = g;
  }

  /* ── 신 맵 4: Y2K — 2000s 하이틴 · 스티커 룸 (핑크 메탈릭 사물함 · 핀보드 콜라주 · 실제 2000s 영화 포스터 · 다이컷 스티커 44장 · CRT TV · 페어리라이트 · 미러볼) ── */
  _buildY2kArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const ceilY = 26.2;
    const aoMat = this._getAoStripMat();

    const satinChromeMat = new THREE.MeshStandardMaterial({
      color: 0xdce2ec,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [2, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [2, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: loadPbrTex(C + "brushed_metal_rough.webp", { repeat: [2, 1], color: false, aniso }),
      roughness: 0.22, metalness: 0.88, envMapIntensity: 1.25,
    });

    const lockerMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "y2k_locker_albedo.webp", { repeat: [2, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "y2k_locker_normal.webp", { repeat: [2, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: loadPbrTex(W + "y2k_locker_rough.webp", { repeat: [2, 1], color: false, aniso }),
      roughness: 0.42, metalness: 0.36, envMapIntensity: 0.85,
    });
    const lockerSideMat = new THREE.MeshStandardMaterial({
      color: 0xe6afc8, roughness: 0.40, metalness: 0.16, envMapIntensity: 0.65,
    });
    const kickBaseMat = new THREE.MeshStandardMaterial({ color: 0xf4e8ee, roughness: 0.45, metalness: 0.04 });
    const pearlCreamMat = new THREE.MeshPhysicalMaterial({
      color: 0xfbf4f7, roughness: 0.24, metalness: 0.04, clearcoat: 0.65, clearcoatRoughness: 0.18, envMapIntensity: 0.95,
    });
    const ribbonPinkMat = new THREE.MeshPhysicalMaterial({
      color: 0xf69ec6, roughness: 0.34, metalness: 0.04, sheen: 0.85, sheenRoughness: 0.38, sheenColor: 0xffe4f2, envMapIntensity: 0.62,
    });
    const tapeMat = new THREE.MeshStandardMaterial({
      color: 0xfff0f6, roughness: 0.55, metalness: 0.0, transparent: true, opacity: 0.54, depthWrite: false,
    });
    const acrylicPinkMat = new THREE.MeshPhysicalMaterial({
      color: 0xf88cc4, roughness: 0.14, metalness: 0.04, clearcoat: 0.90, clearcoatRoughness: 0.10,
      envMapIntensity: 1.05, transparent: true, opacity: 0.72,
    });
    const acrylicSkyMat = new THREE.MeshPhysicalMaterial({
      color: 0x98d6fc, roughness: 0.14, metalness: 0.04, clearcoat: 0.90, clearcoatRoughness: 0.10,
      envMapIntensity: 1.05, transparent: true, opacity: 0.70,
    });
    this.wonderFadeMats.push(
      { m: acrylicPinkMat, base: 0.72, kind: "y2k" },
      { m: acrylicSkyMat,  base: 0.70, kind: "y2k" },
    );

    // 0. 2000s 소녀소녀 코케트·프린세스 침실 건축 디테일:
    //    크림 펄 2단 크라운 몰딩 + 실사 1024px 베이비핑크 마틀라쎄 퀼팅 벨벳 패널 + 3D 진주알 & 새틴 리본 보우 + 4코너 시어 블러시 커튼!
    const midZ = (ROOM.zMax + ROOM.zMin) / 2;
    const roomD = ROOM.zMax - ROOM.zMin;
    const CH = "/watchroom/textures/chanel/";
    for (const sx of [-1, 1]) {
      const cr1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, roomD), pearlCreamMat);
      cr1.position.set(sx * (ROOM.xMax - 0.16), ceilY - 0.12, midZ);
      const cr2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, roomD), ribbonPinkMat);
      cr2.position.set(sx * (ROOM.xMax - 0.08), ceilY - 0.30, midZ);
      g.add(cr1, cr2);
    }
    for (const fz of [ROOM.zMin + 0.16, ROOM.zMax - 0.16]) {
      const crF = new THREE.Mesh(new THREE.BoxGeometry(wallW, 0.24, 0.32), pearlCreamMat);
      crF.position.set(0, ceilY - 0.12, fz);
      g.add(crF);
    }

    // 0-B) 4개 코너에 부드럽게 드리운 시어 블러시 보일 커튼 드레이프 + 새틴 핑크 타이백 리본 (소녀 침실의 포근한 실루엣!)
    const sheerDrapeMat = new THREE.MeshPhysicalMaterial({
      color: 0xffeef6, roughness: 0.82, metalness: 0.0, sheen: 0.90, sheenRoughness: 0.52, sheenColor: 0xffd0e6,
      transparent: true, opacity: 0.72, side: THREE.DoubleSide,
    });
    this.wonderFadeMats.push({ m: sheerDrapeMat, base: 0.72, kind: "y2k" });
    [[-1, -18.8], [1, -18.8], [-1, 27.6], [1, 27.6]].forEach(([sx, cz]) => {
      const by = groundY(cz, sx * (ROOM.xMax - 1.0));
      const dH = ceilY - by - 0.4;
      const dg = new THREE.Group();
      for (let f = 0; f < 4; f++) {
        const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, dH, 10, 1, true), sheerDrapeMat);
        fold.position.set(0, by + dH / 2, (f - 1.5) * 0.38);
        dg.add(fold);
      }
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.055, 8, 20), ribbonPinkMat);
      tie.rotation.x = Math.PI / 2;
      tie.scale.set(0.55, 1.15, 1.0);
      tie.position.set(0, by + dH * 0.36, 0);
      dg.add(tie);
      dg.position.set(sx * (ROOM.xMax - 0.45), 0, cz);
      g.add(dg);
    });

    // 1. 좌·우 하단 3D 2000s 하이틴 핑크 메탈릭 사물함 뱅크 (2000·2001·2002·2003 엠블럼 + 3D 선반 상판 + 바닥 접촉 AO!)
    const lockerMats = [lockerSideMat, lockerSideMat, satinChromeMat, kickBaseMat, lockerSideMat, lockerSideMat];
    for (const sx of [-1, 1]) {
      const mArr = lockerMats.slice();
      mArr[sx > 0 ? 1 : 0] = lockerMat;
      for (let i = 0; i < 5; i++) {
        const lz = -13.0 + i * 9.0;
        const by = groundY(lz, sx * (ROOM.xMax - 1.2));
        const lkW = 7.4, lkH = 3.15, lkD = 0.62;
        const locker = new THREE.Mesh(new THREE.BoxGeometry(lkD, lkH, lkW), mArr);
        locker.position.set(sx * (ROOM.xMax - lkD / 2 - 0.02), by + lkH / 2 + 0.16, lz);
        const kick = new THREE.Mesh(new THREE.BoxGeometry(lkD - 0.08, 0.16, lkW), kickBaseMat);
        kick.position.set(sx * (ROOM.xMax - lkD / 2 - 0.02), by + 0.08, lz);
        const shelfTop = new THREE.Mesh(new THREE.BoxGeometry(lkD + 0.14, 0.08, lkW + 0.16), pearlCreamMat);
        shelfTop.position.set(sx * (ROOM.xMax - lkD / 2 - 0.04), by + lkH + 0.20, lz);
        const aoFl = new THREE.Mesh(new THREE.PlaneGeometry(0.95, lkW + 0.3), aoMat);
        aoFl.rotation.x = -Math.PI / 2;
        if (sx > 0) aoFl.rotation.z = Math.PI;
        aoFl.position.set(sx * (ROOM.xMax - lkD - 0.48), by + 0.02, lz);
        g.add(locker, kick, shelfTop, aoFl);
      }
    }

    // 2. 사물함 상판 위 2000s 레트로 소품: 반투명 핑크/블루 미니 CRT TV (실사 스캔라인 화면!) + 실버 Y2K CD 붐박스
    const crtTex = loadPbrTex(W + "y2k_crt_screen.webp", { repeat: [1, 1], color: true, aniso });
    const crtScrMat = new THREE.MeshStandardMaterial({
      map: crtTex, color: 0x241c28, emissive: 0xffffff, emissiveMap: crtTex, emissiveIntensity: 0.72,
      roughness: 0.14, metalness: 0.08, transparent: true, opacity: 1.0,
    });
    const boomSpeakerMat = new THREE.MeshStandardMaterial({ color: 0x1e1824, roughness: 0.85, metalness: 0.15 });
    const lcdGlowMat = new THREE.MeshStandardMaterial({
      color: 0x60d8ff, emissive: 0x38bdf8, emissiveIntensity: 0.85, roughness: 0.2, transparent: true, opacity: 0.95,
    });
    this.wonderFadeMats.push(
      { m: crtScrMat, base: 1.0, baseEmissive: 0.72, kind: "y2k" },
      { m: lcdGlowMat, base: 0.95, baseEmissive: 0.85, kind: "y2k" },
    );

    for (const sx of [-1, 1]) {
      [[-12.6, 0], [5.4, 1]].forEach(([tz, ti]) => {
        const by = groundY(tz, sx * (ROOM.xMax - 1.0)) + 3.40;
        const tv = new THREE.Group();
        const shellMat = ((ti + (sx > 0 ? 1 : 0)) % 2 === 0) ? acrylicPinkMat : acrylicSkyMat;
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.56, 0.68), shellMat);
        body.position.set(0, 0.28, 0);
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.58), satinChromeMat);
        bezel.position.set(-sx * 0.24, 0.30, 0);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.38), crtScrMat);
        scr.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        scr.position.set(-sx * 0.275, 0.30, 0);
        for (const az of [-0.14, 0.14]) {
          const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.010, 0.52, 6), satinChromeMat);
          ant.position.set(0, 0.76, az);
          ant.rotation.x = az > 0 ? 0.38 : -0.38;
          tv.add(ant);
        }
        tv.add(body, bezel, scr);
        tv.position.set(sx * (ROOM.xMax - 0.38), by, tz);
        tv.rotation.y = sx * -0.14;
        g.add(tv);
      });

      for (const bz of [-3.6, 14.4]) {
        const by = groundY(bz, sx * (ROOM.xMax - 1.0)) + 3.40;
        const bx = new THREE.Group();
        const mainB = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.84), satinChromeMat);
        mainB.position.set(0, 0.17, 0);
        for (const spz of [-0.26, 0.26]) {
          const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 16), boomSpeakerMat);
          sp.rotation.z = Math.PI / 2;
          sp.position.set(-sx * 0.16, 0.16, spz);
          bx.add(sp);
        }
        const lcd = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.20), lcdGlowMat);
        lcd.position.set(-sx * 0.16, 0.24, 0);
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.58), acrylicPinkMat);
        handle.position.set(0, 0.40, 0);
        bx.add(mainB, lcd, handle);
        bx.position.set(sx * (ROOM.xMax - 0.34), by, bz);
        bx.rotation.y = sx * 0.10;
        g.add(bx);
      }
    }

    // 3. 상단 침실 포스터 & 실사 핀보드 콜라주 월 (테이프 모서리 · 실제 2000s 하이틴 명작 8편 + 실사 콜라주 2종!)
    const pb1Tex = loadPbrTex(W + "y2k_pinboard_1.webp", { repeat: [1, 1], color: true, aniso });
    const pb2Tex = loadPbrTex(W + "y2k_pinboard_2.webp", { repeat: [1, 1], color: true, aniso });
    const pb1Mat = new THREE.MeshStandardMaterial({
      map: pb1Tex, color: 0x524658, emissive: 0xffffff, emissiveMap: pb1Tex, emissiveIntensity: 0.44,
      roughness: 0.42, metalness: 0.02, transparent: false,
    });
    const pb2Mat = new THREE.MeshStandardMaterial({
      map: pb2Tex, color: 0x524658, emissive: 0xffffff, emissiveMap: pb2Tex, emissiveIntensity: 0.44,
      roughness: 0.42, metalness: 0.02, transparent: false,
    });
    this.wonderFadeMats.push(
      { m: pb1Mat, base: 1.0, baseEmissive: 0.44, keepOpaque: true, kind: "y2k" },
      { m: pb2Mat, base: 1.0, baseEmissive: 0.44, keepOpaque: true, kind: "y2k" },
    );

    const teen2000sIds = [10625, 9603, 8835, 4951, 10330, 9880, 10096, 194];
    const postFallbackA = loadPbrTex(W + "y2k_poster_a.webp", { repeat: [1, 1], color: true, aniso });
    const postFallbackB = loadPbrTex(W + "y2k_poster_b.webp", { repeat: [1, 1], color: true, aniso });
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xf4edf2, roughness: 0.85 });
    let mvIdx = 0;

    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const bz = -11.5 + i * 10.6;
        const by = groundY(bz, sx * (ROOM.xMax - 1.2));
        const wallY = by + 6.8;

        const pbFrame = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.46, 4.56), pearlCreamMat);
        pbFrame.position.set(sx * (ROOM.xMax - 0.14), wallY + 0.1, bz - 2.3);
        const pbFace = new THREE.Mesh(new THREE.PlaneGeometry(4.36, 3.26), ((i + (sx > 0 ? 1 : 0)) % 2 === 0) ? pb1Mat : pb2Mat);
        pbFace.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        pbFace.position.set(sx * (ROOM.xMax - 0.21), wallY + 0.1, bz - 2.3);
        g.add(pbFrame, pbFace);

        const fbTex = (mvIdx % 2 === 0) ? postFallbackA : postFallbackB;
        const pMat = new THREE.MeshStandardMaterial({
          map: fbTex, color: 0x504458, emissive: 0xffffff, emissiveMap: fbTex, emissiveIntensity: 0.48,
          roughness: 0.30, metalness: 0.02, transparent: false,
        });
        this.wonderFadeMats.push({ m: pMat, base: 1.0, baseEmissive: 0.48, keepOpaque: true, kind: "y2k" });
        this._bindRealPoster(pMat, teen2000sIds[mvIdx % teen2000sIds.length]);
        mvIdx++;

        const tilt = ((i % 2 === 0) ? 0.045 : -0.04) * sx;
        const pGrp = new THREE.Group();
        const paperBack = new THREE.Mesh(new THREE.BoxGeometry(0.03, 3.55, 2.40), paperMat);
        const pFace = new THREE.Mesh(new THREE.PlaneGeometry(2.28, 3.42), pMat);
        pFace.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        pFace.position.x = -sx * 0.02;
        pGrp.add(paperBack, pFace);
        for (const tz of [-1.05, 1.05]) {
          const tp = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.14), tapeMat);
          tp.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
          tp.rotation.z = (tz < 0 ? 0.55 : -0.55) * sx;
          tp.position.set(-sx * 0.03, 1.66, tz);
          pGrp.add(tp);
        }
        pGrp.rotation.x = tilt;
        pGrp.position.set(sx * (ROOM.xMax - 0.12), wallY - 0.15, bz + 2.55);
        g.add(pGrp);
      }

      const garTex = loadPbrTex(W + "y2k_polaroid_garland.webp", { repeat: [1, 1], color: true, aniso });
      garTex.wrapS = garTex.wrapT = THREE.ClampToEdgeWrapping;
      const garMat = new THREE.MeshStandardMaterial({
        map: garTex, color: 0x3a2e3e, emissive: 0xffffff, emissiveMap: garTex, emissiveIntensity: 0.45,
        alphaTest: 0.14, transparent: true, opacity: 1.0, roughness: 0.35, side: THREE.DoubleSide,
      });
      this.wonderFadeMats.push({ m: garMat, base: 1.0, baseEmissive: 0.45, keepOpaque: true, kind: "y2k" });
      for (const gz of [-11.5, -0.9, 9.7, 20.3]) {
        const by = groundY(gz, sx * (ROOM.xMax - 1.2));
        const garMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8), garMat);
        garMesh.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        garMesh.position.set(sx * (ROOM.xMax - 0.25), by + 10.1, gz);
        g.add(garMesh);
      }
    }

    // 4. 2000s 실사 다이컷 비닐 스티커 17종 (4번째 이미지 소프트걸 11종 + Y2K 크롬 6종, 총 44장 고밀도 부착!)
    const stickerCatalog = [
      { file: "y2k_stk_lips.webp",     w: 0.96, h: 0.66 },
      { file: "y2k_stk_rainbow.webp",  w: 0.80, h: 0.78 },
      { file: "y2k_stk_behappy.webp",  w: 0.98, h: 0.65 },
      { file: "y2k_stk_choker.webp",   w: 1.02, h: 0.56 },
      { file: "y2k_stk_instax.webp",   w: 0.78, h: 0.80 },
      { file: "y2k_stk_diamond.webp",  w: 0.66, h: 0.58 },
      { file: "y2k_stk_stars.webp",    w: 0.68, h: 0.74 },
      { file: "y2k_stk_polaroid.webp", w: 0.66, h: 0.90 },
      { file: "y2k_stk_clips.webp",    w: 0.72, h: 0.56 },
      { file: "y2k_stk_damn.webp",     w: 0.88, h: 0.38 },
      { file: "y2k_stk_bluestar.webp", w: 0.64, h: 0.88 },
      { file: "y2k_stk_heart.webp",    w: 0.88, h: 0.78 },
      { file: "y2k_stk_oval.webp",     w: 0.96, h: 0.70 },
      { file: "y2k_stk_cyber1.webp",   w: 1.04, h: 0.42 },
      { file: "y2k_stk_cyber2.webp",   w: 0.94, h: 0.48 },
      { file: "y2k_stk_cyber3.webp",   w: 0.88, h: 0.46 },
      { file: "y2k_stk_cyber4.webp",   w: 0.84, h: 0.56 },
    ];
    const stkMats = stickerCatalog.map((sd) => {
      const st = loadPbrTex(W + sd.file, { repeat: [1, 1], color: true, aniso });
      st.wrapS = st.wrapT = THREE.ClampToEdgeWrapping;
      const m = new THREE.MeshStandardMaterial({
        map: st, color: 0x988ca0, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.32,
        alphaTest: 0.16, transparent: true, opacity: 1.0, roughness: 0.24, metalness: 0.04,
      });
      this.wonderFadeMats.push({ m, base: 1.0, baseEmissive: 0.32, keepOpaque: true, kind: "y2k" });
      return { m, w: sd.w, h: sd.h };
    });

    let stkCursor = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const lz = -13.0 + i * 9.0;
        const by = groundY(lz, sx * (ROOM.xMax - 1.2));
        for (const [dz, dy, rot] of [[-2.4, 2.05, 0.14], [-0.8, 1.45, -0.16], [1.1, 2.25, -0.12], [2.6, 1.55, 0.18]]) {
          const sk = stkMats[stkCursor % stkMats.length];
          stkCursor++;
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sk.w * 0.82, sk.h * 0.82), sk.m);
          mesh.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
          mesh.rotation.z = rot * sx;
          mesh.position.set(sx * (ROOM.xMax - 0.665), by + dy, lz + dz);
          g.add(mesh);
        }
      }
      for (let i = 0; i < 4; i++) {
        const bz = -11.5 + i * 10.6;
        const by = groundY(bz, sx * (ROOM.xMax - 1.2));
        for (const [dz, dy, rot] of [[0.35, 8.2, -0.12], [0.55, 5.2, 0.15], [4.25, 7.8, 0.14], [4.15, 5.0, -0.15]]) {
          const sk = stkMats[stkCursor % stkMats.length];
          stkCursor++;
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sk.w * 1.12, sk.h * 1.12), sk.m);
          mesh.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
          mesh.rotation.z = rot * sx;
          mesh.position.set(sx * (ROOM.xMax - 0.16), by + dy, bz + dz);
          g.add(mesh);
        }
      }
    }
    [
      [-4.2, 3.1, 0.14, 0], [-5.3, 1.9, -0.15, 1], [-2.8, 1.8, 0.10, 2], [-3.6, 4.1, -0.12, 13],
      [ 4.2, 3.1, -0.13, 3], [ 5.3, 1.9, 0.16, 4], [ 2.8, 1.8, -0.09, 11], [ 3.6, 4.1, 0.12, 14],
    ].forEach(([bx, dy, rot, si]) => {
      const sk = stkMats[si % stkMats.length];
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sk.w * 1.22, sk.h * 1.22), sk.m);
      mesh.rotation.y = Math.PI;
      mesh.rotation.z = rot;
      mesh.position.set(bx, LOUNGE_FLOOR_Y + dy, ROOM.zMax - 0.12);
      g.add(mesh);
    });

    // 5. 실제 CD 크기의 2000s 침실 홀로그램 CD 모자이크 월 클러스터
    const cdTex = loadPbrTex(W + "y2k_cd_albedo.webp", { repeat: [1, 1], color: true, aniso });
    const cdMat = new THREE.MeshPhysicalMaterial({
      map: cdTex, color: 0xffffff, roughness: 0.12, metalness: 0.90,
      clearcoat: 1.0, clearcoatRoughness: 0.05, iridescence: 1.0, iridescenceIOR: 1.42,
      envMapIntensity: 1.55, side: THREE.DoubleSide,
    });
    const cdGeo = new THREE.RingGeometry(0.06, 0.28, 32);
    this.y2kDiscs = [];
    for (const sx of [-1, 1]) {
      for (const cz of [-6.0, 14.8]) {
        const by = groundY(cz, sx * (ROOM.xMax - 1.2));
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 3; c++) {
            const disc = new THREE.Mesh(cdGeo, cdMat);
            disc.position.set(sx * (ROOM.xMax - 0.16), by + 11.4 + r * 0.66, cz + (c - 1) * 0.68);
            disc.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
            g.add(disc);
            this.y2kDiscs.push({ grp: disc, speed: ((r + c) % 2 === 0 ? 0.32 : -0.26) * sx });
          }
        }
      }
    }

    // 6. 천장 페어리라이트 스트링 가랜드 6줄 + 중앙 회전 실버 미러볼!
    const wireMat = new THREE.MeshStandardMaterial({ color: 0xe6d6e0, roughness: 0.45, metalness: 0.35 });
    const bulbWarmMat = new THREE.MeshBasicMaterial({ color: 0xffeef6, transparent: true, opacity: 0.96 });
    const bulbPinkMat = new THREE.MeshBasicMaterial({ color: 0xffa8dc, transparent: true, opacity: 0.96 });
    this.wonderFadeMats.push(
      { m: bulbWarmMat, base: 0.96, kind: "y2k" },
      { m: bulbPinkMat, base: 0.96, kind: "y2k" },
    );
    const bulbGeo = new THREE.SphereGeometry(0.085, 8, 8);
    for (let si = 0; si < 6; si++) {
      const sz = -13.5 + si * 7.4;
      const pts = [];
      const steps = 18;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const x = ROOM.xMin + 0.8 + t * (wallW - 1.6);
        const sag = Math.sin(t * Math.PI) * (2.1 + (si % 2) * 0.6);
        pts.push(new THREE.Vector3(x, ceilY - 0.6 - sag, sz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const wireMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.014, 5, false), wireMat);
      g.add(wireMesh);
      for (let k = 1; k < steps; k++) {
        const b = new THREE.Mesh(bulbGeo, ((k + si) % 3 === 0) ? bulbPinkMat : bulbWarmMat);
        b.position.copy(pts[k]);
        b.position.y -= 0.09;
        g.add(b);
      }
    }

    const mbRod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 4.2, 8), satinChromeMat);
    mbRod.position.set(0, ceilY - 2.1, 10.0);
    const mbMat = new THREE.MeshStandardMaterial({
      color: 0xf4f7fc, roughness: 0.05, metalness: 0.98, flatShading: true, envMapIntensity: 2.2,
    });
    const mirrorball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 2), mbMat);
    mirrorball.position.set(0, ceilY - 4.5, 10.0);
    g.add(mbRod, mirrorball);
    this.y2kMirrorball = mirrorball;

    // 7. 후면 벽 핫핑크 네온 사인 ("MUSIC: ON · WORLD: OFF")
    const y2kSign = this._makeNeonSign("MUSIC: ON · WORLD: OFF", { w: 4.1, h: 0.54, bg: "#1c0d1f", fg: "#ff72c8", glow: "#ff36ad" });
    y2kSign.mesh.rotation.y = Math.PI;
    y2kSign.mesh.position.set(0, LOUNGE_FLOOR_Y + 4.58, ROOM.zMax - 0.22);
    g.add(y2kSign.mesh);
    this.wonderFadeMats.push({ m: y2kSign.mat, base: 1.0, baseEmissive: 1.35, kind: "y2k" });

    // 8. 2000s 소녀소녀 소프트걸 파스텔 룸 균형 무드 조명 (뽀얗고 포근한 크림-블러시 빛 · 과노출 0%!)
    const ylPink = new THREE.PointLight(0xffcce4, 42, 42, 1.45);
    ylPink.position.set(-11.5, 13.0, 1.0);
    const ylCream = new THREE.PointLight(0xfff2e8, 40, 42, 1.45);
    ylCream.position.set(11.5, 13.0, 6.0);
    const ylFairy = new THREE.PointLight(0xfff0f6, 38, 48, 1.45);
    ylFairy.position.set(0, 21.8, 8.0);
    const ylNeon = new THREE.PointLight(0xff96d0, 24, 18, 1.68);
    ylNeon.position.set(0, LOUNGE_FLOOR_Y + 4.4, ROOM.zMax - 1.6);
    g.add(ylPink, ylCream, ylFairy, ylNeon);
    this.wonderLights.push(
      { l: ylPink,  base: 42, kind: "y2k" },
      { l: ylCream, base: 40, kind: "y2k" },
      { l: ylFairy, base: 38, kind: "y2k" },
      { l: ylNeon,  base: 24, kind: "y2k" },
    );

    // ★ Y2K 틴 룸 전용: 실사 플러시 벨벳 파스텔 배럴 튜브 라운지 체어 24석 (부유 토러스 삭제 · 일체형 210° 벨벳 등받이 + 크롬 스위블 링!) ★
    const y2kCnt = 24;
    const y2kDum = new THREE.Object3D();
    const y2kVelvetMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: loadPbrTex(C + "velvet_seat_albedo.webp", { repeat: [1.6, 1.6], color: true, aniso }),
      normalMap: loadPbrTex(C + "velvet_seat_normal.webp", { repeat: [1.6, 1.6], color: false, aniso }),
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: loadPbrTex(C + "velvet_seat_rough.webp", { repeat: [1.6, 1.6], color: false, aniso }),
      roughness: 0.78, metalness: 0.02, envMapIntensity: 0.45,
    });
    const y2kCushMat = new THREE.MeshStandardMaterial({
      color: 0xfbf4f7,
      map: loadPbrTex(C + "velvet_seat_albedo.webp", { repeat: [1.4, 1.4], color: true, aniso }),
      normalMap: loadPbrTex(C + "velvet_seat_normal.webp", { repeat: [1.4, 1.4], color: false, aniso }),
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.76, metalness: 0.02, envMapIntensity: 0.42,
    });
    const y2kRingGeo  = new THREE.CylinderGeometry(0.42, 0.45, 0.055, 32);
    const y2kBaseGeo  = makeSculptedBowlGeo(0.42, 0.48, 0.34, 32);
    const y2kBackGeo  = makeCurvedBackGeo(0.44, 0.56, Math.PI * 1.18, 0.11, 28);
    const y2kCushGeo  = makeBeveledPadGeo(0.74, 0.70, 0.14, 0.32, 0.042, 14);
    const y2kShdGeo   = new THREE.PlaneGeometry(1.12, 1.12); y2kShdGeo.rotateX(-Math.PI / 2);

    const y2kRing = new THREE.InstancedMesh(y2kRingGeo, satinChromeMat, y2kCnt);
    const y2kBase = new THREE.InstancedMesh(y2kBaseGeo, y2kVelvetMat, y2kCnt);
    const y2kBack = new THREE.InstancedMesh(y2kBackGeo, y2kVelvetMat, y2kCnt);
    const y2kCush = new THREE.InstancedMesh(y2kCushGeo, y2kCushMat, y2kCnt);
    const y2kShd  = new THREE.InstancedMesh(y2kShdGeo,  getChairContactShadowMat(), y2kCnt);
    const y2kPal  = [0xf4a8ce, 0xa8d4f8, 0xdcb4f8, 0xf8c2dc];
    const y2kC    = new THREE.Color();
    for (let i = 0; i < y2kCnt; i++) {
      const sp = buildSeatPoseForTheme(i, "y2k");
      y2kC.setHex(y2kPal[i % y2kPal.length]);
      y2kDum.rotation.set(0, 0, 0); y2kDum.scale.set(1, 1, 1);
      y2kDum.position.set(sp.x, sp.y + 0.008, sp.z); y2kDum.updateMatrix(); y2kShd.setMatrixAt(i, y2kDum.matrix);
      y2kDum.position.set(sp.x, sp.y + 0.028, sp.z); y2kDum.updateMatrix(); y2kRing.setMatrixAt(i, y2kDum.matrix);
      y2kDum.position.set(sp.x, sp.y + 0.052, sp.z); y2kDum.updateMatrix();
      y2kBase.setMatrixAt(i, y2kDum.matrix); y2kBase.setColorAt(i, y2kC);
      y2kDum.position.set(sp.x, sp.y + 0.34, sp.z - 0.02); y2kDum.updateMatrix();
      y2kCush.setMatrixAt(i, y2kDum.matrix);
      // 210° 일체형 배럴 등받이+팔걸이가 시트 베이스에서 곧장 이어져 빈틈 0%!
      y2kDum.position.set(sp.x, sp.y + 0.34, sp.z); y2kDum.updateMatrix();
      y2kBack.setMatrixAt(i, y2kDum.matrix); y2kBack.setColorAt(i, y2kC);
    }
    [y2kRing, y2kBase, y2kBack, y2kCush, y2kShd].forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    g.add(y2kRing, y2kBase, y2kBack, y2kCush, y2kShd);

    g.visible = !!(this.pal && this.pal.y2k);
    batchStaticGroup(g, [...this.y2kDiscs.map((d) => d.grp), this.y2kMirrorball, ...this.posterMeshes]);
    this.scene.add(g);
    this.y2kGroup = g;
  }

  /* ── 신 맵 5: AGAIN 2016 — 흐린 봄 오후, 뽀얗게 날아간 역광의 텅 빈 거리 중정 ──
     (보아 Only One · 신사의 품격 · 버스커버스커 벚꽃 엔딩 낮 — 장난감 소품·네온·분홍 노을 0% · 바랜 베이지 석재 · 회색 보도블록 · 백화 격자 창문 · 연두빛 가로수) */
  _buildAgain2016Architecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const midZ = (ROOM.zMax + ROOM.zMin) / 2;
    const aoMat = this._getAoStripMat();

    // 1. 360° 2013 흐린 봄 오후 우윳빛 백화 역광 스카이 돔 (파란색·분홍 노을 0%, 암전 시 0% 소등)
    const skyTex = loadPbrTex(W + "a16_skydome_360.webp", { repeat: [1, 1], color: true, aniso });
    skyTex.wrapS = THREE.RepeatWrapping;
    skyTex.wrapT = THREE.ClampToEdgeWrapping;
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex, color: 0xffffff, side: THREE.BackSide, fog: false, depthWrite: false,
    });
    this.dimFixedMats.push({ m: skyMat, base: new THREE.Color(0xffffff) });
    this.wonderFadeMats.push({ m: skyMat, base: 1.0, kind: "again2016" });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(182, 48, 32), skyMat);
    skyDome.position.set(0, 6.0, 4.0);
    g.add(skyDome);

    // 2. 공용 실사 건축 재질 (바랜 베이지 컷 라임스톤 · 회색 보도블록 · 짙은 브론즈 철제 창살 · 백화 불투명 유리)
    const ashlarWallMat = new THREE.MeshStandardMaterial({
      color: 0xe4dccb,
      map: loadPbrTex(W + "a16_ashlar_albedo.webp", { repeat: [5, 2], color: true, aniso }),
      normalMap: loadPbrTex(W + "a16_ashlar_normal.webp", { repeat: [5, 2], color: false, aniso }),
      normalScale: new THREE.Vector2(1.18, 1.18),
      roughnessMap: loadPbrTex(W + "a16_ashlar_rough.webp", { repeat: [5, 2], color: false, aniso }),
      aoMap: loadPbrTex(W + "a16_ashlar_ao.webp", { repeat: [5, 2], color: false, aniso }),
      aoMapIntensity: 0.82, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.24,
    });
    const ashlarPierMat = new THREE.MeshStandardMaterial({
      color: 0xdfd6c4,
      map: loadPbrTex(W + "a16_ashlar_albedo.webp", { repeat: [1, 3], color: true, aniso }),
      normalMap: loadPbrTex(W + "a16_ashlar_normal.webp", { repeat: [1, 3], color: false, aniso }),
      normalScale: new THREE.Vector2(1.22, 1.22),
      roughnessMap: loadPbrTex(W + "a16_ashlar_rough.webp", { repeat: [1, 3], color: false, aniso }),
      aoMap: loadPbrTex(W + "a16_ashlar_ao.webp", { repeat: [1, 3], color: false, aniso }),
      aoMapIntensity: 0.84, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.24,
    });
    const stoneTrimMat = new THREE.MeshStandardMaterial({
      color: 0xe2dacb, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.28,
    });
    const pavementMat = new THREE.MeshStandardMaterial({
      color: 0xe6e2da,
      map: loadPbrTex(W + "a16_pavement_albedo.webp", { repeat: [26, 26], color: true, aniso }),
      normalMap: loadPbrTex(W + "a16_pavement_normal.webp", { repeat: [26, 26], color: false, aniso }),
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: loadPbrTex(W + "a16_pavement_rough.webp", { repeat: [26, 26], color: false, aniso }),
      aoMap: loadPbrTex(W + "a16_pavement_ao.webp", { repeat: [26, 26], color: false, aniso }),
      aoMapIntensity: 0.58, roughness: 0.86, metalness: 0.01, envMapIntensity: 0.32,
    });
    const darkMullionMat = new THREE.MeshStandardMaterial({
      color: 0x38342e,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 3], color: false, aniso }),
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.56, metalness: 0.52, envMapIntensity: 0.55,
    });
    const ironPostMat = new THREE.MeshStandardMaterial({
      color: 0x282725, roughness: 0.44, metalness: 0.74, envMapIntensity: 0.78,
    });

    // 창밖·창안으로 뽀얗게 날아가는 2013 역광 백화 유리 (만화 그림 0%!)
    const milkyWinTex = loadPbrTex(W + "a16_milky_window.webp", { repeat: [1, 1], color: true, aniso });
    const milkyWinMat = new THREE.MeshStandardMaterial({
      map: milkyWinTex, color: 0x423e36, emissive: 0xfff8ea, emissiveMap: milkyWinTex, emissiveIntensity: 0.88,
      roughness: 0.24, metalness: 0.04, envMapIntensity: 0.85, transparent: true, opacity: 1.0,
    });
    this.wonderFadeMats.push({ m: milkyWinMat, base: 1.0, baseEmissive: 0.88, kind: "again2016" });

    // 3. 거리 중정 바깥까지 자연스럽게 이어지는 넓은 회색 보도블록 광장 (중정 바닥 10.20m보다 0.08m 낮게 이격해 Z-fighting 0%!)
    const yOutA16 = LOUNGE_FLOOR_Y - 0.08;
    const outerPlaza = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), pavementMat);
    outerPlaza.rotation.x = -Math.PI / 2;
    outerPlaza.position.set(0, yOutA16, -12.0);
    outerPlaza.receiveShadow = true;
    g.add(outerPlaza);

    // 4. 좌·우 2층 높이 바랜 베이지 석재 거리 파사드 (상단 하늘은 100% 개방! 보아 Only One + 파주/가로수길 거리 중정)
    const facadeTopY = 18.2; // 평면 테라스(10.2m) 위로 8.0m 솟아 창문 인방·처마 겹침 0%!
    const facadeDepth = 55.0;
    const facadeCenterZ = midZ - 1.5;

    for (const sx of [-1, 1]) {
      const fX = sx * (ROOM.xMax + 0.55);
      // 4-A) 주 석재 외벽 본체
      const mainFacade = new THREE.Mesh(new THREE.BoxGeometry(1.10, facadeTopY - LOUNGE_FLOOR_Y + 1.6, facadeDepth), ashlarWallMat);
      mainFacade.position.set(fX, (facadeTopY + LOUNGE_FLOOR_Y - 1.6) / 2, facadeCenterZ);
      mainFacade.receiveShadow = true;
      g.add(mainFacade);

      // 4-B) 상단 2단 클래식 석재 코니스 + 덴틸(Dentil) 장식 블록 띠
      const cornice1 = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.36, facadeDepth + 0.4), stoneTrimMat);
      cornice1.position.set(sx * (ROOM.xMax + 0.36), facadeTopY - 0.18, facadeCenterZ);
      const cornice2 = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.24, facadeDepth + 0.2), stoneTrimMat);
      cornice2.position.set(sx * (ROOM.xMax + 0.44), facadeTopY - 0.52, facadeCenterZ);
      g.add(cornice1, cornice2);

      for (let dz = -26.0; dz <= 26.0; dz += 1.45) {
        const dent = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.30, 0.48), stoneTrimMat);
        dent.position.set(sx * (ROOM.xMax - 0.08), facadeTopY - 0.78, dz);
        g.add(dent);
      }

      // 4-C) 수직 석재 필라스터 기둥 5기 + 하단 보도블록 연석(Curb)
      const pierZs = [-21.5, -10.5, 0.5, 11.5, 22.5];
      pierZs.forEach((pz) => {
        const pH = facadeTopY - LOUNGE_FLOOR_Y + 0.4;
        const pier = new THREE.Mesh(new THREE.BoxGeometry(0.56, pH, 1.55), ashlarPierMat);
        pier.position.set(sx * (ROOM.xMax - 0.14), LOUNGE_FLOOR_Y - 0.6 + pH / 2, pz);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.28, 1.78), stoneTrimMat);
        cap.position.set(sx * (ROOM.xMax - 0.18), facadeTopY - 0.72, pz);
        g.add(pier, cap);
      });

      // 4-D) 필라스터 사이 4개 베이의 대형 리세스 격자 백화 창문 (벽면에서 0.12m 확실히 이격해 깜빡임 0%!)
      for (let bi = 0; bi < 4; bi++) {
        const wz = (pierZs[bi] + pierZs[bi + 1]) / 2;
        const by = LOUNGE_FLOOR_Y;
        const ww = 6.8;
        const wh = 4.9;
        const wy = by + 1.05 + wh / 2;

        const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), milkyWinMat);
        glass.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        glass.position.set(sx * (ROOM.xMax - 0.12), wy, wz);
        g.add(glass);

        const sill = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.20, ww + 0.48), stoneTrimMat);
        sill.position.set(sx * (ROOM.xMax - 0.24), wy - wh / 2 - 0.10, wz);
        const lint = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, ww + 0.44), stoneTrimMat);
        lint.position.set(sx * (ROOM.xMax - 0.20), wy + wh / 2 + 0.13, wz);
        g.add(sill, lint);

        for (let ci = 0; ci <= 4; ci++) {
          const mz = -ww / 2 + (ci / 4) * ww;
          const isEdge = (ci === 0 || ci === 4);
          const vbar = new THREE.Mesh(new THREE.BoxGeometry(isEdge ? 0.24 : 0.12, wh + 0.08, isEdge ? 0.16 : 0.065), darkMullionMat);
          vbar.position.set(sx * (ROOM.xMax - 0.18), wy, wz + mz);
          g.add(vbar);
        }
        const hRows = 3;
        for (let ri = 0; ri <= hRows; ri++) {
          const my = -wh / 2 + (ri / hRows) * wh;
          const isEdge = (ri === 0 || ri === hRows);
          const hbar = new THREE.Mesh(new THREE.BoxGeometry(isEdge ? 0.24 : 0.12, isEdge ? 0.16 : 0.065, ww + 0.08), darkMullionMat);
          hbar.position.set(sx * (ROOM.xMax - 0.18), wy + my, wz);
          g.add(hbar);
        }
      }

      // 4-E) 평면 테라스 전체 구간 단일 연속 보도 연석 & 바닥 AO 음영 띠 (겹침·깜빡임 0%!)
      const curbLen = (ROOM.zMax - 0.1) - (ROOM.zMin + 0.2);
      const curbCz  = ((ROOM.zMax - 0.1) + (ROOM.zMin + 0.2)) * 0.5;
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, curbLen), stoneTrimMat);
      curb.position.set(sx * (ROOM.xMax - 0.26), LOUNGE_FLOOR_Y + 0.05, curbCz);
      const aoFl = new THREE.Mesh(new THREE.PlaneGeometry(1.10, curbLen), aoMat);
      aoFl.rotation.x = -Math.PI / 2;
      if (sx > 0) aoFl.rotation.z = Math.PI;
      aoFl.position.set(sx * (ROOM.xMax - 0.90), LOUNGE_FLOOR_Y + 0.025, curbCz);
      g.add(curb, aoFl);
    }

    // 5. 전방 스크린 너머 맞은편 2013 가로수길·파주 카페거리 건물 파사드 & 캔버스 어닝
    //    ★ v287 Z-fighting 완전 제거: uWin/gWin(acrossZ+0.18)을 uFrame 전면(acrossZ+0.08) 및 건물 전면(acrossZ)보다 충분히 앞쪽 이격! ★
    const awningOliveMat = new THREE.MeshStandardMaterial({ color: 0x5c5b49, roughness: 0.90, side: THREE.DoubleSide });
    const awningCreamMat = new THREE.MeshStandardMaterial({ color: 0xd6ccb6, roughness: 0.88, side: THREE.DoubleSide });
    const acrossZ = -48.0;
    const acrossW = 86.0;
    const acrossH = 15.6;
    const acrossBldg = new THREE.Mesh(new THREE.BoxGeometry(acrossW, acrossH, 14.0), ashlarWallMat);
    acrossBldg.position.set(0, yOutA16 + acrossH / 2, acrossZ - 7.0);
    const acrossCap = new THREE.Mesh(new THREE.BoxGeometry(acrossW + 0.6, 0.42, 14.6), stoneTrimMat);
    acrossCap.position.set(0, yOutA16 + acrossH + 0.18, acrossZ - 7.0);
    const acrossCurb = new THREE.Mesh(new THREE.BoxGeometry(acrossW, 0.22, 3.6), stoneTrimMat);
    acrossCurb.position.set(0, yOutA16 + 0.11, acrossZ + 1.8);
    g.add(acrossBldg, acrossCap, acrossCurb);

    // 맞은편 상가 1층·2층 격자 창문 + 경사 캔버스 어닝 7베이 (원거리 깊이 버퍼 정밀도 보장을 위해 최소 0.10m 이상 분리!)
    for (let bi = -3; bi <= 3; bi++) {
      const bx = bi * 11.4;
      // 1층 쇼윈도 & 프레임 & 경사 어닝
      const gFrame = new THREE.Mesh(new THREE.BoxGeometry(7.5, 4.7, 0.16), darkMullionMat);
      gFrame.position.set(bx, yOutA16 + 2.7, acrossZ + 0.02); // 전면 acrossZ + 0.10
      const gWin = new THREE.Mesh(new THREE.PlaneGeometry(7.1, 4.3), milkyWinMat);
      gWin.position.set(bx, yOutA16 + 2.7, acrossZ + 0.20);   // 프레임 전면보다 +0.10m 앞 (Z-fighting 0%!)
      const awn = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.10, 1.85), (Math.abs(bi) % 2 === 0) ? awningOliveMat : awningCreamMat);
      awn.position.set(bx, yOutA16 + 5.25, acrossZ + 0.95);
      awn.rotation.x = 0.36;
      // 2층 창문 & 프레임
      const uFrame = new THREE.Mesh(new THREE.BoxGeometry(6.7, 4.5, 0.16), darkMullionMat);
      uFrame.position.set(bx, yOutA16 + 10.6, acrossZ + 0.02); // 전면 acrossZ + 0.10
      const uWin = new THREE.Mesh(new THREE.PlaneGeometry(6.3, 4.1), milkyWinMat);
      uWin.position.set(bx, yOutA16 + 10.6, acrossZ + 0.20);   // 프레임 전면보다 +0.10m 앞 (Z-fighting 0%!)
      g.add(gFrame, gWin, awn, uFrame, uWin);
    }

    // 6. 스크린 양옆 슬림 무광 철골 지지 기둥 + 후면 출입구 상단 석재 코니스 마감
    for (const sx of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.28, 15.6, 0.34), darkMullionMat);
      pylon.position.set(sx * 16.0, LOUNGE_FLOOR_Y + 7.8, ROOM.zMin + 0.50);
      g.add(pylon);
    }
    // (라운지 텔레포트 독립화: 중정 후면 라운지 벽 캡 제거)

    // 7. 키 큰 봄 느티나무 가로수 8그루 (담장 안쪽 보도블록 보호판 식재 4그루 + 전방 거리 가로수 4그루 — 브로콜리 덤불 0%!)
    const treeTex = loadPbrTex(W + "a16_spring_tree.webp", { repeat: [1, 1], color: true, aniso });
    treeTex.wrapS = treeTex.wrapT = THREE.ClampToEdgeWrapping;
    const treeMat = new THREE.MeshStandardMaterial({
      map: treeTex, color: 0xf0ece0, emissive: 0xf4f0e4, emissiveMap: treeTex, emissiveIntensity: 0.16,
      alphaTest: 0.28, transparent: true, opacity: 1.0, depthWrite: true, roughness: 0.86, side: THREE.DoubleSide,
    });
    this.wonderFadeMats.push({ m: treeMat, base: 1.0, baseEmissive: 0.16, kind: "again2016" });

    const grateGeo = new THREE.BoxGeometry(1.75, 0.06, 1.75);
    const makeBotanicalStreetTree = (hMeters = 15.0, yaw = 0, withGrate = true) => {
      const tg = new THREE.Group();
      if (withGrate) {
        const grate = new THREE.Mesh(grateGeo, ironPostMat);
        grate.position.y = 0.03;
        tg.add(grate);
      }
      // 고해상도 줄기·가지·봄 잎사귀 크로스 빌보드 3면 교차 (어느 각도에서도 입체적 수관 & 줄기 노출!)
      const wMeters = hMeters * 0.96;
      const pGeo = new THREE.PlaneGeometry(wMeters, hMeters);
      for (let k = 0; k < 3; k++) {
        const pl = new THREE.Mesh(pGeo, treeMat);
        pl.position.y = hMeters * 0.50;
        pl.rotation.y = yaw + (k / 3) * Math.PI;
        tg.add(pl);
      }
      return tg;
    };

    // 7-A) 전방 광장 코너 보도블록 보호판 식재 가로수 2그루 (반지름 3.9m -> x=±15.3±3.9 = ±19.2 < ±19.6 벽체·좌석 충돌 0%!)
    [
      [-15.3, -18.4, 8.2, 0.40],
      [ 15.3, -18.0, 8.4, 1.25],
    ].forEach(([tx, tz, hm, yw]) => {
      const trM = makeBotanicalStreetTree(hm, yw, true);
      trM.position.set(tx, groundY(tz, tx), tz);
      g.add(trM);
    });

    // 7-B) 좌·우 석재 파사드 바깥쪽(x=±32.8m, 반지름 11.4m -> 안쪽 끝 ±21.4m > ±20.7m 벽 외면!)
    //      벽과 바닥을 단 1mm도 뚫지 않고 처마(y=16.4m) 너머로 풍성한 실사 느티나무 수관만 자연스럽게 솟아오름!
    [
      [-32.8,  -5.5, 20.0, 0.75, yOutA16],
      [ 32.8,   1.5, 20.2, 1.85, yOutA16],
      [-33.0,  14.5, 19.8, 2.35, yOutA16],
      [ 33.0,  18.0, 20.0, 0.30, yOutA16],
    ].forEach(([tx, tz, hm, yw, yBase]) => {
      const trM = makeBotanicalStreetTree(hm, yw, false);
      trM.position.set(tx, yBase, tz);
      g.add(trM);
    });

    // 7-C) 전방 거리·맞은편 상가 앞 보도 가로수 4그루 (스크린 너머 거리 원근 완성, 중정 벽면 z=-25m 과 안전 이격!)
    [
      [-23.5, -34.5, 16.5, 0.5],
      [ 23.5, -35.5, 17.0, 1.4],
      [-31.0, -43.0, 15.5, 2.1],
      [ 31.0, -43.0, 15.8, 0.9],
    ].forEach(([tx, tz, hm, yw]) => {
      const trM = makeBotanicalStreetTree(hm, yw, false);
      trM.position.set(tx, yOutA16, tz);
      g.add(trM);
    });

    // 8. 낮 시간 꺼져 있는 클래식 흑철 가로등 기둥 4기 (7분할 곡면 계단 실측 높이에 밀착 + 하부 기초 매립 → 공중 부유 0%!)
    const a16Spec = SEAT_LAYOUTS.again2016 || SEAT_LAYOUTS.classic;
    const stepSegTopY = (px, pz) => {
      const segs = 7, segW = wallW / segs;
      const si = Math.max(0, Math.min(segs - 1, Math.floor((px - ROOM.xMin) / segW)));
      const sxSeg = ROOM.xMin + (si + 0.5) * segW;
      const zShift = a16Spec.curve ? -(sxSeg * sxSeg * a16Spec.curve) : 0;
      let topY = rowBaseY(a16Spec, 0);
      const rc = a16Spec.rows || SEAT_ROWS;
      for (let r = 1; r < rc; r++) {
        const zFront = rowBaseZ(a16Spec, r) - a16Spec.rowPitch / 2 + zShift;
        const zBack = (r === rc - 1) ? ROOM.zMax : (zFront + a16Spec.rowPitch + 0.35);
        if (pz >= zFront && pz <= zBack) topY = Math.max(topY, rowBaseY(a16Spec, r));
      }
      return topY;
    };
    const makeDayLampPost = () => {
      const lg = new THREE.Group();
      // 하부 보도블록 아래로 0.50m 연장 매립되는 주철 기초 플린스 (어떤 각도·단차에서도 틈새 0%!)
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.50, 12), ironPostMat);
      plinth.position.y = -0.25;
      const base1 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.95, 12), ironPostMat);
      base1.position.y = 0.475;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.04, 8, 16), ironPostMat);
      collar.rotation.x = Math.PI / 2; collar.position.y = 0.96;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.11, 5.2, 10), ironPostMat);
      shaft.position.y = 3.55;
      const headCap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.24, 10), ironPostMat);
      headCap.position.y = 6.62;
      const glassHead = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.17, 0.44, 10),
        new THREE.MeshPhysicalMaterial({ color: 0xf4f0e4, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.62 }),
      );
      glassHead.position.y = 6.32;
      lg.add(plinth, base1, collar, shaft, glassHead, headCap);
      return lg;
    };
    const lampCoords = [[-18.6, -15.8], [18.6, -15.8], [-18.6, 17.2], [18.6, 17.2]];
    lampCoords.forEach(([lx, lz]) => {
      const lp = makeDayLampPost();
      lp.position.set(lx, stepSegTopY(lx, lz), lz);
      g.add(lp);
    });
    // 석재 파사드 처마(y=16.4m) 위로 높게 건너가는 얇은 골목 전선 2가닥 (뒷열 눈높이 가로막힘 0%!)
    const wireMat = new THREE.MeshBasicMaterial({ color: 0x3b3832, transparent: true, opacity: 0.28, fog: true });
    this.wonderFadeMats.push({ m: wireMat, base: 0.28, kind: "again2016" });
    for (const [zLine, sag] of [[-12.5, 0.9], [14.0, 1.0]]) {
      const yEnd = facadeTopY + 0.35;
      const pts = [];
      for (let k = 0; k <= 20; k++) {
        const t = k / 20;
        const x = -ROOM.xMax + t * (ROOM.xMax * 2);
        const y = yEnd - Math.sin(t * Math.PI) * sag;
        pts.push(new THREE.Vector3(x, y, zLine));
      }
      const wMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.009, 5, false), wireMat);
      g.add(wMesh);
    }

    this.again2016Candles = [];
    this.again2016Petals = null;

    // ★ AGAIN 2016 북카페 테라스 전용: 실사 원목 월넛/오크 곡면 비스트로 체어 24석 + 원형 카페 테이블 6기 (연속 강철 프레임 · 리넨 방석 · 컨택트 AO!) ★
    const L_A16 = "/watchroom/textures/lounge/";
    const a16OakMat = new THREE.MeshStandardMaterial({
      color: 0xc2986e,
      map: loadPbrTex(L_A16 + "walnut_albedo.webp", { repeat: [1.2, 1.2], color: true, aniso }),
      normalMap: loadPbrTex(L_A16 + "walnut_normal.webp", { repeat: [1.2, 1.2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: loadPbrTex(L_A16 + "walnut_rough.webp", { repeat: [1.2, 1.2], color: false, aniso }),
      roughness: 0.56, metalness: 0.04, envMapIntensity: 0.42,
    });
    const a16LinenMat = new THREE.MeshStandardMaterial({
      color: 0xe6dfd3,
      map: loadPbrTex(C + "seat_wool_weave_albedo.webp", { repeat: [1.2, 1.2], color: true, aniso }),
      normalMap: loadPbrTex(C + "seat_wool_weave_normal.webp", { repeat: [1.2, 1.2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.86, metalness: 0.0, envMapIntensity: 0.25,
    });
    const a16IronMat = new THREE.MeshStandardMaterial({
      color: 0x262523,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 1], color: false, aniso }),
      roughness: 0.44, metalness: 0.72, envMapIntensity: 0.65,
    });
    const a16Cnt = 24;
    const a16Dum = new THREE.Object3D();
    const a16SeatGeo = makeBeveledPadGeo(0.48, 0.46, 0.045, 0.14, 0.015, 14);
    const a16PadGeo  = makeBeveledPadGeo(0.42, 0.40, 0.042, 0.12, 0.016, 12);
    const a16BackGeo = makeCurvedBackGeo(0.36, 0.28, 1.28, 0.036, 22);
    // 좌석 하부 -> 4개 벌어진 다리 + 등받이까지 끊김 없이 솟는 좌·우 연속 강철 파이프 프레임!
    const a16UprightL = makeTubeCurveGeo([[-0.22, 0.0, 0.23], [-0.19, 0.44, 0.18], [-0.19, 0.72, 0.22], [-0.19, 0.86, 0.24]], 0.016, 20, 10);
    const a16UprightR = makeTubeCurveGeo([[ 0.22, 0.0, 0.23], [ 0.19, 0.44, 0.18], [ 0.19, 0.72, 0.22], [ 0.19, 0.86, 0.24]], 0.016, 20, 10);
    const a16FrontL   = makeTubeCurveGeo([[-0.22, 0.0, -0.22], [-0.19, 0.44, -0.18], [-0.19, 0.44, 0.18]], 0.016, 14, 10);
    const a16FrontR   = makeTubeCurveGeo([[ 0.22, 0.0, -0.22], [ 0.19, 0.44, -0.18], [ 0.19, 0.44, 0.18]], 0.016, 14, 10);
    const a16Cross    = makeTubeCurveGeo([[-0.19, 0.43, 0.0], [0.19, 0.43, 0.0]], 0.014, 6, 8);
    const a16ShdGeo   = new THREE.PlaneGeometry(0.92, 0.92); a16ShdGeo.rotateX(-Math.PI / 2);

    const a16Seat = new THREE.InstancedMesh(a16SeatGeo,  a16OakMat, a16Cnt);
    const a16Pad  = new THREE.InstancedMesh(a16PadGeo,   a16LinenMat, a16Cnt);
    const a16Back = new THREE.InstancedMesh(a16BackGeo,  a16OakMat, a16Cnt);
    const a16UL   = new THREE.InstancedMesh(a16UprightL, a16IronMat, a16Cnt);
    const a16UR   = new THREE.InstancedMesh(a16UprightR, a16IronMat, a16Cnt);
    const a16FL   = new THREE.InstancedMesh(a16FrontL,   a16IronMat, a16Cnt);
    const a16FR   = new THREE.InstancedMesh(a16FrontR,   a16IronMat, a16Cnt);
    const a16Cr   = new THREE.InstancedMesh(a16Cross,    a16IronMat, a16Cnt);
    const a16Shd  = new THREE.InstancedMesh(a16ShdGeo,   getChairContactShadowMat(), a16Cnt);
    for (let i = 0; i < a16Cnt; i++) {
      const sp = buildSeatPoseForTheme(i, "again2016");
      a16Dum.rotation.set(0, 0, 0); a16Dum.scale.set(1, 1, 1);
      a16Dum.position.set(sp.x, sp.y + 0.008, sp.z); a16Dum.updateMatrix(); a16Shd.setMatrixAt(i, a16Dum.matrix);
      a16Dum.position.set(sp.x, sp.y, sp.z); a16Dum.updateMatrix();
      a16UL.setMatrixAt(i, a16Dum.matrix); a16UR.setMatrixAt(i, a16Dum.matrix);
      a16FL.setMatrixAt(i, a16Dum.matrix); a16FR.setMatrixAt(i, a16Dum.matrix);
      a16Cr.setMatrixAt(i, a16Dum.matrix);
      a16Dum.position.set(sp.x, sp.y + 0.43, sp.z); a16Dum.updateMatrix(); a16Seat.setMatrixAt(i, a16Dum.matrix);
      a16Dum.position.set(sp.x, sp.y + 0.465, sp.z - 0.01); a16Dum.updateMatrix(); a16Pad.setMatrixAt(i, a16Dum.matrix);
      // 곡면 원목 등받이가 좌·우 강철 업라이트(z=+0.22..0.24)에 밀착 결합!
      a16Dum.position.set(sp.x, sp.y + 0.64, sp.z - 0.13); a16Dum.rotation.set(-0.08, 0, 0); a16Dum.updateMatrix();
      a16Back.setMatrixAt(i, a16Dum.matrix);
    }
    [a16Seat, a16Pad, a16Back, a16UL, a16UR, a16FL, a16FR, a16Cr, a16Shd].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    g.add(a16Seat, a16Pad, a16Back, a16UL, a16UR, a16FL, a16FR, a16Cr, a16Shd);

    // 32분할 주철 튤립 받침 원형 비스트로 카페 테이블 6기
    const a16TblPedGeo = makeTulipBaseGeo(0.28, 0.042, 0.14, 0.74, 28);
    const a16TblTopGeo = new THREE.CylinderGeometry(0.58, 0.56, 0.042, 32);
    for (const tz of [9.8, 15.2, 20.6]) {
      for (const tx of [-5.8, 5.8]) {
        const tp = new THREE.Mesh(a16TblPedGeo, a16IronMat); tp.position.set(tx, LOUNGE_FLOOR_Y, tz - 1.15);
        const tt = new THREE.Mesh(a16TblTopGeo, a16OakMat);  tt.position.set(tx, LOUNGE_FLOOR_Y + 0.75, tz - 1.15);
        const ts = new THREE.Mesh(a16ShdGeo, getChairContactShadowMat()); ts.position.set(tx, LOUNGE_FLOOR_Y + 0.008, tz - 1.15);
        g.add(tp, tt, ts);
      }
    }

    // (실내 점광원 0개! 야외 흐린 봄 오후 확산광 dirLight + hemi + 360° 백화 HDRI + 우윳빛 안개로만 렌더링)
    g.visible = !!(this.pal && this.pal.again2016);
    batchStaticGroup(g);
    this.scene.add(g);
    this.again2016Group = g;
  }

  /* ── 신 맵 6: 벽지 언니 코어 (2000s 롯데리아 벽지녀 — 단 1열 비반복 전면 파노라마 유광 아크릴 벽화!) ──
     · 좌벽 3인(핑크 선글라스 · 보라 원피스 · 라임 낙서녀) + 우벽 3인(글램 듀오 · 레드 디바 · 선버스트) = 겹침·반복 0%!
     · 정면 스크린 좌·우 라임/핫핑크 아크릴 컬러블록 + 후면 상단 3인 파노라마 벽화 + 매립 할로겐 다운라이트! */
  _buildWallGirlArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const ceilY = 26.2;
    const midZ = (ROOM.zMax + ROOM.zMin) / 2;
    const roomD = ROOM.zMax - ROOM.zMin;
    const aoMat = this._getAoStripMat();

    const stainlessMat = new THREE.MeshStandardMaterial({
      color: 0xe6e9ef,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.16, metalness: 0.94, envMapIntensity: 1.55,
    });
    const espressoMat = new THREE.MeshStandardMaterial({
      color: 0x221916, roughness: 0.44, metalness: 0.22, envMapIntensity: 0.58,
    });
    const limeAcrylicMat = new THREE.MeshPhysicalMaterial({
      color: 0xb4ca54, roughness: 0.12, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.35,
    });
    const hotPinkAcrylicMat = new THREE.MeshPhysicalMaterial({
      color: 0xd83a88, roughness: 0.12, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.35,
    });
    const halogenBulbMat = new THREE.MeshBasicMaterial({
      color: 0xfff6e6, transparent: true, opacity: 0.96,
    });
    const haloSpriteMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xffe8c6, transparent: true, opacity: 0.24,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    this.wonderFadeMats.push(
      { m: halogenBulbMat, base: 0.96, kind: "wallgirl" },
      { m: haloSpriteMat,  base: 0.24, kind: "wallgirl" },
    );

    // 1. 좌·우 벽 전체(53.6m × 26.2m)를 단 1장의 비반복 초대형 유광 아크릴 파노라마 벽화로 빈틈없이 마감 (타일 반복·세로 겹침 0%!)
    const panoAniso = Math.min(8, this._gpuMaxAniso || Math.max(4, aniso));
    const panoNrm = loadPbrTex(W + "wg_pano_normal.webp", { repeat: [1, 1], color: false, aniso: panoAniso });
    const panoRgh = loadPbrTex(W + "wg_pano_rough.webp",  { repeat: [1, 1], color: false, aniso: panoAniso });
    const panoAo  = loadPbrTex(W + "wg_pano_ao.webp",     { repeat: [1, 1], color: false, aniso: panoAniso });

    const makePanoWallMat = (texFile) => {
      const tx = loadPbrTex(W + texFile, { repeat: [1, 1], color: true, aniso: panoAniso });
      tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping;
      const m = new THREE.MeshPhysicalMaterial({
        map: tx, color: 0x5c524c, emissive: 0xfff8f2, emissiveMap: tx, emissiveIntensity: 0.62,
        normalMap: panoNrm, normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: panoRgh, aoMap: panoAo, aoMapIntensity: 0.60,
        roughness: 0.14, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.28,
        transparent: false,
      });
      this.wonderFadeMats.push({ m, base: 1.0, baseEmissive: 0.62, keepOpaque: true, kind: "wallgirl" });
      return m;
    };

    const leftWallMesh = new THREE.Mesh(new THREE.PlaneGeometry(roomD - 0.1, ceilY), makePanoWallMat("wg_wall_left.webp"));
    leftWallMesh.rotation.y = Math.PI / 2;
    leftWallMesh.position.set(ROOM.xMin + 0.06, ceilY / 2, midZ);
    g.add(leftWallMesh);

    const rightWallMesh = new THREE.Mesh(new THREE.PlaneGeometry(roomD - 0.1, ceilY), makePanoWallMat("wg_wall_right.webp"));
    rightWallMesh.rotation.y = -Math.PI / 2;
    rightWallMesh.position.set(ROOM.xMax - 0.06, ceilY / 2, midZ);
    g.add(rightWallMesh);

    // 2. 정면 스크린 좌·우 여백은 산만하지 않게 롯데리아 라임/핫핑크 유광 아크릴 컬러 블록으로 깔끔하게 마감!
    for (const sx of [-1, 1]) {
      const sidePanel = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, ceilY - 0.6),
        sx < 0 ? limeAcrylicMat : hotPinkAcrylicMat,
      );
      sidePanel.position.set(sx * (ROOM.xMax - 1.75), ceilY / 2, ROOM.zMin + 0.06);
      g.add(sidePanel);
    }

    // 3. 후면 벽 상단(출입구 위 y=14.6..25.6): 3인 롯데리아 벽지녀 와이드 파노라마 단 1장 (잘림·반복 0%!)
    const trioTex = loadPbrTex(W + "wg_mural_trio_wide.webp", { repeat: [1, 1], color: true, aniso: panoAniso });
    trioTex.wrapS = trioTex.wrapT = THREE.ClampToEdgeWrapping;
    const trioMat = new THREE.MeshPhysicalMaterial({
      map: trioTex, color: 0x5c524c, emissive: 0xfff8f2, emissiveMap: trioTex, emissiveIntensity: 0.64,
      roughness: 0.14, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.25,
      transparent: false,
    });
    this.wonderFadeMats.push({ m: trioMat, base: 1.0, baseEmissive: 0.64, keepOpaque: true, kind: "wallgirl" });
    const rearTrio = new THREE.Mesh(new THREE.PlaneGeometry(wallW - 1.2, 10.6), trioMat);
    rearTrio.rotation.y = Math.PI;
    rearTrio.position.set(0, LOUNGE_FLOOR_Y + DOOR_H + 6.4, ROOM.zMax - 0.06);
    g.add(rearTrio);

    // 4. 천장 4면 에스프레소 코니스 & 매립 원형 할로겐 다운라이트 12기
    for (const sx of [-1, 1]) {
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, roomD), espressoMat);
      cornice.position.set(sx * (ROOM.xMax - 0.18), ceilY - 0.12, midZ);
      g.add(cornice);
    }
    for (const fz of [ROOM.zMin + 0.18, ROOM.zMax - 0.18]) {
      const fCornice = new THREE.Mesh(new THREE.BoxGeometry(wallW, 0.24, 0.36), espressoMat);
      fCornice.position.set(0, ceilY - 0.12, fz);
      g.add(fCornice);
    }

    const ringGeo = new THREE.TorusGeometry(0.28, 0.045, 8, 20);
    const lensGeo = new THREE.CircleGeometry(0.24, 16);
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const lz = -16.5 + i * 7.8;
        const lx = sx * (ROOM.xMax - 1.35);
        const ring = new THREE.Mesh(ringGeo, stainlessMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(lx, ceilY - 0.04, lz);
        const lens = new THREE.Mesh(lensGeo, halogenBulbMat);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(lx, ceilY - 0.06, lz);
        const sp = new THREE.Sprite(haloSpriteMat);
        sp.position.set(lx, ceilY - 0.22, lz);
        sp.scale.set(2.1, 2.1, 1);
        g.add(ring, lens, sp);
      }
    }

    // 5. 좌·우 하단 2000s 롯데리아 에스프레소 부스 걸레받이 (모든 계단 단차에 빈틈없이 밀착 — 공중 부유 0%!)
    const addDadoSeg = (sx, z0, z1, yFloor, yBot) => {
      const bLen = Math.max(0.2, z1 - z0);
      const bz = (z0 + z1) / 2;
      const topY = yFloor + 1.12;
      const dH = Math.max(0.4, topY - yBot);
      const dado = new THREE.Mesh(new THREE.BoxGeometry(0.22, dH, bLen + 0.02), espressoMat);
      dado.position.set(sx * (ROOM.xMax - 0.12), yBot + dH / 2, bz);
      const capRail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, bLen + 0.04), espressoMat);
      capRail.position.set(sx * (ROOM.xMax - 0.17), topY + 0.045, bz);
      const chromeBar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, bLen + 0.02, 8), stainlessMat);
      chromeBar.rotation.x = Math.PI / 2;
      chromeBar.position.set(sx * (ROOM.xMax - 0.29), topY + 0.17, bz);
      const kick = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, bLen + 0.02), stainlessMat);
      kick.position.set(sx * (ROOM.xMax - 0.13), yFloor + 0.07, bz);
      const aoFl = new THREE.Mesh(new THREE.PlaneGeometry(0.88, bLen), aoMat);
      aoFl.rotation.x = -Math.PI / 2;
      if (sx > 0) aoFl.rotation.z = Math.PI;
      aoFl.position.set(sx * (ROOM.xMax - 0.66), yFloor + 0.02, bz);
      g.add(dado, capRail, chromeBar, kick, aoFl);
    };
    const wgSpec = SEAT_LAYOUTS.wallgirl || SEAT_LAYOUTS.classic;
    const wgRows = wgSpec.rows || SEAT_ROWS;
    const wgPitch = wgSpec.rowPitch || 2.20;
    const wgZ0 = rowBaseZ(wgSpec, 0);
    for (const sx of [-1, 1]) {
      // 전방 평지 구간 (스크린 앞 ~ 0열 앞)
      addDadoSeg(sx, ROOM.zMin + 0.1, wgZ0 - wgPitch / 2, 0, -0.10);
      // 16개 계단 단차별 밀착 구간 (아래 단까지 연장해 틈새 0%!)
      for (let r = 0; r < wgRows; r++) {
        const zA = wgZ0 + (r - 0.5) * wgPitch;
        const zB = zA + wgPitch;
        const yF = rowBaseY(wgSpec, r);
        const yPrev = r > 0 ? rowBaseY(wgSpec, r - 1) - 0.08 : -0.10;
        addDadoSeg(sx, zA, zB, yF, yPrev);
      }
      // 후방 통로 구간 (마지막 열 뒤 ~ 출입구 벽)
      const zLast = wgZ0 + (wgRows - 0.5) * wgPitch;
      addDadoSeg(sx, zLast, ROOM.zMax - 0.1, LOUNGE_FLOOR_Y, LOUNGE_FLOOR_Y - 0.12);
    }

    // 6. 후면 중앙 "GLAM · 2006 LOUNGE" 핫핑크 네온 사인 + 깔끔한 할로겐 웜 화이트 워시 조명
    const wgSign = this._makeNeonSign("GLAM · 2006 LOUNGE", { w: 3.8, h: 0.52, bg: "#201218", fg: "#ff6ab4", glow: "#e03888" });
    wgSign.mesh.rotation.y = Math.PI;
    wgSign.mesh.position.set(0, LOUNGE_FLOOR_Y + 4.78, ROOM.zMax - 0.18);
    g.add(wgSign.mesh);
    this.wonderFadeMats.push({ m: wgSign.mat, base: 1.0, baseEmissive: 1.25, kind: "wallgirl" });

    const lHalL1 = new THREE.PointLight(0xfff2e0, 44, 42, 1.48);
    lHalL1.position.set(-13.5, 14.5, -8.0);
    const lHalL2 = new THREE.PointLight(0xfff2e0, 44, 42, 1.48);
    lHalL2.position.set(-13.5, 16.5, 14.0);
    const lHalR1 = new THREE.PointLight(0xfff2e0, 44, 42, 1.48);
    lHalR1.position.set(13.5, 14.5, -8.0);
    const lHalR2 = new THREE.PointLight(0xfff2e0, 44, 42, 1.48);
    lHalR2.position.set(13.5, 16.5, 14.0);
    g.add(lHalL1, lHalL2, lHalR1, lHalR2);
    this.wonderLights.push(
      { l: lHalL1, base: 44, kind: "wallgirl" },
      { l: lHalL2, base: 44, kind: "wallgirl" },
      { l: lHalR1, base: 44, kind: "wallgirl" },
      { l: lHalR2, base: 44, kind: "wallgirl" },
    );

    // ★ 2000s 롯데리아 벽지 언니 코어 전용: 32분할 크롬 튤립 스탠드 + 연속 크롬 튜브 지지 몰딩 체어 24석 & 크롬 테두리 테이블 6기 ★
    const wgChairMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.18, metalness: 0.04, clearcoat: 0.85, clearcoatRoughness: 0.10, envMapIntensity: 1.05,
    });
    const wgPal = [0xf6f3ea, 0xb4ca54, 0xd83a88, 0xf6f3ea];
    const wgCnt = 24;
    const wgDum = new THREE.Object3D();
    const wgC   = new THREE.Color();
    const wgPedGeo   = makeTulipBaseGeo(0.27, 0.045, 0.12, 0.44, 28);
    const wgFootGeo  = new THREE.TorusGeometry(0.19, 0.014, 10, 28); wgFootGeo.rotateX(Math.PI / 2);
    const wgSeatGeo  = makeBeveledPadGeo(0.50, 0.46, 0.065, 0.13, 0.022, 12);
    const wgBackGeo  = makeCurvedBackGeo(0.36, 0.34, 1.24, 0.044, 22);
    const wgTubeLGeo = makeTubeCurveGeo([[-0.12, 0.44, 0.04], [-0.14, 0.44, 0.22], [-0.14, 0.68, 0.26], [-0.14, 0.84, 0.28]], 0.015, 16, 10);
    const wgTubeRGeo = makeTubeCurveGeo([[ 0.12, 0.44, 0.04], [ 0.14, 0.44, 0.22], [ 0.14, 0.68, 0.26], [ 0.14, 0.84, 0.28]], 0.015, 16, 10);
    const wgShdGeo   = new THREE.PlaneGeometry(0.95, 0.95); wgShdGeo.rotateX(-Math.PI / 2);

    const wgPed  = new THREE.InstancedMesh(wgPedGeo,   stainlessMat, wgCnt);
    const wgFoot = new THREE.InstancedMesh(wgFootGeo,  stainlessMat, wgCnt);
    const wgSeat = new THREE.InstancedMesh(wgSeatGeo,  wgChairMat, wgCnt);
    const wgBack = new THREE.InstancedMesh(wgBackGeo,  wgChairMat, wgCnt);
    const wgTL   = new THREE.InstancedMesh(wgTubeLGeo, stainlessMat, wgCnt);
    const wgTR   = new THREE.InstancedMesh(wgTubeRGeo, stainlessMat, wgCnt);
    const wgShd  = new THREE.InstancedMesh(wgShdGeo,   getChairContactShadowMat(), wgCnt);
    for (let i = 0; i < wgCnt; i++) {
      const sp = buildSeatPoseForTheme(i, "wallgirl");
      wgC.setHex(wgPal[i % wgPal.length]);
      wgDum.rotation.set(0, 0, 0); wgDum.scale.set(1, 1, 1);
      wgDum.position.set(sp.x, sp.y + 0.008, sp.z); wgDum.updateMatrix(); wgShd.setMatrixAt(i, wgDum.matrix);
      wgDum.position.set(sp.x, sp.y, sp.z); wgDum.updateMatrix();
      wgPed.setMatrixAt(i, wgDum.matrix); wgTL.setMatrixAt(i, wgDum.matrix); wgTR.setMatrixAt(i, wgDum.matrix);
      wgDum.position.set(sp.x, sp.y + 0.16, sp.z); wgDum.updateMatrix(); wgFoot.setMatrixAt(i, wgDum.matrix);
      wgDum.position.set(sp.x, sp.y + 0.43, sp.z); wgDum.updateMatrix();
      wgSeat.setMatrixAt(i, wgDum.matrix); wgSeat.setColorAt(i, wgC);
      wgDum.position.set(sp.x, sp.y + 0.56, sp.z - 0.10); wgDum.rotation.set(-0.08, 0, 0); wgDum.updateMatrix();
      wgBack.setMatrixAt(i, wgDum.matrix); wgBack.setColorAt(i, wgC);
    }
    [wgPed, wgFoot, wgSeat, wgBack, wgTL, wgTR, wgShd].forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    g.add(wgPed, wgFoot, wgSeat, wgBack, wgTL, wgTR, wgShd);

    const wgTblPedGeo = makeTulipBaseGeo(0.28, 0.050, 0.16, 0.74, 28);
    const wgTblTopGeo = makeBeveledPadGeo(1.48, 0.74, 0.055, 0.10, 0.015, 10);
    for (const tz of [9.8, 15.2, 20.6]) {
      for (const tx of [-5.6, 5.6]) {
        const tp = new THREE.Mesh(wgTblPedGeo, stainlessMat); tp.position.set(tx, LOUNGE_FLOOR_Y, tz - 1.10);
        const tt = new THREE.Mesh(wgTblTopGeo, espressoMat);  tt.position.set(tx, LOUNGE_FLOOR_Y + 0.73, tz - 1.10);
        const ts = new THREE.Mesh(wgShdGeo, getChairContactShadowMat()); ts.position.set(tx, LOUNGE_FLOOR_Y + 0.008, tz - 1.10);
        g.add(tp, tt, ts);
      }
    }

    g.visible = !!(this.pal && this.pal.wallgirl);
    batchStaticGroup(g);
    this.scene.add(g);
    this.wallgirlGroup = g;
  }

  _buildChanelArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const bp = this._brushedPbr || {};

    // 1. 매트 옵시디언 천장 (y=26.2m, SCREEN_CHANEL 상단 23.0m 위로 여유 3.2m 확보!) + 720개 별빛 광섬유
    const ceilY = 26.2;
    const ceilW = ROOM.xMax - ROOM.xMin;
    const ceilD = ROOM.zMax - ROOM.zMin;
    const midZ = (ROOM.zMin + ROOM.zMax) / 2;
    const obsidianCeilMat = new THREE.MeshStandardMaterial({ color: 0x050609, roughness: 0.94, metalness: 0.02 });
    const ceilPlane = new THREE.Mesh(new THREE.PlaneGeometry(ceilW + 0.6, ceilD + 0.6), obsidianCeilMat);
    ceilPlane.rotation.x = Math.PI / 2;
    ceilPlane.position.set(0, ceilY, midZ);
    g.add(ceilPlane);

    const starCount = 720;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    let sd = 9187;
    const sr = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3 + 0] = ROOM.xMin + 0.8 + sr() * (ceilW - 1.6);
      starPos[i * 3 + 1] = ceilY - 0.06;
      starPos[i * 3 + 2] = ROOM.zMin + 1.2 + sr() * (ceilD - 2.4);
      const warm = sr() > 0.42;
      const br = 0.55 + sr() * 0.45;
      starCol[i * 3 + 0] = (warm ? 1.0 : 0.85) * br;
      starCol[i * 3 + 1] = (warm ? 0.92 : 0.91) * br;
      starCol[i * 3 + 2] = (warm ? 0.78 : 1.0) * br;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.14, vertexColors: true, transparent: true, opacity: 0.95,
      sizeAttenuation: true, depthWrite: false,
    });
    this.dimFixedMats.push({ m: starMat, base: new THREE.Color(0xffffff) });
    g.add(new THREE.Points(starGeo, starMat));

    // 2. 딥 네이비-차콜 벨벳 수직 음향 패널 + 엇갈린 히든 LED 슬릿 (포스터와 100% 비충돌 정렬!)
    const velvetPanelMat = new THREE.MeshPhysicalMaterial({
      color: 0x151824,
      map: loadPbrTex("/watchroom/textures/cinema/velvet_seat_albedo.webp", { repeat: [1.5, 4.0], color: true, aniso }),
      normalMap: loadPbrTex("/watchroom/textures/cinema/velvet_seat_normal.webp", { repeat: [1.5, 4.0], color: false, aniso }),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: loadPbrTex("/watchroom/textures/cinema/velvet_seat_rough.webp", { repeat: [1.5, 4.0], color: false, aniso }),
      roughness: 0.92, metalness: 0.02,
      sheen: 0.52, sheenRoughness: 0.72, sheenColor: new THREE.Color(0x2a3350),
      envMapIntensity: 0.28,
    });
    const warmWoodColMat = new THREE.MeshStandardMaterial({
      color: 0xa66c3a,
      map: loadPbrTex("/watchroom/textures/lounge/walnut_albedo.webp", { repeat: [1, 4], color: true, aniso }),
      normalMap: loadPbrTex("/watchroom/textures/lounge/walnut_normal.webp", { repeat: [1, 4], color: false, aniso }),
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: loadPbrTex("/watchroom/textures/lounge/walnut_rough.webp", { repeat: [1, 4], color: false, aniso }),
      roughness: 0.56, metalness: 0.04, envMapIntensity: 0.55,
    });
    const brassTrimMat = new THREE.MeshStandardMaterial({
      color: 0xd8b474, map: bp.map || null, normalMap: bp.normalMap || null, normalScale: new THREE.Vector2(0.25, 0.25),
      roughnessMap: bp.roughnessMap || null, roughness: 0.24, metalness: 0.90, envMapIntensity: 1.35,
    });
    const slitGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd79b });
    this.dimFixedMats.push({ m: slitGlowMat, base: new THREE.Color(0xffd79b) });

    // 패널 11개 중심: z = -19.2 + i * 4.4 (i=0..10)
    //   우드 기둥: i=1(-14.8), i=5(+2.8), i=9(+20.4)
    //   포스터 액자: i=3(-6.0), i=7(+11.6) — 패널 정중앙에 완벽 안착, 양옆 슬릿과 0.5m 이상 이격!
    const panelH = 20.6, panelY = 15.6, panelStep = 4.4;
    for (const sx of [-1, 1]) {
      const soffit = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, ceilD - 1.2), obsidianCeilMat);
      soffit.position.set(sx * (ROOM.xMax - 0.22), ceilY - 0.18, midZ);
      const cove = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, ceilD - 2.0), slitGlowMat);
      cove.position.set(sx * (ROOM.xMax - 0.08), ceilY - 0.42, midZ);
      g.add(soffit, cove);

      for (let i = 0; i < 11; i++) {
        const pz = -19.2 + i * panelStep;
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.20, panelH, panelStep - 0.22), velvetPanelMat);
        panel.position.set(sx * (ROOM.xMax - 0.11), panelY, pz);
        g.add(panel);

        if (i < 10) {
          const slitH = 3.4 + (i % 3) * 1.4;
          const slitY = 12.2 + ((i * 2) % 3) * 2.2;
          const slit = new THREE.Mesh(new THREE.BoxGeometry(0.04, slitH, 0.055), slitGlowMat);
          slit.position.set(sx * (ROOM.xMax - 0.04), slitY, pz + panelStep / 2);
          g.add(slit);
        }
      }

      // 웜 우드 기둥 3개 (패널 i=1, 5, 9 중심 — 포스터와 8.8m 이격, 충돌 0%)
      for (const wz of [-14.8, 2.8, 20.4]) {
        const wCol = new THREE.Mesh(new THREE.BoxGeometry(0.28, panelH, 1.25), warmWoodColMat);
        wCol.position.set(sx * (ROOM.xMax - 0.16), panelY, wz);
        const wLamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.22), slitGlowMat);
        wLamp.position.set(sx * (ROOM.xMax - 0.33), 15.2, wz);
        const wHalo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: this.glowSpriteTex, color: 0xffc878, transparent: true, opacity: 0.40,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        wHalo.position.set(sx * (ROOM.xMax - 0.48), 15.2, wz);
        wHalo.scale.set(3.2, 4.6, 1);
        g.add(wCol, wLamp, wHalo);
      }
    }

    // 3. 양옆 벽면 교체 가능 대형 영화 포스터 우드 액자 4점 (패널 i=3(-6.0), i=7(+11.6) 정중앙에 깔끔 안착!)
    const vipPosters = [
      { slot: "ch_r1", label: "샤넬관 오른쪽 앞 포스터", sx:  1, z: -6.0, y: 14.8, tmdbId: 101, title: "LÉON", sub: "1994" },
      { slot: "ch_r2", label: "샤넬관 오른쪽 뒤 포스터", sx:  1, z: 11.6, y: 15.8, tmdbId: 843, title: "IN THE MOOD FOR LOVE", sub: "2000" },
      { slot: "ch_l1", label: "샤넬관 왼쪽 앞 포스터",   sx: -1, z: -6.0, y: 14.8, tmdbId: 62,  title: "2001: A SPACE ODYSSEY", sub: "1968" },
      { slot: "ch_l2", label: "샤넬관 왼쪽 뒤 포스터",   sx: -1, z: 11.6, y: 15.8, tmdbId: 238, title: "THE GODFATHER", sub: "1972" },
    ];
    const pLampBulbMat = new THREE.MeshBasicMaterial({ color: 0xffdca2 });
    this.dimFixedMats.push({ m: pLampBulbMat, base: new THREE.Color(0xffdca2) });

    vipPosters.forEach((vp) => {
      const grp = new THREE.Group();
      const fw = 3.0, fh = 4.45;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.28, fh + 0.28, 0.14), warmWoodColMat);
      frame.position.z = -0.07;
      const inner = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.08, fh + 0.08, 0.05), brassTrimMat);
      inner.position.z = -0.02;
      const artMat = new THREE.MeshStandardMaterial({
        color: 0x16171c, roughness: 0.22, metalness: 0.05,
        emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.24,
      });
      const art = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), artMat);
      art.position.z = 0.018;
      art.userData.posterSlot = vp.slot;
      frame.userData.posterSlot = vp.slot;

      // 액자 전용 상단 브라스 갤러리 픽처 램프
      const lBar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.35, 12), brassTrimMat);
      lBar.rotation.z = Math.PI / 2; lBar.position.set(0, fh / 2 + 0.34, 0.32);
      const lBulb = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.024, 0.035), pLampBulbMat);
      lBulb.position.set(0, fh / 2 + 0.31, 0.31);
      for (const bx of [-0.45, 0.45]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.34), brassTrimMat);
        arm.position.set(bx, fh / 2 + 0.34, 0.14);
        grp.add(arm);
      }

      grp.add(frame, inner, art, lBar, lBulb);
      grp.position.set(vp.sx * (ROOM.xMax - 0.30), vp.y, vp.z);
      grp.rotation.y = vp.sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(grp);
      this._registerPosterFrame(vp.slot, vp.label, "theater", art, artMat, vp.tmdbId, vp.title, vp.sub);
    });

    // 4. 스크린 하단 깔끔한 무대 립 (y=6.02m — 스크린 하단 7.00m 보다 1m 아래에 위치해 겹침 0%!)
    const chFloorY = rowBaseY(SEAT_LAYOUTS.chanel, 0);
    const stageLip = new THREE.Mesh(new THREE.BoxGeometry(ceilW - 0.8, 0.06, 0.12), brassTrimMat);
    stageLip.position.set(0, chFloorY + 0.03, -20.6);
    g.add(stageLip);

    const vipWarmF = new THREE.PointLight(0xffd496, 68, 44, 1.38);
    vipWarmF.position.set(0, 12.6, -4.0);
    const vipWarmB = new THREE.PointLight(0xffe0b2, 56, 44, 1.42);
    vipWarmB.position.set(0, 16.4, 16.0);
    g.add(vipWarmF, vipWarmB);
    this.chanelLights.push({ l: vipWarmF, base: 68 }, { l: vipWarmB, base: 56 });

    g.visible = !!this.pal.chanel;
    batchStaticGroup(g, this.posterMeshes);
    this.scene.add(g);
    this.chanelGroup = g;
  }

  /** 바빌론 오페라(그랜드 볼룸) 전용 3D 건축 (레퍼런스 2번 이미지 완벽 구현:
      화려한 황금 보자르 프로시니엄 아치 & 격자 프리즈 · 6단 아이보리 대리석 무대 계단 ·
      2층 곡선 황금 오페라 발코니 · 6기 크리스탈 샹들리에 · 거대 레드/실버 체커 로켓 ·
      대각선 볼류메트릭 스포트라이트 광속 · 320개 알록달록 광택 파티 풍선 · 앤티크 원목 볼룸 바닥) */
  /* ── 1994 홍콩 (실사 35mm 왕가위 · 크리스토퍼 도일 심야 회랑관 — 애니메이션/게임 느낌 0%) ── */
  _buildHk94Architecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const L = "/watchroom/textures/lounge/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const roomD = ROOM.zMax - ROOM.zMin;
    const midZ  = (ROOM.zMax + ROOM.zMin) / 2;
    const ceilY = ROOM.h;
    const aoMat = this._getAoStripMat();

    const hkTileMat = new THREE.MeshStandardMaterial({
      color: 0xd0d8d2,
      map: loadPbrTex(W + "hk_tile_albedo.webp", { repeat: [1.5, 1.0], color: true, aniso }),
      normalMap: loadPbrTex(W + "hk_tile_normal.webp", { repeat: [1.5, 1.0], color: false, aniso }),
      normalScale: new THREE.Vector2(1.22, 1.22),
      roughnessMap: loadPbrTex(W + "hk_tile_rough.webp", { repeat: [1.5, 1.0], color: false, aniso }),
      aoMap: loadPbrTex(W + "hk_tile_ao.webp", { repeat: [1.5, 1.0], color: false, aniso }),
      aoMapIntensity: 0.85, roughness: 0.52, metalness: 0.03, envMapIntensity: 0.72,
    });
    const teakWoodMat = new THREE.MeshStandardMaterial({
      color: 0x624838,
      map: loadPbrTex(L + "walnut_albedo.webp", { repeat: [1, 3], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.webp", { repeat: [1, 3], color: false, aniso }),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: loadPbrTex(L + "walnut_rough.webp", { repeat: [1, 3], color: false, aniso }),
      aoMap: loadPbrTex(L + "walnut_ao.webp", { repeat: [1, 3], color: false, aniso }),
      aoMapIntensity: 0.72, roughness: 0.68, metalness: 0.02, envMapIntensity: 0.36,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x5c6864,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [1, 4], color: true, aniso }),
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 4], color: false, aniso }),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: loadPbrTex(C + "brushed_metal_rough.webp", { repeat: [1, 4], color: false, aniso }),
      roughness: 0.44, metalness: 0.76, envMapIntensity: 0.82,
    });
    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0x202422,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 3], color: false, aniso }),
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.56, metalness: 0.68, envMapIntensity: 0.48,
    });
    const beamMat = new THREE.MeshStandardMaterial({
      color: 0x161a18,
      map: loadPbrTex(C + "plaster_wall_albedo.webp", { repeat: [4, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "plaster_wall_normal.webp", { repeat: [4, 1], color: false, aniso }),
      roughness: 0.92, metalness: 0.02, envMapIntensity: 0.22,
    });
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0x8e7c66,
      map: loadPbrTex(W + "hk_curtain.webp", { repeat: [1, 2], color: true, aniso }),
      roughness: 0.94, metalness: 0.0, envMapIntensity: 0.14,
    });

    const tubeMat = new THREE.MeshBasicMaterial({ color: 0xc2e8d8, transparent: true, opacity: 0.88 });
    const tubeHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0x76b89e, transparent: true, opacity: 0.12,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xf2c280, transparent: true, opacity: 0.86 });
    const bulbHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xd9843b, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    this.wonderFadeMats.push(
      { m: tubeMat,     base: 0.88, kind: "hk94" },
      { m: tubeHaloMat, base: 0.12, kind: "hk94" },
      { m: bulbMat,     base: 0.86, kind: "hk94" },
      { m: bulbHaloMat, base: 0.16, kind: "hk94" },
    );

    const hkSpec = SEAT_LAYOUTS.hk94 || SEAT_LAYOUTS.classic;
    const hkRows = hkSpec.rows || SEAT_ROWS;
    const hkPitch = hkSpec.rowPitch || 2.20;
    const hkZ0 = rowBaseZ(hkSpec, 0);
    const addTileDado = (sx, z0, z1, yFloor, yBot) => {
      const bLen = Math.max(0.2, z1 - z0);
      const bz = (z0 + z1) / 2;
      const topY = yFloor + 2.35;
      const dH = Math.max(0.5, topY - yBot);
      const tileWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, dH, bLen + 0.02), hkTileMat);
      tileWall.position.set(sx * (ROOM.xMax - 0.09), yBot + dH / 2, bz);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, bLen + 0.04), teakWoodMat);
      rail.position.set(sx * (ROOM.xMax - 0.13), topY + 0.055, bz);
      const kick = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, bLen + 0.02), darkIronMat);
      kick.position.set(sx * (ROOM.xMax - 0.11), yFloor + 0.06, bz);
      const aoFl = new THREE.Mesh(new THREE.PlaneGeometry(0.90, bLen), aoMat);
      aoFl.rotation.x = -Math.PI / 2;
      if (sx > 0) aoFl.rotation.z = Math.PI;
      aoFl.position.set(sx * (ROOM.xMax - 0.62), yFloor + 0.015, bz);
      g.add(tileWall, rail, kick, aoFl);
    };
    for (const sx of [-1, 1]) {
      addTileDado(sx, ROOM.zMin + 0.1, hkZ0 - hkPitch / 2, 0, -0.14);
      for (let r = 0; r < hkRows; r++) {
        const zA = hkZ0 + (r - 0.5) * hkPitch;
        const zB = zA + hkPitch;
        const yF = rowBaseY(hkSpec, r);
        const yPrev = r > 0 ? rowBaseY(hkSpec, r - 1) - 0.10 : -0.14;
        addTileDado(sx, zA, zB, yF, yPrev);
      }
      const zLast = hkZ0 + (hkRows - 0.5) * hkPitch;
      addTileDado(sx, zLast, ROOM.zMax - 0.1, LOUNGE_FLOOR_Y, LOUNGE_FLOOR_Y - 0.14);
    }

    const neonWinTex = loadPbrTex(W + "hk_neon_window.webp", { repeat: [1, 1], color: true, aniso: Math.min(8, this._gpuMaxAniso || 4) });
    neonWinTex.wrapS = neonWinTex.wrapT = THREE.ClampToEdgeWrapping;
    const neonBackMat = new THREE.MeshPhysicalMaterial({
      map: neonWinTex, color: 0x2a332f,
      emissive: 0xd8ece2, emissiveMap: neonWinTex, emissiveIntensity: 0.84,
      roughness: 0.16, metalness: 0.04, clearcoat: 0.92, clearcoatRoughness: 0.10, envMapIntensity: 1.05,
      transparent: false, depthWrite: true,
    });
    this.wonderFadeMats.push({ m: neonBackMat, base: 1.0, baseEmissive: 0.84, kind: "hk94" });

    const bayCenters = [-10.5, 3.0, 16.5];
    const bayW = 9.0;
    for (const sx of [-1, 1]) {
      bayCenters.forEach((bz, bi) => {
        const yFloor = groundY(bz, sx * (ROOM.xMax - 1.0));
        const yBot = Math.max(yFloor + 2.55, 4.6 + bi * 2.6);
        const yTop = ceilY - 2.6;
        const bH = Math.max(5.4, yTop - yBot);
        const yMid = (yBot + yTop) / 2;
        const wx = sx * (ROOM.xMax - 0.14);

        const pGeo = new THREE.PlaneGeometry(bayW - 0.4, bH - 0.3);
        const uv = pGeo.attributes.uv;
        const sliceIdx = sx < 0 ? bi : (2 - bi);
        const u0 = sliceIdx / 3.0, u1 = (sliceIdx + 1) / 3.0;
        for (let vi = 0; vi < uv.count; vi++) uv.setX(vi, u0 + uv.getX(vi) * (u1 - u0));
        uv.needsUpdate = true;
        const winPl = new THREE.Mesh(pGeo, neonBackMat);
        winPl.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
        winPl.position.set(wx - sx * 0.08, yMid, bz);
        g.add(winPl);

        const fTop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, bayW + 0.2), teakWoodMat);
        fTop.position.set(wx - sx * 0.06, yTop, bz);
        const fBot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.20, bayW + 0.2), teakWoodMat);
        fBot.position.set(wx - sx * 0.08, yBot, bz);
        g.add(fTop, fBot);
        for (const mz of [-bayW / 2, -bayW / 6, bayW / 6, bayW / 2]) {
          const isOuter = Math.abs(mz) > bayW * 0.45;
          const mBar = new THREE.Mesh(new THREE.BoxGeometry(isOuter ? 0.28 : 0.10, bH + 0.1, isOuter ? 0.22 : 0.075), isOuter ? teakWoodMat : darkIronMat);
          mBar.position.set(wx - sx * (isOuter ? 0.06 : 0.13), yMid, bz + mz);
          g.add(mBar);
        }
        for (const frac of [0.34, 0.67]) {
          const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.075, bayW), darkIronMat);
          hBar.position.set(wx - sx * 0.13, yBot + bH * frac, bz);
          g.add(hBar);
        }
        for (const cs of [-1, 1]) {
          const curt = new THREE.Mesh(new THREE.BoxGeometry(0.16, bH + 0.4, 0.85), curtainMat);
          curt.position.set(wx - sx * 0.20, yMid - 0.08, bz + cs * (bayW / 2 - 0.34));
          g.add(curt);
        }
      });

      for (const pz of [-17.2, -3.8, 9.8, 23.0]) {
        const yF = groundY(pz, sx * (ROOM.xMax - 1.0));
        const pH = ceilY - (yF - 0.25);
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.44, pH, 0.48), teakWoodMat);
        pil.position.set(sx * (ROOM.xMax - 0.22), (yF - 0.25) + pH / 2, pz);
        g.add(pil);

        const sy = yF + 3.35;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.12), darkIronMat);
        arm.position.set(sx * (ROOM.xMax - 0.48), sy, pz);
        const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.10, 0.34, 10), bulbMat);
        bulb.position.set(sx * (ROOM.xMax - 0.58), sy, pz);
        const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 10), darkIronMat);
        capT.position.set(sx * (ROOM.xMax - 0.58), sy + 0.20, pz);
        const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 10), darkIronMat);
        capB.position.set(sx * (ROOM.xMax - 0.58), sy - 0.20, pz);
        const halo = new THREE.Sprite(bulbHaloMat);
        halo.position.set(sx * (ROOM.xMax - 0.72), sy, pz);
        halo.scale.set(1.9, 1.9, 1);
        g.add(arm, bulb, capT, capB, halo);
      }

      for (const [py, pr] of [[ceilY - 1.35, 0.072], [ceilY - 1.70, 0.045]]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, roomD - 0.4, 10), darkIronMat);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(sx * (ROOM.xMax - 0.44), py, midZ);
        g.add(pipe);
      }
    }

    for (const bz of [-16.5, -8.5, -0.5, 7.5, 15.5, 23.5]) {
      const bm = new THREE.Mesh(new THREE.BoxGeometry(wallW - 0.2, 0.68, 0.52), beamMat);
      bm.position.set(0, ceilY - 0.34, bz);
      g.add(bm);
    }
    for (const sx of [-1, 1]) {
      for (const fz of [-12.5, -4.5, 3.5, 11.5]) {
        const fix = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 2.2), darkIronMat);
        fix.position.set(sx * 9.8, ceilY - 0.28, fz);
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.0, 8), tubeMat);
        tube.rotation.x = Math.PI / 2;
        tube.position.set(sx * 9.8, ceilY - 0.36, fz);
        const halo = new THREE.Sprite(tubeHaloMat);
        halo.position.set(sx * 9.8, ceilY - 0.52, fz);
        halo.scale.set(2.4, 1.4, 1);
        g.add(fix, tube, halo);
      }
    }

    this.hk94Fans = [];
    for (const [fz, spd] of [[-12.5, 0.42], [3.5, -0.36], [19.5, 0.38]]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 1.85, 8), darkIronMat);
      rod.position.set(0, ceilY - 0.92, fz);
      g.add(rod);
      const fanPivot = new THREE.Group();
      fanPivot.position.set(0, ceilY - 1.86, fz);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.18, 12), darkIronMat);
      fanPivot.add(hub);
      for (let b = 0; b < 3; b++) {
        const ang = (b / 3) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.03, 0.22), teakWoodMat);
        blade.position.set(Math.cos(ang) * 0.98, -0.02, Math.sin(ang) * 0.98);
        blade.rotation.y = -ang;
        blade.rotation.x = 0.14;
        fanPivot.add(blade);
      }
      g.add(fanPivot);
      this.hk94Fans.push({ grp: fanPivot, speed: spd });
    }

    for (const sx of [-1, 1]) {
      const stCol = new THREE.Mesh(new THREE.BoxGeometry(0.32, ceilY - 0.4, 0.42), steelMat);
      stCol.position.set(sx * 16.4, (ceilY - 0.4) / 2, ROOM.zMin + 0.48);
      g.add(stCol);
    }

    const lMint1 = new THREE.PointLight(0x9ee0c6, 52, 48, 1.42);
    lMint1.position.set(-8.5, ceilY - 2.2, -5.0);
    const lMint2 = new THREE.PointLight(0x9ee0c6, 52, 48, 1.42);
    lMint2.position.set( 8.5, ceilY - 2.2,  8.5);
    const lAmb1 = new THREE.PointLight(0xeba054, 48, 40, 1.45);
    lAmb1.position.set(-15.2, 6.2,  5.0);
    const lAmb2 = new THREE.PointLight(0xe08e44, 48, 40, 1.45);
    lAmb2.position.set( 15.2, 8.2, 14.0);
    g.add(lMint1, lMint2, lAmb1, lAmb2);
    this.wonderLights.push(
      { l: lMint1, base: 52, kind: "hk94" },
      { l: lMint2, base: 52, kind: "hk94" },
      { l: lAmb1,  base: 48, kind: "hk94" },
      { l: lAmb2,  base: 48, kind: "hk94" },
    );

    g.visible = !!(this.pal && this.pal.hk94);
    batchStaticGroup(g, this.hk94Fans.map((f) => f.grp));
    this.scene.add(g);
    this.hk94Group = g;
  }

  /* ── 신 맵 7: Y2K 퓨처리즘 (1999~2001 크롬 · 아이스 블루 · 메탈하트 아트리움) ── */
  _buildY2kFutureArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const midZ  = (ROOM.zMax + ROOM.zMin) / 2;
    const ceilY = ROOM.h;
    const aoMat = this._getAoStripMat();

    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xeef6ff, roughness: 0.05, metalness: 0.98, envMapIntensity: 1.95,
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0xcbdcf0,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [2, 2], color: true, aniso }),
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [2, 2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: loadPbrTex(C + "brushed_metal_rough.webp", { repeat: [2, 2], color: false, aniso }),
      roughness: 0.22, metalness: 0.86, envMapIntensity: 1.52,
    });
    const bondiAcrylicMat = new THREE.MeshPhysicalMaterial({
      color: 0x32a8f0, emissive: 0x1668b8, emissiveIntensity: 0.24,
      roughness: 0.10, metalness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.05,
      transparent: true, opacity: 0.44, envMapIntensity: 1.60,
    });
    const cyanLedMat = new THREE.MeshBasicMaterial({ color: 0x8ce2ff, transparent: true, opacity: 0.95 });
    const whiteLedMat = new THREE.MeshBasicMaterial({ color: 0xf0faff, transparent: true, opacity: 0.96 });
    this.wonderFadeMats.push(
      { m: bondiAcrylicMat, base: 0.44, baseEmissive: 0.24, kind: "y2kFuture" },
      { m: cyanLedMat,      base: 0.95, kind: "y2kFuture" },
      { m: whiteLedMat,     base: 0.96, kind: "y2kFuture" },
    );

    // 1. 유선형 브러시드 티타늄 아치 리브 6기 + 콜드 캐소드 아이스블루 LED 띠 + 폴리시드 크롬 파이프
    const ribZs = [-16.5, -8.5, -0.5, 7.5, 15.5, 23.0];
    const halfW = ROOM.xMax - 0.25;
    ribZs.forEach((rz) => {
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(wallW - 3.6, 0.44, 0.56), titaniumMat);
      topBar.position.set(0, ceilY - 0.34, rz);
      const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(wallW - 4.2, 0.07, 0.14), cyanLedMat);
      ledStrip.position.set(0, ceilY - 0.59, rz);
      // 천장 중앙 반투명 본다이 블루 아크릴 루버 배플
      const baffle = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.55, 0.12), bondiAcrylicMat);
      baffle.position.set(0, ceilY - 0.92, rz);
      g.add(topBar, ledStrip, baffle);
      for (const sx of [-1, 1]) {
        const yF = groundY(rz, sx * (ROOM.xMax - 1.0));
        const pH = ceilY - (yF - 0.30);
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.46, pH, 0.56), titaniumMat);
        col.position.set(sx * halfW, (yF - 0.30) + pH / 2, rz);
        const chromePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, pH, 10), chromeMat);
        chromePipe.position.set(sx * (halfW - 0.34), (yF - 0.30) + pH / 2, rz);
        const brace = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.38, 0.48), titaniumMat);
        brace.position.set(sx * (halfW - 1.25), ceilY - 1.35, rz);
        brace.rotation.z = sx * 0.62;
        g.add(col, chromePipe, brace);
      }
    });

    // 2. 좌·우 3연 뮤지엄 백라이트 아이스블루 & 크롬 라이트박스 (3베이 비반복 UV · 균형 잡힌 비율!)
    const lbTex = loadPbrTex(W + "y2kf_lightbox.webp", { repeat: [1, 1], color: true, aniso: Math.min(8, this._gpuMaxAniso || 4) });
    lbTex.wrapS = lbTex.wrapT = THREE.ClampToEdgeWrapping;
    const lbMat = new THREE.MeshPhysicalMaterial({
      map: lbTex, color: 0x3b4d60,
      emissive: 0xdcf4ff, emissiveMap: lbTex, emissiveIntensity: 0.78,
      roughness: 0.09, metalness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.52,
      transparent: false, depthWrite: true,
    });
    this.wonderFadeMats.push({ m: lbMat, base: 1.0, baseEmissive: 0.78, kind: "y2kFuture" });

    const bayCenters = [-12.5, 3.5, 19.2];
    const bayW = 6.8;
    for (const sx of [-1, 1]) {
      bayCenters.forEach((bz, bi) => {
        const yFloor = groundY(bz, sx * (ROOM.xMax - 1.0));
        const yBot = Math.max(yFloor + 2.2, 4.2 + bi * 2.8);
        const yTop = Math.min(ceilY - 3.2, yBot + 10.8);
        const bH = Math.max(5.2, yTop - yBot);
        const yMid = (yBot + yTop) / 2;
        const wx = sx * (ROOM.xMax - 0.14);

        const pGeo = new THREE.PlaneGeometry(bayW, bH);
        const uv = pGeo.attributes.uv;
        const si = sx < 0 ? bi : (2 - bi);
        const u0 = si / 3.0, u1 = (si + 1) / 3.0;
        for (let vi = 0; vi < uv.count; vi++) uv.setX(vi, u0 + uv.getX(vi) * (u1 - u0));
        uv.needsUpdate = true;
        const lbMesh = new THREE.Mesh(pGeo, lbMat);
        lbMesh.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
        lbMesh.position.set(wx - sx * 0.06, yMid, bz);

        const fT = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, bayW + 0.24), chromeMat);
        fT.position.set(wx - sx * 0.10, yTop + 0.07, bz);
        const fB = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, bayW + 0.24), chromeMat);
        fB.position.set(wx - sx * 0.10, yBot - 0.07, bz);
        g.add(lbMesh, fT, fB);
        for (const cs of [-1, 1]) {
          const fin = new THREE.Mesh(new THREE.BoxGeometry(0.46, bH + 0.4, 0.10), bondiAcrylicMat);
          fin.position.set(wx - sx * 0.28, yMid, bz + cs * (bayW / 2 + 0.18));
          g.add(fin);
        }
      });

      // 하단 단차 밀착 티타늄 걸레받이 (7분할 곡면 계단 외곽 정합)
      const yfSp = SEAT_LAYOUTS.y2k_future || SEAT_LAYOUTS.y2k;
      const yfRows = yfSp.rows || SEAT_ROWS;
      const yfPitch = yfSp.rowPitch || 2.12;
      const yfOuterX = ROOM.xMin + 0.5 * (wallW / 7);
      const yfZShift = yfSp.curve ? -(yfOuterX * yfOuterX * yfSp.curve) : 0;
      const addKick = (z0, z1, yF, yB) => {
        const len = Math.max(0.2, z1 - z0);
        const h = Math.max(0.28, (yF + 0.42) - yB);
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.24, h, len + 0.02), titaniumMat);
        m.position.set(sx * (ROOM.xMax - 0.12), yB + h / 2, (z0 + z1) / 2);
        const aoFl = new THREE.Mesh(new THREE.PlaneGeometry(0.90, len), aoMat);
        aoFl.rotation.x = -Math.PI / 2;
        if (sx > 0) aoFl.rotation.z = Math.PI;
        aoFl.position.set(sx * (ROOM.xMax - 0.65), yF + 0.015, (z0 + z1) / 2);
        g.add(m, aoFl);
      };
      const r1Front = rowBaseZ(yfSp, 1) - yfPitch / 2 + yfZShift;
      addKick(ROOM.zMin + 0.2, r1Front, 0, -0.22);
      for (let r = 1; r < yfRows; r++) {
        const zA = rowBaseZ(yfSp, r) - yfPitch / 2 + yfZShift;
        const zB = (r === yfRows - 1) ? (ROOM.zMax - 0.1) : (zA + yfPitch);
        addKick(zA, zB, rowBaseY(yfSp, r), rowBaseY(yfSp, r - 1) - 0.10);
      }
    }

    // 3. 스크린 좌·우 반투명 아이스블루 아크릴 윙 + 크롬 에지 기둥
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.16, ceilY - 1.2, 2.2), bondiAcrylicMat);
      wing.position.set(sx * 16.8, (ceilY - 1.2) / 2, ROOM.zMin + 1.2);
      wing.rotation.y = sx * 0.26;
      const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, ceilY - 1.0, 10), chromeMat);
      edge.position.set(sx * 16.2, (ceilY - 1.0) / 2, ROOM.zMin + 0.52);
      g.add(wing, edge);
    }

    // 4. 무중력 리퀴드 크롬 메타볼 오브 & 오비탈 링 클러스터 (동적 부유 — batchStaticGroup 제외!)
    this.y2kFutureOrbs = [];
    const orbSpecs = [
      [-15.2, 6.4, -16.8, 1.15, 0.0, true],  [-13.7, 7.9, -15.5, 0.60, 1.4, false], [-15.6, 8.6, -15.1, 0.42, 2.8, false],
      [ 15.2, 6.6, -16.8, 1.15, 0.9, true],  [ 13.7, 8.1, -15.5, 0.58, 2.3, false], [ 15.6, 8.8, -15.1, 0.40, 3.7, false],
    ];
    orbSpecs.forEach(([ox, oy, oz, rad, ph, hasRing]) => {
      const og = new THREE.Group();
      const orb = new THREE.Mesh(new THREE.SphereGeometry(rad, 28, 22), chromeMat);
      og.add(orb);
      if (hasRing) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad * 1.48, 0.036, 10, 42), chromeMat);
        ring.rotation.set(1.12, 0.35, 0.25);
        og.add(ring);
      }
      og.position.set(ox, oy, oz);
      g.add(og);
      this.y2kFutureOrbs.push({ mesh: og, baseY: oy, phase: ph });
    });

    // 5. 천장 스튜디오 화이트 LED 라이트 바 2열 + 차가운 사이버 블루 포인트 조명 3기
    for (const sx of [-1, 1]) {
      const lBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 38.0), whiteLedMat);
      lBar.position.set(sx * 6.8, ceilY - 0.18, midZ - 1.5);
      g.add(lBar);
    }
    const yfL1 = new THREE.PointLight(0xdaf4ff, 48, 54, 1.35);
    yfL1.position.set(0, ceilY - 2.0, -8.0);
    const yfL2 = new THREE.PointLight(0x52c8ff, 42, 50, 1.38);
    yfL2.position.set(-11.5, ceilY - 2.8, 7.5);
    const yfL3 = new THREE.PointLight(0x52c8ff, 42, 50, 1.38);
    yfL3.position.set( 11.5, ceilY - 2.8, 7.5);
    g.add(yfL1, yfL2, yfL3);
    this.wonderLights.push(
      { l: yfL1, base: 48, kind: "y2kFuture" },
      { l: yfL2, base: 42, kind: "y2kFuture" },
      { l: yfL3, base: 42, kind: "y2kFuture" },
    );

    // ★ Y2K 퓨처리즘 전용: 32분할 미러 크롬 튤립 베이스 + 일체형 유광 화이트 파이버글라스 버킷 쉘 & 본다이 블루 나파 쿠션 24석 ★
    const yfShellMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f9ff, roughness: 0.08, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.55,
    });
    const yfCushMat = new THREE.MeshStandardMaterial({
      color: 0x3eaef2,
      map: loadPbrTex(C + "seat_nappa_perf_albedo.webp", { repeat: [1.3, 1.3], color: true, aniso }),
      normalMap: loadPbrTex(C + "seat_nappa_perf_normal.webp", { repeat: [1.3, 1.3], color: false, aniso }),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: loadPbrTex(C + "seat_nappa_perf_rough.webp", { repeat: [1.3, 1.3], color: false, aniso }),
      roughness: 0.34, metalness: 0.08, envMapIntensity: 1.05,
    });
    const yfCnt = 24;
    const yfDum = new THREE.Object3D();
    const yfPedGeo  = makeTulipBaseGeo(0.35, 0.072, 0.24, 0.38, 32);
    const yfBowlGeo = makeSculptedBowlGeo(0.22, 0.47, 0.22, 32);
    const yfBackGeo = makeCurvedBackGeo(0.44, 0.62, Math.PI * 1.15, 0.056, 28);
    const yfCushGeo = makeBeveledPadGeo(0.66, 0.60, 0.11, 0.28, 0.032, 14);
    const yfShdGeo  = new THREE.PlaneGeometry(1.10, 1.10); yfShdGeo.rotateX(-Math.PI / 2);

    const yfPed  = new THREE.InstancedMesh(yfPedGeo,  chromeMat, yfCnt);
    const yfBowl = new THREE.InstancedMesh(yfBowlGeo, yfShellMat, yfCnt);
    const yfBack = new THREE.InstancedMesh(yfBackGeo, yfShellMat, yfCnt);
    const yfCush = new THREE.InstancedMesh(yfCushGeo, yfCushMat, yfCnt);
    const yfShd  = new THREE.InstancedMesh(yfShdGeo,  getChairContactShadowMat(), yfCnt);
    for (let i = 0; i < yfCnt; i++) {
      const sp = buildSeatPoseForTheme(i, "y2k_future");
      yfDum.rotation.set(0, 0, 0); yfDum.scale.set(1, 1, 1);
      yfDum.position.set(sp.x, sp.y + 0.008, sp.z); yfDum.updateMatrix(); yfShd.setMatrixAt(i, yfDum.matrix);
      yfDum.position.set(sp.x, sp.y, sp.z); yfDum.updateMatrix(); yfPed.setMatrixAt(i, yfDum.matrix);
      yfDum.position.set(sp.x, sp.y + 0.36, sp.z); yfDum.updateMatrix(); yfBowl.setMatrixAt(i, yfDum.matrix);
      yfDum.position.set(sp.x, sp.y + 0.47, sp.z - 0.02); yfDum.updateMatrix(); yfCush.setMatrixAt(i, yfDum.matrix);
      yfDum.position.set(sp.x, sp.y + 0.52, sp.z); yfDum.rotation.set(-0.10, 0, 0); yfDum.updateMatrix(); yfBack.setMatrixAt(i, yfDum.matrix);
    }
    [yfPed, yfBowl, yfBack, yfCush, yfShd].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    g.add(yfPed, yfBowl, yfBack, yfCush, yfShd);

    g.visible = !!(this.pal && this.pal.y2kFuture);
    batchStaticGroup(g, this.y2kFutureOrbs.map((o) => o.mesh));
    this.scene.add(g);
    this.y2kFutureGroup = g;
  }

  /* ── 신 맵 8: 스타워즈 (제국 오비탈 함교 + 실사 PBR 함선 텍스처 우주전!) ── */
  _buildStarWarsArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const roomD = ROOM.zMax - ROOM.zMin;
    const midZ  = (ROOM.zMax + ROOM.zMin) / 2;
    const ceilY = ROOM.h;

    // 1. 우주 별빛 + 정면(-Z) 청록 궤도 행성 대기권 360° 스카이 돔 (+Math.PI/2 회전으로 정면 -Z에 행성 정확 정렬!)
    const spaceTex = loadPbrTex(W + "sw_space_dome_360.webp", { repeat: [1, 1], color: true, aniso });
    spaceTex.wrapS = THREE.RepeatWrapping;
    spaceTex.wrapT = THREE.ClampToEdgeWrapping;
    const spaceMat = new THREE.MeshBasicMaterial({
      map: spaceTex, color: 0xffffff, side: THREE.BackSide, fog: false, depthWrite: false,
    });
    this.dimFixedMats.push({ m: spaceMat, base: new THREE.Color(0xffffff) });
    this.wonderFadeMats.push({ m: spaceMat, base: 1.0, kind: "starwars" });
    const spaceDome = new THREE.Mesh(new THREE.SphereGeometry(220, 56, 36), spaceMat);
    spaceDome.position.set(0, 4.0, 2.0);
    spaceDome.rotation.y = Math.PI / 2;
    g.add(spaceDome);

    // 2. 제국 함교 실내 공용 재질 (무광 흑철 장갑 · 브러시드 티타늄 창틀 · 백색 수직 라이트 슬릿 벽체)
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x1c2430,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [2, 2], color: true, aniso }),
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [2, 2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: loadPbrTex(C + "brushed_metal_rough.webp", { repeat: [2, 2], color: false, aniso }),
      roughness: 0.34, metalness: 0.84, envMapIntensity: 1.40,
    });
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: 0x101620, roughness: 0.28, metalness: 0.88, envMapIntensity: 1.48,
    });
    const slitAlb = loadPbrTex(W + "sw_wall_slit_albedo.webp", { repeat: [1, 1], color: true, aniso });
    const slitEm  = loadPbrTex(W + "sw_wall_slit_emissive.webp", { repeat: [1, 1], color: true, aniso });
    const slitNrm = loadPbrTex(W + "sw_wall_slit_normal.webp", { repeat: [1, 1], color: false, aniso });
    const imperialWallMat = new THREE.MeshStandardMaterial({
      map: slitAlb, normalMap: slitNrm, normalScale: new THREE.Vector2(0.85, 0.85),
      emissive: 0xdff2ff, emissiveMap: slitEm, emissiveIntensity: 1.32,
      color: 0xffffff, roughness: 0.34, metalness: 0.72, envMapIntensity: 1.15,
    });
    this.wonderFadeMats.push({ m: imperialWallMat, base: 1.0, baseEmissive: 1.32, kind: "starwars" });

    // 3. 계단 단차에 밀착된 좌·우 제국 함교 라이트 슬릿 허리벽
    const swSpec = SEAT_LAYOUTS.starwars || SEAT_LAYOUTS.classic;
    const swRows = swSpec.rows || SEAT_ROWS;
    const swPitch = swSpec.rowPitch || 2.18;
    const swZ0 = rowBaseZ(swSpec, 0);
    const addBridgeDado = (sx, z0, z1, yFloor, yBot) => {
      const len = Math.max(0.25, z1 - z0);
      const cz = (z0 + z1) / 2;
      const topY = yFloor + 2.35;
      const dH = Math.max(0.6, topY - yBot);
      const wBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, dH, len + 0.02), imperialWallMat);
      wBox.position.set(sx * (ROOM.xMax - 0.16), yBot + dH / 2, cz);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.18, len + 0.04), darkArmorMat);
      cap.position.set(sx * (ROOM.xMax - 0.18), topY + 0.09, cz);
      g.add(wBox, cap);
    };
    for (const sx of [-1, 1]) {
      addBridgeDado(sx, ROOM.zMin + 0.2, swZ0 - swPitch / 2, rowBaseY(swSpec, 0), rowBaseY(swSpec, 0) - 0.35);
      for (let r = 0; r < swRows; r++) {
        const zA = swZ0 + (r - 0.5) * swPitch;
        const zB = zA + swPitch;
        const yF = rowBaseY(swSpec, r);
        const yPrev = r > 0 ? rowBaseY(swSpec, r - 1) - 0.12 : -0.35;
        addBridgeDado(sx, zA, zB, yF, yPrev);
      }
      const zLast = swZ0 + (swRows - 0.5) * swPitch;
      addBridgeDado(sx, zLast, ROOM.zMax - 0.1, LOUNGE_FLOOR_Y, LOUNGE_FLOOR_Y - 0.20);
    }

    // 4. 스타 디스트로이어 함교 사다리꼴 경사 유리창 프레임 리브 6기 + 상부 중앙 장갑 천장 스파인
    const spineW = 14.4;
    const ceilSpine = new THREE.Mesh(new THREE.BoxGeometry(spineW, 0.65, roomD + 1.0), darkArmorMat);
    ceilSpine.position.set(0, ceilY - 0.15, midZ);
    g.add(ceilSpine);

    const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(wallW - 2.0, 0.52, 0.62), hullMat);
    frontHeader.position.set(0, ceilY - 0.45, ROOM.zMin + 0.45);
    const rearHeader = new THREE.Mesh(new THREE.BoxGeometry(wallW + 0.8, 0.68, 0.90), darkArmorMat);
    rearHeader.position.set(0, ceilY - 0.30, ROOM.zMax + 0.15);
    g.add(frontHeader, rearHeader);

    const strutZs = [-22.5, -13.5, -4.5, 4.5, 13.5, 22.5];
    for (const sx of [-1, 1]) {
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, roomD + 0.6), hullMat);
      topRail.position.set(sx * (spineW / 2 + 0.15), ceilY - 0.35, midZ);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, roomD + 0.4), hullMat);
      midRail.position.set(sx * (ROOM.xMax - 4.4), ceilY - 6.8, midZ);
      g.add(topRail, midRail);

      strutZs.forEach((sz) => {
        const yBot = groundY(sz, sx * (ROOM.xMax - 1.0)) + 2.2;
        const p1 = new THREE.Vector3(sx * (ROOM.xMax - 0.18), yBot, sz);
        const p2 = new THREE.Vector3(sx * (spineW / 2 + 0.15), ceilY - 0.35, sz);
        const dir = new THREE.Vector3().subVectors(p2, p1);
        const len = dir.length();
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.48, len, 0.56), hullMat);
        strut.position.copy(p1).addScaledVector(dir, 0.5);
        strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        g.add(strut);
      });

      const sPil = new THREE.Mesh(new THREE.BoxGeometry(0.38, 19.6, 0.48), darkArmorMat);
      sPil.position.set(sx * 16.0, 9.6, ROOM.zMin + 0.50);
      g.add(sPil);
    }

    const cyanLineMat = new THREE.MeshBasicMaterial({ color: 0x56c8ff, transparent: true, opacity: 0.85 });
    const redLineMat  = new THREE.MeshBasicMaterial({ color: 0xff4c38, transparent: true, opacity: 0.82 });
    this.wonderFadeMats.push(
      { m: cyanLineMat, base: 0.85, kind: "starwars" },
      { m: redLineMat,  base: 0.82, kind: "starwars" },
    );
    const consoleDeck = new THREE.Mesh(new THREE.BoxGeometry(28.0, 0.52, 1.4), darkArmorMat);
    consoleDeck.position.set(0, 0.26, ROOM.zMin + 1.15);
    const cStrip = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.05, 0.08), cyanLineMat);
    cStrip.position.set(0, 0.54, ROOM.zMin + 1.84);
    const rStripL = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.05, 0.08), redLineMat);
    rStripL.position.set(-10.8, 0.54, ROOM.zMin + 1.84);
    const rStripR = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.05, 0.08), redLineMat);
    rStripR.position.set( 10.8, 0.54, ROOM.zMin + 1.84);
    g.add(consoleDeck, cStrip, rStripL, rStripR);

    // 5. ★ 실사 PBR 장갑 텍스처를 입힌 3D 스타워즈 함대 (스타 디스트로이어 · 데스스타 · X-윙 · 타이파이터!)
    const grAlb = loadPbrTex(W + "sw_hull_greeble_albedo.webp",   { repeat: [3, 3], color: true,  aniso });
    const grNrm = loadPbrTex(W + "sw_hull_greeble_normal.webp",   { repeat: [3, 3], color: false, aniso });
    const grRgh = loadPbrTex(W + "sw_hull_greeble_rough.webp",    { repeat: [3, 3], color: false, aniso });
    const grEm  = loadPbrTex(W + "sw_hull_greeble_emissive.webp", { repeat: [3, 3], color: true,  aniso });
    const sdHullMat = new THREE.MeshStandardMaterial({
      map: grAlb, normalMap: grNrm, normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: grRgh, emissive: 0xdff2ff, emissiveMap: grEm, emissiveIntensity: 1.35,
      color: 0xd0d8e4, roughness: 0.54, metalness: 0.52, envMapIntensity: 1.25, fog: false,
    });
    const dsHullMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "sw_hull_greeble_albedo.webp", { repeat: [5, 3], color: true, aniso }),
      normalMap: loadPbrTex(W + "sw_hull_greeble_normal.webp", { repeat: [5, 3], color: false, aniso }),
      normalScale: new THREE.Vector2(1.35, 1.35),
      emissive: 0x9ec4e8, emissiveMap: loadPbrTex(W + "sw_hull_greeble_emissive.webp", { repeat: [5, 3], color: true, aniso }),
      emissiveIntensity: 0.62, color: 0x8a94a2, roughness: 0.66, metalness: 0.42, envMapIntensity: 0.95, fog: false,
    });
    const xwHullMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "sw_xwing_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: grNrm, normalScale: new THREE.Vector2(0.85, 0.85),
      color: 0xe6e4de, roughness: 0.48, metalness: 0.45, envMapIntensity: 1.20, fog: false,
    });
    const tieSolarMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "sw_tie_solar_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "sw_tie_solar_normal.webp", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(1.30, 1.30),
      color: 0xffffff, roughness: 0.28, metalness: 0.72, envMapIntensity: 1.55, fog: false,
    });
    const cockpitGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x101824, roughness: 0.08, metalness: 0.2, clearcoat: 1.0, envMapIntensity: 1.8, fog: false,
    });
    const ionBlueMat = new THREE.MeshBasicMaterial({ color: 0x76d8ff, fog: false });
    const ionPinkMat = new THREE.MeshBasicMaterial({ color: 0xff6b82, fog: false });
    this.wonderFadeMats.push(
      { m: sdHullMat, base: 1.0, baseEmissive: 1.35, kind: "starwars" },
      { m: dsHullMat, base: 1.0, baseEmissive: 0.62, kind: "starwars" },
    );

    // 외부 우주 함선 전용 태양 직사광
    const spaceSun = new THREE.DirectionalLight(0xdcf0ff, 2.2);
    spaceSun.position.set(-45, 55, -20);
    g.add(spaceSun);
    this.wonderLights.push({ l: spaceSun, base: 2.2, kind: "starwars" });

    const makeStarDestroyer = (sc = 1.0) => {
      const sg = new THREE.Group();
      const hullGeo = new THREE.ConeGeometry(10.5, 30.0, 4);
      hullGeo.rotateY(Math.PI / 4);
      hullGeo.scale(1.18, 1.0, 0.26);
      hullGeo.rotateX(-Math.PI / 2);
      const hull = new THREE.Mesh(hullGeo, sdHullMat);
      const deck1 = new THREE.Mesh(new THREE.BoxGeometry(10.2, 1.55, 13.5), sdHullMat);
      deck1.position.set(0, 1.55, 4.8);
      const deck2 = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.35, 8.6), sdHullMat);
      deck2.position.set(0, 2.85, 6.8);
      const neck = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.6, 2.4), sdHullMat);
      neck.position.set(0, 4.8, 8.4);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.45, 2.0), sdHullMat);
      bridge.position.set(0, 6.7, 8.6);
      const domL = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), sdHullMat);
      domL.position.set(-2.2, 7.8, 8.6);
      const domR = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), sdHullMat);
      domR.position.set( 2.2, 7.8, 8.6);
      sg.add(hull, deck1, deck2, neck, bridge, domL, domR);
      for (const ex of [-3.4, 0, 3.4]) {
        const eng = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.25, 1.2, 12), ionBlueMat);
        eng.rotation.x = Math.PI / 2;
        eng.position.set(ex, 0.2, 14.8);
        sg.add(eng);
      }
      sg.scale.setScalar(sc);
      return sg;
    };

    const makeXWing = (sc = 1.0) => {
      const xg = new THREE.Group();
      const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.52, 5.2, 6), xwHullMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.z = -1.2;
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.72, 2.8), xwHullMat);
      body.position.z = 1.6;
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 1.8), cockpitGlassMat);
      canopy.position.set(0, 0.46, 0.5);
      xg.add(nose, body, canopy);
      for (const [sy, sx] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.09, 1.15), xwHullMat);
        wing.position.set(sx * 2.15, sy * 0.52, 1.9);
        wing.rotation.z = sx * sy * 0.25;
        const can = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 2.8, 6), darkArmorMat);
        can.rotation.x = Math.PI / 2;
        can.position.set(sx * 3.95, sy * 0.96, 1.0);
        const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.9, 8), darkArmorMat);
        eng.rotation.x = Math.PI / 2;
        eng.position.set(sx * 0.78, sy * 0.34, 2.85);
        const glow = new THREE.Mesh(new THREE.CircleGeometry(0.21, 10), ionPinkMat);
        glow.position.set(sx * 0.78, sy * 0.34, 3.32);
        xg.add(wing, can, eng, glow);
      }
      xg.scale.setScalar(sc);
      return xg;
    };

    const makeTieFighter = (sc = 1.0) => {
      const tg = new THREE.Group();
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 12), sdHullMat);
      const view = new THREE.Mesh(new THREE.CircleGeometry(0.46, 8), cockpitGlassMat);
      view.position.set(0, 0.08, -0.84);
      view.rotation.y = Math.PI;
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 3.3, 8), sdHullMat);
      pylon.rotation.z = Math.PI / 2;
      tg.add(pod, view, pylon);
      const wingGeo = new THREE.CylinderGeometry(2.15, 2.15, 0.09, 6);
      wingGeo.rotateZ(Math.PI / 2);
      for (const sx of [-1, 1]) {
        const w = new THREE.Mesh(wingGeo, tieSolarMat);
        w.position.x = sx * 1.68;
        tg.add(w);
      }
      tg.scale.setScalar(sc);
      return tg;
    };

    const sdMain = makeStarDestroyer(1.55);
    sdMain.position.set(-46, 36, -78);
    sdMain.rotation.set(0.12, 0.56, -0.06);
    g.add(sdMain);

    const sdFlank = makeStarDestroyer(1.05);
    sdFlank.position.set(62, 26, -98);
    sdFlank.rotation.set(-0.08, -0.78, 0.05);
    g.add(sdFlank);

    const dsGrp = new THREE.Group();
    const dsSphere = new THREE.Mesh(new THREE.SphereGeometry(22.0, 36, 28), dsHullMat);
    const dsTrench = new THREE.Mesh(new THREE.TorusGeometry(22.05, 0.45, 8, 48), darkArmorMat);
    dsTrench.rotation.x = Math.PI / 2;
    const dsDish = new THREE.Mesh(new THREE.SphereGeometry(5.6, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.45), darkArmorMat);
    dsDish.position.set(-8.2, 8.6, 17.5);
    dsDish.lookAt(-26, 26, 48);
    dsGrp.add(dsSphere, dsTrench, dsDish);
    dsGrp.position.set(44, 42, -135);
    g.add(dsGrp);

    const xw1 = makeXWing(1.15); xw1.position.set(-24, 30, -52); xw1.rotation.set(0.18, -0.58, -0.34); g.add(xw1);
    const xw2 = makeXWing(0.95); xw2.position.set(-34, 24, -64); xw2.rotation.set(0.14, -0.52, -0.28); g.add(xw2);
    const xw3 = makeXWing(1.05); xw3.position.set( 32, 34, -66); xw3.rotation.set(-0.16, 0.72,  0.38); g.add(xw3);

    const tie1 = makeTieFighter(1.05); tie1.position.set(-14, 29, -56); tie1.rotation.set(0.12, -0.45, -0.22); g.add(tie1);
    const tie2 = makeTieFighter(0.95); tie2.position.set( 24, 27, -58); tie2.rotation.set(-0.10, 0.55,  0.18); g.add(tie2);
    const tie3 = makeTieFighter(0.90); tie3.position.set(-48, 22, -24); tie3.rotation.set(0.08,  1.20, -0.15); g.add(tie3);
    const tie4 = makeTieFighter(0.90); tie4.position.set( 48, 25, -28); tie4.rotation.set(-0.08,-1.15,  0.14); g.add(tie4);

    // 6. 원경 터보레이저 볼트 8발 (동적 비행)
    this.swBolts = [];
    const boltRedMat   = new THREE.MeshBasicMaterial({ color: 0xff4433, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const boltGreenMat = new THREE.MeshBasicMaterial({ color: 0x4dff6e, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.wonderFadeMats.push(
      { m: boltRedMat,   base: 0.92, kind: "starwars" },
      { m: boltGreenMat, base: 0.92, kind: "starwars" },
    );
    const boltGeo = new THREE.CylinderGeometry(0.11, 0.11, 14.0, 6);
    boltGeo.rotateZ(Math.PI / 2);
    const boltDefs = [
      [-65, 34, -85,  1, 68, 0.14, true],  [ 70, 28, -92, -1, 74, -0.18, false],
      [-55, 22, -78,  1, 62, -0.10, false],[ 62, 38, -88, -1, 78, 0.12, true],
      [-74, 26, -35,  1, 64, 0.08, true],  [ 74, 32, -40, -1, 70, -0.14, false],
      [-68, 24,  15,  1, 58, -0.06, false],[ 68, 30,  10, -1, 66, 0.10, true],
    ];
    boltDefs.forEach(([bx, by, bz, dir, spd, pitch, isRed], idx) => {
      const bm = new THREE.Mesh(boltGeo, isRed ? boltRedMat : boltGreenMat);
      bm.position.set(bx, by, bz);
      bm.rotation.z = pitch;
      bm.rotation.y = (idx % 3 - 1) * 0.22;
      g.add(bm);
      this.swBolts.push({ mesh: bm, baseX: bx, baseY: by, baseZ: bz, dir, spd, span: 150, phase: idx * 23.0 });
    });

    const swL1 = new THREE.PointLight(0x66c2ff, 38, 54, 1.40);
    swL1.position.set(0, ceilY - 3.2, -12.0);
    const swL2 = new THREE.PointLight(0xd8ecff, 28, 46, 1.46);
    swL2.position.set(-13.5, 7.5, 6.0);
    const swL3 = new THREE.PointLight(0xd8ecff, 28, 46, 1.46);
    swL3.position.set( 13.5, 7.5, 6.0);
    // 8. ★ 실사 스톰트루퍼 글로스 화이트 플라스토이드 제국 함교 커맨드 체어 32석 (연속 스틸 프레임 + 퍼포레이티드 나파 가죽 + 컨택트 AO!) ★
    const trooperArmorMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f6f9, roughness: 0.075, metalness: 0.04,
      clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.55,
    });
    const trooperTrimMat = new THREE.MeshStandardMaterial({
      color: 0x0b0e14,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 1], color: false, aniso }),
      roughness: 0.28, metalness: 0.78, envMapIntensity: 1.25,
    });
    const trooperPadMat = new THREE.MeshStandardMaterial({
      color: 0x181c24,
      map: loadPbrTex(C + "seat_nappa_perf_albedo.webp", { repeat: [1.4, 1.4], color: true, aniso }),
      normalMap: loadPbrTex(C + "seat_nappa_perf_normal.webp", { repeat: [1.4, 1.4], color: false, aniso }),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: loadPbrTex(C + "seat_nappa_perf_rough.webp", { repeat: [1.4, 1.4], color: false, aniso }),
      roughness: 0.56, metalness: 0.08, envMapIntensity: 0.72,
    });
    const swCnt = 32;
    const swDum = new THREE.Object3D();
    const swPedGeo   = makeTulipBaseGeo(0.36, 0.10, 0.22, 0.42, 28);
    const swShellGeo = makeBeveledPadGeo(0.76, 0.66, 0.14, 0.14, 0.032, 12);
    const swPadGeo   = makeBeveledPadGeo(0.62, 0.56, 0.10, 0.11, 0.028, 10);
    const swBackGeo  = makeCurvedBackGeo(0.46, 0.84, 1.18, 0.085, 24);
    const swBpadGeo  = makeCurvedBackGeo(0.42, 0.72, 1.02, 0.065, 22);
    const swHeadGeo  = makeCurvedBackGeo(0.42, 0.28, 0.86, 0.075, 20);
    // 좌석 하단 -> 등받이 -> 헤드레스트를 물리적으로 단단히 잇는 후면 트윈 강철 스파인 & 곡선 L자 팔걸이 프레임!
    const swSpineGeo = makeTubeCurveGeo([[0, 0.42, 0.06], [0, 0.44, 0.30], [0, 0.88, 0.41], [0, 1.38, 0.42]], 0.026, 20, 10);
    const swArmLGeo  = makeTubeCurveGeo([[-0.28, 0.43, 0.00], [-0.39, 0.48, 0.02], [-0.39, 0.72, -0.08], [-0.38, 0.72, 0.24], [-0.32, 0.72, 0.36]], 0.028, 22, 10);
    const swArmRGeo  = makeTubeCurveGeo([[ 0.28, 0.43, 0.00], [ 0.39, 0.48, 0.02], [ 0.39, 0.72, -0.08], [ 0.38, 0.72, 0.24], [ 0.32, 0.72, 0.36]], 0.028, 22, 10);
    const swShdGeo   = new THREE.PlaneGeometry(1.15, 1.15); swShdGeo.rotateX(-Math.PI / 2);

    const swPed   = new THREE.InstancedMesh(swPedGeo,   trooperTrimMat, swCnt);
    const swShell = new THREE.InstancedMesh(swShellGeo, trooperArmorMat, swCnt);
    const swPad   = new THREE.InstancedMesh(swPadGeo,   trooperPadMat, swCnt);
    const swBack  = new THREE.InstancedMesh(swBackGeo,  trooperArmorMat, swCnt);
    const swBpad  = new THREE.InstancedMesh(swBpadGeo,  trooperPadMat, swCnt);
    const swHead  = new THREE.InstancedMesh(swHeadGeo,  trooperArmorMat, swCnt);
    const swSpine = new THREE.InstancedMesh(swSpineGeo, trooperTrimMat, swCnt * 2);
    const swArmL  = new THREE.InstancedMesh(swArmLGeo,  trooperArmorMat, swCnt);
    const swArmR  = new THREE.InstancedMesh(swArmRGeo,  trooperArmorMat, swCnt);
    const swShd   = new THREE.InstancedMesh(swShdGeo,   getChairContactShadowMat(), swCnt);
    let swSpI = 0;
    for (let i = 0; i < swCnt; i++) {
      const sp = buildSeatPoseForTheme(i, "starwars");
      swDum.rotation.set(0, 0, 0); swDum.scale.set(1, 1, 1);
      swDum.position.set(sp.x, sp.y + 0.008, sp.z); swDum.updateMatrix(); swShd.setMatrixAt(i, swDum.matrix);
      swDum.position.set(sp.x, sp.y, sp.z); swDum.updateMatrix(); swPed.setMatrixAt(i, swDum.matrix);
      swArmL.setMatrixAt(i, swDum.matrix); swArmR.setMatrixAt(i, swDum.matrix);
      swDum.position.set(sp.x, sp.y + 0.38, sp.z); swDum.updateMatrix(); swShell.setMatrixAt(i, swDum.matrix);
      swDum.position.set(sp.x, sp.y + 0.46, sp.z - 0.02); swDum.updateMatrix(); swPad.setMatrixAt(i, swDum.matrix);
      swDum.position.set(sp.x, sp.y + 0.44, sp.z - 0.08); swDum.rotation.set(-0.14, 0, 0); swDum.updateMatrix(); swBack.setMatrixAt(i, swDum.matrix);
      swDum.position.set(sp.x, sp.y + 0.50, sp.z - 0.07); swDum.rotation.set(-0.14, 0, 0); swDum.updateMatrix(); swBpad.setMatrixAt(i, swDum.matrix);
      swDum.position.set(sp.x, sp.y + 1.24, sp.z + 0.04); swDum.rotation.set(-0.08, 0, 0); swDum.updateMatrix(); swHead.setMatrixAt(i, swDum.matrix);
      for (const sxB of [-0.14, 0.14]) {
        swDum.position.set(sp.x + sxB, sp.y, sp.z); swDum.rotation.set(0, 0, 0); swDum.updateMatrix();
        swSpine.setMatrixAt(swSpI++, swDum.matrix);
      }
    }
    [swPed, swShell, swPad, swBack, swBpad, swHead, swSpine, swArmL, swArmR, swShd].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    g.add(swPed, swShell, swPad, swBack, swBpad, swHead, swSpine, swArmL, swArmR, swShd);

    const conY = rowBaseY(swSpec, 0);
    for (const csx of [-6.8, 6.8]) {
      const desk = new THREE.Mesh(makeBeveledPadGeo(5.6, 1.05, 0.94, 0.10, 0.03, 8), darkArmorMat);
      desk.position.set(csx, conY, 3.6);
      const topPanel = new THREE.Mesh(makeBeveledPadGeo(5.2, 0.80, 0.07, 0.06, 0.016, 8), trooperArmorMat);
      topPanel.position.set(csx, conY + 0.94, 3.55); topPanel.rotation.x = 0.18;
      const ledBar = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.035, 0.12), cyanLineMat);
      ledBar.position.set(csx, conY + 0.99, 3.35);
      g.add(desk, topPanel, ledBar);
    }

    g.add(swL1, swL2, swL3);
    this.wonderLights.push(
      { l: swL1, base: 38, kind: "starwars" },
      { l: swL2, base: 28, kind: "starwars" },
      { l: swL3, base: 28, kind: "starwars" },
    );

    g.visible = !!(this.pal && this.pal.starwars);
    batchStaticGroup(g, this.swBolts.map((b) => b.mesh));
    this.scene.add(g);
    this.starwarsGroup = g;
  }

  /* ════════════════════════════════════════════════════════════════════════════
     신 맵 21: 알리안츠 아레나 (Allianz Arena · v265 포토리얼리스틱 에디션)
     - 1:1 실측 스케일 1024px 노출 콘크리트 PBR(albedo/normal/rough) + 계단 미끄럼방지 노징
     - 2048px 실사 야간 매치 잔디 피치 PBR(mowing-sheen roughness) + 1536px 다크 브로드캐스트 LED 전광판
     - 48본 3D 방사형 지붕 강철 트러스 + 멀티 램프 투광등 & 아나모픽 볼류메트릭 글레어 스프라이트 + PA 스피커
     - 2048px 매트-새틴 붉은 발광 다이아몬드 ETFE 외피 + 3D 강철 거더·7단 입체 알루미늄 하우징 LED 채널 레터!
     ════════════════════════════════════════════════════════════════════════════ */
  _buildAllianzArchitecture() {
    const g = new THREE.Group();
    const gInt = new THREE.Group();
    const gExt = new THREE.Group();
    g.add(gInt);
    g.add(gExt);

    const aniso = this.maxAniso;
    const A = "/watchroom/textures/allianz/";
    const loadTex = (file, repX = 1, repY = 1, isColor = true) => {
      const t = _pbrLoader.load(A + file + "?v=" + PBR_TEX_VER);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
      t.anisotropy = aniso;
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    const pitchMap       = loadTex("pitch_albedo.webp", 1, 1, true);
    pitchMap.wrapS = pitchMap.wrapT = THREE.ClampToEdgeWrapping;
    const pitchNrm       = loadTex("pitch_normal.webp", 22, 32, false);
    const pitchRough     = loadTex("pitch_rough.webp", 1, 1, false);
    pitchRough.wrapS = pitchRough.wrapT = THREE.ClampToEdgeWrapping;

    // 1:1 실측 노출 콘크리트 (계단 1m당 고해상도 골재·기공·조인트가 그대로 살아남!)
    const concMap        = loadTex("concrete_albedo.webp", 1, 1, true);
    const concNrm        = loadTex("concrete_normal.webp", 1, 1, false);
    const concRough      = loadTex("concrete_rough.webp", 1, 1, false);

    const seatMap        = loadTex("seat_albedo.webp", 1, 1, true);
    seatMap.wrapS = seatMap.wrapT = THREE.ClampToEdgeWrapping;
    const seatNrm        = loadTex("seat_normal.webp", 1, 1, false);
    seatNrm.wrapS = seatNrm.wrapT = THREE.ClampToEdgeWrapping;
    const seatRough      = loadTex("seat_rough.webp", 1, 1, false);
    seatRough.wrapS = seatRough.wrapT = THREE.ClampToEdgeWrapping;

    const ledMap         = loadTex("led_ribbon.webp", 7, 1, true);
    const tierRibMap     = loadTex("tier_ribbon.webp", 9, 1, true);
    const jumbotronMap   = loadTex("jumbotron.webp", 1, 1, true);
    jumbotronMap.wrapS = jumbotronMap.wrapT = THREE.ClampToEdgeWrapping;
    const jumbotronGlow  = loadTex("jumbotron_glow.webp", 1, 1, true);
    jumbotronGlow.wrapS = jumbotronGlow.wrapT = THREE.ClampToEdgeWrapping;
    const roofMap        = loadTex("roof_membrane.webp", 12, 1, true);
    const floodGlareMap  = loadTex("flood_glare.webp", 1, 1, true);
    floodGlareMap.wrapS = floodGlareMap.wrapT = THREE.ClampToEdgeWrapping;

    // 2048px 초고해상도 ETFE 다이아몬드 (16×3.0 반복 = 실측 ~2,784개 쿠션 밀도!)
    const etfeMap        = loadTex("etfe_albedo.webp?v=334", 14, 2.4, true);
    const etfeNrm        = loadTex("etfe_normal.webp?v=334", 14, 2.4, false);
    const etfeRough      = loadTex("etfe_rough.webp?v=334", 14, 2.4, false);

    const logoMap        = loadTex("allianz_logo.webp?v=334", 1, 1, true);
    logoMap.wrapS = logoMap.wrapT = THREE.ClampToEdgeWrapping;
    const logoHouseMap   = loadTex("allianz_logo_housing.webp?v=334", 1, 1, true);
    logoHouseMap.wrapS = logoHouseMap.wrapT = THREE.ClampToEdgeWrapping;
    const logoGlowMap    = loadTex("allianz_logo_glow.webp?v=334", 1, 1, true);
    logoGlowMap.wrapS = logoGlowMap.wrapT = THREE.ClampToEdgeWrapping;

    const etfeSilverMap  = loadTex("etfe_silver_albedo.webp?v=334", 14, 2.4, true);
    const logoBlueGlow   = loadTex("allianz_logo_blue_glow.webp?v=334", 1, 1, true);
    logoBlueGlow.wrapS = logoBlueGlow.wrapT = THREE.ClampToEdgeWrapping;
    const logoDayMap     = loadTex("allianz_logo_day.webp?v=334", 1, 1, true);
    logoDayMap.wrapS = logoDayMap.wrapT = THREE.ClampToEdgeWrapping;
    const roofDayMap     = loadTex("roof_day_membrane.webp", 12, 1, true);
    const daySunSkyMap   = loadTex("day_sun_sky_360.webp", 1, 1, true);

    const plazaMap       = loadTex("wet_ground_albedo.webp", 22, 22, true);
    const plazaRough     = loadTex("wet_ground_rough.webp", 22, 22, false);
    const intSkyMap      = loadTex("day_sky_360.webp", 1, 1, true);
    const extSkyMap      = loadTex("night_sky_360.webp", 1, 1, true);

    const makeRRUniform = (halfW, halfL, r, count) => {
      const cr = Math.min(r, halfW * 0.94, halfL * 0.94);
      const sw = Math.max(0.01, halfW - cr);
      const sl = Math.max(0.01, halfL - cr);
      const segs = [
        { type: "line", len: 2 * sw,        x0: -sw,   z0: -halfL, x1:  sw,   z1: -halfL },
        { type: "arc",  len: 0.5*Math.PI*cr, cx:  sw,  cz: -sl,    a0: -Math.PI/2 },
        { type: "line", len: 2 * sl,        x0:  halfW, z0: -sl,   x1:  halfW, z1:  sl },
        { type: "arc",  len: 0.5*Math.PI*cr, cx:  sw,  cz:  sl,    a0:  0 },
        { type: "line", len: 2 * sw,        x0:  sw,   z0:  halfL, x1: -sw,   z1:  halfL },
        { type: "arc",  len: 0.5*Math.PI*cr, cx: -sw,  cz:  sl,    a0:  Math.PI/2 },
        { type: "line", len: 2 * sl,        x0: -halfW, z0:  sl,   x1: -halfW, z1: -sl },
        { type: "arc",  len: 0.5*Math.PI*cr, cx: -sw,  cz: -sl,    a0:  Math.PI },
      ];
      const total = segs.reduce((acc, s) => acc + s.len, 0);
      const pts = [];
      for (let i = 0; i < count; i++) {
        let d = (i / count) * total;
        for (const s of segs) {
          if (d <= s.len + 1e-6) {
            const t = Math.min(1, Math.max(0, d / Math.max(1e-6, s.len)));
            if (s.type === "line") {
              const x = s.x0 + (s.x1 - s.x0) * t;
              const z = s.z0 + (s.z1 - s.z0) * t;
              const dx = s.x1 - s.x0, dz = s.z1 - s.z0;
              const l = Math.hypot(dx, dz) || 1;
              pts.push({ x, z, nx: dz / l, nz: -dx / l, u: i / count });
            } else {
              const a = s.a0 + t * (Math.PI / 2);
              const nx = Math.cos(a), nz = Math.sin(a);
              pts.push({ x: s.cx + nx * cr, z: s.cz + nz * cr, nx, nz, u: i / count });
            }
            break;
          }
          d -= s.len;
        }
      }
      return pts;
    };

    const buildRRLoft = (rings, uRepeat = 1, outward = true, segCount = 128) => {
      const loops = rings.map((rg) => makeRRUniform(rg.hw, rg.hl, rg.r, segCount));
      const N = segCount;
      const R = rings.length;
      const pos = [], uvs = [], idx = [];
      for (let r = 0; r < R; r++) {
        const y = rings[r].y;
        const vCoord = rings[r].v != null ? rings[r].v : r / Math.max(1, R - 1);
        for (let i = 0; i <= N; i++) {
          const p = loops[r][i % N];
          pos.push(p.x, y, p.z);
          uvs.push((i / N) * uRepeat, vCoord);
        }
      }
      const stride = N + 1;
      for (let r = 0; r < R - 1; r++) {
        for (let i = 0; i < N; i++) {
          const a = r * stride + i, b = a + 1, c = (r + 1) * stride + i, d = c + 1;
          if (outward) idx.push(a, c, b, b, c, d);
          else         idx.push(a, b, c, b, d, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    };

    // ★ 초경량 36-삼각형 매끈 곡면 스타디움 버킷 시트 (기존 ExtrudeGeometry 480삼각형 대비 GPU 부하 92% 절감!) ★
    const buildMoldedStadiumSeatGeo = () => {
      // 닫힌 8점 인체공학 단면(y, z)을 좌우 x = ±0.255m로 직접 압출 + 좌우 측면 캡 (총 36삼각형, 매끈한 법선 & 정규화 UV!)
      const prof = [
        [0.35,  0.25], // 0: 앞쪽 상단 립
        [0.39,  0.14], // 1: 좌판 중앙
        [0.41, -0.09], // 2: 허리 안쪽
        [0.64, -0.17], // 3: 등받이 중부
        [0.84, -0.24], // 4: 등받이 상단 앞
        [0.82, -0.30], // 5: 등받이 상단 뒤
        [0.32, -0.18], // 6: 등받이 하단 뒤
        [0.30,  0.21], // 7: 앞쪽 하단 립
      ];
      const hw = 0.255, M = prof.length;
      const pos = [], uvs = [], idx = [];
      // 1) 상·전·후·하 띠 (M개 쿼드 = 16삼각형)
      for (let k = 0; k < M; k++) {
        const [y, z] = prof[k];
        const vCoord = k / M;
        pos.push(-hw, y, z,  hw, y, z);
        uvs.push(0, vCoord,  1, vCoord);
      }
      for (let k = 0; k < M; k++) {
        const kn = (k + 1) % M;
        const a = k * 2, b = a + 1, c = kn * 2, d = c + 1;
        idx.push(a, b, c,  b, d, c);
      }
      // 2) 좌·우 측면 캡 (각 6삼각형 = 12삼각형)
      const capStartL = pos.length / 3;
      for (let k = 0; k < M; k++) { pos.push(-hw, prof[k][0], prof[k][1]); uvs.push(0.1, k / M); }
      for (let k = 1; k < M - 1; k++) idx.push(capStartL, capStartL + k + 1, capStartL + k);
      const capStartR = pos.length / 3;
      for (let k = 0; k < M; k++) { pos.push( hw, prof[k][0], prof[k][1]); uvs.push(0.9, k / M); }
      for (let k = 1; k < M - 1; k++) idx.push(capStartR, capStartR + k, capStartR + k + 1);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    };

    const dum = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    // ════════════════════════════════════════════════════════════════════════
    // PART A: 내부 야간 매치 알리안츠 아레나 (중심 x = 0, z = -22, y = 0)
    // ════════════════════════════════════════════════════════════════════════
    const CZ = -22.0;

    // 1. 딥 나이트 야간 경기장 밤하늘 스카이돔
    const intSkyMat = new THREE.MeshBasicMaterial({ map: intSkyMap, side: THREE.BackSide, fog: false, depthWrite: false });
    const intSky = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 18), intSkyMat);
    intSky.position.set(0, 12, CZ);
    gInt.add(intSky);

    // 2. 2048px 포토리얼리스틱 투광등 잔디 피치 (mowing-sheen roughness + 자연스러운 색감!)
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x1a2c12, roughness: 0.94, metalness: 0.0,
      normalMap: pitchNrm, normalScale: new THREE.Vector2(0.42, 0.42),
    });
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(78, 104), apronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, -0.02, CZ);
    gInt.add(apron);

    const pitchMat = new THREE.MeshStandardMaterial({
      map: pitchMap,
      normalMap: pitchNrm,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: pitchRough,
      roughness: 1.0,
      emissiveMap: pitchMap,
      emissive: new THREE.Color(0x3a5422),
      emissiveIntensity: 0.22,
      metalness: 0.02,
      envMapIntensity: 0.52,
    });
    const pitchMesh = new THREE.Mesh(new THREE.PlaneGeometry(58, 84), pitchMat);
    pitchMesh.rotation.x = -Math.PI / 2;
    pitchMesh.position.set(0, 0.0, CZ);
    gInt.add(pitchMesh);

    // 피치 서측 벤치/덕아웃 캐노피 2기 (실사 경기장 디테일!)
    const dugoutGlassMat = new THREE.MeshStandardMaterial({ color: 0x1a222c, transparent: true, opacity: 0.55, roughness: 0.15, metalness: 0.65 });
    const dugoutFrameMat = new THREE.MeshStandardMaterial({ color: 0x16181e, roughness: 0.42, metalness: 0.78 });
    for (const dz of [CZ - 11.5, CZ + 11.5]) {
      const dg = new THREE.Group();
      dg.position.set(-30.2, 0, dz);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.10, 9.2), dugoutGlassMat); roof.position.set(0, 2.05, 0);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.05, 9.2), dugoutGlassMat); back.position.set(-0.85, 1.02, 0);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 8.6), new THREE.MeshStandardMaterial({ color: 0x8e1218, roughness: 0.5 }));
      bench.position.set(-0.4, 0.42, 0);
      for (const pz of [-4.5, 0, 4.5]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.08, 0.08), dugoutFrameMat);
        post.position.set(-0.82, 1.04, pz);
        dg.add(post);
      }
      dg.add(roof, back, bench);
      gInt.add(dg);
    }

    // 3. 3D 축구 골대 2기 + 그물망 + 코너 플래그
    const postMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f4, roughness: 0.28, metalness: 0.28 });
    const netMat  = new THREE.MeshStandardMaterial({ color: 0xd8e0e8, transparent: true, opacity: 0.24, roughness: 0.72, side: THREE.DoubleSide });
    const netWireMat = new THREE.MeshBasicMaterial({ color: 0xd4dce6, transparent: true, opacity: 0.30, wireframe: true });
    const buildGoal = (gz, dirSign) => {
      const gw = 7.32, gh = 2.44, gd = 2.35;
      const gg = new THREE.Group();
      gg.position.set(0, 0, gz);
      const pGeo = new THREE.CylinderGeometry(0.065, 0.065, gh, 10);
      const lp = new THREE.Mesh(pGeo, postMat); lp.position.set(-gw / 2, gh / 2, 0);
      const rp = new THREE.Mesh(pGeo, postMat); rp.position.set( gw / 2, gh / 2, 0);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, gw + 0.12, 10), postMat);
      bar.rotation.z = Math.PI / 2; bar.position.set(0, gh, 0);
      const backBar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, gw, 8), postMat);
      backBar.rotation.z = Math.PI / 2; backBar.position.set(0, 0.05, dirSign * gd);
      const topBackBar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, gw, 8), postMat);
      topBackBar.rotation.z = Math.PI / 2; topBackBar.position.set(0, gh * 0.88, dirSign * gd * 0.78);
      for (const sx of [-gw / 2, gw / 2]) {
        const sTop = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, gd * 0.82, 8), postMat);
        sTop.rotation.x = Math.PI / 2; sTop.position.set(sx, gh * 0.94, dirSign * gd * 0.39);
        const sBack = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, gh * 0.96, 8), postMat);
        sBack.position.set(sx, gh * 0.45, dirSign * gd * 0.90);
        sBack.rotation.x = dirSign * -0.22;
        gg.add(sTop, sBack);
      }
      const backNetGeo = new THREE.PlaneGeometry(gw, gh, 22, 8);
      const backNet = new THREE.Mesh(backNetGeo, netMat); backNet.position.set(0, gh * 0.48, dirSign * gd * 0.92);
      const backNetW = new THREE.Mesh(backNetGeo, netWireMat); backNetW.position.copy(backNet.position);
      const topNet = new THREE.Mesh(new THREE.PlaneGeometry(gw, gd * 0.92, 22, 6), netWireMat);
      topNet.rotation.x = Math.PI / 2; topNet.position.set(0, gh * 0.96, dirSign * gd * 0.46);
      const sideNetGeo = new THREE.PlaneGeometry(gd * 0.92, gh, 7, 8);
      for (const sx of [-gw / 2, gw / 2]) {
        const sn = new THREE.Mesh(sideNetGeo, netWireMat);
        sn.rotation.y = Math.PI / 2; sn.position.set(sx, gh * 0.48, dirSign * gd * 0.46);
        gg.add(sn);
      }
      gg.add(lp, rp, bar, backBar, topBackBar, backNet, backNetW, topNet);
      gInt.add(gg);
    };
    buildGoal(CZ - 38.8, -1);
    buildGoal(CZ + 38.8,  1);

    const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xf0f2f4, roughness: 0.4 });
    const flagClothMat = new THREE.MeshStandardMaterial({ color: 0xc81e24, roughness: 0.65, side: THREE.DoubleSide });
    for (const [fx, fz] of [[-26.8, CZ - 38.8], [26.8, CZ - 38.8], [-26.8, CZ + 38.8], [26.8, CZ + 38.8]]) {
      const fp = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.55, 6), flagPoleMat); fp.position.set(fx, 0.77, fz);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.30), flagClothMat); fl.position.set(fx + 0.21, 1.38, fz);
      gInt.add(fp, fl);
    }

    // 4. 피치 외곽 360° 실사 LED 보드
    const ledPitchMat = new THREE.MeshStandardMaterial({
      map: ledMap, emissiveMap: ledMap, emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.50, roughness: 0.44, metalness: 0.18, side: THREE.DoubleSide,
    });
    const pitchBoard = new THREE.Mesh(buildRRLoft([
      { hw: 31.8, hl: 43.8, r: 6.5, y: 0.04, v: 0 },
      { hw: 31.8, hl: 43.8, r: 6.5, y: 1.12, v: 1 },
    ], 1.0, false), ledPitchMat);
    pitchBoard.position.set(0, 0, CZ);
    gInt.add(pitchBoard);

    // 5. ★ 1:1 실측 노출 콘크리트 PBR 계단 보울 + 고밀도 ~11,500석 PBR 바이에른 레드 버킷 시트! ★
    const concMat = new THREE.MeshStandardMaterial({
      map: concMap,
      normalMap: concNrm,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: concRough,
      roughness: 1.0,
      color: 0x8a8d94,
      metalness: 0.04,
      envMapIntensity: 0.34,
      side: THREE.DoubleSide,
    });
    const darkConcMat = new THREE.MeshStandardMaterial({
      map: concMap, normalMap: concNrm, normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: concRough, roughness: 1.0, color: 0x3b3e45, metalness: 0.06, side: THREE.DoubleSide,
    });
    const vipGlassMat = new THREE.MeshStandardMaterial({
      color: 0x0b0f15, emissive: new THREE.Color(0x3c2b22), emissiveIntensity: 0.36,
      roughness: 0.14, metalness: 0.80, envMapIntensity: 1.25, side: THREE.DoubleSide,
    });
    const tierRibbonMat = new THREE.MeshStandardMaterial({
      map: tierRibMap, emissiveMap: tierRibMap, emissive: new THREE.Color(0xffb4b4),
      emissiveIntensity: 0.46, roughness: 0.42, metalness: 0.22, side: THREE.DoubleSide,
    });

    const lowerWall = new THREE.Mesh(buildRRLoft([
      { hw: 32.8, hl: 44.8, r: 9.5, y: 0.0,  v: 0 },
      { hw: 32.8, hl: 44.8, r: 9.5, y: 1.35, v: 0.6 },
    ], 42.0, false), darkConcMat);
    lowerWall.position.set(0, 0, CZ);
    gInt.add(lowerWall);

    // ★ 실제 2018~현대 알리안츠 아레나 공식 44단 고정밀 3D 좌석 & 88×88 FC BAYERN MÜNCHEN 엠블럼 모자이크 ★
    const decodeRle = (str, total) => {
      const out = new Uint8Array(total);
      let idx = 0;
      const parts = str.split(",");
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        const v = p.charCodeAt(0) - 48;
        const n = parseInt(p.slice(1), 10) || 1;
        for (let k = 0; k < n && idx < total; k++) out[idx++] = v;
      }
      return out;
    };
    const CREST_SZ = 88;
    const CREST_GRID  = decodeRle("0213,115,068,124,061,130,056,110,214,110,052,18,222,18,048,17,228,17,044,17,215,12,216,16,041,16,28,13,26,12,26,11,211,15,038,16,28,12,22,12,24,12,21,11,25,11,22,12,28,16,035,15,211,11,22,11,25,11,22,11,25,11,21,12,211,15,033,15,212,15,24,14,26,12,26,12,25,15,031,15,213,12,23,11,22,12,22,12,25,11,26,12,21,11,26,14,029,14,215,12,22,12,22,11,24,11,24,12,26,11,23,11,26,14,027,14,217,14,213,11,26,13,210,14,025,14,241,12,22,11,210,14,023,14,242,12,28,11,25,14,021,14,24,13,219,18,210,12,26,13,25,14,020,14,24,11,217,116,28,11,24,12,22,11,25,13,019,14,24,12,24,11,29,17,38,17,29,13,23,11,24,14,017,14,26,11,24,11,27,15,313,18,26,12,22,11,21,12,25,14,016,13,27,12,23,11,26,14,38,12,34,110,29,12,28,13,015,14,28,15,24,16,37,15,32,16,32,14,27,11,29,14,014,13,24,11,26,11,25,13,311,16,33,14,34,13,25,12,25,11,24,14,012,14,23,11,212,13,312,16,35,12,35,13,29,13,25,13,012,13,23,11,23,11,28,13,36,12,35,16,313,13,26,15,25,14,010,14,23,12,21,11,28,13,37,14,33,16,37,11,36,13,24,12,22,11,27,13,010,13,25,13,27,13,38,16,33,14,37,13,34,14,27,11,22,11,24,13,09,14,26,13,26,12,39,16,35,11,38,15,32,14,26,14,26,13,08,13,29,12,24,12,33,12,34,16,315,16,34,12,24,13,28,13,08,13,214,13,33,14,32,16,38,11,36,16,34,13,24,11,29,13,07,14,214,12,33,16,33,14,38,13,33,16,36,12,215,13,06,13,214,13,33,16,35,12,37,16,32,15,37,12,214,13,06,13,214,12,34,16,314,16,34,13,37,12,214,13,06,13,214,14,32,16,37,11,36,16,314,12,214,13,06,13,213,16,33,14,37,13,34,16,314,13,214,13,04,13,214,16,35,11,38,16,32,15,37,12,35,13,214,13,04,13,214,15,315,16,34,12,38,15,32,13,214,13,04,13,214,15,38,11,36,16,314,16,32,13,213,13,04,13,213,16,38,13,33,16,315,16,33,12,213,13,04,13,213,12,33,11,37,16,32,15,38,12,34,16,34,12,213,13,04,13,213,12,311,16,34,13,38,14,32,16,34,12,213,13,04,13,213,12,34,11,36,16,314,16,33,14,34,12,213,13,04,13,213,12,34,14,33,16,314,16,36,11,34,12,213,13,04,13,213,12,34,16,32,15,37,12,35,16,311,12,213,13,04,13,213,12,34,16,34,12,38,15,32,16,37,11,33,12,213,13,04,13,213,12,34,16,314,16,33,14,37,16,213,13,04,13,214,12,32,16,315,16,35,11,38,16,213,13,04,13,214,13,32,15,38,12,34,16,315,15,214,13,04,13,214,13,35,12,38,14,32,16,38,11,36,15,214,13,04,14,213,13,314,16,33,14,38,13,33,16,214,13,05,13,214,12,314,16,36,11,37,16,32,15,213,13,06,13,214,12,37,12,35,16,314,16,34,12,214,13,06,13,214,13,36,15,32,16,37,11,36,16,34,12,214,13,06,14,214,12,36,16,33,14,37,14,33,16,33,12,215,13,07,13,214,13,35,16,35,11,38,16,32,15,33,12,214,13,08,13,215,12,35,15,315,16,34,13,32,12,215,13,08,14,215,13,33,15,38,11,36,16,38,13,215,13,09,13,215,14,33,14,38,13,33,16,38,13,215,13,010,13,216,13,36,11,37,16,32,15,37,13,216,13,011,13,29,12,25,13,313,16,35,12,36,13,25,11,210,14,011,13,28,13,26,13,35,11,36,16,312,13,26,12,29,13,013,13,26,13,28,13,34,14,33,16,311,13,29,11,27,14,013,14,24,11,22,11,29,14,32,16,32,15,37,16,26,11,24,12,25,13,015,13,23,11,22,11,22,13,27,110,34,13,37,15,26,18,24,14,015,14,24,17,28,19,312,15,29,12,28,14,017,14,23,12,22,11,212,17,39,16,213,11,27,13,019,13,25,12,216,117,28,11,27,11,25,14,019,14,24,11,25,12,213,110,210,12,213,14,021,14,29,11,234,11,23,11,29,14,023,14,27,11,24,11,230,14,29,14,025,14,25,12,23,12,24,11,220,11,25,12,29,14,027,14,24,11,24,11,24,12,23,11,25,12,25,11,23,12,24,12,22,12,24,14,029,14,23,12,22,11,25,13,22,11,24,12,21,12,23,11,23,12,25,13,25,14,031,15,22,14,25,11,21,11,21,12,23,11,24,11,24,15,212,14,033,15,29,12,21,11,21,11,24,11,29,11,23,12,29,15,035,16,27,11,23,12,24,11,29,11,24,11,28,15,038,15,210,12,24,11,24,11,24,12,210,16,040,16,215,11,22,12,214,16,044,16,214,12,214,17,046,18,224,18,050,110,216,110,055,130,061,124,068,116,0212", CREST_SZ * CREST_SZ);
    const MASK_BAYERN = { g: decodeRle("0202,17,06,12,03,13,03,13,01,18,02,17,03,12,04,12,036,18,04,14,03,12,03,12,02,18,02,18,01,13,04,12,036,13,03,12,04,14,03,13,01,13,02,13,07,12,03,13,01,14,03,12,036,13,03,12,04,15,03,12,01,12,03,13,07,12,04,12,01,15,02,12,036,18,03,13,01,12,03,15,03,17,03,12,03,13,01,15,02,12,036,18,03,12,02,12,04,13,04,17,03,17,02,13,01,12,01,12,036,13,03,12,03,12,02,13,03,13,04,13,07,17,02,13,01,15,036,13,03,13,01,18,03,13,04,13,07,12,03,13,01,13,02,14,036,13,03,12,02,18,03,13,04,13,07,12,03,13,01,13,02,14,036,18,02,12,04,13,02,13,04,18,02,12,03,13,01,13,03,13,037,15,04,11,06,11,04,11,06,17,02,11,05,11,03,11,05,11,0203", 92 * 15), w: 92, h: 15 };
    const MASK_MIA    = { g: decodeRle("0203,12,04,12,02,11,05,12,09,13,06,11,05,11,05,11,05,12,04,12,02,11,05,11,025,13,03,13,01,12,03,13,07,16,04,13,04,12,03,12,05,13,02,13,02,12,03,13,024,13,02,14,01,12,03,14,06,12,03,12,03,13,04,13,02,12,05,13,02,13,02,12,03,13,024,14,01,14,01,12,03,14,06,12,07,15,03,14,01,12,05,13,02,13,02,12,02,15,023,14,01,14,01,12,02,12,01,12,07,15,03,12,01,12,03,14,01,12,05,13,02,13,02,12,02,12,01,12,023,14,01,14,01,12,02,12,02,12,08,14,02,12,01,12,03,12,01,14,05,18,02,12,02,12,01,12,023,12,01,13,01,12,01,12,02,16,010,12,01,17,02,12,01,14,05,18,02,12,01,17,022,12,01,13,01,12,01,12,01,17,05,12,03,12,01,17,02,12,02,13,05,12,01,12,01,12,02,12,01,17,022,12,01,12,02,12,01,12,01,12,04,12,05,15,02,12,03,12,02,12,03,12,05,12,01,12,01,12,02,12,01,12,03,12,050,11,0248",    96 * 14), w: 96, h: 14 };
    const MASK_FCB    = { g: decodeRle("0194,17,02,15,07,16,05,13,03,12,03,12,02,16,02,17,03,12,03,12,020,17,01,17,06,17,04,13,03,12,03,12,01,17,02,18,02,12,03,12,020,12,06,12,03,13,05,12,03,12,04,13,03,13,01,12,02,13,06,12,04,12,02,13,02,12,020,12,05,13,011,12,03,12,03,15,03,12,01,12,02,13,06,12,04,12,02,14,01,12,020,16,01,12,012,16,04,12,01,12,03,14,03,17,02,17,03,14,01,12,020,16,01,12,012,17,02,13,01,13,03,13,03,17,02,17,03,12,01,14,020,12,05,13,04,11,06,12,03,12,02,17,03,13,03,13,06,12,03,13,02,12,01,14,020,12,06,12,03,13,05,12,03,12,02,17,03,13,03,13,06,12,04,12,02,12,02,13,020,12,06,17,06,17,01,13,03,13,02,13,03,18,01,12,04,12,02,12,03,12,020,12,07,15,07,16,02,12,05,12,03,11,05,17,01,12,04,12,02,11,04,12,0194",    92 * 14), w: 92, h: 14 };

    const sampleWord = (mk, u01, v01) => {
      if (u01 < 0 || u01 >= 1 || v01 < 0 || v01 >= 1) return false;
      const cx = Math.min(mk.w - 1, Math.max(0, Math.floor(u01 * mk.w)));
      const cy = Math.min(mk.h - 1, Math.max(0, Math.floor((1.0 - v01) * mk.h)));
      return mk.g[cy * mk.w + cx] === 1;
    };

    const classifyAllianzSeat = (tierIdx, r, totalRows, px, pz, yTop) => {
      // 1) 북측 골대 뒤 중앙(pz < -35, |px| < 21.5): 88×88 공식 FC BAYERN MÜNCHEN 원형 엠블럼!
      if (pz < -35.0 && Math.abs(px) < 21.5) {
        const uC = (px + 18.8) / 37.6;          // -18.8..+18.8m -> 0..1
        const vC = (32.2 - yTop) / 29.0;        // y=32.2(상단)..y=3.2(하단) -> 0..1
        if (uC >= 0 && uC < 1 && vC >= 0 && vC < 1) {
          const gx = Math.min(CREST_SZ - 1, Math.floor(uC * CREST_SZ));
          const gy = Math.min(CREST_SZ - 1, Math.floor(vC * CREST_SZ));
          const code = CREST_GRID[gy * CREST_SZ + gx];
          if (code === 1) return "white";
          if (code === 2) return "red";
          if (code === 3) return "blue";
        }
      }

      // 2) 동측 스탠드(오른쪽, px > 28) & 서측 스탠드(왼쪽, px < -28)
      const isEast = px > 28.0 && Math.abs(pz) < 34.0;
      const isWest = px < -28.0 && Math.abs(pz) < 34.0;

      if (tierIdx === 2) {
        // 2층: 바이에른 크림슨 베이스 + 동측 스탠드 초대형 굵은 화이트 "BAYERN" 레터링 (사진 49 고증!)
        if (isEast && r >= 2 && r <= 12) {
          const uT = (pz + 30.0) / 60.0;
          const vT = (r - 2 + 0.5) / 11.0;
          if (sampleWord(MASK_BAYERN, uT, vT)) return "white";
        }
        return "red";
      }

      if (tierIdx === 1) {
        // 1층: 건축 실버-그레이 베이스 + 동측 "MIA SAN MIA" · 서측 "FC BAYERN" 레드 레터링
        if (isEast && r >= 3 && r <= 13) {
          const uT = (pz + 29.0) / 58.0;
          const vT = (r - 3 + 0.5) / 11.0;
          if (sampleWord(MASK_MIA, uT, vT)) return "red";
        }
        if (isWest && r >= 3 && r <= 13) {
          const uT = (29.0 - pz) / 58.0;
          const vT = (r - 3 + 0.5) / 11.0;
          if (sampleWord(MASK_FCB, uT, vT)) return "red";
        }
        return "gray1";
      }

      // 3층: 차분한 실버-그레이
      return "gray3";
    };

    const seatTransforms = [];
    const buildSteppedTier = (cfg) => {
      const rings = [];
      for (let r = 0; r < cfg.rows; r++) {
        const hw = cfg.hw0 + r * cfg.dr;
        const hl = cfg.hl0 + r * cfg.dr;
        const cr = cfg.r0  + r * cfg.dr;
        const yBot = cfg.y0 + r * cfg.dy;
        const yTop = yBot + cfg.dy;
        rings.push({ hw, hl, r: cr, y: yBot, v: r * 1.0 });
        rings.push({ hw, hl, r: cr, y: yTop, v: r * 1.0 + 0.42 });
        rings.push({ hw: hw + cfg.dr, hl: hl + cfg.dr, r: cr + cfg.dr, y: yTop, v: (r + 1) * 1.0 });

        const approxPerim = 2 * ((hw - cr) * 2 + (hl - cr) * 2) + 2 * Math.PI * cr;
        const seatCount = Math.max(150, Math.round(approxPerim / cfg.seatStep));
        const pts = makeRRUniform(hw + cfg.dr * 0.56, hl + cfg.dr * 0.56, cr + cfg.dr * 0.56, seatCount);
        for (let si = 0; si < pts.length; si++) {
          const p = pts[si];
          // 북측 엠블럼 중앙(|x|<19, z<-35)과 동/서 레터링 중앙에는 통로를 건너뛰어 마크·글자가 갈라지지 않게 보호!
          const inCrestCore = (p.z < -35.0 && Math.abs(p.x) < 19.5);
          const inSideText  = (Math.abs(p.x) > 28.0 && Math.abs(p.z) < 28.0);
          const mod = si % cfg.aisleEvery;
          if (!inCrestCore && !(inSideText && cfg.tierIdx <= 2) && (mod === 0 || mod === 1)) continue;
          if (cfg.skipSouthCenter && p.z > 0 && Math.abs(p.x) < 3.8) continue;
          const yaw = Math.atan2(-p.nx, -p.nz);
          const hash = ((r * 73 + si * 137) % 19) / 19.0;
          const tone = classifyAllianzSeat(cfg.tierIdx, r, cfg.rows, p.x, p.z, yTop);
          seatTransforms.push({ x: p.x, y: yTop, z: CZ + p.z, yaw, shade: 0.90 + hash * 0.14, tone });
        }
      }
      const mesh = new THREE.Mesh(buildRRLoft(rings, cfg.uRep, false, 112), concMat);
      mesh.position.set(0, 0, CZ);
      gInt.add(mesh);
    };

    // 44단 고정밀 3단 보울 (모바일 GPU 프레임 확보를 위한 자동 밀도 스케일링!)
    const mobS = this.isMobile ? 1.75 : 1.0;
    buildSteppedTier({ tierIdx: 1, rows: 16, hw0: 32.8, hl0: 44.8, r0: 9.5,  y0: 1.35, dr: 0.84, dy: 0.555, seatStep: 0.66 * mobS, aisleEvery: 32, skipSouthCenter: true,  uRep: 48 });

    const vipBand1 = new THREE.Mesh(buildRRLoft([
      { hw: 46.4, hl: 58.4, r: 22.9, y: 10.2, v: 0 },
      { hw: 46.4, hl: 58.4, r: 22.9, y: 12.6, v: 1 },
    ], 1.0, false), vipGlassMat);
    vipBand1.position.set(0, 0, CZ);
    const ribbon1 = new THREE.Mesh(buildRRLoft([
      { hw: 45.9, hl: 57.9, r: 22.6, y: 12.4, v: 0 },
      { hw: 45.9, hl: 57.9, r: 22.6, y: 13.3, v: 1 },
    ], 1.5, false), tierRibbonMat);
    ribbon1.position.set(0, 0, CZ);
    gInt.add(vipBand1, ribbon1);

    buildSteppedTier({ tierIdx: 2, rows: 15, hw0: 46.2, hl0: 58.2, r0: 22.9, y0: 13.3, dr: 0.85, dy: 0.63,  seatStep: 0.74 * mobS, aisleEvery: 34, skipSouthCenter: false, uRep: 60 });

    const ribbon2 = new THREE.Mesh(buildRRLoft([
      { hw: 58.8, hl: 70.8, r: 35.4, y: 22.7, v: 0 },
      { hw: 58.8, hl: 70.8, r: 35.4, y: 23.5, v: 1 },
    ], 1.8, false), tierRibbonMat);
    ribbon2.position.set(0, 0, CZ);
    gInt.add(ribbon2);

    buildSteppedTier({ tierIdx: 3, rows: 13, hw0: 59.2, hl0: 71.2, r0: 35.6, y0: 23.5, dr: 0.95, dy: 0.78,  seatStep: 0.90 * mobS, aisleEvery: 34, skipSouthCenter: false, uRep: 72 });

    const upperBackWall = new THREE.Mesh(buildRRLoft([
      { hw: 71.8, hl: 83.8, r: 47.6, y: 33.6, v: 0 },
      { hw: 72.8, hl: 84.8, r: 48.2, y: 37.5, v: 2 },
    ], 72.0, false), darkConcMat);
    upperBackWall.position.set(0, 0, CZ);
    gInt.add(upperBackWall);

    // ★ 자연스러운 실사 톤 PBR 폴리프로필렌 좌석 (장난감 원색 제거 · 17,000석 단 3 Draw Calls!) ★
    const bucketGeo = buildMoldedStadiumSeatGeo();
    const legGeo    = new THREE.BoxGeometry(0.16, 0.34, 0.26);
    const bucketMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: seatMap,
      normalMap: seatNrm,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: seatRough,
      roughness: 0.84,
      metalness: 0.03,
      envMapIntensity: 0.36,
    });
    const legMat = new THREE.MeshStandardMaterial({
      color: 0x1a1d24, roughness: 0.56, metalness: 0.72,
    });
    const totalBowlSeats = seatTransforms.length;
    const bowlBucketInst = new THREE.InstancedMesh(bucketGeo, bucketMat, totalBowlSeats);
    const bowlLegInst    = new THREE.InstancedMesh(legGeo,    legMat,    totalBowlSeats);
    for (let i = 0; i < totalBowlSeats; i++) {
      const st = seatTransforms[i];
      dum.position.set(st.x, st.y, st.z);
      dum.rotation.set(0, st.yaw, 0);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      bowlBucketInst.setMatrixAt(i, dum.matrix);
      if (st.tone === "white")      tmpCol.setRGB(0.64 * st.shade, 0.63 * st.shade, 0.62 * st.shade);
      else if (st.tone === "blue")  tmpCol.setRGB(0.044 * st.shade, 0.145 * st.shade, 0.35 * st.shade);
      else if (st.tone === "gray1") tmpCol.setRGB(0.265 * st.shade, 0.270 * st.shade, 0.280 * st.shade);
      else if (st.tone === "gray3") tmpCol.setRGB(0.185 * st.shade, 0.190 * st.shade, 0.200 * st.shade);
      else                          tmpCol.setRGB(0.41 * st.shade, 0.068 * st.shade, 0.052 * st.shade);
      bowlBucketInst.setColorAt(i, tmpCol);

      dum.position.set(st.x, st.y + 0.17, st.z);
      dum.updateMatrix();
      bowlLegInst.setMatrixAt(i, dum.matrix);
    }
    bowlBucketInst.instanceMatrix.needsUpdate = true;
    if (bowlBucketInst.instanceColor) bowlBucketInst.instanceColor.needsUpdate = true;
    bowlLegInst.instanceMatrix.needsUpdate = true;
    gInt.add(bowlBucketInst, bowlLegInst);

    // 1층 상단 보미토리 출입구: 북측 엠블럼(|x|<24, z<-35)과 동/서 레터링 중앙을 피해 코너·외곽에만 깔끔히 배치!
    const vomPts = makeRRUniform(44.2, 56.2, 21.4, 16).filter((p) => {
      if (p.z < -34.0 && Math.abs(p.x) < 24.0) return false;
      if (Math.abs(p.x) > 30.0 && Math.abs(p.z) < 24.0) return false;
      return true;
    });
    const vomWallInst = new THREE.InstancedMesh(new THREE.BoxGeometry(4.2, 2.25, 3.0), concMat, vomPts.length);
    const vomHoleInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.3, 1.95, 0.35), darkConcMat, vomPts.length);
    vomPts.forEach((p, i) => {
      const yaw = Math.atan2(-p.nx, -p.nz);
      dum.position.set(p.x, 9.65, CZ + p.z); dum.rotation.set(0, yaw, 0); dum.scale.set(1, 1, 1); dum.updateMatrix();
      vomWallInst.setMatrixAt(i, dum.matrix);
      dum.position.set(p.x - p.nx * 1.48, 9.55, CZ + p.z - p.nz * 1.48); dum.updateMatrix();
      vomHoleInst.setMatrixAt(i, dum.matrix);
    });
    vomWallInst.instanceMatrix.needsUpdate = true;
    vomHoleInst.instanceMatrix.needsUpdate = true;
    gInt.add(vomWallInst, vomHoleInst);

    // 6. 남측 하단 스탠드 보미토리 콘크리트 터널 & 중앙 계단 + 철제 펜스
    const tFloor   = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.6, 10.5), concMat);     tFloor.position.set(0, 9.95, 41.0);
    const tWallL   = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5.2, 10.2), concMat);     tWallL.position.set(-4.1, 12.5, 40.8);
    const tWallR   = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5.2, 10.2), concMat);     tWallR.position.set( 4.1, 12.5, 40.8);
    const tCeil    = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.7, 8.2),  darkConcMat); tCeil.position.set(0, 15.1, 42.2);
    const tBack    = new THREE.Mesh(new THREE.BoxGeometry(9.6, 5.4, 0.8),  darkConcMat); tBack.position.set(0, 12.5, 46.0);
    const tParapet = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.05, 0.42), concMat);    tParapet.position.set(0, 10.75, 35.85);
    const wingL    = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.5, 4.6), concMat);     wingL.position.set(-3.45, 11.0, 36.8);
    const wingR    = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.5, 4.6), concMat);     wingR.position.set( 3.45, 11.0, 36.8);
    gInt.add(tFloor, tWallL, tWallR, tCeil, tBack, tParapet, wingL, wingR);

    const stairSteps = 24;
    const stairInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.38, 0.68), concMat, stairSteps);
    for (let s = 0; s < stairSteps; s++) {
      const t = s / (stairSteps - 1);
      dum.position.set(0, 1.35 + t * 8.85 - 0.16, 22.8 + t * 13.4);
      dum.rotation.set(0, 0, 0); dum.scale.set(1, 1, 1); dum.updateMatrix();
      stairInst.setMatrixAt(s, dum.matrix);
    }
    stairInst.instanceMatrix.needsUpdate = true;
    gInt.add(stairInst);

    const ironMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.38, metalness: 0.82 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x767c86, roughness: 0.34, metalness: 0.84 });
    const fenceTop = new THREE.Mesh(new THREE.BoxGeometry(32.0, 0.06, 0.06), ironMat); fenceTop.position.set(0, 3.25, 22.15);
    const fenceMid = new THREE.Mesh(new THREE.BoxGeometry(32.0, 0.05, 0.05), ironMat); fenceMid.position.set(0, 2.25, 22.15);
    gInt.add(fenceTop, fenceMid);
    const picketInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.032, 2.0, 0.032), ironMat, 64);
    for (let i = 0; i < 64; i++) {
      dum.position.set(-15.75 + i * 0.5, 2.25, 22.15);
      dum.rotation.set(0, 0, 0); dum.scale.set(1, 1, 1); dum.updateMatrix();
      picketInst.setMatrixAt(i, dum.matrix);
    }
    picketInst.instanceMatrix.needsUpdate = true;
    gInt.add(picketInst);
    for (const hx of [-1.85, 1.85]) {
      const hr = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 16.2, 8), railMat);
      hr.position.set(hx, 6.75, 29.4);
      hr.rotation.x = Math.PI / 2 - Math.atan2(8.85, 13.4);
      gInt.add(hr);
    }

    // 7. ★ 포토리얼리스틱 3D 스타디움 지붕 캐노피 (48본 3D 강철 방사 트러스 + 투광등 뱅크 & 볼류메트릭 글레어 + PA 스피커!) ★
    const roofMat = new THREE.MeshStandardMaterial({
      map: roofMap, emissiveMap: roofMap, emissive: new THREE.Color(0x98a2b0),
      emissiveIntensity: 0.24, color: 0x62666e, roughness: 0.62, metalness: 0.22, side: THREE.DoubleSide,
    });
    const roofMesh = new THREE.Mesh(buildRRLoft([
      { hw: 74.0, hl: 86.0, r: 48.0, y: 36.2, v: 1.0 },
      { hw: 55.0, hl: 67.0, r: 30.0, y: 38.4, v: 0.5 },
      { hw: 34.0, hl: 46.5, r: 14.5, y: 39.2, v: 0.0 },
    ], 1.0, false), roofMat);
    roofMesh.position.set(0, 0, CZ);
    gInt.add(roofMesh);

    const trussMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.42, metalness: 0.84 });

    // 48본 실제 3D 캔틸레버 방사형 강철 지붕 거더 + 하부 텐션 타이 (사진 28의 묵직한 천장 철골 구조!)
    const outerRoofPts = makeRRUniform(73.2, 85.2, 47.6, 48);
    const innerRoofPts = makeRRUniform(34.2, 46.7, 14.6, 48);
    const beamInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.62, 1.0), trussMat, 48);
    const upVec = new THREE.Vector3(0, 1, 0);
    const pA = new THREE.Vector3(), pB = new THREE.Vector3(), midP = new THREE.Vector3();
    for (let i = 0; i < 48; i++) {
      pA.set(outerRoofPts[i].x, 35.8, CZ + outerRoofPts[i].z);
      pB.set(innerRoofPts[i].x, 38.8, CZ + innerRoofPts[i].z);
      midP.addVectors(pA, pB).multiplyScalar(0.5);
      const len = pA.distanceTo(pB);
      dum.position.copy(midP);
      dum.scale.set(1, 1, len);
      dum.lookAt(pB);
      dum.updateMatrix();
      beamInst.setMatrixAt(i, dum.matrix);
    }
    beamInst.instanceMatrix.needsUpdate = true;
    gInt.add(beamInst);

    // 오큘러스 안쪽 3D 금속 페시아 + 은은하게 발광하는 크림슨 LED 캐노피 립 (단색 만화 띠 제거!)
    const oculusMetalLip = new THREE.Mesh(buildRRLoft([
      { hw: 34.6, hl: 47.1, r: 14.7, y: 38.2, v: 0 },
      { hw: 33.9, hl: 46.4, r: 14.5, y: 39.4, v: 1 },
    ], 1.0, false), trussMat);
    oculusMetalLip.position.set(0, 0, CZ);
    const oculusRimMat = new THREE.MeshStandardMaterial({
      color: 0xbec4cc, emissive: new THREE.Color(0xd8e2ee), emissiveIntensity: 0.32, roughness: 0.38, metalness: 0.35, side: THREE.DoubleSide,
    });
    const oculusRedGlow = new THREE.Mesh(buildRRLoft([
      { hw: 34.0, hl: 46.5, r: 14.5, y: 38.75, v: 0 },
      { hw: 33.4, hl: 45.9, r: 14.2, y: 39.25, v: 1 },
    ], 1.0, false), oculusRimMat);
    oculusRedGlow.position.set(0, 0, CZ);
    gInt.add(oculusMetalLip, oculusRedGlow);

    // 360° 연속 캣워크 링 + 32기 멀티-픽스처 투광등 뱅크 + 실제 야간 아나모픽 광학 글레어 스프라이트! (사진 28!)
    const floodPts = makeRRUniform(36.2, 48.7, 15.6, 32);
    const floodHouseInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 0.55, 0.95), trussMat, 32);
    const floodLensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const floodLensInst  = new THREE.InstancedMesh(new THREE.BoxGeometry(2.9, 0.24, 0.48), floodLensMat, 32);
    const paSpeakerInst  = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 1.85, 0.72), trussMat, 16);
    // 32기 투광등 글레어를 단일 InstancedMesh로 통합 (Draw Call 32회 -> 1회!)
    const glareMat = new THREE.MeshBasicMaterial({
      map: floodGlareMap,
      color: 0xf4f8ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const glareInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(11.5, 5.2), glareMat, 32);
    const glareSprites = [glareInst];
    floodPts.forEach((p, i) => {
      const yaw = Math.atan2(-p.nx, -p.nz);
      dum.position.set(p.x, 37.3, CZ + p.z);
      dum.rotation.set(0.32, yaw, 0);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      floodHouseInst.setMatrixAt(i, dum.matrix);
      dum.position.set(p.x - p.nx * 0.25, 37.05, CZ + p.z - p.nz * 0.25);
      dum.updateMatrix();
      floodLensInst.setMatrixAt(i, dum.matrix);

      dum.position.set(p.x - p.nx * 0.65, 36.85, CZ + p.z - p.nz * 0.65);
      dum.rotation.set(0.38, yaw, 0);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      glareInst.setMatrixAt(i, dum.matrix);

      if (i % 2 === 0) {
        dum.position.set(p.x + p.nx * 2.2, 35.8, CZ + p.z + p.nz * 2.2);
        dum.rotation.set(0.22, yaw, 0);
        dum.scale.set(1, 1, 1);
        dum.updateMatrix();
        paSpeakerInst.setMatrixAt(i / 2, dum.matrix);
      }
    });
    floodHouseInst.instanceMatrix.needsUpdate = true;
    floodLensInst.instanceMatrix.needsUpdate = true;
    glareInst.instanceMatrix.needsUpdate = true;
    paSpeakerInst.instanceMatrix.needsUpdate = true;
    gInt.add(floodHouseInst, floodLensInst, glareInst, paSpeakerInst);

    // ★ 실측 21.6m×9.2m 알리안츠 아레나 Unilumin LED 비디오월 2기 (실사 생중계 피드 + 분데스리가 스코어보드 + 광학 블룸 + 3D 강철 리깅) ★
    const jbMat = new THREE.MeshStandardMaterial({
      map: jumbotronMap,
      emissiveMap: jumbotronMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.94,
      color: 0x16181e,
      roughness: 0.34,
      metalness: 0.12,
      envMapIntensity: 0.25,
    });
    const jbGlowMat = new THREE.MeshBasicMaterial({
      map: jumbotronGlow,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const jbGlowMeshes = [];
    const buildJumbotron = (jz, faceSign) => {
      const isNorthCinema = (faceSign > 0);
      const jg = new THREE.Group();
      jg.position.set(0, isNorthCinema ? 29.8 : 30.4, jz);
      jg.rotation.x = faceSign * 0.15;
      const hw = isNorthCinema ? 23.0 : 22.1;
      const hh = isNorthCinema ? 13.1 : 9.65;
      const housing  = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, 1.15), trussMat);
      const bezelTop = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.3, 0.28, 1.38), ironMat); bezelTop.position.y =  hh * 0.5 + 0.02;
      const bezelBot = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.3, 0.28, 1.38), ironMat); bezelBot.position.y = -hh * 0.5 - 0.02;
      const bezelL   = new THREE.Mesh(new THREE.BoxGeometry(0.28, hh + 0.2, 1.38), ironMat); bezelL.position.x   = -hw * 0.5 - 0.02;
      const bezelR   = new THREE.Mesh(new THREE.BoxGeometry(0.28, hh + 0.2, 1.38), ironMat); bezelR.position.x   =  hw * 0.5 + 0.02;
      // 북측 전광판은 실제 영화/유튜브 재생 스크린(SCREEN_ALLIANZ)이 가림 없이 바로 뜨도록 정적 텍스처/블룸 생략!
      // 남측 전광판(관람객 뒤쪽)은 실제 분데스리가 생중계 LED 보드 유지
      if (!isNorthCinema) {
        const face = new THREE.Mesh(new THREE.PlaneGeometry(21.6, 9.2), jbMat);
        face.position.z = faceSign * 0.60;
        face.rotation.y = Math.PI;
        const bloomPl = new THREE.Mesh(new THREE.PlaneGeometry(27.2, 12.8), jbGlowMat);
        bloomPl.position.z = faceSign * 0.66;
        bloomPl.rotation.y = Math.PI;
        jbGlowMeshes.push(bloomPl);
        jg.add(face, bloomPl);
      }
      const rearCat = new THREE.Mesh(new THREE.BoxGeometry(hw - 0.8, 0.28, 0.95), trussMat);
      rearCat.position.set(0, -hh * 0.35, -faceSign * 1.05);
      const topTruss = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.2, 0.42, 0.72), trussMat);
      topTruss.position.set(0, hh * 0.5 + 0.42, 0);
      for (const hx of [-9.4, -3.2, 3.2, 9.4]) {
        const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 8.4, 8), trussMat);
        hanger.position.set(hx, hh * 0.5 + 4.4, 0);
        jg.add(hanger);
      }
      jg.add(housing, bezelTop, bezelBot, bezelL, bezelR, rearCat, topTruss);
      gInt.add(jg);
    };
    buildJumbotron(CZ - 40.5,  1);
    buildJumbotron(CZ + 40.5, -1);

    // 물리 역제곱(decay=2.0) 야간 투광등 + 피치 중앙 포커스 조명
    const floodN = new THREE.PointLight(0xf4f8ff, 1450, 150, 2.0);
    floodN.position.set(0, 34, CZ - 20);
    const floodS = new THREE.PointLight(0xf4f8ff, 1450, 150, 2.0);
    floodS.position.set(0, 34, CZ + 20);
    const redRimLight = new THREE.PointLight(0xdc1c16, 340, 110, 2.0);
    redRimLight.position.set(0, 36, CZ);
    gInt.add(floodN, floodS, redRimLight);
    this.wonderLights.push(
      { l: floodN, base: 1450, kind: "allianz" },
      { l: floodS, base: 1450, kind: "allianz" },
      { l: redRimLight, base: 340, kind: "allianz" },
    );

    // ════════════════════════════════════════════════════════════════════════
    // PART B: 외부 바이에른 레드 노을/야경 광장 (중심 x = 0, z = 240)
    // ════════════════════════════════════════════════════════════════════════
    const EZ = 240.0;

    const extSkyMat = new THREE.MeshBasicMaterial({ map: extSkyMap, side: THREE.BackSide, fog: false, depthWrite: false });
    const extSky = new THREE.Mesh(new THREE.SphereGeometry(380, 36, 20), extSkyMat);
    extSky.position.set(0, 10, EZ);
    gExt.add(extSky);

    const plazaMat = new THREE.MeshStandardMaterial({
      map: plazaMap, roughnessMap: plazaRough, roughness: 0.90, metalness: 0.08, envMapIntensity: 1.0,
    });
    const plazaGround = new THREE.Mesh(new THREE.PlaneGeometry(580, 580), plazaMat);
    plazaGround.rotation.x = -Math.PI / 2;
    plazaGround.position.set(0, 0.0, EZ);
    gExt.add(plazaGround);

    const baseCoreMat = new THREE.MeshStandardMaterial({ color: 0x090a0e, roughness: 0.84, metalness: 0.22, side: THREE.DoubleSide });
    const baseCore = new THREE.Mesh(buildRRLoft([
      { hw: 71.0, hl: 61.0, r: 28.5, y: 0.0, v: 0 },
      { hw: 71.0, hl: 61.0, r: 28.5, y: 6.2, v: 1 },
    ], 1.0, true), baseCoreMat);
    baseCore.position.set(0, 0, EZ);
    gExt.add(baseCore);

    const soffitMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.88, metalness: 0.15, side: THREE.DoubleSide });
    const bottomSoffit = new THREE.Mesh(buildRRLoft([
      { hw: 70.6, hl: 60.6, r: 28.2, y: 5.55, v: 0 },
      { hw: 76.4, hl: 66.4, r: 30.8, y: 5.55, v: 1 },
    ], 1.0, false), soffitMat);
    bottomSoffit.position.set(0, 0, EZ);
    gExt.add(bottomSoffit);

    const gateSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e2128, roughness: 0.50, metalness: 0.68 });
    const gateGlowMat  = new THREE.MeshBasicMaterial({ color: 0xffd699 });
    const gatePts = makeRRUniform(74.8, 64.8, 30.2, 72);
    const gatePostInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 4.4, 0.52), gateSteelMat, gatePts.length);
    const gateLampInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 0.14, 0.30), gateGlowMat, gatePts.length);
    gatePts.forEach((p, i) => {
      const ry = Math.atan2(p.nx, p.nz);
      dum.position.set(p.x, 2.2, EZ + p.z); dum.rotation.set(0, ry, 0); dum.scale.set(1, 1, 1); dum.updateMatrix();
      gatePostInst.setMatrixAt(i, dum.matrix);
      dum.position.set(p.x - p.nx * 0.4, 4.15, EZ + p.z - p.nz * 0.4); dum.updateMatrix();
      gateLampInst.setMatrixAt(i, dum.matrix);
    });
    gatePostInst.instanceMatrix.needsUpdate = true;
    gateLampInst.instanceMatrix.needsUpdate = true;
    gExt.add(gatePostInst, gateLampInst);

    // ★ 2048px 매트-새틴 붉은 발광 다이아몬드 ETFE 외피 (비닐/플라스틱 반사 0%, 실제 내부 투과 LED 질감!) ★
    const etfeProfileAt = (tv) => {
      const ang = -0.36 * Math.PI + tv * (0.94 * Math.PI);
      const y = 19.4 + Math.sin(ang) * 15.2;
      const bulgeBase = Math.cos(ang) * 6.4;
      const slitIndent = (tv > 0.78 && tv < 0.825) ? -1.65 : 0.0;
      const cushionRow = Math.abs(Math.sin(tv * 12.0 * Math.PI));
      const pillow3D = (tv < 0.775 || tv > 0.83) ? Math.pow(cushionRow, 0.65) * 0.42 : 0.0;
      return { y, rOff: bulgeBase + pillow3D + slitIndent };
    };
    const etfeRadiusAtY = (yWorld) => {
      const s = clamp((yWorld - 19.4) / 15.2, -0.95, 0.95);
      const ang = Math.asin(s);
      const tv = clamp((ang + 0.36 * Math.PI) / (0.94 * Math.PI), 0.02, 0.98);
      return etfeProfileAt(tv).rOff;
    };

    const buildAllianzEtfeShell = () => {
      const segU = 160, segV = 56;
      const basePts = makeRRUniform(72.5, 62.5, 29.0, segU);
      const N = basePts.length;
      const pos = [], uvs = [], idx = [];
      for (let iv = 0; iv <= segV; iv++) {
        const tv = iv / segV;
        const { y, rOff } = etfeProfileAt(tv);
        for (let iu = 0; iu <= N; iu++) {
          const p = basePts[iu % N];
          const uFrac = iu / N;
          pos.push(p.x + p.nx * rOff, y, p.z + p.nz * rOff);
          uvs.push(uFrac, tv);
        }
      }
      const stride = N + 1;
      for (let iv = 0; iv < segV; iv++) {
        for (let iu = 0; iu < N; iu++) {
          const a = iv * stride + iu, b = a + 1, c = (iv + 1) * stride + iu, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    };

    // 실제 뮌헨 알리안츠 아레나 0.2mm 프로스트 반투명 ETFE 필름 쿠션 PBR (매끄러운 공기 쿠션 + 은은한 새틴 글래스 광택)
    const etfeMat = new THREE.MeshPhysicalMaterial({
      map: etfeMap,
      emissiveMap: etfeMap,
      emissive: new THREE.Color(0xf2241c),
      emissiveIntensity: 0.86,
      normalMap: etfeNrm,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: etfeRough,
      color: 0xffffff,
      roughness: 0.44,
      metalness: 0.04,
      ior: 1.46,
      reflectivity: 0.72,
      clearcoat: 0.48,
      clearcoatRoughness: 0.24,
      sheen: 0.34,
      sheenRoughness: 0.38,
      sheenColor: new THREE.Color(0xf0f6ff),
      envMapIntensity: 0.92,
    });
    const etfeShell = new THREE.Mesh(buildAllianzEtfeShell(), etfeMat);
    etfeShell.position.set(0, 0, EZ);
    gExt.add(etfeShell);

    const slitRing = new THREE.Mesh(buildRRLoft([
      { hw: 74.6, hl: 64.6, r: 30.2, y: 29.5, v: 0 },
      { hw: 74.6, hl: 64.6, r: 30.2, y: 30.65, v: 1 },
    ], 1.0, true), new THREE.MeshBasicMaterial({ color: 0x090304 }));
    slitRing.position.set(0, 0, EZ);
    gExt.add(slitRing);

    const extRoofCap = new THREE.Mesh(buildRRLoft([
      { hw: 71.0, hl: 61.0, r: 28.0, y: 33.9, v: 1 },
      { hw: 2.0,  hl: 2.0,  r: 0.8,  y: 34.4, v: 0 },
    ], 1.0, true), new THREE.MeshStandardMaterial({ color: 0x1e0e10, roughness: 0.78, metalness: 0.10, side: THREE.DoubleSide }));
    extRoofCap.position.set(0, 0, EZ);
    gExt.add(extRoofCap);

    // ★ 진짜 3D 입체 LED 채널 레터 "Allianz (|||) Arena" (강철 마운팅 거더 + 7단 알루미늄 입체 하우징 + 순백 LED 전면 + 광학 헤일로!) ★
    const makeFlushSignGeo = (w, h, zGap) => {
      const geo = new THREE.PlaneGeometry(w, h, 24, 8);
      const pAttr = geo.attributes.position;
      for (let i = 0; i < pAttr.count; i++) {
        const ly = pAttr.getY(i);
        const worldY = 23.6 + ly;
        const rSurf = etfeRadiusAtY(worldY);
        pAttr.setZ(i, rSurf + 0.16 + zGap);
      }
      geo.computeVertexNormals();
      return geo;
    };

    // 1) ETFE 외벽 노드에 밀착되는 슬림 알루미늄 후면 마운팅 레일 2줄 (글자 뒤쪽에 숨겨져 전면 관통 없음)
    const railSignMat = new THREE.MeshStandardMaterial({ color: 0x7c8694, roughness: 0.38, metalness: 0.78 });
    for (const ryOff of [-0.95, 0.95]) {
      const rSurfM = etfeRadiusAtY(23.6 + ryOff);
      const sRail = new THREE.Mesh(new THREE.BoxGeometry(36.0, 0.08, 0.10), railSignMat);
      sRail.position.set(4.0, 23.6 + ryOff, EZ - 62.5 - rSurfM - 0.14);
      gExt.add(sRail);
    }

    // 2) 1:1 픽셀 일치 10단 3D 입체 알루미늄 채널 레터 하우징 (실물 스펙 깊이 25cm · 단일 InstancedMesh)
    const houseMat = new THREE.MeshStandardMaterial({
      map: logoHouseMap, transparent: true, alphaTest: 0.45, color: 0x363d48, roughness: 0.36, metalness: 0.82,
    });
    const houseGeo = makeFlushSignGeo(44.0, 6.88, 0.0);
    const houseInst = new THREE.InstancedMesh(houseGeo, houseMat, 10);
    for (let layer = 0; layer < 10; layer++) {
      const zStep = 0.06 + layer * 0.025;
      dum.position.set(4.0, 23.6, EZ - 62.5 - zStep);
      dum.rotation.set(0, Math.PI, 0);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      houseInst.setMatrixAt(layer, dum.matrix);
    }
    houseInst.instanceMatrix.needsUpdate = true;
    gExt.add(houseInst);

    // 3) 전면 1:1 일치 아크릴 LED 디퓨저 / 주간 로얄블루 메탈릭 페이스 ("Allianz (|||) Arena")
    const logoTextMat = new THREE.MeshPhysicalMaterial({
      map: logoMap,
      emissiveMap: logoMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.96,
      roughness: 0.18,
      metalness: 0.12,
      clearcoat: 0.88,
      clearcoatRoughness: 0.10,
      transparent: true,
      alphaTest: 0.14,
      depthWrite: false,
    });
    const logoTextMesh = new THREE.Mesh(makeFlushSignGeo(44.0, 6.88, 0.32), logoTextMat);
    logoTextMesh.position.set(4.0, 23.6, EZ - 62.5);
    logoTextMesh.rotation.y = Math.PI;
    gExt.add(logoTextMesh);

    // 4) LED 아크릴 전면 주위 야간 광학 헤일로 글로우
    const logoGlowMat = new THREE.MeshBasicMaterial({
      map: logoGlowMap, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.68,
    });
    const logoGlowMesh = new THREE.Mesh(makeFlushSignGeo(44.0, 6.88, 0.35), logoGlowMat);
    logoGlowMesh.position.set(4.0, 23.6, EZ - 62.5);
    logoGlowMesh.rotation.y = Math.PI;
    gExt.add(logoGlowMesh);

    // 외부 조명 (매트 크림슨 ETFE + 입체 LED 화이트 사인 + 따뜻한 입구 광원)
    const signLedWash = new THREE.PointLight(0xfff4f0, 220, 48, 2.0);
    signLedWash.position.set(4.0, 23.6, EZ - 72.5);
    const redBounceL = new THREE.PointLight(0xdc2016, 460, 100, 2.0);
    redBounceL.position.set(4.0, 14.0, EZ - 80.0);
    const gateWarmL = new THREE.PointLight(0xffc982, 120, 44, 2.0);
    gateWarmL.position.set(0, 3.6, EZ - 72.0);
    const twilightKey = new THREE.DirectionalLight(0xffcaa0, 0.45);
    twilightKey.position.set(-110, 65, EZ - 130);
    twilightKey.target.position.set(0, 18, EZ);
    const blueRim = new THREE.DirectionalLight(0x4c72b4, 0.42);
    blueRim.position.set(95, 78, EZ - 60);
    blueRim.target.position.set(0, 18, EZ);
    gExt.add(signLedWash, redBounceL, gateWarmL, twilightKey, twilightKey.target, blueRim, blueRim.target);

    this._al = {
      // Textures
      etfeRedMap: etfeMap, etfeSilverMap,
      intNightSkyMap: intSkyMap, extNightSkyMap: extSkyMap, daySunSkyMap,
      roofNightMap: roofMap, roofDayMap,
      logoNightMap: logoMap, logoDayMap,
      logoWarmGlowMap: logoGlowMap, logoBlueGlowMap: logoBlueGlow,
      // Materials & meshes
      etfeMat, intSkyMat, extSkyMat, roofMat, oculusRimMat,
      pitchMat, apronMat, concMat, plazaMat,
      floodLensMat, glareSprites, jbMat, jbGlowMeshes,
      houseMat, logoTextMat, logoGlowMat, logoGlowMesh, gateGlowMat,
      // Lights
      floodN, floodS, redRimLight,
      signLedWash, redBounceL, gateWarmL, twilightKey, blueRim,
    };

    batchStaticGroup(gInt, [...jbGlowMeshes, glareInst, intSky, roofMesh, oculusRedGlow, pitchMesh, apron]);
    batchStaticGroup(gExt, [extSky, etfeShell, logoTextMesh, logoGlowMesh, plazaGround]);
    this._optimizeMobileMaterials(g);
    gInt.visible = true;
    gExt.visible = false;
    g.visible = !!(this.pal && this.pal.allianz);
    this.scene.add(g);
    this.allianzGroup = g;
    this.allianzIntGroup = gInt;
    this.allianzExtGroup = gExt;
    this._syncAllianzMood();
  }

  setAllianzTime(mode) {
    const next = (mode === "day") ? "day" : "night";
    this.allianzTime = next;
    try { localStorage.setItem("wr_allianz_time", next); } catch (e) {}
    this._syncAllianzMood();
    this._forceDimSync = true;
    return next;
  }

  setAllianzFacade(style) {
    const next = (style === "silver") ? "silver" : "red";
    this.allianzFacade = next;
    try { localStorage.setItem("wr_allianz_facade", next); } catch (e) {}
    this._syncAllianzMood();
    this._forceDimSync = true;
    return next;
  }

  _syncAllianzMood() {
    const al = this._al;
    if (!al) return;
    const isDay = this.allianzTime === "day";
    const isSilver = isDay || (this.allianzFacade === "silver");

    // 1. 스카이돔 (주간 맑은 뮌헨 푸른 하늘 + 구름 ↔ 야간 별빛 밤하늘/트와일라잇)
    al.intSkyMat.map = isDay ? al.daySunSkyMap : al.intNightSkyMap;
    al.intSkyMat.needsUpdate = true;
    al.extSkyMat.map = isDay ? al.daySunSkyMap : al.extNightSkyMap;
    al.extSkyMat.needsUpdate = true;

    // 2. 내부 경기장 지붕 · 오큘러스 링 · 투광등 글레어 · 잔디/콘크리트 주간/야간 보정
    al.roofMat.map = isDay ? al.roofDayMap : al.roofNightMap;
    al.roofMat.emissiveMap = isDay ? al.roofDayMap : al.roofNightMap;
    al.roofMat.color.setHex(isDay ? 0xe6e4de : 0x62666e);
    al.roofMat.emissive.setHex(isDay ? 0xd8d6ce : 0x98a2b0);
    al.roofMat.emissiveIntensity = isDay ? 0.24 : 0.24;
    al.roofMat.needsUpdate = true;

    al.oculusRimMat.color.setHex(isDay ? 0xe8ecf0 : 0xbec4cc);
    al.oculusRimMat.emissive.setHex(isDay ? 0xffffff : 0xd8e2ee);
    al.oculusRimMat.emissiveIntensity = isDay ? 0.35 : 0.32;

    al.floodLensMat.color.setHex(isDay ? 0x5c626c : 0xffffff);
    for (let i = 0; i < al.glareSprites.length; i++) {
      al.glareSprites[i].visible = !isDay;
    }
    if (al.jbMat) al.jbMat.emissiveIntensity = isDay ? 0.72 : 0.94;
    if (al.jbGlowMeshes) {
      for (let i = 0; i < al.jbGlowMeshes.length; i++) al.jbGlowMeshes[i].visible = !isDay;
    }

    al.pitchMat.emissiveIntensity = isDay ? 0.08 : 0.22;
    al.apronMat.color.setHex(isDay ? 0x2c481e : 0x1a2c12);
    al.concMat.color.setHex(isDay ? 0xa6a8ae : 0x8a8d94);
    al.plazaMat.color.setHex(isDay ? 0xd8dad6 : 0xffffff);

    // 내부 포인트 라이트 (주간엔 자연 태양광이 주도, 야간엔 투광등 + 레드 림)
    al.floodN.intensity = isDay ? 220 : 1450;
    al.floodS.intensity = isDay ? 220 : 1450;
    al.redRimLight.intensity = isDay ? 0 : 340;
    this.wonderLights.forEach((wl) => {
      if (wl.l === al.floodN || wl.l === al.floodS) wl.base = isDay ? 220 : 1450;
      else if (wl.l === al.redRimLight) wl.base = isDay ? 0 : 340;
    });

    // 3. ★ 외부 반투명 프로스트 새틴-글래스 ETFE 외피 (비닐 거울 반사 0% · 은은하고 고급스러운 유리 광택!) ★
    if (isDay) {
      al.etfeMat.map = al.etfeSilverMap;
      al.etfeMat.emissiveMap = al.etfeSilverMap;
      al.etfeMat.color.setHex(0xf4f7fb);
      al.etfeMat.emissive.setHex(0xdce8f6);
      al.etfeMat.emissiveIntensity = 0.14;
      al.etfeMat.roughness = 0.42;
      al.etfeMat.clearcoat = 0.52;
      al.etfeMat.clearcoatRoughness = 0.22;
      al.etfeMat.envMapIntensity = 1.08;
      if (al.houseMat) al.houseMat.color.setHex(0x98a2b0);
      al.logoTextMat.map = al.logoDayMap;
      al.logoTextMat.emissiveMap = null;
      al.logoTextMat.emissiveIntensity = 0.0;
      al.logoTextMat.metalness = 0.42;
      al.logoGlowMesh.visible = false;
      al.gateGlowMat.color.setHex(0x888c94);
      al.signLedWash.intensity = 0;
      al.redBounceL.intensity = 0;
      al.gateWarmL.intensity = 0;
      al.twilightKey.color.setHex(0xfff4e0);
      al.twilightKey.intensity = 1.85;
      al.blueRim.color.setHex(0x9ac4f8);
      al.blueRim.intensity = 0.72;
    } else if (isSilver) {
      al.etfeMat.map = al.etfeSilverMap;
      al.etfeMat.emissiveMap = al.etfeSilverMap;
      al.etfeMat.color.setHex(0xe4edf8);
      al.etfeMat.emissive.setHex(0x88a4cc);
      al.etfeMat.emissiveIntensity = 0.38;
      al.etfeMat.roughness = 0.44;
      al.etfeMat.clearcoat = 0.48;
      al.etfeMat.clearcoatRoughness = 0.24;
      al.etfeMat.envMapIntensity = 1.02;
      if (al.houseMat) al.houseMat.color.setHex(0x465060);
      al.logoTextMat.map = al.logoNightMap;
      al.logoTextMat.emissiveMap = al.logoNightMap;
      al.logoTextMat.emissiveIntensity = 0.96;
      al.logoTextMat.metalness = 0.12;
      al.logoGlowMat.map = al.logoBlueGlowMap;
      al.logoGlowMat.opacity = 0.90;
      al.logoGlowMesh.visible = true;
      al.gateGlowMat.color.setHex(0xffe0a8);
      al.signLedWash.color.setHex(0x4678ff);
      al.signLedWash.intensity = 420;
      al.redBounceL.color.setHex(0x4a6aa8);
      al.redBounceL.intensity = 220;
      al.gateWarmL.intensity = 140;
      al.twilightKey.color.setHex(0xc6dbf4);
      al.twilightKey.intensity = 1.05;
      al.blueRim.color.setHex(0x6488c4);
      al.blueRim.intensity = 0.62;
    } else {
      al.etfeMat.map = al.etfeRedMap;
      al.etfeMat.emissiveMap = al.etfeRedMap;
      al.etfeMat.color.setHex(0xffffff);
      al.etfeMat.emissive.setHex(0xf2241c);
      al.etfeMat.emissiveIntensity = 0.86;
      al.etfeMat.roughness = 0.46;
      al.etfeMat.clearcoat = 0.44;
      al.etfeMat.clearcoatRoughness = 0.26;
      al.etfeMat.envMapIntensity = 0.88;
      if (al.houseMat) al.houseMat.color.setHex(0x282e38);
      al.logoTextMat.map = al.logoNightMap;
      al.logoTextMat.emissiveMap = al.logoNightMap;
      al.logoTextMat.emissiveIntensity = 0.96;
      al.logoTextMat.metalness = 0.12;
      al.logoGlowMat.map = al.logoWarmGlowMap;
      al.logoGlowMat.opacity = 0.68;
      al.logoGlowMesh.visible = true;
      al.gateGlowMat.color.setHex(0xffd699);
      al.signLedWash.color.setHex(0xfff4f0);
      al.signLedWash.intensity = 210;
      al.redBounceL.color.setHex(0xdc2016);
      al.redBounceL.intensity = 420;
      al.gateWarmL.intensity = 120;
      al.twilightKey.color.setHex(0xffcfa6);
      al.twilightKey.intensity = 0.58;
      al.blueRim.color.setHex(0x527cc0);
      al.blueRim.intensity = 0.48;
    }
    al.etfeMat.needsUpdate = true;
    al.logoTextMat.needsUpdate = true;
    al.logoGlowMat.needsUpdate = true;
  }

  /* ════════════════════════════════════════════════════════════════════════════
     신 맵 22: 호그와트 연회장 (The Great Hall · 고딕 대강당 · 포토리얼리스틱 에디션)
     - 1024px 풍화 석회암 판석 바닥 + 달빛 스테인드글라스 투영 고보 + 3단 석재 교수단 연단
     - 좌·우 3.8m 고딕 참나무 웨인스코팅 + 14본 육중한 석조 버트레스 기둥 + 12개 벽면 화로(실시간 일렁임)
     - 북측 14.5m 초대형 고딕 첨두아치 스테인드글라스 창문 + 볼류메트릭 달빛 갓레이 샤프트
     - 7본 해머빔 고딕 참나무 천장 트러스 + 마법의 별빛 밤하늘 천장(느린 구름 이동)
     - 4열 대형 기숙사 참나무 연회 테이블 + 벤치 + 기숙사 러너 + 황금 식기·성배·촛대 + 264개 부유 마법 촛불!
     ════════════════════════════════════════════════════════════════════════════ */
  _buildHogwartsArchitecture() {
    const g = new THREE.Group();
    const yF = LOUNGE_FLOOR_Y; // 10.20m — 뒤쪽 원목 문과 단차 0mm 수평 연결!
    const aniso = this.maxAniso;
    const H = "/watchroom/textures/hogwarts/";
    const loadTex = (file, repX = 1, repY = 1, isColor = true) => {
      const t = _pbrLoader.load(H + file + "?v=" + PBR_TEX_VER);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
      t.anisotropy = aniso;
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    const floorAlb   = loadTex("floor_albedo.webp", 9, 15, true);
    const floorNrm   = loadTex("floor_normal.webp", 9, 15, false);
    const floorRgh   = loadTex("floor_rough.webp",  9, 15, false);
    const stoneAlb   = loadTex("stone_albedo.webp", 7, 4, true);
    const stoneNrm   = loadTex("stone_normal.webp", 7, 4, false);
    const stoneRgh   = loadTex("stone_rough.webp",  7, 4, false);
    const oakAlb     = loadTex("oak_albedo.webp",   4, 1, true);
    const oakNrm     = loadTex("oak_normal.webp",   4, 1, false);
    const oakRgh     = loadTex("oak_rough.webp",    4, 1, false);
    const wainAlb    = loadTex("wainscot_albedo.webp", 14, 1, true);
    const wainNrm    = loadTex("wainscot_normal.webp", 14, 1, false);
    const winTex     = loadTex("gothic_window.webp", 1, 1, true);
    winTex.wrapS = winTex.wrapT = THREE.ClampToEdgeWrapping;
    const goboTex    = loadTex("moon_gobo.webp", 1, 1, true);
    goboTex.wrapS = goboTex.wrapT = THREE.ClampToEdgeWrapping;
    const skyTex     = loadTex("enchanted_ceiling.webp", 1.6, 2.2, true);
    this.hogwartsSkyTex = skyTex;
    const flameTex   = loadTex("candle_flame.webp", 1, 1, true);
    flameTex.wrapS = flameTex.wrapT = THREE.ClampToEdgeWrapping;

    const banTexs = [
      loadTex("banner_gryff.webp", 1, 1, true),
      loadTex("banner_slyth.webp", 1, 1, true),
      loadTex("banner_raven.webp", 1, 1, true),
      loadTex("banner_huffl.webp", 1, 1, true),
    ];
    banTexs.forEach((t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; });

    // ── 공용 실사 PBR 재질 ──
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorAlb, normalMap: floorNrm, normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: floorRgh, roughness: 1.0, color: 0xc8beb0, metalness: 0.05, envMapIntensity: 0.65,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stoneAlb, normalMap: stoneNrm, normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: stoneRgh, roughness: 1.0, color: 0xb6a896, metalness: 0.03, envMapIntensity: 0.42,
    });
    const pierStoneMat = new THREE.MeshStandardMaterial({
      map: loadTex("stone_albedo.webp", 1.2, 4.5, true),
      normalMap: loadTex("stone_normal.webp", 1.2, 4.5, false),
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughness: 0.88, color: 0xafa08c, metalness: 0.03, envMapIntensity: 0.38,
    });
    const wainMat = new THREE.MeshStandardMaterial({
      map: wainAlb, normalMap: wainNrm, normalScale: new THREE.Vector2(1.15, 1.15),
      color: 0xb49072, roughness: 0.62, metalness: 0.06, envMapIntensity: 0.55,
    });
    const oakMat = new THREE.MeshStandardMaterial({
      map: oakAlb, normalMap: oakNrm, normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: oakRgh, roughness: 1.0, color: 0xb49272, metalness: 0.05, envMapIntensity: 0.62,
    });
    const darkTimberMat = new THREE.MeshStandardMaterial({
      map: oakAlb, normalMap: oakNrm, normalScale: new THREE.Vector2(0.9, 0.9),
      color: 0x463222, roughness: 0.78, metalness: 0.06, envMapIntensity: 0.35,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x1d1d21, roughness: 0.46, metalness: 0.84, envMapIntensity: 0.85,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4a652, roughness: 0.28, metalness: 0.88, envMapIntensity: 1.25,
    });
    const waxMat = new THREE.MeshStandardMaterial({
      color: 0xf0e4ca, emissive: new THREE.Color(0x6e4418), emissiveIntensity: 0.48,
      roughness: 0.58, metalness: 0.0,
    });

    const HALL_HW = 15.2;  // 내부 석벽 X = ±15.2m (장엄한 30.4m 폭)
    const HALL_Z0 = -24.5; // 북측 스테인드글라스 끝벽
    const HALL_Z1 = 28.8;  // 남측 대강당 출입문 벽 (ROOM.zMax)
    const HALL_LEN = HALL_Z1 - HALL_Z0; // 53.3m
    const HALL_MIDZ = (HALL_Z0 + HALL_Z1) / 2; // 2.15m
    const WALL_H = 19.2;   // 벽 높이 (yF .. yF + 19.2m)

    const dum = new THREE.Object3D();

    // ── 1. 대강당 풍화 석회암 판석 바닥 + 중앙 달빛 고보 투영 (사진 16169.jpg!) ──
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALL_HW * 2 + 10, HALL_LEN + 2), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, yF, HALL_MIDZ);
    g.add(floor);

    // 북측 스테인드글라스 창문에서 중앙 석조 바닥으로 길게 드리워지는 푸른 달빛 격자 투영!
    const moonGoboMat = new THREE.MeshBasicMaterial({
      map: goboTex, transparent: true, opacity: 0.30,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const moonGobo = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 20.5), moonGoboMat);
    moonGobo.rotation.x = -Math.PI / 2;
    moonGobo.rotation.z = -0.14; // 자연스러운 대각선 달빛 각도 (16169.jpg!)
    moonGobo.position.set(0.6, yF + 0.018, -5.5);
    g.add(moonGobo);
    this.wonderFadeMats.push({ m: moonGoboMat, base: 0.30, kind: "hogwarts" });

    // ── 2. 좌·우 석조 벽체 + 하단 고딕 참나무 웨인스코팅 + 14본 육중한 석조 버트레스 기둥 ──
    for (const sx of [-1, 1]) {
      // 주 석조 벽
      const sideStone = new THREE.Mesh(new THREE.PlaneGeometry(HALL_LEN, WALL_H), stoneMat);
      sideStone.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      sideStone.position.set(sx * HALL_HW, yF + WALL_H / 2, HALL_MIDZ);
      g.add(sideStone);

      // 하단 3.6m 고딕 참나무 웨인스코팅 패널 + 상단 몰딩 코니스
      const wain = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, HALL_LEN), wainMat);
      wain.position.set(sx * (HALL_HW - 0.12), yF + 1.8, HALL_MIDZ);
      const wainCap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, HALL_LEN), darkTimberMat);
      wainCap.position.set(sx * (HALL_HW - 0.16), yF + 3.65, HALL_MIDZ);
      g.add(wain, wainCap);

      // 상단 석조 코니스 & 지붕 받침대
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.72, HALL_LEN), pierStoneMat);
      cornice.position.set(sx * (HALL_HW - 0.42), yF + WALL_H - 0.36, HALL_MIDZ);
      g.add(cornice);

      // 측면 고딕 첨두아치 스테인드글라스 창문 5개 (기둥 사이마다 배치)
      const sideWinMat = new THREE.MeshStandardMaterial({
        map: winTex, emissiveMap: winTex, emissive: new THREE.Color(0x6b92d6),
        emissiveIntensity: 0.56, color: 0x263248, roughness: 0.22, metalness: 0.2,
      });
      for (const wz of [-16.0, -7.2, 1.6, 10.4, 19.2]) {
        // 오른쪽 벽 z=1.6 자리에는 웅장한 고딕 석조 벽난로 배치 (영화 16168.jpg 고증!)
        if (sx === 1 && Math.abs(wz - 1.6) < 0.5) continue;
        const winPl = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 8.8), sideWinMat);
        winPl.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
        winPl.position.set(sx * (HALL_HW - 0.18), yF + 9.2, wz);
        // 창문 좌우 석조 창틀 & 하단 창턱
        const sill = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.32, 4.1), pierStoneMat);
        sill.position.set(sx * (HALL_HW - 0.35), yF + 4.75, wz);
        const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 9.2, 0.36), pierStoneMat);
        frameL.position.set(sx * (HALL_HW - 0.28), yF + 9.2, wz - 1.85);
        const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 9.2, 0.36), pierStoneMat);
        frameR.position.set(sx * (HALL_HW - 0.28), yF + 9.2, wz + 1.85);
        g.add(winPl, sill, frameL, frameR);
      }
    }

    // 좌·우 7쌍 = 14본 육중한 고딕 석조 버트레스 기둥 + 상단 코벨 + 4기숙사 벨벳 배너 + 12개 벽면 화로!
    const pierZs = [-20.4, -11.6, -2.8, 6.0, 14.8, 23.6];
    const fireBowlGeo = new THREE.CylinderGeometry(0.52, 0.22, 0.38, 12);
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xff7824 });
    const brazierFlameMat = new THREE.SpriteMaterial({
      map: flameTex, color: 0xffaa48, transparent: true, opacity: 0.94,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.hogwartsFireLights = [];

    pierZs.forEach((pz, pi) => {
      for (const sx of [-1, 1]) {
        // 주 석조 기둥 + 하단 주초 + 상단 주두
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.45, WALL_H, 1.55), pierStoneMat);
        pier.position.set(sx * (HALL_HW - 0.68), yF + WALL_H / 2, pz);
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.25, 1.95), pierStoneMat);
        plinth.position.set(sx * (HALL_HW - 0.78), yF + 0.62, pz);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.85, 2.05), pierStoneMat);
        cap.position.set(sx * (HALL_HW - 0.82), yF + 14.8, pz);
        g.add(pier, plinth, cap);

        // 벽면 연철 브래킷 화로(Brazier) + 타오르는 불꽃 스프라이트! (사진 16168/16169!)
        const bx = sx * (HALL_HW - 1.92);
        const by = yF + 4.35;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.14), ironMat);
        arm.position.set(sx * (HALL_HW - 1.48), by - 0.18, pz);
        const brace = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.10, 0.10), ironMat);
        brace.position.set(sx * (HALL_HW - 1.45), by - 0.52, pz);
        brace.rotation.z = sx * 0.58;
        const bowl = new THREE.Mesh(fireBowlGeo, ironMat);
        bowl.position.set(bx, by, pz);
        const coal = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), emberMat);
        coal.scale.set(1, 0.45, 1); coal.position.set(bx, by + 0.14, pz);
        const fSpr = new THREE.Sprite(brazierFlameMat);
        fSpr.position.set(bx, by + 0.68, pz);
        fSpr.scale.set(1.45, 1.85, 1);
        g.add(arm, brace, bowl, coal, fSpr);

        // 기숙사 빈티지 벨벳 배너 (앞쪽 4쌍 기둥에 그리핀도르·슬리데린·래번클로·후플푸프 교차 배치)
        if (pi >= 1 && pi <= 4) {
          const bMat = new THREE.MeshStandardMaterial({
            map: banTexs[(pi - 1) % 4], transparent: true, alphaTest: 0.35,
            roughness: 0.86, metalness: 0.04, side: THREE.DoubleSide,
          });
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8), ironMat);
          rod.rotation.x = Math.PI / 2;
          rod.position.set(sx * (HALL_HW - 1.85), yF + 13.6, pz);
          const ban = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 4.15), bMat);
          ban.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
          ban.position.set(sx * (HALL_HW - 1.85), yF + 11.45, pz);
          g.add(rod, ban);
        }
      }
    });

    // 우측 벽 중앙 웅장한 고딕 석조 벽난로 (z = 1.6m — 영화 16168.jpg 고증!)
    const fpZ = 1.6;
    const fpBase = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.6, 5.4), pierStoneMat);
    fpBase.position.set(HALL_HW - 0.85, yF + 1.8, fpZ);
    const fpFirebox = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.3, 3.2), new THREE.MeshBasicMaterial({ color: 0x0b0604 }));
    fpFirebox.position.set(HALL_HW - 1.25, yF + 1.15, fpZ);
    const fpHood = new THREE.Mesh(new THREE.BoxGeometry(1.5, 6.2, 4.4), pierStoneMat);
    fpHood.position.set(HALL_HW - 0.72, yF + 6.7, fpZ);
    const fpMantel = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.38, 5.8), pierStoneMat);
    fpMantel.position.set(HALL_HW - 0.98, yF + 3.7, fpZ);
    const fpFire = new THREE.Sprite(brazierFlameMat);
    fpFire.position.set(HALL_HW - 1.55, yF + 1.25, fpZ);
    fpFire.scale.set(2.8, 2.6, 1);
    g.add(fpBase, fpFirebox, fpHood, fpMantel, fpFire);

    // ── 3. 북측 끝벽 (z = -24.5m): 14.5m 초대형 고딕 스테인드글라스 창문 + 달빛 갓레이! (사진 16169.jpg 핵심!) ──
    const northWallL = new THREE.Mesh(new THREE.BoxGeometry(9.2, WALL_H + 5, 1.2), stoneMat);
    northWallL.position.set(-11.2, yF + (WALL_H + 5) / 2, HALL_Z0);
    const northWallR = new THREE.Mesh(new THREE.BoxGeometry(9.2, WALL_H + 5, 1.2), stoneMat);
    northWallR.position.set( 11.2, yF + (WALL_H + 5) / 2, HALL_Z0);
    const northWallBot = new THREE.Mesh(new THREE.BoxGeometry(14.0, 4.6, 1.2), stoneMat);
    northWallBot.position.set(0, yF + 2.3, HALL_Z0);
    const northWallTop = new THREE.Mesh(new THREE.BoxGeometry(14.0, 5.5, 1.2), stoneMat);
    northWallTop.position.set(0, yF + 21.6, HALL_Z0);
    // 교수단 뒤 하단 고딕 오크 목재 벽판
    const northWain = new THREE.Mesh(new THREE.BoxGeometry(29.8, 4.3, 0.28), wainMat);
    northWain.position.set(0, yF + 2.15, HALL_Z0 + 0.68);
    g.add(northWallL, northWallR, northWallBot, northWallTop, northWain);

    // 초대형 북측 고딕 스테인드글라스 창문 (13.4m × 14.6m)
    const grandWinMat = new THREE.MeshStandardMaterial({
      map: winTex,
      emissiveMap: winTex,
      emissive: new THREE.Color(0x88b4f4),
      emissiveIntensity: 0.92,
      color: 0x3a4c6e,
      roughness: 0.18,
      metalness: 0.15,
    });
    const grandWin = new THREE.Mesh(new THREE.PlaneGeometry(13.4, 14.6), grandWinMat);
    grandWin.position.set(0, yF + 11.7, HALL_Z0 + 0.45);
    g.add(grandWin);

    // 창문 양옆 석조 프레임 & 상부 볼류메트릭 달빛 갓레이 샤프트 3줄
    const shaftMat = new THREE.MeshBasicMaterial({
      color: 0x80a8e6, transparent: true, opacity: 0.045,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.wonderFadeMats.push({ m: shaftMat, base: 0.045, kind: "hogwarts" });
    // 달빛 갓레이를 스크린(z=-18.8) 뒤쪽 창문 바로 앞으로 배치해 영사 화면 가림 0%!
    for (const sxOff of [-4.2, 4.2]) {
      const shMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 16.0), shaftMat);
      shMesh.position.set(sxOff, yF + 7.2, HALL_Z0 + 2.6);
      shMesh.rotation.x = 0.48;
      g.add(shMesh);
    }

    // 남측 뒷벽 상단 석조 마감 (라운지 원목 문 위쪽을 고딕 석조로 감싸 이질감 0%!)
    const southUpper = new THREE.Mesh(new THREE.BoxGeometry(HALL_HW * 2 + 2, WALL_H + 5 - DOOR_H, 0.9), stoneMat);
    southUpper.position.set(0, yF + DOOR_H + (WALL_H + 5 - DOOR_H) / 2, HALL_Z1 + 0.35);
    g.add(southUpper);

    // ── 4. 7본 고딕 해머빔 참나무 천장 트러스 + 마법의 별빛 밤하늘 천장! ──
    const skyCeilingMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.DoubleSide, fog: false });
    const skyCeil = new THREE.Mesh(new THREE.PlaneGeometry(HALL_HW * 2 + 4, HALL_LEN + 4), skyCeilingMat);
    skyCeil.rotation.x = Math.PI / 2;
    skyCeil.position.set(0, yF + 23.4, HALL_MIDZ);
    g.add(skyCeil);

    // 박공 경사 측면 석조 + 7본 해머빔 아치 트러스
    const trussZs = [-20.4, -11.6, -2.8, 6.0, 14.8, 23.6];
    for (const tz of trussZs) {
      // 좌·우 경사 서까래 (Rafters)
      for (const sx of [-1, 1]) {
        const rafter = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.52, 0.56), darkTimberMat);
        rafter.position.set(sx * 7.4, yF + 19.8, tz);
        rafter.rotation.z = sx * -0.44;
        // 수평 해머빔 (Hammerbeam)
        const hBeam = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.48, 0.52), darkTimberMat);
        hBeam.position.set(sx * (HALL_HW - 3.0), yF + 15.6, tz);
        // 곡선 받침 브레이스
        const strut = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.36, 0.40), darkTimberMat);
        strut.position.set(sx * (HALL_HW - 2.2), yF + 14.0, tz);
        strut.rotation.z = sx * 0.68;
        // 수직 킹포스트 보조재
        const vPost = new THREE.Mesh(new THREE.BoxGeometry(0.36, 3.2, 0.38), darkTimberMat);
        vPost.position.set(sx * (HALL_HW - 5.4), yF + 17.2, tz);
        g.add(rafter, hBeam, strut, vPost);
      }
      // 상단 칼라 빔 (Collar Beam)
      const collar = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.42, 0.44), darkTimberMat);
      collar.position.set(0, yF + 20.6, tz);
      g.add(collar);
    }

    // ── 5. 3단 석재 교수단 연단(Dais) + 교수단 하이 테이블 + 교장 의자 + 황동 부엉이 연단! (사진 16169.jpg!) ──
    for (let st = 0; st < 3; st++) {
      const sw = 24.0 - st * 0.9;
      const sd = 8.4 - st * 0.55;
      const step = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.24, sd), pierStoneMat);
      step.position.set(0, yF + 0.12 + st * 0.24, HALL_Z0 + sd / 2 + 0.5);
      g.add(step);
    }
    const daisY = yF + 0.72;
    // 교수단 긴 하이 테이블
    const highTblTop = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.14, 1.35), oakMat);
    highTblTop.position.set(0, daisY + 0.86, -19.6);
    const highTblFront = new THREE.Mesh(new THREE.BoxGeometry(16.8, 0.82, 0.16), wainMat);
    highTblFront.position.set(0, daisY + 0.41, -19.02);
    g.add(highTblTop, highTblFront);

    // 교수단 고딕 등받이 의자 11석 + 중앙 덤블도어 교장 하이백 의자
    const chairSeatGeo = new THREE.BoxGeometry(0.68, 0.10, 0.64);
    const chairBackGeo = new THREE.BoxGeometry(0.66, 1.45, 0.10);
    for (let ci = -5; ci <= 5; ci++) {
      const isHead = (ci === 0);
      const cx = ci * 1.42;
      const cs = new THREE.Mesh(chairSeatGeo, darkTimberMat);
      cs.position.set(cx, daisY + 0.48, -20.65);
      const cb = new THREE.Mesh(chairBackGeo, isHead ? brassMat : darkTimberMat);
      cb.scale.set(isHead ? 1.25 : 1.0, isHead ? 1.48 : 1.0, 1.0);
      cb.position.set(cx, daisY + (isHead ? 1.35 : 1.05), -20.95);
      g.add(cs, cb);
    }
    // 황동 부엉이 연단 (Lectern — 연단 앞 중앙!)
    const lecStem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.24, 1.28, 10), brassMat);
    lecStem.position.set(0, daisY + 0.64, -17.1);
    const lecWing = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 0.56), brassMat);
    lecWing.position.set(0, daisY + 1.32, -17.05);
    lecWing.rotation.x = 0.34;
    g.add(lecStem, lecWing);

    // ── 6. 4열 대형 기숙사 참나무 연회 테이블 + 양측 벤치 + 직조 러너 + 황금 식기·성배·촛대! ──
    const tableXs = [-10.0, -4.4, 4.4, 10.0];
    const tblZ0 = -12.2, tblZ1 = 23.0;
    const tblLen = tblZ1 - tblZ0; // 35.2m
    const tblMidZ = (tblZ0 + tblZ1) / 2;
    const runnerColors = [0x6e1418, 0x15482c, 0x162c5a, 0x8c6818];

    const platePos = [], gobletPos = [], candlPos = [], platterPos = [];
    tableXs.forEach((tx, ti) => {
      // 두꺼운 참나무 상판 + 하단 에이프런
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.11, tblLen), oakMat);
      top.position.set(tx, yF + 0.84, tblMidZ);
      const apron = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.18, tblLen - 0.4), darkTimberMat);
      apron.position.set(tx, yF + 0.70, tblMidZ);
      g.add(top, apron);

      // 중앙 기숙사 컬러 직조 테이블 러너
      const rMat = new THREE.MeshStandardMaterial({ color: runnerColors[ti], roughness: 0.90, metalness: 0.02 });
      const runner = new THREE.Mesh(new THREE.PlaneGeometry(0.46, tblLen - 0.8), rMat);
      runner.rotation.x = -Math.PI / 2;
      runner.position.set(tx, yF + 0.90, tblMidZ);
      g.add(runner);

      // 무거운 참나무 트레슬 다리 9쌍 + 하단 가로대
      for (let lz = tblZ0 + 1.4; lz <= tblZ1 - 1.0; lz += 4.0) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.78, 0.16), darkTimberMat);
        leg.position.set(tx, yF + 0.39, lz);
        g.add(leg);
      }
      // 양옆 긴 참나무 연회 벤치 (착석용)
      for (const bSide of [-1, 1]) {
        const bx = tx + bSide * 1.24;
        const bTop = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.07, tblLen - 0.6), oakMat);
        bTop.position.set(bx, yF + 0.46, tblMidZ);
        g.add(bTop);
        for (let lz = tblZ0 + 1.8; lz <= tblZ1 - 1.2; lz += 4.6) {
          const bLeg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.10), darkTimberMat);
          bLeg.position.set(bx, yF + 0.22, lz);
          g.add(bLeg);
        }
      }

      // 황금 접시 · 성배 · 촛대 · 만찬 쟁반 좌표 수집
      for (let pz = tblZ0 + 1.2; pz <= tblZ1 - 1.2; pz += 1.45) {
        platePos.push([tx - 0.56, yF + 0.91, pz], [tx + 0.56, yF + 0.91, pz]);
        gobletPos.push([tx - 0.40, yF + 0.99, pz + 0.24], [tx + 0.40, yF + 0.99, pz - 0.24]);
      }
      for (let cz = tblZ0 + 2.2; cz <= tblZ1 - 2.0; cz += 4.4) {
        candlPos.push([tx, yF + 0.90, cz]);
        platterPos.push([tx, yF + 0.93, cz + 2.2]);
      }
    });

    // 황금 식기 일괄 InstancedMesh (단 4 Draw Calls!)
    const plateInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.14, 0.03, 12), brassMat, platePos.length);
    platePos.forEach(([x, y, z], i) => { dum.position.set(x, y, z); dum.rotation.set(0, 0, 0); dum.scale.set(1, 1, 1); dum.updateMatrix(); plateInst.setMatrixAt(i, dum.matrix); });
    plateInst.instanceMatrix.needsUpdate = true;

    const gobletInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.04, 0.18, 10), brassMat, gobletPos.length);
    gobletPos.forEach(([x, y, z], i) => { dum.position.set(x, y, z); dum.rotation.set(0, 0, 0); dum.scale.set(1, 1, 1); dum.updateMatrix(); gobletInst.setMatrixAt(i, dum.matrix); });
    gobletInst.instanceMatrix.needsUpdate = true;

    const platterMat = new THREE.MeshStandardMaterial({ color: 0xb68a46, roughness: 0.36, metalness: 0.72 });
    const platterInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.22, 0.14, 12), platterMat, platterPos.length);
    platterPos.forEach(([x, y, z], i) => { dum.position.set(x, y, z); dum.rotation.set(0, 0, 0); dum.scale.set(1.2, 1, 0.85); dum.updateMatrix(); platterInst.setMatrixAt(i, dum.matrix); });
    platterInst.instanceMatrix.needsUpdate = true;

    const cStandInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.14, 0.44, 10), brassMat, candlPos.length);
    candlPos.forEach(([x, y, z], i) => { dum.position.set(x, y + 0.22, z); dum.rotation.set(0, 0, 0); dum.scale.set(1, 1, 1); dum.updateMatrix(); cStandInst.setMatrixAt(i, dum.matrix); });
    cStandInst.instanceMatrix.needsUpdate = true;
    g.add(plateInst, gobletInst, platterInst, cStandInst);

    // ── 7. ★ 264개 공중 부유 마법 촛불 (3개 위상 부유 클러스터로 60fps 부드러운 상하 부유 + 불꽃 발광!) ★ ──
    const candleFlameMat = new THREE.MeshBasicMaterial({
      map: flameTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const waxGeo = new THREE.CylinderGeometry(0.042, 0.048, 1.0, 8);
    // X자 교차 빌보드 불꽃(2장 수직 평면) -> 어느 각도에서 봐도 항상 또렷하고 1 Draw Call로 264개 일괄 렌더!
    const flGeoA = new THREE.PlaneGeometry(0.46, 0.62);
    const flGeoB = new THREE.PlaneGeometry(0.46, 0.62);
    flGeoB.rotateY(Math.PI / 2);

    this.hogwartsCandleClusters = [];
    const TOTAL_CANDLES = this.isMobile ? 120 : 264;
    const perCluster = Math.floor(TOTAL_CANDLES / 3);
    // 결정론적 의사난수로 자연스러운 촛불 구름 배치 (사진 16169/16168 밀도!)
    let seed = 93421;
    const sRand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    for (let ci = 0; ci < 3; ci++) {
      const cGrp = new THREE.Group();
      const waxInst = new THREE.InstancedMesh(waxGeo, waxMat, perCluster);
      const flInstA = new THREE.InstancedMesh(flGeoA, candleFlameMat, perCluster);
      const flInstB = new THREE.InstancedMesh(flGeoB, candleFlameMat, perCluster);
      for (let i = 0; i < perCluster; i++) {
        // 스크린 시야 통로(|x|<9.2, y<23.8, z>-19.5)를 100% 비우고 좌·우 테이블 상공 및 스크린 상부 천장으로 배치!
        let cx = (sRand() - 0.5) * 26.4;
        const cz = -17.8 + sRand() * 42.5;
        let cy = yF + 6.0 + sRand() * 7.4 + Math.abs(cx) * 0.12;
        if (Math.abs(cx) < 9.4 && cy < yF + 13.8) {
          if (sRand() < 0.68) {
            cx = (cx < 0 ? -1 : 1) * (9.5 + sRand() * 3.8);
          } else {
            cy = yF + 14.0 + sRand() * 3.8; // 스크린 상단(y=22.92) 위로 우아하게 부유!
          }
        }
        const hC = 0.55 + sRand() * 0.92;
        dum.position.set(cx, cy, cz);
        dum.rotation.set((sRand() - 0.5) * 0.05, sRand() * Math.PI, (sRand() - 0.5) * 0.05);
        dum.scale.set(1, hC, 1);
        dum.updateMatrix();
        waxInst.setMatrixAt(i, dum.matrix);

        const fyTop = cy + hC * 0.5 + 0.20;
        const fSc = 0.78 + sRand() * 0.52;
        dum.position.set(cx, fyTop, cz);
        dum.rotation.set(0, sRand() * Math.PI, 0);
        dum.scale.set(fSc, fSc, fSc);
        dum.updateMatrix();
        flInstA.setMatrixAt(i, dum.matrix);
        flInstB.setMatrixAt(i, dum.matrix);
      }
      waxInst.instanceMatrix.needsUpdate = true;
      flInstA.instanceMatrix.needsUpdate = true;
      flInstB.instanceMatrix.needsUpdate = true;
      cGrp.add(waxInst, flInstA, flInstB);
      g.add(cGrp);
      this.hogwartsCandleClusters.push({ grp: cGrp, phase: ci * 2.1, spd: 0.72 + ci * 0.14, amp: 0.14 + ci * 0.03 });
    }

    // ── 8. 이중 색온도 실사 물리 조명 (북측 쿨 블루 달빛 vs 중앙·벽면 웜 앰버 촛불·화로!) ──
    const moonWindowLight = new THREE.PointLight(0x74a2ea, 620, 48, 2.0);
    moonWindowLight.position.set(0, yF + 10.5, HALL_Z0 + 5.5);
    g.add(moonWindowLight);
    this.wonderLights.push({ l: moonWindowLight, base: 620, kind: "hogwarts" });

    // 따뜻한 촛불 캐노피 + 벽면 화로 광원 4기 (실시간 미세 일렁임 연결!)
    const warmSpecs = [
      [0,     yF + 8.6, -9.5, 420, 38],
      [0,     yF + 8.6,  8.5, 420, 38],
      [-11.5, yF + 5.2,  1.6, 260, 28],
      [ 11.5, yF + 4.8,  1.6, 360, 30], // 벽난로 강조
    ];
    warmSpecs.forEach(([lx, ly, lz, inten, dist], idx) => {
      const pl = new THREE.PointLight(idx === 3 ? 0xff9238 : 0xffb45c, inten, dist, 2.0);
      pl.position.set(lx, ly, lz);
      g.add(pl);
      this.wonderLights.push({ l: pl, base: inten, kind: "hogwarts" });
      this.hogwartsFireLights.push({ l: pl, base: inten, phase: idx * 1.7 });
    });

    // ── 9. 연회장 전용 고딕 참나무 & 황동 현수 스크린 프레임 (SCREEN_HOGWARTS: 16.8×9.45m, y=18.2, z=-18.80, tilt=0) ──
    // 프레임 백킹(z=-19.22, 전면 -19.10)을 스크린(-18.80)보다 0.30m 확실히 뒤로 이격해 영사 화면 가림 0%!
    const scrH = new THREE.Group();
    scrH.position.set(0, 18.2, -19.22);
    const hBack  = new THREE.Mesh(new THREE.BoxGeometry(17.5, 10.15, 0.24), darkTimberMat);
    const hTopB  = new THREE.Mesh(new THREE.BoxGeometry(17.9, 0.38, 0.42), brassMat); hTopB.position.set(0,  4.92, 0.14);
    const hBotB  = new THREE.Mesh(new THREE.BoxGeometry(17.9, 0.36, 0.42), brassMat); hBotB.position.set(0, -4.92, 0.14);
    const hSideL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 10.2, 0.42), brassMat); hSideL.position.set(-8.58, 0, 0.14);
    const hSideR = new THREE.Mesh(new THREE.BoxGeometry(0.36, 10.2, 0.42), brassMat); hSideR.position.set( 8.58, 0, 0.14);
    for (const chX of [-7.4, 7.4]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 9.2, 8), ironMat);
      chain.position.set(chX, 9.6, 0);
      scrH.add(chain);
    }
    scrH.add(hBack, hTopB, hBotB, hSideL, hSideR);
    g.add(scrH);

    this._optimizeMobileMaterials(g);
    g.visible = !!(this.pal && this.pal.hogwarts);
    this.scene.add(g);
    this.hogwartsGroup = g;
  }

  /* ════════════════════════════════════════════════════════════════════════════
     신 맵 23: 토니 스타크 연구소 (Stark Industries · v272 포토리얼리스틱 전면 재구축)
     - 실사 포토스캔 PBR(vault_concrete / brushed_metal / speaker_grille) 전면 적용
     - 2048px 포토리얼 맨해튼 노을·엠파이어 스테이트 파노라마 스카이라인 + 갓레이 채광
     - 블록 레고 슈트 완전 폐기 -> 정밀 CNC 턴테이블 + 다층 아크 플라즈마 코어 격납 리그 +
       슬롯 트러스 다관절 유압 로봇 암(3기) + 홀 오브 아머 백라이트 CAD 볼트 3기!
     - 좌측 벽 24날 3D 티타늄 스테이터 아크 터빈 챔버 / 우측 실사 다중재질 서버 뱅크 & 공작대
     - 앞·뒤 어느 각도에서도 글자가 뒤집히지 않는 양면 유리 JARVIS 홀로그램 HUD + 매립형 글래스 청사진 피트!
     ════════════════════════════════════════════════════════════════════════════ */
  _buildStarkLabArchitecture() {
    const g = new THREE.Group();
    const yF = LOUNGE_FLOOR_Y; // 10.20m
    const aniso = this.maxAniso;
    const S = "/watchroom/textures/starklab/";
    const C = "/watchroom/textures/cinema/";
    const loadTex = (path, repX = 1, repY = 1, isColor = true) => {
      const t = _pbrLoader.load(path + "?v=" + PBR_TEX_VER);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
      t.anisotropy = aniso;
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    const flAlb   = loadTex(S + "floor_albedo.webp", 7, 10, true);
    const flNrm   = loadTex(S + "floor_normal.webp", 7, 10, false);
    const flRgh   = loadTex(S + "floor_rough.webp",  7, 10, false);
    const wpAlb   = loadTex(S + "wall_panel_albedo.webp", 10, 4, true);
    const wpNrm   = loadTex(S + "wall_panel_normal.webp", 10, 4, false);
    const wpRgh   = loadTex(S + "wall_panel_rough.webp",  10, 4, false);
    const bmAlb   = loadTex(C + "brushed_metal_albedo.webp", 2, 2, true);
    const bmNrm   = loadTex(C + "brushed_metal_normal.webp", 2, 2, false);
    const bmRgh   = loadTex(C + "brushed_metal_rough.webp",  2, 2, false);
    const holoFl  = loadTex(S + "holo_floor.webp",   1, 1,  true);
    holoFl.wrapS = holoFl.wrapT = THREE.ClampToEdgeWrapping;
    const cityTex = loadTex(S + "manhattan_skyline.webp", 1, 1, true);
    cityTex.wrapS = cityTex.wrapT = THREE.ClampToEdgeWrapping;
    const uiTex1  = loadTex(S + "holo_ui_1.webp", 1, 1, true);
    uiTex1.wrapS = uiTex1.wrapT = THREE.ClampToEdgeWrapping;
    const uiTex2  = loadTex(S + "holo_ui_2.webp", 1, 1, true);
    uiTex2.wrapS = uiTex2.wrapT = THREE.ClampToEdgeWrapping;
    const nycGranAlb  = loadTex(S + "nyc_granite_alb.webp",    2.5, 5.0, true);
    const nycGranNrm  = loadTex(S + "nyc_granite_nrm.webp",    2.5, 5.0, false);
    const nycDarkAlb  = loadTex(S + "nyc_darkglass_alb.webp",  2.5, 5.0, true);
    const nycDarkRgh  = loadTex(S + "nyc_darkglass_rgh.webp",  2.5, 5.0, false);
    const nycBronzAlb = loadTex(S + "nyc_bronze_alb.webp",     2.5, 5.0, true);
    const nycBronzNrm = loadTex(S + "nyc_bronze_nrm.webp",     2.5, 5.0, false);
    const nycEmerAlb  = loadTex(S + "nyc_emerald_alb.webp",    2.5, 5.0, true);
    const nycEmerRgh  = loadTex(S + "nyc_emerald_rgh.webp",    2.5, 5.0, false);
    const nycTerrAlb  = loadTex(S + "nyc_terracotta_alb.webp", 2.5, 5.0, true);
    const nycTerrNrm  = loadTex(S + "nyc_terracotta_nrm.webp", 2.5, 5.0, false);
    const nycGroundT  = loadTex(S + "nyc_aerial_ground.webp",  6,   4,   true);
    const helipadTex  = loadTex(S + "helipad_deck.webp",       1,   1,   true);
    helipadTex.wrapS = helipadTex.wrapT = THREE.ClampToEdgeWrapping;
    const srvMeshTex = loadTex(S + "server_mesh.webp", 2, 1, true);
    const plasmaTex  = loadTex(S + "fusion_plasma.webp", 1, 1, true);
    plasmaTex.wrapS = plasmaTex.wrapT = THREE.ClampToEdgeWrapping;
    const spkTex  = loadTex(S + "spark_flare.webp", 1, 1, true);
    spkTex.wrapS = spkTex.wrapT = THREE.ClampToEdgeWrapping;
    const cbTex   = loadTex(S + "carbon_bench.webp", 3, 2, true);
    const vTexs = [
      loadTex(S + "vault_mk85.webp", 1, 1, true),
      loadTex(S + "vault_mk42.webp", 1, 1, true),
      loadTex(S + "vault_wm.webp",   1, 1, true),
    ];
    vTexs.forEach((t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; });

    // ── 실제 포토스캔 기반 하이테크 PBR 머티리얼 ──
    // 실사 폴리싱 콘크리트·에폭시 클리어코트 바닥 + 다크 아노다이징 티타늄 벽체
    const floorMat = new THREE.MeshPhysicalMaterial({
      map: flAlb, normalMap: flNrm, normalScale: new THREE.Vector2(1.10, 1.10),
      roughnessMap: flRgh, roughness: 0.62, color: 0x5c6672, metalness: 0.28,
      clearcoat: 0.72, clearcoatRoughness: 0.22, envMapIntensity: 1.55,
    });
    const wallMat = new THREE.MeshPhysicalMaterial({
      map: wpAlb, normalMap: wpNrm, normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: wpRgh, roughness: 0.64, color: 0x4c5662, metalness: 0.72,
      clearcoat: 0.28, clearcoatRoughness: 0.34, envMapIntensity: 1.25,
    });
    const darkSteelMat = new THREE.MeshPhysicalMaterial({
      map: bmAlb, normalMap: bmNrm, normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: bmRgh, roughness: 0.42, color: 0x1d232b, metalness: 0.88,
      clearcoat: 0.35, clearcoatRoughness: 0.26, envMapIntensity: 1.38,
    });
    const brushedAluMat = new THREE.MeshPhysicalMaterial({
      map: bmAlb, normalMap: bmNrm, normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: bmRgh, roughness: 0.30, color: 0x8d99a6, metalness: 0.92,
      clearcoat: 0.45, clearcoatRoughness: 0.18, envMapIntensity: 1.55,
    });
    const gunmetalArmMat = new THREE.MeshStandardMaterial({
      map: bmAlb, normalMap: bmNrm, normalScale: new THREE.Vector2(0.90, 0.90),
      roughnessMap: bmRgh, roughness: 0.42, color: 0x4e5864, metalness: 0.82, envMapIntensity: 1.22,
    });
    const copperMat = new THREE.MeshStandardMaterial({
      map: bmAlb, normalMap: bmNrm, normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.32, color: 0xb87642, metalness: 0.92, envMapIntensity: 1.35,
    });
    const goldAlloyMat = new THREE.MeshPhysicalMaterial({
      map: bmAlb, normalMap: bmNrm, normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0xc89a48, roughness: 0.24, metalness: 0.92, clearcoat: 0.85, clearcoatRoughness: 0.14, envMapIntensity: 1.50,
    });
    const hotrodRedMat = new THREE.MeshPhysicalMaterial({
      color: 0x7e0d14, roughness: 0.20, metalness: 0.88, clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 1.50,
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      map: cbTex, normalMap: bmNrm, normalScale: new THREE.Vector2(0.4, 0.4),
      color: 0x788490, roughness: 0.44, metalness: 0.36, envMapIntensity: 0.85,
    });
    const smokedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c1a26, transparent: true, opacity: 0.58, roughness: 0.08, metalness: 0.18,
      clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.55,
    });
    const labGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9acae6, transparent: true, opacity: 0.14, roughness: 0.06, metalness: 0.10,
      reflectivity: 0.92, side: THREE.DoubleSide, depthWrite: false,
    });
    const cyanLedMat = new THREE.MeshStandardMaterial({ color: 0x8be2ff, emissive: 0x3ec8ff, emissiveIntensity: 1.35, roughness: 0.2 });
    const amberLedMat = new THREE.MeshStandardMaterial({ color: 0xffc67d, emissive: 0xff9a38, emissiveIntensity: 1.30, roughness: 0.2 });

    const LAB_HW = 17.6;
    const LAB_Z0 = -24.2;
    const LAB_Z1 = 28.8;
    const LAB_LEN = LAB_Z1 - LAB_Z0;
    const LAB_MIDZ = (LAB_Z0 + LAB_Z1) / 2;
    const CEIL_H = 13.8;

    this.starkSpinners = [];
    this.starkArms = [];
    const dynObjs = [];

    // ── 1. 포토스캔 인더스트리얼 콘크리트/스틸 바닥 + 매립형 스모크 글래스 청사진 피트 (16166.jpg!) ──
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(LAB_HW * 2 + 4, LAB_LEN + 2), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, yF, LAB_MIDZ);
    g.add(floor);

    // 중앙 스모크 글래스 바닥 인레이 (평면 파란 스티커 대신 어두운 반사 유리 + 가산 혼합 청사진 라인!)
    const deskZ = 3.2;
    const pitGlass = new THREE.Mesh(new THREE.PlaneGeometry(10.2, 7.8), smokedGlassMat);
    pitGlass.rotation.x = -Math.PI / 2;
    pitGlass.position.set(0, yF + 0.014, deskZ);
    const pitLines = new THREE.Mesh(
      new THREE.PlaneGeometry(10.0, 7.6),
      new THREE.MeshBasicMaterial({ map: holoFl, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    pitLines.rotation.x = -Math.PI / 2;
    pitLines.position.set(0, yF + 0.022, deskZ);
    for (const [fw, fd, fx, fz] of [
      [10.5, 0.24, 0, deskZ - 3.98], [10.5, 0.24, 0, deskZ + 3.98],
      [0.24, 8.2, -5.18, deskZ],     [0.24, 8.2,  5.18, deskZ],
    ]) {
      const fTrim = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.05, fd), darkSteelMat);
      fTrim.position.set(fx, yF + 0.025, fz);
      g.add(fTrim);
    }
    g.add(pitGlass, pitLines);
    dynObjs.push(pitGlass, pitLines);

    // ── 2. 북측 파노라마 역경사 유리 커튼월 + 실제 3D 맨해튼 스카이라인(엠파이어 스테이트 + 85개 3D 마천루 + 노을 스카이돔)! ──
    const skyDomeSt = new THREE.Mesh(
      new THREE.SphereGeometry(320, 36, 20),
      new THREE.MeshBasicMaterial({ map: cityTex, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    skyDomeSt.position.set(0, yF + 14.0, -10.0);
    g.add(skyDomeSt);
    dynObjs.push(skyDomeSt);

    // ★ 실제 촬영 미드타운 맨해튼 5종 파사드 PBR (eqhpzazfmkxf1.jpg 원본 추출!) + 115동 다단 셋백 마천루 + 옥상 HVAC ★
    const nycGranRgh  = loadTex(S + "nyc_granite_rgh.webp",    2.5, 5.0, false);
    const nycBronzRgh = loadTex(S + "nyc_bronze_rgh.webp",     2.5, 5.0, false);
    const nycTerrRgh  = loadTex(S + "nyc_terracotta_rgh.webp", 2.5, 5.0, false);
    const nycMats = [
      new THREE.MeshStandardMaterial({ map: nycGranAlb,  normalMap: nycGranNrm,  normalScale: new THREE.Vector2(0.85, 0.85), roughnessMap: nycGranRgh,  roughness: 1.0, metalness: 0.24, color: 0xebe6de, envMapIntensity: 0.95 }),
      new THREE.MeshStandardMaterial({ map: nycDarkAlb,  roughnessMap: nycDarkRgh, roughness: 1.0, metalness: 0.72, color: 0xd2dae2, envMapIntensity: 1.45 }),
      new THREE.MeshStandardMaterial({ map: nycBronzAlb, normalMap: nycBronzNrm, normalScale: new THREE.Vector2(0.80, 0.80), roughnessMap: nycBronzRgh, roughness: 1.0, metalness: 0.32, color: 0xe8dac8, envMapIntensity: 1.05 }),
      new THREE.MeshStandardMaterial({ map: nycEmerAlb,  roughnessMap: nycEmerRgh, roughness: 1.0, metalness: 0.76, color: 0xc2d6d0, envMapIntensity: 1.50 }),
      new THREE.MeshStandardMaterial({ map: nycTerrAlb,  normalMap: nycTerrNrm,  normalScale: new THREE.Vector2(0.80, 0.80), roughnessMap: nycTerrRgh,  roughness: 1.0, metalness: 0.20, color: 0xe2ccbc, envMapIntensity: 0.85 }),
    ];
    const roofConcreteMat = new THREE.MeshStandardMaterial({ color: 0x767470, roughness: 0.90, metalness: 0.06 });
    const hvacMetalMat    = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.62, metalness: 0.42 });
    const beaconRedMat    = new THREE.MeshBasicMaterial({ color: 0xff3b2c, fog: false });

    // 하부 미드타운 항공 거리/지붕 베이스 플레인 (창문 아래를 내려다볼 때 빈 공간 없이 빽빽한 뉴욕 시가지!)
    const baseYCity = yF - 56.0;
    const nycGround = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 320),
      new THREE.MeshStandardMaterial({ map: nycGroundT, roughness: 0.92, metalness: 0.08, color: 0xb8b2aa })
    );
    nycGround.rotation.x = -Math.PI / 2;
    nycGround.position.set(0, baseYCity, -155.0);
    g.add(nycGround);
    dynObjs.push(nycGround);

    // 5종 실사 파사드 3D 마천루 + 상단 셋백 + 옥상 HVAC 설비 박스 + 안테나 첨탑!
    let cSeed = 77319;
    const cRand = () => { cSeed = (cSeed * 1664525 + 1013904223) >>> 0; return cSeed / 4294967296; };
    const dumC = new THREE.Object3D();
    const tColC = new THREE.Color();
    const box1Geo = new THREE.BoxGeometry(1, 1, 1);

    const towerBuckets = [[], [], [], [], []];
    const roofBoxes = [];
    const hvacBoxes = [];
    const spireList = [];

    // 112개 실제 미드타운 맨해튼 밀도 3D 마천루 생성 (전경 대형 타워 -> 중경 파크애비뉴 -> 원경 스카이라인)
    const nTowers = this.isMobile ? 64 : 112;
    for (let i = 0; i < nTowers; i++) {
      const band = i < 24 ? 0 : (i < 66 ? 1 : 2);
      const bz = -(46 + band * 44 + cRand() * 40);
      const spreadX = 88 + band * 68;
      let bx = (cRand() - 0.5) * spreadX * 2;
      // 스타크 헬리패드 바로 앞 정면 근접 시야만 여유 있게 개방
      if (Math.abs(bx) < 16 && bz > -56) bx += (bx < 0 ? -24 : 24);
      const bw = 11.0 + cRand() * (band === 0 ? 13.0 : 16.0);
      const bd = 10.5 + cRand() * 14.0;
      const bh = 44.0 + cRand() * (band === 0 ? 32.0 : (band === 1 ? 48.0 : 62.0));
      const matIdx = i % 5;
      const shade = 0.82 + cRand() * 0.28;
      towerBuckets[matIdx].push({ x: bx, y: baseYCity + bh * 0.5, z: bz, w: bw, h: bh, d: bd, s: shade });

      // 상단 옥상 콘크리트 패러핏 캡 + 셋백 상층부 (55% 확률로 실제 뉴욕식 2단 셋백!)
      let topY = baseYCity + bh;
      let topW = bw, topD = bd;
      if (cRand() < 0.55) {
        const sh = 6.0 + cRand() * 14.0;
        topW = bw * (0.64 + cRand() * 0.16);
        topD = bd * (0.64 + cRand() * 0.16);
        towerBuckets[matIdx].push({ x: bx, y: topY + sh * 0.5, z: bz, w: topW, h: sh, d: topD, s: shade * 1.04 });
        topY += sh;
      }
      roofBoxes.push({ x: bx, y: topY + 0.45, z: bz, w: topW + 0.35, h: 0.9, d: topD + 0.35 });
      // 옥상 기계실(HVAC 펜트하우스) & 냉각탑 디테일 (eqhpzazfmkxf1.jpg 지붕 디테일!)
      hvacBoxes.push({
        x: bx + (cRand() - 0.5) * topW * 0.28,
        y: topY + 1.85,
        z: bz + (cRand() - 0.5) * topD * 0.28,
        w: Math.max(2.6, topW * 0.36),
        h: 2.2 + cRand() * 2.4,
        d: Math.max(2.6, topD * 0.36),
      });
      if (cRand() < 0.22 && bh > 62) {
        spireList.push({ x: bx, y: topY + 2.8, z: bz, h: 10.0 + cRand() * 14.0 });
      }
    }

    // 5종 파사드별 InstancedMesh 생성 (총 5 Draw Calls로 175+개 다단 마천루 본체 렌더!)
    towerBuckets.forEach((arr, mi) => {
      if (!arr.length) return;
      const im = new THREE.InstancedMesh(box1Geo, nycMats[mi], arr.length);
      arr.forEach((b, k) => {
        dumC.position.set(b.x, b.y, b.z);
        dumC.rotation.set(0, 0, 0);
        dumC.scale.set(b.w, b.h, b.d);
        dumC.updateMatrix();
        im.setMatrixAt(k, dumC.matrix);
        tColC.setRGB(b.s, b.s, b.s);
        im.setColorAt(k, tColC);
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      g.add(im);
      dynObjs.push(im);
    });

    const roofInst = new THREE.InstancedMesh(box1Geo, roofConcreteMat, roofBoxes.length);
    roofBoxes.forEach((r, k) => {
      dumC.position.set(r.x, r.y, r.z); dumC.rotation.set(0, 0, 0); dumC.scale.set(r.w, r.h, r.d); dumC.updateMatrix();
      roofInst.setMatrixAt(k, dumC.matrix);
    });
    roofInst.instanceMatrix.needsUpdate = true;

    const hvacInst = new THREE.InstancedMesh(box1Geo, hvacMetalMat, hvacBoxes.length);
    hvacBoxes.forEach((h, k) => {
      dumC.position.set(h.x, h.y, h.z); dumC.rotation.set(0, 0, 0); dumC.scale.set(h.w, h.h, h.d); dumC.updateMatrix();
      hvacInst.setMatrixAt(k, dumC.matrix);
    });
    hvacInst.instanceMatrix.needsUpdate = true;
    g.add(roofInst, hvacInst);
    dynObjs.push(roofInst, hvacInst);

    if (spireList.length) {
      const spInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.34, 1, 6), hvacMetalMat, spireList.length);
      spireList.forEach((sp, k) => {
        dumC.position.set(sp.x, sp.y + sp.h * 0.5, sp.z); dumC.rotation.set(0, 0, 0); dumC.scale.set(1, sp.h, 1); dumC.updateMatrix();
        spInst.setMatrixAt(k, dumC.matrix);
      });
      spInst.instanceMatrix.needsUpdate = true;
      g.add(spInst);
      dynObjs.push(spInst);
    }

    // ★ 실사 화강암 3D 엠파이어 스테이트 빌딩 (우측 중경 랜드마크!) ★
    const esbGrp = new THREE.Group();
    esbGrp.position.set(28.0, baseYCity, -118.0);
    [
      [20.0, 50.0, 16.0, 25.0],
      [15.2, 24.0, 12.6, 58.0],
      [11.4, 16.0,  9.6, 76.0],
      [ 7.8,  9.5,  6.8, 88.0],
      [ 4.6,  5.5,  4.6, 95.0],
    ].forEach(([w, h, d, cy]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), nycMats[0]);
      m.position.y = cy;
      esbGrp.add(m);
    });
    const esbCrown = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.5, 4.6, 16), hvacMetalMat); esbCrown.position.y = 99.6;
    const esbSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.72, 17.5, 10), brushedAluMat); esbSpire.position.y = 110.2;
    const esbBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), beaconRedMat); esbBeacon.position.y = 119.2;
    esbGrp.add(esbCrown, esbSpire, esbBeacon);
    g.add(esbGrp);
    dynObjs.push(esbGrp);

    // ★ 창밖 바로 아래로 뻗어 나온 어벤져스 타워 캔틸레버 헬리패드 테라스 데크 (eqhpzazfmkxf1.jpg 시그니처!) ★
    const padDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.6, 0.65, 36),
      [darkSteelMat, new THREE.MeshStandardMaterial({ map: helipadTex, roughness: 0.72, metalness: 0.22 }), darkSteelMat]
    );
    padDeck.position.set(0, yF - 0.42, LAB_Z0 - 7.4);
    const padBridge = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.58, 5.2), darkSteelMat);
    padBridge.position.set(0, yF - 0.38, LAB_Z0 - 2.6);
    const padRim = new THREE.Mesh(new THREE.TorusGeometry(7.28, 0.14, 10, 44), brushedAluMat);
    padRim.rotation.x = Math.PI / 2; padRim.position.set(0, yF - 0.08, LAB_Z0 - 7.4);
    g.add(padDeck, padBridge, padRim);
    dynObjs.push(padDeck, padBridge, padRim);

    // 맨해튼 마천루 서측 면을 선명하게 비추는 오후 자연 태양광 (eqhpzazfmkxf1.jpg 실제 입체 음영!)
    const nycSun = new THREE.DirectionalLight(0xfff0da, 2.25);
    nycSun.position.set(-140, 120, -40);
    nycSun.target.position.set(0, yF - 10, -120);
    g.add(nycSun, nycSun.target);
    this.wonderLights.push({ l: nycSun, base: 2.25, kind: "starklab" });

    const sillN = new THREE.Mesh(new THREE.BoxGeometry(LAB_HW * 2, 1.05, 1.3), darkSteelMat);
    sillN.position.set(0, yF + 0.52, LAB_Z0 + 0.45);
    const sillTrim = new THREE.Mesh(new THREE.BoxGeometry(LAB_HW * 2, 0.08, 1.4), brushedAluMat);
    sillTrim.position.set(0, yF + 1.06, LAB_Z0 + 0.45);
    const headN = new THREE.Mesh(new THREE.BoxGeometry(LAB_HW * 2, 1.4, 1.4), darkSteelMat);
    headN.position.set(0, yF + CEIL_H - 0.7, LAB_Z0 - 1.2);
    g.add(sillN, sillTrim, headN);
    for (const mx of [-16.2, -11.4, -6.2, 0, 6.2, 11.4, 16.2]) {
      const mul = new THREE.Mesh(new THREE.BoxGeometry(0.30, CEIL_H + 0.6, 0.56), darkSteelMat);
      mul.position.set(mx, yF + CEIL_H / 2, LAB_Z0 - 0.35);
      mul.rotation.x = 0.11;
      g.add(mul);
    }
    const transN = new THREE.Mesh(new THREE.BoxGeometry(LAB_HW * 2, 0.22, 0.44), darkSteelMat);
    transN.position.set(0, yF + 7.2, LAB_Z0 - 0.35);
    const northGlass = new THREE.Mesh(new THREE.PlaneGeometry(LAB_HW * 2 - 0.6, CEIL_H - 2.0), labGlassMat);
    northGlass.position.set(0, yF + CEIL_H / 2, LAB_Z0 - 0.15);
    northGlass.rotation.x = 0.11;
    g.add(transN, northGlass);
    dynObjs.push(northGlass);

    // 창밖 노을빛 볼류메트릭 갓레이 2줄 (16164.jpg 분위기!)
    const sunShaftMat = new THREE.MeshBasicMaterial({
      color: 0xffd2a0, transparent: true, opacity: 0.036,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.wonderFadeMats.push({ m: sunShaftMat, base: 0.036, kind: "starklab" });
    for (const sxOff of [-10.8, 10.8]) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 18.0), sunShaftMat);
      shaft.position.set(sxOff, yF + 6.2, LAB_Z0 + 5.2);
      shaft.rotation.x = 0.72;
      g.add(shaft);
      dynObjs.push(shaft);
    }

    // ── 3. 좌·우 타이타늄 장갑 벽체 + 2층 유리 메자닌 회랑 + 천장 스카이라이트 루버 ──
    for (const sx of [-1, 1]) {
      const sideWall = new THREE.Mesh(new THREE.PlaneGeometry(LAB_LEN, CEIL_H), wallMat);
      sideWall.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      sideWall.position.set(sx * LAB_HW, yF + CEIL_H / 2, LAB_MIDZ);
      g.add(sideWall);

      const mezDeck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.34, LAB_LEN - 4.0), darkSteelMat);
      mezDeck.position.set(sx * (LAB_HW - 1.7), yF + 6.8, LAB_MIDZ + 1.0);
      const mezEdgeLed = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, LAB_LEN - 4.2), cyanLedMat);
      mezEdgeLed.position.set(sx * (LAB_HW - 3.42), yF + 6.68, LAB_MIDZ + 1.0);
      const mezRailTop = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, LAB_LEN - 4.2), brushedAluMat);
      mezRailTop.position.set(sx * (LAB_HW - 3.35), yF + 7.95, LAB_MIDZ + 1.0);
      const mezGlass = new THREE.Mesh(new THREE.PlaneGeometry(LAB_LEN - 4.2, 1.0), labGlassMat);
      mezGlass.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      mezGlass.position.set(sx * (LAB_HW - 3.35), yF + 7.45, LAB_MIDZ + 1.0);
      g.add(mezDeck, mezEdgeLed, mezRailTop, mezGlass);
      dynObjs.push(mezGlass);

      for (const pz of [-18.5, -9.5, -0.5, 8.5, 17.5, 25.5]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.75, CEIL_H, 0.95), darkSteelMat);
        col.position.set(sx * (LAB_HW - 0.35), yF + CEIL_H / 2, pz);
        g.add(col);
      }
    }

    const ceilSlab = new THREE.Mesh(new THREE.PlaneGeometry(LAB_HW * 2 + 2, LAB_LEN + 2), darkSteelMat);
    ceilSlab.rotation.x = Math.PI / 2;
    ceilSlab.position.set(0, yF + CEIL_H, LAB_MIDZ);
    g.add(ceilSlab);

    const skylightMat = new THREE.MeshBasicMaterial({ color: 0xb4e4f8 });
    for (const sz of [-14.0, -3.5, 7.0, 17.5]) {
      const girder = new THREE.Mesh(new THREE.BoxGeometry(LAB_HW * 2, 0.85, 0.72), darkSteelMat);
      girder.position.set(0, yF + CEIL_H - 0.45, sz - 4.8);
      g.add(girder);
      const skyBay = new THREE.Mesh(new THREE.PlaneGeometry(17.2, 4.2), skylightMat);
      skyBay.rotation.x = Math.PI / 2;
      skyBay.position.set(0, yF + CEIL_H - 0.08, sz);
      g.add(skyBay);
      for (let lx = -7.6; lx <= 7.6; lx += 1.9) {
        const louver = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 4.3), darkSteelMat);
        louver.position.set(lx, yF + CEIL_H - 0.28, sz);
        g.add(louver);
      }
    }
    // 남측 뒷벽 전체 스타크 티타늄 패널 마감 (라운지 출입구 완전 제거)
    const southWallFull = new THREE.Mesh(new THREE.BoxGeometry(LAB_HW * 2, CEIL_H, 0.8), wallMat);
    southWallFull.position.set(0, yF + CEIL_H / 2, LAB_Z1 + 0.35);
    g.add(southWallFull);

    // ── 4. ★ 중앙 히어로 #1: CNC 다층 티타늄 갠트리 + 정밀 아크 플라즈마 격납 코어 + 3기 슬롯 트러스 유압 로봇 암! ★ ──
    const gantryZ = -10.8;
    // 어두운 브러시드 메탈 3단 턴테이블 (눈부신 흰 원판 제거 -> 은은한 얇은 시안 홈 링!)
    const gBase1 = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 4.15, 0.22, 40), darkSteelMat);
    gBase1.position.set(0, yF + 0.11, gantryZ);
    const gBase2 = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.45, 0.16, 40), gunmetalArmMat);
    gBase2.position.set(0, yF + 0.30, gantryZ);
    const gCenter = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.25, 0.08, 36), carbonMat);
    gCenter.position.set(0, yF + 0.40, gantryZ);
    // 얇고 정밀한 리세스드 시안 LED 링 2개
    const gLedOuter = new THREE.Mesh(new THREE.TorusGeometry(3.32, 0.028, 8, 56), cyanLedMat);
    gLedOuter.rotation.x = Math.PI / 2; gLedOuter.position.set(0, yF + 0.38, gantryZ);
    const gLedInner = new THREE.Mesh(new THREE.TorusGeometry(2.18, 0.022, 8, 48), cyanLedMat);
    gLedInner.rotation.x = Math.PI / 2; gLedInner.position.set(0, yF + 0.44, gantryZ);
    g.add(gBase1, gBase2, gCenter, gLedOuter, gLedInner);

    // 턴테이블 외곽 8개 유압 고정 클램프 블록
    for (let ci = 0; ci < 8; ci++) {
      const a = (ci / 8) * Math.PI * 2;
      const clampBlk = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.72), brushedAluMat);
      clampBlk.position.set(Math.cos(a) * 3.55, yF + 0.28, gantryZ + Math.sin(a) * 3.55);
      clampBlk.rotation.y = -a + Math.PI / 2;
      g.add(clampBlk);
    }

    // ★ 로우-프로파일 항공우주급 아크 플라즈마 격납 리그 (상단 y=12.35m로 억제해 뒤쪽 스크린 시야 100% 개방!) ★
    const corePed = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.96, 0.40, 24), darkSteelMat);
    corePed.position.set(0, yF + 0.62, gantryZ);
    const coreGlassCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 1.25, 28, 1, true), labGlassMat);
    coreGlassCyl.position.set(0, yF + 1.42, gantryZ);
    const coreTopCap = new THREE.Mesh(new THREE.CylinderGeometry(1.04, 0.84, 0.24, 24), darkSteelMat);
    coreTopCap.position.set(0, yF + 2.12, gantryZ);
    g.add(corePed, coreGlassCyl, coreTopCap);
    dynObjs.push(coreGlassCyl);
    for (let ri = 0; ri < 4; ri++) {
      const a = (ri / 4) * Math.PI * 2 + Math.PI / 4;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.50, 10), brushedAluMat);
      rod.position.set(Math.cos(a) * 1.02, yF + 1.42, gantryZ + Math.sin(a) * 1.02);
      g.add(rod);
    }
    const gyroGrp = new THREE.Group();
    gyroGrp.position.set(0, yF + 1.42, gantryZ);
    const gyroR1 = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.055, 12, 36), goldAlloyMat);
    const gyroR2 = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.048, 12, 32), copperMat);
    gyroR2.rotation.x = Math.PI / 2;
    const gyroR3 = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.036, 10, 28), brushedAluMat);
    gyroR3.rotation.y = Math.PI / 2;
    const plasmaCore = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 14), cyanLedMat);
    gyroGrp.add(gyroR1, gyroR2, gyroR3, plasmaCore);
    g.add(gyroGrp);
    dynObjs.push(gyroGrp);
    this.starkSpinners.push({ obj: gyroGrp, ry: 0.72, rx: 0.25 });

    // ★ 슬롯 트러스 산업용 KUKA/스타크 다관절 로봇 암 3기 (어두운 건메탈 + 트윈 레일 + 구리 유압 실린더!) ★
    const buildStarkRobotArm = (basePos, isCeiling, baseYaw, phase) => {
      const rootGrp = new THREE.Group();
      rootGrp.position.copy(basePos);
      rootGrp.rotation.y = baseYaw;
      const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.64, 0.56, 18), darkSteelMat);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.05, 8, 24), copperMat);
      collar.rotation.x = Math.PI / 2;
      rootGrp.add(mount, collar);

      const shoulder = new THREE.Group();
      shoulder.position.y = isCeiling ? -0.38 : 0.38;
      rootGrp.add(shoulder);

      const dirY = isCeiling ? -1 : 1;
      const seg1Len = isCeiling ? 4.5 : 2.35;
      // 굵은 흰 상자 대신 트윈 평행 건메탈 레일 + 크로스 브레이스 + 구리 유압 피스톤!
      for (const rx of [-0.15, 0.15]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, seg1Len, 0.26), gunmetalArmMat);
        rail.position.set(rx, dirY * seg1Len * 0.5, 0);
        shoulder.add(rail);
      }
      for (let bi = 1; bi <= 3; bi++) {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.10, 0.16), darkSteelMat);
        cross.position.set(0, dirY * (seg1Len * bi / 4), 0);
        shoulder.add(cross);
      }
      const hydCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, seg1Len * 0.62, 10), copperMat);
      hydCyl.position.set(0, dirY * seg1Len * 0.36, 0.20);
      const hydRod = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, seg1Len * 0.85, 8), brushedAluMat);
      hydRod.position.set(0, dirY * seg1Len * 0.52, 0.20);
      const drum1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.52, 16), darkSteelMat);
      drum1.rotation.z = Math.PI / 2;
      const cap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.56, 12), brushedAluMat);
      cap1.rotation.z = Math.PI / 2;
      shoulder.add(hydCyl, hydRod, drum1, cap1);

      const elbow = new THREE.Group();
      elbow.position.set(0, dirY * seg1Len, 0);
      shoulder.add(elbow);

      const seg2Len = isCeiling ? 3.8 : 2.05;
      const drum2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.44, 14), darkSteelMat);
      drum2.rotation.z = Math.PI / 2;
      const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, seg2Len, 0.20), gunmetalArmMat);
      arm2.position.set(0, dirY * seg2Len * 0.5, 0);
      const hyd2 = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, seg2Len * 0.72, 8), brushedAluMat);
      hyd2.position.set(0, dirY * seg2Len * 0.46, -0.15);
      // 슬림한 정밀 레이저 스캐너/용접 3-핑거 헤드 (거대한 흰 원뿔 삭제!)
      const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.10, 0.28, 12), darkSteelMat);
      wrist.position.set(0, dirY * (seg2Len + 0.12), 0);
      for (let fi = 0; fi < 3; fi++) {
        const fa = (fi / 3) * Math.PI * 2;
        const finger = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.34, 0.045), brushedAluMat);
        finger.position.set(Math.cos(fa) * 0.10, dirY * (seg2Len + 0.34), Math.sin(fa) * 0.10);
        finger.rotation.z = -Math.cos(fa) * 0.25 * dirY;
        elbow.add(finger);
      }
      const emitter = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), cyanLedMat);
      emitter.position.set(0, dirY * (seg2Len + 0.36), 0);
      elbow.add(drum2, arm2, hyd2, wrist, emitter);

      shoulder.rotation.x = isCeiling ? 0.28 : 0.36;
      elbow.rotation.x    = isCeiling ? -0.72 : 0.96;
      g.add(rootGrp);
      dynObjs.push(rootGrp);
      this.starkArms.push({ shoulder, elbow, baseS: shoulder.rotation.x, baseE: elbow.rotation.x, phase });
    };

    // 로봇 암 3기를 중앙 스크린 시야 밖(좌·우 외곽 & 우측 거더)으로 배치해 스크린 가림 0%!
    buildStarkRobotArm(new THREE.Vector3(10.6, yF + CEIL_H - 0.55, gantryZ + 0.6), true,  -0.55, 0.0);
    buildStarkRobotArm(new THREE.Vector3(-8.8, yF + 0.28,          gantryZ + 1.2), false,  1.15, 1.8);
    buildStarkRobotArm(new THREE.Vector3( 8.8, yF + 0.28,          gantryZ + 1.0), false, -1.18, 3.6);

    const weldFlare = new THREE.Sprite(new THREE.SpriteMaterial({
      map: spkTex, color: 0xa6ecff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    weldFlare.position.set(0.0, yF + 1.44, gantryZ + 0.28);
    weldFlare.scale.set(2.0, 1.15, 1);
    g.add(weldFlare);
    dynObjs.push(weldFlare);
    this.starkWeldFlare = weldFlare;

    // ── 5. 중앙 히어로 #2: 홀로그램 설계 테이블 + 앞·뒤 절대 안 뒤집히는 양면 유리 JARVIS HUD! (source 68 수정!) ──
    const deskPed = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.90, 1.30), darkSteelMat);
    deskPed.position.set(0, yF + 0.45, deskZ);
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.09, 2.35), carbonMat);
    deskTop.position.set(0, yF + 0.94, deskZ);
    const deskRim = new THREE.Mesh(new THREE.BoxGeometry(5.88, 0.04, 2.42), brushedAluMat);
    deskRim.position.set(0, yF + 0.96, deskZ);
    const deskGlass = new THREE.Mesh(new THREE.PlaneGeometry(5.3, 1.95), smokedGlassMat);
    deskGlass.rotation.x = -Math.PI / 2; deskGlass.position.set(0, yF + 1.00, deskZ);
    const deskLines = new THREE.Mesh(
      new THREE.PlaneGeometry(5.1, 1.85),
      new THREE.MeshBasicMaterial({ map: holoFl, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    deskLines.rotation.x = -Math.PI / 2; deskLines.position.set(0, yF + 1.01, deskZ);
    g.add(deskPed, deskTop, deskRim, deskGlass, deskLines);
    dynObjs.push(deskGlass, deskLines);

    // 테이블 상부 로우-프로파일 홀로그램 궤도(y=11.55m — 착석 시야선 아래로 완전히 낮춰 스크린 가림 0%!)
    const holoProjCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.30, 0.72, 28, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x3ec8ff, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    holoProjCone.position.set(0, yF + 1.38, deskZ);
    g.add(holoProjCone);
    dynObjs.push(holoProjCone);

    const holoOrbitGrp = new THREE.Group();
    holoOrbitGrp.position.set(0, yF + 1.52, deskZ);
    const hRingMat = new THREE.MeshBasicMaterial({ color: 0x62e2ff, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false });
    const hR1 = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.010, 8, 48), hRingMat); hR1.rotation.x = Math.PI / 2;
    const hR2 = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.008, 8, 40), hRingMat); hR2.rotation.x = Math.PI / 3;
    const hR3 = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.012, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffb252, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false }));
    hR3.rotation.y = Math.PI / 4;
    holoOrbitGrp.add(hR1, hR2, hR3);
    g.add(holoOrbitGrp);
    dynObjs.push(holoOrbitGrp);
    this.starkSpinners.push({ obj: holoOrbitGrp, ry: 0.38, rx: 0.08 });

    // 양면 정방향 투명 유리 JARVIS HUD 패널 (좌·우 외곽 x=±6.2로 넓게 배치해 중앙 스크린 시야 100% 개방!)
    const buildReadableHoloPanel = (w, h, tex, pos, ry) => {
      const pg = new THREE.Group();
      pg.position.set(pos[0], pos[1], pos[2]);
      pg.rotation.y = ry;
      const matF = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide });
      const frontP = new THREE.Mesh(new THREE.PlaneGeometry(w, h), matF);
      frontP.position.z = 0.012;
      const backP = new THREE.Mesh(new THREE.PlaneGeometry(w, h), matF);
      backP.position.z = -0.012;
      backP.rotation.y = Math.PI;
      const glassB = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.06, h + 0.06), labGlassMat);
      pg.add(glassB, frontP, backP);
      g.add(pg);
      dynObjs.push(pg);
    };
    buildReadableHoloPanel(3.4, 1.70, uiTex1, [-6.4, yF + 2.05, deskZ - 0.6],  0.52);
    buildReadableHoloPanel(3.4, 1.70, uiTex2, [ 6.4, yF + 2.05, deskZ - 0.6], -0.52);

    // ── 6. 좌측 벽 (x = -17.0m): ★ 실제 토카막(Tokamak) · 스타크 아크 핵융합 원자로 격납 챔버 ★ ──
    const arcZ = -12.0;
    const fxW = -LAB_HW;
    const fyC = yF + 3.55;

    // 1) 깊은 다단 압력 격벽 하우징 + 28개 실물 3D 육각 볼트 플랜지 (나무 막대기 0%!)
    const fusBack = new THREE.Mesh(new THREE.CylinderGeometry(2.95, 2.95, 0.25, 40), new THREE.MeshBasicMaterial({ color: 0x03070e }));
    fusBack.rotation.z = Math.PI / 2; fusBack.position.set(fxW + 0.14, fyC, arcZ);

    // LatheGeometry 정밀 절삭 원자로 압력 베젤 슈라우드
    const shroudPts = [
      new THREE.Vector2(3.38, 0.00), new THREE.Vector2(3.38, 0.56),
      new THREE.Vector2(3.12, 0.72), new THREE.Vector2(2.78, 0.70),
      new THREE.Vector2(2.58, 0.42), new THREE.Vector2(2.58, 0.04),
    ];
    const fusShroud = new THREE.Mesh(new THREE.LatheGeometry(shroudPts, 44), darkSteelMat);
    fusShroud.rotation.z = -Math.PI / 2;
    fusShroud.position.set(fxW + 0.08, fyC, arcZ);

    const innerShroudPts = [
      new THREE.Vector2(1.22, 0.05), new THREE.Vector2(1.22, 0.58),
      new THREE.Vector2(1.06, 0.76), new THREE.Vector2(0.76, 0.76),
      new THREE.Vector2(0.62, 0.56), new THREE.Vector2(0.62, 0.10),
    ];
    const fusHub = new THREE.Mesh(new THREE.LatheGeometry(innerShroudPts, 36), gunmetalArmMat);
    fusHub.rotation.z = -Math.PI / 2;
    fusHub.position.set(fxW + 0.14, fyC, arcZ);

    // 28개 외곽 압력 플랜지 3D 볼트 (InstancedMesh)
    const boltInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.065, 0.065, 0.18, 6), brushedAluMat, 28);
    const dumF = new THREE.Object3D();
    for (let bi = 0; bi < 28; bi++) {
      const a = (bi / 28) * Math.PI * 2;
      dumF.position.set(fxW + 0.68, fyC + Math.sin(a) * 3.16, arcZ + Math.cos(a) * 3.16);
      dumF.rotation.set(0, 0, Math.PI / 2);
      dumF.scale.set(1, 1, 1);
      dumF.updateMatrix();
      boltInst.setMatrixAt(bi, dumF.matrix);
    }
    boltInst.instanceMatrix.needsUpdate = true;
    g.add(fusBack, fusShroud, fusHub, boltInst);

    // 2) ★ 12기 실제 3D 토로이달 자기장(TF) 전자석 코일 (토러스 고리를 감싸는 진짜 토카막 초전도 코일!) ★
    const plasmaTorusR = 1.88;
    const tfCoilGeo = new THREE.TorusGeometry(0.56, 0.115, 12, 24);
    const tfCopperGeo = new THREE.TorusGeometry(0.56, 0.085, 10, 24);
    for (let ci = 0; ci < 12; ci++) {
      const a = (ci / 12) * Math.PI * 2;
      const coilGrp = new THREE.Group();
      coilGrp.position.set(fxW + 0.48, fyC + Math.sin(a) * plasmaTorusR, arcZ + Math.cos(a) * plasmaTorusR);
      coilGrp.rotation.x = -a;
      // 바깥쪽 다크 티타늄 코일 클램프 + 양옆 구리 초전도 권선
      const cCase = new THREE.Mesh(tfCoilGeo, darkSteelMat);
      cCase.rotation.x = Math.PI / 2;
      const cWindL = new THREE.Mesh(tfCopperGeo, copperMat);
      cWindL.rotation.x = Math.PI / 2; cWindL.position.z = -0.14;
      const cWindR = new THREE.Mesh(tfCopperGeo, copperMat);
      cWindR.rotation.x = Math.PI / 2; cWindR.position.z =  0.14;
      coilGrp.add(cCase, cWindL, cWindR);
      g.add(coilGrp);
    }

    // 3) 다층 체렌코프 플라즈마 토러스 코어 + 회전 자기장 링 + 내열 석영 유리 격납 돔!
    const plasmaTube = new THREE.Mesh(
      new THREE.TorusGeometry(plasmaTorusR, 0.24, 16, 48),
      new THREE.MeshBasicMaterial({ color: 0x62dcff, transparent: true, opacity: 0.88 })
    );
    plasmaTube.rotation.y = Math.PI / 2;
    plasmaTube.position.set(fxW + 0.46, fyC, arcZ);

    const plasmaHaloDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 5.6),
      new THREE.MeshBasicMaterial({ map: plasmaTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    plasmaHaloDisc.rotation.y = Math.PI / 2;
    plasmaHaloDisc.position.set(fxW + 0.56, fyC, arcZ);
    this.starkSpinners.push({ obj: plasmaHaloDisc, rxSpin: 0.55 });

    const centerEmitter = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 14), new THREE.MeshBasicMaterial({ color: 0xc2f6ff }));
    centerEmitter.scale.set(0.35, 1.0, 1.0);
    centerEmitter.position.set(fxW + 0.62, fyC, arcZ);

    // 전면 내열 강화유리 방호 창 + 4개 중량 초전도 냉각수 파이프 도관 (벽면 따라 바닥/천장 연결!)
    const fusGlass = new THREE.Mesh(new THREE.CircleGeometry(2.68, 36), labGlassMat);
    fusGlass.rotation.y = Math.PI / 2;
    fusGlass.position.set(fxW + 0.86, fyC, arcZ);
    g.add(plasmaTube, plasmaHaloDisc, centerEmitter, fusGlass);
    dynObjs.push(plasmaTube, plasmaHaloDisc, fusGlass);

    for (const [pzOff, pyLen, pyMid] of [
      [-1.35, 3.6, yF + 1.8], [1.35, 3.6, yF + 1.8],
      [-1.10, 4.4, yF + 8.4], [1.10, 4.4, yF + 8.4],
    ]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, pyLen, 12), gunmetalArmMat);
      pipe.position.set(fxW + 0.36, pyMid, arcZ + pzOff);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.18, 12), copperMat);
      collar.position.set(fxW + 0.36, pyMid + (pyMid < fyC ? 0.9 : -0.9), arcZ + pzOff);
      g.add(pipe, collar);
    }

    // 홀 오브 아머 3기: 레고 슈트 완전 삭제 -> 정밀 티타늄 볼트 + 백라이트 CAD 아머 홀로그램 + 매끈한 헬멧 흉상!
    [-1.2, 4.4, 10.0].forEach((az, ai) => {
      const bayX = -LAB_HW + 1.35;
      const bBack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.5, 3.1), darkSteelMat); bBack.position.set(bayX - 1.15, yF + 2.25, az);
      const bDivL = new THREE.Mesh(new THREE.BoxGeometry(2.3, 4.5, 0.16), darkSteelMat); bDivL.position.set(bayX - 0.1, yF + 2.25, az - 1.52);
      const bDivR = new THREE.Mesh(new THREE.BoxGeometry(2.3, 4.5, 0.16), darkSteelMat); bDivR.position.set(bayX - 0.1, yF + 2.25, az + 1.52);
      const bBot  = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.34, 3.1), darkSteelMat); bBot.position.set(bayX, yF + 0.17, az);
      const bTop  = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.32, 3.1), darkSteelMat); bTop.position.set(bayX, yF + 4.38, az);
      const bLed  = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 2.7), ai === 1 ? amberLedMat : cyanLedMat);
      bLed.position.set(bayX + 0.85, yF + 4.22, az);
      const bGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.85, 3.92), labGlassMat);
      bGlass.rotation.y = Math.PI / 2; bGlass.position.set(bayX + 1.12, yF + 2.28, az);
      // 백라이트 정밀 CAD 아머 홀로그램 스키매틱 패널
      const cadPl = new THREE.Mesh(
        new THREE.PlaneGeometry(1.95, 3.72),
        new THREE.MeshBasicMaterial({ map: vTexs[ai], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      );
      cadPl.rotation.y = Math.PI / 2;
      cadPl.position.set(bayX - 0.25, yF + 2.25, az);
      // 하단 정밀 티타늄 원형 아크 베이스 플랫폼
      const pDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.86, 0.14, 24), brushedAluMat);
      pDisc.position.set(bayX + 0.1, yF + 0.40, az);
      const pRing = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.018, 8, 32), ai === 1 ? amberLedMat : cyanLedMat);
      pRing.rotation.x = Math.PI / 2; pRing.position.set(bayX + 0.1, yF + 0.47, az);
      g.add(bBack, bDivL, bDivR, bBot, bTop, bLed, bGlass, cadPl, pDisc, pRing);
      dynObjs.push(bGlass, cadPl);
    });

    // ── 7. 우측 벽 (x = +17.0m): ★ 실제 3D 매립형 엔터프라이즈 JARVIS 데이터센터 서버 캐비닛 6기 (16165.jpg!) ★ ──
    const srvMeshMat = new THREE.MeshStandardMaterial({
      map: srvMeshTex, normalMap: bmNrm, normalScale: new THREE.Vector2(0.8, 0.8),
      color: 0x626e7a, roughness: 0.48, metalness: 0.72, envMapIntensity: 0.9,
    });
    const emeraldLedMat = new THREE.MeshBasicMaterial({ color: 0x38e898 });
    const rackZs = [-14.8, -12.8, -10.8, -8.8, -6.8, -4.8];
    const rackX = LAB_HW - 0.82;

    // 6개 독립 캐비닛 외곽 프레임 + 내부 깊은 리세스 백플레인 + 상단 오버헤드 케이블 사다리!
    const rackBack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.2, 12.2), darkSteelMat);
    rackBack.position.set(LAB_HW - 0.14, yF + 2.6, -9.8);
    const rackTopTray = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.22, 12.4), darkSteelMat);
    rackTopTray.position.set(rackX, yF + 5.26, -9.8);
    // 상단 오버헤드 케이블 트레이 & 4줄 수평 광섬유 케이블 번들 (실사 데이터센터 디테일!)
    for (let ci = 0; ci < 4; ci++) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 12.4, 8), ci === 1 ? cyanLedMat : darkSteelMat);
      cable.rotation.x = Math.PI / 2;
      cable.position.set(rackX - 0.35 + ci * 0.22, yF + 5.44, -9.8);
      g.add(cable);
    }
    g.add(rackBack, rackTopTray);

    // 3D 돌출 엔터프라이즈 1U/2U/4U 서버 블레이드 섀시 + 브러시드 래치 + 미세 상태 LED (InstancedMesh 통합!)
    const bladeGeo = new THREE.BoxGeometry(1.05, 0.21, 1.56);
    const latchGeo = new THREE.BoxGeometry(0.05, 0.14, 0.08);
    const ledDotGeo = new THREE.BoxGeometry(0.03, 0.025, 0.025);
    const bladesPerRack = 17;
    const totalBlades = rackZs.length * bladesPerRack;
    const bladeInst = new THREE.InstancedMesh(bladeGeo, srvMeshMat, totalBlades);
    const latchInst = new THREE.InstancedMesh(latchGeo, brushedAluMat, totalBlades * 2);
    const ledGrnInst = new THREE.InstancedMesh(ledDotGeo, emeraldLedMat, totalBlades);
    const ledCynInst = new THREE.InstancedMesh(ledDotGeo, cyanLedMat, totalBlades);
    const dumS = new THREE.Object3D();
    let bIdx = 0, lIdx = 0;
    let sSeed = 41923;
    const sRnd = () => { sSeed = (sSeed * 1664525 + 1013904223) >>> 0; return sSeed / 4294967296; };

    rackZs.forEach((rz, ri) => {
      // 각 캐비닛 좌/우 중량 알루미늄 수직 기둥 + 하단 통풍 플린스 + 상단 브러시드 헤더
      const divWall = new THREE.Mesh(new THREE.BoxGeometry(1.48, 5.2, 0.14), darkSteelMat);
      divWall.position.set(rackX, yF + 2.6, rz - 0.98);
      const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 5.25, 0.14), brushedAluMat);
      frontPost.position.set(LAB_HW - 1.54, yF + 2.62, rz - 0.98);
      // 캐비닛 내부 세로 광학 냉각 바 (16165.jpg의 은은한 에메랄드/시안 유리 내부 발광!)
      const coolBar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 4.7, 0.05), ri % 2 === 0 ? emeraldLedMat : cyanLedMat);
      coolBar.position.set(LAB_HW - 1.40, yF + 2.65, rz + 0.84);
      // 캐비닛 개별 강화 스모크 글래스 도어 + 수직 손잡이
      const gDoor = new THREE.Mesh(new THREE.PlaneGeometry(1.78, 4.88), labGlassMat);
      gDoor.rotation.y = -Math.PI / 2;
      gDoor.position.set(LAB_HW - 1.57, yF + 2.62, rz);
      const dHandle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.65, 0.04), brushedAluMat);
      dHandle.position.set(LAB_HW - 1.61, yF + 2.45, rz + 0.72);
      g.add(divWall, frontPost, coolBar, gDoor, dHandle);
      dynObjs.push(gDoor);

      // 캐비닛 내부 실제 3D 돌출 서버 블레이드 17단 배치 (깊이·높이 미세 변화로 진짜 하드웨어 입체감!)
      for (let u = 0; u < bladesPerRack; u++) {
        const by = yF + 0.36 + u * 0.275;
        const depthJit = (u % 5 === 0) ? -0.06 : ((u % 3 === 0) ? 0.03 : 0.0);
        const hScale   = (u % 6 === 2) ? 1.25 : 0.94;
        dumS.position.set(rackX + 0.06 + depthJit, by, rz);
        dumS.rotation.set(0, 0, 0);
        dumS.scale.set(1, hScale, 1);
        dumS.updateMatrix();
        bladeInst.setMatrixAt(bIdx, dumS.matrix);

        // 좌/우 실버 랙 마운트 이어 래치
        for (const ls of [-0.74, 0.74]) {
          dumS.position.set(LAB_HW - 1.32 + depthJit, by, rz + ls);
          dumS.scale.set(1, 1, 1);
          dumS.updateMatrix();
          latchInst.setMatrixAt(lIdx++, dumS.matrix);
        }
        // 정밀 초소형 2.5cm 상태 LED (불규칙하게 점등)
        const onG = sRnd() < 0.68 ? 1 : 0;
        const onC = sRnd() < 0.45 ? 1 : 0;
        dumS.position.set(LAB_HW - 1.33 + depthJit, by + 0.02, rz - 0.58 + (u % 3) * 0.05);
        dumS.scale.setScalar(onG);
        dumS.updateMatrix();
        ledGrnInst.setMatrixAt(bIdx, dumS.matrix);

        dumS.position.set(LAB_HW - 1.33 + depthJit, by - 0.02, rz + 0.52 - (u % 2) * 0.05);
        dumS.scale.setScalar(onC);
        dumS.updateMatrix();
        ledCynInst.setMatrixAt(bIdx, dumS.matrix);
        bIdx++;
      }
    });
    // 우측 끝 마감 측벽
    const endWall = new THREE.Mesh(new THREE.BoxGeometry(1.48, 5.2, 0.14), darkSteelMat);
    endWall.position.set(rackX, yF + 2.6, -3.82);
    const endPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 5.25, 0.14), brushedAluMat);
    endPost.position.set(LAB_HW - 1.54, yF + 2.62, -3.82);
    bladeInst.instanceMatrix.needsUpdate = true;
    latchInst.instanceMatrix.needsUpdate = true;
    ledGrnInst.instanceMatrix.needsUpdate = true;
    ledCynInst.instanceMatrix.needsUpdate = true;
    g.add(endWall, endPost, bladeInst, latchInst, ledGrnInst, ledCynInst);

    // 우측 스타크 공작 작업대 (카본 상판 + 스틸 서랍 + 블루 에너지 코어 튜브 + 양면 커브드 HUD)
    const wbTop = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.12, 11.4), carbonMat);
    wbTop.position.set(LAB_HW - 1.55, yF + 1.02, 7.2);
    const wbBase = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.96, 11.0), darkSteelMat);
    wbBase.position.set(LAB_HW - 1.45, yF + 0.48, 7.2);
    g.add(wbTop, wbBase);

    // 작업대 위 정밀 블루 아크 에너지 튜브 격납장치 (16167.jpg 우측 하단!)
    const eCradleL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 0.22), darkSteelMat); eCradleL.position.set(LAB_HW - 1.55, yF + 1.30, 5.8);
    const eCradleR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 0.22), darkSteelMat); eCradleR.position.set(LAB_HW - 1.55, yF + 1.30, 8.2);
    const eTubeGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.25, 18), labGlassMat);
    eTubeGlass.rotation.x = Math.PI / 2; eTubeGlass.position.set(LAB_HW - 1.55, yF + 1.36, 7.0);
    const eTubeCore = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.05, 14), cyanLedMat);
    eTubeCore.rotation.x = Math.PI / 2; eTubeCore.position.set(LAB_HW - 1.55, yF + 1.36, 7.0);
    // 작업대 위 조각된 매끈한 마크-85 헬멧 (LatheGeometry + 골드 바이저 — 네모 블록 0%!)
    const helmPts = [
      new THREE.Vector2(0.00, 0.00), new THREE.Vector2(0.14, 0.03),
      new THREE.Vector2(0.17, 0.14), new THREE.Vector2(0.18, 0.26),
      new THREE.Vector2(0.15, 0.36), new THREE.Vector2(0.08, 0.41), new THREE.Vector2(0.00, 0.42),
    ];
    const helmGeo = new THREE.LatheGeometry(helmPts, 20);
    for (const hz of [3.8, 10.2]) {
      const hPed = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.20, 0.14, 16), brushedAluMat);
      hPed.position.set(LAB_HW - 1.55, yF + 1.15, hz);
      const hDom = new THREE.Mesh(helmGeo, hotrodRedMat);
      hDom.scale.set(0.92, 1.0, 1.08);
      hDom.position.set(LAB_HW - 1.55, yF + 1.22, hz);
      const hVis = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.145, 0.24, 16, 1, true, -0.75, 1.5), goldAlloyMat);
      hVis.position.set(LAB_HW - 1.58, yF + 1.40, hz);
      hVis.rotation.y = -Math.PI / 2;
      g.add(hPed, hDom, hVis);
    }
    g.add(eCradleL, eCradleR, eTubeGlass, eTubeCore);
    dynObjs.push(eTubeGlass);

    buildReadableHoloPanel(3.4, 1.65, uiTex2, [LAB_HW - 1.85, yF + 2.30, 7.0], -Math.PI / 2);

    // ── 8. 착석용 32석 어벤져스 타워 랩 체어 ──
    const dum = new THREE.Object3D();
    const slSpec = SEAT_LAYOUTS.starklab;
    const slCnt = (slSpec.rows || 4) * (slSpec.cols || 8);
    const lcBase = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.26, 0.28, 0.06, 12), brushedAluMat, slCnt);
    const lcStem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.44, 8),  brushedAluMat, slCnt);
    const lcSeat = new THREE.InstancedMesh(new THREE.BoxGeometry(0.54, 0.10, 0.50),          darkSteelMat,  slCnt);
    const lcBack = new THREE.InstancedMesh(new THREE.BoxGeometry(0.52, 0.52, 0.09),          darkSteelMat,  slCnt);
    for (let i = 0; i < slCnt; i++) {
      const sp = buildSeatPoseForTheme(i, "starklab");
      dum.rotation.set(0, 0, 0); dum.scale.set(1, 1, 1);
      dum.position.set(sp.x, yF + 0.03, sp.z); dum.updateMatrix(); lcBase.setMatrixAt(i, dum.matrix);
      dum.position.set(sp.x, yF + 0.25, sp.z); dum.updateMatrix(); lcStem.setMatrixAt(i, dum.matrix);
      dum.position.set(sp.x, yF + 0.48, sp.z); dum.updateMatrix(); lcSeat.setMatrixAt(i, dum.matrix);
      dum.position.set(sp.x, yF + 0.78, sp.z + 0.22); dum.rotation.set(-0.12, 0, 0); dum.updateMatrix(); lcBack.setMatrixAt(i, dum.matrix);
    }
    lcBase.instanceMatrix.needsUpdate = true; lcStem.instanceMatrix.needsUpdate = true;
    lcSeat.instanceMatrix.needsUpdate = true; lcBack.instanceMatrix.needsUpdate = true;
    g.add(lcBase, lcStem, lcSeat, lcBack);

    // ── 9. 물리 역제곱(decay=2.0) 시네마틱 조명 (과노출 0% · 따뜻한 맨해튼 노을빛 + 정밀 시안 악센트!) ──
    const holoKeyL = new THREE.PointLight(0x4cc4f4, 155, 24, 2.0);
    holoKeyL.position.set(0, yF + 2.8, deskZ);
    const gantryWeldL = new THREE.PointLight(0x78d8ff, 210, 24, 2.0);
    gantryWeldL.position.set(0.0, yF + 2.5, gantryZ + 0.9);
    this.starkWeldLight = gantryWeldL;
    const arcWallL = new THREE.PointLight(0xffd29a, 180, 24, 2.0);
    arcWallL.position.set(-LAB_HW + 2.8, yF + 3.5, arcZ);
    const sunsetWindowL = new THREE.PointLight(0xffae66, 390, 46, 2.0);
    sunsetWindowL.position.set(0, yF + 6.8, LAB_Z0 + 4.2);
    const skylightFill = new THREE.PointLight(0xdce8f4, 165, 36, 2.0);
    skylightFill.position.set(0, yF + CEIL_H - 1.8, 10.5);
    g.add(holoKeyL, gantryWeldL, arcWallL, sunsetWindowL, skylightFill);
    this.wonderLights.push(
      { l: holoKeyL,      base: 260, kind: "starklab" },
      { l: gantryWeldL,   base: 340, kind: "starklab" },
      { l: arcWallL,      base: 220, kind: "starklab" },
      { l: sunsetWindowL, base: 520, kind: "starklab" },
      { l: skylightFill,  base: 260, kind: "starklab" },
    );

    // ── 10. 스타크 연구소 전용 티타늄 & 시안 LED 현수 시네마 프레임 (SCREEN_STARKLAB: 16.0×9.0m, y=17.6, z=-18.40, tilt=0) ──
    // 프레임 백킹(z=-18.82, 전면 -18.71)을 스크린(-18.40)보다 0.31m 뒤로 이격해 영사 화면 가림 0%!
    const scrS = new THREE.Group();
    scrS.position.set(0, 17.6, -18.82);
    const sBack  = new THREE.Mesh(new THREE.BoxGeometry(16.6, 9.6, 0.22), darkSteelMat);
    const sTopB  = new THREE.Mesh(new THREE.BoxGeometry(16.9, 0.28, 0.38), brushedAluMat); sTopB.position.set(0,  4.66, 0.14);
    const sBotB  = new THREE.Mesh(new THREE.BoxGeometry(16.9, 0.28, 0.38), brushedAluMat); sBotB.position.set(0, -4.66, 0.14);
    const sSideL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 9.6, 0.38), brushedAluMat);  sSideL.position.set(-8.16, 0, 0.14);
    const sSideR = new THREE.Mesh(new THREE.BoxGeometry(0.28, 9.6, 0.38), brushedAluMat);  sSideR.position.set( 8.16, 0, 0.14);
    const sLedB  = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.05, 0.42), cyanLedMat);    sLedB.position.set(0, -4.66, 0.18);
    for (const sxB of [-6.8, 6.8]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 8), darkSteelMat);
      arm.position.set(sxB, 6.3, 0);
      scrS.add(arm);
    }
    scrS.add(sBack, sTopB, sBotB, sSideL, sSideR, sLedB);
    g.add(scrS);

    this._optimizeMobileMaterials(g);
    batchStaticGroup(g, dynObjs);
    g.visible = !!(this.pal && this.pal.starklab);
    this.scene.add(g);
    this.starklabGroup = g;
  }

  /* ════════════════════════════════════════════════════════════════════════════
     신 맵 24: 잭 래빗 슬림스 (Jack Rabbit Slim's · 펄프 픽션 1994 35mm 포토리얼리스틱)
     - 중앙 원형 45-RPM 스피도미터 다이얼 트위스트 콘테스트 무대 + 붉은 네온 단차 테두리 + 텅스텐 핀스팟
     - 미드센추리 구기(Googie) 미드나잇 블루 박공 천장 + 원반 펜던트 조명 + 블루 네온 코브
     - 체리 레드 원목 후면 벽 + 백라이트 밀키 화이트 바 미러 & 42병 컬러 유리 리큐어 보틀 + 크롬 바스툴
     - 코발트 블루 "Cocktails" 네온 + 3D 크롬 아토믹 스푸트니크 샹들리에 + "ICE CREAM"·밀크셰이크 네온
     - 좌·우 1950년대 캘리포니아 자연석 필드스톤 석벽
     - 6대의 곡면 클리어코트 1950s 클래식 오픈카 다이닝 부스(민트 캐딜락 · 체리 레드 · 터쿼이즈 · 크림) +
       주름 비닐 시트 · 접힌 컨버터블 소프트탑 · 케첩/머스터드/5달러 밀크셰이크 테이블!
     ════════════════════════════════════════════════════════════════════════════ */
  _buildJackRabbitArchitecture() {
    const g = new THREE.Group();
    const yF = LOUNGE_FLOOR_Y; // 10.20m
    const aniso = this.maxAniso;
    const J = "/watchroom/textures/jackrabbit/";
    const C = "/watchroom/textures/cinema/";
    const loadTex = (path, repX = 1, repY = 1, isColor = true) => {
      const t = _pbrLoader.load(path + "?v=" + PBR_TEX_VER);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repX, repY);
      t.anisotropy = aniso;
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    const dialAlb   = loadTex(J + "stage_dial_albedo.webp", 1, 1, true);
    dialAlb.wrapS = dialAlb.wrapT = THREE.ClampToEdgeWrapping;
    const dialRgh   = loadTex(J + "stage_dial_rough.webp", 1, 1, false);
    dialRgh.wrapS = dialRgh.wrapT = THREE.ClampToEdgeWrapping;
    const dfAlb     = loadTex(J + "diner_floor_albedo.webp", 12, 16, true);
    const dfRgh     = loadTex(J + "diner_floor_rough.webp",  12, 16, false);
    const fsAlb     = loadTex(J + "fieldstone_albedo.webp", 10, 2.6, true);
    const fsNrm     = loadTex(J + "fieldstone_normal.webp", 10, 2.6, false);
    const fsRgh     = loadTex(J + "fieldstone_rough.webp",  10, 2.6, false);
    const rwAlb     = loadTex(J + "red_wood_albedo.webp", 6, 1.5, true);
    const rwNrm     = loadTex(J + "red_wood_normal.webp", 6, 1.5, false);
    const vnNrm     = loadTex(J + "vinyl_tuck_normal.webp", 1, 1, false);
    const vnRgh     = loadTex(J + "vinyl_tuck_rough.webp",  1, 1, false);
    const bmNrm     = loadTex(C + "brushed_metal_normal.webp", 2, 2, false);

    const nCocktTex = loadTex(J + "neon_cocktails.webp", 1, 1, true);
    const nIceTex   = loadTex(J + "neon_icecream.webp",  1, 1, true);
    const nShakeTex = loadTex(J + "neon_milkshake.webp", 1, 1, true);
    const nJrsTex   = loadTex(J + "neon_jrs.webp",       1, 1, true);
    const cadGrille = loadTex(J + "cadillac_grille.webp", 1, 1, true);
    const poster1T  = loadTex(J + "poster_50s_1.webp",   1, 1, true);
    const poster2T  = loadTex(J + "poster_50s_2.webp",   1, 1, true);
    [nCocktTex, nIceTex, nShakeTex, nJrsTex, cadGrille, poster1T, poster2T].forEach((t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; });

    // ── 포토리얼 1994 35mm 다이너 PBR 재질 ──
    const dinerFloorMat = new THREE.MeshStandardMaterial({
      map: dfAlb, roughnessMap: dfRgh, roughness: 0.72, color: 0xb09896, metalness: 0.14, envMapIntensity: 0.92,
    });
    const stageDialMat = new THREE.MeshStandardMaterial({
      map: dialAlb, roughnessMap: dialRgh, roughness: 0.88, color: 0xebe0cb, metalness: 0.01, envMapIntensity: 0.22,
    });
    const fieldstoneMat = new THREE.MeshStandardMaterial({
      map: fsAlb, normalMap: fsNrm, normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: fsRgh, roughness: 1.0, color: 0xa89888, metalness: 0.02, envMapIntensity: 0.36,
    });
    const redWallMat = new THREE.MeshStandardMaterial({
      map: rwAlb, normalMap: rwNrm, normalScale: new THREE.Vector2(1.0, 1.0),
      color: 0xb82e2a, roughness: 0.68, metalness: 0.06, envMapIntensity: 0.45,
    });
    const blueGableMat = new THREE.MeshStandardMaterial({
      color: 0x162b56, roughness: 0.78, metalness: 0.08, envMapIntensity: 0.40, side: THREE.DoubleSide,
    });
    const darkBeamMat = new THREE.MeshStandardMaterial({
      color: 0x181418, roughness: 0.72, metalness: 0.12,
    });
    const chromeMat = new THREE.MeshPhysicalMaterial({
      normalMap: bmNrm, normalScale: new THREE.Vector2(0.25, 0.25),
      color: 0xe4eaef, roughness: 0.12, metalness: 0.98, clearcoat: 0.9, clearcoatRoughness: 0.08, envMapIntensity: 1.65,
    });
    const barWoodMat = new THREE.MeshStandardMaterial({
      map: rwAlb, normalMap: rwNrm, color: 0x52221a, roughness: 0.36, metalness: 0.08, envMapIntensity: 0.72,
    });
    const redVinylMat = new THREE.MeshPhysicalMaterial({
      normalMap: vnNrm, normalScale: new THREE.Vector2(0.8, 0.8), roughnessMap: vnRgh,
      color: 0x981a1c, roughness: 0.46, metalness: 0.04, clearcoat: 0.35, clearcoatRoughness: 0.28,
    });
    const mintVinylMat = new THREE.MeshPhysicalMaterial({
      normalMap: vnNrm, normalScale: new THREE.Vector2(1.15, 1.15), roughnessMap: vnRgh,
      color: 0x8ea890, roughness: 0.48, metalness: 0.04, clearcoat: 0.28, clearcoatRoughness: 0.32,
    });
    const creamTopMat = new THREE.MeshStandardMaterial({
      color: 0xd4c8b4, roughness: 0.76, metalness: 0.02,
    });
    const windshieldMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8ecfa, transparent: true, opacity: 0.22, roughness: 0.06, metalness: 0.10,
      reflectivity: 0.95, side: THREE.DoubleSide, depthWrite: false,
    });
    const neonBlueBarMat = new THREE.MeshBasicMaterial({ color: 0x4ea0ff });
    const neonRedBarMat  = new THREE.MeshBasicMaterial({ color: 0xff3b36 });
    const warmBulbMat    = new THREE.MeshBasicMaterial({ color: 0xfff0cc });

    const HW = 17.8;
    const Z0 = -24.0;
    const Z1 = 28.8;
    const LEN = Z1 - Z0;
    const MIDZ = (Z0 + Z1) / 2;
    const WALL_H = 11.4;
    const dynObjs = [];

    // ── 1. 다이너 바닥 + 중앙 원형 트위스트 콘테스트 45-RPM 다이얼 무대! (sources 74 & 75!) ──
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2 + 4, LEN + 2), dinerFloorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, yF, MIDZ);
    g.add(floor);

    const stageZ = -3.8;
    const stageR = 5.65;
    const stageH = 0.34;
    // 원형 단차 본체 + 붉은 네온 발광 림 + 크롬 스커트
    const stageRim = new THREE.Mesh(new THREE.CylinderGeometry(stageR + 0.18, stageR + 0.24, stageH, 48), barWoodMat);
    stageRim.position.set(0, yF + stageH / 2, stageZ);
    const stageChrome = new THREE.Mesh(new THREE.TorusGeometry(stageR + 0.19, 0.045, 10, 56), chromeMat);
    stageChrome.rotation.x = Math.PI / 2; stageChrome.position.set(0, yF + stageH, stageZ);
    const stageNeon = new THREE.Mesh(new THREE.TorusGeometry(stageR + 0.23, 0.032, 8, 56), neonRedBarMat);
    stageNeon.rotation.x = Math.PI / 2; stageNeon.position.set(0, yF + stageH - 0.09, stageZ);
    // 2048px 45-RPM 스피도미터 트위스트 댄스 플로어 상판!
    const stageTop = new THREE.Mesh(new THREE.CircleGeometry(stageR + 0.12, 56), stageDialMat);
    stageTop.rotation.x = -Math.PI / 2;
    stageTop.position.set(0, yF + stageH + 0.008, stageZ);
    g.add(stageRim, stageChrome, stageNeon, stageTop);

    // ── 2. 북측 후면 다이너 월 (하단 체리 레드 목재 + 상단 구기 미드나잇 블루 박공 + 크롬 돔 후드 + 백라이트 바!) ──
    // 하단 체리 레드 벽 (y = 0 .. 4.8m)
    const backRedL = new THREE.Mesh(new THREE.BoxGeometry(12.8, 4.9, 0.6), redWallMat);
    backRedL.position.set(-11.4, yF + 2.45, Z0 + 0.3);
    const backRedR = new THREE.Mesh(new THREE.BoxGeometry(12.8, 4.9, 0.6), redWallMat);
    backRedR.position.set( 11.4, yF + 2.45, Z0 + 0.3);
    const backRedTop = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.35, 0.6), redWallMat);
    backRedTop.position.set(0, yF + 4.22, Z0 + 0.3);
    // 상단 미드나잇 블루 구기 박공 벽 (y = 4.9 .. 15.0m — 스크린 상단 위로 충분한 공간 확보!)
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-HW - 0.5, 4.9);
    gableShape.lineTo( HW + 0.5, 4.9);
    gableShape.lineTo( HW + 0.5, 10.6);
    gableShape.lineTo( 0,        15.0);
    gableShape.lineTo(-HW - 0.5, 10.6);
    gableShape.closePath();
    const backBlueGable = new THREE.Mesh(new THREE.ShapeGeometry(gableShape), blueGableMat);
    backBlueGable.position.set(0, yF, Z0 + 0.55);
    g.add(backRedL, backRedR, backRedTop, backBlueGable);

    // 레드/블루 경계선에 줄지어 선 반구형 크롬 돔 조명/후드 8개 (sources 74~77 시그니처 디테일!)
    const hoodGeo = new THREE.SphereGeometry(0.46, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
    for (const hx of [-13.5, -10.2, -7.2, -4.4, 4.4, 7.2, 10.2, 13.5]) {
      const hood = new THREE.Mesh(hoodGeo, chromeMat);
      hood.position.set(hx, yF + 4.88, Z0 + 0.72);
      g.add(hood);
    }

    // 중앙 백라이트 밀키 화이트 바 미러 알코브 (sources 74, 75, 76, 77의 강렬한 백라이트 바!)
    const barBacklitMat = new THREE.MeshBasicMaterial({ color: 0xfff8ea });
    const barMirror = new THREE.Mesh(new THREE.PlaneGeometry(10.0, 3.55), barBacklitMat);
    barMirror.position.set(0, yF + 2.05, Z0 + 0.15);
    const barShelf1 = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.08, 0.45), chromeMat);
    barShelf1.position.set(0, yF + 1.48, Z0 + 0.42);
    const barShelf2 = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.08, 0.45), chromeMat);
    barShelf2.position.set(0, yF + 2.15, Z0 + 0.42);
    g.add(barMirror, barShelf1, barShelf2);

    // 백라이트 앞에 도열한 42병 컬러 유리 리큐어 & 시럽 보틀 (InstancedMesh, 단 1 Draw Call!)
    const btlPts = [
      new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.055, 0.0), new THREE.Vector2(0.055, 0.22),
      new THREE.Vector2(0.022, 0.29), new THREE.Vector2(0.020, 0.39), new THREE.Vector2(0.0, 0.39),
    ];
    const btlGeo = new THREE.LatheGeometry(btlPts, 10);
    const btlMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.12, metalness: 0.08, clearcoat: 1.0, envMapIntensity: 1.4,
    });
    const btlInst = new THREE.InstancedMesh(btlGeo, btlMat, 42);
    const btlPalette = [0xc92622, 0x269244, 0xd99220, 0x2268b8, 0x8c2468, 0xd8c448];
    const dumJ = new THREE.Object3D();
    const tmpCJ = new THREE.Color();
    for (let i = 0; i < 42; i++) {
      const row = i < 21 ? 0 : 1;
      const col = i % 21;
      const bx = -4.5 + col * 0.45 + (row * 0.12);
      const by = yF + (row === 0 ? 1.52 : 2.19);
      dumJ.position.set(bx, by, Z0 + 0.44);
      dumJ.rotation.set(0, 0, 0);
      dumJ.scale.set(1, 0.85 + (i % 4) * 0.12, 1);
      dumJ.updateMatrix();
      btlInst.setMatrixAt(i, dumJ.matrix);
      tmpCJ.setHex(btlPalette[(i * 7 + row * 3) % btlPalette.length]);
      btlInst.setColorAt(i, tmpCJ);
    }
    btlInst.instanceMatrix.needsUpdate = true;
    if (btlInst.instanceColor) btlInst.instanceColor.needsUpdate = true;
    g.add(btlInst);

    // 1950s 다이너 바 카운터 + 크롬 트림 + 10개 레드 비닐 크롬 바스툴!
    const barZ = Z0 + 3.2;
    const barBody = new THREE.Mesh(new THREE.BoxGeometry(15.2, 1.12, 0.92), barWoodMat);
    barBody.position.set(0, yF + 0.56, barZ);
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.09, 1.18), new THREE.MeshStandardMaterial({ color: 0xc2d6ca, roughness: 0.24, metalness: 0.08 }));
    barTop.position.set(0, yF + 1.15, barZ);
    const barChromeEdge = new THREE.Mesh(new THREE.BoxGeometry(15.56, 0.07, 1.22), chromeMat);
    barChromeEdge.position.set(0, yF + 1.15, barZ);
    const barFootRail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 15.0, 10), chromeMat);
    barFootRail.rotation.z = Math.PI / 2; barFootRail.position.set(0, yF + 0.22, barZ + 0.64);
    g.add(barBody, barTop, barChromeEdge, barFootRail);

    // 10개 클래식 크롬/레드 비닐 바스툴
    const stBaseInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.24, 0.06, 14), chromeMat, 10);
    const stStemInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 0.72, 10), chromeMat, 10);
    const stCushInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 18), redVinylMat, 10);
    for (let i = 0; i < 10; i++) {
      const sx = -6.3 + i * 1.40;
      const sz = barZ + 1.05;
      dumJ.rotation.set(0, 0, 0); dumJ.scale.set(1, 1, 1);
      dumJ.position.set(sx, yF + 0.03, sz); dumJ.updateMatrix(); stBaseInst.setMatrixAt(i, dumJ.matrix);
      dumJ.position.set(sx, yF + 0.40, sz); dumJ.updateMatrix(); stStemInst.setMatrixAt(i, dumJ.matrix);
      dumJ.position.set(sx, yF + 0.78, sz); dumJ.updateMatrix(); stCushInst.setMatrixAt(i, dumJ.matrix);
    }
    stBaseInst.instanceMatrix.needsUpdate = true; stStemInst.instanceMatrix.needsUpdate = true; stCushInst.instanceMatrix.needsUpdate = true;
    g.add(stBaseInst, stStemInst, stCushInst);

    // ── 3. 아이코닉 네온 사인 4종 + 3D 크롬 아토믹 스푸트니크 샹들리에! (sources 74~77!) ──
    const addNeon = (tex, w, h, x, y, z) => {
      const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      p.position.set(x, yF + y, z);
      g.add(p);
      dynObjs.push(p);
      return m;
    };
    const cocktMat = addNeon(nCocktTex, 4.4, 1.48, -11.4, 5.85, Z0 + 0.78);
    addNeon(nJrsTex,   4.4, 1.95, -9.2, 3.25, Z0 + 0.72);
    addNeon(nShakeTex, 1.85, 2.25, 6.4, 3.15, Z0 + 0.72);
    addNeon(nIceTex,   3.0, 1.65, 10.6, 3.25, Z0 + 0.72);
    this.jrNeonFlicker = cocktMat;

    // ★ 3D 크롬 아토믹 스푸트니크 샹들리에 (좌측 부스 상공으로 배치해 중앙 스크린 시야 100% 개방!) ★
    const sputnik = new THREE.Group();
    sputnik.position.set(-10.2, yF + 8.0, -5.2);
    const spHub = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), chromeMat);
    const spRodGeo = new THREE.CylinderGeometry(0.016, 0.012, 2.2, 6);
    const spBulbGeo = new THREE.SphereGeometry(0.075, 8, 8);
    sputnik.add(spHub);
    // 16개 아토믹 방사 크롬 로드 + 끝단 따뜻한 전구 팁
    const rayDirs = [
      [1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0.7,0.4,0.7],[-0.7,0.4,0.7],[0.7,0.4,-0.7],[-0.7,0.4,-0.7],
      [0.7,-0.4,0.7],[-0.7,-0.4,0.7],[0.7,-0.4,-0.7],[-0.7,-0.4,-0.7],[0.9,0.5,0],[-0.9,0.5,0],[0,0.5,0.9],[0,-0.6,0.8],
    ];
    rayDirs.forEach(([dx, dy, dz], ri) => {
      const v = new THREE.Vector3(dx, dy, dz).normalize();
      const len = 1.65 + (ri % 3) * 0.35;
      const rod = new THREE.Mesh(spRodGeo, chromeMat);
      rod.scale.set(1, len / 2.2, 1);
      rod.position.copy(v).multiplyScalar(len * 0.5);
      rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      const bulb = new THREE.Mesh(spBulbGeo, ri % 4 === 0 ? neonRedBarMat : warmBulbMat);
      bulb.position.copy(v).multiplyScalar(len);
      sputnik.add(rod, bulb);
    });
    const spStem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 5.4, 8), chromeMat);
    spStem.position.y = 2.7;
    sputnik.add(spStem);
    g.add(sputnik);
    dynObjs.push(sputnik);
    this.jrSputnik = sputnik;

    // ── 4. 좌·우 1950년대 캘리포니아 필드스톤 석벽 + 미드센추리 구기 박공 천장 & 글로브 펜던트 조명! ──
    for (const sx of [-1, 1]) {
      // 자연석 필드스톤 측벽 (sources 74 우측, 77 좌측!)
      const stoneWall = new THREE.Mesh(new THREE.PlaneGeometry(LEN, 7.6), fieldstoneMat);
      stoneWall.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      stoneWall.position.set(sx * HW, yF + 3.8, MIDZ);
      // 상단 블루 네온 코브 스트립 (측벽과 경사 천장 사이!)
      const coveNeon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, LEN - 1.0), neonBlueBarMat);
      coveNeon.position.set(sx * (HW - 0.15), yF + 7.55, MIDZ);
      // 상단 블루 프리즈 (yF + 7.6 .. yF + 10.6) + 박공 경사 천장 슬로프 (yF + 12.8 — 스크린 상단 위로 완전 개방!)
      const upperBlueSide = new THREE.Mesh(new THREE.PlaneGeometry(LEN, 3.2), blueGableMat);
      upperBlueSide.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      upperBlueSide.position.set(sx * HW, yF + 9.1, MIDZ);
      const ceilSlope = new THREE.Mesh(new THREE.PlaneGeometry(19.2, LEN + 2), blueGableMat);
      ceilSlope.rotation.x = Math.PI / 2;
      ceilSlope.rotation.y = -sx * 0.24; // 중앙 용마루(x=0)가 위로 솟는 정방향 박공 지붕 (스크린 상단 간섭 0%!)
      ceilSlope.position.set(sx * 9.0, yF + 12.8, MIDZ);
      g.add(stoneWall, upperBlueSide, coveNeon, ceilSlope);
    }

    // 6본 다크 우드/스틸 미드센추리 박공 천장 빔 (yF + 12.55 = 22.75m~24.8m — 스크린 상단 22.68m과 간섭 0%!)
    for (const bz of [-18.5, -10.0, -1.5, 7.0, 15.5, 24.0]) {
      for (const sx of [-1, 1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(18.8, 0.48, 0.40), darkBeamMat);
        beam.position.set(sx * 9.0, yF + 12.55, bz);
        beam.rotation.z = sx * -0.24;
        g.add(beam);
      }
      if (bz > -18 && bz < 22) {
        for (const lx of [-12.2, 12.2]) {
          const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 4.6, 6), darkBeamMat);
          cord.position.set(lx, yF + 9.2, bz);
          const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.18, 0.12, 16), chromeMat);
          saucer.position.set(lx, yF + 6.9, bz);
          const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), warmBulbMat);
          globe.position.set(lx, yF + 6.72, bz);
          g.add(cord, saucer, globe);
        }
      }
    }
    // 남측 뒷벽 상단 블루 마감
    const southTop = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 1, 11.4, 0.7), blueGableMat);
    southTop.position.set(0, yF + DOOR_H + 5.7, Z1 + 0.35);
    g.add(southTop);

    // ── 5. ★ 실차 곡면 비례 1959 캐딜락 엘도라도 컨버터블 다이닝 부스 6대 (ExtrudeGeometry 베지어 차체 + 휠아치 + 샤크 테일핀!) ★ ──
    const grilleMat = new THREE.MeshStandardMaterial({
      map: cadGrille, roughness: 0.22, metalness: 0.92, envMapIntensity: 1.45,
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.82 });
    const whitewallMat = new THREE.MeshStandardMaterial({ color: 0xdcd6c8, roughness: 0.56 });
    const underbodyMat = new THREE.MeshStandardMaterial({ color: 0x131417, roughness: 0.88 });
    const tailLensMat = new THREE.MeshStandardMaterial({
      color: 0xb41414, emissive: 0xd81c18, emissiveIntensity: 0.72, roughness: 0.18,
    });
    const headGlassMat = new THREE.MeshStandardMaterial({
      color: 0xfff4d8, emissive: 0xffe4a8, emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.2,
    });

    // 공유 1959 캐딜락 엘도라도 측면 곡선 차체 지오메트리 (반원형 휠아치 + 유선형 후드 + 샤크 테일핀 + 4단 부드러운 베벨!)
    const cadL = 5.42, halfL = cadL * 0.5;
    const wR = 0.39, fAxZ = 1.66, rAxZ = -1.62;
    const cadSideShape = new THREE.Shape();
    cadSideShape.moveTo(-halfL + 0.14, 0.28);
    cadSideShape.lineTo(rAxZ - wR - 0.06, 0.28);
    cadSideShape.absarc(rAxZ, 0.35, wR + 0.06, Math.PI, 0, true);
    cadSideShape.lineTo(fAxZ - wR - 0.06, 0.28);
    cadSideShape.absarc(fAxZ, 0.35, wR + 0.06, Math.PI, 0, true);
    cadSideShape.lineTo(halfL - 0.10, 0.30);
    // 전면 크롬 노즈 -> 유선형 긴 보닛 -> 오픈탑 캐빈 컷아웃 -> 1959 캐딜락 특유의 상승 테일핀!
    cadSideShape.quadraticCurveTo(halfL + 0.06, 0.58, halfL - 0.06, 0.85);
    cadSideShape.bezierCurveTo(halfL - 0.65, 0.92, 1.15, 0.90, 0.78, 0.86);
    cadSideShape.lineTo(0.62, 0.62);
    cadSideShape.lineTo(-1.10, 0.62);
    cadSideShape.lineTo(-1.24, 0.89);
    cadSideShape.bezierCurveTo(-1.82, 0.96, -2.32, 1.18, -halfL + 0.04, 1.28);
    cadSideShape.lineTo(-halfL - 0.04, 0.82);
    cadSideShape.quadraticCurveTo(-halfL - 0.02, 0.48, -halfL + 0.14, 0.28);

    // 좌·우 펜더/도어 측면 쉘(폭 0.28m) + 중앙 하부 섀시/보닛/트렁크로 분리해 진짜 속이 빈 오픈카 캐빈 구현!
    const sideFenderGeo = new THREE.ExtrudeGeometry(cadSideShape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.048,
      bevelSize: 0.036,
      bevelSegments: 4,
      curveSegments: 22,
    });
    sideFenderGeo.translate(0, 0, -0.13);
    sideFenderGeo.rotateY(Math.PI * 0.5); // 이제 +Z가 차량 전면, X가 좌우 두께!

    // 부드럽게 아치형으로 솟은 보닛 & 트렁크 데크
    const hoodArcShape = new THREE.Shape();
    hoodArcShape.moveTo(-0.84, 0.0);
    hoodArcShape.quadraticCurveTo(0, 0.14, 0.84, 0.0);
    hoodArcShape.lineTo(0.84, -0.22);
    hoodArcShape.lineTo(-0.84, -0.22);
    hoodArcShape.closePath();
    const cadHoodGeo = new THREE.ExtrudeGeometry(hoodArcShape, { depth: 1.88, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 3 });
    cadHoodGeo.translate(0, 0, -0.94);
    const trunkGeo = new THREE.ExtrudeGeometry(hoodArcShape, { depth: 1.38, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 3 });
    trunkGeo.translate(0, 0, -0.69);

    const carAoTex = (() => {
      const cv = document.createElement("canvas");
      cv.width = 128; cv.height = 256;
      const g = cv.getContext("2d");
      const rg = g.createRadialGradient(64, 128, 12, 64, 128, 118);
      rg.addColorStop(0, "rgba(0,0,0,0.86)");
      rg.addColorStop(0.55, "rgba(0,0,0,0.58)");
      rg.addColorStop(1, "rgba(0,0,0,0.0)");
      g.fillStyle = rg;
      g.fillRect(0, 0, 128, 256);
      const t = new THREE.CanvasTexture(cv);
      t.needsUpdate = true;
      return t;
    })();
    const carAoMat = new THREE.MeshBasicMaterial({ map: carAoTex, transparent: true, depthWrite: false, opacity: 0.88 });
    const caPlateTex = (() => {
      const cv = document.createElement("canvas");
      cv.width = 256; cv.height = 128;
      const g = cv.getContext("2d");
      g.fillStyle = "#e6b83c"; g.fillRect(0, 0, 256, 128);
      g.strokeStyle = "#141414"; g.lineWidth = 8; g.strokeRect(6, 6, 244, 116);
      g.fillStyle = "#141414"; g.textAlign = "center";
      g.font = "700 22px sans-serif"; g.fillText("CALIFORNIA 59", 128, 34);
      g.font = "800 58px monospace"; g.fillText("JRS 59", 128, 94);
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    })();
    const caPlateMat = new THREE.MeshStandardMaterial({ map: caPlateTex, roughness: 0.32, metalness: 0.35 });
    const steerMat = new THREE.MeshStandardMaterial({ color: 0xf0e4ce, roughness: 0.28, metalness: 0.15 });
    const headBulbMat = new THREE.MeshStandardMaterial({ color: 0xfff5dc, emissive: 0xffe4ad, emissiveIntensity: 1.45, roughness: 0.12 });

    const buildClassicCarBooth = (paintHex, vinylMat, px, pz, rotY) => {
      const cg = new THREE.Group();
      cg.position.set(px, yF, pz);
      cg.rotation.y = rotY;
      const paintMat = new THREE.MeshPhysicalMaterial({
        color: paintHex, roughness: 0.14, metalness: 0.52,
        clearcoat: 1.0, clearcoatRoughness: 0.05, reflectivity: 0.96, envMapIntensity: 1.65,
      });
      const aoPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 6.25), carAoMat);
      aoPlane.rotation.x = -Math.PI * 0.5;
      aoPlane.position.set(0, 0.015, 0);
      cg.add(aoPlane);

      // 1) 좌·우 곡면 1959 캐딜락 펜더 & 테일핀 + 중앙 아치형 보닛 & 트렁크 + 어두운 언더바디 팬
      const fenderL = new THREE.Mesh(sideFenderGeo, paintMat); fenderL.position.x = -0.84;
      const fenderR = new THREE.Mesh(sideFenderGeo, paintMat); fenderR.position.x =  0.84;
      const hoodMesh  = new THREE.Mesh(cadHoodGeo, paintMat); hoodMesh.position.set(0, 0.80, 1.66);
      const trunkMesh = new THREE.Mesh(trunkGeo, paintMat); trunkMesh.position.set(0, 0.80, -1.94);
      const underPan  = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.22, 4.92), underbodyMat);
      underPan.position.set(0, 0.38, 0);
      cg.add(fenderL, fenderR, hoodMesh, trunkMesh, underPan);

      // 2) 곡면 크롬 다그마(Dagmar) 전·후 범퍼 + 총알 오버라이더 + 보석 에그크레이트 그릴 + 쿼드 헤드라이트 + 듀얼 불릿 테일램프!
      const frontBumper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.08, 18), chromeMat);
      frontBumper.rotation.z = Math.PI * 0.5; frontBumper.position.set(0, 0.42, halfL + 0.04);
      const rearBumper = frontBumper.clone(); rearBumper.position.set(0, 0.44, -halfL - 0.04);
      const grilleMesh = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.30, 0.08), grilleMat);
      grilleMesh.position.set(0, 0.64, halfL - 0.02);
      const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.03), caPlateMat);
      const frontPlate = rearPlate.clone(); frontPlate.position.set(0, 0.42, halfL + 0.15);
      const hoodOrn = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.28, 10), chromeMat);
      hoodOrn.rotation.x = Math.PI * 0.5; hoodOrn.position.set(0, 0.90, halfL - 0.34);
      cg.add(frontPlate, hoodOrn);
      rearPlate.position.set(0, 0.56, -halfL - 0.03);
      cg.add(frontBumper, rearBumper, grilleMesh, rearPlate);

      for (const sx of [-1, 1]) {
        // 전면 크롬 다그마 총알 범퍼 콘
        const dagmar = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), chromeMat);
        dagmar.scale.set(0.85, 1.0, 1.65); dagmar.position.set(sx * 0.58, 0.46, halfL + 0.12);
        // 1959 캐딜락 쿼드(4등) 원형 헤드라이트 + 크롬 베젤
        for (const hOff of [0.64, 0.84]) {
          const hBez = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 8, 16), chromeMat);
          hBez.position.set(sx * hOff, 0.72, halfL - 0.01);
          const hLens = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.05, 14), headBulbMat);
          hLens.rotation.x = Math.PI * 0.5; hLens.position.set(sx * hOff, 0.72, halfL - 0.02);
          cg.add(hBez, hLens);
        }
        // 측면 크롬 웨이스트라인 스피어 몰딩
        const spear = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.048, 4.92), chromeMat);
        spear.position.set(sx * 1.01, 0.68, -0.02);
        // 1959 엘도라도 시그니처 듀얼(상·하) 루비 불릿 테일램프 + 크롬 나셀!
        for (const ty of [0.98, 1.12]) {
          const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.062, 0.24, 14), chromeMat);
          nac.rotation.x = Math.PI * 0.5; nac.position.set(sx * 0.84, ty, -halfL + 0.02);
          const lens = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.13, 12), tailLensMat);
          lens.rotation.x = -Math.PI * 0.5; lens.position.set(sx * 0.84, ty, -halfL - 0.12);
          cg.add(nac, lens);
        }
        cg.add(dagmar, spear);
      }

      // 3) 4개 실차 조형 화이트월 타이어 (둥근 트레드 토러스 + 딥디쉬 크롬 림 + 스피너 노크오프 캡!)
      for (const [wx, wz] of [[-0.86, fAxZ], [0.86, fAxZ], [-0.86, rAxZ], [0.86, rAxZ]]) {
        const outSign = wx < 0 ? -1 : 1;
        const tireRing = new THREE.Mesh(new THREE.TorusGeometry(wR - 0.085, 0.095, 14, 26), tireMat);
        tireRing.rotation.y = Math.PI * 0.5; tireRing.position.set(wx, wR, wz);
        const tireCore = new THREE.Mesh(new THREE.CylinderGeometry(wR - 0.07, wR - 0.07, 0.21, 22), tireMat);
        tireCore.rotation.z = Math.PI * 0.5; tireCore.position.set(wx, wR, wz);
        const ww = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.036, 10, 24), whitewallMat);
        ww.rotation.y = Math.PI * 0.5; ww.position.set(wx + outSign * 0.092, wR, wz);
        const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 10, 22), chromeMat);
        rimRing.rotation.y = Math.PI * 0.5; rimRing.position.set(wx + outSign * 0.105, wR, wz);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), chromeMat);
        cap.rotation.z = outSign < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        cap.position.set(wx + outSign * 0.02, wR, wz);
        const spinner = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.038, 0.07, 10), chromeMat);
        spinner.rotation.z = Math.PI * 0.5; spinner.position.set(wx + outSign * 0.165, wR, wz);
        cg.add(tireRing, tireCore, ww, rimRing, cap, spinner);
      }
      for (const sx of [-1, 1]) {
        const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.28, 12), chromeMat);
        exh.rotation.x = Math.PI * 0.5; exh.position.set(sx * 0.54, 0.34, -halfL - 0.02);
        const aPil = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.52, 8), chromeMat);
        aPil.position.set(sx * 0.78, 1.08, 0.74); aPil.rotation.x = -0.34; aPil.rotation.z = sx * 0.14;
        const sMir = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), chromeMat);
        sMir.scale.set(1.2, 0.85, 0.7); sMir.position.set(sx * 0.99, 0.98, 0.82);
        const sMirArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.12, 6), chromeMat);
        sMirArm.position.set(sx * 0.95, 0.92, 0.82); sMirArm.rotation.z = -sx * 0.45;
        cg.add(exh, aPil, sMir, sMirArm);
      }
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.18, 0.34), paintMat);
      dash.position.set(0, 0.82, 0.78);
      const dashTrim = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.06, 0.05), chromeMat);
      dashTrim.position.set(0, 0.84, 0.60);
      const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.018, 10, 22), steerMat);
      steerWheel.position.set(-0.44, 0.94, 0.56); steerWheel.rotation.x = -0.52;
      const steerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 12), chromeMat);
      steerHub.position.set(-0.44, 0.94, 0.56); steerHub.rotation.x = Math.PI * 0.5 - 0.52;
      cg.add(dash, dashTrim, steerWheel, steerHub);

      // 4) 곡면 랩어라운드 윈드실드 + 크롬 A필러 + 백미러 + 접힌 크림 컨버터블 탑 부트! (sources 76 & 77!)
      const wsGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.96, 1.04, 0.48, 24, 1, true, -0.82, 1.64),
        windshieldMat
      );
      wsGlass.position.set(0, 1.09, 0.12); wsGlass.rotation.x = -0.32;
      const wsHeader = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.026, 8, 24, 1.64), chromeMat);
      wsHeader.rotation.x = Math.PI * 0.5 - 0.32; wsHeader.rotation.z = Math.PI * 0.5 - 0.82;
      wsHeader.position.set(0, 1.32, 0.04);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.04), chromeMat);
      mirror.position.set(0, 1.24, 0.90);
      // 접힌 컨버터블 소프트탑 부트 (sources 76 & 77 전경!)
      const softBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.23, 1.68, 16, 1, false, 0, Math.PI), creamTopMat);
      softBoot.rotation.z = Math.PI * 0.5; softBoot.scale.set(1.0, 0.68, 1.38);
      softBoot.position.set(0, 0.90, -1.24);
      cg.add(wsGlass, wsHeader, mirror, softBoot);
      dynObjs.push(wsGlass);

      // 5) 마주보는 턱앤롤 주름 가죽 다이닝 벤치 2열 + 크롬 포마이카 테이블 + 케첩·머스터드·5달러 밀크셰이크!
      for (const [sz, backZ, tilt] of [[-0.78, -0.98, -0.14], [0.34, 0.54, 0.14]]) {
        const sCush = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.18, 0.48), vinylMat); sCush.position.set(0, 0.56, sz);
        const sBack = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.46, 0.14), vinylMat);
        sBack.position.set(0, 0.84, backZ); sBack.rotation.x = tilt;
        cg.add(sCush, sBack);
      }
      const bTbl = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.055, 0.56), new THREE.MeshStandardMaterial({ color: 0x6c9082, roughness: 0.32, metalness: 0.06 }));
      bTbl.position.set(0, 0.78, -0.22);
      const bTblRim = new THREE.Mesh(new THREE.BoxGeometry(1.40, 0.05, 0.60), chromeMat);
      bTblRim.position.set(0, 0.78, -0.22);
      const ketchup = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.034, 0.19, 10), new THREE.MeshStandardMaterial({ color: 0xc21c1a, roughness: 0.34 }));
      ketchup.position.set(-0.46, 0.90, -0.20);
      const mustard = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.17, 10), new THREE.MeshStandardMaterial({ color: 0xd4a01c, roughness: 0.36 }));
      mustard.position.set(-0.36, 0.89, -0.12);
      const napkin = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.15, 0.07), chromeMat);
      napkin.position.set(-0.56, 0.88, -0.26);
      const shakeGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.034, 0.19, 12), new THREE.MeshStandardMaterial({ color: 0xf2eada, roughness: 0.22 }));
      shakeGlass.position.set(0.28, 0.90, -0.22);
      const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.25, 6), neonRedBarMat);
      straw.position.set(0.30, 0.98, -0.22); straw.rotation.z = -0.18;
      cg.add(bTbl, bTblRim, ketchup, mustard, napkin, shakeGlass, straw);
      g.add(cg);
    };

    // 6대의 1959 캐딜락 엘도라도 컨버터블 부스 배치 (좌·우 무대를 감싸며 정렬!)
    const carBooths = [
      [0x5c766d, mintVinylMat, -10.8, -10.2,  Math.PI + 0.32], // 미아&빈센트 민트-올리브 1959 캐딜락
      [0x861b20, redVinylMat,  -11.2,   0.8,  Math.PI + 0.18], // 체리 레드 1959 캐딜락
      [0x3a6f7e, mintVinylMat, -10.8,  11.8,  Math.PI + 0.25], // 터쿼이즈 1959 캐딜락
      [0x5c766d, mintVinylMat,  10.8, -10.2,  Math.PI - 0.32], // 우전방 민트-올리브 캐딜락
      [0xbaa98b, redVinylMat,   11.2,   0.8,  Math.PI - 0.18], // 크림 아이보리 캐딜락
      [0x861b20, redVinylMat,   10.8,  11.8,  Math.PI - 0.25], // 체리 레드 캐딜락
    ];
    carBooths.forEach(([col, vMat, cx, cz, ry]) => buildClassicCarBooth(col, vMat, cx, cz, ry));

    // ── 5B. 다이너 현장감 디테일: 빈티지 50s 칵테일 테이블 4세트 + 월리처 주크박스 + 액자 포스터 4점! ──
    const ckTopMat = new THREE.MeshStandardMaterial({ color: 0xb8302c, roughness: 0.34, metalness: 0.08 });
    for (const [tx, tz] of [[-5.6, 12.2], [5.6, 12.2], [-6.8, -14.8], [6.8, -14.8]]) {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.32, 0.76, 12), chromeMat); ped.position.set(tx, yF + 0.38, tz);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 20), ckTopMat);  top.position.set(tx, yF + 0.78, tz);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.025, 8, 24), chromeMat);
      rim.rotation.x = Math.PI / 2; rim.position.set(tx, yF + 0.78, tz);
      g.add(ped, top, rim);
      // 각 테이블 양옆 크롬-레드 다이너 체어 2석
      for (const cs of [-0.95, 0.95]) {
        const chBase = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.22, 0.44, 10), chromeMat); chBase.position.set(tx + cs, yF + 0.22, tz);
        const chPad  = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.09, 14), redVinylMat); chPad.position.set(tx + cs, yF + 0.46, tz);
        const chBack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.42), redVinylMat); chBack.position.set(tx + cs * 1.24, yF + 0.72, tz);
        g.add(chBase, chPad, chBack);
      }
    }

    // 우측 벽 클래식 1950s 월리처(Wurlitzer) 아치형 주크박스!
    const jbX = HW - 0.95, jbZ = -15.4;
    const jbCab = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.55, 1.15), barWoodMat); jbCab.position.set(jbX, yF + 0.78, jbZ);
    const jbArch = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.92, 18, 1, false, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0xffa642 }));
    jbArch.rotation.z = Math.PI / 2; jbArch.position.set(jbX, yF + 1.52, jbZ);
    const jbTrim = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.05, 8, 18, Math.PI), chromeMat);
    jbTrim.rotation.y = Math.PI / 2; jbTrim.position.set(jbX - 0.46, yF + 1.52, jbZ);
    g.add(jbCab, jbArch, jbTrim);

    // 북측 체리 레드 벽면 빈티지 50s 영화 포스터 액자 4점
    const pMat1 = new THREE.MeshStandardMaterial({ map: poster1T, roughness: 0.48 });
    const pMat2 = new THREE.MeshStandardMaterial({ map: poster2T, roughness: 0.48 });
    [[-14.6, pMat1], [-12.2, pMat2], [13.2, pMat2], [15.4, pMat1]].forEach(([px, pm]) => {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(1.52, 2.02, 0.08), darkBeamMat); fr.position.set(px, yF + 2.65, Z0 + 0.64);
      const cv = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.86), pm); cv.position.set(px, yF + 2.65, Z0 + 0.69);
      g.add(fr, cv);
    });

    // ── 6. 1994 35mm 영화 조명 (눈부신 정반사 기둥 0%! 부드러운 다중 텅스텐 핀스팟 + 네온 월워시!) ──
    // 무대 외곽 상단에서 비스듬히 비추는 소프트 웜 텅스텐 스팟 2기 (수직 거울 반사 기둥 원천 제거!)
    const stageSoftL = new THREE.PointLight(0xffcf88, 360, 30, 2.0);
    stageSoftL.position.set(-4.8, yF + 8.6, stageZ + 3.2);
    const stageSoftR = new THREE.PointLight(0xffcf88, 360, 30, 2.0);
    stageSoftR.position.set( 4.8, yF + 8.6, stageZ - 3.2);
    const barGlowL = new THREE.PointLight(0xffe4bc, 420, 26, 2.0);
    barGlowL.position.set(0, yF + 3.4, Z0 + 3.8);
    const cocktBlueL = new THREE.PointLight(0x3a86ff, 300, 26, 2.0);
    cocktBlueL.position.set(0, yF + 6.6, Z0 + 3.2);
    const redLeftL = new THREE.PointLight(0xff4a38, 220, 26, 2.0);
    redLeftL.position.set(-10.5, yF + 4.4, -3.5);
    const redRightL = new THREE.PointLight(0xff4a38, 220, 26, 2.0);
    redRightL.position.set(10.5, yF + 4.4, -3.5);
    const rearFillL = new THREE.PointLight(0xffbe74, 220, 30, 2.0);
    rearFillL.position.set(0, yF + 6.5, 14.5);
    g.add(stageSoftL, stageSoftR, barGlowL, cocktBlueL, redLeftL, redRightL, rearFillL);
    this.wonderLights.push(
      { l: stageSoftL, base: 360, kind: "jackrabbit" },
      { l: stageSoftR, base: 360, kind: "jackrabbit" },
      { l: barGlowL,   base: 420, kind: "jackrabbit" },
      { l: cocktBlueL, base: 300, kind: "jackrabbit" },
      { l: redLeftL,   base: 220, kind: "jackrabbit" },
      { l: redRightL,  base: 220, kind: "jackrabbit" },
      { l: rearFillL,  base: 220, kind: "jackrabbit" },
    );

    // ── 7. 잭 래빗 슬림스 전용 50s 크롬 & 네온 마퀴 스크린 프레임 (SCREEN_JACKRABBIT: 15.2×8.55m, y=18.4, z=-19.60, tilt=0) ──
    // 프레임 백킹(z=-20.02, 전면 -19.91)을 스크린(-19.60)보다 0.31m 뒤로 이격해 영사 화면 가림 0%!
    const scrJ = new THREE.Group();
    scrJ.position.set(0, 18.0, -20.02);
    const jBack  = new THREE.Mesh(new THREE.BoxGeometry(15.4, 8.92, 0.22), darkBeamMat);
    const jTopR  = new THREE.Mesh(new THREE.BoxGeometry(15.7, 0.26, 0.38), chromeMat);     jTopR.position.set(0,  4.32, 0.14);
    const jBotR  = new THREE.Mesh(new THREE.BoxGeometry(15.7, 0.26, 0.38), chromeMat);     jBotR.position.set(0, -4.32, 0.14);
    const jSideL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 8.92, 0.38), chromeMat);     jSideL.position.set(-7.56, 0, 0.14);
    const jSideR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 8.92, 0.38), chromeMat);     jSideR.position.set( 7.56, 0, 0.14);
    const jNeon  = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.06, 0.42), neonRedBarMat); jNeon.position.set(0, -4.32, 0.18);
    for (const jxB of [-6.2, 6.2]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 5.2, 8), chromeMat);
      rod.position.set(jxB, 6.8, 0);
      scrJ.add(rod);
    }
    scrJ.add(jBack, jTopR, jBotR, jSideL, jSideR, jNeon);
    g.add(scrJ);

    this._optimizeMobileMaterials(g);
    batchStaticGroup(g, dynObjs);
    g.visible = !!(this.pal && this.pal.jackrabbit);
    this.scene.add(g);
    this.jackrabbitGroup = g;
  }

  /* ── 신 맵 9: 안녕, 용문객잔 (不散 · 복화대희원 福和大戲院 2003 — 실사 3D 출구·입구 건축!) ── */
  _buildDragonInnArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const L = "/watchroom/textures/lounge/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const ceilY = ROOM.h;
    const aoMat = this._getAoStripMat();

    const dadoMat = new THREE.MeshStandardMaterial({
      color: 0xd0e2e0,
      map: loadPbrTex(W + "di_dado_albedo.webp", { repeat: [1.4, 1.0], color: true, aniso }),
      normalMap: loadPbrTex(W + "di_dado_normal.webp", { repeat: [1.4, 1.0], color: false, aniso }),
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: loadPbrTex(W + "di_dado_rough.webp", { repeat: [1.4, 1.0], color: false, aniso }),
      roughness: 0.62, metalness: 0.02, envMapIntensity: 0.64,
    });
    const oldWoodMat = new THREE.MeshStandardMaterial({
      color: 0x4e3a2c,
      map: loadPbrTex(L + "walnut_albedo.webp", { repeat: [1, 3], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.webp", { repeat: [1, 3], color: false, aniso }),
      roughness: 0.74, metalness: 0.02, envMapIntensity: 0.30,
    });
    const doorLeafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: loadPbrTex(W + "di_door_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "di_door_normal.webp", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: loadPbrTex(W + "di_door_rough.webp", { repeat: [1, 1], color: false, aniso }),
      roughness: 0.68, metalness: 0.06, envMapIntensity: 0.55,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x1c2424,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 3], color: false, aniso }),
      roughness: 0.52, metalness: 0.68, envMapIntensity: 0.50,
    });
    const agedBrassMat = new THREE.MeshStandardMaterial({
      color: 0x9c824c,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 2], color: false, aniso }),
      roughness: 0.34, metalness: 0.86, envMapIntensity: 1.15,
    });
    const redVelvetMat = new THREE.MeshStandardMaterial({
      color: 0x5c181a,
      map: loadPbrTex(C + "velvet_seat_albedo.webp", { repeat: [1, 3], color: true, aniso }),
      normalMap: loadPbrTex(C + "velvet_seat_normal.webp", { repeat: [1, 3], color: false, aniso }),
      roughness: 0.92, metalness: 0.0, envMapIntensity: 0.20,
    });
    const beamMat = new THREE.MeshStandardMaterial({
      color: 0x182020,
      map: loadPbrTex(C + "plaster_wall_albedo.webp", { repeat: [4, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "plaster_wall_normal.webp", { repeat: [4, 1], color: false, aniso }),
      roughness: 0.92, metalness: 0.0, envMapIntensity: 0.22,
    });

    // 1. 좌·우 복화대희원 낡은 청록 유성페인트 허리벽 (16계단 전구간 밀착)
    const diSpec = SEAT_LAYOUTS.dragoninn || SEAT_LAYOUTS.classic;
    const diRows = diSpec.rows || SEAT_ROWS;
    const diPitch = diSpec.rowPitch || 2.20;
    const diZ0 = rowBaseZ(diSpec, 0);
    const addFuhoDado = (sx, z0, z1, yFloor, yBot) => {
      const len = Math.max(0.2, z1 - z0);
      const cz = (z0 + z1) / 2;
      const topY = yFloor + 2.65;
      const dH = Math.max(0.6, topY - yBot);
      const dMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, dH, len + 0.02), dadoMat);
      dMesh.position.set(sx * (ROOM.xMax - 0.08), yBot + dH / 2, cz);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, len + 0.04), oldWoodMat);
      rail.position.set(sx * (ROOM.xMax - 0.12), topY + 0.06, cz);
      const aoFl = new THREE.Mesh(new THREE.PlaneGeometry(0.95, len), aoMat);
      aoFl.rotation.x = -Math.PI / 2;
      if (sx > 0) aoFl.rotation.z = Math.PI;
      aoFl.position.set(sx * (ROOM.xMax - 0.62), yFloor + 0.015, cz);
      g.add(dMesh, rail, aoFl);
    };
    for (const sx of [-1, 1]) {
      addFuhoDado(sx, ROOM.zMin + 0.1, diZ0 - diPitch / 2, 0, -0.16);
      for (let r = 0; r < diRows; r++) {
        const zA = diZ0 + (r - 0.5) * diPitch;
        const zB = zA + diPitch;
        const yF = rowBaseY(diSpec, r);
        const yPrev = r > 0 ? rowBaseY(diSpec, r - 1) - 0.10 : -0.16;
        addFuhoDado(sx, zA, zB, yF, yPrev);
      }
      const zLast = diZ0 + (diRows - 0.5) * diPitch;
      addFuhoDado(sx, zLast, ROOM.zMax - 0.1, LOUNGE_FLOOR_Y, LOUNGE_FLOOR_Y - 0.16);
    }

    // 2. ★ 실사 3D 전방 비상 출구 2곳 (양개형 목재 방화문 PBR · 황동 푸시바 · 철망 유리창 · 경첩 · 전선관 · 安全門!)
    const exitTex = loadPbrTex(W + "di_exit_sign.webp", { repeat: [1, 1], color: true, aniso });
    const exitMat = new THREE.MeshStandardMaterial({
      map: exitTex, color: 0x2e4a3b, emissive: 0x9ef5be, emissiveMap: exitTex, emissiveIntensity: 1.32,
      roughness: 0.24, metalness: 0.04,
    });
    const wiredGlassTex = loadPbrTex(W + "nc_wired_glass.webp", { repeat: [1, 1], color: true, aniso });
    const warmPortholeMat = new THREE.MeshStandardMaterial({
      map: wiredGlassTex, color: 0x5c462e, emissive: 0xe6a858, emissiveMap: wiredGlassTex, emissiveIntensity: 1.15,
      roughness: 0.22, metalness: 0.04,
    });
    const tealPortholeMat = new THREE.MeshStandardMaterial({
      map: wiredGlassTex, color: 0x264648, emissive: 0x54b8b2, emissiveMap: wiredGlassTex, emissiveIntensity: 0.95,
      roughness: 0.22, metalness: 0.04,
    });
    const rainStTex = loadPbrTex(W + "di_rain_street.webp", { repeat: [1, 1], color: true, aniso });
    const rainStMat = new THREE.MeshPhysicalMaterial({
      map: rainStTex, color: 0x2a3c3c, emissive: 0x76d6cc, emissiveMap: rainStTex, emissiveIntensity: 0.52,
      roughness: 0.18, metalness: 0.04, clearcoat: 0.85, transparent: false, depthWrite: true,
    });
    this.wonderFadeMats.push(
      { m: exitMat,         base: 1.0, baseEmissive: 1.32, kind: "dragoninn" },
      { m: warmPortholeMat, base: 1.0, baseEmissive: 1.15, kind: "dragoninn" },
      { m: tealPortholeMat, base: 1.0, baseEmissive: 0.95, kind: "dragoninn" },
      { m: rainStMat,       base: 1.0, baseEmissive: 0.52, kind: "dragoninn" },
    );

    const buildRealTheaterExitDoor = (doorX, doorZ, isWarmLeft) => {
      const dg = new THREE.Group();
      const dW = 2.15, dH = 3.55;
      const recessBack = new THREE.Mesh(new THREE.BoxGeometry(dW + 0.04, dH + 0.04, 0.12), darkMetalMat);
      recessBack.position.set(0, dH / 2, 0.04);
      const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.20, dH + 0.24, 0.36), oldWoodMat);
      jambL.position.set(-dW / 2 - 0.10, (dH + 0.24) / 2, 0.14);
      const jambR = new THREE.Mesh(new THREE.BoxGeometry(0.20, dH + 0.24, 0.36), oldWoodMat);
      jambR.position.set( dW / 2 + 0.10, (dH + 0.24) / 2, 0.14);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(dW + 0.44, 0.24, 0.38), oldWoodMat);
      lintel.position.set(0, dH + 0.12, 0.15);
      const thresh = new THREE.Mesh(new THREE.BoxGeometry(dW + 0.16, 0.045, 0.36), agedBrassMat);
      thresh.position.set(0, 0.022, 0.16);
      dg.add(recessBack, jambL, jambR, lintel, thresh);

      const leafW = dW / 2 - 0.025;
      for (const ls of [-1, 1]) {
        const lx = ls * (leafW / 2 + 0.012);
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, dH - 0.05, 0.09), doorLeafMat);
        leaf.position.set(lx, dH / 2 + 0.01, 0.16);
        const pFrm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.12), darkMetalMat);
        pFrm.position.set(lx, 2.38, 0.17);
        const pGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.62), isWarmLeft ? warmPortholeMat : tealPortholeMat);
        pGlass.position.set(lx, 2.38, 0.236);
        const pBar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, leafW * 0.74, 8), agedBrassMat);
        pBar.rotation.z = Math.PI / 2;
        pBar.position.set(lx, 1.18, 0.28);
        for (const bs of [-1, 1]) {
          const brk = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.10), darkMetalMat);
          brk.position.set(lx + bs * (leafW * 0.34), 1.18, 0.23);
          dg.add(brk);
        }
        for (const hy of [0.55, 1.78, 3.00]) {
          const hng = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 6), darkMetalMat);
          hng.position.set(ls * (dW / 2 - 0.01), hy, 0.22);
          dg.add(hng);
        }
        dg.add(leaf, pFrm, pGlass, pBar);
      }

      const cond = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.2, 6), darkMetalMat);
      cond.position.set(0, dH + 1.85, 0.08);
      const exBox = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.48, 0.18), darkMetalMat);
      exBox.position.set(0, dH + 0.62, 0.12);
      const exFace = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.40), exitMat);
      exFace.position.set(0, dH + 0.62, 0.215);
      dg.add(cond, exBox, exFace);

      dg.position.set(doorX, 0, doorZ);
      return dg;
    };

    g.add(buildRealTheaterExitDoor(-17.5, ROOM.zMin + 0.04, true));
    g.add(buildRealTheaterExitDoor( 17.5, ROOM.zMin + 0.04, false));

    // 3. ★ 복화대희원 후방 네온 간판 (라운지 출입문은 텔레포트 독립화로 제거)

    const fuhoTex = loadPbrTex(W + "di_fuho_sign.webp", { repeat: [1, 1], color: true, aniso });
    const fuhoMat = new THREE.MeshStandardMaterial({
      map: fuhoTex, color: 0x54221a, emissive: 0xff6b42, emissiveMap: fuhoTex, emissiveIntensity: 1.32,
      roughness: 0.28, metalness: 0.04,
    });
    const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffcf78, transparent: true, opacity: 0.90 });
    this.wonderFadeMats.push(
      { m: fuhoMat,    base: 1.0,  baseEmissive: 1.32, kind: "dragoninn" },
      { m: lanternMat, base: 0.90, kind: "dragoninn" },
    );
    const signY = LOUNGE_FLOOR_Y + DOOR_H + 1.55;
    const signBox = new THREE.Mesh(new THREE.BoxGeometry(8.6, 2.05, 0.38), darkMetalMat);
    signBox.position.set(0, signY, ROOM.zMax - 0.22);
    const signFace = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 1.85), fuhoMat);
    signFace.rotation.y = Math.PI;
    signFace.position.set(0, signY, ROOM.zMax - 0.42);
    g.add(signBox, signFace);
    for (const lx of [-3.4, 3.4]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.9, 6), darkMetalMat);
      cord.position.set(lx, signY - 1.45, ROOM.zMax - 0.55);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), lanternMat);
      orb.scale.set(1.0, 0.85, 1.0);
      orb.position.set(lx, signY - 1.98, ROOM.zMax - 0.55);
      g.add(cord, orb);
    }

    // 4. 측벽 낡은 음향 기둥 4본 + 비 오는 타이베이 밤거리 좁은 고측창 3기 + 측벽 비상구 사인
    for (const sx of [-1, 1]) {
      for (const pz of [-15.5, -2.5, 10.5, 22.5]) {
        const yF = groundY(pz, sx * (ROOM.xMax - 1.0));
        const pH = ceilY - (yF - 0.25);
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.52, pH, 0.68), beamMat);
        pil.position.set(sx * (ROOM.xMax - 0.26), (yF - 0.25) + pH / 2, pz);
        g.add(pil);
      }
      [-9.0, 4.0, 16.5].forEach((wz, bi) => {
        const yTop = ceilY - 2.4;
        const wH = 2.5, wW = 7.4;
        const yMid = yTop - wH / 2;
        const pGeo = new THREE.PlaneGeometry(wW, wH);
        const uv = pGeo.attributes.uv;
        const si = sx < 0 ? bi : (2 - bi);
        const u0 = si / 3.0, u1 = (si + 1) / 3.0;
        for (let vi = 0; vi < uv.count; vi++) uv.setX(vi, u0 + uv.getX(vi) * (u1 - u0));
        uv.needsUpdate = true;
        const winPl = new THREE.Mesh(pGeo, rainStMat);
        winPl.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
        winPl.position.set(sx * (ROOM.xMax - 0.14), yMid, wz);
        // 3D 외곽 창틀 + 4분할 세로·가로 흑철 창살(멀리언) → 실사 고측창 건축 디테일!
        const frT = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, wW + 0.24), darkMetalMat);
        frT.position.set(sx * (ROOM.xMax - 0.18), yTop + 0.08, wz);
        const frB = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, wW + 0.28), darkMetalMat);
        frB.position.set(sx * (ROOM.xMax - 0.21), yTop - wH - 0.08, wz);
        const hMid = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.075, wW + 0.04), darkMetalMat);
        hMid.position.set(sx * (ROOM.xMax - 0.19), yMid, wz);
        g.add(winPl, frT, frB, hMid);
        for (let mi = 0; mi <= 4; mi++) {
          const mz = -wW / 2 + (mi / 4) * wW;
          const isEdge = (mi === 0 || mi === 4);
          const vBar = new THREE.Mesh(new THREE.BoxGeometry(isEdge ? 0.26 : 0.14, wH + 0.16, isEdge ? 0.18 : 0.075), darkMetalMat);
          vBar.position.set(sx * (ROOM.xMax - (isEdge ? 0.18 : 0.19)), yMid, wz + mz);
          g.add(vBar);
        }
      });
      const sideExZ = 4.0;
      const sideExY = groundY(sideExZ, sx * (ROOM.xMax - 1.0)) + 4.4;
      const sExB = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.46, 1.24), darkMetalMat);
      sExB.position.set(sx * (ROOM.xMax - 0.18), sideExY, sideExZ);
      const sExF = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.38), exitMat);
      sExF.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      sExF.position.set(sx * (ROOM.xMax - 0.28), sideExY, sideExZ);
      g.add(sExB, sExF);
    }

    // 5. 천장 노후 콘크리트 대들보 6본 + 희미한 형광 슬릿
    const fluoMat = new THREE.MeshBasicMaterial({ color: 0xaad8d2, transparent: true, opacity: 0.78 });
    this.wonderFadeMats.push({ m: fluoMat, base: 0.78, kind: "dragoninn" });
    for (const bz of [-16.5, -8.5, -0.5, 7.5, 15.5, 23.5]) {
      const bm = new THREE.Mesh(new THREE.BoxGeometry(wallW - 0.2, 0.78, 0.58), beamMat);
      bm.position.set(0, ceilY - 0.39, bz);
      g.add(bm);
    }
    for (const sx of [-1, 1]) {
      for (const fz of [-12.5, 3.5, 19.5]) {
        const ft = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 2.4), fluoMat);
        ft.position.set(sx * 11.2, ceilY - 0.28, fz);
        g.add(ft);
      }
    }

    const diWarm = new THREE.PointLight(0xe8a458, 36, 32, 1.45);
    diWarm.position.set(-16.0, 3.2, ROOM.zMin + 2.4);
    const diTeal1 = new THREE.PointLight(0x66b8b2, 46, 50, 1.40);
    diTeal1.position.set(0, ceilY - 3.0, -2.0);
    const diTeal2 = new THREE.PointLight(0x5ea8a4, 42, 48, 1.42);
    diTeal2.position.set(0, ceilY - 3.2, 14.0);
    const diRed = new THREE.PointLight(0xe85636, 38, 36, 1.48);
    diRed.position.set(0, signY - 0.8, ROOM.zMax - 2.2);
    g.add(diWarm, diTeal1, diTeal2, diRed);
    this.wonderLights.push(
      { l: diWarm,  base: 36, kind: "dragoninn" },
      { l: diTeal1, base: 46, kind: "dragoninn" },
      { l: diTeal2, base: 42, kind: "dragoninn" },
      { l: diRed,   base: 38, kind: "dragoninn" },
    );

    g.visible = !!(this.pal && this.pal.dragoninn);
    batchStaticGroup(g);
    this.scene.add(g);
    this.dragoninnGroup = g;
  }

  /* ── 신 맵 10: 몰소프트 (1988 실사 코닥 35mm 석양 아트리움 — 극장 구조 0%, 만화 느낌 0%!) ── */
  _buildMallsoftArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const L = "/watchroom/textures/lounge/";
    const yF = LOUNGE_FLOOR_Y; // 10.20m — 라운지와 단차 0mm 수평 연결되는 완전 평면 쇼핑몰 광장
    const ceilY = ROOM.h;      // 26.80m — 16.6m 높이의 박공 유리 천창
    const eaveY = yF + 8.0;    // 18.20m — 기둥 주두 및 2층 처마
    const wallW = ROOM.xMax - ROOM.xMin;
    const roomD = ROOM.zMax - ROOM.zMin;
    const midZ  = (ROOM.zMax + ROOM.zMin) / 2;
    const aoMat = this._getAoStripMat();

    // 1. 1988 코닥 저녁 박명 360° 스카이 돔 (camera.far=650 으로 검정 달 클리핑 0%!)
    const skyTex = loadPbrTex(W + "ms_skydome_360.webp", { repeat: [1, 1], color: true, aniso });
    skyTex.wrapS = THREE.RepeatWrapping;
    skyTex.wrapT = THREE.ClampToEdgeWrapping;
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex, color: 0xffffff, side: THREE.BackSide, fog: false, depthWrite: false,
    });
    this.dimFixedMats.push({ m: skyMat, base: new THREE.Color(0xffffff) });
    this.wonderFadeMats.push({ m: skyMat, base: 1.0, kind: "mallsoft" });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(200, 48, 32), skyMat);
    skyDome.position.set(0, yF + 2.0, 2.0);
    g.add(skyDome);

    // 2. 실사 1988 쇼핑몰 PBR 재질 (에이징 테라코타-토프 석고 · 다크 브론즈 루버 · 웜 스톤 주두 · 월넛 벤치)
    const columnPlasterMat = new THREE.MeshStandardMaterial({
      color: 0xc8a49c,
      map: loadPbrTex(W + "ms_plaster_albedo.webp", { repeat: [2, 3], color: true, aniso }),
      normalMap: loadPbrTex(W + "ms_plaster_normal.webp", { repeat: [2, 3], color: false, aniso }),
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: loadPbrTex(W + "ms_plaster_rough.webp", { repeat: [2, 3], color: false, aniso }),
      roughness: 0.80, metalness: 0.01, envMapIntensity: 0.44,
    });
    const warmStoneMat = new THREE.MeshStandardMaterial({
      color: 0xc2b0a6,
      map: loadPbrTex(W + "ms_plaster_albedo.webp", { repeat: [2, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "ms_plaster_normal.webp", { repeat: [2, 1], color: false, aniso }),
      roughness: 0.76, metalness: 0.02, envMapIntensity: 0.42,
    });
    // 천창 루버 슬랫: 쨍한 흰색 대신 images (32)처럼 어두운 브론즈-토프 아노다이징 철골!
    const skylightSteelMat = new THREE.MeshStandardMaterial({
      color: 0x5c4a46,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [2, 1], color: false, aniso }),
      roughness: 0.48, metalness: 0.62, envMapIntensity: 0.72,
    });
    const balconyMat = new THREE.MeshStandardMaterial({
      color: 0x7a625c,
      map: loadPbrTex(W + "ms_plaster_albedo.webp", { repeat: [4, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "ms_plaster_normal.webp", { repeat: [4, 1], color: false, aniso }),
      roughness: 0.78, metalness: 0.04, envMapIntensity: 0.44,
    });
    const terraBlockMat = new THREE.MeshStandardMaterial({
      color: 0xb8867a,
      map: loadPbrTex(W + "ms_tile_albedo.webp", { repeat: [2, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "ms_tile_normal.webp", { repeat: [2, 1], color: false, aniso }),
      roughness: 0.44, metalness: 0.03, envMapIntensity: 0.70,
    });
    const oakBenchMat = new THREE.MeshStandardMaterial({
      color: 0x8a5638,
      map: loadPbrTex(L + "walnut_albedo.webp", { repeat: [2, 1], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.webp", { repeat: [2, 1], color: false, aniso }),
      roughness: 0.42, metalness: 0.03, envMapIntensity: 0.62,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xb89454,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 2], color: false, aniso }),
      roughness: 0.28, metalness: 0.88, envMapIntensity: 1.32,
    });
    const darkBronzeMat = new THREE.MeshStandardMaterial({
      color: 0x221818, roughness: 0.44, metalness: 0.68, envMapIntensity: 0.65,
    });
    const darkSoilMat = new THREE.MeshStandardMaterial({
      color: 0x161210, roughness: 0.96, metalness: 0.0,
    });

    // 절제된 실사 1988 발광 재질 (과포화 만화 핑크 0% — 실제 네온관 & 텅스텐 젖빛 유리!)
    const roseNeonMat = new THREE.MeshBasicMaterial({ color: 0xe87094, transparent: true, opacity: 0.88 });
    const capGlowMat  = new THREE.MeshBasicMaterial({ color: 0xeed8d4, transparent: true, opacity: 0.78 });
    const globeMat    = new THREE.MeshBasicMaterial({ color: 0xffe2be, transparent: true, opacity: 0.90 });
    const roseHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xd96888, transparent: true, opacity: 0.14,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    this.wonderFadeMats.push(
      { m: roseNeonMat, base: 0.88, kind: "mallsoft" },
      { m: capGlowMat,  base: 0.78, kind: "mallsoft" },
      { m: globeMat,    base: 0.90, kind: "mallsoft" },
      { m: roseHaloMat, base: 0.14, kind: "mallsoft" },
    );

    // 3. 거대 원형 열주 12본 (x = ±12.8m — 다크 브론즈 걸레받이 · 에이징 석고 · 절제된 로즈 네온 링 · 3구 펜던트!)
    const colZs = [-17.5, -8.5, 0.5, 9.5, 18.5, 26.5];
    const colX = 12.8;
    const colH = eaveY - yF;
    for (const sx of [-1, 1]) {
      const archBeam = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.25, roomD + 0.6), columnPlasterMat);
      archBeam.position.set(sx * colX, eaveY + 0.52, midZ);
      g.add(archBeam);

      colZs.forEach((cz, ci) => {
        const cx = sx * colX;
        const kick = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.78, 0.36, 24), darkBronzeMat);
        kick.position.set(cx, yF + 0.18, cz);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.70, 0.72, colH - 0.96, 24), columnPlasterMat);
        shaft.position.set(cx, yF + 0.36 + (colH - 0.96) / 2, cz);
        const neonRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.042, 10, 28), roseNeonMat);
        neonRing.rotation.x = Math.PI / 2;
        neonRing.position.set(cx, eaveY - 0.62, cz);
        const cap1 = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.24, 2.02), capGlowMat);
        cap1.position.set(cx, eaveY - 0.44, cz);
        const cap2 = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.32, 2.36), warmStoneMat);
        cap2.position.set(cx, eaveY - 0.16, cz);
        const halo = new THREE.Sprite(roseHaloMat);
        halo.position.set(cx, eaveY - 0.55, cz);
        halo.scale.set(3.4, 2.1, 1);
        g.add(kick, shaft, neonRing, cap1, cap2, halo);

        if (ci < colZs.length - 1) {
          const pz = (cz + colZs[ci + 1]) / 2;
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 2.8, 6), brassMat);
          rod.position.set(cx - sx * 0.15, eaveY - 1.5, pz);
          g.add(rod);
          for (let gi = 0; gi < 3; gi++) {
            const gl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), globeMat);
            gl.position.set(cx - sx * 0.15, eaveY - 1.9 - gi * 0.44, pz);
            g.add(gl);
          }
        }
      });
    }

    // 4. 45° 삼각 박공 브론즈 철골 루버 유리 천창 + 4구 금속 아트리움 투광등 4기
    const ridgeY = ceilY - 0.35;
    const slopeLen = Math.hypot(colX, ridgeY - eaveY);
    const slopeAng = Math.atan2(ridgeY - eaveY, colX);
    const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, roomD + 0.6), skylightSteelMat);
    ridgeBeam.position.set(0, ridgeY, midZ);
    g.add(ridgeBeam);
    for (const sx of [-1, 1]) {
      for (const frac of [0.28, 0.56, 0.82]) {
        const px = sx * colX * frac;
        const py = ridgeY - (ridgeY - eaveY) * frac;
        const purl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, roomD + 0.4), skylightSteelMat);
        purl.position.set(px, py, midZ);
        g.add(purl);
      }
    }
    for (let rz = ROOM.zMin + 0.6; rz <= ROOM.zMax - 0.4; rz += 1.35) {
      for (const sx of [-1, 1]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(slopeLen + 0.2, 0.15, 0.10), skylightSteelMat);
        rib.position.set(sx * (colX / 2), (eaveY + ridgeY) / 2, rz);
        rib.rotation.z = -sx * slopeAng;
        g.add(rib);
      }
    }
    for (const fz of [-14.0, -2.5, 9.0, 20.5]) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.2, 8), darkBronzeMat);
      stem.position.set(0, ridgeY - 1.6, fz);
      const cross1 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.10, 0.14), darkBronzeMat);
      cross1.position.set(0, ridgeY - 3.1, fz);
      const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 1.7), darkBronzeMat);
      cross2.position.set(0, ridgeY - 3.1, fz);
      g.add(stem, cross1, cross2);
      for (const [ox, oz] of [[-0.78, 0], [0.78, 0], [0, -0.78], [0, 0.78]]) {
        const can = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.56), darkBronzeMat);
        can.position.set(ox, ridgeY - 3.1, fz + oz);
        const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.46), globeMat);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(ox, ridgeY - 3.28, fz + oz);
        g.add(can, lens);
      }
    }

    // 5. 2층 복층 아케이드 & 1층 리세스 글래스 부티크 상점가 (묵직한 브론즈-토프 파사드)
    const shopTex = loadPbrTex(W + "ms_storefront_strip.webp", { repeat: [1, 1], color: true, aniso });
    shopTex.wrapS = shopTex.wrapT = THREE.ClampToEdgeWrapping;
    const shopMat = new THREE.MeshPhysicalMaterial({
      map: shopTex, color: 0x362828,
      emissive: 0xffd6c4, emissiveMap: shopTex, emissiveIntensity: 0.88,
      roughness: 0.12, metalness: 0.06, clearcoat: 0.95, clearcoatRoughness: 0.08, envMapIntensity: 1.25,
      transparent: false, depthWrite: true,
    });
    this.wonderFadeMats.push({ m: shopMat, base: 1.0, baseEmissive: 0.88, kind: "mallsoft" });

    const sideBayCenters = [-18.0, -5.0, 8.0, 21.0];
    const sideBayW = 12.6;
    for (const sx of [-1, 1]) {
      const sideCeil = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.50, roomD + 1.0), balconyMat);
      sideCeil.position.set(sx * 16.7, eaveY + 0.85, midZ);
      const balY = yF + 4.85;
      const balSlab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.44, roomD + 0.6), balconyMat);
      balSlab.position.set(sx * 18.4, balY, midZ);
      const balNeon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, roomD), roseNeonMat);
      balNeon.position.set(sx * 16.68, balY - 0.18, midZ);
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.08, roomD), brassMat);
      topRail.position.set(sx * 16.78, balY + 1.18, midZ);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, roomD), darkBronzeMat);
      midRail.position.set(sx * 16.78, balY + 0.62, midZ);
      g.add(sideCeil, balSlab, balNeon, topRail, midRail);

      for (let rz = ROOM.zMin + 0.8; rz <= ROOM.zMax - 0.6; rz += 1.45) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.02, 6), darkBronzeMat);
        post.position.set(sx * 16.78, balY + 0.68, rz);
        g.add(post);
      }

      sideBayCenters.forEach((bz, bi) => {
        const si = sx < 0 ? bi : (3 - bi);
        const u0 = si / 4.0, u1 = (si + 1) / 4.0;
        const makeBayPl = (w, h, xPos, yPos) => {
          const pGeo = new THREE.PlaneGeometry(w, h);
          const uv = pGeo.attributes.uv;
          for (let vi = 0; vi < uv.count; vi++) uv.setX(vi, u0 + uv.getX(vi) * (u1 - u0));
          uv.needsUpdate = true;
          const m = new THREE.Mesh(pGeo, shopMat);
          m.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
          m.position.set(xPos, yPos, bz);
          return m;
        };
        g.add(makeBayPl(sideBayW, 4.45, sx * (ROOM.xMax + 0.15), yF + 2.22));
        g.add(makeBayPl(sideBayW, 3.05, sx * (ROOM.xMax + 0.15), balY + 1.75));
        const divCol = new THREE.Mesh(new THREE.BoxGeometry(0.38, eaveY - yF + 0.4, 0.34), darkBronzeMat);
        divCol.position.set(sx * (ROOM.xMax - 0.05), yF + (eaveY - yF) / 2, bz + sideBayW / 2);
        g.add(divCol);
      });

      const aoFl = new THREE.Mesh(new THREE.PlaneGeometry(1.4, roomD - 0.4), aoMat);
      aoFl.rotation.x = -Math.PI / 2;
      if (sx > 0) aoFl.rotation.z = Math.PI;
      aoFl.position.set(sx * (ROOM.xMax - 0.72), yF + 0.015, midZ);
      g.add(aoFl);
    }

    // 6. 중앙 시그니처 원형 테라코타 쇼핑몰 분수대 (수중 웜 할로겐 글로우 포함!)
    const fZ = -4.8, fR = 3.4;
    const fWall = new THREE.Mesh(new THREE.CylinderGeometry(fR, fR + 0.12, 0.80, 36), terraBlockMat);
    fWall.position.set(0, yF + 0.40, fZ);
    const fCoping = new THREE.Mesh(new THREE.TorusGeometry(fR - 0.06, 0.14, 10, 36), warmStoneMat);
    fCoping.rotation.x = Math.PI / 2;
    fCoping.position.set(0, yF + 0.80, fZ);
    const fWaterMat = new THREE.MeshPhysicalMaterial({
      color: 0x2a7a88, emissive: 0x3b686a, emissiveIntensity: 0.46,
      normalMap: loadPbrTex(W + "fa_water_normal.webp", { repeat: [3, 3], color: false, aniso }),
      normalScale: new THREE.Vector2(0.60, 0.60),
      roughness: 0.08, metalness: 0.06, clearcoat: 1.0, envMapIntensity: 1.55,
    });
    const fWater = new THREE.Mesh(new THREE.CircleGeometry(fR - 0.16, 36), fWaterMat);
    fWater.rotation.x = -Math.PI / 2;
    fWater.position.set(0, yF + 0.68, fZ);
    const fNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.64, 0.42, 18), brassMat);
    fNozzle.position.set(0, yF + 0.65, fZ);
    g.add(fWall, fCoping, fWater, fNozzle);

    this.mallsoftJets = [];
    // ★ 실사 포말 분수 스프레이 & 수면 물보라 링 (원뿔 폴리곤 0% — 교차 포말 스프레이 카드 + 상승 UV 애니메이션!)
    const sprayTex = loadPbrTex(W + "ms_fountain_spray.webp", { repeat: [1, 1], color: true, aniso });
    sprayTex.wrapS = THREE.ClampToEdgeWrapping;
    sprayTex.wrapT = THREE.RepeatWrapping;
    this.mallsoftSprayTex = sprayTex;
    const splashTex = loadPbrTex(W + "ms_splash_ring.webp", { repeat: [1, 1], color: true, aniso });
    splashTex.wrapS = splashTex.wrapT = THREE.ClampToEdgeWrapping;

    const jetMat = new THREE.MeshBasicMaterial({
      map: sprayTex, color: 0xfff0e6, transparent: true, opacity: 0.88,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const splashMat = new THREE.MeshBasicMaterial({
      map: splashTex, color: 0xffece0, transparent: true, opacity: 0.72,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.wonderFadeMats.push(
      { m: fWaterMat, base: 1.0,  baseEmissive: 0.46, kind: "mallsoft" },
      { m: jetMat,    base: 0.88, kind: "mallsoft" },
      { m: splashMat, base: 0.72, kind: "mallsoft" },
    );

    const makeSprayPlume = (w, h, px, py, pz, planes = 3) => {
      const pg = new THREE.Group();
      const pGeo = new THREE.PlaneGeometry(w, h);
      for (let k = 0; k < planes; k++) {
        const pl = new THREE.Mesh(pGeo, jetMat);
        pl.rotation.y = (k / planes) * Math.PI;
        pg.add(pl);
      }
      pg.position.set(px, py, pz);
      return pg;
    };
    // 중앙 주 분수 물기둥 (3면 교차 실사 포말) + 수면 물보라 링
    const mainPlume = makeSprayPlume(1.38, 3.25, 0, yF + 2.25, fZ, 3);
    const mainRing = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), splashMat);
    mainRing.rotation.x = -Math.PI / 2;
    mainRing.position.set(0, yF + 0.70, fZ);
    g.add(mainPlume, mainRing);
    this.mallsoftJets.push({ mesh: mainPlume, baseY: yF + 2.25, baseScaleY: 1.0, phase: 0.0 });

    // 외곽 10개 아치형 보조 물줄기 (안쪽으로 살짝 기울어져 중앙으로 떨어지는 실사 분수!) + 수면 포말 링
    for (let ji = 0; ji < 10; ji++) {
      const ang = (ji / 10) * Math.PI * 2;
      const jr = 1.85;
      const sxJ = Math.cos(ang) * jr, szJ = Math.sin(ang) * jr;
      const subPlume = makeSprayPlume(0.56, 1.52, sxJ, yF + 1.38, fZ + szJ, 2);
      // 중앙을 향해 10도 살짝 기울임
      subPlume.rotation.z = sxJ * 0.08;
      subPlume.rotation.x = -szJ * 0.08;
      const subRing = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), splashMat);
      subRing.rotation.x = -Math.PI / 2;
      subRing.position.set(sxJ, yF + 0.70, fZ + szJ);
      g.add(subPlume, subRing);
      this.mallsoftJets.push({ mesh: subPlume, baseY: yF + 1.38, baseScaleY: 1.0, phase: ji * 0.62 });
    }

    // 7. 팔각 테라코타 화단 & 실사 실내 몰 야자수 4그루 (어두운 실사 보태니컬 톤!)
    const palmTex = loadPbrTex(W + "ms_palm_tree.webp", { repeat: [1, 1], color: true, aniso });
    palmTex.wrapS = palmTex.wrapT = THREE.ClampToEdgeWrapping;
    const palmMat = new THREE.MeshStandardMaterial({
      map: palmTex, color: 0xaa9c94, alphaTest: 0.28, transparent: true, opacity: 1.0,
      depthWrite: true, roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide,
    });
    const planterSpots = [
      [-15.8, -13.0, 7.6, 0.35], [ 15.8, -13.0, 7.8, 1.45],
      [-15.8,  14.0, 7.8, 2.10], [ 15.8,  14.0, 7.6, 0.85],
    ];
    planterSpots.forEach(([px, pz, ph, pyaw]) => {
      const plBase = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.92, 8), terraBlockMat);
      plBase.position.set(px, yF + 0.46, pz);
      const plRim = new THREE.Mesh(new THREE.CylinderGeometry(1.86, 1.86, 0.10, 8), warmStoneMat);
      plRim.position.set(px, yF + 0.94, pz);
      const plSoil = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.62, 0.06, 8), darkSoilMat);
      plSoil.position.set(px, yF + 0.92, pz);
      g.add(plBase, plRim, plSoil);
      const pGeo = new THREE.PlaneGeometry(ph * 0.95, ph);
      for (let k = 0; k < 3; k++) {
        const pl = new THREE.Mesh(pGeo, palmMat);
        pl.position.set(px, yF + 0.85 + ph * 0.48, pz);
        pl.rotation.y = pyaw + (k / 3) * Math.PI;
        g.add(pl);
      }
    });

    // 8. 1988 쇼핑몰 원목 슬랫 벤치 8기 (32석 착석 좌표 1:1 정합)
    const msBenchZs = [6.1, 10.9, 15.7, 20.5];
    const msBenchXs = [-5.35, 5.35];
    msBenchZs.forEach((bz) => {
      msBenchXs.forEach((bx) => {
        const bw = 5.85;
        for (const ox of [-2.2, 2.2]) {
          const ped = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.72), terraBlockMat);
          ped.position.set(bx + ox, yF + 0.22, bz);
          g.add(ped);
        }
        for (let si = 0; si < 3; si++) {
          const slat = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.065, 0.18), oakBenchMat);
          slat.position.set(bx, yF + 0.47, bz - 0.20 + si * 0.20);
          g.add(slat);
        }
        for (let bi = 0; bi < 2; bi++) {
          const back = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.18, 0.06), oakBenchMat);
          back.position.set(bx, yF + 0.72 + bi * 0.22, bz + 0.34 + bi * 0.04);
          back.rotation.x = -0.18;
          g.add(back);
        }
        for (const ax of [-bw / 2 + 0.06, 0, bw / 2 - 0.06]) {
          const armTop = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.68), brassMat);
          armTop.position.set(bx + ax, yF + 0.70, bz + 0.02);
          const armLeg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.06), brassMat);
          armLeg.position.set(bx + ax, yF + 0.57, bz - 0.26);
          const backSup = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.06), brassMat);
          backSup.position.set(bx + ax, yF + 0.76, bz + 0.36);
          backSup.rotation.x = -0.18;
          g.add(armTop, armLeg, backSup);
        }
      });
    });

    for (const sx of [-1, 1]) {
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 4.2, 6), brassMat);
      cab.position.set(sx * 9.5, 25.2, -23.4);
      const endPier = new THREE.Mesh(new THREE.BoxGeometry(6.8, eaveY - yF + 1.0, 0.9), columnPlasterMat);
      endPier.position.set(sx * 16.4, yF + (eaveY - yF + 1.0) / 2, ROOM.zMin - 0.1);
      g.add(cab, endPier);
    }
    // (라운지 텔레포트 독립화: 후면 라운지 문 상단 트림 제거)

    // 9. 무디한 1988 코닥 아트리움 조명 (과노출 제거 → 깊은 그림자와 따뜻한 분수/네온 하이라이트!)
    const msSky1 = new THREE.PointLight(0xc8a4d4, 34, 52, 1.42);
    msSky1.position.set(0, ceilY - 3.6, -5.0);
    const msFnt  = new THREE.PointLight(0xffb484, 32, 28, 1.50);
    msFnt.position.set(0, yF + 2.6, fZ);
    const msRoseL = new THREE.PointLight(0xd96888, 28, 38, 1.48);
    msRoseL.position.set(-11.8, eaveY - 1.6, 5.0);
    const msRoseR = new THREE.PointLight(0xd96888, 28, 38, 1.48);
    msRoseR.position.set( 11.8, eaveY - 1.6, 5.0);
    g.add(msSky1, msFnt, msRoseL, msRoseR);
    this.wonderLights.push(
      { l: msSky1,  base: 34, kind: "mallsoft" },
      { l: msFnt,   base: 32, kind: "mallsoft" },
      { l: msRoseL, base: 28, kind: "mallsoft" },
      { l: msRoseR, base: 28, kind: "mallsoft" },
    );

    g.visible = !!(this.pal && this.pal.mallsoft);
    batchStaticGroup(g, this.mallsoftJets.map((j) => j.mesh));
    this.scene.add(g);
    this.mallsoftGroup = g;
  }

  /* ── 신 맵 11: 트윈 픽스 · 레드 룸 (The Black Lodge — 데이비드 린치 1990 실사 35mm, 극장 구조 0%!) ── */
  _buildTwinPeaksArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const L = "/watchroom/textures/lounge/";
    const yF = LOUNGE_FLOOR_Y; // 10.20m — 완전 평면 쉐브론 지그재그 바닥
    const ceilY = ROOM.h;      // 26.80m — 상단 칠흑의 어둠 속으로 솟는 16.6m 진홍 벨벳 커튼
    const wallW = ROOM.xMax - ROOM.xMin;
    const roomD = ROOM.zMax - ROOM.zMin;
    const midZ  = (ROOM.zMax + ROOM.zMin) / 2;
    const curtH = ceilY - yF + 0.4;

    // 1. 실사 1990 블랙 롯지 PBR 재질 (중후한 진홍 주름 벨벳 · 블랙 벨벳 암체어 · 마호가니 · 브러시드 알루미늄 · 카라라 대리석)
    const velvetDrapeMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6c8cc,
      map: loadPbrTex(W + "tp_velvet_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "tp_velvet_normal.webp", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: loadPbrTex(W + "tp_velvet_rough.webp", { repeat: [1, 1], color: false, aniso }),
      aoMap: loadPbrTex(W + "tp_velvet_ao.webp", { repeat: [1, 1], color: false, aniso }),
      aoMapIntensity: 0.90, roughness: 0.88, metalness: 0.0,
      sheen: 0.88, sheenRoughness: 0.66, sheenColor: new THREE.Color(0xb81a24),
      envMapIntensity: 0.36, side: THREE.DoubleSide,
    });
    const chairVelvetMat = new THREE.MeshPhysicalMaterial({
      color: 0x221b1a,
      map: loadPbrTex(C + "velvet_seat_albedo.webp", { repeat: [1.5, 1.5], color: true, aniso }),
      normalMap: loadPbrTex(C + "velvet_seat_normal.webp", { repeat: [1.5, 1.5], color: false, aniso }),
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: loadPbrTex(C + "velvet_seat_rough.webp", { repeat: [1.5, 1.5], color: false, aniso }),
      roughness: 0.88, metalness: 0.0, sheen: 0.55, sheenRoughness: 0.65, sheenColor: new THREE.Color(0x523430),
      envMapIntensity: 0.38,
    });
    const decoWoodMat = new THREE.MeshStandardMaterial({
      color: 0x482c1d,
      map: loadPbrTex(L + "walnut_albedo.webp", { repeat: [1, 2], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.webp", { repeat: [1, 2], color: false, aniso }),
      roughness: 0.36, metalness: 0.04, envMapIntensity: 0.72,
    });
    const decoBrassMat = new THREE.MeshStandardMaterial({
      color: 0xb89658, roughness: 0.28, metalness: 0.86, envMapIntensity: 1.25,
    });
    const aluminumMat = new THREE.MeshStandardMaterial({
      color: 0xc8ccd2,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [1, 3], color: true, aniso }),
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 3], color: false, aniso }),
      roughnessMap: loadPbrTex(C + "brushed_metal_rough.webp", { repeat: [1, 3], color: false, aniso }),
      roughness: 0.26, metalness: 0.90, envMapIntensity: 1.48,
    });
    const marbleStatueMat = new THREE.MeshStandardMaterial({
      color: 0xf0ebe2,
      map: loadPbrTex(L + "marble_albedo.webp", { repeat: [1, 2], color: true, aniso }),
      normalMap: loadPbrTex(L + "marble_normal.webp", { repeat: [1, 2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.38, metalness: 0.02, envMapIntensity: 0.68,
    });
    const voidCeilMat = new THREE.MeshBasicMaterial({ color: 0x040102 });

    // 발광 재질: 아르데코 토르셰르 웜 텅스텐 업라이트
    const torchGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe2b4, transparent: true, opacity: 0.94 });
    const warmHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xffc880, transparent: true, opacity: 0.20,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    this.wonderFadeMats.push(
      { m: torchGlowMat, base: 0.94, kind: "twinpeaks" },
      { m: warmHaloMat,  base: 0.20, kind: "twinpeaks" },
    );

    // 2. ★ 4면 실제 3D 입체 주름 진홍 벨벳 커튼 벽체 (평면 텍스처가 아닌 진짜 3D 굴곡 지오메트리!)
    const makePleatedCurtain = (width, height, wavesPerMeter = 1.15, amp = 0.24) => {
      const segs = Math.max(24, Math.round(width * 5));
      const geo = new THREE.PlaneGeometry(width, height, segs, 2);
      const pos = geo.attributes.position;
      const uv  = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const w1 = Math.sin(px * wavesPerMeter * Math.PI * 2.0);
        const w2 = 0.35 * Math.sin(px * wavesPerMeter * 2.0 * Math.PI * 2.0 + 1.1);
        // 상단에서 바닥으로 내려오며 자연스럽게 깊어지는 벨벳 드레이프 굴곡
        const hang = 0.78 + 0.22 * (1.0 - (py / height + 0.5));
        pos.setZ(i, (w1 + w2) * amp * hang);
        // U좌표를 실제 미터 단위로 반복 (2.8m당 1타일)
        uv.setX(i, (px + width / 2) / 2.8);
      }
      geo.computeVertexNormals();
      return new THREE.Mesh(geo, velvetDrapeMat);
    };

    // 좌·우 주 벨벳 커튼 벽 (x = ±19.15m) + 기묘한 이중 커튼 복도 틈(20250620_013850 오마주!)
    for (const sx of [-1, 1]) {
      const sideCurt = makePleatedCurtain(roomD + 0.4, curtH, 1.10, 0.26);
      sideCurt.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      sideCurt.position.set(sx * (ROOM.xMax - 0.42), yF + curtH / 2 - 0.1, midZ);
      g.add(sideCurt);

      // 좌·우 측벽 안쪽으로 살짝 겹쳐 서 있는 2중 커튼 날개(복도 알코브 착시!)
      for (const [az, aw] of [[-12.5, 5.2], [11.5, 5.2]]) {
        const wing = makePleatedCurtain(aw, curtH, 1.15, 0.22);
        wing.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
        wing.position.set(sx * (ROOM.xMax - 1.38), yF + curtH / 2 - 0.1, az);
        g.add(wing);
      }
    }
    // 전방(스크린 뒤) 전체 진홍 커튼 벽 (z = -24.1m)
    const frontCurt = makePleatedCurtain(wallW + 0.4, curtH, 1.10, 0.25);
    frontCurt.position.set(0, yF + curtH / 2 - 0.1, ROOM.zMin + 0.85);
    g.add(frontCurt);

    // 후방 전체 빈틈없는 단일 진홍 벨벳 커튼 벽 (라운지 출입구 구멍 0% · 사방 완전 밀폐 레드룸!)
    const rearCurtFull = makePleatedCurtain(wallW + 0.4, curtH, 1.10, 0.25);
    rearCurtFull.rotation.y = Math.PI;
    rearCurtFull.position.set(0, yF + curtH / 2 - 0.1, ROOM.zMax - 0.35);
    g.add(rearCurtFull);
    // 천장 칠흑의 무(Void) 덮개
    const voidCeil = new THREE.Mesh(new THREE.PlaneGeometry(wallW + 2, roomD + 2), voidCeilMat);
    voidCeil.rotation.x = Math.PI / 2;
    voidCeil.position.set(0, ceilY - 0.12, midZ);
    g.add(voidCeil);

    // 3. ★ 블랙 롯지 아르데코 클럽 암체어 24석 (SEATS[0..23] 좌표 1:1 정합 — images 33, 14_38_36 실물 재현!)
    const tpSpec = SEAT_LAYOUTS.twinpeaks;
    const tpCol = tpSpec._colInfo || (tpSpec._colInfo = computeColumnXs(tpSpec));
    const makeArtDecoArmchair = () => {
      const cg = new THREE.Group();
      // 묵직한 블랙 벨벳 시트 베이스 + 두툼한 좌판 쿠션 + 터프팅 등받이
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.28, 0.94), chairVelvetMat);
      base.position.set(0, 0.24, 0.02);
      const cush = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.84), chairVelvetMat);
      cush.position.set(0, 0.45, -0.02);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.72, 0.24), chairVelvetMat);
      back.position.set(0, 0.78, 0.36);
      back.rotation.x = -0.10;
      cg.add(base, cush, back);
      // 아르데코 시그니처: 마호가니 & 브라스 스트라이프가 새겨진 곡면 폭넓은 양팔걸이 + 계단식 원목 다리!
      for (const sx of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.62, 0.96), chairVelvetMat);
        arm.position.set(sx * 0.56, 0.41, 0.04);
        // 팔걸이 전면·상단을 따라 흐르는 곡면 마호가니 + 황동 3줄 플루티드 장식 띠!
        const trimTop = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.98), decoWoodMat);
        trimTop.position.set(sx * 0.56, 0.73, 0.04);
        const trimFront = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.58, 0.08), decoWoodMat);
        trimFront.position.set(sx * 0.56, 0.43, -0.44);
        const brassLine = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.54, 0.095), decoBrassMat);
        brassLine.position.set(sx * 0.56, 0.43, -0.445);
        const footF = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.24), decoWoodMat);
        footF.position.set(sx * 0.56, 0.055, -0.38);
        const footB = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.24), decoWoodMat);
        footB.position.set(sx * 0.56, 0.055,  0.38);
        cg.add(arm, trimTop, trimFront, brassLine, footF, footB);
      }
      return cg;
    };
    const tpRows = tpSpec.rows || 3, tpCols = tpSpec.cols || 8;
    for (let r = 0; r < tpRows; r++) {
      const rz = rowBaseZ(tpSpec, r);
      for (let c = 0; c < tpCols; c++) {
        const ch = makeArtDecoArmchair();
        ch.position.set(tpCol.xs[c], yF, rz);
        g.add(ch);
      }
    }

    // 4. ★ 트윈 픽스 상징 소품 ① — 브러시드 알루미늄 아르데코 토르셰르 플로어 램프 8기 (images 33, 20250620, 14_38_36!)
    const makeTorchereLamp = () => {
      const lg = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.06, 20), aluminumMat);
      base.position.y = 0.03;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 2.15, 10), aluminumMat);
      stem.position.y = 1.10;
      // 역원뿔 메탈릭 트럼펫 갓(Inverted Conical Shade)
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.045, 0.52, 20, 1, true), aluminumMat);
      shade.position.y = 2.38;
      const innerGlow = new THREE.Mesh(new THREE.CircleGeometry(0.30, 18), torchGlowMat);
      innerGlow.rotation.x = -Math.PI / 2;
      innerGlow.position.y = 2.62;
      const halo = new THREE.Sprite(warmHaloMat);
      halo.position.y = 2.85;
      halo.scale.set(2.8, 2.4, 1);
      lg.add(base, stem, shade, innerGlow, halo);
      return lg;
    };
    const lampCoords = [
      [-15.2, -14.5], [15.2, -14.5],
      [-15.2,   4.5], [15.2,   4.5],
      [-15.2,  15.5], [15.2,  15.5],
      [ -2.2,  -6.0], [ 2.2,  -6.0],
    ];
    lampCoords.forEach(([lx, lz]) => {
      const lp = makeTorchereLamp();
      lp.position.set(lx, yF, lz);
      g.add(lp);
    });

    // 5. ★ 트윈 픽스 상징 소품 ② — 고전 백색 카라라 대리석 비너스 조각상 2기 (전방 코너 커튼 앞!)
    const makeVenusStatue = () => {
      const sg = new THREE.Group();
      // 대리석 정사각 좌대
      const ped = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.05, 0.76), marbleStatueMat);
      ped.position.y = 0.525;
      const pedCap = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.10, 0.86), marbleStatueMat);
      pedCap.position.y = 1.08;
      // 고전 조각상 회전체 실루엣 (주름진 하체 드레이퍼리 → 허리 → 흉상 → 목 → 두상!)
      const pts = [
        new THREE.Vector2(0.01, 0.00), new THREE.Vector2(0.32, 0.02),
        new THREE.Vector2(0.28, 0.35), new THREE.Vector2(0.26, 0.78),
        new THREE.Vector2(0.30, 1.06), new THREE.Vector2(0.21, 1.32),
        new THREE.Vector2(0.27, 1.58), new THREE.Vector2(0.29, 1.78),
        new THREE.Vector2(0.11, 1.92), new THREE.Vector2(0.10, 2.02),
        new THREE.Vector2(0.16, 2.16), new THREE.Vector2(0.14, 2.32),
        new THREE.Vector2(0.01, 2.40),
      ];
      const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), marbleStatueMat);
      body.position.y = 1.13;
      body.scale.set(1.0, 1.0, 0.78);
      // 팔 실루엣 (밀로의 비너스 / 블랙 롯지 비너스 포즈)
      const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.42, 6, 10), marbleStatueMat);
      armL.position.set(-0.22, 2.66, 0.08);
      armL.rotation.set(0.35, 0.2, 0.58);
      const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.46, 6, 10), marbleStatueMat);
      armR.position.set( 0.24, 2.50, 0.06);
      armR.rotation.set(0.22, -0.2, -0.35);
      sg.add(ped, pedCap, body, armL, armR);
      return sg;
    };
    const v1 = makeVenusStatue(); v1.position.set(-14.6, yF, -18.2); v1.rotation.y =  0.48; g.add(v1);
    const v2 = makeVenusStatue(); v2.position.set( 14.6, yF, -18.2); v2.rotation.y = -0.48; g.add(v2);

    // 6. ★ 트윈 픽스 상징 소품 ③ — 미니멀 아르데코 마호가니 & 크롬 사이드 테이블 4기 (새턴 램프 제거 · 깔끔한 실사 가구!)
    const makeSaturnTable = () => {
      const tg = new THREE.Group();
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.72), decoWoodMat);
      top.position.y = 0.62;
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.03, 0.75), aluminumMat);
      rim.position.y = 0.62;
      tg.add(top, rim);
      for (const [lx, lz] of [[-0.42, -0.30], [0.42, -0.30], [-0.42, 0.30], [0.42, 0.30]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.020, 0.60, 12), decoWoodMat);
        leg.position.set(lx, 0.30, lz);
        tg.add(leg);
      }
      return tg;
    };
    const tblCoords = [[-1.6, 9.6], [1.6, 9.6], [-1.6, 15.0], [1.6, 15.0]];
    tblCoords.forEach(([tx, tz]) => {
      const tb = makeSaturnTable();
      tb.position.set(tx, yF, tz);
      g.add(tb);
    });

    // 7. 데이비드 린치 1990 블랙 롯지 4축 키아로스쿠로 조명 (토르셰르 웜 텅스텐 + 깊은 진홍 벨벳 스필)
    const tpW1 = new THREE.PointLight(0xffd298, 48, 38, 1.42);
    tpW1.position.set(-10.5, yF + 5.2,  4.0);
    const tpW2 = new THREE.PointLight(0xffd298, 48, 38, 1.42);
    tpW2.position.set( 10.5, yF + 5.2,  4.0);
    const tpW3 = new THREE.PointLight(0xffe0b0, 44, 38, 1.45);
    tpW3.position.set(0, yF + 5.8, -11.0);
    const tpRed = new THREE.PointLight(0xb81a24, 34, 46, 1.48);
    tpRed.position.set(0, yF + 8.5, 14.0);
    g.add(tpW1, tpW2, tpW3, tpRed);
    this.wonderLights.push(
      { l: tpW1,  base: 48, kind: "twinpeaks" },
      { l: tpW2,  base: 48, kind: "twinpeaks" },
      { l: tpW3,  base: 44, kind: "twinpeaks" },
      { l: tpRed, base: 34, kind: "twinpeaks" },
    );

    g.visible = !!(this.pal && this.pal.twinpeaks);
    batchStaticGroup(g);
    this.scene.add(g);
    this.twinpeaksGroup = g;
  }

  /* ── 신 맵 12 (18 HALLS 완성): 풀코어 (Poolcore · 리미널 실내 타일 수영장 — 극장 구조 0%!) ── */
  _buildPoolcoreArchitecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const yF = LOUNGE_FLOOR_Y; // 10.20m — 얕은 리미널 실내 수영장 바닥 (발목까지 찰랑이는 물 위를 걷거나 데크에서 감상!)
    const poolCeilY = yF + 13.8; // 24.00m — SCREEN_POOL 상단(23.39m)과 간섭 0%인 깊은 실내 타일 천장!
    const wallW = ROOM.xMax - ROOM.xMin;
    const roomD = ROOM.zMax - ROOM.zMin;
    const midZ  = (ROOM.zMax + ROOM.zMin) / 2;
    const aoMat = this._getAoStripMat();

    // 1. 풀코어 실사 PBR 재질 (고광택 습기 세라믹 모자이크 타일 · 크롬 파이프/사다리 · 다크 크롬 난간 · 글로시 워터슬라이드)
    const makeTileMat = (repX, repY, tint = 0xd2e0df) => new THREE.MeshStandardMaterial({
      color: tint,
      map: loadPbrTex(W + "pc_tile_albedo.webp", { repeat: [repX, repY], color: true, aniso }),
      normalMap: loadPbrTex(W + "pc_tile_normal.webp", { repeat: [repX, repY], color: false, aniso }),
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: loadPbrTex(W + "pc_tile_rough.webp", { repeat: [repX, repY], color: false, aniso }),
      aoMap: loadPbrTex(W + "pc_tile_ao.webp", { repeat: [repX, repY], color: false, aniso }),
      aoMapIntensity: 0.68, roughness: 0.48, metalness: 0.01, envMapIntensity: 0.58,
    });
    const deckTileMat   = makeTileMat(2.0, 12.0, 0xc8d8d7);
    const colTileMat    = makeTileMat(1.8, 3.6,  0xc2d2d2);
    const islandTileMat = makeTileMat(2.2, 1.2,  0xcadada);
    const ceilTileMat   = makeTileMat(10.0, 14.0, 0xa8bcbc);

    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xdce6ea,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 3], color: false, aniso }),
      roughness: 0.14, metalness: 0.96, envMapIntensity: 1.80,
    });
    const darkRailMat = new THREE.MeshStandardMaterial({
      color: 0x161c1e, roughness: 0.22, metalness: 0.88, envMapIntensity: 1.55,
    });
    const loungerPadMat = new THREE.MeshPhysicalMaterial({
      color: 0xc2dedc, roughness: 0.34, metalness: 0.02, clearcoat: 0.45, clearcoatRoughness: 0.22, envMapIntensity: 0.92,
    });
    // 리미널 워터슬라이드 유광 FRP 파이프 재질 (images (34) & nQSh 오마주 — 젖은 하이글로스 코발트 & 세이지/라벤더!)
    const slideBlueMat = new THREE.MeshPhysicalMaterial({
      color: 0x4b74c8, roughness: 0.12, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.55, side: THREE.DoubleSide,
    });
    const slideLavMat = new THREE.MeshPhysicalMaterial({
      color: 0x7e64b4, roughness: 0.12, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.55, side: THREE.DoubleSide,
    });

    // 2. ★ 애니메이션 출렁이는 에메랄드-터쿼이즈 실내 수영장 수면 (y = yF + 0.16m — 바닥 코우스틱 타일이 비치고 천창 빛이 일렁임!)
    const waterNrm = loadPbrTex(W + "fa_water_normal.webp", { repeat: [10, 14], color: false, aniso });
    waterNrm.wrapS = waterNrm.wrapT = THREE.RepeatWrapping;
    this.poolcoreWaterTex = waterNrm;
    const poolWaterMat = new THREE.MeshPhysicalMaterial({
      color: 0x168088, emissive: 0x0a383c, emissiveIntensity: 0.34,
      normalMap: waterNrm, normalScale: new THREE.Vector2(0.46, 0.46),
      roughness: 0.05, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.04,
      transparent: true, opacity: 0.66, envMapIntensity: 1.90, depthWrite: false,
    });
    this.wonderFadeMats.push({ m: poolWaterMat, base: 0.66, baseEmissive: 0.34, kind: "poolcore" });
    const waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(wallW - 7.6, roomD - 5.2), poolWaterMat);
    waterPlane.rotation.x = -Math.PI / 2;
    waterPlane.position.set(0, yF + 0.16, midZ - 2.2);
    waterPlane.renderOrder = 2;
    g.add(waterPlane);

    // 3. 실내 타일 천장 슬래브 (y = poolCeilY — 광택 타일 천장에 수직 천창 반사가 그대로 맺힘!)
    const ceilSlab = new THREE.Mesh(new THREE.PlaneGeometry(wallW + 0.4, roomD + 0.4), ceilTileMat);
    ceilSlab.rotation.x = Math.PI / 2;
    ceilSlab.position.set(0, poolCeilY, midZ);
    g.add(ceilSlab);

    // 4. ★ 좌·우 타일 보행 데크(yF + 0.26m) + 다크 크롬 안전 난간 + 초고휘도 수직 채광창 샤프트 (ss_6417 오마주!)
    const shaftGlowMat = new THREE.MeshBasicMaterial({ color: 0xf4ffff, transparent: true, opacity: 0.96 });
    const shaftHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xc2f6f4, transparent: true, opacity: 0.24,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    this.wonderFadeMats.push(
      { m: shaftGlowMat, base: 0.96, kind: "poolcore" },
      { m: shaftHaloMat, base: 0.24, kind: "poolcore" },
    );

    const deckW = 4.2;
    const deckH = 0.28;
    for (const sx of [-1, 1]) {
      const deckX = sx * (ROOM.xMax - deckW / 2);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, deckH, roomD), deckTileMat);
      deck.position.set(deckX, yF + deckH / 2, midZ);
      g.add(deck);

      // 수변 다크 크롬 안전 난간 (ss_6417 전경·중경 시그니처 블랙 스틸 핸드레일!)
      const railX = sx * (ROOM.xMax - deckW + 0.22);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, roomD - 6.0), darkRailMat);
      topBar.position.set(railX, yF + deckH + 1.05, midZ - 1.5);
      const midBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, roomD - 6.0), darkRailMat);
      midBar.position.set(railX, yF + deckH + 0.56, midZ - 1.5);
      g.add(topBar, midBar);
      for (let pz = ROOM.zMin + 2.5; pz <= ROOM.zMax - 4.5; pz += 3.8) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.08, 0.07), darkRailMat);
        post.position.set(railX, yF + deckH + 0.54, pz);
        g.add(post);
      }

      // 음산한 비대칭 채광 연출 (ss_6417 오마주): 좌측 벽에만 창백한 수직 채광창 4기, 우측은 깊은 어둠 속 타일 리세스 통로!
      const shaftZs = [-16.5, -6.0, 4.5, 15.0];
      const darkVoidMat = new THREE.MeshBasicMaterial({ color: 0x020809 });
      shaftZs.forEach((sz) => {
        const shH = poolCeilY - (yF + deckH) - 0.1;
        const shW = 2.4;
        for (const ds of [-1, 1]) {
          const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.65, shH + 0.2, 1.05), colTileMat);
          jamb.position.set(sx * (ROOM.xMax - 0.30), yF + deckH + shH / 2, sz + ds * (shW / 2 + 0.50));
          g.add(jamb);
        }
        if (sx < 0) {
          const shPl = new THREE.Mesh(new THREE.PlaneGeometry(shW, shH), shaftGlowMat);
          shPl.rotation.y = Math.PI / 2;
          shPl.position.set(sx * (ROOM.xMax - 0.12), yF + deckH + shH / 2, sz);
          const halo = new THREE.Sprite(shaftHaloMat);
          halo.position.set(sx * (ROOM.xMax - 1.5), yF + 5.2, sz);
          halo.scale.set(5.4, 8.0, 1);
          g.add(shPl, halo);
        } else {
          // 우측은 빛 없는 칠흑의 어두운 리세스 (불길한 백룸 공간감!)
          const darkRec = new THREE.Mesh(new THREE.PlaneGeometry(shW, shH), darkVoidMat);
          darkRec.rotation.y = -Math.PI / 2;
          darkRec.position.set(sx * (ROOM.xMax - 0.12), yF + deckH + shH / 2, sz);
          g.add(darkRec);
        }
      });

      // 천장 모서리 종방향 타일 보
      const cBeam = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, roomD), colTileMat);
      cBeam.position.set(sx * (ROOM.xMax - deckW), poolCeilY - 0.26, midZ);
      g.add(cBeam);
    }

    // 후방 라운지 연결 타일 데크 (z = 23.4..28.8m — 라운지에서 바로 수평 진입!)
    const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(wallW, deckH, 5.5), islandTileMat);
    rearDeck.position.set(0, yF + deckH / 2, ROOM.zMax - 2.75);
    g.add(rearDeck);

    // 5. ★ 수면에서 곧장 솟아오르는 모자이크 타일 원형 기둥 6본 (images (35) 시그니처!)
    const colSpecs = [
      [-12.2, -13.5], [12.2, -13.5],
      [-12.2,   1.5], [12.2,   1.5],
      [-12.2,  16.5], [12.2,  16.5],
    ];
    colSpecs.forEach(([cx, cz]) => {
      const colH = poolCeilY - yF;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, colH, 28), colTileMat);
      col.position.set(cx, yF + colH / 2, cz);
      g.add(col);
    });

    // 6. ★ 우측 전방 리미널 어두운 인접 풀 챔버 포털 & 수중 타일 계단 (ss_6417 우측 오마주!)
    const portalZ = -19.5;
    const pBackMat = new THREE.MeshBasicMaterial({ color: 0x07181a });
    const pPortal = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.2), pBackMat);
    pPortal.rotation.y = -Math.PI / 2;
    pPortal.position.set(ROOM.xMax - 0.10, yF + 2.8, portalZ);
    const pHead = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 6.4), colTileMat);
    pHead.position.set(ROOM.xMax - 0.52, yF + 5.6, portalZ);
    g.add(pPortal, pHead);
    // 수중으로 내려가는 타일 계단 4단
    for (let si = 0; si < 4; si++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 4.6), islandTileMat);
      st.position.set(ROOM.xMax - deckW - 0.26 - si * 0.50, yF + 0.22 - si * 0.055, portalZ);
      g.add(st);
    }

    // 7. ★ 좌측 벽면 스테인리스 곡관 급수 파이프 & 쏟아지는 물줄기 (images (35) 우측 파이프 오마주!)
    const pipeZ = -11.0;
    const pipeBaseX = -ROOM.xMax + 0.25;
    const pVert = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 4.2, 18), chromeMat);
    pVert.position.set(pipeBaseX + 0.55, yF + 2.1, pipeZ);
    const pFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.18, 18), chromeMat);
    pFlange.position.set(pipeBaseX + 0.55, yF + 0.45, pipeZ);
    const pElbow = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.22, 14, 20, Math.PI * 0.72), chromeMat);
    pElbow.position.set(pipeBaseX + 1.16, yF + 4.18, pipeZ);
    pElbow.rotation.z = Math.PI * 0.28;
    g.add(pVert, pFlange, pElbow);

    // 곡관에서 수면으로 아치형으로 쏟아지는 애니메이션 물줄기
    const pourTex = loadPbrTex(W + "ms_fountain_spray.webp", { repeat: [1, 1], color: true, aniso });
    pourTex.wrapS = THREE.ClampToEdgeWrapping;
    pourTex.wrapT = THREE.RepeatWrapping;
    this.poolcorePourTex = pourTex;
    const pourMat = new THREE.MeshBasicMaterial({
      map: pourTex, color: 0xd8fffc, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.wonderFadeMats.push({ m: pourMat, base: 0.85, kind: "poolcore" });
    const pourCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(pipeBaseX + 1.62, yF + 4.45, pipeZ),
      new THREE.Vector3(pipeBaseX + 2.55, yF + 3.45, pipeZ),
      new THREE.Vector3(pipeBaseX + 3.15, yF + 1.65, pipeZ),
      new THREE.Vector3(pipeBaseX + 3.45, yF + 0.16, pipeZ),
    ]);
    const pourMesh = new THREE.Mesh(new THREE.TubeGeometry(pourCurve, 20, 0.22, 12, false), pourMat);
    g.add(pourMesh);

    // 8. ★ 리미널 글로시 워터슬라이드 2쌍 (images (34) & nQSh 오마주 — 좌·우 후방 코너에서 수면으로 우아하게 착수!)
    const makeLiminalSlide = (sx, zOff, xIn, mat) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * (ROOM.xMax - 1.2), poolCeilY + 0.2, zOff),
        new THREE.Vector3(sx * (ROOM.xMax - 1.5), yF + 5.8, zOff),
        new THREE.Vector3(sx * (ROOM.xMax - 2.6), yF + 1.9, zOff - 0.6),
        new THREE.Vector3(sx * (ROOM.xMax - xIn), yF + 0.58, zOff - 1.6),
      ]);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 26, 0.92, 18, false), mat);
      return tube;
    };
    g.add(makeLiminalSlide(-1, 18.8, 6.2, slideBlueMat));
    g.add(makeLiminalSlide(-1, 21.0, 6.2, slideLavMat));
    g.add(makeLiminalSlide( 1, 18.8, 6.2, slideBlueMat));
    g.add(makeLiminalSlide( 1, 21.0, 6.2, slideLavMat));

    // 스테인리스 크롬 수영장 사다리 4기 (수면으로 내려가는 아치형 크롬 손잡이 + 발판 4단!)
    const makePoolLadder = (lx, lz, rotY) => {
      const lg = new THREE.Group();
      for (const ox of [-0.34, 0.34]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.2, 10), chromeMat);
        rail.position.set(ox, 1.1, 0);
        const loop = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 10, 16, Math.PI), chromeMat);
        loop.position.set(ox, 2.2, -0.28);
        loop.rotation.y = Math.PI / 2;
        const backLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.0, 10), chromeMat);
        backLeg.position.set(ox, 1.7, -0.56);
        lg.add(rail, loop, backLeg);
      }
      for (let ri = 0; ri < 4; ri++) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.12), chromeMat);
        rung.position.set(0, 0.38 + ri * 0.34, 0.02);
        lg.add(rung);
      }
      lg.position.set(lx, yF, lz);
      lg.rotation.y = rotY;
      return lg;
    };
    g.add(makePoolLadder(-ROOM.xMax + deckW, -2.0, Math.PI / 2));
    g.add(makePoolLadder( ROOM.xMax - deckW, -2.0, -Math.PI / 2));
    g.add(makePoolLadder(-4.2, ROOM.zMax - 5.5, Math.PI));
    g.add(makePoolLadder( 4.2, ROOM.zMax - 5.5, Math.PI));

    // 9. ★ 극장 의자 0% — 수면 위 모자이크 타일 데크 아일랜드 & 미니멀 풀사이드 벤치 6기 (SEATS[0..23] 1:1 정합!)
    const pcSpec = SEAT_LAYOUTS.poolcore;
    const pcCol = pcSpec._colInfo || (pcSpec._colInfo = computeColumnXs(pcSpec));
    const pcRows = pcSpec.rows || 3;
    for (let r = 0; r < pcRows; r++) {
      const rz = rowBaseZ(pcSpec, r);
      for (const side of [0, 1]) {
        const c0 = side * 4;
        const cx = (pcCol.xs[c0] + pcCol.xs[c0 + 3]) / 2;
        const islW = 7.4, islD = 2.45;
        // 수면(yF + 0.16m) 위로 깨끗하게 솟은 모자이크 타일 드라이 아일랜드 플랫폼 (yF + 0.26m)
        const island = new THREE.Mesh(new THREE.BoxGeometry(islW, 0.28, islD), islandTileMat);
        island.position.set(cx, yF + 0.14, rz);
        // 아일랜드 위 4인용 미니멀 화이트-민트 풀사이드 라운저 벤치 + 크롬 프레임
        const baseBench = new THREE.Mesh(new THREE.BoxGeometry(islW - 0.6, 0.26, 0.92), islandTileMat);
        baseBench.position.set(cx, yF + 0.40, rz + 0.04);
        const cushion = new THREE.Mesh(new THREE.BoxGeometry(islW - 0.72, 0.11, 0.86), loungerPadMat);
        cushion.position.set(cx, yF + 0.58, rz + 0.02);
        const backrest = new THREE.Mesh(new THREE.BoxGeometry(islW - 0.72, 0.44, 0.11), loungerPadMat);
        backrest.position.set(cx, yF + 0.82, rz + 0.44);
        backrest.rotation.x = -0.22;
        g.add(island, baseBench, cushion, backrest);
        for (const ax of [-3.2, 0, 3.2]) {
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.56, 8), chromeMat);
          bar.position.set(cx + ax, yF + 0.78, rz + 0.48);
          bar.rotation.x = -0.22;
          g.add(bar);
        }
      }
    }

    // 10. 풀코어 음산한 비대칭 조명 (좌측 창백한 채광 스필 + 수면 아래 차가운 에메랄드 글로우 + 깊은 우측 암부!)
    // 음산한 비대칭 리미널 수영장 조명 (좌측 차가운 채광 스필 + 수면 아래 고요한 심해 청록 + 원경 미세 깜빡임!)
    const pcL1 = new THREE.PointLight(0xaad8d2, 28, 44, 1.54);
    pcL1.position.set(-14.2, yF + 6.8, -5.0);
    const pcL2 = new THREE.PointLight(0x98cac4, 24, 42, 1.56);
    pcL2.position.set(-14.2, yF + 6.8, 14.0);
    const pcL3 = new THREE.PointLight(0x16807c, 22, 38, 1.50);
    pcL3.position.set(0, yF + 2.2, -4.5);
    const pcL4 = new THREE.PointLight(0x3a6466, 12, 36, 1.62);
    pcL4.position.set(9.5, yF + 5.8, 12.0);
    this.poolcoreFlickerLight = pcL2;
    g.add(pcL1, pcL2, pcL3, pcL4);
    this.wonderLights.push(
      { l: pcL1, base: 28, kind: "poolcore" },
      { l: pcL2, base: 24, kind: "poolcore" },
      { l: pcL3, base: 22, kind: "poolcore" },
      { l: pcL4, base: 12, kind: "poolcore" },
    );

    g.visible = !!(this.pal && this.pal.poolcore);
    batchStaticGroup(g);
    this.scene.add(g);
    this.poolcoreGroup = g;
  }

  /* ── 신 맵 13 (19번째 관): 1989 한국 백화점 (100% 순수 실사 건축 PBR · 폐점 후 아날로그 백화점 아케이드!) ── */
  _buildKdept89Architecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const L = "/watchroom/textures/lounge/";
    const yF = LOUNGE_FLOOR_Y;   // 10.20m
    const hallCeilY = yF + 13.8; // 24.00m
    const sideCeilY = yF + 5.45; // 15.65m
    const wallW = ROOM.xMax - ROOM.xMin;
    const roomD = ROOM.zMax - ROOM.zMin;
    const midZ  = (ROOM.zMax + ROOM.zMin) / 2;
    const aoMat = this._getAoStripMat();

    // 1. 100% 순수 실사 건축 PBR 재질 (트래버틴 석재 · 어쿠스틱 텍스 천장 · 셔터 · 모루 유리 · 월넛 루버 · 화강암)
    const travertineMat = new THREE.MeshStandardMaterial({
      color: 0xd6d0c0,
      map: loadPbrTex(W + "kd89_travertine_albedo.webp", { repeat: [1, 2], color: true, aniso }),
      normalMap: loadPbrTex(W + "kd89_travertine_normal.webp", { repeat: [1, 2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: loadPbrTex(W + "kd89_travertine_rough.webp", { repeat: [1, 2], color: false, aniso }),
      roughness: 0.66, metalness: 0.02, envMapIntensity: 0.48,
    });
    const ceilTileMat = new THREE.MeshStandardMaterial({
      color: 0xc8c6bc,
      map: loadPbrTex(W + "nc_ceil_tile_albedo.webp", { repeat: [8, 12], color: true, aniso }),
      normalMap: loadPbrTex(W + "nc_ceil_tile_normal.webp", { repeat: [8, 12], color: false, aniso }),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: loadPbrTex(W + "nc_ceil_tile_rough.webp", { repeat: [8, 12], color: false, aniso }),
      roughness: 0.90, metalness: 0.02, envMapIntensity: 0.20,
    });
    const sideCeilMat = new THREE.MeshStandardMaterial({
      color: 0xc4c2b6,
      map: loadPbrTex(W + "nc_ceil_tile_albedo.webp", { repeat: [2, 12], color: true, aniso }),
      normalMap: loadPbrTex(W + "nc_ceil_tile_normal.webp", { repeat: [2, 12], color: false, aniso }),
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 0.90, metalness: 0.02, envMapIntensity: 0.22,
    });
    const graniteMat = new THREE.MeshStandardMaterial({
      color: 0x565a58,
      map: loadPbrTex(L + "marble_albedo.webp", { repeat: [2, 2], color: true, aniso }),
      normalMap: loadPbrTex(L + "marble_normal.webp", { repeat: [2, 2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.50, 0.50),
      roughness: 0.34, metalness: 0.05, envMapIntensity: 0.86,
    });
    const brownMarbleMat = new THREE.MeshStandardMaterial({
      color: 0x3e3026,
      map: loadPbrTex(L + "marble_albedo.webp", { repeat: [1, 14], color: true, aniso }),
      roughness: 0.24, metalness: 0.05, envMapIntensity: 1.05,
    });
    const walnutMat = new THREE.MeshStandardMaterial({
      color: 0x5c422e,
      map: loadPbrTex(L + "walnut_albedo.webp", { repeat: [1, 2], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.webp", { repeat: [1, 2], color: false, aniso }),
      roughnessMap: loadPbrTex(L + "walnut_rough.webp", { repeat: [1, 2], color: false, aniso }),
      roughness: 0.44, metalness: 0.02, envMapIntensity: 0.56,
    });
    const darkBronzeMat = new THREE.MeshStandardMaterial({
      color: 0x24201c,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 3], color: false, aniso }),
      roughness: 0.38, metalness: 0.78, envMapIntensity: 0.85,
    });
    const brushedSteelMat = new THREE.MeshStandardMaterial({
      color: 0xb6bcc0,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [1, 3], color: true, aniso }),
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 3], color: false, aniso }),
      roughnessMap: loadPbrTex(C + "brushed_metal_rough.webp", { repeat: [1, 3], color: false, aniso }),
      roughness: 0.26, metalness: 0.90, envMapIntensity: 1.35,
    });
    const agedBrassMat = new THREE.MeshStandardMaterial({
      color: 0xa88a4e,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 2], color: false, aniso }),
      roughness: 0.30, metalness: 0.88, envMapIntensity: 1.25,
    });
    const redTrussMat = new THREE.MeshStandardMaterial({
      color: 0x862822, roughness: 0.44, metalness: 0.48, envMapIntensity: 0.62,
    });
    // 폐점 후 실제 1980s 백화점 상가 주름 철제 셔터 PBR (사진 0%!)
    const shutterMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "nc_shutter_albedo.webp", { repeat: [1.5, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "nc_shutter_normal.webp", { repeat: [1.5, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: loadPbrTex(W + "nc_shutter_rough.webp", { repeat: [1.5, 1], color: false, aniso }),
      color: 0xb8b6aa, roughness: 0.50, metalness: 0.58, envMapIntensity: 0.66,
    });
    // 1980s 세로 모루(Fluted) 반투명 매장 유리 PBR (은은한 내부 잔광, 사진·글자 0%!)
    const flutedTex = loadPbrTex(W + "kd89_fluted_glass.webp", { repeat: [1, 1], color: true, aniso });
    flutedTex.wrapS = flutedTex.wrapT = THREE.ClampToEdgeWrapping;
    const flutedGlassMat = new THREE.MeshPhysicalMaterial({
      map: flutedTex, color: 0x4a483c,
      emissive: 0xe6d8b4, emissiveMap: flutedTex, emissiveIntensity: 0.62,
      roughness: 0.16, metalness: 0.04, clearcoat: 0.92, clearcoatRoughness: 0.08, envMapIntensity: 1.15,
    });
    const velvetPadMat = new THREE.MeshStandardMaterial({
      color: 0x4c1418,
      map: loadPbrTex(C + "velvet_seat_albedo.webp", { repeat: [2, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "velvet_seat_normal.webp", { repeat: [2, 1], color: false, aniso }),
      roughness: 0.92, metalness: 0.0, envMapIntensity: 0.18,
    });
    const glassCaseMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4e6e0, roughness: 0.06, metalness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.05,
      transparent: true, opacity: 0.24, envMapIntensity: 1.60,
    });
    const benchVinylMat = new THREE.MeshStandardMaterial({
      color: 0x3c2820,
      map: loadPbrTex(C + "seat_fullgrain_albedo.webp", { repeat: [1.5, 1.0], color: true, aniso }),
      normalMap: loadPbrTex(C + "seat_fullgrain_normal.webp", { repeat: [1.5, 1.0], color: false, aniso }),
      roughness: 0.42, metalness: 0.04, envMapIntensity: 0.64,
    });
    const trofferGlowMat = new THREE.MeshBasicMaterial({ color: 0xecf2dc, transparent: true, opacity: 0.92 });
    const downlightMat   = new THREE.MeshBasicMaterial({ color: 0xffe8c2, transparent: true, opacity: 0.90 });
    const fluorBarMat    = new THREE.MeshBasicMaterial({ color: 0xeaf4e6, transparent: true, opacity: 0.88 });
    const warmHaloMat    = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xe8e4be, transparent: true, opacity: 0.14,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    this.wonderFadeMats.push(
      { m: flutedGlassMat, base: 1.0,  baseEmissive: 0.62, kind: "kdept89" },
      { m: trofferGlowMat, base: 0.92, kind: "kdept89" },
      { m: downlightMat,   base: 0.90, kind: "kdept89" },
      { m: fluorBarMat,    base: 0.88, kind: "kdept89" },
      { m: warmHaloMat,    base: 0.14, kind: "kdept89" },
    );

    // 2. 어쿠스틱 텍스 천장 + 1989 빨간 철골 파이프 트러스 + 2×4 매립 알루미늄 루버 형광등 트로퍼
    const centerCeil = new THREE.Mesh(new THREE.PlaneGeometry(wallW + 0.4, roomD + 0.4), ceilTileMat);
    centerCeil.rotation.x = Math.PI / 2;
    centerCeil.position.set(0, hallCeilY, midZ);
    g.add(centerCeil);

    // 중앙 천장 매립 2×4 형광등 트로퍼 2열 (실제 80년대 한국 백화점 천장 조명!)
    for (const sx of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.64, roomD - 1.0), brownMarbleMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(sx * 11.4, yF + 0.014, midZ);
      // 공면 Z-fighting 0%: sideCeil(12.64..19.8), dropFace(12.24..12.64), oakEdge(12.02..12.20), col(12.30..13.34)
      const sideCeil = new THREE.Mesh(new THREE.BoxGeometry(7.20, 0.40, roomD + 0.4), sideCeilMat);
      sideCeil.position.set(sx * 16.20, sideCeilY, midZ);
      const dropFace = new THREE.Mesh(new THREE.BoxGeometry(0.40, hallCeilY - sideCeilY, roomD + 0.4), travertineMat);
      dropFace.position.set(sx * 12.44, (sideCeilY + hallCeilY) / 2, midZ);
      const oakEdge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, roomD + 0.2), walnutMat);
      oakEdge.position.set(sx * 12.11, sideCeilY - 0.10, midZ);
      const aoFl = new THREE.Mesh(new THREE.PlaneGeometry(1.4, roomD - 0.4), aoMat);
      aoFl.rotation.x = -Math.PI / 2;
      if (sx > 0) aoFl.rotation.z = Math.PI;
      aoFl.position.set(sx * (ROOM.xMax - 1.35), yF + 0.014, midZ);
      g.add(strip, sideCeil, dropFace, oakEdge, aoFl);

      // 측면 소핏 매립 황동 베젤 다운라이트 & 형광 트로퍼
      for (let dz = -19.5; dz <= 23.5; dz += 5.4) {
        const tfFrame = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.06, 2.15), brushedSteelMat);
        tfFrame.position.set(sx * 15.8, sideCeilY - 0.21, dz);
        const tfPane = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 2.02), trofferGlowMat);
        tfPane.rotation.x = Math.PI / 2;
        tfPane.position.set(sx * 15.8, sideCeilY - 0.245, dz);
        const halo = new THREE.Sprite(warmHaloMat);
        halo.position.set(sx * 15.8, sideCeilY - 0.72, dz);
        halo.scale.set(4.2, 2.6, 1);
        g.add(tfFrame, tfPane, halo);
      }
      for (let dz = -17.0; dz <= 21.0; dz += 7.6) {
        const tfC = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.06, 2.45), darkBronzeMat);
        tfC.position.set(sx * 5.8, hallCeilY - 0.04, dz);
        const tfP = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 2.30), trofferGlowMat);
        tfP.rotation.x = Math.PI / 2;
        tfP.position.set(sx * 5.8, hallCeilY - 0.08, dz);
        g.add(tfC, tfP);
      }
    }

    const trussY = hallCeilY - 1.35;
    for (const tz of [-14.0, -5.0, 4.0, 13.0, 22.0]) {
      const mainPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 24.4, 12), redTrussMat);
      mainPipe.rotation.z = Math.PI / 2;
      mainPipe.position.set(0, trussY, tz);
      const topPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 24.4, 10), brushedSteelMat);
      topPipe.rotation.z = Math.PI / 2;
      topPipe.position.set(0, trussY + 0.82, tz);
      g.add(mainPipe, topPipe);
      for (let bx = -10.5; bx <= 10.5; bx += 3.0) {
        const diag = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 1.32, 6), brushedSteelMat);
        diag.position.set(bx, trussY + 0.41, tz);
        diag.rotation.z = (Math.round(bx) % 2 === 0) ? 0.55 : -0.55;
        g.add(diag);
      }
    }

    // 3. ★ 100% 실사 건축 PBR 매장 외벽 (5연 아케이드 베이: 모루 유리 쇼윈도 ↔ 폐점 철제 셔터 ↔ 월넛 루버 벽체 — 사진 0%!)
    const bayCenters = [-18.0, -8.5, 1.0, 10.5, 20.0];
    const bayW = 8.2, bayH = 4.35;
    for (const sx of [-1, 1]) {
      bayCenters.forEach((bz, bi) => {
        const wx = sx * (ROOM.xMax - 0.14);
        const yBot = yF + 0.24;
        const yMid = yBot + bayH / 2;
        const isShutter = (sx < 0) ? (bi % 2 === 1) : (bi % 2 === 0);

        // 화강암 하단 걸레받이 + 상단 원목/브론즈 셔터 박스
        const kick = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, bayW + 0.44), graniteMat);
        kick.position.set(sx * (ROOM.xMax - 0.24), yF + 0.12, bz);
        const hood = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.36, bayW + 0.52), isShutter ? darkBronzeMat : walnutMat);
        hood.position.set(sx * (ROOM.xMax - 0.28), yBot + bayH + 0.18, bz);
        g.add(kick, hood);
        for (const ds of [-1, 1]) {
          const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.46, bayH, 0.30), isShutter ? darkBronzeMat : walnutMat);
          jamb.position.set(sx * (ROOM.xMax - 0.24), yMid, bz + ds * (bayW / 2 + 0.15));
          g.add(jamb);
        }

        if (isShutter) {
          // 1989 폐점 후 내려진 실제 아연도금 주름 철제 셔터 + 하단 황동 손잡이 바
          const sh = new THREE.Mesh(new THREE.BoxGeometry(0.10, bayH, bayW), shutterMat);
          sh.position.set(wx - sx * 0.04, yMid, bz);
          const bBar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.10, bayW - 0.1), darkBronzeMat);
          bBar.position.set(wx - sx * 0.08, yBot + 0.06, bz);
          g.add(sh, bBar);
        } else {
          // 은은한 잔광이 배어 나오는 1980s 모루(Fluted) 반투명 매장 유리 + 다크 브론즈 4분할 멀리언!
          const pGeo = new THREE.PlaneGeometry(bayW, bayH);
          const uv = pGeo.attributes.uv;
          const si = (bi % 3);
          const u0 = si / 3.0, u1 = (si + 1) / 3.0;
          for (let vi = 0; vi < uv.count; vi++) uv.setX(vi, u0 + uv.getX(vi) * (u1 - u0));
          uv.needsUpdate = true;
          const glPl = new THREE.Mesh(pGeo, flutedGlassMat);
          glPl.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
          glPl.position.set(wx - sx * 0.06, yMid, bz);
          const hTrans = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, bayW), darkBronzeMat);
          hTrans.position.set(wx - sx * 0.12, yBot + bayH * 0.72, bz);
          const brassRail = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.05, bayW), agedBrassMat);
          brassRail.position.set(wx - sx * 0.24, yBot + 0.96, bz);
          g.add(glPl, hTrans, brassRail);
          for (const mz of [-bayW * 0.25, 0, bayW * 0.25]) {
            const mull = new THREE.Mesh(new THREE.BoxGeometry(0.14, bayH, 0.08), darkBronzeMat);
            mull.position.set(wx - sx * 0.12, yMid, bz + mz);
            g.add(mull);
          }
        }
      });
    }

    // 4. 사각 트래버틴 석재 기둥 8본 + 1989 굵은 고딕 층별 안내 사인 + 스테인리스 로비 휴지통 4기
    const sign5Tex = loadPbrTex(W + "kd89_sign_5f.webp", { repeat: [1, 1], color: true, aniso });
    const sign4Tex = loadPbrTex(W + "kd89_sign_4f.webp", { repeat: [1, 1], color: true, aniso });
    // 1980s 흥업백화점 스타일: 스모크 유리 트랜섬 위 골드 채널 입체 간판 (반사·메탈릭 질감!)
    const sign5Mat = new THREE.MeshStandardMaterial({
      map: sign5Tex, color: 0xd8d2c6, emissive: 0xdfd4bc, emissiveMap: sign5Tex, emissiveIntensity: 0.44,
      roughness: 0.24, metalness: 0.36, envMapIntensity: 1.15,
    });
    const sign4Mat = new THREE.MeshStandardMaterial({
      map: sign4Tex, color: 0xd8d2c6, emissive: 0xdfd4bc, emissiveMap: sign4Tex, emissiveIntensity: 0.44,
      roughness: 0.24, metalness: 0.36, envMapIntensity: 1.15,
    });
    this.wonderFadeMats.push(
      { m: sign5Mat, base: 1.0, baseEmissive: 0.44, kind: "kdept89" },
      { m: sign4Mat, base: 1.0, baseEmissive: 0.44, kind: "kdept89" },
    );

    const colZs = [-16.0, -4.0, 8.0, 20.0];
    for (const sx of [-1, 1]) {
      colZs.forEach((cz, ci) => {
        const cx = sx * 12.82;
        const colTopY = sideCeilY - 0.22;
        const kick = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.28, 1.12), graniteMat);
        kick.position.set(cx, yF + 0.14, cz);
        const col = new THREE.Mesh(new THREE.BoxGeometry(1.04, (colTopY - yF) - 0.42, 1.04), travertineMat);
        col.position.set(cx, yF + 0.28 + ((colTopY - yF) - 0.42) / 2, cz);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.14, 1.14), walnutMat);
        cap.position.set(cx, colTopY - 0.07, cz);
        // 기둥 4면 황동 몰딩 띠 (80년대 한국 고급 백화점 디테일!)
        const bRing = new THREE.Mesh(new THREE.BoxGeometry(1.07, 0.05, 1.07), agedBrassMat);
        bRing.position.set(cx, yF + 2.45, cz);
        g.add(kick, col, cap, bRing);

        // 기둥 옆 1980년대 스테인리스 원형 재떨이·휴지통 컬럼 4기
        if (ci === 1 || ci === 2) {
          const urn = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.74, 18), brushedSteelMat);
          urn.position.set(cx - sx * 0.85, yF + 0.37, cz + 0.55);
          const urnTop = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 16), darkBronzeMat);
          urnTop.position.set(cx - sx * 0.85, yF + 0.74, cz + 0.55);
          g.add(urn, urnTop);
        }
      });

      for (const sz of [-10.0, 14.0]) {
        const sBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.86, 3.25), darkBronzeMat);
        sBox.position.set(sx * 12.15, sideCeilY - 0.78, sz);
        const sFace = new THREE.Mesh(new THREE.PlaneGeometry(3.12, 0.76), sx < 0 ? sign5Mat : sign4Mat);
        sFace.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
        sFace.position.set(sx * 12.05, sideCeilY - 0.78, sz);
        g.add(sBox, sFace);
      }
    }

    // 5. ★ 폐점 후 고요한 3D 유리 진열 쇼케이스 4기 (월넛 하부장 + 버건디 벨벳 내부 패드 + 형광등 바 + 투명 유리 — 장난감 소품 0%!)
    const makeEmptyGlassCounter = (sxPos, szPos, rotY) => {
      const sg = new THREE.Group();
      const cw = 3.20, cd = 0.96;
      const base = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.58, cd), walnutMat);
      base.position.y = 0.29;
      const kickB = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.02, 0.10, cd + 0.02), darkBronzeMat);
      kickB.position.y = 0.05;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.12, 0.04, cd - 0.12), velvetPadMat);
      pad.position.y = 0.60;
      const midShelf = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.14, 0.02, cd - 0.20), glassCaseMat);
      midShelf.position.y = 0.82;
      const gBox = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.04, 0.46, cd - 0.04), glassCaseMat);
      gBox.position.y = 0.81;
      const topBarF = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.02, 0.036, 0.036), brushedSteelMat);
      topBarF.position.set(0, 1.04, cd / 2 - 0.01);
      const topBarB = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.02, 0.036, 0.036), brushedSteelMat);
      topBarB.position.set(0, 1.04, -cd / 2 + 0.01);
      const lampBar = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.24, 0.028, 0.038), fluorBarMat);
      lampBar.position.set(0, 1.00, cd / 2 - 0.08);
      sg.add(base, kickB, pad, midShelf, gBox, topBarF, topBarB, lampBar);
      for (const ox of [-cw / 2 + 0.01, cw / 2 - 0.01]) {
        for (const oz of [-cd / 2 + 0.01, cd / 2 - 0.01]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.48, 0.036), brushedSteelMat);
          post.position.set(ox, 0.81, oz);
          sg.add(post);
        }
      }
      sg.position.set(sxPos, yF, szPos);
      sg.rotation.y = rotY;
      return sg;
    };
    g.add(makeEmptyGlassCounter(-15.6, -8.5,  Math.PI / 2));
    g.add(makeEmptyGlassCounter(-15.6, 10.5,  Math.PI / 2));
    g.add(makeEmptyGlassCounter( 15.6, -8.5, -Math.PI / 2));
    g.add(makeEmptyGlassCounter( 15.6, 10.5, -Math.PI / 2));

    // 전방 좌·우 화강암 & 황동 갤러리 디스플레이 단상 + 프로스트 아크릴 라이트 컬럼 2기
    for (const sx of [-1, 1]) {
      const px = sx * 8.8, pz = -11.5;
      const pl = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.56, 1.35), graniteMat);
      pl.position.set(px, yF + 0.28, pz);
      const plTrim = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.05, 1.41), agedBrassMat);
      plTrim.position.set(px, yF + 0.56, pz);
      const lampCol = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.18, 20), flutedGlassMat);
      lampCol.position.set(px, yF + 1.18, pz);
      const lampCap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 20), agedBrassMat);
      lampCap.position.set(px, yF + 1.79, pz);
      g.add(pl, plTrim, lampCol, lampCap);
    }

    // 6. 1989 백화점 매장 휴게 벤치 6기 (24석)
    const kdSpec = SEAT_LAYOUTS.kdept89;
    const kdCol = kdSpec._colInfo || (kdSpec._colInfo = computeColumnXs(kdSpec));
    const kdRows = kdSpec.rows || 3;
    for (let r = 0; r < kdRows; r++) {
      const rz = rowBaseZ(kdSpec, r);
      for (const side of [0, 1]) {
        const c0 = side * 4;
        const cx = (kdCol.xs[c0] + kdCol.xs[c0 + 3]) / 2;
        const bw = 6.55;
        const seatPad = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.16, 0.72), benchVinylMat);
        seatPad.position.set(cx, yF + 0.44, rz);
        const backPad = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.44, 0.14), benchVinylMat);
        backPad.position.set(cx, yF + 0.74, rz + 0.34);
        backPad.rotation.x = -0.14;
        const apron = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.1, 0.08, 0.64), walnutMat);
        apron.position.set(cx, yF + 0.34, rz);
        g.add(seatPad, backPad, apron);
        for (const lx of [-bw / 2 + 0.18, 0, bw / 2 - 0.18]) {
          const legF = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.06), brushedSteelMat);
          legF.position.set(cx + lx, yF + 0.18, rz - 0.28);
          const legB = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.06), brushedSteelMat);
          legB.position.set(cx + lx, yF + 0.18, rz + 0.28);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.68), brushedSteelMat);
          arm.position.set(cx + lx, yF + 0.62, rz + 0.02);
          g.add(legF, legB, arm);
        }
      }
    }

    // 7. 1989 아날로그 백화점 무디한 형광·할로겐 4축 조명
    const kdL1 = new THREE.PointLight(0xe6edd6, 30, 48, 1.48);
    kdL1.position.set(-8.5, hallCeilY - 3.2, -5.0);
    const kdL2 = new THREE.PointLight(0xefe4cc, 30, 48, 1.48);
    kdL2.position.set( 8.5, hallCeilY - 3.2, -5.0);
    const kdL3 = new THREE.PointLight(0xe4ebd4, 28, 46, 1.50);
    kdL3.position.set(-8.5, hallCeilY - 3.2, 14.0);
    const kdL4 = new THREE.PointLight(0xede2ca, 28, 46, 1.50);
    kdL4.position.set( 8.5, hallCeilY - 3.2, 14.0);
    g.add(kdL1, kdL2, kdL3, kdL4);
    this.wonderLights.push(
      { l: kdL1, base: 30, kind: "kdept89" },
      { l: kdL2, base: 30, kind: "kdept89" },
      { l: kdL3, base: 28, kind: "kdept89" },
      { l: kdL4, base: 28, kind: "kdept89" },
    );

    g.visible = !!(this.pal && this.pal.kdept89);
    batchStaticGroup(g);
    this.scene.add(g);
    this.kdept89Group = g;
  }

  /* ── 신 맵 14 (20 HALLS 완성): 1990s 한국 마트 (100% 순수 실사 건축 PBR · 심야 폐장 후 창고형 할인매장!) ── */
  _buildKmart90Architecture() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const yF = LOUNGE_FLOOR_Y;   // 10.20m
    const hallCeilY = yF + 13.8; // 24.00m
    const wallW = ROOM.xMax - ROOM.xMin;
    const roomD = ROOM.zMax - ROOM.zMin;
    const midZ  = (ROOM.zMax + ROOM.zMin) / 2;
    const aoMat = this._getAoStripMat();

    // 1. 100% 순수 실사 창고 건축 PBR 재질 (시멘트 블록 · 골판 스틸 천장 · 셔터 · 크라프트 박스 · 위험 경고 띠)
    const concreteColMat = new THREE.MeshStandardMaterial({
      color: 0xc2c6c0,
      map: loadPbrTex(W + "kd89_wall_albedo.webp", { repeat: [1, 3], color: true, aniso }),
      normalMap: loadPbrTex(W + "kd89_wall_normal.webp", { repeat: [1, 3], color: false, aniso }),
      roughness: 0.82, metalness: 0.0, envMapIntensity: 0.28,
    });
    const corCeilMat = new THREE.MeshStandardMaterial({
      color: 0x3a4042,
      map: loadPbrTex(W + "km90_corrugated_albedo.webp", { repeat: [12, 16], color: true, aniso }),
      normalMap: loadPbrTex(W + "km90_corrugated_normal.webp", { repeat: [12, 16], color: false, aniso }),
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.72, metalness: 0.42, envMapIntensity: 0.45,
    });
    const silverDuctMat = new THREE.MeshStandardMaterial({
      color: 0xaeb6ba,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [2, 8], color: true, aniso }),
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [2, 8], color: false, aniso }),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.34, metalness: 0.86, envMapIntensity: 1.25,
    });
    const rackGreenMat = new THREE.MeshStandardMaterial({
      color: 0x1b5238, roughness: 0.46, metalness: 0.54, envMapIntensity: 0.58,
    });
    const rackWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xc8cac4, roughness: 0.52, metalness: 0.32, envMapIntensity: 0.48,
    });
    const palletYellowMat = new THREE.MeshStandardMaterial({
      color: 0xb8942e, roughness: 0.62, metalness: 0.04, envMapIntensity: 0.34,
    });
    const woodPalletMat = new THREE.MeshStandardMaterial({
      color: 0x7e6648, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.20,
    });
    const kraftBoxMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "km90_kraft_box_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "km90_kraft_box_normal.webp", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: loadPbrTex(W + "km90_kraft_box_rough.webp", { repeat: [1, 1], color: false, aniso }),
      roughness: 0.86, metalness: 0.0, envMapIntensity: 0.22,
    });
    const shrinkWrapMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8e0dc, roughness: 0.16, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.10,
      transparent: true, opacity: 0.32, envMapIntensity: 1.45,
    });
    const shutterMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "nc_shutter_albedo.webp", { repeat: [1.5, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "nc_shutter_normal.webp", { repeat: [1.5, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: loadPbrTex(W + "nc_shutter_rough.webp", { repeat: [1.5, 1], color: false, aniso }),
      color: 0x9ea6a4, roughness: 0.52, metalness: 0.58, envMapIntensity: 0.60,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "km90_hazard_stripe.webp", { repeat: [2, 1], color: true, aniso }),
      roughness: 0.64, metalness: 0.04, envMapIntensity: 0.32,
    });
    const redPipeMat = new THREE.MeshStandardMaterial({
      color: 0x922620, roughness: 0.42, metalness: 0.48, envMapIntensity: 0.62,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x1e2224, roughness: 0.48, metalness: 0.72, envMapIntensity: 0.58,
    });
    const dadoGreenMat = new THREE.MeshStandardMaterial({
      color: 0x1e4434, roughness: 0.76, metalness: 0.04, envMapIntensity: 0.24,
    });
    const yellowLineMat = new THREE.MeshStandardMaterial({
      color: 0xc2a034, roughness: 0.64, metalness: 0.0,
    });
    const benchGreenMat = new THREE.MeshStandardMaterial({
      color: 0x26543c,
      map: loadPbrTex(C + "seat_fullgrain_albedo.webp", { repeat: [1.5, 1.0], color: true, aniso }),
      normalMap: loadPbrTex(C + "seat_fullgrain_normal.webp", { repeat: [1.5, 1.0], color: false, aniso }),
      roughness: 0.46, metalness: 0.02, envMapIntensity: 0.52,
    });
    const wiredGlassTex = loadPbrTex(W + "nc_wired_glass.webp", { repeat: [1, 1], color: true, aniso });
    const coldDoorGlassMat = new THREE.MeshStandardMaterial({
      map: wiredGlassTex, color: 0x364a4c, emissive: 0x9ed4d2, emissiveMap: wiredGlassTex, emissiveIntensity: 0.68,
      roughness: 0.22, metalness: 0.08,
    });
    const fluoMat = new THREE.MeshBasicMaterial({ color: 0xeef8ee, transparent: true, opacity: 0.94 });
    const fluoHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xd0ebd4, transparent: true, opacity: 0.14,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    this.wonderFadeMats.push(
      { m: coldDoorGlassMat, base: 1.0,  baseEmissive: 0.68, kind: "kmart90" },
      { m: fluoMat,          base: 0.94, kind: "kmart90" },
      { m: fluoHaloMat,      base: 0.14, kind: "kmart90" },
    );

    // 2. 골판 스틸 노출 천장 + 철골 H-빔 + 대형 원형 은색 공조 덕트 3줄 + 빨간 소방 배관 + 줄형광등
    const ceilPl = new THREE.Mesh(new THREE.PlaneGeometry(wallW + 0.4, roomD + 0.4), corCeilMat);
    ceilPl.rotation.x = Math.PI / 2;
    ceilPl.position.set(0, hallCeilY, midZ);
    g.add(ceilPl);

    for (const bz of [-18.0, -10.0, -2.0, 6.0, 14.0, 22.0]) {
      const hBeam = new THREE.Mesh(new THREE.BoxGeometry(wallW - 0.2, 0.58, 0.34), darkSteelMat);
      hBeam.position.set(0, hallCeilY - 0.35, bz);
      g.add(hBeam);
    }
    for (const dx of [-13.8, 0, 13.8]) {
      const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, roomD - 0.6, 18), silverDuctMat);
      duct.rotation.x = Math.PI / 2;
      duct.position.set(dx, hallCeilY - 1.35, midZ);
      g.add(duct);
      for (let dz = -20.0; dz <= 24.0; dz += 5.5) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.04, 8, 18), darkSteelMat);
        ring.position.set(dx, hallCeilY - 1.35, dz);
        g.add(ring);
      }
    }
    for (const sx of [-1, 1]) {
      // 바닥 노란 안전 통로 라인 (x = ±11.2m) + 시멘트 블록 벽 하단 짙은 초록 페인트 허리띠
      const floorLine = new THREE.Mesh(new THREE.PlaneGeometry(0.14, roomD - 1.4), yellowLineMat);
      floorLine.rotation.x = -Math.PI / 2;
      floorLine.position.set(sx * 11.2, yF + 0.015, midZ);
      const wallDado = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.35, roomD - 0.4), dadoGreenMat);
      wallDado.position.set(sx * (ROOM.xMax - 0.04), yF + 0.675, midZ);
      const dadoTrim = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.08, roomD - 0.4), yellowLineMat);
      dadoTrim.position.set(sx * (ROOM.xMax - 0.05), yF + 1.38, midZ);
      const fPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, roomD - 0.6, 10), redPipeMat);
      fPipe.rotation.x = Math.PI / 2;
      fPipe.position.set(sx * 9.8, hallCeilY - 0.95, midZ);
      g.add(floorLine, wallDado, dadoTrim, fPipe);

      for (const fx of [5.4, 11.4]) {
        for (let fz = -18.5; fz <= 23.5; fz += 5.2) {
          const fix = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 3.6), rackWhiteMat);
          fix.position.set(sx * fx, hallCeilY - 1.55, fz);
          const tube = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 3.45), fluoMat);
          tube.position.set(sx * fx, hallCeilY - 1.61, fz);
          g.add(fix, tube);
        }
      }
      const aoFl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, roomD - 0.4), aoMat);
      aoFl.rotation.x = -Math.PI / 2;
      if (sx > 0) aoFl.rotation.z = Math.PI;
      aoFl.position.set(sx * (ROOM.xMax - 1.65), yF + 0.015, midZ);
      g.add(aoFl);
    }

    // 3. 콘크리트 기둥 8본 (노란-검정 위험 경고 범퍼 띠!) + 천장 CCTV 돔 카메라 2기
    const colZs = [-16.0, -4.0, 8.0, 20.0];
    const colH = hallCeilY - yF;
    for (const sx of [-1, 1]) {
      colZs.forEach((cz) => {
        const cx = sx * 13.0;
        const col = new THREE.Mesh(new THREE.BoxGeometry(1.10, colH - 1.15, 1.10), concreteColMat);
        col.position.set(cx, yF + 1.15 + (colH - 1.15) / 2, cz);
        const hazBase = new THREE.Mesh(new THREE.BoxGeometry(1.16, 1.15, 1.16), hazardMat);
        hazBase.position.set(cx, yF + 0.575, cz);
        g.add(col, hazBase);
      });
    }
    for (const cz of [-6.0, 12.0]) {
      const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 8), darkSteelMat);
      mount.position.set(0, hallCeilY - 0.8, cz);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), darkSteelMat);
      dome.position.set(0, hallCeilY - 1.65, cz);
      g.add(mount, dome);
    }

    // 4. ★ 100% 실사 창고형 3D 철제 파렛트 랙 + 크라프트 골판지 박스 적재 + 하역장 셔터 & 냉장창고 철문 (단색 장난감/사진 0%!)
    const bayZs = [-18.0, -9.0, 0.0, 9.0, 18.0];
    const bayW = 7.8, rackD = 1.85;
    for (const sx of [-1, 1]) {
      const rxCenter = sx * (ROOM.xMax - rackD / 2 - 0.14);
      const rxFront  = sx * (ROOM.xMax - rackD - 0.14);

      bayZs.forEach((bz, bi) => {
        // 중앙 1베이(bi === 2)는 냉장·하역 창고 출입구 (아연도금 셔터 + 철망 유리 양개문 — 실제 마트 동선!)
        if (bi === 2) {
          const dW = 5.2, dH = 4.2;
          const sh = new THREE.Mesh(new THREE.BoxGeometry(0.14, dH, dW), shutterMat);
          sh.position.set(sx * (ROOM.xMax - 0.16), yF + dH / 2, bz);
          const hood = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, dW + 0.4), darkSteelMat);
          hood.position.set(sx * (ROOM.xMax - 0.24), yF + dH + 0.22, bz);
          // 셔터 옆 철망 유리창이 달린 스테인리스 냉장창고 스윙 도어
          const doorZ = bz + 3.4;
          const swDoor = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.75, 1.35), silverDuctMat);
          swDoor.position.set(sx * (ROOM.xMax - 0.18), yF + 1.375, doorZ);
          const port = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.72), coldDoorGlassMat);
          port.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
          port.position.set(sx * (ROOM.xMax - 0.26), yF + 1.88, doorZ);
          g.add(sh, hood, swDoor, port);
          for (const ds of [-1, 1]) {
            const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.05, 12), hazardMat);
            bollard.position.set(sx * (ROOM.xMax - 0.85), yF + 0.525, bz + ds * (dW / 2 + 0.25));
            g.add(bollard);
          }
          return;
        }

        // 나머지 4베이: 실제 3D 중량물 창고형 파렛트 랙 (화이트 기둥 + 초록 로드 빔 3단 + 크라프트 골판지 팔레트 적재!)
        for (const dzOff of [-bayW / 2, 0, bayW / 2]) {
          const postF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.8, 0.14), rackWhiteMat);
          postF.position.set(rxFront, yF + 3.4, bz + dzOff);
          const postB = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.8, 0.14), rackWhiteMat);
          postB.position.set(sx * (ROOM.xMax - 0.20), yF + 3.4, bz + dzOff);
          g.add(postF, postB);
        }
        // 하단 노란 철제 보호 범퍼 레일
        const railGuard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, bayW + 0.2), palletYellowMat);
        railGuard.position.set(rxFront - sx * 0.08, yF + 0.09, bz);
        g.add(railGuard);

        for (const by of [2.10, 4.35, 6.55]) {
          const beamF = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, bayW), rackGreenMat);
          beamF.position.set(rxFront, yF + by, bz);
          const beamB = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, bayW), rackGreenMat);
          beamB.position.set(sx * (ROOM.xMax - 0.20), yF + by, bz);
          g.add(beamF, beamB);
        }

        // 3단(바닥 0.0m · 2층 2.19m · 3층 4.44m) 모두 100% 실제 크라프트 골판지 팔레트 박스 & 수축필름 팔레트 적재!
        for (const [ti, tierY] of [[0, 0.0], [1, 2.19], [2, 4.44]]) {
          for (const [pi, pzOff] of [[0, -1.95], [1, 1.95]]) {
            const pal = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.15, 2.85), (ti === 0) ? palletYellowMat : woodPalletMat);
            pal.position.set(rxCenter, yF + tierY + 0.075, bz + pzOff);
            g.add(pal);

            // 팔레트 위 자연스럽게 2단으로 적재된 골판지 배송 카톤 박스들 (색상·높이 미세 변주!)
            for (const [dxB, dzB, bh, dyOff] of [
              [-0.32, -0.72, 0.72, 0.00], [ 0.32, -0.72, 0.72, 0.00],
              [-0.32,  0.72, 0.72, 0.00], [ 0.32,  0.72, 0.72, 0.00],
              [ 0.00, -0.68, 0.68, 0.72], [ 0.00,  0.68, 0.68, 0.72],
            ]) {
              const bwB = (dyOff > 0) ? 1.18 : 0.58;
              const box = new THREE.Mesh(new THREE.BoxGeometry(bwB, bh, 1.24), kraftBoxMat);
              box.position.set(rxCenter + dxB, yF + tierY + 0.15 + dyOff + bh / 2, bz + pzOff + dzB);
              g.add(box);
            }
            // 일부 팔레트는 실제 창고형 마트 특유의 투명 랩(Shrink-wrap) 포장 반사 덮개!
            if ((bi + ti + pi) % 3 === 0) {
              const wrap = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.44, 2.74), shrinkWrapMat);
              wrap.position.set(rxCenter, yF + tierY + 0.15 + 0.72, bz + pzOff);
              g.add(wrap);
            }
          }
        }
      });
    }

    // 5. 천장 매달림 90년대 굵은 고딕 통로 안내판 (노란 식품 / 파란 가전)
    const signYTex = loadPbrTex(W + "km90_sign_yellow.webp", { repeat: [1, 1], color: true, aniso });
    const signBTex = loadPbrTex(W + "km90_sign_blue.webp",   { repeat: [1, 1], color: true, aniso });
    // 1990s 한국 마트 코발트블루 PVC 행잉 간판 (전화기 · 뚜띠 균일가전 스타일!)
    const signYMat = new THREE.MeshStandardMaterial({
      map: signYTex, color: 0xdce0ee, emissive: 0x9eb0e6, emissiveMap: signYTex, emissiveIntensity: 0.42,
      roughness: 0.46, metalness: 0.04, envMapIntensity: 0.55, side: THREE.DoubleSide,
    });
    const signBMat = new THREE.MeshStandardMaterial({
      map: signBTex, color: 0xdce0ee, emissive: 0x9eb0e6, emissiveMap: signBTex, emissiveIntensity: 0.42,
      roughness: 0.46, metalness: 0.04, envMapIntensity: 0.55, side: THREE.DoubleSide,
    });
    this.wonderFadeMats.push(
      { m: signYMat, base: 1.0, baseEmissive: 0.42, kind: "kmart90" },
      { m: signBMat, base: 1.0, baseEmissive: 0.42, kind: "kmart90" },
    );
    [[-9.2, -10.0, signYMat], [9.2, -10.0, signBMat], [-9.2, 10.0, signYMat], [9.2, 10.0, signBMat]].forEach(([hx, hz, smat]) => {
      const sY = yF + 5.6;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.96, 0.08), smat);
      panel.position.set(hx, sY, hz);
      const wireL = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, hallCeilY - sY - 0.5, 6), silverDuctMat);
      wireL.position.set(hx - 1.5, (hallCeilY + sY + 0.5) / 2, hz);
      const wireR = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, hallCeilY - sY - 0.5, 6), silverDuctMat);
      wireR.position.set(hx + 1.5, (hallCeilY + sY + 0.5) / 2, hz);
      g.add(panel, wireL, wireR);
    });

    // 6. 전방 좌·우 폐장 후 아일랜드 부스 (좌: 빨강/흰색 천막 어닝 스테인리스 시식대 / 우: 빈 초록 철제 평대 & 적재 팔레트 — 장난감 음식 0%!)
    const awningTex = loadPbrTex(W + "km90_awning.webp", { repeat: [2, 1], color: true, aniso });
    const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.80, side: THREE.DoubleSide });

    const lBooth = new THREE.Group();
    const lBase = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.86, 1.75), rackWhiteMat);
    lBase.position.y = 0.43;
    const lTop = new THREE.Mesh(new THREE.BoxGeometry(3.18, 0.06, 1.82), silverDuctMat);
    lTop.position.y = 0.89;
    const awnCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 3.30, 16, 1, true, 0, Math.PI), awningMat);
    awnCyl.rotation.z = Math.PI / 2;
    awnCyl.position.set(0, 2.38, 0);
    lBooth.add(lBase, lTop, awnCyl);
    for (const [px, pz] of [[-1.52, -0.86], [1.52, -0.86], [-1.52, 0.86], [1.52, 0.86]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.40, 8), silverDuctMat);
      pole.position.set(px, 1.20, pz);
      lBooth.add(pole);
    }
    lBooth.position.set(-8.6, yF, -11.8);
    lBooth.rotation.y = 0.24;
    g.add(lBooth);

    const rBooth = new THREE.Group();
    const rPal = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 1.8), palletYellowMat);
    rPal.position.y = 0.08;
    rBooth.add(rPal);
    for (const [bx, bz, bh, by] of [[-0.6, -0.4, 0.72, 0.16], [0.6, -0.4, 0.72, 0.16], [-0.6, 0.4, 0.72, 0.16], [0.6, 0.4, 0.72, 0.16], [0, 0, 0.68, 0.88]]) {
      const cb = new THREE.Mesh(new THREE.BoxGeometry(1.08, bh, 0.72), kraftBoxMat);
      cb.position.set(bx, by + bh / 2, bz);
      rBooth.add(cb);
    }
    rBooth.position.set(8.6, yF, -11.8);
    rBooth.rotation.y = -0.24;
    g.add(rBooth);

    // 7. 3D 크롬 쇼핑카트 4대 + 1990s 마트 쉼터 벤치 6기 (24석)
    const makeShoppingCart = (cx, cz, ry) => {
      const cg = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.04, 0.96), silverDuctMat);
      frame.position.y = 0.18;
      cg.add(frame);
      for (const [wx, wz] of [[-0.26, -0.38], [0.26, -0.38], [-0.26, 0.38], [0.26, 0.38]]) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 10), darkSteelMat);
        wh.rotation.z = Math.PI / 2;
        wh.position.set(wx, 0.065, wz);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 6), silverDuctMat);
        leg.position.set(wx, 0.36, wz * 0.85);
        cg.add(wh, leg);
      }
      const bFloor = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.03, 0.84), silverDuctMat);
      bFloor.position.set(0, 0.56, -0.04);
      const topRimF = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.025, 0.025), silverDuctMat);
      topRimF.position.set(0, 0.96, -0.48);
      const topRimL = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.90), silverDuctMat);
      topRimL.position.set(-0.30, 0.98, -0.03);
      const topRimR = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.90), silverDuctMat);
      topRimR.position.set( 0.30, 0.98, -0.03);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.62, 10), redPipeMat);
      handle.rotation.z = Math.PI / 2;
      handle.position.set(0, 1.02, 0.44);
      cg.add(bFloor, topRimF, topRimL, topRimR, handle);
      for (let wi = -2; wi <= 2; wi++) {
        const ribL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5), silverDuctMat);
        ribL.position.set(-0.29, 0.77, wi * 0.18 - 0.03);
        const ribR = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5), silverDuctMat);
        ribR.position.set( 0.29, 0.77, wi * 0.18 - 0.03);
        cg.add(ribL, ribR);
      }
      cg.position.set(cx, yF, cz);
      cg.rotation.y = ry;
      return cg;
    };
    g.add(makeShoppingCart(-10.8, -5.8,  0.35));
    g.add(makeShoppingCart( 10.9, -4.5, -0.42));
    g.add(makeShoppingCart(-11.0, 14.8,  2.85));
    g.add(makeShoppingCart( 11.1, 15.6, -2.75));

    const kmSpec = SEAT_LAYOUTS.kmart90;
    const kmCol = kmSpec._colInfo || (kmSpec._colInfo = computeColumnXs(kmSpec));
    const kmRows = kmSpec.rows || 3;
    for (let r = 0; r < kmRows; r++) {
      const rz = rowBaseZ(kmSpec, r);
      for (const side of [0, 1]) {
        const c0 = side * 4;
        const cx = (kmCol.xs[c0] + kmCol.xs[c0 + 3]) / 2;
        const bw = 6.55;
        const seatPad = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.14, 0.68), benchGreenMat);
        seatPad.position.set(cx, yF + 0.44, rz);
        const backPad = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.42, 0.12), benchGreenMat);
        backPad.position.set(cx, yF + 0.72, rz + 0.32);
        backPad.rotation.x = -0.14;
        const rail = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.07, 0.07), silverDuctMat);
        rail.position.set(cx, yF + 0.34, rz);
        g.add(seatPad, backPad, rail);
        for (const lx of [-bw / 2 + 0.22, 0, bw / 2 - 0.22]) {
          const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.38, 8), silverDuctMat);
          legF.position.set(cx + lx, yF + 0.19, rz - 0.24);
          const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.38, 8), silverDuctMat);
          legB.position.set(cx + lx, yF + 0.19, rz + 0.24);
          g.add(legF, legB);
        }
      }
    }

    // 8. 심야 창고형 마트 차가운 녹백색 형광등 4축 조명 (과노출 제거 → 깊은 창고 그림자!)
    const kmL1 = new THREE.PointLight(0xe0f0e2, 32, 50, 1.48);
    kmL1.position.set(-7.5, hallCeilY - 3.0, -5.0);
    const kmL2 = new THREE.PointLight(0xe0f0e2, 32, 50, 1.48);
    kmL2.position.set( 7.5, hallCeilY - 3.0, -5.0);
    const kmL3 = new THREE.PointLight(0xd8e8dc, 28, 48, 1.50);
    kmL3.position.set(-7.5, hallCeilY - 3.0, 14.0);
    const kmL4 = new THREE.PointLight(0xd8e8dc, 28, 48, 1.50);
    kmL4.position.set( 7.5, hallCeilY - 3.0, 14.0);
    g.add(kmL1, kmL2, kmL3, kmL4);
    this.wonderLights.push(
      { l: kmL1, base: 32, kind: "kmart90" },
      { l: kmL2, base: 32, kind: "kmart90" },
      { l: kmL3, base: 28, kind: "kmart90" },
      { l: kmL4, base: 28, kind: "kmart90" },
    );

    g.visible = !!(this.pal && this.pal.kmart90);
    batchStaticGroup(g);
    this.scene.add(g);
    this.kmart90Group = g;
  }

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
    if (spec.flatPlaza) return; // 비극장 평면 광장(몰소프트 등): 계단·알루미늄 코·통로 LED 완전 생략!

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
    const rc = spec.rows || SEAT_ROWS;
    const nosingTrim = new THREE.InstancedMesh(new THREE.BoxGeometry(floorW - 0.6, 0.026, 0.046), this.stepHousingMat, Math.max(1, rc - 1));
    const stepStrips = new THREE.InstancedMesh(new THREE.BoxGeometry(floorW - 0.8, 0.011, 0.014), this.stepStripMat, Math.max(1, rc - 1));
    const underGlowGeo = new THREE.PlaneGeometry(floorW - 0.8, 0.34);
    const stepUnderGlows = new THREE.InstancedMesh(underGlowGeo, this.stepUnderGlowMat, Math.max(1, rc - 1));

    // 2) 계단식 라이저 (VIP 5단 와이드 단차 / 일반 16단 단차 동적 대응)
    for (let r = 1; r < rc; r++) {
      const topY = rowBaseY(spec, r);
      const stepH = Math.max(0.2, topY - baseFloorY);
      const zFrontCenter = rowBaseZ(spec, r) - spec.rowPitch / 2;
      const zBackCenter = (r === rc - 1) ? ROOM.zMax : (zFrontCenter + spec.rowPitch);

      if (spec.curve > 0.004) {
        // 7분할 곡면 계단 (양끝 좌석 곡률에 정확히 맞춤)
        const segs = 7;
        const segW = floorW / segs;
        for (let si = 0; si < segs; si++) {
          const sx = ROOM.xMin + (si + 0.5) * segW;
          const zShift = -(sx * sx * spec.curve);
          const z0 = zFrontCenter + zShift;
          const z1 = (r === rc - 1) ? ROOM.zMax : (zBackCenter + zShift + 0.35);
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
    nosingTrim.frustumCulled = stepStrips.frustumCulled = stepUnderGlows.frustumCulled = false;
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
    for (let r = 0; r < rc; r++) {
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
      bezels.frustumCulled = hoods.frustumCulled = lenses.frustumCulled = spills.frustumCulled = false;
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
      depthWrite: false,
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
    outerDome.renderOrder = -20;
    g.add(outerDome);

    // 2) 실제 3D 구형 구조 립 (9개 동심 위도 링 + 16개 경도 아치 립 + 천장 원형 오큘러스) — 구 모양 입체감을 단번에 인지!
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x2c3240,
      roughness: 0.62,
      metalness: 0.42,
      envMapIntensity: 0.65,
      depthWrite: false,
    });
    const oculusRimMat = new THREE.MeshBasicMaterial({ color: 0x7b8ea8, depthWrite: false });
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
          tube.renderOrder = -15;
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
      this._createFilmScreenMaterial(THREE.BackSide),
    );
    this.sphereScreen.position.set(DOME_CX, DOME_CY, DOME_CZ);
    this.sphereScreen.renderOrder = -5;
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
      map: loadPbrTex(C + "speaker_cab_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "speaker_cab_normal.webp", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: loadPbrTex(C + "speaker_cab_rough.webp", { repeat: [1, 1], color: false, aniso }),
      aoMap: loadPbrTex(C + "speaker_cab_ao.webp", { repeat: [1, 1], color: false, aniso }),
      aoMapIntensity: 0.65,
      roughness: 0.80, metalness: 0.16, envMapIntensity: 0.45,
    });
    const grilleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: loadPbrTex(C + "speaker_grille_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "speaker_grille_normal.webp", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: loadPbrTex(C + "speaker_grille_rough.webp", { repeat: [1, 1], color: false, aniso }),
      aoMap: loadPbrTex(C + "speaker_grille_ao.webp", { repeat: [1, 1], color: false, aniso }),
      aoMapIntensity: 0.82,
      roughness: 0.58, metalness: 0.52, envMapIntensity: 0.65,
    });

    const sideCabGeo = new THREE.BoxGeometry(0.42, 0.88, 0.58);
    const sideGrilleGeo = new THREE.PlaneGeometry(0.50, 0.78);
    this.sideCabs = new THREE.InstancedMesh(sideCabGeo, cabMat, 16);
    this.sideGrilles = new THREE.InstancedMesh(sideGrilleGeo, grilleMat, 16);
    const dummy = new THREE.Object3D();
    (this.stdArchGroup || scene).add(this.sideCabs, this.sideGrilles);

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
    (this.stdArchGroup || scene).add(subMesh);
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
    this.seatFabricMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: tex.seatMap, normalMap: tex.seatNormal, normalScale: new THREE.Vector2(sp.normalScale ?? 1.15, sp.normalScale ?? 1.15),
      roughnessMap: tex.seatRough, aoMap: tex.seatAo, aoMapIntensity: sp.aoIntensity ?? 0.72,
      roughness: sp.roughness ?? 0.85, metalness: sp.metalness ?? 0.01,
      envMapIntensity: sp.envMapIntensity ?? 0.50,
    });
    const C_ARM = "/watchroom/textures/cinema/";
    this.seatArmMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: loadPbrTex(C_ARM + "leather_arm_albedo.webp", { repeat: [1, 1], color: true, aniso: this.maxAniso }),
      normalMap: loadPbrTex(C_ARM + "leather_arm_normal.webp", { repeat: [1, 1], color: false, aniso: this.maxAniso }),
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: loadPbrTex(C_ARM + "leather_arm_rough.webp", { repeat: [1, 1], color: false, aniso: this.maxAniso }),
      aoMap: loadPbrTex(C_ARM + "leather_arm_ao.webp", { repeat: [1, 1], color: false, aniso: this.maxAniso }),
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
    [this.seatCushion, this.seatBack, this.seatHead, this.seatBase, this.seatArms, this.seatCups, this.seatFloorAO].forEach((im) => { if (im) im.frustumCulled = false; });
    [this.seatCushion, this.seatBack, this.seatHead].forEach((im) => {
      im.castShadow = (im === this.seatBack);
      im.receiveShadow = true;
    });
    [this.seatBase, this.seatArms].forEach((im) => {
      im.castShadow = false;
      im.receiveShadow = true;
    });

    // 8) 샤넬 프라이빗 VIP 전용 30석 럭셔리 리클라이너 체어 (사진 2·3 완벽 재현!)
    const VIP_COUNT = 30;
    const vipLeatherMat = new THREE.MeshPhysicalMaterial({
      color: 0x8f7d6e,
      map: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_albedo.webp", { repeat: [1.0, 1.0], color: true, aniso: this.maxAniso }),
      normalMap: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_normal.webp", { repeat: [1.0, 1.0], color: false, aniso: this.maxAniso }),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_rough.webp", { repeat: [1.0, 1.0], color: false, aniso: this.maxAniso }),
      aoMap: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_ao.webp", { repeat: [1.0, 1.0], color: false, aniso: this.maxAniso }),
      aoMapIntensity: 0.72,
      roughness: 0.72, metalness: 0.02,
      clearcoat: 0.06, clearcoatRoughness: 0.55,
      sheen: 0.42, sheenRoughness: 0.68, sheenColor: new THREE.Color(0xb8a696),
      envMapIntensity: 0.42,
    });
    const vipIvoryMat = new THREE.MeshPhysicalMaterial({
      color: 0xded7cd,
      map: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_albedo.webp", { repeat: [0.8, 0.8], color: true, aniso: this.maxAniso }),
      normalMap: loadPbrTex("/watchroom/textures/cinema/seat_fullgrain_normal.webp", { repeat: [0.8, 0.8], color: false, aniso: this.maxAniso }),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.68, metalness: 0.02,
      clearcoat: 0.08, clearcoatRoughness: 0.50,
      sheen: 0.25, sheenRoughness: 0.72, sheenColor: new THREE.Color(0xf5efe6),
      envMapIntensity: 0.45,
    });
    const vipBrassMat = new THREE.MeshStandardMaterial({
      color: 0xdab779, map: bpSeat.map || null, normalMap: bpSeat.normalMap || null, normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: bpSeat.roughnessMap || null, roughness: 0.24, metalness: 0.90, envMapIntensity: 1.35,
    });
    const vipPipingMat = new THREE.MeshStandardMaterial({ color: 0xe8e1d7, roughness: 0.55, metalness: 0.05 });
    const vipWalnutMat = new THREE.MeshStandardMaterial({
      color: 0x8f6242,
      map: loadPbrTex("/watchroom/textures/lounge/walnut_albedo.webp", { repeat: [1, 1], color: true, aniso: this.maxAniso }),
      roughness: 0.36, metalness: 0.05, envMapIntensity: 0.75,
    });

    let vipSeatGeo = new THREE.ExtrudeGeometry(roundRect(0.96, 0.22, 0.085), {
      depth: 0.72, curveSegments: 7, bevelEnabled: true, bevelThickness: 0.065, bevelSize: 0.055, bevelSegments: 3,
    });
    vipSeatGeo = applyBoxUV(vipSeatGeo, 0.60, 0.60, true);
    vipSeatGeo.rotateX(0.06);
    vipSeatGeo.translate(0, 0.44, -0.34);

    let vipFootGeo = new THREE.ExtrudeGeometry(roundRect(0.94, 0.16, 0.065), {
      depth: 0.66, curveSegments: 7, bevelEnabled: true, bevelThickness: 0.055, bevelSize: 0.048, bevelSegments: 3,
    });
    vipFootGeo = applyBoxUV(vipFootGeo, 0.60, 0.60, true);
    vipFootGeo.rotateX(-0.56);
    vipFootGeo.translate(0, 0.25, -0.96);

    let vipLumbarGeo = new THREE.ExtrudeGeometry(roundRect(0.96, 0.42, 0.11), {
      depth: 0.20, curveSegments: 7, bevelEnabled: true, bevelThickness: 0.075, bevelSize: 0.065, bevelSegments: 3,
    });
    vipLumbarGeo = applyBoxUV(vipLumbarGeo, 0.58, 0.58, true);
    vipLumbarGeo.rotateX(-0.28);
    vipLumbarGeo.translate(0, 0.72, 0.34);

    let vipUpperGeo = new THREE.ExtrudeGeometry(roundRect(0.94, 0.44, 0.13), {
      depth: 0.22, curveSegments: 7, bevelEnabled: true, bevelThickness: 0.080, bevelSize: 0.068, bevelSegments: 3,
    });
    vipUpperGeo = applyBoxUV(vipUpperGeo, 0.58, 0.58, true);
    vipUpperGeo.rotateX(-0.22);
    vipUpperGeo.translate(0, 1.16, 0.46);

    let vipConsoleGeo = new THREE.ExtrudeGeometry(roundRect(0.28, 0.72, 0.065), {
      depth: 1.06, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.032, bevelSize: 0.026, bevelSegments: 3,
    });
    vipConsoleGeo = applyBoxUV(vipConsoleGeo, 0.55, 0.55, true);
    vipConsoleGeo.translate(0, 0.38, -0.46);

    let vipArmPadGeo = new THREE.ExtrudeGeometry(roundRect(0.24, 0.045, 0.02), {
      depth: 0.62, curveSegments: 5, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 2,
    });
    vipArmPadGeo = applyBoxUV(vipArmPadGeo, 0.45, 0.45, true);
    vipArmPadGeo.translate(0, 0.768, -0.02);

    const vipCupRingGeo = new THREE.TorusGeometry(0.056, 0.009, 8, 18);
    vipCupRingGeo.rotateX(Math.PI / 2);
    vipCupRingGeo.translate(0, 0.768, -0.32);

    const vipCupWellGeo = new THREE.CylinderGeometry(0.050, 0.046, 0.04, 14);
    vipCupWellGeo.translate(0, 0.752, -0.32);

    const vipPipeGeo = new THREE.BoxGeometry(0.016, 0.68, 0.018);
    vipPipeGeo.translate(0, 0.36, -0.48);

    const vipPlinthGeo = new THREE.BoxGeometry(0.96, 0.24, 0.88);
    vipPlinthGeo.translate(0, 0.12, 0.08);

    const vipFootPipeGeo = new THREE.BoxGeometry(0.018, 0.020, 0.68);
    vipFootPipeGeo.rotateX(-0.56);
    vipFootPipeGeo.translate(0, 0.27, -0.96);

    const vipAoGeo = new THREE.PlaneGeometry(1.92, 2.05);
    vipAoGeo.rotateX(-Math.PI / 2);
    vipAoGeo.translate(0, 0.009, -0.18);

    const vipTblTopGeo = new THREE.CylinderGeometry(0.30, 0.28, 0.045, 22);
    vipTblTopGeo.translate(0, 0.64, -0.45);
    const vipTblStemGeo = new THREE.CylinderGeometry(0.055, 0.14, 0.62, 16);
    vipTblStemGeo.translate(0, 0.31, -0.45);
    const vipTblRingGeo = new THREE.TorusGeometry(0.295, 0.009, 8, 22);
    vipTblRingGeo.rotateX(Math.PI / 2);
    vipTblRingGeo.translate(0, 0.64, -0.45);

    this.vipSeatCush    = new THREE.InstancedMesh(vipSeatGeo, vipLeatherMat, VIP_COUNT);
    this.vipSeatFoot    = new THREE.InstancedMesh(vipFootGeo, vipLeatherMat, VIP_COUNT);
    this.vipSeatLumbar  = new THREE.InstancedMesh(vipLumbarGeo, vipLeatherMat, VIP_COUNT);
    this.vipSeatUpper   = new THREE.InstancedMesh(vipUpperGeo, vipLeatherMat, VIP_COUNT);
    this.vipSeatPlinth  = new THREE.InstancedMesh(vipPlinthGeo, baseMat, VIP_COUNT);
    this.vipSeatConsole = new THREE.InstancedMesh(vipConsoleGeo, vipIvoryMat, VIP_COUNT * 2);
    this.vipSeatArmPad  = new THREE.InstancedMesh(vipArmPadGeo, vipLeatherMat, VIP_COUNT * 2);
    this.vipSeatCupRing = new THREE.InstancedMesh(vipCupRingGeo, vipBrassMat, VIP_COUNT * 2);
    this.vipSeatCupWell = new THREE.InstancedMesh(vipCupWellGeo, cupMat, VIP_COUNT * 2);
    this.vipSeatPipe    = new THREE.InstancedMesh(vipPipeGeo, vipBrassMat, VIP_COUNT * 2);
    this.vipFootPipe    = new THREE.InstancedMesh(vipFootPipeGeo, vipPipingMat, VIP_COUNT * 2);
    this.vipSeatAO      = new THREE.InstancedMesh(vipAoGeo, floorAoMat, VIP_COUNT);
    this.vipSideTblTop  = new THREE.InstancedMesh(vipTblTopGeo, vipWalnutMat, 15);
    this.vipSideTblStem = new THREE.InstancedMesh(vipTblStemGeo, baseMat, 15);
    this.vipSideTblRing = new THREE.InstancedMesh(vipTblRingGeo, vipBrassMat, 15);

    this.vipSeatsGroup = new THREE.Group();
    this.vipSeatsGroup.add(
      this.vipSeatCush, this.vipSeatFoot, this.vipSeatLumbar, this.vipSeatUpper, this.vipSeatPlinth,
      this.vipSeatConsole, this.vipSeatArmPad, this.vipSeatCupRing, this.vipSeatCupWell,
      this.vipSeatPipe, this.vipFootPipe, this.vipSeatAO,
      this.vipSideTblTop, this.vipSideTblStem, this.vipSideTblRing
    );
    this.vipSeatsGroup.visible = !!(this.pal && this.pal.chanel);

    this._applySeatMatrices();
    scene.add(
      this.seatCushion, this.seatBack, this.seatHead, this.seatBase,
      this.seatArms, this.seatCups, this.seatFloorAO, this.vipSeatsGroup
    );
    this._syncVipSeatVisibility();
    this._paintSeats();
  }

  _syncVipSeatVisibility() {
    const isCh = !!(this.pal && this.pal.chanel);
    const isCustom = !!(ACTIVE_LAYOUT && ACTIVE_LAYOUT.customSeats);
    const hide = !!this._darkCulled || !!(this._inLounge && !(this.pal && this.pal.allianz));
    const showStd = !hide && !isCh && !isCustom;
    const showVip = !hide && isCh;
    if (this.seatCushion) this.seatCushion.visible = showStd;
    if (this.seatBack) this.seatBack.visible = showStd;
    if (this.seatHead) this.seatHead.visible = showStd;
    if (this.seatBase) this.seatBase.visible = showStd;
    if (this.seatArms) this.seatArms.visible = showStd;
    if (this.seatCups) this.seatCups.visible = showStd;
    if (this.seatFloorAO) this.seatFloorAO.visible = showStd;
    if (this.vipSeatsGroup) this.vipSeatsGroup.visible = showVip;
  }

  /** 현재 상영관의 SEATS 좌표·회전(yaw)을 모든 좌석 인스턴스에 즉시 반영합니다. */
  _applySeatMatrices() {
    if (!this.seatCushion) return;
    const dum = new THREE.Object3D();
    const isVip = !!(ACTIVE_LAYOUT && ACTIVE_LAYOUT.vip);

    if (isVip && this.vipSeatCush) {
      let tblIdx = 0;
      for (let i = 0; i < 30; i++) {
        const s = SEATS[i];
        const yaw = s.yaw || 0;
        const cos = Math.cos(yaw), sin = Math.sin(yaw);
        dum.position.set(s.x, s.y, s.z);
        dum.rotation.set(0, yaw, 0);
        dum.scale.set(1, 1, 1);
        dum.updateMatrix();
        this.vipSeatCush.setMatrixAt(i, dum.matrix);
        this.vipSeatFoot.setMatrixAt(i, dum.matrix);
        this.vipSeatLumbar.setMatrixAt(i, dum.matrix);
        this.vipSeatUpper.setMatrixAt(i, dum.matrix);
        this.vipSeatPlinth.setMatrixAt(i, dum.matrix);
        this.vipSeatAO.setMatrixAt(i, dum.matrix);

        for (let side = 0; side < 2; side++) {
          const sx = side === 0 ? -0.64 : 0.64;
          dum.position.set(s.x + sx * cos, s.y, s.z - sx * sin);
          dum.rotation.set(0, yaw, 0);
          dum.scale.set(1, 1, 1);
          dum.updateMatrix();
          this.vipSeatConsole.setMatrixAt(i * 2 + side, dum.matrix);
          this.vipSeatArmPad.setMatrixAt(i * 2 + side, dum.matrix);
          this.vipSeatCupRing.setMatrixAt(i * 2 + side, dum.matrix);
          this.vipSeatCupWell.setMatrixAt(i * 2 + side, dum.matrix);

          const px = side === 0 ? -0.785 : 0.785;
          dum.position.set(s.x + px * cos, s.y, s.z - px * sin);
          dum.updateMatrix();
          this.vipSeatPipe.setMatrixAt(i * 2 + side, dum.matrix);

          const fx = side === 0 ? -0.475 : 0.475;
          dum.position.set(s.x + fx * cos, s.y, s.z - fx * sin);
          dum.updateMatrix();
          this.vipFootPipe.setMatrixAt(i * 2 + side, dum.matrix);
        }

        if (s.col % 2 === 0 && tblIdx < 15) {
          dum.position.set(s.x - 1.15, s.y, s.z);
          dum.rotation.set(0, 0, 0);
          dum.scale.set(1, 1, 1);
          dum.updateMatrix();
          this.vipSideTblTop.setMatrixAt(tblIdx, dum.matrix);
          this.vipSideTblStem.setMatrixAt(tblIdx, dum.matrix);
          this.vipSideTblRing.setMatrixAt(tblIdx, dum.matrix);
          tblIdx++;
        }
      }
      [
        this.vipSeatCush, this.vipSeatFoot, this.vipSeatLumbar, this.vipSeatUpper, this.vipSeatPlinth,
        this.vipSeatConsole, this.vipSeatArmPad, this.vipSeatCupRing, this.vipSeatCupWell,
        this.vipSeatPipe, this.vipFootPipe, this.vipSeatAO,
        this.vipSideTblTop, this.vipSideTblStem, this.vipSideTblRing,
      ].forEach((m) => { if (m) m.instanceMatrix.needsUpdate = true; });
      this.vipSeatCush.computeBoundingSphere();
      this.vipSeatUpper.computeBoundingSphere();
      return;
    }

    for (let i = 0; i < THEATER_SEAT_COUNT; i++) {
      const s = SEATS[i];
      if (!s || s.hidden) {
        dum.position.set(0, -999, 0);
        dum.rotation.set(0, 0, 0);
        dum.scale.set(0, 0, 0);
        dum.updateMatrix();
        this.seatCushion.setMatrixAt(i, dum.matrix);
        this.seatBack.setMatrixAt(i, dum.matrix);
        this.seatHead.setMatrixAt(i, dum.matrix);
        if (this.seatBase) this.seatBase.setMatrixAt(i, dum.matrix);
        if (this.seatFloorAO) this.seatFloorAO.setMatrixAt(i, dum.matrix);
        this.seatArms.setMatrixAt(i * 2, dum.matrix);
        this.seatArms.setMatrixAt(i * 2 + 1, dum.matrix);
        if (this.seatCups) {
          this.seatCups.setMatrixAt(i * 2, dum.matrix);
          this.seatCups.setMatrixAt(i * 2 + 1, dum.matrix);
        }
        continue;
      }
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

      dum.position.set(s.x - 0.52 * cos, s.y, s.z + 0.52 * sin);
      dum.updateMatrix();
      this.seatArms.setMatrixAt(i * 2, dum.matrix);
      if (this.seatCups) this.seatCups.setMatrixAt(i * 2, dum.matrix);

      dum.position.set(s.x + 0.52 * cos, s.y, s.z - 0.52 * sin);
      dum.updateMatrix();
      this.seatArms.setMatrixAt(i * 2 + 1, dum.matrix);
      if (this.seatCups) this.seatCups.setMatrixAt(i * 2 + 1, dum.matrix);
    }
    this.seatCushion.instanceMatrix.needsUpdate = true;
    this.seatBack.instanceMatrix.needsUpdate = true;
    this.seatHead.instanceMatrix.needsUpdate = true;
    if (this.seatBase) this.seatBase.instanceMatrix.needsUpdate = true;
    if (this.seatFloorAO) this.seatFloorAO.instanceMatrix.needsUpdate = true;
    this.seatArms.instanceMatrix.needsUpdate = true;
    if (this.seatCups) this.seatCups.instanceMatrix.needsUpdate = true;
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
    if (this.vipSeatCush) {
      const vc = new THREE.Color();
      for (let i = 0; i < 30; i++) {
        const taken = this.occupied.has(i);
        const mul = i === this.mySeat ? 1.12 : (taken ? 0.65 : 1.0);
        vc.setHex(0xffffff).multiplyScalar(mul);
        this.vipSeatCush.setColorAt(i, vc);
        this.vipSeatFoot.setColorAt(i, vc);
        this.vipSeatLumbar.setColorAt(i, vc);
        this.vipSeatUpper.setColorAt(i, vc);
      }
      this.vipSeatCush.instanceColor.needsUpdate = true;
      this.vipSeatFoot.instanceColor.needsUpdate = true;
      this.vipSeatLumbar.instanceColor.needsUpdate = true;
      this.vipSeatUpper.instanceColor.needsUpdate = true;
    }
    this._paintCafeChairs();
  }

  /** 방을 만든 뒤에도 실시간으로 극장 스타일(16:9 ↔ IMAX GT 1.43:1 포함)을 바꿉니다. */
  setTheme(key) {
    if (key === "opera") key = "hk94";
    if (!THEMES[key] || key === this.themeKey) return false;
    this.themeKey = key;
    this.pal = THEMES[key];
    const pal = this.pal;
    applySeatLayout(key);
    if (pal.allianz && this.me) {
      this._inLounge = false;
      this.me.seat = -1; this.mySeat = -1;
      this.me.x = 0; this.me.z = 29.8; this.me.yaw = 0; this.me.pitch = 0.04;
      this.baseCamY = allianzFloorY(this.me.x, this.me.z) + EYE_STAND;
      this.cam.set(this.me.x, this.baseCamY, this.me.z);
      this._syncZone();
    } else if (!this._inLounge && !pal.dreamcore && !pal.frutiger && this.me) {
      this.me.x = clamp(this.me.x, BOUNDS.x0, BOUNDS.x1);
      this.me.z = clamp(this.me.z, BOUNDS.z0, ROOM.zMax - 0.8);
    }
    this._ensureThemeArch(pal);

    const oldTex = this.tex;
    const tex = buildThemeTextures(pal, this.maxAniso, key);
    this.tex = tex;

    const isCh = !!pal.chanel;
    const swapMaps = (mat, m, n, r, a) => {
      if (!mat) return;
      const changed = (!!mat.map !== !!m) || (!!mat.normalMap !== !!n) || (!!mat.roughnessMap !== !!r) || (!!mat.aoMap !== !!a);
      mat.map = m || null; mat.normalMap = n || null; mat.roughnessMap = r || null; mat.aoMap = a || null;
      if (changed) mat.needsUpdate = true;
    };
    this.matCarpet.color.setHex(isCh ? 0xffffff : pal.carpet);
    swapMaps(this.matCarpet, tex.carpetMap, tex.carpetNormal, tex.carpetRough, tex.carpetAo);

    this.matWall.color.setHex(isCh ? 0xffffff : pal.wall);
    swapMaps(this.matWall, tex.wallMap, tex.wallNormal, tex.wallRough, tex.wallAo);

    if (this.wallPanelMat) {
      swapMaps(this.wallPanelMat, tex.wallMap, tex.wallNormal, tex.wallRough, tex.wallAo);
    }
    this._paintWallPanels();

    this.matCeil.color.setHex(isCh ? 0xffffff : 0x7a7e88);
    swapMaps(this.matCeil, tex.ceilMap, tex.ceilNormal, tex.ceilRough, tex.ceilAo);

    this.matStage.color.setHex(isCh ? 0xffffff : pal.stage);
    this.matStage.roughness = isCh ? 0.92 : 0.46;
    this.matStage.metalness = isCh ? 0.02 : 0.08;
    this.matStage.envMapIntensity = isCh ? 0.26 : 0.72;
    swapMaps(this.matStage, tex.stageMap, tex.stageNormal, tex.stageRough, tex.stageAo);

    this.matCurtain.color.setHex(isCh ? 0xffffff : pal.curtain);
    swapMaps(this.matCurtain, tex.curtainMap, tex.curtainNormal, tex.curtainRough, tex.curtainAo);
    this._applyShellMaterialProfile(pal);

    const sp = SEAT_MATERIAL_PROFILES[key] || SEAT_MATERIAL_PROFILES.classic;
    this.seatFabricMat.normalScale.set(sp.normalScale ?? 1.15, sp.normalScale ?? 1.15);
    this.seatFabricMat.aoMapIntensity = sp.aoIntensity ?? 0.72;
    this.seatFabricMat.roughness = sp.roughness ?? 0.85;
    this.seatFabricMat.metalness = sp.metalness ?? 0.01;
    this.seatFabricMat.envMapIntensity = sp.envMapIntensity ?? 0.50;
    swapMaps(this.seatFabricMat, tex.seatMap, tex.seatNormal, tex.seatRough, tex.seatAo);
    this._syncVipSeatVisibility();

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
    this.envRT = getCachedCinemaEnvMap(this.renderer, pal, key);
    if (this.envRT) this.scene.environment = (this.gfx && this.gfx.ibl === "off") ? null : this.envRT.texture;

    this.matAccentMetal.color.setHex(pal.accent);
    this.hemi.color.setHex(pal.hemiSky);
    this.hemi.groundColor.setHex(pal.hemiGround);
    this.dirLight.color.setHex(lp.keyColor);
    this.sconceLights.forEach((l) => l.color.setHex(pal.light));
    if (this.houseLights) this.houseLights.forEach((l) => l.color.setHex(lp.keyColor));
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
    if (this._crowdPct > 0) this._syncCrowdSeats();

    this._applyScreenLayout();
    this._fitVideoState = "";
    this._fitVideoScreen();
    this._paintSeats();
    this._bakeShadows();
    if (oldTex) oldTex.dispose();
    return true;
  }


  _createFilmScreenMaterial(side = THREE.FrontSide) {
    const uniforms = {
      uMap:      { value: null },
      uHasMap:   { value: 0.0 },
      uUvScale:  { value: new THREE.Vector2(1, 1) },
      uUvOffset: { value: new THREE.Vector2(0, 0) },
      uMode:     { value: 0 }, // 0=digital, 1=35mm Kodak 2383, 2=16mm, 3=VHS, 4=Double-X B&W Noir
      uGrain:    { value: 0.0 },
      uJitter:   { value: 0.0 },
      uVig:      { value: 0.0 },
      uFocus:    { value: 0.0 },
      uMask:     { value: 0 }, // 0=none, 1=2.39:1, 2=1.85:1, 3=4:3
      uTime:     { value: 0.0 },
    };
    return new THREE.ShaderMaterial({
      uniforms,
      side,
      toneMapped: false,
      fog: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform sampler2D uMap;
        uniform float uHasMap;
        uniform vec2 uUvScale;
        uniform vec2 uUvOffset;
        uniform int uMode;
        uniform float uGrain;
        uniform float uJitter;
        uniform float uVig;
        uniform float uFocus;
        uniform int uMask;
        uniform float uTime;
        varying vec2 vUv;

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        float filmGrain(vec2 uv, float frameId, float coarse) {
          vec2 resFine = vec2(1280.0, 720.0) / mix(1.0, 1.55, coarse);
          vec2 p1 = floor(uv * resFine);
          vec2 p2 = floor(uv * (resFine * 0.52));
          vec2 seed = vec2(fract(frameId * 0.0618) * 97.3, fract(frameId * 0.1317) * 141.7);
          float g1 = (hash12(p1 + seed) + hash12(p1 + seed.yx + 19.1) - 1.0);
          float g2 = (hash12(p2 + seed * 1.3 + 7.7) + hash12(p2 + seed.yx * 1.7 + 3.3) - 1.0);
          return g1 * 0.62 + g2 * 0.38;
        }

        vec3 filmSCurve(vec3 x, float contrast, float toeLift) {
          vec3 c = clamp(x, 0.0, 1.0);
          vec3 s = c * c * (3.0 - 2.0 * c);
          vec3 outC = mix(c, s, contrast);
          return mix(vec3(toeLift), vec3(1.0), outC);
        }

        vec3 sampleVideo(vec2 uv) {
          vec2 tuv = clamp(uv * uUvScale + uUvOffset, vec2(0.001), vec2(0.999));
          return texture2D(uMap, tuv).rgb;
        }

        void main() {
          if (uHasMap < 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

          if (uMask == 1 && (vUv.y < 0.132 || vUv.y > 0.868)) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
          if (uMask == 2 && (vUv.y < 0.042 || vUv.y > 0.958)) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
          if (uMask == 3 && (vUv.x < 0.125 || vUv.x > 0.875)) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

          float f24 = floor(uTime * 24.0);
          vec2 uv = vUv;
          if (uJitter > 0.01) {
            float jx = (hash12(vec2(f24, 1.7)) - 0.5) * 0.0024 * uJitter;
            float jy = (hash12(vec2(f24, 9.3)) - 0.5) * 0.0040 * uJitter;
            uv += vec2(jx, jy);
          }

          vec3 col;
          float blurRad = uFocus * 0.0036 + (uMode == 3 ? 0.0012 : 0.0);
          if (uMode == 3) {
            float wave = sin(uv.y * 28.0 + uTime * 9.0) * 0.0012 * (0.4 + uJitter);
            vec2 uvr = uv + vec2(0.0032 + wave, 0.0);
            vec2 uvg = uv + vec2(wave, 0.0);
            vec2 uvb = uv + vec2(-0.0028 + wave, 0.0);
            col = vec3(sampleVideo(uvr).r, sampleVideo(uvg).g, sampleVideo(uvb).b);
          } else if (blurRad > 0.0002) {
            col = sampleVideo(uv) * 0.44
                + sampleVideo(uv + vec2( blurRad,  0.0)) * 0.14
                + sampleVideo(uv + vec2(-blurRad,  0.0)) * 0.14
                + sampleVideo(uv + vec2( 0.0,  blurRad * 1.5)) * 0.14
                + sampleVideo(uv + vec2( 0.0, -blurRad * 1.5)) * 0.14;
          } else {
            col = sampleVideo(uv);
          }

          if (uMode == 1) {
            vec3 hTap = (sampleVideo(uv + vec2(0.005, 0.0)) + sampleVideo(uv - vec2(0.005, 0.0))
                       + sampleVideo(uv + vec2(0.0, 0.008)) + sampleVideo(uv - vec2(0.0, 0.008))) * 0.25;
            float hi = smoothstep(0.68, 1.0, dot(hTap, vec3(0.299, 0.587, 0.114)));
            col += vec3(0.14, 0.048, 0.014) * hi;
            col = filmSCurve(col, 0.34, 0.022);
            float lum = dot(col, vec3(0.299, 0.587, 0.114));
            col += mix(vec3(-0.018, 0.004, 0.024), vec3(0.028, 0.012, -0.016), smoothstep(0.18, 0.82, lum));
            col *= 1.0 + (hash12(vec2(f24, 4.1)) - 0.5) * 0.024;
          } else if (uMode == 2) {
            vec3 hTap = (sampleVideo(uv + vec2(0.007, 0.0)) + sampleVideo(uv - vec2(0.007, 0.0))
                       + sampleVideo(uv + vec2(0.0, 0.011)) + sampleVideo(uv - vec2(0.0, 0.011))) * 0.25;
            float hi = smoothstep(0.62, 1.0, dot(hTap, vec3(0.299, 0.587, 0.114)));
            col += vec3(0.18, 0.068, 0.020) * hi;
            col = filmSCurve(col, 0.48, 0.032);
            float lum = dot(col, vec3(0.299, 0.587, 0.114));
            col = mix(vec3(lum), col, 0.86);
            col += mix(vec3(0.010, 0.008, -0.014), vec3(0.044, 0.020, -0.028), smoothstep(0.15, 0.85, lum));
            col *= 1.0 + (hash12(vec2(f24, 5.9)) - 0.5) * 0.042;
          } else if (uMode == 3) {
            float lum = dot(col, vec3(0.299, 0.587, 0.114));
            col = mix(vec3(lum), col, 1.18);
            col = mix(vec3(0.048, 0.044, 0.060), vec3(0.96, 0.95, 0.94), col);
            float scan = 0.94 + 0.06 * sin(uv.y * 480.0);
            col *= scan;
          } else if (uMode == 4) {
            float bw = dot(col, vec3(0.42, 0.44, 0.14));
            bw = clamp((bw - 0.04) * 1.14, 0.0, 1.0);
            float sBw = bw * bw * (3.0 - 2.0 * bw);
            bw = mix(bw, sBw, 0.62);
            bw = mix(0.012, 0.995, bw);
            vec3 darkTint = vec3(0.95, 0.97, 1.03);
            vec3 hiTint   = vec3(1.02, 1.00, 0.97);
            col = vec3(bw) * mix(darkTint, hiTint, smoothstep(0.22, 0.84, bw));
            col *= 1.0 + (hash12(vec2(f24, 7.3)) - 0.5) * 0.032;
          }

          if (uGrain > 0.005) {
            float coarse = (uMode == 2 || uMode == 3) ? 1.0 : 0.0;
            float g = filmGrain(vUv, f24, coarse);
            float luma = dot(clamp(col, 0.0, 1.0), vec3(0.299, 0.587, 0.114));
            float weight = 0.35 + 1.15 * (1.0 - pow(luma * 2.0 - 1.0, 2.0));
            float amp = uGrain * (uMode == 2 ? 0.19 : (uMode == 4 ? 0.165 : 0.135)) * weight;
            col += vec3(g * amp);
          }

          if (uVig > 0.005) {
            vec2 dv = (vUv - 0.5) * vec2(1.18, 1.0);
            float r2 = dot(dv, dv);
            float vig = 1.0 - smoothstep(0.18, 0.78, r2) * uVig * 0.86;
            col *= clamp(vig, 0.08, 1.0);
          }

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `,
    });
  }

  setProjectionFx(state) {
    const p = state || {};
    this._projFxState = { ...p };
    const modeMap = { digital: 0, "35mm": 1, "16mm": 2, vhs: 3, noir: 4 };
    const maskMap = { none: 0, "2.39": 1, "1.85": 2, "1.33": 3 };
    const mCode = modeMap[p.mode || "digital"] || 0;
    const mkCode = maskMap[p.mask || "none"] || 0;
    const applyTo = (mat) => {
      if (!mat || !mat.uniforms || !mat.uniforms.uMode) return;
      mat.uniforms.uMode.value = mCode;
      mat.uniforms.uGrain.value = Math.max(0, Math.min(1, Number(p.grain) || 0));
      mat.uniforms.uJitter.value = Math.max(0, Math.min(1, Number(p.jitter) || 0));
      mat.uniforms.uVig.value = Math.max(0, Math.min(1, Number(p.vignette) || 0));
      mat.uniforms.uFocus.value = Math.max(0, Math.min(1, Number(p.focus) || 0));
      mat.uniforms.uMask.value = mkCode;
    };
    if (this.vscreen) applyTo(this.vscreen.material);
    if (this.sphereScreen) applyTo(this.sphereScreen.material);
  }



  /* ── 무안경 3D 스플릿-뎁스 프레임 돌파 & 4DX 공간 돌출 (YouTube 알파 합성 수정 · 깊이 가림 교차 · v352) ── */
  _makePopParticleTex(mode) {
    const cv = document.createElement("canvas");
    cv.width = 96; cv.height = 96;
    const g = cv.getContext("2d");
    g.clearRect(0, 0, 96, 96);
    if (mode === "rain") {
      // 밝은 유튜브 영상 위에서도 선명히 보이는 3D 빗방울 줄기(어두운 외곽 + 밝은 코어)
      const grd = g.createLinearGradient(48, 8, 48, 88);
      grd.addColorStop(0.0, "rgba(180,225,255,0)");
      grd.addColorStop(0.25, "rgba(200,235,255,0.72)");
      grd.addColorStop(0.75, "rgba(255,255,255,0.96)");
      grd.addColorStop(1.0, "rgba(210,240,255,0)");
      g.strokeStyle = "rgba(10,24,42,0.42)";
      g.lineWidth = 14;
      g.lineCap = "round";
      g.beginPath(); g.moveTo(48, 12); g.lineTo(48, 84); g.stroke();
      g.strokeStyle = grd;
      g.lineWidth = 8;
      g.beginPath(); g.moveTo(48, 12); g.lineTo(48, 84); g.stroke();
    } else if (mode === "ember") {
      const grd = g.createRadialGradient(48, 48, 2, 48, 48, 42);
      grd.addColorStop(0.0, "rgba(255,252,225,1)");
      grd.addColorStop(0.26, "rgba(255,155,48,0.95)");
      grd.addColorStop(0.58, "rgba(220,52,18,0.52)");
      grd.addColorStop(1.0, "rgba(120,20,0,0)");
      g.fillStyle = grd;
      g.fillRect(0, 0, 96, 96);
    } else if (mode === "snow") {
      // 밝은 배경에서도 입체로 보이도록 얇은 그림자 림 + 선명한 눈송이 코어
      const rim = g.createRadialGradient(48, 48, 8, 48, 48, 40);
      rim.addColorStop(0.0, "rgba(255,255,255,1)");
      rim.addColorStop(0.52, "rgba(235,244,255,0.92)");
      rim.addColorStop(0.72, "rgba(140,165,195,0.34)");
      rim.addColorStop(1.0, "rgba(120,140,165,0)");
      g.fillStyle = rim;
      g.fillRect(0, 0, 96, 96);
    } else {
      // 자동 광채(보케 오브): 밝은 영상 위에서도 알파가 살아있는 선명한 시네마 광채 + 부드러운 림
      const grd = g.createRadialGradient(48, 48, 2, 48, 48, 44);
      grd.addColorStop(0.0, "rgba(255,255,255,0.98)");
      grd.addColorStop(0.32, "rgba(225,242,255,0.88)");
      grd.addColorStop(0.66, "rgba(110,160,220,0.34)");
      grd.addColorStop(1.0, "rgba(20,30,50,0)");
      g.fillStyle = grd;
      g.fillRect(0, 0, 96, 96);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _ensurePopOut3D() {
    if (this._pop3dGroup) return this._pop3dGroup;
    const grp = new THREE.Group();
    grp.visible = false;
    grp.renderOrder = 16;

    // 1) 스플릿-뎁스 3D 수직 기준선 2줄 (실제 깊이 버퍼를 기록하여 뒤쪽 입자는 가리고, 앞쪽 입자·자막은 바 위로 돌파!)
    const barMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: false,
      depthTest: true,
      depthWrite: true,
      toneMapped: false,
      fog: false,
    });
    const shdMat = new THREE.MeshBasicMaterial({
      color: 0x05060a,
      transparent: true,
      opacity: 0.42,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    const barGeo = new THREE.BoxGeometry(1, 1, 1);
    const barL = new THREE.Mesh(barGeo, barMat);
    const barR = new THREE.Mesh(barGeo, barMat);
    const shdL = new THREE.Mesh(barGeo, shdMat);
    const shdR = new THREE.Mesh(barGeo, shdMat);
    barL.renderOrder = 15;
    barR.renderOrder = 15;
    shdL.renderOrder = 14;
    shdR.renderOrder = 14;
    grp.add(shdL, shdR, barL, barR);

    this._pop3dTexMap = {
      ambient: this._makePopParticleTex("ambient"),
      ember:   this._makePopParticleTex("ember"),
      rain:    this._makePopParticleTex("rain"),
      snow:    this._makePopParticleTex("snow"),
    };

    const N = this.isMobile ? 110 : 210;
    const pos = new Float32Array(N * 3);
    const meta = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      pos[i * 3 + 0] = (Math.random() - 0.5) * 26.0;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 14.0;
      pos[i * 3 + 2] = 0.15 + Math.random() * 18.0;
      meta[i * 4 + 0] = Math.random() * Math.PI * 2;
      meta[i * 4 + 1] = 0.55 + Math.random() * 1.05;
      meta[i * 4 + 2] = (Math.random() - 0.5) * 2.2;
      meta[i * 4 + 3] = (Math.random() - 0.5) * 1.8;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    // 중요: 유튜브(this.hole alpha=0) 위에서도 100% 선명하게 합성되도록 NormalBlending + 실제 알파 기록!
    const pMat = new THREE.PointsMaterial({
      map: this._pop3dTexMap.ambient,
      color: 0xffffff,
      size: 0.92,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.NormalBlending,
      alphaTest: 0.02,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    const pts = new THREE.Points(pGeo, pMat);
    pts.renderOrder = 22; // 스플릿 기준선(15)과 깊이 테스트: z < barZ 이면 기준선 뒤로 가려지고, z > barZ 이면 기준선 앞으로 튀어나옴!
    pts.frustumCulled = false;
    grp.add(pts);

    this.scene.add(grp);
    this._pop3dGroup = grp;
    this._pop3dBarL = barL;
    this._pop3dBarR = barR;
    this._pop3dShdL = shdL;
    this._pop3dShdR = shdR;
    this._pop3dBarMat = barMat;
    this._pop3dPts = pts;
    this._pop3dPos = pos;
    this._pop3dMeta = meta;
    this._pop3dCount = N;
    this._pop3dMat = pMat;
    this._syncPopOut3DLayout();
    return grp;
  }

  _syncPopOut3DLayout() {
    if (!this._pop3dGroup || !this.screen) return;
    const { w, h, x, y, z } = this.screen;
    const tilt = this.screen.tilt || 0;
    this._pop3dGroup.position.set(x, y, z);
    this._pop3dGroup.rotation.set(tilt, 0, 0);

    const st = this._pop3dState || { mode: "off", bars: true, strength: 0.65 };
    const isSphere = !!(this.pal && this.pal.sphere);
    const active = st.mode !== "off";
    const showBars = !isSphere && active && st.bars !== false;
    const barW = Math.max(0.24, w * 0.0115);
    const barH = h * 1.015;
    const barZ = 1.35; // 스크린 앞 1.35m 기준면: 뒤쪽 입자는 가리고, 앞으로 통과하는 입자·자막은 바 위로 돌파!
    this._pop3dBarL.visible = showBars;
    this._pop3dBarR.visible = showBars;
    this._pop3dShdL.visible = showBars;
    this._pop3dShdR.visible = showBars;
    this._pop3dBarL.scale.set(barW, barH, 0.05);
    this._pop3dBarR.scale.set(barW, barH, 0.05);
    this._pop3dBarL.position.set(-w * 0.26, 0, barZ);
    this._pop3dBarR.position.set(w * 0.26, 0, barZ);
    this._pop3dShdL.scale.set(barW * 1.85, barH, 0.02);
    this._pop3dShdR.scale.set(barW * 1.85, barH, 0.02);
    this._pop3dShdL.position.set(-w * 0.26, 0, barZ - 0.05);
    this._pop3dShdR.position.set(w * 0.26, 0, barZ - 0.05);

    if (this.subPlane && !isSphere) {
      const stripH = h * 0.42;
      const localY = -h * 0.5 + stripH * 0.5;
      const localZ = active ? (1.85 + (st.strength || 0.65) * 0.95) : 0.068;
      this.subPlane.position.set(
        x,
        y + localY * Math.cos(tilt) - localZ * Math.sin(tilt),
        z + localY * Math.sin(tilt) + localZ * Math.cos(tilt),
      );
    }
  }

  setPopOut3D(opts = {}) {
    const prev = this._pop3dState || { mode: "off", bars: true, strength: 0.65 };
    const mode = ["off", "ambient", "ember", "rain", "snow"].includes(opts.mode) ? opts.mode : prev.mode;
    const bars = (typeof opts.bars === "boolean") ? opts.bars : prev.bars;
    const strength = (opts.strength != null) ? Math.max(0.15, Math.min(1.0, Number(opts.strength))) : prev.strength;
    this._pop3dState = { mode, bars, strength };

    if (mode === "off") {
      if (this._pop3dGroup) this._pop3dGroup.visible = false;
      this._syncPopOut3DLayout();
      return this._pop3dState;
    }

    const grp = this._ensurePopOut3D();
    grp.visible = true;
    this._syncPopOut3DLayout();

    if (this._pop3dTexMap && this._pop3dTexMap[mode]) {
      this._pop3dMat.map = this._pop3dTexMap[mode];
      this._pop3dMat.needsUpdate = true;
    }
    if (mode === "ember") {
      this._pop3dMat.size = 0.72 + strength * 0.58;
      this._pop3dMat.color.setHex(0xffffff);
    } else if (mode === "rain") {
      this._pop3dMat.size = 0.85 + strength * 0.65;
      this._pop3dMat.color.setHex(0xffffff);
    } else if (mode === "snow") {
      this._pop3dMat.size = 0.78 + strength * 0.62;
      this._pop3dMat.color.setHex(0xffffff);
    } else {
      this._pop3dMat.size = 0.88 + strength * 0.72;
      this._pop3dMat.color.setHex(0xe8f4ff);
    }
    this._pop3dMat.opacity = 0.68 + strength * 0.30;
    return this._pop3dState;
  }

  _tickPopOut3D(now, dt) {
    const st = this._pop3dState;
    if (!st || st.mode === "off" || !this._pop3dGroup || !this._pop3dGroup.visible) return;
    const { w, h } = this.screen || { w: 30, h: 17 };
    const pos = this._pop3dPos;
    const meta = this._pop3dMeta;
    const N = this._pop3dCount;
    const maxZ = 14.0 + st.strength * 14.0; // 스크린(0) → 기준선(+1.35m 돌파) → 관객석(+28m)까지 깊게 비행!
    const spdScale = 0.85 + st.strength * 1.35;
    const sec = now * 0.001;
    const dts = Math.min(0.05, dt || 0.016);

    if (st.mode === "ambient" && this.glow && this.glow.color) {
      // 어두워지지 않도록 스크린 색상을 밝은 파스텔 톤으로 블렌딩
      const targetC = this.glow.color.clone().lerp(new THREE.Color(0xffffff), 0.45);
      this._pop3dMat.color.lerp(targetC, 0.08);
    }

    const halfW = w * 0.62;
    const halfH = h * 0.56;
    for (let i = 0; i < N; i++) {
      const i3 = i * 3, i4 = i * 4;
      let px = pos[i3], py = pos[i3 + 1], pz = pos[i3 + 2];
      const ph = meta[i4], sp = meta[i4 + 1], dx = meta[i4 + 2], dy = meta[i4 + 3];

      if (st.mode === "rain") {
        pz += dts * sp * 6.8 * spdScale;
        py -= dts * (8.5 + sp * 4.8);
        px += dts * (dx * 0.4);
      } else if (st.mode === "ember") {
        pz += dts * sp * 5.4 * spdScale;
        py += dts * (2.0 + sp * 2.2);
        px += Math.sin(sec * 2.3 + ph) * dts * 1.9;
      } else if (st.mode === "snow") {
        pz += dts * sp * 2.8 * spdScale;
        py -= dts * (1.4 + sp * 1.2);
        px += Math.sin(sec * 1.2 + ph) * dts * 1.6;
      } else {
        pz += dts * sp * 4.2 * spdScale;
        px += (dx * 0.55 + Math.sin(sec * 0.9 + ph) * 0.72) * dts;
        py += (dy * 0.38 + Math.cos(sec * 0.7 + ph) * 0.45) * dts;
      }

      if (pz > maxZ || pz < 0.08 || py < -halfH - 2.5 || py > halfH + 2.8 || Math.abs(px) > halfW + 5.0) {
        pos[i3] = (Math.random() - 0.5) * w * 0.90;
        pos[i3 + 1] = st.mode === "rain" ? halfH * (0.4 + Math.random() * 0.6)
          : (st.mode === "ember" ? -halfH * (0.3 + Math.random() * 0.6) : (Math.random() - 0.5) * h * 0.88);
        // 반드시 기준선(z=1.35m) 뒤쪽(0.12~0.95m)에서 태어나 기준선을 뚫고 관객 앞으로 넘어오게!
        pos[i3 + 2] = 0.12 + Math.random() * 0.85;
      } else {
        pos[i3] = px; pos[i3 + 1] = py; pos[i3 + 2] = pz;
      }
    }
    this._pop3dPts.geometry.attributes.position.needsUpdate = true;
  }
  /* ── 화질 ── */
  setVideoScreen(el) {
    if (this.vel === el) return;
    this._fitVideoState = "";
    if (this.vtex) { this.vtex.dispose(); this.vtex = null; }
    this.vel = el || null;
    this.vscreen.visible = false;
    this.vscreen.material.uniforms.uMap.value = null;
    this.vscreen.material.uniforms.uHasMap.value = 0.0;
    if (this.sphereScreen) {
      this.sphereScreen.visible = false;
      this.sphereScreen.material.uniforms.uMap.value = null;
      this.sphereScreen.material.uniforms.uHasMap.value = 0.0;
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
    this.vscreen.material.uniforms.uMap.value = tex;
    this.vscreen.material.uniforms.uHasMap.value = 1.0;
    if (this.sphereScreen) {
      this.sphereScreen.material.uniforms.uMap.value = tex;
      this.sphereScreen.material.uniforms.uHasMap.value = 1.0;
    }
    if (this._projFxState) this.setProjectionFx(this._projFxState);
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
    const isAlKey = !!(this.pal && (this.pal.allianz || this.pal.hogwarts || this.pal.starklab || this.pal.jackrabbit)); const hasYtK = !!(this.o && this.o.screenEl && (this.o.screenEl.classList.contains("is-yt") || this.o.screenEl.classList.contains("is-pres"))); const stateKey = `${isSphere ? 1 : 0}|${isAlKey ? 1 : 0}|${hasYtK ? 1 : 0}|${ok ? 1 : 0}|${ok ? v.videoWidth : 0}|${ok ? v.videoHeight : 0}|${hasSub ? 1 : 0}|${this.screen.w}|${this.screen.h}`;
    if (this._fitVideoState === stateKey) return;
    this._fitVideoState = stateKey;

    if (isSphere) {
      const prevCurved = !!(this.sphereScreen && this.sphereScreen.visible);
      m.visible = false;
      if (this.vscreenMatte) this.vscreenMatte.visible = false;
      if (this.sphereScreen) this.sphereScreen.visible = ok;
      // 로컬/스트리밍(ok)은 185° 곡면 돔 전체 채움, 유튜브·발표·대기는 초대형 72m×40.5m 무잘림 평면 스크린으로 출력
      this.hole.visible = !ok;
      this.cssObj.visible = !ok;
      if (prevCurved !== ok && this.me && this.me.seat >= 0 && this.zone !== "lounge") {
        this.focusScreen(true);
      }
      const hasSub = !!(this._subState && this._subState.lines && this._subState.lines.length);
      const wantH = ok ? 500 : Math.max(360, Math.round(2048 * ((this.screen.h * 0.30) / (this.screen.w * 0.72))));
      if (this.subCanvas && this.subCanvas.height !== wantH) this._rebuildSubTexture(wantH);
      if (this.subPlane) this.subPlane.visible = hasSub && !ok;
      if (this.sphereSubMesh) this.sphereSubMesh.visible = hasSub && ok;
      if (ok && this.sphereScreen && this.sphereScreen.material.uniforms) {
        const ar = v.videoWidth / v.videoHeight;
        const domeAr = 1.52;
        const uSc = this.sphereScreen.material.uniforms.uUvScale.value;
        const uOf = this.sphereScreen.material.uniforms.uUvOffset.value;
        if (ar > domeAr) {
          const rx = domeAr / ar;
          uSc.set(rx, 1); uOf.set((1 - rx) / 2, 0);
        } else {
          const ry = ar / domeAr;
          uSc.set(1, ry); uOf.set(0, (1 - ry) / 2);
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
    const isAllianz  = !!(this.pal && this.pal.allianz);
    const inAlOutdoor = isAllianz && this.zone === "lounge";
    const showCss = !ok && !inAlOutdoor;
    if (this.vscreenMatte) this.vscreenMatte.visible = ok && !inAlOutdoor;
    this.hole.visible = showCss;
    this.cssObj.visible = showCss;
    if (this.o && this.o.screenEl) this.o.screenEl.style.display = showCss ? "" : "none";
    if (this.o && this.o.cssHost) this.o.cssHost.style.display = showCss ? "" : "none";
    if (this.vscreen && this.vscreen.material.uniforms) {
      this.vscreen.material.uniforms.uUvScale.value.set(1, 1);
      this.vscreen.material.uniforms.uUvOffset.value.set(0, 0);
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
    const mode = GFX_PRESETS[q] ? q : "high";
    this.quality = mode;
    const preset = GFX_PRESETS[mode];
    this.setGraphicsOptions({
      ...preset,
      showFps: !!(this.gfx && this.gfx.showFps),
    }, mode);
  }

  getGraphicsOptions() {
    return { ...(this.gfx || GFX_PRESETS.high), preset: this.quality };
  }

  _applySceneAnisotropy(val) {
    const target = Math.max(1, Math.min(this._gpuMaxAniso || 4, Number(val) || 4));
    this.maxAniso = target;
    const seen = new Set();
    const bump = (t) => {
      if (!t || seen.has(t)) return;
      seen.add(t);
      if (t.anisotropy !== target) {
        t.anisotropy = target;
        t.needsUpdate = true;
      }
    };
    this.scene.traverse((obj) => {
      const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
      for (const m of mats) {
        if (!m) continue;
        bump(m.map); bump(m.normalMap); bump(m.roughnessMap); bump(m.aoMap); bump(m.emissiveMap);
      }
    });
  }

  setGraphicsOptions(opts = {}, explicitPreset = null) {
    const prev = this.gfx || { ...GFX_PRESETS.high, showFps: false };
    const next = {
      resScale: opts.resScale != null ? String(opts.resScale) : prev.resScale,
      shadows:  opts.shadows  != null ? String(opts.shadows)  : prev.shadows,
      aniso:    opts.aniso    != null ? Number(opts.aniso)    : prev.aniso,
      lighting: opts.lighting != null ? String(opts.lighting) : prev.lighting,
      dynBounce: opts.dynBounce != null ? !!opts.dynBounce : prev.dynBounce,
      ibl:      opts.ibl      != null ? String(opts.ibl)      : prev.ibl,
      fx:       opts.fx       != null ? String(opts.fx)       : prev.fx,
      fpsCap:   opts.fpsCap   != null ? Number(opts.fpsCap)   : prev.fpsCap,
      showFps:  opts.showFps  != null ? !!opts.showFps        : prev.showFps,
    };
    this.gfx = next;

    // 프리셋 일치 여부 자동 판별 (사용자 지정 감지)
    if (explicitPreset && GFX_PRESETS[explicitPreset]) {
      this.quality = explicitPreset;
    } else {
      let matched = "custom";
      for (const [pk, pv] of Object.entries(GFX_PRESETS)) {
        if (pv.resScale === next.resScale && pv.shadows === next.shadows &&
            pv.aniso === next.aniso && pv.lighting === next.lighting &&
            pv.dynBounce === next.dynBounce && pv.ibl === next.ibl &&
            pv.fx === next.fx && pv.fpsCap === next.fpsCap) {
          matched = pk;
          break;
        }
      }
      this.quality = matched;
    }

    // 1) 해상도 스케일 (DPR)
    const dpr = window.devicePixelRatio || 1;
    let targetDpr;
    if (next.resScale === "auto") {
      if (this.quality === "ultra") targetDpr = Math.min(dpr, 2.0);
      else if (this.quality === "high") targetDpr = Math.min(dpr, this._is4kMode ? 2.0 : 1.5);
      else if (this.quality === "medium") targetDpr = Math.min(dpr, this._is4kMode ? 1.5 : 1.25);
      else targetDpr = this._is4kMode ? Math.min(dpr, 1.25) : 1.0;
    } else {
      const num = parseFloat(next.resScale);
      targetDpr = Math.max(0.5, Math.min(2.0, isFinite(num) ? num : 1.0));
    }
    this.renderer.setPixelRatio(targetDpr);

    // 2) 그림자 품질 (off / low=512 / medium=1024 / high=2048)
    const shMapSz = next.shadows === "high" ? 2048 : (next.shadows === "medium" ? 1024 : (next.shadows === "low" ? 512 : 0));
    const shadowsOn = shMapSz > 0;
    this.renderer.shadowMap.enabled = shadowsOn;
    if (this.dirLight) {
      this.dirLight.castShadow = shadowsOn;
      if (shadowsOn && (this.dirLight.shadow.mapSize.width !== shMapSz || this.dirLight.shadow.mapSize.height !== shMapSz)) {
        if (this.dirLight.shadow.map) {
          this.dirLight.shadow.map.dispose();
          this.dirLight.shadow.map = null;
        }
        this.dirLight.shadow.mapSize.set(shMapSz, shMapSz);
      }
    }

    // 3) 텍스처 이방성 필터 (Anisotropy)
    if (next.aniso !== prev.aniso || explicitPreset) {
      this._applySceneAnisotropy(next.aniso);
    }

    // 4) 조명 품질 (min / std / full)
    const sconceLightsOn = next.lighting === "full";
    const bounceSideOn = next.lighting !== "min";
    const houseOn = next.lighting !== "min";
    this.sconceLights.forEach((l) => { l.visible = sconceLightsOn; });
    if (this.glowL) this.glowL.visible = bounceSideOn;
    if (this.glowR) this.glowR.visible = bounceSideOn;
    if (this.houseLights) this.houseLights.forEach((l) => { l.visible = houseOn; });

    // 5) 환경 반사 (IBL)
    if (next.ibl === "off") {
      this.scene.environment = null;
    } else if (this.envRT) {
      this.scene.environment = this.envRT.texture;
    }

    // 6) 대기 · 광원 효과 (안개 · 워시 · 헤일로)
    if (this.scene.fog) {
      const lp = this.lightProf || LIGHTING_PROFILES.classic;
      this.scene.fog.density = next.fx === "off" ? 0 : (next.fx === "low" ? lp.fogDensity * 0.55 : lp.fogDensity);
    }
    if (this.sconceHalos) {
      const showHalos = next.fx === "high";
      this.sconceHalos.forEach((h) => { h.visible = showHalos; });
    }

    this._forceDimSync = true;
    this._applyDim(0.016);
    this._bakeShadows();
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.cssRenderer.setSize(w, h);
    this._lastCssSig = "";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.w = w; this.h = h;
  }




  /* ── 살아 움직이는 포토리얼 AI 관객 (0%~100%, 10% 단위 · 제로-클리핑 착석 · .glb 자동 로더 · v354) ── */
  _tryLoadScannedCrowdGlbs() {
    if (this._crowdGlbChecked) return;
    this._crowdGlbChecked = true;
    fetch("/watchroom/models/crowd/manifest.json", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (list) => {
        if (!Array.isArray(list) || !list.length) return;
        let GLTFLoader = null;
        try {
          const mod = await import("/watchroom/vendor/three/examples/jsm/loaders/GLTFLoader.js");
          GLTFLoader = mod.GLTFLoader;
        } catch (_) {
          try {
            const mod2 = await import("https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js");
            GLTFLoader = mod2.GLTFLoader;
          } catch (__) { return; }
        }
        if (!GLTFLoader) return;
        const loader = new GLTFLoader();
        const templates = [];
        for (const fn of list.slice(0, 12)) {
          try {
            const gltf = await loader.loadAsync("/watchroom/models/crowd/" + fn);
            if (gltf && gltf.scene) templates.push(gltf.scene);
          } catch (_) {}
        }
        if (templates.length) {
          this._crowdGlbTemplates = templates;
          if (this._crowdMap) {
            for (const m of this._crowdMap.values()) m.root.removeFromParent();
            this._crowdMap.clear();
            this._crowdList = [];
            this._syncCrowdSeats();
          }
        }
      }).catch(() => {});
  }

  _getValidTheaterSeatIds() {
    const out = [];
    for (let i = 0; i < THEATER_SEAT_COUNT; i++) {
      const s = SEATS[i];
      if (!s || s.hidden) continue;
      out.push(i);
    }
    return out;
  }

  _orderedCrowdSeatPool() {
    const valid = this._getValidTheaterSeatIds();
    const scored = valid.map((sid) => {
      const s = SEATS[sid];
      const h = ((sid * 2654435761) >>> 0) % 1000 / 1000;
      const distMid = Math.abs(s.x || 0) * 0.022 + Math.abs((s.row || 6) - 6.5) * 0.045;
      return { sid, key: distMid + h * 0.95 };
    });
    scored.sort((a, b) => a.key - b.key);
    return scored.map((x) => x.sid);
  }

  setCrowdDensity(pct) {
    const clean = Math.max(0, Math.min(100, Math.round((Number(pct) || 0) / 10) * 10));
    this._crowdPct = clean;
    if (clean > 0) this._tryLoadScannedCrowdGlbs();
    this._syncCrowdSeats();
    return this.getCrowdStatus();
  }

  getCrowdStatus() {
    const total = this._getValidTheaterSeatIds().length;
    const active = this._crowdList ? this._crowdList.filter((m) => m.root.visible).length : 0;
    return { pct: this._crowdPct || 0, active, total };
  }

  _syncCrowdSeats() {
    const pct = this._crowdPct || 0;
    if (!this._crowdGroup) {
      if (pct <= 0) return;
      this._crowdGroup = new THREE.Group();
      this._crowdGroup.name = "aiCrowdGroup";
      this.scene.add(this._crowdGroup);
      this._crowdMap = new Map();
      this._crowdList = [];
      this._crowdTickIdx = 0;
    }
    if (pct <= 0) {
      this._crowdGroup.visible = false;
      return;
    }
    this._crowdGroup.visible = true;

    const ordered = this._orderedCrowdSeatPool();
    const total = ordered.length;
    const targetCount = pct >= 100 ? total : Math.round(total * (pct / 100));

    const taken = new Set();
    if (this.mySeat >= 0) taken.add(this.mySeat);
    if (this.occupied) {
      for (const sid of this.occupied.keys()) taken.add(sid);
    }

    const wantSeats = new Set();
    for (let i = 0; i < ordered.length && wantSeats.size < targetCount; i++) {
      const sid = ordered[i];
      if (!taken.has(sid)) wantSeats.add(sid);
    }
    for (const [sid, m] of this._crowdMap.entries()) {
      m.root.visible = wantSeats.has(sid);
    }

    const scr = this.screen || { x: 0, y: 10.8, z: -24.2 };
    for (const sid of wantSeats) {
      const s = SEATS[sid];
      if (!s) continue;
      let m = this._crowdMap.get(sid);
      if (!m) {
        const seed = ((sid + 17) * 73856093) ^ 0x5bd1e995;
        const root = new THREE.Group();
        let body = null, upperBody = null, head = null, arms = null, drinkCup = null;
        let propType = "none", poseKind = 0, heightSc = 1.0, isGlb = false;

        if (this._crowdGlbTemplates && this._crowdGlbTemplates.length) {
          isGlb = true;
          const tpl = this._crowdGlbTemplates[Math.abs(seed) % this._crowdGlbTemplates.length];
          body = tpl.clone(true);
          root.add(body);
        } else {
          const rig = buildRealisticHuman(seed, { allowProps: true });
          body = rig.body;
          upperBody = rig.upperBody;
          head = rig.head;
          arms = rig.arms;
          drinkCup = rig.drinkCup;
          propType = rig.propType;
          poseKind = rig.poseKind;
          heightSc = rig.heightSc;
          root.add(body);

          // ── 제로-클리핑 자연 착석 포즈 5종 (허벅지 쿠션 위 · 무릎 쿠션 앞 7cm 클리어 · 발 바닥 착지!) ──
          rig.legs[0].thigh.rotation.x = Math.PI * 0.49;
          rig.legs[1].thigh.rotation.x = Math.PI * 0.49;
          rig.legs[0].shin.rotation.x = -Math.PI * 0.46;
          rig.legs[1].shin.rotation.x = -Math.PI * 0.46;

          if (poseKind === 2) {
            // 자연스럽게 다리 꼬기
            rig.legs[1].thigh.rotation.set(Math.PI * 0.55, 0.22, 0.13);
            rig.legs[1].shin.rotation.set(-Math.PI * 0.52, 0, -0.15);
            rig.legs[0].thigh.rotation.y = 0.05;
          } else {
            const spread = (((seed >> 5) % 5) - 2) * 0.032;
            rig.legs[0].thigh.rotation.y = 0.05 + spread * 0.5;
            rig.legs[1].thigh.rotation.y = -0.05 - spread * 0.5;
          }

          if (poseKind === 0) {
            // 팔짱 끼기
            rig.arms[0].shoulder.rotation.set(0.46, 0.24, 0.20);
            rig.arms[1].shoulder.rotation.set(0.42, -0.24, -0.20);
            rig.arms[0].elbow.rotation.set(1.42, 0.58, -0.64);
            rig.arms[1].elbow.rotation.set(1.36, -0.58, 0.64);
          } else if (poseKind === 1) {
            // 두 손 무릎 위에 단정히 모으기
            rig.arms[0].shoulder.rotation.set(0.28, 0.12, 0.10);
            rig.arms[1].shoulder.rotation.set(0.28, -0.12, -0.10);
            rig.arms[0].elbow.rotation.set(1.06, 0.34, -0.24);
            rig.arms[1].elbow.rotation.set(1.06, -0.34, 0.24);
          } else if (poseKind === 3) {
            // 팝콘 통 들기
            rig.arms[0].shoulder.rotation.set(0.28, 0.10, 0.10);
            rig.arms[1].shoulder.rotation.set(0.28, -0.10, -0.10);
            rig.arms[0].elbow.rotation.set(1.22, 0.24, -0.22);
            rig.arms[1].elbow.rotation.set(1.22, -0.24, 0.22);
          } else {
            // 편안히 팔걸이/음료 들기 (컵 수직 보정 포함)
            rig.arms[0].shoulder.rotation.set(0.20, 0, 0.14);
            rig.arms[1].shoulder.rotation.set(0.20, 0, -0.12);
            rig.arms[0].elbow.rotation.set(1.08, 0, -0.06);
            rig.arms[1].elbow.rotation.set(poseKind === 4 ? 1.24 : 1.08, poseKind === 4 ? -0.12 : 0, 0.08);
          }
        }

        this._crowdGroup.add(root);
        m = {
          sid, root, body, upperBody, head, arms, drinkCup, propType, poseKind, heightSc, isGlb,
          phase: ((seed & 255) / 255) * Math.PI * 2,
          breathSpd: 1.45 + (((seed >> 8) & 15) / 15) * 0.72,
          gazeTimer: 1.5 + (((seed >> 12) & 31) / 31) * 6.5,
          gazeYawT: 0, gazePitchT: 0, gazeYaw: 0, gazePitch: 0,
          actTimer: 2.0 + (((seed >> 17) & 31) / 31) * 8.0,
          actKind: 0, actProg: 0, basePitch: 0.08, accumDt: 0,
        };
        this._crowdMap.set(sid, m);
        this._crowdList.push(m);
      }

      // ★ 핵심 제로-클리핑 착석 배치:
      // 쿠션 상단 = s.y + 0.566m, 앞쪽 끝 = s.z - 0.408m
      // 고관절(0.86 * heightSc)을 정확히 s.y + 0.655m, s.z - 0.03m에 맞추면 허벅지가 쿠션 위에 올라가고 종아리가 쿠션 앞 7cm로 깔끔히 내려옴!
      const sitDrop = m.isGlb ? 0.0 : ((0.86 * (m.heightSc || 1)) - 0.655);
      const yaw = s.yaw || 0;
      const fwdX = -Math.sin(yaw) * 0.03;
      const fwdZ = -Math.cos(yaw) * 0.03;
      m.root.position.set(s.x + fwdX, s.y - sitDrop, s.z + fwdZ);
      m.body.rotation.y = yaw;
      const dy = (scr.y - (s.y + 1.30));
      const dz = Math.max(4.0, Math.hypot(scr.x - s.x, scr.z - s.z));
      m.basePitch = clamp(Math.atan2(dy, dz) * 0.62, -0.15, 0.30);
      m.root.visible = true;
    }
  }

  _tickCrowd(dt) {
    if (!this._crowdGroup || !this._crowdGroup.visible || !this._crowdList || !this._crowdList.length) return;
    const list = this._crowdList;
    const len = list.length;
    const cx = this.cam ? this.cam.x : 0;
    const cz = this.cam ? this.cam.z : 20;
    this._crowdTickIdx = ((this._crowdTickIdx || 0) + 1) % 3;
    const slice = this._crowdTickIdx;

    for (let i = 0; i < len; i++) {
      const m = list[i];
      if (!m.root.visible) continue;

      const dSq = (m.root.position.x - cx) * (m.root.position.x - cx) + (m.root.position.z - cz) * (m.root.position.z - cz);
      if (dSq > 225 && (i % 3) !== slice) {
        m.accumDt += dt;
        continue;
      }
      const stepDt = Math.min(0.12, dt + m.accumDt);
      m.accumDt = 0;

      m.phase += stepDt * m.breathSpd;
      const br = Math.sin(m.phase);

      if (m.isGlb || !m.upperBody || !m.head) {
        m.body.scale.y = 1.0 + br * 0.008;
        m.body.rotation.x = br * 0.014;
        continue;
      }

      m.upperBody.position.y = 0.91 + br * 0.0065;
      m.gazeTimer -= stepDt;
      if (m.gazeTimer <= 0) {
        m.gazeTimer = 2.5 + Math.random() * 5.2;
        const r = Math.random();
        if (r < 0.60) {
          m.gazeYawT = (Math.random() - 0.5) * 0.16;
          m.gazePitchT = (Math.random() - 0.5) * 0.07;
        } else if (r < 0.85) {
          m.gazeYawT = (Math.random() < 0.5 ? -1 : 1) * (0.24 + Math.random() * 0.24);
          m.gazePitchT = -0.03 + Math.random() * 0.07;
        } else {
          m.gazeYawT = (Math.random() - 0.5) * 0.12;
          m.gazePitchT = 0.09 + Math.random() * 0.07;
        }
      }
      const kg = 1 - Math.exp(-3.6 * stepDt);
      m.gazeYaw += (m.gazeYawT - m.gazeYaw) * kg;
      m.gazePitch += (m.gazePitchT - m.gazePitch) * kg;

      let nodAdd = 0, leanAdd = 0, rArmLift = 0, rElbowBend = 0;
      if (m.actKind === 0) {
        m.actTimer -= stepDt;
        if (m.actTimer <= 0) {
          m.actProg = 0;
          const r = Math.random();
          if (m.propType === "popcorn" && r < 0.55) m.actKind = 1;
          else if (m.propType === "drink" && r < 0.50) m.actKind = 2;
          else if (r < 0.72) m.actKind = 3;
          else m.actKind = 4;
        }
      } else {
        m.actProg += stepDt;
        if (m.actKind === 1) {
          const u = m.actProg / 2.2;
          const bell = u < 1 ? Math.sin(u * Math.PI) : 0;
          rArmLift = bell * 0.44; rElbowBend = bell * 0.68; nodAdd = -bell * 0.08;
          if (u >= 1) { m.actKind = 0; m.actTimer = 4.5 + Math.random() * 7.5; }
        } else if (m.actKind === 2) {
          const u = m.actProg / 2.5;
          const bell = u < 1 ? Math.sin(u * Math.PI) : 0;
          rArmLift = bell * 0.36; rElbowBend = bell * 0.48; nodAdd = bell * 0.07;
          if (u >= 1) { m.actKind = 0; m.actTimer = 5.5 + Math.random() * 8.5; }
        } else if (m.actKind === 3) {
          const u = m.actProg / 1.5;
          nodAdd = u < 1 ? Math.sin(u * Math.PI * 2) * 0.09 : 0;
          if (u >= 1) { m.actKind = 0; m.actTimer = 3.5 + Math.random() * 6.5; }
        } else {
          const u = m.actProg / 3.2;
          const bell = u < 1 ? Math.sin(u * Math.PI) : 0;
          leanAdd = -bell * 0.09; // 앞으로 살짝 기울였다가 다시 등받이에 기댐
          if (u >= 1) { m.actKind = 0; m.actTimer = 4.5 + Math.random() * 7.5; }
        }
      }

      const ubRx = 0.14 + br * 0.011 + leanAdd;
      m.head.rotation.y = m.gazeYaw;
      m.head.rotation.x = m.basePitch + m.gazePitch + nodAdd - 0.10;
      m.head.rotation.z = Math.sin(m.phase * 0.45) * 0.028;
      m.upperBody.rotation.x = ubRx;
      m.upperBody.rotation.y = m.gazeYaw * 0.14;

      if (m.arms && m.poseKind >= 3) {
        const shRx = (m.propType === "popcorn" ? 0.28 : 0.20) + rArmLift + br * 0.010;
        const elRx = (m.propType === "popcorn" ? 1.22 : 1.24) + rElbowBend;
        m.arms[1].shoulder.rotation.x = shRx;
        m.arms[1].elbow.rotation.x = elRx;
        // 컵은 팔이 움직이는 동안에도 항상 세계 수직(+Y) 유지 (절대 뒤집히지 않음!)
        if (m.drinkCup) m.drinkCup.rotation.x = -(ubRx + shRx + elRx);
      }
    }
  }

  /* ── 사람들 ── */
  addAvatar(info) {
    if (this.avatars.has(info.uid)) this.removeAvatar(info.uid);
    const a = new Avatar(this, info);
    this.avatars.set(info.uid, a);
    this.scene.add(a.root);
    if (info.seat >= 0 && info.seat < SEAT_COUNT) this.occupied.set(info.seat, info.uid);
    this._paintSeats();
    if (this._crowdPct > 0) this._syncCrowdSeats();
    return a;
  }

  removeAvatar(uid) {
    const a = this.avatars.get(uid);
    if (!a) return;
    a.dispose();
    this.avatars.delete(uid);
    for (const [s, u] of this.occupied) if (u === uid) this.occupied.delete(s);
    this._paintSeats();
    if (this._crowdPct > 0) this._syncCrowdSeats();
  }

  setOccupancy(map) {
    this.occupied = new Map(Object.entries(map).map(([s, u]) => [+s, u]));
    this._paintSeats();
    if (this._crowdPct > 0) this._syncCrowdSeats();
  }

  seatChanged(uid, seat, extra = {}) {
    for (const [s, u] of this.occupied) if (u === uid) this.occupied.delete(s);
    if (seat >= 0 && seat < SEAT_COUNT) this.occupied.set(seat, uid);
    const a = this.avatars.get(uid);
    if (a) {
      if (seat >= 0 && seat < SEAT_COUNT) a.sit(seat); else a.stand(extra.x, extra.z);
    }
    this._paintSeats();
    if (this._crowdPct > 0) this._syncCrowdSeats();
  }

  setAvatarSpeaking(uid, on) {
    const a = this.avatars.get(uid);
    if (a) a.setSpeaking(on);
  }

  /* ── 나 자신 & 구역 이동 (상영관 ↔ 텔레포트 전용 독립 라운지 · 전 맵 분리!) ── */
  _syncZone() {
    const isAl = !!(this.pal && this.pal.allianz);
    const next = isAl ? (this.me.z >= 100.0 ? "lounge" : "theater") : (this._inLounge ? "lounge" : "theater");
    if (isAl && this.allianzIntGroup && this.allianzExtGroup) {
      const isOut = (next === "lounge");
      this.allianzIntGroup.visible = !isOut;
      this.allianzExtGroup.visible = isOut;
      this._fitVideoState = "";
      if (isOut) {
        this.hole.visible = false;
        this.cssObj.visible = false;
        if (this.o && this.o.screenEl) this.o.screenEl.style.display = "none";
        if (this.o && this.o.cssHost) this.o.cssHost.style.display = "none";
      }
    }
    if (next !== this.zone) {
      this.zone = next;
      this._forceDimSync = true;
      this._fitVideoState = "";
      if (!isAl) this._applyScreenLayout();
      this.emit("zone", next);
    } else if (!isAl && this.loungeGroup) {
      this.loungeGroup.visible = !!this._inLounge;
    }
  }

  setMe(x, z, yaw = 0) {
    const isAl = !!(this.pal && this.pal.allianz);
    if (isAl) {
      this._inLounge = false;
      const isDefaultSpawn = (Math.abs(x) < 0.2 && Math.abs(z - 26.6) < 0.8 && Math.abs(yaw) < 0.2)
        || (z >= 35.4 && z < 100.0 && Math.abs(x) <= 5.0);
      this.me.x = isDefaultSpawn ? 0 : clamp(x, -145, 145);
      this.me.z = isDefaultSpawn ? 29.8 : clamp(z, -98, 378);
      this.me.yaw = isDefaultSpawn ? 0 : yaw;
      this.me.pitch = this.me.z >= 100.0 ? 0.09 : 0.04;
      this.me.jy = 0; this.me.vy = 0;
      this.baseCamY = allianzFloorY(this.me.x, this.me.z) + EYE_STAND;
      this.cam.set(this.me.x, this.baseCamY, this.me.z);
      this._syncZone();
      return;
    }
    const isDc = !!(this.pal && this.pal.dreamcore);
    const isFa = !!(this.pal && this.pal.frutiger);
    if (!isDc && !isFa && z > ROOM.zMax + 0.4) {
      this._inLounge = true;
      this._ensureCafeLounge();
      this.me.x = clamp(x, LOUNGE.xMin + 0.9, LOUNGE.xMax - 0.9);
      this.me.z = clamp(z, ROOM.zMax + 1.2, LOUNGE.zMax - 0.9);
      this.me.yaw = yaw;
      this.me.pitch = -0.04;
      this.me.jy = 0; this.me.vy = 0;
      this.baseCamY = LOUNGE_FLOOR_Y + EYE_STAND;
      this.cam.set(this.me.x, this.baseCamY, this.me.z);
      this._syncZone();
      return;
    }
    this._inLounge = false;
    this.me.x = (isDc || isFa) ? clamp(x, -112, 112) : clamp(x, BOUNDS.x0, BOUNDS.x1);
    this.me.z = (isDc || isFa) ? clamp(z, -112, 112) : clamp(z, BOUNDS.z0, ROOM.zMax - 0.8);
    this.me.yaw = yaw;
    this.me.pitch = this.me.z > 14 ? -0.06 : 0.02;
    this.me.jy = 0; this.me.vy = 0;
    this.baseCamY = (isDc ? dreamcoreTerrainY(this.me.x, this.me.z) : (isFa ? frutigerTerrainY(this.me.x, this.me.z) : groundY(this.me.z, this.me.x))) + EYE_STAND;
    this.cam.set(this.me.x, this.baseCamY, this.me.z);
    this._syncZone();
  }

  goToLounge() {
    if (this.pal && this.pal.allianz) {
      this.focusAnim = null;
      this.setMe(10.0, 114.0, Math.PI + 0.06);
      this.me.pitch = 0.11;
      this.lastSent.at = 0;
      return { x: this.me.x, z: this.me.z, ry: this.me.yaw };
    }
    if (!this._inLounge) {
      this._preLoungePos = { x: this.me.x, z: this.me.z, yaw: this.me.yaw };
    }
    this._inLounge = true;
    this._ensureCafeLounge();
    this.focusAnim = null;
    this.me.x = 0;
    this.me.z = 32.8;
    this.me.yaw = Math.PI;
    this.me.pitch = -0.04;
    this.me.jy = 0; this.me.vy = 0;
    this.baseCamY = LOUNGE_FLOOR_Y + EYE_STAND;
    this.cam.set(this.me.x, this.baseCamY, this.me.z);
    this._syncZone();
    this._applyScreenLayout();
    this.lastSent.at = 0;
    return { x: this.me.x, z: this.me.z, ry: this.me.yaw };
  }


  /* ── 시네마 아키텍트: 유저 제작 3D 상영관 동적 빌드 (v301) ── */
  applyCustomTheater(spec) {
    this.customSpec = spec || null;
    if (this.customGroup) {
      this._disposeGroupResources(this.customGroup, "custom");
      this.scene.remove(this.customGroup);
      this.customGroup = null;
    }
    if (this.themeKey !== "custom") {
      this.setTheme("custom");
    } else {
      this._buildCustomArchitecture(this.customSpec);
      this._applyScreenLayout();
      this._forceDimSync = true;
    }
  }

  _buildCustomArchitecture(spec) {
    if (this.customGroup) {
      this._disposeGroupResources(this.customGroup, "custom");
      this.scene.remove(this.customGroup);
      this.customGroup = null;
    }
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const L = "/watchroom/textures/lounge/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const midZ = (ROOM.zMax + ROOM.zMin) / 2;
    const yF = LOUNGE_FLOOR_Y;

    const isBlankDefault = !spec || !spec.config || spec.config.shell === "blank";
    const cfg = (spec && spec.config) || {};
    const shell = isBlankDefault ? "blank" : (cfg.shell || "enclosed");
    const floorKind = cfg.floor || "carpet";
    const wallKind = cfg.wall || "plaster";
    const skyKind = cfg.sky || "dark";
    const seatKind = cfg.seat || "classic";
    const moodKind = cfg.mood || "warm";
    const accentHex = parseInt(String(cfg.accent || "#38bdf8").replace("#", ""), 16) || 0x38bdf8;
    const seatHex = parseInt(String(cfg.seatColor || "#8c2d3b").replace("#", ""), 16) || 0x8c2d3b;
    const bright = Math.max(0.45, Math.min(1.7, Number(cfg.brightness) || 1.0));
    const props = Array.isArray(cfg.props) ? cfg.props : [];

    const moodMap = {
      warm:    { key: 0xffe6c4, sky: 0xffd8a8, grd: 0x362418, fog: 0x16100c, amb: 0.34, hemi: 0.66, keyI: 1.10 },
      aqua:    { key: 0xeafaff, sky: 0x8be2ff, grd: 0x3a6c7a, fog: 0x0c2432, amb: 0.44, hemi: 0.96, keyI: 1.55 },
      crimson: { key: 0xffc8d4, sky: 0xd84c6c, grd: 0x240c14, fog: 0x18080e, amb: 0.28, hemi: 0.56, keyI: 0.96 },
      neon:    { key: 0xd8f4ff, sky: 0x628cff, grd: 0x1a1432, fog: 0x0b0e20, amb: 0.30, hemi: 0.62, keyI: 1.05 },
      emerald: { key: 0xe4ffec, sky: 0x6ee7b7, grd: 0x1c382c, fog: 0x0b1c15, amb: 0.36, hemi: 0.78, keyI: 1.25 },
    };
    const mp = moodMap[moodKind] || moodMap.warm;
    if (LIGHTING_PROFILES.custom) {
      LIGHTING_PROFILES.custom.ambOn = mp.amb * bright;
      LIGHTING_PROFILES.custom.hemiOn = mp.hemi * bright;
      LIGHTING_PROFILES.custom.keyOn = mp.keyI * bright;
      LIGHTING_PROFILES.custom.keyColor = mp.key;
      LIGHTING_PROFILES.custom.fogColor = (skyKind === "frutiger") ? 0xbceaff : (skyKind === "dreamcore" ? 0xc8c2d8 : mp.fog);
    }
    if (THEMES.custom) {
      THEMES.custom.hemiSky = mp.sky;
      THEMES.custom.hemiGround = mp.grd;
    }

    const skyTexMap = {
      frutiger:  W + "fa_skydome_360.webp",
      night:     "/watchroom/textures/allianz/night_sky_360.webp",
      dreamcore: W + "dc_skydome_360.webp",
      space:     W + "sw_space_dome_360.webp",
    };
    if (skyKind !== "dark" && skyTexMap[skyKind]) {
      const sTex = loadPbrTex(skyTexMap[skyKind], { repeat: [1, 1], color: true, aniso });
      sTex.wrapS = THREE.RepeatWrapping; sTex.wrapT = THREE.ClampToEdgeWrapping;
      const sMat = new THREE.MeshBasicMaterial({ map: sTex, color: 0xffffff, side: THREE.BackSide, fog: false, depthWrite: false });
      this.dimFixedMats.push({ m: sMat, base: new THREE.Color(0xffffff) });
      this.wonderFadeMats.push({ m: sMat, base: 1.0, kind: "custom" });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(168, 40, 26), sMat);
      dome.position.set(0, 8, 4);
      g.add(dome);
    }

    const floorMatMap = {
      carpet:  () => new THREE.MeshStandardMaterial({ map: loadPbrTex(C + "cinema_carpet_albedo.webp", { repeat: [8, 12], color: true, aniso }), normalMap: loadPbrTex(C + "cinema_carpet_normal.webp", { repeat: [8, 12], color: false, aniso }), roughness: 0.90 }),
      walnut:  () => new THREE.MeshPhysicalMaterial({ color: 0x8a6448, map: loadPbrTex(L + "walnut_albedo.webp", { repeat: [7, 10], color: true, aniso }), normalMap: loadPbrTex(L + "walnut_normal.webp", { repeat: [7, 10], color: false, aniso }), roughness: 0.34, clearcoat: 0.45 }),
      marble:  () => new THREE.MeshPhysicalMaterial({ color: 0xf4f8fc, map: loadPbrTex(L + "marble_albedo.webp", { repeat: [6, 9], color: true, aniso }), normalMap: loadPbrTex(L + "marble_normal.webp", { repeat: [6, 9], color: false, aniso }), roughness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.04 }),
      grass:   () => new THREE.MeshStandardMaterial({ color: 0xb6ee74, map: loadPbrTex(W + "fa_bliss_grass.webp", { repeat: [10, 14], color: true, aniso }), normalMap: loadPbrTex(W + "fa_bliss_grass_nrm.webp", { repeat: [10, 14], color: false, aniso }), roughness: 0.86 }),
      aqua:    () => new THREE.MeshPhysicalMaterial({ color: 0xc8f4ff, map: loadPbrTex(W + "pc_tile_albedo.webp", { repeat: [10, 14], color: true, aniso }), normalMap: loadPbrTex(W + "pc_tile_normal.webp", { repeat: [10, 14], color: false, aniso }), roughness: 0.14, clearcoat: 0.92 }),
      chevron: () => new THREE.MeshStandardMaterial({ map: loadPbrTex(W + "tp_chevron_albedo.webp", { repeat: [6, 9], color: true, aniso }), normalMap: loadPbrTex(W + "tp_chevron_normal.webp", { repeat: [6, 9], color: false, aniso }), roughness: 0.72 }),
    };
    if (shell === "blank") {
      // 완전 빈 캔버스 스튜디오: 벽·뒷벽·천장·좌석 전부 없이, 옅은 가이드 바닥 그리드 + 전면 스크린만 배치!
      const blankFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(72, 72),
        new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.88, metalness: 0.05 })
      );
      blankFloor.rotation.x = -Math.PI / 2;
      blankFloor.position.set(0, yF - 0.01, midZ);
      const gridHelp = new THREE.GridHelper(64, 64, 0x38bdf8, 0x2a3142);
      gridHelp.position.set(0, yF + 0.005, midZ);
      g.add(blankFloor, gridHelp);
      const cL1 = new THREE.PointLight(0xffffff, 26, 70, 1.3);
      cL1.position.set(0, yF + 14, 0);
      g.add(cL1);
      this.wonderLights.push({ l: cL1, base: 26, kind: "custom" });
      g.visible = !!(this.pal && this.pal.custom);
      this.scene.add(g);
      this.customGroup = g;
      return;
    }
    const flMat = (floorMatMap[floorKind] || floorMatMap.carpet)();
    const floorPl = new THREE.Mesh(new THREE.BoxGeometry(wallW + 1.2, 0.36, ROOM.zMax - ROOM.zMin + 2.0), flMat);
    floorPl.position.set(0, yF - 0.18, midZ);
    floorPl.receiveShadow = true;
    g.add(floorPl);

    const wallMatMap = {
      plaster:    () => new THREE.MeshStandardMaterial({ color: 0x383c48, map: loadPbrTex(C + "plaster_wall_albedo.webp", { repeat: [6, 3], color: true, aniso }), normalMap: loadPbrTex(C + "plaster_wall_normal.webp", { repeat: [6, 3], color: false, aniso }), roughness: 0.84 }),
      brick:      () => new THREE.MeshStandardMaterial({ color: 0x6a4c42, map: loadPbrTex(L + "brick_albedo.webp", { repeat: [8, 3], color: true, aniso }), normalMap: loadPbrTex(L + "brick_normal.webp", { repeat: [8, 3], color: false, aniso }), roughness: 0.88 }),
      velvet:     () => new THREE.MeshStandardMaterial({ color: 0x6e1022, map: loadPbrTex(W + "tp_velvet_albedo.webp", { repeat: [8, 2], color: true, aniso }), normalMap: loadPbrTex(W + "tp_velvet_normal.webp", { repeat: [8, 2], color: false, aniso }), roughness: 0.86 }),
      aqua_glass: () => new THREE.MeshPhysicalMaterial({ color: 0x9ceeff, roughness: 0.04, metalness: 0.05, clearcoat: 1.0, iridescence: 0.45, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
      metal:      () => new THREE.MeshStandardMaterial({ color: 0x262c38, map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [6, 3], color: true, aniso }), normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [6, 3], color: false, aniso }), roughness: 0.34, metalness: 0.78 }),
    };
    const wMat = (wallMatMap[wallKind] || wallMatMap.plaster)();
    const accentGlowMat = new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 1.45, roughness: 0.18 });
    this.wonderFadeMats.push({ m: accentGlowMat, base: 1.0, baseEmissive: 1.45, kind: "custom" });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6eef6, roughness: 0.14, metalness: 0.94 });

    const roomD = ROOM.zMax - ROOM.zMin;
    const hWall = 15.2;
    if (shell === "enclosed") {
      for (const sx of [-1, 1]) {
        const sw = new THREE.Mesh(new THREE.BoxGeometry(0.6, hWall, roomD + 1.0), wMat);
        sw.position.set(sx * (ROOM.xMax + 0.3), yF + hWall / 2, midZ);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, roomD - 2.0), accentGlowMat);
        strip.position.set(sx * (ROOM.xMax - 0.05), yF + 0.22, midZ);
        g.add(sw, strip);
      }
      const rearW = new THREE.Mesh(new THREE.BoxGeometry(wallW + 1.2, hWall, 0.6), wMat);
      rearW.position.set(0, yF + hWall / 2, ROOM.zMax + 0.3);
      const ceilW = new THREE.Mesh(new THREE.BoxGeometry(wallW + 1.2, 0.5, roomD + 1.0), wMat);
      ceilW.position.set(0, yF + hWall + 0.25, midZ);
      g.add(rearW, ceilW);
    } else if (shell === "dome") {
      const domeShell = new THREE.Mesh(new THREE.SphereGeometry(28.5, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.52), wMat);
      domeShell.material.side = THREE.DoubleSide;
      domeShell.position.set(0, yF - 0.5, midZ);
      const domeRib = new THREE.Mesh(new THREE.IcosahedronGeometry(28.1, 2), new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.5, wireframe: true, transparent: true, opacity: 0.38 }));
      domeRib.position.set(0, yF - 0.5, midZ);
      g.add(domeShell, domeRib);
    } else {
      for (const sx of [-1, 1]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.05, roomD), wMat);
        curb.position.set(sx * (ROOM.xMax - 0.15), yF + 0.52, midZ);
        const glow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, roomD - 1.0), accentGlowMat);
        glow.position.set(sx * (ROOM.xMax - 0.40), yF + 1.06, midZ);
        g.add(curb, glow);
        for (let pz = -18; pz <= 24; pz += 10.5) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 12.5, 16), chromeMat);
          col.position.set(sx * (ROOM.xMax - 0.2), yF + 6.25, pz);
          g.add(col);
        }
      }
    }

    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(makeBeveledPadGeo(0.48, 0.62, 15.6, 0.12, 0.04, 8), chromeMat);
      p.position.set(sx * 16.3, yF, ROOM.zMin + 0.55);
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.07, 14.8, 0.07), accentGlowMat);
      l.position.set(sx * 16.02, yF + 7.6, ROOM.zMin + 0.86);
      g.add(p, l);
    }
    const cName = (spec && spec.name) ? spec.name : "CUSTOM CINEMA";
    const cAuthor = (spec && spec.author) ? ("ARCHITECT · " + spec.author) : "USER DESIGNED HALL";
    const plaque = makeSignPlane(cName, cAuthor, { w: 6.4, h: 1.22, bg: "#10131c", fg: "#f4f8ff", accent: String(cfg.accent || "#38bdf8") });
    plaque.position.set(0, yF + 4.4, ROOM.zMax - 0.18);
    plaque.rotation.y = Math.PI;
    g.add(plaque);

    if (props.includes("bubbles")) {
      const bGeo = new THREE.SphereGeometry(1, 24, 18);
      const bMat = new THREE.MeshPhysicalMaterial({ color: 0xeefcff, roughness: 0.02, clearcoat: 1.0, iridescence: 0.85, transparent: true, opacity: 0.30, depthWrite: false });
      for (let i = 0; i < 12; i++) {
        const m = new THREE.Mesh(bGeo, bMat);
        m.position.set((i % 2 ? 1 : -1) * (13.5 + (i % 3) * 1.4), yF + 2.8 + (i % 4) * 2.1, -14 + i * 3.4);
        m.scale.setScalar(0.55 + (i % 3) * 0.22);
        g.add(m);
      }
    }
    if (props.includes("aquarium")) {
      const rTex = loadPbrTex(W + "dc_aquarium_real.webp", { repeat: [1, 1], color: true, aniso });
      const rMat = new THREE.MeshStandardMaterial({ map: rTex, emissive: 0xffffff, emissiveMap: rTex, emissiveIntensity: 0.92, roughness: 0.18 });
      for (const sx of [-1, 1]) {
        const tank = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.8, 9.2), rMat);
        tank.position.set(sx * (ROOM.xMax - 0.9), yF + 1.8, -11.0);
        g.add(tank);
      }
    }
    if (props.includes("neon_arches")) {
      [-12, 2, 16].forEach((az) => {
        const arch = new THREE.Mesh(new THREE.TorusGeometry(17.6, 0.14, 10, 44, Math.PI), accentGlowMat);
        arch.position.set(0, yF + 0.4, az);
        g.add(arch);
      });
    }
    if (props.includes("trees")) {
      const tTex = loadPbrTex(W + "a16_spring_tree.webp", { repeat: [1, 1], color: true, aniso });
      const tMat = new THREE.MeshStandardMaterial({ map: tTex, alphaTest: 0.28, transparent: true, roughness: 0.84, side: THREE.DoubleSide });
      [[-16.4, -17.5], [16.4, -17.5], [-16.4, 19.5], [16.4, 19.5]].forEach(([tx, tz]) => {
        const tg = new THREE.Group();
        for (let k = 0; k < 2; k++) {
          const pl = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.6), tMat);
          pl.position.y = 3.8; pl.rotation.y = k * (Math.PI / 2) + 0.4;
          tg.add(pl);
        }
        tg.position.set(tx, yF, tz);
        g.add(tg);
      });
    }
    if (props.includes("candles")) {
      const cMat = new THREE.MeshStandardMaterial({ color: 0xfff5e0, roughness: 0.5 });
      const fMat = new THREE.MeshBasicMaterial({ color: 0xffc862 });
      for (let i = 0; i < 16; i++) {
        const cx = ((i % 4) - 1.5) * 8.2;
        const cz = -14 + Math.floor(i / 4) * 11.0;
        const cy = yF + 8.8 + (i % 3) * 1.1;
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.48, 8), cMat);
        body.position.set(cx, cy, cz);
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), fMat);
        fl.position.set(cx, cy + 0.30, cz);
        g.add(body, fl);
      }
    }

    const sMat = new THREE.MeshStandardMaterial({
      color: seatHex,
      map: loadPbrTex(C + "seat_fullgrain_albedo.webp", { repeat: [1.2, 1.2], color: true, aniso }),
      normalMap: loadPbrTex(C + "seat_fullgrain_normal.webp", { repeat: [1.2, 1.2], color: false, aniso }),
      roughness: seatKind === "tulip" ? 0.28 : 0.62, metalness: 0.04,
    });
    const shellWMat = new THREE.MeshPhysicalMaterial({ color: 0xf7fbff, roughness: 0.08, clearcoat: 1.0 });
    const darkLegMat = new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.36, metalness: 0.78 });
    const cCnt = 24;
    const cDum = new THREE.Object3D();
    const pedGeo  = makeTulipBaseGeo(0.34, 0.075, 0.22, 0.38, 28);
    const padGeo  = makeBeveledPadGeo(0.66, 0.60, 0.11, 0.20, 0.03, 12);
    const backGeo = makeCurvedBackGeo(0.44, seatKind === "command" ? 0.82 : 0.64, Math.PI * 1.05, 0.06, 24);
    const shdGeo  = new THREE.PlaneGeometry(1.10, 1.10); shdGeo.rotateX(-Math.PI / 2);

    const iPed  = new THREE.InstancedMesh(pedGeo,  seatKind === "tulip" ? chromeMat : darkLegMat, cCnt);
    const iPad  = new THREE.InstancedMesh(padGeo,  sMat, cCnt);
    const iBack = new THREE.InstancedMesh(backGeo, seatKind === "tulip" ? shellWMat : sMat, cCnt);
    const iShd  = new THREE.InstancedMesh(shdGeo,  getChairContactShadowMat(), cCnt);
    for (let i = 0; i < cCnt; i++) {
      const sp = buildSeatPoseForTheme(i, "custom");
      cDum.rotation.set(0, 0, 0); cDum.scale.set(1, 1, 1);
      cDum.position.set(sp.x, sp.y + 0.008, sp.z); cDum.updateMatrix(); iShd.setMatrixAt(i, cDum.matrix);
      cDum.position.set(sp.x, sp.y, sp.z); cDum.updateMatrix(); iPed.setMatrixAt(i, cDum.matrix);
      cDum.position.set(sp.x, sp.y + 0.39, sp.z); cDum.updateMatrix(); iPad.setMatrixAt(i, cDum.matrix);
      cDum.position.set(sp.x, sp.y + 0.44, sp.z); cDum.rotation.set(-0.10, 0, 0); cDum.updateMatrix(); iBack.setMatrixAt(i, cDum.matrix);
    }
    [iPed, iPad, iBack, iShd].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    g.add(iPed, iPad, iBack, iShd);

    const cL1 = new THREE.PointLight(accentHex, 34 * bright, 52, 1.45);
    cL1.position.set(-12, yF + 8.5, -4);
    const cL2 = new THREE.PointLight(accentHex, 34 * bright, 52, 1.45);
    cL2.position.set( 12, yF + 8.5,  8);
    g.add(cL1, cL2);
    this.wonderLights.push({ l: cL1, base: 34 * bright, kind: "custom" }, { l: cL2, base: 34 * bright, kind: "custom" });

    g.visible = !!(this.pal && this.pal.custom);
    batchStaticGroup(g);
    this.scene.add(g);
    this.customGroup = g;
  }

  /* ── 시네마 아키텍트: 실시간 스카이돔 · 조명 밝기 변경 (v304) ── */
  setCustomEnv(skyKind, brightness) {
    const sky = skyKind || "dark";
    const br = Math.max(0.4, Math.min(1.8, Number(brightness) || 1.0));
    if (!this.customSpec) this.customSpec = { id: 0, name: "커스텀 스튜디오", author: "", config: { shell: "blank" } };
    if (!this.customSpec.config) this.customSpec.config = { shell: "blank" };
    this.customSpec.config.sky = sky;
    this.customSpec.config.brightness = br;

    // 기존 동적 스카이돔 제거
    if (this._customLiveSky) {
      this.scene.remove(this._customLiveSky);
      if (this._customLiveSky.geometry) this._customLiveSky.geometry.dispose();
      if (this._customLiveSky.material) this._customLiveSky.material.dispose();
      this._customLiveSky = null;
    }
    const W = "/watchroom/textures/wonder/";
    const skyMap = {
      frutiger:  W + "fa_skydome_360.webp",
      night:     "/watchroom/textures/allianz/night_sky_360.webp",
      dreamcore: W + "dc_skydome_360.webp",
      space:     W + "sw_space_dome_360.webp",
    };
    if (sky !== "dark" && skyMap[sky]) {
      const sTex = loadPbrTex(skyMap[sky], { repeat: [1, 1], color: true, aniso: this.maxAniso });
      sTex.wrapS = THREE.RepeatWrapping; sTex.wrapT = THREE.ClampToEdgeWrapping;
      const sMat = new THREE.MeshBasicMaterial({ map: sTex, color: 0xffffff, side: THREE.BackSide, fog: false, depthWrite: false });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(168, 40, 26), sMat);
      dome.position.set(0, 8, 4);
      this.scene.add(dome);
      this._customLiveSky = dome;
    }
    if (LIGHTING_PROFILES.custom) {
      LIGHTING_PROFILES.custom.ambOn = 0.38 * br;
      LIGHTING_PROFILES.custom.hemiOn = 0.78 * br;
      LIGHTING_PROFILES.custom.keyOn = 1.25 * br;
      LIGHTING_PROFILES.custom.fogColor = (sky === "frutiger") ? 0xbceaff : (sky === "dreamcore" ? 0xc8c2d8 : 0x101420);
    }
    this._forceDimSync = true;
  }

  /* ── 35mm 영사실 시점(Booth View) 토글 (v301) ── */
  setBoothView(on) {
    const next = !!on;
    if (next === this._boothView) return this._boothView;
    this._boothView = next;
    this.focusAnim = null;
    if (next) {
      this._preBoothPos = { x: this.me.x, z: this.me.z, yaw: this.me.yaw, pitch: this.me.pitch, camY: this.baseCamY };
      this._inLounge = false;
      this.me.seat = -1; this.mySeat = -1;
      this.me.x = 0;
      this.me.z = ROOM.zMax - 1.4;
      this.me.yaw = 0;
      this.me.pitch = -0.18;
      this.baseCamY = LOUNGE_FLOOR_Y + 5.8;
      this.cam.set(this.me.x, this.baseCamY, this.me.z);
    } else if (this._preBoothPos) {
      const p = this._preBoothPos;
      this.setMe(p.x, p.z, p.yaw);
      this.me.pitch = p.pitch || 0;
    }
    return this._boothView;
  }

  goToTheater() {
    if (this.pal && this.pal.allianz) {
      this.focusAnim = null;
      this.setMe(0, 29.8, 0);
      this.me.pitch = 0.04;
      this.lastSent.at = 0;
      return { x: this.me.x, z: this.me.z, ry: this.me.yaw };
    }
    this._inLounge = false;
    this.focusAnim = null;
    const prev = this._preLoungePos;
    const rx = (prev && isFinite(prev.x)) ? prev.x : 0;
    const rz = (prev && isFinite(prev.z) && prev.z < ROOM.zMax - 0.8) ? prev.z : 26.2;
    const ry = (prev && isFinite(prev.yaw)) ? prev.yaw : 0;
    this.setMe(rx, rz, ry);
    this._applyScreenLayout();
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
      this._inLounge = true;
      this._ensureCafeLounge();
      this.me.yaw = s.yaw;
      this.me.pitch = -0.05;
      this.focusAnim = null;
    } else {
      this.me.yaw = clamp(this.me.yaw, -1.2, 1.2);
      this.focusScreen(true);
    }
    this._paintSeats();
    if (this._crowdPct > 0) this._syncCrowdSeats();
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
    if (this._crowdPct > 0) this._syncCrowdSeats();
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
      const curvedActive = !!(this.sphereScreen && this.sphereScreen.visible);
      if (curvedActive) {
        const dx = this.screen.x - this.me.x, dz = this.screen.z - this.me.z, dy = (this.screen.y - 1.2) - eye;
        const yaw = Math.atan2(-dx, -dz);
        const pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.25, 0.72);
        this.focusAnim = { yaw, pitch, fov: 84, t: 0, dur: soft ? 0.9 : 0.6, y0: this.me.yaw, p0: this.me.pitch, f0: this.camera.fov };
        return;
      }
      const dx = this.screen.x - this.me.x, dz = this.screen.z - this.me.z, dy = this.screen.y - eye;
      const yaw = Math.atan2(-dx, -dz);
      const horiz = Math.max(4, Math.hypot(dx, dz));
      const pitch = clamp(Math.atan2(dy, horiz), -0.25, 0.72);
      const dist = Math.max(6, Math.hypot(dx, dy, dz));
      const tilt = this.screen.tilt || 0;
      const topY = this.screen.y + (this.screen.h / 2) * Math.cos(tilt);
      const topZ = this.screen.z + (this.screen.h / 2) * Math.sin(tilt);
      const botY = this.screen.y - (this.screen.h / 2) * Math.cos(tilt);
      const botZ = this.screen.z - (this.screen.h / 2) * Math.sin(tilt);
      const angTop = Math.abs(Math.atan2(topY - eye, Math.max(2, this.me.z - topZ)) - pitch);
      const angBot = Math.abs(Math.atan2(botY - eye, Math.max(2, this.me.z - botZ)) - pitch);
      const vfovFromH = (2 * Math.max(angTop, angBot) * 180 / Math.PI) / 0.92;
      const hfov = 2 * Math.atan((this.screen.w / 2) / dist) / 0.93;
      const vfovFromW = 2 * Math.atan(Math.tan(hfov / 2) / Math.max(0.45, this.camera.aspect)) * 180 / Math.PI;
      const fov = clamp(Math.max(vfovFromW, vfovFromH), 44, 76);
      this.focusAnim = { yaw, pitch, fov, t: 0, dur: soft ? 0.9 : 0.6, y0: this.me.yaw, p0: this.me.pitch, f0: this.camera.fov };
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
    if (this.dim >= 0.996 || (this._inLounge && !(this.pal && this.pal.allianz))) {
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
    const dynOn = !(this.gfx && this.gfx.dynBounce === false);
    const canSample = !!(dynOn && v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0 && !v.paused && this._sampCtx);

    const sampInterval = this.isMobile ? 280 : ((v && v.videoWidth >= 2560) ? 260 : 140);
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

    // 상영관 주 조명 및 환경광 완전 암전 (라운지 입장 시에는 테마 색광이 절대 번지지 않도록 따뜻한 재즈 라운지 광원으로 격리!)
    const isAllianz = !!(this.pal && this.pal.allianz);
    if (isAllianz && this.allianzIntGroup && this.allianzExtGroup) {
      this.allianzIntGroup.visible = !inLounge;
      this.allianzExtGroup.visible = inLounge;
    }
    if (isAllianz && !inLounge && this.allianzTime === "day") {
      // 알리안츠 아레나 주간(낮) 내부 스타디움 — 맑은 햇빛 자연광 + 선명한 경기장
      this.ambient.intensity = 0.44 * theaterOn;
      this.hemi.color.setHex(0xdcebff);
      this.hemi.groundColor.setHex(0x4c683a);
      this.hemi.intensity = 0.86 * theaterOn;
      this.dirLight.color.setHex(0xfff1d6);
      this.dirLight.intensity = 2.15 * darkOn;
      if (this.envRT && this.gfx && this.gfx.ibl !== "off") {
        this.scene.environment = this.envRT.texture;
      }
      if (this.scene.fog) {
        this.scene.fog.color.setHex(0xc6d8ec).multiplyScalar(theaterOn);
        this.scene.fog.density = 0.00095;
      }
    } else if (inLounge && isAllianz) {
      const isAlDay = this.allianzTime === "day";
      if (isAlDay) {
        this.ambient.intensity = 0.48;
        this.hemi.color.setHex(0xd8ecff);
        this.hemi.groundColor.setHex(0x7c7e7c);
        this.hemi.intensity = 0.92;
        this.dirLight.color.setHex(0xfff4de);
        this.dirLight.intensity = 1.65;
        if (this.scene.fog) {
          this.scene.fog.color.setHex(0xc8dcf0);
          this.scene.fog.density = 0.00085;
        }
      } else {
        this.ambient.intensity = 0.16;
        this.hemi.color.setHex(0x6482aa);
        this.hemi.groundColor.setHex(this.allianzFacade === "silver" ? 0x161c28 : 0x1a0a0c);
        this.hemi.intensity = 0.42;
        this.dirLight.color.setHex(0xcadcf4);
        this.dirLight.intensity = 0.36;
        if (this.scene.fog) {
          this.scene.fog.color.setHex(0x141d2c);
          this.scene.fog.density = 0.00125;
        }
      }
      if (this.envRT && this.gfx && this.gfx.ibl !== "off") {
        this.scene.environment = this.envRT.texture;
      }
    } else if (inLounge) {
      this.ambient.intensity = 0.28;
      this.hemi.color.setHex(0xd8c8b6);
      this.hemi.groundColor.setHex(0x281812);
      this.hemi.intensity = 0.46;
      this.dirLight.intensity = 0.25;
      if (this.loungeEnvRT && this.gfx && this.gfx.ibl !== "off") {
        this.scene.environment = this.loungeEnvRT.texture;
      }
      if (this.scene.fog) {
        this.scene.fog.color.setHex(0x0b0709);
        this.scene.fog.density = 0.0046;
      }
    } else {
      this.ambient.intensity = lp.ambOn * theaterOn;
      if (this.pal) {
        this.hemi.color.setHex(this.pal.hemiSky);
        this.hemi.groundColor.setHex(this.pal.hemiGround);
      }
      this.hemi.intensity = lp.hemiOn * theaterOn;
      this.dirLight.intensity = lp.keyOn * darkOn;
      if (this.envRT && this.gfx && this.gfx.ibl !== "off") {
        this.scene.environment = this.envRT.texture;
      }
      if (this.scene.fog) {
        this.scene.fog.color.setHex(lp.fogColor).multiplyScalar(theaterOn);
        this.scene.fog.density = lp.fogDensity;
      }
    }
    if (typeof this.scene.environmentIntensity === "number") {
      const iblMult = (this.gfx && this.gfx.ibl === "off") ? 0 : ((this.gfx && this.gfx.ibl === "medium") ? 0.52 : 1.0);
      this.scene.environmentIntensity = theaterOn * iblMult;
    }
    const isSphere = !!(this.pal && this.pal.sphere);
    this.sconceLights.forEach((l) => { l.intensity = (isSphere ? 0 : lp.sconceOn) * darkOn; });
    if (this.houseLights) {
      const hBase = (lp.houseOn != null) ? lp.houseOn : 82;
      this.houseLights.forEach((l) => { l.intensity = inLounge ? 0 : (hBase * darkOn); });
    }
    if (this.chanelLights) {
      this.chanelLights.forEach((cl) => { cl.l.intensity = inLounge ? 0 : (cl.base * darkOn); });
    }
    if (this.wonderLights) {
      this.wonderLights.forEach((wl) => {
        const active = !inLounge && !!(this.pal && this.pal[wl.kind]);
        wl.l.intensity = active ? (wl.base * darkOn) : 0;
      });
    }
    if (this.wonderFadeMats) {
      this.wonderFadeMats.forEach((fm) => {
        if (fm.keepOpaque) {
          fm.m.opacity = fm.base;
          fm.m.visible = true;
          if (fm.baseEmissive != null && "emissiveIntensity" in fm.m) {
            fm.m.emissiveIntensity = fm.baseEmissive * darkOn;
          }
        } else {
          fm.m.opacity = fm.base * darkOn;
          if (fm.baseEmissive != null && "emissiveIntensity" in fm.m) {
            fm.m.emissiveIntensity = fm.baseEmissive * darkOn;
          }
          fm.m.visible = darkOn > 0.005;
        }
      });
    }
    if (this.loungeLights) {
      this.loungeLights.forEach((ll) => { ll.l.intensity = (inLounge && !isAllianz) ? ll.base : 0; });
    }
    const fxMode = (this.gfx && this.gfx.fx) || "high";
    const fxMult = fxMode === "off" ? 0 : (fxMode === "low" ? 0.48 : 1.0);
    if (this.sconceWashMat) {
      this.sconceWashMat.opacity = lp.washOn * 0.78 * darkOn * fxMult;
      this.sconceWashMat.visible = fxMult > 0 && darkOn > 0.005;
    }
    if (this.stepSpillMat) {
      this.stepSpillMat.opacity = 0.42 * darkOn * fxMult;
      this.stepSpillMat.visible = fxMult > 0 && darkOn > 0.005;
    }
    if (this.stepUnderGlowMat) {
      this.stepUnderGlowMat.opacity = 0.28 * darkOn * fxMult;
      this.stepUnderGlowMat.visible = fxMult > 0 && darkOn > 0.005;
    }
    if (this.sconceHaloMat) {
      this.sconceHaloMat.opacity = 0.24 * darkOn * (fxMode === "high" ? 1 : 0);
      this.sconceHaloMat.visible = fxMode === "high" && darkOn > 0.005;
    }
    if (this.dotMat) {
      this.dotMat.opacity = 0.85 * darkOn * (fxMode === "off" ? 0 : 1);
      this.dotMat.visible = fxMode !== "off" && darkOn > 0.005;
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
    const isFrutiger  = !!(this.pal && this.pal.frutiger);
    const isNostalgia = !!(this.pal && this.pal.nostalgia);
    const isDreamcore = !!(this.pal && this.pal.dreamcore);
    const isY2k       = !!(this.pal && this.pal.y2k);
    const isAgain2016 = !!(this.pal && this.pal.again2016);
    const isWallGirl  = !!(this.pal && this.pal.wallgirl);
    const isHk94      = !!(this.pal && this.pal.hk94);
    const isY2kFuture = !!(this.pal && this.pal.y2kFuture);
    const isStarWars  = !!(this.pal && this.pal.starwars);
    const isDragonInn = !!(this.pal && this.pal.dragoninn);
    const isMallsoft  = !!(this.pal && this.pal.mallsoft);
    const isTwinPeaks = !!(this.pal && this.pal.twinpeaks);
    const isPoolcore  = !!(this.pal && this.pal.poolcore);
    const isKdept89   = !!(this.pal && this.pal.kdept89);
    const isKmart90   = !!(this.pal && this.pal.kmart90);
    const isAllianz   = !!(this.pal && this.pal.allianz);
    const isHogwarts  = !!(this.pal && this.pal.hogwarts);
    const isStarkLab  = !!(this.pal && this.pal.starklab);
    const isJackRabbit = !!(this.pal && this.pal.jackrabbit);
    const isCustom = !!(this.pal && this.pal.custom);
    const isWonder    = isFrutiger || isNostalgia || isDreamcore || isY2k || isAgain2016 || isWallGirl || isHk94 || isY2kFuture || isStarWars || isDragonInn || isMallsoft || isTwinPeaks || isPoolcore || isKdept89 || isKmart90 || isAllianz || isHogwarts || isStarkLab || isJackRabbit || isCustom;
    const isOpenAir = isFrutiger || isDreamcore || isAgain2016 || isStarWars || isMallsoft || isAllianz || isHogwarts || isStarkLab || isJackRabbit || isCustom;
    if (this.boxShellGroup) this.boxShellGroup.visible = !hide && !isSphere && !isOpenAir;
    if (this.openAirHideGroup) this.openAirHideGroup.visible = !hide && !isSphere && !isOpenAir;
    if (this.wallPanels) this.wallPanels.visible = !hide && !isChanel && !isSphere && !isWonder;
    if (this.stdArchGroup) this.stdArchGroup.visible = !hide && !isChanel && !isSphere && !isWonder;
    if (this.chanelGroup) this.chanelGroup.visible = !hide && isChanel;
    if (this.hk94Group) this.hk94Group.visible = !hide && isHk94;
    if (this.frutigerGroup) this.frutigerGroup.visible = !hide && isFrutiger;
    if (this.nostalgiaGroup) this.nostalgiaGroup.visible = !hide && isNostalgia;
    if (this.dreamcoreGroup) this.dreamcoreGroup.visible = !hide && isDreamcore;
    if (this.y2kGroup) this.y2kGroup.visible = !hide && isY2k;
    if (this.y2kFutureGroup) this.y2kFutureGroup.visible = !hide && isY2kFuture;
    if (this.starwarsGroup) this.starwarsGroup.visible = !hide && isStarWars;
    if (this.dragoninnGroup) this.dragoninnGroup.visible = !hide && isDragonInn;
    if (this.mallsoftGroup) this.mallsoftGroup.visible = !hide && isMallsoft;
    if (this.twinpeaksGroup) this.twinpeaksGroup.visible = !hide && isTwinPeaks;
    if (this.poolcoreGroup) this.poolcoreGroup.visible = !hide && isPoolcore;
    if (this.kdept89Group) this.kdept89Group.visible = !hide && isKdept89;
    if (this.kmart90Group) this.kmart90Group.visible = !hide && isKmart90;
    if (this.again2016Group) this.again2016Group.visible = !hide && isAgain2016;
    if (this.wallgirlGroup) this.wallgirlGroup.visible = !hide && isWallGirl;
    if (this.allianzGroup) this.allianzGroup.visible = !hide && isAllianz;
    if (this.hogwartsGroup) this.hogwartsGroup.visible = !hide && isHogwarts;
    if (this.starklabGroup) this.starklabGroup.visible = !hide && isStarkLab;
    if (this.jackrabbitGroup) this.jackrabbitGroup.visible = !hide && isJackRabbit;
    if (this.customGroup) this.customGroup.visible = !hide && isCustom;
    this._syncVipSeatVisibility();
    if (this.stepGroup) this.stepGroup.visible = !hide && !isAllianz && !isHogwarts && !isStarkLab && !isJackRabbit && !isDreamcore;
    if (this.rearDoorWallGroup) this.rearDoorWallGroup.visible = !hide && !isAllianz;
    if (typeof document !== "undefined" && document.body) {
      document.body.classList.toggle("dark-theater", !!hide);
    }
    if (this.curtMesh) this.curtMesh.visible = !hide && !isImax && !isChanel && !isSphere && !isWonder;
    if (this.valanceMesh) this.valanceMesh.visible = !hide && !isImax && !isChanel && !isSphere && !isWonder;
    if (this.loungeGroup) this.loungeGroup.visible = !!(this._inLounge && !isAllianz);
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
      if (["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift", " "].includes(k)) { this.keys.add(k); if (k.startsWith("arrow") || (k === " " && this._archFly)) e.preventDefault(); }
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
    cv.addEventListener("mousedown", (e) => {
      if (!this.fpsLook || e.button !== 0 || document.body.classList.contains("ui-locked")) return;
      const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
      if (this.zone === "lounge" && this.pickLpBar(cx, cy)) { this.emit("lpclick"); return; }
      const pf = this.pickPoster(cx, cy);
      if (pf) this.emit("posterclick", pf);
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
        if (this.zone === "lounge" && this.pickLpBar(e.clientX, e.clientY)) { this.emit("lpclick"); return; }
        const pf = this.pickPoster(e.clientX, e.clientY);
        if (pf) this.emit("posterclick", pf);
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
              const pf = this.pickPoster(t.clientX, t.clientY);
              if (pf) this.emit("posterclick", pf);
              else this.emit("tapblank");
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
    const pf = onLp ? null : this.pickPoster(cx, cy);
    const pfSlot = pf ? pf.slot : null;
    if (this.hoverSeat !== -1 || onLp !== this.hoverLp || pfSlot !== this.hoverPoster) {
      this.hoverSeat = -1;
      this.hoverLp = onLp;
      this.hoverPoster = pfSlot;
      this.o.canvas.style.cursor = (onLp || pfSlot) ? "pointer" : "";
      this.emit("hover", onLp ? -2 : (pfSlot ? -3 : -1));
    }
  }

  nearestFreeSeat(maxDist = 4.2) {
    let best = -1, bd = maxDist;
    const start = this.zone === "lounge" ? THEATER_SEAT_COUNT : 0;
    const end = this.zone === "lounge" ? SEAT_COUNT : THEATER_SEAT_COUNT;
    for (let i = start; i < end; i++) {
      if (this.occupied.has(i)) continue;
      const s = SEATS[i];
      if (!s || s.hidden) continue;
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
    this._fpsLastAt = last;
    this._fpsFrames = 0;
    this._fpsRenderMsAcc = 0;
    const loop = (now) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      if (document.hidden) { last = now; return; }
      const cap = (this.gfx && this.gfx.fpsCap) ? Number(this.gfx.fpsCap) : 0;
      if (cap > 0) {
        const minGap = (1000 / cap) - 1.2;
        if (now - last < minGap) return;
      }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const t0 = (this.gfx && this.gfx.showFps) ? performance.now() : 0;
      this.update(dt);
      this._fitVideoScreen();
      const isAllianzNow = !!(this.pal && this.pal.allianz);
      if (this.loungeGroup) {
        const showLounge = !isAllianzNow && !!this._inLounge;
        if (this.loungeGroup.visible !== showLounge) this.loungeGroup.visible = showLounge;
        if (this.loungeLights) {
          const lMult = showLounge ? 1.0 : 0.0;
          for (let li = 0; li < this.loungeLights.length; li++) {
            const wantI = this.loungeLights[li].base * lMult;
            if (this.loungeLights[li].l.intensity !== wantI) this.loungeLights[li].l.intensity = wantI;
          }
        }
      }
      const pfSec = now * 0.001;
      if (this.vscreen && this.vscreen.visible && this.vscreen.material.uniforms) this.vscreen.material.uniforms.uTime.value = pfSec;
      if (this.sphereScreen && this.sphereScreen.visible && this.sphereScreen.material.uniforms) this.sphereScreen.material.uniforms.uTime.value = pfSec;
      this._tickPopOut3D(now, dt);
      this.renderer.render(this.scene, this.camera);
      if (this.cssObj && this.cssObj.visible) {
        const cp = this.camera.position, cq = this.camera.quaternion, sp = this.cssObj.position;
        const cssSig = `${cp.x.toFixed(4)},${cp.y.toFixed(4)},${cp.z.toFixed(4)}|${cq.x.toFixed(4)},${cq.y.toFixed(4)},${cq.z.toFixed(4)},${cq.w.toFixed(4)}|${this.camera.fov.toFixed(2)}|${sp.x.toFixed(3)},${sp.y.toFixed(3)},${sp.z.toFixed(3)},${this.cssObj.scale.x.toFixed(5)}`;
        if (this._lastCssSig !== cssSig) {
          this._lastCssSig = cssSig;
          this.cssRenderer.render(this.cssScene, this.camera);
        }
      } else if (this._lastCssSig) {
        this._lastCssSig = "";
      }
      if (this.gfx && this.gfx.showFps) {
        this._fpsFrames++;
        this._fpsRenderMsAcc += (performance.now() - t0);
        const span = now - this._fpsLastAt;
        if (span >= 500) {
          const fps = Math.round((this._fpsFrames * 1000) / span);
          const avgMs = +(this._fpsRenderMsAcc / Math.max(1, this._fpsFrames)).toFixed(1);
          const info = this.renderer.info && this.renderer.info.render;
          this.emit("fps", { fps, ms: avgMs, calls: info ? info.calls : 0, dpr: +this.renderer.getPixelRatio().toFixed(2) });
          this._fpsFrames = 0;
          this._fpsRenderMsAcc = 0;
          this._fpsLastAt = now;
        }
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
        const isAllianzFree = !!(this.pal && this.pal.allianz);
        const speed = isAllianzFree ? (k.has("shift") ? 20.0 : 9.5) : (k.has("shift") ? 9.6 : 4.8);
        const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
        let nx = me.x + (-sin * fx + cos * sx) * speed * dt;
        let nz = me.z + (-cos * fx - sin * sx) * speed * dt;
        const isDcFree = !!(this.pal && this.pal.dreamcore);
        const isFaFree = !!(this.pal && this.pal.frutiger);
        if (isAllianzFree) {
          if (me.z >= 100.0) {
            // 외부 야경 광장 자유 보행 (젖은 하부 광장 ↔ 고가 에스플러네이드 데크 360도 순회)
            nx = clamp(nx, -148, 148);
            nz = clamp(nz, 102, 378);
            const ez = 240.0;
            const dRelX = nx, dRelZ = nz - ez;
            const eNorm = Math.hypot(dRelX / 82.0, dRelZ / 72.0);
            if (eNorm < 1.0 && eNorm > 1e-4) {
              nx = (dRelX / eNorm);
              nz = ez + (dRelZ / eNorm);
            }
          } else {
            // 내부 스타디움 자유 보행: 피치 전체 + 1층 360° 개방 계단/좌석 (VIP 유리벽·LED 리본 뒷면 침투 차단)
            const nextD = allianzBowlDist(nx, nz);
            if (nextD > 13.10) {
              nx = me.x; nz = me.z;
            }
          }
        } else if (this._inLounge) {
          // 텔레포트 전용 독립 라운지 내부 보행 범위
          nx = clamp(nx, LOUNGE.xMin + 0.85, LOUNGE.xMax - 0.85);
          nz = clamp(nz, ROOM.zMax + 1.05, LOUNGE.zMax - 0.85);
        } else if (isDcFree || isFaFree) {
          // 드림코어 · 프루티거 에어로 야외 초원/라군/바이오돔 360° 자유 보행!
          nx = clamp(nx, -112, 112);
          nz = clamp(nz, -112, 112);
        } else {
          // 상영관 내부 전용 보행 범위 (뒷벽 z = ROOM.zMax - 0.75 에서 깔끔히 차단, 라운지는 텔레포트 전용)
          nx = clamp(nx, BOUNDS.x0, BOUNDS.x1);
          nz = clamp(nz, BOUNDS.z0, ROOM.zMax - 0.75);
        }

        const inTheaterBox = !isAllianzFree && !this._inLounge && (Math.abs(nx) <= ROOM.xMax + 0.4 && nz >= ROOM.zMin - 0.5 && nz < ROOM.zMax);
        const inLoungeBox  = !isAllianzFree && !!this._inLounge;
        if (inTheaterBox) {
          // 상영관 좌석 충돌 (현재 상영관의 동적 좌석 피치 기준 인근 3줄 검사)
          const sp = ACTIVE_LAYOUT || SEAT_LAYOUTS.classic;
          const rc = sp.rows || SEAT_ROWS, cc = sp.cols || SEAT_COLS;
          const approxRow = Math.round((nz - rowBaseZ(sp, 0)) / sp.rowPitch);
          const rMin = Math.max(0, approxRow - 1), rMax = Math.min(rc - 1, approxRow + 1);
          const rad = sp.vip ? 0.96 : 0.56;
          for (let r = rMin; r <= rMax; r++) {
            const rowOff = r * cc;
            for (let c = 0; c < cc; c++) {
              const s = SEATS[rowOff + c];
              if (!s || s.hidden) continue;
              if (Math.abs(s.x - nx) > rad + 0.4 || Math.abs(s.z - nz) > rad + 0.4) continue;
              const dx = nx - s.x, dz = nz - (s.z + 0.06), d = Math.hypot(dx, dz);
              if (d < rad) { const u = d > 1e-4 ? rad / d : 1; nx = s.x + dx * u; nz = s.z + 0.04 + (d > 1e-4 ? dz * u : rad); }
            }
          }
          if (this.pal && this.pal.mallsoft) {
            // 중앙 원형 테라코타 분수대 충돌 (x=0, z=-4.8, R=3.65)
            const fdx = nx, fdz = nz + 4.8, fd = Math.hypot(fdx, fdz), fRad = 3.65;
            if (fd < fRad) { const u = fd > 1e-4 ? fRad / fd : 1; nx = fdx * u; nz = -4.8 + (fd > 1e-4 ? fdz * u : fRad); }
            // 좌우 열주 12본 충돌 (x=±12.8, R=1.08)
            for (const cz of [-17.5, -8.5, 0.5, 9.5, 18.5, 26.5]) {
              for (const sx of [-12.8, 12.8]) {
                const cdx = nx - sx, cdz = nz - cz, cd = Math.hypot(cdx, cdz), cRad = 1.08;
                if (cd < cRad) { const u = cd > 1e-4 ? cRad / cd : 1; nx = sx + cdx * u; nz = cz + (cd > 1e-4 ? cdz * u : cRad); }
              }
            }
          }
          if (this.pal && this.pal.poolcore) {
            for (const [cx, cz] of [[-12.2, -13.5], [12.2, -13.5], [-12.2, 1.5], [12.2, 1.5], [-12.2, 16.5], [12.2, 16.5]]) {
              const cdx = nx - cx, cdz = nz - cz, cd = Math.hypot(cdx, cdz), cRad = 1.22;
              if (cd < cRad) { const u = cd > 1e-4 ? cRad / cd : 1; nx = cx + cdx * u; nz = cz + (cd > 1e-4 ? cdz * u : cRad); }
            }
          }
          if (this.pal && this.pal.kdept89) {
            for (const cz of [-16.0, -4.0, 8.0, 20.0]) {
              for (const cx of [-12.82, 12.82]) {
                const cdx = nx - cx, cdz = nz - cz, cd = Math.hypot(cdx, cdz), cRad = 1.05;
                if (cd < cRad) { const u = cd > 1e-4 ? cRad / cd : 1; nx = cx + cdx * u; nz = cz + (cd > 1e-4 ? cdz * u : cRad); }
              }
            }
            for (const cx of [-8.8, 8.8]) {
              const cdx = nx - cx, cdz = nz + 11.5, cd = Math.hypot(cdx, cdz), cRad = 1.75;
              if (cd < cRad) { const u = cd > 1e-4 ? cRad / cd : 1; nx = cx + cdx * u; nz = -11.5 + (cd > 1e-4 ? cdz * u : cRad); }
            }
          }
          if (this.pal && this.pal.jackrabbit) {
            nz = Math.max(nz, -19.2);
            if (nz <= ROOM.zMax + 0.35) {
              nx = clamp(nx, -15.4, 15.4);
              const cars = [[-10.8,-10.2],[-11.2,0.8],[-10.8,11.8],[10.8,-10.2],[11.2,0.8],[10.8,11.8]];
              for (const [cx, cz] of cars) {
                const dx = (nx - cx) / 1.65, dz = (nz - cz) / 2.85;
                const d = Math.hypot(dx, dz);
                if (d < 1.0 && d > 1e-4) { nx = cx + (dx / d) * 1.65; nz = cz + (dz / d) * 2.85; }
              }
            }
          }
          if (this.pal && this.pal.starklab) {
            nz = Math.max(nz, -21.0);
            if (nz <= ROOM.zMax + 0.35) {
              nx = clamp(nx, -14.2, 14.2);
              const gdx = nx, gdz = nz + 10.8, gd = Math.hypot(gdx, gdz), gRad = 3.85;
              if (gd < gRad) { const u = gd > 1e-4 ? gRad / gd : 1; nx = gdx * u; nz = -10.8 + (gd > 1e-4 ? gdz * u : gRad); }
              if (Math.abs(nx) < 3.15 && nz > 1.75 && nz < 4.65) {
                const dX = 3.15 - Math.abs(nx), dZ = Math.min(Math.abs(nz - 1.75), Math.abs(4.65 - nz));
                if (dX < dZ) nx = nx < 0 ? -3.15 : 3.15;
                else nz = nz < 3.2 ? 1.75 : 4.65;
              }
            }
          }
          if (this.pal && this.pal.hogwarts) {
            nz = Math.max(nz, -16.4);
            if (nz <= ROOM.zMax + 0.35) {
              nx = clamp(nx, -13.3, 13.3);
              if (nz >= -12.6 && nz <= 23.4) {
                for (const tx of [-10.0, -4.4, 4.4, 10.0]) {
                  const hw = 1.18;
                  if (Math.abs(nx - tx) < hw) {
                    nx = (nx < tx) ? (tx - hw) : (tx + hw);
                  }
                }
              }
            }
          }
          if (this.pal && this.pal.kmart90) {
            for (const cz of [-16.0, -4.0, 8.0, 20.0]) {
              for (const cx of [-13.0, 13.0]) {
                const cdx = nx - cx, cdz = nz - cz, cd = Math.hypot(cdx, cdz), cRad = 1.05;
                if (cd < cRad) { const u = cd > 1e-4 ? cRad / cd : 1; nx = cx + cdx * u; nz = cz + (cd > 1e-4 ? cdz * u : cRad); }
              }
            }
            for (const cx of [-8.6, 8.6]) {
              const cdx = nx - cx, cdz = nz + 11.8, cd = Math.hypot(cdx, cdz), cRad = 2.05;
              if (cd < cRad) { const u = cd > 1e-4 ? cRad / cd : 1; nx = cx + cdx * u; nz = -11.8 + (cd > 1e-4 ? cdz * u : cRad); }
            }
          }

        } else if (inLoungeBox) {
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

    const isAlNow = !!(this.pal && this.pal.allianz);
    const isDcNow = !!(this.pal && this.pal.dreamcore) && !this._inLounge;
    const isFaNow = !!(this.pal && this.pal.frutiger) && !this._inLounge;
    const isJrNow = !!(this.pal && this.pal.jackrabbit) && !this._inLounge;
    const onJrStage = isJrNow && !seated && (Math.hypot(me.x, me.z + 3.8) < 5.75);
    const seatBaseY = seated ? (isAlNow ? allianzFloorY(SEATS[me.seat].x, SEATS[me.seat].z) : SEATS[me.seat].y) : 0;
    if (this._archFly) {
      const flyV = Math.max(-1, Math.min(1, ((this.keys.has(" ") || this.keys.has("e")) ? 1 : 0) - ((this.keys.has("shift") || this.keys.has("q")) ? 1 : 0) + (this._archFlyDir || 0)));
      if (flyV) this._archFlyY = clamp((this._archFlyY || 12.2) + flyV * 6.5 * dt, LOUNGE_FLOOR_Y + 1.2, LOUNGE_FLOOR_Y + 24.0);
    }
    const eye = this._archFly ? (this._archFlyY || (LOUNGE_FLOOR_Y + 2.0)) : (this._boothView ? (LOUNGE_FLOOR_Y + 5.8) : (seated ? seatBaseY + EYE_SEAT : (this._inLounge && !isAlNow ? LOUNGE_FLOOR_Y : (isAlNow ? allianzFloorY(me.x, me.z) : (isDcNow ? dreamcoreTerrainY(me.x, me.z) : (isFaNow ? frutigerTerrainY(me.x, me.z) : groundY(me.z, me.x) + (onJrStage ? 0.34 : 0))))) + EYE_STAND));
    this.baseCamY += (eye - this.baseCamY) * (1 - Math.exp(-10 * dt));
    this.cam.y = this.baseCamY + me.jy;
    this.disp.multiplyScalar(Math.exp(-7 * dt));
    this.cam.x = me.x + this.disp.x;
    this.cam.z = me.z + this.disp.z;
    this.camera.position.copy(this.cam);
    this.camera.rotation.set(me.pitch, me.yaw, 0, "YXZ");

    for (const a of this.avatars.values()) a.update(dt, this.cam);
    this._tickCrowd(dt);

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

    if (!this._darkCulled && this.dim < 0.96) {
      this._wonderClock += dt;
      const wt = this._wonderClock;
      if (this.frutigerGroup && this.frutigerGroup.visible) {
        if (this.frutigerWaterNorm) {
          this.frutigerWaterNorm.offset.x = (wt * 0.018) % 1;
          this.frutigerWaterNorm.offset.y = (wt * 0.012) % 1;
        }
        if (this.frutigerGrassUniforms) {
          this.frutigerGrassUniforms.uTime.value = wt;
        }
        if (this.frutigerCausticTex) {
          this.frutigerCausticTex.offset.x = (wt * 0.024) % 1;
          this.frutigerCausticTex.offset.y = (wt * 0.018) % 1;
        }
        for (let i = 0; i < this.frutigerBubbles.length; i++) {
          const b = this.frutigerBubbles[i];
          b.mesh.position.y = b.baseY + Math.sin(wt * b.speed + b.phase) * b.amp;
        }
      } else if (this.nostalgiaGroup && this.nostalgiaGroup.visible && this.nostalgiaFlicker.length) {
        // 낡은 심야 형광등 1기의 불규칙하고 음산한 깜빡임 (상영 시작·라운지 진입 시 완전 소등)
        const buzz = (Math.sin(wt * 23.7) > 0.94 && Math.sin(wt * 2.7) > 0.45) ? 0.24 : (Math.sin(wt * 47.0) > 0.985 ? 0.55 : 1.0);
        const darkOn = (this.zone === "lounge") ? 0 : Math.pow(Math.max(0, 1 - this.dim), 1.5);
        this.nostalgiaFlicker[0].intensity = 210 * darkOn * buzz;
        if (this.nostalgiaFlickerMat) {
          this.nostalgiaFlickerMat.emissiveIntensity = 1.35 * darkOn * buzz;
        }
      } else if (this.dreamcoreGroup && this.dreamcoreGroup.visible && this.dreamcoreIrTex) {
        this.dreamcoreIrTex.offset.x = (wt * 0.011) % 1;
        this.dreamcoreIrTex.offset.y = Math.sin(wt * 0.16) * 0.05;
      } else if (this.y2kGroup && this.y2kGroup.visible) {
        for (let i = 0; i < this.y2kDiscs.length; i++) {
          this.y2kDiscs[i].grp.rotation.z += dt * this.y2kDiscs[i].speed;
        }
        if (this.y2kMirrorball) {
          this.y2kMirrorball.rotation.y += dt * 0.28;
        }
      } else if (this.hk94Group && this.hk94Group.visible && this.hk94Fans && this.hk94Fans.length) {
        for (let i = 0; i < this.hk94Fans.length; i++) {
          this.hk94Fans[i].grp.rotation.y += dt * this.hk94Fans[i].speed;
        }
      } else if (this.y2kFutureGroup && this.y2kFutureGroup.visible && this.y2kFutureOrbs && this.y2kFutureOrbs.length) {
        const tt = this._elapsed || 0;
        for (let i = 0; i < this.y2kFutureOrbs.length; i++) {
          const o = this.y2kFutureOrbs[i];
          o.mesh.position.y = o.baseY + Math.sin(tt * 0.85 + o.phase) * 0.24;
          o.mesh.rotation.y += dt * 0.22;
        }
      } else if (this.starwarsGroup && this.starwarsGroup.visible && this.swBolts && this.swBolts.length) {
        const tt = this._elapsed || 0;
        for (let i = 0; i < this.swBolts.length; i++) {
          const b = this.swBolts[i];
          const prog = ((tt * b.spd + b.phase) % b.span) - b.span * 0.5;
          b.mesh.position.x = b.dir * prog;
          b.mesh.position.y = b.baseY + prog * 0.08 * b.dir;
        }
      } else if (this.mallsoftGroup && this.mallsoftGroup.visible && this.mallsoftJets && this.mallsoftJets.length) {
        const tt = this._elapsed || 0;
        if (this.mallsoftSprayTex) {
          this.mallsoftSprayTex.offset.y = (this.mallsoftSprayTex.offset.y - dt * 1.15) % 1;
        }
        for (let i = 0; i < this.mallsoftJets.length; i++) {
          const j = this.mallsoftJets[i];
          const pulse = 1.0 + Math.sin(tt * 4.2 + j.phase) * 0.06 + Math.sin(tt * 7.1 + j.phase * 1.7) * 0.03;
          j.mesh.scale.y = pulse;
        }
      } else if (this.poolcoreGroup && this.poolcoreGroup.visible) {
        if (this.poolcoreWaterTex) {
          this.poolcoreWaterTex.offset.x = (this.poolcoreWaterTex.offset.x + dt * 0.022) % 1;
          this.poolcoreWaterTex.offset.y = (this.poolcoreWaterTex.offset.y + dt * 0.016) % 1;
        }
        if (this.poolcorePourTex) {
          this.poolcorePourTex.offset.y = (this.poolcorePourTex.offset.y + dt * 1.65) % 1;
        }
        if (this.poolcoreFlickerLight && this.dim > 0.15) {
          const tt = this._elapsed || 0;
          // 7초마다 0.25초씩 불길하게 미세 떨리는 노후 형광 채광
          const cyc = tt % 7.3;
          const flk = (cyc > 6.85 && cyc < 7.12) ? (0.42 + 0.58 * Math.abs(Math.sin(tt * 46.0))) : 1.0;
          this.poolcoreFlickerLight.intensity = 24 * Math.pow(this.dim, 1.2) * flk;
        }
      } else if (this.hogwartsGroup && this.hogwartsGroup.visible) {
        const tt = this._elapsed || 0;
        if (this.hogwartsSkyTex) {
          this.hogwartsSkyTex.offset.x = (tt * 0.0045) % 1;
          this.hogwartsSkyTex.offset.y = (tt * 0.0022) % 1;
        }
        if (this.hogwartsCandleClusters && this.hogwartsCandleClusters.length) {
          for (let i = 0; i < this.hogwartsCandleClusters.length; i++) {
            const c = this.hogwartsCandleClusters[i];
            c.grp.position.y = Math.sin(tt * c.spd + c.phase) * c.amp;
          }
        }
        if (this.hogwartsFireLights && this.hogwartsFireLights.length) {
          const darkOn = (this.zone === "lounge") ? 0 : Math.pow(Math.max(0, 1 - this.dim), 1.5);
          for (let i = 0; i < this.hogwartsFireLights.length; i++) {
            const fl = this.hogwartsFireLights[i];
            const flick = 0.92 + 0.08 * Math.sin(tt * 7.8 + fl.phase) * Math.cos(tt * 13.4 + fl.phase * 1.9);
            fl.l.intensity = fl.base * darkOn * flick;
          }
        }
      } else if (this.starklabGroup && this.starklabGroup.visible) {
        const tt = this._elapsed || 0;
        if (this.starkSpinners && this.starkSpinners.length) {
          for (let i = 0; i < this.starkSpinners.length; i++) {
            const sp = this.starkSpinners[i];
            if (sp.ry) sp.obj.rotation.y += dt * sp.ry;
            if (sp.rxSpin) sp.obj.rotation.x += dt * sp.rxSpin;
            else if (sp.rx) sp.obj.rotation.x = Math.sin(tt * 0.6) * sp.rx;
            if (sp.rz) sp.obj.rotation.z -= dt * sp.rz;
          }
        }
        if (this.starkArms && this.starkArms.length) {
          for (let i = 0; i < this.starkArms.length; i++) {
            const a = this.starkArms[i];
            a.shoulder.rotation.x = a.baseS + Math.sin(tt * 0.65 + a.phase) * 0.08;
            a.elbow.rotation.x    = a.baseE + Math.cos(tt * 0.90 + a.phase) * 0.10;
          }
        }
        if (this.starkWeldLight && this.starkWeldFlare) {
          const darkOn = (this.zone === "lounge") ? 0 : Math.pow(Math.max(0, 1 - this.dim), 1.5);
          const pulse = 0.72 + 0.28 * Math.sin(tt * 14.0) * Math.cos(tt * 23.0);
          this.starkWeldLight.intensity = 340 * darkOn * pulse;
          this.starkWeldFlare.material.opacity = 0.85 * darkOn * pulse;
          const sc = 0.88 + 0.24 * pulse;
          this.starkWeldFlare.scale.set(2.2 * sc, 1.4 * sc, 1);
        }
      } else if (this.jackrabbitGroup && this.jackrabbitGroup.visible) {
        const tt = this._elapsed || 0;
        if (this.jrSputnik) this.jrSputnik.rotation.y += dt * 0.14;
        if (this.jrNeonFlicker) {
          const hum = (Math.sin(tt * 31.0) > 0.97 && Math.sin(tt * 3.7) > 0.6) ? 0.72 : 1.0;
          this.jrNeonFlicker.opacity = hum;
        }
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
    if (this.loungeEnvRT) this.loungeEnvRT.dispose();
    if (this.glowSpriteTex) this.glowSpriteTex.dispose();
    if (this.sconceWashTex) this.sconceWashTex.dispose();
    if (this.beamTex) this.beamTex.dispose();
    if (this.downlightTex) this.downlightTex.dispose();
    if (this.subTex) this.subTex.dispose();
    if (this.loungePosterTexs) this.loungePosterTexs.forEach((t) => { try { t.dispose(); } catch (_) {} });
    this.renderer.dispose();
  }
}
