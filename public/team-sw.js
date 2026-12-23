/* Keeps the shareable team page (/team/...) and the door scanner (/checkin/...) usable with no signal.
   Pages: network first (3.5 s), then the last saved copy. Static assets: cache first. */
const CACHE = "invitely-offline-v2";
const PAGE_PREFIXES = ["/team/", "/checkin/"];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function networkFirst(req) {
  const fromCache = () => caches.match(req, { ignoreSearch: false });
  return new Promise((resolve) => {
    let settled = false;
    const done = (res) => { if (!settled) { settled = true; resolve(res); } };
    // On a slow or dead connection, don't make staff wait: use the saved copy if there is one.
    const timer = setTimeout(() => fromCache().then((hit) => hit && done(hit)), 3500);
    fetch(req)
      .then((res) => {
        clearTimeout(timer);
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        done(res);
      })
      .catch(() => {
        clearTimeout(timer);
        fromCache().then((hit) => done(hit || new Response("This page isn't saved on this phone yet. Open the link once with internet.", { status: 503, headers: { "Content-Type": "text/plain" } })));
      });
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate" && PAGE_PREFIXES.some((p) => url.pathname.startsWith(p))) {
    event.respondWith(networkFirst(req));
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }))
    );
  }
});
