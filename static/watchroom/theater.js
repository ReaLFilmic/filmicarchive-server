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
export const SCREEN_PARASITE   = { w: 7.80, h:  4.39, x: 0, y: 12.68, z: -12.32, tilt: 0.00, cssW: 1280, cssH: 720 }; // 박 사장 저택 아트월 매립 16:9 스크린 (v427)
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

import { THEMES, SEAT_MATERIAL_PROFILES, LIGHTING_PROFILES, AVATAR_COLORS } from "/watchroom/theater_themes.js?v=427";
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
/* ── 잭 래빗 슬림스: 실사 .glb 클래식 컨버터블 부스 6대 공통 좌표 (6대 × 4석 = 24석 · 좌석/하차/OBB 충돌 단일 기준) ── */
export const JACKRABBIT_CAR_BOOTHS = [
  { model: "caddy",  name: "1959 민트 캐딜락",     paint: 0x3b6e60, vinyl: 0x89a892, cx: -10.5, cz: -7.8, rotY: -0.34, exitSide:  1, halfW: 1.24, halfL: 3.04 },
  { model: "belair", name: "1957 옐로우 벨에어",   paint: 0xd99610, vinyl: 0xefeae0, cx: -10.6, cz:  3.0, rotY: -0.22, exitSide:  1, halfW: 1.20, halfL: 2.86 },
  { model: "caddy",  name: "1959 로열블루 캐딜락", paint: 0x103682, vinyl: 0xe8e3da, cx: -10.0, cz: 13.8, rotY: -0.28, exitSide:  1, halfW: 1.24, halfL: 3.04 },
  { model: "caddy",  name: "1959 체리레드 캐딜락", paint: 0x8f111c, vinyl: 0xece6dc, cx:  10.5, cz: -7.8, rotY:  0.34, exitSide: -1, halfW: 1.24, halfL: 3.04 },
  { model: "belair", name: "1957 코랄레드 벨에어", paint: 0xc63e18, vinyl: 0xefeae0, cx:  10.6, cz:  3.0, rotY:  0.22, exitSide: -1, halfW: 1.20, halfL: 2.86 },
  { model: "caddy",  name: "1959 터쿼이즈 캐딜락", paint: 0x166d7e, vinyl: 0xdceae5, cx:  10.0, cz: 13.8, rotY:  0.28, exitSide: -1, halfW: 1.24, halfL: 3.04 },
];
const _JR_SEAT_SLOTS = [
  { lx: -0.36, lz:  0.60, faceBack: false, lbl: "뒷좌석 1" },
  { lx:  0.36, lz:  0.60, faceBack: false, lbl: "뒷좌석 2" },
  { lx: -0.36, lz: -0.49, faceBack: true,  lbl: "앞좌석 1" },
  { lx:  0.36, lz: -0.49, faceBack: true,  lbl: "앞좌석 2" },
];

/* ── 박 사장 저택(기생충): 여백을 살린 로우프로파일 소파 · 데이베드 · 브라스 암체어 8석 ── */
export const PARASITE_SOFA_SEATS = [
  { x: -2.10, z: -4.20, dy: -0.16, yaw:  0.00, exitX: -2.10, exitZ: -2.55, lbl: "메인 소파 · 좌측 끝" },
  { x: -0.70, z: -4.20, dy: -0.16, yaw:  0.00, exitX: -0.70, exitZ: -2.55, lbl: "메인 소파 · 중앙 좌" },
  { x:  0.70, z: -4.20, dy: -0.16, yaw:  0.00, exitX:  0.70, exitZ: -2.55, lbl: "메인 소파 · 중앙 우" },
  { x:  2.10, z: -4.20, dy: -0.16, yaw:  0.00, exitX:  2.10, exitZ: -2.55, lbl: "메인 소파 · 우측 끝" },
  { x: -5.35, z: -7.05, dy: -0.18, yaw: -0.62, exitX: -5.35, exitZ: -5.35, lbl: "정원 데이베드 · 창가" },
  { x: -3.95, z: -7.05, dy: -0.18, yaw: -0.46, exitX: -3.95, exitZ: -5.35, lbl: "정원 데이베드 · 중앙" },
  { x: 10.75, z: -3.55, dy:  0.06, yaw:  0.92, exitX:  9.10, exitZ: -3.55, lbl: "대리석 갤러리 · 브라스 체어 1" },
  { x: 10.75, z: -1.35, dy:  0.06, yaw:  0.76, exitX:  9.10, exitZ: -1.35, lbl: "대리석 갤러리 · 브라스 체어 2" },
];

const SEAT_LAYOUTS = {
  parasite:   { label: "박 사장 저택 모듈 소파 · 암체어 (8석)", blocks: [4, 4], rows: 1, cols: 8, pitch: 1.70, aisle: 0.0, rowPitch: 3.0, tier: 0.0, curve: 0.0, z15: -1.65, flatPlaza: true, customSeats: true, parasite: true },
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
  if (themeKey === "parasite") {
    if (id >= PARASITE_SOFA_SEATS.length) {
      return { x: 0, y: -999, z: 0, row: 0, col: 0, yaw: 0, zone: "theater", hidden: true };
    }
    const ps = PARASITE_SOFA_SEATS[id];
    return {
      x: ps.x, y: LOUNGE_FLOOR_Y + ps.dy, z: ps.z,
      row: id < 4 ? 0 : (id < 6 ? 1 : 2), col: id < 4 ? id : (id < 6 ? id - 4 : id - 6),
      yaw: ps.yaw,
      exitX: ps.exitX, exitZ: ps.exitZ,
      freeYaw: true,
      boothName: ps.lbl,
      zone: "theater", hidden: false,
    };
  }
  if (themeKey === "jackrabbit") {
    const totalJr = JACKRABBIT_CAR_BOOTHS.length * 4;
    if (id >= totalJr) {
      return { x: 0, y: -999, z: 0, row: 0, col: 0, yaw: 0, zone: "theater", hidden: true };
    }
    const bi = Math.floor(id / 4);
    const si = id % 4;
    const b = JACKRABBIT_CAR_BOOTHS[bi];
    const sl = _JR_SEAT_SLOTS[si];
    const cos = Math.cos(b.rotY), sin = Math.sin(b.rotY);
    const x = b.cx + sl.lx * cos + sl.lz * sin;
    const z = b.cz - sl.lx * sin + sl.lz * cos;
    const exL = b.exitSide * (b.halfW + 0.42);
    const exitX = b.cx + exL * cos + 0.06 * sin;
    const exitZ = b.cz - exL * sin + 0.06 * cos;
    const yaw = sl.faceBack ? (b.rotY + Math.PI) : b.rotY;
    return {
      x, y: LOUNGE_FLOOR_Y - 0.07, z,
      row: bi, col: si, yaw,
      exitX, exitZ,
      freeYaw: true,
      boothName: `${b.name} · ${sl.lbl}`,
      zone: "theater", hidden: false,
    };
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

export function parasiteFloorY(px, pz) {
  const yF = LOUNGE_FLOOR_Y;
  if (px >= 9.35) {
    if (pz >= 3.10 && pz <= 10.20) {
      if (px >= 13.70) return yF + 0.66;
      if (px >= 13.28) return yF + 0.50;
      if (px >= 12.86) return yF + 0.34;
    }
    return yF + 0.18;
  }
  if (pz <= -10.58) return yF + 0.14;
  return yF;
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

const PBR_TEX_VER = "pbr378";

/** 상영관 테마의 광원 색온도·스크린·벽등·다운라이트 반사를 반영한 실사 PMREM 환경맵 */
function buildCinemaEnvMap(renderer, pal) {
  if (!THREE.PMREMGenerator) return null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  // 실사 건축 환경맵 (프루티거 에어로 · 노스탤지어코어 · 드림코어 전용 광학 HDRI)
  // Y2K 소프트걸 · 코케트 핑크 드림룸 전용 파스텔 펄 HDRI (뽀얀 밀키 크림 천장 + 베이비핑크/파스텔 스카이 소프트 채광)
  if (pal && pal.jackrabbit) {
    // v423: 1024×512 고해상도 50s 네온 다이너 스튜디오 반사맵 (클래식카 메탈릭 클리어코트 · 크롬 범퍼 리얼 반사!)
    const cv = document.createElement("canvas");
    cv.width = 1024; cv.height = 512;
    const ctx = cv.getContext("2d");
    const gr = ctx.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0.00, "#09132a");
    gr.addColorStop(0.28, "#17346d");
    gr.addColorStop(0.45, "#234a8e");
    gr.addColorStop(0.49, "#111622");
    gr.addColorStop(0.51, "#8d2220");
    gr.addColorStop(0.62, "#4c1a18");
    gr.addColorStop(0.76, "#241918");
    gr.addColorStop(1.00, "#100c0d");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 1024, 512);
    // 수평선 코발트 블루 네온 코브 튜브 스트립 (보닛·테일핀 위 선명한 푸른 반사선)
    const drawStrip = (y, h, inner, glow) => {
      const gg = ctx.createLinearGradient(0, y - h * 4, 0, y + h * 4);
      gg.addColorStop(0, "rgba(0,0,0,0)");
      gg.addColorStop(0.5, glow);
      gg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gg; ctx.fillRect(0, y - h * 4, 1024, h * 8);
      ctx.fillStyle = inner; ctx.fillRect(0, y - h * 0.5, 1024, h);
    };
    drawStrip(206, 6, "#d4eeff", "rgba(68,162,255,0.68)");
    drawStrip(268, 4, "#ffd0cc", "rgba(255,62,54,0.52)");
    // 정면 대형 백라이트 바 미러 반사 창
    const gBar = ctx.createRadialGradient(512, 244, 14, 512, 244, 185);
    gBar.addColorStop(0.0, "rgba(255,250,235,1.0)");
    gBar.addColorStop(0.42, "rgba(255,222,164,0.62)");
    gBar.addColorStop(1.0, "rgba(255,168,92,0)");
    ctx.fillStyle = gBar; ctx.fillRect(280, 100, 464, 280);
    ctx.fillStyle = "#fffaf0"; ctx.fillRect(422, 232, 180, 28);
    // 천장 텅스텐 펜던트 글로브 반사 스페큘러 포인트
    for (let i = 0; i < 8; i++) {
      const bx = 64 + i * 128;
      const by = (i % 2 === 0) ? 128 : 158;
      const gp = ctx.createRadialGradient(bx, by, 2, bx, by, 34);
      gp.addColorStop(0, "rgba(255,248,224,0.98)");
      gp.addColorStop(0.35, "rgba(255,212,144,0.48)");
      gp.addColorStop(1, "rgba(255,190,110,0)");
      ctx.fillStyle = gp; ctx.fillRect(bx - 36, by - 36, 72, 72);
    }
    // 하반부 은은한 체커 바닥 반사 힌트 (크롬 범퍼 하단 대비)
    ctx.fillStyle = "rgba(195,186,170,0.13)";
    for (let ry = 320; ry < 500; ry += 28) {
      const off = ((ry / 28) | 0) % 2 === 0 ? 0 : 32;
      for (let rx = off; rx < 1024; rx += 64) ctx.fillRect(rx, ry, 30, 18);
    }
    const envTex = new THREE.CanvasTexture(cv);
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(24, 48, 24),
      new THREE.MeshBasicMaterial({ map: envTex, side: THREE.BackSide })
    );
    envScene.add(dome);
    const rt = pmrem.fromScene(envScene, 0.015);
    envTex.dispose(); dome.geometry.dispose(); dome.material.dispose(); pmrem.dispose();
    return rt;
  }
  if (pal && pal.parasite) {
    const cv = document.createElement("canvas");
    cv.width = 512; cv.height = 256;
    const ctx = cv.getContext("2d");
    const gr = ctx.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0.00, "#090b0c");
    gr.addColorStop(0.32, "#131718");
    gr.addColorStop(0.49, "#242e30");
    gr.addColorStop(0.54, "#1e140d");
    gr.addColorStop(0.80, "#100a06");
    gr.addColorStop(1.00, "#070403");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 512, 256);
    const gLawn = ctx.createLinearGradient(0, 82, 0, 146);
    gLawn.addColorStop(0.0, "rgba(116,164,198,0.68)");
    gLawn.addColorStop(0.55, "rgba(62,118,86,0.58)");
    gLawn.addColorStop(1.0, "rgba(24,52,34,0.22)");
    ctx.fillStyle = gLawn; ctx.fillRect(28, 82, 152, 64);
    const gBam = ctx.createRadialGradient(256, 108, 8, 256, 108, 48);
    gBam.addColorStop(0, "rgba(196,232,172,0.72)");
    gBam.addColorStop(1, "rgba(92,148,76,0)");
    ctx.fillStyle = gBam; ctx.fillRect(202, 56, 108, 104);
    const gWarm = ctx.createRadialGradient(398, 112, 8, 398, 112, 72);
    gWarm.addColorStop(0, "rgba(255,184,108,0.62)");
    gWarm.addColorStop(1, "rgba(255,126,48,0)");
    ctx.fillStyle = gWarm; ctx.fillRect(320, 34, 160, 156);
    ctx.fillStyle = "rgba(255,224,182,0.58)";
    ctx.fillRect(120, 34, 270, 3);
    ctx.fillRect(140, 48, 230, 3);
    const envTex = new THREE.CanvasTexture(cv);
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(24, 32, 16),
      new THREE.MeshBasicMaterial({ map: envTex, side: THREE.BackSide })
    );
    envScene.add(dome);
    const rt = pmrem.fromScene(envScene, 0.022);
    envTex.dispose(); dome.geometry.dispose(); dome.material.dispose();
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
    // 1989 한국 백화점 HDRI (v372): 따뜻한 3800K 주백색·할로겐 샹들리에 + 샴페인 대리석 반사광
    envScene.background = new THREE.Color(0x32281e);
    const ceilFl = new THREE.MeshBasicMaterial({ color: 0xfff0d4, side: THREE.DoubleSide });
    ceilFl.color.multiplyScalar(2.6);
    for (const tz of [-7, -2, 3, 8]) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(16.0, 1.6), ceilFl);
      bar.position.set(0, 9.6, tz); bar.rotation.x = Math.PI / 2;
      envScene.add(bar);
    }
    const leftW = new THREE.Mesh(new THREE.PlaneGeometry(22, 5.5), new THREE.MeshBasicMaterial({ color: 0xedd8b4, side: THREE.DoubleSide }));
    leftW.material.color.multiplyScalar(1.35);
    leftW.position.set(-10.5, 1.8, 0); leftW.rotation.y = Math.PI / 2;
    const warmW = new THREE.Mesh(new THREE.PlaneGeometry(22, 5.5), new THREE.MeshBasicMaterial({ color: 0xe6cda6, side: THREE.DoubleSide }));
    warmW.material.color.multiplyScalar(1.35);
    warmW.position.set(10.5, 1.8, 0); warmW.rotation.y = -Math.PI / 2;
    const flP = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ color: 0x625648, side: THREE.DoubleSide }));
    flP.position.set(0, -6.0, 0); flP.rotation.x = -Math.PI / 2;
    envScene.add(leftW, warmW, flP);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.036);
    pmrem.dispose();
    return rt;
  }

  if (pal && pal.kmart90) {
    // 1990s 한국 대형마트 HDRI (v372): 활기찬 주광색 줄형광등 5열 + 밝은 왁스 바닥 반사
    envScene.background = new THREE.Color(0x283230);
    const tubeM = new THREE.MeshBasicMaterial({ color: 0xf6fcf8, side: THREE.DoubleSide });
    tubeM.color.multiplyScalar(3.0);
    for (const tz of [-8, -4, 0, 4, 8]) {
      const tb = new THREE.Mesh(new THREE.PlaneGeometry(18.0, 0.9), tubeM);
      tb.position.set(0, 9.6, tz); tb.rotation.x = Math.PI / 2;
      envScene.add(tb);
    }
    const warmSide = new THREE.MeshBasicMaterial({ color: 0xe8e0c4, side: THREE.DoubleSide });
    warmSide.color.multiplyScalar(1.25);
    for (const sx of [-1, 1]) {
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(22, 5.2), warmSide);
      sw.position.set(sx * 10.5, 1.8, 0); sw.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      envScene.add(sw);
    }
    const flP = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ color: 0x646c68, side: THREE.DoubleSide }));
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
  if (pal && (pal.allianz || pal.hogwarts || pal.starklab || pal.jackrabbit || pal.parasite)) {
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


/* ── v368 네이티브 ES 모듈 코드 스플리팅: 3D 테마 건축물 지연 로더 ── */
const _TH_CHUNK_VER = '431';
const _PR_MORSE_PAT = [1,0,1,0,1,0,0,1,1,1,0,1,1,1,0,1,1,1,0,0,0,1,0,1,0,1,0,0,0,0];
const _TH_CHUNKS_LOADED = {};
const _TH_CHUNKS_PROM = {};
function _getTheaterChunkCtx() {
  return { BANQUETTE_ZS, CAFE_PILLARS, CAFE_TABLES, COMMUNAL_TABLE, DOOR_H, JACKRABBIT_CAR_BOOTHS, PARASITE_SOFA_SEATS, LOUNGE, LOUNGE_FLOOR_Y, LOUNGE_SEAT_COUNT, PBR_TEX_VER, ROOM, SCREEN_ALLIANZ, SCREEN_CHANEL, SCREEN_HOGWARTS, SCREEN_JACKRABBIT, SCREEN_PARASITE, SCREEN_POOL, SCREEN_STARKLAB, SEATS, SEAT_LAYOUTS, SEAT_ROWS, THEATER_SEAT_COUNT, _pbrLoader, applyBoxUV, batchStaticGroup, buildSeatPoseForTheme, clamp, computeColumnXs, frutigerTerrainY, getChairContactShadowMat, groundY, hash, loadPbrTex, makeBeveledPadGeo, makeCanvasTex, makeCurvedBackGeo, makeSculptedBowlGeo, makeSignPlane, makeTubeCurveGeo, makeTulipBaseGeo, rowBaseY, rowBaseZ };
}
function _loadTheaterChunk(name) {
  if (_TH_CHUNKS_LOADED[name]) return Promise.resolve(true);
  if (_TH_CHUNKS_PROM[name]) return _TH_CHUNKS_PROM[name];
  _TH_CHUNKS_PROM[name] = import(`/watchroom/chunks/${name}.js?v=${_TH_CHUNK_VER}`)
    .then((mod) => {
      if (mod && typeof mod.install === 'function') mod.install(Theater, _getTheaterChunkCtx());
      _TH_CHUNKS_LOADED[name] = true;
      return true;
    })
    .catch((err) => {
      delete _TH_CHUNKS_PROM[name];
      console.error('Theme chunk load failed:', name, err);
      return false;
    });
  return _TH_CHUNKS_PROM[name];
}

export class Theater {
  constructor(o) {
    this.o = o;
    const reqTh = (o.theme === "opera") ? "hk94" : o.theme;
    this.themeKey = THEMES[reqTh] ? reqTh : "classic";
    this.pal = THEMES[this.themeKey];
    applySeatLayout(this.themeKey);
    this.screen = { ...(this.pal.allianz ? SCREEN_ALLIANZ : this.pal.hogwarts ? SCREEN_HOGWARTS : this.pal.starklab ? SCREEN_STARKLAB : this.pal.jackrabbit ? SCREEN_JACKRABBIT : this.pal.parasite ? SCREEN_PARASITE : this.pal.sphere ? SCREEN_SPHERE : this.pal.imax ? SCREEN_IMAX : this.pal.chanel ? SCREEN_CHANEL : (this.pal.poolcore || this.pal.kdept89 || this.pal.kmart90 || this.pal.nostalgia || this.pal.y2k || this.pal.wallgirl) ? SCREEN_POOL : (this.pal.mallsoft || this.pal.twinpeaks || this.pal.starwars || this.pal.dreamcore || this.pal.frutiger || this.pal.y2kFuture || this.pal.again2016) ? SCREEN_PLAZA : SCREEN_169) };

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
    this.tagsOn = true;

    const mobile = matchMedia("(pointer: coarse)").matches || /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || "");
    this.isMobile = !!mobile;
    const r = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: !mobile, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    r.setClearColor(0x000000, 0);
    // v374: 최신 영화적 하이라이트 롤오프(AgX, 미지원 시 ACES 폴백)
    r.toneMapping = (THREE.AgXToneMapping !== undefined) ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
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

    this.me = this.pal && this.pal.parasite ? { x: 2.6, z: 5.8, yaw: 0.24, pitch: -0.02, seat: -1, jy: 0, vy: 0 } : { x: 0, z: 26.6, yaw: 0, pitch: -0.06, seat: -1, jy: 0, vy: 0 };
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
    this.parasiteGroup = null;
    this.parasiteWeather = "afternoon";
    this._pr = null;
    this.allianzTime = "night";
    this.allianzFacade = "red";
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
    if (typeof this._buildCafeLounge !== "function") {
      if (this._loungeLoading) return;
      this._loungeLoading = true;
      _loadTheaterChunk("arch_lounge").then((ok) => {
        this._loungeLoading = false;
        if (ok && !this._loungeBuilt) this._ensureCafeLounge();
      });
      return;
    }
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
    const isParasite = !!(this.pal && this.pal.parasite);
    const isCustom = !!(this.pal && this.pal.custom);
    const spec = isAllianz ? SCREEN_ALLIANZ : (isHogwarts ? SCREEN_HOGWARTS : (isStarkLab ? SCREEN_STARKLAB : (isJackRabbit ? SCREEN_JACKRABBIT : (isParasite ? SCREEN_PARASITE : (isSphere ? SCREEN_SPHERE : (isImax ? SCREEN_IMAX : (isChanel ? SCREEN_CHANEL : (isPoolScr ? SCREEN_POOL : (isPlazaScr ? SCREEN_PLAZA : SCREEN_169)))))))));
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

    const isFrutiger  = !!(this.pal && this.pal.frutiger);
    const showFlatFrame = !isSphere && !isAllianz && !isHogwarts && !isStarkLab && !isJackRabbit && !isParasite && !isFrutiger;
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
    const isWonder    = isFrutiger || isNostalgia || isDreamcore || isY2k || isAgain2016 || isWallGirl || isHk94 || isY2kFuture || isStarWars || isDragonInn || isMallsoft || isTwinPeaks || isPoolcore || isKdept89 || isKmart90 || isAllianz || isHogwarts || isStarkLab || isJackRabbit || isParasite || isCustom;
    const inStandaloneLounge = !!(this._inLounge && !isAllianz);
    const darkHide = !!this._darkCulled || inStandaloneLounge;
    this.curtMesh.visible = !darkHide && !isImax && !isChanel && !isSphere && !isWonder;
    this.valanceMesh.visible = !darkHide && !isImax && !isChanel && !isSphere && !isWonder;
    const isOpenAir = isFrutiger || isDreamcore || isAgain2016 || isStarWars || isMallsoft || isAllianz || isHogwarts || isStarkLab || isJackRabbit || isParasite || isCustom;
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
    if (this.parasiteGroup) this.parasiteGroup.visible = !darkHide && isParasite;
    if (this.customGroup) this.customGroup.visible = !darkHide && isCustom;
    if (this.stepGroup) this.stepGroup.visible = !darkHide && !isAllianz && !isHogwarts && !isStarkLab && !isJackRabbit && !isParasite && !isDreamcore && !isCustom;
    if (this.rearDoorWallGroup) this.rearDoorWallGroup.visible = !darkHide && !isAllianz && !isParasite && !isCustom;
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
    if (this.beam && (isAllianz || isHogwarts || isStarkLab || isJackRabbit || isParasite)) this.beam.visible = false;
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
          if (m.uniforms && typeof m.uniforms === "object") {
            for (const u of Object.values(m.uniforms)) {
              if (u && u.value && u.value.isTexture && !keepTex.has(u.value)) texs.add(u.value);
            }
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
    if (this.isMobile && this[propName] && !this[propName].userData._mobOptDone) {
      this[propName].userData._mobOptDone = true;
      this._optimizeMobileMaterials(this[propName]);
    }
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
        vg.userData._disposed = true;
        this._disposeGroupResources(vg, victim.kind);
        this[victim.prop] = null;
        if (victim.prop === "hk94Group") this.hk94Fans = [];
        else if (victim.prop === "y2kFutureGroup") this.y2kFutureOrbs = [];
        else if (victim.prop === "starwarsGroup") this.swBolts = [];
        else if (victim.prop === "mallsoftGroup") { this.mallsoftJets = []; this.mallsoftSprayTex = null; }
        else if (victim.prop === "poolcoreGroup") { this.poolcoreWaterTex = null; this.poolcorePourTex = null; this.poolcoreFlickerLight = null; }
        else if (victim.prop === "frutigerGroup") { this.frutigerBubbles = []; this.frutigerFx = null; this.frutigerWaterTex = null; this.frutigerWaterNorm = null; if (this.frutigerCausticTex) { this.frutigerCausticTex.dispose(); this.frutigerCausticTex = null; } this.frutigerGrassUniforms = null; }
        else if (victim.prop === "allianzGroup") { this.allianzIntGroup = null; this.allianzExtGroup = null; this._al = null; }
        else if (victim.prop === "hogwartsGroup") { this.hogwartsCandleClusters = []; this.hogwartsFireLights = []; this.hogwartsSkyTex = null; }
        else if (victim.prop === "starklabGroup") { this.starkSpinners = []; this.starkArms = []; this.starkWeldLight = null; this.starkWeldFlare = null; }
        else if (victim.prop === "jackrabbitGroup") { this.jrSputnik = null; this.jrNeonFlicker = null; }
        else if (victim.prop === "parasiteGroup") { this._pr = null; }
      }
    }
  }

  _chunkForPal(pal) {
    if (!pal || pal.custom) return null;
    if (pal.starwars || pal.allianz || pal.hogwarts || pal.starklab || pal.jackrabbit || pal.parasite || pal.dragoninn || pal.sphere) return "arch_worlds";
    if (pal.frutiger || pal.nostalgia || pal.dreamcore || pal.y2k || pal.again2016 || pal.wallgirl || pal.hk94 || pal.y2kFuture) return "arch_liminal";
    if (pal.chanel || pal.mallsoft || pal.twinpeaks || pal.poolcore || pal.kdept89 || pal.kmart90) return "arch_retro";
    return null;
  }

  _ensureThemeArch(pal) {
    if (!pal) return;
    if (pal.custom) {
      if (!this.customGroup) this._buildCustomArchitecture(this.customSpec);
      return;
    }
    const chunkName = this._chunkForPal(pal);
    if (chunkName && !_TH_CHUNKS_LOADED[chunkName]) {
      _loadTheaterChunk(chunkName).then((ok) => {
        if (!ok || this.pal !== pal) return;
        this._ensureThemeArch(pal);
        if (typeof this._applyScreenLayout === "function") this._applyScreenLayout();
        if (typeof this._paintSeats === "function") this._paintSeats();
        if (typeof this._bakeShadows === "function") this._bakeShadows();
        this._forceDimSync = true;
      });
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
    } else if (pal.parasite) {
      if (!this.parasiteGroup) this._buildParasiteArchitecture();
      this._touchThemeArch("parasiteGroup", "parasite");
      if (!this._inLounge && this.me && this.me.seat < 0 && (this.me.z > 10.2 || this.me.x < -11.0 || this.me.x > 19.3)) {
        this.me.x = 2.6; this.me.z = 5.8; this.me.yaw = 0.24; this.me.pitch = -0.02;
      }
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
      else if (pal.parasite) this.dirLight.position.set(-28, 22, 6);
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
      // 1989 한국 백화점 (v372): 유광 크림-샴페인 테라조 바닥 + 따뜻한 허니 트래버틴 대리석 벽
      this.matCarpet.color.setHex(0xede4d3);
      this.matCarpet.roughness = 0.20;
      this.matCarpet.metalness = 0.04;
      this.matCarpet.envMapIntensity = 1.28;
      this.matCarpet.normalScale.set(0.48, 0.48);
      this.matCarpet.aoMapIntensity = 0.56;

      this.matWall.color.setHex(0xdfd2bc);
      this.matWall.roughness = 0.54;
      this.matWall.metalness = 0.02;
      this.matWall.clearcoat = 0.14;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.56;
      this.matWall.normalScale.set(0.82, 0.82);
    } else if (pal.kmart90) {
      // 1990s 한국 대형마트 (v372): 밝은 왁스 광택 데코타일 바닥 + 깔끔한 아이보리-그레이 창고 외벽
      this.matCarpet.color.setHex(0xe4e8e2);
      this.matCarpet.roughness = 0.22;
      this.matCarpet.metalness = 0.03;
      this.matCarpet.envMapIntensity = 1.18;
      this.matCarpet.normalScale.set(0.38, 0.38);
      this.matCarpet.aoMapIntensity = 0.52;

      this.matWall.color.setHex(0xd4dad6);
      this.matWall.roughness = 0.78;
      this.matWall.metalness = 0.0;
      this.matWall.clearcoat = 0.0;
      this.matWall.sheen = 0.0;
      this.matWall.envMapIntensity = 0.36;
      this.matWall.normalScale.set(0.92, 0.92);

      this.matCeil.color.setHex(0x283230);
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
  setAllianzTime(mode) {
    const next = (mode === "day") ? "day" : "night";
    this.allianzTime = next;
    /* v356: 세팅 비저장 */
    if (typeof this._syncAllianzMood === "function") this._syncAllianzMood();
    this._forceDimSync = true;
    return next;
  }

  setParasiteWeather(mode) {
    const next = (mode === "rain") ? "rain" : "afternoon";
    this.parasiteWeather = next;
    if (typeof this._syncParasiteWeather === "function") this._syncParasiteWeather();
    this._forceDimSync = true;
    return next;
  }

  setAllianzFacade(style) {
    const next = (style === "silver") ? "silver" : "red";
    this.allianzFacade = next;
    /* v356: 세팅 비저장 */
    if (typeof this._syncAllianzMood === "function") this._syncAllianzMood();
    this._forceDimSync = true;
    return next;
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
      if (this.pal && this.pal.parasite) { this.me.x = 2.6; this.me.z = 5.8; this.me.yaw = 0.24; this.me.pitch = -0.02; }
      else { this.me.x = clamp(this.me.x, BOUNDS.x0, BOUNDS.x1); this.me.z = clamp(this.me.z, BOUNDS.z0, ROOM.zMax - 0.8); }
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
    const isAlKey = !!(this.pal && (this.pal.allianz || this.pal.hogwarts || this.pal.starklab || this.pal.jackrabbit || this.pal.parasite)); const hasYtK = !!(this.o && this.o.screenEl && (this.o.screenEl.classList.contains("is-yt") || this.o.screenEl.classList.contains("is-pres"))); const stateKey = `${isSphere ? 1 : 0}|${isAlKey ? 1 : 0}|${hasYtK ? 1 : 0}|${ok ? 1 : 0}|${ok ? v.videoWidth : 0}|${ok ? v.videoHeight : 0}|${hasSub ? 1 : 0}|${this.screen.w}|${this.screen.h}`;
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
    this._baseTargetDpr = targetDpr;
    this._dynDprMult = 1.0;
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
    flMat.polygonOffset = true; flMat.polygonOffsetFactor = 1; flMat.polygonOffsetUnits = 1;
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
      if (!s.freeYaw) this.me.yaw = clamp(this.me.yaw, -1.2, 1.2);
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
    } else if (s.exitX != null && s.exitZ != null) {
      nx = clamp(s.exitX, BOUNDS.x0, BOUNDS.x1);
      nz = clamp(s.exitZ, BOUNDS.z0, ROOM.zMax - 0.5);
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
          if (fm.m.uniforms && fm.m.uniforms.uFade) {
            fm.m.uniforms.uFade.value = darkOn;
          }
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
    const isParasite = !!(this.pal && this.pal.parasite);
    const isCustom = !!(this.pal && this.pal.custom);
    const isWonder    = isFrutiger || isNostalgia || isDreamcore || isY2k || isAgain2016 || isWallGirl || isHk94 || isY2kFuture || isStarWars || isDragonInn || isMallsoft || isTwinPeaks || isPoolcore || isKdept89 || isKmart90 || isAllianz || isHogwarts || isStarkLab || isJackRabbit || isParasite || isCustom;
    const isOpenAir = isFrutiger || isDreamcore || isAgain2016 || isStarWars || isMallsoft || isAllianz || isHogwarts || isStarkLab || isJackRabbit || isParasite || isCustom;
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
    if (this.parasiteGroup) this.parasiteGroup.visible = !hide && isParasite;
    if (this.customGroup) this.customGroup.visible = !hide && isCustom;
    this._syncVipSeatVisibility();
    if (this.stepGroup) this.stepGroup.visible = !hide && !isAllianz && !isHogwarts && !isStarkLab && !isJackRabbit && !isParasite && !isDreamcore && !isCustom;
    if (this.rearDoorWallGroup) this.rearDoorWallGroup.visible = !hide && !isAllianz && !isParasite && !isCustom;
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
      if (pf) { this.emit("posterclick", pf); return; }
      if (this.pal && (this.pal.jackrabbit || this.pal.parasite) && this.zone !== "lounge") {
        const sid = this.pickSeat(cx, cy);
        if (sid >= 0) this.emit("seatclick", sid);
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
        if (this.zone === "lounge" && this.pickLpBar(e.clientX, e.clientY)) { this.emit("lpclick"); return; }
        const pf = this.pickPoster(e.clientX, e.clientY);
        if (pf) { this.emit("posterclick", pf); return; }
        if (this.pal && (this.pal.jackrabbit || this.pal.parasite) && this.zone !== "lounge") {
          const sid = this.pickSeat(e.clientX, e.clientY);
          if (sid >= 0) this.emit("seatclick", sid);
        }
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
              const jrSid = (!pf && this.pal && (this.pal.jackrabbit || this.pal.parasite) && this.zone !== "lounge") ? this.pickSeat(t.clientX, t.clientY) : -1;
              if (pf) this.emit("posterclick", pf);
              else if (jrSid >= 0) this.emit("seatclick", jrSid);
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
    const _curSeatObj = seated ? SEATS[this.me.seat] : null;
    if (seated && !inLoungeSeat && !(_curSeatObj && _curSeatObj.freeYaw)) {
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
      if (!s || s.hidden) continue;
      const isBooth = !!s.boothName;
      const hw = s.zone === "lounge" ? 0.36 : (isBooth ? 0.54 : 0.48);
      const hd = s.zone === "lounge" ? 0.36 : (isBooth ? 0.54 : 0.46);
      const yMin = s.y + (isBooth ? 0.14 : 0.25);
      const yMax = s.y + (s.zone === "lounge" ? 1.05 : (isBooth ? 1.28 : 1.48));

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
    const hs = (!onLp && !pfSlot && this.pal && (this.pal.jackrabbit || this.pal.parasite) && this.zone !== "lounge") ? this.pickSeat(cx, cy) : -1;
    if (this.hoverSeat !== hs || onLp !== this.hoverLp || pfSlot !== this.hoverPoster) {
      this.hoverSeat = hs;
      this.hoverLp = onLp;
      this.hoverPoster = pfSlot;
      this.o.canvas.style.cursor = (onLp || pfSlot || hs >= 0) ? "pointer" : "";
      this.emit("hover", onLp ? -2 : (pfSlot ? -3 : hs));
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
    this._dynDprMult = 1.0;
    this._dynEvalAt = last;
    this._dynFrameCnt = 0;
    this._dynRenderMs = 0;
    this._idleLastPose = "";
    this._idleSince = last;
    const loop = (now) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      if (document.hidden) { last = now; return; }
      // v375: 정지 대기 시(영상 미재생 · 카메라 고정 · 입력 없음) GPU 절전(20fps) / 움직임·재생 즉시 60~120fps 복귀!
      const isPlayingNow = !!(this.beamOn || (this.vscreen && this.vscreen.visible) || (this.sphereScreen && this.sphereScreen.visible));
      const hasInputNow = !!(
        (this.keys && this.keys.size > 0) || this.drag || this.fpsLook || this.focusAnim ||
        (this.joy && (this.joy.x !== 0 || this.joy.y !== 0))
      );
      const popActive = !!(this._pop3dState && this._pop3dState.mode && this._pop3dState.mode !== "off");
      const lp = this._idlePoseArr || (this._idlePoseArr = [NaN, 0, 0, 0, 0, 0, 0]);
      const px = Number(this.me.x) || 0, pz = Number(this.me.z) || 0, pyaw = Number(this.me.yaw) || 0, ppit = Number(this.me.pitch) || 0, pjy = Number(this.me.jy) || 0, pdt = Number(this.dimTarget) || 0, pdm = Number(this.dim) || 0;
      const poseMoved = Math.abs(px - lp[0]) > 5e-4 || Math.abs(pz - lp[1]) > 5e-4 || Math.abs(pyaw - lp[2]) > 5e-4 || Math.abs(ppit - lp[3]) > 5e-4 || Math.abs(pjy - lp[4]) > 5e-3 || Math.abs(pdt - lp[5]) > 5e-3 || Math.abs(pdm - lp[6]) > 5e-3 || Number.isNaN(lp[0]);
      if (isPlayingNow || hasInputNow || popActive || poseMoved || (this.avatars && this.avatars.size > 0)) {
        lp[0] = px; lp[1] = pz; lp[2] = pyaw; lp[3] = ppit; lp[4] = pjy; lp[5] = pdt; lp[6] = pdm;
        this._idleSince = now;
      }
      const isDeepIdle = (now - this._idleSince) > 2200;
      const effCap = isDeepIdle ? 20 : ((this.gfx && this.gfx.fpsCap) ? Number(this.gfx.fpsCap) : 0);
      if (effCap > 0) {
        const minGap = (1000 / effCap) - 1.2;
        if (now - last < minGap) return;
      }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const t0 = performance.now();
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
      // v374: 실시간 적응형 해상도 거버너 (프레임 드롭 감지 시 DPR 자동 하향 -> PC·모바일 끊김 방지!)
      const frameRenderMs = performance.now() - t0;
      this._dynFrameCnt++;
      this._dynRenderMs += frameRenderMs;
      if (!isDeepIdle && (now - this._dynEvalAt) >= 1800 && this._dynFrameCnt >= 20) {
        const avgR = this._dynRenderMs / this._dynFrameCnt;
        this._dynEvalAt = now;
        this._dynFrameCnt = 0;
        this._dynRenderMs = 0;
        const baseDpr = this._baseTargetDpr || this.renderer.getPixelRatio() || 1;
        this._baseTargetDpr = baseDpr;
        let nextMult = this._dynDprMult;
        if (avgR > (this.isMobile ? 19.5 : 22.0) && nextMult > (this.isMobile ? 0.68 : 0.78)) {
          nextMult = Math.max(this.isMobile ? 0.68 : 0.78, +(nextMult - 0.12).toFixed(2));
        } else if (avgR < 9.5 && nextMult < 1.0) {
          nextMult = Math.min(1.0, +(nextMult + 0.08).toFixed(2));
        }
        if (nextMult !== this._dynDprMult) {
          this._dynDprMult = nextMult;
          this.renderer.setPixelRatio(Math.max(0.65, +(baseDpr * nextMult).toFixed(2)));
        }
      }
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
          // 상영관 좌석 충돌 (잭 래빗 슬림스는 아래 회전 OBB 차량 충돌로 대체해 빈 바닥 가상 충돌 제거)
          const sp = ACTIVE_LAYOUT || SEAT_LAYOUTS.classic;
          const rc = (this.pal && (this.pal.jackrabbit || this.pal.parasite)) ? 0 : (sp.rows || SEAT_ROWS), cc = sp.cols || SEAT_COLS;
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
              nx = clamp(nx, -15.6, 15.6);
              for (const b of JACKRABBIT_CAR_BOOTHS) {
                const dx = nx - b.cx, dz = nz - b.cz;
                const cos = Math.cos(b.rotY), sin = Math.sin(b.rotY);
                let lx = dx * cos - dz * sin;
                let lz = dx * sin + dz * cos;
                const ox = b.halfW - Math.abs(lx);
                const oz = b.halfL - Math.abs(lz);
                if (ox > 0 && oz > 0) {
                  if (ox < oz) lx = (lx >= 0 ? 1 : -1) * b.halfW;
                  else lz = (lz >= 0 ? 1 : -1) * b.halfL;
                  nx = b.cx + lx * cos + lz * sin;
                  nz = b.cz - lx * sin + lz * cos;
                }
              }
            }
          }
          if (this.pal && this.pal.parasite) {
            const maxZ = (nx >= 9.65 && nx <= 16.95) ? 15.25 : 10.25;
            const maxX = (nz >= 3.35 && nz <= 9.85) ? 19.35 : (nz >= 10.55 ? 16.55 : 11.65);
            nx = clamp(nx, -10.95, maxX);
            nz = clamp(nz, -10.05, maxZ);
            const prBoxes = [
              [ 0.00, -4.20, 3.88, 0.84],
              [-4.65, -7.05, 1.72, 0.88],
              [-0.35, -6.70, 1.98, 1.06],
              [10.75, -3.55, 0.64, 0.64],
              [10.75, -1.35, 0.64, 0.64],
              [10.05,  2.55, 0.86, 0.86],
              [16.95,  8.45, 1.78, 0.86],
              [15.65, 13.30, 0.92, 1.38],
            ];
            for (const [bx, bz, hw, hd] of prBoxes) {
              const ox = hw - Math.abs(nx - bx);
              const oz = hd - Math.abs(nz - bz);
              if (ox > 0 && oz > 0) {
                if (ox < oz) nx = bx + (nx >= bx ? hw : -hw);
                else nz = bz + (nz >= bz ? hd : -hd);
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
            {
              const cx = 8.6;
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
    const isPrNow = !!(this.pal && this.pal.parasite) && !this._inLounge;
    const onJrStage = isJrNow && !seated && (Math.hypot(me.x, me.z + 3.8) < 5.75);
    const seatBaseY = seated ? (isAlNow ? allianzFloorY(SEATS[me.seat].x, SEATS[me.seat].z) : SEATS[me.seat].y) : 0;
    if (this._archFly) {
      const flyV = Math.max(-1, Math.min(1, ((this.keys.has(" ") || this.keys.has("e")) ? 1 : 0) - ((this.keys.has("shift") || this.keys.has("q")) ? 1 : 0) + (this._archFlyDir || 0)));
      if (flyV) this._archFlyY = clamp((this._archFlyY || 12.2) + flyV * 6.5 * dt, LOUNGE_FLOOR_Y + 1.2, LOUNGE_FLOOR_Y + 24.0);
    }
    const eye = this._archFly ? (this._archFlyY || (LOUNGE_FLOOR_Y + 2.0)) : (this._boothView ? (LOUNGE_FLOOR_Y + 5.8) : (seated ? seatBaseY + EYE_SEAT : (this._inLounge && !isAlNow ? LOUNGE_FLOOR_Y : (isAlNow ? allianzFloorY(me.x, me.z) : (isDcNow ? dreamcoreTerrainY(me.x, me.z) : (isFaNow ? frutigerTerrainY(me.x, me.z) : (isPrNow ? parasiteFloorY(me.x, me.z) : groundY(me.z, me.x) + (onJrStage ? 0.34 : 0)))))) + EYE_STAND));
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
        const ffx = this.frutigerFx;
        if (ffx) {
          const darkOn = (this.zone === "lounge") ? 0 : Math.pow(Math.max(0, 1 - this.dim), 1.25);
          for (let i = 0; i < ffx.timeUniforms.length; i++) ffx.timeUniforms[i].value = wt;
          if (ffx.bounceMats.length && this.glow && this.glow.color) {
            const gc = this.glow.color;
            for (let i = 0; i < ffx.bounceMats.length; i++) {
              const bm = ffx.bounceMats[i];
              if (bm.uniforms && bm.uniforms.uBounce) bm.uniforms.uBounce.value.lerp(gc, 0.08);
              else if (bm.uniforms && bm.uniforms.uColor) bm.uniforms.uColor.value.lerp(gc, 0.08);
              else if (bm.emissive) bm.emissive.lerp(gc, 0.06);
              else if (bm.color) bm.color.lerp(gc, 0.08);
            }
          }
          for (let i = 0; i < ffx.turbines.length; i++) {
            ffx.turbines[i].rotor.rotation.z -= dt * ffx.turbines[i].speed;
          }
          for (let i = 0; i < ffx.ripples.length; i++) {
            const rp = ffx.ripples[i];
            const tR = (wt * 0.42 + rp.phase) % 1.0;
            rp.mesh.scale.setScalar(0.55 + tR * 2.85);
            rp.mat.opacity = Math.sin(tR * Math.PI) * (1.0 - tR * 0.55) * 0.42 * darkOn;
          }
          for (let i = 0; i < ffx.mists.length; i++) {
            const ms = ffx.mists[i];
            const tM = (wt * ms.speed + ms.phase) % 1.0;
            ms.sprite.position.set(
              ms.bx + Math.sin(wt * 0.85 + ms.phase * 6.2) * 0.44,
              ms.by + tM * 2.25,
              ms.bz + Math.cos(wt * 0.68 + ms.phase * 4.5) * 0.24
            );
            const sc = ms.baseScale * (0.72 + tM * 0.86);
            ms.sprite.scale.set(sc, sc * 0.78, 1);
            ms.mat.opacity = Math.sin(tM * Math.PI) * 0.30 * darkOn;
          }
          for (let i = 0; i < ffx.bubbles.length; i++) {
            const bb = ffx.bubbles[i];
            const wv = wt * bb.speed + bb.phase;
            bb.sprite.position.set(
              bb.bx + Math.sin(wv * 0.72) * bb.ampX,
              bb.by + Math.sin(wv) * bb.ampY,
              bb.bz + Math.cos(wv * 0.58) * bb.ampX * 0.6
            );
            const br = bb.baseSize * (1.0 + Math.sin(wv * 1.65) * 0.04);
            bb.sprite.scale.set(br, br, 1);
          }
          for (let i = 0; i < ffx.orbs.length; i++) {
            const ob = ffx.orbs[i];
            ob.mesh.position.y = ob.baseY + Math.sin(wt * ob.speed + ob.phase) * ob.amp;
          }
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
      } else if (this.parasiteGroup && this.parasiteGroup.visible && this._pr) {
        const tt = this._elapsed || 0;
        const pr = this._pr;
        if (pr.bambooGrp) {
          pr.bambooGrp.rotation.z = Math.sin(tt * 0.85) * (pr.isRain ? 0.026 : 0.008);
          pr.bambooGrp.rotation.x = Math.cos(tt * 0.62) * (pr.isRain ? 0.016 : 0.004);
        }
        if (pr.isRain) {
          if (pr.rainTex) {
            pr.rainTex.offset.y = (tt * 2.85) % 1;
            pr.rainTex.offset.x = (tt * 0.24) % 1;
          }
          if (pr.glassRainTex) {
            pr.glassRainTex.offset.y = (tt * 0.42) % 1;
          }
          const cyc = tt % 9.4;
          const flash = (cyc > 7.80 && cyc < 7.92) ? 0.95 : ((cyc > 8.02 && cyc < 8.16) ? 0.52 : 0.0);
          if (pr.skyMat && pr.skyMat.uniforms && pr.skyMat.uniforms.uFlash) {
            pr.skyMat.uniforms.uFlash.value = flash;
          }
          const darkOn = (this.zone === "lounge") ? 0 : Math.pow(Math.max(0, 1 - this.dim), 1.4);
          if (pr.lawnL) pr.lawnL.intensity = (42 + flash * 195) * darkOn;
          if (pr.morseMat) {
            const bit = _PR_MORSE_PAT[Math.floor(tt * 3.1) % _PR_MORSE_PAT.length];
            const nextEm = (bit ? 2.55 : 0.45) * (0.25 + 0.75 * darkOn);
            if (pr.morseMat.emissiveIntensity !== nextEm) pr.morseMat.emissiveIntensity = nextEm;
          }
        } else if (pr.morseMat && pr.morseMat.emissiveIntensity !== 1.65) {
          pr.morseMat.emissiveIntensity = 1.65;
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
