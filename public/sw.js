// Drawlith service worker: makes the app shell available offline.
// Board data itself lives in IndexedDB; Supabase requests (other origin) are never intercepted.
const VERSION = "drawlith-v1";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const SHELL = ["/", "/board", "/trash", "/login", "/join"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(warm(SHELL));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (!key.startsWith(VERSION)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "warm" && Array.isArray(event.data.urls)) {
    event.waitUntil(warm(event.data.urls.filter((u) => typeof u === "string" && u.startsWith("/"))));
  }
});

/** Cache pages and every static asset their HTML references. */
async function warm(urls) {
  const pages = await caches.open(PAGES);
  const statics = await caches.open(STATIC);
  for (const url of urls) {
    try {
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) continue;
      await pages.put(url, res.clone());
      const html = await res.text();
      const assets = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]);
      await Promise.all(
        assets.map(async (a) => {
          if (await statics.match(a)) return;
          const r = await fetch(a);
          if (r.ok) await statics.put(a, r);
        }),
      );
    } catch {
      // Offline during warm-up; try again next time.
    }
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) (await caches.open(STATIC)).put(request, res.clone());
  return res;
}

/** Pages: network first (fresh deploys), cached shell when offline. Query strings share one entry. */
async function page(request, url) {
  try {
    const res = await fetch(request);
    if (res.ok) (await caches.open(PAGES)).put(url.pathname, res.clone());
    return res;
  } catch {
    return (await caches.match(url.pathname)) || (await caches.match("/")) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/fonts/")) {
    event.respondWith(cacheFirst(request));
  } else if (request.mode === "navigate") {
    event.respondWith(page(request, url));
  } else {
    event.respondWith(
      fetch(request)
        .then(async (res) => {
          if (res.ok && /\.(png|svg|ico|webmanifest)$/.test(url.pathname)) (await caches.open(STATIC)).put(request, res.clone());
          return res;
        })
        .catch(async () => (await caches.match(request)) || Response.error()),
    );
  }
});
