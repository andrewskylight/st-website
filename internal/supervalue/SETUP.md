# SuperValue app — setup

The app is at https://andrewskylight.github.io/supervalue/ (GitHub Pages serves the `docs` folder).
It reads and writes the **Entrada** tab of the Super Value sheet through the sheet's Apps Script.

## Who can use it (2.0)

People sign in with Google. Access is the Super Value sheet's own **Share** list:

- **Owner and editors** can read and change the list.
- **Viewers** (and commenters) can read it but not change it. The sheet's script enforces this, not just the app.
- Anyone else is told the sheet isn't shared with them. If someone is removed from the Share list, their phone
  deletes its copy of the list the next time it syncs.

A phone stays signed in for 30 days after it was last used. To sign out every phone at once, run
`saSignOutEveryone` in the Apps Script editor.

Sign-in and access come from the shared code in st-website `internal/google-sheet/`
(copies in `shared/` and `docs/google-sheet.js`, see `shared/FROM.md`).

## Upgrading from 1.x (once, at home)

Phones keep their list and unsynced changes, but stop syncing until they load 2.0. Do steps 2–4 together.

1. **Allow the app's address for Google sign-in.** Google Cloud console → APIs & Services → Credentials →
   the OAuth client "557448753199-…" (the Maintenance app's web client) → **Authorized JavaScript origins** →
   add `https://andrewskylight.github.io` → Save. (It can take a few minutes to apply.)
2. **Update the sheet's script** (from this folder, on the laptop; uses the same deploy sign-in as Maintenance):
   ```
   cd gas
   node deploy.js --script-id <Script ID>
   ```
   The Script ID is in the sheet: Extensions → Apps Script → Project Settings (gear) → "Script ID".
   This saves it to `gas/deploy.json` (commit that file) and deploys. Later updates are just `node deploy.js`.
   It replaces `SuperValueApp` and adds `SheetAccess`; `Code.gs` (the Update checkbox script) is not touched.
   The web app URL stays the same.
3. **Approve the new permissions.** In Apps Script pick **svaSetup** → **Run** → approve.
   (The script now checks who the sheet is shared with and verifies Google sign-ins.)
   This also deletes the old app key.
4. **Push** this repo to GitHub. Each phone picks up 2.0 the next time it opens the app online,
   then shows **Sign in with Google**.

If `deploy.js` says you're not signed in: `node deploy.js login` (one-time setup is in st-website
`internal/maintenance/SETUP.md`, "One-time setup for deploy.js").

## Each phone

1. Open the app address in **Safari** (iPhone) or **Chrome** (Android).
2. Install it: iPhone **Share → Add to Home Screen**; Android **⋮ → Add to Home screen / Install app**.
3. Open it **from the home-screen icon** and **Sign in with Google** with an account the sheet is shared with.

Before leaving for the store, open the app once so it has the latest list.

## How it behaves

- **At home**: change quantities in the app (*All items* tab) or in the sheet as usual.
- **At the store (no internet)**: everything works. Tap an item to set its isle, side, position
  and shelf. It moves to the right isle immediately. The top badge shows "Offline · N waiting".
- **Back online**: changes upload by themselves (or tap the badge). Only the changed fields are sent.
- **Same item changed in two places**: the most recent change wins.
- Check-marks stay on each phone (not synced). Use **Uncheck all** before the next trip.
- The Isles / Pasillo tabs and the Update checkbox still work if you want a printout.

## Settings files

- `docs/config.js`: the Google sign-in client ID and the sheet script's web app URL. Neither is a secret.
- `gas/deploy.json`: the Apps Script project's Script ID (made by `deploy.js --script-id`).

## Tests

`node test/server.js` runs the app on :8080 and a fake Apps Script on :8090 (the real `SheetAccess.gs` and
`SuperValueApp.gs` on `test/entrada.csv`). Then run any `test/e2e*.js` (Playwright; set `CHROME=<path>` to use
an installed Chrome). Google sign-in is faked by `test/phone.js`. Restart the server between test files.
