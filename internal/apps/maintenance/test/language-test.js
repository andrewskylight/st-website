// Checks that an item needs a description in English OR Spanish (either is enough), against the fake sheet
// (no browser needed). Run: node test/language-test.js
const path = require('path');
const root = path.join(__dirname, '..');
const { load, makeToken } = require('./fakegas');
const gas = load(path.join(root, 'test/sheet.json'), [path.join(root, '../google-sheet/SheetAccess.gs'), path.join(root, 'gas/MaintenanceApp.gs')]);
const post = b => JSON.parse(gas.ctx.doPost({ parameter: {}, postData: { contents: JSON.stringify(b) } }).text);
const get = tok => JSON.parse(gas.ctx.doGet({ parameter: { idToken: tok } }).text);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const dave = makeToken('dave@example.com');
const W = b => post({ idToken: dave, ...b });
const C = gas.sheets.Current.grid, H = C[0], col = n => H.indexOf(n);
const titles = cur => cur.map(s => s.title).join('|');
const secOf = (cur, t) => cur.find(s => s.title === t);
const today = new Date(), iso = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');

let r = get(dave); ok(r.ok, 'editor reads');
const titles0 = titles(r.current);
const ideas = secOf(r.current, 'Ideas'), nIdeas = ideas.items.length;

// both empty: refused
for (const item of [{}, { eng: '  ', spa: '' }]) {
  const b = W({ action: 'add', title: 'Ideas', titleRow: ideas.row, item });
  ok(!b.ok && b.code === 'bad_request', 'add with no description refused: ' + JSON.stringify(item));
}

// Spanish only
let a = W({ action: 'add', title: 'Ideas', titleRow: ideas.row, item: { spa: 'Revisar el molinete', system: 'Deck' } });
ok(a.ok, 'Spanish-only add ok ' + (a.error || ''));
ok(titles(a.current) === titles0, 'no new section title appeared: ' + titles(a.current));
let sp = secOf(a.current, 'Ideas').items.find(x => x.spa === 'Revisar el molinete');
ok(sp && !sp.eng && secOf(a.current, 'Ideas').items.length === nIdeas + 1, 'it is an item of Ideas, with no English');
ok(C[sp.row - 1][col('Desc-SPA')] === 'Revisar el molinete' && (C[sp.row - 1][col('Desc-ENG')] || '') === '', 'sheet row: Desc-SPA set, Desc-ENG empty');

// English only still works
let e = W({ action: 'add', title: 'Ideas', titleRow: ideas.row, item: { eng: 'Check the anchor chain' } });
ok(e.ok && secOf(e.current, 'Ideas').items.some(x => x.eng === 'Check the anchor chain' && !x.spa), 'English-only add still works');

// a second Spanish-only item, so a blank Desc-ENG can't be mistaken for the other one
let a2 = W({ action: 'add', title: 'Ideas', titleRow: ideas.row, item: { spa: 'Pintar la cubierta' } });
ok(a2.ok, 'second Spanish-only add ok');
r = get(dave);
sp = secOf(r.current, 'Ideas').items.find(x => x.spa === 'Revisar el molinete');
const sp2 = secOf(r.current, 'Ideas').items.find(x => x.spa === 'Pintar la cubierta');

// edit the Spanish-only item
let ed = W({ action: 'edit', row: sp.row, was: sp, item: { ...sp, spa: 'Revisar y engrasar el molinete', loc: 'Proa' } });
ok(ed.ok, 'edit Spanish-only item ok ' + (ed.error || ''));
ok(C[sp.row - 1][col('Desc-SPA')] === 'Revisar y engrasar el molinete' && C[sp.row - 1][col('Loc')] === 'Proa', 'edit written to the sheet');
// edit refused if both emptied
let ed0 = W({ action: 'edit', row: sp.row, was: { ...sp, spa: 'Revisar y engrasar el molinete', loc: 'Proa' }, item: { eng: '', spa: '' } });
ok(!ed0.ok && ed0.code === 'bad_request', 'edit that empties both descriptions refused');
// stale edit (app still has the old text): refused as changed, not applied to the other blank-ENG item
let st = W({ action: 'edit', row: sp.row, was: sp, item: { ...sp, spa: 'xx' } });
ok(!st.ok && st.code === 'changed', 'stale edit refused: ' + st.code);
ok(C[sp2.row - 1][col('Desc-SPA')] === 'Pintar la cubierta', 'the other Spanish-only item is untouched');

// reorder a section with Spanish-only items
r = get(dave);
let sec = secOf(r.current, 'Ideas');
const rev = sec.items.slice().reverse();
let ro = W({ action: 'reorder', title: 'Ideas', titleRow: sec.row, order: rev.map(x => ({ row: x.row, eng: x.eng || '', spa: x.spa || '' })) });
ok(ro.ok, 'reorder with Spanish-only items ok ' + (ro.error || ''));
ok(secOf(ro.current, 'Ideas').items.map(x => x.eng || x.spa).join('|') === rev.map(x => x.eng || x.spa).join('|'), 'new order is in the sheet');
// a reorder naming a Spanish-only item by a wrong text is refused
sec = secOf(ro.current, 'Ideas');
const bad = sec.items.map(x => ({ row: x.row, eng: x.eng || '', spa: x.spa || '' }));
const k = bad.findIndex(x => !x.eng); bad[k].spa = 'nope';
let rb = W({ action: 'reorder', title: 'Ideas', titleRow: sec.row, order: bad });
ok(!rb.ok && rb.code === 'changed', 'reorder with an unknown Spanish-only item refused: ' + rb.code);

// progress and complete a Spanish-only item
r = get(dave);
let cur = secOf(r.current, 'Ideas').items.find(x => x.spa === 'Revisar y engrasar el molinete');
const L = gas.sheets.Log.grid, LH = L[0];
let pr = W({ action: 'progress', row: cur.row, was: cur, date: iso, note: 'medio hecho' });
ok(pr.ok, 'progress on Spanish-only item ok ' + (pr.error || ''));
ok(L[1][LH.indexOf('Desc-SPA')] === 'medio hecho #Revisar y engrasar el molinete' && (L[1][LH.indexOf('Desc-ENG')] || '') === '',
  'progress Log row: Desc-SPA "note #item", Desc-ENG left empty: ' + JSON.stringify(L[1]));
ok(pr.log.some(x => x.spa === 'medio hecho #Revisar y engrasar el molinete'), 'the Spanish-only Log entry is read back');
let cp = W({ action: 'complete', row: cur.row, was: cur, date: iso });
ok(cp.ok, 'complete Spanish-only item ok ' + (cp.error || ''));
ok(L[1][LH.indexOf('Desc-SPA')] === 'Revisar y engrasar el molinete' && !secOf(cp.current, 'Ideas').items.some(x => x.spa === 'Revisar y engrasar el molinete'),
  'it moved to the top of the Log');
ok(cp.log[0] && cp.log.some(x => x.spa === 'Revisar y engrasar el molinete' && !x.eng), 'Log reads the Spanish-only row');
ok(titles(cp.current) === titles0, 'section titles unchanged at the end: ' + titles(cp.current));
ok(secOf(cp.current, 'Ideas').items.some(x => x.spa === 'Pintar la cubierta'), 'the other Spanish-only item is still there');

console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
