function handleEdit(e) {
  if (!e) return;
  
  ProcessCheckBoxes(e);
  AddNewRow(e);
}

function ProcessCheckBoxes(e){
  var sheet = e.source.getActiveSheet();
  var cell = e.range;
  var sheetName = sheet.getName().trim();
  var cellAddress = cell.getA1Notation();
  Logger.log(cellAddress);
  var editValue = String(e.value).toUpperCase();
  

  if (editValue === "FALSE") return;

  if (sheetName === PigL_CalcsSheetName) {
    if (cellAddress === PigCalcs_Reset_CheckBox){
      resetSpreadSheetValues();
      cell.setValue(false);
    }
    else if (cellAddress === PigCalcs_LogIt_CheckBox){
      pigL_LogIt_Click();
      cell.setValue(false);
    }
    else if (cellAddress === PigCalcs_StripeUpdate_CheckBox){
      pigL_StripePayment_Click();
      cell.setValue(false);
    }
  }

  if (sheetName === Cash_SheetName){
    if (cellAddress === CrewTips_StripeUpdate_CheckBox){
      crewTips_StripeUpdate_Click();
      cell.setValue(false);
    }
  }
}


function AddNewRow(e){
  var sheet = e.source.getActiveSheet();
  var cell = e.range;
  var sheetName = sheet.getName().trim();

  if (sheetName === Cash_SheetName && sheet.getRange(2,colJournal.DATE).getValue() != '')
     journalSheet_AddRowTop(sheetName);
  if (sheetName === AndrewCash_SheetName && sheet.getRange(2,colJournal.DATE).getValue() != '')
     journalSheet_AddRowTop(sheetName);
}
