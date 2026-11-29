// Serves the app (port 8081) and a fake Apps Script endpoint (port 8091, another origin like the real thing).
// The app's config.js is replaced with test values; Google sign-in is stubbed in the browser by the e2e test.
const http = require('http'), fs = require('fs'), path = require('path');
const { load, CLIENT_ID } = require('./fakegas');
const root = path.join(__dirname, '..');
const gas = load(path.join(__dirname, 'sheet.json'), path.join(root, 'gas', 'MaintenanceApp.gs'));
let apiDown = false, calls = 0;

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/config.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' });
    return res.end('window.MA_CONFIG = ' + JSON.stringify({ clientId: CLIENT_ID, scriptUrl: 'http://localhost:8091/exec' }) + ';');
  }
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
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
    res.writeHead(200, cors); return res.end(JSON.stringify({ apiDown, calls }));
  }
  if (apiDown) { req.destroy(); return; }
  calls++;
  const out = gas.ctx.doGet({ parameter: Object.fromEntries(u.searchParams) });
  res.writeHead(200, cors); res.end(out.text);
}).listen(8091);
console.log('ready');
