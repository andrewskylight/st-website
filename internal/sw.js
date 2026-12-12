// Phoenix Internal: offline service worker.
// GENERATED from sw-template.js by build-app.py. Edit the template, not sw.js.
//
// - Pages (HTML): network first, so crew see the latest version when online,
//   and the saved copy when offline.
// - Everything else (CSS, JS, images, icons): saved copy first, refreshed in
//   the background.
// - Other sites (Google sign-in, Sheets API, maps) are never cached here.

const VERSION = '0e42b2cf66';
const CACHE = 'phoenix-internal-' + VERSION;
const PRECACHE = [
  "/internal/",
  "/internal/index.html",
  "/internal/manifest.webmanifest",
  "/internal/apps/maintenance/oil-change-eng.html",
  "/internal/apps/maintenance/oil-change-spa.html",
  "/internal/apps/maintenance/raymarine-acu400-eng.html",
  "/internal/apps/maintenance/raymarine-acu400-spa.html",
  "/internal/css/style.css",
  "/internal/how-to/engine-throttles-eng.html",
  "/internal/how-to/engine-throttles-spa.html",
  "/internal/icons/apple-touch-icon.png",
  "/internal/icons/icon-192.png",
  "/internal/icons/icon-512.png",
  "/internal/icons/icon-maskable-512.png",
  "/internal/img/how-to/engine-throttle-eng.jpg",
  "/internal/img/how-to/engine-throttle-figure-2-eng.jpg",
  "/internal/img/how-to/engine-throttle-figure-2-spa.jpg",
  "/internal/img/how-to/engine-throttle-spa.jpg",
  "/internal/img/kitchen/after-lunch-service.jpg",
  "/internal/img/kitchen/boat-waiting-at-pickup.jpg",
  "/internal/img/kitchen/chef-at-work.jpg",
  "/internal/img/kitchen/cooking-at-stop-01.jpg",
  "/internal/img/kitchen/cooking-at-stop-02.jpg",
  "/internal/img/kitchen/cooking-at-stop-03.jpg",
  "/internal/img/kitchen/cooking-at-stop-04.jpg",
  "/internal/img/kitchen/cooking-at-stop-05.jpg",
  "/internal/img/kitchen/cooking-at-stop-06.jpg",
  "/internal/img/kitchen/cooking-at-stop-07.jpg",
  "/internal/img/kitchen/cooking-at-stop-08.jpg",
  "/internal/img/kitchen/cooking-at-stop-09.jpg",
  "/internal/img/kitchen/cooking-at-stop-10.jpg",
  "/internal/img/kitchen/cooking-at-stop-11.jpg",
  "/internal/img/kitchen/cooking-at-stop-12.jpg",
  "/internal/img/kitchen/cooking-at-stop-13.jpg",
  "/internal/img/kitchen/cooking-at-stop-14.jpg",
  "/internal/img/kitchen/cooking-process-01.jpg",
  "/internal/img/kitchen/cooking-process-02.jpg",
  "/internal/img/kitchen/cooking-process-03.jpg",
  "/internal/img/kitchen/end-of-day-01.jpg",
  "/internal/img/kitchen/end-of-day-02.jpg",
  "/internal/img/kitchen/food-ready-meat-and-rice.jpg",
  "/internal/img/kitchen/frozen-chicken-at-store.jpg",
  "/internal/img/kitchen/guest-lunch-20260704.jpg",
  "/internal/img/kitchen/guest-lunch-20260717-1.jpg",
  "/internal/img/kitchen/guest-lunch-20260717-2.jpg",
  "/internal/img/kitchen/guest-lunch-20260718.jpg",
  "/internal/img/kitchen/guest-lunch-20260720.jpg",
  "/internal/img/kitchen/guest-lunch-20260721.jpg",
  "/internal/img/kitchen/guest-lunch-20260724.jpg",
  "/internal/img/kitchen/guest-lunch-20260725.jpg",
  "/internal/img/kitchen/guest-lunch-20260727.jpg",
  "/internal/img/kitchen/guest-lunch-guests-eating-20260717-1.jpg",
  "/internal/img/kitchen/guest-lunch-guests-eating-20260717-2.jpg",
  "/internal/img/kitchen/lunch-ready-for-guests.jpg",
  "/internal/img/kitchen/lunch-v1.jpg",
  "/internal/img/kitchen/lunch-v2.jpg",
  "/internal/img/kitchen/marine-stove.jpg",
  "/internal/img/kitchen/passenger-introduction.jpg",
  "/internal/img/kitchen/rice-measuring-cup.jpg",
  "/internal/img/kitchen/tomato-paste-cans.jpg",
  "/internal/img/kitchen/tomato-paste.jpg",
  "/internal/img/kitchen/tour-juice.jpg",
  "/internal/img/routes/Montague Dock.jpg",
  "/internal/img/routes/Overview - Stops.jpg",
  "/internal/img/routes/R1 - Scenic Best Places.jpg",
  "/internal/img/routes/R1 - Shortest Distance Best Places.jpg",
  "/internal/img/routes/R2 - Southern.jpg",
  "/internal/img/routes/R3 - Northern.jpg",
  "/internal/img/routes/S1 - Lower Harbour - Anchoring 1.jpg",
  "/internal/img/routes/S1 - Lower Harbour - Anchoring 2.jpg",
  "/internal/img/routes/S1 - Lower Harbour - Anchoring 3.jpg",
  "/internal/img/routes/S1 - Lower Harbour.jpg",
  "/internal/img/routes/S1b - Green Cay - Satellite.jpg",
  "/internal/img/routes/S2 - Reef Rose Island - A1.jpg",
  "/internal/img/routes/S2 - Reef Rose Island - A2.jpg",
  "/internal/img/routes/S2 - Reef Rose Island - A3.jpg",
  "/internal/img/routes/S2 - Reef Rose Island - Lunch Spot.jpg",
  "/internal/img/routes/S2 - Reef Rose Island - Overview.jpg",
  "/internal/img/routes/S2b - Reef Athol - Google Map.jpg",
  "/internal/img/routes/S2b - Reef Athol - Satellite.jpg",
  "/internal/img/routes/S3 - Pig Lovers - Dock and Approach.jpg",
  "/internal/img/routes/S3 - Pig Lovers - Overview.jpg",
  "/internal/img/routes/S3b - Banana Pig Beach - Overview.jpg",
  "/internal/img/routes/S3b - Banana Pig Beach - Satellite.jpg",
  "/internal/js/pwa.js",
  "/internal/operations/crew-guide-eng.html",
  "/internal/operations/crew-guide-spa.html",
  "/internal/operations/kitchen-eng.html",
  "/internal/operations/kitchen-spa.html",
  "/internal/operations/routes-eng.html",
  "/internal/operations/routes-spa.html"
];
// Separate apps with their own service worker (e.g. /internal/apps/maintenance/): left alone here.
const SEPARATE_EXACT = ["/internal/apps/ledger/", "/internal/apps/ledger/.gitignore", "/internal/apps/ledger/SETUP.md", "/internal/apps/ledger/app.js", "/internal/apps/ledger/config.js", "/internal/apps/ledger/dates.js", "/internal/apps/ledger/index.html", "/internal/apps/ledger/manifest.webmanifest", "/internal/apps/ledger/styles.css", "/internal/apps/ledger/sw.js", "/internal/apps/maintenance/", "/internal/apps/maintenance/app.js", "/internal/apps/maintenance/config.js", "/internal/apps/maintenance/index.html", "/internal/apps/maintenance/manifest.webmanifest", "/internal/apps/maintenance/styles.css", "/internal/apps/maintenance/sw.js", "/internal/apps/supervalue/", "/internal/apps/supervalue/.gitignore", "/internal/apps/supervalue/SETUP.md", "/internal/apps/supervalue/app.js", "/internal/apps/supervalue/apple-touch-icon.png", "/internal/apps/supervalue/config.js", "/internal/apps/supervalue/favicon-32.png", "/internal/apps/supervalue/favicon.ico", "/internal/apps/supervalue/icon-192.png", "/internal/apps/supervalue/icon-512.png", "/internal/apps/supervalue/icon-maskable-192.png", "/internal/apps/supervalue/icon-maskable-512.png", "/internal/apps/supervalue/index.html", "/internal/apps/supervalue/manifest.webmanifest", "/internal/apps/supervalue/styles.css", "/internal/apps/supervalue/sw.js"];
const SEPARATE_PREFIXES = ["/internal/apps/ledger/gas/", "/internal/apps/ledger/icons/", "/internal/apps/ledger/test/", "/internal/apps/maintenance/gas/", "/internal/apps/maintenance/icons/", "/internal/apps/maintenance/test/", "/internal/apps/supervalue/design/", "/internal/apps/supervalue/gas/", "/internal/apps/supervalue/test/"];
function isSeparate(path) {
  return SEPARATE_EXACT.includes(path) || SEPARATE_PREFIXES.some((p) => path.startsWith(p));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // Add one by one so a single missing file does not stop the install.
      Promise.all(PRECACHE.map((url) =>
        cache.add(new Request(url, { cache: 'reload' })).catch((err) =>
          console.warn('precache failed', url, err))))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys
      .filter((k) => k.startsWith('phoenix-internal-') && k !== CACHE)
      .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isPage(request) {
  return request.mode === 'navigate' ||
    (request.headers.get('accept') || '').includes('text/html');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;       // pass through
  if (!url.pathname.startsWith('/internal/')) return;
  if (isSeparate(url.pathname)) return;                  // its own service worker handles it

  if (isPage(req)) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(url.pathname, copy));
        }
        return res;
      }).catch(() =>
        caches.match(url.pathname, { ignoreSearch: true })
          .then((hit) => hit || caches.match('/internal/', { ignoreSearch: true })))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      const refresh = fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      });
      if (hit) {
        event.waitUntil(refresh.catch(() => {}));
        return hit;
      }
      return refresh;
    })
  );
});
