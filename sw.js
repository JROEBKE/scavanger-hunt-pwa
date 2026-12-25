const CACHE_NAME = "schnitzeljagd-shell-v11";
const CACHE_PREFIX = "schnitzeljagd-shell-";
const SHELL_URLS = [
  "./",
  "./index.html",
  "./privacy.html",
  "./imprint.html",
  "./admin.html",
  "./styles.css",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./src/app.js",
  "./src/admin.js",
  "./src/admin-config.js",
  "./src/race-config.js",
  "./src/ui/strings.js",
  "./src/ui/admin-strings.js",
  "./src/race-state.js",
  "./src/participant-view.js",
  "./src/race-engine.js",
  "./src/elapsed-ticker.js",
  "./src/camera-scanner.js",
  "./src/status-notification.js",
  "./src/participant-notifications.js",
  "./src/service-worker-updates.js",
  "./src/result-export.js",
  "./src/participant-store.js",
  "./vendor/jsQR.js",
  "./vendor/qrcode.mjs",
  "./src/crypto-identifiers.js",
  "./src/race-generation.js",
  "./src/qr-payload.js",
  "./src/qr-renderer.js",
  "./src/pdf-export.js",
  "./src/config-download.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_URLS))
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "ACTIVATE_UPDATE") {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);

  if (
    request.method !== "GET" ||
    url.origin !== scopeUrl.origin ||
    !url.pathname.startsWith(scopeUrl.pathname)
  ) {
    return;
  }

  if (url.pathname.endsWith("/race.config.json")) {
    event.respondWith(fetch(request, { cache: "no-store" }));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) {
      return cached;
    }

    if (request.mode === "navigate") {
      const appShell = await cache.match(
        new URL("./index.html", scopeUrl).href
      );
      if (appShell) {
        return appShell;
      }
    }

    try {
      const response = await fetch(request);
      if (response.ok && !url.search) {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      if (request.mode === "navigate") {
        const appShell = await cache.match(
          new URL("./index.html", scopeUrl).href
        );
        if (appShell) {
          return appShell;
        }
      }
      return Response.error();
    }
  })());
});
