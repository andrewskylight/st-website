# internal/apps: the Phoenix web apps

Read this before working on SuperValue, Ledger or Maintenance. The general rules for `internal/` (page layout,
`index.html`, ENG/ESP pages, and a section per app) are in `../claude.md`; this file covers how the apps fit together.

## Layout

The apps used to live in `internal/<app>/`. They now live here, and the old folders are gone:

| Folder | What it is | URL |
|---|---|---|
| `supervalue/` | SuperValue shopping list (Super Value sheet, Entrada tab) | `/internal/apps/supervalue/` |
| `ledger/` | Ledger, books Andrew (Andrew-Cash sheet) and PHX (PHX-Cash sheet) | `/internal/apps/ledger/` |
| `maintenance/` | Maintenance list (Maintenance sheet) plus a few ENG/ESP reference pages | `/internal/apps/maintenance/?lang=en` or `?lang=es` |
| `google-sheet/` | Code the three apps share: sign-in, offline saving, service worker, deploy | not an app |
| `deploy-all.bat`, `deploy-all.ps1` | Deploy every app's Apps Script in one go | not an app |

Each app folder has the same shape: `index.html`, `app.js`, `config.js` (client ID and the sheet's `/exec` URL),
`styles.css`, `sw.js`, `manifest.webmanifest`, icons, `gas/` (the sheet's Apps Script and `deploy.js`), `test/`
(fake sheet, unit and Playwright tests) and `SETUP.md` (setup, deployment, how to run the tests).

Paths in the code are relative: apps load `../google-sheet/google-sheet.js` and `../google-sheet/offline-sync.js`,
`sw.js` imports `../google-sheet/app-sw.js`, and each manifest uses `start_url` and `scope` `./`. Keep them relative
so a folder can move again without edits.

## Shared code in `google-sheet/` (read its README.md)

- `google-sheet.js` + `SheetAccess.gs`: Google sign-in, 30-day sessions, access by the sheet's own Share list.
- `offline-sync.js`: all three apps use it. Every edit is queued on the phone (localStorage, a prefix per app) and
  sent as a batch when there is signal; the list shows the sheet with the queued edits on top. An edit the sheet
  refuses because the row changed or was deleted meanwhile is held in a review list, where the user applies it
  anyway or discards it. Nothing is dropped silently.
- `app-sw.js`: the offline copy; each app's `sw.js` only names its cache and its files.
- `deploy.js`: pushes `SheetAccess.gs` and the app's `.gs` to the sheet and updates the web app, keeping its URL.

Never copy these files into an app folder. A change here affects all three apps: run every app's tests, and after a
change to `SheetAccess.gs` redeploy every app.

## Deploying the Apps Script

- One app: `node deploy.js` in its `gas/` folder (the Ledger's PHX book: `ledger/gas/phx/`). One-time setup:
  `maintenance/SETUP.md`, "One-time setup for deploy.js".
- All apps: double-click `deploy-all.bat` (or `.\deploy-all.ps1`, also `--dry-run`, `status` or `--force`). It runs
  `node deploy.js` in every folder with a `deploy.js` next to a `deploy.json`, so a new app is picked up on its own.
  An app whose code is already live is skipped unless `--force` is given.
- Deploying changes the live sheets: only do it when the person asks.

## Changing an app

- Bump its version in all three places: the `app-version` meta in `index.html`, `VERSION` in `app.js`, and the cache
  name in `sw.js` (e.g. `lg-v1.4.0`). Otherwise phones keep the old copy.
- New files that belong to an app must be listed under `SEPARATE_APPS` in `../build-app.py`, so the Phoenix Internal
  offline copy leaves them alone. Then run `python build-app.py` from `internal/`; it scans `apps/` and regenerates
  `internal/sw.js`.
- A new app: a new folder here like the others, a link in the Applications section of `internal/index.html`, an
  entry in `SEPARATE_APPS`, and a line under "Apps that use it" in `google-sheet/README.md`.
- If a CSS file changes, bump its `?v=` number wherever a page references it.
- No backup files: the site is in git.

## What stays at the `internal/` root

The Phoenix Internal site's own files did not move: `css/style.css`, `manifest.webmanifest`, `icons/`, `js/pwa.js`,
`sw.js`, `sw-template.js` and `build-app.py`. The ENG/ESP reference pages in `maintenance/` (oil change,
Raymarine ACU-400) load them from there (`../../css/style.css`, `/internal/manifest.webmanifest`,
`/internal/js/pwa.js`). The Phoenix manifest's Maintenance shortcut points at `/internal/apps/maintenance/`.

## Phones

An app installed from an old `/internal/<app>/` URL no longer works. Remove it from the home screen and install it
again from `/internal/apps/<app>/`. If the old icon still opens (its offline copy), let it send any queued edits
first: on an iPhone a home-screen app keeps its own storage, so its queue and sign-in do not carry over.
