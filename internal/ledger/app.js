/* Ledger — a phone-friendly view of the "Andrew-Cash" tab of the Andrew-Cash Google Sheet.
 * Editors can add entries, tick Done, edit and delete; every change is made in the sheet itself, the same way
 * the sheet's own script does it (see gas/LedgerApp.gs). The last copy is kept in localStorage for offline viewing.
 * Signing in and talking to the sheet's script is done by the shared ../google-sheet/google-sheet.js. */
(function () {
  'use strict';

  var VERSION = '1.0.0';
  var CFG = window.APP_CONFIG || {};
  var P = 'lg.';   // localStorage prefix (google-sheet.js uses lg.gs.)

  // ---------- storage ----------
  function load(k, d) { try { var v = localStorage.getItem(P + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function store(k, v) { try { if (v === null) localStorage.removeItem(P + k); else localStorage.setItem(P + k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } }

  var S = {
    data: load('data', null),          // { entries, canEdit, sheetUrl, tab }
    lastSync: load('lastSync', 0),
    tab: load('tab', 'all'),           // all | pending | accounts
    account: '',                       // account filter ('' = all)
    query: '',
    shown: 150,                        // entries drawn (more on "Show more")
    state: 'idle',                     // idle | syncing | signin | not_shared | error
    lastError: '', blockedEmail: '', saving: false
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
  function entries() { return (S.data && S.data.entries) || []; }
  function canEdit() { return !!(S.data && S.data.canEdit); }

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
      else main.innerHTML = '<p class="msg">' + esc(S.state === 'error' ? 'Could not load: ' + S.lastError : 'Loading…') + '</p>';
      return;
    }

    renderSummary();
    renderFilters();
    document.querySelectorAll('#tabs [data-tab]').forEach(function (b) {
      var on = b.dataset.tab === S.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on);
    });

    var html = '';
    if (S.state === 'signin') html += '<div class="banner"><span>Sign in to update · copy from ' + esc(fmtTime(S.lastSync)) + '</span><div id="gbtn"></div></div>';
    var draft = entries().filter(function (e) { return e.draft; })[0];
    if (draft) html += '<div class="banner warn"><span>Row 2 of the sheet has an unfinished entry (' + esc([draft.account, draft.notes].filter(Boolean).join(' · ') || 'no account') +
      '). New entries can be added once it is finished or cleared.</span>' + (canEdit() ? '<button type="button" class="btn small" data-act="open" data-row="2">Open</button>' : '') + '</div>';

    html += S.tab === 'accounts' ? accountsHtml() : listHtml();
    main.innerHTML = html;
    if (S.state === 'signin') renderButton();
  }

  function renderSummary() {
    var es = entries().filter(function (e) { return !e.draft; });
    var top = es[0], bal = top ? num(top.balance) : 0;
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
    return '<li class="entry' + (e.done ? '' : ' pending') + (e.draft ? ' draft' : '') + '" data-row="' + e.row + '">' +
      (ed && !e.draft ? '<button type="button" class="done' + (e.done ? ' on' : '') + '" data-act="done" data-row="' + e.row + '" aria-label="' +
        (e.done ? 'Done. Tap to mark pending' : 'Pending. Tap to mark done') + '" aria-pressed="' + e.done + '">' + '</button>'
        : '<span class="done ro' + (e.done ? ' on' : '') + '" aria-label="' + (e.done ? 'Done' : 'Pending') + '">' + '</span>') +
      '<div class="body"' + (ed ? ' data-act="open" data-row="' + e.row + '" role="button" tabindex="0"' : '') + '>' +
        '<div class="l1"><span class="acc">' + esc(e.account || '—') + '</span><span class="amt ' + cls + '">' + (amt ? esc(money(amt, true)) : '$0') + '</span></div>' +
        '<div class="l2"><span class="notes">' + esc(e.notes) + (e.done ? '' : (e.notes ? ' · ' : '') + '<em>pending</em>') + '</span>' +
        (e.balance !== '' && !e.draft ? '<span class="run">' + esc(money(e.balance)) + '</span>' : '') + '</div>' +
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
    var b = $('#syncBtn'), txt = '', cls = 'pill';
    if (S.saving) { txt = 'Saving…'; cls += ' busy'; }
    else if (S.state === 'syncing') { txt = 'Updating…'; cls += ' busy'; }
    else if (!S.data) txt = '';
    else if (!online()) { txt = 'Offline · ' + fmtTime(S.lastSync); cls += ' warn'; }
    else if (S.state === 'error') { txt = 'Could not update · ' + ago(S.lastSync); cls += ' warn'; }
    else txt = 'Updated ' + ago(S.lastSync);
    if (S.data && !canEdit() && txt && !S.saving) txt += ' · view only';
    b.textContent = txt; b.className = cls; b.hidden = !txt;
  }

  function renderAccount() {
    var who = sheet.email(), d = S.data || {};
    $('#acct').innerHTML = '<form method="dialog" class="sheet">' +
      (who ? '<p class="meta">Signed in as</p><p><strong>' + esc(who) + '</strong>' + (S.data && !canEdit() ? ' (view only)' : '') + '</p>' : '') +
      '<div class="actions">' +
      '<button type="button" class="btn primary" data-act="refresh">Refresh now</button>' +
      (d.sheetUrl ? '<a class="btn" target="_blank" rel="noopener" href="' + esc(d.sheetUrl) + '">Open the sheet</a>' : '') +
      (who ? '<button type="button" class="btn" data-act="signout">Sign out</button>' : '') +
      '<button type="button" class="btn" data-act="close">Close</button></div>' +
      '<p class="meta">Tab: ' + esc(d.tab || 'Andrew-Cash') + ' · Updated: ' + esc(S.lastSync ? fmtTime(S.lastSync) : 'not yet') + ' · Version ' + VERSION + '</p></form>';
  }

  // ---------- Google sign-in and the sheet's script (shared module) ----------
  var sheet = GoogleSheet.connect({
    clientId: CFG.clientId, scriptUrl: CFG.scriptUrl, storagePrefix: 'lg.gs.',
    onSignIn: function () { if (S.state === 'not_shared' || S.state === 'signin') S.state = 'idle'; refresh(); },
    onReady: function () { if (!sheet.signedIn() && online()) sheet.signIn(); render(); }
  });
  function signedIn() { return sheet.signedIn(); }
  function renderButton() { sheet.renderButton($('#gbtn'), { lang: 'en' }); }
  function signOut() {
    sheet.signOut();
    S.data = null; S.lastSync = 0; S.state = 'signin'; store('data', null); store('lastSync', 0);   // money: don't leave a copy behind
    render();
  }

  // ---------- loading ----------
  var inflight = null;
  function take(res) {
    var canEd = res.canEdit === undefined ? canEdit() : !!res.canEdit;   // write answers don't repeat canEdit
    S.data = { entries: res.entries || [], canEdit: canEd, sheetUrl: res.sheetUrl || (S.data && S.data.sheetUrl) || '', tab: res.tab || '' };
    S.lastSync = Date.now(); S.state = 'idle'; S.lastError = '';
    store('data', S.data); store('lastSync', S.lastSync);
  }
  function refresh(force) {
    if (!CFG.scriptUrl) { render(); return null; }
    if (inflight) return inflight;
    if (!online()) { render(); return null; }
    if (!signedIn()) { S.state = 'signin'; render(); sheet.signIn(); return null; }
    S.state = 'syncing'; renderSync();
    inflight = sheet.read()
      .then(function (res) {
        if (res.ok) { take(res); if (force) toast('Updated'); }
        else if (res.code === 'not_shared') {
          S.state = 'not_shared'; S.blockedEmail = res.email || '';
          S.data = null; S.lastSync = 0; store('data', null); store('lastSync', 0);   // access removed: drop the copy
        } else if (res.code === 'signin') { S.state = 'signin'; sheet.signIn(); }
        else { S.state = 'error'; S.lastError = res.error || 'error'; }
      })
      .catch(function (e) { S.state = online() ? 'error' : 'idle'; S.lastError = String(e && e.message || e); })
      .then(function () { inflight = null; render(); });
    return inflight;
  }

  /** Sends one change to the sheet. The answer carries the whole fresh list. Resolves to null or an error message. */
  function save(body) {
    if (!online()) return Promise.resolve('Changes need internet.');
    if (!signedIn()) { refresh(); return Promise.resolve('Sign in again, then retry.'); }
    S.saving = true; renderSync();
    return sheet.write(body).then(function (res) {
      if (res.ok) { take(res); return null; }
      if (res.code === 'changed') { refresh(); return 'This entry was changed in the sheet meanwhile. The list is updated: check it and try again.'; }
      if (res.code === 'not_editor') { if (S.data) { S.data.canEdit = false; store('data', S.data); } return 'You can view the sheet but not edit it.'; }
      if (res.code === 'busy') { refresh(); return res.error; }
      if (res.code === 'not_shared' || res.code === 'signin') { refresh(); return 'Sign in again, then retry.'; }
      return res.error || 'Could not save. Try again.';
    }).catch(function () { return 'Could not reach the sheet. Try again.'; })
      .then(function (err) { S.saving = false; render(); return err; });
  }

  function findEntry(row) { return entries().filter(function (e) { return e.row === row; })[0]; }
  function wasOf(e) { return { date: e.date, account: e.account, notes: e.notes, out: e.out, 'in': e['in'], done: e.done }; }

  // ---------- Done toggle ----------
  function toggleDone(row, btn) {
    var e = findEntry(row); if (!e || S.saving) return;
    if (!online()) { toast('Changes need internet.'); return; }
    var was = wasOf(e), entry = Object.assign({}, was, { done: !e.done });
    e.done = !e.done; render();                                    // show it at once; the sheet's answer replaces it
    save({ action: 'edit', row: row, was: was, entry: entry }).then(function (err) {
      if (err) { toast(err); if (findEntry(row) === e) { e.done = was.done; render(); } }
      else toast(entry.done ? 'Marked done' : 'Marked pending');
    });
  }

  // ---------- add / edit form ----------
  var dlg = $('#edit'), E = null;   // { row, was } — row 0 = new entry
  function openEditor(row) {
    if (!canEdit()) return;
    if (!online()) { toast('Adding and editing need internet.'); return; }
    var e = row ? findEntry(row) : null;
    if (row && !e) return;
    var dir = e ? (num(e.out) > 0 ? 'out' : 'in') : load('dir', 'out');
    var amt = e ? (num(e.out) || num(e['in']) || '') : '';
    var done = e ? !!e.done : load('newDone', true);
    E = { row: row || 0, was: e ? wasOf(e) : null };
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
  function busy(on) { dlg.querySelectorAll('button').forEach(function (b) { b.disabled = on; }); }

  dlg.addEventListener('close', function () { E = null; });
  dlg.addEventListener('input', function () { formError(''); });
  dlg.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!E || E.draftOnly || S.saving) return;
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
    var body = E.row ? { action: 'edit', row: E.row, was: E.was, entry: entry } : { action: 'add', entry: entry };
    if (!E.row) { store('dir', dir); store('newDone', entry.done); }
    busy(true); formError('');
    save(body).then(function (err) {
      busy(false);
      if (err) { formError(err); return; }
      var added = !body.row; dlg.close();
      toast(added ? 'Added to the sheet' : 'Saved to the sheet');
      if (added) { S.tab = S.tab === 'accounts' ? 'all' : S.tab; window.scrollTo(0, 0); render(); }
    });
  });

  function deleteEntry() {
    if (!E || !E.row || S.saving) return;
    var e = findEntry(E.row);
    var what = e ? [fmtDay(e.date), e.account, money(amountOf(e), true)].join(' · ') : '';
    if (!window.confirm((E.draftOnly ? 'Clear the unfinished entry in row 2?' : 'Delete this entry from the sheet?') + '\n' + what)) return;
    var draftOnly = !!E.draftOnly;
    busy(true);
    save({ action: 'delete', row: E.row, was: E.was }).then(function (err) {
      busy(false);
      if (err) { formError(err); return; }
      dlg.close(); toast(draftOnly ? 'Row 2 cleared' : 'Deleted from the sheet');
    });
  }

  // ---------- events ----------
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-tab]');
    if (t && !t.closest('dialog')) { S.tab = t.dataset.tab; S.shown = 150; store('tab', S.tab); render(); window.scrollTo(0, 0); return; }
    var a = ev.target.closest('[data-act]'); if (!a) return;
    var act = a.dataset.act;
    if (act === 'done') toggleDone(Number(a.dataset.row), a);
    else if (act === 'open') openEditor(Number(a.dataset.row));
    else if (act === 'add') openEditor(0);
    else if (act === 'edit-cancel') dlg.close();
    else if (act === 'delete') deleteEntry();
    else if (act === 'acc') { var inp = dlg.querySelector('[name=account]'); inp.value = a.dataset.acc; dlg.querySelector('[name=notes]').focus(); }
    else if (act === 'pick') { S.account = a.dataset.acc; S.tab = 'all'; store('tab', S.tab); render(); window.scrollTo(0, 0); }
    else if (act === 'more') { S.shown += 300; render(); }
    else if (act === 'switch') { signOut(); sheet.signIn(); }
    else if (act === 'refresh') { $('#acct').close(); refresh(true); }
    else if (act === 'signout') { $('#acct').close(); signOut(); }
    else if (act === 'close') $('#acct').close();
  });
  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.body[data-act=open]')) { ev.preventDefault(); openEditor(Number(ev.target.dataset.row)); }
  });
  $('#acctBtn').addEventListener('click', function () { renderAccount(); $('#acct').showModal(); });
  $('#syncBtn').addEventListener('click', function () { refresh(true); });
  $('#search').addEventListener('input', function () { S.query = this.value.trim(); S.shown = 150; render(); });
  $('#accountSel').addEventListener('change', function () { S.account = this.value; S.shown = 150; if (S.tab === 'accounts') S.tab = 'all'; render(); });
  window.addEventListener('online', function () { refresh(); });
  window.addEventListener('offline', render);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && Date.now() - S.lastSync > 60000) refresh();
  });

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});

  render();
  if (S.data || signedIn()) refresh();
})();
