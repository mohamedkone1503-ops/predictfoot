// PredictFoot service worker: keeps the app's own files on the phone so pages open fast,
// with less data, and still show something when the network is slow or gone.
// - Built files, icons, fonts, landing images, club crests: from the phone (they never change).
// - Pages and public lists: from the network, kept as a spare copy for when it fails.
// - Anything tied to an account (/api/me, analyses, value bets...): network only, never kept.
const CACHE = "pf-v4";
const PAGES = "pf-pages-v1";
const IMAGES = "pf-img-v1";
const OFFLINE = "/offline.html";
const KEEP = [CACHE, PAGES, IMAGES];
// Same answer for every visitor (see publicJson in lib/http.ts): a spare copy is safe.
const PUBLIC_API = ["/api/fixtures/week", "/api/competitions/active", "/api/status", "/api/accuracy", "/api/track", "/api/landing/logos"];
const CREST_HOSTS = ["crests.football-data.org", "media.api-sports.io"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icons/icon-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

/** Cache first: for files whose content never changes under the same address. */
function fromCache(req, name, max) {
  return caches.match(req).then(
    (hit) =>
      hit ||
      fetch(req).then((res) => {
        if (res.ok || res.type === "opaque") {
          const copy = res.clone();
          caches.open(name).then((c) => c.put(req, copy).then(() => (max ? trim(c, max) : null))).catch(() => {});
        }
        return res;
      }),
  );
}

/** Network first, keeping the last good answer for when the network fails or the server errs. */
function fromNetwork(req, name, fallback) {
  return fetch(req)
    .then((res) => {
      if (res.ok) {
        // A redirected answer can't stand in for a page later: only keep direct ones.
        if (!res.redirected) {
          const copy = res.clone();
          caches.open(name).then((c) => c.put(req, copy).then(() => trim(c, 60))).catch(() => {});
        }
        return res;
      }
      if (res.status >= 500) return caches.match(req).then((hit) => hit || res);
      return res;
    })
    .catch(() => caches.match(req).then((hit) => hit || (fallback ? caches.match(fallback) : Response.error())));
}

/** Keeps at most `max` entries (oldest out first). */
function trim(cache, max) {
  return cache.keys().then((keys) => (keys.length > max ? Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k))) : null));
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) {
    // Club crests and competition logos: small images shown again and again.
    if (CREST_HOSTS.includes(url.hostname) && req.destination === "image") e.respondWith(fromCache(req, IMAGES, 400));
    return;
  }
  const path = url.pathname;
  if (path.startsWith("/_next/static/") || path.startsWith("/icons/") || path.startsWith("/landing/")) {
    e.respondWith(fromCache(req, CACHE, 0));
    return;
  }
  if (req.mode === "navigate") {
    e.respondWith(fromNetwork(req, PAGES, OFFLINE));
    return;
  }
  if (PUBLIC_API.includes(path)) e.respondWith(fromNetwork(req, PAGES, null));
});

// Phone notifications sent by PredictFoot (see lib/push.ts).
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(
    self.registration.showNotification(d.title || "PredictFoot", {
      body: d.body || "",
      tag: d.tag || undefined,
      data: { url: d.url || "/app" },
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/app", location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if (c.url.startsWith(location.origin) && "focus" in c) return c.navigate(url).then((w) => (w || c).focus());
      return self.clients.openWindow(url);
    }),
  );
});
