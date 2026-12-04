// StrongM8 service worker: lets the app open at the gym with no signal.
//
// - App code and styles (/_next/static): cache-first. Their file names change
//   with every release, so a cached copy is never stale.
// - Pages (Today, Plan, a session, check-in): network-first. The last good copy
//   is shown when offline.
// - Logged data never goes through here. It's queued on the phone
//   (lib/outbox.ts) and sent to the database when back online.
// - Nothing is cached for sign-in, the coach console, or other sites.
// - Push notifications: shows them, opens the right screen when tapped, and
//   renews the subscription when the push service replaces it.

const VERSION = "v3";
const STATIC = `sm8-static-${VERSION}`;
const PAGES = `sm8-pages-${VERSION}`;
const CLIENT_PAGES = /^\/(today|plan|progress|chat|me|feedback|session\/[^/]+)\/?$/;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => ![STATIC, PAGES].includes(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "warm" && Array.isArray(data.urls)) {
    event.waitUntil(warm(data.urls));
  }
  if (data.type === "clear") {
    // On sign-out: forget cached pages so the next person can't see them.
    event.waitUntil(caches.delete(PAGES));
  }
});

async function warm(urls) {
  const cache = await caches.open(PAGES);
  await Promise.all(
    urls
      .filter((u) => CLIENT_PAGES.test(u))
      .map(async (u) => {
        try {
          const res = await fetch(u, { credentials: "same-origin" });
          if (res.ok && !res.redirected) await cache.put(u, res);
        } catch {
          /* offline: skip */
        }
      })
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(req));
    return;
  }

  if (req.mode === "navigate" && CLIENT_PAGES.test(url.pathname)) {
    event.respondWith(networkFirst(req, url.pathname));
  }
});

async function cacheFirst(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function networkFirst(req, path) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(req);
    // Don't cache a redirect to the sign-in page or an error page
    if (res.ok && !res.redirected) cache.put(path, res.clone());
    return res;
  } catch {
    const hit = (await cache.match(path)) || (await cache.match("/today"));
    if (hit) return hit;
    return new Response(
      "<!doctype html><meta name=viewport content='width=device-width'><body style='font-family:system-ui;padding:2rem;text-align:center;color:#1C2630'><h2>You're offline</h2><p>Open StrongM8 once with signal, and your plan will be saved for next time.</p></body>",
      { headers: { "Content-Type": "text/html" } }
    );
  }
}

// ---------------------------------------------------------------------------
// Push notifications
// ---------------------------------------------------------------------------
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "StrongM8";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/192.png",
      badge: "/icons/192.png",
      tag: data.tag || undefined,
      renotify: !!data.tag,
      data: { url: data.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin) {
          await w.focus();
          if ("navigate" in w) return w.navigate(url);
          return;
        }
      }
      return self.clients.openWindow(url);
    })()
  );
});

// The push service replaced or dropped this phone's subscription. Subscribe
// again and save it, so notifications keep arriving without the app being
// opened (app/api/push/renew).
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription || null;
      let sub = event.newSubscription || null;
      if (!sub) {
        let key = old && old.options && old.options.applicationServerKey;
        if (!key) {
          const r = await fetch("/api/push/renew", { cache: "no-store" });
          const k = (await r.json()).key;
          if (!k) return;
          const pad = "=".repeat((4 - (k.length % 4)) % 4);
          key = Uint8Array.from(atob((k + pad).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
        }
        sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      await fetch("/api/push/renew", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ old: old ? old.endpoint : null, sub: sub.toJSON(), ua: self.navigator.userAgent }),
      });
    })().catch(() => {})
  );
});
