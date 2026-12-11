// arch_liminal.js — Lazy-loaded 3D Theater Architecture Chunk (v368)
import * as THREE from "/watchroom/vendor/three/build/three.module.js";

export function install(Theater, ctx) {
  const { DOOR_H, LOUNGE, LOUNGE_FLOOR_Y, ROOM, SEAT_LAYOUTS, SEAT_ROWS, applyBoxUV, batchStaticGroup, buildSeatPoseForTheme, clamp, frutigerTerrainY, getChairContactShadowMat, groundY, loadPbrTex, makeBeveledPadGeo, makeCurvedBackGeo, makeSculptedBowlGeo, makeTubeCurveGeo, makeTulipBaseGeo, rowBaseY, rowBaseZ } = ctx;
  const proto = Theater.prototype;

  proto._buildFrutigerArchitecture = function() {
    const g = new THREE.Group();
    const excludeBatch = [];
    const aniso = this.maxAniso;
    const isMob = !!this.isMobile;
    const W = "/watchroom/textures/wonder/";
    const F = "/watchroom/textures/frutiger/";
    const C = "/watchroom/textures/cinema/";
    const wallW = ROOM.xMax - ROOM.xMin;
    const midZ = (ROOM.zMax + ROOM.zMin) / 2;
    const yF = LOUNGE_FLOOR_Y;
    const scrW = 23.0, scrH = 12.94, scrY = 18.4, scrZ = -23.4;

    // 텍스처 로더 (신규 Frutiger 에셋은 ?v=421 개별 버스팅으로 타 테마 캐시 유지)
    const loadFaTex = (file, opts = {}) => {
      const tx = loadPbrTex(F + file + "?v=421", {
        repeat: opts.repeat || [1, 1],
        color: opts.color !== false,
        aniso: opts.noAniso ? 1 : aniso,
      });
      tx.wrapS = opts.wrapS || THREE.ClampToEdgeWrapping;
      tx.wrapT = opts.wrapT || THREE.ClampToEdgeWrapping;
      if (opts.noAniso) {
        tx.generateMipmaps = false;
        tx.minFilter = THREE.LinearFilter;
        tx.magFilter = THREE.LinearFilter;
      }
      return tx;
    };

    // YouTube CSS3D punch-hole(alpha=0)을 오염시키지 않는 알파 보존 가산 블렌딩
    const safeAddBlend = {
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    };

    const fx = {
      timeUniforms: [],
      panoMat: null,
      bounceMats: [],
      turbines: [],
      ripples: [],
      mists: [],
      bubbles: [],
      px: 0,
      py: 0,
      walkFade: 1.0,
      yF,
    };
    this.frutigerFx = fx;

    // 1. 360° 맑고 푸른 하늘 · 흰 뭉게구름 스카이 돔 (야외 360° 자유 보행 배경)
    const skyTex = loadPbrTex(W + "fa_skydome_360.webp", { repeat: [1, 1], color: true, aniso });
    skyTex.wrapS = THREE.RepeatWrapping;
    skyTex.wrapT = THREE.ClampToEdgeWrapping;
    const skyDomeMat = new THREE.MeshBasicMaterial({
      map: skyTex, color: 0xffffff, side: THREE.BackSide, fog: false, depthWrite: false,
    });
    this.dimFixedMats.push({ m: skyDomeMat, base: new THREE.Color(0xffffff) });
    this.wonderFadeMats.push({ m: skyDomeMat, base: 1.0, kind: "frutiger" });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(190, 48, 32), skyDomeMat);
    skyDome.position.set(0, 6.0, 4.0);
    g.add(skyDome);
    excludeBatch.push(skyDome);

    // 2. 핵심 포토리얼리스틱 프루티거 에어로 3D 하이브리드 재질 팔레트
    const glossWhiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xf6fcff, roughness: 0.08, metalness: 0.04,
      clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.55,
    });
    const steelRibMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaf4fa, roughness: 0.16, metalness: 0.22,
      clearcoat: 0.72, clearcoatRoughness: 0.08, envMapIntensity: 1.45,
    });
    const satinChromeMat = new THREE.MeshStandardMaterial({
      color: 0xeef7ff, roughness: 0.12, metalness: 0.94, envMapIntensity: 1.65,
    });
    const cyanHaloMat = new THREE.MeshStandardMaterial({
      color: 0xb6f8ff, emissive: 0x3ce0ff, emissiveIntensity: 1.45,
      roughness: 0.14, metalness: 0.06,
    });
    const aeroGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xc2f5ff, roughness: 0.03, metalness: 0.04,
      clearcoat: 1.0, clearcoatRoughness: 0.02, iridescence: 0.42, iridescenceIOR: 1.33,
      envMapIntensity: 1.85, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
    });
    const acrylicHeadMat = new THREE.MeshPhysicalMaterial({
      color: 0xdffbff, roughness: 0.04, metalness: 0.02,
      clearcoat: 1.0, clearcoatRoughness: 0.02, iridescence: 0.35, iridescenceIOR: 1.33,
      envMapIntensity: 2.0, transparent: true, opacity: 0.44, depthWrite: false,
    });
    const glossyFloorMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1faff,
      map: loadPbrTex(W + "fa_floor_albedo.webp", { repeat: [9, 13], color: true, aniso }),
      roughnessMap: loadPbrTex(W + "fa_resin_rough.webp", { repeat: [9, 13], color: false, aniso }),
      roughness: 0.10, metalness: 0.03, clearcoat: 0.95, clearcoatRoughness: 0.04, envMapIntensity: 1.60,
    });
    this.wonderFadeMats.push(
      { m: aeroGlassMat, base: 0.16, kind: "frutiger" },
      { m: acrylicHeadMat, base: 0.44, kind: "frutiger" },
      { m: cyanHaloMat, base: 1.0, baseEmissive: 1.45, kind: "frutiger" },
    );

    // 3. ★ 원경 레이어: 정면 대칭 유리 바이오돔 곡면 파노라마 + 1:1 정렬 깊이맵 2.5D 변위 셰이더 ★
    const panoTex = loadFaTex("fa_bg_panorama.webp", { color: true });
    const depthTex = loadFaTex("fa_bg_depth.webp", { color: false, noAniso: true });
    const panoTheta = Math.PI * 0.62;
    const panoR = 40.5;
    const panoGeo = new THREE.CylinderGeometry(
      panoR, panoR, 38.5, isMob ? 48 : 88, isMob ? 28 : 48, true,
      Math.PI - panoTheta * 0.5, panoTheta
    );
    const panoMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uMap: { value: panoTex },
        uDepth: { value: depthTex },
        uParallax: { value: new THREE.Vector2(0, 0) },
        uDepthScale: { value: 2.35 },
        uFade: { value: 1.0 },
        uWalkFade: { value: 1.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: `
        uniform sampler2D uDepth;
        uniform float uDepthScale;
        varying vec2 vUv;
        varying float vDepth;
        void main() {
          vec2 imgUv = vec2(1.0 - uv.x, uv.y);
          vUv = imgUv;
          float d = texture2D(uDepth, imgUv).r;
          vDepth = d;
          vec3 radialIn = normalize(vec3(-position.x, 0.0, -position.z));
          vec3 displaced = position + radialIn * ((d - 0.35) * uDepthScale);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform sampler2D uDepth;
        uniform vec2 uParallax;
        uniform float uFade;
        uniform float uWalkFade;
        uniform float uTime;
        varying vec2 vUv;
        varying float vDepth;
        void main() {
          // 2단계 반복 시차 보정으로 곡면 유리 리브·발코니·외부 언덕의 부드러운 깊이감 생성
          float d0 = texture2D(uDepth, vUv).r;
          vec2 off1 = uParallax * (d0 - 0.38);
          float d1 = texture2D(uDepth, clamp(vUv + off1 * 0.5, 0.004, 0.996)).r;
          vec2 sampleUv = clamp(vUv + uParallax * (d1 - 0.38), 0.004, 0.996);
          vec3 col = texture2D(uMap, sampleUv).rgb;
          // 우상단 천장 채광의 아주 미세한 햇살 호흡
          float sunD = length((sampleUv - vec2(0.62, 0.91)) * vec2(1.3, 1.7));
          float sunPulse = 0.045 + 0.025 * sin(uTime * 0.55);
          col += vec3(0.95, 0.99, 1.0) * exp(-sunD * sunD * 3.8) * sunPulse;
          // 좌·우·상·하 가장자리를 360° 하늘 돔 및 초원·라군과 자연스럽게 페더 블렌딩
          float edgeX = smoothstep(0.0, 0.13, vUv.x) * smoothstep(1.0, 0.87, vUv.x);
          float edgeY = smoothstep(0.0, 0.11, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
          float alpha = edgeX * edgeY * uFade * uWalkFade;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * mix(0.18, 1.0, uFade), alpha);
        }
      `,
    });
    const panoMesh = new THREE.Mesh(panoGeo, panoMat);
    panoMesh.position.set(0, yF + 10.4, 2.0);
    panoMesh.renderOrder = -10;
    g.add(panoMesh);
    excludeBatch.push(panoMesh);
    fx.panoMat = panoMat;
    fx.timeUniforms.push(panoMat.uniforms.uTime);
    this.wonderFadeMats.push({ m: panoMat, base: 1.0, kind: "frutiger" });

    // 4. ★ 중경 레이어: 대칭 아쿠아 유리 스크린 아치 & 쌍둥이 폭포 프레임 (SCREEN_PLAZA 1:1 정렬) ★
    const archTex = loadFaTex("fa_screen_arch.webp", { color: true });
    const archW = scrW / 0.620;  // 37.10m (내부 개구부 0.189~0.811 -> 23.07m)
    const archH = scrH / 0.586;  // 22.08m (내부 개구부 0.206~0.794 -> 12.98m)
    const archMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: archTex },
        uTime: { value: 0.0 },
        uFade: { value: 1.0 },
        uBounce: { value: new THREE.Color(0x62e2ff) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uTime;
        uniform float uFade;
        uniform vec3 uBounce;
        varying vec2 vUv;
        void main() {
          // 16:9 비디오/유튜브 CSS3D 구멍 픽셀은 무조건 폐기 (색 번짐·헤이즈 0%)
          if (vUv.x > 0.1905 && vUv.x < 0.8095 && vUv.y > 0.2075 && vUv.y < 0.7925) discard;
          vec4 tx = texture2D(uMap, vUv);
          float a = tx.a * uFade;
          if (a < 0.025) discard;
          vec3 col = tx.rgb;
          // 아치 내측 발광 시안 엣지에 은은한 호흡 + 스크린 반사광 연동
          float cyanGlow = smoothstep(0.55, 0.92, col.g) * smoothstep(0.60, 0.94, col.b);
          float pulse = 0.08 + 0.06 * sin(uTime * 1.45 + vUv.y * 5.0);
          col += uBounce * cyanGlow * pulse;
          gl_FragColor = vec4(col, a);
        }
      `,
    });
    const archMesh = new THREE.Mesh(new THREE.PlaneGeometry(archW, archH), archMat);
    archMesh.position.set(0, scrY, scrZ + 0.16);
    archMesh.renderOrder = 1;
    g.add(archMesh);
    excludeBatch.push(archMesh);
    fx.timeUniforms.push(archMat.uniforms.uTime);
    fx.bounceMats.push(archMat);
    this.wonderFadeMats.push({ m: archMat, base: 1.0, kind: "frutiger" });

    // 스크린 후면 펄-화이트 불투명 백플레이트 (뒤쪽 자유 보행 시 깔끔한 건축 마감)
    const backPlate = new THREE.Mesh(new THREE.BoxGeometry(scrW + 0.24, scrH + 0.24, 0.26), glossWhiteMat);
    backPlate.position.set(0, scrY, scrZ - 0.28);
    g.add(backPlate);
    excludeBatch.push(backPlate);

    // 5. ★ 쌍둥이 폭포수 다중 스크롤 GLSL 리본 + 3D 반원형 수조 + 확산 리플 + 상승 미스트 ★
    const wfShaderMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      ...safeAddBlend,
      uniforms: {
        uTime: { value: 0.0 },
        uFade: { value: 1.0 },
        uBounce: { value: new THREE.Color(0x7eeeff) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uFade;
        uniform vec3 uBounce;
        varying vec2 vUv;
        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        void main() {
          vec2 uv1 = vec2(vUv.x * 7.5, vUv.y * 2.6 + uTime * 0.92);
          vec2 uv2 = vec2(vUv.x * 14.0 + 3.1, vUv.y * 4.4 + uTime * 1.48);
          float n1 = vnoise(uv1);
          float n2 = vnoise(uv2);
          float streak = smoothstep(0.36, 0.84, n1 * 0.62 + n2 * 0.38);
          float foamBot = pow(1.0 - vUv.y, 2.8) * (0.45 + 0.55 * n2);
          float foamTop = pow(vUv.y, 4.2) * 0.55;
          float edgeX = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
          float edgeY = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.90, vUv.y);
          float inten = (streak * 0.52 + foamBot * 0.62 + foamTop * 0.38) * edgeX * edgeY;
          vec3 col = mix(uBounce, vec3(0.95, 0.995, 1.0), clamp(streak * 0.65 + foamBot, 0.0, 1.0));
          gl_FragColor = vec4(col, inten * 0.58 * uFade);
        }
      `,
    });
    fx.timeUniforms.push(wfShaderMat.uniforms.uTime);
    fx.bounceMats.push(wfShaderMat);
    this.wonderFadeMats.push({ m: wfShaderMat, base: 1.0, kind: "frutiger" });

    const waterNorm = loadPbrTex(W + "fa_water_normal.webp", { repeat: [26, 26], color: false, aniso });
    this.frutigerWaterNorm = waterNorm;
    const poolWaterMat = new THREE.MeshPhysicalMaterial({
      color: 0x26d0f2, emissive: 0x0b6c8c, emissiveIntensity: 0.30,
      normalMap: waterNorm, normalScale: new THREE.Vector2(0.30, 0.30),
      roughness: 0.04, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.95,
    });
    this.wonderFadeMats.push({ m: poolWaterMat, base: 1.0, baseEmissive: 0.30, kind: "frutiger" });

    const mistTex = loadFaTex("fa_mist.webp", { color: true });
    const wfX = 15.64;
    const wfH = 16.4;
    const rippleGeo = new THREE.RingGeometry(0.68, 0.86, 36);
    rippleGeo.rotateX(-Math.PI / 2);

    for (const sx of [-1, 1]) {
      const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(2.35, wfH, 1, 1), wfShaderMat);
      ribbon.position.set(sx * wfX, yF + wfH * 0.5, scrZ + 0.30);
      ribbon.renderOrder = 2;
      g.add(ribbon);
      excludeBatch.push(ribbon);

      // 폭포 하단 2단 유광 화이트 반원형 수조
      const rimOuter = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.24, 14, 36), glossWhiteMat);
      rimOuter.rotation.x = Math.PI / 2;
      rimOuter.position.set(sx * wfX, yF + 0.20, scrZ + 0.55);
      const rimGlow = new THREE.Mesh(new THREE.TorusGeometry(2.74, 0.055, 8, 36), cyanHaloMat);
      rimGlow.rotation.x = Math.PI / 2;
      rimGlow.position.set(sx * wfX, yF + 0.26, scrZ + 0.55);
      const poolDisc = new THREE.Mesh(new THREE.CircleGeometry(2.85, 36), poolWaterMat);
      poolDisc.rotation.x = -Math.PI / 2;
      poolDisc.position.set(sx * wfX, yF + 0.22, scrZ + 0.55);
      g.add(rimOuter, rimGlow, poolDisc);

      // 확산 리플 링 3겹
      for (let ri = 0; ri < 3; ri++) {
        const rMat = new THREE.MeshBasicMaterial({
          color: 0xdcfaff, transparent: true, opacity: 0.45, depthWrite: false, ...safeAddBlend,
        });
        const rMesh = new THREE.Mesh(rippleGeo, rMat);
        rMesh.position.set(sx * wfX, yF + 0.255 + ri * 0.003, scrZ + 0.55);
        rMesh.renderOrder = 2;
        g.add(rMesh);
        excludeBatch.push(rMesh);
        fx.ripples.push({ mesh: rMesh, mat: rMat, phase: ri / 3 + (sx > 0 ? 0.18 : 0) });
      }

      // 상승 물보라 미스트 스프라이트
      const mistCnt = isMob ? 3 : 6;
      for (let mi = 0; mi < mistCnt; mi++) {
        const mMat = new THREE.SpriteMaterial({
          map: mistTex, color: 0xe6fbff, transparent: true, opacity: 0.34, depthWrite: false, ...safeAddBlend,
        });
        const sp = new THREE.Sprite(mMat);
        const bx = sx * wfX + ((mi % 3) - 1) * 0.82;
        const bz = scrZ + 0.72 + ((mi % 2) - 0.5) * 0.7;
        sp.position.set(bx, yF + 0.7, bz);
        sp.renderOrder = 3;
        g.add(sp);
        excludeBatch.push(sp);
        fx.mists.push({
          sprite: sp, mat: mMat,
          bx, by: yF + 0.55, bz,
          phase: mi / mistCnt + (sx > 0 ? 0.35 : 0),
          speed: 0.28 + (mi % 3) * 0.07,
          baseScale: 2.3 + (mi % 3) * 0.65,
        });
      }
    }

    // 스크린 하단 중앙 단차 플린스 + 아쿠아 LED 라인 + 반사 수면 띠
    const plinthStep1 = new THREE.Mesh(makeBeveledPadGeo(25.6, 5.2, 0.22, 1.4, 0.04, 10), glossWhiteMat);
    plinthStep1.position.set(0, yF, scrZ + 2.2);
    const plinthStep2 = new THREE.Mesh(makeBeveledPadGeo(23.8, 3.8, 0.38, 1.1, 0.04, 10), glossWhiteMat);
    plinthStep2.position.set(0, yF, scrZ + 1.6);
    const plinthLed = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.055, 0.07), cyanHaloMat);
    plinthLed.position.set(0, yF + 0.39, scrZ + 3.48);
    g.add(plinthStep1, plinthStep2, plinthLed);

    const bounceMat = new THREE.MeshBasicMaterial({
      color: 0x72e8ff, transparent: true, opacity: 0.22, depthWrite: false, ...safeAddBlend,
    });
    const bounceStrip = new THREE.Mesh(new THREE.PlaneGeometry(24.0, 7.6), bounceMat);
    bounceStrip.rotation.x = -Math.PI / 2;
    bounceStrip.position.set(0, yF + 0.028, scrZ + 8.0);
    g.add(bounceStrip);
    excludeBatch.push(bounceStrip);
    fx.bounceMats.push(bounceMat);
    this.wonderFadeMats.push({ m: bounceMat, base: 0.22, kind: "frutiger" });

    // 6. 실내 바닥 위 수중 커스틱(Water Caustics) 일렁임 레이어 (알파 보존 가산 블렌딩)
    const makeCausticTex = () => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 256;
      const c2 = cv.getContext("2d");
      c2.fillStyle = "#000000";
      c2.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 40; i++) {
        const cx = (i * 73) % 256, cy = (i * 137) % 256, r = 18 + (i % 5) * 9;
        for (const ox of [-256, 0, 256]) {
          for (const oy of [-256, 0, 256]) {
            const gr = c2.createRadialGradient(cx + ox, cy + oy, r * 0.45, cx + ox, cy + oy, r);
            gr.addColorStop(0.0, "rgba(0,0,0,0)");
            gr.addColorStop(0.72, "rgba(110,235,255,0.20)");
            gr.addColorStop(0.88, "rgba(218,252,255,0.38)");
            gr.addColorStop(1.0, "rgba(0,0,0,0)");
            c2.fillStyle = gr;
            c2.beginPath();
            c2.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
            c2.fill();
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
      map: causticTex, color: 0x9cf4ff, transparent: true, opacity: 0.20, depthWrite: false, ...safeAddBlend,
    });
    this.wonderFadeMats.push({ m: causticOverlayMat, base: 0.20, kind: "frutiger" });
    const floorCaustic = new THREE.Mesh(new THREE.PlaneGeometry(wallW - 3.6, ROOM.zMax - ROOM.zMin - 2.4), causticOverlayMat);
    floorCaustic.rotation.x = -Math.PI / 2;
    floorCaustic.position.set(0, yF + 0.022, midZ);
    g.add(floorCaustic);

    // 7. ★ 3D 타원형 유리 · 화이트 스틸 바이오돔 천장 리브 + 중앙 시안 LED 스파인 ★
    const domeSpanX = ROOM.xMax + 0.8; // 20.4m
    const domeBaseY = yF + 11.4;       // 21.6m
    const domeRiseY = 10.6;            // 최정상 32.2m
    const archZs = [-17.5, -10.5, -3.5, 3.5, 10.5, 17.5, 24.5];
    for (const az of archZs) {
      const pts = [];
      for (let s = 0; s <= 22; s++) {
        const ang = (s / 22) * Math.PI;
        pts.push(new THREE.Vector3(-Math.cos(ang) * domeSpanX, domeBaseY + Math.sin(ang) * domeRiseY, az));
      }
      const ribGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.22, 8, false);
      g.add(new THREE.Mesh(ribGeo, steelRibMat));
    }
    // 천장 종방향 퍼린(purlin) 5줄 + 중앙 아쿠아 발광 스파인
    for (const frac of [0.18, 0.34, 0.50, 0.66, 0.82]) {
      const ang = frac * Math.PI;
      const px = -Math.cos(ang) * domeSpanX;
      const py = domeBaseY + Math.sin(ang) * domeRiseY;
      const pLen = 46.5;
      const purlin = new THREE.Mesh(new THREE.BoxGeometry(frac === 0.50 ? 0.34 : 0.18, 0.18, pLen), steelRibMat);
      purlin.position.set(px, py, 3.5);
      g.add(purlin);
      if (frac === 0.50) {
        const spineGlow = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.07, pLen - 0.8), cyanHaloMat);
        spineGlow.position.set(px, py - 0.11, 3.5);
        g.add(spineGlow);
      }
    }

    // 8. ★ 2층 곡면 유리 발코니 + 측면 수로 · 유리 난간 + 바람 흔들림 양치식물 전경 레이어 ★
    const foliageTex = loadFaTex("fa_fg_foliage.webp", { color: true });
    const foliageMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: foliageTex },
        uTime: { value: 0.0 },
        uFade: { value: 1.0 },
      },
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float tip = smoothstep(0.08, 1.0, uv.y);
          p.x += sin(uTime * 1.45 + wp.z * 0.42 + wp.x * 0.3) * 0.11 * tip;
          p.z += cos(uTime * 1.15 + wp.z * 0.36) * 0.05 * tip;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uFade;
        varying vec2 vUv;
        void main() {
          vec4 tx = texture2D(uMap, vUv);
          float a = tx.a * uFade;
          if (a < 0.08) discard;
          gl_FragColor = vec4(tx.rgb * mix(0.22, 1.0, uFade), a);
        }
      `,
    });
    fx.timeUniforms.push(foliageMat.uniforms.uTime);
    this.wonderFadeMats.push({ m: foliageMat, base: 1.0, kind: "frutiger" });

    const planterTex = loadFaTex("fa_fg_planter.webp", { color: true });
    const planterMat = new THREE.MeshBasicMaterial({
      map: planterTex, transparent: true, alphaTest: 0.06, depthWrite: false, side: THREE.DoubleSide,
    });
    this.wonderFadeMats.push({ m: planterMat, base: 1.0, kind: "frutiger" });

    const balcY = yF + 6.4;
    const balcLen = 46.0;
    const folGeo = new THREE.PlaneGeometry(4.6, 2.35, 4, 3);
    const planterGeo = new THREE.PlaneGeometry(6.8, 5.1);

    for (const sx of [-1, 1]) {
      const bx = sx * (ROOM.xMax - 1.55);
      // 2층 캔틸레버 발코니 슬래브 + 하단 시안 LED 엣지 + 유리 난간 + 크롬 핸드레일
      const slab = new THREE.Mesh(makeBeveledPadGeo(3.4, balcLen, 0.46, 0.45, 0.08, 8), glossWhiteMat);
      slab.position.set(bx, balcY, 3.2);
      const cove = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.075, balcLen - 1.2), cyanHaloMat);
      cove.position.set(sx * (ROOM.xMax - 3.18), balcY + 0.08, 3.2);
      const bGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.15, balcLen - 1.0), aeroGlassMat);
      bGlass.position.set(sx * (ROOM.xMax - 3.14), balcY + 1.03, 3.2);
      const bRail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, balcLen - 0.8, 10), satinChromeMat);
      bRail.rotation.x = Math.PI / 2;
      bRail.position.set(sx * (ROOM.xMax - 3.14), balcY + 1.62, 3.2);
      g.add(slab, cove, bGlass, bRail);

      // V자형 건축 지지 기둥 3쌍 (중앙 z = 2..10 야외 출입 포털 비워둠)
      for (const pz of [-13.5, -1.5, 13.5, 23.0]) {
        for (const tilt of [-0.22, 0.22]) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 11.8, 12), glossWhiteMat);
          col.position.set(sx * (ROOM.xMax - 0.55), yF + 5.7, pz + tilt * 3.8);
          col.rotation.x = tilt;
          g.add(col);
        }
      }

      // 2층 발코니 식재(바람에 흔들리는 양치식물 카드)
      for (const fz of [-14.0, -7.5, -1.0, 6.0, 13.0, 20.0]) {
        const fm = new THREE.Mesh(folGeo, foliageMat);
        fm.position.set(sx * (ROOM.xMax - 2.65), balcY + 1.42, fz);
        fm.rotation.y = sx > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
        if (sx < 0) fm.scale.x = -1;
        g.add(fm);
        excludeBatch.push(fm);
      }

      // 1층 좌·우 실내 터콰이즈 반사 수로 + 유리 난간 (z = 2..10 브리지 출입구 제외)
      for (const [cz, clen] of [[-8.8, 19.6], [19.0, 16.8]]) {
        const canalWater = new THREE.Mesh(new THREE.PlaneGeometry(3.2, clen), poolWaterMat);
        canalWater.rotation.x = -Math.PI / 2;
        canalWater.position.set(sx * (ROOM.xMax - 1.85), yF + 0.08, cz);
        const curb = new THREE.Mesh(makeBeveledPadGeo(0.32, clen + 0.3, 0.28, 0.12, 0.04, 6), glossWhiteMat);
        curb.position.set(sx * (ROOM.xMax - 3.45), yF, cz);
        const curbGlow = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.05, clen - 0.2), cyanHaloMat);
        curbGlow.position.set(sx * (ROOM.xMax - 3.58), yF + 0.16, cz);
        const lGlass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.02, clen - 0.2), aeroGlassMat);
        lGlass.position.set(sx * (ROOM.xMax - 3.45), yF + 0.78, cz);
        const lRail = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, clen, 10), satinChromeMat);
        lRail.rotation.x = Math.PI / 2;
        lRail.position.set(sx * (ROOM.xMax - 3.45), yF + 1.31, cz);
        g.add(canalWater, curb, curbGlow, lGlass, lRail);
      }

      // 1층 측면 실사 양치식물 전경 화단 카드 (좌우 대칭 배치, 패럴랙스 깊이감)
      const pFront = new THREE.Mesh(planterGeo, planterMat);
      pFront.position.set(sx * 14.3, yF + 2.15, -3.2);
      pFront.rotation.y = sx > 0 ? -0.34 : 0.34;
      if (sx < 0) pFront.scale.x = -1;
      pFront.renderOrder = 1;
      g.add(pFront);
      excludeBatch.push(pFront);

      const pMid = new THREE.Mesh(planterGeo, planterMat);
      pMid.position.set(sx * 14.9, yF + 2.05, 12.6);
      pMid.rotation.y = sx > 0 ? -0.46 : 0.46;
      pMid.scale.set(sx < 0 ? -0.92 : 0.92, 0.92, 1);
      pMid.renderOrder = 1;
      g.add(pMid);
      excludeBatch.push(pMid);

      // 수로 내부 추가 흔들림 양치식물 덤불
      for (const fz of [-13.2, -7.8, 16.5, 22.8]) {
        const gf = new THREE.Mesh(folGeo, foliageMat);
        gf.position.set(sx * (ROOM.xMax - 1.95), yF + 1.08, fz);
        gf.rotation.y = sx > 0 ? -Math.PI * 0.48 : Math.PI * 0.48;
        gf.scale.set(sx < 0 ? -0.95 : 0.95, 0.88, 1);
        g.add(gf);
        excludeBatch.push(gf);
      }

      // 좌·우 야외 연결 유리 보드워크 브리지 (frutigerTerrainY 좌표 일치)
      const portalArch = new THREE.Mesh(new THREE.TorusGeometry(4.1, 0.34, 12, 32, Math.PI), glossWhiteMat);
      portalArch.rotation.y = Math.PI / 2;
      portalArch.position.set(sx * (ROOM.xMax - 0.35), yF + 3.1, 6.0);
      const portalGlow = new THREE.Mesh(new THREE.TorusGeometry(3.82, 0.06, 8, 32, Math.PI), cyanHaloMat);
      portalGlow.rotation.y = Math.PI / 2;
      portalGlow.position.set(sx * (ROOM.xMax - 0.35), yF + 3.1, 6.0);
      const brLen = 26.5;
      const brX = sx * (ROOM.xMax + brLen * 0.5 - 0.2);
      const brDeck = new THREE.Mesh(makeBeveledPadGeo(brLen, 6.8, 0.28, 0.18, 0.03, 8), glossyFloorMat);
      brDeck.position.set(brX, yF - 0.26, 6.0);
      const brG1 = new THREE.Mesh(new THREE.BoxGeometry(brLen - 0.4, 0.05, 0.07), cyanHaloMat);
      brG1.position.set(brX, yF + 0.02, 2.68);
      const brG2 = brG1.clone(); brG2.position.z = 9.32;
      g.add(portalArch, portalGlow, brDeck, brG1, brG2);
    }

    // 후면 오픈 아치 포털 + 야외 초원 연결 유리 브리지
    const rearArch = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.38, 12, 32, Math.PI), glossWhiteMat);
    rearArch.position.set(0, yF + 3.4, ROOM.zMax - 0.2);
    const rearGlow = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.065, 8, 32, Math.PI), cyanHaloMat);
    rearGlow.position.set(0, yF + 3.4, ROOM.zMax - 0.2);
    const rearBrLen = 17.5;
    const rearBrZ = ROOM.zMax + rearBrLen * 0.5 - 0.3;
    const rearBrDeck = new THREE.Mesh(makeBeveledPadGeo(8.6, rearBrLen, 0.28, 0.20, 0.03, 8), glossyFloorMat);
    rearBrDeck.position.set(0, yF - 0.26, rearBrZ);
    const rearBrG1 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, rearBrLen - 0.4), cyanHaloMat);
    rearBrG1.position.set(-4.22, yF + 0.02, rearBrZ);
    const rearBrG2 = rearBrG1.clone(); rearBrG2.position.x = 4.22;
    g.add(rearArch, rearGlow, rearBrDeck, rearBrG1, rearBrG2);

    // 전면 데크
    const frontDeck = new THREE.Mesh(makeBeveledPadGeo(wallW + 4.4, 9.2, 0.42, 0.6, 0.05, 10), glossyFloorMat);
    frontDeck.position.set(0, yF - 0.40, ROOM.zMin - 2.0);
    g.add(frontDeck);

    // 9. ★ 야외: 터콰이즈 라군 + 블리스 초원 + 바람 흔들림 풀잎 + 회전 3D 풍력발전기 6기 ★
    const lagoonMat = new THREE.MeshPhysicalMaterial({
      color: 0x20c4ee, emissive: 0x0b6688, emissiveIntensity: 0.22,
      normalMap: waterNorm, normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.04, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.85,
    });
    this.wonderFadeMats.push({ m: lagoonMat, base: 1.0, baseEmissive: 0.22, kind: "frutiger" });
    const lagoon = new THREE.Mesh(new THREE.CircleGeometry(168, 64), lagoonMat);
    lagoon.rotation.x = -Math.PI / 2;
    lagoon.position.set(0, yF - 0.42, 2.0);
    g.add(lagoon);

    const grassTex = loadPbrTex(W + "fa_bliss_grass.webp", { repeat: [22, 10], color: true, aniso });
    const grassNrm = loadPbrTex(W + "fa_bliss_grass_nrm.webp", { repeat: [22, 10], color: false, aniso });
    const hillMat = new THREE.MeshStandardMaterial({
      map: grassTex, normalMap: grassNrm, normalScale: new THREE.Vector2(0.88, 0.88),
      color: 0xbaf072, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.44,
    });
    const hillGeo = new THREE.RingGeometry(40, 156, 72, 20);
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

    // 3D 바람 흔들림 풀잎 (단 1 Draw Call, 모바일 경량화)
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
    const outBladeCnt = isMob ? 2000 : 4800;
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

    // 회전하는 야외 3D 풍력발전기 6기
    const bladeShapeGeo = new THREE.BoxGeometry(0.46, 9.6, 0.14);
    bladeShapeGeo.translate(0, 4.8, 0);
    [
      [-74, -42, 26, 0.42, 0.52],
      [-58, -62, 22, 0.28, 0.61],
      [-82,  26, 25, 1.25, 0.48],
      [ 72, -46, 27, -0.40, 0.55],
      [ 86,  18, 24, -1.18, 0.46],
      [ 46,  68, 23, -2.55, 0.58],
    ].forEach(([tx, tz, thH, yaw, spd], ti) => {
      const ty = frutigerTerrainY(tx, tz) - 0.5;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.72, thH, 12), glossWhiteMat);
      mast.position.set(tx, ty + thH * 0.5, tz);
      const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.48, 2.2, 10), glossWhiteMat);
      nacelle.rotation.x = Math.PI / 2;
      nacelle.rotation.y = yaw;
      nacelle.position.set(tx, ty + thH, tz);
      g.add(mast, nacelle);

      const hub = new THREE.Group();
      hub.position.set(tx + Math.sin(yaw) * 1.18, ty + thH, tz + Math.cos(yaw) * 1.18);
      hub.rotation.y = yaw;
      const rotor = new THREE.Group();
      rotor.add(new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), glossWhiteMat));
      for (let bi = 0; bi < 3; bi++) {
        const bl = new THREE.Mesh(bladeShapeGeo, glossWhiteMat);
        bl.rotation.z = (bi * Math.PI * 2) / 3;
        rotor.add(bl);
      }
      rotor.rotation.z = ti * 1.1;
      hub.add(rotor);
      g.add(hub);
      excludeBatch.push(hub);
      fx.turbines.push({ rotor, speed: spd });
    });

    // 10. ★ 우상단 사선 자연광 갓레이(God-rays) + 부유 비누방울 스프라이트(fa_bubble.webp) + 미세 먼지 ★
    const godRayMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      ...safeAddBlend,
      uniforms: { uTime: { value: 0.0 }, uFade: { value: 1.0 } },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uFade;
        varying vec2 vUv;
        void main() {
          float across = sin(vUv.x * 3.14159265);
          float rays = 0.65 + 0.35 * sin(vUv.x * 18.0 + uTime * 0.45);
          float along = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
          float a = pow(max(0.0, across), 1.8) * along * rays * 0.095 * uFade;
          gl_FragColor = vec4(0.88, 0.98, 1.0, a);
        }
      `,
    });
    fx.timeUniforms.push(godRayMat.uniforms.uTime);
    this.wonderFadeMats.push({ m: godRayMat, base: 1.0, kind: "frutiger" });
    [
      [11.5, yF + 13.8, -11.5, 9.5, 24.0, 0.44],
      [ 7.5, yF + 14.5,   3.5, 8.2, 23.0, 0.40],
    ].forEach(([rx, ry, rz, rw, rh, rotZ]) => {
      const ray = new THREE.Mesh(new THREE.PlaneGeometry(rw, rh), godRayMat);
      ray.position.set(rx, ry, rz);
      ray.rotation.set(0.10, -0.22, rotZ);
      ray.renderOrder = 3;
      g.add(ray);
      excludeBatch.push(ray);
    });

    // 광학 박막 간섭 비누방울 스프라이트 (외곽선 없는 실사 질감, 시야 중앙은 비워 스크린 방해 0%)
    const bubTex = loadFaTex("fa_bubble.webp", { color: true });
    const bubMat = new THREE.SpriteMaterial({
      map: bubTex, color: 0xffffff, transparent: true, opacity: 0.78, depthWrite: false,
    });
    this.wonderFadeMats.push({ m: bubMat, base: 0.78, kind: "frutiger" });
    this.frutigerBubbles = [];
    this.frutigerFish = [];
    const bubSeeds = [
      [-14.6, yF + 2.8, -12.0, 1.35], [ 14.8, yF + 3.2, -11.2, 1.48],
      [-15.8, yF + 7.2,  -4.5, 1.05], [ 16.0, yF + 7.8,  -3.2, 1.26],
      [-13.4, yF + 4.4,   5.2, 1.18], [ 13.8, yF + 5.0,   6.8, 1.42],
      [-15.2, yF + 6.0,  15.0, 1.12], [ 15.0, yF + 6.4,  16.2, 1.08],
      [-11.8, yF + 11.4, -7.0, 1.52], [ 12.2, yF + 12.0, -5.8, 1.65],
      [ -7.2, yF + 14.6,  2.5, 1.22], [  8.0, yF + 15.2,  4.0, 1.36],
      [-13.0, yF + 12.8, 13.5, 1.28], [ 13.4, yF + 13.2, 14.8, 1.15],
      [-16.4, yF + 3.4,   0.8, 0.72], [ 16.6, yF + 4.2,   1.6, 0.84],
      [-12.2, yF + 8.8,  -9.8, 0.68], [ 12.6, yF + 9.2,  -8.4, 0.78],
      [-26.0, yF + 4.0,   6.0, 1.75], [ 26.5, yF + 4.6,   6.0, 1.85],
    ];
    const bubUse = isMob ? bubSeeds.slice(0, 12) : bubSeeds;
    bubUse.forEach(([bx, by, bz, sz], i) => {
      const sp = new THREE.Sprite(bubMat);
      sp.position.set(bx, by, bz);
      sp.scale.set(sz, sz, 1);
      sp.renderOrder = 3;
      g.add(sp);
      excludeBatch.push(sp);
      fx.bubbles.push({
        sprite: sp, bx, by, bz, baseSize: sz,
        ampY: 0.45 + (i % 4) * 0.14,
        ampX: 0.22 + (i % 3) * 0.08,
        speed: 0.36 + (i % 5) * 0.08,
        phase: i * 1.13,
      });
    });

    // 은은한 부유 햇살 미세 입자
    const moteCnt = isMob ? 60 : 140;
    const mPos = new Float32Array(moteCnt * 3);
    const mPhase = new Float32Array(moteCnt);
    for (let i = 0; i < moteCnt; i++) {
      const side = (i % 2 === 0) ? -1 : 1;
      mPos[i * 3]     = side * (7.5 + gRand() * 11.2);
      mPos[i * 3 + 1] = yF + 1.0 + gRand() * 15.5;
      mPos[i * 3 + 2] = -20.0 + gRand() * 44.0;
      mPhase[i] = gRand() * Math.PI * 2;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.BufferAttribute(mPos, 3));
    moteGeo.setAttribute("aPhase", new THREE.BufferAttribute(mPhase, 1));
    const moteMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      ...safeAddBlend,
      uniforms: { uTime: { value: 0.0 }, uFade: { value: 1.0 } },
      vertexShader: `
        attribute float aPhase;
        uniform float uTime;
        varying float vTw;
        void main() {
          vec3 p = position;
          p.y += mod(uTime * 0.26 + aPhase * 2.0, 12.0) - 6.0;
          p.x += sin(uTime * 0.6 + aPhase) * 0.32;
          vTw = 0.55 + 0.45 * sin(uTime * 1.8 + aPhase * 3.1);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(68.0 / max(1.0, -mv.z), 1.8, 5.5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uFade;
        varying float vTw;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float a = pow(1.0 - d, 2.2) * 0.55 * vTw * uFade;
          gl_FragColor = vec4(0.86, 0.98, 1.0, a);
        }
      `,
    });
    const motePts = new THREE.Points(moteGeo, moteMat);
    motePts.renderOrder = 3;
    g.add(motePts);
    excludeBatch.push(motePts);
    fx.timeUniforms.push(moteMat.uniforms.uTime);
    this.wonderFadeMats.push({ m: moteMat, base: 1.0, kind: "frutiger" });

    // 11. ★ 프루티거 에어로 전용 24석: 유광 아쿠아 · 라임 3D 리클라이너 + 투명 아크릴 헤드레스트 + 컵홀더 ★
    //     (SEAT_LAYOUTS.frutiger 클릭·착석 좌표 100% 보존)
    const seatShellMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: loadPbrTex(C + "seat_fullgrain_albedo.webp", { repeat: [1.1, 1.1], color: true, aniso }),
      normalMap: loadPbrTex(C + "seat_fullgrain_normal.webp", { repeat: [1.1, 1.1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.14, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.65,
    });
    const faCnt = 24;
    const faDum = new THREE.Object3D();
    const faCol = new THREE.Color();
    // 종합 시안 배색: 중앙 쪽 생동감 있는 라임 그린, 바깥쪽 글로시 아쿠아 블루
    const faPedGeo  = makeTulipBaseGeo(0.36, 0.085, 0.22, 0.34, 24);
    const faSeatGeo = makeBeveledPadGeo(0.76, 0.68, 0.16, 0.14, 0.04, 10);
    const faBackGeo = makeBeveledPadGeo(0.74, 0.18, 0.78, 0.14, 0.05, 10);
    const faHeadGeo = makeBeveledPadGeo(0.46, 0.08, 0.24, 0.09, 0.025, 8);
    const faArmGeo  = makeBeveledPadGeo(0.11, 0.64, 0.28, 0.04, 0.02, 6);
    const faCupGeo  = new THREE.CylinderGeometry(0.052, 0.044, 0.11, 12, 1, true);
    const faShdGeo  = new THREE.PlaneGeometry(1.24, 1.24); faShdGeo.rotateX(-Math.PI / 2);

    const faBase = new THREE.InstancedMesh(faPedGeo,  satinChromeMat, faCnt);
    const faSeat = new THREE.InstancedMesh(faSeatGeo, seatShellMat, faCnt);
    const faBack = new THREE.InstancedMesh(faBackGeo, seatShellMat, faCnt);
    const faHead = new THREE.InstancedMesh(faHeadGeo, acrylicHeadMat, faCnt);
    const faArmL = new THREE.InstancedMesh(faArmGeo,  satinChromeMat, faCnt);
    const faArmR = new THREE.InstancedMesh(faArmGeo,  satinChromeMat, faCnt);
    const faCup  = new THREE.InstancedMesh(faCupGeo,  acrylicHeadMat, faCnt);
    const faShd  = new THREE.InstancedMesh(faShdGeo,  getChairContactShadowMat(), faCnt);
    for (let i = 0; i < faCnt; i++) {
      const sp = buildSeatPoseForTheme(i, "frutiger");
      const isLime = (sp.col === 2 || sp.col === 3 || sp.col === 4) && (sp.row !== 2 || sp.col === 3);
      faCol.setHex(isLime ? 0x6cd834 : ((sp.col + sp.row) % 2 === 0 ? 0x1eaed4 : 0x2bc4e4));
      faDum.rotation.set(0, 0, 0); faDum.scale.set(1, 1, 1);
      faDum.position.set(sp.x, sp.y + 0.009, sp.z); faDum.updateMatrix(); faShd.setMatrixAt(i, faDum.matrix);
      faDum.position.set(sp.x, sp.y, sp.z); faDum.updateMatrix(); faBase.setMatrixAt(i, faDum.matrix);
      faDum.position.set(sp.x, sp.y + 0.34, sp.z - 0.02); faDum.updateMatrix();
      faSeat.setMatrixAt(i, faDum.matrix); faSeat.setColorAt(i, faCol);
      faDum.position.set(sp.x, sp.y + 0.44, sp.z + 0.27); faDum.rotation.set(0.14, 0, 0); faDum.updateMatrix();
      faBack.setMatrixAt(i, faDum.matrix); faBack.setColorAt(i, faCol);
      faDum.position.set(sp.x, sp.y + 1.24, sp.z + 0.37); faDum.rotation.set(0.10, 0, 0); faDum.updateMatrix();
      faHead.setMatrixAt(i, faDum.matrix);
      faDum.rotation.set(0, 0, 0);
      faDum.position.set(sp.x - 0.42, sp.y + 0.44, sp.z - 0.01); faDum.updateMatrix(); faArmL.setMatrixAt(i, faDum.matrix);
      faDum.position.set(sp.x + 0.42, sp.y + 0.44, sp.z - 0.01); faDum.updateMatrix(); faArmR.setMatrixAt(i, faDum.matrix);
      faDum.position.set(sp.x + 0.42, sp.y + 0.72, sp.z - 0.28); faDum.updateMatrix(); faCup.setMatrixAt(i, faDum.matrix);
    }
    [faBase, faSeat, faBack, faHead, faArmL, faArmR, faCup, faShd].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    g.add(faBase, faSeat, faBack, faHead, faArmL, faArmR, faCup, faShd);

    // 12. 은은한 아쿠아 수중 산란광 2기
    const faAqL = new THREE.PointLight(0x42dcff, 30, 48, 1.5);
    faAqL.position.set(-14.8, yF + 4.8, -14.5);
    const faAqR = new THREE.PointLight(0x42dcff, 30, 48, 1.5);
    faAqR.position.set( 14.8, yF + 4.8, -14.5);
    g.add(faAqL, faAqR);
    this.wonderLights.push(
      { l: faAqL, base: 30, kind: "frutiger" },
      { l: faAqR, base: 30, kind: "frutiger" },
    );

    g.visible = !!(this.pal && this.pal.frutiger);
    batchStaticGroup(g, excludeBatch);
    this.scene.add(g);
    this.frutigerGroup = g;
  }

  /* ── 신 맵 2: 노스탤지어코어 — 천장이 낮은 폐장 후 실내 놀이방 · 오래된 복합상가 (극단적 스팟 명암비 · 깊은 어둠 · 바랜 원색 플라스틱 · 낡은 체크 바닥) ── */;

  proto._buildNostalgiaArchitecture = function() {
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

  /* ── 신 맵 3: 드림코어 — 벽·수족관 0% · 끝없는 초원 & 연보라 황혼 구름 하늘 한가운데 덩그러니 놓인 흰 아치와 문 (모호한 확산광 + 옅은 안개) ── */;

  proto._buildDreamcoreArchitecture = function() {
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

  /* ── 신 맵 4: Y2K — 2000s 하이틴 · 스티커 룸 (핑크 메탈릭 사물함 · 핀보드 콜라주 · 실제 2000s 영화 포스터 · 다이컷 스티커 44장 · CRT TV · 페어리라이트 · 미러볼) ── */;

  proto._buildY2kArchitecture = function() {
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
     (보아 Only One · 신사의 품격 · 버스커버스커 벚꽃 엔딩 낮 — 장난감 소품·네온·분홍 노을 0% · 바랜 베이지 석재 · 회색 보도블록 · 백화 격자 창문 · 연두빛 가로수) */;

  proto._buildAgain2016Architecture = function() {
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
     · 정면 스크린 좌·우 라임/핫핑크 아크릴 컬러블록 + 후면 상단 3인 파노라마 벽화 + 매립 할로겐 다운라이트! */;

  proto._buildWallGirlArchitecture = function() {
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
  };

  proto._buildHk94Architecture = function() {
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

  /* ── 신 맵 7: Y2K 퓨처리즘 (1999~2001 크롬 · 아이스 블루 · 메탈하트 아트리움) ── */;

  proto._buildY2kFutureArchitecture = function() {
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

  /* ── 신 맵 8: 스타워즈 (제국 오비탈 함교 + 실사 PBR 함선 텍스처 우주전!) ── */;
}
