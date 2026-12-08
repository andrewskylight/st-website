// Minimal Google Apps Script emulation to run SheetAccess.gs + LedgerApp.gs (and the sheet's own Shared.gs) unchanged in Node.
// Also the PHX book: gas/phx/PhxApp.gs with the PHX-Cash sheet's own script (test/phx-sheet-script/), several tabs,
// and a fake Stripe (opts.stripe: { 'yyyy-mm-dd': [{ name, quantity, amount, product }] }).
// Each tab is a grid of values and formulas. Like Google Sheets: inserting or deleting rows moves the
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
  // =if(G3=TRUE,F4+E3-D3,F4) (the ledger's Balance); other tabs: =SUMPRODUCT($B$1:$G$1,B2:G2), =SUM(H2:H9),
  // and plain arithmetic of cells (=C2*30-C6)
  function evalCell(r, c, depth) {
    const v = (g[r - 1] || [])[c - 1];
    if (!isF(v)) return v === undefined ? '' : v;
    if (v.indexOf('#REF!') >= 0 || depth > 5000) return '#REF!';
    const at = (a1, d) => { const k = a1.replace(/\$/g, '').match(/^([A-Z]+)(\d+)$/); return evalCell(Number(k[2]), colNum(k[1]), d); };
    const n0 = x => (x === '' || x === false ? 0 : Number(x) || 0);
    let sp = v.match(/^=SUMPRODUCT\((\$?[A-Z]+\$?\d+):(\$?[A-Z]+\$?\d+),([A-Z]+\d+):([A-Z]+\d+)\)$/i);
    if (sp) {
      const a = sp[1].replace(/\$/g, '').match(/^([A-Z]+)(\d+)$/), b = sp[3].match(/^([A-Z]+)(\d+)$/), e = sp[4].match(/^([A-Z]+)(\d+)$/);
      let sum = 0;
      for (let k = 0; k <= colNum(e[1]) - colNum(b[1]); k++) sum += n0(evalCell(Number(a[2]), colNum(a[1]) + k, depth + 1)) * n0(evalCell(Number(b[2]), colNum(b[1]) + k, depth + 1));
      return sum;
    }
    sp = v.match(/^=SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/i);
    if (sp) { let sum = 0; for (let k = Number(sp[2]); k <= Number(sp[4]); k++) sum += n0(evalCell(k, colNum(sp[1]), depth + 1)); return sum; }
    if (!/^=if\(/i.test(v)) {
      const js = v.slice(1).replace(/\$?([A-Z]{1,2})\$?(\d+)/g, (all, col, n) => '(' + n0(evalCell(Number(n), colNum(col), depth + 1)) + ')');
      if (!/^[\d\s().+\-*/]+$/.test(js)) throw new Error('fake sheet: unknown formula ' + v);
      return Function('return ' + js)();
    }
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
    const self = {
      getValues: () => { ensure(r + nr - 1, c + nc - 1); return g.slice(r - 1, r - 1 + nr).map((row, i) => row.slice(c - 1, c - 1 + nc).map((v, j) => evalCell(r + i, c + j, 0))); },
      getFormulas: () => { ensure(r + nr - 1, c + nc - 1); return g.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc).map(v => isF(v) ? v : '')); },
      setValues: vs => { ensure(r + nr - 1, c + nc - 1); vs.forEach((row, i) => row.forEach((v, j) => { g[r - 1 + i][c - 1 + j] = v; })); },
      clearContent: () => { ensure(r + nr - 1, c + nc - 1); for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) g[r - 1 + i][c - 1 + j] = ''; return self; },
      setNumberFormat: () => self,
      getA1Notation: () => { let s = '', k = c; while (k > 0) { const m = (k - 1) % 26; s = String.fromCharCode(65 + m) + s; k = Math.floor((k - 1) / 26); } return s + r; },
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
    const setValue = self.setValue; self.setValue = v => { setValue(v); return self; };
    return self;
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
  const tabs = {};   // rows: the ledger tab's rows, or { tabName: rows } (the first one is the ledger)
  const given = Array.isArray(rows) ? { [o.tab || TAB]: rows } : rows;
  Object.keys(given).forEach(n => { tabs[n] = makeSheet(n, JSON.parse(JSON.stringify(given[n]))); });
  const sheet = tabs[Object.keys(tabs)[0]];
  const stripe = o.stripe || {};
  const props = {}; let cache = {};
  const share = o.share || { owner: 'owner@example.com', editors: [], viewers: [] };
  const user = m => ({ getEmail: () => m });
  const ss = { getSheetByName: n => tabs[n] || null, toast() {}, getId: () => 'test-sheet', getSpreadsheetTimeZone: () => 'America/Nassau',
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
      if (url.startsWith('https://api.stripe.com/')) return fakeStripe(url);
      const tok = decodeURIComponent(new URL(url).searchParams.get('id_token') || '');
      let p = null; try { p = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString('utf8')); } catch (e) { }
      const ok = p && p.exp * 1000 > Date.now();
      return { getResponseCode: () => ok ? 200 : 400, getContentText: () => JSON.stringify(ok ? p : { error: 'invalid_token' }) };
    } },
    ScriptApp: { AuthMode: { FULL: 'full' }, requireAllScopes() {} },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, tz, f) => {
        const p = n => String(n).padStart(2, '0');
        if (f === 'yyyy-MM-dd') return ymd(d);
        if (f === 'yyyy/MM/dd') return ymd(d).replace(/-/g, '/');
        if (f === 'MM/dd/yy') return p(d.getMonth() + 1) + '/' + p(d.getDate()) + '/' + p(d.getFullYear() % 100);
        throw new Error('fake formatDate: ' + f);
      },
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
    JSON, String, Number, Date, Math, Object, Error, Array, URL
  };
  // Stripe: checkout sessions of a day, each with one line item (opts.stripe[yyyy-mm-dd] = [{ name, product, quantity, amount }])
  function fakeStripe(url) {
    const ans = o => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(o) });
    const li = url.match(/checkout\/sessions\/([^/]+)\/line_items/);
    const all = [];
    Object.keys(stripe).forEach(day => stripe[day].forEach((x, i) => all.push(Object.assign({ id: day + '-' + i, day }, x))));
    if (li) {
      const x = all.find(s => s.id === li[1]);
      return ans({ data: [{ quantity: x.quantity, amount_total: Math.round(x.amount * 100), price: { product: { name: x.product } } }] });
    }
    const gte = Number(new URL(url).searchParams.get('created[gte]')) * 1000;
    const day = ymd(new Date(gte));
    return ans({ data: all.filter(s => s.day === day).map(s => ({ id: s.id, payment_status: 'paid', customer_details: { name: s.name } })) });
  }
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
  return { ctx, sheet, tabs, props, share, stripe, handEdit, clearCache: () => { cache = {}; } };
}

module.exports = { load };
