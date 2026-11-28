// Minimal service worker — just enough to make the app installable.
// Network-first, no offline cache yet (add one later if offline logging
// becomes a real requirement).
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  event.respondWith(fetch(event.request));
});
