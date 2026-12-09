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
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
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

  // 10. silent sign-in on return
  const { page: c } = await newPhone(browser, tokens);
  await c.goto(APP + '?lang=en');
  await c.evaluate(() => { localStorage.setItem('test.auto', 'dave'); });
  await c.goto(APP + '?lang=es');
  await c.waitForSelector('.section');
  ok(await c.locator('.section .name').first().textContent() === 'Monitoreo', 'returning user is signed in silently, in Spanish');

  // 11. bad / expired sign-in is refused by the script
  const bad = await (await fetch(API + '/exec?idToken=' + encodeURIComponent(makeToken('dave@example.com', { extra: { aud: 'other' } })))).json();
  ok(!bad.ok && bad.code === 'signin', 'token for another app is refused');
  const none = await (await fetch(API + '/exec')).json();
  ok(!none.ok && none.code === 'signin', 'no token is refused');

  // 12. reordering: only people who can edit the sheet; the rows move in the sheet itself
  const descs = async () => (await ctl('col=' + encodeURIComponent(JSON.stringify(['Current', 5])))).map(String);
  const shown = (p, sec) => p.$$eval('#' + sec + ' .item .desc', l => l.map(x => x.textContent));
  const dragTo = async (p, sec, from, to) => {   // drag item `from` of a section by its handle onto item `to`
    const items = p.locator('#' + sec + ' .item');
    await p.evaluate(s => { const el = document.getElementById(s); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 160); }, sec);
    const g = await items.nth(from).locator('.grip').boundingBox(), dst = await items.nth(to).boundingBox();
    await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await p.mouse.down();
    const y1 = to < from ? dst.y + 4 : dst.y + dst.height - 4;
    for (let k = 1; k <= 8; k++) await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + (y1 - g.y - g.height / 2) * k / 8);
    await p.mouse.up();
    await p.waitForFunction(() => !window.__ma.saving());
  };
  const { page: h } = await newPhone(browser, tokens);       // Hector is a viewer
  await h.goto(APP); await h.evaluate(() => localStorage.setItem('test.auto', 'hector')); await h.reload();
  await h.waitForSelector('.section');
  ok(await h.locator('[data-act=reorder]').count() === 0 && await h.locator('.grip').count() === 0, 'a viewer gets no Reorder button');
  const hs = await h.evaluate(() => JSON.parse(localStorage.getItem('ma.session')).t);
  const hp = await (await fetch(API + '/exec', { method: 'POST', body: JSON.stringify({ session: hs, action: 'reorder', title: 'Monitor', order: [] }) })).json();
  ok(!hp.ok && hp.code === 'not_editor', 'the script refuses a reorder from a viewer: ' + hp.code);
  const np = await (await fetch(API + '/exec', { method: 'POST', body: JSON.stringify({ action: 'reorder', title: 'Monitor', order: [] }) })).json();
  ok(!np.ok && np.code === 'signin', 'the script refuses a reorder without sign-in');

  // Dave is an editor (phone c, in Spanish)
  await c.evaluate(() => window.__ma.refresh(true)); await c.waitForSelector('[data-act=reorder]');
  ok(await c.textContent('[data-act=reorder]') === '↕ Reordenar', 'an editor gets a Reorder button, in Spanish');
  ok(await c.locator('.grip').count() === 0, 'no drag handles until Reorder is tapped');
  await c.fill('#search', 'hatch');
  await c.click('[data-act=reorder]');
  ok(await c.inputValue('#search') === '' && await c.isDisabled('#search'), 'reorder mode clears and locks the search');
  ok((await c.textContent('.tools .hint')).startsWith('Arrastre ☰') && await c.textContent('[data-act=reorder]') === 'Listo', 'reorder hint and Done in Spanish');
  ok(await c.locator('.grip').count() === await c.locator('.item').count() && await c.locator('[data-mv]').count() === 0, 'every item has a drag handle and nothing else');
  ok(await c.locator('#sec-1 .item.untranslated').count() === 5 && await c.locator('#sec-0 .item .what').textContent() === 'Sentina · Aire acondicionado',
    'Spanish translations still show in reorder mode');
  await c.screenshot({ path: path.join(shots, '6-reorder-es.png') });
  const before1 = await shown(c, 'sec-1');
  const m0 = (await ctl('')).moves;
  await dragTo(c, 'sec-1', 2, 0);
  const after1 = await shown(c, 'sec-1');
  ok(after1[0] === before1[2] && after1[1] === before1[0], 'dragging the third item to the top moves it there: ' + after1[0]);
  const engOrder = (await c.evaluate(() => window.__ma.state().data.current[1].items.map(i => i.eng)));
  ok((await descs()).slice(5, 10).join('|') === engOrder.join('|'), 'the sheet rows are in the new order: ' + (await descs()).slice(5, 10).join(' | '));
  ok(engOrder[4] === 'Replace hatch frame (cracked)', 'the needs-parts row is moved to the bottom of the section in the sheet too');
  ok((await descs())[4] === '' && (await descs())[10] === '' && (await ctl('')).moves > m0, 'section title and blank rows stay where they were');
  // a needs-parts item can't be dragged above the others
  const m1 = (await ctl('')).moves;
  await dragTo(c, 'sec-1', 4, 0);
  ok((await shown(c, 'sec-1')).join('|') === after1.join('|') && (await ctl('')).moves === m1, 'a needs-parts item stays below the others');
  // drag down, then reload: the order comes back from the sheet
  await dragTo(c, 'sec-1', 0, 3);
  const after2 = await shown(c, 'sec-1');
  ok(after2[3] === after1[0], 'dragging down works: ' + after2.join(' | '));
  await c.reload(); await c.waitForSelector('.section');
  await c.waitForFunction(() => window.__ma.state().state === 'idle');
  ok((await shown(c, 'sec-1')).join('|') === after2.join('|'), 'the new order is still there after reloading (read back from the sheet)');
  // someone inserts a row above in the sheet meanwhile: rows shift, the app still moves the right items
  await c.click('[data-act=reorder]');
  await ctl('insertRow=' + encodeURIComponent(JSON.stringify(['Current', 3, ['', 'Deck', '', '', 'New monitor item']])));
  await dragTo(c, 'sec-1', 1, 0);
  const after3 = await shown(c, 'sec-1');
  const d3 = await descs();
  ok(d3.slice(6, 11).join('|') === (await c.evaluate(() => window.__ma.state().data.current[1].items.map(i => i.eng))).join('|') && after3[0] === after2[1],
    'reorder still lands right after rows were inserted above: ' + d3.slice(6, 11).join(' | '));
  ok(await c.locator('.item', { hasText: 'New monitor item' }).count() === 1, 'the list is updated from the sheet after saving');
  // someone edits an item's text meanwhile: refused and kept for review, the list is reloaded, the sheet is untouched
  const m2 = (await ctl('')).moves, firstRow = d3.indexOf((await c.evaluate(() => window.__ma.state().data.current[1].items[0].eng))) + 1;
  await ctl('cell=' + encodeURIComponent(JSON.stringify(['Current', firstRow, 5, 'Edited in the sheet'])));
  await dragTo(c, 'sec-1', 0, 2);
  await c.waitForSelector('[data-act=review]');
  ok((await c.textContent('.banner.warn')).startsWith('1 cambio(s) sin hacer') && (await ctl('')).moves === m2, 'a stale order is refused, kept for review, and nothing moves');
  await c.waitForSelector('.item >> text=Edited in the sheet');
  ok(true, 'the latest sheet is shown after a refused reorder');
  await c.click('[data-act=review]');
  ok((await c.textContent('dialog.review')).includes('Nuevo orden de Artículos actuales'), 'the review list names the refused reorder');
  await c.click('dialog.review button:has-text("Descartar")');
  ok(await c.locator('[data-act=review]').count() === 0 && !(await c.evaluate(() => document.querySelector('dialog.review').open)), 'discarding it empties the review list');
  await c.click('[data-act=reorder]');
  ok(await c.locator('.grip').count() === 0 && !(await c.isDisabled('#search')), 'Done leaves reorder mode');
  await c.click('[data-tab=log]');
  ok(await c.locator('[data-act=reorder]').count() === 0, 'no Reorder on the Log tab');


  // 13. adding and editing items: editors only, saved straight to the sheet
  const col = async n => (await ctl('col=' + encodeURIComponent(JSON.stringify(['Current', n])))).map(String);
  const rowOf = async eng => (await col(5)).indexOf(eng) + 1;
  await h.evaluate(() => window.__ma.refresh(true)); await h.waitForSelector('.section');
  ok(await h.locator('[data-act=add]').count() === 0 && await h.locator('.pen').count() === 0, 'a viewer gets no Add button and no edit pencils');
  const hb = await (await fetch(API + '/exec', { method: 'POST', body: JSON.stringify({ session: hs, action: 'batch', ops: [{ id: 'x1', action: 'add', title: 'Ideas', item: { eng: 'x' } }] }) })).json();
  ok(!hb.ok && hb.code === 'not_editor', 'the script refuses a batch of changes from a viewer: ' + hb.code);
  const ha = await (await fetch(API + '/exec', { method: 'POST', body: JSON.stringify({ session: hs, action: 'add', title: 'Ideas', item: { eng: 'x' } }) })).json();
  ok(!ha.ok && ha.code === 'not_editor', 'the script refuses an add from a viewer: ' + ha.code);
  const he = await (await fetch(API + '/exec', { method: 'POST', body: JSON.stringify({ session: hs, action: 'edit', row: 3, was: {}, item: { eng: 'x' } }) })).json();
  ok(!he.ok && he.code === 'not_editor', 'the script refuses an edit from a viewer: ' + he.code);

  await c.click('[data-tab=current]');
  ok(await c.textContent('[data-act=add]') === '+ Agregar', 'an editor gets an Add button, in Spanish');
  ok(await c.locator('.pen[data-act=edit]').count() === await c.locator('.item').count(), 'every Current item has an edit pencil for an editor');
  const settled = p => p.waitForFunction(() => !window.__ma.saving(), null, { timeout: 15000 });
  await c.click('[data-act=reorder]');
  ok(await c.locator('.pen').count() === 0 && await c.locator('[data-act=add]').count() === 0, 'no Add or pencils while reordering');
  await c.click('[data-act=reorder]');
  await c.click('[data-tab=log]');
  ok(await c.locator('[data-act=add]').count() === 0 && await c.locator('[data-act=done]').count() === 0 &&
    await c.locator('[data-act=logedit]').count() === await c.locator('#log .item').count(), 'the Log tab has an edit pencil on each entry, no Add and no ✓');
  await c.click('[data-tab=current]');

  await c.screenshot({ path: path.join(shots, '7a-list-editor-es.png') });
  // add
  await c.click('[data-act=add]');
  ok(await c.textContent('#edit h2') === 'Nuevo artículo' && await c.locator('#edit select[name=sec] option:checked').textContent() === 'Artículos actuales',
    'Add opens a Spanish form with "Current Items" picked');
  const ideas = await c.$eval('#edit select[name=sec]', s => [...s.options].find(o => o.textContent === 'Ideas').value);
  await c.selectOption('#edit select[name=sec]', ideas);
  await c.click('#edit [type=submit]');
  ok(await c.textContent('#edit .err') === 'Escriba una descripción en inglés o en español.' && await c.evaluate(() => document.getElementById('edit').open),
    'saving with no description is stopped with a message');
  await c.fill('#edit [name=eng]', 'Check the windlass');
  ok(await c.isHidden('#edit .err'), 'the message goes away once a description is typed');
  await c.fill('#edit [name=system]', 'Deck'); await c.fill('#edit [name=loc]', 'Bow');
  ok(await c.$$eval('#dl-system option', l => l.some(o => o.value === 'Plumbing')), 'System box suggests values already in the sheet');
  await c.check('#edit [name=parts]');
  await c.screenshot({ path: path.join(shots, '7-add-es.png') });
  const i0 = (await ctl('')).inserts;
  await c.click('#edit [type=submit]');
  await c.waitForFunction(() => !document.getElementById('edit').open);
  ok((await c.textContent('#toast')) === 'Agregado', 'toast says it was added');
  ok(await c.locator('.item.unsent', { hasText: 'Check the windlass' }).count() === 1, 'the new item shows at once, marked as not in the sheet yet');
  await settled(c);
  const r1 = await rowOf('Check the windlass');
  const d = new Date(); const today = String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getFullYear()).slice(2);
  const row1 = (await Promise.all([2, 4, 5, 6, 9].map(col))).map(cl => cl[r1 - 1]);
  ok(r1 > 0 && (await col(1))[r1 - 2] === '' && (await col(5))[r1 - 2] === 'Bilge alarm' && (await ctl('')).inserts === i0 + 1,
    'a new row is inserted at the end of the Ideas section in the sheet, at row ' + r1);
  ok(row1.join('|') === 'Deck|Bow|Check the windlass|' + today + '|y', 'the new row has the typed values, today\'s date and Parts? = y: ' + row1.join('|'));
  const ideasSec = c.locator('.section', { hasText: 'Check the windlass' });
  ok(await ideasSec.locator('.name').textContent() === 'Ideas' && await ideasSec.locator('.item').count() === 2, 'the new item shows in the Ideas section');
  ok(await c.locator('.section .name >> text=Ideas').count() === 1 && (await col(5))[r1] === '' && (await col(1))[r1 + 1] === 'Restock Parts',
    'the next section is untouched');

  // edit
  const pen = () => c.locator('.item', { hasText: /windlass|molinete/ }).locator('.pen[data-act=edit]');
  await pen().click();
  ok(await c.textContent('#edit h2') === 'Editar artículo' && await c.inputValue('#edit [name=eng]') === 'Check the windlass' &&
    await c.inputValue('#edit [name=loc]') === 'Bow' && await c.isChecked('#edit [name=parts]') && await c.locator('#edit select').count() === 0,
    'the edit form is filled in with the item');
  await c.fill('#edit [name=eng]', 'Check and grease the windlass');
  await c.fill('#edit [name=spa]', 'Revisar y engrasar el molinete');
  await c.uncheck('#edit [name=parts]');
  const w0 = (await ctl('')).writes;
  await c.click('#edit [type=submit]');
  await c.waitForFunction(() => !document.getElementById('edit').open);
  ok((await c.textContent('#toast')) === 'Guardado', 'toast says it was saved');
  await settled(c);
  const r2 = await rowOf('Check and grease the windlass');
  ok(r2 === r1 && (await col(10))[r2 - 1] === 'Revisar y engrasar el molinete' && (await col(9))[r2 - 1] === '' && (await col(4))[r2 - 1] === 'Bow',
    'the same sheet row now has the new text, the Spanish and no Parts?');
  ok((await ctl('')).writes === w0 + 3, 'only the 3 changed cells are written: ' + ((await ctl('')).writes - w0));
  const edited = c.locator('.item', { hasText: 'Revisar y engrasar el molinete' });
  ok(await edited.count() === 1 && await edited.locator('.tag').count() === 0, 'the list shows the Spanish text and no "needs parts"');

  // someone changes the same item in the sheet while the form is open: the edit waits for review
  await pen().click();
  await ctl('cell=' + encodeURIComponent(JSON.stringify(['Current', r2, 4, 'Stern'])));
  await c.fill('#edit [name=people]', 'Dave');
  const w1 = (await ctl('')).writes;
  await c.click('#edit [type=submit]');
  await c.waitForSelector('[data-act=review]');
  ok((await ctl('')).writes === w1 && (await col(8))[r2 - 1] === '', 'an edit of an item changed in the sheet meanwhile is refused and nothing is written');
  await c.click('[data-act=review]');
  const rv = await c.textContent('dialog.review');
  ok(rv.includes('Otra persona cambió este artículo') && rv.includes('Stern') && rv.includes('Dave'), 'the review shows the sheet\'s change and the user\'s');
  await c.screenshot({ path: path.join(shots, '8-edit-conflict-es.png') });
  await c.click('dialog.review button:has-text("Aplicar mi cambio")');
  await settled(c);
  ok((await col(8))[r2 - 1] === 'Dave' && (await col(4))[r2 - 1] === 'Stern', 'applying it keeps both changes');

  // the item's text is changed in the sheet: the edit is not written to another row
  await pen().click();
  await ctl('cell=' + encodeURIComponent(JSON.stringify(['Current', r2, 5, 'Windlass renamed in the sheet'])));
  await c.fill('#edit [name=people]', 'Andrew');
  const w2 = (await ctl('')).writes;
  await c.click('#edit [type=submit]');
  await c.waitForSelector('[data-act=review]');
  ok((await ctl('')).writes === w2, 'an item renamed in the sheet is not overwritten');
  await c.click('[data-act=review]');
  ok((await c.textContent('dialog.review')).includes('ya no está en la hoja') && await c.locator('dialog.review .rv-act button').count() === 1,
    'the review says the item is gone and offers only Discard');
  await c.click('dialog.review button:has-text("Descartar")');
  ok(await c.evaluate(() => window.__ma.state().data.current.some(s => s.items.some(i => i.eng === 'Windlass renamed in the sheet'))) &&
    (await col(8))[r2 - 1] === 'Dave', 'the list shows the sheet as it is');

  // 14. offline: add, complete and reorder with no internet; sent once when back, even if an answer is lost
  await c.click('[data-lang=en]');
  await A.close();
  const { ctx: O, page: o } = await newPhone(browser, tokens);
  await o.goto(APP + '?lang=en'); await o.evaluate(() => localStorage.setItem('test.auto', 'dave')); await o.reload();
  await o.waitForSelector('[data-act=add]');
  await o.waitForFunction(() => navigator.serviceWorker.controller !== null || (location.reload(), false), null, { timeout: 10000 }).catch(() => {});
  await o.waitForSelector('[data-act=add]');
  const log0 = (await col(5)).length, logRows0 = (await ctl('col=' + encodeURIComponent(JSON.stringify(['Log', 4])))).length;
  await O.setOffline(true); await ctl('down=1');
  await o.click('[data-act=add]');
  await o.fill('#edit [name=eng]', 'Offline item');
  await o.click('#edit [type=submit]');
  ok((await o.textContent('#toast')).includes('saved on this phone'), 'offline, the toast says the change waits on the phone');
  // two items are called "Bilge alarm" (Capture and Ideas): complete the first; the script tells them apart by row
  const bilge = () => o.locator('.item').filter({ has: o.locator('.desc', { hasText: /^Bilge alarm$/ }) });
  const nBilge = await bilge().count(), cBilge = (await col(5)).filter(x => x === 'Bilge alarm').length;
  await bilge().first().locator('[data-act=done]').click();
  await o.click('#edit [type=submit]');
  ok(await bilge().count() === nBilge - 1, 'a completed item leaves the list at once');
  ok(/Offline · 2 waiting/.test(await o.textContent('#syncBtn')), 'the badge counts the waiting changes: ' + await o.textContent('#syncBtn'));
  await o.reload(); await o.waitForSelector('.item.unsent');
  ok(await o.locator('.item.unsent', { hasText: 'Offline item' }).count() === 1 && await bilge().count() === nBilge - 1,
    'the waiting changes are still there after reopening offline');
  await o.screenshot({ path: path.join(shots, '10-offline-waiting.png') });
  ok((await col(5)).length === log0, 'nothing reached the sheet while offline');
  await ctl('down=0&loseNext=1'); await O.setOffline(false);
  await o.evaluate(() => window.__ma.refresh(true));
  await o.evaluate(() => window.__ma.refresh(true));
  await settled(o);
  const descNow = await col(5);
  ok(descNow.filter(x => x === 'Offline item').length === 1 && descNow.filter(x => x === 'Bilge alarm').length === cBilge - 1,
    'back online: the item is added once and the completed one is gone from Current');
  const logNow = (await ctl('col=' + encodeURIComponent(JSON.stringify(['Log', 4])))).map(String);
  ok(logNow.length === logRows0 + 1 && logNow.filter(x => x === 'Bilge alarm').length === 1, 'the completed item is in the Log once, though the first answer was lost');
  ok(await o.locator('.dot').count() === 0, 'nothing is marked as waiting any more');

  // English labels
  await c.click('[data-lang=en]');
  await c.click('[data-act=add]');
  ok(await c.textContent('#edit h2') === 'New item' && (await c.textContent('#edit')).includes('Description (English)'), 'the form is in English when the app is');
  await c.screenshot({ path: path.join(shots, '9-add-en.png') });
  await c.keyboard.press('Escape');

  // 15. deleting a Current item (asks first) and editing a Log entry, both saved through the outbox
  await o.click('[data-tab=current]');
  const gone = 'How many wet-suits we have and their sizes';
  const dive = o.locator('.item').filter({ has: o.locator('.desc', { hasText: gone }) });
  await dive.locator('[data-act=edit]').click();
  let asked = '';
  o.once('dialog', d => { asked = d.message(); d.dismiss(); });
  await o.click('#edit .del');
  ok(/Delete this item\?/.test(asked) && await o.evaluate(() => document.getElementById('edit').open) && await dive.count() === 1,
    'Delete asks first; Cancel keeps the item');
  o.once('dialog', d => d.accept());
  await o.click('#edit .del');
  ok(await dive.count() === 0 && (await o.textContent('#toast')) === 'Deleted', 'after OK the item leaves the list at once');
  await o.evaluate(() => window.__ma.refresh(true)); await settled(o);
  const logEng = async () => (await ctl('col=' + encodeURIComponent(JSON.stringify(['Log', 4])))).map(String);
  ok(!(await col(5)).includes(gone) && !(await logEng()).includes(gone), 'the row is deleted from Current and does not go to the Log');
  await o.click('[data-tab=log]');
  const mb = o.locator('#log .item').filter({ has: o.locator('.desc', { hasText: /^Replace motherboard$/ }) });
  await mb.locator('[data-act=logedit]').click();
  ok(await o.textContent('#edit h2') === 'Edit Log entry' && await o.inputValue('#edit [name=date]') === '2026-11-24' &&
    await o.inputValue('#edit [name=people]') === 'Hector, Reidel', 'the Log form is filled in, with the completed day');
  await o.fill('#edit [name=date]', '2099-01-01');
  await o.click('#edit [type=submit]');
  ok(await o.textContent('#edit .err') === 'Pick today or an earlier day.', 'a future completed day is refused');
  await o.fill('#edit [name=date]', '2026-11-20');
  await o.fill('#edit [name=people]', 'Hector');
  await o.click('#edit [type=submit]');
  ok(/Nov 20/.test(await mb.textContent()), 'the entry shows the new day at once');
  await o.evaluate(() => window.__ma.refresh(true)); await settled(o);
  const le = await logEng(), li = le.indexOf('Replace motherboard');
  const lcol = async n => (await ctl('col=' + encodeURIComponent(JSON.stringify(['Log', n])))).map(String);
  ok((await lcol(6))[li] === '11/20/26' && (await lcol(7))[li] === 'Hector', 'the Log row has the new Date-Comp and People');
  await o.screenshot({ path: path.join(shots, '11-log-edited.png') });

  // 16. Progress made: "Done by" starts as the item's people and can be changed; the Log entry gets who did it
  await o.click('[data-tab=current]');
  const withPpl = o.locator('.item').filter({ has: o.locator('.ppl') }).first();
  const pDesc = (await withPpl.locator('.desc').textContent()).trim(), pPpl = (await withPpl.locator('.ppl').textContent()).replace('👤', '').trim();
  await withPpl.locator('[data-act=done]').click();
  await o.click('#edit .seg label:nth-child(2)');
  ok(await o.inputValue('#edit [name=people]') === pPpl, 'Done by starts as the item\'s people: ' + pPpl);
  await o.fill('#edit [name=people]', 'Reidel');
  await o.fill('#edit [name=note]', 'Checked wiring');
  await o.screenshot({ path: path.join(shots, '12-progress-done-by.png') });
  await o.click('#edit [type=submit]');
  await o.click('[data-tab=log]');
  const pEntry = o.locator('#log .item').filter({ has: o.locator('.desc', { hasText: 'Checked wiring #' + pDesc }) });
  ok(await pEntry.count() === 1 && (await pEntry.locator('.ppl').textContent()).includes('Reidel'), 'the new Log entry shows who did it at once');
  await o.evaluate(() => window.__ma.refresh(true)); await settled(o);
  const pe = await logEng(), pi = pe.indexOf('Checked wiring #' + pDesc);
  ok(pi >= 0 && (await lcol(7))[pi] === 'Reidel', 'the Log row\'s People is who did it: ' + (await lcol(7))[pi]);
  await o.click('[data-tab=current]');
  ok((await o.locator('.item').filter({ has: o.locator('.desc', { hasText: pDesc }) }).first().locator('.ppl').textContent()).includes(pPpl),
    'the item itself keeps its own people');

  // 17. Log tab, "Add new item": work that was never on Current goes straight into the Log, today unless changed
  await o.click('[data-tab=log]');
  const cur0 = await col(5), logRowsA = (await logEng()).length;
  await O.setOffline(true); await ctl('down=1');
  await o.click('[data-act=logadd]');
  const todayIso = await o.evaluate(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); });
  ok(await o.textContent('#edit h2') === 'Log work done' && await o.inputValue('#edit [name=date]') === todayIso &&
    await o.locator('#edit [name=sec]').count() === 0 && await o.locator('#edit [name=parts]').count() === 0,
    'the add form, with today picked and no section or needs-parts');
  await o.click('#edit [type=submit]');
  ok(await o.textContent('#edit .err') === 'Write a description in English or Spanish.', 'a description is still required');
  await o.fill('#edit [name=eng]', 'Replaced fresh water pump fuse');
  await o.fill('#edit [name=system]', 'Electrical');
  await o.fill('#edit [name=people]', 'Reidel');
  await o.screenshot({ path: path.join(shots, '13-log-add.png') });
  await o.click('#edit [type=submit]');
  const nl = o.locator('#log .item.unsent').filter({ has: o.locator('.desc', { hasText: 'Replaced fresh water pump fuse' }) });
  ok(await nl.count() === 1 && (await nl.locator('.ppl').textContent()).includes('Reidel'), 'the entry shows in the Log at once, marked as waiting');
  // fix a typo before it is sent: the pencil opens the same form with what was typed
  await nl.locator('[data-act=logaddedit]').click();
  ok(await o.inputValue('#edit [name=eng]') === 'Replaced fresh water pump fuse' && await o.inputValue('#edit [name=people]') === 'Reidel', 'a waiting entry opens again to fix it');
  await o.fill('#edit [name=people]', 'Reidel, Juan');
  await o.click('#edit [type=submit]');
  ok(/Offline · 1 waiting/.test(await o.textContent('#syncBtn')), 'still one change waiting: ' + await o.textContent('#syncBtn'));
  await ctl('down=0&loseNext=1'); await O.setOffline(false);
  await o.evaluate(() => window.__ma.refresh(true));
  await o.evaluate(() => window.__ma.refresh(true));
  await settled(o);
  const leA = await logEng(), ia = leA.indexOf('Replaced fresh water pump fuse');
  ok(leA.length === logRowsA + 1 && ia >= 0 && leA.filter(x => x === 'Replaced fresh water pump fuse').length === 1, 'back online: one Log row, though the first answer was lost');
  ok((await lcol(7))[ia] === 'Reidel, Juan' && (await lcol(6))[ia] === await o.evaluate(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); return p(d.getMonth() + 1) + '/' + p(d.getDate()) + '/' + String(d.getFullYear()).slice(2); }),
    'the Log row has who did it and today\'s Date-Comp');
  ok(JSON.stringify(await col(5)) === JSON.stringify(cur0), 'the Current tab is not touched');
  // Spanish labels
  await o.click('[data-lang=es]');
  ok((await o.textContent('[data-act=logadd]')).includes('Agregar artículo'), 'the button in Spanish');
  await o.click('[data-act=logadd]');
  ok(await o.textContent('#edit h2') === 'Registrar trabajo hecho' && (await o.textContent('#edit')).includes('Hecho por'), 'the form in Spanish');
  await o.screenshot({ path: path.join(shots, '14-log-add-es.png') });
  await o.keyboard.press('Escape');
  await o.click('[data-lang=en]');

  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
