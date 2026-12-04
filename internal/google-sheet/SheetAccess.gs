/**
 * SheetAccess — the shared Apps Script half of a web app that reads and writes one Google Sheet.
 * The browser half is google-sheet.js. Used by the Maintenance app; copy both into any other project.
 *
 * What this file does for every project:
 *   - checks the Google sign-in sent by the app (and that it was made for your client ID),
 *   - hands the phone its own signed session, so it stays signed in for weeks instead of 1 hour,
 *   - lets in only the people the sheet is shared with; only the owner and editors can write,
 *   - answers in JSON with { ok, code, error } on failure, so the app knows what went wrong.
 *
 * What each project adds, in its own file (see MaintenanceApp.gs for a full example):
 *
 *   var SHEET_APP = {
 *     spreadsheetId: '',                  // leave empty when the script is attached to the sheet
 *     read: function (params, user) {     // what the app gets on every load (doGet)
 *       return { rows: saGrid_('Sheet1') };
 *     },
 *     actions: {                          // writes (doPost), by body.action. Editors only.
 *       addRow: function (body, user) {
 *         return saWithLock_(function () { saTab_('Sheet1').appendRow([body.text]); return { added: true }; });
 *       }
 *     }
 *   };
 *
 * Deploy as a web app: Execute as Me, Who has access: Anyone. The share list is the access control.
 * SA_CLIENT_ID is filled in by deploy.js from the app's config.js.
 * Run `saSignOutEveryone` from the editor to sign out every phone at once.
 */

var SA_CLIENT_ID = 'PASTE-YOUR-CLIENT-ID.apps.googleusercontent.com';

function saConfig_() {
  var c = (typeof SHEET_APP !== 'undefined' && SHEET_APP) || {};
  return {
    spreadsheetId: c.spreadsheetId || '',
    sessionDays: c.sessionDays || 30,              // a phone stays signed in this long after its last use
    cacheSeconds: c.cacheSeconds || 300,           // how long the share list and checked sign-ins are remembered
    sessionProperty: c.sessionProperty || 'SA_SESSION_KEY',
    read: c.read,
    actions: c.actions || {}
  };
}

// ---------- web endpoint ----------

/** Reads: { ok, user, canEdit, session, sheetUrl, serverTime, ...whatever SHEET_APP.read returns }. */
function doGet(e) {
  return saHandle_(function () {
    var p = (e && e.parameter) || {};
    var cfg = saConfig_();
    var user = saCheckUser_(p.idToken, p.session);
    var out = { ok: true, user: user, canEdit: saCanEdit_(user.email), session: saNewSession_(user), sheetUrl: saSpreadsheet_().getUrl() };
    if (cfg.read) saMerge_(out, cfg.read(p, user));
    out.serverTime = Date.now();
    return out;
  });
}

/**
 * Writes. The body is JSON sent as text/plain (so browsers skip the CORS preflight):
 * { action, ...anything the action needs } plus session | idToken.
 * Answer: { ok, user, session, serverTime, ...whatever the action returns }.
 */
function doPost(e) {
  return saHandle_(function () {
    var body;
    try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
    catch (err) { throw saErr_('bad_request', 'Not JSON'); }
    var cfg = saConfig_();
    var user = saCheckUser_(body.idToken, body.session);
    if (!saCanEdit_(user.email)) throw saErr_('not_editor', user.email + ' can view the sheet but not edit it', { email: user.email });
    var fn = Object.prototype.hasOwnProperty.call(cfg.actions, body.action) ? cfg.actions[body.action] : null;
    if (typeof fn !== 'function') throw saErr_('bad_request', 'Unknown action');
    var out = { ok: true, user: user };
    saMerge_(out, fn(body, user));
    out.session = saNewSession_(user);
    out.serverTime = Date.now();
    return out;
  });
}

// ---------- setup ----------

/** Checks the configuration and asks for permissions. Returns the people who can use the app. */
function saSetup_() {
  if (!SA_CLIENT_ID || SA_CLIENT_ID.indexOf('PASTE') === 0) throw new Error('Paste the client ID into SA_CLIENT_ID first (or deploy with deploy.js)');
  // Google's permission screen lets each permission be left unticked. Ask again until all are granted
  // (sign-in checks need "Connect to an external service", or every phone gets a UrlFetchApp permission error).
  if (ScriptApp.requireAllScopes) ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  var list = saShare_(true).all;
  saSessionKey_();
  return list;
}

/** Run from the editor to sign out every phone (each one then needs Google sign-in again). */
function saSignOutEveryone() {
  PropertiesService.getScriptProperties().deleteProperty(saConfig_().sessionProperty);
  saSessionKey_();
  Logger.log('Done. Every phone has to sign in again.');
}

// ---------- the sheet ----------

var SA_SS_ = null;
/** The spreadsheet: SHEET_APP.spreadsheetId, or the one this script is attached to. */
function saSpreadsheet_() {
  if (!SA_SS_) {
    var id = saConfig_().spreadsheetId;
    SA_SS_ = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  }
  return SA_SS_;
}

/** A tab by name, or a 'setup' error naming the missing tab. */
function saTab_(name) {
  var sh = saSpreadsheet_().getSheetByName(name);
  if (!sh) throw saErr_('setup', 'Tab "' + name + '" not found');
  return sh;
}

/** A tab's display values (dates exactly as shown in the sheet), header row first. */
function saGrid_(name) {
  var sh = saTab_(name);
  var nr = sh.getLastRow(), nc = sh.getLastColumn();
  if (nr < 1 || nc < 1) return [[]];
  return sh.getRange(1, 1, nr, nc).getDisplayValues();
}

/**
 * Finds columns by header name, so adding or moving columns in the sheet is safe.
 * spec: { field: ['Header', 'Other accepted header'], ... }  ->  { field: 0-based column index } (missing ones left out)
 */
function saColumns_(headers, spec) {
  var h = (headers || []).map(function (x) { return saClean_(x).toLowerCase(); });
  var cols = {};
  Object.keys(spec).forEach(function (f) {
    spec[f].some(function (name) {
      var i = h.indexOf(name.toLowerCase());
      if (i >= 0) { cols[f] = i; return true; }
      return false;
    });
  });
  return cols;
}

/** Runs fn while holding the script lock, so two writes never interleave. */
function saWithLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// ---------- access ----------

/** Checks a Google sign-in (idToken) or one of our own sessions, then the share list. */
function saCheckUser_(idToken, session) {
  var who = session ? saReadSession_(session) : saReadIdToken_(idToken);
  var key = saNormEmail_(who.email);
  var allowed = saShare_(false).all.some(function (x) { return saNormEmail_(x) === key; });
  if (!allowed) throw saErr_('not_shared', 'The sheet is not shared with ' + who.email, { email: who.email });
  return who;
}

function saReadIdToken_(idToken) {
  if (!idToken) throw saErr_('signin', 'Sign in required');
  var cache = CacheService.getScriptCache();
  var tk = 'tok:' + saHash_(idToken);
  var info = null, hit = cache.get(tk);
  if (hit) info = JSON.parse(hit);
  else {
    var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
      { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw saErr_('signin', 'Sign-in expired');
    info = JSON.parse(res.getContentText());
  }
  if (info.aud !== SA_CLIENT_ID) throw saErr_('signin', 'Sign-in is for a different app');
  if (String(info.email_verified) !== 'true') throw saErr_('signin', 'Email not verified');
  if (Number(info.exp) * 1000 < Date.now()) throw saErr_('signin', 'Sign-in expired');
  if (!hit) cache.put(tk, JSON.stringify(info), saConfig_().cacheSeconds);
  return { email: String(info.email || '').toLowerCase(), name: info.name || '', picture: info.picture || '' };
}

/** True for the owner and editors; commenters and viewers can only read. */
function saCanEdit_(email) {
  var key = saNormEmail_(email);
  return saShare_(false).editors.some(function (x) { return saNormEmail_(x) === key; });
}

/** { all: [everyone the sheet is shared with], editors: [owner + editors] }, lower-case. Cached for a few minutes. */
function saShare_(fresh) {
  var cache = CacheService.getScriptCache();
  if (!fresh) { var c = cache.get('sa-share'); if (c) return JSON.parse(c); }
  var file = DriveApp.getFileById(saSpreadsheet_().getId());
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
  cache.put('sa-share', JSON.stringify(out), saConfig_().cacheSeconds);
  return out;
}

/** Gmail ignores dots and anything after "+" in the name part. */
function saNormEmail_(m) {
  m = String(m || '').toLowerCase().trim();
  var at = m.lastIndexOf('@'); if (at < 0) return m;
  var name = m.slice(0, at), dom = m.slice(at + 1);
  if (dom === 'gmail.com' || dom === 'googlemail.com') {
    name = name.split('+')[0].replace(/\./g, ''); dom = 'gmail.com';
  }
  return name + '@' + dom;
}

// ---------- sessions ----------
// A session is "<base64 JSON {e, n, exp}>.<base64 HMAC-SHA256 of that>", signed with a random
// key kept in Script Properties. Only this script can make one, and it can't be altered.

function saSessionKey_() {
  var name = saConfig_().sessionProperty;
  var props = PropertiesService.getScriptProperties();
  var k = props.getProperty(name);
  if (!k) {
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      k = props.getProperty(name);
      if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); props.setProperty(name, k); }
    } finally { lock.releaseLock(); }
  }
  return k;
}

function saSign_(body) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, saSessionKey_())).replace(/=+$/, '');
}

function saNewSession_(user) {
  var exp = Math.floor(Date.now() / 1000) + saConfig_().sessionDays * 86400;
  var body = Utilities.base64EncodeWebSafe(JSON.stringify({ e: user.email, n: user.name || '', exp: exp })).replace(/=+$/, '');
  return { t: body + '.' + saSign_(body), exp: exp, email: user.email };
}

function saReadSession_(t) {
  var parts = String(t).split('.');
  if (parts.length !== 2 || !parts[0] || saSign_(parts[0]) !== parts[1]) throw saErr_('signin', 'Sign-in expired');
  var p;
  try {
    var b = parts[0]; while (b.length % 4) b += '=';
    p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(b)).getDataAsString());
  } catch (err) { throw saErr_('signin', 'Sign-in expired'); }
  if (!p || !p.e || Number(p.exp) * 1000 < Date.now()) throw saErr_('signin', 'Sign-in expired');
  return { email: String(p.e).toLowerCase(), name: p.n || '', picture: '' };
}

// ---------- helpers ----------

function saHandle_(fn) {
  var out;
  try { out = fn(); }
  catch (err) { out = { ok: false, code: (err && err.code) || 'error', error: String(err && err.message || err) };
    if (err && err.extra) for (var k in err.extra) out[k] = err.extra[k]; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** An error the app can act on: code is 'signin', 'not_shared', 'not_editor', 'changed', 'bad_request', 'setup', ... */
function saErr_(code, msg, extra) { var e = new Error(msg); e.code = code; e.extra = extra; return e; }

/** Copies x's keys onto out, except the ones the endpoint itself sets. */
function saMerge_(out, x) {
  if (!x) return out;
  for (var k in x) if (Object.prototype.hasOwnProperty.call(x, k) && ['ok', 'user', 'session', 'canEdit'].indexOf(k) < 0) out[k] = x[k];
  return out;
}

function saHash_(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s);
  return b.map(function (x) { return ((x + 256) % 256).toString(16); }).join('').slice(0, 40);
}

/** Text of a cell, trimmed, without invisible characters (e.g. word-joiners pasted in from other apps). */
function saClean_(v) {
  return String(v === null || v === undefined ? '' : v).replace(/[​-‍⁠﻿]/g, '').trim();
}
