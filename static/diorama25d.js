// diorama25d.js — 브라우저 온디바이스 AI 깊이 추정 기반 2.5D 스틸컷 디오라마 뷰어 (v307)
//   · Transformers.js (Depth Anything V2 Small, q8) — 서버 CPU 부하 0%, 브라우저 캐시 재사용
//   · Three.js 192x108 변위 메시 + 마우스/터치 패럴랙스 + 히치콕 달리 줌(Dolly Zoom) + 깊이 맵 시각화
import * as THREE from "/watchroom/vendor/three/build/three.module.js";

const TF_CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0";
const MODEL_ID = "onnx-community/depth-anything-v2-small";

let _pipePromise = null;
let _pipeDevice = "wasm";
const _depthCache = new Map(); // proxyUrl -> { canvas, w, h, mode }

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
          device: "webgpu",
          dtype: "q8",
          progress_callback,
        });
        _pipeDevice = "webgpu";
        return pipe;
      } catch (_) {
        // WebGPU 미지원/실패 시 WASM 자동 폴백
      }
    }
    try {
      const pipe = await tf.pipeline("depth-estimation", MODEL_ID, {
        device: "wasm",
        dtype: "q8",
        progress_callback,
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

// 부드러운 가우시안 블러로 깊이 맵의 계단 노이즈/찢어짐 방지
function smoothDepthCanvas(srcCanvas, blurPx = 2.2) {
  const out = document.createElement("canvas");
  out.width = srcCanvas.width;
  out.height = srcCanvas.height;
  const ctx = out.getContext("2d");
  if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
  ctx.drawImage(srcCanvas, 0, 0);
  ctx.filter = "none";
  return out;
}

// AI 모델 다운로드 실패·오프라인 시 경량 폴백 깊이 맵 생성 (원근 + 초점 선명도 + 명도)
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
      const gx = x > 0 && x < w - 1 ? Math.abs(lum[idx + 1] - lum[idx - 1]) : 0;
      const gy = y > 0 && y < h - 1 ? Math.abs(lum[idx + w] - lum[idx - w]) : 0;
      const sharp = Math.min(1, (gx + gy) * 2.4);
      const centerW = Math.max(0, 1 - (nx * nx * 0.55 + (ny - 0.55) * (ny - 0.55) * 0.8));
      const d = Math.max(0, Math.min(1, ny * 0.48 + centerW * 0.28 + sharp * 0.16 + lum[idx] * 0.08));
      const v = Math.round(d * 255);
      dst[idx * 4] = v; dst[idx * 4 + 1] = v; dst[idx * 4 + 2] = v; dst[idx * 4 + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return smoothDepthCanvas(cv, 4.0);
}

async function estimateDepthCanvas(proxyUrl, img, onStatus) {
  if (_depthCache.has(proxyUrl)) return _depthCache.get(proxyUrl);

  try {
    if (onStatus) onStatus("AI 깊이 모델 준비 중… (최초 1회 브라우저 캐시)");
    const pipe = await getDepthPipeline((p) => {
      if (!onStatus) return;
      if (p.stage === "download") onStatus(`AI 깊이 모델 다운로드 중… ${p.pct}%`);
      else if (p.stage === "init") onStatus("AI 깊이 모델 초기화 중…");
    });
    if (onStatus) onStatus(`브라우저 AI(${_pipeDevice.toUpperCase()}) 깊이 맵 추론 중…`);

    // 추론 속도를 위해 최대 변 518px 캔버스로 입력 생성
    const maxDim = 518;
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
        idata.data[i * 4] = v;
        idata.data[i * 4 + 1] = v;
        idata.data[i * 4 + 2] = v;
        idata.data[i * 4 + 3] = 255;
      }
      dctx.putImageData(idata, 0, 0);
    } else {
      throw new Error("지원하지 않는 깊이 텐서 형식");
    }

    const smoothed = smoothDepthCanvas(depthCv, 2.0);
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

  const aspect = Math.max(0.5, Math.min(3.2, (img.naturalWidth || 16) / Math.max(1, img.naturalHeight || 9)));

  const rect = container.getBoundingClientRect();
  const cw = Math.max(320, Math.round(rect.width || window.innerWidth * 0.8));
  const ch = Math.max(220, Math.round(rect.height || window.innerHeight * 0.68));

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(cw, ch, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = "d25-canvas";
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const baseFov = 42;
  const camera = new THREE.PerspectiveCamera(baseFov, cw / ch, 0.05, 50);

  const colorTex = new THREE.Texture(img);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.minFilter = THREE.LinearFilter;
  colorTex.magFilter = THREE.LinearFilter;
  colorTex.needsUpdate = true;

  const depthTex = new THREE.CanvasTexture(depthInfo.canvas);
  depthTex.minFilter = THREE.LinearFilter;
  depthTex.magFilter = THREE.LinearFilter;
  depthTex.needsUpdate = true;

  const planeH = 2.0;
  const planeW = planeH * aspect;
  const geo = new THREE.PlaneGeometry(planeW, planeH, 192, 108);

  const uniforms = {
    uColorMap: { value: colorTex },
    uDepthMap: { value: depthTex },
    uDepthScale: { value: 0.48 },
    uShowDepth: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform sampler2D uDepthMap;
      uniform float uDepthScale;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vUv = uv;
        float d = texture2D(uDepthMap, uv).r;
        // 테두리 2.5% 구간을 부드럽게 고정해 3D 프레임 외곽 찢어짐 방지
        vec2 edge = smoothstep(vec2(0.0), vec2(0.03), uv) * smoothstep(vec2(0.0), vec2(0.03), 1.0 - uv);
        float edgeMask = edge.x * edge.y;
        float disp = (d - 0.5) * uDepthScale * (0.25 + 0.75 * edgeMask);
        vDepth = d;
        vec3 pos = position + vec3(0.0, 0.0, disp);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uColorMap;
      uniform float uShowDepth;
      varying vec2 vUv;
      varying float vDepth;
      vec3 depthPalette(float t) {
        vec3 a = vec3(0.07, 0.09, 0.24);
        vec3 b = vec3(0.14, 0.62, 0.88);
        vec3 c = vec3(0.98, 0.88, 0.36);
        return t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, (t - 0.5) * 2.0);
      }
      void main() {
        vec4 col = texture2D(uColorMap, vUv);
        vec3 dCol = depthPalette(vDepth);
        gl_FragColor = vec4(mix(col.rgb, dCol, uShowDepth), 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);

  // 상태: 패럴랙스 + 히치콕 달리 줌(Dolly Zoom) + 자동 부유
  let targetX = 0, targetY = 0, curX = 0, curY = 0;
  let dollyVal = 0.0; // -1.0 (광각 근접) ~ +1.0 (망원 원경)
  let autoDrift = true;
  let pointerActive = false;
  let dragging = false, dragX = 0, dragY = 0;
  let rafId = 0;
  const tStart = performance.now();

  function fitCamera(dolly) {
    const fovDeg = Math.max(24, Math.min(72, baseFov - dolly * 18));
    const r = container.getBoundingClientRect();
    const w = Math.max(320, Math.round(r.width || cw));
    const h = Math.max(220, Math.round(r.height || ch));
    const camAsp = w / h;
    camera.fov = fovDeg;
    camera.aspect = camAsp;
    camera.updateProjectionMatrix();
    const halfFovRad = (fovDeg * Math.PI) / 360;
    const distH = (planeH * 0.52) / Math.tan(halfFovRad);
    const distW = (planeW * 0.52) / (Math.tan(halfFovRad) * camAsp);
    return Math.max(distH, distW);
  }

  let baseDist = fitCamera(0);

  const onResize = () => {
    if (disposed) return;
    const r = container.getBoundingClientRect();
    const w = Math.max(320, Math.round(r.width || cw));
    const h = Math.max(220, Math.round(r.height || ch));
    renderer.setSize(w, h, false);
    baseDist = fitCamera(dollyVal);
  };
  window.addEventListener("resize", onResize, { passive: true });

  const dom = renderer.domElement;
  const onPointerMove = (e) => {
    const r = dom.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (dragging) {
      targetX = Math.max(-1, Math.min(1, targetX + ((e.clientX - dragX) / r.width) * 2.2));
      targetY = Math.max(-1, Math.min(1, targetY - ((e.clientY - dragY) / r.height) * 2.2));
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
  const onPointerDown = (e) => {
    dragging = true; dragX = e.clientX; dragY = e.clientY; pointerActive = true;
  };
  const onPointerUp = () => { dragging = false; };
  const onPointerLeave = () => { dragging = false; pointerActive = false; };
  const onWheel = (e) => {
    e.preventDefault();
    dollyVal = Math.max(-1, Math.min(1, dollyVal - Math.sign(e.deltaY) * 0.12));
    baseDist = fitCamera(dollyVal);
    if (opts.onDollyChange) opts.onDollyChange(dollyVal);
  };

  dom.addEventListener("pointermove", onPointerMove, { passive: true });
  dom.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  dom.addEventListener("pointerleave", onPointerLeave, { passive: true });
  dom.addEventListener("wheel", onWheel, { passive: false });

  function tick() {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    const sec = (performance.now() - tStart) * 0.001;
    let tx = targetX, ty = targetY;
    if (autoDrift && !pointerActive) {
      tx = Math.sin(sec * 0.65) * 0.52;
      ty = Math.cos(sec * 0.48) * 0.28;
    }
    curX += (tx - curX) * 0.085;
    curY += (ty - curY) * 0.085;

    const maxPanX = planeW * 0.14;
    const maxPanY = planeH * 0.12;
    camera.position.set(curX * maxPanX, curY * maxPanY, baseDist);
    camera.lookAt(0, 0, 0.06);
    renderer.render(scene, camera);
  }
  tick();

  onReady(depthInfo);

  return {
    info: depthInfo,
    setDepthScale(v) { uniforms.uDepthScale.value = Math.max(0.05, Math.min(1.25, Number(v) || 0.48)); },
    setDolly(v) { dollyVal = Math.max(-1, Math.min(1, Number(v) || 0)); baseDist = fitCamera(dollyVal); },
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
      geo.dispose();
      mat.dispose();
      colorTex.dispose();
      depthTex.dispose();
      renderer.dispose();
    },
  };
}
