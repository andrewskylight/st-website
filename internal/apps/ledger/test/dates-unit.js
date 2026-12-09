// The date format the Ledger shows (dates.js): node test/dates-unit.js
const assert = require('assert'), D = require('../dates');
let pass = 0; const ok = (name, fn) => { fn(); pass++; console.log('ok  ' + name); };

ok('dd-Mon-yy from yyyy-mm-dd', () => {
  assert.strictEqual(D.date('2026-12-09'), '09-Dec-26');
  assert.strictEqual(D.date('2026-01-31', 'en'), '31-Jan-26');
  assert.strictEqual(D.date('2030-05-01'), '01-May-30');
  assert.strictEqual(D.date('2009-08-05'), '05-Aug-09');   // two-digit year, zero-padded
});
ok('always the year, also this year', () => {
  const y = new Date().getFullYear(), ymd = y + '-03-04';
  assert.strictEqual(D.date(ymd), '04-Mar-' + String(y % 100).padStart(2, '0'));
});
ok('Spanish month abbreviations', () => {
  const es = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  es.forEach((m, i) => assert.strictEqual(D.date('2026-' + String(i + 1).padStart(2, '0') + '-15', 'es'), '15-' + m + '-26'));
  assert.strictEqual(D.date('2026-12-09', 'fr'), '09-Dec-26');   // anything else: English
});
ok('weekday for day headings', () => {
  assert.strictEqual(D.day('2026-12-09'), 'Wed 09-Dec-26');
  assert.strictEqual(D.day('2026-12-06'), 'Sun 06-Dec-26');
  assert.strictEqual(D.day('2026-12-09', 'es'), 'Mié 09-Dic-26');
  assert.strictEqual(D.day('2026-12-12', 'es'), 'Sáb 12-Dic-26');
});
ok('no time zone shift: the day is the day written', () => {
  for (let m = 1; m <= 12; m++) assert.strictEqual(D.date('2026-' + String(m).padStart(2, '0') + '-01').slice(0, 2), '01');
});
ok('timestamps keep the time', () => {
  const ts = new Date(2026, 11, 9, 15, 5).getTime();
  assert.strictEqual(D.time(ts), '09-Dec-26 3:05 PM');
  assert.strictEqual(D.time(ts, 'es'), '09-Dic-26 15:05');
  assert.strictEqual(D.time(new Date(2026, 0, 2, 0, 30).getTime()), '02-Jan-26 12:30 AM');
  assert.strictEqual(D.time(new Date(2026, 0, 2, 12, 0).getTime()), '02-Jan-26 12:00 PM');
});
ok('not a date: empty', () => {
  ['', null, undefined, 'soon', '2026-13-01', '2026-02-31', '09/12/2026'].forEach(x => assert.strictEqual(D.date(x), '', String(x)));
  assert.strictEqual(D.day(''), ''); assert.strictEqual(D.time(NaN), '');
});
console.log(pass + ' passed');
