// Checks the "complete" action of MaintenanceApp.gs against the fake sheet (no browser needed). Run: node test/complete-test.js
const path = require('path');
const root = path.join(__dirname, '..');
const { load, makeToken } = require('./fakegas');
const gas = load(path.join(root, 'test/sheet.json'), [path.join(root, '../google-sheet/SheetAccess.gs'), path.join(root, 'gas/MaintenanceApp.gs')]);
const post = (b) => JSON.parse(gas.ctx.doPost({ parameter: {}, postData: { contents: JSON.stringify(b) } }).text);
const get = (tok) => JSON.parse(gas.ctx.doGet({ parameter: { idToken: tok } }).text);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const dave = makeToken('dave@example.com'), hector = makeToken('hector.crew@gmail.com');
let r = get(dave); ok(r.ok && r.canEdit, 'editor reads');
const nCur = r.current.reduce((a, s) => a + s.items.length, 0), nLog = r.log.length;
const it = r.current[1].items[1];
const tabRows = gas.sheets.Current.grid.length;
// viewer refused
let v = post({ idToken: hector, action: 'complete', row: it.row, was: it, date: '2026-12-05' });
ok(!v.ok && v.code === 'not_editor', 'viewer refused: ' + v.code);
// bad dates
for (const d of ['2026-13-01', '12/05/26', '2099-01-01', '']) {
  const b = post({ idToken: dave, action: 'complete', row: it.row, was: it, date: d });
  ok(!b.ok && b.code === 'bad_request', 'bad date refused: ' + JSON.stringify(d));
}
ok(gas.sheets.Current.grid.length === tabRows, 'nothing changed after refusals');
// changed meanwhile
const cols = gas.sheets.Current.grid[0]; const locC = cols.indexOf('Loc');
const was = { ...it, loc: 'somewhere else' };
let c = post({ idToken: dave, action: 'complete', row: it.row, was, date: '2026-12-05' });
ok(!c.ok && c.code === 'changed', 'stale item refused: ' + c.code);
// ok
const srcRow = gas.sheets.Current.grid[it.row - 1].slice();
let res = post({ idToken: dave, action: 'complete', row: it.row, was: it, date: '2026-12-05' });
ok(res.ok, 'complete ok ' + (res.error || ''));
ok(res.current.reduce((a, s) => a + s.items.length, 0) === nCur - 1, 'one fewer Current item');
ok(!res.current.some(s => s.items.some(x => x.eng === it.eng)), 'item gone from Current');
ok(res.log.length === nLog + 1, 'one more Log item');
const L = gas.sheets.Log.grid, H = L[0];
console.log('Log headers', H.join('|')); console.log('Log row 2  ', L[1].join('|')); console.log('was Current', srcRow.join('|'));
ok(L[1][H.indexOf('Desc-ENG')] === it.eng, 'top Log row is the item');
ok(L[1][H.indexOf('Date-Comp')] === '12/05/26', 'Date-Comp is the chosen day');
ok((L[1][H.indexOf('People')] || '') === (it.people || ''), 'Ppl copied to People');
ok((L[1][H.indexOf('Date-Add')] || '') === (it.added || ''), 'Date-Add kept');
ok(L[2][H.indexOf('Desc-ENG')] === 'Replace motherboard', 'previous newest entry now row 3');
// completing again (gone)
let g = post({ idToken: dave, action: 'complete', row: it.row, was: it, date: '2026-12-05' });
ok(!g.ok && g.code === 'changed' && g.gone, 'completing a gone item: changed/gone');
// today
const t = new Date(); const iso = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
const it2 = res.current[0].items[0];
let r2 = post({ idToken: dave, action: 'complete', row: it2.row, was: it2, date: iso });
ok(r2.ok && gas.sheets.Log.grid[1][H.indexOf('Date-Comp')] === iso.slice(5, 7) + '/' + iso.slice(8) + '/' + iso.slice(2, 4), 'today works: ' + gas.sheets.Log.grid[1][H.indexOf('Date-Comp')]);
// progress: the item stays in Current, an entry goes to the top of Log
const before = get(dave), allIt = before.current.flatMap(s => s.items), pIt = allIt.find(x => x.spa) || allIt[0], nCur2 = before.current.reduce((a, s) => a + s.items.length, 0);
let pv = post({ idToken: hector, action: 'progress', row: pIt.row, was: pIt, date: '2026-12-06', note: 'x' });
ok(!pv.ok && pv.code === 'not_editor', 'viewer refused progress: ' + pv.code);
let pb = post({ idToken: dave, action: 'progress', row: pIt.row, was: pIt, date: '2099-01-01' });
ok(!pb.ok && pb.code === 'bad_request', 'progress future date refused');
let ps = post({ idToken: dave, action: 'progress', row: pIt.row, was: { ...pIt, loc: 'elsewhere' }, date: '2026-12-06' });
ok(!ps.ok && ps.code === 'changed', 'progress on stale item refused');
const nLog2 = before.log.length;
let p1 = post({ idToken: dave, action: 'progress', row: pIt.row, was: pIt, date: '2026-12-06', note: '  new seal\n fitted ' });
ok(p1.ok, 'progress ok ' + (p1.error || ''));
ok(p1.current.reduce((a, s) => a + s.items.length, 0) === nCur2, 'Current count unchanged');
ok(p1.current.some(s => s.items.some(x => x.eng === pIt.eng && x.row === pIt.row)), 'item still in Current, same row');
ok(p1.log.length === nLog2 + 1, 'one more Log item');
const L2 = gas.sheets.Log.grid;
console.log('progress row', L2[1].join('|'));
ok(L2[1][H.indexOf('Desc-ENG')] === pIt.eng + ' (progress: new seal fitted)', 'Log Desc-ENG says progress + note');
ok(L2[1][H.indexOf('Date-Comp')] === '12/06/26', 'progress Date-Comp is the chosen day');
ok(!pIt.spa || L2[1][H.indexOf('Desc-SPA')] === pIt.spa + ' (avance: new seal fitted)', 'Log Desc-SPA says avance');
let p2 = post({ idToken: dave, action: 'progress', row: pIt.row, was: pIt, date: '2026-12-07' });
ok(p2.ok && gas.sheets.Log.grid[1][H.indexOf('Desc-ENG')] === pIt.eng + ' (progress)', 'progress with no note');
// then completing it still works (progress did not change the item)
let p3 = post({ idToken: dave, action: 'complete', row: pIt.row, was: pIt, date: '2026-12-07' });
ok(p3.ok && !p3.current.some(s => s.items.some(x => x.eng === pIt.eng)), 'complete after progress');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
