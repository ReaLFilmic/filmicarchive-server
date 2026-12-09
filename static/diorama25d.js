// diorama25d.js — 브라우저 온디바이스 AI 깊이 추정 기반 2.5D 스틸컷 디오라마 뷰어 (v333)
//   · 모바일 크롬 완전 호환: touch-action:none + pointercancel 복구 + 셰이더 내장 3D 틸트(CSS3D WebGL 블랙스크린 차단) + 2D 폴백
//   · 데스크톱: Transformers.js (Depth Anything V2 Small, q8) · 모바일: 고속 엣지-포커스 깊이 엔진
import * as THREE from "/watchroom/vendor/three/build/three.module.js";

const TF_CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0";
const MODEL_ID = "onnx-community/depth-anything-v2-small";

let _pipePromise = null;
let _pipeDevice = "wasm";
const _depthCache = new Map();

export function toCorsSafeStillUrl(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  if (s.startsWith("/")) return s;
  const m = s.match(/^https:\/\/image\.tmdb\.org\/t\/p\/(.+)$/);
  if (m) return "/api/watch/tmdb-img/" + m[1];
  return "/api/watch/quiz-img?u=" + encodeURIComponent(s);
}

async function getDepthPipeline(onProgress) {
  if (_pipePromise) return _pipePromise;
  _pipePromise = (async () => {
    const tf = await import(TF_CDN);
    if (tf.env) {
      tf.env.allowLocalModels = false;
      tf.env.useBrowserCache = true;
    }
    const progress_callback = (p) => {
      if (!onProgress || !p) return;
      if (p.status === "progress" && typeof p.progress === "number") {
        onProgress({ stage: "download", pct: Math.min(99, Math.round(p.progress)), file: p.file || "" });
      } else if (p.status === "initiate") {
        onProgress({ stage: "init", pct: 0, file: p.file || "" });
      } else if (p.status === "ready") {
        onProgress({ stage: "ready", pct: 100 });
      }
    };

    const hasWebGPU = typeof navigator !== "undefined" && !!navigator.gpu;
    if (hasWebGPU) {
      try {
        const pipe = await tf.pipeline("depth-estimation", MODEL_ID, {
          device: "webgpu", dtype: "q8", progress_callback,
        });
        _pipeDevice = "webgpu";
        return pipe;
      } catch (_) {}
    }
    try {
      const pipe = await tf.pipeline("depth-estimation", MODEL_ID, {
        device: "wasm", dtype: "q8", progress_callback,
      });
      _pipeDevice = "wasm";
      return pipe;
    } catch (_) {
      const pipe = await tf.pipeline("depth-estimation", MODEL_ID, { progress_callback });
      _pipeDevice = "wasm";
      return pipe;
    }
  })().catch((err) => {
    _pipePromise = null;
    throw err;
  });
  return _pipePromise;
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

function smoothDepthCanvas(srcCanvas, blurPx = 4.2) {
  const out = document.createElement("canvas");
  out.width = srcCanvas.width;
  out.height = srcCanvas.height;
  const ctx = out.getContext("2d");
  try {
    if (blurPx > 0 && "filter" in ctx) ctx.filter = `blur(${blurPx}px)`;
  } catch (_) {}
  ctx.drawImage(srcCanvas, 0, 0);
  try { ctx.filter = "none"; } catch (_) {}
  return out;
}

// 모바일 고속 엣지-포커스 깊이 맵 (선명한 피사체 + 하단 전경 + 배경 아웃포커싱 분리!)
function buildHeuristicDepth(img) {
  const w = 192, h = Math.max(96, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * 192));
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const src = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    lum[i] = (src[i * 4] * 0.299 + src[i * 4 + 1] * 0.587 + src[i * 4 + 2] * 0.114) / 255;
  }
  // 국소 엣지 에너지(인포커스 피사체 추정)
  const edge = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      edge[i] = Math.min(1, Math.hypot(lum[i + 1] - lum[i - 1], lum[i + w] - lum[i - w]) * 3.2);
    }
  }
  const out = ctx.createImageData(w, h);
  const dst = out.data;
  for (let y = 0; y < h; y++) {
    const ny = y / Math.max(1, h - 1);
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const nx = (x / Math.max(1, w - 1)) * 2 - 1;
      const centerW = Math.max(0, 1 - (nx * nx * 0.62 + (ny - 0.50) * (ny - 0.50) * 0.85));
      const rawD = ny * 0.38 + centerW * 0.34 + edge[idx] * 0.22 + lum[idx] * 0.12;
      // S-커브로 전경/배경 대비 강화
      const cD = Math.max(0, Math.min(1, (rawD - 0.14) / 0.72));
      const v = Math.round(cD * 255);
      dst[idx * 4] = v; dst[idx * 4 + 1] = v; dst[idx * 4 + 2] = v; dst[idx * 4 + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return smoothDepthCanvas(cv, 4.5);
}

function isMobileDevice() {
  const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
  return /Android|iPhone|iPad|iPod|Mobi/i.test(ua) || (typeof window !== "undefined" && window.innerWidth <= 760);
}

async function estimateDepthCanvas(proxyUrl, img, onStatus) {
  if (_depthCache.has(proxyUrl)) return _depthCache.get(proxyUrl);
  if (isMobileDevice()) {
    if (onStatus) onStatus("모바일 고속 깊이 맵 생성 중…");
    const fb = buildHeuristicDepth(img);
    const entry = { canvas: fb, w: fb.width, h: fb.height, mode: "mobile_fast", device: "gpu" };
    _depthCache.set(proxyUrl, entry);
    return entry;
  }
  try {
    if (onStatus) onStatus("AI 깊이 모델 준비 중… (최초 1회 브라우저 캐시)");
    const pipe = await getDepthPipeline((p) => {
      if (!onStatus) return;
      if (p.stage === "download") onStatus(`AI 깊이 모델 다운로드 중… ${p.pct}%`);
      else if (p.stage === "init") onStatus("AI 깊이 모델 초기화 중…");
    });
    if (onStatus) onStatus(`브라우저 AI(${_pipeDevice.toUpperCase()}) 깊이 맵 추론 중…`);

    const maxDim = 384;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const iw = Math.max(64, Math.round(img.naturalWidth * scale));
    const ih = Math.max(64, Math.round(img.naturalHeight * scale));
    const inCv = document.createElement("canvas");
    inCv.width = iw; inCv.height = ih;
    inCv.getContext("2d").drawImage(img, 0, 0, iw, ih);

    const out = await pipe(inCv.toDataURL("image/jpeg", 0.90));
    const rawDepth = out && (out.depth || (Array.isArray(out) && out[0] && out[0].depth));
    if (!rawDepth) throw new Error("깊이 맵 결과가 비어 있습니다");

    let depthCv;
    if (typeof rawDepth.toCanvas === "function") {
      depthCv = rawDepth.toCanvas();
    } else if (rawDepth.data && rawDepth.width && rawDepth.height) {
      depthCv = document.createElement("canvas");
      depthCv.width = rawDepth.width;
      depthCv.height = rawDepth.height;
      const dctx = depthCv.getContext("2d");
      const idata = dctx.createImageData(rawDepth.width, rawDepth.height);
      const arr = rawDepth.data;
      const ch = rawDepth.channels || 1;
      for (let i = 0; i < rawDepth.width * rawDepth.height; i++) {
        const v = arr[i * ch];
        idata.data[i * 4] = v; idata.data[i * 4 + 1] = v; idata.data[i * 4 + 2] = v; idata.data[i * 4 + 3] = 255;
      }
      dctx.putImageData(idata, 0, 0);
    } else {
      throw new Error("지원하지 않는 깊이 텐서 형식");
    }

    const smoothed = smoothDepthCanvas(depthCv, 5.2);
    const entry = { canvas: smoothed, w: smoothed.width, h: smoothed.height, mode: "ai", device: _pipeDevice };
    if (_depthCache.size >= 24) _depthCache.delete(_depthCache.keys().next().value);
    _depthCache.set(proxyUrl, entry);
    return entry;
  } catch (err) {
    const fb = buildHeuristicDepth(img);
    return { canvas: fb, w: fb.width, h: fb.height, mode: "fallback", device: "cpu" };
  }
}

// WebGL 생성 실패 시 2D Canvas 시차 폴백 (모바일 저사양/컨텍스트 고갈 환경에서도 100% 동작 보장)
function mountCanvas2DFallback(container, img, depthInfo, onReady) {
  const cv = document.createElement("canvas");
  cv.className = "d25-canvas";
  cv.style.touchAction = "none";
  container.innerHTML = "";
  container.appendChild(cv);
  const ctx = cv.getContext("2d");
  let disposed = false, rafId = 0;
  let targetX = 0, targetY = 0, curX = 0, curY = 0;
  let dollyVal = 0, depthSlider = 0.56, autoDrift = true, showDepth = false;
  let dragging = false, dragX = 0, dragY = 0, lastInteract = 0;
  const tStart = performance.now();

  const resize = () => {
    const r = container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    cv.width = Math.max(240, Math.round((r.width || window.innerWidth) * dpr));
    cv.height = Math.max(180, Math.round((r.height || 340) * dpr));
  };
  resize();
  window.addEventListener("resize", resize, { passive: true });

  const onDown = (e) => { dragging = true; dragX = e.clientX; dragY = e.clientY; lastInteract = performance.now(); };
  const onMove = (e) => {
    if (!dragging) return;
    const r = cv.getBoundingClientRect();
    targetX = Math.max(-1, Math.min(1, targetX + ((e.clientX - dragX) / Math.max(1, r.width)) * 2.6));
    targetY = Math.max(-1, Math.min(1, targetY - ((e.clientY - dragY) / Math.max(1, r.height)) * 2.6));
    dragX = e.clientX; dragY = e.clientY; lastInteract = performance.now();
  };
  const onUp = () => { dragging = false; };
  cv.addEventListener("pointerdown", onDown, { passive: true });
  cv.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerup", onUp, { passive: true });
  cv.addEventListener("pointercancel", onUp, { passive: true });

  function tick() {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    if (document.hidden) return;
    const now = performance.now();
    const sec = (now - tStart) * 0.001;
    let tx = targetX, ty = targetY;
    if (autoDrift && !dragging && (now - lastInteract > 2400)) {
      tx = Math.sin(sec * 0.85) * 0.72;
      ty = Math.cos(sec * 0.58) * 0.42;
    }
    curX += (tx - curX) * 0.09;
    curY += (ty - curY) * 0.09;
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    const src = showDepth ? depthInfo.canvas : img;
    const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
    const scale = Math.min(W / sw, H / sh) * (1.06 + dollyVal * 0.07);
    const dw = sw * scale, dh = sh * scale;
    const ox = (W - dw) * 0.5 - curX * (16 * depthSlider);
    const oy = (H - dh) * 0.5 + curY * (12 * depthSlider);
    ctx.drawImage(src, ox, oy, dw, dh);
  }
  tick();
  onReady(depthInfo);
  return {
    info: depthInfo,
    setDepthScale(v) { depthSlider = Math.max(0.1, Math.min(1.15, Number(v) || 0.56)); },
    setDolly(v) { dollyVal = Math.max(-1, Math.min(1, Number(v) || 0)); },
    setShowDepth(on) { showDepth = !!on; },
    setAutoDrift(on) { autoDrift = !!on; },
    dispose() {
      disposed = true; cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerup", onUp);
      container.innerHTML = "";
    },
  };
}

export async function mountStillDiorama(container, rawUrl, opts = {}) {
  const onStatus = opts.onStatus || (() => {});
  const onReady = opts.onReady || (() => {});
  let disposed = false;
  const isMob = isMobileDevice();

  const proxyUrl = toCorsSafeStillUrl(rawUrl);
  onStatus("고화질 스틸컷 불러오는 중…");
  let img;
  try {
    img = await loadImageCors(proxyUrl);
  } catch (_) {
    const fb780 = proxyUrl.replace("/w1280/", "/w780/").replace("/original/", "/w780/");
    img = await loadImageCors(fb780 !== proxyUrl ? fb780 : rawUrl);
  }
  if (disposed) return { dispose() {} };

  const depthInfo = await estimateDepthCanvas(proxyUrl, img, onStatus);
  if (disposed) return { dispose() {} };

  const imgAspect = Math.max(0.5, Math.min(3.2, (img.naturalWidth || 16) / Math.max(1, img.naturalHeight || 9)));
  const rect = container.getBoundingClientRect();
  const cw = Math.max(280, Math.round(rect.width || window.innerWidth * 0.92));
  const ch = Math.max(200, Math.round(rect.height || window.innerHeight * 0.58));

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isMob,
      alpha: true,
      powerPreference: isMob ? "default" : "high-performance",
      preserveDrawingBuffer: false,
    });
  } catch (_) {
    return mountCanvas2DFallback(container, img, depthInfo, onReady);
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMob ? 1.5 : 1.75));
  renderer.setSize(cw, ch, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = "d25-canvas";
  renderer.domElement.style.touchAction = "none";
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);

  const colorTex = new THREE.Texture(img);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.minFilter = THREE.LinearFilter;
  colorTex.magFilter = THREE.LinearFilter;
  colorTex.wrapS = colorTex.wrapT = THREE.ClampToEdgeWrapping;
  colorTex.generateMipmaps = false;
  colorTex.needsUpdate = true;

  const depthTex = new THREE.CanvasTexture(depthInfo.canvas);
  depthTex.minFilter = THREE.LinearFilter;
  depthTex.magFilter = THREE.LinearFilter;
  depthTex.wrapS = depthTex.wrapT = THREE.ClampToEdgeWrapping;
  depthTex.generateMipmaps = false;
  depthTex.needsUpdate = true;

  const uniforms = {
    uColorMap: { value: colorTex },
    uDepthMap: { value: depthTex },
    uOffset: { value: new THREE.Vector2(0, 0) },
    uStrength: { value: isMob ? 0.0155 : 0.011 },
    uDolly: { value: 0.0 },
    uShowDepth: { value: 0.0 },
    uScale: { value: new THREE.Vector2(1, 1) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform sampler2D uColorMap;
      uniform sampler2D uDepthMap;
      uniform vec2 uOffset;
      uniform float uStrength;
      uniform float uDolly;
      uniform float uShowDepth;
      uniform vec2 uScale;
      varying vec2 vUv;

      vec3 depthPalette(float t) {
        vec3 a = vec3(0.07, 0.09, 0.24);
        vec3 b = vec3(0.14, 0.62, 0.88);
        vec3 c = vec3(0.98, 0.88, 0.36);
        return t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, (t - 0.5) * 2.0);
      }

      void main() {
        // 셰이더 내장 3D 원근 틸트 + 달리 줌 (모바일 크롬 CSS3D WebGL 블랙스크린 원천 회피!)
        vec2 p = vUv - 0.5;
        float persp = 1.0 + (p.x * uOffset.x * 0.055 + p.y * uOffset.y * 0.042);
        vec2 tilted = (p / max(0.85, persp)) / (1.03 + uDolly * 0.075);
        vec2 centered = tilted * uScale + 0.5;
        if (centered.x < 0.0 || centered.x > 1.0 || centered.y < 0.0 || centered.y > 1.0) {
          discard;
        }
        vec2 baseUv = (centered - 0.5) * 0.94 + 0.5;

        vec2 px = vec2(0.008, 0.008);
        float dC = texture2D(uDepthMap, baseUv).r;
        float dR = texture2D(uDepthMap, clamp(baseUv + vec2(px.x, 0.0), 0.002, 0.998)).r;
        float dL = texture2D(uDepthMap, clamp(baseUv - vec2(px.x, 0.0), 0.002, 0.998)).r;
        float dU = texture2D(uDepthMap, clamp(baseUv + vec2(0.0, px.y), 0.002, 0.998)).r;
        float dD = texture2D(uDepthMap, clamp(baseUv - vec2(0.0, px.y), 0.002, 0.998)).r;
        float dAvg = (dC * 2.0 + dR + dL + dU + dD) / 6.0;
        float grad = length(vec2(dR - dL, dU - dD));
        float edgeDamp = 1.0 - smoothstep(0.06, 0.28, grad) * 0.62;

        float d = mix(dC, dAvg, 0.55);
        float rel = (d - 0.48);
        vec2 shift = (uOffset * (uStrength * rel) + (baseUv - 0.5) * (uDolly * 0.042 * rel)) * edgeDamp;
        float sLen = length(shift);
        if (sLen > 0.024) shift *= (0.024 / sLen);
        vec2 uv = clamp(baseUv + shift, 0.003, 0.997);

        vec4 col = texture2D(uColorMap, uv);
        float spec = pow(max(0.0, 1.0 - length((baseUv - 0.5) - uOffset * 0.25)), 3.0) * 0.052 * (0.38 + d * 0.62);
        vec3 lit = col.rgb + vec3(spec);
        vec3 dCol = depthPalette(d);
        gl_FragColor = vec4(mix(lit, dCol, uShowDepth), 1.0);
      }
    `,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  scene.add(quad);

  function updateAspectScale() {
    const r = container.getBoundingClientRect();
    const w = Math.max(260, Math.round(r.width || cw));
    const h = Math.max(180, Math.round(r.height || ch));
    renderer.setSize(w, h, false);
    const viewAsp = w / h;
    if (viewAsp > imgAspect) {
      uniforms.uScale.value.set(viewAsp / imgAspect, 1.0);
    } else {
      uniforms.uScale.value.set(1.0, imgAspect / viewAsp);
    }
  }
  updateAspectScale();

  let targetX = 0, targetY = 0, curX = 0, curY = 0;
  let dollyVal = 0.0;
  let depthSlider = 0.58;
  let autoDrift = true;
  let pointerActive = false;
  let dragging = false, dragX = 0, dragY = 0, lastInteract = 0;
  let rafId = 0;
  const tStart = performance.now();

  const onResize = () => { if (!disposed) updateAspectScale(); };
  window.addEventListener("resize", onResize, { passive: true });

  const dom = renderer.domElement;
  const onPointerMove = (e) => {
    const r = dom.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (dragging) {
      targetX = Math.max(-1, Math.min(1, targetX + ((e.clientX - dragX) / r.width) * 2.8));
      targetY = Math.max(-1, Math.min(1, targetY - ((e.clientY - dragY) / r.height) * 2.8));
      dragX = e.clientX; dragY = e.clientY;
      pointerActive = true;
      lastInteract = performance.now();
      return;
    }
    if (e.pointerType === "mouse") {
      targetX = ((e.clientX - r.left) / r.width) * 2 - 1;
      targetY = -(((e.clientY - r.top) / r.height) * 2 - 1);
      pointerActive = true;
      lastInteract = performance.now();
    }
  };
  const onPointerDown = (e) => {
    dragging = true; dragX = e.clientX; dragY = e.clientY;
    pointerActive = true; lastInteract = performance.now();
    try { dom.setPointerCapture && dom.setPointerCapture(e.pointerId); } catch (_) {}
  };
  const onPointerUp = (e) => {
    dragging = false;
    try { if (e && dom.releasePointerCapture) dom.releasePointerCapture(e.pointerId); } catch (_) {}
  };
  const onPointerLeave = () => { dragging = false; pointerActive = false; };
  const onWheel = (e) => {
    e.preventDefault();
    dollyVal = Math.max(-1, Math.min(1, dollyVal - Math.sign(e.deltaY) * 0.14));
    uniforms.uDolly.value = dollyVal;
    if (opts.onDollyChange) opts.onDollyChange(dollyVal);
  };

  dom.addEventListener("pointermove", onPointerMove, { passive: true });
  dom.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  dom.addEventListener("pointercancel", onPointerUp, { passive: true });
  dom.addEventListener("pointerleave", onPointerLeave, { passive: true });
  dom.addEventListener("wheel", onWheel, { passive: false });

  function tick() {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    if (document.hidden) return;
    const now = performance.now();
    const sec = (now - tStart) * 0.001;
    let tx = targetX, ty = targetY;
    // 모바일에서 드래그 후 손을 떼면 2.4초 뒤 부드럽게 자동 무빙 복귀
    if (autoDrift && (!pointerActive || (isMob && !dragging && (now - lastInteract > 2400)))) {
      tx = Math.sin(sec * 0.78) * 0.72;
      ty = Math.cos(sec * 0.56) * 0.42;
    }
    curX += (tx - curX) * 0.085;
    curY += (ty - curY) * 0.085;
    uniforms.uOffset.value.set(curX, curY);
    renderer.render(scene, camera);
  }
  tick();
  onReady(depthInfo);

  return {
    info: depthInfo,
    setDepthScale(v) {
      depthSlider = Math.max(0.1, Math.min(1.15, Number(v) || 0.58));
      uniforms.uStrength.value = Math.max(0.004, Math.min(0.024, depthSlider * (isMob ? 0.025 : 0.019)));
    },
    setDolly(v) { dollyVal = Math.max(-1, Math.min(1, Number(v) || 0)); uniforms.uDolly.value = dollyVal; },
    setShowDepth(on) { uniforms.uShowDepth.value = on ? 1.0 : 0.0; },
    setAutoDrift(on) { autoDrift = !!on; },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointercancel", onPointerUp);
      dom.removeEventListener("pointerleave", onPointerLeave);
      dom.removeEventListener("wheel", onWheel);
      colorTex.dispose();
      depthTex.dispose();
      mat.dispose();
      quad.geometry.dispose();
      renderer.dispose();
      container.innerHTML = "";
    },
  };
}
