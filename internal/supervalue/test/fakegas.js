// Minimal Google Apps Script emulation to run SheetAccess.gs + SuperValueApp.gs unchanged in Node.
// Google sign-in is faked: an ID token is an unsigned JWT made by test/phone.js, "checked" by the fake tokeninfo.
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');

function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.map(r => r.map(v => (v !== '' && !isNaN(Number(v))) ? Number(v) : v));
}

function makeSheet(name, grid) {
  const g = grid;
  const width = () => Math.max(...g.map(r => r.length));
  const ensure = (r, c) => { while (g.length < r) g.push([]); for (const row of g) while (row.length < c) row.push(''); };
  const range = (r, c, nr = 1, nc = 1) => ({
    getValues: () => { ensure(r + nr - 1, c + nc - 1); return g.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc)); },
    getValue: () => { ensure(r, c); return g[r - 1][c - 1]; },
    setValue: v => { ensure(r, c); g[r - 1][c - 1] = (typeof v === 'string' && v !== '' && !isNaN(Number(v))) ? Number(v) : v; },
    setValues: vs => { ensure(r + nr - 1, c + nc - 1); vs.forEach((row, i) => row.forEach((v, j) => g[r - 1 + i][c - 1 + j] = v)); },
    getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc, getSheet: () => sheet
  });
  const sheet = {
    getName: () => name, getRange: range,
    deleteRow: r => { g.splice(r - 1, 1); },
    appendRow: vals => { const n = sheet.getLastRow(); ensure(n + 1, vals.length); vals.forEach((v, i) => { g[n][i] = v; }); },
    getLastRow: () => { let n = g.length; while (n > 0 && g[n - 1].every(v => v === '')) n--; return n; },
    getLastColumn: () => { let w = 0; g.forEach(r => r.forEach((v, i) => { if (v !== '') w = Math.max(w, i + 1); })); return w; },
    grid: g
  };
  return sheet;
}

const signed = buf => Array.from(buf).map(b => b > 127 ? b - 256 : b);
const bytes = x => typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(x.map(b => b & 255));
const b64url = buf => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

/**
 * share: { owner, editors: [], viewers: [] } — the sheet's Share list (change it at any time; call clearCache()).
 * gsPaths: the .gs files, loaded in order into one global scope like one Apps Script project.
 * clientId: replaces the SA_CLIENT_ID line, like deploy.js does.
 */
function load(csvPath, gsPaths, opts) {
  const o = opts || {};
  const grid = parseCSV(fs.readFileSync(csvPath, 'utf8').replace(/\n$/, ''));
  const sheet = makeSheet('Entrada', grid);
  const props = {}; const triggers = []; let cache = {};
  const share = o.share || { owner: 'owner@example.com', editors: [], viewers: [] };
  const user = m => ({ getEmail: () => m });
  const ss = { getSheetByName: n => n === 'Entrada' ? sheet : null, getId: () => 'test-sheet',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/test-sheet/edit' };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
    DriveApp: { getFileById: () => ({ getOwner: () => user(share.owner), getEditors: () => share.editors.map(user),
      getViewers: () => share.viewers.map(user) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; },
      deleteProperty: k => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    UrlFetchApp: { fetch: url => {   // tokeninfo: the fake ID token's payload, if it has not expired
      const tok = decodeURIComponent(new URL(url).searchParams.get('id_token') || '');
      let p = null; try { p = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString('utf8')); } catch (e) { }
      const ok = p && p.exp * 1000 > Date.now();
      return { getResponseCode: () => ok ? 200 : 400, getContentText: () => JSON.stringify(ok ? p : { error: 'invalid_token' }) };
    } },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      base64EncodeWebSafe: x => b64url(bytes(x)),
      base64DecodeWebSafe: s => signed(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
      newBlob: b => ({ getDataAsString: () => bytes(b).toString('utf8') }),
      computeHmacSha256Signature: (v, k) => signed(crypto.createHmac('sha256', k).update(v).digest()),
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, s) => signed(crypto.createHash(alg).update(s).digest())
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: s => ({ text: s, setMimeType() { return this; } })
    },
    ScriptApp: {
      getProjectTriggers: () => triggers,
      newTrigger: h => ({ forSpreadsheet: () => ({ onEdit: () => ({ create: () => triggers.push({ getHandlerFunction: () => h }) }) }) })
    },
    Logger: { log: () => {} },
    JSON, String, Number, Date, Math, Object, Error
  };
  vm.createContext(ctx);
  [].concat(gsPaths).forEach(f => {
    let src = fs.readFileSync(f, 'utf8');
    if (o.clientId) src = src.replace(/^var SA_CLIENT_ID = '[^']*';/m, "var SA_CLIENT_ID = '" + o.clientId + "';");
    vm.runInContext(src, ctx, { filename: f });
  });
  return { ctx, sheet, props, triggers, share, clearCache: () => { cache = {}; } };
}


module.exports = { load, parseCSV };
