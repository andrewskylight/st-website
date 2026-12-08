// Serves the app (port 8081) and a fake Apps Script endpoint (port 8091, another origin like the real thing).
// The app's config.js is replaced with test values; Google sign-in is stubbed in the browser by the e2e test.
const http = require('http'), fs = require('fs'), path = require('path');
const { load, CLIENT_ID } = require('./fakegas');
const root = path.join(__dirname, '..');
const shared = path.join(root, '..', 'google-sheet');
const gas = load(path.join(__dirname, 'sheet.json'), [path.join(shared, 'SheetAccess.gs'), path.join(root, 'gas', 'MaintenanceApp.gs')]);
let apiDown = false, calls = 0, loseNext = false;

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/config.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' });
    return res.end('window.MA_CONFIG = ' + JSON.stringify({ clientId: CLIENT_ID, scriptUrl: 'http://localhost:8091/exec' }) + ';');
  }
  if (p.endsWith('/')) p += 'index.html';
  // the app is served at /, so ../google-sheet/ (the shared module) is /google-sheet/ here
  const base = p.startsWith('/google-sheet/') ? path.join(root, '..') : root;
  const f = path.join(base, p);
  if (!f.startsWith(base)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}).listen(8081);

http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__ctl') {   // test controls
    if (u.searchParams.has('down')) apiDown = u.searchParams.get('down') === '1';
    if (u.searchParams.has('loseNext')) loseNext = u.searchParams.get('loseNext') === '1';
    if (u.searchParams.has('unshare')) {
      const m = u.searchParams.get('unshare');
      gas.share.viewers = gas.share.viewers.filter(x => x !== m); gas.share.editors = gas.share.editors.filter(x => x !== m);
      gas.cache.clear();
    }
    if (u.searchParams.has('days')) gas.clock.skew = Number(u.searchParams.get('days')) * 86400000;   // move the script's clock
    if (u.searchParams.has('signoutall')) gas.ctx.maSignOutEveryone();
    if (u.searchParams.has('share')) { gas.share.viewers.push(u.searchParams.get('share')); gas.cache.clear(); }
    if (u.searchParams.has('cell')) {   // simulate a sheet edit: [tab,row,col,value] (1-based)
      const [tab, r, c, v] = JSON.parse(u.searchParams.get('cell'));
      const g = gas.sheets[tab].grid; while (g.length < r) g.push([]); while (g[r - 1].length < c) g[r - 1].push('');
      g[r - 1][c - 1] = v;
    }
    if (u.searchParams.has('col')) {   // read one column of a tab: [tab, col] (1-based)
      const [tab, c] = JSON.parse(u.searchParams.get('col'));
      res.writeHead(200, cors); return res.end(JSON.stringify(gas.sheets[tab].grid.map(r => r[c - 1] ?? '')));
    }
    if (u.searchParams.has('insertRow')) {   // simulate someone inserting a row in the sheet: [tab, row, values]
      const [tab, r, vals] = JSON.parse(u.searchParams.get('insertRow'));
      gas.sheets[tab].grid.splice(r - 1, 0, vals);
    }
    res.writeHead(200, cors); return res.end(JSON.stringify({ apiDown, calls, moves: gas.moves.count, writes: gas.moves.writes, inserts: gas.moves.inserts }));
  }
  if (apiDown) { req.destroy(); return; }
  calls++;
  if (req.method === 'POST') {   // the real web app gets POSTs as text/plain, so no CORS preflight either
    let body = ''; req.on('data', d => { body += d; });
    req.on('end', () => {
      const out = gas.ctx.doPost({ parameter: Object.fromEntries(u.searchParams), postData: { contents: body, type: req.headers['content-type'] } });
      if (loseNext) { loseNext = false; req.destroy(); return; }   // made, but the answer never arrives
      res.writeHead(200, cors); res.end(out.text);
    });
    return;
  }
  const out = gas.ctx.doGet({ parameter: Object.fromEntries(u.searchParams) });
  res.writeHead(200, cors); res.end(out.text);
}).listen(8091);
console.log('ready');
