/* The shared offline cache of the sheet apps (SuperValue, Ledger, Maintenance). Each app's own sw.js only says
 * which version it is and which of its files to keep, then loads this file:
 *
 *   self.APP_SW = { cache: 'lg-v1.1.0', files: ['./', 'index.html', 'app.js', ...] };
 *   importScripts('../google-sheet/app-sw.js');
 *
 * The cache name starts with the app's own prefix (up to the first "-", e.g. "lg-"): on activation only that app's
 * old caches are deleted, as the apps share one site. The shared files in ../google-sheet/ are cached too.
 * Sheet data lives in localStorage; Google sign-in and the Apps Script endpoint are other origins and never cached.
 */
var CFG = self.APP_SW || {};
var CACHE = CFG.cache;
var PREFIX = CACHE.slice(0, CACHE.indexOf('-') + 1);
var SHARED = ['../google-sheet/google-sheet.js', '../google-sheet/offline-sync.js'];
var FILES = (CFG.files || []).concat(SHARED);
var SHARED_PATHS = SHARED.map(function (f) { return new URL(f, self.location).pathname; });

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // cache:'reload' skips the browser's HTTP cache, so a new version never mixes with stale files
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf(PREFIX) === 0 && k !== CACHE; })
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
