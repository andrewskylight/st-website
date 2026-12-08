# HTML Generation Rules — Phoenix Internal Site

## Structure

- All pages link to `../css/style.css` (or `css/style.css` from root)
- All pages include `<meta name="robots" content="noindex, nofollow">`
- Include a `<nav>` TOC block for any page with more than a few sections
- `lang="en"` for English files, `lang="es"` for Spanish files

## Horizontal Rules

- One `<hr>` directly after `</nav>` — always present
- Do NOT add `<hr>` tags between sections

## Notes

- Do not wrap `<strong>Note:</strong>` paragraphs in `<blockquote>`
- Use plain `<p>` instead

## Blockquotes

- Reserve `<blockquote>` for sample/script text only (dialogue, speeches, intro scripts)

## Spanish (SPA) Files — Bilingual Sample Text

- Sections labelled "sample text", "sample interaction", "sample intro text", "sample outro text" get bilingual treatment
- English lines first, then Spanish translation in `<em>` italics, all within the same `<blockquote>`
- All regular sentence case (not all caps, not title case)

## Units

- Distance: `X m / Y ft`
- Wind speed: `X kts / Y km/h / Z m/s`

## Images

- HTML files in `operations/` reference images as `../img/routes/`
- Markdown files in `md/operations/` reference images as `../../img/routes/`
- Image filenames with spaces use angle bracket syntax in MD: `![alt](<path with spaces.jpg>)`

## File Naming

- English: `name-eng.html`
- Spanish: `name-spa.html`
- HTML goes in the folder matching the MD subfolder (e.g., `md/maintenance/` → `apps/maintenance/` for the maintenance reference pages)

## index.html (the landing page)

`internal/index.html` is maintained by hand (there is no generator). Keep its structure:

- `<head>`: title "Phoenix Internal", the robots `noindex, nofollow` meta, `css/style.css`, and the `<!-- app -->` block
  (manifest, icons, `pwa.js`). Do not write the `<!-- app -->` block yourself: `python build-app.py` adds it if missing
- `<body>`: `<h1>Phoenix — Internal</h1>`, the one-line intro, the `#search` filter box, one `<hr>`, then the sections,
  then the filter `<script>` at the end (it hides links and sections that don't match; leave it as is)
- Each section is `<div class="section">` with a `<div class="section-title">` label and a `<ul>` of `<li><a href="...">` links.
  Links are relative to `internal/` (e.g. `operations/routes-eng.html`, `apps/ledger/`)
- Section order: **Applications**, Operations, Maintenance, How-To. Add a new topic section only when a page fits none of them
- **Applications** (always first) holds every web app, one link each: SuperValue (`apps/supervalue/`), Maintenance
  (`apps/maintenance/?lang=en` and `apps/maintenance/?lang=es`, one link per language), Ledger (`apps/ledger/`). When a new app is
  added, link it here and nowhere else. Apps live in `apps/` and are the folders listed under `SEPARATE_APPS` in `build-app.py`
- Topic sections hold the reference pages. Add both ENG and ESP links whenever a new page pair is created, ENG first,
  labelled `Name — ENG` / `Nombre — ESP`
- After changing index.html or adding pages, run `python build-app.py` so the offline copy (`sw.js`) picks them up

## google-sheet (shared code of the web apps)

- How the apps fit together after the move to `apps/` (layout, shared code, deploying, versions, reinstalling on phones): `apps/CLAUDE.md`
- `apps/google-sheet/` holds what SuperValue, Ledger and Maintenance share: sign-in (`google-sheet.js`, `SheetAccess.gs`),
  saving offline (`offline-sync.js`) and the service worker (`app-sw.js`). See `apps/google-sheet/README.md`
- Never copy these files into an app folder. A change to `SheetAccess.gs` needs `node deploy.js` in each app's `gas/`
- When an app's files change, bump its version (`app-version` meta, `VERSION` in app.js, cache name in `sw.js`)

## maintenance

- The maintenance list is a web app: `apps/maintenance/index.html` (`?lang=en` / `?lang=es`), reading the Google Sheet "Maintenance" (tabs Current, Log, Translations). Setup and deployment: `apps/maintenance/SETUP.md`
- Change the list in the sheet or the app, not in HTML or Markdown
- `apps/maintenance/` still holds regular ENG/ESP reference pages (oil change, Raymarine ACU-400) built from `_md/maintenance/`; the rules above apply to them
- The old master list (`maintenance-master.md`) and its ENG/ESP pages are archived in `_md/maintenance/archive/`: do not edit or rebuild them

## supervalue

- The SuperValue shopping list is a web app: `apps/supervalue/index.html`, reading the Entrada tab of the Super Value sheet. Setup and deployment: `apps/supervalue/SETUP.md`
- It is a separate installable app like `apps/maintenance/`: when adding files to it, list them under `SEPARATE_APPS` in `build-app.py` and rerun it
- It uses the shared sign-in and sheet code in `apps/google-sheet/`; do not copy those files into the app folder

## ledger

- The Ledger is a web app: `apps/ledger/index.html`, reading and writing the Andrew-Cash tab of the Andrew-Cash sheet. Setup and deployment: `apps/ledger/SETUP.md`
- The sheet has its own Apps Script (project "Ledger", formerly "Pig_Calcs": handleEdit, journalSheet_AddRowTop, Stripe). Keep the tab's layout (row 2 blank entry row, newest on top, Balance formula) and do not change those files; `gas/deploy.js` only replaces SheetAccess and LedgerApp
- Books: `config.js` lists one Apps Script web app per sheet. "Andrew" (Andrew-Cash sheet, `gas/LedgerApp.gs`; Cash count from its Cash Calcs tab, as for PHX: the Cash count code lives in LedgerApp.gs) and "PHX" (PHX-Cash sheet: its PHX-Cash ledger plus Pig Lovers, Cash count and the Crew tips check, `gas/phx/PhxApp.gs` next to LedgerApp.gs). One Google sign-in reaches every book; a book whose sheet is not shared with the account is hidden. The PHX-Cash sheet's own script (Cash, PigLovers, CrewTips, Stripe, ...) is called, never changed; never call its resetSpreadSheetValues (it uses the active tab)
- Menus and labels are English/Spanish (settings); sheet entries are never translated
- Like `apps/supervalue/`, it is a separate installable app listed under `SEPARATE_APPS` in `build-app.py`, and uses the shared code in `apps/google-sheet/`
