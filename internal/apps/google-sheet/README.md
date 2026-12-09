# Shared Google Sheet access

Everything a web app needs to sign people in with Google and read and write **its own** Google Sheet.
Each app keeps its own sheet (Maintenance → Maintenance sheet, SuperValue → Super Value sheet) and only says
which sheet's script to talk to. The Maintenance app (`internal/apps/maintenance/`) is the working example.

| File | Runs in | Does |
|---|---|---|
| `google-sheet.js` | the browser | Google sign-in, staying signed in for 30 days, sending reads and writes to the sheet's script, handling "sign in again" and "not shared with you" |
| `SheetAccess.gs` | the sheet's Apps Script | checks the sign-in, gives out the 30-day sessions, lets in only people the sheet is shared with (owner and editors can write), answers in JSON |
| `offline-sync.js` | the browser | saving changes on the phone and sending them when there is signal: the outbox, the batch send, the review list for changes the sheet refused, and its dialog |
| `app-sw.js` | the browser (service worker) | the offline copy of an app's files; each app's `sw.js` only names its cache and files |
| `deploy.js` | your computer | pushes `SheetAccess.gs` + the app's own `.gs` file to the sheet and updates the web app, keeping its URL |

Who can use an app is managed with the sheet's own **Share** button. Nothing else to keep in sync.

## In the app (browser)

```html
<script src="config.js"></script>                       <!-- window.APP_CONFIG = { clientId, scriptUrl } -->
<script src="../google-sheet/google-sheet.js"></script>
<script src="app.js"></script>
```

```js
var sheet = GoogleSheet.connect({
  clientId: CFG.clientId,          // Google sign-in client ID (the same one can serve several apps)
  scriptUrl: CFG.scriptUrl,        // this app's sheet: its Apps Script web app URL, ends in /exec
  storagePrefix: 'sva.gs.',        // a short prefix of its own for each app (Maintenance uses 'ma.')
  onSignIn: function (email) { refresh(); },
  onReady: function () { if (!sheet.signedIn()) sheet.signIn(); }
});

sheet.read().then(function (res) {
  if (res.ok) show(res);                            // res has whatever SHEET_APP.read returned, plus canEdit, sheetUrl
  else if (res.code === 'signin') sheet.renderButton(document.getElementById('gbtn'), { lang: 'en' });
  else if (res.code === 'not_shared') say('The sheet is not shared with ' + res.email);
  else say(res.error);
});

sheet.write({ action: 'addRow', text: 'Milk' }).then(function (res) { /* same shape as read */ });
```

`sheet.signedIn()`, `sheet.email()`, `sheet.signIn()`, `sheet.signOut()` and `sheet.renderButton(el, { lang })`
cover the account menu. A network failure rejects the promise (that's the "offline" case). Keeping an offline copy
of the data is up to the app (Maintenance keeps it in localStorage).

For the service worker, give the app a two-line `sw.js` (see `internal/apps/ledger/sw.js`): it sets
`self.APP_SW = { cache: 'xx-v1.0.0', files: [...] }` and imports `../google-sheet/app-sw.js`, which also caches
`google-sheet.js` and `offline-sync.js`. Change the cache version whenever the app's files change.

## Saving offline (`offline-sync.js`)

Load it after `google-sheet.js`. Every change goes into a queue on the phone (`OfflineSync.create`, see the comment at
the top of the file) and is sent as one `batch` write when there is signal. The app shows the sheet's data with the
queued changes applied on top, so the list looks right offline. Each change has an id; the script remembers the last
400 ids it made, so a change sent twice (the answer got lost) is made once. It also claims each id, under the script lock, before
making it: a second copy that arrives while the first is still running (the phone gave up waiting and sent it again)
leaves that change for later instead of making it a second time. A change the sheet refuses (the row was
changed or deleted in the sheet meanwhile) is not dropped: it goes to a review list, and `OfflineSync.reviewDialog`
lets the user apply it anyway or discard it. SuperValue sends its own `sync` write instead of a batch.

The app's `.gs` file lists the changes it accepts in `SHEET_APP.ops` (see `LedgerApp.gs`, `MaintenanceApp.gs`).
A change that adds or deletes rows returns `{ shifts: [{ at, by }] }` so later changes in the same batch still find
their rows; a refused change throws with code `changed` or `gone` and, for `changed`, the row as it is `now`.

## In the sheet (Apps Script)

In the sheet: **Extensions → Apps Script**, add a file `SheetAccess` with `SheetAccess.gs`, and a file for the app
that says what it reads and which writes it allows:

```js
var SHEET_APP = {
  read: function (params, user) {
    return { items: saGrid_('Items') };             // every row of the Items tab, header first
  },
  actions: {                                        // only the owner and editors can call these
    addRow: function (body, user) {
      return saWithLock_(function () {
        saTab_('Items').appendRow([body.text, user.email, new Date()]);
        return { items: saGrid_('Items') };
      });
    }
  }
};
```

Helpers you can use there: `saTab_(name)`, `saGrid_(name)`, `saColumns_(headers, { field: ['Header', ...] })`,
`saClean_(value)`, `saWithLock_(fn)`, `saSpreadsheet_()` and `saErr_(code, message)` (the app gets `{ ok: false, code }`).
Optional `SHEET_APP` settings: `spreadsheetId` (only for a script that is not attached to its sheet),
`sessionDays` (default 30), `sessionProperty` (default `SA_SESSION_KEY`).

Then **Deploy → New deployment → Web app**, Execute as **Me**, Who has access **Anyone**, and put the `/exec` URL in
the app's `config.js`. Run `saSignOutEveryone` in the editor to sign out every phone at once.

## Deploying

Give the app a `gas/deploy.js` like `internal/apps/maintenance/gas/deploy.js` (it lists the two files, the app's
`config.js` and where the script ID is saved), then `node deploy.js login` once and `node deploy.js` for each update.
The one-time Google Cloud setup for deploying is in `internal/apps/maintenance/SETUP.md`, "One-time setup for deploy.js";
the same sign-in works for every app owned by the same account.

To deploy every app at once, double-click `internal/apps/deploy-all.bat` (or run `deploy-all.ps1`, optionally with
`--dry-run` or `status`). It runs `node deploy.js` in every folder that has a `deploy.js` next to a `deploy.json`,
so a new app (or book, like `ledger/gas/phx/`) is picked up without changing the script.

## Apps that use it

- Maintenance: `internal/apps/maintenance/` (storage prefix `ma.`)
- SuperValue: `internal/apps/supervalue/` (storage prefix `sva.gs.`)
- Ledger: `internal/apps/ledger/` (storage prefix `lg.gs.`), on the Andrew-Cash sheet

Both are on sailtomorrow.com, which is already an **Authorized JavaScript origin** of the sign-in client ID.
An app on another site needs its address added there. The files have no dependencies, so an app elsewhere can
also load the browser part straight from `https://sailtomorrow.com/internal/apps/google-sheet/google-sheet.js`.
