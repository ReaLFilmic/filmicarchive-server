// arch_worlds.js — Lazy-loaded 3D Theater Architecture Chunk (v368)
import * as THREE from "/watchroom/vendor/three/build/three.module.js";
import { loadGlbLite } from "/watchroom/glb_lite.js?v=424";

export function install(Theater, ctx) {
  const { DOOR_H, JACKRABBIT_CAR_BOOTHS, PARASITE_SOFA_SEATS, LOUNGE_FLOOR_Y, PBR_TEX_VER, ROOM, SCREEN_ALLIANZ, SCREEN_HOGWARTS, SCREEN_JACKRABBIT, SCREEN_PARASITE, SCREEN_STARKLAB, SEAT_LAYOUTS, SEAT_ROWS, _pbrLoader, batchStaticGroup, buildSeatPoseForTheme, clamp, getChairContactShadowMat, groundY, hash, loadPbrTex, makeBeveledPadGeo, makeCanvasTex, makeCurvedBackGeo, makeTubeCurveGeo, makeTulipBaseGeo, rowBaseY, rowBaseZ } = ctx;
  const proto = Theater.prototype;

  proto._buildStarWarsArchitecture = function() {
    const g = new THREE.Group();
    const aniso = this.maxAniso;
    const W = "/watchroom/textures/wonder/";
    const C = "/watchroom/textures/cinema/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const roomD = ROOM.zMax - ROOM.zMin;
    const midZ  = (ROOM.zMax + ROOM.zMin) / 2;
    const ceilY = ROOM.h;

    // 1. ★ v378 무한 해상도 GLSL 심우주·은하수 스카이돔 + 5,000개 3D 초선명 별밭 + 실제 3D 4K 궤도 행성 & 대기권 Fresnel 후광!
    const spaceDomeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uFade: { value: 1.0 },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform float uFade;
        float h31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        float vnoise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(h31(i + vec3(0,0,0)), h31(i + vec3(1,0,0)), f.x),
                mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x),
                mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }
        float fbm(vec3 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 5; i++) {
            v += a * vnoise(p);
            p = p * 2.04 + vec3(13.7, -7.3, 5.1);
            a *= 0.5;
          }
          return v;
        }
        void main() {
          vec3 d = normalize(vDir);
          // 은하수 기울어진 평면 띠 + 미세 심우주 성운(4K/8K에서도 픽셀 뭉개짐 0%!)
          vec3 galAxis = normalize(vec3(0.32, 0.88, -0.35));
          float band = exp(-pow(abs(dot(d, galAxis)) * 3.8, 1.7));
          float n1 = fbm(d * 3.4);
          float n2 = fbm(d * 8.2 + vec3(n1 * 1.4));
          float dust = smoothstep(0.46, 0.78, fbm(d * 6.0 + vec3(4.2, 1.8, -3.1)));
          vec3 col = vec3(0.0018, 0.0035, 0.0080);
          vec3 nebBlue = vec3(0.030, 0.092, 0.195) * band * smoothstep(0.34, 0.78, n1);
          vec3 nebCyan = vec3(0.042, 0.155, 0.215) * band * smoothstep(0.46, 0.84, n2) * 0.88;
          vec3 nebWarm = vec3(0.118, 0.072, 0.044) * band * smoothstep(0.58, 0.88, n2) * 0.48;
          col += (nebBlue + nebCyan + nebWarm) * (1.0 - dust * 0.74);
          gl_FragColor = vec4(col * uFade, 1.0);
        }
      `,
    });
    this.wonderFadeMats.push({ m: spaceDomeMat, base: 1.0, kind: "starwars" });
    const spaceDome = new THREE.Mesh(new THREE.SphereGeometry(360, 48, 32), spaceDomeMat);
    spaceDome.position.set(0, 4.0, 2.0);
    g.add(spaceDome);

    // 1-B. 실제 3D 핀포인트 5,200개 항성 별밭 (모바일 2,400개 — 서브픽셀 안티앨리어싱 + 스펙트럼 색온도!)
    const starCount = this.isMobile ? 2400 : 5200;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const starSz  = new Float32Array(starCount);
    const starPalette = [
      [0.74, 0.87, 1.00], // O/B 청백색
      [0.94, 0.97, 1.00], // A 순백색
      [1.00, 0.98, 0.92], // F 미백색
      [1.00, 0.91, 0.76], // G/K 연황색
      [1.00, 0.78, 0.62], // K/M 연주황
    ];
    for (let i = 0; i < starCount; i++) {
      const u = hash(i * 1.13 + 7.1);
      const v = hash(i * 2.37 + 19.3);
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const rad = 318 + hash(i * 3.71 + 2.9) * 28;
      starPos[i * 3]     = rad * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = rad * Math.cos(phi) + 4.0;
      starPos[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta) + 2.0;
      const pIdx = Math.min(starPalette.length - 1, Math.floor(Math.pow(hash(i * 4.19 + 1.3), 1.25) * starPalette.length));
      const br = 0.42 + Math.pow(hash(i * 5.03 + 11.7), 2.4) * 0.58;
      starCol[i * 3]     = starPalette[pIdx][0] * br;
      starCol[i * 3 + 1] = starPalette[pIdx][1] * br;
      starCol[i * 3 + 2] = starPalette[pIdx][2] * br;
      // 대부분 극세 1.2~2.6px 핀포인트, 상위 4%만 3.5~5.4px 1등성!
      const mag = hash(i * 6.41 + 3.7);
      starSz[i] = mag > 0.96 ? (3.5 + (mag - 0.96) * 48.0) : (1.15 + Math.pow(mag, 2.2) * 1.75);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute("aColor",   new THREE.BufferAttribute(starCol, 3));
    starGeo.setAttribute("aSize",    new THREE.BufferAttribute(starSz, 1));
    const starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uFade: { value: 1.0 },
        uDpr:  { value: Math.min(2.0, (this.renderer && this.renderer.getPixelRatio) ? this.renderer.getPixelRatio() : 1.0) },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        varying vec3 vColor;
        varying float vBright;
        uniform float uDpr;
        void main() {
          vColor = aColor;
          vBright = aSize;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * uDpr, 1.0, 9.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vBright;
        uniform float uFade;
        void main() {
          vec2 p = gl_PointCoord - vec2(0.5);
          float r = length(p) * 2.0;
          if (r > 1.0) discard;
          float core = exp(-r * r * 7.5);
          // 1등성 별만 미세한 4방향 광학 회절 스파이크 추가
          float spike = 0.0;
          if (vBright > 3.4) {
            float sx = exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 4.5);
            float sy = exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 4.5);
            spike = (sx + sy) * 0.45;
          }
          float a = clamp(core + spike, 0.0, 1.0) * uFade;
          gl_FragColor = vec4(vColor * (1.42 + core * 0.95), a);
        }
      `,
    });
    this.wonderFadeMats.push({ m: starMat, base: 1.0, kind: "starwars" });
    const starField = new THREE.Points(starGeo, starMat);
    starField.frustumCulled = false;
    g.add(starField);

    // 1-C. 실제 3D 4K(4096×2048) 궤도 행성 + 대기권 Fresnel 산란 후광 + 얼음 고리!
    const planetTex = loadPbrTex(W + "sw_planet_4k.webp", { repeat: [1, 1], color: true, aniso: Math.max(aniso, 4) });
    planetTex.wrapS = THREE.RepeatWrapping;
    planetTex.wrapT = THREE.ClampToEdgeWrapping;
    const planetMat = new THREE.MeshStandardMaterial({
      map: planetTex,
      roughness: 0.78,
      metalness: 0.05,
      emissive: 0x0a2438,
      emissiveMap: planetTex,
      emissiveIntensity: 0.28,
      envMapIntensity: 0.25,
      fog: false,
    });
    this.wonderFadeMats.push({ m: planetMat, base: 1.0, baseEmissive: 0.28, kind: "starwars", keepOpaque: true });
    const planetCenter = new THREE.Vector3(12, -162, -182);
    const planetRadius = 172;
    const planetMesh = new THREE.Mesh(new THREE.SphereGeometry(planetRadius, 96, 64), planetMat);
    planetMesh.position.copy(planetCenter);
    planetMesh.rotation.set(0.24, -1.05, 0.16);
    g.add(planetMesh);

    // 행성 대기권 Fresnel 산란 광채 셰이더 (지평선 가장자리 푸른-청록 대기 림!)
    const atmoMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uFade:    { value: 1.0 },
        uSunDir:  { value: new THREE.Vector3(-0.55, 0.68, -0.48).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        uniform float uFade;
        uniform vec3 uSunDir;
        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = normalize(vWorldNormal);
          // BackSide 구면에서 카메라 방향과 법선 내적이 0에 가까울수록 림(지평선) 광채 극대화
          float rim = pow(clamp(1.0 + dot(N, V), 0.0, 1.0), 3.4);
          float day = smoothstep(-0.35, 0.55, dot(-N, uSunDir));
          vec3 col = mix(vec3(0.12, 0.56, 1.00), vec3(0.68, 0.95, 1.00), rim);
          float alpha = rim * (0.34 + 0.66 * day) * 1.15 * uFade;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.wonderFadeMats.push({ m: atmoMat, base: 1.0, kind: "starwars" });
    const planetAtmo = new THREE.Mesh(new THREE.SphereGeometry(planetRadius * 1.038, 72, 48), atmoMat);
    planetAtmo.position.copy(planetCenter);
    g.add(planetAtmo);

    // 원경 행성 미세 얼음 고리 (동심원 GLSL 셰이더 — 해상도 무한대!)
    const ringMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: { uFade: { value: 1.0 } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uFade;
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          float t = clamp((r - 0.76) / 0.24, 0.0, 1.0);
          float bands = 0.55 + 0.45 * sin(t * 78.0) * cos(t * 23.0 + 1.1);
          float cassini = 1.0 - smoothstep(0.015, 0.045, abs(t - 0.58)) * 0.85;
          float edge = smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.84, 1.0, t));
          vec3 col = mix(vec3(0.48, 0.66, 0.82), vec3(0.76, 0.86, 0.94), bands);
          gl_FragColor = vec4(col, edge * bands * cassini * 0.24 * uFade);
        }
      `,
    });
    this.wonderFadeMats.push({ m: ringMat, base: 1.0, kind: "starwars" });
    const planetRing = new THREE.Mesh(new THREE.RingGeometry(planetRadius * 1.18, planetRadius * 1.54, 128), ringMat);
    planetRing.position.copy(planetCenter);
    planetRing.rotation.set(Math.PI * 0.46, 0.28, -0.22);
    g.add(planetRing);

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
      color: 0x0b1018, roughness: 0.16, metalness: 0.92, envMapIntensity: 1.95,
    });
    const slitAlb = loadPbrTex(W + "sw_wall_slit_albedo.webp", { repeat: [1, 1], color: true, aniso });
    const slitEm  = loadPbrTex(W + "sw_wall_slit_emissive.webp", { repeat: [1, 1], color: true, aniso });
    const slitNrm = loadPbrTex(W + "sw_wall_slit_normal.webp", { repeat: [1, 1], color: false, aniso });
    const imperialWallMat = new THREE.MeshStandardMaterial({
      map: slitAlb, normalMap: slitNrm, normalScale: new THREE.Vector2(0.85, 0.85),
      emissive: 0xeaf6ff, emissiveMap: slitEm, emissiveIntensity: 1.55,
      color: 0xffffff, roughness: 0.26, metalness: 0.78, envMapIntensity: 1.38,
    });
    this.wonderFadeMats.push({ m: imperialWallMat, base: 1.0, baseEmissive: 1.55, kind: "starwars" });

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

    // 5. ★ v378 초정밀 2048px PBR 제국군 선체 + 다층 스타 디스트로이어 · 데스스타 · X-윙 · 타이파이터!
    const grAlb = loadPbrTex(W + "sw_hull_hd_albedo.webp",   { repeat: [4, 4], color: true,  aniso: Math.max(aniso, 4) });
    const grNrm = loadPbrTex(W + "sw_hull_hd_normal.webp",   { repeat: [4, 4], color: false, aniso: Math.max(aniso, 4) });
    const grEm  = loadPbrTex(W + "sw_hull_hd_emissive.webp", { repeat: [4, 4], color: true,  aniso: Math.max(aniso, 4) });
    const sdHullMat = new THREE.MeshStandardMaterial({
      map: grAlb, normalMap: grNrm, normalScale: new THREE.Vector2(1.55, 1.55),
      emissive: 0xdff2ff, emissiveMap: grEm, emissiveIntensity: 1.65,
      color: 0xd4dce6, roughness: 0.52, metalness: 0.46, envMapIntensity: 1.15, fog: false,
    });
    const sdDarkTrenchMat = new THREE.MeshStandardMaterial({
      map: grAlb, normalMap: grNrm, normalScale: new THREE.Vector2(1.75, 1.75),
      emissive: 0xffe4b8, emissiveMap: grEm, emissiveIntensity: 2.10,
      color: 0x3b4452, roughness: 0.66, metalness: 0.62, envMapIntensity: 0.85, fog: false,
    });
    const dsHullMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "sw_hull_hd_albedo.webp", { repeat: [7, 4], color: true, aniso: Math.max(aniso, 4) }),
      normalMap: loadPbrTex(W + "sw_hull_hd_normal.webp", { repeat: [7, 4], color: false, aniso: Math.max(aniso, 4) }),
      normalScale: new THREE.Vector2(1.45, 1.45),
      emissive: 0xb8dcff, emissiveMap: loadPbrTex(W + "sw_hull_hd_emissive.webp", { repeat: [7, 4], color: true, aniso: Math.max(aniso, 4) }),
      emissiveIntensity: 0.95, color: 0x9aa4b2, roughness: 0.64, metalness: 0.38, envMapIntensity: 0.90, fog: false,
    });
    const xwHullMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "sw_xwing_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: grNrm, normalScale: new THREE.Vector2(0.75, 0.75),
      color: 0xebe8e0, roughness: 0.46, metalness: 0.42, envMapIntensity: 1.25, fog: false,
    });
    const xwRedMat = new THREE.MeshStandardMaterial({
      color: 0xa62622, roughness: 0.50, metalness: 0.32, envMapIntensity: 0.95, fog: false,
    });
    const tieSolarMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "sw_tie_solar_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "sw_tie_solar_normal.webp", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(1.35, 1.35),
      color: 0xffffff, roughness: 0.24, metalness: 0.76, envMapIntensity: 1.60, fog: false,
    });
    const cockpitGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c1420, roughness: 0.06, metalness: 0.22, clearcoat: 1.0, envMapIntensity: 1.85, fog: false,
    });
    const ionCoreMat = new THREE.MeshBasicMaterial({ color: 0xe6faff, fog: false });
    const ionBlueMat = new THREE.MeshBasicMaterial({ color: 0x52ccff, fog: false });
    const ionPinkMat = new THREE.MeshBasicMaterial({ color: 0xff6e84, fog: false });
    const bridgeWinMat = new THREE.MeshBasicMaterial({ color: 0xdff6ff, fog: false });
    const ionGlowSprMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0x58ccff, transparent: true, opacity: 0.88,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const xwGlowSprMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xff647c, transparent: true, opacity: 0.84,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    this.wonderFadeMats.push(
      { m: sdHullMat,       base: 1.0,  baseEmissive: 1.65, kind: "starwars", keepOpaque: true },
      { m: sdDarkTrenchMat, base: 1.0,  baseEmissive: 2.10, kind: "starwars", keepOpaque: true },
      { m: dsHullMat,       base: 1.0,  baseEmissive: 0.95, kind: "starwars", keepOpaque: true },
      { m: ionGlowSprMat,   base: 0.88, kind: "starwars" },
      { m: xwGlowSprMat,    base: 0.84, kind: "starwars" },
    );

    // ★ v425: Battlefront (2015) 스타일 고대비 3점 궤도 태양광 (강렬한 직사광 + 선명한 행성 청록 바운스 + 림 라이트!) ★
    const spaceSun = new THREE.DirectionalLight(0xfffaf0, 4.65);
    spaceSun.position.set(-165, 122, -92);
    const planetBounce = new THREE.DirectionalLight(0x28a8ff, 1.85);
    planetBounce.position.set(22, -78, -52);
    const spaceRim = new THREE.DirectionalLight(0xd2ecff, 1.55);
    spaceRim.position.set(140, 56, 95);
    g.add(spaceSun, planetBounce, spaceRim);
    this.wonderLights.push(
      { l: spaceSun,     base: 4.65, kind: "starwars" },
      { l: planetBounce, base: 1.85, kind: "starwars" },
      { l: spaceRim,     base: 1.55, kind: "starwars" },
    );

    // 좌상단 궤도 태양 디스크 + 코로나 + 아나모픽 블루-화이트 플레어 (Frostbite 시네마틱 룩!)
    const sunPos = new THREE.Vector3(-172, 126, -218);
    const sunCore = new THREE.Mesh(
      new THREE.SphereGeometry(7.2, 24, 20),
      new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })
    );
    sunCore.position.copy(sunPos);
    const sunHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xdff2ff, transparent: true, opacity: 0.96,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const sunHalo = new THREE.Sprite(sunHaloMat);
    sunHalo.position.copy(sunPos);
    sunHalo.scale.set(96, 96, 1);
    const sunStreakMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0x6ecaff, transparent: true, opacity: 0.68,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const sunStreak = new THREE.Sprite(sunStreakMat);
    sunStreak.position.copy(sunPos);
    sunStreak.scale.set(260, 11, 1);
    this.wonderFadeMats.push(
      { m: sunHaloMat,   base: 0.96, kind: "starwars" },
      { m: sunStreakMat, base: 0.68, kind: "starwars" },
    );
    g.add(sunCore, sunHalo, sunStreak);

    const makeTieFighter = (sc = 1.0) => {
      const tg = new THREE.Group();
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.86, 20, 16), sdHullMat);
      const view = new THREE.Mesh(new THREE.CircleGeometry(0.48, 8), cockpitGlassMat);
      view.position.set(0, 0.06, -0.85);
      view.rotation.y = Math.PI;
      const viewRim = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.045, 6, 8), darkArmorMat);
      viewRim.position.set(0, 0.06, -0.84);
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.35, 10), sdHullMat);
      pylon.rotation.z = Math.PI / 2;
      tg.add(pod, view, viewRim, pylon);
      const wingGeo = new THREE.CylinderGeometry(2.18, 2.18, 0.09, 6);
      wingGeo.rotateZ(Math.PI / 2);
      const rimGeo = new THREE.TorusGeometry(2.18, 0.075, 6, 6);
      rimGeo.rotateY(Math.PI / 2);
      for (const sx of [-1, 1]) {
        const w = new THREE.Mesh(wingGeo, tieSolarMat);
        w.position.x = sx * 1.68;
        const wr = new THREE.Mesh(rimGeo, sdHullMat);
        wr.position.x = sx * 1.68;
        tg.add(w, wr);
      }
      tg.scale.setScalar(sc);
      return tg;
    };

    // ★ v425: 실사 3D 스타워즈 함대 GLB 마운트 (임페리얼급 스타 디스트로이어 2척 · 데스스타 · 제다이 스타파이터 4기) ★
    const swFleetRoot = new THREE.Group();
    swFleetRoot.name = "starwars_glb_fleet";
    g.add(swFleetRoot);

    const dsEmitterGlowMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0x52ff9a, transparent: true, opacity: 0.72,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const jfGlowSprMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0x68dcff, transparent: true, opacity: 0.90,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    this.wonderFadeMats.push(
      { m: dsEmitterGlowMat, base: 0.72, kind: "starwars" },
      { m: jfGlowSprMat,     base: 0.90, kind: "starwars" },
    );

    const cloneSwTpl = (tpl, sharedMats, styleFn) => {
      const grp = new THREE.Group();
      for (const pt of tpl.parts) {
        let mat = sharedMats.get(pt.mat);
        if (!mat) {
          mat = styleFn(pt.mat, pt.role);
          sharedMats.set(pt.mat, mat);
        }
        const m = new THREE.Mesh(pt.geo, mat);
        m.name = pt.mesh.name;
        grp.add(m);
      }
      if (this.isMobile) this._optimizeMobileMaterials(grp);
      return grp;
    };
    const disposeSwTplMats = (tpl) => {
      if (!tpl) return;
      const done = new Set();
      tpl.parts.forEach((p) => { if (!done.has(p.mat)) { done.add(p.mat); try { p.mat.dispose(); } catch (_) {} } });
    };

    const M_SW = "/watchroom/models/";
    const swAniso = Math.max(aniso, 4);
    Promise.all([
      loadGlbLite(M_SW + "sw_star_destroyer.glb?v=425", swAniso).catch((err) => { console.error("sw_star_destroyer load fail:", err); return null; }),
      loadGlbLite(M_SW + "sw_death_star.glb?v=425",     swAniso).catch((err) => { console.error("sw_death_star load fail:", err); return null; }),
      loadGlbLite(M_SW + "sw_jedi_starfighter.glb?v=425", swAniso).catch((err) => { console.error("sw_jedi_starfighter load fail:", err); return null; }),
    ]).then(([sdTpl, dsTpl, jfTpl]) => {
      if (this.starwarsGroup !== g || g.userData._disposed) {
        for (const tpl of [sdTpl, dsTpl, jfTpl]) {
          if (!tpl) continue;
          tpl.parts.forEach((p) => { try { p.geo.dispose(); p.mat.dispose(); } catch (_) {} });
          tpl.textures.forEach((t) => { try { t.dispose(); } catch (_) {} });
        }
        return;
      }
      const addFade = (mat, baseEm = 0) => {
        if (baseEm > 0) this.wonderFadeMats.push({ m: mat, base: 1.0, baseEmissive: baseEm, kind: "starwars", keepOpaque: true });
      };

      // 1) 임페리얼급 스타 디스트로이어 2척 (기함 좌전방 위협적 진입 + 우측 원경 함미 이온엔진 편대)
      if (sdTpl) {
        const sdMats = new Map();
        const styleSd = (src, role) => {
          if (role === "sd_engines") {
            const m = new THREE.MeshStandardMaterial({
              color: 0xf0fcff, emissive: 0x5ed8ff, emissiveIntensity: 3.4,
              roughness: 0.08, metalness: 0.0, fog: false, side: THREE.DoubleSide,
            });
            addFade(m, 3.4);
            return m;
          }
          if (role === "sd_windows") {
            const m = new THREE.MeshStandardMaterial({
              map: src.map || null, emissiveMap: src.emissiveMap || null,
              color: 0xd8e2ec, emissive: 0xebf6ff, emissiveIntensity: 2.8,
              roughness: 0.36, metalness: 0.25, fog: false, side: THREE.DoubleSide,
            });
            addFade(m, 2.8);
            return m;
          }
          if (role === "sd_plating") {
            return new THREE.MeshStandardMaterial({
              map: src.map || null, metalnessMap: src.metalnessMap || null, roughnessMap: src.roughnessMap || null,
              color: 0xf4f7fb, metalness: 0.44, roughness: 0.46, envMapIntensity: 1.65, fog: false, side: THREE.DoubleSide,
            });
          }
          return new THREE.MeshStandardMaterial({
            map: src.map || null, color: 0xedf2f8,
            metalness: 0.38, roughness: 0.42, envMapIntensity: 1.55, fog: false, side: THREE.DoubleSide,
          });
        };
        const sdConfigs = [
          { pos: [-54, 37, -92],  rot: [0.10,  0.72, -0.06], scale: 76, sprites: true },
          { pos: [ 72, 27, -116], rot: [-0.08, -2.35, 0.05], scale: 56, sprites: true },
        ];
        for (const cfg of sdConfigs) {
          const wrap = cloneSwTpl(sdTpl, sdMats, styleSd);
          if (cfg.sprites) {
            // 정규화 좌표 함미(-Z ≈ -0.49) 주 이온엔진 3기 + 보조 4기 볼류메트릭 글로우
            for (const ex of [-0.115, 0.0, 0.115]) {
              const sp = new THREE.Sprite(ionGlowSprMat);
              sp.position.set(ex, 0.0, -0.50);
              sp.scale.set(0.19, 0.19, 1);
              wrap.add(sp);
            }
            for (const [ax, ay] of [[-0.062, 0.024], [0.062, 0.024], [-0.062, -0.022], [0.062, -0.022]]) {
              const sp = new THREE.Sprite(ionGlowSprMat);
              sp.position.set(ax, ay, -0.49);
              sp.scale.set(0.08, 0.08, 1);
              wrap.add(sp);
            }
          }
          wrap.position.set(...cfg.pos);
          wrap.rotation.set(...cfg.rot);
          wrap.scale.setScalar(cfg.scale);
          swFleetRoot.add(wrap);
        }
        disposeSwTplMats(sdTpl);
      }

      // 2) 데스스타 (우상단 원경, 슈퍼레이저 디시 함교 정면 지향 + 미세 에메랄드 초점 글로우)
      if (dsTpl) {
        const dsMats = new Map();
        const styleDs = (src, role) => {
          if (role === "ds_dish") {
            return new THREE.MeshStandardMaterial({
              map: src.map || null, normalMap: src.normalMap || null, normalScale: new THREE.Vector2(1.9, 1.9),
              color: 0xe6ecf4, metalness: 0.34, roughness: 0.54, envMapIntensity: 1.35, fog: false, side: THREE.DoubleSide,
            });
          }
          const m = new THREE.MeshStandardMaterial({
            map: src.map || null, normalMap: src.normalMap || null, normalScale: new THREE.Vector2(1.85, 1.85),
            emissiveMap: src.emissiveMap || null, emissive: 0xdcf2ff, emissiveIntensity: 1.65,
            color: 0xeaf0f7, metalness: 0.28, roughness: 0.58, envMapIntensity: 1.30, fog: false, side: THREE.DoubleSide,
          });
          addFade(m, 1.65);
          return m;
        };
        const dsObj = cloneSwTpl(dsTpl, dsMats, styleDs);
        const dishGlow = new THREE.Sprite(dsEmitterGlowMat);
        dishGlow.position.set(0.0, 0.335, 0.96);
        dishGlow.scale.set(0.28, 0.28, 1);
        dsObj.add(dishGlow);
        dsObj.position.set(50, 48, -154);
        dsObj.rotation.set(0.05, -0.34, 0.04);
        dsObj.scale.setScalar(27.5);
        swFleetRoot.add(dsObj);
        disposeSwTplMats(dsTpl);
      }

      // 3) 제다이 스타파이터 4기 요격 편대 (풀 PBR + 클리어코트 + 쌍발 시안 이온 추진 글로우)
      if (jfTpl) {
        const jfMats = new Map();
        const styleJf = (src) => new THREE.MeshPhysicalMaterial({
          map: src.map || null,
          metalnessMap: src.metalnessMap || null,
          roughnessMap: src.roughnessMap || null,
          normalMap: src.normalMap || null,
          normalScale: new THREE.Vector2(1.3, 1.3),
          color: 0xfafcff,
          metalness: 0.92,
          roughness: 0.78,
          clearcoat: 0.42,
          clearcoatRoughness: 0.16,
          envMapIntensity: 1.95,
          fog: false,
          side: THREE.DoubleSide,
        });
        const jfConfigs = [
          { pos: [-24, 30, -50], rot: [ 0.20,  2.52, -0.38], scale: 8.8 },
          { pos: [-35, 24, -62], rot: [ 0.14,  2.60, -0.30], scale: 7.4 },
          { pos: [ 30, 34, -58], rot: [-0.16, -2.42,  0.42], scale: 8.4 },
          { pos: [ 45, 23, -44], rot: [-0.10, -2.05,  0.28], scale: 7.6 },
        ];
        for (const cfg of jfConfigs) {
          const ship = cloneSwTpl(jfTpl, jfMats, styleJf);
          for (const ex of [-0.13, 0.13]) {
            const engSp = new THREE.Sprite(jfGlowSprMat);
            engSp.position.set(ex, 0.0, -0.50);
            engSp.scale.set(0.28, 0.28, 1);
            ship.add(engSp);
          }
          ship.position.set(...cfg.pos);
          ship.rotation.set(...cfg.rot);
          ship.scale.setScalar(cfg.scale);
          swFleetRoot.add(ship);
        }
        disposeSwTplMats(jfTpl);
      }
    });

        const tie1 = makeTieFighter(1.05); tie1.position.set(-14, 29, -56); tie1.rotation.set(0.12, -0.45, -0.22); g.add(tie1);
    const tie2 = makeTieFighter(0.95); tie2.position.set( 24, 27, -58); tie2.rotation.set(-0.10, 0.55,  0.18); g.add(tie2);
    const tie3 = makeTieFighter(0.90); tie3.position.set(-48, 22, -24); tie3.rotation.set(0.08,  1.20, -0.15); g.add(tie3);
    const tie4 = makeTieFighter(0.90); tie4.position.set( 48, 25, -28); tie4.rotation.set(-0.08,-1.15,  0.14); g.add(tie4);

    // 6. 원경 터보레이저 볼트 8발 (고휘도 백색 코어 + 초록/빨강 외부 글로우 2중 레이어!)
    this.swBolts = [];
    const boltCoreMat  = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const boltRedMat   = new THREE.MeshBasicMaterial({ color: 0xff2a18, transparent: true, opacity: 0.90, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const boltGreenMat = new THREE.MeshBasicMaterial({ color: 0x2cff5a, transparent: true, opacity: 0.90, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.wonderFadeMats.push(
      { m: boltCoreMat,  base: 0.96, kind: "starwars" },
      { m: boltRedMat,   base: 0.72, kind: "starwars" },
      { m: boltGreenMat, base: 0.72, kind: "starwars" },
    );
    const boltCoreGeo = new THREE.CylinderGeometry(0.06, 0.06, 13.6, 8);
    boltCoreGeo.rotateZ(Math.PI / 2);
    const boltGlowGeo = new THREE.CylinderGeometry(0.22, 0.22, 14.8, 8);
    boltGlowGeo.rotateZ(Math.PI / 2);
    const boltDefs = [
      [-65, 34, -85,  1, 68, 0.14, true],  [ 70, 28, -92, -1, 74, -0.18, false],
      [-55, 22, -78,  1, 62, -0.10, false],[ 62, 38, -88, -1, 78, 0.12, true],
      [-74, 26, -35,  1, 64, 0.08, true],  [ 74, 32, -40, -1, 70, -0.14, false],
      [-68, 24,  15,  1, 58, -0.06, false],[ 68, 30,  10, -1, 66, 0.10, true],
    ];
    boltDefs.forEach(([bx, by, bz, dir, spd, pitch, isRed], idx) => {
      const bg = new THREE.Group();
      bg.add(new THREE.Mesh(boltCoreGeo, boltCoreMat), new THREE.Mesh(boltGlowGeo, isRed ? boltRedMat : boltGreenMat));
      bg.position.set(bx, by, bz);
      bg.rotation.z = pitch;
      bg.rotation.y = (idx % 3 - 1) * 0.22;
      g.add(bg);
      this.swBolts.push({ mesh: bg, baseX: bx, baseY: by, baseZ: bz, dir, spd, span: 150, phase: idx * 23.0 });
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
    batchStaticGroup(g, [spaceDome, planetMesh, planetAtmo, planetRing, sunCore, sunHalo, sunStreak, swFleetRoot, ...this.swBolts.map((b) => b.mesh)]);
    this.scene.add(g);
    this.starwarsGroup = g;
  }

  /* ════════════════════════════════════════════════════════════════════════════
     신 맵 21: 알리안츠 아레나 (Allianz Arena · v265 포토리얼리스틱 에디션)
     - 1:1 실측 스케일 1024px 노출 콘크리트 PBR(albedo/normal/rough) + 계단 미끄럼방지 노징
     - 2048px 실사 야간 매치 잔디 피치 PBR(mowing-sheen roughness) + 1536px 다크 브로드캐스트 LED 전광판
     - 48본 3D 방사형 지붕 강철 트러스 + 멀티 램프 투광등 & 아나모픽 볼류메트릭 글레어 스프라이트 + PA 스피커
     - 2048px 매트-새틴 붉은 발광 다이아몬드 ETFE 외피 + 3D 강철 거더·7단 입체 알루미늄 하우징 LED 채널 레터!
     ════════════════════════════════════════════════════════════════════════════ */;

  proto._buildAllianzArchitecture = function() {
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
  };

  proto._syncAllianzMood = function() {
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
     ════════════════════════════════════════════════════════════════════════════ */;

  proto._buildHogwartsArchitecture = function() {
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
     ════════════════════════════════════════════════════════════════════════════ */;

  proto._buildStarkLabArchitecture = function() {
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

    // ★ v424: 중앙 턴테이블 로우-프로파일 틸트 크래들 + 실물 3D 아크 원자로 HIGH POLY (상단 y=12.36m, 1열 스크린 시야 확보) ★
    const coreCradlePed = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.18, 0.34, 32), darkSteelMat);
    coreCradlePed.position.set(0, yF + 0.59, gantryZ - 0.14);
    const coreCradleRing = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.055, 12, 40), brushedAluMat);
    coreCradleRing.rotation.x = Math.PI / 2 + 0.28;
    coreCradleRing.position.set(0, yF + 0.74, gantryZ);
    const coreCradleLed = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.018, 8, 44), cyanLedMat);
    coreCradleLed.rotation.x = Math.PI / 2 + 0.28;
    coreCradleLed.position.set(0, yF + 0.71, gantryZ);
    g.add(coreCradlePed, coreCradleRing, coreCradleLed);
    const gantryArcTilt = new THREE.Group();
    gantryArcTilt.position.set(0, yF + 0.74, gantryZ);
    gantryArcTilt.rotation.x = 0.28;
    const gantryArcMount = new THREE.Group();
    gantryArcTilt.add(gantryArcMount);
    g.add(gantryArcTilt);
    dynObjs.push(gantryArcTilt);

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
      map: spkTex, color: 0x8ae8ff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    weldFlare.position.set(0.0, yF + 1.56, gantryZ + 0.22);
    weldFlare.scale.set(2.35, 1.45, 1);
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

    // ★ v424: 테이블 중앙 마크 85 나노테크 아크 원자로 쇼케이스 마운트 + 외곽 수평 홀로그램 링 (상단 y=11.83m, 스크린 시야 확보) ★
    const holoProjCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.88, 0.38, 0.56, 28, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x3ec8ff, transparent: true, opacity: 0.055, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    holoProjCone.position.set(0, yF + 1.29, deskZ);
    g.add(holoProjCone);
    dynObjs.push(holoProjCone);

    const holoOrbitGrp = new THREE.Group();
    holoOrbitGrp.position.set(0, yF + 1.07, deskZ);
    const hRingMat = new THREE.MeshBasicMaterial({ color: 0x62e2ff, transparent: true, opacity: 0.46, blending: THREE.AdditiveBlending, depthWrite: false });
    const hR1 = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.009, 8, 48), hRingMat); hR1.rotation.x = Math.PI / 2;
    const hR2 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.008, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffb252, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false }));
    hR2.rotation.x = Math.PI / 2; hR2.position.y = 0.05;
    holoOrbitGrp.add(hR1, hR2);
    g.add(holoOrbitGrp);
    dynObjs.push(holoOrbitGrp);
    this.starkSpinners.push({ obj: holoOrbitGrp, ry: 0.34 });

    const deskMk85Mount = new THREE.Group();
    deskMk85Mount.position.set(0, yF + 1.005, deskZ);
    g.add(deskMk85Mount);
    dynObjs.push(deskMk85Mount);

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
    g.add(fusBack, fusShroud, boltInst);

    // 2) ★ v424: 대형 아크 원자로 HIGH POLY 벽면 마운트 (직경 5.10m, 외곽 28볼트 슈라우드 내부 수납, +X 실내 지향) ★
    const plasmaHaloDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 5.8),
      new THREE.MeshBasicMaterial({ map: plasmaTex, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    plasmaHaloDisc.rotation.y = Math.PI / 2;
    plasmaHaloDisc.position.set(fxW + 0.32, fyC, arcZ);
    this.starkSpinners.push({ obj: plasmaHaloDisc, rxSpin: 0.42 });

    const wallArcWrap = new THREE.Group();
    wallArcWrap.position.set(fxW + 0.08, fyC, arcZ);
    wallArcWrap.rotation.z = -Math.PI / 2;
    const wallArcMount = new THREE.Group();
    wallArcWrap.add(wallArcMount);
    g.add(plasmaHaloDisc, wallArcWrap);
    dynObjs.push(plasmaHaloDisc, wallArcWrap);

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

    // ★ v424: 작업대 중앙 원형 받침대 + 마크 85 나노테크 아크 원자로 복제 전시 (양옆 마크-85 헬멧 사이, 실내 -X 지향) ★
    const wbArcRiser = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.60, 0.06, 32), brushedAluMat);
    wbArcRiser.position.set(LAB_HW - 1.72, yF + 1.11, 7.0);
    const wbArcLed = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.012, 8, 36), cyanLedMat);
    wbArcLed.rotation.x = Math.PI / 2; wbArcLed.position.set(LAB_HW - 1.72, yF + 1.14, 7.0);
    g.add(wbArcRiser, wbArcLed);
    const wbMk85Mount = new THREE.Group();
    wbMk85Mount.position.set(LAB_HW - 1.72, yF + 1.14, 7.0);
    wbMk85Mount.rotation.y = -Math.PI / 2;
    g.add(wbMk85Mount);
    dynObjs.push(wbMk85Mount);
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
    buildReadableHoloPanel(3.4, 1.65, uiTex2, [LAB_HW - 0.85, yF + 2.32, 7.0], -Math.PI / 2);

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
    const arcWallL = new THREE.PointLight(0x74dcff, 210, 26, 2.0);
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

    // ── 11. ★ v424: 실물 3D 아크 원자로 2종 비동기 GLB 로드 & 중복 다운로드 없는 복제 배치 ★ ──
    const cloneStyledParts = (tpl, sharedMats, styleFn) => {
      const grp = new THREE.Group();
      for (const pt of tpl.parts) {
        let mat = sharedMats.get(pt.mat);
        if (!mat) {
          mat = styleFn(pt.mat, pt.role);
          sharedMats.set(pt.mat, mat);
        }
        const m = new THREE.Mesh(pt.geo, mat);
        m.name = pt.mesh.name;
        grp.add(m);
      }
      if (this.isMobile) this._optimizeMobileMaterials(grp);
      return grp;
    };
    const disposeTplUnusedMats = (tpl) => {
      if (!tpl) return;
      const done = new Set();
      tpl.parts.forEach((p) => { if (!done.has(p.mat)) { done.add(p.mat); try { p.mat.dispose(); } catch (_) {} } });
    };
    const M_SL = "/watchroom/models/";
    Promise.all([
      loadGlbLite(M_SL + "stark_arc_hp.glb?v=424", aniso).catch((err) => { console.error("stark_arc_hp load fail:", err); return null; }),
      loadGlbLite(M_SL + "stark_arc_mk85.glb?v=424", aniso).catch((err) => { console.error("stark_arc_mk85 load fail:", err); return null; }),
    ]).then(([hpTpl, mkTpl]) => {
      if (this.starklabGroup !== g || g.userData._disposed) {
        for (const tpl of [hpTpl, mkTpl]) {
          if (!tpl) continue;
          tpl.parts.forEach((p) => { try { p.geo.dispose(); p.mat.dispose(); } catch (_) {} });
          tpl.textures.forEach((t) => { try { t.dispose(); } catch (_) {} });
        }
        return;
      }
      if (hpTpl) {
        const hpMats = new Map();
        const styleHp = (src, role) => {
          if (role === "arc_glass") {
            return new THREE.MeshPhysicalMaterial({
              color: 0xa4ecff,
              emissive: 0x52dcff,
              emissiveIntensity: 1.55,
              transparent: true,
              opacity: 0.84,
              roughness: 0.08,
              metalness: 0.08,
              clearcoat: 1.0,
              clearcoatRoughness: 0.06,
              envMapIntensity: 1.75,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
          }
          if (role === "arc_core_light") {
            return new THREE.MeshStandardMaterial({
              color: 0xe2fbff,
              emissive: 0xa8f2ff,
              emissiveIntensity: 2.15,
              roughness: 0.12,
              metalness: 0.0,
              side: THREE.DoubleSide,
            });
          }
          if (role === "arc_net") {
            return new THREE.MeshStandardMaterial({
              map: src.map || null,
              color: 0xd0dce6,
              alphaTest: 0.42,
              roughness: 0.28,
              metalness: 0.88,
              envMapIntensity: 1.75,
              side: THREE.DoubleSide,
            });
          }
          return new THREE.MeshStandardMaterial({
            map: src.map || null,
            metalnessMap: src.metalnessMap || null,
            roughnessMap: src.roughnessMap || null,
            normalMap: src.normalMap || null,
            normalScale: new THREE.Vector2(0.85, 0.85),
            color: 0xf2f6fa,
            metalness: 1.0,
            roughness: 0.92,
            envMapIntensity: 1.95,
            side: THREE.DoubleSide,
          });
        };
        const gantryArcObj = cloneStyledParts(hpTpl, hpMats, styleHp);
        gantryArcObj.scale.setScalar(1.02);
        gantryArcMount.add(gantryArcObj);
        this.starkSpinners.push({ obj: gantryArcMount, ry: 0.34 });

        const wallArcObj = cloneStyledParts(hpTpl, hpMats, styleHp);
        wallArcObj.scale.set(2.55, 1.08, 2.55);
        wallArcMount.add(wallArcObj);
        this.starkSpinners.push({ obj: wallArcMount, ry: 0.18 });
        disposeTplUnusedMats(hpTpl);
      }
      if (mkTpl) {
        const mkMats = new Map();
        const styleMk = (src, role) => {
          if (role === "mk85_core") {
            return new THREE.MeshStandardMaterial({
              map: src.map || null,
              emissiveMap: src.emissiveMap || src.map || null,
              color: 0xc2f4ff,
              emissive: 0x56dcff,
              emissiveIntensity: 2.05,
              roughness: 0.10,
              metalness: 0.0,
              side: THREE.DoubleSide,
            });
          }
          if (role === "mk85_housing") {
            return new THREE.MeshPhysicalMaterial({
              map: src.map || null,
              metalnessMap: src.metalnessMap || null,
              roughnessMap: src.roughnessMap || null,
              color: 0xf4f7fb,
              metalness: 0.96,
              roughness: 0.82,
              clearcoat: 0.55,
              clearcoatRoughness: 0.14,
              envMapIntensity: 2.05,
              side: THREE.DoubleSide,
            });
          }
          if (role === "mk85_stand_gold") {
            return new THREE.MeshPhysicalMaterial({
              color: 0xd89d42,
              metalness: 0.96,
              roughness: 0.16,
              clearcoat: 0.85,
              clearcoatRoughness: 0.10,
              envMapIntensity: 2.15,
              side: THREE.DoubleSide,
            });
          }
          return new THREE.MeshStandardMaterial({
            color: src.color ? src.color.clone().multiplyScalar(1.35) : new THREE.Color(0x22262e),
            metalness: 0.88,
            roughness: 0.28,
            envMapIntensity: 1.55,
            side: THREE.DoubleSide,
          });
        };
        const deskMkObj = cloneStyledParts(mkTpl, mkMats, styleMk);
        deskMkObj.scale.setScalar(0.62);
        deskMk85Mount.add(deskMkObj);
        this.starkSpinners.push({ obj: deskMk85Mount, ry: 0.26 });

        const wbMkObj = cloneStyledParts(mkTpl, mkMats, styleMk);
        wbMkObj.scale.setScalar(0.94);
        wbMk85Mount.add(wbMkObj);
        disposeTplUnusedMats(mkTpl);
      }
    });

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
     ════════════════════════════════════════════════════════════════════════════ */;

  proto._buildJackRabbitArchitecture = function() {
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
    const dfAlb     = _pbrLoader.load(J + "diner_checker_albedo.webp?v=423");
    dfAlb.wrapS = dfAlb.wrapT = THREE.RepeatWrapping; dfAlb.repeat.set(14, 20); dfAlb.anisotropy = aniso; dfAlb.colorSpace = THREE.SRGBColorSpace;
    const dfRgh     = _pbrLoader.load(J + "diner_checker_rough.webp?v=423");
    dfRgh.wrapS = dfRgh.wrapT = THREE.RepeatWrapping; dfRgh.repeat.set(14, 20); dfRgh.anisotropy = aniso;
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
    const dinerFloorMat = new THREE.MeshPhysicalMaterial({
      map: dfAlb, roughnessMap: dfRgh, roughness: 0.88, color: 0xe6e0d8, metalness: 0.08,
      clearcoat: 0.68, clearcoatRoughness: 0.22, envMapIntensity: 1.25,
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

    // ── 5. ★ 실사 .glb 1959 캐딜락 엘도라도 비아리츠(4대) & 1957 쉐보레 벨에어 컨버터블(2대) 다이닝 부스 (6대 × 4석 = 24석) ★ ──
    //    3D Models: "1959 Cadillac El Dorado Biarritz" & "1957 Chevrolet Bel Air" by DisneyCars (Sketchfab, CC-BY-4.0)
    const formicaTex = _pbrLoader.load(J + "formica_aqua.webp?v=423");
    formicaTex.wrapS = formicaTex.wrapT = THREE.RepeatWrapping;
    formicaTex.repeat.set(2.2, 1.0);
    formicaTex.anisotropy = aniso;
    formicaTex.colorSpace = THREE.SRGBColorSpace;
    const formicaMat = new THREE.MeshPhysicalMaterial({
      map: formicaTex, color: 0xe6f6f0, roughness: 0.14, metalness: 0.04,
      clearcoat: 0.92, clearcoatRoughness: 0.08, envMapIntensity: 1.35,
    });
    const carpetInMat = new THREE.MeshStandardMaterial({ color: 0x171416, roughness: 0.92, metalness: 0.0 });
    const whitePipeMat = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.34, metalness: 0.06 });
    const whitewallMat = new THREE.MeshStandardMaterial({ color: 0xe2dcd0, roughness: 0.50, metalness: 0.02, side: THREE.DoubleSide });
    const bootCreamMat = new THREE.MeshPhysicalMaterial({
      normalMap: vnNrm, normalScale: new THREE.Vector2(0.28, 0.28),
      color: 0xe2d8c5, roughness: 0.62, metalness: 0.02, clearcoat: 0.16, clearcoatRoughness: 0.45,
    });
    const ketchupMat = new THREE.MeshPhysicalMaterial({ color: 0xc81c18, roughness: 0.22, clearcoat: 0.75 });
    const mustardMat = new THREE.MeshPhysicalMaterial({ color: 0xdda414, roughness: 0.24, clearcoat: 0.68 });
    const menuRedMat = new THREE.MeshPhysicalMaterial({ color: 0xa81b22, roughness: 0.28, clearcoat: 0.55 });
    const shakeGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xf6efe2, roughness: 0.12, metalness: 0.04, clearcoat: 1.0, envMapIntensity: 1.4,
    });
    const creamDomeMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.46 });
    const cherryMat = new THREE.MeshPhysicalMaterial({ color: 0xd61020, roughness: 0.12, clearcoat: 1.0 });

    const safeAddFloor = {
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    };
    const makeRadialTex = (w, h, stops) => {
      const cv = document.createElement("canvas");
      cv.width = w; cv.height = h;
      const c2 = cv.getContext("2d");
      const rg = c2.createRadialGradient(w * 0.5, h * 0.5, w * 0.06, w * 0.5, h * 0.5, w * 0.49);
      for (const [t, col] of stops) rg.addColorStop(t, col);
      c2.fillStyle = rg;
      c2.fillRect(0, 0, w, h);
      const tx = new THREE.CanvasTexture(cv);
      tx.needsUpdate = true;
      return tx;
    };
    const carAoMat = new THREE.MeshBasicMaterial({
      map: makeRadialTex(128, 256, [[0, "rgba(0,0,0,0.92)"], [0.58, "rgba(0,0,0,0.68)"], [1, "rgba(0,0,0,0)"]]),
      transparent: true, depthWrite: false, opacity: 0.94,
    });
    const headPoolMat = new THREE.MeshBasicMaterial({
      map: makeRadialTex(128, 128, [[0, "rgba(255,228,170,0.34)"], [0.48, "rgba(255,204,132,0.13)"], [1, "rgba(255,190,110,0)"]]),
      ...safeAddFloor,
    });
    const tailPoolMat = new THREE.MeshBasicMaterial({
      map: makeRadialTex(128, 128, [[0, "rgba(255,44,36,0.30)"], [0.52, "rgba(210,20,24,0.10)"], [1, "rgba(180,10,16,0)"]]),
      ...safeAddFloor,
    });
    this.wonderFadeMats.push(
      { m: headPoolMat, base: 1.0, kind: "jackrabbit" },
      { m: tailPoolMat, base: 1.0, kind: "jackrabbit" },
    );

    // 차량 내부 다이닝 부스 공유 지오메트리 (폭 1.36m — 캐딜락 1.44m · 벨에어 1.54m 실내 도어 내부 완벽 수납)
    const inW = 1.36;
    const rearCushGeo = makeBeveledPadGeo(inW, 0.47, 0.16, 0.09, 0.036, 10);
    const rearRollGeo = new THREE.CylinderGeometry(0.072, 0.072, inW - 0.06, 14); rearRollGeo.rotateZ(Math.PI * 0.5);
    const rearBackGeo = makeBeveledPadGeo(inW, 0.145, 0.43, 0.08, 0.034, 10);
    const frontCushGeo = makeBeveledPadGeo(inW, 0.43, 0.16, 0.09, 0.036, 10);
    const frontBackGeo = makeBeveledPadGeo(inW, 0.13, 0.39, 0.08, 0.032, 10);
    const topPipeGeo = new THREE.CylinderGeometry(0.022, 0.022, inW - 0.04, 10); topPipeGeo.rotateZ(Math.PI * 0.5);
    const tblTopGeo = makeBeveledPadGeo(1.20, 0.50, 0.048, 0.14, 0.012, 12);
    const tblBandGeo = makeBeveledPadGeo(1.236, 0.536, 0.036, 0.15, 0.008, 12);
    const shakeGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.040, 0.0), new THREE.Vector2(0.040, 0.014),
      new THREE.Vector2(0.016, 0.026), new THREE.Vector2(0.018, 0.052),
      new THREE.Vector2(0.049, 0.178), new THREE.Vector2(0.052, 0.192), new THREE.Vector2(0.0, 0.192),
    ], 14);
    const bootGeo = new THREE.CapsuleGeometry(0.16, 1.24, 10, 18); bootGeo.rotateZ(Math.PI * 0.5);
    const vinylMatCache = new Map();
    const getBoothVinylMat = (hex) => {
      if (vinylMatCache.has(hex)) return vinylMatCache.get(hex);
      const m = new THREE.MeshPhysicalMaterial({
        color: hex, normalMap: vnNrm, normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: vnRgh, roughness: 0.44, metalness: 0.03,
        clearcoat: 0.36, clearcoatRoughness: 0.28, envMapIntensity: 1.05,
      });
      vinylMatCache.set(hex, m);
      return m;
    };

    const booths = Array.isArray(JACKRABBIT_CAR_BOOTHS) ? JACKRABBIT_CAR_BOOTHS : [];
    const boothGroups = [];
    for (const b of booths) {
      const cg = new THREE.Group();
      cg.position.set(b.cx, yF, b.cz);
      cg.rotation.y = b.rotY;
      const isBel = b.model === "belair";
      const vMat = getBoothVinylMat(b.vinyl);

      // 접지 그림자(AO) + 바닥 전조등·후미등 부드러운 반사광 풀
      const ao = new THREE.Mesh(new THREE.PlaneGeometry(2.85, isBel ? 6.15 : 6.55), carAoMat);
      ao.rotation.x = -Math.PI * 0.5; ao.position.y = 0.012;
      const hPool = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 3.6), headPoolMat);
      hPool.rotation.x = -Math.PI * 0.5; hPool.position.set(0, 0.017, isBel ? -4.05 : -4.25);
      const tPool = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.2), tailPoolMat);
      tPool.rotation.x = -Math.PI * 0.5; tPool.position.set(0, 0.017, isBel ? 3.45 : 3.65);
      cg.add(ao, hPool, tPool);

      // 어두운 카펫 실내 바닥판
      const floorPan = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.06, 1.72), carpetInMat);
      floorPan.position.set(0, 0.29, 0.08);
      cg.add(floorPan);

      // 마주 보는 턱앤롤 주름 비닐 다이닝 벤치 2열 (뒷벤치 z=+0.60 스크린 정면 / 앞벤치 z=-0.49 마주 보기)
      const rCush = new THREE.Mesh(rearCushGeo, vMat); rCush.position.set(0, 0.39, 0.62);
      const rRoll = new THREE.Mesh(rearRollGeo, vMat); rRoll.position.set(0, 0.47, 0.39);
      const rBack = new THREE.Mesh(rearBackGeo, vMat); rBack.position.set(0, 0.50, 0.84); rBack.rotation.x = -0.15;
      const rPipe = new THREE.Mesh(topPipeGeo, whitePipeMat); rPipe.position.set(0, 0.925, 0.905);
      const rBase = new THREE.Mesh(new THREE.BoxGeometry(inW - 0.04, 0.14, 0.42), carpetInMat); rBase.position.set(0, 0.34, 0.63);

      const fCush = new THREE.Mesh(frontCushGeo, vMat); fCush.position.set(0, 0.39, -0.50);
      const fRoll = new THREE.Mesh(rearRollGeo, vMat); fRoll.position.set(0, 0.47, -0.29);
      const fBack = new THREE.Mesh(frontBackGeo, vMat); fBack.position.set(0, 0.50, -0.71); fBack.rotation.x = 0.14;
      const fPipe = new THREE.Mesh(topPipeGeo, whitePipeMat); fPipe.position.set(0, 0.885, -0.765);
      const fBase = new THREE.Mesh(new THREE.BoxGeometry(inW - 0.04, 0.14, 0.38), carpetInMat); fBase.position.set(0, 0.34, -0.51);
      cg.add(rCush, rRoll, rBack, rPipe, rBase, fCush, fRoll, fBack, fPipe, fBase);

      // 접힌 크림 비닐 컨버터블 소프트탑 부트 (뒷벤치 바로 뒤 + 벨에어 컷 엣지 마감)
      const boot = new THREE.Mesh(bootGeo, bootCreamMat);
      boot.scale.set(isBel ? 1.02 : 1.06, isBel ? 0.58 : 0.52, 1.25);
      boot.position.set(0, isBel ? 0.995 : 0.925, isBel ? 1.07 : 1.12);
      const bootBar = new THREE.Mesh(new THREE.BoxGeometry(isBel ? 1.58 : 1.62, 0.032, 0.04), chromeMat);
      bootBar.position.set(0, isBel ? 0.985 : 0.915, isBel ? 0.92 : 0.97);
      cg.add(boot, bootBar);

      if (isBel) {
        // 1957 벨에어 컨버터블 도어 상단 크롬 벨트라인 & 앞유리 헤더 림 마감
        for (const sx of [-1, 1]) {
          const sill = new THREE.Mesh(new THREE.CapsuleGeometry(0.030, 1.66, 6, 10), chromeMat);
          sill.rotation.x = Math.PI * 0.5;
          sill.position.set(sx * 0.875, 0.972, 0.14);
          const capIn = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 1.66), vMat);
          capIn.position.set(sx * 0.805, 0.945, 0.14);
          cg.add(sill, capIn);
        }
        const wsArc = makeTubeCurveGeo([
          [-0.84, 1.295, -0.60], [-0.46, 1.338, -0.71], [0, 1.352, -0.74], [0.46, 1.338, -0.71], [0.84, 1.295, -0.60],
        ], 0.024, 24, 10);
        cg.add(new THREE.Mesh(wsArc, chromeMat));
      }

      // 중앙 터콰이즈 포마이카 & 이중 크롬 림 다이닝 테이블 + 50s 소품 (케첩·머스터드·냅킨·메뉴·밀크셰이크 2잔)
      const tz = 0.06;
      const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.16, 0.04, 14), chromeMat); pedBase.position.set(0, 0.33, tz);
      const pedPole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.44, 12), chromeMat); pedPole.position.set(0, 0.55, tz);
      const tTop = new THREE.Mesh(tblTopGeo, formicaMat); tTop.position.set(0, 0.755, tz);
      const tBand = new THREE.Mesh(tblBandGeo, chromeMat); tBand.position.set(0, 0.761, tz);
      const ketchup = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.031, 0.19, 10), ketchupMat); ketchup.position.set(-0.43, 0.895, tz + 0.02);
      const mustard = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.029, 0.175, 10), mustardMat); mustard.position.set(-0.34, 0.888, tz - 0.06);
      const napkin = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.145, 0.068), chromeMat); napkin.position.set(-0.48, 0.875, tz - 0.09);
      const menu = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.23), menuRedMat); menu.position.set(0.03, 0.808, tz + 0.04); menu.rotation.y = 0.22;
      cg.add(pedBase, pedPole, tTop, tBand, ketchup, mustard, napkin, menu);
      for (const [mx, mz, tiltZ] of [[0.32, tz + 0.08, -0.18], [0.22, tz - 0.09, 0.16]]) {
        const gl = new THREE.Mesh(shakeGeo, shakeGlassMat); gl.position.set(mx, 0.802, mz);
        const wh = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), creamDomeMat); wh.position.set(mx, 0.985, mz);
        const ch = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), cherryMat); ch.position.set(mx, 1.032, mz);
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.15, 6), neonRedBarMat); st.position.set(mx - tiltZ * 0.10, 1.025, mz); st.rotation.z = tiltZ;
        cg.add(gl, wh, ch, st);
      }

      // 50s 클래식 화이트월 타이어 링 (각 GLB 실측 축·외곽면 기준)
      const axF = isBel ? -1.772 : -1.983;
      const axR = isBel ?  1.355 :  1.331;
      const wRad = isBel ? 0.321 : 0.286;
      const wOutX = isBel ? 0.942 : 1.008;
      const wwGeo = new THREE.RingGeometry(wRad * 0.56, wRad * 0.77, 28);
      for (const wz of [axF, axR]) {
        for (const sx of [-1, 1]) {
          const ww = new THREE.Mesh(wwGeo, whitewallMat);
          ww.rotation.y = sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          ww.position.set(sx * wOutX, wRad + 0.01, wz);
          cg.add(ww);
        }
      }

      g.add(cg);
      dynObjs.push(cg);
      boothGroups.push({ b, cg });
    }

    // 비동기 병렬 GLB 로드 (같은 차종은 geometry/texture 공유 -> VRAM 최소화, 테마 이탈 시 안전 해제)
    const styleGlbCar = (tpl, b, sharedMats) => {
      const cloneRoot = new THREE.Group();
      const paintMat = new THREE.MeshPhysicalMaterial({
        color: b.paint, roughness: 0.14, metalness: 0.56,
        clearcoat: 1.0, clearcoatRoughness: 0.04, reflectivity: 0.98,
        envMapIntensity: 2.05, side: THREE.DoubleSide,
      });
      for (const pt of tpl.parts) {
        const role = pt.role;
        let mat;
        if (role === "body_paint") {
          mat = paintMat;
        } else if (sharedMats.has(pt.mat)) {
          mat = sharedMats.get(pt.mat);
        } else {
          const src = pt.mat;
          if (role === "chrome") {
            mat = new THREE.MeshPhysicalMaterial({
              color: 0xf0f4f8, roughness: 0.08, metalness: 0.98,
              clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 2.25, side: THREE.DoubleSide,
            });
          } else if (role === "accent_trim") {
            mat = new THREE.MeshPhysicalMaterial({
              color: 0xe6e9ee, roughness: 0.16, metalness: 0.90,
              clearcoat: 0.75, clearcoatRoughness: 0.08, envMapIntensity: 1.95, side: THREE.DoubleSide,
            });
          } else if (role === "hubcap") {
            mat = new THREE.MeshPhysicalMaterial({
              map: src.map || null, color: 0xecf1f5, roughness: 0.15, metalness: 0.94,
              clearcoat: 0.85, envMapIntensity: 2.1, side: THREE.DoubleSide,
            });
          } else if (role === "trim_det") {
            mat = new THREE.MeshPhysicalMaterial({
              map: src.map || null, color: 0xeaeef2, roughness: 0.22, metalness: 0.76,
              clearcoat: 0.7, envMapIntensity: 1.75, side: THREE.DoubleSide,
            });
          } else if (role === "windshield") {
            mat = new THREE.MeshPhysicalMaterial({
              color: 0xdaf0ff, roughness: 0.04, metalness: 0.08, clearcoat: 1.0,
              transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 2.0, side: THREE.DoubleSide,
            });
          } else if (role === "glass_dark") {
            mat = new THREE.MeshPhysicalMaterial({
              color: 0x0c1016, roughness: 0.08, metalness: 0.12,
              transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide,
            });
          } else if (role === "headlight") {
            mat = new THREE.MeshStandardMaterial({
              map: src.map || null, color: 0xfff8e6, emissive: 0xffe4a6, emissiveIntensity: 1.85,
              roughness: 0.10, metalness: 0.15, side: THREE.DoubleSide,
            });
            this.wonderFadeMats.push({ m: mat, base: 1.0, baseEmissive: 1.85, keepOpaque: true, kind: "jackrabbit" });
          } else if (role === "taillight") {
            mat = new THREE.MeshStandardMaterial({
              map: src.map || null, color: 0xcc1818, emissive: 0xf2241c, emissiveIntensity: 1.65,
              roughness: 0.16, metalness: 0.12, side: THREE.DoubleSide,
            });
            this.wonderFadeMats.push({ m: mat, base: 1.0, baseEmissive: 1.65, keepOpaque: true, kind: "jackrabbit" });
          } else if (role === "tire") {
            mat = new THREE.MeshStandardMaterial({
              color: 0x18191d, roughness: 0.85, metalness: 0.02, envMapIntensity: 0.42, side: THREE.DoubleSide,
            });
          } else if (role === "interior") {
            mat = new THREE.MeshStandardMaterial({
              map: src.map || null, color: 0xc2c0ba, roughness: 0.64, metalness: 0.05, envMapIntensity: 0.65, side: THREE.DoubleSide,
            });
          } else if (role === "int_accent") {
            mat = new THREE.MeshStandardMaterial({
              color: 0xddd7c9, roughness: 0.48, metalness: 0.08, envMapIntensity: 0.78, side: THREE.DoubleSide,
            });
          } else {
            mat = new THREE.MeshStandardMaterial({
              color: 0x16171b, roughness: 0.80, metalness: 0.16, envMapIntensity: 0.45, side: THREE.DoubleSide,
            });
          }
          sharedMats.set(src, mat);
        }
        const m = new THREE.Mesh(pt.geo, mat);
        m.name = pt.mesh.name;
        cloneRoot.add(m);
      }
      if (this.isMobile) this._optimizeMobileMaterials(cloneRoot);
      return cloneRoot;
    };

    const M = "/watchroom/models/";
    Promise.all([
      loadGlbLite(M + "cadillac59.glb?v=423", aniso).catch((err) => { console.error("cadillac59 load fail:", err); return null; }),
      loadGlbLite(M + "belair57_conv.glb?v=423", aniso).catch((err) => { console.error("belair57 load fail:", err); return null; }),
    ]).then(([cadTpl, belTpl]) => {
      if (this.jackrabbitGroup !== g || g.userData._disposed) {
        for (const tpl of [cadTpl, belTpl]) {
          if (!tpl) continue;
          tpl.parts.forEach((p) => { try { p.geo.dispose(); p.mat.dispose(); } catch (_) {} });
          tpl.textures.forEach((t) => { try { t.dispose(); } catch (_) {} });
        }
        return;
      }
      const cadShared = new Map();
      const belShared = new Map();
      for (const { b, cg } of boothGroups) {
        const tpl = (b.model === "belair") ? (belTpl || cadTpl) : (cadTpl || belTpl);
        const sm = (tpl === belTpl) ? belShared : cadShared;
        if (!tpl) continue;
        cg.add(styleGlbCar(tpl, b, sm));
      }
      // 템플릿용 미사용 임시 머티리얼 정리 (텍스처는 sharedMats가 이어받아 유지)
      for (const tpl of [cadTpl, belTpl]) {
        if (!tpl) continue;
        const done = new Set();
        tpl.parts.forEach((p) => { if (!done.has(p.mat)) { done.add(p.mat); try { p.mat.dispose(); } catch (_) {} } });
      }
    });

    // ── 5B. 다이너 현장감 디테일: 월리처 주크박스 + 액자 포스터 4점 (바닥 칵테일 테이블·빨간 의자 제거 -> 차량 6대 전용 24석) ──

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

  /* ── 신 맵 9: 안녕, 용문객잔 (不散 · 복화대희원 福和大戲院 2003 — 실사 3D 출구·입구 건축!) ── */;

  proto._buildDragonInnArchitecture = function() {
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

  /* ── 신 맵 10: 몰소프트 (1988 실사 코닥 35mm 석양 아트리움 — 극장 구조 0%, 만화 느낌 0%!) ── */;

  proto._buildSphereArchitecture = function() {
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

  /** 43채널 음향 배치와 시각적으로 일치하는 실사 3D 상영관 스피커 (텍스처 폴리우레아 인클로저 + 타공 그릴/우퍼/혼 + 뒷벽 간판 비겹침 배치) */;

  /* ── v427: 박 사장 저택 (기생충 · 실사 사진/포토스캔 PBR · 글로벌 월드UV · 밀폐형 계단 · 오후/폭우) ── */
  proto._buildParasiteArchitecture = function() {
    const g = new THREE.Group();
    const yF = LOUNGE_FLOOR_Y; // 10.20m
    const H  = 4.95;           // 영화 비례 낮고 와이드한 수평 천장 (15.15m)
    const xL = -11.80;         // 좌측 파노라마 통유리
    const xM =   9.40;         // 우측 광택 대리석 갤러리 시작선
    const xR =  12.35;         // 우측 부유 석재 벽면
    const zF = -12.80;         // 정면 아트월 / 매립 스크린 벽체
    const zB =  11.20;         // 후면 대나무 중정 & 거친 현무암 벽체
    const aniso = Math.max(this.maxAniso || 4, 8);
    const P = "/watchroom/textures/parasite/";
    const C = "/watchroom/textures/cinema/";
    const dynObjs = [];

    const loadTex = (url, rx = 1, ry = 1, isColor = true, clampEdge = false) => {
      const t = _pbrLoader.load(url);
      t.wrapS = t.wrapT = clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.anisotropy = aniso;
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const loadP = (fn, rx = 1, ry = 1, isColor = true, clampEdge = false) =>
      loadTex(P + fn + "?v=427", rx, ry, isColor, clampEdge);

    // 모든 벽·슬래브·패널의 텍스처 타일 크기를 글로벌 월드 미터 좌표에 1:1 고정 (찌그러짐·늘어짐 원천 제거!)
    const addWBox = (w, h, d, mat, x, y, z, tileU = 1, tileV = 1, parent = g, offY = 0) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      const pos = geo.attributes.position;
      const nrm = geo.attributes.normal;
      const uv  = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i) + x;
        const wy = pos.getY(i) + (y - yF) + offY;
        const wz = pos.getZ(i) + z;
        const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i)), az = Math.abs(nrm.getZ(i));
        if (ay >= ax && ay >= az)      uv.setXY(i, wx / tileU, wz / tileV);
        else if (ax >= ay && ax >= az) uv.setXY(i, wz / tileU, wy / tileV);
        else                           uv.setXY(i, wx / tileU, wy / tileV);
      }
      uv.needsUpdate = true;
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      parent.add(m);
      return m;
    };

    let _seed = 20190530;
    const sRand = () => { _seed = (Math.imul(_seed, 1664525) + 1013904223) >>> 0; return _seed / 4294967296; };

    // ── 1. 포토스캔 & 실사 사진 기반 PBR 재질 (어둡고 묵직한 건축 명암비) ──
    const walnutFloorMat = new THREE.MeshPhysicalMaterial({
      map: loadP("walnut_floor_albedo.webp", 1, 1, true),
      normalMap: loadP("walnut_floor_normal.webp", 1, 1, false),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: loadP("walnut_floor_rough.webp", 1, 1, false),
      color: 0xffffff, roughness: 0.72, metalness: 0.04,
      clearcoat: 0.52, clearcoatRoughness: 0.24, envMapIntensity: 1.25,
    });
    const walnutPanelMat = new THREE.MeshPhysicalMaterial({
      map: loadP("walnut_panel_albedo.webp", 1, 1, true),
      normalMap: loadP("walnut_panel_normal.webp", 1, 1, false),
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: loadP("walnut_panel_rough.webp", 1, 1, false),
      color: 0xffffff, roughness: 0.68, metalness: 0.04,
      clearcoat: 0.22, clearcoatRoughness: 0.34, envMapIntensity: 0.92,
    });
    const darkWalnutMat = new THREE.MeshStandardMaterial({
      map: loadP("walnut_panel_albedo.webp", 1, 1, true),
      color: 0x4b3b32, roughness: 0.58, metalness: 0.04, envMapIntensity: 0.55,
    });
    const stoneSlabMat = new THREE.MeshStandardMaterial({
      map: loadP("stone_tile_albedo.webp", 1, 1, true),
      normalMap: loadP("stone_tile_normal.webp", 1, 1, false),
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: loadP("stone_tile_rough.webp", 1, 1, false),
      color: 0x8e928e, roughness: 0.92, metalness: 0.05, envMapIntensity: 0.58,
    });
    const stoneDarkRecessMat = new THREE.MeshStandardMaterial({
      map: loadP("stone_tile_albedo.webp", 1, 1, true),
      normalMap: loadP("stone_tile_normal.webp", 1, 1, false),
      normalScale: new THREE.Vector2(0.75, 0.75),
      color: 0x3b3f3d, roughness: 0.92, metalness: 0.06, envMapIntensity: 0.35,
    });
    const basaltWallMat = new THREE.MeshStandardMaterial({
      map: loadP("basalt_wall_albedo.webp", 1, 1, true),
      normalMap: loadP("basalt_wall_normal.webp", 1, 1, false),
      normalScale: new THREE.Vector2(1.85, 1.85),
      color: 0xb6b8ba, roughness: 0.94, metalness: 0.04, envMapIntensity: 0.42,
    });
    const marbleMat = new THREE.MeshPhysicalMaterial({
      map: loadP("marble_albedo.webp", 1, 1, true),
      roughnessMap: loadP("marble_rough.webp", 1, 1, false),
      color: 0xc2c6c1, roughness: 0.44, metalness: 0.04,
      clearcoat: 0.92, clearcoatRoughness: 0.10, envMapIntensity: 1.55,
    });
    const ceilConcMat = new THREE.MeshStandardMaterial({
      map: loadP("stone_tile_albedo.webp", 1, 1, true),
      color: 0x3a3d3f, roughness: 0.92, metalness: 0.04, envMapIntensity: 0.32,
    });
    const blackSteelMat = new THREE.MeshStandardMaterial({
      color: 0x0c0e10, roughness: 0.28, metalness: 0.88, envMapIntensity: 1.15,
    });
    const brushedMetalAlb = loadTex(C + "brushed_metal_albedo.webp", 1, 2, true);
    const brushedMetalNrm = loadTex(C + "brushed_metal_normal.webp", 1, 2, false);
    const brushedMetalRgh = loadTex(C + "brushed_metal_rough.webp",  1, 2, false);
    const stainlessMat = new THREE.MeshPhysicalMaterial({
      map: brushedMetalAlb, normalMap: brushedMetalNrm, normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: brushedMetalRgh, color: 0x8f969a, roughness: 0.42, metalness: 0.92,
      clearcoat: 0.18, envMapIntensity: 1.45,
    });
    const chromeMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8e0e6, roughness: 0.09, metalness: 0.98,
      clearcoat: 0.85, clearcoatRoughness: 0.05, envMapIntensity: 1.95,
    });
    const brushedBrassMat = new THREE.MeshPhysicalMaterial({
      map: brushedMetalAlb, roughnessMap: brushedMetalRgh,
      color: 0xb89252, roughness: 0.32, metalness: 0.95,
      clearcoat: 0.38, clearcoatRoughness: 0.18, envMapIntensity: 1.65,
    });
    const sofaMat = new THREE.MeshStandardMaterial({
      map: loadP("sofa_fabric_albedo.webp", 2.0, 2.0, true),
      normalMap: loadP("sofa_fabric_normal.webp", 3.6, 3.6, false),
      normalScale: new THREE.Vector2(0.75, 0.75),
      color: 0xd6dfe6, roughness: 0.92, metalness: 0.02, envMapIntensity: 0.42,
    });
    const velvetChairMat = new THREE.MeshStandardMaterial({
      map: loadP("sofa_fabric_albedo.webp", 1.8, 1.8, true),
      normalMap: loadP("sofa_fabric_normal.webp", 3.4, 3.4, false),
      normalScale: new THREE.Vector2(0.65, 0.65),
      color: 0x1b2b2e, roughness: 0.88, metalness: 0.03, envMapIntensity: 0.38,
    });
    const clearGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd4eaf0, transparent: true, opacity: 0.08,
      roughness: 0.03, metalness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.02,
      envMapIntensity: 1.75, depthWrite: false, side: THREE.DoubleSide,
    });
    const smokedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x182224, transparent: true, opacity: 0.30,
      roughness: 0.05, metalness: 0.14, clearcoat: 1.0,
      envMapIntensity: 1.55, depthWrite: false, side: THREE.DoubleSide,
    });
    const warmCoveMat = new THREE.MeshStandardMaterial({
      color: 0xffe2b4, emissive: 0xffae52, emissiveIntensity: 1.55, roughness: 0.25,
    });
    const warmSpotMat = new THREE.MeshBasicMaterial({ color: 0xffeed2 });
    const bathGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff4e0 });
    const morseMat = new THREE.MeshStandardMaterial({
      color: 0xffe4b8, emissive: 0xffb252, emissiveIntensity: 1.65, roughness: 0.22,
    });
    const aoBoxMat = new THREE.MeshBasicMaterial({
      map: loadP("ao_box.webp", 1, 1, false, true),
      transparent: true, opacity: 0.72, depthWrite: false,
    });
    const aoEdgeMat = new THREE.MeshBasicMaterial({
      map: loadP("ao_edge.webp", 1, 1, false, true),
      transparent: true, opacity: 0.56, depthWrite: false,
    });
    const warmGrazeTex = loadP("warm_graze.webp", 1, 1, true, true);
    const warmGrazeMat = new THREE.MeshBasicMaterial({
      map: warmGrazeTex, color: 0xffc882, transparent: true, opacity: 0.44,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const addAoBox = (x, y, z, w, d, op = 0.72) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), op === 0.72 ? aoBoxMat : aoBoxMat.clone());
      if (op !== 0.72) m.material.opacity = op;
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, y + 0.008, z);
      g.add(m); dynObjs.push(m);
    };
    const addAoStripFloor = (x, y, z, len, depth, rotZ = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, depth), aoEdgeMat);
      m.rotation.set(-Math.PI / 2, 0, rotZ);
      m.position.set(x, y + 0.009, z);
      g.add(m); dynObjs.push(m);
    };
    const addGraze = (x, y, z, w, h, ry = 0, rz = 0, op = 0.44) => {
      const mat = op === 0.44 ? warmGrazeMat : new THREE.MeshBasicMaterial({
        map: warmGrazeTex, color: 0xffb868, transparent: true, opacity: op,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      if (op !== 0.44) this.wonderFadeMats.push({ m: mat, base: op, kind: "parasite" });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x, y, z);
      m.rotation.set(0, ry, rz);
      g.add(m); dynObjs.push(m);
    };
    this.wonderFadeMats.push(
      { m: warmCoveMat,  base: 1.0, baseEmissive: 1.55, kind: "parasite", keepOpaque: true },
      { m: morseMat,     base: 1.0, baseEmissive: 1.65, kind: "parasite", keepOpaque: true },
      { m: warmGrazeMat, base: 0.44, kind: "parasite" },
    );

    // ── 2. 야외 대기 스카이돔 (고측창 · 정원 상부용 차분한 오버캐스트 톤 + 폭우 번개) ──
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uTop:   { value: new THREE.Color(0x2d4e72) },
        uHoriz: { value: new THREE.Color(0x7c9cb8) },
        uBot:   { value: new THREE.Color(0x111a14) },
        uFlash: { value: 0.0 },
        uFade:  { value: 1.0 },
      },
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vD;
        uniform vec3 uTop, uHoriz, uBot;
        uniform float uFlash, uFade;
        void main(){
          float h = vD.y;
          vec3 col = h >= 0.0
            ? mix(uHoriz, uTop, pow(clamp(h * 1.5, 0.0, 1.0), 0.72))
            : mix(uHoriz * 0.4, uBot, clamp(-h * 3.0, 0.0, 1.0));
          col += vec3(0.55, 0.72, 0.96) * uFlash * smoothstep(-0.05, 0.55, h);
          gl_FragColor = vec4(col * uFade, 1.0);
        }`,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 20), skyMat);
    skyDome.position.set(0, yF + 2, 0);
    g.add(skyDome); dynObjs.push(skyDome);
    this.wonderFadeMats.push({ m: skyMat, base: 1.0, kind: "parasite" });

    // ── 3. 거실 바닥 · 낮은 와이드 천장 슬래브 · 완벽한 지붕 차광(하늘 틈새 0%) ──
    const livW = xM - xL;          // 21.2m
    const livCX = (xL + xM) * 0.5; // -1.2m
    const livD = zB - zF;          // 24.0m
    const livCZ = (zF + zB) * 0.5; // -0.8m

    // 거실 광택 짙은 아메리칸 월넛 마루 (3.2m 글로벌 실측 타일!)
    addWBox(livW + 0.16, 0.36, livD + 0.16, walnutFloorMat, livCX, yF - 0.18, livCZ, 3.2, 3.2);
    // 정면 스피커 · 스크린 하단 화이트 혼드 마블 커브
    addWBox(livW, 0.14, 2.22, marbleMat, livCX, yF + 0.07, zF + 1.11, 2.8, 2.8);
    // 후면 대나무 중정 창가 화이트 마블 실 커브
    addWBox(9.2, 0.14, 0.96, marbleMat, 0.30, yF + 0.07, zB - 0.48, 2.8, 2.8);
    // 바닥 경계 AO 음영 띠
    addAoStripFloor(livCX, yF, zF + 2.48, livW, 0.56, 0);
    addAoStripFloor(xM - 0.32, yF, livCZ, livD, 0.64, Math.PI / 2);
    addAoStripFloor(livCX, yF, zB - 0.28, livW, 0.56, Math.PI);

    // 차가운 정원 자연광 / 대나무 반사광의 절제된 마루 쉬머
    const makeWashTex = (c0, c1) => makeCanvasTex(256, (ctx, w, h) => {
      const gr = ctx.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0.0, c0); gr.addColorStop(0.55, c1); gr.addColorStop(1.0, "rgba(0,0,0,0)");
      ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
    }, { repeat: [1, 1], color: true, aniso: 2 });
    const lawnFloorWashMat = new THREE.MeshBasicMaterial({
      map: makeWashTex("rgba(98,162,226,0.18)", "rgba(74,132,196,0.05)"),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const lawnFloorWash = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 21.5), lawnFloorWashMat);
    lawnFloorWash.rotation.x = -Math.PI / 2;
    lawnFloorWash.position.set(xL + 4.45, yF + 0.011, -0.8);
    const bamFloorWashMat = new THREE.MeshBasicMaterial({
      map: makeWashTex("rgba(176,222,148,0.16)", "rgba(120,182,102,0.04)"),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const bamFloorWash = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 8.2), bamFloorWashMat);
    bamFloorWash.rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
    bamFloorWash.position.set(0.30, yF + 0.012, zB - 3.6);
    g.add(lawnFloorWash, bamFloorWash);
    dynObjs.push(lawnFloorWash, bamFloorWash);
    this.wonderFadeMats.push(
      { m: lawnFloorWashMat, base: 1.0, kind: "parasite" },
      { m: bamFloorWashMat,  base: 1.0, kind: "parasite" },
    );

    // 지붕 2분할 차광 슬래브 (대나무 중정 상단만 제외하고 실내·계단실·주방·욕실 100% 암막 밀폐!)
    addBox(22.6, 0.42, 25.0, ceilConcMat, -1.1, yF + H + 0.28, -0.75);
    addBox(12.8, 0.42, 30.8, ceilConcMat, 15.6, yF + H + 0.28,  1.95);
    // 거실 부유형 매트 다크 콘크리트 드롭 천장 + 둘레 다크 월넛 소핏 + 은은한 호박색 간접 코브
    addWBox(livW - 1.4, 0.20, livD - 1.3, ceilConcMat, livCX, yF + H - 0.10, livCZ, 3.6, 3.6);
    addWBox(0.92, 0.16, livD + 0.2, walnutPanelMat, xL + 0.46, yF + H - 0.05, livCZ, 2.2, 2.2);
    addWBox(3.85, 0.16, livD + 0.2, walnutPanelMat, xM + 1.05, yF + H - 0.04, livCZ, 2.2, 2.2);
    addWBox(livW + 4.2, 0.16, 0.88, walnutPanelMat, 0.2, yF + H - 0.05, zF + 0.44, 2.2, 2.2);
    addWBox(livW + 3.2, 0.16, 0.88, walnutPanelMat, -0.2, yF + H - 0.05, zB - 0.44, 2.2, 2.2);
    addBox(0.06, 0.035, livD - 1.8, warmCoveMat, xL + 0.72, yF + H + 0.02, livCZ);
    addBox(0.06, 0.035, livD - 1.8, warmCoveMat, xM - 0.72, yF + H + 0.02, livCZ);
    addBox(livW - 1.8, 0.035, 0.06, warmCoveMat, livCX, yF + H + 0.02, zF + 0.68);
    // 천장 슬림 매립 블랙 리니어 채널 2열 + 트윈 짐벌 다운라이트
    for (const cx of [-4.6, 2.8]) {
      addBox(0.28, 0.06, livD - 2.4, blackSteelMat, cx, yF + H - 0.19, livCZ);
      for (const sz of [-8.8, -3.6, 1.6, 6.8]) {
        addBox(0.20, 0.025, 0.56, brushedBrassMat, cx, yF + H - 0.215, sz);
        addBox(0.11, 0.02, 0.14, warmSpotMat, cx, yF + H - 0.228, sz - 0.12);
        addBox(0.11, 0.02, 0.14, warmSpotMat, cx, yF + H - 0.228, sz + 0.12);
      }
    }

    // ── 4. 정면 아트월 (z = -12.80m) — 16:9 매립 스크린 + 실사 사진 전면 월넛 3웨이 스피커 2기 ──
    const scW = SCREEN_PARASITE.w; // 7.80m
    const scH = SCREEN_PARASITE.h; // 4.39m
    const scY = SCREEN_PARASITE.y; // 12.68m
    const scZ = SCREEN_PARASITE.z; // -12.32m
    const sWL = (-scW * 0.5) - xL;
    const sWR = xM - (scW * 0.5);
    addWBox(sWL, H, 0.52, stoneSlabMat, xL + sWL * 0.5, yF + H * 0.5, zF, 3.2, 2.55);
    addWBox(sWR, H, 0.52, stoneSlabMat, scW * 0.5 + sWR * 0.5, yF + H * 0.5, zF, 3.2, 2.55);
    const botGap = (scY - scH * 0.5) - yF;
    if (botGap > 0.02) addWBox(scW + 0.3, botGap, 0.52, stoneSlabMat, 0, yF + botGap * 0.5, zF, 3.2, 2.55);
    const topGap = (yF + H) - (scY + scH * 0.5);
    if (topGap > 0.02) addWBox(scW + 0.3, topGap, 0.52, stoneSlabMat, 0, scY + scH * 0.5 + topGap * 0.5, zF, 3.2, 2.55);
    // 매립 블랙 섀도우 프레임 (백킹 z=-12.78로 스크린 z=-12.32와 0.46m 이격!)
    addBox(scW + 0.30, scH + 0.26, 0.10, blackSteelMat, 0, scY, scZ - 0.46);
    addBox(scW + 0.18, 0.07, 0.30, blackSteelMat, 0, scY + scH * 0.5 + 0.035, scZ - 0.20);
    addBox(scW + 0.18, 0.07, 0.30, blackSteelMat, 0, scY - scH * 0.5 - 0.035, scZ - 0.20);
    addBox(0.07, scH + 0.14, 0.30, blackSteelMat, -scW * 0.5 - 0.035, scY, scZ - 0.20);
    addBox(0.07, scH + 0.14, 0.30, blackSteelMat,  scW * 0.5 + 0.035, scY, scZ - 0.20);
    addBox(scW - 0.2, 0.024, 0.04, warmCoveMat, 0, scY + scH * 0.5 + 0.008, scZ - 0.07);

    // ★ 실사 스튜디오 촬영 전면 배플(input_file_21.png) + 3D 다크 월넛 인클로저 스피커 ★
    const spFrontMat = new THREE.MeshStandardMaterial({
      map: loadP("speaker_front_real.webp", 1, 1, true, true),
      normalMap: loadP("speaker_front_normal.webp", 1, 1, false, true),
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: 0xffffff, roughness: 0.46, metalness: 0.12, envMapIntensity: 0.95,
    });
    const grilleClothMat = new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.95, metalness: 0.02 });
    const buildParkSpeaker = (sx, sz, rotY, withGrille) => {
      const sg = new THREE.Group();
      sg.position.set(sx, yF + 0.14, sz);
      sg.rotation.y = rotY;
      // 3D 베이스 플린스 + 다크 월넛 캐비닛 본체 (1.46 × 2.38 × 0.84m)
      addBox(1.30, 0.13, 0.76, blackSteelMat, 0, 0.065, 0, 0, 0, 0, sg);
      addWBox(1.46, 2.28, 0.84, walnutPanelMat, 0, 1.27, -0.02, 1.4, 1.8, sg);
      // 얇은 돌출 월넛 베젤 림
      addBox(1.46, 0.045, 0.09, darkWalnutMat, 0, 2.39, 0.43, 0, 0, 0, sg);
      addBox(1.46, 0.045, 0.09, darkWalnutMat, 0, 0.15, 0.43, 0, 0, 0, sg);
      addBox(0.045, 2.28, 0.09, darkWalnutMat, -0.708, 1.27, 0.43, 0, 0, 0, sg);
      addBox(0.045, 2.28, 0.09, darkWalnutMat,  0.708, 1.27, 0.43, 0, 0, 0, sg);
      // 실사 전면 배플 플레이트
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.39, 2.21), spFrontMat);
      face.position.set(0, 1.27, 0.412);
      sg.add(face);
      if (withGrille) {
        const grG = new THREE.Group();
        addWBox(0.055, 1.72, 0.88, walnutPanelMat, 0, 0.86, 0, 1.2, 1.6, grG);
        addBox(0.06, 1.60, 0.76, grilleClothMat, -0.008, 0.86, 0, 0, 0, 0, grG);
        grG.position.set(-0.88, 0.0, 0.02);
        grG.rotation.z = -0.10;
        sg.add(grG);
      }
      g.add(sg);
      addAoBox(sx, yF + 0.14, sz, 2.05, 1.35, 0.82);
    };
    buildParkSpeaker(-5.65, -11.55,  0.14, true);
    buildParkSpeaker( 5.65, -11.55, -0.14, false);

    // 좌측 스피커 뒤 브라스 원판 플로어 스탠드 + 은은한 벽면 앰버 그레이즈
    const bStem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.020, 2.74, 12), brushedBrassMat);
    bStem.position.set(-6.60, yF + 1.51, -12.02);
    const bArm = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.78, 10), brushedBrassMat);
    bArm.rotation.z = Math.PI / 2; bArm.position.set(-6.22, yF + 2.86, -12.02);
    const bDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.045, 24), brushedBrassMat);
    bDisc.position.set(-5.86, yF + 2.84, -12.02);
    const bEmit = new THREE.Mesh(new THREE.CircleGeometry(0.20, 20), warmSpotMat);
    bEmit.rotation.x = Math.PI / 2; bEmit.position.set(-5.86, yF + 2.815, -12.02);
    g.add(bStem, bArm, bDisc, bEmit);
    addGraze(-5.86, yF + 1.72, zF + 0.29, 2.8, 2.4, 0, 0, 0.34);

    // 우측 스피커 옆 크림 린넨 드럼 스탠드
    const shadeMat = new THREE.MeshStandardMaterial({
      color: 0xffefd2, emissive: 0xffc878, emissiveIntensity: 1.45, roughness: 0.76, side: THREE.DoubleSide,
    });
    this.wonderFadeMats.push({ m: shadeMat, base: 1.0, baseEmissive: 1.45, kind: "parasite", keepOpaque: true });
    const rBase = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.03, 20), blackSteelMat);
    rBase.position.set(7.05, yF + 0.155, -11.50);
    const rPole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.92, 12), blackSteelMat);
    rPole.position.set(7.05, yF + 1.12, -11.50);
    const rShade = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.30, 0.44, 24, 1, true), shadeMat);
    rShade.position.set(7.05, yF + 2.22, -11.50);
    g.add(rBase, rPole, rShade);
    addGraze(7.05, yF + 1.45, zF + 0.29, 2.4, 2.8, 0, 0, 0.36);

    // 우전방 실제 오목 매립 앰버 월넛 양주장 · 월넛 패널 벽면 · 스톤 허스 니치 (5번째 이미지 우측!)
    addWBox(4.8, H, 0.38, darkWalnutMat, 10.75, yF + H * 0.5, zF - 0.12, 2.0, 2.4);
    addWBox(1.4, H, 0.52, walnutPanelMat, 8.70, yF + H * 0.5, zF, 1.8, 2.4);
    addWBox(1.6, H, 0.52, walnutPanelMat, 12.15, yF + H * 0.5, zF, 1.8, 2.4);
    addWBox(2.2, 0.95, 0.52, walnutPanelMat, 10.42, yF + 0.475, zF, 1.8, 2.4);
    addWBox(2.2, 0.55, 0.52, walnutPanelMat, 10.42, yF + H - 0.275, zF, 1.8, 2.4);
    addWBox(0.42, H, 7.3, walnutPanelMat, 12.50, yF + H * 0.5, -9.25, 2.0, 2.4);
    const btlMats = [
      new THREE.MeshPhysicalMaterial({ color: 0x7c380c, roughness: 0.08, metalness: 0.06, clearcoat: 1.0 }),
      new THREE.MeshPhysicalMaterial({ color: 0x163820, roughness: 0.08, metalness: 0.06, clearcoat: 1.0 }),
      new THREE.MeshPhysicalMaterial({ color: 0xa46c24, roughness: 0.06, metalness: 0.08, clearcoat: 1.0 }),
    ];
    for (let si = 0; si < 4; si++) {
      const sy = yF + 1.02 + si * 0.84;
      addWBox(2.08, 0.05, 0.48, walnutPanelMat, 10.42, sy, zF + 0.02, 1.5, 1.5);
      addBox(1.98, 0.018, 0.03, warmCoveMat, 10.42, sy + 0.78, zF - 0.06);
      addGraze(10.42, sy + 0.40, zF + 0.08, 2.05, 0.78, 0, 0, 0.46);
      for (let bi = 0; bi < 6; bi++) {
        const bx = 9.62 + bi * 0.32 + (sRand() - 0.5) * 0.06;
        const bh = 0.22 + sRand() * 0.14;
        const br = 0.036 + sRand() * 0.014;
        const bm = btlMats[(si + bi) % btlMats.length];
        const bBody = new THREE.Mesh(new THREE.CylinderGeometry(br, br * 1.04, bh, 10), bm);
        bBody.position.set(bx, sy + 0.025 + bh * 0.5, zF + 0.04 + (sRand() - 0.5) * 0.08);
        const bNeck = new THREE.Mesh(new THREE.CylinderGeometry(br * 0.35, br * 0.4, bh * 0.34, 8), bm);
        bNeck.position.set(bx, sy + 0.025 + bh + bh * 0.16, bBody.position.z);
        g.add(bBody, bNeck);
      }
    }
    addWBox(0.76, 0.34, 6.8, stoneDarkRecessMat, 11.98, yF + 0.35, -9.15, 2.6, 2.2);
    addBox(0.03, 0.025, 6.4, warmCoveMat, 12.24, yF + 0.96, -9.15);
    addGraze(12.26, yF + 0.65, -9.15, 6.4, 0.68, -Math.PI / 2, 0, 0.28);

    // ── 5. 좌측 파노라마 통유리 (x = -11.80m) & 실사 구름전정 한국 소나무 정원 (초록 둔덕/UFO 구체 0개!) ──
    addWBox(0.28, H, 1.05, stoneSlabMat, xL, yF + H * 0.5, zF + 0.525, 3.2, 2.55);
    addWBox(0.28, H, 1.15, basaltWallMat, xL, yF + H * 0.5, zB - 0.575, 2.6, 2.6);
    addWBox(0.30, 0.44, livD, stoneSlabMat, xL, yF + H - 0.22, livCZ, 3.2, 2.55);
    const panZ0 = zF + 1.04, panZ1 = zB - 1.14, panLen = panZ1 - panZ0, panCZ = (panZ0 + panZ1) * 0.5;
    addBox(0.16, 0.09, panLen, blackSteelMat, xL, yF + 0.045, panCZ);
    addBox(0.16, 0.10, panLen, blackSteelMat, xL, yF + H - 0.46, panCZ);
    addBox(0.12, H - 0.50, 0.10, blackSteelMat, xL, yF + (H - 0.42) * 0.5, panZ0);
    addBox(0.12, H - 0.50, 0.10, blackSteelMat, xL, yF + (H - 0.42) * 0.5, panZ1);
    for (const mz of [-4.2, 3.4]) {
      addBox(0.05, H - 0.50, 0.045, blackSteelMat, xL - 0.01, yF + (H - 0.42) * 0.5, mz);
    }
    const panGlass = new THREE.Mesh(new THREE.PlaneGeometry(panLen, H - 0.56), clearGlassMat);
    panGlass.rotation.y = Math.PI / 2;
    panGlass.position.set(xL, yF + (H - 0.42) * 0.5, panCZ);
    g.add(panGlass); dynObjs.push(panGlass);

    // 평탄한 화강암 테라스 엣지 + 포토스캔 한국 잔디 마당 (유리 관통 절대 없음!)
    addWBox(1.25, 0.16, 36.0, marbleMat, xL - 0.68, yF - 0.09, -0.8, 2.6, 2.6);
    const lawnMat = new THREE.MeshStandardMaterial({
      map: loadP("lawn_albedo.webp", 7.0, 9.5, true),
      normalMap: loadP("lawn_normal.webp", 7.0, 9.5, false),
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: 0xd0dfd2, roughness: 0.88, metalness: 0.02, envMapIntensity: 0.45,
    });
    const lawnPlane = new THREE.Mesh(new THREE.PlaneGeometry(34.0, 56.0), lawnMat);
    lawnPlane.rotation.x = -Math.PI / 2;
    lawnPlane.position.set(xL - 17.8, yF - 0.14, -0.8);
    g.add(lawnPlane); dynObjs.push(lawnPlane);

    // 실사 파노라마 한국 소나무 정원 곡면 백드롭 (원본 기생충 스틸에서 인물/사다리 제거·재합성, 오후/폭우 전환!)
    const gardenDayTex  = loadP("garden_pano_day.webp",  1, 1, true, true);
    const gardenRainTex = loadP("garden_pano_rain.webp", 1, 1, true, true);
    const gardenPanoMat = new THREE.MeshBasicMaterial({
      map: gardenDayTex, side: THREE.BackSide, fog: false,
    });
    // BackSide 실린더 호가 -X 정면 외곽(중심 x=+2, 반경 30.5m -> 창가로부터 16.7m 거리)을 148° 부드럽게 감쌈!
    const gardenArcGeo = new THREE.CylinderGeometry(30.5, 30.5, 16.5, 48, 1, true, Math.PI * 1.08, Math.PI * 0.84);
    const gardenArc = new THREE.Mesh(gardenArcGeo, gardenPanoMat);
    gardenArc.position.set(2.0, yF + 6.4, -0.8);
    g.add(gardenArc); dynObjs.push(gardenArc);
    this.wonderFadeMats.push({ m: gardenPanoMat, base: 1.0, kind: "parasite", keepOpaque: true });

    // 보행 시 자연스러운 시차를 주는 실사 알파 컷아웃 정원수 레이어 (x = -23..-26m 원경, 구체 0개!)
    const pineRealMat = new THREE.MeshStandardMaterial({
      map: loadP("pine_tree_real.webp", 1, 1, true, true),
      color: 0xc2d8c4, alphaTest: 0.36, roughness: 0.86, side: THREE.DoubleSide,
    });
    const treeSlots = [
      [-23.6, -15.5, 6.8, 5.4], [-24.4, -9.8, 7.6, 6.2], [-23.2, -3.4, 6.2, 5.1],
      [-24.8,   3.0, 8.2, 6.6], [-23.4,  9.2, 6.9, 5.6], [-24.2, 15.0, 7.4, 6.0],
    ];
    for (const [tx, tz, tw, th] of treeSlots) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(tw, th), pineRealMat);
      m.position.set(tx, yF + th * 0.45, tz);
      m.rotation.y = Math.PI * 0.5 + (sRand() - 0.5) * 0.24;
      g.add(m); dynObjs.push(m);
      addAoBox(tx, yF - 0.13, tz, tw * 0.62, tw * 0.46, 0.45);
    }

    // 로우 미니멀 정원 볼라드 5기
    const bollardMat = new THREE.MeshBasicMaterial({ color: 0xffd28c });
    for (const bz of [-10.0, -5.0, 0.0, 5.0, 10.0]) {
      addBox(0.14, 0.54, 0.14, blackSteelMat, xL - 10.4, yF + 0.13, bz);
      addBox(0.15, 0.10, 0.15, bollardMat, xL - 10.4, yF + 0.32, bz);
    }

    // 심야 폭우 모드 전용: 마당 불 켜진 티피 텐트 + 대각선 빗줄기
    const tipiGrp = new THREE.Group();
    tipiGrp.position.set(xL - 8.2, yF - 0.12, -1.6);
    tipiGrp.rotation.y = 1.25;
    const tipiTex = makeCanvasTex(256, (ctx, w, h) => {
      const gr = ctx.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0.0, "#cbb68a"); gr.addColorStop(0.45, "#ffe2a2"); gr.addColorStop(1.0, "#ffb44e");
      ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#2f1e14";
      ctx.fillRect(0, h * 0.24, w, h * 0.04);
      ctx.fillRect(0, h * 0.78, w, h * 0.05);
      ctx.beginPath();
      for (let x = 0; x < w; x += 32) { ctx.moveTo(x, h * 0.78); ctx.lineTo(x + 16, h * 0.68); ctx.lineTo(x + 32, h * 0.78); }
      ctx.fill();
    }, { repeat: [1, 1], color: true, aniso: 2 });
    const tipiMat = new THREE.MeshStandardMaterial({
      map: tipiTex, emissive: 0xff9e32, emissiveMap: tipiTex, emissiveIntensity: 1.35, roughness: 0.80, side: THREE.DoubleSide,
    });
    const tipiCone = new THREE.Mesh(new THREE.ConeGeometry(1.48, 2.32, 7, 1, true), tipiMat);
    tipiCone.position.y = 1.16;
    tipiGrp.add(tipiCone);
    for (let pi = 0; pi < 6; pi++) {
      const a = (pi / 6) * Math.PI * 2;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 2.9, 6), darkWalnutMat);
      pole.position.set(Math.cos(a) * 0.60, 1.38, Math.sin(a) * 0.60);
      pole.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
      tipiGrp.add(pole);
    }
    const tipiPool = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6.4), new THREE.MeshBasicMaterial({
      map: this.glowSpriteTex, color: 0xffa83e, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    tipiPool.rotation.x = -Math.PI / 2; tipiPool.position.y = 0.025;
    tipiGrp.add(tipiPool);
    tipiGrp.visible = false;
    g.add(tipiGrp); dynObjs.push(tipiGrp);

    const rainTex = makeCanvasTex(256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) {
        const x = sRand() * w, y = sRand() * h, ln = 24 + sRand() * 48;
        const gr = ctx.createLinearGradient(x, y, x - 4, y + ln);
        gr.addColorStop(0, "rgba(180,218,255,0)");
        gr.addColorStop(0.5, `rgba(210,234,255,${(0.14 + sRand() * 0.28).toFixed(2)})`);
        gr.addColorStop(1, "rgba(210,234,255,0)");
        ctx.strokeStyle = gr; ctx.lineWidth = 1.0;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + ln); ctx.stroke();
      }
    }, { repeat: [6, 2], color: true, aniso: 2 });
    const rainMat = new THREE.MeshBasicMaterial({ map: rainTex, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const glassRainTex = makeCanvasTex(256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < 95; i++) {
        const x = sRand() * w, y = sRand() * h, ln = 22 + sRand() * 64;
        ctx.strokeStyle = `rgba(200,230,255,${(0.06 + sRand() * 0.14).toFixed(2)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (sRand() - 0.5) * 2.5, y + ln); ctx.stroke();
        ctx.fillStyle = "rgba(228,244,255,0.28)";
        ctx.beginPath(); ctx.arc(x, y + ln, 1.3 + sRand(), 0, Math.PI * 2); ctx.fill();
      }
    }, { repeat: [5, 2], color: true, aniso: 2 });
    const glassRainMat = new THREE.MeshBasicMaterial({ map: glassRainTex, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const rainGrp = new THREE.Group();
    for (const rx of [-13.4, -17.8, -22.4]) {
      const rp = new THREE.Mesh(new THREE.PlaneGeometry(30, 8.2), rainMat);
      rp.rotation.y = Math.PI / 2; rp.position.set(rx, yF + 3.2, -0.8);
      rainGrp.add(rp);
    }
    const gRainPane = new THREE.Mesh(new THREE.PlaneGeometry(panLen, H - 0.56), glassRainMat);
    gRainPane.rotation.y = Math.PI / 2; gRainPane.position.set(xL - 0.06, yF + (H - 0.42) * 0.5, panCZ);
    const bamRainPane = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 5.2), rainMat);
    bamRainPane.position.set(0.3, yF + 2.4, zB + 1.4);
    rainGrp.add(gRainPane, bamRainPane);
    rainGrp.visible = false;
    g.add(rainGrp); dynObjs.push(rainGrp);

    // ── 6. 후면 벽체 (z = +11.20m) — 실사 햇살 대나무 중정 창 + 실사 거친 현무암 벽 + 고측창 + 트리포드 스탠드 ──
    const bamX0 = -3.80, bamX1 = 4.40, bamW = bamX1 - bamX0, bamCX = (bamX0 + bamX1) * 0.5;
    addWBox(bamX0 - xL, 3.88, 0.48, basaltWallMat, (xL + bamX0) * 0.5, yF + 1.94, zB, 2.8, 2.8);
    addWBox(bamX0 - (xL + 2.85), H - 3.88, 0.48, basaltWallMat, (xL + 2.85 + bamX0) * 0.5, yF + 3.88 + (H - 3.88) * 0.5, zB, 2.8, 2.8);
    addWBox(3.0, 0.22, 0.48, basaltWallMat, xL + 1.42, yF + H - 0.11, zB, 2.8, 2.8);
    addBox(2.9, 0.08, 0.18, blackSteelMat, xL + 1.42, yF + 3.90, zB);
    // 고측창 바깥 사선 월넛 처마
    const eave = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 2.4), walnutPanelMat);
    eave.position.set(xL + 1.35, yF + 4.76, zB + 1.25);
    eave.rotation.set(-0.24, 0, -0.16);
    g.add(eave);

    addWBox(xM - bamX1 + 0.1, H, 0.48, stoneSlabMat, (bamX1 + xM) * 0.5, yF + H * 0.5, zB, 3.2, 2.55);
    addWBox(bamW + 0.2, H - 4.42, 0.48, stoneSlabMat, bamCX, yF + 4.42 + (H - 4.42) * 0.5, zB, 3.2, 2.55);
    // 원통 브라스 업/다운 벽등 + 상·하부 따뜻한 석재 그레이즈 광선!
    const rSc = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.22, 16), brushedBrassMat);
    rSc.position.set(6.75, yF + 2.28, zB - 0.30);
    g.add(rSc);
    addGraze(6.75, yF + 1.35, zB - 0.255, 1.45, 1.75, Math.PI, 0, 0.48);
    addGraze(6.75, yF + 3.18, zB - 0.255, 1.45, 1.65, Math.PI, Math.PI, 0.44);
    addBox(0.36, 0.40, 0.035, blackSteelMat, 7.38, yF + 1.85, zB - 0.25);
    // 투명 유리 반려견 비트린
    const vitG = new THREE.Group();
    vitG.position.set(5.85, yF + 0.04, zB - 0.78);
    addWBox(1.32, 0.11, 0.88, marbleMat, 0, 0.055, 0, 2.4, 2.4, vitG);
    addBox(1.30, 0.86, 0.03, clearGlassMat, 0, 0.54, -0.42, 0, 0, 0, vitG);
    addBox(0.03, 0.86, 0.86, clearGlassMat, -0.635, 0.54, 0, 0, 0, 0, vitG);
    addBox(0.03, 0.86, 0.86, clearGlassMat,  0.635, 0.54, 0, 0, 0, 0, vitG);
    addBox(1.32, 0.03, 0.88, clearGlassMat, 0, 0.985, 0, 0, 0, 0, vitG);
    g.add(vitG); dynObjs.push(vitG);

    // 대나무 중정 창틀 + 원근 보정 실사 사진(input_file_18.png) + 얇은 3D 전경 시차 대나무 10대!
    addBox(bamW, 0.09, 0.18, blackSteelMat, bamCX, yF + 0.15, zB);
    addBox(bamW, 0.09, 0.18, blackSteelMat, bamCX, yF + 4.40, zB);
    addBox(0.09, 4.30, 0.18, blackSteelMat, bamX0, yF + 2.275, zB);
    addBox(0.09, 4.30, 0.18, blackSteelMat, bamX1, yF + 2.275, zB);
    const bamGlass = new THREE.Mesh(new THREE.PlaneGeometry(bamW, 4.24), clearGlassMat);
    bamGlass.position.set(bamCX, yF + 2.275, zB);
    g.add(bamGlass); dynObjs.push(bamGlass);

    const bamDayTex  = loadP("bamboo_courtyard.webp",      1, 1, true, true);
    const bamRainTex = loadP("bamboo_courtyard_rain.webp", 1, 1, true, true);
    const bamPhotoMat = new THREE.MeshBasicMaterial({ map: bamDayTex, fog: false });
    this.wonderFadeMats.push({ m: bamPhotoMat, base: 1.0, kind: "parasite", keepOpaque: true });
    const bamBack = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 5.65), bamPhotoMat);
    bamBack.rotation.y = Math.PI;
    bamBack.position.set(bamCX, yF + 2.48, zB + 3.85);
    // 좌·우 중정 측면도 어두운 콘크리트 + 반사 이어짐으로 틈새 완전 밀폐
    addWBox(0.32, 6.2, 4.4, stoneDarkRecessMat, bamCX - 5.65, yF + 2.9, zB + 1.9, 2.8, 2.4);
    addWBox(0.32, 6.2, 4.4, stoneDarkRecessMat, bamCX + 5.65, yF + 2.9, zB + 1.9, 2.8, 2.4);
    addWBox(11.6, 0.24, 4.4, marbleMat, bamCX, yF - 0.08, zB + 1.9, 2.6, 2.6);
    g.add(bamBack); dynObjs.push(bamBack);

    const bambooGrp = new THREE.Group();
    bambooGrp.position.set(bamCX, yF, zB + 2.05);
    const culmMat = new THREE.MeshStandardMaterial({ color: 0x3b5826, roughness: 0.46 });
    const culmXs = [-3.4, -2.55, -1.7, -0.85, 0.05, 0.9, 1.65, 2.45, 3.15, 3.7];
    for (let i = 0; i < culmXs.length; i++) {
      const r = 0.022 + (i % 3) * 0.007;
      const cm = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, 5.2, 7), culmMat);
      cm.position.set(culmXs[i], 2.55, ((i * 7) % 5 - 2) * 0.34);
      cm.rotation.z = ((i % 2) ? 1 : -1) * (0.015 + (i % 3) * 0.012);
      bambooGrp.add(cm);
    }
    g.add(bambooGrp); dynObjs.push(bambooGrp);

    // 거친 현무암 벽 앞 우드 트리포드 사각 쉐이드 플로어 스탠드
    const triG = new THREE.Group();
    triG.position.set(-7.95, yF, zB - 1.20);
    for (let ti = 0; ti < 3; ti++) {
      const a = (ti / 3) * Math.PI * 2 + 0.35;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.028, 2.15, 10), walnutPanelMat);
      leg.position.set(Math.cos(a) * 0.27, 1.00, Math.sin(a) * 0.27);
      leg.rotation.set(Math.sin(a) * 0.24, 0, -Math.cos(a) * 0.24);
      triG.add(leg);
    }
    const triShadeMat = new THREE.MeshStandardMaterial({
      color: 0xffb462, emissive: 0xff8022, emissiveIntensity: 1.65, roughness: 0.48,
    });
    this.wonderFadeMats.push({ m: triShadeMat, base: 1.0, baseEmissive: 1.65, kind: "parasite", keepOpaque: true });
    addBox(0.92, 0.28, 0.38, darkWalnutMat, 0, 2.15, 0, 0, 0, 0, triG);
    addBox(0.82, 0.20, 0.40, triShadeMat, 0, 2.15, 0, 0, 0, 0, triG);
    g.add(triG);
    addGraze(-7.95, yF + 1.45, zB - 0.26, 2.2, 2.6, Math.PI, 0, 0.38);
    addAoBox(-7.95, yF, zB - 1.20, 1.05, 1.05, 0.62);

    // ── 7. 우측 광택 대리석 갤러리 · 브라스 체어 2기 · 100% 밀폐형 측면 상승 계단 · 실사 잎 극락조화 ──
    addWBox(3.15, 0.18, livD + 5.6, marbleMat, xM + 1.56, yF + 0.09, 2.0, 2.6, 2.6);
    // 좌측 부유형 매트 그레이 석재 벽면 + 하부 앰버 간접등 (2번째 이미지 좌측!)
    addWBox(0.46, 3.65, 5.95, stoneSlabMat, xR, yF + 3.125, -2.62, 3.2, 2.55);
    addWBox(0.32, 1.15, 5.95, stoneDarkRecessMat, xR + 0.16, yF + 0.75, -2.62, 3.2, 2.55);
    addBox(0.04, 0.03, 5.85, warmCoveMat, xR - 0.18, yF + 1.32, -2.62);
    addGraze(xR - 0.02, yF + 0.78, -2.62, 5.85, 1.08, -Math.PI / 2, 0, 0.44);

    // 브라스 프레임 다크 벨벳 암체어 2기 (클릭 착석 #6, #7)
    const buildBrassChair = (ax, az, rotY) => {
      const cg = new THREE.Group();
      cg.position.set(ax, yF + 0.18, az);
      cg.rotation.y = rotY;
      for (const sx of [-0.46, 0.46]) {
        addBox(0.024, 0.62, 0.024, brushedBrassMat, sx, 0.31, -0.40, 0, 0, 0, cg);
        addBox(0.024, 0.62, 0.024, brushedBrassMat, sx, 0.31,  0.40, 0, 0, 0, cg);
        addBox(0.024, 0.024, 0.82, brushedBrassMat, sx, 0.62, 0, 0, 0, 0, cg);
        addBox(0.024, 0.024, 0.82, brushedBrassMat, sx, 0.08, 0, 0, 0, 0, cg);
      }
      addBox(0.94, 0.024, 0.024, brushedBrassMat, 0, 0.08, -0.40, 0, 0, 0, cg);
      addBox(0.94, 0.024, 0.024, brushedBrassMat, 0, 0.08,  0.40, 0, 0, 0, cg);
      const seat = new THREE.Mesh(makeBeveledPadGeo(0.86, 0.78, 0.15, 0.05, 0.024, 6), velvetChairMat);
      seat.position.set(0, 0.28, 0.02); seat.rotation.x = 0.04;
      const back = new THREE.Mesh(makeBeveledPadGeo(0.86, 0.15, 0.60, 0.05, 0.024, 6), velvetChairMat);
      back.position.set(0, 0.42, 0.30); back.rotation.x = -0.20;
      cg.add(seat, back);
      g.add(cg);
      addAoBox(ax, yF + 0.18, az, 1.18, 1.08, 0.70);
    };
    buildBrassChair(10.75, -3.55, 1.32);
    buildBrassChair(10.75, -1.35, 1.22);

    // ★ 2번째 이미지 고증: 부유 석재 벽 뒤에서 좌측(-Z) 2층으로 옆 상승하는 100% 밀폐형 콘크리트 계단실 (하늘 0%, 튀어나온 난간 0%!) ★
    const swGrp = new THREE.Group();
    // 계단실 4면 완전 밀폐 외벽 (뒷벽 x=14.65, 북벽 z=-5.60, 남벽 z=3.02 — 지붕 슬래브까지 빈틈없이 밀착!)
    addWBox(0.38, H + 0.3, 9.0, stoneSlabMat, 14.65, yF + H * 0.5, -1.25, 3.2, 2.55, swGrp);
    addWBox(2.60, H + 0.3, 0.38, stoneDarkRecessMat, 13.55, yF + H * 0.5, -5.60, 3.2, 2.55, swGrp);
    addWBox(2.60, H + 0.3, 0.38, stoneSlabMat, 13.55, yF + H * 0.5,  3.02, 3.2, 2.55, swGrp);
    for (let si = 0; si < 13; si++) {
      const sz = 2.60 - si * 0.44;
      const sy = yF + 0.18 + (si + 1) * 0.30;
      addWBox(2.02, 0.28, 0.46, stoneSlabMat, 13.48, sy - 0.14, sz, 3.2, 2.55, swGrp);
      addBox(2.04, 0.04, 0.48, blackSteelMat, 13.48, sy + 0.01, sz, 0, 0, 0, swGrp);
      addBox(1.96, 0.018, 0.025, warmCoveMat, 13.48, sy - 0.02, sz + 0.235, 0, 0, 0, swGrp);
    }
    // 내벽(x=14.40)에 바짝 고정된 월넛 핸드레일 (주방 침범 0%!)
    const sRail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 4.8), walnutPanelMat);
    sRail.position.set(14.38, yF + 2.38, 0.55);
    sRail.rotation.x = Math.atan2(0.30, 0.44);
    swGrp.add(sRail);
    // 계단실 안쪽 은은한 황동 원통 벽등 (심야 폭우 모드 모스부호 미세 점멸)
    const stSc = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.22, 14), brushedBrassMat);
    stSc.position.set(14.36, yF + 2.75, 2.15);
    const stScR = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.04, 14), morseMat);
    stScR.position.set(14.36, yF + 2.87, 2.15);
    swGrp.add(stSc, stScR);
    g.add(swGrp); dynObjs.push(stScR);

    // 계단 입구 앞 스톤 파티션 기둥 · 유리 칸막이 · 3D 아치형 잎맥 극락조화(여인초) 화분
    addWBox(0.76, H, 0.46, stoneSlabMat, 9.95, yF + H * 0.5, 1.72, 3.2, 2.55);
    const divG = new THREE.Mesh(new THREE.PlaneGeometry(0.86, H - 0.1), smokedGlassMat);
    divG.rotation.y = Math.PI / 2; divG.position.set(9.95, yF + H * 0.5, 1.05);
    addBox(0.03, H, 0.04, blackSteelMat, 9.95, yF + H * 0.5, 0.62);
    g.add(divG); dynObjs.push(divG);

    // 실제 포물선 아치 + 횡단 V자 접힘이 들어간 3D 극락조화 잎 지오메트리
    const makeBopLeafGeo = (w, len, droop) => {
      const segU = 4, segV = 12;
      const geo = new THREE.PlaneGeometry(w, len, segU, segV);
      geo.translate(0, len * 0.5, 0);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i);
        const ly = p.getY(i);
        const t = ly / len; // 0=base, 1=tip
        const uAbs = Math.abs(lx) / (w * 0.5);
        const zBend = (t * t) * droop + uAbs * 0.045 * Math.sin(t * Math.PI);
        const yArc = ly * (1.0 - 0.22 * t * t);
        p.setXYZ(i, lx, yArc, zBend);
      }
      geo.computeVertexNormals();
      return geo;
    };
    const bopLeafMat = new THREE.MeshPhysicalMaterial({
      map: loadP("bop_leaf_real.webp", 1, 1, true, true),
      color: 0xffffff, alphaTest: 0.35, roughness: 0.36, metalness: 0.02,
      clearcoat: 0.32, clearcoatRoughness: 0.28, side: THREE.DoubleSide,
    });
    const bopStemMat = new THREE.MeshStandardMaterial({ color: 0x1d3b1e, roughness: 0.58 });
    const bopPotMat = new THREE.MeshStandardMaterial({ color: 0x3b4042, roughness: 0.52, metalness: 0.16 });
    const bopG = new THREE.Group();
    bopG.position.set(10.05, yF + 0.18, 2.55);
    addBox(0.68, 0.88, 0.68, bopPotMat, 0, 0.44, 0, 0, 0, 0, bopG);
    addBox(0.62, 0.04, 0.62, blackSteelMat, 0, 0.87, 0, 0, 0, 0, bopG);
    const bopGeoA = makeBopLeafGeo(0.56, 1.32, 0.48);
    const bopGeoB = makeBopLeafGeo(0.46, 1.05, 0.36);
    for (let li = 0; li < 13; li++) {
      const a = (li / 13) * Math.PI * 2 + 0.3;
      const tier = li % 3;
      const sH = 0.82 + tier * 0.48 + (li % 2) * 0.18;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.06, 0.84, Math.sin(a) * 0.06),
        new THREE.Vector3(Math.cos(a) * (0.14 + tier * 0.04), 0.84 + sH * 0.55, Math.sin(a) * (0.14 + tier * 0.04)),
        new THREE.Vector3(Math.cos(a) * (0.28 + (2 - tier) * 0.16), 0.84 + sH, Math.sin(a) * (0.28 + (2 - tier) * 0.16)),
      ]);
      const st = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.016, 6, false), bopStemMat);
      bopG.add(st);
      const tip = curve.getPoint(1);
      const lf = new THREE.Mesh(tier === 0 ? bopGeoB : bopGeoA, bopLeafMat);
      lf.position.copy(tip);
      lf.rotation.set(0.28 + (2 - tier) * 0.24, Math.atan2(Math.cos(a), Math.sin(a)), (sRand() - 0.5) * 0.18);
      bopG.add(lf);
    }
    g.add(bopG); dynObjs.push(bopG);
    addAoBox(10.05, yF + 0.18, 2.55, 1.05, 1.05, 0.78);

    // ── 8. 3단 광택 대리석 주방 계단 + 상승형 모던 주방 (x = 12.45..20.20, z = 3.10..10.20, 틈새 0%!) ──
    for (let ki = 0; ki < 3; ki++) {
      const kh = 0.18 + (ki + 1) * 0.16;
      addWBox(0.44, kh, 7.12, marbleMat, 12.64 + ki * 0.42, yF + kh * 0.5, 6.65, 2.6, 2.6);
      addAoStripFloor(12.41 + ki * 0.42, yF + kh - 0.16, 6.65, 7.10, 0.16, Math.PI / 2);
    }
    addWBox(6.65, 0.66, 7.25, marbleMat, 17.02, yF + 0.33, 6.65, 2.6, 2.6);
    // 주방 천장 매트 슬림 블랙 스팟 트로프
    addBox(4.2, 0.05, 0.24, blackSteelMat, 16.6, yF + H - 0.04, 6.65);
    addBox(0.42, 0.02, 0.12, warmSpotMat, 15.8, yF + H - 0.06, 6.65);
    addBox(0.42, 0.02, 0.12, warmSpotMat, 17.4, yF + H - 0.06, 6.65);
    // 주방 정면 벽체 (글로벌 월드UV 3.2×2.55m -> 문 위/좌/우 타일 비례 100% 일치!) + 실사 좁은 정원 유리문
    addWBox(0.40, H, 2.62, stoneSlabMat, 20.20, yF + H * 0.5, 4.35, 3.2, 2.55);
    addWBox(0.40, H, 2.88, stoneSlabMat, 20.20, yF + H * 0.5, 8.85, 3.2, 2.55);
    addWBox(0.40, H - 3.92, 1.92, stoneSlabMat, 20.20, yF + 3.92 + (H - 3.92) * 0.5, 6.55, 3.2, 2.55);
    addBox(0.18, 3.30, 0.09, blackSteelMat, 20.14, yF + 2.30, 5.65);
    addBox(0.18, 3.30, 0.09, blackSteelMat, 20.14, yF + 2.30, 7.45);
    addBox(0.18, 0.09, 1.88, blackSteelMat, 20.14, yF + 3.91, 6.55);
    const kDoorMat = new THREE.MeshBasicMaterial({ map: loadP("kitchen_garden_door.webp", 1, 1, true, true), fog: false });
    this.wonderFadeMats.push({ m: kDoorMat, base: 1.0, kind: "parasite", keepOpaque: true });
    const kDoorImg = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 3.26), kDoorMat);
    kDoorImg.rotation.y = -Math.PI / 2; kDoorImg.position.set(20.34, yF + 2.28, 6.55);
    const kDoorGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.74, 3.22), clearGlassMat);
    kDoorGlass.rotation.y = -Math.PI / 2; kDoorGlass.position.set(20.12, yF + 2.28, 6.55);
    g.add(kDoorImg, kDoorGlass); dynObjs.push(kDoorImg, kDoorGlass);

    // 주방 북벽(z=3.02): 계단실 뒷벽 연장 마감 + 깔끔한 다크 스톤 조리대 + 언더캐비닛 그레이즈
    addWBox(6.2, H + 0.3, 0.38, stoneSlabMat, 17.55, yF + H * 0.5, 3.02, 3.2, 2.55);
    addWBox(4.8, 0.84, 0.80, stoneDarkRecessMat, 17.4, yF + 0.66 + 0.42, 3.60, 2.4, 2.4);
    addWBox(4.86, 0.055, 0.85, marbleMat, 17.4, yF + 1.525, 3.60, 2.4, 2.4);
    addBox(4.6, 0.02, 0.03, warmCoveMat, 17.4, yF + 2.48, 3.25);
    addGraze(17.4, yF + 2.02, 3.23, 4.6, 0.96, 0, 0, 0.32);

    // 주방 남벽(z=10.22): 매립 브러시드 스틸 양문 냉장고 (떠있는 LED 바 제거!) · 와인셀러 · 직결 다크 월넛 팬트리
    addWBox(6.9, H + 0.3, 0.38, stoneSlabMat, 16.95, yF + H * 0.5, 10.22, 3.2, 2.55);
    addWBox(6.6, H - 3.62, 0.72, stoneSlabMat, 16.95, yF + 3.62 + (H - 3.62) * 0.5, 9.80, 3.2, 2.55);
    // 블랙 섀도우 프레임 냉장고
    addBox(1.80, 2.98, 0.72, blackSteelMat, 18.65, yF + 0.66 + 1.49, 9.76);
    addBox(0.84, 2.46, 0.06, stainlessMat, 18.21, yF + 0.66 + 1.25, 9.39);
    addBox(0.84, 2.46, 0.06, stainlessMat, 19.09, yF + 0.66 + 1.25, 9.39);
    addBox(1.70, 0.36, 0.06, stainlessMat, 18.65, yF + 0.66 + 2.74, 9.39); // 상부 HVAC 루버 헤더
    for (let gi = 0; gi < 5; gi++) addBox(1.56, 0.015, 0.07, blackSteelMat, 18.65, yF + 3.28 + gi * 0.055, 9.39);
    const fH1 = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.18, 10), chromeMat);
    fH1.position.set(18.54, yF + 2.12, 9.32);
    const fH2 = fH1.clone(); fH2.position.x = 18.76;
    g.add(fH1, fH2);
    // 와인셀러 (내부 7단 앰버 라이트 랙 + 스모크 글라스)
    addBox(0.92, 2.98, 0.70, blackSteelMat, 17.24, yF + 0.66 + 1.49, 9.77);
    for (let wi = 0; wi < 7; wi++) {
      addWBox(0.76, 0.025, 0.45, walnutPanelMat, 17.24, yF + 0.98 + wi * 0.36, 9.68, 1.2, 1.2);
      addBox(0.72, 0.01, 0.02, warmCoveMat, 17.24, yF + 1.15 + wi * 0.36, 9.94);
    }
    const wineGl = addBox(0.82, 2.82, 0.03, smokedGlassMat, 17.24, yF + 0.66 + 1.49, 9.41);
    dynObjs.push(wineGl);
    // 차분한 직결 다크 아메리칸 월넛 팬트리장 (2도어 세로 블랙 섀도우 실선!)
    addWBox(2.24, 2.98, 0.68, walnutPanelMat, 15.55, yF + 0.66 + 1.49, 9.78, 1.8, 2.6);
    addBox(0.025, 2.96, 0.04, blackSteelMat, 15.55, yF + 0.66 + 1.49, 9.43);
    addAoStripFloor(17.1, yF + 0.66, 9.26, 5.2, 0.34, Math.PI);

    // 캔틸레버 월넛 아일랜드 + 디자이너 바 스툴 3기 (발받침 황동바 + 베벨 시트 + 접촉 AO)
    addBox(2.70, 0.14, 0.88, blackSteelMat, 16.95, yF + 0.66 + 0.07, 8.28);
    addWBox(2.92, 0.76, 1.02, darkWalnutMat, 16.95, yF + 0.66 + 0.50, 8.28, 2.0, 2.0);
    addWBox(3.16, 0.075, 1.18, walnutPanelMat, 16.95, yF + 0.66 + 0.915, 8.28, 2.2, 1.6);
    addAoBox(16.95, yF + 0.66, 8.28, 3.45, 1.50, 0.72);
    for (const bx of [16.05, 16.95, 17.85]) {
      const sg = new THREE.Group();
      sg.position.set(bx, yF + 0.66, 7.46);
      const seatP = new THREE.Mesh(makeBeveledPadGeo(0.42, 0.38, 0.048, 0.04, 0.012, 5), walnutPanelMat);
      seatP.position.y = 0.64;
      sg.add(seatP);
      addBox(0.40, 0.055, 0.032, walnutPanelMat, 0, 0.98, -0.17, -0.10, 0, 0, sg);
      for (const sx of [-0.17, 0.17]) {
        const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.017, 0.65, 8), walnutPanelMat);
        legF.position.set(sx, 0.32, 0.14); legF.rotation.x = 0.06;
        const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.017, 1.01, 8), walnutPanelMat);
        legB.position.set(sx, 0.50, -0.15); legB.rotation.x = -0.05;
        sg.add(legF, legB);
      }
      addBox(0.35, 0.014, 0.014, brushedBrassMat, 0, 0.22, 0.15, 0, 0, 0, sg);
      addBox(0.35, 0.014, 0.014, brushedBrassMat, 0, 0.22, -0.14, 0, 0, 0, sg);
      g.add(sg);
      addAoBox(bx, yF + 0.66, 7.46, 0.56, 0.52, 0.55);
    }

    // ── 9. 우후방 석재 부조 복도 & 워크인 수직 루버 욕실 (진짜 3D 오목 오렌지 니치!) ──
    addWBox(8.6, 0.18, 6.2, stoneDarkRecessMat, 13.7, yF + 0.09, 13.3, 2.4, 2.4);
    addWBox(0.38, H, 6.2, stoneSlabMat, 9.42, yF + H * 0.5, 13.3, 3.2, 2.55);
    addWBox(8.6, H, 0.38, stoneSlabMat, 13.7, yF + H * 0.5, 16.32, 3.2, 2.55);
    addWBox(5.5, H, 0.38, stoneSlabMat, 15.1, yF + H * 0.5, 10.32, 3.2, 2.55);
    addBox(0.09, H, 0.09, blackSteelMat, 9.65, yF + H * 0.5, 10.42);
    addBox(0.09, H, 0.09, blackSteelMat, 12.35, yF + H * 0.5, 10.42);

    // 실사 파쇄 현무암 부조 아트 니치 (input_file_18.png 복도!)
    const relMat = new THREE.MeshStandardMaterial({
      map: loadP("stone_relief_albedo.webp", 1, 1, true, true),
      normalMap: loadP("stone_relief_normal.webp", 1, 1, false, true),
      normalScale: new THREE.Vector2(2.2, 2.2), color: 0xd8dedc, roughness: 0.78, metalness: 0.08,
    });
    const relMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 2.62), relMat);
    relMesh.rotation.y = Math.PI; relMesh.position.set(11.0, yF + 2.38, 16.08);
    addBox(1.92, 2.78, 0.07, blackSteelMat, 11.0, yF + 2.38, 16.13);
    addBox(1.72, 0.025, 0.04, warmCoveMat, 11.0, yF + 3.74, 15.98);
    addGraze(11.0, yF + 2.65, 16.06, 1.9, 2.1, Math.PI, 0, 0.38);
    g.add(relMesh);

    // 욕실 동벽(x=17.65): 풀-하이트 강렬한 웜화이트 백라이트 창 + 얇은 다크 월넛 수직 루버 28개 + 바닥 빛살 투사!
    const lxB = 17.62;
    addWBox(0.32, H, 6.2, stoneSlabMat, lxB + 0.32, yF + H * 0.5, 13.3, 3.2, 2.55);
    addBox(0.16, 4.52, 0.08, blackSteelMat, lxB - 0.04, yF + 2.44, 11.35);
    addBox(0.16, 4.52, 0.08, blackSteelMat, lxB - 0.04, yF + 2.44, 15.25);
    addBox(0.16, 0.08, 3.98, blackSteelMat, lxB - 0.04, yF + 4.68, 13.30);
    const bathWin = new THREE.Mesh(new THREE.PlaneGeometry(3.88, 4.48), bathGlowMat);
    bathWin.rotation.y = -Math.PI / 2; bathWin.position.set(lxB, yF + 2.44, 13.30);
    const bathBloom = new THREE.Mesh(new THREE.PlaneGeometry(4.15, 4.65), new THREE.MeshBasicMaterial({
      color: 0xffe4be, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    bathBloom.rotation.y = -Math.PI / 2; bathBloom.position.set(lxB - 0.22, yF + 2.44, 13.30);
    g.add(bathWin, bathBloom); dynObjs.push(bathWin, bathBloom);
    const slatN = 28;
    const slatInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 4.50, 0.036), darkWalnutMat, slatN);
    const tmpO = new THREE.Object3D();
    for (let i = 0; i < slatN; i++) {
      tmpO.position.set(lxB - 0.11, yF + 2.44, 11.42 + (i / (slatN - 1)) * 3.76);
      tmpO.updateMatrix();
      slatInst.setMatrixAt(i, tmpO.matrix);
    }
    slatInst.instanceMatrix.needsUpdate = true;
    g.add(slatInst);
    const bathStripeMat = new THREE.MeshBasicMaterial({
      map: loadP("bath_floor_stripes.webp", 1, 1, true, true),
      color: 0xfff0d2, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const bathStripes = new THREE.Mesh(new THREE.PlaneGeometry(3.85, 4.25), bathStripeMat);
    bathStripes.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    bathStripes.position.set(15.35, yF + 0.194, 13.30);
    g.add(bathStripes); dynObjs.push(bathStripes);
    this.wonderFadeMats.push({ m: bathStripeMat, base: 0.48, kind: "parasite" });

    // 프리스탠딩 화이트 새틴 욕조 (얇은 5.5cm 벽면 + 바닥 AO 음영 + 크롬 필러 수전 + 월넛 사이드 테이블)
    const tubMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaece9, roughness: 0.12, metalness: 0.02, clearcoat: 0.92, clearcoatRoughness: 0.06, envMapIntensity: 1.45,
    });
    addBox(1.06, 0.10, 2.08, tubMat, 15.65, yF + 0.25, 13.30);
    addBox(0.06, 0.56, 2.16, tubMat, 15.12, yF + 0.48, 13.30);
    addBox(0.06, 0.56, 2.16, tubMat, 16.18, yF + 0.48, 13.30);
    addBox(1.12, 0.56, 0.06, tubMat, 15.65, yF + 0.48, 12.25);
    addBox(1.12, 0.56, 0.06, tubMat, 15.65, yF + 0.48, 14.35);
    addAoBox(15.65, yF + 0.18, 13.30, 1.48, 2.48, 0.84);
    const fSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.92, 12), chromeMat);
    fSpout.position.set(16.36, yF + 0.64, 13.26);
    const fArm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.028, 0.028), chromeMat);
    fArm.position.set(16.24, yF + 1.08, 13.26);
    g.add(fSpout, fArm);
    // 슬림 블랙 프레임 월넛 사이드 테이블 + 유리병
    addWBox(0.50, 0.16, 0.44, walnutPanelMat, 14.62, yF + 0.64, 14.22, 1.4, 1.4);
    addBox(0.505, 0.012, 0.012, blackSteelMat, 14.62, yF + 0.64, 14.00);
    for (const sx of [-0.23, 0.23]) for (const sz of [-0.20, 0.20]) {
      addBox(0.018, 0.39, 0.018, blackSteelMat, 14.62 + sx, yF + 0.375, 14.22 + sz);
    }
    addBox(0.48, 0.018, 0.018, blackSteelMat, 14.62, yF + 0.19, 14.02);
    addBox(0.48, 0.018, 0.018, blackSteelMat, 14.62, yF + 0.19, 14.42);
    addAoBox(14.62, yF + 0.18, 14.22, 0.72, 0.66, 0.72);
    addBox(0.24, 0.035, 0.10, blackSteelMat, 14.78, yF + 0.198, 12.92, 0, 0.08, 0);
    addBox(0.24, 0.035, 0.10, blackSteelMat, 14.80, yF + 0.198, 13.06, 0, -0.05, 0);

    // ★ 욕실 남벽(z=16.12): 튀어나온 노란 네모 제거 -> 4분할 박스 진짜 0.58m 오목 오렌지 니치 월넛장! ★
    const cabZ = 15.72; // 앞면 = 15.34, 뒷면 = 16.10
    addWBox(1.12, H - 0.18, 0.76, walnutPanelMat, 14.48, yF + 0.18 + (H - 0.18) * 0.5, cabZ, 1.8, 2.6);
    addWBox(1.12, H - 0.18, 0.76, walnutPanelMat, 16.82, yF + 0.18 + (H - 0.18) * 0.5, cabZ, 1.8, 2.6);
    addWBox(1.22, 1.48,     0.76, walnutPanelMat, 15.65, yF + 0.18 + 0.74, cabZ, 1.8, 2.6);
    addWBox(1.22, H - 2.94, 0.76, walnutPanelMat, 15.65, yF + 2.94 + (H - 2.94) * 0.5, cabZ, 1.8, 2.6);
    // 도어 실선 리빌 + 깊은 0.58m 내부 벽(z=16.02) burnt-amber 코브 조명 + 작은 어메니티 병들
    const nicheBackMat = new THREE.MeshStandardMaterial({ color: 0x6c2808, emissive: 0x9e3408, emissiveIntensity: 0.95, roughness: 0.72 });
    this.wonderFadeMats.push({ m: nicheBackMat, base: 1.0, baseEmissive: 0.95, kind: "parasite", keepOpaque: true });
    addBox(1.22, 1.28, 0.08, nicheBackMat, 15.65, yF + 2.30, 16.02);
    addBox(1.14, 0.024, 0.04, warmCoveMat, 15.65, yF + 2.91, 15.56);
    addGraze(15.65, yF + 2.28, 15.96, 1.20, 1.24, Math.PI, 0, 0.65);
    for (const [bx, bh, br] of [[15.32, 0.22, 0.036], [15.46, 0.16, 0.030], [15.62, 0.25, 0.038], [15.80, 0.14, 0.042], [15.96, 0.19, 0.032]]) {
      const ab = new THREE.Mesh(new THREE.CylinderGeometry(br, br, bh, 10), blackSteelMat);
      ab.position.set(bx, yF + 1.66 + bh * 0.5, 15.68);
      g.add(ab);
    }

    // 욕실 북벽(z=10.52): 플로팅 월넛 세면대 + 블랙 베슬볼 + 크롬 P트랩 + 거울 + 황금빛 천장 코브 그레이즈!
    addWBox(2.90, 0.14, 0.62, walnutPanelMat, 15.35, yF + 1.02, 10.84, 2.0, 1.5);
    addBox(0.74, 0.21, 0.44, blackSteelMat, 15.35, yF + 1.195, 10.84);
    const pTrap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.46, 10), chromeMat);
    pTrap.position.set(15.35, yF + 0.72, 10.84);
    g.add(pTrap);
    const mirrorMat = new THREE.MeshPhysicalMaterial({ color: 0x9aa4a8, metalness: 0.96, roughness: 0.03, envMapIntensity: 2.1 });
    addBox(1.24, 1.56, 0.04, blackSteelMat, 15.35, yF + 2.34, 10.54);
    addBox(1.18, 1.50, 0.05, mirrorMat, 15.35, yF + 2.34, 10.55);
    addBox(4.80, 0.035, 0.06, warmCoveMat, 15.1, yF + H - 0.06, 10.58);
    addGraze(15.1, yF + H - 1.55, 10.54, 4.9, 3.0, 0, 0, 0.56);

    // ── 10. 거실 주인공 가구: 로우프로파일 4인 슬레이트블루 모듈 소파 · 데이베드 · 2단 겹침 월넛 커피 테이블 ──
    const sofaGrp = new THREE.Group();
    sofaGrp.position.set(0.0, yF, -4.20);
    addBox(7.24, 0.055, 1.08, blackSteelMat, 0, 0.16, 0, 0, 0, 0, sofaGrp);
    for (const lx of [-3.35, -1.72, 0.0, 1.72, 3.35]) {
      addBox(0.028, 0.15, 0.028, chromeMat, lx, 0.075, -0.44, 0, 0, 0, sofaGrp);
      addBox(0.028, 0.15, 0.028, chromeMat, lx, 0.075,  0.44, 0, 0, 0, sofaGrp);
      addBox(0.028, 0.018, 0.96, chromeMat, lx, 0.01, 0, 0, 0, 0, sofaGrp);
    }
    const seatGeo    = makeBeveledPadGeo(1.36, 1.14, 0.24, 0.10, 0.048, 8);
    const backGeo    = makeBeveledPadGeo(1.28, 0.28, 0.64, 0.09, 0.048, 8);
    const rearBolGeo = makeBeveledPadGeo(1.24, 0.20, 0.48, 0.06, 0.034, 6);
    for (let i = 0; i < 4; i++) {
      const mx = -2.10 + i * 1.40;
      const sc = new THREE.Mesh(seatGeo, sofaMat);    sc.position.set(mx, 0.19, 0.02);
      const bk = new THREE.Mesh(backGeo, sofaMat);    bk.position.set(mx, 0.40, 0.37); bk.rotation.x = -0.22;
      const rb = new THREE.Mesh(rearBolGeo, sofaMat); rb.position.set(mx, 0.36, 0.52); rb.rotation.x = -0.10;
      sofaGrp.add(sc, bk, rb);
    }
    const armGeo    = makeBeveledPadGeo(0.92, 1.18, 0.35, 0.09, 0.044, 8);
    const armCapGeo = makeBeveledPadGeo(0.80, 0.92, 0.12, 0.07, 0.034, 6);
    for (const sx of [-1, 1]) {
      const am = new THREE.Mesh(armGeo, sofaMat);    am.position.set(sx * 3.26, 0.19, 0.02);
      const ac = new THREE.Mesh(armCapGeo, sofaMat); ac.position.set(sx * 3.29, 0.51, 0.04);
      sofaGrp.add(am, ac);
    }
    g.add(sofaGrp);
    addAoBox(0.0, yF, -4.20, 7.95, 1.62, 0.80);

    // 창가 로우프로파일 더블 데이베드 오토만 (클릭 착석 #4, #5)
    const dayGrp = new THREE.Group();
    dayGrp.position.set(-4.65, yF, -7.05);
    addBox(2.85, 0.05, 1.24, blackSteelMat, 0, 0.15, 0, 0, 0, 0, dayGrp);
    for (const lx of [-1.18, 0.0, 1.18]) {
      addBox(0.026, 0.14, 0.026, chromeMat, lx, 0.07, -0.50, 0, 0, 0, dayGrp);
      addBox(0.026, 0.14, 0.026, chromeMat, lx, 0.07,  0.50, 0, 0, 0, dayGrp);
      addBox(0.026, 0.018, 1.06, chromeMat, lx, 0.01, 0, 0, 0, 0, dayGrp);
    }
    const dayPad = new THREE.Mesh(makeBeveledPadGeo(3.04, 1.40, 0.23, 0.10, 0.044, 8), sofaMat);
    dayPad.position.set(0, 0.18, 0);
    const bolGeo = makeBeveledPadGeo(1.40, 0.28, 0.19, 0.08, 0.042, 8);
    const bolL = new THREE.Mesh(bolGeo, sofaMat); bolL.position.set(-0.73, 0.39, 0.38);
    const bolR = new THREE.Mesh(bolGeo, sofaMat); bolR.position.set( 0.73, 0.39, 0.38);
    dayGrp.add(dayPad, bolL, bolR);
    g.add(dayGrp);
    addAoBox(-4.65, yF, -7.05, 3.50, 1.80, 0.76);

    // 2단 비대칭 겹침 다크 월넛 커피 테이블 (실사 월넛 포토스캔!)
    const tblG = new THREE.Group();
    tblG.position.set(-0.35, yF, -6.70);
    addWBox(3.15, 0.068, 1.48, walnutPanelMat, -0.24, 0.36,  0.12, 2.2, 1.4, tblG);
    addWBox(2.94, 0.064, 1.42, walnutPanelMat,  0.30, 0.23, -0.15, 2.2, 1.4, tblG);
    for (const [lx, lz, lh] of [[-1.52, 0.68, 0.35], [-1.52, -0.44, 0.35], [1.04, 0.68, 0.35], [1.48, -0.68, 0.22], [1.48, 0.38, 0.22], [-0.82, -0.68, 0.22]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, lh, 12), chromeMat);
      leg.position.set(lx, lh * 0.5, lz);
      tblG.add(leg);
    }
    addBox(0.60, 0.022, 0.38, blackSteelMat, -0.52, 0.405, 0.14, 0, 0.12, 0, tblG);
    const cupMat = new THREE.MeshPhysicalMaterial({ color: 0xeaf4fa, transparent: true, opacity: 0.42, roughness: 0.04, clearcoat: 1.0 });
    for (const [cx, cz] of [[-0.64, 0.10], [-0.38, 0.18]]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.10, 14), cupMat);
      cup.position.set(cx, 0.466, cz);
      tblG.add(cup);
    }
    addBox(0.38, 0.032, 0.50, stoneSlabMat, 0.48, 0.41, 0.05, 0, -0.15, 0, tblG);
    g.add(tblG); dynObjs.push(tblG);
    addAoBox(-0.35, yF, -6.70, 3.85, 2.05, 0.76);

    // ── 11. 저조도·고대비 물리 역제곱(decay=2.0) 7점 조명 (하얗게 날림 방지!) ──
    const lawnL    = new THREE.PointLight(0x88bef0, 138, 30, 2.0); lawnL.position.set(xL + 2.0, yF + 3.2, -1.2);
    const bambooL  = new THREE.PointLight(0xd4f0c4, 118, 24, 2.0); bambooL.position.set(bamCX, yF + 2.9, zB - 1.4);
    const sofaL    = new THREE.PointLight(0xffb464,  88, 19, 2.0); sofaL.position.set(-0.3, yF + 3.9, -5.2);
    const barL     = new THREE.PointLight(0xff9b44,  94, 17, 2.0); barL.position.set(9.8, yF + 3.0, -9.8);
    const kitchenL = new THREE.PointLight(0xd8e8f4,  78, 19, 2.0); kitchenL.position.set(16.0, yF + 3.6, 6.6);
    const bathL    = new THREE.PointLight(0xffd298,  86, 15, 2.0); bathL.position.set(15.5, yF + 3.3, 13.3);
    const tentL    = new THREE.PointLight(0xff9e34,   0, 18, 2.0); tentL.position.set(xL - 7.4, yF + 1.2, -1.2);
    g.add(lawnL, bambooL, sofaL, barL, kitchenL, bathL, tentL);

    const wEntryLawn    = { l: lawnL,    base: 138, kind: "parasite" };
    const wEntryBamboo  = { l: bambooL,  base: 118, kind: "parasite" };
    const wEntrySofa    = { l: sofaL,    base:  88, kind: "parasite" };
    const wEntryBar     = { l: barL,     base:  94, kind: "parasite" };
    const wEntryKitchen = { l: kitchenL, base:  78, kind: "parasite" };
    const wEntryBath    = { l: bathL,    base:  86, kind: "parasite" };
    const wEntryTent    = { l: tentL,    base:   0, kind: "parasite" };
    this.wonderLights.push(wEntryLawn, wEntryBamboo, wEntrySofa, wEntryBar, wEntryKitchen, wEntryBath, wEntryTent);

    this._pr = {
      isRain: false,
      skyMat, lawnMat, pineRealMat, gardenPanoMat, gardenDayTex, gardenRainTex,
      bamPhotoMat, bamDayTex, bamRainTex, kDoorMat,
      lawnFloorWashMat, bamFloorWashMat, bathGlowMat, bathStripeMat,
      tipiGrp, rainGrp, rainTex, glassRainTex, bambooGrp, morseMat, lawnL,
      wEntries: { lawn: wEntryLawn, bamboo: wEntryBamboo, sofa: wEntrySofa, bar: wEntryBar, kitchen: wEntryKitchen, bath: wEntryBath, tent: wEntryTent },
    };

    if (this.parasiteWeather === "rain") this._syncParasiteWeather();

    this._optimizeMobileMaterials(g);
    batchStaticGroup(g, dynObjs);
    g.visible = !!(this.pal && this.pal.parasite);
    this.scene.add(g);
    this.parasiteGroup = g;
  };

  proto._syncParasiteWeather = function() {
    const pr = this._pr;
    if (!pr) return;
    const isRain = this.parasiteWeather === "rain";
    pr.isRain = isRain;
    pr.tipiGrp.visible = isRain;
    pr.rainGrp.visible = isRain;
    pr.gardenPanoMat.map = isRain ? pr.gardenRainTex : pr.gardenDayTex;
    pr.gardenPanoMat.needsUpdate = true;
    pr.bamPhotoMat.map = isRain ? pr.bamRainTex : pr.bamDayTex;
    pr.bamPhotoMat.needsUpdate = true;
    if (isRain) {
      pr.skyMat.uniforms.uTop.value.setHex(0x050a12);
      pr.skyMat.uniforms.uHoriz.value.setHex(0x122030);
      pr.skyMat.uniforms.uBot.value.setHex(0x030608);
      pr.lawnMat.color.setHex(0x284034);
      pr.lawnMat.roughness = 0.22;
      pr.pineRealMat.color.setHex(0x28423a);
      pr.kDoorMat.color.setHex(0x2d4644);
      pr.lawnFloorWashMat.opacity = 0.42;
      pr.bamFloorWashMat.opacity = 0.20;
      pr.bathGlowMat.color.setHex(0x9fb8cf);
      pr.bathStripeMat.opacity = 0.16;
      pr.wEntries.lawn.base = 42;
      pr.wEntries.bamboo.base = 28;
      pr.wEntries.sofa.base = 112;
      pr.wEntries.bar.base = 126;
      pr.wEntries.kitchen.base = 46;
      pr.wEntries.bath.base = 62;
      pr.wEntries.tent.base = 168;
    } else {
      pr.skyMat.uniforms.uTop.value.setHex(0x2d4e72);
      pr.skyMat.uniforms.uHoriz.value.setHex(0x7c9cb8);
      pr.skyMat.uniforms.uBot.value.setHex(0x111a14);
      pr.skyMat.uniforms.uFlash.value = 0.0;
      pr.lawnMat.color.setHex(0xd0dfd2);
      pr.lawnMat.roughness = 0.88;
      pr.pineRealMat.color.setHex(0xc2d8c4);
      pr.kDoorMat.color.setHex(0xffffff);
      pr.lawnFloorWashMat.opacity = 1.0;
      pr.bamFloorWashMat.opacity = 1.0;
      pr.bathGlowMat.color.setHex(0xfff4e0);
      pr.bathStripeMat.opacity = 0.48;
      pr.wEntries.lawn.base = 138;
      pr.wEntries.bamboo.base = 118;
      pr.wEntries.sofa.base = 88;
      pr.wEntries.bar.base = 94;
      pr.wEntries.kitchen.base = 78;
      pr.wEntries.bath.base = 86;
      pr.wEntries.tent.base = 0;
    }
    pr.lawnMat.needsUpdate = true;
    const darkOn = (this.zone === "lounge") ? 0 : Math.pow(Math.max(0, 1 - this.dim), 1.4);
    Object.values(pr.wEntries).forEach((e) => { e.l.intensity = e.base * darkOn; });
  };

}
