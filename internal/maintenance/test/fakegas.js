// Minimal Google Apps Script emulation to run MaintenanceApp.gs unchanged in Node.
// Fake sign-in tokens are "x.<base64url JSON payload>.sig" (see makeToken).
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');

const CLIENT_ID = 'test-client.apps.googleusercontent.com';

function makeToken(email, opts = {}) {
  const payload = { aud: CLIENT_ID, email, email_verified: true, name: opts.name || email.split('@')[0],
    exp: Math.floor(Date.now() / 1000) + (opts.ttl || 3600), ...opts.extra };
  return 'x.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.sig';
}

function makeSheet(name, grid) {
  const g = grid.map(r => r.slice());
  const width = () => Math.max(0, ...g.map(r => r.length));
  return {
    getName: () => name,
    getLastRow: () => { let n = g.length; while (n > 0 && g[n - 1].every(v => v === '')) n--; return n; },
    getLastColumn: () => width(),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getDisplayValues: () => g.slice(r - 1, r - 1 + nr).map(row => {
        const out = []; for (let j = 0; j < nc; j++) out.push(String(row[c - 1 + j] ?? '')); return out; })
    }),
    grid: g
  };
}

function load(sheetJson, gsPath) {
  const tabs = JSON.parse(fs.readFileSync(sheetJson, 'utf8'));
  const sheets = {}; for (const k in tabs) sheets[k] = makeSheet(k, tabs[k]);
  const share = { owner: 'andrew@sailtomorrow.com', editors: ['dave@example.com'], viewers: ['hector.crew@gmail.com'] };
  const cache = new Map();
  const ss = {
    getSheetByName: n => sheets[n] || null, getId: () => 'sheet-id',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/sheet-id/edit'
  };
  const user = e => ({ getEmail: () => e });
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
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
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, s) => Array.from(crypto.createHash('sha256').update(s).digest()).map(b => b > 127 ? b - 256 : b)
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ text: s, setMimeType() { return this; } }) },
    Logger: { log: () => {} },
    JSON, String, Number, Date, Math, Object, Error, Array
  };
  vm.createContext(ctx);
  const src = fs.readFileSync(gsPath, 'utf8').replace(/var MA_CLIENT_ID = '[^']*';/, "var MA_CLIENT_ID = '" + CLIENT_ID + "';");
  vm.runInContext(src, ctx);
  return { ctx, sheets, share, cache };
}

module.exports = { load, makeToken, CLIENT_ID };
