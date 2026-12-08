// Serves the app (port 8080) and a fake Apps Script endpoint (port 8090, another origin like the real thing).
// The endpoint runs the real ../google-sheet/SheetAccess.gs + gas/LedgerApp.gs, plus the sheet's own Globals/Shared/OnEdit
// (test/sheet-script/), on test/sheet.json. Google sign-in is faked by test/phone.js.
const http = require('http'), fs = require('fs'), path = require('path');
const { load } = require('./fakegas');
const root = path.join(__dirname, '..');
const shared = path.join(root, '..', 'google-sheet');
const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const share = { owner: 'andrew@sailtomorrow.com', editors: ['editor@example.com'], viewers: ['viewer@example.com'] };
const gas = load(require('./sheet.json').rows,
  [path.join(shared, 'SheetAccess.gs'), path.join(root, 'gas', 'LedgerApp.gs')]
    .concat(['Globals.gs', 'Shared.gs', 'OnEdit.gs'].map(f => path.join(__dirname, 'sheet-script', f))),
  { clientId: CLIENT_ID, share });
gas.ctx.lgSetup();
let apiDown = false, loseNext = false;   // loseNext: make the next write, then drop its answer (a lost connection)
const PORT = Number(process.env.PORT || 8080), API = PORT + 10;

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  if (p === '/config.js') {   // the real config.js points at Google; the tests use the fake endpoint
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' });
    return res.end('window.APP_CONFIG = ' + JSON.stringify({ clientId: CLIENT_ID, scriptUrl: 'http://localhost:' + API + '/exec' }) + ';');
  }
  const base = p.startsWith('/google-sheet/') ? path.join(root, '..') : root;   // ../google-sheet/ is /google-sheet/ here
  const f = path.join(base, p);
  if (!f.startsWith(base)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}).listen(PORT);

http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
  if (req.url.startsWith('/__ctl')) {   // test controls
    const u = new URL(req.url, 'http://x');
    if (u.searchParams.has('down')) apiDown = u.searchParams.get('down') === '1';
    if (u.searchParams.has('loseNext')) loseNext = u.searchParams.get('loseNext') === '1';
    if (u.searchParams.has('handEdit')) { const [r, c, v] = JSON.parse(u.searchParams.get('handEdit')); gas.handEdit(r, c, v); }
    if (u.searchParams.has('share')) { Object.assign(share, JSON.parse(u.searchParams.get('share'))); gas.clearCache(); }
    res.writeHead(200, cors);
    return res.end(JSON.stringify({ apiDown, view: gas.sheet.view(), formulas: gas.sheet.grid.map(r => r[5]) }));
  }
  if (apiDown) { req.destroy(); return; }
  let body = ''; req.on('data', d => body += d);
  req.on('end', () => {
    const out = req.method === 'POST' ? gas.ctx.doPost({ postData: { contents: body } })
      : gas.ctx.doGet({ parameter: Object.fromEntries(new URL(req.url, 'http://x').searchParams) });
    if (req.method === 'POST' && loseNext) { loseNext = false; req.destroy(); return; }
    res.writeHead(200, cors); res.end(out.text);
  });
}).listen(API);
console.log('ready on :' + PORT + ' (fake script :' + API + ')');
