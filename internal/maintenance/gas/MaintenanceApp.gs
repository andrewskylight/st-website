/**
 * Maintenance app — data endpoint for the "Maintenance" sheet.
 * Reads everything (doGet). People who can edit the sheet can also, from the app (doPost):
 * reorder the items of a Current section, add a new item to a section, and edit an item.
 *
 * Signing in, sessions, "only people the sheet is shared with" and the web endpoint itself come from
 * the shared SheetAccess.gs (internal/google-sheet/). This file only has what is special to Maintenance:
 * SHEET_APP below says what the app reads and which writes it can make.
 * deploy.js pushes both files to the sheet's Apps Script project (see SETUP.md).
 *
 * Who can read: exactly the people the sheet is shared with (owner, editors,
 * commenters, viewers). Manage that with the sheet's Share button.
 * Who can reorder, add and edit: the owner and editors only (people who could change the
 * sheet themselves). Every change is made to the actual rows of the Current tab.
 * To sign out every phone at once, run `maSignOutEveryone` from the editor.
 *
 * Sheet format (kept as is):
 *   Current — row 1 = headers. A row with text in column A and no Desc-ENG is a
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
 *   { action: 'reorder', title, titleRow, order: [{ row, eng }, ...] }
 *       `order` is every item of that section in its new order, each named by the sheet row and
 *       Desc-ENG the app last saw, so a sheet edited in the meantime is noticed instead of scrambled.
 *   { action: 'add', title, titleRow, item: { eng, spa, system, component, loc, people, parts } }
 *       adds a row at the end of that section, with today's Date-Add.
 *   { action: 'edit', row, was: { ...the item as the app last saw it }, item: { ...new values } }
 *       refused with code 'changed' if someone changed that item in the sheet in the meantime.
 * Each write answers with the new `current` too.
 */
var SHEET_APP = {
  sessionProperty: 'MA_SESSION_KEY',   // kept from before the split, so phones stay signed in
  read: function () {
    return { current: maReadCurrent_(), log: maReadLog_(), translations: maReadTranslations_() };
  },
  actions: {
    reorder: function (body) { return { rows: maReorder_(body), current: maReadCurrent_() }; },
    add: function (body) { return { row: maAdd_(body), current: maReadCurrent_() }; },
    edit: function (body) { return { row: maEdit_(body), current: maReadCurrent_() }; }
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

/** Sections in sheet order: [{title, row, items:[{..., row}]}]. `row` is the 1-based sheet row (0 = no title row). */
function maReadCurrent_() {
  var g = saGrid_(MA_TABS.current);
  var cols = maColumns_(g[0] || []);
  if (cols.eng === undefined) throw saErr_('setup', 'Column "Desc-ENG" not found in ' + MA_TABS.current);
  var sections = [], cur = null;
  for (var r = 1; r < g.length; r++) {
    var row = g[r];
    var eng = saClean_(row[cols.eng]);
    if (!eng) {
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
      var eng = saClean_(o && o.eng), row = Number(o && o.row), hit = -1;
      sec.items.forEach(function (it, i) { if (hit < 0 && !used[i] && it.row === row && it.eng === eng) hit = i; });
      if (hit < 0) {
        var same = [];
        sec.items.forEach(function (it, i) { if (!used[i] && it.eng === eng) same.push(i); });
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
  if (!it.eng) throw saErr_('bad_request', 'Desc-ENG is required');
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
  if (!it.eng) throw saErr_('bad_request', 'Desc-ENG is required');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = saTab_(MA_TABS.current);
    var cols = maColumns_(saGrid_(MA_TABS.current)[0] || []);
    var all = [];
    maReadCurrent_().forEach(function (s) { all = all.concat(s.items); });
    var row = Number(req.row), cur = null;
    all.forEach(function (x) { if (!cur && x.row === row && x.eng === was.eng) cur = x; });
    if (!cur) {
      var same = all.filter(function (x) { return x.eng === was.eng; });
      if (same.length === 1) cur = same[0];
    }
    if (!cur) throw saErr_('changed', 'The item is no longer in the sheet', { gone: true });
    var now = maCleanItem_(cur);
    MA_EDIT_FIELDS.forEach(function (f) {
      if (cols[f] !== undefined && now[f] !== was[f]) throw saErr_('changed', 'The item was changed in the sheet');
    });
    MA_EDIT_FIELDS.forEach(function (f) {
      if (cols[f] === undefined || it[f] === now[f]) return;
      sh.getRange(cur.row, cols[f] + 1).setValue(f === 'parts' ? (it.parts ? 'y' : '') : it[f]);
    });
    SpreadsheetApp.flush();
    return cur.row;
  } finally { lock.releaseLock(); }
}

function maReadLog_() {
  var g = saGrid_(MA_TABS.log);
  var cols = maColumns_(g[0] || []);
  if (cols.eng === undefined) return [];
  var items = [];
  for (var r = 1; r < g.length; r++) {
    if (saClean_(g[r][cols.eng])) items.push(maItem_(g[r], cols));
  }
  return items;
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
