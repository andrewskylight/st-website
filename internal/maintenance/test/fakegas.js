// Minimal Google Apps Script emulation to run SheetAccess.gs + MaintenanceApp.gs unchanged in Node.
// Fake sign-in tokens are "x.<base64url JSON payload>.sig" (see makeToken).
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');

const CLIENT_ID = 'test-client.apps.googleusercontent.com';

function makeToken(email, opts = {}) {
  const payload = { aud: CLIENT_ID, email, email_verified: true, name: opts.name || email.split('@')[0],
    exp: Math.floor(Date.now() / 1000) + (opts.ttl || 3600), ...opts.extra };
  return 'x.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.sig';
}

const moves = { count: 0, writes: 0, inserts: 0 };   // how many moveRows / setValue / insertRowAfter calls the script made
function makeSheet(name, grid) {
  const g = grid.map(r => r.slice());
  const width = () => Math.max(0, ...g.map(r => r.length));
  return {
    getName: () => name,
    getLastRow: () => { let n = g.length; while (n > 0 && g[n - 1].every(v => v === '')) n--; return n; },
    getLastColumn: () => width(),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getRow: () => r, getNumRows: () => nr,
      setValue: v => {   // like Sheets, a value is stored as shown (dates are written as text by the script)
        while (g.length < r) g.push([]);
        while (g[r - 1].length < c) g[r - 1].push('');
        g[r - 1][c - 1] = String(v); moves.writes++;
      },
      getDisplayValues: () => g.slice(r - 1, r - 1 + nr).map(row => {
        const out = []; for (let j = 0; j < nc; j++) out.push(String(row[c - 1 + j] ?? '')); return out; })
    }),
    // Sheet.moveRows(rowSpec, destinationIndex): rows of rowSpec go before row destinationIndex (original numbering)
    moveRows: (range, dest) => {
      const r = range.getRow(), n = range.getNumRows();
      if (dest >= r && dest <= r + n) return;
      while (g.length < Math.max(r + n - 1, dest - 1)) g.push([]);
      const rows = g.splice(r - 1, n);
      g.splice(dest > r ? dest - 1 - n : dest - 1, 0, ...rows);
      moves.count++;
    },
    // Sheet.insertRowAfter(afterPosition): a new empty row below that row
    insertRowAfter: after => { while (g.length < after) g.push([]); g.splice(after, 0, []); moves.inserts++; },
    // Sheet.insertRowBefore(beforePosition) / Sheet.deleteRow(rowPosition)
    insertRowBefore: before => { while (g.length < before - 1) g.push([]); g.splice(before - 1, 0, []); moves.inserts++; },
    deleteRow: r => { g.splice(r - 1, 1); moves.deletes = (moves.deletes || 0) + 1; },
    grid: g
  };
}

function load(sheetJson, gsPaths) {
  const tabs = JSON.parse(fs.readFileSync(sheetJson, 'utf8'));
  const sheets = {}; for (const k in tabs) sheets[k] = makeSheet(k, tabs[k]);
  const share = { owner: 'andrew@sailtomorrow.com', editors: ['dave@example.com'], viewers: ['hector.crew@gmail.com'] };
  const cache = new Map(), props = new Map();
  const clock = { skew: 0 };   // ms added to the script's clock (to test expiry)
  class FDate extends Date { static now() { return Date.now() + clock.skew; } }
  const bytes = buf => Array.from(buf).map(b => b > 127 ? b - 256 : b);
  const buf = x => Array.isArray(x) ? Buffer.from(x.map(b => (b + 256) % 256)) : Buffer.from(String(x), 'utf8');
  const ss = {
    getSheetByName: n => sheets[n] || null, getId: () => 'sheet-id',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/sheet-id/edit',
    getSpreadsheetTimeZone: () => 'America/New_York'
  };
  const user = e => ({ getEmail: () => e });
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush: () => {} },
    DriveApp: { getFileById: () => ({
      getOwner: () => user(share.owner), getEditors: () => share.editors.map(user), getViewers: () => share.viewers.map(user) }) },
    CacheService: { getScriptCache: () => ({ get: k => cache.has(k) ? cache.get(k) : null, put: (k, v) => cache.set(k, v) }) },
    UrlFetchApp: { fetch: url => {
      const tok = decodeURIComponent(new URL(url).searchParams.get('id_token'));
      let info = null;
      try { info = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()); } catch (e) { /* bad token */ }
      const ok = info && !info.bad;
      return { getResponseCode: () => ok ? 200 : 400, getContentText: () => JSON.stringify(ok ? { ...info, email_verified: String(info.email_verified) } : { error: 'invalid_token' }) };
    } },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => props.has(k) ? props.get(k) : null, setProperty: (k, v) => props.set(k, String(v)), deleteProperty: k => props.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, s) => bytes(crypto.createHash('sha256').update(s).digest()),
      computeHmacSha256Signature: (v, k) => bytes(crypto.createHmac('sha256', buf(k)).update(buf(v)).digest()),
      base64EncodeWebSafe: x => buf(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64DecodeWebSafe: s => { if (!/^[A-Za-z0-9_=-]*$/.test(s)) throw new Error('Could not decode string.'); return bytes(Buffer.from(s, 'base64url')); },
      newBlob: b => ({ getDataAsString: () => buf(b).toString('utf8') }),
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, tz, fmt) => {   // only the 'MM/dd/yy' the script uses
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: '2-digit', month: '2-digit', day: '2-digit' })
          .formatToParts(d).map(x => [x.type, x.value]));
        return fmt.replace('MM', p.month).replace('dd', p.day).replace('yy', p.year);
      }
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ text: s, setMimeType() { return this; } }) },
    Logger: { log: () => {} },
    JSON, String, Number, Date: FDate, Math, Object, Error, Array
  };
  vm.createContext(ctx);
  // like Apps Script: every file of the project shares one global scope
  [].concat(gsPaths).forEach(p => vm.runInContext(
    fs.readFileSync(p, 'utf8').replace(/var SA_CLIENT_ID = '[^']*';/, "var SA_CLIENT_ID = '" + CLIENT_ID + "';"), ctx));
  return { ctx, sheets, share, cache, props, clock, moves };
}

module.exports = { load, makeToken, CLIENT_ID };
