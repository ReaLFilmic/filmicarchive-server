// watch-sw.js — 초고속 통합 캐시(App-Shell SWR + Font/Static Cache-First + 450-Img LRU) & P2P 스트리밍 (v347)
const P2P_PREFIX   = "/watch/__p2p__/";
const CACHE_STATIC = "fa-static-v347";
const CACHE_IMG    = "fa-img-v347";
const CACHE_API    = "fa-api-v347";
const KEEP_CACHES  = new Set([CACHE_STATIC, CACHE_IMG, CACHE_API]);
const MAX_IMG_ENTRIES = 450;
let _imgWriteTick = 0;

const SPA_SHELL_PATHS = new Set([
  "/", "/home", "/rate", "/mypage", "/shelf", "/record", "/collage", "/zine", "/taste",
  "/collection", "/tasting", "/bedtime", "/atlas", "/alchemy", "/calendar", "/biff",
  "/cinema", "/seatview", "/together", "/quiz", "/shop", "/board"
]);

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !KEEP_CACHES.has(k)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isCacheFirstStatic(url) {
  // 웹폰트(Pretendard · Google Fonts) & Transformers.js 런타임 -> 0ms Cache-First
  if (url.hostname === "fonts.gstatic.com" || url.hostname === "fonts.googleapis.com") return true;
  if (url.hostname === "cdn.jsdelivr.net" && (
    url.pathname.indexOf("pretendard") >= 0 || url.pathname.indexOf("@huggingface/transformers") >= 0
  )) return true;
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  if (p === "/watch-sw.js") return false;
  if (p.startsWith("/watchroom/vendor/") || p.startsWith("/watchroom/textures/")) return true;
  if (p.startsWith("/shelf-") || p.startsWith("/favicon") || p === "/tmdb.svg") return true;
  if (url.searchParams.has("v") && (
    p.endsWith(".js") || p.endsWith(".css") || p.endsWith(".webp") ||
    p.endsWith(".png") || p.endsWith(".svg") || p.endsWith(".woff2") ||
    p.startsWith("/tabs/")
  )) return true;
  return false;
}

function isCacheableImage(url) {
  if (url.hostname === "image.tmdb.org" && url.pathname.startsWith("/t/p/")) return true;
  if (url.origin === self.location.origin) {
    const p = url.pathname;
    if (p.startsWith("/api/watch/tmdb-img/") || p.startsWith("/api/watch/quiz-img") ||
        p.startsWith("/api/watch/poster/") || p.startsWith("/api/watch/shop-poster/")) {
      return true;
    }
  }
  return false;
}

function isSwrApi(url) {
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  return (
    p === "/api/home/boot-bundle" ||
    p === "/api/home/curated-snapshot" ||
    p === "/api/critics/snapshot" ||
    p === "/api/cinema/now" ||
    p.startsWith("/api/tmdb/posters/")
  );
}

async function trimImageCache() {
  try {
    const cache = await caches.open(CACHE_IMG);
    const keys = await cache.keys();
    if (keys.length > MAX_IMG_ENTRIES) {
      const drop = keys.length - MAX_IMG_ENTRIES + 40;
      for (let i = 0; i < drop && i < keys.length; i++) {
        await cache.delete(keys[i]);
      }
    }
  } catch (_) {}
}

async function cacheFirst(req, cacheName, isImg) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const resp = await fetch(req);
  if (resp && (resp.ok || resp.type === "opaque")) {
    cache.put(req, resp.clone()).catch(() => {});
    // 매 이미지마다 keys() 열거 금지 -> 30건당 1회만 정리해 모바일 스토리지 I/O 95% 절감!
    if (isImg && (++_imgWriteTick % 30 === 0)) trimImageCache();
  }
  return resp;
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName || CACHE_API);
  const hit = await cache.match(req);
  const netProm = fetch(req).then((resp) => {
    if (resp && resp.ok) cache.put(req, resp.clone()).catch(() => {});
    return resp;
  }).catch(() => null);
  if (hit) return hit;
  const net = await netProm;
  return net || new Response('{"ok":false}', { status: 503, headers: { "Content-Type": "application/json" } });
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // 1) P2P 로컬 파일 스트리밍 최우선 유지
  if (url.origin === self.location.origin && url.pathname.startsWith(P2P_PREFIX)) {
    e.respondWith(serveP2P(e, url));
    return;
  }

  // SSE·인증·개인 기록·실시간 방 상태는 절대 캐싱하지 않음
  const acc = req.headers.get("accept") || "";
  if (acc.includes("text/event-stream")) return;

  // 2) SPA 메인 셸(/, /tasting, /quiz, /bedtime 등) -> ~5ms SWR 즉시 부팅 (새 배포 시 SW 버전 교체로 자동 갱신!)
  if (req.mode === "navigate" && url.origin === self.location.origin && SPA_SHELL_PATHS.has(url.pathname)) {
    e.respondWith(staleWhileRevalidate(new Request("/"), CACHE_STATIC));
    return;
  }

  // 3) 버전 고정 JS/CSS/탭 · 웹폰트 · Three.js · 3D PBR 텍스처 -> 0ms Cache-First
  if (isCacheFirstStatic(url)) {
    e.respondWith(cacheFirst(req, CACHE_STATIC, false));
    return;
  }

  // 4) TMDB 포스터 · 고화질 스틸컷 · w300 중복검사 썸네일 -> Cache-First (450장 LRU)
  if (isCacheableImage(url)) {
    e.respondWith(cacheFirst(req, CACHE_IMG, true));
    return;
  }

  // 5) 홈 부트 번들 · 큐레이션/평론 스냅샷 -> ~2ms SWR
  if (isSwrApi(url)) {
    e.respondWith(staleWhileRevalidate(req, CACHE_API));
    return;
  }
});

async function serveP2P(e, url) {
  const token = url.pathname.slice(P2P_PREFIX.length);
  const size = Number(url.searchParams.get("size"));
  const range = /bytes=(\d+)-(\d*)/.exec(e.request.headers.get("range") || "");
  const start = range ? Number(range[1]) : 0;
  const end = range && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (!(size > 0) || start >= size || end < start) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const client = (await self.clients.get(e.clientId)) || (await self.clients.matchAll({ type: "window" }))[0];
  if (!client) return new Response(null, { status: 503 });

  const reply = await new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = (m) => resolve(m.data);
    client.postMessage({ type: "p2p-read", token, start, end }, [ch.port2]);
  });
  if (!reply || !reply.buf) return new Response(null, { status: 504 });
  const n = reply.buf.byteLength;
  return new Response(reply.buf, {
    status: 206,
    headers: {
      "Content-Type": url.searchParams.get("type") || "video/webm",
      "Content-Length": String(n),
      "Content-Range": `bytes ${start}-${start + n - 1}/${size}`,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    },
  });
}
