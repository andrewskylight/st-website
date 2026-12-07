// Minimal Google Apps Script emulation to run SheetAccess.gs + LedgerApp.gs (and the sheet's own Shared.gs) unchanged in Node.
// The Andrew-Cash tab is a grid of values and formulas. Like Google Sheets: inserting or deleting rows moves the
// row numbers inside formulas, copyTo(PASTE_FORMULA) shifts them, and getValues() returns the computed Balance.
// Google sign-in is faked: an ID token is an unsigned JWT made by test/phone.js, "checked" by the fake tokeninfo.
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');

const TAB = 'Andrew-Cash';
const colNum = s => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const REF = /\b([A-Z]{1,2})(\d+)\b/g;

function dateOf(s) { const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(Number(m[1]), m[2] - 1, Number(m[3])) : s; }
function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

function makeSheet(name, rows) {
  const g = rows.map(r => r.map(v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? dateOf(v) : v));
  const ensure = (r, c) => { while (g.length < r) g.push([]); for (const row of g) while (row.length < c) row.push(''); };
  const isF = v => typeof v === 'string' && v[0] === '=';
  // =if(G3=TRUE,F4+E3-D3,F4)  — the only formula the tab uses
  function evalCell(r, c, depth) {
    const v = (g[r - 1] || [])[c - 1];
    if (!isF(v)) return v === undefined ? '' : v;
    if (v.indexOf('#REF!') >= 0 || depth > 5000) return '#REF!';
    const m = v.match(/^=if\(([A-Z]+)(\d+)=TRUE,([A-Z]+)(\d+)\+([A-Z]+)(\d+)-([A-Z]+)(\d+),([A-Z]+)(\d+)\)$/i);
    if (!m) throw new Error('fake sheet: unknown formula ' + v);
    const val = (col, row) => evalCell(Number(row), colNum(col.toUpperCase()), depth + 1);
    const num = x => (x === '' ? 0 : Number(x));
    const below = val(m[9], m[10]);
    if (below === '#REF!') return below;
    return val(m[1], m[2]) === true ? num(val(m[3], m[4])) + num(val(m[5], m[6])) - num(val(m[7], m[8])) : num(below);
  }
  const moveRefs = (fn) => { for (const row of g) row.forEach((v, i) => { if (isF(v)) row[i] = v.replace(REF, (all, col, n) => fn(col, Number(n))); }); };
  const range = (r, c, nr = 1, nc = 1) => {
    if (typeof r === 'string') { const m = r.match(/^([A-Z]+)(\d+)$/); return range(Number(m[2]), colNum(m[1])); }
    return {
      getValues: () => { ensure(r + nr - 1, c + nc - 1); return g.slice(r - 1, r - 1 + nr).map((row, i) => row.slice(c - 1, c - 1 + nc).map((v, j) => evalCell(r + i, c + j, 0))); },
      getValue: () => { ensure(r, c); return evalCell(r, c, 0); },
      getFormula: () => { ensure(r, c); return isF(g[r - 1][c - 1]) ? g[r - 1][c - 1] : ''; },
      setValue: v => { ensure(r, c); g[r - 1][c - 1] = (typeof v === 'string' && v !== '' && !isNaN(Number(v))) ? Number(v) : v; },
      setFormula: f => { ensure(r, c); g[r - 1][c - 1] = f; },
      copyTo: (dest, type) => {   // PASTE_FORMULA: relative references move with the cell
        const v = g[r - 1][c - 1], dr = dest.getRow() - r;
        g[dest.getRow() - 1][dest.getColumn() - 1] = isF(v) ? v.replace(REF, (all, col, n) => col + (Number(n) + dr)) : v;
      },
      getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc, getSheet: () => sheet
    };
  };
  const sheet = {
    getName: () => name, getRange: range,
    insertRowBefore: n => {
      moveRefs((col, k) => col + (k >= n ? k + 1 : k));
      g.splice(n - 1, 0, new Array(g[0].length).fill(''));
    },
    deleteRow: n => {
      g.splice(n - 1, 1);
      moveRefs((col, k) => k === n ? '#REF!' : col + (k > n ? k - 1 : k));
    },
    getLastRow: () => { let n = g.length; while (n > 0 && g[n - 1].every(v => v === '' || v === false)) n--; return n; },
    getLastColumn: () => { let w = 0; g.forEach(r => r.forEach((v, i) => { if (v !== '') w = Math.max(w, i + 1); })); return w; },
    grid: g,
    /** the tab as the tests see it: dates as yyyy-mm-dd, Balance computed */
    view: () => g.map((row, i) => row.map((v, j) => { const x = evalCell(i + 1, j + 1, 0); return x instanceof Date ? ymd(x) : x; }))
  };
  return sheet;
}

const signed = buf => Array.from(buf).map(b => b > 127 ? b - 256 : b);
const bytes = x => typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(x.map(b => b & 255));
const b64url = buf => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

/**
 * rows: the Andrew-Cash tab (see sheet.json). share: { owner, editors: [], viewers: [] } (change it, then clearCache()).
 * gsPaths: the .gs files, loaded in order into one global scope like one Apps Script project.
 * clientId: replaces the SA_CLIENT_ID line, like deploy.js does.
 */
function load(rows, gsPaths, opts) {
  const o = opts || {};
  const sheet = makeSheet(TAB, JSON.parse(JSON.stringify(rows)));
  const props = {}; let cache = {};
  const share = o.share || { owner: 'owner@example.com', editors: [], viewers: [] };
  const user = m => ({ getEmail: () => m });
  const ss = { getSheetByName: n => n === TAB ? sheet : null, getId: () => 'test-sheet', getSpreadsheetTimeZone: () => 'America/Nassau',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/test-sheet/edit' };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush() {}, CopyPasteType: { PASTE_FORMULA: 'formula' } },
    DriveApp: { getFileById: () => ({ getOwner: () => user(share.owner), getEditors: () => share.editors.map(user),
      getViewers: () => share.viewers.map(user) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; },
      deleteProperty: k => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    UrlFetchApp: { fetch: url => {
      const tok = decodeURIComponent(new URL(url).searchParams.get('id_token') || '');
      let p = null; try { p = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString('utf8')); } catch (e) { }
      const ok = p && p.exp * 1000 > Date.now();
      return { getResponseCode: () => ok ? 200 : 400, getContentText: () => JSON.stringify(ok ? p : { error: 'invalid_token' }) };
    } },
    ScriptApp: { AuthMode: { FULL: 'full' }, requireAllScopes() {} },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, tz, f) => { if (f !== 'yyyy-MM-dd') throw new Error('fake formatDate: ' + f); return ymd(d); },
      parseDate: (s, tz, f) => dateOf(s),
      base64EncodeWebSafe: x => b64url(bytes(x)),
      base64DecodeWebSafe: s => signed(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
      newBlob: b => ({ getDataAsString: () => bytes(b).toString('utf8') }),
      computeHmacSha256Signature: (v, k) => signed(crypto.createHmac('sha256', k).update(v).digest()),
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, s) => signed(crypto.createHash(alg).update(s).digest())
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ text: s, setMimeType() { return this; } }) },
    Logger: { log: () => {} },
    JSON, String, Number, Date, Math, Object, Error, Array
  };
  vm.createContext(ctx);
  [].concat(gsPaths).forEach(f => {
    let src = fs.readFileSync(f, 'utf8');
    if (o.clientId) src = src.replace(/^var SA_CLIENT_ID = '[^']*';/m, "var SA_CLIENT_ID = '" + o.clientId + "';");
    vm.runInContext(src, ctx, { filename: f });
  });
  /** Someone types into the sheet by hand (fires the sheet's handleEdit → AddNewRow, like the real trigger). */
  function handEdit(r, c, v) {
    sheet.getRange(r, c).setValue(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? dateOf(v) : v);
    if (vm.runInContext('typeof AddNewRow', ctx) === 'function')
      ctx.AddNewRow({ source: { getActiveSheet: () => sheet }, range: sheet.getRange(r, c) });
  }
  return { ctx, sheet, props, share, handEdit, clearCache: () => { cache = {}; } };
}

module.exports = { load };
