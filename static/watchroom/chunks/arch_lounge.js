// arch_lounge.js — Lazy-loaded 3D Theater Architecture Chunk (v368)
import * as THREE from "/watchroom/vendor/three/build/three.module.js";

export function install(Theater, ctx) {
  const { BANQUETTE_ZS, CAFE_PILLARS, CAFE_TABLES, COMMUNAL_TABLE, LOUNGE, LOUNGE_FLOOR_Y, LOUNGE_SEAT_COUNT, ROOM, SEATS, THEATER_SEAT_COUNT, batchStaticGroup, loadPbrTex, makeCanvasTex, makeSignPlane } = ctx;
  const proto = Theater.prototype;

  proto._buildCafeLounge = function() {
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
  };
}
