function journalSheet_AddRowTop(sheetName){
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(sheetName);
    sheet.insertRowBefore(2);

    // Extend formula in Column F
    var sourceRange = sheet.getRange("F4");
    var targetRange = sheet.getRange("F3");
    sourceRange.copyTo(targetRange, SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
}
