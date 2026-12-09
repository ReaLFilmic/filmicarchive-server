// arch_retro.js — Lazy-loaded 3D Theater Architecture Chunk (v368)
import * as THREE from "/watchroom/vendor/three/build/three.module.js";

export function install(Theater, ctx) {
  const { LOUNGE_FLOOR_Y, ROOM, SCREEN_CHANEL, SCREEN_POOL, SEATS, SEAT_LAYOUTS, batchStaticGroup, computeColumnXs, loadPbrTex, rowBaseY, rowBaseZ } = ctx;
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

  /* ── 신 맵 14 (20 HALLS 완성): 1990s 한국 마트 (100% 순수 실사 건축 PBR · 심야 폐장 후 창고형 할인매장!) ── */;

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
  };
}
