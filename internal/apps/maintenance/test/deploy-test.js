// Runs gas/deploy.js (and so the shared google-sheet/deploy.js) against a fake Apps Script API and Google token endpoint.
//   node test/deploy-test.js
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { execFile } = require('child_process');
const assert = require('assert');

const root = path.join(__dirname, '..');
const DEPLOY = path.join(root, 'gas', 'deploy.js');
const SCRIPT_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefghij';
const DEP_ID = (fs.readFileSync(path.join(root, 'config.js'), 'utf8').match(/\/macros\/s\/([^/]+)\/exec/) || [])[1];
const CLIENT_ID = (fs.readFileSync(path.join(root, 'config.js'), 'utf8').match(/clientId:\s*'([^']+)'/) || [])[1];

const state = {
  files: [
    { name: 'appsscript', type: 'JSON', source: '{"timeZone":"America/New_York","webapp":{"executeAs":"USER_DEPLOYING","access":"ANYONE_ANONYMOUS"}}' },
    { name: 'Code', type: 'SERVER_JS', source: 'function onOpen() { /* the sheet owner\'s own code */ }' },
    { name: 'MaintenanceApp', type: 'SERVER_JS', source: "var MA_CLIENT_ID = 'old';\nfunction doGet() {}" }
  ],
  versions: [{ versionNumber: 1, description: 'first' }, { versionNumber: 2, description: 'second' }],
  deployedVersion: 2, puts: 0, tokenCalls: 0
};
state.initialFiles = state.files;   // what versions 1 and 2 run

function json(res, code, v) { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); }
const srv = http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/token') { state.tokenCalls++; return json(res, 200, { access_token: 'AT', expires_in: 3600 }); }
    if (u.pathname === '/exec') return json(res, 200, { ok: false, code: 'signin', error: 'Sign in required' });
    if (u.pathname === '/exec-auth') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<html>Authorization is required to perform that action.</html>'); }
    if (req.headers.authorization !== 'Bearer AT') return json(res, 401, { error: { message: 'no auth' } });
    const base = '/v1/projects/' + SCRIPT_ID;
    if (!u.pathname.startsWith(base)) return json(res, 404, { error: { message: 'Requested entity was not found.' } });
    const p = u.pathname.slice(base.length), b = body ? JSON.parse(body) : {};
    if (p === '/deployments/' + DEP_ID && req.method === 'GET')
      return json(res, 200, { deploymentId: DEP_ID, deploymentConfig: { versionNumber: state.deployedVersion }, entryPoints: [{ entryPointType: 'WEB_APP' }] });
    if (p === '/deployments/' + DEP_ID && req.method === 'PUT') {
      assert.strictEqual(b.deploymentConfig.scriptId, SCRIPT_ID);
      state.deployedVersion = b.deploymentConfig.versionNumber; return json(res, 200, {});
    }
    if (p === '/content' && req.method === 'GET') {
      const vn = u.searchParams.get('versionNumber'), v = vn && state.versions.find(x => x.versionNumber === Number(vn));
      const files = v ? (v.files || state.initialFiles) : state.files;
      return json(res, 200, { scriptId: SCRIPT_ID, files: files.map(f => ({ ...f, createTime: 'x', functionSet: {} })) });
    }
    if (p === '/content' && req.method === 'PUT') { state.puts++; state.files = b.files; return json(res, 200, b); }
    if (p === '/versions' && req.method === 'POST') {
      const v = { versionNumber: state.versions.length + 1, description: b.description, files: state.files }; state.versions.push(v);
      return json(res, 200, { versionNumber: v.versionNumber, description: v.description });
    }
    if (p === '/versions' && req.method === 'GET') return json(res, 200, { versions: state.versions.map(v => ({ versionNumber: v.versionNumber, description: v.description })) });
    json(res, 404, { error: { message: 'unknown ' + req.method + ' ' + p } });
  });
});

let home, port;
function run(...args) {
  return new Promise(resolve => execFile(process.execPath, [DEPLOY, ...args], {
    env: { ...process.env, SHEET_DEPLOY_HOME: home, SHEET_DEPLOY_API: 'http://127.0.0.1:' + port, SHEET_DEPLOY_TOKEN_URL: 'http://127.0.0.1:' + port + '/token' }
  }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, out: stdout + stderr })));
}

let passed = 0;
function check(name, cond, extra) { if (!cond) { console.error('FAIL ' + name + (extra ? '\n' + extra : '')); process.exitCode = 1; } else { passed++; console.log('ok   ' + name); } }

(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); port = srv.address().port;
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-deploy-'));
  const deployJson = path.join(root, 'gas', 'deploy.json');
  const savedDeployJson = fs.existsSync(deployJson) ? fs.readFileSync(deployJson) : null;
  process.env.SHEET_DEPLOY_SKIP_CHECK = '1';   // the smoke test would call the real web app URL
  try {
    if (savedDeployJson) fs.unlinkSync(deployJson);
    let r = await run();
    check('asks for the script ID', r.code !== 0 && /--script-id/.test(r.out), r.out);

    r = await run('--script-id', SCRIPT_ID);
    check('asks for the OAuth client', r.code !== 0 && /client\.json/.test(r.out), r.out);

    fs.writeFileSync(path.join(home, 'client.json'), JSON.stringify({ installed: { client_id: 'cid', client_secret: 'cs' } }));
    r = await run();
    check('asks to sign in', r.code !== 0 && /deploy\.js login/.test(r.out), r.out);

    fs.writeFileSync(path.join(home, 'token.json'), JSON.stringify({ refresh_token: 'RT' }));
    r = await run('--dry-run');
    check('dry run changes nothing', r.code === 0 && state.puts === 0 && state.versions.length === 2 && /Dry run/.test(r.out), r.out);
    check('script ID saved', JSON.parse(fs.readFileSync(deployJson, 'utf8')).scriptId === SCRIPT_ID);

    r = await run();
    const app = state.files.find(f => f.name === 'MaintenanceApp');
    const shared = state.files.find(f => f.name === 'SheetAccess');
    const repoSrc = fs.readFileSync(path.join(root, 'gas', 'MaintenanceApp.gs'), 'utf8');
    check('deploy succeeds', r.code === 0, r.out);
    check('MaintenanceApp replaced with repo code', app && app.source === repoSrc);
    check('shared SheetAccess added', shared && shared.type === 'SERVER_JS' && shared.source.includes('function doGet'));
    check('client ID filled in from config.js', shared.source.includes("var SA_CLIENT_ID = '" + CLIENT_ID + "';") && !shared.source.includes('PASTE-YOUR'));
    check('other files kept', state.files.length === 4 && state.files.find(f => f.name === 'Code').source.includes('owner\'s own code')
      && state.files.find(f => f.name === 'appsscript').source.includes('ANYONE_ANONYMOUS'));
    check('only name/type/source sent', state.files.every(f => Object.keys(f).sort().join() === 'name,source,type'));
    check('new version created and deployed', state.versions.length === 3 && state.deployedVersion === 3, r.out);
    check('backup written', fs.readdirSync(path.join(home, 'backups')).length === 1);

    r = await run();
    check('second deploy skips identical push', r.code === 0 && state.puts === 1 && /already up to date/.test(r.out), r.out);
    check('nothing deployed when the live version already runs the code', state.versions.length === 3 && state.deployedVersion === 3 && /Nothing deployed/.test(r.out), r.out);

    r = await run('--force');
    check('--force deploys a new version anyway', r.code === 0 && state.puts === 1 && state.versions.length === 4 && state.deployedVersion === 4, r.out);

    r = await run('rollback', '2');
    check('rollback points the deployment at version 2', r.code === 0 && state.deployedVersion === 2, r.out);

    r = await run('status');
    check('status lists versions', r.code === 0 && /Deployed version: 2/.test(r.out) && /   4 /.test(r.out), r.out);

    // after-deploy check against a fake web app URL
    delete process.env.SHEET_DEPLOY_SKIP_CHECK;
    process.env.SHEET_DEPLOY_CHECK_URL = 'http://127.0.0.1:' + port + '/exec';
    r = await run();   // the live version (2) is older than the pushed code, so this deploys
    check('deploys when the code is pushed but the live version is older', r.code === 0 && state.puts === 1 && state.deployedVersion === 5, r.out);
    check('after-deploy check passes on a signin answer', r.code === 0 && /Check OK/.test(r.out), r.out);
    process.env.SHEET_DEPLOY_CHECK_URL = 'http://127.0.0.1:' + port + '/exec-auth';
    r = await run('--force');
    check('after-deploy check flags a permissions page', r.code === 2 && /maSetup/.test(r.out), r.out);
    delete process.env.SHEET_DEPLOY_CHECK_URL;
  } finally {
    if (savedDeployJson) fs.writeFileSync(deployJson, savedDeployJson); else if (fs.existsSync(deployJson)) fs.unlinkSync(deployJson);
    fs.rmSync(home, { recursive: true, force: true });
    srv.close();
  }
  console.log('\n' + passed + ' checks passed' + (process.exitCode ? ', some FAILED' : ''));
})();
