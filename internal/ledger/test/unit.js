// Runs LedgerApp.gs against the fake sheet without a browser: node test/unit.js
const path = require('path'), assert = require('assert');
const { load } = require('./fakegas');
const root = path.join(__dirname, '..'), shared = path.join(root, '..', 'google-sheet');
const rows = require('./sheet.json').rows;
const files = [path.join(shared, 'SheetAccess.gs'), path.join(root, 'gas', 'LedgerApp.gs'),
  path.join(__dirname, 'sheet-script', 'Globals.gs'), path.join(__dirname, 'sheet-script', 'Shared.gs'), path.join(__dirname, 'sheet-script', 'OnEdit.gs')];
const share = { owner: 'andrew@sailtomorrow.com', editors: ['editor@example.com'], viewers: ['viewer@example.com'] };
const gas = load(rows, files, { clientId: 'test-client.apps.googleusercontent.com', share });
const A = gas.ctx;
const plain = x => JSON.parse(JSON.stringify(x));
const formulasOk = () => {   // every entry row's Balance is =if(Gr=TRUE,F(r+1)+Er-Dr,F(r+1))
  const g = gas.sheet.grid;
  for (let r = 3; r <= gas.sheet.getLastRow(); r++)
    assert.strictEqual(g[r - 1][5], `=if(G${r}=TRUE,F${r + 1}+E${r}-D${r},F${r + 1})`, 'formula row ' + r);
};
let pass = 0; const ok = (name, fn) => { fn(); pass++; console.log('ok  ' + name); };

ok('setup', () => { const p = A.lgSetup(); assert.ok(p.includes('viewer@example.com')); });
ok('read', () => {
  const es = A.lgRead_();
  assert.strictEqual(es.length, 10);
  assert.deepStrictEqual(plain(es[0]), { row: 3, date: '2026-12-06', account: 'Cash', notes: 'Canada', out: '', in: 145, balance: 3569, done: true });
  assert.strictEqual(es[1].done, false); assert.strictEqual(es[1].balance, 3424);   // not done: no change
  assert.strictEqual(es[2].notes, '300');
});
ok('add writes row 2 and moves it to row 3 like the sheet does', () => {
  const before = A.lgRead_()[0].balance;
  const r = A.SHEET_APP.actions.add({ entry: { date: '2026-12-07', account: 'Fuel', notes: 'Diesel', out: 75.5, done: true } });
  assert.strictEqual(r.row, 3);
  assert.deepStrictEqual(plain(r.entries[0]), { row: 3, date: '2026-12-07', account: 'Fuel', notes: 'Diesel', out: 75.5, in: '', balance: before - 75.5, done: true });
  assert.strictEqual(r.entries[1].row, 4);
  assert.strictEqual(gas.sheet.view()[1].slice(0, 5).join(''), '');   // row 2 blank again
  formulasOk();
});
ok('a pending (not done) entry leaves the balance alone', () => {
  const before = A.lgRead_()[0].balance;
  const r = A.SHEET_APP.actions.add({ entry: { date: '2026-12-07', account: 'PHX-Cash', in: 200 } });
  assert.strictEqual(r.entries[0].balance, before); assert.strictEqual(r.entries[0].done, false);
  formulasOk();
});
ok('edit: tick Done', () => {
  const e = A.lgRead_()[0], before = A.lgRead_()[1].balance;
  const r = A.SHEET_APP.actions.edit({ row: e.row, was: e, entry: Object.assign({}, e, { done: true }) });
  assert.strictEqual(r.entries[0].balance, before + 200);
});
ok('edit refused when the sheet changed meanwhile', () => {
  const e = A.lgRead_()[1];
  gas.sheet.getRange(e.row, 3).setValue('changed by hand');
  assert.throws(() => A.SHEET_APP.actions.edit({ row: e.row, was: e, entry: Object.assign({}, e, { notes: 'x' }) }), err => err.code === 'changed');
});
ok('edit finds the entry after rows moved', () => {
  const e = A.lgRead_()[4];
  gas.handEdit(2, 1, '2026-12-07'); gas.handEdit(3, 2, 'Typed in sheet'); gas.handEdit(3, 5, 10);   // someone adds a row by hand
  formulasOk();
  const r = A.SHEET_APP.actions.edit({ row: e.row, was: e, entry: Object.assign({}, e, { notes: 'moved' }) });
  assert.strictEqual(r.row, e.row + 1);
  assert.strictEqual(r.entries.find(x => x.row === e.row + 1).notes, 'moved');
});
ok('add refused while row 2 has an unfinished entry; delete clears it', () => {
  gas.sheet.getRange(2, 2).setValue('half typed');
  assert.throws(() => A.SHEET_APP.actions.add({ entry: { date: '2026-12-07', account: 'X', in: 1 } }), err => err.code === 'busy');
  const d = A.lgRead_()[0]; assert.strictEqual(d.row, 2); assert.strictEqual(d.draft, true);
  A.SHEET_APP.actions.delete({ row: 2, was: d });
  assert.strictEqual(A.lgRead_()[0].row, 3);
});
ok('delete mends the Balance formula above', () => {
  const es = A.lgRead_(), victim = es[3], above = es[2];
  const r = A.SHEET_APP.actions.delete({ row: victim.row, was: victim });
  formulasOk();
  assert.strictEqual(r.entries.length, es.length - 1);
  const expect = (es[4].balance) + (above.done ? Number(above.in || 0) - Number(above.out || 0) : 0);
  assert.strictEqual(r.entries[2].balance, expect);
  r.entries.forEach(e => assert.notStrictEqual(e.balance, '#REF!'));
});
ok('delete the bottom entry', () => {
  const es = A.lgRead_(), last = es[es.length - 1];
  const r = A.SHEET_APP.actions.delete({ row: last.row, was: last });
  formulasOk();
  r.entries.forEach(e => assert.strictEqual(typeof e.balance, 'number'));
});
ok('bad input refused', () => {
  const bad = x => assert.throws(() => A.SHEET_APP.actions.add({ entry: x }), err => err.code === 'bad_request');
  bad({ account: 'X', in: 1 }); bad({ date: '2026-12-07', in: 1 }); bad({ date: '2026-12-07', account: 'X', in: 1, out: 2 });
  bad({ date: '2026-12-07', account: 'X', in: -1 });
});
ok('viewer cannot write; stranger cannot read', () => {
  const tok = m => { const b = o => Buffer.from(JSON.stringify(o)).toString('base64url');
    return b({ alg: 'none' }) + '.' + b({ email: m, email_verified: true, aud: 'test-client.apps.googleusercontent.com', exp: Date.now() / 1000 + 600 }) + '.s'; };
  const w = JSON.parse(A.doPost({ postData: { contents: JSON.stringify({ action: 'add', idToken: tok('viewer@example.com'), entry: { date: '2026-12-07', account: 'X', in: 1 } }) } }).text);
  assert.strictEqual(w.code, 'not_editor');
  const r = JSON.parse(A.doGet({ parameter: { idToken: tok('viewer@example.com') } }).text);
  assert.ok(r.ok && !r.canEdit && r.entries.length > 0);
  const s = JSON.parse(A.doGet({ parameter: { idToken: tok('someone@example.com') } }).text);
  assert.strictEqual(s.code, 'not_shared');
});
ok('no Cash Calcs tab: no Cash count', () => {
  assert.strictEqual(A.SHEET_APP.read({}, {}).cash, undefined);
});
ok('Cash count on a sheet with a Cash Calcs tab: read, save (action and queued), bad counts refused', () => {
  const sh = require('./sheet.json');
  const g2 = load({ 'Andrew-Cash': sh.rows, 'Cash Calcs': sh.cashCalcs }, files, { clientId: 'test-client.apps.googleusercontent.com', share });
  const B = g2.ctx;
  let c = plain(B.SHEET_APP.read({}, {}).cash);
  assert.deepStrictEqual(c.denoms, [1, 5, 10, 20, 50, 100]); assert.strictEqual(c.rows.length, 3);
  assert.deepStrictEqual(c.totals, [113, 0, 0]); assert.strictEqual(c.total, 113);
  c = plain(B.SHEET_APP.actions.cashSave({ counts: [[1], [0, 0, 0, 2]] }).cash);
  assert.deepStrictEqual(c.rows[0], [1, '', '', '', '', '']); assert.deepStrictEqual(c.totals, [1, 40, 0]); assert.strictEqual(c.total, 41);
  B.SHEET_APP.ops.cashSave({ counts: [[], [], [0, 0, 0, 0, 0, 3]] });
  assert.strictEqual(plain(B.SHEET_APP.read({}, {}).cash).total, 300);
  assert.throws(() => B.SHEET_APP.actions.cashSave({ counts: [[-1]] }), e => e.code === 'bad_request');
  assert.throws(() => B.SHEET_APP.actions.cashSave({ counts: [[], [], [], []] }), e => e.code === 'bad_request');
  assert.ok(B.lgSetup());
});
console.log(pass + ' passed');
