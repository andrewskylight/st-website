/* Offline cache for the app itself (scope: /internal/maintenance/).
 * Sheet data lives in localStorage; Google sign-in and the Apps Script endpoint are other origins and are never cached.
 * The shared sign-in module lives outside this folder (../google-sheet/) and is cached here too. */
var CACHE = 'ma-v1.8.0';
var SHARED = ['../google-sheet/google-sheet.js'];
var FILES = ['./', 'index.html', 'app.js', 'config.js', 'styles.css', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'].concat(SHARED);
var SHARED_PATHS = SHARED.map(function (f) { return new URL(f, self.location).pathname; });

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // cache:'reload' skips the browser's HTTP cache, so a new version never mixes with stale files
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('ma-') === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  var url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.indexOf(new URL(self.registration.scope).pathname) !== 0 && SHARED_PATHS.indexOf(url.pathname) < 0) return;
  // Cached copy first (opens instantly on a weak signal); refresh the cache in the background.
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(req, { cache: 'no-cache' }).then(function (res) {
        if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
        return res;
      });
      if (hit) { net.catch(function () {}); return hit; }
      return net.catch(function () { return req.mode === 'navigate' ? caches.match('index.html') : Response.error(); });
    })
  );
});
