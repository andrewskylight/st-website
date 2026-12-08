# Google sign-in for a new sheet app: setup brief

For whoever builds the next web app that reads and writes **its own Google Sheet** with the same
sign-in and access model as the Maintenance and SuperValue 2.0 apps. `README.md` in this folder is the API
reference. This file is the step-by-step for a new app, plus the gotchas we already hit.

## How access works (nothing to build)

- The user taps **Sign in with Google** (Google Identity Services, loaded by `google-sheet.js`).
- The browser sends the Google ID token to the sheet's Apps Script web app. `SheetAccess.gs` checks it
  with Google's `tokeninfo`, checks that it was issued for **our client ID** (`aud`), then checks the email
  against the **sheet's Share list**. Gmail dots and `+tags` are ignored when comparing.
- **Owner and editors** can read and write. **Viewers and commenters** can only read. A write from them
  gets `{ ok: false, code: 'not_editor' }` and the app should show "View only" and block edits.
- Anyone not on the Share list gets `code: 'not_shared'`. `google-sheet.js` then forgets that account
  (token, session, auto-select). The app should also drop its local copy of the data (SuperValue does).
- After the first sign-in the script hands back its own HMAC-signed session (key in Script Properties),
  valid **30 days** and renewed on every call, so phones stay signed in. `saSignOutEveryone` in the
  Apps Script editor signs out every phone.
- Share list and verified tokens are cached for 5 minutes, so removing someone takes up to 5 minutes.

So: **who can use the app = who the sheet is shared with.** No keys, no user list to maintain.

## The pieces

| File | Where | You do |
|---|---|---|
| `google-sheet.js` | browser | load it, call `GoogleSheet.connect({...})`; don't fork it |
| `SheetAccess.gs` | sheet's Apps Script | copy unchanged; `deploy.js` fills `SA_CLIENT_ID` |
| `<YourApp>.gs` | sheet's Apps Script | write it: `var SHEET_APP = { read, actions }` plus a setup function |
| `deploy.js` | your computer | wrap it in a 15-line `gas/deploy.js` |
| `config.js` | the app | `{ clientId, scriptUrl }`, neither is secret |

Copy `internal/apps/supervalue/` or `internal/apps/maintenance/` as the starting layout: `index.html`, `app.js`,
`config.js`, `sw.js`, `gas/<App>.gs`, `gas/deploy.js`, `gas/deploy.json`, `test/`.

## Setup for a new app

### 1. OAuth client (already exists, just add your origin)

- Reuse the existing **Web application** client from the Maintenance Google Cloud project:
  `557448753199-cip0uvqhm1l94md1tj666tv7llnp0lga.apps.googleusercontent.com`
  (the same value is in `internal/apps/maintenance/config.js` and `internal/apps/supervalue/config.js`).
- In Google Cloud → APIs & Services → Credentials → that client → **Authorized JavaScript origins**, add
  the new app's origin (scheme + host only, e.g. `https://andrewskylight.github.io`). Already there:
  `https://sailtomorrow.com`. Skipping this gives a sign-in popup error (`origin_mismatch` / "not allowed").
- The consent screen is published and asks only for name and email, so no Google review is needed.
- A new client ID is only needed if the app must be separate (different branding). Then repeat
  `internal/apps/maintenance/SETUP.md` step 1 and use the new ID in `config.js`.

### 2. Apps Script on the new sheet (first time by hand)

Signed in as the **sheet's owner**:

1. In the sheet: **Extensions → Apps Script**. Add a file `SheetAccess` with `SheetAccess.gs`, and set the
   `SA_CLIENT_ID` line to the client ID above (only this first time; `deploy.js` keeps it filled after).
2. Add a file for the app, e.g. `NewApp.gs`:
   ```js
   var SHEET_APP = {
     read: function (params, user) { return { rows: saGrid_('Sheet1') }; },   // doGet, everyone on the Share list
     actions: {                                                                // doPost, owner + editors only
       addRow: function (body, user) {
         return saWithLock_(function () { saTab_('Sheet1').appendRow([body.text, user.email, new Date()]); return { rows: saGrid_('Sheet1') }; });
       }
     }
   };
   function naSetup() {            // name it per app (maSetup, svaSetup, ...)
     var people = saSetup_();      // checks SA_CLIENT_ID, forces every permission, creates the session key
     Logger.log('People who can use the app: ' + people.join(', '));
     return people;
   }
   ```
   Use the helpers (`saTab_`, `saGrid_`, `saColumns_` to find columns by header, `saWithLock_` around every
   write, `saErr_(code, msg)` for errors the app can act on). Don't edit `SheetAccess.gs` per app; if something
   is missing, add it here for every app.
3. Pick the setup function → **Run** → approve (Advanced → Go to … (unsafe) → Allow). **Tick every permission**,
   especially "Connect to an external service": without it every sign-in check fails with a UrlFetchApp error.
   `saSetup_()` asks again until all are granted.
4. **Deploy → New deployment → Web app**: Execute as **Me**, Who has access **Anyone** → copy the URL ending
   in `/exec`. "Anyone" is correct: the Share list check is the access control.

### 3. The app

```html
<script src="config.js"></script>
<script src="google-sheet.js"></script>   <!-- or ../google-sheet/google-sheet.js inside st-website -->
<script src="app.js"></script>
```
```js
var sheet = GoogleSheet.connect({
  clientId: CFG.clientId, scriptUrl: CFG.scriptUrl,
  storagePrefix: 'na.',            // unique per app, so apps on the same origin don't share sign-ins
  onSignIn: function () { refresh(); },
  onReady: function () { if (!sheet.signedIn()) sheet.signIn(); }
});
```
Handle `res.code`: `signin` → `sheet.renderButton(el)`, `not_shared` → say which account (`res.email`) and
clear local data, `not_editor` → view-only mode. A rejected promise means offline. If there is a service
worker, cache `google-sheet.js` too.

### 4. Deploying script updates

`gas/deploy.js` (copy `internal/apps/supervalue/gas/deploy.js`, change name, files, setupFunction):
```js
require(path.join(shared, 'deploy.js')).run({
  name: 'NewApp',
  files: [ { name: 'SheetAccess', path: path.join(shared, 'SheetAccess.gs') },
           { name: 'NewApp', path: path.join(__dirname, 'NewApp.gs') } ],
  configJs: path.join(__dirname, '..', 'config.js'),
  deployJson: path.join(__dirname, 'deploy.json'),
  home: '~/.st-maintenance-deploy',   // the deploy sign-in Andrew already has
  setupFunction: 'naSetup'
});
```
Then from `gas/`:
```
node deploy.js --script-id <Apps Script → Project Settings → Script ID> --dry-run
node deploy.js            # push + new version on the same /exec URL
node deploy.js status     # / rollback <n>
```
Commit `gas/deploy.json` (not a secret). `~/.st-maintenance-deploy` holds the Desktop OAuth client and the
refresh token for **andrew@sailtomorrow.com** and must stay out of the repo. If the new sheet is owned by a
different account, use a different `home` and redo `internal/apps/maintenance/SETUP.md` "One-time setup for
`deploy.js`" for that account. If a deploy reports that permissions are needed, run the setup function again.

`config.js` is parsed by `deploy.js` with a regex: keep `clientId: '...'` and `scriptUrl: '...'` in single quotes.

## If the app lives in its own repo

SuperValue (`C:\Users\lyubi\Documents\web-apps\supervalu`, GitHub Pages) does this: it copies this folder into
`shared/` (with `shared/FROM.md` saying which st-website commit it came from) and `google-sheet.js` into the
served folder. When this folder changes, re-copy and update `FROM.md`. Alternatively load the browser part
from `https://sailtomorrow.com/internal/apps/google-sheet/google-sheet.js`.

## Testing without Google

Copy `internal/apps/supervalue/test/`: `server.js` serves the app and a fake Apps Script endpoint on another port
running the real `SheetAccess.gs` + app `.gs` through `fakegas.js`, with a fake Share list (owner, editor,
viewer). `phone.js` replaces Google sign-in in Playwright (`ctx.googleAccount = email`). `e2e-access.js`
covers no-sign-in and forged-session refusals, editor writes, viewer read-only, not-shared wipe,
removed and re-shared accounts, sign-out, session-only sync and `saSignOutEveryone`. Use it as the template.

## Who does what

Claude sessions can't push to GitHub for these repos. Commit locally; Andrew pushes. Steps that need the
Google account (adding the origin, first deployment, approving permissions, `deploy.js login`) are Andrew's.
