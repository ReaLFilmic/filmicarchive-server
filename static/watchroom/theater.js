// theater.js — 3D 극장
//
//   · three.js 로 극장(바닥·계단식 좌석·벽·커튼·조명)과 사람(아바타)을 그립니다.
//   · 스크린은 WebGL 이 아니라 "HTML 요소"(유튜브 iframe, <video>, 자막)를 CSS3D 로 3차원 공간에 놓습니다.
//     WebGL 캔버스를 투명하게 두고, 스크린 자리에만 "구멍"(알파 0)을 뚫어 뒤쪽의 HTML 이 보이게 합니다.
//     그래서 앞사람 머리가 스크린을 가리는 것까지 자연스럽게 됩니다.
//   · 시점은 1인칭입니다. 걷기: WASD / 방향키 / 조이스틱, 둘러보기: 마우스 끌기 / 터치 끌기, 앉기: 좌석 클릭.
//
// 좌석 배치(SEAT_ROWS × SEAT_COLS)는 서버 watch.py 의 값과 같아야 합니다.

import * as THREE from "three";
import { CSS3DRenderer, CSS3DObject } from "three/addons/renderers/CSS3DRenderer.js";

export const SEAT_ROWS = 6;
export const SEAT_COLS = 12;
export const SEAT_COUNT = SEAT_ROWS * SEAT_COLS;

export const SCREEN = { w: 10.4, h: 5.85, x: 0, y: 4.45, z: -11.7 };
const ROOM = { xMin: -9.2, xMax: 9.2, zMin: -12.2, zMax: 9.6, h: 11 };
const BOUNDS = { x0: -8.7, x1: 8.7, z0: -9.4, z1: 9.0 };
const TIER = 0.3;            // 한 줄마다 올라가는 높이
const ROW_PITCH = 1.4;
const ROW0_Z = -3.5;
const EYE_STAND = 1.62;
const EYE_SEAT = 1.2;

export const THEMES = {
  classic:  { name: "클래식",   wall: 0x3a1218, carpet: 0x4a1620, seat: 0x9b2335, hover: 0xe0566b, accent: 0xe3b168, ceiling: 0x1a0a0d, curtain: 0x7a1a2a },
  noir:     { name: "누아르",   wall: 0x17171b, carpet: 0x1d1d23, seat: 0x3a3a44, hover: 0x7a7a8c, accent: 0xe3b168, ceiling: 0x0b0b0e, curtain: 0x25252d },
  midnight: { name: "미드나잇", wall: 0x111a33, carpet: 0x131f3d, seat: 0x2c4f94, hover: 0x6a97ea, accent: 0x8fbfff, ceiling: 0x080d1c, curtain: 0x1b2d5c },
};

export const AVATAR_COLORS = ["#e5484d", "#f76b15", "#ffb224", "#30a46c", "#12a594", "#0091ff", "#6e56cf", "#d6409f", "#8d8d8d", "#e3b168"];
const SKINS = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#ffdbac"];
const HAIRS = ["#1b1b1b", "#3b2a1d", "#6b4a2b", "#b8893f", "#2a2f4a", "#7a3b2e"];

/* ── 좌석 좌표 ──  id = 줄 * 12 + 칸.  칸 0~5 는 왼쪽 블록, 6~11 은 오른쪽 블록 */
export function seatPose(id) {
  const row = Math.floor(id / SEAT_COLS), col = id % SEAT_COLS;
  const x = col < 6 ? -(1.35 + (5 - col) * 0.9) : 1.35 + (col - 6) * 0.9;
  return { x, y: row * TIER, z: ROW0_Z + row * ROW_PITCH, row, col };
}
const SEATS = Array.from({ length: SEAT_COUNT }, (_, i) => seatPose(i));

/* 바닥 높이: 계단식이라 줄마다 한 단씩 올라갑니다. 맨 뒤 입구 쪽은 마지막 줄과 같은 높이입니다. */
export function groundY(z) {
  const rel = (z - (ROW0_Z - ROW_PITCH / 2)) / ROW_PITCH;
  if (rel < 0) return 0;
  return Math.min(SEAT_ROWS - 1, Math.floor(rel)) * TIER;
}

const store0 = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * t; };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/* ──────────────────────────── 글자 스프라이트 ──────────────────────────── */
function textSprite(text, { font = "600 30px sans-serif", color = "#fff", bg = "rgba(0,0,0,.55)", pad = 14, maxW = 420, lines = 1, scale = 0.0052 } = {}) {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  g.font = font;
  // 줄바꿈: 글자 단위로 폭에 맞춰 나눕니다 (한글은 띄어쓰기가 없어도 끊을 수 있어야 합니다)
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
  sp.scale.set(0.6, 0.6, 1);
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
    this.body = new THREE.Group();                // 몸통 방향(걸을 때 몸이 돌아감)
    this.root.add(this.body);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 4, 10), lambert(shirt));
    torso.position.y = 1.18;
    this.body.add(torso);

    this.head = new THREE.Group();                // 고개(위아래·좌우)
    this.head.position.y = 1.62;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), lambert(skin));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), lambert(hair));
    cap.rotation.x = -0.25; cap.position.set(0, 0.015, 0.012);
    this.head.add(skull, cap);
    this.body.add(this.head);

    this.arms = [-1, 1].map((s) => {
      const a = new THREE.Group();
      a.position.set(0.27 * s, 1.38, 0);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.4, 3, 8), lambert(shirt));
      m.position.y = -0.22;
      a.add(m);
      this.body.add(a);
      return a;
    });

    const pants = lambert(0x23262f);
    this.legs = [-1, 1].map((s) => {
      const thigh = new THREE.Group();
      thigh.position.set(0.1 * s, 0.9, 0);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 0.16), pants);
      t.position.y = -0.225;
      thigh.add(t);
      const shin = new THREE.Group();
      shin.position.y = -0.45;
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.45, 0.14), pants);
      sh.position.y = -0.225;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.24), lambert(0x15161b));
      foot.position.set(0, -0.44, -0.04);
      shin.add(sh, foot);
      thigh.add(shin);
      this.body.add(thigh);
      return { thigh, shin };
    });

    this.tag = textSprite(this.name, { font: "600 30px sans-serif", maxW: 360 });
    this.tag.position.y = 2.05;
    this.root.add(this.tag);
    this.bubble = null; this.bubbleT = 0;
    this.floaters = [];

    this.pos = new THREE.Vector3(info.x ?? 0, groundY(info.z ?? 0), info.z ?? 0);
    this.target = { x: info.x ?? 0, z: info.z ?? 0, ry: info.ry ?? 0, hp: info.hp ?? 0 };
    this.yaw = info.ry ?? 0;
    this.seat = -1;
    this.moving = false;
    this.movingUntil = 0;
    this.phase = Math.random() * 6;
    this.sitBlend = 0;
    this.jy = 0;
    this.vy = 0;
    if (info.seat >= 0) this.sit(info.seat, true);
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
    this.target.x = s.x; this.target.z = s.z + 0.06;
    this.yaw = 0;
    if (instant) { this.pos.set(s.x, s.y, s.z + 0.06); this.sitBlend = 1; }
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
    this.bubble = textSprite(text, { font: "500 28px sans-serif", maxW: 380, lines: 3, bg: "rgba(255,255,255,.92)", color: "#16130d", scale: 0.0046 });
    this.bubble.position.y = 2.35 + this.bubble.scale.y / 2;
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
    const tx = seated ? s.x : this.target.x, tz = seated ? s.z + 0.06 : this.target.z;
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const dist = Math.hypot(dx, dz);
    this.pos.x += dx * k; this.pos.z += dz * k;
    const walking = !seated && (dist > 0.05 || performance.now() < this.movingUntil);
    const targetY = seated ? s.y : groundY(this.pos.z);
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
      // 걷는 동안 몸은 가는 방향을 따라 돌고, 멈추면 보는 방향
      this.yaw = lerpAngle(this.yaw, this.target.ry, k);
      this.body.rotation.y = this.yaw;
      this.head.rotation.y = lerpAngle(this.head.rotation.y, 0, k);
    }
    this.head.rotation.x += (clamp(this.target.hp, -0.9, 0.9) - this.head.rotation.x) * k;
    this.apply(dt, walking);

    // 이름표·말풍선: 가까울수록 또렷하게
    if (camPos) {
      const d = Math.hypot(camPos.x - this.pos.x, camPos.z - this.pos.z);
      this.tag.material.opacity = clamp(1.3 - d / 12, 0, 1);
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

/* ──────────────────────────── 극장 ──────────────────────────── */
export class Theater {
  /**
   * @param {object} o
   *   canvas      WebGL 캔버스
   *   cssHost     CSS3D 가 그릴 div (캔버스 바로 뒤)
   *   screenEl    1280×720 스크린 HTML 요소
   *   theme       'classic' | 'noir' | 'midnight'
   *   joystick    (선택) 터치용 조이스틱 요소
   */
  constructor(o) {
    this.o = o;
    this.themeKey = THEMES[o.theme] ? o.theme : "classic";
    this.pal = THEMES[this.themeKey];
    this.avatars = new Map();
    this.occupied = new Map();            // seat → uid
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
    this.dim = 0;              // 0 = 불 켜짐, 1 = 불 꺼짐 (부드럽게 바뀝니다)
    this.dimTarget = 0;
    this.quality = "high";
    this.tagsOn = store0("wr_tags") !== "0";

    const mobile = matchMedia("(pointer: coarse)").matches;
    const r = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: !mobile, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.15;
    this.renderer = r;

    this.cssRenderer = new CSS3DRenderer({ element: o.cssHost });
    this.scene = new THREE.Scene();
    this.cssScene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 80);
    this.camera.rotation.order = "YXZ";
    this.baseFov = 72;

    // 내 상태
    this.me = { x: 0, z: 7.6, yaw: 0, pitch: 0.0, seat: -1, jy: 0, vy: 0 };
    this.baseCamY = groundY(7.6) + EYE_STAND;
    this.cam = new THREE.Vector3(0, this.baseCamY, 7.6);

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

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
    const { scene, pal } = this;
    const L = lambert;

    this.ambient = new THREE.AmbientLight(0xffffff, 0.55);
    this.hemi = new THREE.HemisphereLight(0xb9c4ff, 0x3a1b1b, 0.55);
    scene.add(this.ambient, this.hemi);
    this.glowMats = [];          // 스스로 빛나는 것들(계단 불빛·벽등·천장 점) — 불을 끄면 어둡게

    // 스크린이 방을 비추는 빛
    this.glow = new THREE.PointLight(0xcfdcff, 40, 30, 1.6);
    this.glow.position.set(0, SCREEN.y - 0.5, SCREEN.z + 2.4);
    scene.add(this.glow);
    // 벽등
    this.sconceLights = [];
    for (const sx of [-1, 1]) for (const z of [-4, 3.5]) {
      const pl = new THREE.PointLight(0xffc27a, 18, 16, 1.6);
      pl.position.set(sx * 8.4, 4.2, z);
      scene.add(pl);
      this.sconceLights.push(pl);
    }

    // 바닥(앞쪽 평지) + 계단식 단 + 뒤쪽 입구 단
    const carpet = new THREE.MeshLambertMaterial({ color: pal.carpet });
    const floorW = ROOM.xMax - ROOM.xMin;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(floorW, 0.2, ROOM.zMax - ROOM.zMin), carpet);
    floor.position.set(0, -0.1, (ROOM.zMax + ROOM.zMin) / 2);
    scene.add(floor);
    for (let r = 1; r < SEAT_ROWS; r++) {
      const z0 = ROW0_Z - ROW_PITCH / 2 + r * ROW_PITCH;
      const zEnd = r === SEAT_ROWS - 1 ? ROOM.zMax : z0 + ROW_PITCH;
      const step = new THREE.Mesh(new THREE.BoxGeometry(floorW, r * TIER, zEnd - z0), carpet);
      step.position.set(0, (r * TIER) / 2, (z0 + zEnd) / 2);
      scene.add(step);
      // 계단 앞면 조명(발밑 불빛)
      const stripMat = new THREE.MeshBasicMaterial({ color: pal.accent });
      this.glowMats.push({ m: stripMat, base: new THREE.Color(pal.accent), low: 0.35 });   // 발밑 불빛은 어둡게라도 남깁니다
      const strip = new THREE.Mesh(new THREE.BoxGeometry(floorW - 0.4, 0.035, 0.03), stripMat);
      strip.position.set(0, r * TIER - 0.05, z0 + 0.016);
      scene.add(strip);
    }
    // 통로 카펫 띠
    for (const x of [0]) {
      const aisle = new THREE.Mesh(new THREE.PlaneGeometry(1.5, ROOM.zMax - ROW0_Z + 0.2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.0 }));
      aisle.visible = false;
      scene.add(aisle);
    }

    // 벽 · 천장
    const wallMat = new THREE.MeshLambertMaterial({ color: pal.wall });
    const ceilMat = new THREE.MeshLambertMaterial({ color: pal.ceiling });
    const slab = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); scene.add(b); return b; };
    const depth = ROOM.zMax - ROOM.zMin, midZ = (ROOM.zMax + ROOM.zMin) / 2;
    slab(0.4, ROOM.h, depth, ROOM.xMin - 0.2, ROOM.h / 2, midZ, wallMat);
    slab(0.4, ROOM.h, depth, ROOM.xMax + 0.2, ROOM.h / 2, midZ, wallMat);
    slab(floorW + 0.8, ROOM.h, 0.4, 0, ROOM.h / 2, ROOM.zMin - 0.2, wallMat);          // 앞벽
    slab(floorW + 0.8, ROOM.h, 0.4, 0, ROOM.h / 2, ROOM.zMax + 0.2, wallMat);          // 뒷벽
    slab(floorW + 0.8, 0.4, depth + 0.8, 0, ROOM.h + 0.2, midZ, ceilMat);

    // 옆벽 흡음 패널(줄무늬)
    const panelGeo = new THREE.BoxGeometry(0.18, 5.4, 0.55);
    const panels = new THREE.InstancedMesh(panelGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), 2 * 18);
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    let pi = 0;
    for (const sx of [-1, 1]) for (let i = 0; i < 18; i++) {
      m4.makeTranslation(sx * (ROOM.xMax - 0.08), 3.9, ROOM.zMin + 0.8 + i * 1.05);
      panels.setMatrixAt(pi, m4);
      col.setHex(pal.wall).multiplyScalar(i % 2 ? 1.5 : 0.8);
      panels.setColorAt(pi, col);
      pi++;
    }
    scene.add(panels);

    // 벽 조명 장식(빛나는 막대)
    const sconceGeo = new THREE.BoxGeometry(0.08, 0.9, 0.14);
    const sconceMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
    this.glowMats.push({ m: sconceMat, base: new THREE.Color(0xffd9a0), low: 0.08 });
    for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(sconceGeo, sconceMat);
      s.position.set(sx * (ROOM.xMax - 0.25), 2.6, ROOM.zMin + 2.2 + i * 3.1);
      scene.add(s);
    }

    // 스크린: 구멍 + 틀 + 커튼
    const hole = new THREE.Mesh(
      new THREE.PlaneGeometry(SCREEN.w, SCREEN.h),
      new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0, blending: THREE.NoBlending, side: THREE.DoubleSide }),
    );
    hole.position.set(SCREEN.x, SCREEN.y, SCREEN.z + 0.02);
    scene.add(hole);
    this.hole = hole;

    // 영상(<video>)은 CSS3D 가 아니라 WebGL 텍스처로 직접 그립니다.
    // 폰 브라우저는 3D 로 줄여 놓은 <video> 를 까맣게 그리는 일이 있어서(자막·소리는 정상), 구멍 앞에 영상 평면을 덧댑니다.
    // 유튜브 iframe 은 텍스처로 못 쓰므로 계속 CSS3D 를 씁니다.
    const vscreen = new THREE.Mesh(
      new THREE.PlaneGeometry(SCREEN.w, SCREEN.h),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    );
    vscreen.position.set(SCREEN.x, SCREEN.y, SCREEN.z + 0.03);
    vscreen.visible = false;
    scene.add(vscreen);
    this.vscreen = vscreen;
    this.vtex = null;
    this.vel = null;

    const frameMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const fT = 0.35;
    const frame = (w, h, x, y) => { const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.25), frameMat); f.position.set(SCREEN.x + x, SCREEN.y + y, SCREEN.z - 0.02); scene.add(f); };
    frame(SCREEN.w + fT * 2, fT, 0, SCREEN.h / 2 + fT / 2);
    frame(SCREEN.w + fT * 2, fT, 0, -SCREEN.h / 2 - fT / 2);
    frame(fT, SCREEN.h, -SCREEN.w / 2 - fT / 2, 0);
    frame(fT, SCREEN.h, SCREEN.w / 2 + fT / 2, 0);
    // 스크린 뒤 검은 벽(구멍 가장자리가 비치지 않게)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w + 1.4, SCREEN.h + 1.4), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    back.position.set(0, SCREEN.y, SCREEN.z - 0.2);
    scene.add(back);

    // 무대 앞단 + 커튼
    slab(floorW, 0.12, 2.4, 0, 0.06, ROOM.zMin + 1.2, new THREE.MeshLambertMaterial({ color: 0x1a1412 }));
    const curtGeo = new THREE.CylinderGeometry(0.28, 0.28, ROOM.h - 0.6, 10, 1, false, 0, Math.PI);
    const curt = new THREE.InstancedMesh(curtGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), 2 * 9);
    let ci = 0;
    const dummy = new THREE.Object3D();
    for (const sx of [-1, 1]) for (let i = 0; i < 9; i++) {
      dummy.position.set(sx * (SCREEN.w / 2 + 1.0 + i * 0.5), (ROOM.h - 0.6) / 2, ROOM.zMin + 0.25);
      dummy.rotation.set(0, Math.PI, 0);
      dummy.updateMatrix();
      curt.setMatrixAt(ci, dummy.matrix);
      col.setHex(pal.curtain).multiplyScalar(0.7 + (i % 2) * 0.45);
      curt.setColorAt(ci, col);
      ci++;
    }
    scene.add(curt);
    // 스크린 위 장식(커튼 가로대)
    slab(floorW - 0.4, 1.9, 0.5, 0, ROOM.h - 0.95, ROOM.zMin + 0.35, new THREE.MeshLambertMaterial({ color: pal.curtain }));

    // 천장 조명(빛나는 점)
    const dots = [];
    for (let x = -7; x <= 7; x += 2.8) for (let z = -8; z <= 8; z += 3.2) dots.push(x, ROOM.h - 0.05, z);
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.Float32BufferAttribute(dots, 3));
    const dotMat = new THREE.PointsMaterial({ color: 0xffe2b0, size: 0.16, sizeAttenuation: true });
    this.glowMats.push({ m: dotMat, base: new THREE.Color(0xffe2b0), low: 0.04 });
    scene.add(new THREE.Points(dg, dotMat));

    // 출입문(뒷벽)
    slab(2.0, 3.0, 0.08, 0, groundY(9) + 1.5, ROOM.zMax - 0.04, new THREE.MeshLambertMaterial({ color: 0x120d0a }));
    const exit = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.3), new THREE.MeshBasicMaterial({ color: 0x3ddc84 }));
    exit.position.set(0, groundY(9) + 3.4, ROOM.zMax - 0.06);
    exit.rotation.y = Math.PI;
    scene.add(exit);

    this._buildSeats();

    // 영사기 빛줄기(재생 중일 때만)
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(2.6, 20.5, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xbcd0ff, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    beam.rotation.x = -Math.PI / 2;               // 꼭짓점이 뒤(+z), 넓은 쪽이 스크린
    beam.scale.set(1.9, 1, 1.1);
    beam.position.set(0, 7.6, (ROOM.zMax + SCREEN.z) / 2 + 0.2);
    beam.visible = false;
    scene.add(beam);
    this.beam = beam;

    // CSS3D 스크린 (구멍 뒤에서 HTML 이 비칩니다)
    const css = new CSS3DObject(this.o.screenEl);
    css.position.set(SCREEN.x, SCREEN.y, SCREEN.z);
    css.scale.setScalar(SCREEN.w / 1280);
    this.cssScene.add(css);
  }

  _buildSeats() {
    const { scene, pal } = this;
    const base = new THREE.BoxGeometry(0.34, 0.36, 0.36); base.translate(0, 0.18, 0.02);
    const cushion = new THREE.BoxGeometry(0.58, 0.13, 0.54); cushion.translate(0, 0.43, 0);
    const back = new THREE.BoxGeometry(0.58, 0.66, 0.1); back.rotateX(-0.13); back.translate(0, 0.83, 0.27);
    const arm = new THREE.BoxGeometry(0.06, 0.07, 0.46); arm.translate(0, 0.62, 0.0);

    const mat = () => new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.seatCushion = new THREE.InstancedMesh(cushion, mat(), SEAT_COUNT);
    this.seatBack = new THREE.InstancedMesh(back, mat(), SEAT_COUNT);
    const baseMesh = new THREE.InstancedMesh(base, new THREE.MeshLambertMaterial({ color: 0x15151a }), SEAT_COUNT);
    const arms = new THREE.InstancedMesh(arm, new THREE.MeshLambertMaterial({ color: pal.accent }), SEAT_COUNT * 2);
    const m = new THREE.Matrix4();
    for (let i = 0; i < SEAT_COUNT; i++) {
      const s = SEATS[i];
      m.makeTranslation(s.x, s.y, s.z);
      this.seatCushion.setMatrixAt(i, m);
      this.seatBack.setMatrixAt(i, m);
      baseMesh.setMatrixAt(i, m);
      m.makeTranslation(s.x - 0.31, s.y, s.z); arms.setMatrixAt(i * 2, m);
      m.makeTranslation(s.x + 0.31, s.y, s.z); arms.setMatrixAt(i * 2 + 1, m);
    }
    scene.add(this.seatCushion, this.seatBack, baseMesh, arms);
    this._paintSeats();
  }

  _paintSeats() {
    const c = new THREE.Color();
    for (let i = 0; i < SEAT_COUNT; i++) {
      const taken = this.occupied.has(i);
      if (i === this.hoverSeat && !taken) c.setHex(this.pal.hover);
      else if (i === this.mySeat) c.setHex(this.pal.seat).multiplyScalar(1.0);
      else c.setHex(this.pal.seat).multiplyScalar(taken ? 0.45 : 1);
      this.seatCushion.setColorAt(i, c);
      this.seatBack.setColorAt(i, c);
    }
    this.seatCushion.instanceColor.needsUpdate = true;
    this.seatBack.instanceColor.needsUpdate = true;
  }

  /* ── 화질 ── */
  /* 영상 요소(<video>)를 스크린에 텍스처로 붙입니다. null 이면 떼어내고 CSS3D 스크린만 씁니다. */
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
    // object-fit: contain 처럼 비율을 지켜 스크린 안에 맞춥니다 (남는 곳은 뒤의 검은 스크린)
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
    if (info.seat >= 0) this.occupied.set(info.seat, info.uid);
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

  /** 서버가 알려 준 좌석 점유 상태로 한꺼번에 맞춥니다. */
  setOccupancy(map) {
    this.occupied = new Map(Object.entries(map).map(([s, u]) => [+s, u]));
    this._paintSeats();
  }

  seatChanged(uid, seat, extra = {}) {
    for (const [s, u] of this.occupied) if (u === uid) this.occupied.delete(s);
    if (seat >= 0) this.occupied.set(seat, uid);
    const a = this.avatars.get(uid);
    if (a) {
      if (seat >= 0) a.sit(seat); else a.stand(extra.x, extra.z);
    }
    this._paintSeats();
  }

  /* ── 나 자신 ── */
  setMe(x, z, yaw = 0) {
    this.me.x = x; this.me.z = z; this.me.yaw = yaw; this.me.pitch = 0;
    this.me.jy = 0; this.me.vy = 0;
    this.baseCamY = groundY(z) + EYE_STAND;
    this.cam.set(x, this.baseCamY, z);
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
    const nx = s.x, nz = s.z + 0.8;
    this._startDisp(nx, nz);
    this.me.seat = -1; this.mySeat = -1;
    this.me.x = nx; this.me.z = nz;
    this._paintSeats();
    return { x: nx, z: nz };
  }

  _startDisp(nx, nz) {
    // 순간이동하지 않고 부드럽게 옮겨 가 보이도록, 옛 위치와 새 위치의 차이를 점점 줄입니다.
    this.disp.set(this.cam.x - nx, 0, this.cam.z - nz);
  }

  /** 시점을 스크린 한가운데로 돌리고 화면에 꽉 차게 맞춥니다. */
  focusScreen(soft) {
    const eye = this.me.seat >= 0 ? SEATS[this.me.seat].y + EYE_SEAT : groundY(this.me.z) + EYE_STAND;
    const dx = SCREEN.x - this.me.x, dz = SCREEN.z - this.me.z, dy = SCREEN.y - eye;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    // 스크린 가로가 화면 폭의 ~86% 가 되도록 시야각을 맞춥니다
    const dist = Math.hypot(dx, dz);
    const hfov = 2 * Math.atan((SCREEN.w / 2) / dist) / 0.86;
    const vfov = 2 * Math.atan(Math.tan(hfov / 2) / this.camera.aspect) * 180 / Math.PI;
    const fov = clamp(vfov, 38, 82);
    this.focusAnim = { yaw, pitch: clamp(pitch, -0.2, 0.7), fov, t: 0, dur: soft ? 0.9 : 0.6, y0: this.me.yaw, p0: this.me.pitch, f0: this.camera.fov };
  }

  setPlaying(on) { this.beamOn = !!on; if (this.beam) this.beam.visible = this.beamOn; }

  /** 극장 불 끄기(true) / 켜기(false). 스크린 빛만 남기고 천천히 어두워집니다. */
  setLightsOff(off) { this.dimTarget = off ? 1 : 0; }

  _applyDim(dt) {
    if (Math.abs(this.dim - this.dimTarget) < 0.002) { if (this.dim === this.dimTarget) return; this.dim = this.dimTarget; }
    else this.dim += (this.dimTarget - this.dim) * (1 - Math.exp(-2.2 * dt));     // 실제 극장처럼 1~2초에 걸쳐
    const d = this.dim, on = 1 - d;
    this.ambient.intensity = 0.55 * on + 0.05 * d;
    this.hemi.intensity = 0.55 * on + 0.04 * d;
    this.sconceLights.forEach((l) => { l.intensity = 18 * on; });
    this.glow.intensity = 40 * on + 26 * d;            // 스크린에서 나오는 빛은 남깁니다
    for (const g of this.glowMats) g.m.color.copy(g.base).multiplyScalar(on + g.low * d);
    this.renderer.toneMappingExposure = 1.15 * on + 0.9 * d;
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
      this.camera.fov = clamp(this.camera.fov + e.deltaY * 0.03, 32, 90);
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
      this.me.yaw = clamp(this.me.yaw, -1.3, 1.3);
      this.me.pitch = clamp(this.me.pitch, -0.7, 0.8);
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

  /* 가까운 빈 좌석(E 키로 앉기) */
  nearestFreeSeat(maxDist = 3.2) {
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

    // 시점 맞추기 애니메이션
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

    // 걷기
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
        const speed = (k.has("shift") ? 5.6 : 3.1);
        const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
        // 앞 = (-sin, -cos), 오른쪽 = (cos, -sin)
        let nx = me.x + (-sin * fx + cos * sx) * speed * dt;
        let nz = me.z + (-cos * fx - sin * sx) * speed * dt;
        nx = clamp(nx, BOUNDS.x0, BOUNDS.x1);
        nz = clamp(nz, BOUNDS.z0, BOUNDS.z1);
        // 좌석은 지나갈 수 없습니다 (원으로 밀어내기)
        for (let i = 0; i < SEAT_COUNT; i++) {
          const s = SEATS[i];
          if (Math.abs(s.z - nz) > 0.7 || Math.abs(s.x - nx) > 0.7) continue;
          const dx = nx - s.x, dz = nz - (s.z + 0.05), d = Math.hypot(dx, dz), R = 0.46;
          if (d < R) { const u = d > 1e-4 ? R / d : 1; nx = s.x + dx * u; nz = s.z + 0.05 + (d > 1e-4 ? dz * u : R); }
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

    // 카메라 위치(바닥 높이는 부드럽게, 점프는 즉각 반영)
    const eye = seated ? SEATS[me.seat].y + EYE_SEAT : groundY(me.z) + EYE_STAND;
    this.baseCamY += (eye - this.baseCamY) * (1 - Math.exp(-10 * dt));
    this.cam.y = this.baseCamY + me.jy;
    this.disp.multiplyScalar(Math.exp(-7 * dt));
    this.cam.x = me.x + this.disp.x;
    this.cam.z = me.z + this.disp.z;
    this.camera.position.copy(this.cam);
    this.camera.rotation.set(me.pitch, me.yaw, 0, "YXZ");

    // 다른 사람들
    for (const a of this.avatars.values()) a.update(dt, this.cam);

    // 영사기 빛은 천천히 깜빡
    if (this.beam && this.beam.visible) this.beam.material.opacity = (0.022 + this.dim * 0.004) + Math.sin(performance.now() / 700) * 0.004;
    this._applyDim(dt);

    this._broadcastMove(moving);
  }

  /* 움직임을 서버로 (초당 최대 5번, 바뀐 게 있을 때만) */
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
    this.renderer.dispose();
  }
}
