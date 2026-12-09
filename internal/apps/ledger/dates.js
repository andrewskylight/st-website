/* How the Ledger shows dates: dd-Mon-yy, like the sheet's custom format dd-mmm-yy (09-Dec-26), with a short
 * weekday for day headings (Tue 09-Dec-26) and the time for "Updated" stamps (09-Dec-26 3:45 PM).
 * Only for showing: dates stay yyyy-mm-dd in the app, the API and the queue, and Date values in the sheet.
 * Loaded by index.html before app.js (window.LedgerDates); test/dates-unit.js requires it in node. */
(function (root) {
  var MONTHS = {
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    es: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
  };
  var DAYS = {
    en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    es: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
  };
  function L(lang) { return lang === 'es' ? 'es' : 'en'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /** A local Date from 'yyyy-mm-dd' (no time zone shift), else null. */
  function parseYmd(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    var d = new Date(+m[1], m[2] - 1, +m[3]);
    return d.getMonth() === m[2] - 1 ? d : null;   // no 31-Feb
  }
  function toDate(x) { return x instanceof Date ? x : typeof x === 'number' ? new Date(x) : parseYmd(x); }
  /** 09-Dec-26 (Spanish months with lang 'es'); '' when x is not a date. */
  function date(x, lang) {
    var d = toDate(x);
    if (!d || isNaN(d)) return '';
    return pad(d.getDate()) + '-' + MONTHS[L(lang)][d.getMonth()] + '-' + pad(d.getFullYear() % 100);
  }
  /** Tue 09-Dec-26 */
  function day(x, lang) {
    var d = toDate(x);
    if (!d || isNaN(d)) return '';
    return DAYS[L(lang)][d.getDay()] + ' ' + date(d, lang);
  }
  /** 09-Dec-26 3:45 PM (es: 09-Dic-26 15:45) from a timestamp. */
  function time(ts, lang) {
    var d = toDate(ts);
    if (!d || isNaN(d)) return '';
    var tm = L(lang) === 'es' ? d.getHours() + ':' + pad(d.getMinutes())
      : ((d.getHours() + 11) % 12 + 1) + ':' + pad(d.getMinutes()) + ' ' + (d.getHours() < 12 ? 'AM' : 'PM');
    return date(d, lang) + ' ' + tm;
  }
  var api = { parseYmd: parseYmd, date: date, day: day, time: time };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LedgerDates = api;
})(this);
