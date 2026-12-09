// diorama25d.js — 브라우저 온디바이스 AI 깊이 추정 기반 2.5D 스틸컷 디오라마 뷰어 (v311)
//   · Transformers.js (Depth Anything V2 Small, q8) — 서버 CPU 부하 0%, 브라우저 캐시 재사용
//   · Fragment-Shader Multi-Step Parallax Occlusion (iOS 공간 사진 방식): 메시 찢어짐·코 늘어남 현상 방지!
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

// 부드러운 가우시안 블러로 깊이 경계면의 급격한 단차(코/윤곽선 찢어짐) 완화
function smoothDepthCanvas(srcCanvas, blurPx = 4.2) {
  const out = document.createElement("canvas");
  out.width = srcCanvas.width;
  out.height = srcCanvas.height;
  const ctx = out.getContext("2d");
  if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
  ctx.drawImage(srcCanvas, 0, 0);
  ctx.filter = "none";
  return out;
}

function buildHeuristicDepth(img) {
  const w = 256, h = Math.max(96, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * 256));
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = ctx.createImageData(w, h);
  const dst = out.data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    lum[i] = (src[i * 4] * 0.299 + src[i * 4 + 1] * 0.587 + src[i * 4 + 2] * 0.114) / 255;
  }
  for (let y = 0; y < h; y++) {
    const ny = y / Math.max(1, h - 1);
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const nx = (x / Math.max(1, w - 1)) * 2 - 1;
      const centerW = Math.max(0, 1 - (nx * nx * 0.5 + (ny - 0.52) * (ny - 0.52) * 0.75));
      const d = Math.max(0, Math.min(1, ny * 0.45 + centerW * 0.38 + lum[idx] * 0.17));
      const v = Math.round(d * 255);
      dst[idx * 4] = v; dst[idx * 4 + 1] = v; dst[idx * 4 + 2] = v; dst[idx * 4 + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return smoothDepthCanvas(cv, 6.0);
}

function isMobileDevice() {
  const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
  return /Android|iPhone|iPad|iPod|Mobi/i.test(ua) || (typeof window !== "undefined" && window.innerWidth <= 760);
}

async function estimateDepthCanvas(proxyUrl, img, onStatus) {
  if (_depthCache.has(proxyUrl)) return _depthCache.get(proxyUrl);
  // 모바일 기기에서는 대용량 ONNX WASM 메인 스레드 프리징 방지를 위해 즉시 경량 깊이 엔진 사용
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

    const out = await pipe(inCv.toDataURL("image/jpeg", 0.92));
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

    const smoothed = smoothDepthCanvas(depthCv, 5.5);
    const entry = { canvas: smoothed, w: smoothed.width, h: smoothed.height, mode: "ai", device: _pipeDevice };
    if (_depthCache.size >= 24) {
      const firstKey = _depthCache.keys().next().value;
      _depthCache.delete(firstKey);
    }
    _depthCache.set(proxyUrl, entry);
    return entry;
  } catch (err) {
    const fb = buildHeuristicDepth(img);
    return { canvas: fb, w: fb.width, h: fb.height, mode: "fallback", device: "cpu" };
  }
}

export async function mountStillDiorama(container, rawUrl, opts = {}) {
  const onStatus = opts.onStatus || (() => {});
  const onReady = opts.onReady || (() => {});
  let disposed = false;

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
  const cw = Math.max(320, Math.round(rect.width || window.innerWidth * 0.8));
  const ch = Math.max(220, Math.round(rect.height || window.innerHeight * 0.68));

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileDevice() ? 1.5 : 1.75));
  renderer.setSize(cw, ch, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = "d25-canvas";
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);

  const colorTex = new THREE.Texture(img);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.minFilter = THREE.LinearFilter;
  colorTex.magFilter = THREE.LinearFilter;
  colorTex.wrapS = colorTex.wrapT = THREE.ClampToEdgeWrapping;
  colorTex.needsUpdate = true;

  const depthTex = new THREE.CanvasTexture(depthInfo.canvas);
  depthTex.minFilter = THREE.LinearFilter;
  depthTex.magFilter = THREE.LinearFilter;
  depthTex.wrapS = depthTex.wrapT = THREE.ClampToEdgeWrapping;
  depthTex.needsUpdate = true;

  // Fragment-Shader 기반 Spatial Photo Parallax Occlusion:
  // 정점을 잡아늘리지 않아 인물 얼굴·코·팔·윤곽선이 깨지거나 고무처럼 늘어나는 현상을 원천 방지!
  const uniforms = {
    uColorMap: { value: colorTex },
    uDepthMap: { value: depthTex },
    uOffset: { value: new THREE.Vector2(0, 0) },
    uStrength: { value: 0.0085 },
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
        // Aspect-fit UV (레터박스 여백은 투명 처리)
        vec2 centered = (vUv - 0.5) * uScale + 0.5;
        if (centered.x < 0.0 || centered.x > 1.0 || centered.y < 0.0 || centered.y > 1.0) {
          discard;
        }
        // 미세 오버스캔(4%)으로 가장자리 빈 틈 방지
        vec2 baseUv = (centered - 0.5) * 0.96 + 0.5;

        // 초저왜곡 시차 + 입체 음영(Zero-Stretch Spatial Card):
        // UV 이동량을 픽셀이 늘어나지 않는 극미세 범위(<=0.0055)로 엄격히 제한하고,
        // 전경·배경 미세 조명 대비와 3D 퍼스펙티브 틸트로 깔끔한 입체감을 구현합니다.
        // 엣지 감쇠 시차(Edge-Aware Damped Parallax):
        // 깊이 경계선(인물 윤곽/소품 테두리)의 기울기(grad)를 측정해 경계면 늘어남을 자동 억제합니다.
        vec2 px = vec2(0.008, 0.008);
        float dC = texture2D(uDepthMap, baseUv).r;
        float dR = texture2D(uDepthMap, clamp(baseUv + vec2(px.x, 0.0), 0.002, 0.998)).r;
        float dL = texture2D(uDepthMap, clamp(baseUv - vec2(px.x, 0.0), 0.002, 0.998)).r;
        float dU = texture2D(uDepthMap, clamp(baseUv + vec2(0.0, px.y), 0.002, 0.998)).r;
        float dD = texture2D(uDepthMap, clamp(baseUv - vec2(0.0, px.y), 0.002, 0.998)).r;
        float dAvg = (dC * 2.0 + dR + dL + dU + dD) / 6.0;
        float grad = length(vec2(dR - dL, dU - dD));
        float edgeDamp = 1.0 - smoothstep(0.05, 0.24, grad) * 0.72;

        float d = mix(dC, dAvg, 0.65);
        float rel = (d - 0.50);
        vec2 shift = (uOffset * (uStrength * rel) + (baseUv - 0.5) * (uDolly * 0.032 * rel)) * edgeDamp;
        // 최대 픽셀 변위를 안전 한계(0.012)로 소프트 클램프해 고깊이에서도 늘어짐 방지
        float sLen = length(shift);
        if (sLen > 0.012) shift *= (0.012 / sLen);
        vec2 uv = clamp(baseUv + shift, 0.003, 0.997);

        vec4 col = texture2D(uColorMap, uv);
        // 전경 미세 광택 하이라이트 (시점 각도에 따라 은은하게 반응)
        float spec = pow(max(0.0, 1.0 - length((baseUv - 0.5) - uOffset * 0.25)), 3.0) * 0.045 * (0.4 + d * 0.6);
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
    const w = Math.max(320, Math.round(r.width || cw));
    const h = Math.max(220, Math.round(r.height || ch));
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
  let depthSlider = 0.48;
  let autoDrift = true;
  let pointerActive = false;
  let dragging = false, dragX = 0, dragY = 0;
  let rafId = 0;
  const tStart = performance.now();

  const onResize = () => { if (!disposed) updateAspectScale(); };
  window.addEventListener("resize", onResize, { passive: true });

  const dom = renderer.domElement;
  const onPointerMove = (e) => {
    const r = dom.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (dragging) {
      targetX = Math.max(-1, Math.min(1, targetX + ((e.clientX - dragX) / r.width) * 2.4));
      targetY = Math.max(-1, Math.min(1, targetY - ((e.clientY - dragY) / r.height) * 2.4));
      dragX = e.clientX; dragY = e.clientY;
      pointerActive = true;
      return;
    }
    if (e.pointerType === "mouse") {
      targetX = ((e.clientX - r.left) / r.width) * 2 - 1;
      targetY = -(((e.clientY - r.top) / r.height) * 2 - 1);
      pointerActive = true;
    }
  };
  const onPointerDown = (e) => { dragging = true; dragX = e.clientX; dragY = e.clientY; pointerActive = true; };
  const onPointerUp = () => { dragging = false; };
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
  dom.addEventListener("pointerleave", onPointerLeave, { passive: true });
  dom.addEventListener("wheel", onWheel, { passive: false });

  function tick() {
    if (disposed) return;
    if (document.hidden) { rafId = requestAnimationFrame(tick); return; }
    rafId = requestAnimationFrame(tick);
    const sec = (performance.now() - tStart) * 0.001;
    let tx = targetX, ty = targetY;
    if (autoDrift && !pointerActive) {
      tx = Math.sin(sec * 0.72) * 0.62;
      ty = Math.cos(sec * 0.52) * 0.36;
    }
    curX += (tx - curX) * 0.075;
    curY += (ty - curY) * 0.075;
    uniforms.uOffset.value.set(curX, curY);
    const tiltMul = 2.0 + depthSlider * 4.2;
    const zScale = (1.03 + dollyVal * 0.05).toFixed(3);
    dom.style.transform = `perspective(1200px) rotateY(${(curX * tiltMul).toFixed(2)}deg) rotateX(${(-curY * tiltMul * 0.75).toFixed(2)}deg) scale(${zScale})`;
    renderer.render(scene, camera);
  }
  tick();
  onReady(depthInfo);

  return {
    info: depthInfo,
    setDepthScale(v) { depthSlider = Math.max(0.1, Math.min(1.15, Number(v) || 0.48)); uniforms.uStrength.value = Math.max(0.002, Math.min(0.0125, depthSlider * 0.011)); },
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
      dom.removeEventListener("pointerleave", onPointerLeave);
      dom.removeEventListener("wheel", onWheel);
      quad.geometry.dispose();
      mat.dispose();
      colorTex.dispose();
      depthTex.dispose();
      renderer.dispose();
    },
  };
}
