// xray.js — 프로급 스틸컷 미장센 역설계 (Cinematography X-Ray · v320)
//   · 구도(삼분할·대칭선·황금비·소실점·2.39:1) + ARRI False Color + Sobel Edge(구도 선 추출)
//   · 다빈치 리졸브식 실시간 RGB/Luma Waveform 모니터 + 색도 가중 색온도 + 중복 없는 5색 팔레트 + PNG 저장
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

function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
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
  let litR = 0, litG = 0, litB = 0, litW = 0;
  const hist = new Array(10).fill(0);
  const colorSamples = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
      const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lum[i] = l;
      sumL += l;
      if (l < 0.20) darkPx++;
      if (l > 0.72) brightPx++;
      hist[Math.min(9, Math.floor(l * 10))]++;

      if (l > 0.10) {
        const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
        const wt = (l * 0.6 + chroma * 1.4) + 0.05;
        litR += r * wt; litG += g * wt; litB += b * wt; litW += wt;
      }
      if ((x % 4 === 0) && (y % 4 === 0)) colorSamples.push([r, g, b, l]);

      if (x < w * 0.45) { leftL += l; leftN++; }
      else if (x > w * 0.55) { rightL += l; rightN++; }
      if (y < h * 0.45) { topL += l; topN++; }
      else if (y > h * 0.55) { botL += l; botN++; }
      if (x > w * 0.32 && x < w * 0.68 && y > h * 0.25 && y < h * 0.75) { centerL += l; centerN++; }

      if (l > 0.42) {
        const wt = (l - 0.38) * (l - 0.38);
        wxSum += (x / w) * wt;
        wySum += (y / h) * wt;
        wSum += wt;
      }
    }
  }

  const total = w * h;
  const avgL = sumL / total;
  const darkFrac = darkPx / total;
  const lMean = leftL / Math.max(1, leftN);
  const rMean = rightL / Math.max(1, rightN);
  const tMean = topL / Math.max(1, topN);
  const bMean = botL / Math.max(1, botN);
  const cMean = centerL / Math.max(1, centerN);

  let symDiff = 0, symN = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < Math.floor(w / 2); x += 2) {
      symDiff += Math.abs(lum[y * w + x] - lum[y * w + (w - 1 - x)]);
      symN++;
    }
  }
  const symmetryPct = Math.max(0, Math.min(100, Math.round((1 - (symDiff / Math.max(1, symN)) * 2.2) * 100)));

  let centerEdge = 0, centerEdgeN = 0, periphEdge = 0, periphEdgeN = 0;
  let exSum = 0, eySum = 0, eSum = 0;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      const mag = Math.hypot(lum[i + 1] - lum[i - 1], lum[i + w] - lum[i - w]);
      const inCenter = (x > w * 0.28 && x < w * 0.72 && y > h * 0.20 && y < h * 0.80);
      if (inCenter) { centerEdge += mag; centerEdgeN++; }
      else { periphEdge += mag; periphEdgeN++; }
      if (mag > 0.12) {
        const wMag = mag * mag;
        exSum += (x / w) * wMag;
        eySum += (y / h) * wMag;
        eSum += wMag;
      }
    }
  }
  const cSharp = centerEdge / Math.max(1, centerEdgeN);
  const pSharp = periphEdge / Math.max(1, periphEdgeN);
  const dofRatio = cSharp / Math.max(0.008, pSharp);

  const isTunnelGlow = (darkFrac > 0.55 && cMean > avgL * 1.45);
  let framing = "";
  if (isTunnelGlow) {
    framing = "1점 투시 · 딥 터널 / 공간 원근 구도";
  } else if (darkFrac > 0.60) {
    framing = "로우키 · 실루엣 / 하이콘트라스트 씬";
  } else if (symmetryPct >= 74 && pSharp >= 0.045) {
    framing = `중앙 대칭 미디엄 숏 (대칭도 ${symmetryPct}%)`;
  } else if (dofRatio >= 1.65 && pSharp < 0.05 && avgL > 0.22) {
    framing = "얕은 심도 · 인물 포커스 / 클로즈업";
  } else if (pSharp >= 0.075) {
    framing = "딥 포커스 · 와이드 / 미디엄 숏";
  } else {
    framing = `밸런스 미디엄 숏 (대칭도 ${symmetryPct}%)`;
  }

  const mR = litW > 0 ? litR / litW : 128;
  const mG = litW > 0 ? litG / litW : 128;
  const mB = litW > 0 ? litB / litW : 128;
  const rbDiff = mR - mB;
  const gbDiff = (mG + mB) * 0.5 - mR;
  let colorTemp = "뉴트럴 데이라이트 (5200K~5600K)";
  if (gbDiff > 14 && mB >= mR + 8) colorTemp = "시안 · 틸 쿨 톤 (6800K~8500K)";
  else if (rbDiff < -12) colorTemp = "블루 · 쿨 톤 (6500K~8000K)";
  else if (rbDiff > 18) colorTemp = "텅스텐 · 웜 톤 (3000K~4300K)";
  else if (mG > mR + 10 && mG > mB + 6) colorTemp = "에메랄드 · 그린 틴트 (필름 톤)";

  const keyX = wSum > 0.001 ? wxSum / wSum : (lMean > rMean ? 0.28 : 0.72);
  const keyY = wSum > 0.001 ? wySum / wSum : (tMean > bMean ? 0.30 : 0.65);
  const keySide = Math.abs(lMean - rMean) < 0.03 ? "정면 / 중앙 광원" : (lMean > rMean ? "좌측 키 라이트" : "우측 키 라이트");
  const keyAngleDeg = Math.round(Math.atan2((keyX - 0.5) * 2, Math.max(0.25, 1.0 - keyY)) * (180 / Math.PI));

  const hiSide = Math.max(lMean, rMean, cMean, 0.08);
  const loSide = Math.max(0.03, Math.min(lMean, rMean, bMean));
  const ratio = Math.max(1.2, Math.min(12.0, hiSide / loSide));
  const lightingStyle = (darkFrac > 0.48 && ratio >= 2.4)
    ? "로우키 · 키아로스쿠로"
    : (avgL > 0.56 && ratio < 2.2)
      ? "하이키 · 소프트 디퓨즈"
      : "내추럴 시네마 밸런스";

  const focalX = eSum > 0.01 ? Math.max(0.18, Math.min(0.82, exSum / eSum)) : 0.5;
  const focalY = eSum > 0.01 ? Math.max(0.18, Math.min(0.82, eySum / eSum)) : 0.45;

  colorSamples.sort((a, b) => a[3] - b[3]);
  const palette = [];
  const pickDistinct = (cand) => {
    const [r, g, b] = cand;
    for (const [er, eg, eb] of palette) {
      if (Math.hypot(r - er, g - eg, b - eb) < 28) return false;
    }
    palette.push([r, g, b]);
    return true;
  };
  for (const q of [0.08, 0.32, 0.58, 0.82, 0.96]) {
    const idx = Math.min(colorSamples.length - 1, Math.floor(q * colorSamples.length));
    pickDistinct(colorSamples[idx]);
  }
  for (let i = colorSamples.length - 1; i >= 0 && palette.length < 5; i -= 3) {
    pickDistinct(colorSamples[i]);
  }
  while (palette.length < 5) palette.push([18, 22, 28]);
  const hexPalette = palette.map(([r, g, b]) => rgbToHex(r, g, b));

  return {
    aspect: (img.naturalWidth / Math.max(1, img.naturalHeight)).toFixed(2),
    avgL: Math.round(avgL * 100),
    ratio: ratio.toFixed(1),
    lightingStyle, keySide, keyX, keyY, keyAngleDeg,
    focalX, focalY, framing, symmetryPct, colorTemp,
    hist, palette: hexPalette,
    hasRim: (tMean > cMean + 0.08 || brightPx / total > 0.12),
    rawW: w, rawH: h, rawData: data,
  };
}

function drawWaveform(wfCanvas, info) {
  const ctx = wfCanvas.getContext("2d");
  const W = wfCanvas.width, H = wfCanvas.height;
  ctx.fillStyle = "#08090d";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.lineWidth = 1;
  for (let k = 1; k <= 3; k++) {
    const y = Math.round((H * k) / 4) + 0.5;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  const { rawW, rawH, rawData } = info;
  ctx.globalCompositeOperation = "lighter";
  for (let x = 0; x < rawW; x++) {
    const dx = Math.floor((x / rawW) * W);
    for (let y = 0; y < rawH; y += 2) {
      const idx = (y * rawW + x) * 4;
      const r = rawData[idx], g = rawData[idx + 1], b = rawData[idx + 2];
      ctx.fillStyle = "rgba(248,113,113,0.16)";
      ctx.fillRect(dx, H - 1 - Math.floor((r / 255) * (H - 2)), 2, 1.5);
      ctx.fillStyle = "rgba(74,222,128,0.16)";
      ctx.fillRect(dx, H - 1 - Math.floor((g / 255) * (H - 2)), 2, 1.5);
      ctx.fillStyle = "rgba(56,189,248,0.18)";
      ctx.fillRect(dx, H - 1 - Math.floor((b / 255) * (H - 2)), 2, 1.5);
    }
  }
  ctx.globalCompositeOperation = "source-over";
}

function drawFalseColor(ctx, W, H) {
  const id = ctx.getImageData(0, 0, W, H);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const ire = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 2.55;
    let r, g, b;
    if (ire < 8)       { r = 82;  g = 34;  b = 148; }
    else if (ire < 22) { r = 34;  g = 98;  b = 210; }
    else if (ire < 42) { r = 64;  g = 72;  b = 84;  }
    else if (ire < 54) { r = 52;  g = 178; b = 96;  }
    else if (ire < 68) { r = 216; g = 132; b = 154; }
    else if (ire < 85) { r = 236; g = 204; b = 62;  }
    else               { r = 228; g = 46;  b = 46;  }
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  ctx.putImageData(id, 0, 0);
}

function drawEdgeXray(ctx, W, H) {
  const src = ctx.getImageData(0, 0, W, H);
  const d = src.data;
  const out = ctx.createImageData(W, H);
  const o = out.data;
  const gray = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const gx = -gray[i - W - 1] + gray[i - W + 1] - 2 * gray[i - 1] + 2 * gray[i + 1] - gray[i + W - 1] + gray[i + W + 1];
      const gy = -gray[i - W - 1] - 2 * gray[i - W] - gray[i - W + 1] + gray[i + W - 1] + 2 * gray[i + W] + gray[i + W + 1];
      const mag = Math.min(255, Math.hypot(gx, gy) * 1.15);
      o[i * 4]     = Math.min(255, mag * 0.35);
      o[i * 4 + 1] = Math.min(255, mag * 0.92);
      o[i * 4 + 2] = Math.min(255, mag * 1.15);
      o[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
}

function drawOverlay(cv, img, info, mode) {
  const ctx = cv.getContext("2d");
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);

  if (mode === "falsecolor") { drawFalseColor(ctx, W, H); return; }
  if (mode === "edge") { drawEdgeXray(ctx, W, H); return; }

  ctx.fillStyle = "rgba(6,8,12,0.12)";
  ctx.fillRect(0, 0, W, H);

  if (mode === "thirds" || mode === "all") {
    ctx.strokeStyle = "rgba(56,189,248,0.68)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 5]);
    for (let k = 1; k <= 2; k++) {
      ctx.beginPath(); ctx.moveTo((W * k) / 3, 0); ctx.lineTo((W * k) / 3, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (H * k) / 3); ctx.lineTo(W, (H * k) / 3); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = "#38bdf8";
    for (let kx = 1; kx <= 2; kx++) {
      for (let ky = 1; ky <= 2; ky++) {
        ctx.beginPath(); ctx.arc((W * kx) / 3, (H * ky) / 3, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  if (mode === "sym" || mode === "all") {
    ctx.strokeStyle = "rgba(74,222,128,0.70)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([8, 4]);
    ctx.beginPath();
    ctx.moveTo(W * 0.5, 0); ctx.lineTo(W * 0.5, H);
    ctx.moveTo(0, H * 0.5); ctx.lineTo(W, H * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (mode === "golden") {
    const phi = 0.382;
    ctx.strokeStyle = "rgba(251,191,36,0.78)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(W * phi, 0); ctx.lineTo(W * phi, H);
    ctx.moveTo(W * (1 - phi), 0); ctx.lineTo(W * (1 - phi), H);
    ctx.moveTo(0, H * phi); ctx.lineTo(W, H * phi);
    ctx.moveTo(0, H * (1 - phi)); ctx.lineTo(W, H * (1 - phi));
    ctx.stroke();
  }
  if (mode === "vanish" || mode === "all") {
    const fx = info.focalX * W, fy = info.focalY * H;
    ctx.strokeStyle = "rgba(244,63,94,0.55)";
    ctx.lineWidth = 1.1;
    [[0, 0], [W, 0], [0, H], [W, H]].forEach(([sx, sy]) => {
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(fx, fy); ctx.stroke();
    });
    ctx.strokeStyle = "#f43f5e";
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(fx, fy, 11, 0, Math.PI * 2); ctx.stroke();
  }
  if (mode === "scope") {
    const targetH = W / 2.39;
    if (targetH < H) {
      const bar = (H - targetH) / 2;
      ctx.fillStyle = "rgba(0,0,0,0.65)";
      ctx.fillRect(0, 0, W, bar); ctx.fillRect(0, H - bar, W, bar);
      ctx.strokeStyle = "rgba(255,255,255,0.68)";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(0, bar, W, targetH);
    }
  }
}

function buildLightingSvg(info) {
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
        `<div class="xr-hd"><b>CINEMATOGRAPHY X-RAY</b><button type="button" class="xr-m" id="xrSavePng">PNG 저장</button></div>` +
        `<div class="xr-modes" id="xrModes">` +
          `<button type="button" class="xr-m on" data-xm="all">전체</button>` +
          `<button type="button" class="xr-m" data-xm="thirds">삼분할</button>` +
          `<button type="button" class="xr-m" data-xm="sym">대칭선</button>` +
          `<button type="button" class="xr-m" data-xm="golden">황금비</button>` +
          `<button type="button" class="xr-m" data-xm="vanish">소실점</button>` +
          `<button type="button" class="xr-m" data-xm="scope">2.39:1</button>` +
          `<button type="button" class="xr-m" data-xm="falsecolor">False Color</button>` +
          `<button type="button" class="xr-m" data-xm="edge">엣지 X-Ray</button>` +
        `</div>` +
        `<div class="xr-diag-box">${buildLightingSvg(info)}<div class="xr-diag-meta"><b>${info.lightingStyle}</b><span>${info.keySide} (${info.keyAngleDeg}°)</span><span>명암비 ${info.ratio} : 1 · 휘도 ${info.avgL}%</span></div></div>` +
        `<div class="xr-kv"><span>화면비 · 구도 / 심도 분석</span><b>${info.aspect} : 1 · ${info.framing}</b></div>` +
        `<div class="xr-kv"><span>색온도 · 색조 분석</span><b>${info.colorTemp}</b></div>` +
        `<div class="xr-kv"><span>RGB Waveform Monitor (IRE 0–100)</span><canvas id="xrWave" width="260" height="62" style="width:100%;height:62px;border-radius:6px;margin-top:4px;display:block"></canvas></div>` +
        `<div class="xr-pal">${info.palette.map((c) => `<span style="background:${c}" title="${c}"><i>${c}</i></span>`).join("")}</div>` +
      `</aside>` +
    `</div>`;

  const cv = container.querySelector("#xrCanvas");
  const maxW = 960;
  const sc = Math.min(1, maxW / Math.max(1, img.naturalWidth));
  cv.width = Math.max(320, Math.round(img.naturalWidth * sc));
  cv.height = Math.max(180, Math.round(img.naturalHeight * sc));
  drawOverlay(cv, img, info, curMode);
  drawWaveform(container.querySelector("#xrWave"), info);

  container.querySelectorAll("[data-xm]").forEach((b) => {
    b.onclick = (ev) => {
      ev.stopPropagation();
      curMode = b.dataset.xm;
      container.querySelectorAll("[data-xm]").forEach((x) => x.classList.toggle("on", x.dataset.xm === curMode));
      drawOverlay(cv, img, info, curMode);
    };
  });
  const saveBtn = container.querySelector("#xrSavePng");
  if (saveBtn) saveBtn.onclick = (ev) => {
    ev.stopPropagation();
    const a = document.createElement("a");
    a.download = "cinematography-xray.png";
    a.href = cv.toDataURL("image/png");
    a.click();
  };
}
