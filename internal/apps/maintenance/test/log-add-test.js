// Checks the 'logAdd' op of MaintenanceApp.gs (work done that was never a Current item: a Log entry only), sent in
// a batch as the app sends it, against the fake sheet (no browser needed). Run: node test/log-add-test.js
const path = require('path');
const root = path.join(__dirname, '..');
const { load, makeToken } = require('./fakegas');
const gas = load(path.join(root, 'test/sheet.json'), [path.join(root, '../google-sheet/SheetAccess.gs'), path.join(root, 'gas/MaintenanceApp.gs')]);
const post = b => JSON.parse(gas.ctx.doPost({ parameter: {}, postData: { contents: JSON.stringify(b) } }).text);
const get = tok => JSON.parse(gas.ctx.doGet({ parameter: { idToken: tok } }).text);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const dave = makeToken('dave@example.com'), hector = makeToken('hector.crew@gmail.com');
let n = 0; const id = () => 'la' + (++n);
const batch = (ops, tok = dave) => post({ idToken: tok, action: 'batch', ops: ops.map(o => ({ id: id(), ...o })) });
const L = () => gas.sheets.Log.grid, LH = gas.sheets.Log.grid[0];
const lc = name => LH.indexOf(name);
const all = cur => cur.reduce((a, s) => a.concat(s.items), []);
const logOf = it => ({ eng: it.eng || '', spa: it.spa || '', system: it.system || '', component: it.component || '', loc: it.loc || '', people: it.people || '', done: it.done || '' });
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const today = iso(new Date());

let r = get(dave); ok(r.ok, 'editor reads');
const curBefore = JSON.stringify(r.current), nLog = r.log.length;
const item = { eng: 'Replaced cabin fan', spa: '', system: 'Electrical', component: 'Fan', loc: 'Cabin', people: 'Juan', parts: true };

let v = batch([{ action: 'logAdd', item, date: today }], hector);
ok(!v.ok && v.code === 'not_editor', 'a viewer cannot add to the Log: ' + v.code);
let f = batch([{ action: 'logAdd', item, date: '2099-01-01' }]);
ok(f.ok && f.results[0].code === 'bad_request', 'a future day is refused');
let e = batch([{ action: 'logAdd', item: { ...item, eng: '', spa: '' }, date: today }]);
ok(e.ok && e.results[0].code === 'bad_request', 'an entry with no description is refused');
ok(L().length - 1 >= nLog && get(dave).log.length === nLog, 'nothing added by the refused ones');

const opId = id();
let a = post({ idToken: dave, action: 'batch', ops: [{ id: opId, action: 'logAdd', item, date: '2026-12-01' }] });
ok(a.ok && a.results[0].ok, 'logAdd made: ' + JSON.stringify(a.results));
const row = L()[1];
ok(row[lc('Desc-ENG')] === 'Replaced cabin fan' && row[lc('Date-Comp')] === '12/01/26', 'new entry at the top of Log with that Date-Comp');
ok(row[lc('People')] === 'Juan' && row[lc('Loc')] === 'Cabin' && row[lc('System')] === 'Electrical', 'details and People (who did it) written');
ok(a.log.length === nLog + 1 && a.log[0].eng === 'Replaced cabin fan', 'the answer has the new Log');
ok(JSON.stringify(a.current) === curBefore, 'Current is not touched');

// the same batch sent again (the answer got lost): made once
let again = post({ idToken: dave, action: 'batch', ops: [{ id: opId, action: 'logAdd', item, date: '2026-12-01' }] });
ok(again.ok && again.log.length === nLog + 1, 'sent twice, added once');

// Spanish-only entry
let s = batch([{ action: 'logAdd', item: { spa: 'Cambié la bomba' }, date: today }]);
ok(s.results[0].ok && L()[1][lc('Desc-SPA')] === 'Cambié la bomba' && !L()[1][lc('Desc-ENG')], 'a Spanish-only entry is added');

// a logAdd before a Log edit in the same batch: the edit still finds its entry (rows shift by one)
r = get(dave);
const e1 = r.log[3];
let mix = batch([{ action: 'logAdd', item: { eng: 'Mixed batch' }, date: today },
  { action: 'logEdit', logRow: e1.row, was: logOf(e1), item: { ...logOf(e1), people: 'After logAdd' } }]);
ok(mix.results.every(x => x.ok), 'logAdd + Log edit in one batch: ' + JSON.stringify(mix.results.map(x => x.code || 'ok')));
ok(L()[e1.row][lc('People')] === 'After logAdd' && L()[e1.row][lc('Desc-ENG')] === e1.eng, 'the Log edit landed on the moved entry');

console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
