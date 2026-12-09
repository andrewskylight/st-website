# Maintenance app: setup (about 15 minutes, once)

The app shows the **Maintenance** Google Sheet on any phone or computer, in English or Spanish.
It works offline from the last copy it downloaded, and editors' changes are saved on the phone until there
is signal (see "Offline" below). Editors can add, edit, reorder, complete and delete items in the
Current Items tab, and edit Log entries; section titles are still done in the sheet.

**Who can use it:** exactly the people the sheet is shared with (owner, editors, commenters, viewers).
To manage access, use the sheet's **Share** button. People sign in once with "Sign in with Google".
Personal Gmail accounts work.

You need to be signed in as the sheet's owner (andrew@sailtomorrow.com) for steps 1 and 2.

## 1. Get a Google sign-in client ID (Google Cloud, free)
1. Open <https://console.cloud.google.com/> and create a project, e.g. `Phoenix Maintenance`.
2. **APIs & Services → OAuth consent screen** (Google Auth Platform → Branding):
   - App name `Phoenix Maintenance`, your support email, your developer email.
   - Audience: **External**. Then **Publish app** (In production).
     The app only asks for name and email (no sensitive scopes), so Google does not need to review it
     and nobody sees an "unverified app" warning.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**, name `Maintenance web`.
   - Authorized JavaScript origins: `https://sailtomorrow.com`
     (add `http://localhost:8081` too if you want to run the tests against real sign-in).
   - No redirect URIs needed. **Create** → copy the **Client ID** (ends in `.apps.googleusercontent.com`).

## 2. Add the script to the sheet
1. Open the Maintenance sheet → **Extensions → Apps Script**.
2. Click **+** next to "Files" → **Script**, name it `SheetAccess`. Delete what's in it and paste in all of
   `internal/apps/google-sheet/SheetAccess.gs` (the shared sign-in and access part).
   On the line `var SA_CLIENT_ID = '...'`, paste your Client ID between the quotes.
3. Click **+** again → **Script**, name it `MaintenanceApp`, and paste in all of `gas/MaintenanceApp.gs`.
4. Click **Save**. (If the project has a `Code` file with its own `doGet` or `doPost`, the web app can't
   have two: remove them from `Code`.)
5. In the function dropdown pick **maSetup** → **Run**.
   Google asks for permission → choose your account → *Advanced* → *Go to … (unsafe)* → **Allow**.
   (It says "unsafe" only because it's your own unpublished script. It needs to read the sheet,
   see who the file is shared with, and check sign-ins with Google.)
   The **Execution log** shows `Setup OK. People who can use the app: …`.
6. **Deploy → New deployment** → gear icon → **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   → **Deploy** → copy the **Web app URL** (ends in `/exec`).

> To update the script later, use `node deploy.js` (see "Updating the script" below).
> By hand: **Deploy → Manage deployments → Edit → New version**, so the URL stays the same.

"Anyone" only means the URL can be called. The script answers only signed-in people the sheet is shared with.

## 3. Point the app at them
Edit `internal/apps/maintenance/config.js` and fill in both values:
```js
clientId: '1234-abc.apps.googleusercontent.com',
scriptUrl: 'https://script.google.com/macros/s/…/exec'
```
Commit and push. After a minute the app is at <https://sailtomorrow.com/internal/apps/maintenance/>.

## 4. Each phone
1. Open <https://sailtomorrow.com/internal/apps/maintenance/> in **Safari** (iPhone) or **Chrome** (Android).
2. Tap **Sign in with Google** and pick the account the sheet is shared with.
3. Optional: install it. iPhone: **Share → Add to Home Screen**. Android: **⋮ → Install app**.
   It gets its own "Maintenance" icon. The iPhone home-screen app needs one more sign-in the first time.

## How it behaves
- Sections, their order and names come from the sheet's title rows ("Monitor", "Current Items" …).
  Add, rename or reorder them in the sheet and the app follows. Items come from the rows below each title.
- **Reordering:** on the Current Items tab, people who can *edit* the sheet (owner and editors) see a
  **↕ Reorder** button. Tap it, drag an item by its ☰ handle within its section, then tap **Done**.
  Each drop is saved straight away: the script moves that row in the Current tab (the whole row, with its
  formatting), so the sheet and every phone show the new order. Viewers and commenters don't get the button.
  Items marked Parts? = y always stay at the bottom of their section, so they can only be reordered among
  themselves; the first reorder of a section also moves those rows to the bottom in the sheet.
  If someone changed that section in the sheet since the phone last refreshed, nothing is moved: the move
  goes to the review list (see "Offline" below).
- **Adding and editing:** editors also see **+ Add** on the Current Items tab and a ✎ pencil on each item.
  The form has the section (new items only), Desc-ENG and Desc-SPA (either one is enough, not both empty), System, Component, Location,
  People and Needs parts. A new item becomes a new row at the end of its section, with today's Date-Add.
  An edit changes only the cells that were changed. If someone changed that item in the sheet since the
  phone last refreshed, nothing is written: the edit goes to the review list (see "Offline" below).
- **Marking completed:** editors also see a ✓ on each Current item. It asks for the day it was done,
  set to today; pick another day if it was done earlier (future days are refused). The item's row then moves
  to the top of the Log tab (row 2), copying every column the two tabs share by header name (Ppl → People)
  and filling Date-Comp, and is deleted from Current. If someone changed that item in the sheet since the
  phone last refreshed, nothing moves: it goes to the review list.
- **Offline:** adding, editing, reordering, completing and progress notes all work without signal. The change
  shows at once with a small orange dot, the top pill says "Offline · N waiting", and the changes are sent by
  themselves when there is signal (or tap the pill). They survive closing the app. A change the sheet refuses
  because someone changed or removed that item meanwhile is kept, not lost: an orange banner appears, and its
  button opens a list where each one can be applied anyway or discarded.
  Needs the script from December 2026 or later: after updating, run `node deploy.js` in `gas/`.
- **Deleting:** the item's ✎ form has **Delete item** at the bottom. After "Delete this item?" the row is
  deleted from the Current tab (it does not go to the Log; use ✓ Completed for that). If someone changed
  that item in the sheet meanwhile, nothing is deleted: it goes to the review list ("Do it anyway" or keep it).
- **Editing the Log:** editors also see a ✎ on each Log entry. The form has both descriptions, System,
  Component, Location, People and the completed day (Date-Comp; no future days). Only changed cells are
  written. A conflict goes to the review list like any edit. An entry that is still waiting on this phone
  (completed offline) gets its pencil once it is in the sheet.
- **Recently Repaired** comes from the Log tab, newest first.
- **Spanish:** the row's Desc-SPA is used first. If it's empty, the app looks in the Translations tab.
  If there's still nothing, the English text is shown with a "falta traducción" mark.
  System, Component, Loc and section names are translated through the Translations tab.
- **Offline:** the app opens with the last copy it downloaded. The badge at the top shows when that was.
- **Removing someone:** take them off the sheet's Share list. Within about 5 minutes their next refresh
  shows "not shared", and the copy on their phone is deleted.
- Columns are found by their header names (System, Component, Loc, Desc-ENG, Date-Add, Date-Comp, Ppl or People,
  Parts?, Desc-SPA). Adding columns or moving them is safe. Keep the tab names Current, Log and Translations.
- **Staying signed in:** a Google sign-in lasts only 1 hour, so the script gives each phone its own sign-in
  that lasts **30 days** and is renewed every time the app refreshes. A phone that opens the app at least
  once a month never has to sign in again. Add `sessionDays: 60` (or any number) to `SHEET_APP` in `gas/MaintenanceApp.gs` to make it longer or shorter.
  Removing someone from the Share list still locks them out within about 5 minutes.
  To sign out every phone at once (say a phone is lost), run **maSignOutEveryone** in the Apps Script editor.
- Sharing with a Google Group doesn't count. The script sees individual people only.

## Updating the script
When `gas/MaintenanceApp.gs` or the shared `internal/apps/google-sheet/SheetAccess.gs` changes, deploy from your computer with one command
(from the `internal/apps/maintenance/gas` folder):
```
node deploy.js
```
It puts the new code into the sheet's Apps Script project (with your Client ID from `config.js` filled in),
makes a new version and moves the existing web app deployment to it, so the URL stays the same.
Only the `SheetAccess` and `MaintenanceApp` files are replaced (`SheetAccess` is added the first time);
any other script files in the sheet are left alone.
Afterwards it calls the web app to check it answers.

Other commands: `node deploy.js --dry-run` (show what would change), `node deploy.js status`
(deployed version and recent versions), `node deploy.js rollback 12` (go back to version 12).

**maSetup** no longer needs running after each update. It's only needed when the script starts using a new kind
of Google permission (for example reading Gmail). If that happens the check after deploying says so: open
**Extensions → Apps Script**, pick **maSetup → Run** and approve.

### One-time setup for `deploy.js` (about 10 minutes)
Signed in as the sheet's owner (andrew@sailtomorrow.com), and using the same Google Cloud project as step 1:
1. Turn on the Apps Script API for your account: <https://script.google.com/home/usersettings> →
   **Google Apps Script API → On**.
2. Enable it in the Cloud project: <https://console.cloud.google.com/apis/library/script.googleapis.com> → **Enable**.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** → Application type **Desktop app**,
   name `Maintenance deploy` → **Create** → **Download JSON**. Save that file as
   `%USERPROFILE%\.st-maintenance-deploy\client.json` (on a Mac: `~/.st-maintenance-deploy/client.json`).
   Keep it out of the repo.
4. Find the script ID: in the sheet, **Extensions → Apps Script → Project Settings** (gear) → copy **Script ID**.
5. In `internal/apps/maintenance/gas` run:
   ```
   node deploy.js login
   node deploy.js --script-id <the script ID> --dry-run
   ```
   `login` opens your browser. Pick the owner account. Google shows "Google hasn't verified this app" because it's
   your own tool: **Advanced → Go to Phoenix Maintenance (unsafe) → Continue**. You stay signed in from then on.
   The script ID is saved in `gas/deploy.json`; commit it (it isn't a secret).

The very first deployment (step 2 above) is still done by hand, because it creates the `/exec` URL
that `config.js` points at. `deploy.js` updates that same deployment from then on.

## Tests (for development)
```
npm install -g playwright && npx playwright install chromium
node test/server.js &      # app on :8081, fake Apps Script on :8091
node test/e2e.js
node test/deploy-test.js   # deploy.js against a fake Apps Script API
node test/complete-test.js # the script's "complete" action against the fake sheet
node test/language-test.js # items with only English or only Spanish, against the fake sheet
node test/delete-logedit-test.js # deleting Current items and editing Log entries, in batches like the app
node test/log-add-test.js  # adding a Log entry for work that was never on Current (Log tab, "Add new item")
node test/retry-test.js    # a batch sent again while the first copy is still running: each change made once
```
`test/sheet.json` is a copy of the sheet's layout. `test/fakegas.js` runs `SheetAccess.gs` + `MaintenanceApp.gs` unchanged in Node,
with Google sign-in stubbed.
