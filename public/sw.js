/*
 * SynthOff service worker: offline support for the app shell.
 *
 * Only same-origin GET requests for the app's own files are cached.
 * It never sees image data: images are read with the File API and never
 * requested over the network.
 */
// Both placeholders are filled in by scripts/postbuild.mjs.
const BUILD_ID = "dev";
const BUILD_ASSETS = [/*__BUILD_ASSETS__*/];

const CACHE = `synthoff-${BUILD_ID}`;
const BASE = new URL(self.registration.scope).pathname; // "/" or "/<basePath>/"
const PRECACHE = [
  "", "cleaner/", "inspect/", "convert/", "about/", "privacy/", "vendor/c2pa/c2pa_bg.wasm", "vendor/webp/webp_enc_simd.wasm", "vendor/webp/webp_enc.wasm", "vendor/pdfjs/pdf.worker.min.mjs", "icon.svg", "manifest.webmanifest",
  ...BUILD_ASSETS,
].map((p) => BASE + p);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.allSettled(PRECACHE.map((u) => cache.add(u)))).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Immutable build assets: cache first.
  if (url.pathname.startsWith(`${BASE}_next/static/`) || url.pathname.startsWith(`${BASE}vendor/`)) {
    const lookup = caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
          return res;
        }),
    );
    // Worker scripts read bootstrap parameters from their URL fragment. A
    // cached Response carries a URL without the fragment, which would become
    // the worker's location; a freshly constructed Response has no URL, so the
    // browser keeps the original request URL (fragment included).
    if (req.destination === "worker" || req.destination === "sharedworker") {
      event.respondWith(
        lookup.then(async (res) => new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers })),
      );
      return;
    }
    event.respondWith(lookup);
    return;
  }

  // Pages and everything else: network first, fall back to cache when offline.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && (req.mode === "navigate" || url.search.includes("_rsc"))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match(BASE))),
  );
});
