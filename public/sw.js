/* Bohre Brothers EV service worker.
 * - Hashed build assets: cache-first (they never change).
 * - Public website pages (/en, /hi): network-first, cached copy when offline.
 * - Admin pages and every API response: never cached (customer and money data must not sit in a shared cache).
 *   When offline, admin navigations get /offline.html, which can queue income/expense entries locally.
 */
const VERSION = "bb-v1";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const PRECACHE = ["/offline.html", "/icon-192.png", "/icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/ocr/") || /\.(woff2?|png|svg|ico)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
    return;
  }

  if (req.mode === "navigate") {
    const publicPage = /^\/(en|hi)(\/|$)/.test(url.pathname) || url.pathname === "/";
    e.respondWith(
      fetch(req).then((res) => {
        if (publicPage && res.ok) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put(req, copy)); }
        return res;
      }).catch(async () => (publicPage && (await caches.match(req))) || (await caches.match("/offline.html"))),
    );
  }
});
