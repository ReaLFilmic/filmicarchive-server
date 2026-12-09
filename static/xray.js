// xray.js — 프로급 스틸컷 미장센 역설계 (Cinematography X-Ray · v330)
//   · MediaPipe BlazeFace + 6점 얼굴 랜드마크(눈·코·입) 해부학 검증으로 유리·배경·블러 오인식 차단
//   · 6종 조명 환경 분류(자연 확산광 · 네온/스테이지 젤 · 듀얼톤 혼합 · 역광 · 방향성 로우키 · 하이키)
//   · URL별 분석/AI 결과 즉시 캐싱(재방문 0ms) + 적응형 2-Pass 고속 추론 + RGB Waveform + False Color + Sobel Edge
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

// ── URL별 분석 & AI 얼굴 결과 메모리 캐시 (재열기 0ms 즉시 응답) ──
const _xrayResultCache = new Map();
function cacheSet(key, val) {
  if (_xrayResultCache.size >= 40) {
    _xrayResultCache.delete(_xrayResultCache.keys().next().value);
  }
  _xrayResultCache.set(key, val);
}

let _mpDetectorProm = null;
async function getAiFaceDetector() {
  if (_mpDetectorProm) return _mpDetectorProm;
  _mpDetectorProm = (async () => {
    try {
      const vision = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
      const fileset = await vision.FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
      );
      let det = null;
      try {
        det = await vision.FaceDetector.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
            delegate: "GPU",
          },
          runningMode: "IMAGE",
          minDetectionConfidence: 0.46,
        });
      } catch (_) {
        det = await vision.FaceDetector.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
            delegate: "CPU",
          },
          runningMode: "IMAGE",
          minDetectionConfidence: 0.46,
        });
      }
      return det;
    } catch (e) {
      _mpDetectorProm = null;
      return null;
    }
  })();
  return _mpDetectorProm;
}

// 6점 얼굴 랜드마크(오른쪽눈, 왼쪽눈, 코끝, 입중앙) 해부학 기하 검증 — 유리창·팔·배경 오인식 강력 차단!
function isAnatomicallyValidFace(det, cw, ch) {
  const bb = det && det.boundingBox;
  if (!bb || bb.width < 12 || bb.height < 14) return false;
  const ar = bb.width / Math.max(1, bb.height);
  if (ar < 0.56 || ar > 1.55) return false;

  const kps = det.keypoints || [];
  if (kps.length >= 4) {
    // BlazeFace keypoints are normalized [0..1] in crop image space
    const bx = bb.originX / cw, by = bb.originY / ch;
    const bw = bb.width / cw, bh = bb.height / ch;
    const re = kps[0], le = kps[1], nose = kps[2], mouth = kps[3];
    // 1) 눈·코·입이 바운딩 박스 여유 범위 내에 위치해야 함
    const inBox = (p) => p && p.x >= bx - bw * 0.15 && p.x <= bx + bw * 1.15 && p.y >= by - bh * 0.15 && p.y <= by + bh * 1.15;
    if (!inBox(re) || !inBox(le) || !inBox(nose) || !inBox(mouth)) return false;
    // 2) 양 눈 간격은 얼굴 폭의 18% ~ 78%, 수직 기울기는 과도하지 않아야 함
    const eyeDx = Math.abs(le.x - re.x);
    const eyeDy = Math.abs(le.y - re.y);
    if (eyeDx < bw * 0.16 || eyeDx > bw * 0.80) return false;
    if (eyeDy > bh * 0.34) return false;
    // 3) 입은 눈보다 아래에 위치해야 함
    const eyeMidY = (re.y + le.y) * 0.5;
    if (mouth.y < eyeMidY + bh * 0.14) return false;
    if (nose.y < eyeMidY - bh * 0.08 || nose.y > mouth.y + bh * 0.10) return false;
  }
  return true;
}

// 얼굴 영역 내 국소 엣지 선명도 측정 (배경의 심한 아웃포커싱 덩어리 오인식 필터링)
function regionSharpness(lum, w, h, bx, by, bw, bh) {
  const x0 = Math.max(1, Math.floor(bx * w)), x1 = Math.min(w - 2, Math.ceil((bx + bw) * w));
  const y0 = Math.max(1, Math.floor(by * h)), y1 = Math.min(h - 2, Math.ceil((by + bh) * h));
  let sum = 0, cnt = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      sum += Math.hypot(lum[i + 1] - lum[i - 1], lum[i + w] - lum[i - w]);
      cnt++;
    }
  }
  return cnt > 0 ? sum / cnt : 0;
}

async function detectRealFaces(img, baseInfo) {
  try {
    if (typeof window !== "undefined" && "FaceDetector" in window) {
      const fd = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 6 });
      const res = await fd.detect(img);
      if (Array.isArray(res) && res.length > 0) {
        const W = Math.max(1, img.naturalWidth), H = Math.max(1, img.naturalHeight);
        return res.map((f) => ({
          x: (f.boundingBox.x + f.boundingBox.width * 0.5) / W,
          y: (f.boundingBox.y + f.boundingBox.height * 0.5) / H,
          bx: f.boundingBox.x / W, by: f.boundingBox.y / H,
          bw: f.boundingBox.width / W, bh: f.boundingBox.height / H,
          score: 0.9, ai: true,
        })).sort((a, b) => a.x - b.x);
      }
    }
  } catch (_) {}

  try {
    const det = await Promise.race([
      getAiFaceDetector(),
      new Promise((res) => setTimeout(() => res(null), 5000)),
    ]);
    if (!det) return [];

    const iw = Math.max(1, img.naturalWidth), ih = Math.max(1, img.naturalHeight);
    const rawFaces = [];

    const runCrop = (sx, sy, sw, sh, minSc, enhanceContrast) => {
      const sc = Math.min(1, 448 / Math.max(sw, sh));
      const cw = Math.max(140, Math.round(sw * sc));
      const ch = Math.max(90, Math.round(sh * sc));
      const tmp = document.createElement("canvas");
      tmp.width = cw; tmp.height = ch;
      const g = tmp.getContext("2d");
      if (enhanceContrast) g.filter = "contrast(1.24) brightness(1.12)";
      g.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
      g.filter = "none";
      const out = det.detect(tmp);
      const list = (out && out.detections) || [];
      for (const d of list) {
        const sc0 = (d.categories && d.categories[0] && d.categories[0].score) || 0;
        if (sc0 < minSc) continue;
        if (!isAnatomicallyValidFace(d, cw, ch)) continue;
        const bb = d.boundingBox;
        const nx = (sx + (bb.originX / cw) * sw) / iw;
        const ny = (sy + (bb.originY / ch) * sh) / ih;
        const nw = ((bb.width / cw) * sw) / iw;
        const nh = ((bb.height / ch) * sh) / ih;
        if (nw < 0.032 || nh < 0.048 || nw > 0.68 || nh > 0.85) continue;
        rawFaces.push({ x: nx + nw * 0.5, y: ny + nh * 0.5, bx: nx, by: ny, bw: nw, bh: nh, score: sc0, ai: true });
      }
    };

    // Pass 1 (고속 기본): 전체 프레임
    runCrop(0, 0, iw, ih, 0.50, false);

    // Pass 2 (적응형 분할): 와이드 투숏/군상에서 작은 얼굴을 놓친 경우에만 좌/우 분할 추가 스캔 (높은 신뢰도 0.58 요구 -> 오인식 차단!)
    const hasHugeCloseUp = rawFaces.some((f) => f.bh > 0.38 && f.score > 0.72);
    if (!hasHugeCloseUp && rawFaces.length < 3 && (iw / ih) >= 1.35) {
      runCrop(0, 0, iw * 0.56, ih, 0.58, false);
      runCrop(iw * 0.44, 0, iw * 0.56, ih, 0.58, false);
    }

    // Pass 3 (흑백/저조도 전용 보강): 얼굴 0명 + 흑백이거나 어두운 씬일 때만 대비 보정 1회 실행
    if (rawFaces.length === 0 && (baseInfo.isBW || baseInfo.avgL < 34)) {
      runCrop(0, 0, iw, ih, 0.54, true);
    }

    if (!rawFaces.length) return [];

    // IoU NMS 중복 병합
    rawFaces.sort((a, b) => b.score - a.score);
    const kept = [];
    for (const f of rawFaces) {
      let dup = false;
      for (const k of kept) {
        const ix1 = Math.max(f.bx, k.bx), iy1 = Math.max(f.by, k.by);
        const ix2 = Math.min(f.bx + f.bw, k.bx + k.bw), iy2 = Math.min(f.by + f.bh, k.by + k.bh);
        const inter = Math.max(0, ix2 - ix1) * Math.max(0, iy2 - iy1);
        const areaA = f.bw * f.bh, areaB = k.bw * k.bh;
        const iou = inter / Math.max(1e-6, areaA + areaB - inter);
        const dist = Math.hypot(f.x - k.x, f.y - k.y);
        if (iou > 0.24 || dist < Math.max(f.bw, k.bw) * 0.55) { dup = true; break; }
      }
      if (!dup && kept.length < 6) kept.push(f);
    }

    // 주 피사체 대비 배경 아웃포커싱/저신뢰도 잡음 제거 (아멜리에 유리창·공연장 배경 팔 등 차단)
    const topScore = kept[0].score;
    const topArea = kept[0].bw * kept[0].bh;
    const topSharp = baseInfo._lum ? regionSharpness(baseInfo._lum, baseInfo.rawW, baseInfo.rawH, kept[0].bx, kept[0].by, kept[0].bw, kept[0].bh) : 0.1;

    const filtered = kept.filter((f, idx) => {
      if (idx === 0) return true;
      const area = f.bw * f.bh;
      // 메인 인물이 매우 선명한 클로즈업일 때, 배경의 흐릿하고 신뢰도 낮은 작은 박스 제거
      if (topScore >= 0.72 && f.score < 0.64 && area < topArea * 0.28) return false;
      if (baseInfo._lum) {
        const sh = regionSharpness(baseInfo._lum, baseInfo.rawW, baseInfo.rawH, f.bx, f.by, f.bw, f.bh);
        if (topSharp > 0.04 && sh < topSharp * 0.42 && f.score < 0.70) return false;
      }
      return true;
    });

    return filtered.sort((a, b) => a.x - b.x);
  } catch (_) {}

  return [];
}

function analyzeFrame(img, aiFaces) {
  const w = 160;
  const h = Math.max(72, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w));
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const lum = new Float32Array(w * h);
  let sumL = 0, sumSat = 0, darkPx = 0, brightPx = 0, greenBgPx = 0, stageGelPx = 0;
  let leftL = 0, rightL = 0, topL = 0, botL = 0, centerL = 0, edgeBorderL = 0;
  let leftN = 0, rightN = 0, topN = 0, botN = 0, centerN = 0, edgeBorderN = 0;
  let leftR = 0, leftB = 0, rightR = 0, rightB = 0;
  let hiR = 0, hiG = 0, hiB = 0, hiW = 0;
  let gelR = 0, gelG = 0, gelB = 0, gelW = 0;
  const colorSamples = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
      const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lum[i] = l;
      sumL += l;
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      const chromaPx = (maxC - minC) / 255;
      sumSat += chromaPx;
      if (l < 0.20) darkPx++;
      if (l > 0.75) brightPx++;
      if (g > r + 12 && g > b + 12 && l > 0.12 && l < 0.65) greenBgPx++;

      const sat = (maxC - minC) / Math.max(1, maxC);
      // 보라/마젠타/네온 핑크/강렬한 컬러 스테이지 조명(Gel) 감지!
      const isMagentaGel = (r > 75 && b > 80 && ((r + b) * 0.5 - g) > 34 && sat > 0.34);
      const isVividNeon = (sat > 0.58 && l > 0.16 && !(g > r + 15 && g > b + 15));
      if (isMagentaGel || isVividNeon) {
        stageGelPx++;
        gelR += r; gelG += g; gelB += b; gelW++;
      }

      if (l > 0.50 && sat < 0.42) {
        const wt = l * l;
        hiR += r * wt; hiG += g * wt; hiB += b * wt; hiW += wt;
      } else if (l > 0.25 && !(g > r + 14 && g > b + 14)) {
        const wt = l * 0.25;
        hiR += r * wt; hiG += g * wt; hiB += b * wt; hiW += wt;
      }

      if ((x % 4 === 0) && (y % 4 === 0)) colorSamples.push([r, g, b, l]);

      if (x < w * 0.42) { leftL += l; leftR += r; leftB += b; leftN++; }
      else if (x > w * 0.58) { rightL += l; rightR += r; rightB += b; rightN++; }
      if (y < h * 0.35) { topL += l; topN++; }
      else if (y > h * 0.65) { botL += l; botN++; }
      if (x > w * 0.28 && x < w * 0.72 && y > h * 0.22 && y < h * 0.78) { centerL += l; centerN++; }
      if (x < w * 0.14 || x > w * 0.86 || y < h * 0.14) { edgeBorderL += l; edgeBorderN++; }
    }
  }

  const total = w * h;
  const avgL = sumL / total;
  const avgChroma = sumSat / total;
  const isBW = avgChroma < 0.032;
  const darkFrac = darkPx / total;
  const stageGelFrac = stageGelPx / total;
  const lMean = leftL / Math.max(1, leftN);
  const rMean = rightL / Math.max(1, rightN);
  const tMean = topL / Math.max(1, topN);
  const bMean = botL / Math.max(1, botN);
  const cMean = centerL / Math.max(1, centerN);
  const borderMean = edgeBorderL / Math.max(1, edgeBorderN);

  const subjects = Array.isArray(aiFaces) ? aiFaces : [];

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

  // ── 6종 조명 환경 정밀 분류 (스테이지/네온 컬러 젤 최우선 분기 추가!) ──
  const lrLumDiff = lMean - rMean;
  const leftRB = (leftR - leftB) / Math.max(1, leftN);
  const rightRB = (rightR - rightB) / Math.max(1, rightN);
  const isStageGel = !isBW && stageGelFrac > 0.14;
  const dualColorSplit = !isBW && !isStageGel && Math.abs(leftRB - rightRB) > 26 && avgL < 0.55;
  const isBacklight = (borderMean > cMean + 0.14 && tMean > bMean + 0.10);
  const isOutdoorDiffused = (!isStageGel && Math.abs(lrLumDiff) < 0.06 && avgL >= 0.26 && avgL <= 0.68 && (greenBgPx / total > 0.15 || (brightPx / total > 0.05 && darkFrac < 0.45)));

  const hiSide = Math.max(lMean, rMean, cMean, 0.08);
  const loSide = Math.max(0.03, Math.min(lMean, rMean, bMean));
  const ratio = Math.max(1.1, Math.min(12.0, hiSide / loSide));

  let lightMode = "directional";
  let lightingStyle = "내추럴 시네마 밸런스";
  let keySide = "정면 / 소프트 탑";
  let keyAngleDeg = 0;
  let stageHex = "#c084fc";

  if (isStageGel) {
    lightMode = "stage";
    lightingStyle = "네온 · 스테이지 컬러 젤 (Stage)";
    keySide = "전면 스포트라이트 + 후면 컬러 젤 배경광";
    if (gelW > 0) stageHex = rgbToHex(gelR / gelW, gelG / gelW, gelB / gelW);
  } else if (dualColorSplit) {
    lightMode = "dual";
    lightingStyle = "듀얼 톤 · 혼합 조명 (Mixed)";
    keySide = (leftRB > rightRB) ? "좌측 웜(Warm) × 우측 쿨(Cool)" : "좌측 쿨(Cool) × 우측 웜(Warm)";
    keyAngleDeg = lrLumDiff >= 0 ? -48 : 48;
  } else if (isBacklight) {
    lightMode = "backlight";
    lightingStyle = "역광 · 림 라이트 중심 (Backlit)";
    keySide = "후면 상단 역광 + 약한 전면 필";
  } else if (isOutdoorDiffused) {
    lightMode = "diffused";
    lightingStyle = "자연광 · 확산 앰비언트 (Diffused)";
    keySide = "상단 자연 확산광 (소프트 섀도우)";
    keyAngleDeg = Math.round(Math.max(-35, Math.min(35, -lrLumDiff * 180)));
  } else if (darkFrac > 0.48 && ratio >= 2.3) {
    lightMode = "directional";
    lightingStyle = "로우키 · 키아로스쿠로 (Low-Key)";
    keySide = Math.abs(lrLumDiff) < 0.03 ? "중앙 집중 광원" : (lrLumDiff > 0 ? "좌측 방향성 키 라이트" : "우측 방향성 키 라이트");
    keyAngleDeg = Math.abs(lrLumDiff) < 0.03 ? 0 : (lrLumDiff > 0 ? -45 : 45);
  } else if (avgL > 0.56 && ratio < 2.2) {
    lightMode = "highkey";
    lightingStyle = "하이키 · 소프트 디퓨즈 (High-Key)";
    keySide = "전면 광폭 소프트박스 / 확산광";
  } else {
    lightMode = "directional";
    lightingStyle = "내추럴 3점 밸런스 (Mid-Key)";
    keySide = Math.abs(lrLumDiff) < 0.035 ? "정면 소프트 키" : (lrLumDiff > 0 ? "좌측 키 라이트" : "우측 키 라이트");
    keyAngleDeg = Math.round(Math.max(-55, Math.min(55, -lrLumDiff * 240)));
  }

  // ── 숏 / 블로킹 구도 판정 ──
  const isTunnelGlow = (darkFrac > 0.55 && cMean > avgL * 1.45);
  const maxFaceH = subjects.reduce((m, s) => Math.max(m, s.bh || 0), 0);
  let framing = "";
  if (subjects.length >= 2) {
    const typeLbl = subjects.length === 2 ? "투 숏 (Two-Shot)" : `군상 블로킹 (${subjects.length}인)`;
    const depthLbl = maxFaceH > 0.24 ? "미디엄 클로즈업" : (maxFaceH > 0.14 ? "미디엄 숏" : "와이드 숏");
    framing = `${typeLbl} · ${depthLbl}`;
  } else if (subjects.length === 1) {
    framing = maxFaceH > 0.34 ? "클로즈업 (Close-Up)" : (maxFaceH > 0.19 ? "미디엄 클로즈업 / 바스트 숏" : "미디엄 / 풀 숏 (1인)");
  } else if (isTunnelGlow) {
    framing = "1점 투시 · 딥 터널 / 공간 원근 구도";
  } else if (darkFrac > 0.60) {
    framing = "로우키 · 실루엣 / 하이콘트라스트 씬";
  } else if (symmetryPct >= 74 && pSharp >= 0.045) {
    framing = `중앙 대칭 구도 (대칭도 ${symmetryPct}%)`;
  } else if (dofRatio >= 1.65 && pSharp < 0.05 && avgL > 0.22) {
    framing = "얕은 심도 · 아웃포커싱 숏";
  } else if (pSharp >= 0.075) {
    framing = "딥 포커스 · 와이드 / 풍경 숏";
  } else {
    framing = `밸런스 미디엄 숏 (대칭도 ${symmetryPct}%)`;
  }

  const mR = hiW > 0 ? hiR / hiW : 128;
  const mG = hiW > 0 ? hiG / hiW : 128;
  const mB = hiW > 0 ? hiB / hiW : 128;
  const rbDiff = mR - mB;
  const gbDiff = (mG + mB) * 0.5 - mR;
  let colorTemp = "자연광 데이라이트 (5200K~5800K)";
  if (isBW) {
    const toneType = ratio >= 3.2 ? "하이 콘트라스트 누아르 계조" : (ratio <= 1.7 ? "소프트 그레이스케일 계조" : "클래식 실버 젤라틴 계조");
    const tintHint = rbDiff > 6 ? "웜 실버/세피아" : (rbDiff < -6 ? "쿨 실버" : "순수 흑백");
    colorTemp = `모노크롬 · ${tintHint} (${toneType})`;
  } else if (isStageGel) {
    const gr = gelW > 0 ? gelR / gelW : 180, gg = gelW > 0 ? gelG / gelW : 70, gb = gelW > 0 ? gelB / gelW : 210;
    if (gr > 110 && gb > 110 && (gr + gb) * 0.5 - gg > 35) colorTemp = "마젠타 · 바이올렛 스테이지 컬러 젤";
    else if (gr > gb + 40) colorTemp = "크림슨 · 네온 레드 스테이지 톤";
    else colorTemp = "네온 · 컬러 젤 스테이지 톤";
  } else if (dualColorSplit) colorTemp = "혼합 색온도 (웜 3200K + 쿨 7000K)";
  else if (gbDiff > 15 && mB >= mR + 8) colorTemp = "시안 · 틸 쿨 톤 (6800K~8500K)";
  else if (rbDiff < -14) colorTemp = "블루 · 쿨 톤 (6500K~8000K)";
  else if (rbDiff > 20) colorTemp = "텅스텐 · 웜 톤 (3000K~4300K)";
  else if (mG > mR + 14 && mG > mB + 10) colorTemp = "그린 틴트 · 필름 컬러 그레이딩";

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
  for (let i = colorSamples.length - 1; i >= 0 && palette.length < 5; i -= 3) pickDistinct(colorSamples[i]);
  while (palette.length < 5) palette.push([18, 22, 28]);

  return {
    aspect: (img.naturalWidth / Math.max(1, img.naturalHeight)).toFixed(2),
    avgL: Math.round(avgL * 100),
    ratio: ratio.toFixed(1),
    lightMode, lightingStyle, keySide, keyAngleDeg, stageHex,
    leftWarm: leftRB > rightRB,
    focalX, focalY, subjects, framing, symmetryPct, colorTemp, isBW,
    palette: palette.map(([r, g, b]) => rgbToHex(r, g, b)),
    hasRim: (tMean > cMean + 0.08 || brightPx / total > 0.12),
    rawW: w, rawH: h, rawData: data, _lum: lum,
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
      o[i * 4] = Math.min(255, mag * 0.35); o[i * 4 + 1] = Math.min(255, mag * 0.92); o[i * 4 + 2] = Math.min(255, mag * 1.15); o[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
}

function drawOverlay(cv, img, info, mode, customFocal) {
  const ctx = cv.getContext("2d");
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);

  if (mode === "falsecolor") { drawFalseColor(ctx, W, H); return; }
  if (mode === "edge") { drawEdgeXray(ctx, W, H); return; }

  ctx.fillStyle = "rgba(6,8,12,0.12)";
  ctx.fillRect(0, 0, W, H);

  if (mode === "thirds" || mode === "all") {
    ctx.strokeStyle = "rgba(56,189,248,0.65)";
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
  if (mode === "sym") {
    ctx.strokeStyle = "rgba(74,222,128,0.75)";
    ctx.lineWidth = 1.25;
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

  const subs = info.subjects || [];
  if ((mode === "blocking" || (mode === "all" && subs.length >= 1 && !customFocal)) && subs.length >= 1) {
    if (subs.length >= 2) {
      ctx.strokeStyle = "rgba(250,204,21,0.85)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      subs.forEach((s, idx) => {
        const sx = s.x * W, sy = s.y * H;
        if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }
    subs.forEach((s, idx) => {
      const rx = (s.bx || (s.x - 0.05)) * W;
      const ry = (s.by || (s.y - 0.08)) * H;
      const rw = (s.bw || 0.10) * W;
      const rh = (s.bh || 0.16) * H;
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.fillStyle = "rgba(250,204,21,0.10)";
      ctx.fillRect(rx, ry, rw, rh);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(rx, Math.max(0, ry - 18), 22, 18);
      ctx.fillStyle = "#111";
      ctx.font = "800 11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(idx + 1), rx + 11, Math.max(9, ry - 9));
    });
  }

  if (mode === "vanish" || (mode === "all" && (customFocal || subs.length === 0))) {
    const fx = (customFocal ? customFocal.x : info.focalX) * W;
    const fy = (customFocal ? customFocal.y : info.focalY) * H;
    ctx.strokeStyle = "rgba(244,63,94,0.58)";
    ctx.lineWidth = 1.15;
    [[0, 0], [W, 0], [0, H], [W, H]].forEach(([sx, sy]) => {
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(fx, fy); ctx.stroke();
    });
    ctx.strokeStyle = "#f43f5e";
    ctx.lineWidth = 2;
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
  let lightsMarkup = "";
  if (info.lightMode === "stage") {
    const col = info.stageHex || "#c084fc";
    lightsMarkup =
      `<path d="M 24 38 A 48 48 0 0 1 116 38" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round" opacity=".9"/>` +
      `<line x1="70" y1="22" x2="70" y2="62" stroke="${col}" stroke-width="1.6" stroke-dasharray="3 2"/>` +
      `<text x="70" y="13" fill="${col}" font-size="7.2" text-anchor="middle" font-weight="700">STAGE COLOR GEL</text>` +
      `<line x1="70" y1="98" x2="70" y2="75" stroke="#f8fafc" stroke-width="1.4" stroke-dasharray="2 2"/>` +
      `<circle cx="48" cy="94" r="4.5" fill="#f8fafc"/><text x="32" y="96" fill="#f8fafc" font-size="6.8" text-anchor="middle">SPOT</text>`;
  } else if (info.lightMode === "diffused" || info.lightMode === "highkey") {
    lightsMarkup =
      `<path d="M 28 38 A 46 46 0 0 1 112 38" fill="none" stroke="#facc15" stroke-width="4" stroke-linecap="round"/>` +
      `<line x1="40" y1="30" x2="62" y2="62" stroke="#facc15" stroke-width="1.2" stroke-dasharray="2 3" opacity=".65"/>` +
      `<line x1="70" y1="24" x2="70" y2="60" stroke="#facc15" stroke-width="1.2" stroke-dasharray="2 3" opacity=".65"/>` +
      `<line x1="100" y1="30" x2="78" y2="62" stroke="#facc15" stroke-width="1.2" stroke-dasharray="2 3" opacity=".65"/>` +
      `<text x="70" y="13" fill="#facc15" font-size="7.2" text-anchor="middle" font-weight="700">DIFFUSED AMBIENT</text>`;
  } else if (info.lightMode === "dual") {
    const cL = info.leftWarm ? "#fb923c" : "#38bdf8";
    const cR = info.leftWarm ? "#38bdf8" : "#fb923c";
    const tL = info.leftWarm ? "WARM" : "COOL";
    const tR = info.leftWarm ? "COOL" : "WARM";
    lightsMarkup =
      `<line x1="28" y1="54" x2="70" y2="68" stroke="${cL}" stroke-width="1.8" stroke-dasharray="3 2"/>` +
      `<line x1="112" y1="54" x2="70" y2="68" stroke="${cR}" stroke-width="1.8" stroke-dasharray="3 2"/>` +
      `<circle cx="28" cy="54" r="7" fill="${cL}"/><text x="28" y="42" fill="${cL}" font-size="7.5" text-anchor="middle" font-weight="700">${tL}</text>` +
      `<circle cx="112" cy="54" r="7" fill="${cR}"/><text x="112" y="42" fill="${cR}" font-size="7.5" text-anchor="middle" font-weight="700">${tR}</text>`;
  } else if (info.lightMode === "backlight") {
    lightsMarkup =
      `<line x1="70" y1="22" x2="70" y2="64" stroke="#f43f5e" stroke-width="2" stroke-dasharray="3 2"/>` +
      `<circle cx="70" cy="22" r="7" fill="#f43f5e"/><text x="70" y="11" fill="#f43f5e" font-size="7.5" text-anchor="middle" font-weight="700">BACK / RIM</text>` +
      `<circle cx="34" cy="90" r="4.5" fill="#38bdf8" opacity=".75"/><text x="34" y="82" fill="#38bdf8" font-size="7" text-anchor="middle">FILL</text>`;
  } else {
    const clampedDeg = Math.abs(info.keyAngleDeg) < 25 ? (info.keyAngleDeg >= 0 ? 38 : -38) : info.keyAngleDeg;
    const rad = (clampedDeg * Math.PI) / 180;
    const kx = 70 + Math.sin(rad) * 44;
    const ky = 68 - Math.cos(rad) * 34;
    const fx = 70 - Math.sin(rad) * 42;
    const fy = 68 - Math.cos(rad) * 24;
    lightsMarkup =
      `<line x1="${kx}" y1="${ky}" x2="70" y2="68" stroke="#facc15" stroke-width="1.7" stroke-dasharray="3 2"/>` +
      `<line x1="${fx}" y1="${fy}" x2="70" y2="68" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="2 3" opacity=".7"/>` +
      `<circle cx="${kx}" cy="${ky}" r="7" fill="#facc15"/><text x="${kx}" y="${ky - 10}" fill="#facc15" font-size="7.5" text-anchor="middle" font-weight="700">KEY</text>` +
      `<circle cx="${fx}" cy="${fy}" r="5" fill="#38bdf8" opacity=".8"/><text x="${fx}" y="${fy - 9}" fill="#38bdf8" font-size="7" text-anchor="middle">FILL</text>`;
  }

  return `<svg viewBox="0 -4 140 124" class="xr-diag" aria-label="추정 조명 배치도">` +
    `<circle cx="70" cy="68" r="45" fill="none" stroke="rgba(255,255,255,.11)" stroke-dasharray="3 3"/>` +
    lightsMarkup +
    `<circle cx="70" cy="68" r="7.5" fill="#f4f4f7"/><text x="70" y="85" fill="#cfd2de" font-size="7.2" text-anchor="middle">SUBJECT</text>` +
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

  const cached = _xrayResultCache.get(proxyUrl);
  let aiFaces = cached ? cached.faces.slice() : [];
  let info = cached ? Object.assign({}, cached.info, { subjects: aiFaces }) : analyzeFrame(img, aiFaces);
  let curMode = "all";
  let customFocal = null;

  function renderUi() {
    container.innerHTML =
      `<div class="xr-wrap">` +
        `<div class="xr-canvas-box" title="클릭: 소실점/초점 지정 (인물 블로킹 모드에서 박스 클릭 시 해당 박스 제외)"><canvas id="xrCanvas" style="cursor:crosshair"></canvas></div>` +
        `<aside class="xr-panel">` +
          `<div class="xr-hd"><b>CINEMATOGRAPHY X-RAY</b><button type="button" class="xr-m" id="xrSavePng">PNG 저장</button></div>` +
          `<div class="xr-modes" id="xrModes">` +
            `<button type="button" class="xr-m${curMode === "all" ? " on" : ""}" data-xm="all">전체</button>` +
            `<button type="button" class="xr-m${curMode === "blocking" ? " on" : ""}" data-xm="blocking">인물 블로킹${info.subjects.length ? " (" + info.subjects.length + ")" : ""}</button>` +
            `<button type="button" class="xr-m${curMode === "thirds" ? " on" : ""}" data-xm="thirds">삼분할</button>` +
            `<button type="button" class="xr-m${curMode === "sym" ? " on" : ""}" data-xm="sym">대칭선</button>` +
            `<button type="button" class="xr-m${curMode === "golden" ? " on" : ""}" data-xm="golden">황금비</button>` +
            `<button type="button" class="xr-m${curMode === "vanish" ? " on" : ""}" data-xm="vanish">소실점</button>` +
            `<button type="button" class="xr-m${curMode === "scope" ? " on" : ""}" data-xm="scope">2.39:1</button>` +
            `<button type="button" class="xr-m${curMode === "falsecolor" ? " on" : ""}" data-xm="falsecolor">False Color</button>` +
            `<button type="button" class="xr-m${curMode === "edge" ? " on" : ""}" data-xm="edge">엣지 X-Ray</button>` +
          `</div>` +
          `<div class="xr-diag-box">${buildLightingSvg(info)}<div class="xr-diag-meta"><b>${info.lightingStyle}</b><span>${info.keySide}</span><span>명암비 ${info.ratio} : 1 · 휘도 ${info.avgL}%</span></div></div>` +
          `<div class="xr-kv"><span>화면비 · 구도 / 인물 분석</span><b>${info.aspect} : 1 · ${info.framing}</b></div>` +
          `<div class="xr-kv"><span>${info.isBW ? "모노크롬 계조 · 콘트라스트" : "광원 색온도 · 톤 추정"}</span><b>${info.colorTemp}</b></div>` +
          `<div class="xr-kv"><span>${info.isBW ? "Luma Waveform Monitor (IRE 0–100)" : "RGB Waveform Monitor (IRE 0–100)"}</span><canvas id="xrWave" width="260" height="62" style="width:100%;height:62px;border-radius:6px;margin-top:4px;display:block"></canvas></div>` +
          `<div class="xr-pal">${info.palette.map((c) => { const rv = parseInt(c.slice(1,3),16)||0, gv = parseInt(c.slice(3,5),16)||0, bv = parseInt(c.slice(5,7),16)||0; const isLt = (0.299*rv+0.587*gv+0.114*bv) > 155; return `<span style="background:${c}" title="${c}"><i style="${isLt ? "color:#111;text-shadow:none" : ""}">${c}</i></span>`; }).join("")}</div>` +
        `</aside>` +
      `</div>`;

    const cv = container.querySelector("#xrCanvas");
    const maxW = 960;
    const sc = Math.min(1, maxW / Math.max(1, img.naturalWidth));
    cv.width = Math.max(320, Math.round(img.naturalWidth * sc));
    cv.height = Math.max(180, Math.round(img.naturalHeight * sc));
    drawOverlay(cv, img, info, curMode, customFocal);
    drawWaveform(container.querySelector("#xrWave"), info);

    cv.onclick = (ev) => {
      ev.stopPropagation();
      const r = cv.getBoundingClientRect();
      const nx = Math.max(0.02, Math.min(0.98, (ev.clientX - r.left) / Math.max(1, r.width)));
      const ny = Math.max(0.02, Math.min(0.98, (ev.clientY - r.top) / Math.max(1, r.height)));
      if (curMode === "blocking" && aiFaces.length > 0) {
        const hitIdx = aiFaces.findIndex((f) => nx >= f.bx && nx <= f.bx + f.bw && ny >= f.by && ny <= f.by + f.bh);
        if (hitIdx >= 0) {
          aiFaces.splice(hitIdx, 1);
          info = analyzeFrame(img, aiFaces);
          renderUi();
          return;
        }
      }
      customFocal = { x: nx, y: ny };
      drawOverlay(cv, img, info, curMode, customFocal);
    };

    container.querySelectorAll("[data-xm]").forEach((b) => {
      b.onclick = (ev) => {
        ev.stopPropagation();
        curMode = b.dataset.xm;
        if (curMode === "blocking") customFocal = null;
        container.querySelectorAll("[data-xm]").forEach((x) => x.classList.toggle("on", x.dataset.xm === curMode));
        drawOverlay(cv, img, info, curMode, customFocal);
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

  renderUi();

  if (!cached) {
    detectRealFaces(img, info).then((faces) => {
      if (!container.isConnected) return;
      aiFaces = faces;
      info = analyzeFrame(img, aiFaces);
      cacheSet(proxyUrl, { faces: aiFaces.slice(), info });
      if (faces.length > 0) renderUi();
    }).catch(() => {});
  }
}
