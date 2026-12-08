// Browser test of the PHX book (and the book switch) against the fake sheets. Start `node test/server.js` first
// (fresh for each run), then `node test/e2e-phx.js`. Set CHROME=<path> to use an installed Chrome. Screenshots: test/shots/.
require('./phone');
const { chromium } = require('playwright');
const assert = require('assert'), fs = require('fs'), path = require('path');
const APP = 'http://localhost:' + (process.env.PORT || 8080) + '/';
const CTL = 'http://localhost:' + (Number(process.env.PORT || 8080) + 11) + '/__ctl';
const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
const ctl = q => fetch(CTL + (q ? '?' + q : '')).then(r => r.json());
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const TODAY = ymd(new Date());
let pass = 0; const ok = n => { pass++; console.log('ok  ' + n); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.error('PAGE ERROR', e); process.exitCode = 1; });
  page.on('dialog', d => d.accept());
  const idle = () => page.waitForFunction(() => !window.__lg.box.ops().length && !window.__lg.box.syncing, null, { timeout: 15000 });
  await page.goto(APP);

  // one sign-in, both books: Andrew first, then PHX
  await page.waitForSelector('#books [data-book=phx]');
  await page.waitForSelector('.entry');
  assert.strictEqual(await page.textContent('.bal .big'), '$3,569');
  await page.click('#books [data-book=phx]');
  await page.waitForFunction(() => document.querySelector('.bal .big').textContent === '$219');
  assert.strictEqual(await page.locator('#sections button').count(), 3);
  assert.strictEqual(await page.locator('.entry').count(), 7);
  await page.screenshot({ path: path.join(shots, 'phx-1-ledger.png') });
  ok('one sign-in opens both books; PHX shows the PHX-Cash ledger');

  // crew tips: Stripe has $40 of tips today that PHX-Cash doesn't: one pending entry
  await page.click('[data-act=tips]');
  await page.waitForSelector('#info[open] table.tips');
  assert.match(await page.textContent('#info'), /\+\$40/);
  await page.screenshot({ path: path.join(shots, 'phx-2-tips.png') });
  await page.click('[data-act=info-close]');
  await page.waitForSelector('.entry.pending:has-text("Crew Tips")');
  let s = await ctl();
  assert.deepStrictEqual(s.tabs['PHX-Cash'][2].slice(0, 7), [TODAY, 'Crew Tips', '', 40, '', 219, false]);
  ok('crew tips: adds a pending Crew Tips entry for the difference');

  // Pig Lovers: a new day, Stripe, Log it
  await page.click('[data-section=pig]');
  await page.waitForSelector('#pigForm');
  assert.strictEqual(await page.inputValue('#pigForm [name=ppl]'), '15');
  assert.match(await page.textContent('ul.stripe'), /Chiara Padovani/);
  await page.fill('#pigForm [name=date]', TODAY);
  await page.fill('#pigForm [name=ppl]', '4');
  assert.strictEqual(await page.isVisible('#pigForm .unsaved'), true);
  await page.click('#pigForm [data-act=pig-save]');
  await idle();
  s = await ctl();
  assert.strictEqual(s.tabs['PigL-Calcs'][0][2], TODAY); assert.strictEqual(s.tabs['PigL-Calcs'][1][2], 4);
  assert.strictEqual(await page.locator('ul.stripe').count(), 0, 'a new day clears the Stripe list');
  await page.click('[data-act=pig-stripe]');
  await idle();
  await page.waitForSelector('ul.stripe:has-text("Ann Lee")');
  assert.strictEqual(await page.inputValue('#pigForm [name=cardGross]'), '94.5');
  await page.click('[data-act=pig-log]');
  await idle();
  await page.waitForSelector('.status.ok');
  assert.match(await page.textContent('pre.wa'), /No of Ppl: 4/);
  await page.screenshot({ path: path.join(shots, 'phx-3-pig.png'), fullPage: true });
  s = await ctl();
  assert.deepStrictEqual(s.tabs['PHX-Cash'][2].slice(0, 5), [TODAY, 'Pig Lovers', '', '', 16]);
  assert.strictEqual(s.tabs['PigL-Log'].length, 3);
  ok('Pig Lovers: new day, Stripe payments, Log it (PigL-Log, messages, PHX-Cash)');

  // Cash count
  await page.click('[data-section=cash]');
  await page.waitForSelector('.cgrid');
  assert.strictEqual(await page.textContent('#cashAll'), '$1,662');
  await page.fill('[data-ci="3:5"]', '2');
  assert.strictEqual(await page.textContent('#cashAll'), '$1,862');
  await page.click('[data-act=cash-save]');
  await idle();
  s = await ctl();
  assert.strictEqual(s.tabs['Cash Calcs'][4][6], 2); assert.strictEqual(s.tabs['Cash Calcs'][0][7], 1862);
  await page.screenshot({ path: path.join(shots, 'phx-4-cash.png') });
  ok('Cash count: counts saved, total from the sheet');

  // no signal: Cash count, Pig Lovers and Log it are saved on the phone, then made in the sheet in order
  await ctx.setOffline(true);
  await page.fill('[data-ci="3:5"]', '3');
  await page.click('[data-act=cash-save]');
  await page.waitForSelector('.banner:has-text("Waiting to be saved")');
  assert.strictEqual(await page.textContent('#cashAll'), '$1,962');
  await page.click('[data-section=pig]');
  await page.fill('#pigForm [name=ppl]', '5');
  await page.click('#pigForm [data-act=pig-save]');
  await page.click('[data-act=pig-log]');
  assert.strictEqual(await page.textContent('[data-act=pig-log]'), 'Waiting…');
  assert.strictEqual(await page.inputValue('#pigForm [name=ppl]'), '5', 'the saved value stays on screen');
  assert.strictEqual(await page.evaluate(() => window.__lg.box.ops().map(o => o.action).join()), 'cashSave,pigSave,pigLog');
  await page.screenshot({ path: path.join(shots, 'phx-4b-offline.png'), fullPage: true });
  await page.waitForTimeout(2500);
  s = await ctl();
  assert.strictEqual(s.tabs['Cash Calcs'][4][6], 2, 'nothing reached the sheet without signal');
  await ctx.setOffline(false);
  await idle();
  s = await ctl();
  assert.strictEqual(s.tabs['Cash Calcs'][4][6], 3); assert.strictEqual(s.tabs['PigL-Calcs'][1][2], 5);
  await page.waitForFunction(() => /No of Ppl: 5/.test((document.querySelector('pre.wa') || {}).textContent || ''));
  assert.strictEqual(await page.locator('.banner:has-text("Waiting to be saved")').count(), 0);
  ok('no signal: PHX changes wait on the phone and reach the sheet once it is back');

  // Spanish menus; entries stay as written
  await page.click('#acctBtn');
  await page.click('[data-lang=es]');
  await page.click('[data-act=close]');
  assert.strictEqual(await page.textContent('[data-section=cash]'), 'Conteo');
  await page.click('[data-section=ledger]');
  assert.strictEqual(await page.textContent('#tabs [data-tab=pending]'), 'Pendientes');
  await page.waitForSelector('.entry:has-text("Pig Lovers")');
  await page.screenshot({ path: path.join(shots, 'phx-5-es.png') });
  ok('Spanish menus, entries as written');

  // back to Andrew: its own ledger
  await page.click('#books [data-book=andrew]');
  await page.waitForFunction(() => document.querySelector('.bal .big').textContent === '$3,569');
  assert.strictEqual(await page.isVisible('#sections'), false);
  ok('switching back to Andrew');

  // the crew: only the PHX sheet is shared with them
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
  c.googleAccount = 'crew@example.com';
  const cp = await c.newPage();
  cp.on('pageerror', e => { console.error('PAGE ERROR', e); process.exitCode = 1; });
  await cp.goto(APP);
  await cp.waitForFunction(() => document.querySelector('.bal .big') && document.querySelector('.bal .big').textContent === '$219');
  assert.strictEqual(await cp.isVisible('#books'), false);
  assert.strictEqual(await cp.textContent('#title'), 'PHX');
  assert.strictEqual(await cp.isVisible('#addFab'), true);
  await cp.click('[data-section=pig]');
  await cp.waitForSelector('[data-act=pig-log]');
  ok('crew: sees only PHX, and can use it');

  await browser.close();
  console.log(pass + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
