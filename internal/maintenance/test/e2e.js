// End-to-end check of the maintenance app on a phone-sized browser.
// Run: node test/server.js & node test/e2e.js   (needs playwright)
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const { makeToken } = require('./fakegas');
const APP = 'http://localhost:8081/', API = 'http://localhost:8091';
const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
const ctl = async q => (await fetch(API + '/__ctl?' + q)).json();
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

// Stand-in for https://accounts.google.com/gsi/client. "Google" signs in whoever window.__who names.
const GIS_STUB = `
window.google = { accounts: { id: {
  initialize: function (o) { window.__gis = o; },
  prompt: function () { var w = localStorage.getItem('test.auto'); if (w) setTimeout(function () { __gis.callback({ credential: __tok[w] }); }, 20); },
  renderButton: function (el) { el.innerHTML = '<button type="button" class="fakeG">Sign in with Google</button>';
    el.firstChild.onclick = function () { var w = localStorage.getItem('test.click'); localStorage.setItem('test.auto', w); __gis.callback({ credential: __tok[w] }); }; },
  disableAutoSelect: function () { localStorage.removeItem('test.auto'); }
} } };`;

async function newPhone(browser, tokens) {
  const phone = { ...devices['iPhone 13'] }; delete phone.defaultBrowserType;
  const ctx = await browser.newContext({ ...phone, serviceWorkers: 'allow' });
  await ctx.route('https://accounts.google.com/**', r => r.fulfill({ contentType: 'text/javascript', body: GIS_STUB }));
  await ctx.addInitScript(t => { window.__tok = t; }, tokens);
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.log('PAGE ERROR', e.message); fails++; });
  return { ctx, page };
}

(async () => {
  const tokens = {
    hector: makeToken('Hector.Crew@gmail.com'),            // shared as hector.crew@gmail.com (dots/case differ)
    stranger: makeToken('stranger@gmail.com'),
    dave: makeToken('dave@example.com')
  };
  const browser = await chromium.launch();
  const { ctx: A, page: a } = await newPhone(browser, tokens);

  // 1. first open: sign-in card, then one tap
  await a.goto(APP);
  await a.waitForSelector('.signin .fakeG');
  ok(true, 'first open shows the sign-in card');
  await a.screenshot({ path: path.join(shots, '1-signin.png') });
  await a.evaluate(() => localStorage.setItem('test.click', 'hector'));
  await a.click('.fakeG');
  await a.waitForSelector('.section');
  const titles = await a.$$eval('.section .name', l => l.map(x => x.textContent));
  const tabs = await a.$$eval('#tabs .tab', l => l.map(x => x.textContent));
  ok(tabs.join('|') === 'Current Items 20|Log 34', 'two tabs with item counts: ' + tabs.join(' | '));
  ok(await a.locator('#tabs .tab.on').getAttribute('data-tab') === 'current', 'opens on Current Items');
  ok(titles.join('|') === 'Monitor|Current Items|No Tour Day|Upholstery (Bertha)|Capture|Ideas|Restock Parts',
    'Current Items tab has the sheet sections in order: ' + titles.join(' | '));
  ok(await a.locator('#log').count() === 0, 'no Log items on the Current Items tab');
  const counts = await a.$$eval('.section .count', l => l.map(x => x.textContent));
  ok(counts.join(',') === '1,5,1,2,4,1,6', 'items per section match the sheet: ' + counts.join(','));
  ok(await a.locator('.item', { hasText: 'Replace hatch frame' }).locator('.tag.parts').count() === 1, 'Parts? = y shows "needs parts"');
  const partsOrder = await a.$$eval('.section', secs => secs.map(s =>
    [...s.querySelectorAll('.item')].map(i => i.querySelector('.tag.parts') ? 'P' : '-').join('')));
  ok(partsOrder.every(o => !/P-/.test(o)) && partsOrder.some(o => /-P/.test(o)), 'needs-parts items sit at the bottom of each section: ' + partsOrder.join(' '));
  ok(await a.locator('#jump .chip').count() === 7, 'jump bar has a chip per section');
  ok(await a.locator('.tag.tr').count() === 0, 'no translation marks in English');
  await a.screenshot({ path: path.join(shots, '2-list-en.png') });
  await a.screenshot({ path: path.join(shots, '2b-list-en-full.png'), fullPage: true });

  // 2. Log tab: every Log item, newest first
  await a.click('[data-tab=log]');
  const firstDone = await a.locator('#log .item .desc').first().textContent();
  ok(firstDone === 'Replace motherboard', 'Log starts with the newest: ' + firstDone);
  ok(await a.locator('#log .item').count() === 34 && await a.locator('.item').count() === 34, 'Log tab lists the whole Log (34) and nothing else');
  ok(await a.locator('#jump').isHidden(), 'no section jump bar on the Log tab');
  await a.screenshot({ path: path.join(shots, '2c-log-en.png') });

  // 3. Spanish
  await a.click('[data-lang=es]');
  const tabsEs = await a.$$eval('#tabs .tab', l => l.map(x => x.textContent));
  ok(tabsEs.join('|') === 'Artículos actuales 20|Registro 34', 'tabs in Spanish: ' + tabsEs.join(' | '));
  const alt = await a.locator('#log .item', { hasText: 'alternador' }).count();
  ok(alt === 1, 'Log items use their Desc-SPA');
  ok(await a.locator('#log .item.untranslated').count() === 1, 'the one Log row without Spanish is marked');
  await a.click('[data-tab=current]');
  const titlesEs = await a.$$eval('.section .name', l => l.map(x => x.textContent));
  ok(titlesEs[0] === 'Monitoreo' && titlesEs[1] === 'Artículos actuales',
    'section titles in Spanish: ' + titlesEs.join(' | '));
  const mon = await a.locator('#sec-0 .item .what').textContent();
  ok(mon === 'Sentina · Aire acondicionado', 'System and Component come from the Translations tab: ' + mon);
  ok(await a.locator('#sec-1 .item.untranslated').count() === 5, 'items without Desc-SPA show English with a mark');
  await a.screenshot({ path: path.join(shots, '3-list-es.png') });
  await a.click('[data-lang=en]');

  // 4. search
  await a.fill('#search', 'trampoline');
  const found = await a.$$eval('.item .desc', l => l.map(x => x.textContent));
  ok(found.length === 3 && found.every(d => /trampoline|grommets/i.test(d)), 'search filters across sections: ' + found.length);
  ok(await a.locator('[data-tab=log] .count').textContent() === '0', 'tab counts follow the search');
  await a.fill('#search', '');

  // 5. collapse a section; it stays collapsed after reload
  await a.click('#sec-6 > summary');
  await a.reload(); await a.waitForSelector('.section');
  ok(!(await a.$eval('#sec-6', d => d.open)), 'collapsed section stays collapsed');
  await a.click('#sec-6 > summary');
  await a.click('[data-tab=log]');
  await a.reload(); await a.waitForSelector('#log');
  ok(await a.locator('#tabs .tab.on').getAttribute('data-tab') === 'log', 'chosen tab is remembered');
  await a.click('[data-tab=current]');

  // 6. offline: opens from the phone's copy
  await a.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 10000 }).catch(() => {});
  ok(await a.evaluate(() => !!navigator.serviceWorker.controller), 'service worker controls the page');
  await A.setOffline(true); await ctl('down=1');
  await a.reload(); await a.waitForSelector('.section');
  ok((await a.textContent('#syncBtn')).startsWith('Offline'), 'offline badge: ' + await a.textContent('#syncBtn'));
  ok(await a.locator('.item').count() === 20 && await a.locator('[data-tab=log] .count').textContent() === '34', 'whole list available offline');
  await a.screenshot({ path: path.join(shots, '4-offline.png') });
  await ctl('down=0'); await A.setOffline(false);

  // 7. a sheet edit shows up on refresh (new section title + item appended at the bottom)
  await ctl('cell=' + encodeURIComponent(JSON.stringify(['Current', 36, 1, 'Waiting for Parts'])));
  await ctl('cell=' + encodeURIComponent(JSON.stringify(['Current', 37, 5, 'Gas burner valve'])));
  await a.evaluate(() => window.__ma.refresh(true));
  await a.waitForSelector('.section .name >> text=Waiting for Parts');
  ok(await a.locator('.section', { hasText: 'Waiting for Parts' }).locator('.item', { hasText: 'Gas burner valve' }).count() === 1,
    'new section and item from the sheet appear after refresh');
  await a.click('[data-lang=es]');
  ok(await a.locator('.section .name >> text=En espera de piezas').count() === 1, 'built-in Spanish name for a new section');
  await a.click('[data-lang=en]');

  // 7b. staying signed in: once the script has checked Google's 1-hour sign-in it hands out its own
  //     30-day session, renewed on each refresh, so the phone doesn't ask again every hour
  const sess = await a.evaluate(() => JSON.parse(localStorage.getItem('ma.session')));
  ok(sess && sess.t && sess.email === 'hector.crew@gmail.com' && sess.exp * 1000 > Date.now() + 29 * 86400000,
    'script hands out a 30-day session after Google sign-in');
  ok(await a.evaluate(() => localStorage.getItem('ma.token')) === null, 'the 1-hour Google token is no longer kept');
  await a.evaluate(() => localStorage.removeItem('test.auto'));   // Google could not sign in silently now
  const before = (await ctl('')).calls;
  await ctl('days=20');   // 20 days later
  await a.reload(); await a.waitForSelector('.section');
  await a.waitForFunction(() => window.__ma.state().state === 'idle' && !document.querySelector('.fakeG'));
  ok((await ctl('')).calls > before && await a.locator('.fakeG').count() === 0, 'reopening 20 days later refreshes with no sign-in');
  const renewed = await a.evaluate(() => JSON.parse(localStorage.getItem('ma.session')));
  ok(renewed.exp > sess.exp + 19 * 86400, 'session is renewed on refresh');
  await ctl('days=0');
  const tampered = renewed.t.replace(/^./, c => c === 'e' ? 'f' : 'e');
  const tr = await (await fetch(API + '/exec?session=' + encodeURIComponent(tampered))).json();
  ok(!tr.ok && tr.code === 'signin', 'altered session is refused');
  const forged = Buffer.from(JSON.stringify({ e: 'andrew@sailtomorrow.com', exp: 9e9 })).toString('base64url') + '.' + renewed.t.split('.')[1];
  const fr = await (await fetch(API + '/exec?session=' + encodeURIComponent(forged))).json();
  ok(!fr.ok && fr.code === 'signin', 'session for another email with a copied signature is refused');
  await ctl('days=31');
  const old = await (await fetch(API + '/exec?session=' + encodeURIComponent(sess.t))).json();
  ok(!old.ok && old.code === 'signin', 'session unused for 30 days is refused');
  await ctl('days=0');
  await ctl('signoutall=1');
  await a.evaluate(() => window.__ma.refresh(true));
  await a.waitForSelector('.fakeG');
  ok(await a.evaluate(() => localStorage.getItem('ma.session')) === null, 'maSignOutEveryone signs the phone out');
  await a.click('.fakeG');
  await a.waitForFunction(() => !!localStorage.getItem('ma.session') && !document.querySelector('.fakeG'));
  ok(await a.locator('.item').count() > 0, 'one tap signs back in');

  // 8. access removed from the sheet: next refresh shows "not shared" and drops the copy
  await ctl('unshare=hector.crew@gmail.com');
  await a.evaluate(() => window.__ma.refresh(true));
  await a.waitForSelector('text=not shared with');
  ok(await a.locator('.item').count() === 0, 'list hidden after access removed');
  ok(await a.evaluate(() => localStorage.getItem('ma.data')) === null, 'saved copy deleted after access removed');
  await a.screenshot({ path: path.join(shots, '5-not-shared.png') });
  await ctl('share=hector.crew@gmail.com');

  // 9. someone the sheet is not shared with
  const { page: b } = await newPhone(browser, tokens);
  await b.goto(APP + '?lang=es');
  await b.evaluate(() => localStorage.setItem('test.click', 'stranger'));
  await b.waitForSelector('.fakeG'); await b.click('.fakeG');
  await b.waitForSelector('text=no está compartida con');
  ok(await b.locator('.item').count() === 0, 'stranger@gmail.com sees no data (Spanish message via ?lang=es)');
  ok((await b.textContent('#main')).includes('stranger@gmail.com'), 'message names the signed-in account');

  // 10. old URLs redirect into the app; silent sign-in on return
  const { page: c } = await newPhone(browser, tokens);
  await c.goto(APP + 'maintenance-eng.html');
  await c.evaluate(() => { localStorage.setItem('test.auto', 'dave'); });
  await c.goto(APP + 'maintenance-spa.html');
  await c.waitForSelector('.section');
  ok(new URL(c.url()).search === '?lang=es', 'maintenance-spa.html lands on ?lang=es: ' + c.url());
  ok(await c.locator('.section .name').first().textContent() === 'Monitoreo', 'returning user is signed in silently, in Spanish');

  // 11. bad / expired sign-in is refused by the script
  const bad = await (await fetch(API + '/exec?idToken=' + encodeURIComponent(makeToken('dave@example.com', { extra: { aud: 'other' } })))).json();
  ok(!bad.ok && bad.code === 'signin', 'token for another app is refused');
  const none = await (await fetch(API + '/exec')).json();
  ok(!none.ok && none.code === 'signin', 'no token is refused');

  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
