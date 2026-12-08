// === PigL-Calcs cell references ===
const PigL_Date            = "C1";
const PigL_NoOfPpl         = "C2";
const PigL_CardPmtsGross   = "C3";
const PigL_TotalSales      = "C5";
const PigL_CardPmtsActual  = "C6";
const PigL_PplByCard       = "C7";
const PigL_CashPmts        = "C8";
const PigL_CrewTips        = "C10";
const PigL_ToPhxCash       = "C11";
const PigL_OpeningBalance  = "C14";
const PigL_ClosingBalance  = "C15";

const PigL_NoOfPpl_Timestamp = "D3";   // timestamp for No of Ppl entry
const PigL_Opening_Timestamp = "D14";  // timestamp for Opening Balance entry

const WhatsApp_PHX_Cash_Message   = "A20";
const WhatsApp_PigLovers_Message  = "A21";

// === Stripe payment breakdown (columns F-H) ===
const PigL_Breakdown_FirstRow = 2;
const colBreakdown = Object.freeze({
  AMOUNT: 6,     // F
  PERS: 7,       // G
  CUSTOMER: 8    // H
});


function pigL_LogIt_Click(){
  logDailyValues();
  genWhatsAppOutput();
  updatePHXCash();

  SpreadsheetApp.getActiveSpreadsheet().toast(
    'Values logged • WhatsApp messages generated • PHX-Cash updated.',
    'Log It',
    5
  );
}

function pigL_Reset_Click(){
  resetSpreadSheetValues();
}

// Returns the most accurate opening balance from the Cash sheet for a given date.
// If the top row is a "Pig Lovers" entry matching that date, it's today's already-posted
// entry — so we pull the balance from the row below instead (the true pre-entry balance).
function getOpeningBalance(transDate){
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shtCash = ss.getSheetByName(Cash_SheetName);

  const rowDate = shtCash.getRange("A3").getValue();

  if (shtCash.getRange("B3").getValue() == "Pig Lovers" &&
      rowDate instanceof Date && transDate instanceof Date &&
      stripTime(rowDate) === stripTime(transDate))
    return shtCash.getRange("F4").getValue();
  else
    return shtCash.getRange("F3").getValue();
}

function resetSpreadSheetValues() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getActiveSheet();
  const today = new Date();

  //house keeping
  sheet.getRange(PigL_Date).setValue(today).setNumberFormat("m/d/yy");
  sheet.getRange(PigL_OpeningBalance).setValue(getOpeningBalance(today));

  //reset single sells
  sheet.getRange(PigL_NoOfPpl).clearContent();
  sheet.getRange(PigL_CardPmtsGross).clearContent();
  sheet.getRange(PigL_NoOfPpl_Timestamp).clearContent();
  sheet.getRange(PigL_Opening_Timestamp).clearContent();

  sheet.getRange(WhatsApp_PHX_Cash_Message).clearContent();
  sheet.getRange(WhatsApp_PigLovers_Message).clearContent();

  clearStripeBreakdown(sheet);

  SpreadsheetApp.flush();
  SpreadsheetApp.getActiveSpreadsheet().toast('Data cleared and C1 updated.', 'Reset Status', 4);
}

function getRow_Log_Pig_Lovers(){
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const dailyCalcsSheet = ss.getSheetByName(PigL_CalcsSheetName);
  const targetDate = dailyCalcsSheet.getRange(PigL_Date).getValue();
  const logSheet = ss.getSheetByName(PigL_LogSheetName);
  const lastRow = logSheet.getLastRow();
  const data = logSheet.getRange(1, 1, Math.max(lastRow, 1), 1).getValues();

  for (var i = 0; i < data.length; i++) {
    var cellVal = data[i][0];
    if (cellVal instanceof Date && targetDate instanceof Date) {
      if (cellVal.toDateString() === targetDate.toDateString()) return i + 1;
    } else if (String(cellVal) === String(targetDate)) {
      return i + 1;
    }
  }
  return lastRow + 1;
}

function logDailyValues(){
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const calcsSheet = ss.getSheetByName(PigL_CalcsSheetName);
  const logSheet   = ss.getSheetByName(PigL_LogSheetName);

  const date           = calcsSheet.getRange(PigL_Date).getValue();
  const noOfPpl        = calcsSheet.getRange(PigL_NoOfPpl).getValue();
  const cardGross      = calcsSheet.getRange(PigL_CardPmtsGross).getValue();
  const totalSales     = calcsSheet.getRange(PigL_TotalSales).getValue();
  const cardActual     = calcsSheet.getRange(PigL_CardPmtsActual).getValue();
  const noPplByCard    = calcsSheet.getRange(PigL_PplByCard).getValue();
  const cashPayments   = calcsSheet.getRange(PigL_CashPmts).getValue();
  const toCrewTips     = calcsSheet.getRange(PigL_CrewTips).getValue();
  const toPhxCash      = calcsSheet.getRange(PigL_ToPhxCash).getValue();
  const openingBalance = calcsSheet.getRange(PigL_OpeningBalance).getValue();
  const closingBalance = calcsSheet.getRange(PigL_ClosingBalance).getValue();

  const targetRow = getRow_Log_Pig_Lovers();

  logSheet.getRange(targetRow, 1, 1, 11).setValues([[
    date, noOfPpl, cardGross, totalSales, cardActual, noPplByCard,
    cashPayments, toCrewTips, toPhxCash, openingBalance, closingBalance
  ]]);
}

function updatePHXCash(){
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const shtPigLCalcs = ss.getSheetByName(PigL_CalcsSheetName);

  const transDate = shtPigLCalcs.getRange(PigL_Date).getValue();
  const toPhxCash = shtPigLCalcs.getRange(PigL_ToPhxCash).getValue();

  AddUpdateCashEntry(transDate, "Pig Lovers", "", toPhxCash, false);
}

function genWhatsAppOutput(){
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const calcsSheet = ss.getSheetByName(PigL_CalcsSheetName);

  const date            = calcsSheet.getRange(PigL_Date).getValue();
  const noOfPpl         = calcsSheet.getRange(PigL_NoOfPpl).getValue();
  const totalSales      = calcsSheet.getRange(PigL_TotalSales).getValue();
  const cardActual      = calcsSheet.getRange(PigL_CardPmtsActual).getValue();
  const toCrewTips      = calcsSheet.getRange(PigL_CrewTips).getValue();
  const toPhxCash       = calcsSheet.getRange(PigL_ToPhxCash).getValue();
  const openingBalance  = calcsSheet.getRange(PigL_OpeningBalance).getValue();
  const closingBalance  = calcsSheet.getRange(PigL_ClosingBalance).getValue();

  const tz = ss.getSpreadsheetTimeZone();
  const formattedDate = Utilities.formatDate(date, tz, "MM/dd/yy");

  const formatCurrency = function(value) {
    return "$" + Math.round(Number(value));
  };

  let message =
    "Pig Beach: Pig Lovers" + "\n" +
    "Date: " + formattedDate + "\n" +
    "No of Ppl: " + noOfPpl + "\n" +
    "Total Sales: " + formatCurrency(totalSales) + "\n" +
    "Card Pmnts: " + formatCurrency(cardActual) + "\n" +
    "To Crew Tips: " + formatCurrency(toCrewTips) + "\n" +
    "To PHX-Cash: " + formatCurrency(toPhxCash) + "\n" +
    "Prev Balance: " + formatCurrency(openingBalance) + "\n" +
    "Balance: " + formatCurrency(closingBalance);

  calcsSheet.getRange(WhatsApp_PHX_Cash_Message).setValue(message);

  // Reassign message for guests summary
  message = "#guests; " + formattedDate + "; " + noOfPpl;

  calcsSheet.getRange(WhatsApp_PigLovers_Message).setValue(message);
}

function pigL_StripePayment_Click(){
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const calcsSheet = ss.getSheetByName(PigL_CalcsSheetName);

  const stripeData = getStripeDataForDate(new Date());

  calcsSheet.getRange(PigL_CardPmtsGross).setValue(stripeData.pigBeachExtraGross);

  writeStripeBreakdown(calcsSheet, stripeData.breakdown);

  SpreadsheetApp.flush();
  SpreadsheetApp.getActiveSpreadsheet().toast(
    'Pig Beach Extra: $' + stripeData.pigBeachExtraGross + ' pulled from Stripe (' + stripeData.breakdown.length + ' transaction(s)).',
    'Stripe Update', 4
  );
}

// Clears any previous breakdown and writes the new one starting at PigL_Breakdown_FirstRow
function writeStripeBreakdown(sheet, breakdown){
  clearStripeBreakdown(sheet);

  if (breakdown.length === 0) return;

  const rows = breakdown.map(b => [b.amount, b.pers, b.customer]);
  sheet.getRange(PigL_Breakdown_FirstRow, colBreakdown.AMOUNT, rows.length, 3).setValues(rows);
}

function clearStripeBreakdown(sheet){
  const lastRow = sheet.getLastRow();
  if (lastRow >= PigL_Breakdown_FirstRow) {
    sheet.getRange(PigL_Breakdown_FirstRow, colBreakdown.AMOUNT, lastRow - PigL_Breakdown_FirstRow + 1, 3).clearContent();
  }
}
