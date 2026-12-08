function getCashRow(account = "", notes = "", transDate = new Date(0), amount = 0) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shtCash = ss.getSheetByName(Cash_SheetName);
  var lastRow = shtCash.getLastRow();
  if (lastRow < 2) return 0;

  var hasAccount = account.trim() !== "";
  var hasNotes   = notes.trim() !== "";
  var hasDate    = transDate.getTime() !== 0;
  var hasAmount  = amount !== 0;

  if (!hasAccount) return 0; // account is the one non-negotiable parameter

  var accountNorm = account.trim().toLowerCase();
  var notesNorm   = notes.trim().toLowerCase();
  var targetDateStr = stripTime(transDate);

  var data = shtCash.getRange(2, 1, lastRow - 1, 5).getValues(); // Date, Account, Notes, Dr-OUT, Cr-IN

  // Mode now depends only on date/amount presence; notes is an optional filter applied on top
  var mode;
  if (hasDate && hasAmount) {
    mode = "all4";     // account + date + amount (+ notes if supplied)
  } else if (hasDate && !hasAmount) {
    mode = "first3";   // account + date (+ notes if supplied)
  } else if (!hasDate && !hasAmount) {
    mode = "first2";   // account only (+ notes if supplied) - first match
  } else {
    return 0; // amount supplied without date isn't a supported combo
  }

  for (var i = 0; i < data.length; i++) {
    var rowDate = data[i][0];
    var rowAccount = String(data[i][1] || "").trim().toLowerCase();
    var rowNotes = String(data[i][2] || "").trim().toLowerCase();
    var rowOut = data[i][3];
    var rowIn = data[i][4];
    var rowAmount = (rowOut !== "" && rowOut != null) ? -Math.abs(rowOut) : (rowIn || 0);

    var accountMatch = rowAccount === accountNorm;
    var notesMatch = hasNotes ? (rowNotes === notesNorm) : true; // ignore notes if not supplied
    var dateMatch = rowDate instanceof Date && stripTime(rowDate) === targetDateStr;
    var amountMatch = rowAmount === amount;

    if (mode === "all4" && accountMatch && notesMatch && dateMatch && amountMatch) {
      return i + 2;
    }
    if (mode === "first3" && accountMatch && notesMatch && dateMatch) {
      return i + 2;
    }
    if (mode === "first2" && accountMatch && notesMatch) {
      return i + 2;
    }
  }

  return 0;
}

// Helper: reduce a Date to a comparable "YYYY-MM-DD" string, ignoring time-of-day
function stripTime(d) {
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}

function AddUpdateCashEntry(transDate, account, notes, amount, done=false, prevAmount = 0, skipSearch = false) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shtCash = ss.getSheetByName(Cash_SheetName);

  let row = 0;
  
  if (!skipSearch) row =  getCashRow(account, notes, transDate, prevAmount);
  if (row == 0) row = JOURNAL_BLANK_ROW;

  shtCash.getRange(row, colJournal.DATE).setValue(transDate);
  shtCash.getRange(row, colJournal.ACCOUNT).setValue(account);
  shtCash.getRange(row, colJournal.NOTES).setValue(notes);

  if (amount < 0) {
    shtCash.getRange(row, colJournal.DR_OUT).setValue(Math.abs(amount));
    shtCash.getRange(row, colJournal.CR_IN).setValue("");
  } else {
    shtCash.getRange(row, colJournal.DR_OUT).setValue("");
    shtCash.getRange(row, colJournal.CR_IN).setValue(amount);
  }

  shtCash.getRange(row, colJournal.DONE).setValue(done);

  if (row == JOURNAL_BLANK_ROW) journalSheet_AddRowTop(Cash_SheetName);

}
