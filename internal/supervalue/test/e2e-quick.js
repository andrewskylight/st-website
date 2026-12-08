// 2.2: Isle list quick edits — one-tap remove (with Undo), +/- quantity, fold an isle. All write qty to the sheet.
require('./phone');
const { chromium, devices } = require('playwright');
const path = require('path');
const APP = 'http://localhost:8080/', CTL = 'http://localhost:8090/__ctl';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(); const phone = { ...devices['iPhone 13'] }; delete phone.defaultBrowserType;
  const p = await (await b.newContext({ ...phone, deviceScaleFactor: 2 })).newPage();
  p.on('pageerror', e => { console.log('PAGE ERROR', e.message); fails++; });
  await p.goto(APP); await p.waitForSelector('.group');
  if (await p.locator('[data-tab=shop]').getAttribute('class') !== 'on') await p.click('[data-tab=shop]');
  const g = re => p.locator('.group', { has: p.locator('h2', { hasText: re }) }).first();
  const exact = n => new RegExp('^' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\s|$)');   // "cabbage" must not match "Near Cabbage"
  const row = n => p.locator('.group .item', { has: p.locator('.name', { hasText: exact(n) }) }).first();
  const outboxQty = n => p.evaluate(n => { const it = JSON.parse(localStorage.getItem('sva.items')).find(i => i.eng === n);
    const c = JSON.parse(localStorage.getItem('sva.outbox')).filter(c => c.id === it.id && c.field === 'qty').pop();
    return c ? c.value : it.qty; }, n);
  const synced = () => p.waitForFunction(() => JSON.parse(localStorage.getItem('sva.outbox')).length === 0, null, { timeout: 15000 });

  // +/- quantity
  ok((await row('lettuce').locator('.stepper b').textContent()) === '4', 'lettuce shows qty 4 with a stepper');
  await row('lettuce').locator('[data-act=plus]').click();
  ok((await row('lettuce').locator('.stepper b').textContent()) === '5', '+ makes it 5');
  await row('lettuce').locator('[data-act=minus]').click(); await row('lettuce').locator('[data-act=minus]').click();
  ok((await row('lettuce').locator('.stepper b').textContent()) === '3', '− twice makes it 3');
  await synced();
  await p.reload(); await p.waitForSelector('.group');
  ok((await row('lettuce').locator('.stepper b').textContent()) === '3', 'qty 3 came back from the sheet after sync + reload');

  // one-tap remove + undo
  await row('cabbage').locator('[data-act=remove]').click();
  ok(await p.locator('.group .item', { has: p.locator('.name', { hasText: exact('cabbage') }) }).count() === 0, 'remove: cabbage leaves the isle list');
  ok((await p.textContent('#toast')).includes('Removed: cabbage'), 'toast: ' + await p.textContent('#toast'));
  ok(String(await outboxQty('cabbage')) === '0', 'remove queues qty 0');
  await p.click('#toast [data-act=undo-remove]');
  ok(await p.locator('.group .item', { has: p.locator('.name', { hasText: exact('cabbage') }) }).count() === 1, 'Undo brings cabbage back');
  ok(String(await outboxQty('cabbage')) === '2', 'Undo restores qty 2');
  await row('apples').locator('[data-act=remove]').click();
  await synced(); await p.reload(); await p.waitForSelector('.group');
  ok(await p.locator('.group .item', { has: p.locator('.name', { hasText: exact('apples') }) }).count() === 0, 'removed apples stays off after sync + reload');
  await p.click('[data-tab=all]');
  ok((await p.locator('#allList .item', { hasText: 'apples' }).locator('.stepper b').textContent()) === '0', 'All items shows apples at 0');
  await p.click('[data-tab=shop]');

  // − to zero removes too
  await row('potatoes').locator('[data-act=minus]').click();
  ok(await p.locator('.group .item', { hasText: 'potatoes' }).count() === 0, '− from 1 takes potatoes off the list');

  // fold an isle
  const i9 = g(/^Isle 9/); const n9 = await i9.locator('.item').count();
  ok(n9 > 0, 'Isle 9 has ' + n9 + ' items');
  await i9.locator('[data-act=fold]').click();
  ok(await g(/^Isle 9/).locator('.item').count() === 0, 'fold hides Isle 9 items');
  ok((await g(/^Isle 9/).locator('.count').textContent()) === String(n9), 'folded header still shows the count');
  ok(await g(/^Isle 2\b/).locator('.item').count() > 0, 'other isles stay open');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'quick.png'), fullPage: true });
  await p.reload(); await p.waitForSelector('.group');
  ok(await g(/^Isle 9/).locator('.item').count() === 0, 'fold survives reload');
  await g(/^Isle 9/).locator('[data-act=fold]').click();
  ok(await g(/^Isle 9/).locator('.item').count() === n9, 'unfold shows the items again');

  await p.click('[data-lang=es]');
  ok((await row('lechuga').locator('[data-act=remove]').getAttribute('aria-label')) === 'Quitar de la lista', 'Spanish label');
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
