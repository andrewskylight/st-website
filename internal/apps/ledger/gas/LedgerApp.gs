/**
 * Ledger app — what the app reads from and writes to a ledger tab: "Andrew-Cash" in the Andrew-Cash sheet,
 * "PHX-Cash" in the PHX-Cash sheet (that project adds PhxApp.gs, which names its tab in lgTabHere_).
 *
 * Sign-in and access come from the shared SheetAccess file next to this one (internal/google-sheet/):
 * only people the sheet is shared with get in; viewers read, the owner and editors write.
 * deploy.js pushes SheetAccess and this file only. The sheet's own script files (Cash, PigLovers, CrewTips,
 * OnEdit, Globals, Stripe, Shared, Test) and its handleEdit trigger are left as they are.
 *
 * The tab is kept exactly as the sheet's own script expects it (see Globals.gs, Shared.gs, OnEdit.gs):
 *   row 1   headers: Date | Account | Notes | Dr-OUT↑ | Cr-IN↓ | Balance | Done
 *   row 2   the blank entry row. Typing a date there makes handleEdit push it down (journalSheet_AddRowTop).
 *   row 3…  entries, newest on top. Balance is a formula: =if(G3=TRUE,F4+E3-D3,F4)
 *           so only rows with Done ticked change the balance.
 * A new entry from the app is written the same way: into row 2, then journalSheet_AddRowTop moves it to row 3
 * and copies the Balance formula. (Script edits do not fire handleEdit, so the app calls it itself.)
 *
 * Actions (owner and editors only), body sent by the app, plus session | idToken:
 *   { action: 'add',    entry: { date: 'yyyy-mm-dd', account, notes, out, in, done } }
 *   { action: 'edit',   row, was: { ...the entry as the app last saw it }, entry: { ...new values } }
 *   { action: 'delete', row, was }
 * An edit or delete is refused with code 'changed' if that row was changed in the sheet meanwhile.
 * Every answer carries the fresh `entries`.
 *
 * The app saves changes on the phone first and sends them in a batch (the shared SheetAccess 'batch' action,
 * see SHEET_APP.ops): the same add / edit / delete, each with an id. A refused edit or delete carries `now`,
 * the entry the sheet has in its place (when one entry is clearly the same one), so the phone can show both.
 *
 * Cash count: a sheet with a "Cash Calcs" tab (PHX-Cash, Andrew-Cash) also gets, in every read,
 *   cash: { denoms: [1, 5, ...], rows: [[count per denomination], ...], totals: [...], total }
 * and the change { action: 'cashSave', counts: [[...], ...] } (the counts, rows from 2, columns B:G; the tab's own
 * formulas in column H and H1 do the totals). A sheet without that tab simply has no Cash count.
 */

var LG_TAB = 'Andrew-Cash';   // the default tab; a project whose ledger is another tab defines lgTabHere_() (PhxApp.gs: 'PHX-Cash')
function lgTab_() { return typeof lgTabHere_ === 'function' ? lgTabHere_() : LG_TAB; }
var LG_BLANK_ROW = 2;      // same as JOURNAL_BLANK_ROW in Globals.gs
var LG_FIRST_ROW = 3;      // same as JOURNAL_FIRST_ROW

// app field -> accepted header names (case-insensitive)
var LG_COLUMNS = {
  date:    ['Date'],
  account: ['Account'],
  notes:   ['Notes'],
  out:     ['Dr-OUT↑', 'Dr-OUT', 'Out'],
  inn:     ['Cr-IN↓', 'Cr-IN', 'In'],
  balance: ['Balance'],
  done:    ['Done']
};

// A project with more than the ledger (PhxApp.gs) defines lgMoreRead_(params, user) -> extra fields for every read,
// lgMoreActions_() -> { name: function (body, user) } and lgMoreOps_() -> { name: function (op, user) } (queued changes,
// like LG_OPS). They are looked up on each call, so file order doesn't matter.
var LG_ACTIONS = {
  add:    function (body) { return saWithLock_(function () { var r = lgAdd_(body.entry); return lgAnswer_({ row: r }); }); },
  edit:   function (body) { return saWithLock_(function () { var r = lgEdit_(body); return lgAnswer_({ row: r }); }); },
  'delete': function (body) { return saWithLock_(function () { lgDelete_(body); return lgAnswer_({}); }); },
  cashSave: function (body) { return saWithLock_(function () { lgCashSave_(body); return { cash: lgCash_() }; }); }
};

var SHEET_APP = {
  sessionProperty: 'LG_SESSION_KEY',
  read: function (params, user) {
    var out = lgAnswer_();
    var cash = lgCash_();
    if (cash) out.cash = cash;
    if (typeof lgMoreRead_ === 'function') saMerge_(out, lgMoreRead_(params, user));
    return out;
  },
  get actions() {
    var all = {}, k, more = typeof lgMoreActions_ === 'function' ? lgMoreActions_() : {};
    for (k in LG_ACTIONS) all[k] = LG_ACTIONS[k];
    for (k in more) all[k] = more[k];
    return all;
  },
  // changes saved on the phone, sent in a batch (SheetAccess saBatch_); the answer is the fresh read
  get ops() {
    var all = {}, k, more = typeof lgMoreOps_ === 'function' ? lgMoreOps_() : {};
    for (k in LG_OPS) all[k] = LG_OPS[k];
    for (k in more) all[k] = more[k];
    return all;
  }
};

var LG_OPS = {
  add:    function (op) { return saWithLock_(function () { lgAdd_(op.entry); return { shifts: [{ at: LG_FIRST_ROW, by: 1 }] }; }); },
  edit:   function (op) {
    return saWithLock_(function () {
      try { lgEdit_(op); } catch (err) {   // someone already made the same change in the sheet: nothing left to do
        var now = err && err.extra && err.extra.now;
        if (!(err.code === 'changed' && now && lgKey_(now) === lgKey_(op.entry))) throw err;
      }
    });
  },
  'delete': function (op) { return saWithLock_(function () { var r = lgDelete_(op); return r ? { shifts: [{ at: r + 1, by: -1 }] } : null; }); },
  cashSave: function (op) { return saWithLock_(function () { lgCashSave_(op); }); }
};

// ---------- setup ----------

/** Run once from the editor (pick lgSetup → Run): asks for permissions and checks the tab. */
function lgSetup() {
  var people = saSetup_();
  lgCols_();
  Logger.log('Cash count: ' + (lgCashTab_() ? 'tab "' + LG_CASH_TAB + '" found' : 'no "' + LG_CASH_TAB + '" tab, so no Cash count in the app'));
  Logger.log('Setup OK. People who can use the app (from the Share list): ' + people.join(', '));
  return people;
}

/** Run from the editor to sign out every phone (each one then needs Google sign-in again). */
function lgSignOutEveryone() { saSignOutEveryone(); }

// ---------- reading ----------

function lgCols_() {
  var sh = saTab_(lgTab_());
  var headers = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0];
  var cols = saColumns_(headers, LG_COLUMNS);   // 0-based
  ['date', 'account', 'notes', 'out', 'inn', 'balance', 'done'].forEach(function (f) {
    if (cols[f] === undefined) throw saErr_('setup', 'Column "' + LG_COLUMNS[f][0] + '" not found in ' + lgTab_());
  });
  return cols;
}

function lgTz_() { return saSpreadsheet_().getSpreadsheetTimeZone(); }

function lgNum_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (typeof v === 'number') return Math.round(v * 100) / 100;
  var n = Number(String(v).replace(/[$,\s]/g, ''));
  return isNaN(n) ? '' : Math.round(n * 100) / 100;
}
function lgBool_(v) { return v === true || /^true$/i.test(String(v)); }

/** One sheet row -> entry (or null when the row is empty). */
function lgEntry_(row, cols, tz, r) {
  var d = row[cols.date], date;
  if (d instanceof Date) date = Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  else date = saClean_(d);
  var e = {
    row: r, date: date, account: saClean_(row[cols.account]), notes: saClean_(row[cols.notes]),
    out: lgNum_(row[cols.out]), 'in': lgNum_(row[cols.inn]), balance: lgNum_(row[cols.balance]), done: lgBool_(row[cols.done])
  };
  if (!e.date && !e.account && !e.notes && e.out === '' && e['in'] === '') return null;
  return e;
}

/** Every entry, top to bottom (newest first), with its sheet row. Row 2 is included only if something was typed there. */
function lgRead_() {
  var sh = saTab_(lgTab_()), cols = lgCols_(), tz = lgTz_();
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var data = sh.getRange(2, 1, n, sh.getLastColumn()).getValues();
  var out = [];
  data.forEach(function (row, i) {
    var e = lgEntry_(row, cols, tz, i + 2);
    if (!e) return;
    if (e.row === LG_BLANK_ROW) e.draft = true;
    out.push(e);
  });
  return out;
}

function lgAnswer_(extra) {
  SpreadsheetApp.flush();
  var out = extra || {};
  out.entries = lgRead_();
  out.tab = lgTab_();
  return out;
}

// ---------- writing ----------

/** The editable fields from the app, checked: { date: Date, dateKey, account, notes, out, in, done }. */
function lgClean_(x) {
  x = x || {};
  var m = String(x.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw saErr_('bad_request', 'Date is required');
  var account = saClean_(x.account).replace(/\s*\n\s*/g, ' ').slice(0, 200);
  if (!account) throw saErr_('bad_request', 'Account is required');
  var out = lgNum_(x.out), inn = lgNum_(x['in']);
  if (out !== '' && out < 0) throw saErr_('bad_request', 'Amounts are positive');
  if (inn !== '' && inn < 0) throw saErr_('bad_request', 'Amounts are positive');
  if (out === 0) out = '';
  if (inn === 0) inn = '';
  if (out !== '' && inn !== '') throw saErr_('bad_request', 'Use Out or In, not both');
  return {
    date: Utilities.parseDate(m[0], lgTz_(), 'yyyy-MM-dd'), dateKey: m[0], account: account,
    notes: saClean_(x.notes).replace(/\s*\n\s*/g, ' ').slice(0, 1000),
    out: out, 'in': inn, done: !!x.done
  };
}

/** Writes the entry's cells into a row. Only the cells that differ from `now` (when given) are written. */
function lgWrite_(sh, cols, r, e, now) {
  var set = function (f, key, v) {
    if (now && lgSame_(now[key], key === 'date' ? e.dateKey : e[key])) return;
    sh.getRange(r, cols[f] + 1).setValue(v);
  };
  set('date', 'date', e.date);
  set('account', 'account', e.account);
  set('notes', 'notes', e.notes);
  set('out', 'out', e.out);
  set('inn', 'in', e['in']);
  set('done', 'done', e.done);
}
function lgSame_(a, b) { return String(a === undefined ? '' : a) === String(b === undefined ? '' : b); }

/** Adds a new entry at the top, the same way the sheet does when someone types into row 2. Returns its row (3). */
function lgAdd_(x) {
  var e = lgClean_(x);
  var sh = saTab_(lgTab_()), cols = lgCols_();
  var blank = lgEntry_(sh.getRange(LG_BLANK_ROW, 1, 1, sh.getLastColumn()).getValues()[0], cols, lgTz_(), LG_BLANK_ROW);
  if (blank) throw saErr_('busy', 'Row ' + LG_BLANK_ROW + ' of the sheet has an unfinished entry. Finish or clear it in the sheet first.');
  lgWrite_(sh, cols, LG_BLANK_ROW, e, null);
  lgAddRowTop_();
  return LG_FIRST_ROW;
}

/** The sheet's own journalSheet_AddRowTop (Shared.gs) when it is there, so both always behave the same. */
function lgAddRowTop_() {
  if (typeof journalSheet_AddRowTop === 'function') { journalSheet_AddRowTop(lgTab_()); return; }
  var sh = saTab_(lgTab_());
  sh.insertRowBefore(LG_BLANK_ROW);
  sh.getRange('F4').copyTo(sh.getRange('F3'), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
}

/** The entry the app means: same row and same values, else the only row with those values. */
function lgFind_(row, was) {
  var key = lgKey_(was), all = lgRead_(), hit = null;
  all.forEach(function (e) { if (!hit && e.row === Number(row) && lgKey_(e) === key) hit = e; });
  if (!hit) {
    var same = all.filter(function (e) { return lgKey_(e) === key; });
    if (same.length === 1) hit = same[0];
  }
  if (!hit) throw saErr_('changed', 'This entry was changed or removed in the sheet', { now: lgLikely_(all, row, was) });
  return hit;
}

/** The entry that is most likely the one the app saw before someone changed it in the sheet: the only one
 *  with at least 4 of its 6 values unchanged (the one in the same row wins a tie), else null. */
function lgLikely_(all, row, was) {
  var w = JSON.parse(lgKey_(was));
  var close = all.filter(function (e) {
    if (e.draft) return false;
    var k = JSON.parse(lgKey_(e)), same = 0;
    for (var i = 0; i < k.length; i++) if (k[i] === w[i]) same++;
    return same >= 4;
  });
  if (close.length === 1) return close[0];
  var at = close.filter(function (e) { return e.row === Number(row); });
  return at.length === 1 ? at[0] : null;
}
function lgKey_(e) {
  e = e || {};
  return JSON.stringify([String(e.date || ''), saClean_(e.account), saClean_(e.notes), lgNum_(e.out), lgNum_(e['in']), lgBool_(e.done)]);
}

function lgEdit_(body) {
  var e = lgClean_(body.entry);
  var cur = lgFind_(body.row, body.was);
  var sh = saTab_(lgTab_()), cols = lgCols_();
  lgWrite_(sh, cols, cur.row, e, cur);
  return cur.row;
}

/** Deletes an entry's row and mends the Balance formula of the row above, which pointed at it.
 *  Returns the row deleted (0 when only the unfinished entry in row 2 was cleared). */
function lgDelete_(body) {
  var cur = lgFind_(body.row, body.was);
  var sh = saTab_(lgTab_()), cols = lgCols_();
  if (cur.row === LG_BLANK_ROW) {   // an unfinished entry in the entry row: just clear what was typed
    ['date', 'account', 'notes', 'out', 'inn'].forEach(function (f) { sh.getRange(LG_BLANK_ROW, cols[f] + 1).setValue(''); });
    sh.getRange(LG_BLANK_ROW, cols.done + 1).setValue(false);
    return 0;
  }
  sh.deleteRow(cur.row);
  var above = cur.row - 1;
  if (above >= LG_FIRST_ROW) sh.getRange(above, cols.balance + 1).setFormula(lgBalanceFormula_(cols, above));
  return cur.row;
}

/** =if(G3=TRUE,F4+E3-D3,F4) for row 3, with the columns wherever they are now. */
function lgBalanceFormula_(cols, r) {
  var L = function (c) { var s = ''; c += 1; while (c > 0) { var m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
  var F = L(cols.balance), G = L(cols.done), E = L(cols.inn), D = L(cols.out);
  return '=if(' + G + r + '=TRUE,' + F + (r + 1) + '+' + E + r + '-' + D + r + ',' + F + (r + 1) + ')';
}

// ---------- Cash count (the "Cash Calcs" tab, when the sheet has one) ----------

var LG_CASH_TAB = 'Cash Calcs';
var LG_CASH_MAX_ROWS = 40;

function lgCashTab_() { return saSpreadsheet_().getSheetByName(LG_CASH_TAB); }

/** The rows of the count: from row 2 down to the last row with a total formula in column H. */
function lgCashRows_(sh) {
  var f = sh.getRange(2, 8, LG_CASH_MAX_ROWS - 1, 1).getFormulas(), n = 0;
  for (var i = 0; i < f.length; i++) if (f[i][0]) n = i + 1;
  return n;
}

/** The count as the sheet has it, or null when the sheet has no Cash Calcs tab. */
function lgCash_() {
  var sh = lgCashTab_();
  if (!sh) return null;
  var head = sh.getRange(1, 2, 1, 7).getValues()[0];
  var n = lgCashRows_(sh);
  var grid = n ? sh.getRange(2, 2, n, 7).getValues() : [];
  return {
    denoms: head.slice(0, 6).map(lgNum_), total: lgNum_(head[6]),
    rows: grid.map(function (r) { return r.slice(0, 6).map(lgNum_); }),
    totals: grid.map(function (r) { return lgNum_(r[6]); })
  };
}

function lgCashSave_(body) {
  var sh = saTab_(LG_CASH_TAB);
  var n = lgCashRows_(sh);
  var counts = Array.isArray(body.counts) ? body.counts : [];
  if (!n) throw saErr_('setup', 'No count rows in ' + LG_CASH_TAB);
  if (counts.length > n) throw saErr_('bad_request', 'Too many rows');
  var out = [];
  for (var i = 0; i < n; i++) {
    var r = counts[i] || [], row = [];
    for (var j = 0; j < 6; j++) {
      var c = lgNum_(r[j]);
      if (c !== '' && c < 0) throw saErr_('bad_request', 'A count cannot be negative');
      row.push(c === 0 ? '' : c);
    }
    out.push(row);
  }
  sh.getRange(2, 2, n, 6).setValues(out);
  SpreadsheetApp.flush();
}
