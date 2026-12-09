# SuperValue app — setup

The app is at https://sailtomorrow.com/internal/apps/supervalue/ (linked from the Phoenix Internal home page, under Operations).
It reads and writes the **Entrada** tab of the Super Value sheet through the sheet's Apps Script.
Until December 2026 it lived in its own repo (andrewskylight/supervalue, served at andrewskylight.github.io/supervalue);
its history was merged into this folder.

## Who can use it

People sign in with Google. Access is the Super Value sheet's own **Share** list:

- **Owner and editors** can read and change the list.
- **Viewers** (and commenters) can read it but not change it. The sheet's script enforces this, not just the app.
- Anyone else is told the sheet isn't shared with them. If someone is removed from the Share list, their phone
  deletes its copy of the list the next time it syncs.

A phone stays signed in for 30 days after it was last used. To sign out every phone at once, run
`saSignOutEveryone` in the Apps Script editor.

Sign-in and access come from the shared code in `internal/apps/google-sheet/` (see its README), the same code the
Maintenance app uses.

## Updating the sheet's script

From this folder, on the laptop (uses the same deploy sign-in as Maintenance):
```
cd internal/apps/supervalue/gas
node deploy.js
```
It pushes `SheetAccess` (from `internal/apps/google-sheet/`) and `SuperValueApp`, and updates the web app, keeping its URL.
`Code.gs` (the Update checkbox script) is not touched. The Script ID is saved in `gas/deploy.json`.
If it says you're not signed in: `node deploy.js login` (one-time setup is in `internal/apps/maintenance/SETUP.md`,
"One-time setup for deploy.js"). If the script now needs new permissions, pick **svaSetup** → **Run** in Apps Script
and approve.

## Moving phones from the old address

The old address (andrewskylight.github.io/supervalue) is a different site, so a phone's list, check-marks and
sign-in don't carry over. On each phone, with internet:

1. Open the old app once so any changes still waiting upload (the badge shows no "waiting").
2. Delete the old home-screen icon.
3. Install the app from the new address (below) and sign in with Google.

## Each phone

1. Open https://sailtomorrow.com/internal/apps/supervalue/ in **Safari** (iPhone) or **Chrome** (Android).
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

- `config.js`: the Google sign-in client ID and the sheet script's web app URL. Neither is a secret.
- `gas/deploy.json`: the Apps Script project's Script ID (made by `deploy.js --script-id`).

## Tests

`node test/server.js` runs the app on :8080 and a fake Apps Script on :8090 (the real `SheetAccess.gs` and
`SuperValueApp.gs` on `test/sheet.csv`, a fixed copy of the Entrada tab that the tests' counts depend on: don't
re-export it, or every test that counts items breaks; add a row there only together with the tests it changes). Then run any `test/e2e*.js` (Playwright; set `CHROME=<path>` to use
an installed Chrome). Google sign-in is faked by `test/phone.js`. Restart the server between test files.

To run them all: `node test/run-all.js` in this folder. It starts a fresh `test/server.js` for each
`e2e*.js` file, prints PASS/FAIL per file and a summary, and exits non-zero if any failed. `node test/run-all.js quick add`
runs only the files whose names contain those words; `-v` shows each test's full output. Stop any server you started
yourself first: it needs ports 8080 and 8090 free.
