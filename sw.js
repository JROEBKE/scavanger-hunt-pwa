const CACHE_NAME = "schnitzeljagd-shell-v9";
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
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.endsWith("/race.config.json")) {
    event.respondWith(fetch(event.request, { cache: "no-store" }));
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        return cached || Response.error();
      })
  );
});
