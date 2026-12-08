// Only AddNewRow from the sheet's OnEdit.gs (ProcessCheckBoxes deals with other tabs).
function AddNewRow(e){
  var sheet = e.source.getActiveSheet();
  var cell = e.range;
  var sheetName = sheet.getName().trim();

  if (sheetName === Cash_SheetName && sheet.getRange(2,colJournal.DATE).getValue() != '')
     journalSheet_AddRowTop(sheetName);
  if (sheetName === AndrewCash_SheetName && sheet.getRange(2,colJournal.DATE).getValue() != '')
     journalSheet_AddRowTop(sheetName);
  if (sheetName === CrewTips_SheetName && sheet.getRange(2,colJournal.DATE).getValue() != '')
     journalSheet_AddRowTop(sheetName);
}
