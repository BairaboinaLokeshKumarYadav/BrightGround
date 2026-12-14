const CACHE_NAME = "after-sunset-v10";
const APP_FILES = [
  "./",
  "./index.html",
  "./css/style.css",
  "./css/redesign.css",
  "./js/config.js",
  "./js/api.js",
  "./js/report.js",
  "./js/map.js",
  "./js/landing.js",
  "./js/app.js",
  "./js/officers.js",
  "./officers.html",
  "./css/officers.css",
  "./manifest.json",
  "./icons/icon.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
  )));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  event.respondWith(caches.open(CACHE_NAME).then(async (cache) => {
    const cached = await cache.match(event.request);
    const fresh = fetch(event.request).then((response) => {
      if (response.ok) cache.put(event.request, response.clone());
      return response;
    }).catch((error) => {
      if (cached) return cached;
      throw error;
    });
    return cached || fresh;
  }));
});
