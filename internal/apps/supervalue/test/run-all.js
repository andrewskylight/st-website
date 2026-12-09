#!/usr/bin/env node
// Runs every SuperValue e2e test (test/e2e.js and test/e2e-*.js), one file at a time.
// Before each file it starts a fresh test/server.js (fake Apps Script: app on :8080, control on :8090),
// waits until both ports answer, runs the test, then stops the server and waits for the ports to free up.
// Prints PASS/FAIL per file and a summary; exits 1 if anything failed.
//
// Usage (from internal/apps/supervalue):
//         node test/run-all.js                 (all files)
//         node test/run-all.js quick add       (only files whose name contains "quick" or "add")
//         node test/run-all.js -v              (show each test's full output)
// CHROME=<path to chrome.exe> is passed through to the server and the tests unchanged.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

const TEST_DIR = __dirname;
const ROOT = path.resolve(TEST_DIR, '..');
const SERVER = path.join(TEST_DIR, 'server.js');
const PORTS = [8080, 8090];
const START_TIMEOUT = 20000;   // ms to wait for the server to listen
const TEST_TIMEOUT = 5 * 60000; // ms per test file
const VERBOSE = process.argv.includes('--verbose') || process.argv.includes('-v');
const filters = process.argv.slice(2).filter(a => !a.startsWith('-'));

const sleep = ms => new Promise(r => setTimeout(r, ms));
const portOpen = port => new Promise(res => {
  const s = net.connect({ port, host: '127.0.0.1' });
  s.once('connect', () => { s.destroy(); res(true); });
  s.once('error', () => res(false));
  s.setTimeout(1000, () => { s.destroy(); res(false); });
});
async function waitPorts(wantOpen, timeout) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const states = await Promise.all(PORTS.map(portOpen));
    if (states.every(s => s === wantOpen)) return true;
    await sleep(150);
  }
  return false;
}

function run(file, args, opts) {
  const child = spawn(process.execPath, [file, ...args], {
    cwd: ROOT, env: process.env, windowsHide: true, ...opts,
  });
  let out = '';
  const grab = d => { out += d; if (VERBOSE) process.stdout.write(d); };
  child.stdout && child.stdout.on('data', grab);
  child.stderr && child.stderr.on('data', grab);
  const done = new Promise(res => child.on('exit', (code, sig) => res({ code, sig })));
  return { child, done, output: () => out };
}

function stop(proc) {
  if (proc.child.exitCode !== null || proc.child.signalCode !== null) return proc.done;
  if (process.platform === 'win32') {
    // kill the whole tree (the server or a test may have started child processes, e.g. Chrome)
    spawn('taskkill', ['/pid', String(proc.child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } else {
    proc.child.kill('SIGTERM');
    setTimeout(() => { try { proc.child.kill('SIGKILL'); } catch (e) {} }, 3000).unref();
  }
  return proc.done;
}

function tail(text, n = 40) {
  const lines = text.trimEnd().split(/\r?\n/);
  return lines.slice(-n).map(l => '    | ' + l).join('\n');
}

(async () => {
  if (!fs.existsSync(SERVER)) { console.error('No test/server.js found at ' + SERVER); process.exit(2); }
  let files = fs.readdirSync(TEST_DIR).filter(f => /^e2e(-[\w-]+)?\.js$/.test(f)).sort((a, b) =>
    a === 'e2e.js' ? -1 : b === 'e2e.js' ? 1 : a.localeCompare(b));
  if (filters.length) files = files.filter(f => filters.some(x => f.includes(x)));
  if (!files.length) { console.error('No e2e test files matched.'); process.exit(2); }

  if ((await Promise.all(PORTS.map(portOpen))).some(Boolean)) {
    console.error('Port 8080 or 8090 is already in use. Stop the running test server first.');
    process.exit(2);
  }
  console.log(`Running ${files.length} test file(s)` + (process.env.CHROME ? ` (CHROME=${process.env.CHROME})` : '') + '\n');

  const results = [];
  let current = null;
  const cleanup = () => { if (current) stop(current); };
  process.on('SIGINT', () => { cleanup(); process.exit(130); });

  for (const f of files) {
    const t0 = Date.now();
    const server = current = run(SERVER, [], { stdio: ['ignore', 'pipe', 'pipe'] });
    const up = await Promise.race([waitPorts(true, START_TIMEOUT), server.done.then(() => false)]);
    if (!up) {
      await stop(server);
      results.push({ f, ok: false, ms: Date.now() - t0, why: 'server did not start' });
      console.log(`FAIL  ${f}  (test server did not start)\n${tail(server.output())}`);
      await waitPorts(false, 10000);
      continue;
    }
    const test = run(path.join(TEST_DIR, f), [], { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { test.timedOut = true; stop(test); }, TEST_TIMEOUT);
    const { code } = await test.done;
    clearTimeout(timer);
    await stop(server); current = null;
    const freed = await waitPorts(false, 10000);

    const out = test.output();
    const passes = (out.match(/^PASS /gm) || []).length;
    const fails = (out.match(/^FAIL /gm) || []).length;
    const ok = code === 0 && !test.timedOut;
    const ms = Date.now() - t0;
    results.push({ f, ok, ms, passes, fails });
    const counts = passes || fails ? `${passes} passed, ${fails} failed, ` : '';
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${f}  (${counts}${(ms / 1000).toFixed(1)}s)` +
      (test.timedOut ? '  TIMED OUT' : ''));
    if (!ok && !VERBOSE) {
      // the test's own FAIL lines, plus the end of the output when it crashed or timed out (non-zero exit with no FAIL line, or a stack trace)
      const failLines = out.split(/\r?\n/).filter(l => /^FAIL |PAGE ERROR/.test(l));
      if (failLines.length) console.log(failLines.map(l => '    | ' + l).join('\n'));
      if (!failLines.length || /^\s+at /m.test(out)) console.log(tail(out, 12));
    }
    if (!freed) { console.error('Ports 8080/8090 did not free up after stopping the server; stopping.'); break; }
  }

  const failed = results.filter(r => !r.ok);
  const total = (results.reduce((s, r) => s + r.ms, 0) / 1000).toFixed(1);
  console.log('\n' + '-'.repeat(50));
  console.log(`${results.length - failed.length}/${files.length} files passed in ${total}s`);
  if (failed.length) console.log('Failed: ' + failed.map(r => r.f).join(', '));
  if (results.length < files.length) console.log(`Not run: ${files.length - results.length} file(s)`);
  process.exit(failed.length || results.length < files.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
