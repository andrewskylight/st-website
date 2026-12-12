// Browser test of the Ledger app against the fake sheet. Start `node test/server.js` first (fresh for each run),
// then `node test/e2e.js`. Set CHROME=<path> to use an installed Chrome. Screenshots go to test/shots/.
require('./phone');
const { chromium } = require('playwright');
const D = require('../dates');
const assert = require('assert'), fs = require('fs'), path = require('path');
const APP = 'http://localhost:' + (process.env.PORT || 8080) + '/';
const CTL = 'http://localhost:' + (Number(process.env.PORT || 8080) + 10) + '/__ctl';
const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
const ctl = q => fetch(CTL + (q ? '?' + q : '')).then(r => r.json());
let pass = 0; const ok = n => { pass++; console.log('ok  ' + n); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.error('PAGE ERROR', e); process.exitCode = 1; });
  page.on('dialog', d => d.accept());
  await page.goto(APP);

  // signs in by itself (one tap) and shows the balance
  await page.waitForSelector('.entry');
  assert.strictEqual(await page.textContent('.bal .big'), '$3,569');
  assert.match(await page.textContent('.pend'), /1 pending/);
  assert.strictEqual(await page.locator('.entry').count(), 10);
  await page.screenshot({ path: path.join(shots, '1-list.png') });
  ok('signs in and shows the list and balance');
  assert.strictEqual(await page.textContent('.day h2'), 'Sun 06-Dec-26');   // dd-Mon-yy, like the sheet's dd-mmm-yy
  ok('day headings show dd-Mon-yy');

  // every change is saved on the phone, then sent: wait until nothing is waiting
  const settled = () => page.waitForFunction(() => window.__lg.box.ops().length === 0 && !window.__lg.box.syncing, null, { timeout: 15000 });

  // add an Out entry: shown at once, in the sheet a moment later
  await page.click('#addFab');
  await page.fill('[name=amount]', '75.50');
  await page.click('.chip[data-acc="PHX-Cash"]');
  await page.fill('[name=notes]', 'Diesel');
  assert.strictEqual(await page.textContent('#edit .dshow'), D.date(new Date()));
  await page.fill('#edit [name=date]', '2026-12-07');
  assert.strictEqual(await page.textContent('#edit .dshow'), '07-Dec-26');
  assert.strictEqual(await page.inputValue('#edit [name=date]'), '2026-12-07');   // the value stays yyyy-mm-dd
  await page.screenshot({ path: path.join(shots, '2-add.png') });
  await page.click('#edit [type=submit]');
  assert.strictEqual(await page.textContent('.bal .big'), '$3,493.50');
  // right after adding: share it on WhatsApp or WhatsApp Business
  await page.waitForSelector('#info[open] .sharef');
  const msg = await page.textContent('#info pre.wa');
  assert.strictEqual(msg, 'Andrew · Mon 07-Dec-26\nOut: $75.50 · PHX-Cash\nNotes: Diesel\nBalance: $3,493.50');
  const links = await page.$$eval('#info .share a', l => l.map(x => x.getAttribute('href')));
  assert.strictEqual(links.length, 2);
  assert.ok(links.every(h => h === 'https://wa.me/?text=' + encodeURIComponent(msg)), 'wa.me with the message (not Android)');
  await page.screenshot({ path: path.join(shots, '2b-share.png') });
  await page.click('#info [data-act=info-close]');
  ok('after adding, offers WhatsApp and WhatsApp Business with the entry');
  await settled();
  let s = await ctl();
  assert.deepStrictEqual(s.view[2].slice(1, 7), ['PHX-Cash', 'Diesel', 75.5, '', 3493.5, true]);
  assert.strictEqual(s.view[1].slice(0, 5).join(''), '');
  assert.strictEqual(s.formulas[2], '=if(G3=TRUE,F4+E3-D3,F4)');
  assert.strictEqual(await page.textContent('.bal .big'), '$3,493.50');
  ok('adds an entry at the top of the sheet, balance follows');

  // an existing entry can be shared from its form
  await page.click('.entry:has-text("Diesel") .body');
  assert.match(await page.textContent('#edit .sharerow'), /WhatsApp\s*WhatsApp Business\s*Copy/);
  assert.strictEqual(decodeURIComponent((await page.getAttribute('#edit .share a', 'href')).split('text=')[1]), msg);
  await page.screenshot({ path: path.join(shots, '2c-share-edit.png') });
  await page.click('[data-act=edit-cancel]');
  ok('an existing entry has the share buttons in its form');

  // tick Done on the pending one
  await page.click('.entry.pending .done');
  await page.waitForFunction(() => document.querySelector('.bal .big').textContent === '$3,443.50');
  assert.strictEqual(await page.locator('.pend').count(), 0);
  await settled();
  ok('ticks Done');

  // edit: change the amount of the Cash/Canada entry
  await page.click('.entry:has-text("Canada") .body');
  await page.fill('[name=amount]', '150');
  await page.click('#edit [type=submit]');
  await page.waitForFunction(() => document.querySelector('.bal .big').textContent === '$3,448.50');
  await settled();
  s = await ctl();
  assert.strictEqual(s.view.find(row => row[2] === 'Canada')[4], 150);
  ok('edits an entry');

  // conflict: someone edits the same row in the sheet while the form is open. The change is not made but kept for review.
  await page.click('.entry:has-text("Canada") .body');
  s = await ctl();
  const r = s.view.findIndex(row => row[2] === 'Canada') + 1;
  await ctl('handEdit=' + encodeURIComponent(JSON.stringify([r, 3, 'Canada trip'])));
  await page.fill('[name=amount]', '160');
  await page.click('#edit [type=submit]');
  await page.waitForSelector('[data-act=review]');
  await page.waitForSelector('.entry:has-text("Canada trip")');
  assert.strictEqual((await ctl()).view[r - 1][4], 150, 'the sheet keeps its value until the user decides');
  await page.click('[data-act=review]');
  const rv = await page.textContent('dialog.review');
  assert.match(rv, /Canada trip/); assert.match(rv, /\$160/);
  await page.screenshot({ path: path.join(shots, '4-review.png') });
  await page.click('dialog.review button:has-text("Apply my change to it")');
  await settled();
  s = await ctl();
  assert.deepStrictEqual([s.view[r - 1][2], s.view[r - 1][4]], ['Canada trip', 160], 'the user\'s amount on top of the sheet\'s new notes');
  assert.strictEqual(await page.locator('[data-act=review]').count(), 0);
  ok('a change that clashes with a sheet edit waits for review, then is applied on top of it');

  // account filter + totals
  await page.selectOption('#accountSel', 'Crew A');
  assert.strictEqual(await page.locator('.entry').count(), 2);
  assert.match(await page.textContent('.totals'), /Out \$400/);
  await page.selectOption('#accountSel', '');
  await page.click('[data-tab=accounts]');
  await page.screenshot({ path: path.join(shots, '3-accounts.png') });
  await page.click('[data-act=pick][data-acc="PHX-Cash"]');
  assert.strictEqual(await page.locator('.entry').count(), 4);
  await page.selectOption('#accountSel', '');
  ok('filters by account and shows account totals');

  // delete
  const before = await page.locator('.entry').count();
  await page.click('.entry:has-text("Diesel") .body');
  await page.click('[data-act=delete]');
  await page.waitForFunction(n => document.querySelectorAll('.entry').length === n - 1, before);
  await settled();
  s = await ctl();
  s.view.slice(2).forEach(row => { if (row[1]) assert.strictEqual(typeof row[5], 'number'); });
  assert.strictEqual(await page.textContent('.bal .big'), '$3,534');
  ok('deletes an entry and the balance formulas stay whole');

  // offline: shows the saved copy, and changes wait on the phone
  await ctl('down=1'); await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('.entry');
  await page.click('#addFab');
  await page.fill('[name=amount]', '20');
  await page.fill('[name=account]', 'Ice');
  await page.click('#edit [type=submit]');
  await page.click('#info [data-act=info-close]');
  assert.strictEqual(await page.textContent('.bal .big'), '$3,514');
  await page.click('.entry:has-text("Crew A") .done >> nth=0');
  await page.waitForSelector('.pill.warn');
  assert.match(await page.textContent('#syncBtn'), /Offline · 2 waiting/);
  await page.reload();   // still offline: the app and the waiting changes come back
  await page.waitForSelector('.entry:has-text("Ice") .dot');
  assert.match(await page.textContent('#syncBtn'), /2 waiting/);
  await page.screenshot({ path: path.join(shots, '5-offline.png') });
  s = await ctl();
  assert.ok(!s.view.some(row => row[1] === 'Ice'), 'nothing reached the sheet while offline');
  ok('offline: changes are kept on the phone, across a reload');

  // back online, but the answer to the first send is lost: the app sends again, the sheet makes each change once
  await ctl('down=0&loseNext=1'); await ctx.setOffline(false);
  await page.evaluate(() => window.__lg.refresh(true));
  await page.evaluate(() => window.__lg.refresh(true));
  await settled();
  s = await ctl();
  assert.strictEqual(s.view.filter(row => row[1] === 'Ice').length, 1, 'the new entry is in the sheet once');
  assert.strictEqual(await page.locator('.entry:has-text("Ice")').count(), 1);
  assert.strictEqual(await page.locator('.dot').count(), 0);
  ok('back online: waiting changes are made once, even when an answer is lost');

  // a viewer sees it read-only
  const v = await browser.newContext({ viewport: { width: 390, height: 844 } });
  v.googleAccount = 'viewer@example.com';
  const vp = await v.newPage();
  await vp.goto(APP); await vp.waitForSelector('.entry');
  assert.strictEqual(await vp.isVisible('#addFab'), false);
  assert.strictEqual(await vp.locator('button.done').count(), 0);
  assert.match(await vp.textContent('#syncBtn'), /view only/);
  assert.strictEqual(await vp.isVisible('#books'), false, 'the PHX sheet is not shared with the viewer: no book switch');
  ok('viewer: read only, and only the book shared with them');

  // someone the sheet isn't shared with
  const x = await browser.newContext(); x.googleAccount = 'stranger@example.com';
  const xp = await x.newPage(); await xp.goto(APP);
  await xp.waitForSelector('text=shared with stranger@example.com');
  ok('not shared: refused');

  await browser.close();
  console.log(pass + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
