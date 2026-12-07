# Shared Google Sheet access

Everything a web app needs to sign people in with Google and read and write **its own** Google Sheet.
Each app keeps its own sheet (Maintenance → Maintenance sheet, SuperValue → Super Value sheet) and only says
which sheet's script to talk to. The Maintenance app (`internal/maintenance/`) is the working example.

| File | Runs in | Does |
|---|---|---|
| `google-sheet.js` | the browser | Google sign-in, staying signed in for 30 days, sending reads and writes to the sheet's script, handling "sign in again" and "not shared with you" |
| `SheetAccess.gs` | the sheet's Apps Script | checks the sign-in, gives out the 30-day sessions, lets in only people the sheet is shared with (owner and editors can write), answers in JSON |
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

If the app has a service worker, cache `../google-sheet/google-sheet.js` too (see `internal/maintenance/sw.js`).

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

Give the app a `gas/deploy.js` like `internal/maintenance/gas/deploy.js` (it lists the two files, the app's
`config.js` and where the script ID is saved), then `node deploy.js login` once and `node deploy.js` for each update.
The one-time Google Cloud setup for deploying is in `internal/maintenance/SETUP.md`, "One-time setup for deploy.js";
the same sign-in works for every app owned by the same account.

## Apps that use it

- Maintenance: `internal/maintenance/` (storage prefix `ma.`)
- SuperValue: `internal/supervalue/` (storage prefix `sva.gs.`)
- Ledger: `internal/ledger/` (storage prefix `lg.gs.`), on the Andrew-Cash sheet

Both are on sailtomorrow.com, which is already an **Authorized JavaScript origin** of the sign-in client ID.
An app on another site needs its address added there. The files have no dependencies, so an app elsewhere can
also load the browser part straight from `https://sailtomorrow.com/internal/google-sheet/google-sheet.js`.
