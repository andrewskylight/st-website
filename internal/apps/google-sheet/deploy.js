// Shared deploy for a sheet web app: pushes the project's Apps Script files (SheetAccess.gs plus
// the project's own file) to the sheet's Apps Script project and moves the existing web app
// deployment to a new version, so the /exec URL stays the same.
// Uses the Google Apps Script API. No npm packages needed (Node 18+).
//
// Each project has a small gas/deploy.js that calls this with its own settings:
//
//   require('<path>/google-sheet/deploy.js').run({
//     name: 'MaintenanceApp',                        // shown in version descriptions
//     files: [ { name: 'SheetAccess', path: '.../google-sheet/SheetAccess.gs' },
//              { name: 'MaintenanceApp', path: __dirname + '/MaintenanceApp.gs' } ],
//     configJs: __dirname + '/../config.js',         // the app's config.js (clientId, scriptUrl)
//     deployJson: __dirname + '/deploy.json',        // where the script ID is saved
//     home: '~/.st-maintenance-deploy',              // sign-in for deploying (outside the repo)
//     setupFunction: 'maSetup',                      // named in the hint when new permissions are needed
//     scriptUrl: '...'                               // optional: the web app URL, when config.js lists several
//   });
//
// Commands (the same for every project):
//   node deploy.js login                 sign in with Google (once; stays signed in)
//   node deploy.js                       push the script and deploy a new version
//   node deploy.js --dry-run             show what would change, change nothing
//   node deploy.js --force               deploy a new version even when nothing changed
//   node deploy.js status                show the deployed version and recent versions
//   node deploy.js rollback <version>    point the web app back at an older version
//   node deploy.js --script-id <id>      save the script ID (once), then deploy
//
// Only the listed files are replaced. Other files in the Apps Script project are kept as they are.
// The client ID is written into the SA_CLIENT_ID line from config.js on the way.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const crypto = require('crypto'), { execFileSync, spawn } = require('child_process');

const API = process.env.SHEET_DEPLOY_API || 'https://script.googleapis.com';
const AUTH_URL = process.env.SHEET_DEPLOY_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = process.env.SHEET_DEPLOY_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const SCOPES = ['https://www.googleapis.com/auth/script.projects', 'https://www.googleapis.com/auth/script.deployments'];
const CLIENT_LINE = /^var SA_CLIENT_ID = '[^']*';/m;

let O = null, HOME = null;   // the project's settings, set by run()

function die(msg) { console.error('\n' + msg); process.exit(1); }
function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }
function writeJson(f, v, mode) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n', mode ? { mode } : undefined); }

// ---------- settings ----------

function appConfig() {
  const js = fs.readFileSync(O.configJs, 'utf8');
  const clientId = (js.match(/clientId:\s*'([^']+)'/) || [])[1];
  const scriptUrl = O.scriptUrl || (js.match(/scriptUrl:\s*'([^']+)'/) || [])[1];   // O.scriptUrl: a config.js with several
  if (!clientId || clientId.indexOf('.apps.googleusercontent.com') < 0) die('config.js has no clientId. Fill it in first (see the app SETUP.md).');
  const dep = scriptUrl && (scriptUrl.match(/\/macros\/s\/([^/]+)\/exec/) || [])[1];
  if (!dep) die('config.js has no scriptUrl ending in /exec. Do the first deployment by hand (see the app SETUP.md).');
  return { clientId, scriptUrl, deploymentId: dep };
}

function scriptId(args) {
  const i = args.indexOf('--script-id');
  const saved = readJson(O.deployJson) || {};
  if (i >= 0) {
    const id = (args[i + 1] || '').trim();
    if (!/^[\w-]{20,}$/.test(id)) die('--script-id needs the Script ID from Apps Script → Project Settings.');
    saved.scriptId = id; writeJson(O.deployJson, saved);
    console.log('Saved the script ID to ' + path.basename(O.deployJson) + ' (commit it, it is not a secret).');
  }
  if (!saved.scriptId) die('No script ID yet. In the sheet: Extensions → Apps Script → Project Settings (gear) → copy "Script ID", then run:\n  node deploy.js --script-id <the id>');
  return saved.scriptId;
}

// ---------- sign-in (OAuth for an installed app, loopback + PKCE) ----------

function oauthClient() {
  const c = readJson(path.join(HOME, 'client.json'));
  const k = c && (c.installed || c.web || c);
  if (!k || !k.client_id) die('No OAuth client found. Download the Desktop app client JSON from Google Cloud and save it as\n  ' + path.join(HOME, 'client.json') + '\n(see google-sheet/README.md, "Deploying").');
  return k;
}

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    const ch = spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true });
    ch.on('error', () => {});   // no browser opener: the URL is printed too
    ch.unref();
  } catch (e) { /* the URL is printed too */ }
}

async function tokenRequest(params) {
  const res = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error_description || body.error || ('HTTP ' + res.status)), { oauth: body.error });
  return body;
}

async function login() {
  const c = oauthClient();
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(12).toString('hex');
  const code = await new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/') { res.writeHead(404); return res.end(); }
      const ok = u.searchParams.get('state') === state && u.searchParams.get('code');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(ok ? '<h2>Signed in. You can close this tab.</h2>' : '<h2>Sign-in failed: ' + (u.searchParams.get('error') || 'bad state') + '</h2>');
      srv.close();
      ok ? resolve({ code: u.searchParams.get('code'), redirect: srv.redirect }) : reject(new Error(u.searchParams.get('error') || 'state mismatch'));
    });
    srv.listen(0, '127.0.0.1', () => {
      srv.redirect = 'http://127.0.0.1:' + srv.address().port + '/';
      const url = AUTH_URL + '?' + new URLSearchParams({
        client_id: c.client_id, redirect_uri: srv.redirect, response_type: 'code', scope: SCOPES.join(' '),
        access_type: 'offline', prompt: 'consent', state, code_challenge: challenge, code_challenge_method: 'S256'
      });
      console.log('Opening your browser to sign in. Use the account that owns the sheet.\nIf it does not open, go to:\n\n' + url + '\n');
      openBrowser(url);
    });
  });
  const tok = await tokenRequest({ client_id: c.client_id, client_secret: c.client_secret || '', code: code.code,
    code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: code.redirect });
  if (!tok.refresh_token) die('Google did not return a refresh token. Run login again.');
  writeJson(path.join(HOME, 'token.json'), { refresh_token: tok.refresh_token, scope: tok.scope }, 0o600);
  console.log('Signed in. Saved to ' + path.join(HOME, 'token.json'));
}

let accessToken = null;
async function token() {
  if (accessToken) return accessToken;
  const c = oauthClient(), t = readJson(path.join(HOME, 'token.json'));
  if (!t || !t.refresh_token) die('Not signed in. Run: node deploy.js login');
  try {
    accessToken = (await tokenRequest({ client_id: c.client_id, client_secret: c.client_secret || '', refresh_token: t.refresh_token, grant_type: 'refresh_token' })).access_token;
  } catch (e) {
    if (e.oauth === 'invalid_grant') die('Your sign-in expired or was revoked. Run: node deploy.js login');
    throw e;
  }
  return accessToken;
}

// ---------- Apps Script API ----------

async function api(method, p, body) {
  const res = await fetch(API + '/v1/' + p, {
    method, headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text(); let data = {}; try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { raw: text }; }
  if (!res.ok) {
    const msg = (data.error && data.error.message) || data.raw || ('HTTP ' + res.status);
    let hint = '';
    if (/User has not enabled the Apps Script API/i.test(msg)) hint = '\nTurn it on at https://script.google.com/home/usersettings (Google Apps Script API → On), wait a minute, try again.';
    else if (/has not been used in project|is disabled/i.test(msg)) hint = '\nEnable "Apps Script API" for the Google Cloud project that owns your OAuth client: https://console.cloud.google.com/apis/library/script.googleapis.com';
    else if (res.status === 404) hint = '\nCheck the script ID in ' + path.basename(O.deployJson) + ' and that you signed in as the sheet owner.';
    else if (res.status === 403) hint = '\nSign in with the account that owns the sheet: node deploy.js login';
    die('Apps Script API ' + method + ' ' + p + ' failed: ' + msg + hint);
  }
  return data;
}

function gitInfo() {
  try {
    const cwd = path.dirname(O.deployJson);
    const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['status', '--porcelain', '--'].concat(O.files.map(f => f.path)), { cwd, encoding: 'utf8' }).trim() !== '';
    return { sha, dirty };
  } catch (e) { return { sha: '', dirty: false }; }
}

/** The files to push, with the client ID filled in: [{ name, source }]. */
function buildSources(clientId) {
  let filled = false;
  const out = O.files.map(f => {
    let src = fs.readFileSync(f.path, 'utf8');
    if (CLIENT_LINE.test(src)) { src = src.replace(CLIENT_LINE, "var SA_CLIENT_ID = '" + clientId + "';"); filled = true; }
    return { name: f.name, source: src };
  });
  if (!filled) die('Could not find the SA_CLIENT_ID line in ' + O.files.map(f => path.basename(f.path)).join(' or ') + '.');
  return out;
}

async function deploy(args) {
  const dry = args.includes('--dry-run');
  const cfg = appConfig(), id = scriptId(args), git = gitInfo();
  const sources = buildSources(cfg.clientId);

  const dep = await api('GET', 'projects/' + id + '/deployments/' + cfg.deploymentId);
  const before = dep.deploymentConfig && dep.deploymentConfig.versionNumber;
  if (!(dep.entryPoints || []).some(e => e.entryPointType === 'WEB_APP')) die('Deployment ' + cfg.deploymentId + ' is not a web app.');

  const content = await api('GET', 'projects/' + id + '/content');
  const files = (content.files || []).map(f => ({ name: f.name, type: f.type, source: f.source }));
  const changes = sources.map(s => {
    const idx = files.findIndex(f => f.name === s.name && f.type === 'SERVER_JS');
    return { name: s.name, source: s.source, idx, old: idx >= 0 ? files[idx].source : null };
  });

  console.log('Script project: ' + files.length + ' file(s): ' + files.map(f => f.name).join(', '));
  console.log('Web app deployment is on version ' + (before || 'HEAD') + '.');
  if (git.dirty) console.log('Note: the script files have changes that are not committed. Deploying them anyway.');
  changes.forEach(c => {
    if (c.old === c.source) console.log(c.name + ' is already up to date in Apps Script.');
    else console.log(c.name + (c.old === null ? ' will be added.' : ' will be replaced (' + c.old.split('\n').length + ' → ' + c.source.split('\n').length + ' lines).'));
  });
  const changed = changes.filter(c => c.old !== c.source);

  // Nothing to deploy when the web app's version already runs exactly these files (--force deploys anyway).
  if (!changed.length && before && !args.includes('--force')) {
    const live = await api('GET', 'projects/' + id + '/content?versionNumber=' + before);
    const liveFiles = live.files || [];
    const same = sources.every(s => liveFiles.some(f => f.name === s.name && f.type === 'SERVER_JS' && f.source === s.source));
    if (same) { console.log('\nNo changes: version ' + before + ' already runs this code. Nothing deployed.'); return; }
    console.log('The code is pushed but the web app still runs an older version. Deploying it.');
  }
  if (dry) { console.log('\nDry run: nothing changed.'); return; }

  // keep a copy of what was there, in case it's needed
  const backup = path.join(HOME, 'backups', new Date().toISOString().replace(/[:.]/g, '-') + '.json');
  writeJson(backup, { scriptId: id, deploymentVersion: before, files });

  if (changed.length) {
    changed.forEach(c => {
      if (c.idx >= 0) files[c.idx].source = c.source; else files.push({ name: c.name, type: 'SERVER_JS', source: c.source });
    });
    await api('PUT', 'projects/' + id + '/content', { files });
    console.log('Pushed ' + changed.map(c => c.name).join(', ') + '.');
  }
  const desc = O.name + (git.sha ? ' ' + git.sha + (git.dirty ? '+changes' : '') : '') + ' ' + new Date().toISOString().slice(0, 10);
  const ver = await api('POST', 'projects/' + id + '/versions', { description: desc });
  await api('PUT', 'projects/' + id + '/deployments/' + cfg.deploymentId, {
    deploymentConfig: { scriptId: id, versionNumber: ver.versionNumber, manifestFileName: 'appsscript', description: desc }
  });
  console.log('Deployed version ' + ver.versionNumber + ' (' + desc + '). The web app URL is unchanged.');
  console.log('Backup of the previous project: ' + backup);
  await smokeTest(cfg.scriptUrl);
}

// The web app answers {"ok":false,"code":"signin"} when called without a sign-in.
// Anything else (an HTML page) usually means Google wants the owner to approve new permissions.
async function smokeTest(url) {
  if (process.env.SHEET_DEPLOY_SKIP_CHECK) return;
  try {
    const res = await fetch(process.env.SHEET_DEPLOY_CHECK_URL || url, { redirect: 'follow' });
    const text = await res.text(); let j = null; try { j = JSON.parse(text); } catch (e) { /* not JSON */ }
    if (j && j.code === 'signin') return console.log('Check OK: the web app is answering.');
    console.log('\nCheck: the web app did not answer as expected (HTTP ' + res.status + ').');
    if (/authoriz|permission/i.test(text)) console.log('It looks like the new version needs permissions. Open Extensions → Apps Script, pick ' + (O.setupFunction || 'saSetup_') + ' → Run, and approve.');
    else console.log('Open Extensions → Apps Script → Executions to see the error, or run: node deploy.js rollback <previous version>');
    process.exitCode = 2;
  } catch (e) { console.log('Check skipped: could not reach the web app (' + e.message + ').'); }
}

async function status(args) {
  const cfg = appConfig(), id = scriptId(args);
  const dep = await api('GET', 'projects/' + id + '/deployments/' + cfg.deploymentId);
  const vs = await api('GET', 'projects/' + id + '/versions?pageSize=50');
  const list = (vs.versions || []).sort((a, b) => b.versionNumber - a.versionNumber).slice(0, 10);
  console.log('Web app deployment ' + cfg.deploymentId);
  console.log('Deployed version: ' + ((dep.deploymentConfig || {}).versionNumber || 'HEAD') + ', updated ' + (dep.updateTime || '?'));
  console.log('\nRecent versions:');
  list.forEach(v => console.log('  ' + String(v.versionNumber).padStart(4) + '  ' + (v.createTime || '').slice(0, 16).replace('T', ' ') + '  ' + (v.description || '')));
}

async function rollback(args) {
  const n = Number(args[1]);
  if (!Number.isInteger(n) || n < 1) die('Usage: node deploy.js rollback <version number>  (see: node deploy.js status)');
  const cfg = appConfig(), id = scriptId(args);
  await api('PUT', 'projects/' + id + '/deployments/' + cfg.deploymentId, {
    deploymentConfig: { scriptId: id, versionNumber: n, manifestFileName: 'appsscript', description: 'Rollback to version ' + n }
  });
  console.log('The web app now runs version ' + n + '. The URL is unchanged.');
  console.log('Note: the code in the Apps Script editor is still the newest push.');
  await smokeTest(cfg.scriptUrl);
}

function expandHome(p) { return p && p.replace(/^~(?=$|[\\/])/, os.homedir()); }

/** Runs the command line (process.argv) for one project. See the top of this file for the options. */
async function run(opts) {
  O = Object.assign({ name: 'SheetApp', home: '~/.google-sheet-deploy' }, opts);
  if (!O.files || !O.files.length || !O.configJs || !O.deployJson) die('deploy.js: files, configJs and deployJson are required.');
  HOME = expandHome(process.env.SHEET_DEPLOY_HOME || O.home);
  const args = process.argv.slice(2), cmd = args[0];
  try {
    if (cmd === 'login') return await login();
    if (cmd === 'status') return await status(args);
    if (cmd === 'rollback') return await rollback(args);
    if (cmd === 'help' || cmd === '--help' || cmd === '-h') return console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(18, 26).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
    if (cmd && !cmd.startsWith('--')) die('Unknown command "' + cmd + '". Try: node deploy.js help');
    return await deploy(args);
  } catch (e) { die('Failed: ' + (e && e.message || e)); }
}

module.exports = { run };
