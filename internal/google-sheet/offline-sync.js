/* OfflineSync — the shared "save on the phone, send when there is signal" part of the sheet apps
 * (SuperValue, Ledger, Maintenance). It sits on top of google-sheet.js:
 *
 *   var sync = OfflineSync.create({
 *     sheet: GoogleSheet.connect({...}),     // the sign-in and the sheet's script
 *     prefix: 'lg.',                         // localStorage keys: lg.outbox, lg.review, lg.lastSync
 *     body: function (ops) { ... },          // optional: the write to send (default { action: 'batch', ops })
 *     canWrite: function () { ... },         // optional: false = this account only reads (send nothing)
 *     take: function (res, sent) { ... },    // a good answer (fresh data): keep it. May return { keep: [ops] }:
 *                                            // ops of `sent` that must stay queued (then throws res.error, if any)
 *     onAccess: function (code, res) { ... },// 'signin' | 'not_shared' | 'not_editor' (the outbox is then emptied)
 *     onDone: function (manual) { ... },     // a sync attempt ended (redraw)
 *     onStatus: function () { ... },         // syncing started, or the queue changed (redraw the status pill)
 *     onError: function (msg, manual) { },   // optional: a sync failed
 *     texts: { offline: 'Offline', outdated: 'The sheet script needs updating' },
 *     refreshEvery: 300000,                  // read the sheet this often while the app is open (ms, 0 = never)
 *     visibleAfter: 0                        // when the app comes back to the screen, sync if the last one is older
 *   });
 *
 *   sync.add(op)        queue a change ({ action, ... }; an id and time are added) and send it soon
 *   sync.ops()          the queue (oldest first; don't change it in place, use set())
 *   sync.set(ops)       replace the queue (e.g. after merging two changes of one item)
 *   sync.sending(op)    true while op is on its way to the sheet: merge later changes into a new op, not into it
 *   sync.sync(manual)   send / read now. Returns a promise. manual = true shows errors
 *   sync.review()       changes the sheet refused (each { op, code, error, now, gone, at }), for the user to decide
 *   sync.resolve(id, op) take a refused change off the review list; with op, queue that op instead (try again)
 *   sync.clear()        forget the queue and the review list (sign out, "not shared", reset)
 *   sync.syncing  sync.lastSync  sync.lastError
 *
 * Also: OfflineSync.reviewDialog(box, { title, hint, close, describe(r) -> { what, mine, reason, now },
 *   choices(r) -> [{ label, op, primary }], onChange }) makes the review list's <dialog class="review"> and returns
 *   { open, redraw } (a choice with op queues it again, without op discards the change);
 *   OfflineSync.checkVersion(version, cachePrefix) reloads once onto a new version; registerWorker(); uid().
 *
 * With the default body, the sheet's script answers a batch with `results` ([{ id, ok, code, error, now, gone }],
 * SheetAccess saBatch_). Ops the sheet made leave the queue; ops it refused go to the review list; ops with no
 * answer stay queued. Every answer also carries the fresh data, passed to take().
 */
(function (root) {
  'use strict';

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function withTimeout(p, ms) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { reject(new Error('Timed out')); }, ms);
      p.then(function (v) { clearTimeout(timer); resolve(v); }, function (e) { clearTimeout(timer); reject(e); });
    });
  }

  function create(opts) {
    var o = opts || {}, sheet = o.sheet, P = o.prefix || 'app.';
    var texts = o.texts || {};
    function text(k) { var v = texts[k]; return typeof v === 'function' ? v() : v; }   // a function: the app's current language
    function load(k, d) { try { var v = localStorage.getItem(P + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
    function store(k, v) { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } }
    function online() { return navigator.onLine !== false; }
    function call(f) { if (typeof f === 'function') return f.apply(null, Array.prototype.slice.call(arguments, 1)); }

    var outbox = load('outbox', []), review = load('review', []);
    var timer = null, running = Promise.resolve(), inFlight = [];
    var api = {
      syncing: false,
      lastSync: load('lastSync', 0),
      lastError: null
    };
    function save() { store('outbox', outbox); store('review', review); store('lastSync', api.lastSync); }

    api.ops = function () { return outbox; };
    api.sending = function (op) { return inFlight.indexOf(op) >= 0; };
    api.set = function (ops) { outbox = ops.slice(); save(); call(o.onStatus); api.schedule(); };
    api.add = function (op) {
      op.id = op.id || uid(); op.ts = op.ts || Date.now();
      outbox.push(op); save(); call(o.onStatus); api.schedule();
      return op;
    };
    api.review = function () { return review; };
    api.resolve = function (id, op) {
      review = review.filter(function (r) { return r.op.id !== id; });
      if (op) { op.id = uid(); op.ts = Date.now(); outbox.push(op); }
      save(); call(o.onStatus);
      if (op) api.schedule();
    };
    api.clear = function () { outbox = []; review = []; save(); };
    api.forget = function () { api.lastSync = 0; api.lastError = null; save(); };
    api.schedule = function (ms) { clearTimeout(timer); timer = setTimeout(api.sync, ms === undefined ? 1500 : ms); };

    api.sync = function (manual) {
      manual = manual === true;
      if (!sheet.signedIn()) { call(o.onAccess, 'signin', {}); call(o.onStatus); return Promise.resolve(); }
      if (api.syncing) return running.then(function () { return outbox.length ? api.sync(manual) : null; });   // wait, then send what's left
      api.syncing = true; call(o.onStatus);
      var writer = o.canWrite ? o.canWrite() !== false : true;
      var sent = writer ? outbox.slice() : [];
      inFlight = sent;
      var again = false;
      var req = sent.length ? sheet.write(o.body ? o.body(sent) : { action: 'batch', ops: sent }) : sheet.read();
      return (running = withTimeout(req, o.timeout || 25000).then(function (res) {
        if (!res) throw new Error('Bad response');
        if (!res.ok) {
          if (res.code === 'signin') { api.lastError = null; call(o.onAccess, 'signin', res); return; }
          if (res.code === 'not_shared') {           // access removed (or never given): drop this phone's copy
            api.clear(); api.forget(); call(o.onAccess, 'not_shared', res); return;
          }
          if (res.code === 'not_editor') {           // can look, not change: these changes can never be saved
            outbox = []; again = true; call(o.onAccess, 'not_editor', res); return;
          }
          if (res.code === 'bad_request' && /unknown action/i.test(res.error || '') && text('outdated')) throw new Error(text('outdated'));
          throw new Error(res.error || 'Bad response');
        }
        var keep = {};
        if (Array.isArray(res.results)) {            // a batch: each op's own answer
          var answered = {};
          res.results.forEach(function (r) { answered[r.id] = r; });
          sent.forEach(function (op) {
            var r = answered[op.id];
            if (!r) { keep[op.id] = 1; return; }       // the batch stopped before it: send it again
            if (!r.ok) review.push({ op: op, code: r.code, error: r.error, now: r.now || null, gone: !!r.gone, at: Date.now() });
          });
        }
        var t = call(o.take, res, sent);
        if (t && t.keep) t.keep.forEach(function (op) { keep[op.id] = 1; });
        outbox = outbox.filter(function (op) { return sent.indexOf(op) < 0 || keep[op.id]; });
        api.lastSync = Date.now(); api.lastError = null;
        if (t && t.error) throw new Error(t.error);
        if (Object.keys(keep).length && Array.isArray(res.results)) api.schedule(30000);   // the rest, a bit later
      }).catch(function (err) {
        api.lastError = !online() ? (text('offline') || 'Offline') : String(err && err.message || err);
        call(o.onError, api.lastError, manual && online());
      }).then(function () {
        api.syncing = false; inFlight = []; save();
        call(o.onDone, manual);
        if (again) return api.sync(manual);
      }));
    };

    // when to sync by itself
    root.addEventListener('online', function () { api.sync(); });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && Date.now() - api.lastSync >= (o.visibleAfter || 0)) api.sync();
    });
    setInterval(function () { if (!document.hidden) { if (outbox.length) api.sync(); else call(o.onStatus); } }, 60000);
    if (o.refreshEvery !== 0) setInterval(function () { if (!document.hidden) api.sync(); }, o.refreshEvery || 5 * 60000);
    return api;
  }

  /** The page and its script must be the same version. If an update left them mixed, clear this app's caches
   *  (names starting with cachePrefix) and reload once. Returns true when a reload is on its way. */
  function checkVersion(version, cachePrefix) {
    var meta = document.querySelector('meta[name="app-version"]');
    var page = meta && meta.content;
    if (page === version || !root.caches) return false;
    var key = cachePrefix + 'fix', tried = false;
    try { tried = sessionStorage.getItem(key) === page + '>' + version; } catch (e) { }
    if (tried) return false;
    try { sessionStorage.setItem(key, page + '>' + version); } catch (e) { }
    caches.keys().then(function (ks) {   // only this app's caches: the other apps share the site
      return Promise.all(ks.filter(function (k) { return k.indexOf(cachePrefix) === 0; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { location.reload(); });
    return true;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /**
   * The list of changes the sheet refused, for the user to decide on one by one, in a <dialog class="review">
   * (the app's own .sheet / .btn styles). Opened with the returned function. o:
   *   title, hint, close            texts (strings or functions)
   *   describe(r) -> { what, mine, now, reason }    one refused change in words (any may be empty)
   *   choices(r)  -> [{ label, op, primary }]       buttons: op = what to queue instead (null = just drop it)
   *   onChange()                                    after a choice (redraw the app)
   */
  function reviewDialog(box, o) {
    var dlg = document.createElement('dialog');
    dlg.className = 'review'; document.body.appendChild(dlg);
    function tx(v) { return typeof v === 'function' ? v() : (v || ''); }
    var shown = [];
    function draw() {
      var list = box.review();
      if (!list.length) { if (dlg.open) dlg.close(); return; }
      shown = list.map(function (r) { return { r: r, choices: o.choices(r) || [] }; });
      dlg.innerHTML = '<form method="dialog" class="sheet">' +
        '<h2>' + esc(tx(o.title)) + '</h2><p class="hint">' + esc(tx(o.hint)) + '</p><ul class="rv">' +
        shown.map(function (x, i) {
          var d = o.describe(x.r) || {};
          return '<li><p class="rv-what"><strong>' + esc(d.what) + '</strong></p>' +
            (d.mine ? '<p class="rv-mine">' + esc(d.mine) + '</p>' : '') +
            (d.reason ? '<p class="rv-why">' + esc(d.reason) + '</p>' : '') +
            (d.now ? '<p class="rv-now">' + esc(d.now) + '</p>' : '') +
            '<div class="rv-act">' + x.choices.map(function (c, j) {
              return '<button type="button" class="btn small' + (c.primary ? ' primary' : '') + '" data-rv="' + i + ':' + j + '">' + esc(c.label) + '</button>';
            }).join('') + '</div></li>';
        }).join('') + '</ul><div class="actions"><button type="button" class="btn" data-rv="close">' + esc(tx(o.close)) + '</button></div></form>';
    }
    dlg.addEventListener('click', function (e) {
      var b = e.target.closest('[data-rv]'); if (!b) return;
      if (b.dataset.rv === 'close') { dlg.close(); return; }
      var p = b.dataset.rv.split(':'), x = shown[Number(p[0])], c = x && x.choices[Number(p[1])];
      if (!c) return;
      box.resolve(x.r.op.id, c.op || null);
      draw();
      if (o.onChange) o.onChange();
    });
    return { open: function () { draw(); if (box.review().length && !dlg.open) dlg.showModal(); }, redraw: function () { if (dlg.open) draw(); } };
  }

  /** Registers the app's service worker (sw.js next to the page), quietly: the app still works online without it. */
  function registerWorker() {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  root.OfflineSync = { create: create, reviewDialog: reviewDialog, checkVersion: checkVersion, registerWorker: registerWorker,
    uid: uid, version: '1.0.0' };
})(window);
