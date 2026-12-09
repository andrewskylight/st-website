// Checks that a batch sent again while the first copy is still running (the phone timed out and retried, on a weak
// signal) makes each op only once, against the fake sheet (no browser needed). Run: node test/retry-test.js
const path = require('path');
const root = path.join(__dirname, '..');
const { load, makeToken } = require('./fakegas');
const gas = load(path.join(root, 'test/sheet.json'), [path.join(root, '../google-sheet/SheetAccess.gs'), path.join(root, 'gas/MaintenanceApp.gs')]);
const post = b => JSON.parse(gas.ctx.doPost({ parameter: {}, postData: { contents: JSON.stringify(b) } }).text);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const dave = makeToken('dave@example.com');
const all = cur => cur.reduce((a, s) => a.concat(s.items), []);
const count = (cur, eng) => all(cur).filter(x => x.eng === eng).length;
const read = () => JSON.parse(gas.ctx.doGet({ parameter: { idToken: dave } }).text);

const sec = read().current[1];
const addOp = (id, eng) => ({ id, action: 'add', title: sec.title, titleRow: sec.row, item: { eng, spa: '', system: 'Steering', component: 'Autopilot', loc: '', people: '', parts: true } });

// 1. The same batch arrives again while the first copy is still adding the row (up to 3 retries, like the phone).
const realAdd = gas.ctx.maAdd_;
let inside = [], depth = 0;
gas.ctx.maAdd_ = function (req) {
  if (depth < 3) { depth++; inside.push(post({ idToken: dave, action: 'batch', ops: [addOp('dup1', 'Change autopilot oil')] })); }
  return realAdd(req);
};
let first = post({ idToken: dave, action: 'batch', ops: [addOp('dup1', 'Change autopilot oil')] });
gas.ctx.maAdd_ = realAdd;
ok(first.ok && first.results[0].ok, 'the first copy adds the item');
ok(inside.every(r => r.ok && !r.results.some(x => x.id === 'dup1')), 'copies sent meanwhile leave it unanswered (the phone keeps it and sends it later)');
ok(count(read().current, 'Change autopilot oil') === 1, 'one row in the sheet (found ' + count(read().current, 'Change autopilot oil') + ')');

// 2. Sent again after it was made (the answer was lost): answered ok, not added again.
let later = post({ idToken: dave, action: 'batch', ops: [addOp('dup1', 'Change autopilot oil')] });
ok(later.results[0].ok && later.results[0].again, 'sent again later: ok, already made');
ok(count(later.current, 'Change autopilot oil') === 1, 'still one row');

// 3. A run that died after claiming an op but before making it: the op is made once its claim runs out.
gas.ctx.maAdd_ = function () { throw new Error('Exceeded maximum execution time'); };
let died = post({ idToken: dave, action: 'batch', ops: [addOp('dup2', 'Grease rudder')] });
gas.ctx.maAdd_ = realAdd;
ok(died.ok && !died.results.some(x => x.id === 'dup2'), 'a sudden failure leaves the op unanswered');
let retry = post({ idToken: dave, action: 'batch', ops: [addOp('dup2', 'Grease rudder')] });
ok(retry.results[0].ok && count(retry.current, 'Grease rudder') === 1, 'and the next send makes it, once');

// 4. Remembering the op fails after the row was added (the lock was busy): still answered ok, and not made again.
const realRemember = gas.ctx.saRememberOp_;
gas.ctx.saRememberOp_ = function () { throw new Error('Lock timeout'); };
let lost = post({ idToken: dave, action: 'batch', ops: [addOp('dup3', 'Check hydraulic hoses')] });
gas.ctx.saRememberOp_ = realRemember;
ok(lost.results[0] && lost.results[0].ok, 'made, answered ok though remembering it failed');
let resend = post({ idToken: dave, action: 'batch', ops: [addOp('dup3', 'Check hydraulic hoses')] });
ok(count(resend.current, 'Check hydraulic hoses') === 1, 'sent again soon after: not added a second time');

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
