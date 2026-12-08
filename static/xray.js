// xray.js — 스틸컷 한 장에서 카메라 구도·소실점·명암비·조명 배치를 역추적하는 '미장센 역설계(Cinematography X-Ray)' (v318)
export function toCorsSafeStillUrl(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  if (s.startsWith("/")) return s;
  const m = s.match(/^https:\/\/image\.tmdb\.org\/t\/p\/(.+)$/);
  if (m) return "/api/watch/tmdb-img/" + m[1];
  return "/api/watch/quiz-img?u=" + encodeURIComponent(s);
}

function loadImageCors(url) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("이미지를 불러오지 못했습니다"));
    im.src = url;
  });
}

function analyzeFrame(img) {
  const w = 160;
  const h = Math.max(72, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w));
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const lum = new Float32Array(w * h);
  let sumL = 0, darkPx = 0, brightPx = 0;
  let leftL = 0, rightL = 0, topL = 0, botL = 0, centerL = 0;
  let leftN = 0, rightN = 0, topN = 0, botN = 0, centerN = 0;
  let wxSum = 0, wySum = 0, wSum = 0;
  const hist = new Array(10).fill(0);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
      const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lum[i] = l;
      sumL += l;
      if (l < 0.22) darkPx++;
      if (l > 0.78) brightPx++;
      hist[Math.min(9, Math.floor(l * 10))]++;

      if (x < w * 0.45) { leftL += l; leftN++; }
      else if (x > w * 0.55) { rightL += l; rightN++; }
      if (y < h * 0.45) { topL += l; topN++; }
      else if (y > h * 0.55) { botL += l; botN++; }
      if (x > w * 0.3 && x < w * 0.7 && y > h * 0.25 && y < h * 0.75) { centerL += l; centerN++; }

      if (l > 0.62) {
        const wt = (l - 0.58) * (l - 0.58);
        wxSum += (x / w) * wt;
        wySum += (y / h) * wt;
        wSum += wt;
      }
    }
  }

  const total = w * h;
  const avgL = sumL / total;
  const lMean = leftL / Math.max(1, leftN);
  const rMean = rightL / Math.max(1, rightN);
  const tMean = topL / Math.max(1, topN);
  const bMean = botL / Math.max(1, botN);
  const cMean = centerL / Math.max(1, centerN);

  // 키 라이트 방향 역산 (밝기 무게중심 기준)
  const keyX = wSum > 0.001 ? wxSum / wSum : (lMean > rMean ? 0.28 : 0.72);
  const keyY = wSum > 0.001 ? wySum / wSum : (tMean > bMean ? 0.30 : 0.65);
  const keySide = Math.abs(lMean - rMean) < 0.035 ? "정면 / 탑 라이트" : (lMean > rMean ? "좌측 키 라이트 (Camera Left)" : "우측 키 라이트 (Camera Right)");
  const keyAngleDeg = Math.round(Math.atan2((keyX - 0.5) * 2, Math.max(0.25, 1.0 - keyY)) * (180 / Math.PI));

  // 명암비 (Key-to-Fill Ratio)
  const hiSide = Math.max(lMean, rMean, cMean, 0.08);
  const loSide = Math.max(0.04, Math.min(lMean, rMean, bMean));
  const ratio = Math.max(1.2, Math.min(12.0, hiSide / loSide));
  const lightingStyle = (darkPx / total > 0.48 && ratio >= 2.8)
    ? "로우키 · 키아로스쿠로 (Low-Key)"
    : (avgL > 0.58 && ratio < 2.4)
      ? "하이키 · 소프트 디퓨즈 (High-Key)"
      : "내추럴 시네마 밸런스 (Mid-Key)";

  // 엣지 강도 기반 추정 소실점 / 시선 집중점 계산
  let exSum = 0, eySum = 0, eSum = 0;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      const gx = lum[i + 1] - lum[i - 1];
      const gy = lum[i + w] - lum[i - w];
      const mag = Math.hypot(gx, gy);
      if (mag > 0.16) {
        const wMag = mag * mag;
        exSum += (x / w) * wMag;
        eySum += (y / h) * wMag;
        eSum += wMag;
      }
    }
  }
  const focalX = eSum > 0.01 ? Math.max(0.18, Math.min(0.82, exSum / eSum)) : 0.5;
  const focalY = eSum > 0.01 ? Math.max(0.18, Math.min(0.82, eySum / eSum)) : 0.45;

  // 5개 대표 색채 추출 (그리드 샘플링)
  const palette = [];
  const pts = [[0.18, 0.25], [0.50, 0.22], [0.82, 0.28], [0.30, 0.72], [0.72, 0.74]];
  for (const [px, py] of pts) {
    const sx = Math.min(w - 1, Math.floor(px * w));
    const sy = Math.min(h - 1, Math.floor(py * h));
    const idx = (sy * w + sx) * 4;
    const hex = "#" + [data[idx], data[idx + 1], data[idx + 2]].map((v) => v.toString(16).padStart(2, "0")).join("");
    palette.push(hex);
  }

  // 추정 렌즈 화각/구도
  const edgeRatio = eSum / total;
  const framing = edgeRatio > 0.025 ? "와이드 / 미디엄 숏 (배경 정보량 높음)" : "클로즈업 / 얕은 심도 (아웃포커싱)";

  return {
    aspect: (img.naturalWidth / Math.max(1, img.naturalHeight)).toFixed(2),
    avgL: Math.round(avgL * 100),
    ratio: ratio.toFixed(1),
    lightingStyle,
    keySide,
    keyX, keyY, keyAngleDeg,
    focalX, focalY,
    framing,
    hist,
    palette,
    hasRim: (tMean > cMean + 0.08 || brightPx / total > 0.12),
  };
}

function drawOverlay(cv, img, info, mode) {
  const ctx = cv.getContext("2d");
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);

  // 살짝 어둡게 눌러 가이드선 시인성 확보
  ctx.fillStyle = "rgba(6,8,12,0.18)";
  ctx.fillRect(0, 0, W, H);

  if (mode === "thirds" || mode === "all") {
    ctx.strokeStyle = "rgba(56,189,248,0.72)";
    ctx.lineWidth = 1.25;
    ctx.setLineDash([6, 5]);
    for (let k = 1; k <= 2; k++) {
      ctx.beginPath(); ctx.moveTo((W * k) / 3, 0); ctx.lineTo((W * k) / 3, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (H * k) / 3); ctx.lineTo(W, (H * k) / 3); ctx.stroke();
    }
    ctx.setLineDash([]);
    // 교차점(Power Points)
    ctx.fillStyle = "#38bdf8";
    for (let kx = 1; kx <= 2; kx++) {
      for (let ky = 1; ky <= 2; ky++) {
        ctx.beginPath(); ctx.arc((W * kx) / 3, (H * ky) / 3, 4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  if (mode === "golden" || mode === "all") {
    const phi = 0.382;
    ctx.strokeStyle = "rgba(251,191,36,0.75)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(W * phi, 0); ctx.lineTo(W * phi, H);
    ctx.moveTo(W * (1 - phi), 0); ctx.lineTo(W * (1 - phi), H);
    ctx.moveTo(0, H * phi); ctx.lineTo(W, H * phi);
    ctx.moveTo(0, H * (1 - phi)); ctx.lineTo(W, H * (1 - phi));
    ctx.stroke();
  }

  if (mode === "vanish" || mode === "all") {
    const fx = info.focalX * W, fy = info.focalY * H;
    ctx.strokeStyle = "rgba(244,63,94,0.68)";
    ctx.lineWidth = 1.15;
    [[0, 0], [W, 0], [0, H], [W, H], [W * 0.5, 0], [W * 0.5, H]].forEach(([sx, sy]) => {
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(fx, fy); ctx.stroke();
    });
    ctx.strokeStyle = "#f43f5e";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(fx, fy, 12, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(fx - 18, fy); ctx.lineTo(fx + 18, fy); ctx.moveTo(fx, fy - 18); ctx.lineTo(fx, fy + 18); ctx.stroke();
  }

  if (mode === "scope") {
    // 2.39:1 아나모픽 안전 프레임
    const targetH = W / 2.39;
    if (targetH < H) {
      const bar = (H - targetH) / 2;
      ctx.fillStyle = "rgba(0,0,0,0.62)";
      ctx.fillRect(0, 0, W, bar);
      ctx.fillRect(0, H - bar, W, bar);
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(0, bar, W, targetH);
    }
  }

  // 키 라이트 방향 화살표 표시
  const kx = info.keyX * W, ky = info.keyY * H;
  ctx.fillStyle = "rgba(250,204,21,0.92)";
  ctx.beginPath(); ctx.arc(kx, ky, 7, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(250,204,21,0.85)";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(kx, ky, 14, 0, Math.PI * 2); ctx.stroke();
}

function buildLightingSvg(info) {
  // 피사체(중앙) 기준 탑다운 3D 조명 배치도 SVG
  const rad = (info.keyAngleDeg * Math.PI) / 180;
  const kx = 70 + Math.sin(rad) * 44;
  const ky = 68 - Math.cos(rad) * 38;
  const fx = 70 - Math.sin(rad) * 42;
  const fy = 68 - Math.cos(rad) * 28;
  return `<svg viewBox="0 0 140 120" class="xr-diag" aria-label="추정 조명 배치도">` +
    `<circle cx="70" cy="68" r="46" fill="none" stroke="rgba(255,255,255,.12)" stroke-dasharray="3 3"/>` +
    `<line x1="${kx}" y1="${ky}" x2="70" y2="68" stroke="#facc15" stroke-width="1.6" stroke-dasharray="3 2"/>` +
    `<line x1="${fx}" y1="${fy}" x2="70" y2="68" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="2 3" opacity=".7"/>` +
    `<circle cx="${kx}" cy="${ky}" r="7" fill="#facc15"/><text x="${kx}" y="${ky - 10}" fill="#facc15" font-size="8" text-anchor="middle" font-weight="700">KEY</text>` +
    `<circle cx="${fx}" cy="${fy}" r="5" fill="#38bdf8" opacity=".8"/><text x="${fx}" y="${fy - 8}" fill="#38bdf8" font-size="7.5" text-anchor="middle">FILL</text>` +
    (info.hasRim ? `<circle cx="70" cy="20" r="5" fill="#f43f5e"/><text x="70" y="12" fill="#f43f5e" font-size="7.5" text-anchor="middle">RIM</text>` : "") +
    `<circle cx="70" cy="68" r="8" fill="#f4f4f7"/><text x="70" y="86" fill="#cfd2de" font-size="7.5" text-anchor="middle">SUBJECT</text>` +
    `<rect x="61" y="102" width="18" height="10" rx="2" fill="rgba(255,255,255,.22)" stroke="#fff" stroke-width="1"/><text x="70" y="110" fill="#fff" font-size="6.5" text-anchor="middle">CAM</text>` +
  `</svg>`;
}

export async function mountStillXray(container, rawUrl) {
  const proxyUrl = toCorsSafeStillUrl(rawUrl);
  let img;
  try {
    img = await loadImageCors(proxyUrl);
  } catch (_) {
    const fb780 = proxyUrl.replace("/w1280/", "/w780/").replace("/original/", "/w780/");
    img = await loadImageCors(fb780 !== proxyUrl ? fb780 : rawUrl);
  }

  const info = analyzeFrame(img);
  let curMode = "all";

  container.innerHTML =
    `<div class="xr-wrap">` +
      `<div class="xr-canvas-box"><canvas id="xrCanvas"></canvas></div>` +
      `<aside class="xr-panel">` +
        `<div class="xr-hd"><b>CINEMATOGRAPHY X-RAY</b><span>미장센 역설계</span></div>` +
        `<div class="xr-modes" id="xrModes">` +
          `<button type="button" class="xr-m on" data-xm="all">전체 분석</button>` +
          `<button type="button" class="xr-m" data-xm="thirds">삼분할</button>` +
          `<button type="button" class="xr-m" data-xm="golden">황금비</button>` +
          `<button type="button" class="xr-m" data-xm="vanish">소실점</button>` +
          `<button type="button" class="xr-m" data-xm="scope">2.39:1</button>` +
        `</div>` +
        `<div class="xr-diag-box">${buildLightingSvg(info)}<div class="xr-diag-meta"><b>${info.lightingStyle}</b><span>${info.keySide} (${info.keyAngleDeg}°)</span><span>명암비 약 ${info.ratio} : 1 · 평균 휘도 ${info.avgL}%</span></div></div>` +
        `<div class="xr-kv"><span>화면비 · 구도</span><b>${info.aspect} : 1 · ${info.framing}</b></div>` +
        `<div class="xr-pal">${info.palette.map((c) => `<span style="background:${c}" title="${c}"><i>${c}</i></span>`).join("")}</div>` +
      `</aside>` +
    `</div>`;

  const cv = container.querySelector("#xrCanvas");
  const maxW = 960;
  const sc = Math.min(1, maxW / Math.max(1, img.naturalWidth));
  cv.width = Math.max(320, Math.round(img.naturalWidth * sc));
  cv.height = Math.max(180, Math.round(img.naturalHeight * sc));
  drawOverlay(cv, img, info, curMode);

  container.querySelectorAll("[data-xm]").forEach((b) => {
    b.onclick = (ev) => {
      ev.stopPropagation();
      curMode = b.dataset.xm;
      container.querySelectorAll("[data-xm]").forEach((x) => x.classList.toggle("on", x.dataset.xm === curMode));
      drawOverlay(cv, img, info, curMode);
    };
  });
}
