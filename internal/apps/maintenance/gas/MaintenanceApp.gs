/**
 * Maintenance app — data endpoint for the "Maintenance" sheet.
 * Reads everything (doGet). People who can edit the sheet can also, from the app (doPost):
 * reorder the items of a Current section, add a new item to a section, edit an item, mark an
 * item completed (its row moves from Current to the top of Log, with the day it was done), log
 * progress on an item (an entry at the top of Log, the item stays in Current), and log work that was
 * never a Current item (an entry at the top of Log only).
 *
 * Signing in, sessions, "only people the sheet is shared with" and the web endpoint itself come from
 * the shared SheetAccess.gs (internal/google-sheet/). This file only has what is special to Maintenance:
 * SHEET_APP below says what the app reads and which writes it can make.
 * deploy.js pushes both files to the sheet's Apps Script project (see SETUP.md).
 *
 * Who can read: exactly the people the sheet is shared with (owner, editors,
 * commenters, viewers). Manage that with the sheet's Share button.
 * Who can reorder, add, edit, complete and log progress: the owner and editors only (people who could change the
 * sheet themselves). Every change is made to the actual rows of the Current tab.
 * To sign out every phone at once, run `maSignOutEveryone` from the editor.
 *
 * Sheet format (kept as is):
 *   Current — row 1 = headers. A row with text in column A and neither Desc-ENG nor Desc-SPA is a
 *             section title ("Monitor", "Current Items" ...). Rows below it are items.
 *   Log     — row 1 = headers, one completed item per row.
 *   Translations — ENG | ESP.
 * Columns are found by header name, so adding or moving columns is safe.
 */

var MA_TABS = { current: 'Current', log: 'Log', translations: 'Translations' };

// app field -> accepted header names (case-insensitive)
var MA_COLUMNS = {
  type:      ['Type'],
  system:    ['System'],
  component: ['Component'],
  loc:       ['Loc', 'Location'],
  eng:       ['Desc-ENG', 'Description'],
  spa:       ['Desc-SPA'],
  added:     ['Date-Add', 'Date Added'],
  done:      ['Date-Comp', 'Date Completed'],
  people:    ['Ppl', 'People'],
  parts:     ['Parts?', 'Parts']
};

/**
 * What the shared SheetAccess.gs serves for this app.
 * read: every load gets { current, log, translations } (plus ok, user, canEdit, session, sheetUrl).
 * actions (editors only), body sent by the app, plus session | idToken:
 *   { action: 'reorder', title, titleRow, order: [{ row, eng, spa }, ...] }
 *       `order` is every item of that section in its new order, each named by the sheet row and
 *       description the app last saw, so a sheet edited in the meantime is noticed instead of scrambled.
 *   An item needs Desc-ENG or Desc-SPA (either is enough); items are told apart by maKey_.
 *   { action: 'add', title, titleRow, item: { eng, spa, system, component, loc, people, parts } }
 *       adds a row at the end of that section, with today's Date-Add.
 *   { action: 'edit', row, was: { ...the item as the app last saw it }, item: { ...new values } }
 *       refused with code 'changed' if someone changed that item in the sheet in the meantime.
 *   { action: 'complete', row, was: { ...the item as the app last saw it }, date: 'yyyy-mm-dd' }
 *       moves the item to the top of Log with that Date-Comp (the app sends today unless another day
 *       was picked). Refused with code 'changed' like an edit. Answers with the new `log` too.
 *   { action: 'progress', row, was, date: 'yyyy-mm-dd', note }
 *       progress without finishing: like 'complete', but the item stays in Current and the Log entry's
 *       descriptions are "note #item" (Desc-ENG and, if the item has one, Desc-SPA).
 *   complete and progress may also carry people: 'who did it', written to the Log entry's People instead of
 *       the item's (the item itself keeps its people). Left out, the Log entry gets the item's people.
 * Each write answers with the new `current` too.
 *
 * The app saves changes on the phone first and sends them in a batch (the shared SheetAccess 'batch' action,
 * see SHEET_APP.ops): the same reorder / add / edit / complete / progress, each with an id, plus two that exist
 * only as ops:
 *   { action: 'delete', row, was }            deletes a Current item's row (refused like an edit if it changed)
 *   { action: 'logEdit', logRow, was, item }  changes a Log row. was / item: eng, spa, system, component, loc,
 *       people, done (as the app read them); item.date = 'yyyy-mm-dd' sets a new Date-Comp (no future days).
 *       The Log row is `logRow`, not `row`, so Current inserts and deletes earlier in the batch don't move it;
 *       a Log row inserted earlier in the same batch (complete / progress / logAdd) does, see MA_LOG_INSERTS.
 *   { action: 'logAdd', item: { eng, spa, system, component, loc, people }, date: 'yyyy-mm-dd' }
 *       work done that was never on the Current tab: a new entry at the top of Log with that Date-Comp
 *       (no future days). Current is not touched. Nothing in the sheet can make it stale, so it is never 'changed'.
 * A refused one carries `now` (the item as the sheet has it now) or `gone`, and the phone asks its user what to do with it.
 */
var SHEET_APP = {
  sessionProperty: 'MA_SESSION_KEY',   // kept from before the split, so phones stay signed in
  read: function () {
    return { current: maReadCurrent_(), log: maReadLog_(), translations: maReadTranslations_() };
  },
  actions: {
    reorder: function (body) { return { rows: maReorder_(body), current: maReadCurrent_() }; },
    add: function (body) { return { row: maAdd_(body), current: maReadCurrent_() }; },
    edit: function (body) { return { row: maEdit_(body), current: maReadCurrent_() }; },
    complete: function (body) { maComplete_(body); return { current: maReadCurrent_(), log: maReadLog_() }; },
    progress: function (body) { maProgress_(body); return { current: maReadCurrent_(), log: maReadLog_() }; },
    logAdd: function (body) { maLogAdd_(body); return { current: maReadCurrent_(), log: maReadLog_() }; }
  },
  // changes saved on the phone, sent in a batch (SheetAccess saBatch_); the answer is the fresh read
  ops: {
    reorder: function (op) { maReorder_(op); },
    add: function (op) { return { shifts: [{ at: maAdd_(op), by: 1 }] }; },
    edit: function (op) {
      try { maEdit_(op); } catch (err) {   // someone already made the same change in the sheet: nothing left to do
        var now = err && err.extra && err.extra.now;
        if (!(err.code === 'changed' && now && maSameItem_(now, op.item))) throw err;
      }
    },
    complete: function (op) { return { shifts: [{ at: maComplete_(op) + 1, by: -1 }] }; },
    progress: function (op) { maProgress_(op); },
    logAdd: function (op) { maLogAdd_(op); },   // a Log row only: Current rows don't move
    'delete': function (op) { return { shifts: [{ at: maDelete_(op) + 1, by: -1 }] }; },
    logEdit: function (op) {
      try { maLogEdit_(op); } catch (err) {   // someone already made the same change in the sheet: nothing left to do
        var now = err && err.extra && err.extra.now;
        if (!(err.code === 'changed' && now && maSameLog_(now, maLogTarget_(now, op.item)))) throw err;
      }
    }
  }
};

// ---------- setup ----------

/** Run once from the editor: asks for permissions and checks the configuration. */
function maSetup() {
  var list = saSetup_();
  maReadCurrent_(); maReadLog_(); maReadTranslations_();
  Logger.log('Setup OK. People who can use the app: ' + list.join(', '));
  return list;
}

/** Run from the editor to sign out every phone (each one then needs Google sign-in again). */
function maSignOutEveryone() { saSignOutEveryone(); }

// ---------- reading ----------

function maColumns_(headers) { return saColumns_(headers, MA_COLUMNS); }

function maItem_(row, cols) {
  var it = {};
  ['system', 'component', 'loc', 'eng', 'spa', 'added', 'done', 'people'].forEach(function (f) {
    if (cols[f] !== undefined) { var v = saClean_(row[cols[f]]); if (v) it[f] = v; }
  });
  if (cols.parts !== undefined && /^(y|yes|si|sí|x|true)$/i.test(saClean_(row[cols.parts]))) it.parts = true;
  return it;
}

/** What names an item besides its row: Desc-ENG, or for a Spanish-only item its Desc-SPA. */
function maKey_(it) { return it && it.eng ? 'en:' + it.eng : 'es:' + ((it && it.spa) || ''); }

/** Sections in sheet order: [{title, row, items:[{..., row}]}]. `row` is the 1-based sheet row (0 = no title row). */
function maReadCurrent_() {
  var g = saGrid_(MA_TABS.current);
  var cols = maColumns_(g[0] || []);
  if (cols.eng === undefined) throw saErr_('setup', 'Column "Desc-ENG" not found in ' + MA_TABS.current);
  var sections = [], cur = null;
  for (var r = 1; r < g.length; r++) {
    var row = g[r];
    var desc = saClean_(row[cols.eng]) || (cols.spa !== undefined ? saClean_(row[cols.spa]) : '');
    if (!desc) {                      // no description in either language: a section title (or a blank row)
      var title = '';
      for (var c = 0; c < row.length && !title; c++) title = saClean_(row[c]);
      if (title) { cur = { title: title, row: r + 1, items: [] }; sections.push(cur); }
      continue;                       // blank row: nothing to show
    }
    if (!cur) { cur = { title: '', row: 0, items: [] }; sections.push(cur); }   // items before any title
    var it = maItem_(row, cols);
    it.row = r + 1;
    cur.items.push(it);
  }
  return sections;
}

// ---------- reordering ----------

/**
 * Moves the rows of one Current section into the order asked for, using Sheet.moveRows so each
 * row keeps all its cells, formatting and notes. Only rows inside that section move; title rows,
 * blank rows and other sections stay put. Returns the new sheet row of each item, in `order`'s order.
 */
function maReorder_(req) {
  var order = req.order;
  if (!Array.isArray(order) || !order.length || order.length > 500) throw saErr_('bad_request', 'No order');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = saTab_(MA_TABS.current);
    var sec = maFindSection_(maReadCurrent_(), saClean_(req.title), Number(req.titleRow) || 0);
    if (!sec || sec.items.length !== order.length) throw saErr_('changed', 'The sheet changed');
    // match each requested item to a row of the section: same row and text, else the only row with that text
    var used = {}, target = order.map(function (o) {
      var key = maKey_({ eng: saClean_(o && o.eng), spa: saClean_(o && o.spa) }), row = Number(o && o.row), hit = -1;
      sec.items.forEach(function (it, i) { if (hit < 0 && !used[i] && it.row === row && maKey_(it) === key) hit = i; });
      if (hit < 0) {
        var same = [];
        sec.items.forEach(function (it, i) { if (!used[i] && maKey_(it) === key) same.push(i); });
        if (same.length === 1) hit = same[0];
      }
      if (hit < 0) throw saErr_('changed', 'The sheet changed');
      used[hit] = true;
      return hit;
    });
    var rowOf = sec.items.map(function (it) { return it.row; });
    var nextAfter = function (r) {     // the item row that follows sheet row r (or -1)
      var best = -1;
      rowOf.forEach(function (x, i) { if (x > r && (best < 0 || x < rowOf[best])) best = i; });
      return best;
    };
    for (var k = 0; k < target.length; k++) {
      var id = target[k], dest;
      if (k === 0) {
        var first = nextAfter(0);
        if (first === id) continue;
        dest = rowOf[first];                                  // put it before the section's first item
      } else {
        var prev = target[k - 1];
        if (nextAfter(rowOf[prev]) === id) continue;
        dest = rowOf[prev] + 1;                               // put it right below the previous one
      }
      var src = rowOf[id];
      sh.moveRows(sh.getRange(src, 1), dest);
      rowOf = rowOf.map(function (x, i) {                    // where every item row is now
        if (i === id) return src < dest ? dest - 1 : dest;
        if (src < dest && x > src && x < dest) return x - 1;
        if (src > dest && x >= dest && x < src) return x + 1;
        return x;
      });
    }
    SpreadsheetApp.flush();
    return target.map(function (i) { return rowOf[i]; });
  } finally { lock.releaseLock(); }
}

/** The section with this title; if several share it, the one whose title is on titleRow. */
function maFindSection_(sections, title, titleRow) {
  var same = sections.filter(function (s) { return s.title === title; });
  if (same.length === 1) return same[0];
  for (var i = 0; i < same.length; i++) if (same[i].row === titleRow) return same[i];
  return null;
}

// ---------- adding and editing ----------

var MA_EDIT_FIELDS = ['eng', 'spa', 'system', 'component', 'loc', 'people', 'parts'];

/** The editable fields of an item from the app, cleaned: strings (max 1000 chars) and parts as true/false. */
function maCleanItem_(x) {
  x = x || {};
  var it = {};
  MA_EDIT_FIELDS.forEach(function (f) {
    it[f] = f === 'parts' ? !!x.parts : saClean_(x[f]).replace(/\s*\n\s*/g, ' ').slice(0, 1000);
  });
  return it;
}

/** Adds a row at the end of a Current section (right under its title if it has no items). Returns its sheet row. */
function maAdd_(req) {
  var it = maCleanItem_(req.item);
  if (!it.eng && !it.spa) throw saErr_('bad_request', 'Desc-ENG or Desc-SPA is required');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = saTab_(MA_TABS.current);
    var cols = maColumns_(saGrid_(MA_TABS.current)[0] || []);
    var sec = maFindSection_(maReadCurrent_(), saClean_(req.title), Number(req.titleRow) || 0);
    if (!sec) throw saErr_('changed', 'The sheet changed');
    var after = sec.items.length ? sec.items[sec.items.length - 1].row : sec.row;
    if (!after) after = 1;                                    // untitled items at the top: right under the headers
    sh.insertRowAfter(after);
    var row = after + 1;
    MA_EDIT_FIELDS.forEach(function (f) {
      if (cols[f] === undefined) return;
      var v = f === 'parts' ? (it.parts ? 'y' : '') : it[f];
      if (v !== '') sh.getRange(row, cols[f] + 1).setValue(v);
    });
    if (cols.added !== undefined) {
      var ss = saSpreadsheet_();
      sh.getRange(row, cols.added + 1).setValue(Utilities.formatDate(new Date(Date.now()), ss.getSpreadsheetTimeZone(), 'MM/dd/yy'));
    }
    SpreadsheetApp.flush();
    return row;
  } finally { lock.releaseLock(); }
}

/**
 * Changes the cells of one Current item that the app changed. The item is found by its sheet row and
 * Desc-ENG (or, if rows moved, the only row with that Desc-ENG), and every editable field must still
 * be what the app last saw, so an edit made in the sheet meanwhile is never overwritten silently.
 */
function maEdit_(req) {
  var it = maCleanItem_(req.item), was = maCleanItem_(req.was);
  if (!it.eng && !it.spa) throw saErr_('bad_request', 'Desc-ENG or Desc-SPA is required');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = saTab_(MA_TABS.current);
    var cols = maColumns_(saGrid_(MA_TABS.current)[0] || []);
    var cur = maFindUnchanged_(Number(req.row), was, cols);
    var now = maCleanItem_(cur);
    MA_EDIT_FIELDS.forEach(function (f) {
      if (cols[f] === undefined || it[f] === now[f]) return;
      sh.getRange(cur.row, cols[f] + 1).setValue(f === 'parts' ? (it.parts ? 'y' : '') : it[f]);
    });
    SpreadsheetApp.flush();
    return cur.row;
  } finally { lock.releaseLock(); }
}

/** Deletes a Current item's row, if it is still as the app last saw it. Returns the row it was on. */
function maDelete_(req) {
  var was = maCleanItem_(req.was);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = saTab_(MA_TABS.current);
    var cols = maColumns_(saGrid_(MA_TABS.current)[0] || []);
    var cur = maFindUnchanged_(Number(req.row), was, cols);
    sh.deleteRow(cur.row);
    SpreadsheetApp.flush();
    return cur.row;
  } finally { lock.releaseLock(); }
}

/**
 * The Current item the app means: same sheet row and description (maKey_), or, if rows moved, the only row
 * with that description. Refused with code 'changed' if it is gone or any editable field differs from what the app saw.
 */
function maFindUnchanged_(row, was, cols) {
  var all = [], cur = null;
  maReadCurrent_().forEach(function (s) { all = all.concat(s.items); });
  var key = maKey_(was);
  all.forEach(function (x) { if (!cur && x.row === row && maKey_(x) === key) cur = x; });
  if (!cur) {
    var same = all.filter(function (x) { return maKey_(x) === key; });
    if (same.length === 1) cur = same[0];
  }
  if (!cur) throw saErr_('changed', 'The item is no longer in the sheet', { gone: true });
  var now = maCleanItem_(cur);
  MA_EDIT_FIELDS.forEach(function (f) {
    if (cols[f] !== undefined && now[f] !== was[f]) throw saErr_('changed', 'The item was changed in the sheet', { now: cur });
  });
  return cur;
}

/** True when two items have the same editable values. */
function maSameItem_(a, b) {
  var x = maCleanItem_(a), y = maCleanItem_(b);
  return MA_EDIT_FIELDS.every(function (f) { return x[f] === y[f]; });
}

// ---------- completing ----------

/** 'yyyy-mm-dd' -> 'MM/dd/yy' (the sheet's date style), or an error for a bad or future day. */
function maDoneDate_(s) {
  var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw saErr_('bad_request', 'Date must be yyyy-mm-dd');
  var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]), day = new Date(y, mo - 1, d);
  if (y < 2000 || day.getFullYear() !== y || day.getMonth() !== mo - 1 || day.getDate() !== d) throw saErr_('bad_request', 'No such date');
  if (day.getTime() > Date.now() + 36 * 3600000) throw saErr_('bad_request', 'The date is in the future');   // slack for time zones
  return m[2] + '/' + m[3] + '/' + m[1].slice(2);
}

/**
 * Marks a Current item completed: a new row at the top of Log gets every column the two tabs share
 * (by header name, e.g. Ppl -> People) plus Date-Comp, then the item's row is deleted from Current.
 */
function maComplete_(req) { return maToLog_(req, false); }

/** Progress on a Current item: like completing, but the item stays in Current. */
function maProgress_(req) { maToLog_(req, true); }

/**
 * Writes a Current item to the top of Log: every column the two tabs share (by header name, e.g. Ppl -> People)
 * plus Date-Comp. Completed (keep = false): the item's row is then deleted from Current.
 * Progress (keep = true): the row stays, and the Log descriptions are the note, if any, then #the item.
 * Returns the item's Current row (deleted when completed).
 */
// Log rows inserted by this request (complete / progress): a later logEdit in the same batch names its row
// as the sheet was before them. Each request to the web app starts again from 0.
var MA_LOG_INSERTS = 0;

function maToLog_(req, keep) {
  var was = maCleanItem_(req.was), done = maDoneDate_(req.date);
  var note = saClean_(req.note).replace(/\s+/g, ' ').slice(0, 500);
  // who did the work, when not the item's people (the app sends it only then; '' = nobody named)
  var by = typeof req.people === 'string' ? saClean_(req.people).replace(/\s+/g, ' ').slice(0, 200) : null;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = saTab_(MA_TABS.current), logSh = saTab_(MA_TABS.log);
    var grid = saGrid_(MA_TABS.current), cols = maColumns_(grid[0] || []);
    var logCols = maLogCols_();
    var cur = maFindUnchanged_(Number(req.row), was, cols);
    var src = grid[cur.row - 1] || [];
    maNewLogRow_(logSh);
    Object.keys(MA_COLUMNS).forEach(function (f) {
      if (logCols[f] === undefined) return;
      var v = f === 'done' ? done : f === 'people' && by !== null ? by : cols[f] === undefined ? '' : saClean_(src[cols[f]]);
      if (keep && (f === 'eng' || f === 'spa') && v) v = maProgressText_(v, note);   // a language the item lacks stays empty
      if (v !== '') logSh.getRange(2, logCols[f] + 1).setValue(v);
    });
    if (!keep) sh.deleteRow(cur.row);
    SpreadsheetApp.flush();
    return cur.row;
  } finally { lock.releaseLock(); }
}

/** A new empty row 2 in Log (under the headers, taking the formatting of the row below, the newest entry, rather than the headers'). */
function maNewLogRow_(logSh) {
  if (logSh.getLastRow() >= 2) logSh.insertRowBefore(2); else logSh.insertRowAfter(1);
  MA_LOG_INSERTS++;
}

/** The Log columns, or a 'setup' error if Desc-ENG or Date-Comp is missing. */
function maLogCols_() {
  var logCols = maColumns_(saGrid_(MA_TABS.log)[0] || []);
  if (logCols.eng === undefined) throw saErr_('setup', 'Column "Desc-ENG" not found in ' + MA_TABS.log);
  if (logCols.done === undefined) throw saErr_('setup', 'Column "Date-Comp" not found in ' + MA_TABS.log);
  return logCols;
}

/**
 * Work done that was never on the Current tab: a new entry at the top of Log with the app's descriptions, details,
 * people (who did it) and Date-Comp. Current is not touched. Returns the Log row (2).
 */
function maLogAdd_(req) {
  var it = maCleanItem_(req.item), done = maDoneDate_(req.date);
  if (!it.eng && !it.spa) throw saErr_('bad_request', 'Desc-ENG or Desc-SPA is required');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var logSh = saTab_(MA_TABS.log), logCols = maLogCols_();
    maNewLogRow_(logSh);
    ['eng', 'spa', 'system', 'component', 'loc', 'people'].forEach(function (f) {
      if (logCols[f] !== undefined && it[f] !== '') logSh.getRange(2, logCols[f] + 1).setValue(it[f]);
    });
    logSh.getRange(2, logCols.done + 1).setValue(done);
    SpreadsheetApp.flush();
    return 2;
  } finally { lock.releaseLock(); }
}

/** Note "New seal fitted" on "Fix the pump" -> "New seal fitted #Fix the pump"; no note -> "#Fix the pump". */
function maProgressText_(desc, note) { return (note ? note + ' ' : '') + '#' + desc; }

/** Log entries in sheet order, each with its 1-based sheet `row`. */
function maReadLog_() {
  var g = saGrid_(MA_TABS.log);
  var cols = maColumns_(g[0] || []);
  if (cols.eng === undefined) return [];
  var items = [];
  for (var r = 1; r < g.length; r++) {
    if (saClean_(g[r][cols.eng]) || (cols.spa !== undefined && saClean_(g[r][cols.spa]))) {
      var it = maItem_(g[r], cols);
      it.row = r + 1;
      items.push(it);
    }
  }
  return items;
}

// ---------- editing a Log entry ----------

var MA_LOG_FIELDS = ['eng', 'spa', 'system', 'component', 'loc', 'people', 'done'];

/** A Log entry's editable fields, cleaned like maCleanItem_ (strings, max 1000 chars). */
function maCleanLog_(x) {
  x = x || {};
  var it = {};
  MA_LOG_FIELDS.forEach(function (f) { it[f] = saClean_(x[f]).replace(/\s*\n\s*/g, ' ').slice(0, 1000); });
  return it;
}
function maSameLog_(a, b) {
  var x = maCleanLog_(a), y = maCleanLog_(b);
  return MA_LOG_FIELDS.every(function (f) { return x[f] === y[f]; });
}
/** What the entry `cur` becomes with the app's `item`: its text fields, and Date-Comp from item.date if given. */
function maLogTarget_(cur, item) {
  var it = maCleanLog_(item);
  it.done = item && item.date ? maDoneDate_(item.date) : maCleanLog_(cur).done;
  return it;
}

/**
 * Changes the cells of one Log entry that the app changed. Found like a Current item (row and description, else
 * the only entry with that description) and refused with 'changed' if any of its fields differs from what the app saw.
 */
function maLogEdit_(req) {
  var was = maCleanLog_(req.was);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = saTab_(MA_TABS.log);
    var cols = maColumns_(saGrid_(MA_TABS.log)[0] || []);
    var all = maReadLog_(), row = Number(req.logRow) + MA_LOG_INSERTS, key = maKey_(was), cur = null;
    all.forEach(function (x) { if (!cur && x.row === row && maKey_(x) === key) cur = x; });
    if (!cur) {
      var same = all.filter(function (x) { return maKey_(x) === key; });
      if (same.length === 1) cur = same[0];
    }
    if (!cur) throw saErr_('changed', 'The entry is no longer in the Log', { gone: true });
    var now = maCleanLog_(cur);
    MA_LOG_FIELDS.forEach(function (f) {
      if (cols[f] !== undefined && now[f] !== was[f]) throw saErr_('changed', 'The entry was changed in the sheet', { now: cur });
    });
    var it = maLogTarget_(cur, req.item);
    if (!it.eng && !it.spa) throw saErr_('bad_request', 'Desc-ENG or Desc-SPA is required');
    MA_LOG_FIELDS.forEach(function (f) {
      if (cols[f] === undefined || it[f] === now[f]) return;
      sh.getRange(cur.row, cols[f] + 1).setValue(it[f]);
    });
    SpreadsheetApp.flush();
    return cur.row;
  } finally { lock.releaseLock(); }
}

/** [[eng, esp], ...] */
function maReadTranslations_() {
  var sh = saSpreadsheet_().getSheetByName(MA_TABS.translations);
  if (!sh) return [];
  var g = saGrid_(MA_TABS.translations);
  var out = [];
  for (var r = 1; r < g.length; r++) {
    var en = saClean_(g[r][0]), es = saClean_(g[r][1]);
    if (en && es) out.push([en, es]);
  }
  return out;
}
