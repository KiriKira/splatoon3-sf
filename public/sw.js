/* SPLAT ROOM service worker: instant repeat visits and image cache for flaky networks. */
const VERSION = "v1";
const SHELL = `shell-${VERSION}`;
const STATIC = `static-${VERSION}`;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.add("/")).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== SHELL && k !== STATIC) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

async function cacheFirst(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

/** Network first for the page (fresh deploys), cached shell after 3.5s or offline. */
async function page(req) {
  const cache = await caches.open(SHELL);
  const net = fetch(req).then((res) => {
    if (res.ok) cache.put("/", res.clone());
    return res;
  });
  const timeout = new Promise((r) => setTimeout(r, 3500));
  try {
    const res = await Promise.race([net, timeout.then(() => cache.match("/"))]);
    if (res) return res;
    return await net;
  } catch {
    return (await cache.match("/")) || Response.error();
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") return e.respondWith(page(req));
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/img/")) return e.respondWith(cacheFirst(req));
});

/** Warm the image cache in the background, a few at a time. */
self.addEventListener("message", (e) => {
  if (e.data?.type !== "warm" || !Array.isArray(e.data.urls)) return;
  e.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC);
      const todo = [];
      for (const u of e.data.urls) if (!(await cache.match(u))) todo.push(u);
      const worker = async () => {
        while (todo.length) {
          const u = todo.shift();
          try {
            const res = await fetch(u);
            if (res.ok) await cache.put(u, res);
          } catch {}
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    })(),
  );
});
