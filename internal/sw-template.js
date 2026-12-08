// Phoenix Internal: offline service worker.
// GENERATED from sw-template.js by build-app.py. Edit the template, not sw.js.
//
// - Pages (HTML): network first, so crew see the latest version when online,
//   and the saved copy when offline.
// - Everything else (CSS, JS, images, icons): saved copy first, refreshed in
//   the background.
// - Other sites (Google sign-in, Sheets API, maps) are never cached here.

const VERSION = '__VERSION__';
const CACHE = 'phoenix-internal-' + VERSION;
const PRECACHE = __PRECACHE__;
// Separate apps with their own service worker (e.g. /internal/apps/maintenance/): left alone here.
const SEPARATE_EXACT = __SEPARATE_EXACT__;
const SEPARATE_PREFIXES = __SEPARATE_PREFIXES__;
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
