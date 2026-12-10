// arch_retro.js — Lazy-loaded 3D Theater Architecture Chunk (v368)
import * as THREE from "/watchroom/vendor/three/build/three.module.js";

export function install(Theater, ctx) {
  const { LOUNGE_FLOOR_Y, ROOM, SCREEN_CHANEL, SCREEN_POOL, SEATS, SEAT_LAYOUTS, batchStaticGroup, computeColumnXs, loadPbrTex, makeCanvasTex, rowBaseY, rowBaseZ } = ctx;
  const proto = Theater.prototype;

  proto._buildChanelArchitecture = function() {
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
  /* ── 1994 홍콩 (실사 35mm 왕가위 · 크리스토퍼 도일 심야 회랑관 — 애니메이션/게임 느낌 0%) ── */;

  proto._buildMallsoftArchitecture = function() {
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

  /* ── 신 맵 11: 트윈 픽스 · 레드 룸 (The Black Lodge — 데이비드 린치 1990 실사 35mm, 극장 구조 0%!) ── */;

  proto._buildTwinPeaksArchitecture = function() {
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

  /* ── 신 맵 12 (18 HALLS 완성): 풀코어 (Poolcore · 리미널 실내 타일 수영장 — 극장 구조 0%!) ── */;

  proto._buildPoolcoreArchitecture = function() {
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

  /* ── 신 맵 13 (19번째 관): 1989 한국 백화점 (100% 순수 실사 건축 PBR · 폐점 후 아날로그 백화점 아케이드!) ── */;

  /* ══════════════════════════════════════════════════════════════════════════
     v372 전면 리뉴얼: 1989 한국 백화점 (롯데·신세계·미도파·태화 감성 중앙 아트리움!)
     - 폐점 회색 셔터 제거 → 따뜻한 3800K 주백색·할로겐 영업 중 백화점 로비
     - 2층 스모크 유리·황동 발코니 난간 + 대형 세로 세일 현수막 4폭
     - 백라이트 매장 코너 간판 10개 + 쇼윈도 디스플레이 + 1989 층별 안내 키오스크
     - 황동 원형 아날로그 벽시계 + 화강암 실내 관엽수 플랜터 + 바닥 대리석 인레이
  ══════════════════════════════════════════════════════════════════════════ */
  proto._buildKdept89Architecture = function() {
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

    // 1. 1989 한국 고급 백화점 웜 대리석 · 황동 · 월넛 · 아크릴 루버 PBR 재질
    const travertineMat = new THREE.MeshStandardMaterial({
      color: 0xe6dac4,
      map: loadPbrTex(W + "kd89_travertine_albedo.webp", { repeat: [1, 2], color: true, aniso }),
      normalMap: loadPbrTex(W + "kd89_travertine_normal.webp", { repeat: [1, 2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: loadPbrTex(W + "kd89_travertine_rough.webp", { repeat: [1, 2], color: false, aniso }),
      roughness: 0.48, metalness: 0.02, envMapIntensity: 0.65,
    });
    const ceilTileMat = new THREE.MeshStandardMaterial({
      color: 0xe4dfd2,
      map: loadPbrTex(W + "nc_ceil_tile_albedo.webp", { repeat: [8, 12], color: true, aniso }),
      normalMap: loadPbrTex(W + "nc_ceil_tile_normal.webp", { repeat: [8, 12], color: false, aniso }),
      normalScale: new THREE.Vector2(0.70, 0.70),
      roughnessMap: loadPbrTex(W + "nc_ceil_tile_rough.webp", { repeat: [8, 12], color: false, aniso }),
      roughness: 0.84, metalness: 0.02, envMapIntensity: 0.30,
    });
    const sideCeilMat = new THREE.MeshStandardMaterial({
      color: 0xe2dbcc,
      map: loadPbrTex(W + "nc_ceil_tile_albedo.webp", { repeat: [2, 12], color: true, aniso }),
      normalMap: loadPbrTex(W + "nc_ceil_tile_normal.webp", { repeat: [2, 12], color: false, aniso }),
      normalScale: new THREE.Vector2(0.70, 0.70),
      roughness: 0.84, metalness: 0.02, envMapIntensity: 0.32,
    });
    const graniteMat = new THREE.MeshStandardMaterial({
      color: 0x5c534c,
      map: loadPbrTex(L + "marble_albedo.webp", { repeat: [2, 2], color: true, aniso }),
      normalMap: loadPbrTex(L + "marble_normal.webp", { repeat: [2, 2], color: false, aniso }),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.28, metalness: 0.05, envMapIntensity: 0.95,
    });
    const burgundyMarbleMat = new THREE.MeshStandardMaterial({
      color: 0x5c2228,
      map: loadPbrTex(L + "marble_albedo.webp", { repeat: [1, 14], color: true, aniso }),
      roughness: 0.20, metalness: 0.06, envMapIntensity: 1.15,
    });
    const brownMarbleMat = new THREE.MeshStandardMaterial({
      color: 0x4b382a,
      map: loadPbrTex(L + "marble_albedo.webp", { repeat: [1, 14], color: true, aniso }),
      roughness: 0.22, metalness: 0.05, envMapIntensity: 1.10,
    });
    const walnutMat = new THREE.MeshStandardMaterial({
      color: 0x6b472d,
      map: loadPbrTex(L + "walnut_albedo.webp", { repeat: [1, 2], color: true, aniso }),
      normalMap: loadPbrTex(L + "walnut_normal.webp", { repeat: [1, 2], color: false, aniso }),
      roughnessMap: loadPbrTex(L + "walnut_rough.webp", { repeat: [1, 2], color: false, aniso }),
      roughness: 0.36, metalness: 0.03, envMapIntensity: 0.72,
    });
    const darkBronzeMat = new THREE.MeshStandardMaterial({
      color: 0x2d231c,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 3], color: false, aniso }),
      roughness: 0.34, metalness: 0.80, envMapIntensity: 0.96,
    });
    const brushedSteelMat = new THREE.MeshStandardMaterial({
      color: 0xc8ccd0,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [1, 3], color: true, aniso }),
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 3], color: false, aniso }),
      roughnessMap: loadPbrTex(C + "brushed_metal_rough.webp", { repeat: [1, 3], color: false, aniso }),
      roughness: 0.22, metalness: 0.92, envMapIntensity: 1.45,
    });
    const agedBrassMat = new THREE.MeshStandardMaterial({
      color: 0xd4ae5c,
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [1, 2], color: false, aniso }),
      roughness: 0.22, metalness: 0.92, envMapIntensity: 1.55,
    });
    const smokeGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b2e24, roughness: 0.08, metalness: 0.10, clearcoat: 1.0,
      transparent: true, opacity: 0.42, envMapIntensity: 1.65,
    });
    const glassCaseMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6f0ec, roughness: 0.05, metalness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.04,
      transparent: true, opacity: 0.24, envMapIntensity: 1.65,
    });
    const velvetPadMat = new THREE.MeshStandardMaterial({
      color: 0x621822,
      map: loadPbrTex(C + "velvet_seat_albedo.webp", { repeat: [2, 1], color: true, aniso }),
      normalMap: loadPbrTex(C + "velvet_seat_normal.webp", { repeat: [2, 1], color: false, aniso }),
      roughness: 0.88, metalness: 0.0, envMapIntensity: 0.22,
    });
    const benchVinylMat = new THREE.MeshStandardMaterial({
      color: 0x582420,
      map: loadPbrTex(C + "seat_fullgrain_albedo.webp", { repeat: [1.5, 1.0], color: true, aniso }),
      normalMap: loadPbrTex(C + "seat_fullgrain_normal.webp", { repeat: [1.5, 1.0], color: false, aniso }),
      roughness: 0.36, metalness: 0.04, envMapIntensity: 0.72,
    });
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x264c2c, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.36 });
    const soilMat    = new THREE.MeshStandardMaterial({ color: 0x2c2218, roughness: 0.95 });

    const trofferGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff5dc, transparent: true, opacity: 0.95 });
    const downlightMat   = new THREE.MeshBasicMaterial({ color: 0xffe4b0, transparent: true, opacity: 0.94 });
    const fluorBarMat    = new THREE.MeshBasicMaterial({ color: 0xfff6e4, transparent: true, opacity: 0.92 });
    const warmHaloMat    = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xffe8b8, transparent: true, opacity: 0.18,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    this.wonderFadeMats.push(
      { m: trofferGlowMat, base: 0.95, kind: "kdept89" },
      { m: downlightMat,   base: 0.94, kind: "kdept89" },
      { m: fluorBarMat,    base: 0.92, kind: "kdept89" },
      { m: warmHaloMat,    base: 0.18, kind: "kdept89" },
    );

    // ── 고해상도 1989 한국 백화점 그래픽 캔버스 텍스처 생성기 ──
    const makeBannerTex = (bg1, bg2, borderCol, titleTop, mainTxt, subTxt, footTxt) => {
      const t = makeCanvasTex(512, (ctx, w, h) => {
        const grd = ctx.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, bg1); grd.addColorStop(1, bg2);
        ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
        // 1989 직물 미세 질감
        ctx.strokeStyle = "rgba(255,255,255,0.04)"; ctx.lineWidth = 2;
        for (let y = 0; y < h; y += 8) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
        // 이중 금박 테두리
        ctx.strokeStyle = borderCol; ctx.lineWidth = 10; ctx.strokeRect(18, 18, w - 36, h - 36);
        ctx.lineWidth = 3; ctx.strokeRect(34, 34, w - 68, h - 68);
        // 상단 엠블럼 리본
        ctx.fillStyle = borderCol; ctx.fillRect(72, 68, w - 144, 58);
        ctx.fillStyle = bg1; ctx.font = "900 28px 'Noto Sans KR', sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(titleTop, w / 2, 97);
        // 세로 강조 타이틀 (80년대 한국 백화점 현수막 감성)
        ctx.fillStyle = "#fff8e8";
        const chars = Array.from(mainTxt);
        const startY = 205, stepY = Math.min(118, (h - 420) / Math.max(1, chars.length));
        ctx.font = `900 ${chars.length > 5 ? 78 : 94}px 'Batang', 'Noto Serif KR', serif`;
        chars.forEach((ch, idx) => {
          ctx.fillStyle = "rgba(0,0,0,0.34)";
          ctx.fillText(ch, w / 2 + 4, startY + idx * stepY + 4);
          ctx.fillStyle = (idx % 2 === 0) ? "#fff9eb" : "#ffe08a";
          ctx.fillText(ch, w / 2, startY + idx * stepY);
        });
        // 하단 기간/층수 안내
        ctx.fillStyle = borderCol; ctx.fillRect(58, h - 220, w - 116, 4);
        ctx.fillStyle = "#ffe6a6"; ctx.font = "800 30px 'Noto Sans KR', sans-serif";
        ctx.fillText(subTxt, w / 2, h - 165);
        ctx.fillStyle = "#f5ecd8"; ctx.font = "700 24px 'Noto Sans KR', sans-serif";
        ctx.fillText(footTxt, w / 2, h - 108);
      }, { w: 384, h: 960, color: true, aniso });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };

    const makeCornerSignTex = (title, sub, bgHex, accentHex) => {
      const t = makeCanvasTex(512, (ctx, w, h) => {
        ctx.fillStyle = bgHex; ctx.fillRect(0, 0, w, h);
        // 상·하 금빛 아크릴 띠
        ctx.fillStyle = accentHex; ctx.fillRect(0, 0, w, 10); ctx.fillRect(0, h - 10, w, 10);
        ctx.strokeStyle = "rgba(255,236,188,0.45)"; ctx.lineWidth = 3;
        ctx.strokeRect(14, 16, w - 28, h - 32);
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillStyle = "#fff6dc"; ctx.font = "900 54px 'Batang', 'Noto Serif KR', serif";
        ctx.fillText(title, w / 2, h * 0.44);
        ctx.fillStyle = accentHex; ctx.font = "700 22px 'Noto Sans KR', sans-serif";
        ctx.fillText(sub, w / 2, h * 0.78);
      }, { w: 640, h: 160, color: true, aniso });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };

    const makeShowWindowTex = (themeType, accentCol) => {
      const t = makeCanvasTex(512, (ctx, w, h) => {
        // 따뜻한 백화점 매장 내부 공간 원근 조명
        const grd = ctx.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, "#4a3826"); grd.addColorStop(0.28, "#8f7150");
        grd.addColorStop(0.75, "#5c4530"); grd.addColorStop(1, "#2a1e14");
        ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
        // 천장 할로겐 스포트 콘 3줄
        for (const sx of [w * 0.22, w * 0.5, w * 0.78]) {
          const sp = ctx.createRadialGradient(sx, 20, 8, sx, h * 0.55, w * 0.26);
          sp.addColorStop(0, "rgba(255,244,210,0.52)");
          sp.addColorStop(0.6, "rgba(255,222,165,0.14)");
          sp.addColorStop(1, "rgba(255,220,160,0)");
          ctx.fillStyle = sp; ctx.fillRect(0, 0, w, h);
        }
        // 매장 뒷벽 선반 / 브라운관 가전 / 부티크 행거
        if (themeType === "elec") {
          // 1989 가전·하이파이 매장 (CRT TV 6대 + 콤포넌트 오디오 랙!)
          for (let row = 0; row < 2; row++) {
            const sy = 150 + row * 155;
            ctx.fillStyle = "#2b2119"; ctx.fillRect(30, sy + 95, w - 60, 14);
            for (let col = 0; col < 3; col++) {
              const bx = 56 + col * 142;
              ctx.fillStyle = "#1c1c1e"; ctx.fillRect(bx, sy, 114, 92);
              ctx.fillStyle = "#2f3b44"; ctx.fillRect(bx + 10, sy + 10, 78, 62);
              // 브라운관 반사 하이라이트
              const cg = ctx.createLinearGradient(bx + 10, sy + 10, bx + 88, sy + 72);
              cg.addColorStop(0, "rgba(180,225,255,0.34)"); cg.addColorStop(1, "rgba(40,60,80,0.1)");
              ctx.fillStyle = cg; ctx.fillRect(bx + 10, sy + 10, 78, 62);
              ctx.fillStyle = "#c8a252"; ctx.fillRect(bx + 94, sy + 18, 12, 5);
              ctx.fillStyle = "#d93636"; ctx.beginPath(); ctx.arc(bx + 100, sy + 76, 3.5, 0, Math.PI * 2); ctx.fill();
            }
          }
        } else if (themeType === "fashion") {
          // 1989 숙녀·신사 정장 쇼윈도 (단상 + 마네킹 실루엣 + 커튼)
          ctx.fillStyle = "#3a251c"; ctx.fillRect(0, h - 96, w, 96);
          ctx.fillStyle = "#c8a252"; ctx.fillRect(0, h - 98, w, 5);
          for (const [mx, suitCol] of [[w * 0.28, "#3e2228"], [w * 0.52, "#1f2b3a"], [w * 0.76, "#5a4632"]]) {
            ctx.fillStyle = "#d8c4a4"; ctx.beginPath(); ctx.arc(mx, 154, 18, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = suitCol;
            ctx.beginPath(); ctx.moveTo(mx - 36, 184); ctx.lineTo(mx + 36, 184); ctx.lineTo(mx + 28, 355); ctx.lineTo(mx - 28, 355); ctx.closePath(); ctx.fill();
            ctx.fillStyle = "#f4ebd8"; ctx.beginPath(); ctx.moveTo(mx - 10, 184); ctx.lineTo(mx + 10, 184); ctx.lineTo(mx, 232); ctx.closePath(); ctx.fill();
            ctx.fillStyle = "#b88a42"; ctx.fillRect(mx - 4, 355, 8, 62);
          }
        } else {
          // 1989 화장품·시계·보석 3단 조명 진열장
          for (let row = 0; row < 3; row++) {
            const sy = 118 + row * 118;
            ctx.fillStyle = "#e8d2a6"; ctx.fillRect(42, sy + 72, w - 84, 8);
            ctx.fillStyle = "rgba(255,244,210,0.28)"; ctx.fillRect(42, sy + 2, w - 84, 68);
            for (let i = 0; i < 7; i++) {
              const px = 64 + i * 56;
              const bh = 32 + ((i * 17 + row * 11) % 24);
              ctx.fillStyle = (i % 3 === 0) ? accentCol : ((i % 3 === 1) ? "#d9b468" : "#f2e6cf");
              ctx.fillRect(px, sy + 72 - bh, 22, bh);
              ctx.fillStyle = "#b88e40"; ctx.fillRect(px + 5, sy + 72 - bh - 9, 12, 9);
            }
          }
        }
        // 매장 유리 반사 사선
        ctx.fillStyle = "rgba(255,250,235,0.06)";
        ctx.beginPath(); ctx.moveTo(w * 0.15, 0); ctx.lineTo(w * 0.42, 0); ctx.lineTo(w * 0.12, h); ctx.lineTo(-w * 0.15, h); ctx.closePath(); ctx.fill();
      }, { w: 512, h: 512, color: true, aniso });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };

    const makeDirectoryTex = () => {
      const t = makeCanvasTex(512, (ctx, w, h) => {
        ctx.fillStyle = "#241714"; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#d4ae5c"; ctx.lineWidth = 10; ctx.strokeRect(14, 14, w - 28, h - 28);
        ctx.fillStyle = "#5c1822"; ctx.fillRect(24, 24, w - 48, 86);
        ctx.fillStyle = "#ffe5a3"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = "900 38px 'Batang', 'Noto Serif KR', serif";
        ctx.fillText("층 별 안 내", w / 2, 56);
        ctx.font = "700 18px 'Noto Sans KR', sans-serif"; ctx.fillStyle = "#f2dec0";
        ctx.fillText("FLOOR GUIDE · 1989", w / 2, 92);
        const rows = [
          ["6F", "전문식당가 · 스카이라운지 · 옥상공원"],
          ["5F", "가전 · 오디오 · 가구 · 혼수특선"],
          ["4F", "아동복 · 완구 · 스포츠 · 레저"],
          ["3F", "신사정장 · 와이셔츠 · 넥타이"],
          ["2F", "숙녀복 · 모피 · 영캐주얼"],
          ["1F", "화장품 · 시계 · 귀금속 · 피혁"],
          ["B1", "수퍼마켓 · 식품관 · 양과자점"],
        ];
        rows.forEach(([fl, desc], i) => {
          const y = 148 + i * 74;
          ctx.fillStyle = "rgba(212,174,92,0.16)"; ctx.fillRect(32, y - 24, 72, 48);
          ctx.fillStyle = "#ffd980"; ctx.textAlign = "center"; ctx.font = "900 28px 'Archivo', sans-serif";
          ctx.fillText(fl, 68, y);
          ctx.fillStyle = "#f8f0df"; ctx.textAlign = "left"; ctx.font = "700 22px 'Noto Sans KR', sans-serif";
          ctx.fillText(desc, 120, y);
          ctx.fillStyle = "rgba(212,174,92,0.22)"; ctx.fillRect(32, y + 34, w - 64, 2);
        });
      }, { w: 512, h: 680, color: true, aniso });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };

    const makeClockFaceTex = () => {
      const t = makeCanvasTex(512, (ctx, w, h) => {
        const cx = w / 2, cy = h / 2, R = w * 0.46;
        ctx.fillStyle = "#faf2e0"; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#9e7a34"; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(cx, cy, R - 8, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = "#2a1e16"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, R - 24, 0, Math.PI * 2); ctx.stroke();
        const nums = ["12","1","2","3","4","5","6","7","8","9","10","11"];
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        nums.forEach((n, i) => {
          const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
          ctx.fillStyle = "#241812"; ctx.font = "900 36px 'Batang', serif";
          ctx.fillText(n, cx + Math.cos(a) * (R - 58), cy + Math.sin(a) * (R - 58));
          ctx.strokeStyle = "#8a6828"; ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * (R - 22), cy + Math.sin(a) * (R - 22));
          ctx.lineTo(cx + Math.cos(a) * (R - 36), cy + Math.sin(a) * (R - 36));
          ctx.stroke();
        });
        ctx.fillStyle = "#6c4e24"; ctx.font = "800 20px 'Batang', serif";
        ctx.fillText("1989 · SEOUL", cx, cy + 72);
        // 시침 (10시 10분 백화점 개점 감성!)
        ctx.strokeStyle = "#1c1410"; ctx.lineCap = "round";
        ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx - 72, cy - 42); ctx.stroke();
        ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 104, cy - 62); ctx.stroke();
        ctx.fillStyle = "#b82828"; ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
      }, { w: 512, h: 512, color: true, aniso });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };

    // 2. 천장 어쿠스틱 텍스 + 아크릴 루버 조명 + 2층 아트리움 발코니 난간 & 황동 핸드레일!
    const centerCeil = new THREE.Mesh(new THREE.PlaneGeometry(wallW + 0.4, roomD + 0.4), ceilTileMat);
    centerCeil.rotation.x = Math.PI / 2;
    centerCeil.position.set(0, hallCeilY, midZ);
    g.add(centerCeil);

    // 바닥 중앙 대리석 기하학 인레이 라인 (버건디 + 황동 띠)
    const centerRunner = new THREE.Mesh(new THREE.PlaneGeometry(3.6, roomD - 4.0), burgundyMarbleMat);
    centerRunner.rotation.x = -Math.PI / 2;
    centerRunner.position.set(0, yF + 0.012, midZ);
    g.add(centerRunner);
    for (const bx of [-1.86, 1.86]) {
      const bLine = new THREE.Mesh(new THREE.PlaneGeometry(0.08, roomD - 4.0), agedBrassMat);
      bLine.rotation.x = -Math.PI / 2;
      bLine.position.set(bx, yF + 0.014, midZ);
      g.add(bLine);
    }

    for (const sx of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.68, roomD - 1.0), brownMarbleMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(sx * 11.4, yF + 0.014, midZ);
      const sideCeil = new THREE.Mesh(new THREE.BoxGeometry(7.20, 0.42, roomD + 0.4), sideCeilMat);
      sideCeil.position.set(sx * 16.20, sideCeilY, midZ);
      const oakEdge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, roomD + 0.2), walnutMat);
      oakEdge.position.set(sx * 12.14, sideCeilY - 0.06, midZ);
      const brassFascia = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.10, roomD + 0.2), agedBrassMat);
      brassFascia.position.set(sx * 12.01, sideCeilY - 0.16, midZ);
      // ★ 2층 아트리움 발코니 난간 (스모크 브론즈 유리 + 상단 황동 파이프 핸드레일 + 2층 바닥 띠!)
      const balcSlab = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, roomD + 0.4), travertineMat);
      balcSlab.position.set(sx * 12.44, sideCeilY + 0.44, midZ);
      const balcGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.08, roomD - 0.4), smokeGlassMat);
      balcGlass.position.set(sx * 12.24, sideCeilY + 1.22, midZ);
      const balcRail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, roomD - 0.2, 10), agedBrassMat);
      balcRail.rotation.x = Math.PI / 2;
      balcRail.position.set(sx * 12.24, sideCeilY + 1.78, midZ);
      // 2층 상단 백화점 외벽 파사드 (따뜻한 간접광 띠)
      const upperWall = new THREE.Mesh(new THREE.BoxGeometry(0.36, hallCeilY - (sideCeilY + 2.1), roomD + 0.4), travertineMat);
      upperWall.position.set(sx * 14.6, sideCeilY + 2.1 + (hallCeilY - (sideCeilY + 2.1)) / 2, midZ);
      const upperCove = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, roomD - 1.0), downlightMat);
      upperCove.position.set(sx * 14.36, sideCeilY + 2.25, midZ);

      const aoFl = new THREE.Mesh(new THREE.PlaneGeometry(1.4, roomD - 0.4), aoMat);
      aoFl.rotation.x = -Math.PI / 2;
      if (sx > 0) aoFl.rotation.z = Math.PI;
      aoFl.position.set(sx * (ROOM.xMax - 1.35), yF + 0.014, midZ);
      g.add(strip, sideCeil, oakEdge, brassFascia, balcSlab, balcGlass, balcRail, upperWall, upperCove, aoFl);

      // 측면 1층 천장 매립 트로퍼 + 황동 테두리 다운라이트
      for (let dz = -19.5; dz <= 23.5; dz += 5.4) {
        const tfFrame = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.06, 2.20), agedBrassMat);
        tfFrame.position.set(sx * 15.8, sideCeilY - 0.21, dz);
        const tfPane = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 2.06), trofferGlowMat);
        tfPane.rotation.x = Math.PI / 2;
        tfPane.position.set(sx * 15.8, sideCeilY - 0.245, dz);
        const halo = new THREE.Sprite(warmHaloMat);
        halo.position.set(sx * 15.8, sideCeilY - 0.72, dz);
        halo.scale.set(4.5, 2.8, 1);
        g.add(tfFrame, tfPane, halo);
      }
      // 아트리움 중앙 천장 대형 아크릴 루버 조명 2열
      for (let dz = -17.0; dz <= 21.0; dz += 7.6) {
        const tfC = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 2.85), agedBrassMat);
        tfC.position.set(sx * 5.6, hallCeilY - 0.05, dz);
        const tfP = new THREE.Mesh(new THREE.PlaneGeometry(1.40, 2.70), trofferGlowMat);
        tfP.rotation.x = Math.PI / 2;
        tfP.position.set(sx * 5.6, hallCeilY - 0.095, dz);
        g.add(tfC, tfP);
      }
    }

    // 아트리움 샹들리에형 황동 펜던트 조명 3기 (중앙 통로 상공)
    for (const lz of [-9.0, 3.0, 15.0]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 10), agedBrassMat);
      rod.position.set(0, hallCeilY - 1.1, lz);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.07, 10, 28), agedBrassMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, hallCeilY - 2.2, lz);
      const glow = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.04, 8, 24), downlightMat);
      glow.rotation.x = Math.PI / 2;
      glow.position.set(0, hallCeilY - 2.26, lz);
      const spH = new THREE.Sprite(warmHaloMat);
      spH.position.set(0, hallCeilY - 2.4, lz);
      spH.scale.set(6.4, 3.8, 1);
      g.add(rod, ring, glow, spH);
    }

    // 3. ★ 1989 한국 백화점 대형 수직 현수막 4폭 (아트리움 2층 난간 앞 수직 걸이!)
    const bannerSpecs = [
      { sx: -1, z: -10.5, bg1: "#7a1622", bg2: "#460b12", bd: "#e6c36a", top: "1989 창립기념", main: "바겐세일", sub: "전관 20~40% 특별할인", foot: "10월 14일 ~ 29일" },
      { sx:  1, z: -10.5, bg1: "#182c4c", bg2: "#0d1a30", bd: "#e2be68", top: "신혼·혼수 특별전", main: "가전특선", sub: "금성·삼성·대우 최신형", foot: "5층 가전 특설매장" },
      { sx: -1, z:  11.5, bg1: "#6a2030", bg2: "#3b1019", bd: "#f0d284", top: "해외명품 초대전", main: "보석시계", sub: "1층 화장품·귀금속 코너", foot: "사은품 증정 행사" },
      { sx:  1, z:  11.5, bg1: "#1c4432", bg2: "#0e261b", bd: "#e6c672", top: "가을·겨울 신상품", main: "패션대전", sub: "숙녀·신사 정장 모음전", foot: "2·3층 본매장" },
    ];
    bannerSpecs.forEach((bs) => {
      const bTex = makeBannerTex(bs.bg1, bs.bg2, bs.bd, bs.top, bs.main, bs.sub, bs.foot);
      const bMat = new THREE.MeshStandardMaterial({
        map: bTex, emissive: 0xffe8c0, emissiveMap: bTex, emissiveIntensity: 0.24,
        roughness: 0.65, metalness: 0.04, side: THREE.DoubleSide,
      });
      this.wonderFadeMats.push({ m: bMat, base: 1.0, baseEmissive: 0.24, kind: "kdept89" });
      const bPl = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 5.10), bMat);
      bPl.rotation.y = bs.sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      bPl.position.set(bs.sx * 11.45, sideCeilY + 2.85, bs.z);
      const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.38, 10), agedBrassMat);
      topBar.rotation.x = Math.PI / 2;
      topBar.position.set(bs.sx * 11.45, sideCeilY + 5.42, bs.z);
      const botBar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.32, 10), agedBrassMat);
      botBar.rotation.x = Math.PI / 2;
      botBar.position.set(bs.sx * 11.45, sideCeilY + 0.28, bs.z);
      g.add(bPl, topBar, botBar);
    });

    // 4. ★ 영업 중인 1989 백화점 5연 매장 아케이드 (폐점 셔터 제거 → 따뜻한 쇼윈도 + 백라이트 코너 간판 10개!)
    const bayCenters = [-18.0, -8.5, 1.0, 10.5, 20.0];
    const bayW = 8.2, bayH = 4.25;
    const shopConfigs = {
      left: [
        { t: "화장품 · 향수", sub: "COSMETICS · PERFUME", bg: "#4a1822", ac: "#e6c16c", kind: "cosmetic" },
        { t: "시계 · 귀금속", sub: "WATCH · JEWELRY",     bg: "#2b2018", ac: "#e8c672", kind: "cosmetic" },
        { t: "가전 · 하이파이", sub: "AUDIO · COLOR TV",    bg: "#1b2838", ac: "#8ec5e8", kind: "elec" },
        { t: "숙녀정장 · 모피", sub: "LADIES BOUTIQUE",     bg: "#4a1c28", ac: "#f0c987", kind: "fashion" },
        { t: "양과자 · 선물코너", sub: "BAKERY · GIFT",      bg: "#4a2c18", ac: "#f0c878", kind: "cosmetic" },
      ],
      right: [
        { t: "신사복 · 양복", sub: "MEN'S TAILOR",         bg: "#1f2a36", ac: "#dec074", kind: "fashion" },
        { t: "피혁 · 고급구두", sub: "LEATHER · SHOES",     bg: "#382418", ac: "#e4be6c", kind: "cosmetic" },
        { t: "카메라 · 광학", sub: "CAMERA · OPTICS",      bg: "#1c2b28", ac: "#9cd6c4", kind: "elec" },
        { t: "도자기 · 전통공예", sub: "CERAMICS · ART",    bg: "#3c261c", ac: "#e6c478", kind: "cosmetic" },
        { t: "에스컬레이터 · 안내", sub: "ESCALATOR · 2F~6F", bg: "#28221e", ac: "#f0cf7e", kind: "fashion" },
      ],
    };

    const winTexMap = {
      cosmetic: makeShowWindowTex("cosmetic", "#b83648"),
      elec:     makeShowWindowTex("elec",     "#4a8ab8"),
      fashion:  makeShowWindowTex("fashion",  "#c89648"),
    };
    const winMatMap = {};
    for (const wk of Object.keys(winTexMap)) {
      const wm = new THREE.MeshStandardMaterial({
        map: winTexMap[wk], emissive: 0xffe4b8, emissiveMap: winTexMap[wk], emissiveIntensity: 0.42,
        roughness: 0.16, metalness: 0.06, envMapIntensity: 1.15,
      });
      this.wonderFadeMats.push({ m: wm, base: 1.0, baseEmissive: 0.42, kind: "kdept89" });
      winMatMap[wk] = wm;
    }

    for (const sx of [-1, 1]) {
      const sideShops = sx < 0 ? shopConfigs.left : shopConfigs.right;
      bayCenters.forEach((bz, bi) => {
        const cfg = sideShops[bi];
        const wx = sx * (ROOM.xMax - 0.14);
        const yBot = yF + 0.24;
        const yMid = yBot + bayH / 2;

        // 화강암 하단 걸레받이 + 월넛 사이드 기둥 + 상단 백라이트 코너 간판!
        const kick = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.24, bayW + 0.44), graniteMat);
        kick.position.set(sx * (ROOM.xMax - 0.24), yF + 0.12, bz);
        const signTex = makeCornerSignTex(cfg.t, cfg.sub, cfg.bg, cfg.ac);
        const signMat = new THREE.MeshStandardMaterial({
          map: signTex, emissive: 0xfff0cc, emissiveMap: signTex, emissiveIntensity: 0.56,
          roughness: 0.22, metalness: 0.12,
        });
        this.wonderFadeMats.push({ m: signMat, base: 1.0, baseEmissive: 0.56, kind: "kdept89" });
        const hood = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.78, bayW + 0.30), darkBronzeMat);
        hood.position.set(sx * (ROOM.xMax - 0.26), yBot + bayH + 0.36, bz);
        const signFace = new THREE.Mesh(new THREE.PlaneGeometry(bayW + 0.10, 0.68), signMat);
        signFace.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
        signFace.position.set(sx * (ROOM.xMax - 0.50), yBot + bayH + 0.36, bz);
        g.add(kick, hood, signFace);

        for (const ds of [-1, 1]) {
          const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.46, bayH + 0.74, 0.30), walnutMat);
          jamb.position.set(sx * (ROOM.xMax - 0.24), yMid + 0.37, bz + ds * (bayW / 2 + 0.15));
          g.add(jamb);
        }

        // 따뜻한 쇼윈도 디스플레이 + 황동 프레임 멀리언
        const glPl = new THREE.Mesh(new THREE.PlaneGeometry(bayW, bayH), winMatMap[cfg.kind]);
        glPl.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
        glPl.position.set(wx - sx * 0.06, yMid, bz);
        const hTrans = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, bayW), darkBronzeMat);
        hTrans.position.set(wx - sx * 0.12, yBot + bayH * 0.78, bz);
        const brassRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, bayW), agedBrassMat);
        brassRail.position.set(wx - sx * 0.22, yBot + 0.94, bz);
        g.add(glPl, hTrans, brassRail);
        for (const mz of [-bayW * 0.25, 0, bayW * 0.25]) {
          const mull = new THREE.Mesh(new THREE.BoxGeometry(0.12, bayH, 0.07), darkBronzeMat);
          mull.position.set(wx - sx * 0.12, yMid, bz + mz);
          g.add(mull);
        }
      });
    }

    // 5. 사각 트래버틴 석재 기둥 8본 (황동 몰딩 띠 + 스테인리스 원형 휴지통)
    const colZs = [-16.0, -4.0, 8.0, 20.0];
    for (const sx of [-1, 1]) {
      colZs.forEach((cz, ci) => {
        const cx = sx * 12.82;
        const colTopY = sideCeilY - 0.22;
        const kick = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.28, 1.12), graniteMat);
        kick.position.set(cx, yF + 0.14, cz);
        const col = new THREE.Mesh(new THREE.BoxGeometry(1.04, (colTopY - yF) - 0.42, 1.04), travertineMat);
        col.position.set(cx, yF + 0.28 + ((colTopY - yF) - 0.42) / 2, cz);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.16, 1.16), walnutMat);
        cap.position.set(cx, colTopY - 0.08, cz);
        const bRing1 = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.06, 1.08), agedBrassMat);
        bRing1.position.set(cx, yF + 2.45, cz);
        const bRing2 = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.04, 1.08), agedBrassMat);
        bRing2.position.set(cx, yF + 4.45, cz);
        g.add(kick, col, cap, bRing1, bRing2);

        if (ci === 1 || ci === 2) {
          const urn = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.74, 16), brushedSteelMat);
          urn.position.set(cx - sx * 0.85, yF + 0.37, cz + 0.55);
          const urnTop = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 16), agedBrassMat);
          urnTop.position.set(cx - sx * 0.85, yF + 0.74, cz + 0.55);
          g.add(urn, urnTop);
        }
      });
    }

    // 6. 백화점 1층 유리 진열 쇼케이스 4기 (벨벳 패드 + 금빛 시계/향수 디스플레이 소품 배치!)
    const makeDeptShowcase = (sxPos, szPos, rotY) => {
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
      const topBarF = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.02, 0.036, 0.036), agedBrassMat);
      topBarF.position.set(0, 1.04, cd / 2 - 0.01);
      const topBarB = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.02, 0.036, 0.036), agedBrassMat);
      topBarB.position.set(0, 1.04, -cd / 2 + 0.01);
      const lampBar = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.24, 0.028, 0.038), fluorBarMat);
      lampBar.position.set(0, 1.00, cd / 2 - 0.08);
      sg.add(base, kickB, pad, midShelf, gBox, topBarF, topBarB, lampBar);
      // 쇼케이스 안 황동 보석함·향수 보틀·시계 스탠드 진열!
      for (let di = -3; di <= 3; di++) {
        const dx = di * 0.40;
        const riser = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08 + (Math.abs(di) % 2) * 0.06, 0.22), agedBrassMat);
        riser.position.set(dx, 0.66, (di % 2 === 0) ? 0.10 : -0.10);
        const item = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.13, 10), (di % 2 === 0) ? brushedSteelMat : downlightMat);
        item.position.set(dx, 0.78, riser.position.z);
        sg.add(riser, item);
      }
      for (const ox of [-cw / 2 + 0.01, cw / 2 - 0.01]) {
        for (const oz of [-cd / 2 + 0.01, cd / 2 - 0.01]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.48, 0.036), agedBrassMat);
          post.position.set(ox, 0.81, oz);
          sg.add(post);
        }
      }
      sg.position.set(sxPos, yF, szPos);
      sg.rotation.y = rotY;
      return sg;
    };
    g.add(makeDeptShowcase(-15.6, -8.5,  Math.PI / 2));
    g.add(makeDeptShowcase(-15.6, 10.5,  Math.PI / 2));
    g.add(makeDeptShowcase( 15.6, -8.5, -Math.PI / 2));
    g.add(makeDeptShowcase( 15.6, 10.5, -Math.PI / 2));

    // 7. ★ 전방 좌·우 1989 백화점 시그니처 (좌: 층별 안내판 키오스크 / 우: 화강암 실내 관엽수 플랜터 + 황동 아날로그 시계 기둥!)
    // 좌측 (x = -8.8, z = -11.5)
    const dirGroup = new THREE.Group();
    const dirBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.46, 0.92), graniteMat);
    dirBase.position.y = 0.23;
    const dirTrim = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.05, 0.98), agedBrassMat);
    dirTrim.position.y = 0.47;
    const dirCab = new THREE.Mesh(new THREE.BoxGeometry(1.78, 2.32, 0.22), darkBronzeMat);
    dirCab.position.y = 1.66;
    const dirTex = makeDirectoryTex();
    const dirFaceMat = new THREE.MeshStandardMaterial({
      map: dirTex, emissive: 0xfff0cc, emissiveMap: dirTex, emissiveIntensity: 0.48, roughness: 0.20,
    });
    this.wonderFadeMats.push({ m: dirFaceMat, base: 1.0, baseEmissive: 0.48, kind: "kdept89" });
    const dirFaceF = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 2.18), dirFaceMat);
    dirFaceF.position.set(0, 1.66, 0.115);
    const dirFaceB = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 2.18), dirFaceMat);
    dirFaceB.rotation.y = Math.PI;
    dirFaceB.position.set(0, 1.66, -0.115);
    const dirCap = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.08, 0.30), agedBrassMat);
    dirCap.position.y = 2.86;
    dirGroup.add(dirBase, dirTrim, dirCab, dirFaceF, dirFaceB, dirCap);
    dirGroup.position.set(-8.8, yF, -11.5);
    dirGroup.rotation.y = 0.26;
    g.add(dirGroup);

    // 우측 (x = +8.8, z = -11.5): 화강암 대형 플랜터(관엽수) + 1989 황동 원형 아날로그 시계 기둥!
    const clkGroup = new THREE.Group();
    const potBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.56, 1.25), graniteMat);
    potBase.position.y = 0.28;
    const potTrim = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.06, 1.31), agedBrassMat);
    potTrim.position.y = 0.57;
    const soil = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.06, 1.08), soilMat);
    soil.position.y = 0.56;
    clkGroup.add(potBase, potTrim, soil);
    // 실내 관엽수 (좌·우 화분 2그루)
    for (const px of [-0.66, 0.66]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.05, 8), walnutMat);
      trunk.position.set(px, 1.08, 0);
      const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 1), foliageMat);
      crown1.position.set(px, 1.68, 0);
      const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), foliageMat);
      crown2.position.set(px + (px < 0 ? 0.18 : -0.18), 1.98, 0.12);
      clkGroup.add(trunk, crown1, crown2);
    }
    // 중앙 1989 황동 스탠드 시계 (양면 원형 아날로그 문자판)
    const clkPole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.09, 2.35, 14), agedBrassMat);
    clkPole.position.y = 1.72;
    const clkRim = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.16, 28), agedBrassMat);
    clkRim.rotation.x = Math.PI / 2;
    clkRim.position.y = 3.22;
    const clkTex = makeClockFaceTex();
    const clkFaceMat = new THREE.MeshStandardMaterial({
      map: clkTex, emissive: 0xfff0cc, emissiveMap: clkTex, emissiveIntensity: 0.42, roughness: 0.25,
    });
    this.wonderFadeMats.push({ m: clkFaceMat, base: 1.0, baseEmissive: 0.42, kind: "kdept89" });
    const clkF = new THREE.Mesh(new THREE.CircleGeometry(0.50, 28), clkFaceMat);
    clkF.position.set(0, 3.22, 0.085);
    const clkB = new THREE.Mesh(new THREE.CircleGeometry(0.50, 28), clkFaceMat);
    clkB.rotation.y = Math.PI;
    clkB.position.set(0, 3.22, -0.085);
    clkGroup.add(clkPole, clkRim, clkF, clkB);
    clkGroup.position.set(8.8, yF, -11.5);
    clkGroup.rotation.y = -0.26;
    g.add(clkGroup);

    // 8. 1989 백화점 매장 휴게 벤치 6기 (24석 — 버건디 가죽 + 월넛 에이프런 + 황동 다리)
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
          const legF = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.06), agedBrassMat);
          legF.position.set(cx + lx, yF + 0.18, rz - 0.28);
          const legB = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.06), agedBrassMat);
          legB.position.set(cx + lx, yF + 0.18, rz + 0.28);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.68), agedBrassMat);
          arm.position.set(cx + lx, yF + 0.62, rz + 0.02);
          g.add(legF, legB, arm);
        }
      }
    }

    // 9. 1989 백화점 따뜻한 주백색·할로겐 4축 조명 (명확한 금빛 아이보리 볼륨!)
    const kdL1 = new THREE.PointLight(0xffedd2, 46, 54, 1.42);
    kdL1.position.set(-8.5, hallCeilY - 3.0, -5.0);
    const kdL2 = new THREE.PointLight(0xfff0d8, 46, 54, 1.42);
    kdL2.position.set( 8.5, hallCeilY - 3.0, -5.0);
    const kdL3 = new THREE.PointLight(0xffead0, 42, 52, 1.44);
    kdL3.position.set(-8.5, hallCeilY - 3.0, 14.0);
    const kdL4 = new THREE.PointLight(0xffecd4, 42, 52, 1.44);
    kdL4.position.set( 8.5, hallCeilY - 3.0, 14.0);
    g.add(kdL1, kdL2, kdL3, kdL4);
    this.wonderLights.push(
      { l: kdL1, base: 46, kind: "kdept89" },
      { l: kdL2, base: 46, kind: "kdept89" },
      { l: kdL3, base: 42, kind: "kdept89" },
      { l: kdL4, base: 42, kind: "kdept89" },
    );

    g.visible = !!(this.pal && this.pal.kdept89);
    batchStaticGroup(g);
    this.scene.add(g);
    this.kdept89Group = g;
  };

  /* ══════════════════════════════════════════════════════════════════════════
     v372 전면 리뉴얼: 1990s 한국 마트 (초기 이마트·킴스클럽·까르푸 감성 대형할인점!)
     - 칙칙한 갈색 박스 폐창고 탈피 → 눈높이 컬러풀 한국 상품 진열대 + 상단 창고형 랙
     - 중앙 밝은 유리문 냉장·유제품 쇼케이스 + 노랑/빨강 한국 마트 가격표 레일
     - 천장 대형 통로 안내판 4기 + '가격파괴 초특가' 대형 현수막 2폭
     - 전방 좌: 초특가 행사 평대 + 990원 POP / 전방 우: 90s 계산대(컨베이어+POS+번호등)
  ══════════════════════════════════════════════════════════════════════════ */
  proto._buildKmart90Architecture = function() {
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

    // 1. 1990s 한국 대형마트 PBR 재질
    const concreteColMat = new THREE.MeshStandardMaterial({
      color: 0xd8dcd6,
      map: loadPbrTex(W + "kd89_wall_albedo.webp", { repeat: [1, 3], color: true, aniso }),
      normalMap: loadPbrTex(W + "kd89_wall_normal.webp", { repeat: [1, 3], color: false, aniso }),
      roughness: 0.76, metalness: 0.0, envMapIntensity: 0.36,
    });
    const corCeilMat = new THREE.MeshStandardMaterial({
      color: 0x464e52,
      map: loadPbrTex(W + "km90_corrugated_albedo.webp", { repeat: [12, 16], color: true, aniso }),
      normalMap: loadPbrTex(W + "km90_corrugated_normal.webp", { repeat: [12, 16], color: false, aniso }),
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughness: 0.68, metalness: 0.42, envMapIntensity: 0.50,
    });
    const silverDuctMat = new THREE.MeshStandardMaterial({
      color: 0xc2cacd,
      map: loadPbrTex(C + "brushed_metal_albedo.webp", { repeat: [2, 8], color: true, aniso }),
      normalMap: loadPbrTex(C + "brushed_metal_normal.webp", { repeat: [2, 8], color: false, aniso }),
      normalScale: new THREE.Vector2(0.50, 0.50),
      roughness: 0.30, metalness: 0.88, envMapIntensity: 1.32,
    });
    const rackGreenMat  = new THREE.MeshStandardMaterial({ color: 0x166840, roughness: 0.42, metalness: 0.50, envMapIntensity: 0.62 });
    const rackOrangeMat = new THREE.MeshStandardMaterial({ color: 0xd9661f, roughness: 0.44, metalness: 0.42, envMapIntensity: 0.56 });
    const rackWhiteMat  = new THREE.MeshStandardMaterial({ color: 0xe2e4de, roughness: 0.46, metalness: 0.24, envMapIntensity: 0.52 });
    const palletYellowMat = new THREE.MeshStandardMaterial({ color: 0xe6b822, roughness: 0.50, metalness: 0.04, envMapIntensity: 0.42 });
    const woodPalletMat = new THREE.MeshStandardMaterial({ color: 0x8c704e, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.24 });
    const kraftBoxMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "km90_kraft_box_albedo.webp", { repeat: [1, 1], color: true, aniso }),
      normalMap: loadPbrTex(W + "km90_kraft_box_normal.webp", { repeat: [1, 1], color: false, aniso }),
      normalScale: new THREE.Vector2(0.90, 0.90),
      roughnessMap: loadPbrTex(W + "km90_kraft_box_rough.webp", { repeat: [1, 1], color: false, aniso }),
      roughness: 0.84, metalness: 0.0, envMapIntensity: 0.24,
    });
    const shrinkWrapMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0e8e4, roughness: 0.14, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.08,
      transparent: true, opacity: 0.28, envMapIntensity: 1.50,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: loadPbrTex(W + "km90_hazard_stripe.webp", { repeat: [2, 1], color: true, aniso }),
      roughness: 0.60, metalness: 0.04, envMapIntensity: 0.36,
    });
    const redPipeMat   = new THREE.MeshStandardMaterial({ color: 0xc42822, roughness: 0.38, metalness: 0.46, envMapIntensity: 0.65 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.46, metalness: 0.68, envMapIntensity: 0.60 });
    const beltBlackMat = new THREE.MeshStandardMaterial({ color: 0x181a1c, roughness: 0.78, metalness: 0.06 });
    const beigePosMat  = new THREE.MeshStandardMaterial({ color: 0xd6ccb6, roughness: 0.44, metalness: 0.06 });
    const dadoGreenMat = new THREE.MeshStandardMaterial({ color: 0x165e3b, roughness: 0.62, metalness: 0.04, envMapIntensity: 0.30 });
    const yellowLineMat = new THREE.MeshStandardMaterial({ color: 0xf0c224, roughness: 0.54, metalness: 0.0 });
    const benchGreenMat = new THREE.MeshStandardMaterial({
      color: 0x1e6b46,
      map: loadPbrTex(C + "seat_fullgrain_albedo.webp", { repeat: [1.5, 1.0], color: true, aniso }),
      normalMap: loadPbrTex(C + "seat_fullgrain_normal.webp", { repeat: [1.5, 1.0], color: false, aniso }),
      roughness: 0.44, metalness: 0.02, envMapIntensity: 0.56,
    });
    const fluoMat = new THREE.MeshBasicMaterial({ color: 0xf4fff6, transparent: true, opacity: 0.96 });
    const fluoHaloMat = new THREE.SpriteMaterial({
      map: this.glowSpriteTex, color: 0xdcf7e4, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    this.wonderFadeMats.push(
      { m: fluoMat,     base: 0.96, kind: "kmart90" },
      { m: fluoHaloMat, base: 0.16, kind: "kmart90" },
    );

    // ── 고해상도 1990s 한국 마트 진열대 · 통로 안내판 · POP · 냉장 쇼케이스 캔버스 텍스처 ──
    const makeShelfProductTex = (palette, headerTxt, headerBg) => {
      const t = makeCanvasTex(512, (ctx, w, h) => {
        ctx.fillStyle = "#ecece6"; ctx.fillRect(0, 0, w, h);
        // 상단 코너 띠
        ctx.fillStyle = headerBg; ctx.fillRect(0, 0, w, 54);
        ctx.fillStyle = "#ffffff"; ctx.font = "900 28px 'Noto Sans KR', sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(headerTxt, w / 2, 28);
        // 4단 컬러풀 1990s 한국 마트 상품 패키지 + 노랑/빨강 가격표 레일!
        for (let row = 0; row < 4; row++) {
          const yTop = 64 + row * 112;
          ctx.fillStyle = "#d4d4cc"; ctx.fillRect(0, yTop, w, 96);
          // 상품 팩 8~10개
          const cnt = 8;
          const pw = (w - 24) / cnt;
          for (let i = 0; i < cnt; i++) {
            const px = 12 + i * pw + 3;
            const col = palette[(row * 3 + i) % palette.length];
            const ph = 74 + ((i * 7 + row * 5) % 14);
            ctx.fillStyle = col; ctx.fillRect(px, yTop + 92 - ph, pw - 6, ph);
            // 라벨 띠 (90년대 과자·라면·세제 패키지 느낌)
            ctx.fillStyle = "rgba(255,255,255,0.85)";
            ctx.fillRect(px + 4, yTop + 92 - ph + 14, pw - 14, 18);
            ctx.fillStyle = "rgba(0,0,0,0.22)";
            ctx.fillRect(px + 4, yTop + 92 - ph + 38, pw - 18, 8);
            ctx.fillStyle = "rgba(255,255,255,0.22)";
            ctx.fillRect(px + 2, yTop + 92 - ph, 5, ph);
          }
          // 선반 철제 엣지 + 노란/빨간 가격표 택!
          ctx.fillStyle = "#ffffff"; ctx.fillRect(0, yTop + 94, w, 16);
          ctx.fillStyle = "#c8c8c0"; ctx.fillRect(0, yTop + 108, w, 4);
          for (let ti = 0; ti < 4; ti++) {
            const tx = 26 + ti * 124;
            ctx.fillStyle = (ti % 2 === 0) ? "#ffdf2b" : "#e63228";
            ctx.fillRect(tx, yTop + 95, 58, 13);
            ctx.fillStyle = (ti % 2 === 0) ? "#111" : "#fff";
            ctx.fillRect(tx + 6, yTop + 99, 34, 4);
          }
        }
      }, { w: 512, h: 512, color: true, aniso });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };

    const makeCoolerTex = () => {
      const t = makeCanvasTex(512, (ctx, w, h) => {
        // 밝게 빛나는 90년대 냉장 유제품·음료 쇼케이스
        ctx.fillStyle = "#e8f6fb"; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#0e6b4a"; ctx.fillRect(0, 0, w, 68);
        ctx.fillStyle = "#ffea58"; ctx.font = "900 32px 'Noto Sans KR', sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("신선 냉장 · 우유 · 유제품 · 음료", w / 2, 35);
        const cols = ["#2563eb", "#16a34a", "#f59e0b", "#ef4444", "#ffffff", "#06b6d4", "#facc15"];
        for (let r = 0; r < 4; r++) {
          const y0 = 84 + r * 102;
          ctx.fillStyle = "#cde5ee"; ctx.fillRect(14, y0, w - 28, 86);
          for (let c = 0; c < 11; c++) {
            const x0 = 22 + c * 43;
            ctx.fillStyle = cols[(r * 4 + c) % cols.length];
            ctx.fillRect(x0, y0 + 18, 32, 64);
            ctx.fillStyle = "rgba(255,255,255,0.75)";
            ctx.fillRect(x0 + 4, y0 + 28, 24, 14);
          }
          ctx.fillStyle = "#ffffff"; ctx.fillRect(14, y0 + 84, w - 28, 12);
          ctx.fillStyle = "#ffe135";
          for (let p = 0; p < 5; p++) ctx.fillRect(30 + p * 92, y0 + 86, 46, 8);
        }
        // 유리문 3분할 프레임 & 손잡이
        ctx.strokeStyle = "#526068"; ctx.lineWidth = 10;
        for (let d = 0; d < 3; d++) {
          const dx = 12 + d * ((w - 24) / 3);
          const dw = (w - 24) / 3;
          ctx.strokeRect(dx, 74, dw, h - 86);
          ctx.fillStyle = "#94a3b8"; ctx.fillRect(dx + dw - 22, h * 0.45, 9, 96);
        }
      }, { w: 512, h: 512, color: true, aniso });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };

    const makeAisleSignTex = (numStr, mainTxt, subTxt, bgHex, badgeBg, badgeFg) => {
      const t = makeCanvasTex(512, (ctx, w, h) => {
        ctx.fillStyle = bgHex; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 8; ctx.strokeRect(10, 10, w - 20, h - 20);
        // 왼쪽 큼직한 통로 번호 배지
        ctx.fillStyle = badgeBg; ctx.fillRect(22, 22, 132, h - 44);
        ctx.fillStyle = badgeFg; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = "900 84px 'Archivo', sans-serif";
        ctx.fillText(numStr, 88, h * 0.46);
        ctx.font = "800 22px 'Noto Sans KR', sans-serif";
        ctx.fillText("통로", 88, h * 0.80);
        // 오른쪽 한국어 카테고리 굵은 고딕
        ctx.fillStyle = "#ffffff"; ctx.textAlign = "left";
        ctx.font = "900 46px 'Noto Sans KR', sans-serif";
        ctx.fillText(mainTxt, 178, h * 0.40);
        ctx.fillStyle = badgeBg; ctx.font = "800 26px 'Noto Sans KR', sans-serif";
        ctx.fillText(subTxt, 178, h * 0.74);
      }, { w: 680, h: 176, color: true, aniso });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };

    const makeSaleBannerTex = (topTxt, bigTxt, bgHex, stripeHex) => {
      const t = makeCanvasTex(512, (ctx, w, h) => {
        ctx.fillStyle = bgHex; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = stripeHex; ctx.fillRect(0, 0, w, 24); ctx.fillRect(0, h - 24, w, 24);
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillStyle = "#fff5b8"; ctx.font = "900 32px 'Noto Sans KR', sans-serif";
        ctx.fillText(topTxt, w / 2, h * 0.30);
        ctx.fillStyle = "#ffffff"; ctx.font = "900 62px 'Noto Sans KR', sans-serif";
        ctx.fillText(bigTxt, w / 2, h * 0.66);
      }, { w: 960, h: 210, color: true, aniso });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };

    const makePopSignTex = (topTxt, priceTxt, subTxt) => {
      const t = makeCanvasTex(512, (ctx, w, h) => {
        ctx.fillStyle = "#ffe424"; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#d9221a"; ctx.lineWidth = 18; ctx.strokeRect(12, 12, w - 24, h - 24);
        ctx.fillStyle = "#d9221a"; ctx.fillRect(24, 24, w - 48, 86);
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillStyle = "#ffffff"; ctx.font = "900 48px 'Noto Sans KR', sans-serif";
        ctx.fillText(topTxt, w / 2, 68);
        ctx.fillStyle = "#d91810"; ctx.font = "900 108px 'Archivo', 'Noto Sans KR', sans-serif";
        ctx.fillText(priceTxt, w / 2, h * 0.56);
        ctx.fillStyle = "#181818"; ctx.font = "900 34px 'Noto Sans KR', sans-serif";
        ctx.fillText(subTxt, w / 2, h * 0.84);
      }, { w: 512, h: 384, color: true, aniso });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };

    const makeLaneLightTex = (laneNum) => {
      const t = makeCanvasTex(256, (ctx, w, h) => {
        ctx.fillStyle = "#ffdf24"; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#146b3e"; ctx.lineWidth = 14; ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = "#146b3e"; ctx.fillRect(16, 16, w - 32, 62);
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillStyle = "#ffffff"; ctx.font = "900 32px 'Noto Sans KR', sans-serif";
        ctx.fillText("계 산 대", w / 2, 47);
        ctx.fillStyle = "#111111"; ctx.font = "900 116px 'Archivo', sans-serif";
        ctx.fillText(String(laneNum), w / 2, h * 0.65);
      }, { w: 256, h: 256, color: true, aniso });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };

    // 2. 골판 스틸 노출 천장 + 철골 H-빔 + 원형 은색 공조 덕트 3줄 + 빨간 소방 배관 + 밝은 줄형광등
    const ceilPl = new THREE.Mesh(new THREE.PlaneGeometry(wallW + 0.4, roomD + 0.4), corCeilMat);
    ceilPl.rotation.x = Math.PI / 2;
    ceilPl.position.set(0, hallCeilY, midZ);
    g.add(ceilPl);

    for (const bz of [-18.0, -10.0, -2.0, 6.0, 14.0, 22.0]) {
      const hBeam = new THREE.Mesh(new THREE.BoxGeometry(wallW - 0.2, 0.56, 0.34), darkSteelMat);
      hBeam.position.set(0, hallCeilY - 0.34, bz);
      g.add(hBeam);
    }
    for (const dx of [-13.8, 0, 13.8]) {
      const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.60, 0.60, roomD - 0.6, 16), silverDuctMat);
      duct.rotation.x = Math.PI / 2;
      duct.position.set(dx, hallCeilY - 1.32, midZ);
      g.add(duct);
      for (let dz = -20.0; dz <= 24.0; dz += 5.5) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.04, 8, 16), darkSteelMat);
        ring.position.set(dx, hallCeilY - 1.32, dz);
        g.add(ring);
      }
    }
    for (const sx of [-1, 1]) {
      const floorLine = new THREE.Mesh(new THREE.PlaneGeometry(0.16, roomD - 1.4), yellowLineMat);
      floorLine.rotation.x = -Math.PI / 2;
      floorLine.position.set(sx * 11.2, yF + 0.015, midZ);
      const wallDado = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.35, roomD - 0.4), dadoGreenMat);
      wallDado.position.set(sx * (ROOM.xMax - 0.04), yF + 0.675, midZ);
      const dadoTrim = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.09, roomD - 0.4), yellowLineMat);
      dadoTrim.position.set(sx * (ROOM.xMax - 0.05), yF + 1.39, midZ);
      const fPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, roomD - 0.6, 10), redPipeMat);
      fPipe.rotation.x = Math.PI / 2;
      fPipe.position.set(sx * 9.8, hallCeilY - 0.95, midZ);
      g.add(floorLine, wallDado, dadoTrim, fPipe);

      for (const fx of [5.4, 11.4]) {
        for (let fz = -18.5; fz <= 23.5; fz += 5.2) {
          const fix = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 3.8), rackWhiteMat);
          fix.position.set(sx * fx, hallCeilY - 1.55, fz);
          const tube = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 3.65), fluoMat);
          tube.position.set(sx * fx, hallCeilY - 1.61, fz);
          const sp = new THREE.Sprite(fluoHaloMat);
          sp.position.set(sx * fx, hallCeilY - 1.95, fz);
          sp.scale.set(4.6, 2.2, 1);
          g.add(fix, tube, sp);
        }
      }
      const aoFl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, roomD - 0.4), aoMat);
      aoFl.rotation.x = -Math.PI / 2;
      if (sx > 0) aoFl.rotation.z = Math.PI;
      aoFl.position.set(sx * (ROOM.xMax - 1.65), yF + 0.015, midZ);
      g.add(aoFl);
    }

    // 3. 콘크리트 기둥 8본 (노랑-검정 범퍼 + 눈높이 90년대 마트 노랑/빨강 POP 포스터 부착!)
    const colPopTex = makePopSignTex("가격파괴", "1+1", "매일 최저가 할인");
    const colPopMat = new THREE.MeshStandardMaterial({
      map: colPopTex, emissive: 0xffe880, emissiveMap: colPopTex, emissiveIntensity: 0.24, roughness: 0.48,
    });
    this.wonderFadeMats.push({ m: colPopMat, base: 1.0, baseEmissive: 0.24, kind: "kmart90" });

    const colZs = [-16.0, -4.0, 8.0, 20.0];
    const colH = hallCeilY - yF;
    for (const sx of [-1, 1]) {
      colZs.forEach((cz, ci) => {
        const cx = sx * 13.0;
        const col = new THREE.Mesh(new THREE.BoxGeometry(1.10, colH - 1.15, 1.10), concreteColMat);
        col.position.set(cx, yF + 1.15 + (colH - 1.15) / 2, cz);
        const hazBase = new THREE.Mesh(new THREE.BoxGeometry(1.16, 1.15, 1.16), hazardMat);
        hazBase.position.set(cx, yF + 0.575, cz);
        g.add(col, hazBase);
        if (ci === 1 || ci === 2) {
          const popP = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.72), colPopMat);
          popP.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
          popP.position.set(cx - sx * 0.56, yF + 2.35, cz);
          g.add(popP);
        }
      });
    }

    // 4. ★ 1990s 한국 대형할인점 하이브리드 진열대!
    //    - 1단 눈높이(0~2.15m): 다채로운 한국 마트 상품 진열 + 가격표 레일 (물류창고 느낌 완전 탈피!)
    //    - 중앙 베이(bi===2): 밝게 빛나는 유리문 냉장·유제품 쇼케이스!
    //    - 2~3단 상부(2.2~6.6m): 초록/주황 창고형 파렛트 랙 + 재고 박스 적재!
    const shelfMats = [
      makeShelfProductTex(["#d9261c", "#f59e0b", "#ef4444", "#fbbf24", "#15803d", "#dc2626"], "라면 · 스낵 · 과자", "#c81e1e"),
      makeShelfProductTex(["#0284c7", "#16a34a", "#f97316", "#eab308", "#0ea5e9", "#22c55e"], "음료 · 주스 · 생수", "#0369a1"),
      makeShelfProductTex(["#2563eb", "#10b981", "#ec4899", "#f8fafc", "#38bdf8", "#a855f7"], "세제 · 화장지 · 생활", "#15803d"),
      makeShelfProductTex(["#b45309", "#dc2626", "#ca8a04", "#1d4ed8", "#16a34a", "#f59e0b"], "통조림 · 식용유 · 선물", "#b45309"),
    ].map((tex) => {
      const m = new THREE.MeshStandardMaterial({
        map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.22, roughness: 0.44, metalness: 0.04,
      });
      this.wonderFadeMats.push({ m, base: 1.0, baseEmissive: 0.22, kind: "kmart90" });
      return m;
    });

    const coolerTex = makeCoolerTex();
    const coolerMat = new THREE.MeshStandardMaterial({
      map: coolerTex, emissive: 0xdff8ff, emissiveMap: coolerTex, emissiveIntensity: 0.56, roughness: 0.16, metalness: 0.08,
    });
    this.wonderFadeMats.push({ m: coolerMat, base: 1.0, baseEmissive: 0.56, kind: "kmart90" });

    const bayZs = [-18.0, -9.0, 0.0, 9.0, 18.0];
    const bayW = 7.8, rackD = 1.85;
    for (const sx of [-1, 1]) {
      const rxCenter = sx * (ROOM.xMax - rackD / 2 - 0.14);
      const rxFront  = sx * (ROOM.xMax - rackD - 0.14);

      bayZs.forEach((bz, bi) => {
        if (bi === 2) {
          // 중앙 베이: 밝게 빛나는 90년대 유리문 냉장·유제품 쇼케이스!
          const cW = 7.2, cH = 3.25;
          const cBody = new THREE.Mesh(new THREE.BoxGeometry(1.45, cH, cW), rackWhiteMat);
          cBody.position.set(sx * (ROOM.xMax - 0.80), yF + cH / 2, bz);
          const cFace = new THREE.Mesh(new THREE.PlaneGeometry(cW - 0.2, cH - 0.14), coolerMat);
          cFace.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
          cFace.position.set(sx * (ROOM.xMax - 1.54), yF + cH / 2, bz);
          const cRail = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.16, cW + 0.1), rackGreenMat);
          cRail.position.set(sx * (ROOM.xMax - 1.62), yF + 0.10, bz);
          g.add(cBody, cFace, cRail);
          return;
        }

        // 철제 기둥 & 하단 보호 범퍼
        for (const dzOff of [-bayW / 2, 0, bayW / 2]) {
          const postF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.8, 0.14), rackWhiteMat);
          postF.position.set(rxFront, yF + 3.4, bz + dzOff);
          const postB = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.8, 0.14), rackWhiteMat);
          postB.position.set(sx * (ROOM.xMax - 0.20), yF + 3.4, bz + dzOff);
          g.add(postF, postB);
        }
        const railGuard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, bayW + 0.2), palletYellowMat);
        railGuard.position.set(rxFront - sx * 0.08, yF + 0.09, bz);
        g.add(railGuard);

        for (const [bIdx, by] of [[0, 2.25], [1, 4.45], [2, 6.60]]) {
          const beamMat = (bIdx === 0) ? rackOrangeMat : rackGreenMat;
          const beamF = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, bayW), beamMat);
          beamF.position.set(rxFront, yF + by, bz);
          const beamB = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, bayW), beamMat);
          beamB.position.set(sx * (ROOM.xMax - 0.20), yF + by, bz);
          g.add(beamF, beamB);
        }

        // 1단 눈높이(0.0~2.15m): 다채로운 한국 상품 진열 패널 2면 (좌/우 반씩 분할)
        const sMat = shelfMats[(bi + (sx > 0 ? 2 : 0)) % shelfMats.length];
        const shelfBlock = new THREE.Mesh(new THREE.BoxGeometry(1.56, 2.12, bayW - 0.26), rackWhiteMat);
        shelfBlock.position.set(rxCenter, yF + 1.06, bz);
        g.add(shelfBlock);
        for (const pzOff of [-1.88, 1.88]) {
          const face = new THREE.Mesh(new THREE.PlaneGeometry(3.64, 2.04), sMat);
          face.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
          face.position.set(rxFront + sx * 0.06, yF + 1.08, bz + pzOff);
          g.add(face);
        }

        // 2~3단 상부(2.34m · 4.54m): 창고형 마트 재고 팔레트 박스 적재
        for (const [ti, tierY] of [[1, 2.34], [2, 4.54]]) {
          for (const [pi, pzOff] of [[0, -1.95], [1, 1.95]]) {
            const pal = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.15, 2.85), (ti === 1) ? palletYellowMat : woodPalletMat);
            pal.position.set(rxCenter, yF + tierY + 0.075, bz + pzOff);
            g.add(pal);
            for (const [dxB, dzB, bh, dyOff] of [
              [-0.32, -0.72, 0.70, 0.00], [ 0.32, -0.72, 0.70, 0.00],
              [-0.32,  0.72, 0.70, 0.00], [ 0.32,  0.72, 0.70, 0.00],
              [ 0.00, -0.68, 0.66, 0.70], [ 0.00,  0.68, 0.66, 0.70],
            ]) {
              const bwB = (dyOff > 0) ? 1.18 : 0.58;
              const box = new THREE.Mesh(new THREE.BoxGeometry(bwB, bh, 1.24), kraftBoxMat);
              box.position.set(rxCenter + dxB, yF + tierY + 0.15 + dyOff + bh / 2, bz + pzOff + dzB);
              g.add(box);
            }
            if ((bi + ti + pi) % 2 === 0) {
              const wrap = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.40, 2.74), shrinkWrapMat);
              wrap.position.set(rxCenter, yF + tierY + 0.15 + 0.70, bz + pzOff);
              g.add(wrap);
            }
          }
        }
      });
    }

    // 5. ★ 천장 매달림 1990s 한국 마트 통로 번호 안내판 4기 + '가격파괴 초특가' 대형 현수막 2폭!
    const aisleSpecs = [
      { x: -9.4, z: -9.5, n: "1", m: "라면 · 과자 · 식품", s: "통조림 · 식용유 · 커피", bg: "#146b3e", bBg: "#ffdf24", bFg: "#111111" },
      { x:  9.4, z: -9.5, n: "2", m: "음료 · 우유 · 냉장", s: "주스 · 생수 · 아이스크림", bg: "#144994", bBg: "#ffdf24", bFg: "#111111" },
      { x: -9.4, z:  9.5, n: "3", m: "세제 · 화장지 · 생활", s: "주방 · 욕실 · 청소용품", bg: "#b82018", bBg: "#ffdf24", bFg: "#111111" },
      { x:  9.4, z:  9.5, n: "4", m: "가전 · 문구 · 비디오", s: "카세트 · 공구 · 완구",   bg: "#146b3e", bBg: "#ffffff", bFg: "#146b3e" },
    ];
    aisleSpecs.forEach((as) => {
      const aTex = makeAisleSignTex(as.n, as.m, as.s, as.bg, as.bBg, as.bFg);
      const aMat = new THREE.MeshStandardMaterial({
        map: aTex, emissive: 0xffffff, emissiveMap: aTex, emissiveIntensity: 0.44, roughness: 0.36, side: THREE.DoubleSide,
      });
      this.wonderFadeMats.push({ m: aMat, base: 1.0, baseEmissive: 0.44, kind: "kmart90" });
      const sY = yF + 5.7;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.08, 0.08), aMat);
      panel.position.set(as.x, sY, as.z);
      const wireL = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, hallCeilY - sY - 0.5, 6), silverDuctMat);
      wireL.position.set(as.x - 1.65, (hallCeilY + sY + 0.5) / 2, as.z);
      const wireR = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, hallCeilY - sY - 0.5, 6), silverDuctMat);
      wireR.position.set(as.x + 1.65, (hallCeilY + sY + 0.5) / 2, as.z);
      g.add(panel, wireL, wireR);
    });

    // 천장 중앙 대형 가로 세일 현수막 2폭 (스크린 위로 여유 있게 배치!)
    const saleBannerSpecs = [
      { z: -2.0, top: "1990s 가격파괴 대할인점", big: "매일 최저가 초특가 大잔치!", bg: "#c81e1e", st: "#ffe124" },
      { z: 14.0, top: "주말 알뜰 장보기 특매", big: "산지직송 신선식품 · 1+1 기획", bg: "#146b3e", st: "#ffe124" },
    ];
    saleBannerSpecs.forEach((sb) => {
      const tex = makeSaleBannerTex(sb.top, sb.big, sb.bg, sb.st);
      const mat = new THREE.MeshStandardMaterial({
        map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.36, roughness: 0.52, side: THREE.DoubleSide,
      });
      this.wonderFadeMats.push({ m: mat, base: 1.0, baseEmissive: 0.36, kind: "kmart90" });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.95), mat);
      pl.position.set(0, hallCeilY - 3.05, sb.z);
      g.add(pl);
    });

    // 6. ★ 전방 좌·우 1990s 한국 마트 시그니처!
    // 좌측 (x = -8.6, z = -11.8): 초특가 행사 평대 + 빨강/흰색 천막 어닝 + 대형 노란 POP 가격표 ('오늘의 초특가 990원')!
    const awningTex = loadPbrTex(W + "km90_awning.webp", { repeat: [2, 1], color: true, aniso });
    const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.72, side: THREE.DoubleSide });
    const lBooth = new THREE.Group();
    const lBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.86, 1.80), rackGreenMat);
    lBase.position.y = 0.43;
    const lRim = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.08, 1.86), palletYellowMat);
    lRim.position.y = 0.88;
    const awnCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.04, 1.04, 3.36, 16, 1, true, 0, Math.PI), awningMat);
    awnCyl.rotation.z = Math.PI / 2;
    awnCyl.position.set(0, 2.48, 0);
    // 평대 위 상품 묶음 박스들 + 높이 솟은 노란색 '990원' 특가 POP 스탠드!
    for (const [bx, bz, col] of [[-0.95, 0, 0xd9261c], [0, 0, 0xf59e0b], [0.95, 0, 0x2563eb]]) {
      const pk = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 1.15), new THREE.MeshStandardMaterial({ color: col, roughness: 0.46 }));
      pk.position.set(bx, 1.12, bz);
      lBooth.add(pk);
    }
    const popPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.10, 8), silverDuctMat);
    popPole.position.set(0, 1.45, 0.2);
    const popTex = makePopSignTex("오늘의 초특가", "990원", "1인 2개 한정 · 파격할인");
    const popMat = new THREE.MeshStandardMaterial({
      map: popTex, emissive: 0xfff08a, emissiveMap: popTex, emissiveIntensity: 0.40, roughness: 0.38, side: THREE.DoubleSide,
    });
    this.wonderFadeMats.push({ m: popMat, base: 1.0, baseEmissive: 0.40, kind: "kmart90" });
    const popBoard = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.92, 0.04), popMat);
    popBoard.position.set(0, 1.98, 0.2);
    lBooth.add(lBase, lRim, awnCyl, popPole, popBoard);
    for (const [px, pz] of [[-1.56, -0.88], [1.56, -0.88], [-1.56, 0.88], [1.56, 0.88]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.50, 8), silverDuctMat);
      pole.position.set(px, 1.25, pz);
      lBooth.add(pole);
    }
    lBooth.position.set(-8.6, yF, -11.8);
    lBooth.rotation.y = 0.24;
    g.add(lBooth);

    // 우측 (x = +8.6, z = -11.8): 1990s 한국 마트 계산대 (검은 컨베이어 벨트 + 베이지 구형 CRT POS + 높이 솟은 노란 발광 '계산대 1' 번호등!)
    const ckBooth = new THREE.Group();
    const ckBody = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.88, 3.10), rackGreenMat);
    ckBody.position.y = 0.44;
    const ckTrim = new THREE.Mesh(new THREE.BoxGeometry(1.09, 0.06, 3.14), palletYellowMat);
    ckTrim.position.y = 0.86;
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 1.85), beltBlackMat);
    belt.position.set(-0.14, 0.90, 0.42);
    const scanGlass = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.36), silverDuctMat);
    scanGlass.position.set(-0.14, 0.90, -0.72);
    // 구형 베이지 CRT POS 모니터 + 키보드 계산기
    const posBase = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.36), beigePosMat);
    posBase.position.set(0.18, 0.96, -0.78);
    const posCrt = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.34), beigePosMat);
    posCrt.position.set(0.18, 1.24, -0.76);
    const posScr = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.22), fluoMat);
    posScr.position.set(0.18, 1.25, -0.585);
    // 높이 솟은 노란색 발광 '계산대 1' 번호등 폴!
    const lanePole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.15, 10), silverDuctMat);
    lanePole.position.set(0.36, 1.92, -1.25);
    const laneTex = makeLaneLightTex(1);
    const laneMat = new THREE.MeshStandardMaterial({
      map: laneTex, emissive: 0xffe860, emissiveMap: laneTex, emissiveIntensity: 0.65, roughness: 0.28,
    });
    this.wonderFadeMats.push({ m: laneMat, base: 1.0, baseEmissive: 0.65, kind: "kmart90" });
    const laneCube = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.62), laneMat);
    laneCube.position.set(0.36, 3.15, -1.25);
    // 크롬 줄서기 가드레일
    const gRail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 8), silverDuctMat);
    gRail.rotation.x = Math.PI / 2;
    gRail.position.set(-0.98, 0.82, 0.35);
    ckBooth.add(ckBody, ckTrim, belt, scanGlass, posBase, posCrt, posScr, lanePole, laneCube, gRail);
    ckBooth.position.set(8.6, yF, -11.8);
    ckBooth.rotation.y = -0.32;
    g.add(ckBooth);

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

    // 8. 1990s 한국 대형마트 밝고 선명한 주광색 형광등 4축 조명
    const kmL1 = new THREE.PointLight(0xf0faf2, 48, 54, 1.40);
    kmL1.position.set(-7.5, hallCeilY - 2.8, -5.0);
    const kmL2 = new THREE.PointLight(0xf0faf2, 48, 54, 1.40);
    kmL2.position.set( 7.5, hallCeilY - 2.8, -5.0);
    const kmL3 = new THREE.PointLight(0xeaf6ee, 44, 52, 1.42);
    kmL3.position.set(-7.5, hallCeilY - 2.8, 14.0);
    const kmL4 = new THREE.PointLight(0xeaf6ee, 44, 52, 1.42);
    kmL4.position.set( 7.5, hallCeilY - 2.8, 14.0);
    g.add(kmL1, kmL2, kmL3, kmL4);
    this.wonderLights.push(
      { l: kmL1, base: 48, kind: "kmart90" },
      { l: kmL2, base: 48, kind: "kmart90" },
      { l: kmL3, base: 44, kind: "kmart90" },
      { l: kmL4, base: 44, kind: "kmart90" },
    );

    g.visible = !!(this.pal && this.pal.kmart90);
    batchStaticGroup(g);
    this.scene.add(g);
    this.kmart90Group = g;
  };
}
