const SHELL_CACHE = "manzuma-shell-v2";
const STATIC_CACHE = "manzuma-static-v2";
const SHELL_ROUTES = [
  "/",
  "/login",
  "/pos",
  "/products",
  "/sales",
  "/customers",
  "/expenses",
  "/purchases",
  "/reports",
  "/settings",
  "/settings?tab=devices",
  "/hardware",
  "/devices",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

function isSupabaseUrl(url) {
  return (
    url.hostname.includes("supabase.co") ||
    url.pathname.startsWith("/auth/v1") ||
    url.pathname.startsWith("/rest/v1") ||
    url.pathname.startsWith("/realtime/v1") ||
    url.pathname.includes("/rpc/")
  );
}

function isStaticAsset(request, url) {
  return (
    url.pathname.startsWith("/_next/static") ||
    url.pathname.startsWith("/icons/") ||
    request.destination === "style" ||
    request.destination === "script" ||
    request.destination === "font" ||
    request.destination === "image" ||
    request.destination === "manifest"
  );
}

async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) {
    return cached;
  }

  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok && !response.redirected) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = (await cache.match(request)) || (await caches.match(request));
    if (cached) {
      return cached;
    }

    if (request.mode === "navigate") {
      const url = new URL(request.url);
      const pathFallback =
        (await cache.match(url.pathname)) ||
        (await caches.match(url.pathname)) ||
        (await cache.match("/pos")) ||
        (await cache.match("/")) ||
        (await cache.match("/login"));
      if (pathFallback) {
        return pathFallback;
      }
    }

    throw error;
  }
}

async function warmShell(urls) {
  const cache = await caches.open(SHELL_CACHE);
  await Promise.all(
    urls.map(async (path) => {
      try {
        const response = await fetch(path, { credentials: "include" });
        if (response.ok && !response.redirected) {
          await cache.put(path, response.clone());
        }
      } catch {
        // Keep any previously cached shell if a route cannot be warmed.
      }
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        cache.addAll([
          "/login",
          "/manifest.webmanifest",
          "/icons/icon-192.png",
          "/icons/icon-512.png",
        ]),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "CACHE_SHELLS") {
    const urls = Array.isArray(event.data.urls) ? event.data.urls : SHELL_ROUTES;
    event.waitUntil(warmShell(urls));
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (isSupabaseUrl(url)) {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.startsWith("/api/") || url.pathname === "/setup") {
    return;
  }

  if (isStaticAsset(request, url)) {
    event.respondWith(cacheFirst(request, STATIC_CACHE).catch(() => caches.match(request)));
    return;
  }

  event.respondWith(
    networkFirst(request, SHELL_CACHE).catch(() => Response.error()),
  );
});
