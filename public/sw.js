const CACHE_VERSION = "crisis-sync-shell-v1";
const PRECACHE_URLS = ["/", "/demo", "/favicon.ico"];

async function precacheAppShell() {
  const cache = await caches.open(CACHE_VERSION);
  await Promise.allSettled(
    PRECACHE_URLS.map((url) =>
      cache.add(url).catch(() => {
        // Ignore individual precache failures in dev/offline installs.
      }),
    ),
  );
  await self.skipWaiting();
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheAppShell());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("crisis-sync-shell-") && key !== CACHE_VERSION)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(pathname) {
  if (pathname.startsWith("/assets/")) return true;
  if (pathname.startsWith("/src/") || pathname.startsWith("/@") || pathname.includes("node_modules")) {
    return false;
  }
  return /\.(?:js|css|woff2?|ttf|ico|png|svg|jpg|jpeg|webp)$/i.test(pathname);
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    void cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const response = await fetch(request);
    if (response.ok) {
      void cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (fallbackUrl) {
      const shellFallback = await cache.match(fallbackUrl);
      if (shellFallback) return shellFallback;
    }
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/@vite") || url.pathname.startsWith("/@react-refresh")) return;

  if (request.mode === "navigate" || request.headers.get("accept")?.includes("text/html")) {
    event.respondWith(networkFirst(request, "/"));
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (isStaticAsset(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(networkFirst(request));
});
