/**
 * HealthyKhai lightweight Service Worker (`hk-v1`).
 * Precaches the branded offline fallback and brand icons while keeping API, admin,
 * seller, and wallet responses strictly network-only (zero stale private data).
 */
const CACHE_NAME = "hk-v1";
const PRECACHE_URLS = [
  "/offline",
  "/icons/icon-192.png",
  "/brand/healthykhai-symbol.png",
];

const NEVER_CACHE_PREFIXES = ["/api/", "/admin", "/seller", "/wallet"];
const STATIC_ASSET_PREFIXES = [
  "/_next/static/",
  "/icons/",
  "/images/",
  "/brand/",
];

function isNeverCachePath(pathname) {
  return NEVER_CACHE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );
}

function isStaticAssetPath(pathname) {
  return STATIC_ASSET_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((staleKey) => caches.delete(staleKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  if (isNeverCachePath(url.pathname)) {
    return;
  }

  // Document navigations: network-first with graceful branded /offline fallback.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const offlinePage = await cache.match("/offline");
        return (
          offlinePage ||
          new Response("You are offline. Reconnect to load HealthyKhai.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          })
        );
      })
    );
    return;
  }

  // Static bundles & public assets: stale-while-revalidate.
  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === "basic") {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
  }
});
