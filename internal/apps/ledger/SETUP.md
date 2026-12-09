# Ledger app — setup

The app is at https://sailtomorrow.com/internal/apps/ledger/ (linked from the Phoenix Internal home page, under Applications).
It reads and writes the **Andrew-Cash** tab of the Andrew-Cash sheet through the sheet's own Apps Script project
(called "Ledger", formerly "Pig_Calcs"; Script ID in `gas/deploy.json`).

## What it does

- Shows the balance (the Balance column of the top entry) and the pending entries (Done not ticked) with what
  the balance will be once they are done.
- Lists the entries newest first, grouped by day, with the running balance. Search, filter by account, a
  **Pending** tab and an **Accounts** tab (net of Done entries per account, tap one to see its entries).
- Owner and editors: **+** adds an entry, the box on the left ticks Done, tapping an entry edits or deletes it.
- Offline it shows the last copy, and adding, editing, deleting and ticking Done still work: each change shows at
  once with a small orange dot ("Offline · N waiting") and is sent by itself when there is signal, even after the app
  was closed. Signing out removes the copy from the phone (it asks first if changes are still waiting).
- A change the sheet refuses (that entry was changed or deleted in the sheet meanwhile) is kept for review: an orange
  banner opens a list where each one can be applied anyway or discarded. Nothing is written until you decide.
- **Cash count**: a book whose sheet has a **Cash Calcs** tab (Andrew-Cash and PHX-Cash) gets a Cash count screen next
  to the ledger: counts per denomination, saved on the phone first and sent with the ledger's changes. The tab's
  layout: row 1 = the denominations in B1:G1 and the total in H1; rows from 2 = counts in B:G, each row's total
  a formula in H (the rows go down to the last H formula). If the Andrew-Cash sheet has no such tab, copy the
  PHX-Cash sheet's Cash Calcs tab into it (tab menu → Copy to → Existing spreadsheet) and rename it "Cash Calcs".

## How it stays compatible with the sheet's own script

The tab keeps its layout: row 1 headers, **row 2 the blank entry row**, entries from row 3, newest on top,
Balance = `=if(G3=TRUE,F4+E3-D3,F4)`.

- **Add**: the app writes the entry into row 2 and then calls the sheet's own `journalSheet_AddRowTop('Andrew-Cash')`
  (Shared.gs), exactly what `handleEdit` does when you type a date into row 2. (Script edits do not fire `handleEdit`,
  so the app calls it itself.) If row 2 already has something typed in it, the app refuses to add and says so.
- **Edit / Done**: only the changed cells are written. If the row was changed in the sheet since the app loaded it,
  the change is not made and goes to the review list (above).
- **Delete**: deletes the row and rewrites the Balance formula of the row above so it points at the row below.
- Columns are found by header name (Date, Account, Notes, Dr-OUT↑, Cr-IN↓, Balance, Done).
- `deploy.js` replaces only `SheetAccess` and `LedgerApp` in the script project. Everything else there
  (Cash, PigLovers, CrewTips, OnEdit, Globals, Stripe, Shared, Test, the Stripe key, the handleEdit trigger) is untouched.
  `test/sheet-script/` has copies of the sheet's Globals/Shared/OnEdit so the tests run against the real code.

## Who can use it

People sign in with Google. Access is the Andrew-Cash sheet's own **Share** list: owner and editors can change
entries, viewers can only look, anyone else is refused. A phone stays signed in for 30 days after it was last used.
To sign out every phone, run `lgSignOutEveryone` in the Apps Script editor.

## First-time setup (Andrew, signed in as andrew@sailtomorrow.com)

1. **Add the two files by hand** (`deploy.js` can only update an existing web app). In the sheet: **Extensions →
   Apps Script** (the "Ledger" project). Add a script file `SheetAccess` with the contents of
   `internal/apps/google-sheet/SheetAccess.gs`, and set its `SA_CLIENT_ID` line to the `clientId` in `config.js`.
   Add a script file `LedgerApp` with the contents of `gas/LedgerApp.gs`. Save. Leave the other files alone.
2. **Approve.** In Apps Script pick **lgSetup** → **Run** → approve every permission (especially "Connect to an
   external service"). The log lists who can use the app.
3. **Deploy.** **Deploy → New deployment → Web app**, Execute as **Me**, Who has access **Anyone** → copy the URL
   ending in `/exec` into `scriptUrl` in `config.js`. "Anyone" is right: the Share list is the access control.
4. Upload `internal/apps/ledger/` and `internal/apps/google-sheet/` (`google-sheet.js`, `offline-sync.js`, `app-sw.js`) to the site.
5. From `internal/apps/ledger/gas/`: `node deploy.js --dry-run` should list both files as up to date.

Later script changes: `node deploy.js` (keeps the same URL). `node deploy.js status` / `rollback <n>` as for Maintenance.

## Each phone

Open https://sailtomorrow.com/internal/apps/ledger/ in Safari (iPhone) or Chrome (Android), install it (Share → Add to
Home Screen / ⋮ → Install app), open it from the icon and **Sign in with Google**.

## Settings files

- `config.js`: the Google sign-in client ID and one web app URL per book (Andrew, PHX). None is a secret.
- `gas/deploy.json`: the Apps Script project's Script ID.

## Tests

- `node test/dates-unit.js`: the date format shown in the app (dd-Mon-yy, `dates.js`).
- `node test/unit.js`: the sheet script (add, Done, edit, conflicts, delete, formulas, access) on a fake sheet.
- `node test/phx-unit.js`: the PHX book's script (Pig Lovers, Stripe, Log it, Cash count, Crew tips) on a fake PHX-Cash
  sheet with a fake Stripe, using copies of the sheet's own files (`test/phx-sheet-script/`).
- `node test/server.js` (app on :8080, fake Apps Script on :8090, made-up entries from `test/sheet.json`), then in
  another window `node test/e2e.js` (Playwright; `CHROME=<path>` to use an installed Chrome). Restart the server between runs.
  The server also runs the PHX book (:8091, `test/phx-sheet.json`); `node test/e2e-phx.js` tests it and the book switch.

## The PHX book (PHX-Cash sheet)

- Script: the PHX-Cash sheet's own Apps Script project (Extensions → Apps Script, project "PHX-Cash", Script ID
  `1zwp3vevfqhakxXCwmU51ohAiGIucV0eTU60xdLwzu7MNceO6alw-xdFm`) holds the sheet's files plus `SheetAccess`, `LedgerApp`
  and `PhxApp` (`gas/phx/PhxApp.gs`). Setup function: `phxSetup` (checks the tabs and that the Stripe key is set).
- Web app: Execute as Me, Anyone. Its URL is the PHX book in `config.js`. To update it: paste the changed files in the
  editor, then Deploy → Manage deployments → Edit → Version: New version → Deploy (the URL stays the same).
- Screens: Ledger (PHX-Cash tab, same as Andrew's), Pig Lovers (PigL-Calcs: date, people, card payments, Stripe,
  Log it, WhatsApp messages with Copy, WhatsApp and WhatsApp Business buttons; on Android each opens that app, on an
  iPhone WhatsApp Business opens the share sheet, where WhatsApp Business is picked), Cash count (Cash Calcs, the same screen as Andrew's), and the Crew tips check (button on the PHX ledger). Those three
  need signal. A new date on Pig Lovers starts a new day the way the sheet's Reset does, on PigL-Calcs only.
- Who sees it: whoever the PHX-Cash sheet is shared with (editors can use every screen; viewers read only).
