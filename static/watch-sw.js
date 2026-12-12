// watch-sw.js — 경량 고속 캐시(Network-First HTML + 검증된 API SWR + Font/Static Cache-First) & P2P (v350)
const P2P_PREFIX   = "/watch/__p2p__/";
const CACHE_STATIC = "fa-static-v431";
const CACHE_IMG    = "fa-img-v1";
const CACHE_API    = "fa-api-v420";
const KEEP_CACHES  = new Set([CACHE_STATIC, CACHE_IMG, CACHE_API]);
const MAX_IMG_ENTRIES = 360;
let _imgWriteTick = 0;

const SPA_SHELL_PATHS = new Set([
  "/", "/home", "/rate", "/mypage", "/shelf", "/record", "/collage", "/taste",
  "/collection", "/tasting", "/bedtime", "/atlas", "/alchemy", "/calendar", "/biff",
  "/cinema", "/seatview", "/together", "/quiz", "/shop", "/board", "/show", "/lab", "/all", "/coverage", "/ranker", "/yearindex", "/marquee", "/lens"
]);

const CORE_PRECACHE = [
  "/",
  "/app.css?v=420",
  "/chunks/films_catalog.js?v=420",
  "/chunks/home_decks.js?v=420",
  "/app.js?v=431"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_STATIC)
      .then((c) => Promise.all(CORE_PRECACHE.map((u) => c.add(u === "/" ? new Request("/", { cache: "reload" }) : u).catch(() => {}))))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !KEEP_CACHES.has(k)).map((k) => caches.delete(k)));
    // v373: Navigation Preload는 OAuth /callback 1회용 code를 이중 소비(invalid_grant)하므로 명시적 비활성화!
    if (self.registration && self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.disable(); } catch (_) {}
    }
    await self.clients.claim();
  })());
});

function isCacheFirstStatic(url) {
  if (url.hostname === "fonts.gstatic.com" || url.hostname === "fonts.googleapis.com") return true;
  if (url.hostname === "cdn.jsdelivr.net" && (
    url.pathname.indexOf("pretendard") >= 0 || url.pathname.indexOf("@huggingface/transformers") >= 0 || url.pathname.indexOf("maplibre-gl") >= 0
  )) return true;
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  if (p === "/watch-sw.js") return false;
  if (p.startsWith("/watchroom/vendor/") || p.startsWith("/watchroom/textures/") || p.startsWith("/watchroom/models/")) return true;
  if (p.startsWith("/shelf-") || p.startsWith("/shelf-assets/") || p.startsWith("/favicon") || p === "/tmdb.svg") return true;
  if (url.searchParams.has("v") && (
    p.endsWith(".js") || p.endsWith(".css") || p.endsWith(".webp") ||
    p.endsWith(".png") || p.endsWith(".svg") || p.endsWith(".woff2") || p.endsWith(".glb") ||
    p.startsWith("/tabs/")
  )) return true;
  return false;
}

function isCacheableImage(url) {
  if (url.hostname === "image.tmdb.org" && url.pathname.startsWith("/t/p/")) return true;
  if (url.hostname === "server.arcgisonline.com") return true;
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
    p.startsWith("/api/tmdb/posters/") ||
    p.startsWith("/api/tmdb/discover/") ||
    p.startsWith("/api/tmdb/trending/") ||
    p.startsWith("/api/tmdb/movie/") ||
    p === "/api/collection-posters" ||
    p === "/api/atlas/region-films" ||
    p.startsWith("/api/year-index/") ||
    p === "/api/marquee" ||
    p === "/api/coverage/gap-picks" ||
    p === "/api/taste/festival-db"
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
    if (isImg && (++_imgWriteTick % 30 === 0)) trimImageCache();
  }
  return resp;
}

async function isHealthyApiResponse(urlPath, resp) {
  if (!resp || !resp.ok) return false;
  const cc = (resp.headers.get("Cache-Control") || "").toLowerCase();
  if (cc.includes("no-store")) return false;
  if (urlPath === "/api/home/boot-bundle") {
    try {
      const j = await resp.clone().json();
      return !!(j && j.ok && j.base && j.base.ok && ((j.base.most && j.base.most.length) || (j.base.trending && j.base.trending.length)));
    } catch (_) { return false; }
  }
  if (urlPath === "/api/home/curated-snapshot") {
    try {
      const j = await resp.clone().json();
      return !!(j && j.m && Object.keys(j.m).length > 10);
    } catch (_) { return false; }
  }
  if (urlPath === "/api/atlas/region-films") {
    try {
      const j = await resp.clone().json();
      return !!(j && j.ok && Array.isArray(j.spots) && j.spots.length > 0);
    } catch (_) { return false; }
  }
  return true;
}

async function staleWhileRevalidateApi(e, req, urlPath) {
  const cache = await caches.open(CACHE_API);
  const hit = await cache.match(req);
  const netProm = fetch(req).then(async (resp) => {
    if (await isHealthyApiResponse(urlPath, resp)) {
      cache.put(req, resp.clone()).catch(() => {});
    }
    return resp;
  }).catch(() => null);
  if (hit) {
    if (e && typeof e.waitUntil === "function") e.waitUntil(netProm);
    return hit;
  }
  const net = await netProm;
  return net || new Response('{"ok":false}', { status: 503, headers: { "Content-Type": "application/json" } });
}

async function networkFirstNav(e, req) {
  const cache = await caches.open(CACHE_STATIC);
  const shellKey = new Request("/");
  const cached = await cache.match(shellKey);
  const netProm = fetch(req).then((resp) => {
    if (resp && resp.ok) {
      cache.put(shellKey, resp.clone()).catch(() => {});
      return resp;
    }
    return null;
  }).catch(() => null);

  // v408: 캐시된 앱 쉘이 있으면 0ms 즉시 반환(해외 서버 왕복 대기 제거!) + 백그라운드에서 조용히 최신화
  if (cached) {
    e.waitUntil(netProm);
    return cached;
  }
  const fresh = await netProm;
  return fresh || fetch(req);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin && url.pathname.startsWith(P2P_PREFIX)) {
    e.respondWith(serveP2P(e, url));
    return;
  }

  const acc = req.headers.get("accept") || "";
  if (acc.includes("text/event-stream")) return;

  // OAuth 인증 경로는 캐시 금지 + 구버전 SW 전환 과도기 preloadResponse가 있으면 새 요청 대신 그대로 소비
  if (url.origin === self.location.origin && (url.pathname === "/callback" || url.pathname === "/login" || url.pathname === "/logout")) {
    if (e.preloadResponse) {
      e.respondWith(Promise.resolve(e.preloadResponse).then((r) => r || fetch(req)).catch(() => fetch(req)));
    }
    return;
  }

  if (req.mode === "navigate" && url.origin === self.location.origin && SPA_SHELL_PATHS.has(url.pathname)) {
    e.respondWith(networkFirstNav(e, req));
    return;
  }

  if (isCacheFirstStatic(url)) {
    e.respondWith(cacheFirst(req, CACHE_STATIC, false));
    return;
  }

  if (isCacheableImage(url)) {
    e.respondWith(cacheFirst(req, CACHE_IMG, true));
    return;
  }

  if (isSwrApi(url)) {
    e.respondWith(staleWhileRevalidateApi(e, req, url.pathname));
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
