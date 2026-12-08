require('./phone');   // fake Google sign-in (2.0)
// 2.0: Google sign-in and the sheet's Share list decide who can read and who can change the list.
const { chromium, devices } = require('playwright');
const APP = 'http://localhost:8080/', API = 'http://localhost:8090/exec';
const ctl = async q => (await fetch('http://localhost:8090/__ctl?' + q)).json();
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const phone = { ...devices['iPhone 13'] }; delete phone.defaultBrowserType;
const ls = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
const pill = p => p.textContent('#syncBtn');
const synced = p => p.waitForFunction(() => /✓/.test(document.querySelector('#syncBtn').textContent), null, { timeout: 8000 });

(async () => {
  const browser = await chromium.launch();
  async function open(email, pre) {
    const ctx = await browser.newContext({ ...phone });
    ctx.googleAccount = email;
    const p = await ctx.newPage();
    p.on('dialog', d => d.accept());
    p.on('pageerror', e => { console.log('PAGE ERROR', e.message); fails++; });
    if (pre) await ctx.addInitScript(pre);
    await p.goto(APP);
    return p;
  }

  // ---- the script itself (no app) ----
  let r = await (await fetch(API)).json();
  ok(r.ok === false && r.code === 'signin', 'script: a read without sign-in is refused (signin)');
  r = await (await fetch(API, { method: 'POST', body: JSON.stringify({ action: 'sync', changes: [] }) })).json();
  ok(r.code === 'signin', 'script: a write without sign-in is refused (signin)');
  r = await (await fetch(API + '?session=' + encodeURIComponent('eyJlIjoiYUBiLmMiLCJleHAiOjk5OTk5OTk5OTl9.forged'))).json();
  ok(r.code === 'signin', 'script: a forged session is refused');
  ok(!(await ctl('')).props.includes('APP_KEY'), 'svaSetup removed the old app key');

  // ---- owner: signs in by itself, 1.x settings are cleaned up ----
  const owner = await open('andrew@sailtomorrow.com', () => {
    if (!localStorage.getItem('sva.items')) localStorage.setItem('sva.cfg', JSON.stringify({ url: 'x', key: 'y' })); });
  await owner.waitForSelector('.group'); await synced(owner);
  ok(true, 'owner: list loads after Google sign-in, no URL or key to enter');
  ok(await owner.evaluate(() => localStorage.getItem('sva.cfg')) === null, 'owner: the old URL + key are removed from the phone');
  const sess = await ls(owner, 'sva.gs.session');
  const days = sess && (sess.exp * 1000 - Date.now()) / 86400000;
  ok(sess && days > 29.9 && days <= 30, 'owner: 30-day session kept (' + (days || 0).toFixed(2) + ' days)');
  ok(await ls(owner, 'sva.gs.token') === null, 'owner: the 1-hour Google token is dropped once there is a session');
  await owner.click('#settingsBtn');
  ok((await owner.textContent('#settings')).includes('andrew@sailtomorrow.com'), 'owner: settings show who is signed in');
  ok(await owner.locator('#settings a', { hasText: 'Open the sheet' }).count() === 1, 'owner: settings link to the sheet');
  await owner.click('#settings [data-act=close]');

  // ---- editor (Gmail dots are ignored, like Google does) ----
  const editor = await open('andrew.tsurkan@gmail.com');
  await editor.waitForSelector('.group'); await synced(editor);
  await editor.click('.tabs [data-tab=all]');
  await editor.fill('#search', 'rum');
  const rum = editor.locator('#allList .item', { hasText: 'white rum' }).first();
  const before = Number(await rum.locator('.stepper b').textContent()) || 0;
  await rum.locator('[data-act=plus]').click();
  await editor.waitForFunction(() => !/waiting|Syncing/.test(document.querySelector('#syncBtn').textContent), null, { timeout: 8000 });
  const st = await ctl('');
  const hdr = st.grid[0].map(String), iEng = hdr.indexOf('ENG'), iQty = hdr.indexOf('Cant');
  const rumRow = st.grid.find(row => /white rum/i.test(String(row[iEng])));
  ok(rumRow && Number(rumRow[iQty]) === before + 1, 'editor: change reaches the sheet (rum ' + before + ' → ' + (rumRow && rumRow[iQty]) + ')');

  // ---- viewer: reads, cannot change (the app says so, the script enforces it) ----
  const viewer = await open('viewer@example.com');
  await viewer.waitForSelector('.group');
  await viewer.waitForFunction(() => /View only/.test(document.querySelector('#syncBtn').textContent), null, { timeout: 8000 });
  ok(true, 'viewer: list loads, pill says View only: ' + await pill(viewer));
  await viewer.click('.tabs [data-tab=all]');
  await viewer.fill('#search', 'rum');
  await viewer.locator('#allList .item', { hasText: 'white rum' }).first().locator('[data-act=plus]').click();
  ok((await viewer.textContent('#toast')).includes('View only'), 'viewer: tapping + explains view only');
  ok((await ls(viewer, 'sva.outbox')).length === 0, 'viewer: nothing queued');
  const vs = (await ls(viewer, 'sva.gs.session')).t;
  r = await (await fetch(API, { method: 'POST', body: JSON.stringify({ action: 'sync', session: vs,
    changes: [{ id: rumRow[hdr.indexOf('App ID')], field: 'qty', value: 99, ts: Date.now() + 1e6 }] }) })).json();
  ok(r.ok === false && r.code === 'not_editor', 'script: a viewer\'s write is refused even without the app (not_editor)');
  ok(Number((await ctl('')).grid.find(row => /white rum/i.test(String(row[iEng])))[iQty]) !== 99, 'sheet unchanged by the viewer');

  // a phone that still thinks it can edit (queued while offline) learns it is view only, keeps reading
  const viewer2 = await open('viewer@example.com', () => {
    if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1');
      localStorage.setItem('sva.outbox', JSON.stringify([{ id: 'nope', field: 'qty', value: 3, ts: Date.now() }])); } });
  await viewer2.waitForSelector('.group');
  await viewer2.waitForFunction(() => /View only/.test(document.querySelector('#syncBtn').textContent), null, { timeout: 8000 });
  ok((await ls(viewer2, 'sva.outbox')).length === 0 && (await ls(viewer2, 'sva.items')).length > 50,
    'viewer with queued changes: changes dropped, list still loads');

  // ---- not shared ----
  const stranger = await open('stranger@example.com');
  await stranger.waitForSelector('.welcome .test-gsi');
  await stranger.waitForFunction(() => /not shared/.test(document.querySelector('.welcome').textContent), null, { timeout: 8000 }).catch(() => {});
  ok((await stranger.textContent('.welcome')).includes('not shared with stranger@example.com'), 'stranger: told the sheet is not shared with them');
  ok((await ls(stranger, 'sva.items') || []).length === 0, 'stranger: no data on the phone');
  ok(await ls(stranger, 'sva.gs.session') === null, 'stranger: no session kept');

  // ---- access removed: the phone's copy is dropped on its next sync ----
  await ctl('share=' + encodeURIComponent(JSON.stringify({ editors: [] })));
  await editor.evaluate(() => window.__sva.sync(true));
  await editor.waitForSelector('.welcome .test-gsi');
  ok((await editor.textContent('.welcome')).includes('not shared with andrew.tsurkan@gmail.com'), 'removed editor: told the sheet is no longer shared');
  ok((await ls(editor, 'sva.items')).length === 0, 'removed editor: list deleted from the phone');
  await ctl('share=' + encodeURIComponent(JSON.stringify({ editors: ['andrewtsurkan@gmail.com'] })));
  await editor.click('.welcome .test-gsi');
  await editor.waitForSelector('#allList .item'); await synced(editor);
  ok(true, 'shared again: signing in brings the list back');

  // ---- sign out / sign in ----
  await owner.click('#settingsBtn'); await owner.click('#settings [data-act=sign-out]');
  ok((await pill(owner)).includes('Sign in'), 'owner signed out: pill says Sign in');
  ok(await ls(owner, 'sva.gs.session') === null, 'signed out: session forgotten');
  await owner.reload(); await owner.waitForSelector('.group');
  await owner.waitForTimeout(500);
  ok((await pill(owner)).includes('Sign in'), 'after sign-out the phone does not sign in again by itself (list still readable offline)');
  await owner.click('#syncBtn'); await owner.waitForSelector('#settings[open] .test-gsi');
  await owner.click('#settings .test-gsi');
  await synced(owner);
  ok(!(await owner.evaluate(() => document.querySelector('#settings').open)), 'sign in from settings: synced, settings closed');

  // ---- the session alone keeps a phone signed in (Google token long expired) ----
  await owner.evaluate(() => localStorage.removeItem('sva.gs.token'));
  await owner.evaluate(() => localStorage.setItem('test.gsi.off', '1'));   // no silent Google sign-in either
  await owner.reload(); await owner.waitForSelector('.group');
  await owner.evaluate(() => window.__sva.sync(true)); await synced(owner);
  ok(true, 'session only: still syncs');

  // ---- sign everyone out from the script editor ----
  await ctl('signOutEveryone=1');
  await owner.evaluate(() => window.__sva.sync(true));
  await owner.waitForFunction(() => /Sign in/.test(document.querySelector('#syncBtn').textContent), null, { timeout: 8000 });
  ok(true, 'saSignOutEveryone: the phone has to sign in again');

  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
