require('./phone');   // fake Google sign-in (2.0)
const { chromium, devices } = require('playwright');
const path = require('path');
const APP = 'http://localhost:8080/';
const ctl = async q => (await fetch('http://localhost:8090/__ctl?' + q)).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const phone = { ...devices['iPhone 13'] }; delete phone.defaultBrowserType;
  const p = await (await b.newContext({ ...phone, deviceScaleFactor: 2 })).newPage();
  p.on('pageerror', e => { console.log('PAGE ERROR', e.message); fails++; });
  // make sure some items have no isle, whatever the exported sheet holds: clear the isle of the first two rows
  const st0 = await ctl(''); const h0 = st0.grid[0];
  for (const r of st0.grid.slice(1, 3)) await ctl('sheetEdit=' + encodeURIComponent(JSON.stringify([r[h0.indexOf('App ID')], 'aisle', ''])));
  await p.goto(APP); await p.waitForSelector('.group');
  const expected = await p.evaluate(() => window.__sva.S.items.filter(i => !String(i.aisle || '').trim()).length);
  ok(expected > 0, 'test data has items without an isle: ' + expected);

  // Settings -> "Items missing an isle (N)"
  await p.click('#settingsBtn'); await p.waitForSelector('#settings[open]');
  const btn = p.locator('#settings [data-act=missing]');
  ok((await btn.textContent()).includes('(' + expected + ')'), 'settings button shows the count');
  await btn.click(); await p.waitForSelector('#missing[open]');
  ok(!(await p.locator('#settings').evaluate(d => d.open)), 'settings closed');
  const rows = p.locator('#missing .item');
  ok(await rows.count() === expected, 'list shows every item without an isle');

  // fill in an isle for the first one
  const first = rows.first(); const id = await first.getAttribute('data-id');
  await first.locator('[data-act=edit]').click(); await p.waitForSelector('#editor[open]');
  await p.click('#editor .choices[data-field=aisle] .opt[data-v="5"]');
  await p.click('#editor .choices[data-field=side] .opt[data-v="L"]');
  await p.click('#editor [data-act=save]');
  ok(await p.locator('#missing').evaluate(d => d.open), 'missing-isle list still open after saving');
  ok(await rows.count() === expected - 1, 'item left the list');
  ok(await p.locator('#missing .item[data-id="' + id + '"]').count() === 0, 'saved item is gone from the list');

  await p.evaluate(() => window.__sva.sync(true));
  const st = await ctl(''); const h = st.grid[0]; const row = st.grid.find(r => r[h.indexOf('App ID')] === id);
  ok(row && String(row[h.indexOf('SV-Isle')]) === '5', 'sheet row has isle 5');
  await p.screenshot({ path: path.join(__dirname, 'shots', 'missing.png') });
  await p.click('#missing [data-act=close]');
  ok(!(await p.locator('#missing').evaluate(d => d.open)), 'close works');
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
