/**
 * Maintenance app — data endpoint for the "Maintenance" sheet.
 * Reads everything (doGet). People who can edit the sheet can also, from the app (doPost):
 * reorder the items of a Current section, add a new item to a section, and edit an item.
 *
 * Add this as a NEW file in the sheet's Apps Script project
 * (Extensions → Apps Script → + → Script). It does not touch any existing code.
 *
 * One-time setup (see SETUP.md):
 *   1. Paste your Google sign-in client ID into MA_CLIENT_ID below.
 *   2. Select the function `maSetup` in the toolbar and click Run (approve access).
 *   3. Deploy → New deployment → Web app.
 *      Execute as: Me.  Who has access: Anyone.  Copy the Web app URL.
 *
 * Who can read: exactly the people the sheet is shared with (owner, editors,
 * commenters, viewers). Manage that with the sheet's Share button.
 * Who can reorder, add and edit: the owner and editors only (people who could change the
 * sheet themselves). Every change is made to the actual rows of the Current tab.
 *
 * Staying signed in: a Google sign-in only lasts 1 hour, so after checking it
 * once the script hands the phone its own signed "session" that lasts
 * MA_SESSION_DAYS and is renewed on every use. The share list is still checked
 * on every request, so removing someone from the sheet still locks them out.
 * To sign out every phone at once, run `maSignOutEveryone` from the editor.
 *
 * Sheet format (kept as is):
 *   Current — row 1 = headers. A row with text in column A and no Desc-ENG is a
 *             section title ("Monitor", "Current Items" ...). Rows below it are items.
 *   Log     — row 1 = headers, one completed item per row.
 *   Translations — ENG | ESP.
 * Columns are found by header name, so adding or moving columns is safe.
 */

var MA_CLIENT_ID = 'PASTE-YOUR-CLIENT-ID.apps.googleusercontent.com';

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

var MA_CACHE_SECONDS = 300;   // how long the share list and checked sign-ins are remembered
var MA_SESSION_DAYS = 30;     // a phone stays signed in this long after its last refresh

// ---------- web endpoint ----------

function doGet(e) {
  return maHandle_(function () {
    var p = (e && e.parameter) || {};
    var user = maCheckUser_(p.idToken, p.session);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    return {
      ok: true,
      user: user,
      canEdit: maCanEdit_(user.email),
      session: maNewSession_(user),
      sheetUrl: ss.getUrl(),
      current: maReadCurrent_(),
      log: maReadLog_(),
      translations: maReadTranslations_(),
      serverTime: Date.now()
    };
  });
}

/**
 * Writes. Body (sent as text/plain JSON, so browsers don't need a CORS preflight), plus session | idToken:
 *   { action: 'reorder', title, titleRow, order: [{ row, eng }, ...] }
 *       `order` is every item of that section in its new order, each named by the sheet row and
 *       Desc-ENG the app last saw, so a sheet edited in the meantime is noticed instead of scrambled.
 *   { action: 'add', title, titleRow, item: { eng, spa, system, component, loc, people, parts } }
 *       adds a row at the end of that section, with today's Date-Add.
 *   { action: 'edit', row, was: { ...the item as the app last saw it }, item: { ...new values } }
 *       refused with code 'changed' if someone changed that item in the sheet in the meantime.
 */
function doPost(e) {
  return maHandle_(function () {
    var body;
    try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
    catch (err) { throw maErr_('bad_request', 'Not JSON'); }
    var user = maCheckUser_(body.idToken, body.session);
    if (!maCanEdit_(user.email)) throw maErr_('not_editor', user.email + ' can view the sheet but not edit it', { email: user.email });
    var out = { ok: true, user: user };
    if (body.action === 'reorder') out.rows = maReorder_(body);
    else if (body.action === 'add') out.row = maAdd_(body);
    else if (body.action === 'edit') out.row = maEdit_(body);
    else throw maErr_('bad_request', 'Unknown action');
    out.session = maNewSession_(user);
    out.current = maReadCurrent_();
    out.serverTime = Date.now();
    return out;
  });
}

// ---------- setup ----------

/** Run once from the editor: asks for permissions and checks the configuration. */
function maSetup() {
  if (!MA_CLIENT_ID || MA_CLIENT_ID.indexOf('PASTE') === 0) throw new Error('Paste the client ID into MA_CLIENT_ID first');
  var list = maShareList_(true);
  maSessionKey_();
  maReadCurrent_(); maReadLog_(); maReadTranslations_();
  Logger.log('Setup OK. People who can use the app: ' + list.join(', '));
  return list;
}

/** Run from the editor to sign out every phone (each one then needs Google sign-in again). */
function maSignOutEveryone() {
  PropertiesService.getScriptProperties().deleteProperty('MA_SESSION_KEY');
  maSessionKey_();
  Logger.log('Done. Every phone has to sign in again.');
}

// ---------- access ----------

/** Checks a Google sign-in (idToken) or one of our own sessions, then the share list. */
function maCheckUser_(idToken, session) {
  var who = session ? maReadSession_(session) : maReadIdToken_(idToken);
  var email = who.email;
  var list = maShareList_(false);
  var key = maNormEmail_(email);
  var allowed = list.some(function (x) { return maNormEmail_(x) === key; });
  if (!allowed) throw maErr_('not_shared', 'The sheet is not shared with ' + email, { email: email });
  return who;
}

function maReadIdToken_(idToken) {
  if (!idToken) throw maErr_('signin', 'Sign in required');
  var cache = CacheService.getScriptCache();
  var tk = 'tok:' + maHash_(idToken);
  var info = null, hit = cache.get(tk);
  if (hit) info = JSON.parse(hit);
  else {
    var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
      { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw maErr_('signin', 'Sign-in expired');
    info = JSON.parse(res.getContentText());
  }
  if (info.aud !== MA_CLIENT_ID) throw maErr_('signin', 'Sign-in is for a different app');
  if (String(info.email_verified) !== 'true') throw maErr_('signin', 'Email not verified');
  if (Number(info.exp) * 1000 < Date.now()) throw maErr_('signin', 'Sign-in expired');
  if (!hit) cache.put(tk, JSON.stringify(info), MA_CACHE_SECONDS);
  return { email: String(info.email || '').toLowerCase(), name: info.name || '', picture: info.picture || '' };
}

// ---------- sessions ----------
// A session is "<base64 JSON {e, n, exp}>.<base64 HMAC-SHA256 of that>", signed with a random
// key kept in Script Properties. Only this script can make one, and it can't be altered.

function maSessionKey_() {
  var props = PropertiesService.getScriptProperties();
  var k = props.getProperty('MA_SESSION_KEY');
  if (!k) {
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      k = props.getProperty('MA_SESSION_KEY');
      if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('MA_SESSION_KEY', k); }
    } finally { lock.releaseLock(); }
  }
  return k;
}

function maSign_(body) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, maSessionKey_())).replace(/=+$/, '');
}

function maNewSession_(user) {
  var exp = Math.floor(Date.now() / 1000) + MA_SESSION_DAYS * 86400;
  var body = Utilities.base64EncodeWebSafe(JSON.stringify({ e: user.email, n: user.name || '', exp: exp })).replace(/=+$/, '');
  return { t: body + '.' + maSign_(body), exp: exp, email: user.email };
}

function maReadSession_(t) {
  var parts = String(t).split('.');
  if (parts.length !== 2 || !parts[0] || maSign_(parts[0]) !== parts[1]) throw maErr_('signin', 'Sign-in expired');
  var p;
  try {
    var b = parts[0]; while (b.length % 4) b += '=';
    p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(b)).getDataAsString());
  } catch (err) { throw maErr_('signin', 'Sign-in expired'); }
  if (!p || !p.e || Number(p.exp) * 1000 < Date.now()) throw maErr_('signin', 'Sign-in expired');
  return { email: String(p.e).toLowerCase(), name: p.n || '', picture: '' };
}

/** Owner + editors + commenters/viewers of this spreadsheet, lower-case. Cached for a few minutes. */
function maShareList_(fresh) { return maShare_(fresh).all; }

/** True for the owner and editors (they can reorder); commenters and viewers can only read. */
function maCanEdit_(email) {
  var key = maNormEmail_(email);
  return maShare_(false).editors.some(function (x) { return maNormEmail_(x) === key; });
}

/** { all: [...], editors: [owner + editors] }, lower-case. Cached for a few minutes. */
function maShare_(fresh) {
  var cache = CacheService.getScriptCache();
  if (!fresh) { var c = cache.get('share2'); if (c) return JSON.parse(c); }
  var file = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId());
  var owner = file.getOwner();
  var editors = (owner ? [owner] : []).concat(file.getEditors());
  var emails = function (people) {
    var list = [], seen = {};
    people.forEach(function (u) {
      var m = String(u.getEmail() || '').toLowerCase();
      if (m && !seen[m]) { seen[m] = 1; list.push(m); }
    });
    return list;
  };
  var out = { all: emails(editors.concat(file.getViewers())), editors: emails(editors) };
  cache.put('share2', JSON.stringify(out), MA_CACHE_SECONDS);
  return out;
}

/** Gmail ignores dots and anything after "+" in the name part. */
function maNormEmail_(m) {
  m = String(m || '').toLowerCase().trim();
  var at = m.lastIndexOf('@'); if (at < 0) return m;
  var name = m.slice(0, at), dom = m.slice(at + 1);
  if (dom === 'gmail.com' || dom === 'googlemail.com') {
    name = name.split('+')[0].replace(/\./g, ''); dom = 'gmail.com';
  }
  return name + '@' + dom;
}

// ---------- reading ----------

function maTab_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw maErr_('setup', 'Tab "' + name + '" not found');
  return sh;
}

/** Display values (dates exactly as shown in the sheet), header row first. */
function maGrid_(name) {
  var sh = maTab_(name);
  var nr = sh.getLastRow(), nc = sh.getLastColumn();
  if (nr < 1 || nc < 1) return [[]];
  return sh.getRange(1, 1, nr, nc).getDisplayValues();
}

function maColumns_(headers) {
  var h = headers.map(function (x) { return maClean_(x).toLowerCase(); });
  var cols = {};
  Object.keys(MA_COLUMNS).forEach(function (f) {
    MA_COLUMNS[f].some(function (name) {
      var i = h.indexOf(name.toLowerCase());
      if (i >= 0) { cols[f] = i; return true; }
      return false;
    });
  });
  return cols;
}

function maItem_(row, cols) {
  var it = {};
  ['system', 'component', 'loc', 'eng', 'spa', 'added', 'done', 'people'].forEach(function (f) {
    if (cols[f] !== undefined) { var v = maClean_(row[cols[f]]); if (v) it[f] = v; }
  });
  if (cols.parts !== undefined && /^(y|yes|si|sí|x|true)$/i.test(maClean_(row[cols.parts]))) it.parts = true;
  return it;
}

/** Sections in sheet order: [{title, row, items:[{..., row}]}]. `row` is the 1-based sheet row (0 = no title row). */
function maReadCurrent_() {
  var g = maGrid_(MA_TABS.current);
  var cols = maColumns_(g[0] || []);
  if (cols.eng === undefined) throw maErr_('setup', 'Column "Desc-ENG" not found in ' + MA_TABS.current);
  var sections = [], cur = null;
  for (var r = 1; r < g.length; r++) {
    var row = g[r];
    var eng = maClean_(row[cols.eng]);
    if (!eng) {
      var title = '';
      for (var c = 0; c < row.length && !title; c++) title = maClean_(row[c]);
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
  if (!Array.isArray(order) || !order.length || order.length > 500) throw maErr_('bad_request', 'No order');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = maTab_(MA_TABS.current);
    var sec = maFindSection_(maReadCurrent_(), maClean_(req.title), Number(req.titleRow) || 0);
    if (!sec || sec.items.length !== order.length) throw maErr_('changed', 'The sheet changed');
    // match each requested item to a row of the section: same row and text, else the only row with that text
    var used = {}, target = order.map(function (o) {
      var eng = maClean_(o && o.eng), row = Number(o && o.row), hit = -1;
      sec.items.forEach(function (it, i) { if (hit < 0 && !used[i] && it.row === row && it.eng === eng) hit = i; });
      if (hit < 0) {
        var same = [];
        sec.items.forEach(function (it, i) { if (!used[i] && it.eng === eng) same.push(i); });
        if (same.length === 1) hit = same[0];
      }
      if (hit < 0) throw maErr_('changed', 'The sheet changed');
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
    it[f] = f === 'parts' ? !!x.parts : maClean_(x[f]).replace(/\s*\n\s*/g, ' ').slice(0, 1000);
  });
  return it;
}

/** Adds a row at the end of a Current section (right under its title if it has no items). Returns its sheet row. */
function maAdd_(req) {
  var it = maCleanItem_(req.item);
  if (!it.eng) throw maErr_('bad_request', 'Desc-ENG is required');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = maTab_(MA_TABS.current);
    var cols = maColumns_(maGrid_(MA_TABS.current)[0] || []);
    var sec = maFindSection_(maReadCurrent_(), maClean_(req.title), Number(req.titleRow) || 0);
    if (!sec) throw maErr_('changed', 'The sheet changed');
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
      var ss = SpreadsheetApp.getActiveSpreadsheet();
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
  if (!it.eng) throw maErr_('bad_request', 'Desc-ENG is required');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = maTab_(MA_TABS.current);
    var cols = maColumns_(maGrid_(MA_TABS.current)[0] || []);
    var all = [];
    maReadCurrent_().forEach(function (s) { all = all.concat(s.items); });
    var row = Number(req.row), cur = null;
    all.forEach(function (x) { if (!cur && x.row === row && x.eng === was.eng) cur = x; });
    if (!cur) {
      var same = all.filter(function (x) { return x.eng === was.eng; });
      if (same.length === 1) cur = same[0];
    }
    if (!cur) throw maErr_('changed', 'The item is no longer in the sheet', { gone: true });
    var now = maCleanItem_(cur);
    MA_EDIT_FIELDS.forEach(function (f) {
      if (cols[f] !== undefined && now[f] !== was[f]) throw maErr_('changed', 'The item was changed in the sheet');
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
  var g = maGrid_(MA_TABS.log);
  var cols = maColumns_(g[0] || []);
  if (cols.eng === undefined) return [];
  var items = [];
  for (var r = 1; r < g.length; r++) {
    if (maClean_(g[r][cols.eng])) items.push(maItem_(g[r], cols));
  }
  return items;
}

/** [[eng, esp], ...] */
function maReadTranslations_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MA_TABS.translations);
  if (!sh) return [];
  var g = maGrid_(MA_TABS.translations);
  var out = [];
  for (var r = 1; r < g.length; r++) {
    var en = maClean_(g[r][0]), es = maClean_(g[r][1]);
    if (en && es) out.push([en, es]);
  }
  return out;
}

// ---------- helpers ----------

function maHandle_(fn) {
  var out;
  try { out = fn(); }
  catch (err) { out = { ok: false, code: (err && err.code) || 'error', error: String(err && err.message || err) };
    if (err && err.extra) for (var k in err.extra) out[k] = err.extra[k]; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function maErr_(code, msg, extra) { var e = new Error(msg); e.code = code; e.extra = extra; return e; }

function maHash_(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s);
  return b.map(function (x) { return ((x + 256) % 256).toString(16); }).join('').slice(0, 40);
}

function maClean_(v) {
  // strip invisible characters (e.g. word-joiners pasted in from other apps)
  return String(v === null || v === undefined ? '' : v).replace(/[​-‍⁠﻿]/g, '').trim();
}
