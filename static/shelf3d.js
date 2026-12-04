// shelf3d.js — FILM ARCHIVE 실사풍 3D PBR 컬렉터 진열장 (Three.js WebGL + 1024px PBR 텍스처)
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
    // 3D 인쇄 슬리브 선명도를 위해 최소 w500 사용
    const sz = (m[1] === "w185" || m[1] === "w342") ? "w500" : m[1];
    return "/api/watch/tmdb-img/" + sz + m[2];
  }
  return s;
}

function makeGlowWashTex() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(128, 22, 6, 128, 128, 138);
  gr.addColorStop(0.0, "rgba(255,232,196,0.95)");
  gr.addColorStop(0.28, "rgba(255,214,162,0.44)");
  gr.addColorStop(0.62, "rgba(255,196,134,0.12)");
  gr.addColorStop(1.0, "rgba(255,180,110,0.0)");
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
  gr.addColorStop(0.52, "rgba(0,0,0,0.52)");
  gr.addColorStop(0.82, "rgba(0,0,0,0.14)");
  gr.addColorStop(1.0, "rgba(0,0,0,0.0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function buildGalleryEnv(renderer, isLight) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const s = new THREE.Scene();
  s.background = new THREE.Color(isLight ? 0x2a2520 : 0x090807);

  const panel = (w, h, color, x, y, z, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    s.add(m);
  };

  // 갤러리 천장 웜 소프트박스 + 양측 미묘한 반사 패널 (PP 블루레이·아크릴 케이스의 실물 스페큘러 하이라이트 생성)
  panel(18, 3.2, isLight ? 0xfff7ea : 0xffe4be, 0, 9.5, 4.5, Math.PI * 0.42, 0);
  panel(14, 2.2, isLight ? 0xf2f6ff : 0xdbe6f6, 0, 7.2, 9.5, Math.PI * 0.25, 0);
  panel(5.5, 11, isLight ? 0xffefd8 : 0x8a7258, -11, 2, 5.5, 0, Math.PI * 0.38);
  panel(5.5, 11, isLight ? 0xe8f0ff : 0x5c6c84,  11, 2, 5.5, 0, -Math.PI * 0.38);
  panel(22, 14, isLight ? 0x52463a : 0x16120e, 0, -9, 0, -Math.PI / 2, 0);

  const rt = pmrem.fromScene(s, 0.035);
  pmrem.dispose();
  return rt;
}

function makeTypoCoverCanvas(film, w = 512, h = 720) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const bg = (film && film.bg) || "#1c1e24";
  const fg = (film && film.fg) || "#f3f1eb";
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, bg);
  gr.addColorStop(1, "#0b0b0e");
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);

  g.strokeStyle = "rgba(255,255,255,0.16)";
  g.lineWidth = 3;
  g.strokeRect(24, 24, w - 48, h - 48);

  g.fillStyle = "rgba(255,255,255,0.45)";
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
    g.fillStyle = "rgba(255,255,255,0.58)";
    g.font = "500 22px 'Noto Sans KR', sans-serif";
    g.fillText(String(film.dir), w / 2, h - 68);
  }
  return c;
}

function sampleMoodColor(img, fallbackHex) {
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
      if (lum > 18 && lum < 235) { r += rr; gr += gg; b += bb; n++; }
    }
    if (n > 8) {
      const rr = Math.round((r / n) * 0.52);
      const gg = Math.round((gr / n) * 0.52);
      const bb = Math.round((b / n) * 0.52);
      return `rgb(${rr},${gg},${bb})`;
    }
  } catch (e) {}
  return fallbackHex || "#1d2028";
}

function makeSpineTexture(film, caseStyle, moodBg, logoImg) {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 768;
  const g = c.getContext("2d");

  const base = moodBg || (film && film.bg) || "#1b1d24";
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 768);

  const cyl = g.createLinearGradient(0, 0, 128, 0);
  cyl.addColorStop(0.0, "rgba(0,0,0,0.44)");
  cyl.addColorStop(0.18, "rgba(255,255,255,0.08)");
  cyl.addColorStop(0.5, "rgba(255,255,255,0.03)");
  cyl.addColorStop(0.84, "rgba(0,0,0,0.16)");
  cyl.addColorStop(1.0, "rgba(0,0,0,0.52)");
  g.fillStyle = cyl;
  g.fillRect(0, 0, 128, 768);

  if (caseStyle === "bluray") {
    const hd = g.createLinearGradient(0, 0, 0, 96);
    hd.addColorStop(0, "#1d58b5");
    hd.addColorStop(1, "#0d2e68");
    g.fillStyle = hd;
    g.fillRect(0, 0, 128, 92);
    g.fillStyle = "rgba(180,220,255,0.35)";
    g.fillRect(0, 91, 128, 2);
  } else if (caseStyle === "dvd") {
    g.fillStyle = "#111217";
    g.fillRect(0, 0, 128, 86);
    g.fillStyle = "rgba(255,255,255,0.14)";
    g.fillRect(0, 85, 128, 2);
  }

  g.save();
  g.translate(64, 412);
  g.rotate(Math.PI / 2);
  g.fillStyle = "#f4f2ec";
  const title = String((film && film.ko) || "");
  const fs = title.length > 16 ? 26 : title.length > 10 ? 31 : 36;
  g.font = `700 ${fs}px 'Noto Sans KR', sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "rgba(0,0,0,0.65)";
  g.shadowBlur = 4;
  g.fillText(title.slice(0, 22), 0, 0, 500);
  g.restore();

  g.fillStyle = "rgba(0,0,0,0.36)";
  g.fillRect(0, 672, 128, 96);
  g.fillStyle = "rgba(255,255,255,0.14)";
  g.fillRect(14, 672, 100, 1.5);

  if (logoImg && (caseStyle === "bluray" || caseStyle === "dvd")) {
    const lw = caseStyle === "dvd" ? 78 : 74;
    const lh = lw * (logoImg.naturalHeight / Math.max(1, logoImg.naturalWidth));
    g.save();
    g.globalAlpha = 0.9;
    g.drawImage(logoImg, (128 - lw) / 2, 718 - lh / 2, lw, lh);
    g.restore();
  } else {
    g.fillStyle = "rgba(240,240,245,0.75)";
    g.font = "700 20px Archivo, sans-serif";
    g.textAlign = "center";
    g.fillText(String((film && film.year) || "ARC"), 64, 728);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

class PhotorealShelf3D {
  constructor(mountEl, callbacks) {
    this.mount = mountEl;
    this.cb = callbacks || {};
    this.view = "face";
    this.caseStyle = "bluray";
    this.items = [];
    this.selectedId = null;
    this.removeMode = false;
    this.isLight = false;
    this.disposed = false;

    this.texLoader = new THREE.TextureLoader();
    this.texLoader.setCrossOrigin("anonymous");
    this.posterCache = new Map();
    this.pbrCache = new Map();
    this.logoTex = { bluray: null, dvd: null };
    this.logoImg = { bluray: null, dvd: null };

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
    this._loadBrandLogos();
    this._bindEvents();
    this._loop();
  }

  _initGL() {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "shelf3d-canvas";
    this.mount.innerHTML = "";
    this.mount.appendChild(this.canvas);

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
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = r;
    this.maxAniso = Math.min(8, r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 4);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060608);
    this.envRT = buildGalleryEnv(r, false);
    this.scene.environment = this.envRT.texture;
    if (typeof this.scene.environmentIntensity === "number") {
      this.scene.environmentIntensity = 0.85;
    }

    this.camera = new THREE.PerspectiveCamera(23, 1.2, 0.1, 80);
    this.camBase = new THREE.Vector3(0, 0, 14);
    this.camTarget = new THREE.Vector3(0, 0, 0);

    this.ambLight = new THREE.AmbientLight(0xfff1e0, 0.24);
    this.hemiLight = new THREE.HemisphereLight(0xffe7c8, 0x161210, 0.32);
    this.keyLight = new THREE.DirectionalLight(0xfff2df, 1.55);
    this.keyLight.position.set(2.4, 7.5, 9.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 1.0;
    this.keyLight.shadow.camera.far = 28.0;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.keyLight.shadow.radius = 3.2;

    this.fillLight = new THREE.DirectionalLight(0xcfe0ff, 0.48);
    this.fillLight.position.set(-5.5, 2.0, 7.0);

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

    // 공유 1024px PBR 목재·메탈 재질 (온라인 상영관과 동일한 실사 텍스처 자산 활용)
    this.matWalnut = this._makePbrWood("lounge/walnut", {
      color: 0xb68b66, roughness: 0.50, metalness: 0.04, normal: 0.44, clearcoat: 0.14, clearcoatRoughness: 0.42, repeat: [2.2, 0.65],
    });
    this.matFrameWood = this._makePbrWood("cinema/dark_wood", {
      color: 0x866750, roughness: 0.60, metalness: 0.04, normal: 0.42, clearcoat: 0.08, clearcoatRoughness: 0.55, repeat: [1.4, 1.8],
    });
    this.matBackWood = this._makePbrWood("cinema/dark_wood", {
      color: 0x5c4636, roughness: 0.72, metalness: 0.02, normal: 0.38, clearcoat: 0.04, clearcoatRoughness: 0.7, repeat: [2.5, 2.2],
    });
    this.matBrass = this._makePbrWood("cinema/brushed_metal", {
      color: 0xc2a274, roughness: 0.34, metalness: 0.78, normal: 0.22, clearcoat: 0.2, clearcoatRoughness: 0.25, repeat: [3.0, 0.3],
    });
    this.matLed = new THREE.MeshBasicMaterial({ color: 0xffebd0 });

    // 실물 폴리프로필렌 / 아크릴 케이스 물리 재질
    this.matBluShell = new THREE.MeshPhysicalMaterial({
      color: 0x114599,
      roughness: 0.20,
      metalness: 0.03,
      clearcoat: 0.96,
      clearcoatRoughness: 0.08,
      reflectivity: 0.85,
      envMapIntensity: 1.35,
    });
    this.matDvdShell = new THREE.MeshPhysicalMaterial({
      color: 0x15161b,
      roughness: 0.44,
      metalness: 0.04,
      clearcoat: 0.32,
      clearcoatRoughness: 0.30,
      envMapIntensity: 0.95,
    });
    this.matClearShell = new THREE.MeshPhysicalMaterial({
      color: 0xe6eef8,
      roughness: 0.08,
      metalness: 0.02,
      transparent: true,
      opacity: 0.30,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.7,
      depthWrite: false,
    });
    this.matClearInner = new THREE.MeshPhysicalMaterial({
      color: 0x1a1c22,
      roughness: 0.38,
      metalness: 0.04,
      clearcoat: 0.45,
      clearcoatRoughness: 0.2,
    });
    this.matSeam = new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.85, metalness: 0.0 });
    this.matContact = new THREE.MeshBasicMaterial({
      map: this.contactAOTex,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
    });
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
      aoMapIntensity: 0.65,
      roughness: o.roughness,
      metalness: o.metalness,
      clearcoat: o.clearcoat || 0,
      clearcoatRoughness: o.clearcoatRoughness || 0.4,
      envMapIntensity: 0.85,
    });
  }

  _loadBrandLogos() {
    const loadLogo = (key, url) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        this.logoImg[key] = img;
        const t = new THREE.Texture(img);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = this.maxAniso;
        t.needsUpdate = true;
        this.logoTex[key] = t;
        this.cases.forEach((c) => {
          if (c.logoMat && c.logoKey === key) {
            c.logoMat.map = t;
            c.logoMat.opacity = 0.94;
            c.logoMat.needsUpdate = true;
          }
          if (this.view === "spine" && c.spineMat && c.caseStyle === key) {
            const nt = makeSpineTexture(c.film, c.caseStyle, c.moodBg, img);
            if (c.spineMat.map) c.spineMat.map.dispose();
            c.spineMat.map = nt;
            c.spineMat.needsUpdate = true;
          }
        });
      };
      img.src = url;
    };
    loadLogo("bluray", BD_LOGO_URL);
    loadLogo("dvd", DVD_LOGO_URL);
  }

  setLightMode(isLight) {
    const next = !!isLight;
    if (this.isLight === next) return;
    this.isLight = next;
    this.scene.background.setHex(next ? 0xf2f0ec : 0x060608);
    if (this.envRT) this.envRT.dispose();
    this.envRT = buildGalleryEnv(this.renderer, next);
    this.scene.environment = this.envRT.texture;
    this.ambLight.intensity = next ? 0.56 : 0.24;
    this.hemiLight.intensity = next ? 0.55 : 0.32;
    this.keyLight.intensity = next ? 1.8 : 1.55;
    this.renderer.toneMappingExposure = next ? 1.18 : 1.12;
  }

  _clearGroup(grp, keepSharedMats = true) {
    while (grp.children.length) {
      const ch = grp.children.pop();
      ch.traverse((obj) => {
        if (obj.geometry && !obj.userData.sharedGeo) obj.geometry.dispose();
        if (obj.material && !keepSharedMats) {
          const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
          ms.forEach((m) => {
            if (m === this.matBluShell || m === this.matDvdShell || m === this.matClearShell ||
                m === this.matClearInner || m === this.matSeam || m === this.matContact) return;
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
      if (c.coverMat) {
        c.coverMat.map = entry.tex;
        c.coverMat.needsUpdate = true;
      }
      if (c.spineMat) {
        const st = makeSpineTexture(c.film, c.caseStyle, entry.mood, this.logoImg[c.caseStyle]);
        if (c.spineMat.map) c.spineMat.map.dispose();
        c.spineMat.map = st;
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

  _buildFaceCase(film, style, posterUrl) {
    const isDvd = style === "dvd";
    const isClear = style === "clear";
    const W = 1.44;
    const H = isDvd ? 1.96 : 1.82;
    const D = isDvd ? 0.175 : 0.16;
    const headH = isClear ? 0.0 : (isDvd ? 0.19 : 0.215);

    const g = new THREE.Group();
    const shellMat = isDvd ? this.matDvdShell : (isClear ? this.matClearInner : this.matBluShell);

    // 1. 실물 3D 케이스 본체
    const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), shellMat);
    bodyMesh.position.y = H / 2;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    g.add(bodyMesh);

    // 2. 좌측 둥근 힌지 책등 곡면
    const spineCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(D * 0.5, D * 0.5, H, 14, 1, false, Math.PI, Math.PI),
      shellMat
    );
    spineCyl.position.set(-W / 2, H / 2, 0);
    spineCyl.castShadow = true;
    g.add(spineCyl);

    // 3. 우측 클램쉘 개폐 틈
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, H - 0.06, 0.018), this.matSeam);
    seam.position.set(W / 2 + 0.002, H / 2, 0);
    g.add(seam);

    // 4. 상단 몰딩 베벨 립
    if (!isClear) {
      const topCap = new THREE.Mesh(
        new THREE.CylinderGeometry(D * 0.48, D * 0.48, W, 12, 1, false, 0, Math.PI),
        shellMat
      );
      topCap.rotation.z = Math.PI / 2;
      topCap.position.set(0, H, 0);
      g.add(topCap);
    }

    // 5. 앞면 포스터 인쇄 슬리브 (투명 PP 커버 clearcoat 물리 반사)
    const artW = W - 0.055;
    const artH = H - headH - 0.045;
    const fallbackTex = new THREE.CanvasTexture(makeTypoCoverCanvas(film));
    fallbackTex.colorSpace = THREE.SRGBColorSpace;
    fallbackTex.anisotropy = this.maxAniso;

    const coverMat = new THREE.MeshPhysicalMaterial({
      map: fallbackTex,
      roughness: 0.24,
      metalness: 0.0,
      clearcoat: 0.94,
      clearcoatRoughness: 0.07,
      reflectivity: 0.9,
      envMapIntensity: 1.25,
    });
    const coverMesh = new THREE.Mesh(new THREE.PlaneGeometry(artW, artH), coverMat);
    coverMesh.position.set(0.004, 0.024 + artH / 2, D / 2 + 0.004);
    coverMesh.receiveShadow = true;
    g.add(coverMesh);

    // 6. 클리어 에디션 투명 아크릴 외피
    if (isClear) {
      const outer = new THREE.Mesh(
        new THREE.BoxGeometry(W + 0.022, H + 0.022, D + 0.018),
        this.matClearShell
      );
      outer.position.y = H / 2;
      g.add(outer);
    }

    // 7. 상단 공식 로고 (블루레이 / DVD VIDEO)
    let logoMat = null;
    let logoKey = null;
    if (style === "bluray" || style === "dvd") {
      logoKey = style;
      const lt = this.logoTex[style];
      logoMat = new THREE.MeshBasicMaterial({
        map: lt || null,
        transparent: true,
        opacity: lt ? 0.94 : 0.0,
        depthWrite: false,
      });
      const lw = style === "dvd" ? 0.36 : 0.34;
      const lh = style === "dvd" ? 0.162 : 0.175;
      const logoPlane = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), logoMat);
      logoPlane.position.set(0, H - headH * 0.50, D / 2 + 0.006);
      g.add(logoPlane);

      const lip = new THREE.Mesh(
        new THREE.PlaneGeometry(artW, 0.011),
        new THREE.MeshBasicMaterial({ color: style === "bluray" ? 0xaad2ff : 0xffffff, transparent: true, opacity: style === "bluray" ? 0.26 : 0.10 })
      );
      lip.position.set(0.004, H - headH - 0.004, D / 2 + 0.005);
      g.add(lip);
    }

    // 8. 측면 책등 인쇄 스트립 (살짝 돌렸을 때 실제 책등 노출)
    const spineTex = makeSpineTexture(film, style, film && film.bg, this.logoImg[style]);
    const spineMat = new THREE.MeshPhysicalMaterial({
      map: spineTex,
      roughness: 0.30,
      clearcoat: 0.78,
      clearcoatRoughness: 0.12,
    });
    const spineStrip = new THREE.Mesh(new THREE.PlaneGeometry(D * 0.86, H - 0.03), spineMat);
    spineStrip.rotation.y = -Math.PI / 2;
    spineStrip.position.set(-W / 2 - D * 0.5 - 0.002, H / 2, 0);
    g.add(spineStrip);

    // 9. 선반 위 실물 접촉 AO 그림자
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.18, D * 3.4), this.matContact);
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(0, 0.003, 0.01);
    g.add(ao);

    // 10. 레이캐스팅 히트박스
    const hitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.08, H + 0.06, D + 0.14),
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
      logoMat,
      logoKey,
      moodBg: film.bg || "#1b1d24",
      alive: true,
    };
    hitMesh.userData.caseRec = rec;
    if (posterUrl) this._loadPosterForCase(rec, posterUrl);
    return rec;
  }

  _buildSpineCase(film, style, posterUrl, hJitter) {
    const isDvd = style === "dvd";
    const isClear = style === "clear";
    const SW = isDvd ? 0.235 : 0.215;
    const SH = (isDvd ? 1.94 : 1.80) + hJitter;
    const SD = 1.44;

    const g = new THREE.Group();
    const shellMat = isDvd ? this.matDvdShell : (isClear ? this.matClearInner : this.matBluShell);

    const body = new THREE.Mesh(new THREE.BoxGeometry(SW, SH, SD), shellMat);
    body.position.set(0, SH / 2, -SD / 2);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const spineTex = makeSpineTexture(film, style, film && film.bg, this.logoImg[style]);
    const spineMat = new THREE.MeshPhysicalMaterial({
      map: spineTex,
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.10,
      envMapIntensity: 1.2,
    });
    const front = new THREE.Mesh(new THREE.PlaneGeometry(SW * 0.96, SH - 0.015), spineMat);
    front.position.set(0, SH / 2, 0.003);
    g.add(front);

    const fallbackTex = new THREE.CanvasTexture(makeTypoCoverCanvas(film, 256, 360));
    fallbackTex.colorSpace = THREE.SRGBColorSpace;
    const coverMat = new THREE.MeshPhysicalMaterial({
      map: fallbackTex,
      roughness: 0.26,
      clearcoat: 0.88,
      clearcoatRoughness: 0.08,
    });
    const sideArt = new THREE.Mesh(new THREE.PlaneGeometry(SD - 0.06, SH - 0.14), coverMat);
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
      logoMat: null,
      logoKey: style,
      moodBg: film.bg || "#1b1d24",
      alive: true,
    };
    hitMesh.userData.caseRec = rec;
    if (posterUrl) this._loadPosterForCase(rec, posterUrl);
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

    // 1. 깊은 리세스 백월 패널
    const backPanel = new THREE.Mesh(new THREE.BoxGeometry(cabW, totalH, 0.10), this.matBackWood);
    backPanel.position.set(0, 0, backZ - 0.05);
    backPanel.receiveShadow = true;
    this.cabinetGroup.add(backPanel);

    // 2. 아키텍처 세로 우드 루버 슬랫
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

    // 3. 좌·우 두꺼운 월넛 사이드 프레임 + 상단 코니스 + 하단 베이스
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

    // 4. 각 선반 널 + 둥근 불노즈 프런트 + 매립 브라스 LED 바 + 백월 워시 라이트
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

      const brassTrim = new THREE.Mesh(new THREE.BoxGeometry(cabW, 0.016, 0.014), this.matBrass);
      brassTrim.position.set(0, bayBotY + 0.018, frontZ + 0.115);
      this.cabinetGroup.add(brassTrim);

      const ledHousing = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.16, 0.028, 0.065), this.matBrass);
      ledHousing.position.set(0, bayTopY - 0.014, frontZ - 0.24);
      this.cabinetGroup.add(ledHousing);

      const ledStrip = new THREE.Mesh(new THREE.PlaneGeometry(cabW - 0.24, 0.028), this.matLed);
      ledStrip.rotation.x = Math.PI / 2;
      ledStrip.position.set(0, bayTopY - 0.029, frontZ - 0.24);
      this.cabinetGroup.add(ledStrip);

      const washes = 3;
      for (let w = 0; w < washes; w++) {
        const wx = ((w + 0.5) / washes - 0.5) * (cabW * 0.88);
        const washMat = new THREE.MeshBasicMaterial({
          map: this.glowWashTex,
          color: 0xffd5a2,
          transparent: true,
          opacity: this.isLight ? 0.18 : 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const wash = new THREE.Mesh(new THREE.PlaneGeometry(cabW * 0.42, rowH * 0.92), washMat);
        wash.position.set(wx, bayTopY - rowH * 0.47, backZ + 0.064);
        this.cabinetGroup.add(wash);
      }

      const pt = new THREE.PointLight(0xffdfb6, this.isLight ? 2.4 : 3.2, 8.2, 1.55);
      pt.position.set(0, bayTopY - 0.18, frontZ - 0.12);
      this.lightsGroup.add(pt);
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
    this.caseStyle = opts.caseStyle || "bluray";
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
      const rowH = this.caseStyle === "dvd" ? 2.48 : 2.36;
      const bayDepth = 1.92;

      const arch = this._buildCabinetArchitecture(rows, cabW, rowH, bayDepth);
      const colStep = (cabW - 0.56) / cols;
      const startX = -((cols - 1) * colStep) / 2;

      list.forEach((entry, idx) => {
        const r = Math.floor(idx / cols);
        const col = idx % cols;
        const c = this._buildFaceCase(entry.film, this.caseStyle, entry.poster);
        const bx = startX + col * colStep;
        const by = arch.shelfTopYs[r];
        const bz = 0.06;
        const baseRotY = cols === 3 ? (col === 0 ? 0.055 : col === 2 ? -0.055 : 0) : (col === 0 ? 0.045 : -0.045);
        c.basePos = new THREE.Vector3(bx, by, bz);
        c.baseRotY = baseRotY;
        c.baseRotX = -0.042;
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
      const spW = this.caseStyle === "dvd" ? 0.242 : 0.222;
      const cabW = Math.max(isMobile ? 3.5 : 5.8, perRow * spW + 0.56);
      const rowH = this.caseStyle === "dvd" ? 2.42 : 2.30;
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

        const c = this._buildSpineCase(entry.film, this.caseStyle, entry.poster, hJitter);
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
      this.camParallax.tx = clamp(nx * 0.44, -0.44, 0.44);
      this.camParallax.ty = clamp(ny * 0.22, -0.22, 0.22);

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
