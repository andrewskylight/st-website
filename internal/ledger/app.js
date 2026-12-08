/* Ledger — a phone-friendly view of the "Andrew-Cash" tab of the Andrew-Cash Google Sheet.
 * Editors can add entries, tick Done, edit and delete, with or without internet: each change is saved on the phone
 * first (the shared outbox, ../google-sheet/offline-sync.js) and made in the sheet when there is signal, the same way
 * the sheet's own script does it (see gas/LedgerApp.gs). A change the sheet refuses (the entry was changed there
 * meanwhile) waits in a review list for the user to decide. The last copy is kept in localStorage for offline viewing.
 * Signing in and talking to the sheet's script is done by the shared ../google-sheet/google-sheet.js. */
(function () {
  'use strict';

  var VERSION = '1.1.0';
  var CFG = window.APP_CONFIG || {};
  var P = 'lg.';   // localStorage prefix (google-sheet.js uses lg.gs.; the outbox lg.outbox, lg.review, lg.lastSync)
  var FIRST_ROW = 3;   // a new entry goes to this sheet row (row 2 is the sheet's blank entry row)

  // ---------- storage ----------
  function load(k, d) { try { var v = localStorage.getItem(P + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function store(k, v) { try { if (v === null) localStorage.removeItem(P + k); else localStorage.setItem(P + k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } }

  var S = {
    data: load('data', null),          // { entries, canEdit, sheetUrl, tab } as the sheet last sent it
    tab: load('tab', 'all'),           // all | pending | accounts
    account: '',                       // account filter ('' = all)
    query: '',
    shown: 150,                        // entries drawn (more on "Show more")
    state: 'idle',                     // idle | signin | not_shared | error
    blockedEmail: ''
  };
  if (['all', 'pending', 'accounts'].indexOf(S.tab) < 0) S.tab = 'all';

  // ---------- helpers ----------
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function online() { return navigator.onLine !== false; }
  function toast(msg) {
    var el = $('#toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.hidden = true; }, 2800);
  }
  function num(v) { return v === '' || v == null || isNaN(Number(v)) ? 0 : Number(v); }
  /** $1,234 (cents only when there are some), with a sign when asked */
  function money(v, sign) {
    var n = Math.round(num(v) * 100) / 100, a = Math.abs(n);
    var s = a.toLocaleString('en-US', { minimumFractionDigits: a % 1 ? 2 : 0, maximumFractionDigits: 2 });
    return (n < 0 ? '−' : sign && n > 0 ? '+' : '') + '$' + s;
  }
  function amountOf(e) { return num(e['in']) - num(e.out); }      // + in, − out
  function counted(e) { return e && e.done ? amountOf(e) : 0; }   // what it adds to the balance
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parseYmd(s) { var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; }
  function fmtDay(s) {
    var d = parseYmd(s); if (!d) return s || 'No date';
    var o = { weekday: 'short', month: 'short', day: 'numeric' };
    if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString('en-US', o);
  }
  function fmtTime(ts) {
    var d = new Date(ts);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  function ago(ts) {
    if (!ts) return 'not yet';
    var s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    var m = Math.round(s / 60); if (m < 60) return m + ' min ago';
    return fmtTime(ts);
  }
  function canEdit() { return !!(S.data && S.data.canEdit); }
  function wasOf(e) { return { date: e.date, account: e.account, notes: e.notes, out: e.out, 'in': e['in'], done: !!e.done }; }
  /** The values that name an entry (as the script's lgKey_). */
  function keyOf(e) {
    var n = function (v) { return v === '' || v == null ? '' : Math.round(num(v) * 100) / 100; };
    return JSON.stringify([String(e.date || ''), String(e.account || '').trim(), String(e.notes || '').trim(), n(e.out), n(e['in']), !!e.done]);
  }
  function summary(e) { return e ? [fmtDay(e.date), e.account || '—', money(amountOf(e), true) + (e.done ? '' : ' (pending)'), e.notes].filter(Boolean).join(' · ') : ''; }

  // ---------- the list: the sheet's copy with this phone's unsent changes on top ----------
  /** In list (the sheet's entries), the one an op means: same row and values, else the only one with those values. */
  function findIn(list, row, was) {
    var key = keyOf(was), hit = null;
    list.forEach(function (e) { if (!hit && e.row === row && !e._add && keyOf(e) === key) hit = e; });
    if (!hit) {
      var same = list.filter(function (e) { return !e._add && keyOf(e) === key; });
      if (same.length === 1) hit = same[0];
    }
    return hit;
  }
  /** Every entry, newest first, as it will be once the queued changes are made. Each has `shown` (its running
   *  balance with those changes); changed ones have _op (the op that changed them last) and _was (the sheet's values). */
  var viewCache = null;
  function entries() {
    if (viewCache) return viewCache;
    var list = ((S.data && S.data.entries) || []).map(function (e) { return Object.assign({}, e); });
    box.ops().forEach(function (op) {
      if (op.action === 'add') {
        var at = list.length && list[0].draft ? 1 : 0;   // under the unfinished row 2, if any
        list.splice(at, 0, Object.assign({ row: 'n' + op.id, balance: '', _add: op.id, _op: op }, op.entry));
        return;
      }
      // a change of an entry added on this phone: that entry, or once the sheet has it, the entry with its values
      var e = (op.added && list.filter(function (x) { return x._add === op.added; })[0]) || findIn(list, op.row, op.was);
      if (!e) return;
      if (!e._was) e._was = wasOf(e);
      e._op = op;
      if (op.action === 'edit') Object.assign(e, op.entry);
      else e._gone = true;
    });
    // running balances, from the oldest up: the sheet's own, moved by every queued change at or below
    var delta = 0, below = null;
    for (var i = list.length - 1; i >= 0; i--) {
      var x = list[i];
      if (x.draft) continue;
      if (x._add) { delta += counted(x); x.shown = (below === null ? 0 : below) + counted(x); }
      else {
        if (x._was) delta += (x._gone ? 0 : counted(x)) - counted(x._was);
        x.shown = num(x.balance) + delta;
      }
      if (!x._gone) below = x.shown;
    }
    viewCache = list.filter(function (e) { return !e._gone; });
    return viewCache;
  }
  function changed() { viewCache = null; }

  /** Accounts in use, most used first: [{ name, n, net, pendingNet, last }] */
  function accounts() {
    var by = {};
    entries().forEach(function (e) {
      if (!e.account) return;
      var k = e.account.toLowerCase(), a = by[k];
      if (!a) a = by[k] = { name: e.account, n: 0, net: 0, pendingNet: 0, pending: 0, last: e.date };
      a.n++;
      if (e.done) a.net += amountOf(e); else { a.pendingNet += amountOf(e); a.pending++; }
      if (e.date > a.last) a.last = e.date;
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); });
  }

  function matches(e) {
    if (S.account && (e.account || '').toLowerCase() !== S.account.toLowerCase()) return false;
    if (S.tab === 'pending' && e.done) return false;
    if (!S.query) return true;
    var q = S.query.toLowerCase();
    return [e.account, e.notes, e.date, fmtDay(e.date), money(e.out), money(e['in'])]
      .some(function (v) { return v && String(v).toLowerCase().indexOf(q) >= 0; });
  }

  // ---------- rendering ----------
  function render() {
    renderSync();
    var main = $('#main');
    var showChrome = !!S.data && S.state !== 'not_shared';
    $('#summary').hidden = $('#filters').hidden = $('#tabs').hidden = !showChrome;
    $('#addFab').hidden = !(showChrome && canEdit());

    if (!CFG.clientId || !CFG.scriptUrl) { main.innerHTML = '<p class="msg">The app is not set up yet. See SETUP.md in internal/ledger.</p>'; return; }
    if (S.state === 'not_shared') {
      main.innerHTML = '<div class="msg card"><p><strong>The Andrew-Cash sheet is not shared with ' + esc(S.blockedEmail) + '.</strong></p>' +
        '<p>Sign in with the account the sheet is shared with.</p><div id="gbtn"></div>' +
        '<p><button type="button" class="btn" data-act="switch">Use another account</button></p></div>';
      renderButton(); return;
    }
    if (!S.data) {
      if (S.state === 'signin' || !signedIn()) {
        main.innerHTML = '<div class="msg card"><p><strong>Sign in to see the ledger</strong></p>' +
          '<p>Use the Google account the Andrew-Cash sheet is shared with.</p><div id="gbtn"></div></div>';
        renderButton();
      } else if (!online()) main.innerHTML = '<p class="msg">No internet and no saved copy yet. Open the app once with internet.</p>';
      else main.innerHTML = '<p class="msg">' + esc(S.state === 'error' ? 'Could not load: ' + box.lastError : 'Loading…') + '</p>';
      return;
    }

    renderSummary();
    renderFilters();
    document.querySelectorAll('#tabs [data-tab]').forEach(function (b) {
      var on = b.dataset.tab === S.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on);
    });

    var html = '';
    if (S.state === 'signin') html += '<div class="banner"><span>Sign in to update · copy from ' + esc(fmtTime(box.lastSync)) + '</span><div id="gbtn"></div></div>';
    var nRev = box.review().length;
    if (nRev) html += '<div class="banner warn"><span>' + nRev + ' change' + (nRev === 1 ? ' was' : 's were') +
      ' not made: the sheet was changed meanwhile.</span><button type="button" class="btn small primary" data-act="review">Review</button></div>';
    var draft = entries().filter(function (e) { return e.draft; })[0];
    if (draft) html += '<div class="banner warn"><span>Row 2 of the sheet has an unfinished entry (' + esc([draft.account, draft.notes].filter(Boolean).join(' · ') || 'no account') +
      '). New entries can be added once it is finished or cleared.</span>' + (canEdit() ? '<button type="button" class="btn small" data-act="open" data-row="2">Open</button>' : '') + '</div>';

    html += S.tab === 'accounts' ? accountsHtml() : listHtml();
    main.innerHTML = html;
    if (S.state === 'signin') renderButton();
  }

  function renderSummary() {
    var es = entries().filter(function (e) { return !e.draft; });
    var top = es[0], bal = top ? top.shown : 0;
    var pend = es.filter(function (e) { return !e.done; });
    var pendNet = pend.reduce(function (s, e) { return s + amountOf(e); }, 0);
    var h = '<div class="bal"><span class="lbl">Balance</span><span class="big">' + esc(money(bal)) + '</span></div>';
    if (pend.length) h += '<button type="button" class="pend" data-tab="pending"><span class="lbl">' + pend.length + ' pending</span>' +
      '<span>' + esc(money(pendNet, true)) + '</span><span class="lbl">→ ' + esc(money(bal + pendNet)) + '</span></button>';
    $('#summary').innerHTML = h;
  }

  function renderFilters() {
    var sel = $('#accountSel'), list = accounts();
    if (S.account && !list.some(function (a) { return a.name.toLowerCase() === S.account.toLowerCase(); })) S.account = '';
    sel.innerHTML = '<option value="">All accounts</option>' + list.map(function (a) {
      return '<option value="' + esc(a.name) + '"' + (a.name.toLowerCase() === S.account.toLowerCase() ? ' selected' : '') + '>' + esc(a.name) + '</option>';
    }).join('');
    sel.classList.toggle('on', !!S.account);
  }

  function entryHtml(e) {
    var amt = amountOf(e), cls = amt > 0 ? 'in' : amt < 0 ? 'out' : 'zero';
    var ed = canEdit();
    var unsent = e._op ? ' <i class="dot" title="Not in the sheet yet"></i>' : '';
    return '<li class="entry' + (e.done ? '' : ' pending') + (e.draft ? ' draft' : '') + (e._op ? ' unsent' : '') + '" data-row="' + esc(e.row) + '">' +
      (ed && !e.draft ? '<button type="button" class="done' + (e.done ? ' on' : '') + '" data-act="done" data-row="' + esc(e.row) + '" aria-label="' +
        (e.done ? 'Done. Tap to mark pending' : 'Pending. Tap to mark done') + '" aria-pressed="' + e.done + '">' + '</button>'
        : '<span class="done ro' + (e.done ? ' on' : '') + '" aria-label="' + (e.done ? 'Done' : 'Pending') + '">' + '</span>') +
      '<div class="body"' + (ed ? ' data-act="open" data-row="' + esc(e.row) + '" role="button" tabindex="0"' : '') + '>' +
        '<div class="l1"><span class="acc">' + esc(e.account || '—') + unsent + '</span><span class="amt ' + cls + '">' + (amt ? esc(money(amt, true)) : '$0') + '</span></div>' +
        '<div class="l2"><span class="notes">' + esc(e.notes) + (e.done ? '' : (e.notes ? ' · ' : '') + '<em>pending</em>') + '</span>' +
        (!e.draft && (e._op || e.balance !== '') ? '<span class="run">' + esc(money(e.shown)) + '</span>' : '') + '</div>' +
      '</div></li>';
  }

  function listHtml() {
    var list = entries().filter(function (e) { return !e.draft && matches(e); });
    if (!list.length) return '<p class="msg">' + (entries().length ? 'No entries match.' : 'No entries yet.') + '</p>';
    var more = list.length > S.shown, html = '', day = null, open = false;
    if (S.account || S.query || S.tab === 'pending') {
      var tIn = 0, tOut = 0;
      list.forEach(function (e) { tIn += num(e['in']); tOut += num(e.out); });
      html += '<div class="totals"><span>' + list.length + ' entr' + (list.length === 1 ? 'y' : 'ies') + '</span>' +
        '<span class="in">In ' + esc(money(tIn)) + '</span><span class="out">Out ' + esc(money(tOut)) + '</span>' +
        '<span>Net <strong>' + esc(money(tIn - tOut, true)) + '</strong></span></div>';
    }
    list.slice(0, S.shown).forEach(function (e) {
      if (e.date !== day) {
        if (open) html += '</ul></section>';
        day = e.date; open = true;
        html += '<section class="day"><h2>' + esc(fmtDay(e.date)) + '</h2><ul>';
      }
      html += entryHtml(e);
    });
    if (open) html += '</ul></section>';
    if (more) html += '<p class="more"><button type="button" class="btn" data-act="more">Show more (' + (list.length - S.shown) + ' left)</button></p>';
    return html;
  }

  function accountsHtml() {
    var list = accounts().filter(function (a) { return !S.query || a.name.toLowerCase().indexOf(S.query.toLowerCase()) >= 0; });
    if (!list.length) return '<p class="msg">No accounts match.</p>';
    return '<p class="hint">Net of Done entries per account (In − Out). Tap one to see its entries.</p><ul class="accts">' + list.map(function (a) {
      return '<li><button type="button" data-act="pick" data-acc="' + esc(a.name) + '"><span class="acc">' + esc(a.name) + '</span>' +
        '<span class="n">' + a.n + ' · last ' + esc(fmtDay(a.last)) + (a.pending ? ' · ' + a.pending + ' pending' : '') + '</span>' +
        '<span class="amt ' + (a.net > 0 ? 'in' : a.net < 0 ? 'out' : 'zero') + '">' + esc(money(a.net, true)) + '</span></button></li>';
    }).join('') + '</ul>';
  }

  function renderSync() {
    var b = $('#syncBtn'), txt = '', cls = 'pill', n = box.ops().length;
    if (box.syncing) { txt = n ? 'Saving…' : 'Updating…'; cls += ' busy'; }
    else if (!S.data) txt = '';
    else if (n) { txt = (!online() ? 'Offline · ' : box.lastError ? 'Could not save · ' : '') + n + ' waiting'; cls += ' warn'; }
    else if (!online()) { txt = 'Offline · ' + fmtTime(box.lastSync); cls += ' warn'; }
    else if (S.state === 'error') { txt = 'Could not update · ' + ago(box.lastSync); cls += ' warn'; }
    else txt = 'Updated ' + ago(box.lastSync);
    if (S.data && !canEdit() && txt && !box.syncing) txt += ' · view only';
    b.textContent = txt; b.className = cls; b.hidden = !txt;
  }

  function renderAccount() {
    var who = sheet.email(), d = S.data || {}, n = box.ops().length;
    $('#acct').innerHTML = '<form method="dialog" class="sheet">' +
      (who ? '<p class="meta">Signed in as</p><p><strong>' + esc(who) + '</strong>' + (S.data && !canEdit() ? ' (view only)' : '') + '</p>' : '') +
      (n ? '<p class="meta">' + n + ' change' + (n === 1 ? '' : 's') + ' waiting to be saved to the sheet' +
        (box.lastError ? ' · ' + esc(box.lastError) : '') + '</p>' : '') +
      '<div class="actions">' +
      '<button type="button" class="btn primary" data-act="refresh">' + (n ? 'Save and refresh now' : 'Refresh now') + '</button>' +
      (d.sheetUrl ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(d.sheetUrl) + '">Open the sheet</a>' : '') +
      (who ? '<button type="button" class="btn" data-act="signout">Sign out</button>' : '') +
      '<button type="button" class="btn" data-act="close">Close</button></div>' +
      '<p class="meta">Tab: ' + esc(d.tab || 'Andrew-Cash') + ' · Updated: ' + esc(box.lastSync ? fmtTime(box.lastSync) : 'not yet') + ' · Version ' + VERSION + '</p></form>';
  }

  // ---------- Google sign-in and the sheet's script (shared module) ----------
  var sheet = GoogleSheet.connect({
    clientId: CFG.clientId, scriptUrl: CFG.scriptUrl, storagePrefix: 'lg.gs.',
    onSignIn: function () { if (S.state === 'not_shared' || S.state === 'signin') S.state = 'idle'; refresh(); },
    onReady: function () { if (!sheet.signedIn() && online()) sheet.signIn(); render(); }
  });
  function signedIn() { return sheet.signedIn(); }
  function renderButton() { sheet.renderButton($('#gbtn'), { lang: 'en' }); }

  // ---------- the outbox: changes saved here first, sent to the sheet when there is signal ----------
  var box = OfflineSync.create({
    sheet: sheet, prefix: P,
    canWrite: function () { return !S.data || S.data.canEdit !== false; },
    take: function (res) {
      var canEd = res.canEdit === undefined ? canEdit() : !!res.canEdit;   // write answers don't repeat canEdit
      S.data = { entries: res.entries || [], canEdit: canEd, sheetUrl: res.sheetUrl || (S.data && S.data.sheetUrl) || '', tab: res.tab || '' };
      S.state = 'idle';
      store('data', S.data); changed();
    },
    onAccess: function (code, res) {
      if (code === 'signin') { S.state = 'signin'; sheet.signIn(); }
      else if (code === 'not_shared') {          // access removed: drop the copy
        S.state = 'not_shared'; S.blockedEmail = res.email || '';
        S.data = null; store('data', null);
      } else if (code === 'not_editor') {
        if (S.data) { S.data.canEdit = false; store('data', S.data); }
        toast('You can view the sheet but not edit it. Changes not saved were dropped.');
      }
      changed();
    },
    onStatus: function () { changed(); renderSync(); },
    onError: function (msg, manual) { if (!S.data || manual) S.state = 'error'; if (manual) toast('Could not reach the sheet: ' + msg); },
    onDone: function (manual) {
      if (S.state === 'error' && !box.lastError) S.state = 'idle';
      var before = review.count; review.count = box.review().length;
      if (review.count > before) toast(review.count - before === 1 ? 'A change needs your review' : (review.count - before) + ' changes need your review');
      else if (manual && !box.lastError && S.state === 'idle') toast('Updated');
      changed(); render(); review.dlg.redraw();
    },
    texts: { offline: 'Offline', outdated: 'The sheet script needs updating (deploy gas/ again)' },
    refreshEvery: 5 * 60000, visibleAfter: 60000
  });
  function refresh(manual) {
    if (!CFG.scriptUrl) { render(); return Promise.resolve(); }
    if (!signedIn()) { S.state = 'signin'; render(); sheet.signIn(); return Promise.resolve(); }
    return box.sync(manual);
  }
  function signOut() {
    var n = box.ops().length + box.review().length;
    if (n && !window.confirm(n + ' change' + (n === 1 ? ' is' : 's are') + ' not in the sheet yet and will be lost. Sign out anyway?')) return false;
    sheet.signOut();
    box.clear(); box.forget();
    S.data = null; S.state = 'signin'; store('data', null);   // money: don't leave a copy behind
    changed(); render();
    return true;
  }

  // ---------- making a change ----------
  function findEntry(row) { return entries().filter(function (e) { return String(e.row) === String(row); })[0]; }
  function sameOp(a, b) { return a && b && a.id === b.id; }

  /** Queues an edit (entry = the new values) or a delete (entry = null) of e, merged with its unsent change if any. */
  function change(e, entry) {
    var ops = box.ops().slice(), op = e._op, i = op ? ops.findIndex(function (x) { return sameOp(x, op); }) : -1;
    var waiting = i >= 0 && !box.sending(op);
    if (e._add) {                                   // a new entry not in the sheet yet
      if (waiting && op.action === 'add') {
        if (entry) ops[i] = Object.assign({}, op, { entry: entry }); else ops.splice(i, 1);
        box.set(ops); return;
      }
      if (waiting) {                                // its later change, still waiting: replace it
        ops[i] = Object.assign({}, op, { action: entry ? 'edit' : 'delete', entry: entry || undefined, id: OfflineSync.uid() });
        box.set(ops); return;
      }
      box.add({ action: entry ? 'edit' : 'delete', row: FIRST_ROW, added: e._add, was: wasOf(e), entry: entry || undefined });
      return;
    }
    if (waiting) {                                  // an unsent change of a sheet entry: one change from the sheet's values
      ops[i] = { action: entry ? 'edit' : 'delete', row: op.row, was: op.was, entry: entry || undefined, id: OfflineSync.uid(), ts: Date.now() };
      box.set(ops); return;
    }
    box.add({ action: entry ? 'edit' : 'delete', row: e.row, was: wasOf(e), entry: entry || undefined });
  }

  // ---------- Done toggle ----------
  function toggleDone(row) {
    var e = findEntry(row); if (!e || !canEdit()) return;
    var entry = Object.assign(wasOf(e), { done: !e.done });
    change(e, entry);
    render();
    toast(entry.done ? 'Marked done' : 'Marked pending');
  }

  // ---------- add / edit form ----------
  var dlg = $('#edit'), E = null;   // { row } — row 0 = new entry
  function openEditor(row) {
    if (!canEdit()) return;
    var e = row ? findEntry(row) : null;
    if (row && !e) return;
    var dir = e ? (num(e.out) > 0 ? 'out' : 'in') : load('dir', 'out');
    var amt = e ? (num(e.out) || num(e['in']) || '') : '';
    var done = e ? !!e.done : load('newDone', true);
    E = { row: row || 0 };
    var recent = accounts().slice(0, 8);
    dlg.innerHTML = '<form class="sheet editf" novalidate>' +
      '<h2>' + (e ? (e.draft ? 'Unfinished entry (row 2)' : 'Edit entry') : 'New entry') + '</h2>' +
      '<div class="seg" role="radiogroup" aria-label="Direction">' +
        '<label class="o"><input type="radio" name="dir" value="out"' + (dir === 'out' ? ' checked' : '') + '><span>Out ↑ (Dr)</span></label>' +
        '<label class="i"><input type="radio" name="dir" value="in"' + (dir === 'in' ? ' checked' : '') + '><span>In ↓ (Cr)</span></label></div>' +
      '<div class="two"><label>Amount<input name="amount" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="' + esc(amt) + '"></label>' +
      '<label>Date<input name="date" type="date" value="' + esc(e ? e.date : today()) + '"></label></div>' +
      '<label>Account *<input name="account" list="dl-acc" autocomplete="off" value="' + esc(e ? e.account : '') + '"></label>' +
      (e ? '' : '<div class="chips">' + recent.map(function (a) { return '<button type="button" class="chip" data-act="acc" data-acc="' + esc(a.name) + '">' + esc(a.name) + '</button>'; }).join('') + '</div>') +
      '<label>Notes<input name="notes" autocomplete="off" value="' + esc(e ? e.notes : '') + '"></label>' +
      '<label class="chk"><input type="checkbox" name="done"' + (done ? ' checked' : '') + '> Done (counts in the balance)</label>' +
      '<p class="err" hidden></p>' +
      '<div class="two"><button type="button" class="btn" data-act="edit-cancel">Cancel</button>' +
      '<button type="submit" class="btn primary">' + (e && !e.draft ? 'Save' : 'Add') + '</button></div>' +
      (e ? '<p class="del"><button type="button" class="btn danger" data-act="delete">' + (e.draft ? 'Clear row 2' : 'Delete entry') + '</button></p>' : '') +
      '<datalist id="dl-acc">' + accounts().map(function (a) { return '<option value="' + esc(a.name) + '">'; }).join('') + '</datalist></form>';
    if (e && e.draft) E.draftOnly = true;   // row 2 can only be cleared from here (or finished in the sheet)
    if (E.draftOnly) dlg.querySelector('[type=submit]').hidden = true;
    dlg.showModal();
    if (!e) dlg.querySelector('[name=amount]').focus();
  }
  function formError(msg) { var p = dlg.querySelector('.err'); if (p) { p.textContent = msg || ''; p.hidden = !msg; } }
  function savedToast(what) { toast(what + (online() ? '' : ' · saved on this phone until there is internet')); }

  dlg.addEventListener('close', function () { E = null; });
  dlg.addEventListener('input', function () { formError(''); });
  dlg.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!E || E.draftOnly) return;
    var f = ev.target;
    var raw = f.amount.value.replace(/[$,\s]/g, '');
    var amount = raw === '' ? 0 : Number(raw);
    if (isNaN(amount) || amount < 0) { formError('Write the amount as a number, like 120 or 45.50.'); f.amount.focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date.value)) { formError('Pick a date.'); f.date.focus(); return; }
    var account = f.account.value.trim();
    if (!account) { formError('Write the account.'); f.account.focus(); return; }
    var dir = f.dir.value;
    var entry = { date: f.date.value, account: account, notes: f.notes.value.trim(), out: dir === 'out' && amount ? amount : '',
      'in': dir === 'in' && amount ? amount : '', done: f.done.checked };
    if (E.row) {
      var e = findEntry(E.row);
      if (!e) { formError('This entry is no longer in the list. Close this and open it again.'); return; }
      change(e, entry);
      dlg.close(); savedToast('Saved'); render();
      return;
    }
    store('dir', dir); store('newDone', entry.done);
    box.add({ action: 'add', entry: entry });
    dlg.close(); savedToast('Added');
    S.tab = S.tab === 'accounts' ? 'all' : S.tab; window.scrollTo(0, 0); render();
  });

  function deleteEntry() {
    if (!E || !E.row) return;
    var e = findEntry(E.row); if (!e) return;
    if (!window.confirm((E.draftOnly ? 'Clear the unfinished entry in row 2?' : 'Delete this entry from the sheet?') + '\n' + summary(e))) return;
    var draftOnly = !!E.draftOnly;
    change(e, null);
    dlg.close(); savedToast(draftOnly ? 'Row 2 cleared' : 'Deleted'); render();
  }

  // ---------- changes the sheet refused: the user decides ----------
  var review = { count: box.review().length };
  /** Each field the user changed keeps their value; the others take the sheet's new one. */
  function mergeInto(now, was, mine) {
    var out = wasOf(now);
    ['date', 'account', 'notes', 'out', 'in', 'done'].forEach(function (f) {
      if (String(mine[f] == null ? '' : mine[f]) !== String(was[f] == null ? '' : was[f])) out[f] = mine[f];
    });
    if (num(out.out) && num(out['in'])) { if (num(mine.out)) out['in'] = ''; else out.out = ''; }   // never both
    return out;
  }
  review.dlg = OfflineSync.reviewDialog(box, {
    title: 'Changes to review', close: 'Close',
    hint: 'The sheet was changed while these were waiting on this phone, so they were not made. Choose what to do with each.',
    describe: function (r) {
      var op = r.op;
      var what = op.action === 'add' ? 'New entry' : op.action === 'edit' ? 'Edit' : 'Delete';
      return {
        what: what,
        mine: op.action === 'add' ? summary(op.entry) : op.action === 'edit' ? 'Was: ' + summary(op.was) + '\nYours: ' + summary(op.entry) : summary(op.was),
        reason: r.code === 'changed' ? (r.now ? 'Someone changed this entry in the sheet meanwhile.' : 'This entry is no longer in the sheet.') : r.error,
        now: r.now ? 'The sheet has now: ' + summary(r.now) : ''
      };
    },
    choices: function (r) {
      var op = r.op, now = r.now;
      if (op.action === 'add') return [{ label: 'Try again', primary: true, op: { action: 'add', entry: op.entry } }, { label: 'Discard' }];
      if (!now) return [{ label: 'Discard', primary: true }];
      if (op.action === 'edit') return [
        { label: 'Apply my change to it', primary: true, op: { action: 'edit', row: now.row, was: wasOf(now), entry: mergeInto(now, op.was, op.entry) } },
        { label: 'Keep the sheet\'s' }];
      return [{ label: 'Delete it anyway', primary: true, op: { action: 'delete', row: now.row, was: wasOf(now) } }, { label: 'Keep it' }];
    },
    onChange: function () { review.count = box.review().length; changed(); render(); }
  });

  // ---------- events ----------
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-tab]');
    if (t && !t.closest('dialog')) { S.tab = t.dataset.tab; S.shown = 150; store('tab', S.tab); render(); window.scrollTo(0, 0); return; }
    var a = ev.target.closest('[data-act]'); if (!a) return;
    var act = a.dataset.act;
    if (act === 'done') toggleDone(a.dataset.row);
    else if (act === 'open') openEditor(a.dataset.row);
    else if (act === 'add') openEditor(0);
    else if (act === 'edit-cancel') dlg.close();
    else if (act === 'delete') deleteEntry();
    else if (act === 'review') review.dlg.open();
    else if (act === 'acc') { var inp = dlg.querySelector('[name=account]'); inp.value = a.dataset.acc; dlg.querySelector('[name=notes]').focus(); }
    else if (act === 'pick') { S.account = a.dataset.acc; S.tab = 'all'; store('tab', S.tab); render(); window.scrollTo(0, 0); }
    else if (act === 'more') { S.shown += 300; render(); }
    else if (act === 'switch') { if (signOut()) sheet.signIn(); }
    else if (act === 'refresh') { $('#acct').close(); refresh(true); }
    else if (act === 'signout') { $('#acct').close(); signOut(); }
    else if (act === 'close') $('#acct').close();
  });
  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.body[data-act=open]')) { ev.preventDefault(); openEditor(ev.target.dataset.row); }
  });
  $('#acctBtn').addEventListener('click', function () { renderAccount(); $('#acct').showModal(); });
  $('#syncBtn').addEventListener('click', function () { refresh(true); });
  $('#search').addEventListener('input', function () { S.query = this.value.trim(); S.shown = 150; render(); });
  $('#accountSel').addEventListener('change', function () { S.account = this.value; S.shown = 150; if (S.tab === 'accounts') S.tab = 'all'; render(); });
  window.addEventListener('offline', render);   // coming back online, the outbox syncs by itself

  OfflineSync.registerWorker();
  if (OfflineSync.checkVersion(VERSION, 'lg-')) return;

  render();
  if (S.data || signedIn()) refresh();
  window.__lg = { S: S, box: box, refresh: refresh, entries: entries, version: VERSION };
})();
