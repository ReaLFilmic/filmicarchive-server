// theater.js — 3D 초대형 극장 (1,200석 · 초대형 스크린 · 절차적 텍스처 · 실시간 스타일 전환)
//
//   · three.js 로 극장(바닥·30단 계단식 좌석 1,200석·흡음벽·벨벳 커튼·영사실·조명)과 사람(아바타)을 그립니다.
//   · 스크린은 WebGL 이 아니라 "HTML 요소"(유튜브 iframe, <video>, 자막)를 CSS3D 로 3차원 공간에 놓습니다.
//     WebGL 캔버스를 투명하게 두고, 스크린 자리에만 "구멍"(알파 0)을 뚫어 뒤쪽의 HTML 이 보이게 합니다.
//   · 시점은 1인칭입니다. 걷기: WASD / 방향키 / 조이스틱, 점프: Space, 둘러보기: 드래그 / 더블클릭 FPS 시야, 앉기: 좌석 클릭.
//
// 좌석 배치(SEAT_ROWS × SEAT_COLS = 1200)는 서버 watch.py 의 값과 같아야 합니다.

import * as THREE from "three";
import { CSS3DRenderer, CSS3DObject } from "three/addons/renderers/CSS3DRenderer.js";

export const SEAT_ROWS = 30;
export const SEAT_COLS = 40;
export const SEAT_COUNT = SEAT_ROWS * SEAT_COLS;

export const SCREEN = { w: 30.4, h: 17.1, x: 0, y: 10.2, z: -24.2 };
const ROOM = { xMin: -19.6, xMax: 19.6, zMin: -25.0, zMax: 28.8, h: 22.0 };
const BOUNDS = { x0: -19.0, x1: 19.0, z0: -21.5, z1: 28.0 };
const TIER = 0.36;             // 한 줄마다 올라가는 단차 (30줄 총 10.44m 상승)
const ROW_PITCH = 1.25;        // 앞뒤 줄 간격
const ROW0_Z = -12.0;          // 1열 Z 위치 (스크린까지 12.2m)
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

/* ── 좌석 좌표 (1,200석: 30줄 × 40열) ──
   열 0~9 왼쪽 블록(10석) · 열 10~29 중앙 블록(20석) · 열 30~39 오른쪽 블록(10석)
   통로 중심: x = -8.5, x = +8.5, 양옆 벽 통로 x = ±18.2 */
export function seatPose(id) {
  const row = Math.floor(id / SEAT_COLS), col = id % SEAT_COLS;
  const pitch = 0.78;
  let x;
  if (col < 10) x = -(9.61 + (9 - col) * pitch);
  else if (col < 30) x = (col - 19.5) * pitch;
  else x = 9.61 + (col - 30) * pitch;
  return { x, y: row * TIER, z: ROW0_Z + row * ROW_PITCH, row, col };
}
const SEATS = Array.from({ length: SEAT_COUNT }, (_, i) => seatPose(i));

/* 바닥 높이: 30단 계단식이라 줄마다 0.36m씩 올라갑니다. 맨 뒤 입구 콘코스는 마지막 줄과 같은 높이입니다. */
export function groundY(z) {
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
function makeCanvasTex(size, drawFn, { repeat = [1, 1], color = true, aniso = 4 } = {}) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  drawFn(c.getContext("2d"), size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = aniso;
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addGrain(g, size, amount = 18, step = 2) {
  let seed = 1337;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const v = (rnd() - 0.5) * amount;
      g.fillStyle = v > 0 ? `rgba(255,255,255,${v / 255})` : `rgba(0,0,0,${-v / 255})`;
      g.fillRect(x, y, step, step);
    }
  }
}

function buildThemeTextures(pal, aniso) {
  const list = [];
  const reg = (t) => { list.push(t); return t; };

  // 1. 극장 카펫 (아르데코 마름모 직조 + 파일 질감)
  const carpetMap = reg(makeCanvasTex(256, (g, S) => {
    g.fillStyle = hexCss(pal.carpet);
    g.fillRect(0, 0, S, S);
    g.fillStyle = "rgba(0,0,0,0.12)";
    for (let i = 0; i < S; i += 4) g.fillRect(0, i, S, 1);
    g.fillStyle = "rgba(255,255,255,0.04)";
    for (let i = 0; i < S; i += 4) g.fillRect(i, 0, 1, S);
    g.strokeStyle = mixHex(pal.carpet, pal.carpetAcc, 0.72);
    g.lineWidth = 2.5;
    const step = 64;
    for (let y = -step; y <= S + step; y += step) {
      for (let x = -step; x <= S + step; x += step) {
        g.beginPath();
        g.moveTo(x, y - step / 2);
        g.lineTo(x + step / 2, y);
        g.lineTo(x, y + step / 2);
        g.lineTo(x - step / 2, y);
        g.closePath();
        g.stroke();
        g.fillStyle = mixHex(pal.carpetAcc, pal.accent, 0.22);
        g.fillRect(x - 2, y - 2, 4, 4);
      }
    }
    addGrain(g, S, 26, 2);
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
    addGrain(g, S, 48, 2);
  }, { repeat: [18, 22], color: false, aniso }));

  // 2. 흡음 벽체 (세로 리브 + 직물 그레인)
  const wallMap = reg(makeCanvasTex(256, (g, S) => {
    g.fillStyle = hexCss(pal.wall);
    g.fillRect(0, 0, S, S);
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
    addGrain(g, S, 16, 2);
  }, { repeat: [14, 4], color: true, aniso }));

  const wallBump = reg(makeCanvasTex(256, (g, S) => {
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
    addGrain(g, S, 22, 2);
  }, { repeat: [14, 4], color: false, aniso }));

  // 3. 좌석 벨벳/패브릭 텍스처 (흰 바탕 + 음영/스티치 → 인스턴스 색과 곱해짐)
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
    addGrain(g, S, 28, 2);
  }, { repeat: [1, 1], color: true, aniso }));

  const seatBump = reg(makeCanvasTex(256, (g, S) => {
    g.fillStyle = "#909090";
    g.fillRect(0, 0, S, S);
    g.strokeStyle = "#303030";
    g.lineWidth = 4;
    for (const x of [S * 0.25, S * 0.5, S * 0.75]) {
      g.beginPath(); g.moveTo(x, 10); g.lineTo(x, S - 10); g.stroke();
    }
    addGrain(g, S, 55, 2);
  }, { repeat: [1, 1], color: false, aniso }));

  // 4. 벨벳 커튼 주름 텍스처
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
    addGrain(g, S, 22, 2);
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

  // 5. 천장 흡음 코퍼(격자) 텍스처
  const ceilMap = reg(makeCanvasTex(256, (g, S) => {
    g.fillStyle = hexCss(pal.ceiling);
    g.fillRect(0, 0, S, S);
    g.strokeStyle = mixHex(pal.ceiling, 0xffffff, 0.08);
    g.lineWidth = 4;
    g.strokeRect(4, 4, S - 8, S - 8);
    g.strokeStyle = "rgba(0,0,0,0.45)";
    g.lineWidth = 6;
    g.strokeRect(14, 14, S - 28, S - 28);
    addGrain(g, S, 12, 4);
  }, { repeat: [12, 16], color: true, aniso }));

  // 6. 무대 원목 플로어 텍스처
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
    addGrain(g, S, 18, 2);
  }, { repeat: [10, 2], color: true, aniso }));

  return {
    carpetMap, carpetBump, wallMap, wallBump, seatMap, seatBump,
    curtainMap, curtainBump, ceilMap, stageMap,
    dispose() { list.forEach((t) => t.dispose()); },
  };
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
    this.target.x = s.x; this.target.z = s.z + 0.04;
    this.yaw = 0;
    if (instant) { this.pos.set(s.x, s.y, s.z + 0.04); this.sitBlend = 1; }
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
    const tx = seated && s ? s.x : this.target.x, tz = seated && s ? s.z + 0.04 : this.target.z;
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
    if (seated) {
      this.body.rotation.y = lerpAngle(this.body.rotation.y, 0, k);
      this.head.rotation.y = lerpAngle(this.head.rotation.y, clamp(this.target.ry, -1.2, 1.2), k);
    } else {
      this.yaw = lerpAngle(this.yaw, this.target.ry, k);
      this.body.rotation.y = this.yaw;
      this.head.rotation.y = lerpAngle(this.head.rotation.y, 0, k);
    }
    this.head.rotation.x += (clamp(this.target.hp, -0.9, 0.9) - this.head.rotation.x) * k;
    this.apply(dt, walking);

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

/* ──────────────────────────── 1,200석 초대형 극장 ──────────────────────────── */
export class Theater {
  constructor(o) {
    this.o = o;
    this.themeKey = THEMES[o.theme] ? o.theme : "classic";
    this.pal = THEMES[this.themeKey];
    this.avatars = new Map();
    this.occupied = new Map();
    this.hoverSeat = -1;
    this.mySeat = -1;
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
    this.camera = new THREE.PerspectiveCamera(68, 1, 0.08, 180);
    this.camera.rotation.order = "YXZ";
    this.baseFov = 68;

    // 시작 위치: 1,200석 객석과 초대형 스크린이 한눈에 내려다보이는 뒤쪽 중앙 콘코스
    this.me = { x: 0, z: 26.6, yaw: 0, pitch: -0.08, seat: -1, jy: 0, vy: 0 };
    this.baseCamY = groundY(26.6) + EYE_STAND;
    this.cam = new THREE.Vector3(0, this.baseCamY, 26.6);

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    this.tex = buildThemeTextures(this.pal, this.maxAniso);
    this._build();
    this._bindInput();
    this.setQuality(mobile ? "low" : "high");
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
  }

  on(n, f) { (this.handlers[n] = this.handlers[n] || []).push(f); return this; }
  emit(n, d) { (this.handlers[n] || []).forEach((f) => f(d)); }
  showTags(on) { this.tagsOn = !!on; }

  /* ── 장면 만들기 ── */
  _build() {
    const { scene, pal, tex } = this;

    this.ambient = new THREE.AmbientLight(0xffffff, 0.58);
    this.hemi = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, 0.62);
    this.dirLight = new THREE.DirectionalLight(0xfff4e4, 0.42);
    this.dirLight.position.set(8, 21, 14);
    scene.add(this.ambient, this.hemi, this.dirLight);
    this.glowMats = [];

    // 초대형 스크린에서 반사되는 빛
    this.glow = new THREE.PointLight(0xd2e0ff, 120, 85, 1.35);
    this.glow.position.set(0, SCREEN.y - 0.5, SCREEN.z + 5.5);
    scene.add(this.glow);

    // 양옆 벽등 (넓은 홀 길이에 맞춰 4쌍 배치)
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

    // 텍스처 재질들 (실시간 스타일 변경을 위해 참조 보관)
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

    // 바닥(앞쪽 평지) + 30단 계단식 객석 + 뒤쪽 입구 콘코스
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

    // 2개 중앙 통로(x = ±8.5) 양옆 발밑 유도등
    const guideGeo = new THREE.BoxGeometry(0.14, 0.025, 0.14);
    const guideCount = SEAT_ROWS * 4;
    const guides = new THREE.InstancedMesh(guideGeo, this.stepStripMat, guideCount);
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

    // 벽 · 천장
    const slab = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); scene.add(b); return b; };
    slab(0.5, ROOM.h, depth, ROOM.xMin - 0.25, ROOM.h / 2, midZ, this.matWall);
    slab(0.5, ROOM.h, depth, ROOM.xMax + 0.25, ROOM.h / 2, midZ, this.matWall);
    slab(floorW + 1.0, ROOM.h, 0.5, 0, ROOM.h / 2, ROOM.zMin - 0.25, this.matWall);
    slab(floorW + 1.0, ROOM.h, 0.5, 0, ROOM.h / 2, ROOM.zMax + 0.25, this.matWall);
    slab(floorW + 1.0, 0.5, depth + 1.0, 0, ROOM.h + 0.25, midZ, this.matCeil);

    // 옆벽 대형 흡음 패널
    const panelCount = 34;
    const panelGeo = new THREE.BoxGeometry(0.24, 13.5, 0.95);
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
        m4.makeTranslation(sx * (ROOM.xMax - 0.12), baseY + 7.2, z);
        this.wallPanels.setMatrixAt(pi++, m4);
      }
    }
    scene.add(this.wallPanels);
    this._paintWallPanels();

    // 벽 조명 장식(빛나는 수직 스콘스 바 + 금속 브래킷)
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

    // 초대형 스크린: 구멍 + 딥 블랙 베젤 + 메탈릭 프로시니엄 트림 + 커튼
    const hole = new THREE.Mesh(
      new THREE.PlaneGeometry(SCREEN.w, SCREEN.h),
      new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0, blending: THREE.NoBlending, side: THREE.DoubleSide }),
    );
    hole.position.set(SCREEN.x, SCREEN.y, SCREEN.z + 0.03);
    scene.add(hole);
    this.hole = hole;

    const vscreen = new THREE.Mesh(
      new THREE.PlaneGeometry(SCREEN.w, SCREEN.h),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    );
    vscreen.position.set(SCREEN.x, SCREEN.y, SCREEN.z + 0.045);
    vscreen.visible = false;
    scene.add(vscreen);
    this.vscreen = vscreen;
    this.vtex = null;
    this.vel = null;

    const frameMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const fT = 0.65;
    const frame = (w, h, x, y) => {
      const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.42), frameMat);
      f.position.set(SCREEN.x + x, SCREEN.y + y, SCREEN.z - 0.04);
      scene.add(f);
    };
    frame(SCREEN.w + fT * 2, fT, 0, SCREEN.h / 2 + fT / 2);
    frame(SCREEN.w + fT * 2, fT, 0, -SCREEN.h / 2 - fT / 2);
    frame(fT, SCREEN.h, -SCREEN.w / 2 - fT / 2, 0);
    frame(fT, SCREEN.h, SCREEN.w / 2 + fT / 2, 0);

    // 스크린 외곽 슬림 메탈 트림
    const trimT = 0.1;
    const trim = (w, h, x, y) => {
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.46), this.matAccentMetal);
      t.position.set(SCREEN.x + x, SCREEN.y + y, SCREEN.z - 0.02);
      scene.add(t);
    };
    trim(SCREEN.w + fT * 2 + trimT * 2, trimT, 0, SCREEN.h / 2 + fT + trimT / 2);
    trim(SCREEN.w + fT * 2 + trimT * 2, trimT, 0, -SCREEN.h / 2 - fT - trimT / 2);
    trim(trimT, SCREEN.h + fT * 2, -SCREEN.w / 2 - fT - trimT / 2, 0);
    trim(trimT, SCREEN.h + fT * 2, SCREEN.w / 2 + fT + trimT / 2, 0);

    // 스크린 뒤 검은 벽
    const back = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w + 3.0, SCREEN.h + 3.0), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    back.position.set(0, SCREEN.y, SCREEN.z - 0.3);
    scene.add(back);

    // 무대 앞단 (원목 플로어) + 메탈 엣지
    slab(floorW, 0.36, 4.6, 0, 0.18, ROOM.zMin + 2.3, this.matStage);
    slab(floorW, 0.05, 0.08, 0, 0.37, ROOM.zMin + 4.6, this.matAccentMetal);

    // 양옆 대형 벨벳 커튼 주름 (스크린 양끝에서 벽까지)
    const curtPerSide = 8;
    const curtGeo = new THREE.CylinderGeometry(0.42, 0.42, ROOM.h - 1.2, 12, 1, false, 0, Math.PI);
    this.curtMesh = new THREE.InstancedMesh(curtGeo, this.matCurtain, 2 * curtPerSide);
    const dummy = new THREE.Object3D();
    let ci = 0;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < curtPerSide; i++) {
        const cx = sx * (SCREEN.w / 2 + 0.95 + i * 0.52);
        dummy.position.set(cx, (ROOM.h - 1.2) / 2, ROOM.zMin + 0.55);
        dummy.rotation.set(0, Math.PI, 0);
        dummy.updateMatrix();
        this.curtMesh.setMatrixAt(ci++, dummy.matrix);
      }
    }
    scene.add(this.curtMesh);
    // 스크린 상단 커튼 가로대(밸런스)
    slab(floorW - 0.4, 2.5, 0.85, 0, ROOM.h - 1.25, ROOM.zMin + 0.65, this.matCurtain);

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

    // 뒷벽 출입문(양쪽 2개) + 상단 영사실 창문
    const backY = groundY(ROOM.zMax - 1);
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x121215, roughness: 0.7, metalness: 0.15 });
    for (const dx of [-8.5, 8.5]) {
      slab(2.4, 3.2, 0.12, dx, backY + 1.6, ROOM.zMax - 0.06, doorMat);
      const exit = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.34), new THREE.MeshBasicMaterial({ color: 0x3ddc84 }));
      exit.position.set(dx, backY + 3.65, ROOM.zMax - 0.08);
      exit.rotation.y = Math.PI;
      scene.add(exit);
    }
    // 영사실 부스 & 유리창
    slab(6.4, 2.4, 0.2, 0, ROOM.h - 4.2, ROOM.zMax - 0.1, new THREE.MeshBasicMaterial({ color: 0x09090b }));
    const boothGlassMat = new THREE.MeshBasicMaterial({ color: 0xaac8ff, transparent: true, opacity: 0.22 });
    const boothGlass = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.5), boothGlassMat);
    boothGlass.position.set(0, ROOM.h - 4.2, ROOM.zMax - 0.22);
    boothGlass.rotation.y = Math.PI;
    scene.add(boothGlass);

    this._buildSeats();

    // 영사기 빛줄기 (영사실 유리창 → 30.4m 초대형 스크린)
    const beamLen = ROOM.zMax - SCREEN.z - 0.6;
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(7.2, beamLen, 28, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xc2d6ff, transparent: true, opacity: 0.038,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    beam.rotation.x = -Math.PI / 2;
    beam.scale.set(2.05, 1, 1.15);
    beam.position.set(0, (ROOM.h - 4.2 + SCREEN.y) / 2, (ROOM.zMax + SCREEN.z) / 2);
    beam.visible = false;
    scene.add(beam);
    this.beam = beam;

    // CSS3D 스크린 (1280×720 → 30.4m × 17.1m)
    const css = new CSS3DObject(this.o.screenEl);
    css.position.set(SCREEN.x, SCREEN.y, SCREEN.z);
    css.scale.setScalar(SCREEN.w / 1280);
    this.cssScene.add(css);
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
    this.seatCushion = new THREE.InstancedMesh(cushionGeo, this.seatFabricMat, SEAT_COUNT);
    this.seatBack = new THREE.InstancedMesh(backGeo, this.seatFabricMat, SEAT_COUNT);
    const baseMesh = new THREE.InstancedMesh(
      baseGeo,
      new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.6, metalness: 0.35 }),
      SEAT_COUNT,
    );
    this.seatArms = new THREE.InstancedMesh(armGeo, this.matAccentMetal, SEAT_COUNT * 2);

    const m = new THREE.Matrix4();
    for (let i = 0; i < SEAT_COUNT; i++) {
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
    for (let i = 0; i < SEAT_COUNT; i++) {
      const taken = this.occupied.has(i);
      if (i === this.hoverSeat && !taken) c.setHex(this.pal.hover);
      else if (i === this.mySeat) c.setHex(this.pal.seat).multiplyScalar(1.08);
      else c.setHex(this.pal.seat).multiplyScalar(taken ? 0.45 : 1);
      this.seatCushion.setColorAt(i, c);
      this.seatBack.setColorAt(i, c);
    }
    this.seatCushion.instanceColor.needsUpdate = true;
    this.seatBack.instanceColor.needsUpdate = true;
  }

  /** 방을 만든 뒤에도 실시간으로 극장 스타일(테마)과 텍스처를 바꿉니다. */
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
    const ar = v.videoWidth / v.videoHeight, sa = SCREEN.w / SCREEN.h;
    m.scale.set(ar > sa ? 1 : ar / sa, ar > sa ? sa / ar : 1, 1);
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

  /* ── 나 자신 ── */
  setMe(x, z, yaw = 0) {
    this.me.x = clamp(x, BOUNDS.x0, BOUNDS.x1);
    this.me.z = clamp(z, BOUNDS.z0, BOUNDS.z1);
    this.me.yaw = yaw;
    this.me.pitch = this.me.z > 14 ? -0.09 : 0.02;
    this.me.jy = 0; this.me.vy = 0;
    this.baseCamY = groundY(this.me.z) + EYE_STAND;
    this.cam.set(this.me.x, this.baseCamY, this.me.z);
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
    this.me.x = s.x; this.me.z = s.z + 0.02;
    this.me.yaw = clamp(this.me.yaw, -1.2, 1.2);
    this._paintSeats();
    this.focusScreen(true);
  }

  standLocal() {
    if (this.me.seat < 0) return null;
    const s = SEATS[this.me.seat];
    const nx = s.x, nz = clamp(s.z - 0.62, BOUNDS.z0, BOUNDS.z1);
    this._startDisp(nx, nz);
    this.me.seat = -1; this.mySeat = -1;
    this.me.x = nx; this.me.z = nz;
    this._paintSeats();
    return { x: nx, z: nz };
  }

  _startDisp(nx, nz) {
    this.disp.set(this.cam.x - nx, 0, this.cam.z - nz);
  }

  /** 시점을 초대형 스크린 한가운데로 돌리고 화면에 꽉 차게 맞춥니다. */
  focusScreen(soft) {
    const eye = this.me.seat >= 0 ? SEATS[this.me.seat].y + EYE_SEAT : groundY(this.me.z) + EYE_STAND;
    const dx = SCREEN.x - this.me.x, dz = SCREEN.z - this.me.z, dy = SCREEN.y - eye;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    const dist = Math.max(4, Math.hypot(dx, dz));
    const hfov = 2 * Math.atan((SCREEN.w / 2) / dist) / 0.88;
    const vfov = 2 * Math.atan(Math.tan(hfov / 2) / this.camera.aspect) * 180 / Math.PI;
    const fov = clamp(vfov, 26, 86);
    this.focusAnim = { yaw, pitch: clamp(pitch, -0.45, 0.75), fov, t: 0, dur: soft ? 0.9 : 0.6, y0: this.me.yaw, p0: this.me.pitch, f0: this.camera.fov };
  }

  setPlaying(on) { this.beamOn = !!on; if (this.beam) this.beam.visible = this.beamOn; }

  setLightsOff(off) { this.dimTarget = off ? 1 : 0; }

  _applyDim(dt) {
    if (Math.abs(this.dim - this.dimTarget) < 0.002) { if (this.dim === this.dimTarget) return; this.dim = this.dimTarget; }
    else this.dim += (this.dimTarget - this.dim) * (1 - Math.exp(-2.2 * dt));
    const d = this.dim, on = 1 - d;
    this.ambient.intensity = 0.58 * on + 0.06 * d;
    this.hemi.intensity = 0.62 * on + 0.05 * d;
    this.dirLight.intensity = 0.42 * on + 0.03 * d;
    this.sconceLights.forEach((l) => { l.intensity = 42 * on; });
    this.glow.intensity = 120 * on + 85 * d;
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

    // 마우스 끌기 = 둘러보기. 더블 클릭 = FPS 마우스 시선 조작(Pointer Lock) 켜기/끄기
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

    // 조이스틱(터치)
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
    this.me.yaw += dyaw;
    this.me.pitch += dpitch;
    if (seated) {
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
    const hits = this.raycaster.intersectObjects([this.seatCushion, this.seatBack], false);
    for (const h of hits) if (h.instanceId !== undefined) return h.instanceId;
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
    for (let i = 0; i < SEAT_COUNT; i++) {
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

    // 걷기 (1,200석 대형 홀에 맞춘 쾌적한 이동 속도)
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
        // 좌석 충돌 판정 (인근 2~3줄만 검사해 1,200석에서도 고속 유지 + 줄 사이 보행 가능)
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
        me.x = nx; me.z = nz;
        moving = true;
      }
    }

    // 점프 물리 (서 있을 때만)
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
