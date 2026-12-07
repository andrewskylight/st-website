Copies of the two files of the Andrew-Cash sheet's own Apps Script project ("Ledger", formerly "Pig_Calcs") that the Ledger app
relies on, taken on 2026-12-07. The tests load them next to SheetAccess.gs and LedgerApp.gs, so a new entry
from the app goes through the sheet's real `journalSheet_AddRowTop`. They are not deployed by `deploy.js`.
If the sheet's script changes, copy them again.
