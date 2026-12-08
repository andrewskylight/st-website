// Checks the 'delete' (Current item) and 'logEdit' (Log entry) ops of MaintenanceApp.gs, sent in a batch as the app
// sends them, against the fake sheet (no browser needed). Run: node test/delete-logedit-test.js
const path = require('path');
const root = path.join(__dirname, '..');
const { load, makeToken } = require('./fakegas');
const gas = load(path.join(root, 'test/sheet.json'), [path.join(root, '../google-sheet/SheetAccess.gs'), path.join(root, 'gas/MaintenanceApp.gs')]);
const post = b => JSON.parse(gas.ctx.doPost({ parameter: {}, postData: { contents: JSON.stringify(b) } }).text);
const get = tok => JSON.parse(gas.ctx.doGet({ parameter: { idToken: tok } }).text);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const dave = makeToken('dave@example.com'), hector = makeToken('hector.crew@gmail.com');
let n = 0; const id = () => 'op' + (++n);
const batch = (ops, tok = dave) => post({ idToken: tok, action: 'batch', ops: ops.map(o => ({ id: id(), ...o })) });
const C = gas.sheets.Current.grid, L = gas.sheets.Log.grid, LH = L[0];
const lc = name => LH.indexOf(name);
const itemOf = it => ({ eng: it.eng || '', spa: it.spa || '', system: it.system || '', component: it.component || '', loc: it.loc || '', people: it.people || '', parts: !!it.parts });
const logOf = it => ({ eng: it.eng || '', spa: it.spa || '', system: it.system || '', component: it.component || '', loc: it.loc || '', people: it.people || '', done: it.done || '' });
const all = cur => cur.reduce((a, s) => a.concat(s.items), []);
const today = new Date(), iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

let r = get(dave); ok(r.ok, 'editor reads');
ok(r.log.every(x => x.row > 1) && r.log[0].row === 2, 'Log entries come with their sheet row');

// ---------- delete ----------
const nCur = all(r.current).length;
const target = r.current[1].items[1];
let v = batch([{ action: 'delete', row: target.row, was: itemOf(target) }], hector);
ok(!v.ok && v.code === 'not_editor', 'a viewer cannot delete: ' + v.code);
let st = batch([{ action: 'delete', row: target.row, was: { ...itemOf(target), loc: 'elsewhere' } }]);
ok(st.ok && st.results[0].code === 'changed' && st.results[0].now && st.results[0].now.eng === target.eng, 'delete of an item changed meanwhile is refused, with the sheet\'s version');
ok(all(st.current).length === nCur, 'nothing deleted then');
// delete + a later op in the same batch that names a row below it (rows shift)
const below = all(r.current).find(x => x.row > target.row + 2);
let d = batch([{ action: 'delete', row: target.row, was: itemOf(target) },
  { action: 'edit', row: below.row, was: itemOf(below), item: { ...itemOf(below), loc: 'Shifted OK' } }]);
ok(d.ok && d.results.every(x => x.ok), 'delete + later edit both made: ' + JSON.stringify(d.results.map(x => x.code || 'ok')));
ok(all(d.current).length === nCur - 1 && !all(d.current).some(x => x.eng === target.eng), 'the item is gone from Current');
ok(all(d.current).find(x => x.eng === below.eng).loc === 'Shifted OK', 'the later edit found its row after the delete');
let again = batch([{ action: 'delete', row: target.row, was: itemOf(target) }]);
ok(again.results[0].code === 'changed' && again.results[0].gone, 'deleting it again: gone');
// Spanish-only item: add, then delete
let a = batch([{ action: 'add', title: 'Ideas', titleRow: r.current.find(s => s.title === 'Ideas').row, item: { spa: 'Borrar esto' } }]);
const sp = all(a.current).find(x => x.spa === 'Borrar esto');
let ds = batch([{ action: 'delete', row: sp.row, was: itemOf(sp) }]);
ok(ds.results[0].ok && !all(ds.current).some(x => x.spa === 'Borrar esto'), 'a Spanish-only item can be deleted');

// ---------- logEdit ----------
r = get(dave);
const e0 = r.log.find(x => x.eng === 'Replace motherboard');
let lv = batch([{ action: 'logEdit', logRow: e0.row, was: logOf(e0), item: { ...logOf(e0), loc: 'R9' } }], hector);
ok(!lv.ok && lv.code === 'not_editor', 'a viewer cannot edit the Log: ' + lv.code);
let le = batch([{ action: 'logEdit', logRow: e0.row, was: logOf(e0), item: { ...logOf(e0), spa: 'Cambiar la placa base', people: 'Hector', date: '2026-11-20' } }]);
ok(le.results[0].ok, 'Log edit ok ' + (le.results[0].error || ''));
ok(L[e0.row - 1][lc('Desc-SPA')] === 'Cambiar la placa base' && L[e0.row - 1][lc('People')] === 'Hector', 'text fields written to the Log row');
ok(L[e0.row - 1][lc('Date-Comp')] === '11/20/26', 'new completed date written: ' + L[e0.row - 1][lc('Date-Comp')]);
ok(L[e0.row - 1][lc('Date-Add')] === '11/7/26', 'Date-Add untouched');
const e1 = le.log.find(x => x.eng === 'Replace motherboard');
let nodate = batch([{ action: 'logEdit', logRow: e1.row, was: logOf(e1), item: { ...logOf(e1), loc: 'R3b' } }]);
ok(nodate.results[0].ok && L[e1.row - 1][lc('Date-Comp')] === '11/20/26' && L[e1.row - 1][lc('Loc')] === 'R3b', 'no date given: Date-Comp kept');
let fut = new Date(Date.now() + 5 * 86400000);
let lf = batch([{ action: 'logEdit', logRow: e1.row, was: { ...logOf(e1), loc: 'R3b' }, item: { ...logOf(e1), date: iso(fut) } }]);
ok(lf.results[0].code === 'bad_request', 'a future completed date is refused: ' + lf.results[0].code);
let lb = batch([{ action: 'logEdit', logRow: e1.row, was: { ...logOf(e1), loc: 'R3b' }, item: { ...logOf(e1), eng: '', spa: '' } }]);
ok(lb.results[0].code === 'bad_request', 'both descriptions empty is refused: ' + lb.results[0].code);
let ls = batch([{ action: 'logEdit', logRow: e1.row, was: logOf(e1), item: { ...logOf(e1), loc: 'stale' } }]);
ok(ls.results[0].code === 'changed' && ls.results[0].now && ls.results[0].now.loc === 'R3b', 'Log edit of an entry changed meanwhile is refused, with the sheet\'s version');
ok(L[e1.row - 1][lc('Loc')] === 'R3b', 'the sheet keeps the other change');
// same change made in the sheet already: counted as done
let same = batch([{ action: 'logEdit', logRow: e1.row, was: logOf(e1), item: { ...logOf(e1), loc: 'R3b' } }]);
ok(same.results[0].ok, 'a Log edit someone already made in the sheet counts as done');

// a complete earlier in the same batch inserts Log row 2: the Log edit still finds its entry
r = get(dave);
const e2 = r.log.find(x => x.eng === 'Add anti-slip to main hatch');
const c0 = r.current[0].items[0];
let mix = batch([{ action: 'complete', row: c0.row, was: itemOf(c0), date: iso(today) },
  { action: 'logEdit', logRow: e2.row, was: logOf(e2), item: { ...logOf(e2), people: 'Reidel' } }]);
ok(mix.results.every(x => x.ok), 'complete + Log edit in one batch: ' + JSON.stringify(mix.results.map(x => x.code || 'ok')));
ok(L[e2.row][lc('Desc-ENG')] === 'Add anti-slip to main hatch' && L[e2.row][lc('People')] === 'Reidel', 'the Log edit landed on the moved entry');
// a Spanish-only Log entry (completed from Current) can be edited
r = get(dave);
const ideas = r.current.find(s => s.title === 'Ideas');
let a2 = batch([{ action: 'add', title: 'Ideas', titleRow: ideas.row, item: { spa: 'Solo español' } }]);
const sp2 = all(a2.current).find(x => x.spa === 'Solo español');
let c2 = batch([{ action: 'complete', row: sp2.row, was: itemOf(sp2), date: iso(today) }]);
const le2 = c2.log.find(x => x.spa === 'Solo español');
ok(le2 && !le2.eng, 'the Spanish-only entry is in the Log');
let e3 = batch([{ action: 'logEdit', logRow: le2.row, was: logOf(le2), item: { ...logOf(le2), eng: 'English only now', spa: 'Solo español' } }]);
ok(e3.results[0].ok && e3.log.some(x => x.eng === 'English only now' && x.spa === 'Solo español'), 'a Spanish-only Log entry can be edited (English added)');

console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
