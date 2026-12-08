Copies of the PHX-Cash sheet's own Apps Script project ("Pig_Calcs") that the PHX book of the Ledger app relies on,
taken on 2026-12-08: Globals, Shared, OnEdit, Cash and PigLovers in full; CrewTips and Stripe trimmed to the functions
PhxApp.gs calls. The tests load them next to SheetAccess.gs, LedgerApp.gs and gas/phx/PhxApp.gs, with Stripe faked
(test/fakegas.js). They are not deployed. If the sheet's script changes, copy them again.
