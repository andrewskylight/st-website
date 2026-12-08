// Runs the PHX book's script (LedgerApp.gs + gas/phx/PhxApp.gs with the sheet's own files) against the fake
// PHX-Cash sheet and a fake Stripe, without a browser: node test/phx-unit.js
const path = require('path'), assert = require('assert');
const { load } = require('./fakegas');
const root = path.join(__dirname, '..'), shared = path.join(root, '..', 'google-sheet');
const own = ['Globals', 'Shared', 'OnEdit', 'Cash', 'PigLovers', 'CrewTips', 'Stripe'].map(f => path.join(__dirname, 'phx-sheet-script', f + '.gs'));
const files = [path.join(shared, 'SheetAccess.gs'), path.join(root, 'gas', 'LedgerApp.gs'), path.join(root, 'gas', 'phx', 'PhxApp.gs')].concat(own);
const share = { owner: 'andrew@sailtomorrow.com', editors: ['crew@example.com'], viewers: [] };
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const day = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return ymd(d); };
const stripe = {
  '2026-11-20': [{ name: 'Ann Lee', product: 'Pig Beach Extra-30', quantity: 2, amount: 63 },
                 { name: 'Bo Diaz', product: 'Pig Beach Extra-30', quantity: 1, amount: 31.5 },
                 { name: 'Tipper', product: 'Crew Tips-20', quantity: 1, amount: 21.15 }],
  [day(0)]: [{ name: 'T1', product: 'Crew Tips-20', quantity: 2, amount: 42.3 }],
  [day(1)]: [{ name: 'T2', product: 'Crew Tips-20', quantity: 1, amount: 21.15 }]
};
const gas = load(require('./phx-sheet.json').tabs, files, { clientId: 'test-client.apps.googleusercontent.com', share, stripe });
const A = gas.ctx, act = A.SHEET_APP.actions;
const plain = x => JSON.parse(JSON.stringify(x));
const T = n => gas.tabs[n];
let pass = 0; const ok = (name, fn) => { fn(); pass++; console.log('ok  ' + name); };

ok('setup needs the Stripe key, finds the tabs', () => {
  gas.props.STRIPE_SECRET_KEY = 'sk_test_x';
  assert.ok(A.phxSetup().includes('crew@example.com'));
});
ok('reads the PHX-Cash ledger and the PHX tabs', () => {
  const r = plain(A.SHEET_APP.read({}, {}));
  assert.strictEqual(r.tab, 'PHX-Cash'); assert.strictEqual(r.book, 'phx');
  assert.strictEqual(r.entries.length, 7); assert.strictEqual(r.entries[0].balance, 219);
  assert.deepStrictEqual([r.pig.date, r.pig.ppl, r.pig.cardGross, r.pig.totalSales, r.pig.toPhx, r.pig.opening, r.pig.closing], ['2026-12-06', 15, 252, 450, 60, 159, 219]);
  assert.strictEqual(r.pig.breakdown.length, 3); assert.deepStrictEqual(r.pig.breakdown[0], { amount: 60, pers: 2, customer: 'Chiara Padovani' });
  assert.strictEqual(r.pig.posted, true); assert.strictEqual(r.pig.logged, false);
  assert.deepStrictEqual(r.cash.denoms, [1, 5, 10, 20, 50, 100]);
  assert.strictEqual(r.cash.rows.length, 5); assert.deepStrictEqual(r.cash.totals.slice(0, 3), [207, 1450, 5]); assert.strictEqual(r.cash.total, 1662);
});
ok('a new date starts a new day like Reset, on PigL-Calcs only', () => {
  const r = plain(act.pigSave({ date: '2026-11-20', ppl: 4, cardGross: '' }));
  assert.strictEqual(r.pig.date, '2026-11-20'); assert.strictEqual(r.pig.ppl, 4); assert.strictEqual(r.pig.cardGross, '');
  assert.strictEqual(r.pig.opening, 219, 'opening = PHX-Cash balance on top');
  assert.strictEqual(r.pig.breakdown.length, 0); assert.deepStrictEqual(r.pig.messages, ['', '']);
  assert.strictEqual(T('PHX-Cash').view()[2][1], 'Andrew-Cash', 'PHX-Cash untouched');
});
ok('the same date keeps the day (only the inputs change)', () => {
  T('PigL-Calcs').getRange('H2').setValue('kept');
  const r = plain(act.pigSave({ date: '2026-11-20', ppl: 5, cardGross: 10 }));
  assert.strictEqual(r.pig.ppl, 5); assert.strictEqual(T('PigL-Calcs').getRange('H2').getValue(), 'kept');
  T('PigL-Calcs').getRange('H2').setValue('');
});
ok('bad input is refused', () => {
  assert.throws(() => act.pigSave({ date: 'x', ppl: 1 }), e => e.code === 'bad_request');
  assert.throws(() => act.pigSave({ date: '2026-11-20', ppl: -1 }), e => e.code === 'bad_request');
});
ok('Stripe: card payments of the day and the list of payments', () => {
  const r = plain(act.pigStripe({}));
  assert.strictEqual(r.stripeCount, 2); assert.strictEqual(r.pig.cardGross, 94.5);
  assert.deepStrictEqual(r.pig.breakdown, [{ amount: 60, pers: 2, customer: 'Ann Lee' }, { amount: 30, pers: 1, customer: 'Bo Diaz' }]);
});
ok('Log It: PigL-Log row, WhatsApp messages, Pig Lovers entry at the top of PHX-Cash', () => {
  const r = plain(act.pigLog({}));
  const log = T('PigL-Log').view();
  assert.strictEqual(log.length, 3); assert.strictEqual(log[2][0], '2026-11-20'); assert.strictEqual(log[2][1], 5);
  assert.match(r.pig.messages[0], /Date: 11\/20\/26/); assert.match(r.pig.messages[0], /No of Ppl: 5/);
  assert.strictEqual(r.pig.messages[1], '#guests; 11/20/26; 5');
  assert.deepStrictEqual(plain(r.entries[0]).account, 'Pig Lovers'); assert.strictEqual(r.entries[0]['in'], 20); assert.strictEqual(r.entries[0].done, false);
  assert.strictEqual(r.pig.logged, true); assert.strictEqual(r.pig.posted, true);
  assert.strictEqual(T('PHX-Cash').grid[2][5], '=if(G3=TRUE,F4+E3-D3,F4)');
});
ok('Log It again updates the same rows', () => {
  act.pigSave({ date: '2026-11-20', ppl: 6, cardGross: 94.5 });
  const r = plain(act.pigLog({}));
  assert.strictEqual(T('PigL-Log').view().length, 3);
  assert.strictEqual(r.entries.filter(e => e.account === 'Pig Lovers' && e.date === '2026-11-20').length, 1);
  assert.strictEqual(r.entries[0]['in'], 24);
});
ok('Log It is refused while row 2 of PHX-Cash has an unfinished entry (new day)', () => {
  act.pigSave({ date: '2026-11-21', ppl: 3, cardGross: '' });
  T('PHX-Cash').getRange(2, 2).setValue('half typed');
  assert.throws(() => act.pigLog({}), e => e.code === 'busy');
  T('PHX-Cash').getRange(2, 2).setValue('');
});
ok('cash count: saves the counts, totals come from the sheet', () => {
  const r = plain(act.cashSave({ counts: [[1, 0, '', '', '', 1], [], [0, 0, 0, 0, 0, 2]] }));
  assert.deepStrictEqual(r.cash.rows[0], [1, '', '', '', '', 1]); assert.deepStrictEqual(r.cash.rows[1], ['', '', '', '', '', '']);
  assert.deepStrictEqual(r.cash.totals.slice(0, 3), [101, 0, 200]); assert.strictEqual(r.cash.total, 301);
  assert.throws(() => act.cashSave({ counts: [[-1]] }), e => e.code === 'bad_request');
  assert.throws(() => act.cashSave({ counts: new Array(9).fill([]) }), e => e.code === 'bad_request');
});
ok('crew tips: one pending entry per day that differs from Stripe', () => {
  const r = plain(act.crewTips({}));
  assert.deepStrictEqual(r.tips.map(t => [t.date, t.stripe, t.sheet, t.diff]), [[day(0), 40, 0, 40], [day(1), 20, 0, 20], [day(2), 0, 0, 0]]);
  const tips = r.entries.filter(e => e.account === 'Crew Tips' && e.date >= day(1));
  assert.deepStrictEqual(tips.map(e => [e.date, e.out, e.done]), [[day(0), 40, false], [day(1), 20, false]]);
  const again = plain(act.crewTips({}));
  assert.deepStrictEqual(again.tips.map(t => t.diff), [0, 0, 0]);
  assert.strictEqual(again.entries.length, r.entries.length, 'nothing added the second time');
});
ok('without the Stripe key the Stripe actions say so', () => {
  delete gas.props.STRIPE_SECRET_KEY;
  assert.throws(() => act.pigStripe({}), e => e.code === 'setup');
  assert.throws(() => act.crewTips({}), e => e.code === 'setup');
  gas.props.STRIPE_SECRET_KEY = 'sk_test_x';
});
ok('the ledger actions work on PHX-Cash', () => {
  const r = act.add({ entry: { date: '2026-11-21', account: 'Fuel', out: 30, done: true } });
  assert.strictEqual(r.entries[0].account, 'Fuel'); assert.strictEqual(T('PHX-Cash').view()[2][1], 'Fuel');
});
const batch = (ops, email) => plain(A.saBatch_({ ops: ops.map((o, i) => Object.assign({ id: 'op' + (++batch.n) }, o)) }, { email: email || 'crew@example.com' }, A.SHEET_APP));
batch.n = 0;
const was = e => ({ date: e.date, account: e.account, notes: e.notes, out: e.out, in: e['in'], done: e.done });
ok('queued from the phone: save, Stripe, Log it, count and crew tips in one batch, in order', () => {
  const before = plain(A.SHEET_APP.read({}, {}));
  const fuel = before.entries.find(e => e.account === 'Fuel');
  const rows = before.entries.length;
  const r = batch([
    { action: 'pigSave', date: '2026-11-23', ppl: 7, cardGross: '', from: before.pig.date },
    { action: 'pigStripe', date: '2026-11-23' },
    { action: 'pigLog', date: '2026-11-23' },
    { action: 'edit', row: fuel.row, was: was(fuel), entry: Object.assign(was(fuel), { notes: 'diesel' }) },   // its row moves down
    { action: 'cashSave', counts: [[2]] },
    { action: 'crewTips' }
  ]);
  assert.deepStrictEqual(r.results.map(x => x.ok), [true, true, true, true, true, true], JSON.stringify(r.results));
  assert.strictEqual(r.pig.date, '2026-11-23'); assert.strictEqual(r.pig.ppl, 7); assert.strictEqual(r.pig.cardGross, 0); assert.strictEqual(r.pig.logged, true);
  assert.strictEqual(r.entries.length, rows + 1, 'Log it added the Pig Lovers entry'); assert.strictEqual(r.entries[0].account, 'Pig Lovers');
  assert.strictEqual(r.entries.find(e => e.account === 'Fuel').notes, 'diesel');
  assert.strictEqual(r.cash.rows[0][0], 2);
  assert.strictEqual(r.tipsLast.by, 'crew@example.com'); assert.strictEqual(r.tipsLast.tips.length, 3);
  assert.deepStrictEqual(batch([{ action: 'crewTips' }]).results.map(x => x.ok), [true], 'tips already in: nothing to add');
});
ok('queued changes made for another day are refused, the rest of the batch goes on', () => {
  const r = batch([{ action: 'pigLog', date: '2026-11-19' }, { action: 'pigSave', date: '2026-11-22', ppl: 1, cardGross: '', from: '2026-11-19' },
    { action: 'cashSave', counts: [[3]] }]);
  assert.deepStrictEqual(r.results.map(x => x.code || 'ok'), ['changed', 'changed', 'ok']);
  assert.strictEqual(r.pig.date, '2026-11-23'); assert.strictEqual(r.cash.rows[0][0], 3);
});
ok('a queued Stripe change without the key goes to review, it does not hold up the batch', () => {
  delete gas.props.STRIPE_SECRET_KEY;
  const r = batch([{ action: 'pigStripe', date: '2026-11-23' }, { action: 'crewTips' }, { action: 'cashSave', counts: [[4]] }]);
  assert.deepStrictEqual(r.results.map(x => x.code || 'ok'), ['stripe', 'stripe', 'ok']);
  gas.props.STRIPE_SECRET_KEY = 'sk_test_x';
});
console.log(pass + ' passed');
