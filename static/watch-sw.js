// watch-sw.js — 파일 영상 스트리밍용 서비스 워커
//   <video> 가 /watch/__p2p__/... 주소의 일부(Range)를 달라고 하면, 방 화면(stream.js)에 물어서
//   파일을 연 사람에게 그 조각만 받아 206 응답으로 돌려줍니다. 다른 요청은 건드리지 않습니다.
//   루트(/)에 있어야 /watch/ 화면을 맡을 수 있어서 static 바로 아래에 둡니다.
const PREFIX = "/watch/__p2p__/";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(PREFIX)) return;
  e.respondWith(serve(e, url));
});

async function serve(e, url) {
  const token = url.pathname.slice(PREFIX.length);
  const size = Number(url.searchParams.get("size"));
  const range = /bytes=(\d+)-(\d*)/.exec(e.request.headers.get("range") || "");
  const start = range ? Number(range[1]) : 0;
  const end = range && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (!(size > 0) || start >= size || end < start) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const client = (await self.clients.get(e.clientId)) || (await self.clients.matchAll({ type: "window" }))[0];
  if (!client) return new Response(null, { status: 503 });

  // 한 번에 최대 한 블록(1MB)까지만 답합니다. 나머지는 브라우저가 이어서 다시 요청합니다.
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
