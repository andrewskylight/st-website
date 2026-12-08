/**
 * PHX book of the Ledger app: the PHX-Cash sheet's own additions, next to SheetAccess.gs and LedgerApp.gs.
 *
 * The PHX-Cash sheet's script project ("Pig_Calcs") also holds the sheet's own files: Cash (AddUpdateCashEntry,
 * getCashRow), PigLovers (the PigL-Calcs cells, Log It, Stripe button), CrewTips (Stripe crew tips check), OnEdit
 * (handleEdit), Globals (tab names, colJournal), Stripe (getStripeDataForDate), Shared (journalSheet_AddRowTop).
 * They and the handleEdit trigger are left as they are. This file calls their functions and uses their cell names,
 * so the app and the sheet's own check boxes always do the same thing. The Stripe key stays in Script Properties.
 *
 * LedgerApp.gs does the PHX-Cash ledger (its tab is named in lgTabHere_ below). Every read also carries:
 *   pig:  the PigL-Calcs day { date, ppl, cardGross, totalSales, cardActual, pplByCard, cash, crewTips, toPhx,
 *         opening, closing, breakdown: [{ amount, pers, customer }], messages: [phx, guests], logged, posted }
 *   cash: the Cash Calcs count { denoms: [1, 5, ...], rows: [[count per denomination], ...], totals: [...], total }
 *
 * Actions (owner and editors; they need signal, so the app sends them straight away, not through the outbox):
 *   { action: 'pigSave', date: 'yyyy-mm-dd', ppl, cardGross }  writes the day's inputs. A new date starts a new day
 *                       the way the sheet's Reset does (opening balance from PHX-Cash, inputs and Stripe list cleared)
 *   { action: 'pigStripe' }   card payments of that day from Stripe into C3, and the list of payments (F:H)
 *   { action: 'pigLog' }      Log It: PigL-Log row, WhatsApp messages, and the "Pig Lovers" entry in PHX-Cash
 *   { action: 'cashSave', counts: [[...], ...] }   the Cash Calcs counts (rows from 2, columns B:G)
 *   { action: 'crewTips' }    the sheet's crew tips check: Stripe tips of the last 3 days against the "Crew Tips"
 *                             entries in PHX-Cash; adds one pending entry per day that differs
 * The sheet's Reset (resetSpreadSheetValues) is never called: it works on whichever tab is open.
 */

/** The ledger tab of this sheet (LedgerApp.gs asks for it). */
function lgTabHere_() { return 'PHX-Cash'; }

var PHX_PIG_TAB = 'PigL-Calcs';
var PHX_CASH_TAB = 'Cash Calcs';
var PHX_CASH_MAX_ROWS = 40;

/** Run once from the editor (pick phxSetup, then Run): asks for every permission and checks the tabs. */
function phxSetup() {
  var people = saSetup_();
  lgCols_();
  [PHX_PIG_TAB, 'PigL-Log', PHX_CASH_TAB].forEach(function (t) { saTab_(t); });
  var stripe = !!PropertiesService.getScriptProperties().getProperty('STRIPE_SECRET_KEY');
  Logger.log('Setup OK. Stripe key ' + (stripe ? 'found' : 'MISSING (run setStripeApiKey)') +
             '. People who can use the app (from the Share list): ' + people.join(', '));
  return people;
}

/** Run from the editor to sign out every phone (each one then needs Google sign-in again). */
function phxSignOutEveryone() { saSignOutEveryone(); }

// ---------- what every read adds ----------

function lgMoreRead_() { return { book: 'phx', pig: phxPig_(), cash: phxCash_() }; }

function lgMoreActions_() {
  return {
    pigSave:   function (body) { return saWithLock_(function () { phxPigSave_(body); return { pig: phxPig_() }; }); },
    pigStripe: function () { return saWithLock_(function () { var n = phxPigStripe_(); return { pig: phxPig_(), stripeCount: n }; }); },
    pigLog:    function () { return saWithLock_(function () { phxPigLog_(); return lgAnswer_({ pig: phxPig_() }); }); },
    cashSave:  function (body) { return saWithLock_(function () { phxCashSave_(body); return { cash: phxCash_() }; }); },
    crewTips:  function () { return saWithLock_(function () { var t = phxCrewTips_(); return lgAnswer_({ tips: t }); }); }
  };
}

function phxYmd_(d) { return d instanceof Date ? Utilities.formatDate(d, lgTz_(), 'yyyy-MM-dd') : saClean_(d); }

// ---------- Pig Lovers (PigL-Calcs) ----------

function phxPig_() {
  var sh = saTab_(PHX_PIG_TAB);
  var v = function (a1) { return sh.getRange(a1).getValue(); };
  var date = v(PigL_Date);
  var breakdown = [], last = sh.getLastRow();
  if (last >= PigL_Breakdown_FirstRow) {
    sh.getRange(PigL_Breakdown_FirstRow, colBreakdown.AMOUNT, last - PigL_Breakdown_FirstRow + 1, 3).getValues().forEach(function (r) {
      if (r[0] === '' && r[2] === '') return;
      breakdown.push({ amount: lgNum_(r[0]), pers: lgNum_(r[1]), customer: saClean_(r[2]) });
    });
  }
  var logRow = 0, posted = false;
  if (date instanceof Date) {
    var log = saTab_(PigL_LogSheetName);
    var r = getRow_Log_Pig_Lovers();
    logRow = r <= log.getLastRow() ? r : 0;
    posted = getCashRow('Pig Lovers', '', date, 0) > 0;
  }
  return {
    date: phxYmd_(date), ppl: lgNum_(v(PigL_NoOfPpl)), cardGross: lgNum_(v(PigL_CardPmtsGross)),
    totalSales: lgNum_(v(PigL_TotalSales)), cardActual: lgNum_(v(PigL_CardPmtsActual)), pplByCard: lgNum_(v(PigL_PplByCard)),
    cash: lgNum_(v(PigL_CashPmts)), crewTips: lgNum_(v(PigL_CrewTips)), toPhx: lgNum_(v(PigL_ToPhxCash)),
    opening: lgNum_(v(PigL_OpeningBalance)), closing: lgNum_(v(PigL_ClosingBalance)),
    breakdown: breakdown, messages: [saClean_(v(WhatsApp_PHX_Cash_Message)), saClean_(v(WhatsApp_PigLovers_Message))],
    logged: !!logRow, posted: posted
  };
}

function phxDate_(s) {
  var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw saErr_('bad_request', 'Date is required');
  return Utilities.parseDate(m[0], lgTz_(), 'yyyy-MM-dd');
}

function phxCount_(v, what) {
  var n = lgNum_(v);
  if (n !== '' && n < 0) throw saErr_('bad_request', what + ' cannot be negative');
  return n;
}

/** The day's inputs. A different date first starts a new day, like the sheet's Reset does on PigL-Calcs. */
function phxPigSave_(body) {
  var sh = saTab_(PHX_PIG_TAB);
  var date = phxDate_(body.date);
  var ppl = phxCount_(body.ppl, 'No of Ppl'), card = phxCount_(body.cardGross, 'Card payments');
  if (phxYmd_(sh.getRange(PigL_Date).getValue()) !== phxYmd_(date)) {
    sh.getRange(PigL_Date).setValue(date).setNumberFormat('m/d/yy');
    sh.getRange(PigL_OpeningBalance).setValue(getOpeningBalance(date));
    sh.getRange(PigL_Opening_Timestamp).clearContent();
    sh.getRange(WhatsApp_PHX_Cash_Message).clearContent();
    sh.getRange(WhatsApp_PigLovers_Message).clearContent();
    clearStripeBreakdown(sh);
  }
  sh.getRange(PigL_NoOfPpl).setValue(ppl);
  sh.getRange(PigL_CardPmtsGross).setValue(card);
  SpreadsheetApp.flush();
}

function phxStripeKey_() {
  if (!PropertiesService.getScriptProperties().getProperty('STRIPE_SECRET_KEY'))
    throw saErr_('setup', 'The Stripe key is not set in the sheet script (run setStripeApiKey).');
}

/** Like the Stripe check box (pigL_StripePayment_Click), for the day on the sheet. Returns the number of payments. */
function phxPigStripe_() {
  phxStripeKey_();
  var sh = saTab_(PHX_PIG_TAB);
  var date = sh.getRange(PigL_Date).getValue();
  if (!(date instanceof Date)) throw saErr_('bad_request', 'Set the date first');
  var data = getStripeDataForDate(date);
  sh.getRange(PigL_CardPmtsGross).setValue(data.pigBeachExtraGross);
  writeStripeBreakdown(sh, data.breakdown);
  SpreadsheetApp.flush();
  return data.breakdown.length;
}

/** Row 2 of PHX-Cash must be free before the sheet's own code writes an entry there. */
function phxBlankRowFree_() {
  var sh = saTab_(lgTab_()), cols = lgCols_();
  if (lgEntry_(sh.getRange(LG_BLANK_ROW, 1, 1, sh.getLastColumn()).getValues()[0], cols, lgTz_(), LG_BLANK_ROW))
    throw saErr_('busy', 'Row ' + LG_BLANK_ROW + ' of PHX-Cash has an unfinished entry. Finish or clear it first.');
}

/** Log It (pigL_LogIt_Click without its pop-up): PigL-Log, the WhatsApp messages, the PHX-Cash entry. */
function phxPigLog_() {
  var sh = saTab_(PHX_PIG_TAB);
  var date = sh.getRange(PigL_Date).getValue();
  if (!(date instanceof Date)) throw saErr_('bad_request', 'Set the date first');
  if (sh.getRange(PigL_NoOfPpl).getValue() === '') throw saErr_('bad_request', 'Write the number of people first');
  if (!(getCashRow('Pig Lovers', '', date, 0) > 0)) phxBlankRowFree_();
  logDailyValues();
  genWhatsAppOutput();
  updatePHXCash();
  SpreadsheetApp.flush();
}

// ---------- Cash count (Cash Calcs) ----------

/** The rows of the count: from row 2 down to the last row with a total formula in column H. */
function phxCashRows_(sh) {
  var f = sh.getRange(2, 8, PHX_CASH_MAX_ROWS - 1, 1).getFormulas(), n = 0;
  for (var i = 0; i < f.length; i++) if (f[i][0]) n = i + 1;
  return n;
}

function phxCash_() {
  var sh = saTab_(PHX_CASH_TAB);
  var head = sh.getRange(1, 2, 1, 7).getValues()[0];
  var n = phxCashRows_(sh);
  var grid = n ? sh.getRange(2, 2, n, 7).getValues() : [];
  return {
    denoms: head.slice(0, 6).map(lgNum_), total: lgNum_(head[6]),
    rows: grid.map(function (r) { return r.slice(0, 6).map(lgNum_); }),
    totals: grid.map(function (r) { return lgNum_(r[6]); })
  };
}

function phxCashSave_(body) {
  var sh = saTab_(PHX_CASH_TAB);
  var n = phxCashRows_(sh);
  var counts = Array.isArray(body.counts) ? body.counts : [];
  if (!n) throw saErr_('setup', 'No count rows in ' + PHX_CASH_TAB);
  if (counts.length > n) throw saErr_('bad_request', 'Too many rows');
  var out = [];
  for (var i = 0; i < n; i++) {
    var r = counts[i] || [], row = [];
    for (var j = 0; j < 6; j++) {
      var c = phxCount_(r[j], 'A count');
      row.push(c === 0 ? '' : c);
    }
    out.push(row);
  }
  sh.getRange(2, 2, n, 6).setValues(out);
  SpreadsheetApp.flush();
}

// ---------- Crew tips (the sheet's CrewTips check) ----------

/** getJournalTotals for PHX-Cash, reading the tab in one go: { 'yyyy/MM/dd': Dr-OUT - Cr-IN of "Crew Tips" }. */
function phxJournalTotals_(days, tz) {
  var sh = saTab_(lgTab_()), cols = lgCols_(), out = {};
  var keys = days.map(function (d) { return Utilities.formatDate(d, tz, 'yyyy/MM/dd'); });
  var want = String(CrewTips_AccountString).trim().toLowerCase();
  var n = sh.getLastRow() - LG_FIRST_ROW + 1;
  if (n < 1) return out;
  sh.getRange(LG_FIRST_ROW, 1, n, sh.getLastColumn()).getValues().forEach(function (r) {
    var d = r[cols.date];
    if (!(d instanceof Date) || String(r[cols.account] || '').trim().toLowerCase() !== want) return;
    var k = Utilities.formatDate(d, tz, 'yyyy/MM/dd');
    if (keys.indexOf(k) < 0) return;
    out[k] = (out[k] || 0) + (Number(r[cols.out]) || 0) - (Number(r[cols.inn]) || 0);
  });
  return out;
}

/** updateLastThreeDays, except that each day that differs gets its own entry (the sheet's version writes them
 *  all into row 2, so only the newest is kept). Returns [{ date, stripe, sheet, diff }] newest first. */
function phxCrewTips_() {
  phxStripeKey_();
  var tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  var days = getLastThreeDays(tz);
  var journal = phxJournalTotals_(days, tz);
  var stripe = {};
  days.forEach(function (d) {
    stripe[Utilities.formatDate(d, tz, 'yyyy/MM/dd')] = Math.round(getStripeDataForDate(d).crewTips * 100) / 100;
  });
  var diffs = computeDiffs(days, journal, stripe, tz);
  if (diffs.some(function (e) { return Math.abs(e.diff) >= 0.01; })) phxBlankRowFree_();
  diffs.slice().sort(function (a, b) { return a.date.getTime() - b.date.getTime(); }).forEach(function (e) {
    if (Math.abs(e.diff) < 0.01) return;
    AddUpdateCashEntry(e.date, CrewTips_AccountString, '', -e.diff, false, 0, true);   // tips paid out are Dr-OUT
  });
  SpreadsheetApp.flush();
  return diffs.map(function (e) {
    return { date: Utilities.formatDate(e.date, tz, 'yyyy-MM-dd'), stripe: stripe[e.dateKey] || 0, sheet: journal[e.dateKey] || 0, diff: e.diff };
  });
}
