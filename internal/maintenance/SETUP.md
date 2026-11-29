# Maintenance app: setup (about 15 minutes, once)

The app shows the **Maintenance** Google Sheet on any phone or computer, in English or Spanish.
It works offline from the last copy it downloaded. Phase 1 is read only, so edits are still made in the sheet.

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
2. Click **+** next to "Files" → **Script**, name it `MaintenanceApp`.
3. Delete what's in the new file, paste in all of `gas/MaintenanceApp.gs`.
4. On the line `var MA_CLIENT_ID = '...'`, paste your Client ID between the quotes. Click **Save**.
5. In the function dropdown pick **maSetup** → **Run**.
   Google asks for permission → choose your account → *Advanced* → *Go to … (unsafe)* → **Allow**.
   (It says "unsafe" only because it's your own unpublished script. It needs to read the sheet,
   see who the file is shared with, and check sign-ins with Google.)
   The **Execution log** shows `Setup OK. People who can use the app: …`.
6. **Deploy → New deployment** → gear icon → **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   → **Deploy** → copy the **Web app URL** (ends in `/exec`).

> If you later change the script, use **Deploy → Manage deployments → Edit → New version**
> so the URL stays the same.

"Anyone" only means the URL can be called. The script answers only signed-in people the sheet is shared with.

## 3. Point the app at them
Edit `internal/maintenance/config.js` and fill in both values:
```js
clientId: '1234-abc.apps.googleusercontent.com',
scriptUrl: 'https://script.google.com/macros/s/…/exec'
```
Commit and push. After a minute the app is at <https://sailtomorrow.com/internal/maintenance/>.

## 4. Each phone
1. Open <https://sailtomorrow.com/internal/maintenance/> in **Safari** (iPhone) or **Chrome** (Android).
2. Tap **Sign in with Google** and pick the account the sheet is shared with.
3. Optional: install it. iPhone: **Share → Add to Home Screen**. Android: **⋮ → Install app**.
   It gets its own "Maintenance" icon. The iPhone home-screen app needs one more sign-in the first time.

## How it behaves
- Sections, their order and names come from the sheet's title rows ("Monitor", "Current Items" …).
  Add, rename or reorder them in the sheet and the app follows. Items come from the rows below each title.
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
  once a month never has to sign in again. Change `MA_SESSION_DAYS` in the script to make it longer or shorter.
  Removing someone from the Share list still locks them out within about 5 minutes.
  To sign out every phone at once (say a phone is lost), run **maSignOutEveryone** in the Apps Script editor.
- Sharing with a Google Group doesn't count. The script sees individual people only.

## Updating the script
When `gas/MaintenanceApp.gs` changes: open the sheet's **Extensions → Apps Script**, replace the contents of
the `MaintenanceApp` file with the new version (keep your Client ID on the `MA_CLIENT_ID` line), **Save**,
run **maSetup** once (approve if Google asks), then **Deploy → Manage deployments → Edit → Version: New version → Deploy**.

## Tests (for development)
```
npm install -g playwright && npx playwright install chromium
node test/server.js &      # app on :8081, fake Apps Script on :8091
node test/e2e.js
```
`test/sheet.json` is a copy of the sheet's layout. `test/fakegas.js` runs `MaintenanceApp.gs` unchanged in Node,
with Google sign-in stubbed.
