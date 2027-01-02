const CACHE_NAME = "pos1-pwa-v7";
const SHELL_KEY = "/__pos1-app-shell__";
const PRECACHE_URLS = [
  "/",
  "/pos",
  "/login",
  "/products",
  "/sales",
  "/finance",
  "/reports",
  "/settings",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

function isGet(request) {
  return request.method === "GET";
}

function requestUrl(request) {
  try {
    return new URL(request.url);
  } catch {
    return null;
  }
}

function isSameOrigin(url) {
  return Boolean(url) && url.origin === self.location.origin;
}

function isBypass(request, url) {
  if (!isGet(request) || !url) {
    return true;
  }
  if (!isSameOrigin(url)) {
    return true;
  }
  const path = url.pathname;
  if (path.includes("webpack-hmr") || path.includes("_next/webpack") || path.startsWith("/api/")) {
    return true;
  }
  return false;
}

function isNavigation(request) {
  return request.mode === "navigate" || request.destination === "document";
}

function isStaticAsset(request, url) {
  const destination = request.destination;
  if (destination === "script" || destination === "style" || destination === "font" || destination === "image" || destination === "manifest") {
    return true;
  }
  const path = url.pathname;
  return (
    path.startsWith("/_next/static/") ||
    path.startsWith("/icons/") ||
    path.endsWith(".webmanifest") ||
    path.endsWith(".css") ||
    path.endsWith(".js") ||
    path.endsWith(".woff2") ||
    path.endsWith(".woff") ||
    path.endsWith(".ttf") ||
    path.endsWith(".png") ||
    path.endsWith(".svg") ||
    path.endsWith(".ico")
  );
}

async function putCache(request, response) {
  if (!response || !response.ok) {
    return;
  }
  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response.clone());
  if (isNavigation(request) && (response.headers.get("content-type") || "").includes("text/html")) {
    await cache.put(SHELL_KEY, response.clone());
    const path = requestUrl(request)?.pathname;
    if (path && path !== request.url) {
      await cache.put(path, response.clone());
    }
  }
}

async function matchHtml(cache, request) {
  const exact = await cache.match(request);
  if (exact) {
    return exact;
  }
  const url = requestUrl(request);
  if (url) {
    const byPath = await cache.match(url.pathname);
    if (byPath) {
      return byPath;
    }
  }
  for (const fallback of PRECACHE_URLS) {
    const hit = await cache.match(fallback);
    if (hit) {
      return hit;
    }
  }
  const shell = await cache.match(SHELL_KEY);
  if (shell) {
    return shell;
  }
  const keys = await cache.keys();
  for (const key of keys) {
    const cached = await cache.match(key);
    if (cached && (cached.headers.get("content-type") || "").includes("text/html")) {
      return cached;
    }
  }
  return null;
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) {
    void fetch(request)
      .then((fresh) => putCache(request, fresh))
      .catch(() => undefined);
    return cached;
  }
  try {
    const fresh = await fetch(request);
    await putCache(request, fresh);
    return fresh;
  } catch {
    const fallback = await cache.match(request);
    if (fallback) {
      return fallback;
    }
    throw new Error("asset-miss");
  }
}

async function navigationResponse(request) {
  try {
    const fresh = await fetch(request);
    await putCache(request, fresh);
    return fresh;
  } catch {
    const cache = await caches.open(CACHE_NAME);
    const cached = await matchHtml(cache, request);
    if (cached) {
      return cached;
    }
    return new Response("<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>POS 1</title></head><body></body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}

async function networkThenCache(request) {
  try {
    const fresh = await fetch(request);
    await putCache(request, fresh);
    return fresh;
  } catch {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }
    if (isNavigation(request)) {
      return navigationResponse(request);
    }
    return new Response("", { status: 504, statusText: "offline-asset" });
  }
}

async function handleFetch(request) {
  const url = requestUrl(request);
  if (isBypass(request, url)) {
    return fetch(request);
  }
  if (isNavigation(request)) {
    return navigationResponse(request);
  }
  if (url && isStaticAsset(request, url)) {
    return cacheFirst(request);
  }
  return networkThenCache(request);
}

async function precache() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    PRECACHE_URLS.map(async (url) => {
      try {
        const response = await fetch(url, { credentials: "same-origin" });
        if (response.ok) {
          await cache.put(url, response.clone());
          if (url === "/") {
            await cache.put(SHELL_KEY, response);
          }
        }
      } catch {
        return undefined;
      }
    }),
  );
}

async function cacheUrls(urls) {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    (urls || []).map(async (url) => {
      try {
        const response = await fetch(url, { credentials: "same-origin" });
        if (response.ok) {
          await cache.put(url, response);
        }
      } catch {
        return undefined;
      }
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      await precache();
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE_NAME && (key.startsWith("pos1-pwa-") || key.startsWith("manzuma"))).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_URLS") {
    return;
  }
  event.waitUntil(cacheUrls(data.urls));
});

self.addEventListener("fetch", (event) => {
  const url = requestUrl(event.request);
  if (isBypass(event.request, url) && !isNavigation(event.request)) {
    return;
  }
  event.respondWith(
    handleFetch(event.request).catch(async () => {
      if (isNavigation(event.request)) {
        const cache = await caches.open(CACHE_NAME);
        const cached = await matchHtml(cache, event.request);
        if (cached) {
          return cached;
        }
        return new Response("<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>POS 1</title></head><body></body></html>", {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
      return new Response("", { status: 504, statusText: "offline-asset" });
    }),
  );
});
