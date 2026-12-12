"""
Keep the Phoenix Internal web app (installable, works offline) up to date.

Run after adding or changing any page or image under internal/:
    python internal/build-app.py

It does two things:
1. Adds the app tags (manifest, icons, theme colour, pwa.js) to the <head>
   of every .html page under internal/ that does not have them yet.
2. Rewrites internal/sw.js with the current list of files to save for
   offline use, and a new version so phones pick up the changes.

No extra packages needed (standard library only).
"""

import hashlib
import json
import os
import re

ROOT = os.path.dirname(os.path.abspath(__file__))   # .../internal
URL_BASE = "/internal/"

# Folders/files that are not part of the app.
SKIP_DIRS = {"_md", "__pycache__", "google-sheet"}   # google-sheet: shared code for the sheet apps, not pages
SKIP_FILES = {"sw.js", "build-app.py", "compress-images.py", "claude.md", "CLAUDE.md"}
# Separate installable apps inside internal/apps/ that have their own manifest and
# service worker. Their files get no app tags and are not cached by sw.js.
# folder (under apps/) -> names (files or sub-folders) directly inside it that belong to the app
APPS_DIR = "apps"
SEPARATE_APPS = {
    "maintenance": {"index.html", "app.js", "config.js", "styles.css", "sw.js",
                    "manifest.webmanifest",
                    "icons", "gas", "test"},
    "supervalue": {"index.html", "app.js", "config.js", "styles.css", "sw.js",
                   "manifest.webmanifest", "icon-192.png", "icon-512.png",
                   "apple-touch-icon.png", "icon-maskable-192.png", "icon-maskable-512.png",
                   "favicon.ico", "favicon-32.png", "design",
                   "SETUP.md", ".gitignore", "gas", "test"},
    "ledger": {"index.html", "app.js", "dates.js", "config.js", "styles.css", "sw.js",
               "manifest.webmanifest", "icons", "SETUP.md", ".gitignore", "gas", "test"},
}
CACHE_EXT = {".html", ".css", ".js", ".png", ".jpg", ".jpeg", ".gif", ".svg",
             ".webp", ".webmanifest", ".json", ".ico"}

HEAD_MARKER = "<!-- app -->"
HEAD_TAGS = (
    '  ' + HEAD_MARKER + '\n'
    '  <link rel="manifest" href="/internal/manifest.webmanifest">\n'
    '  <meta name="theme-color" content="#0066cc">\n'
    '  <link rel="icon" type="image/png" href="/internal/icons/icon-192.png">\n'
    '  <link rel="apple-touch-icon" href="/internal/icons/apple-touch-icon.png">\n'
    '  <meta name="apple-mobile-web-app-title" content="Phoenix">\n'
    '  <meta name="mobile-web-app-capable" content="yes">\n'
    '  <meta name="apple-mobile-web-app-capable" content="yes">\n'
    '  <script src="/internal/js/pwa.js" defer></script>\n'
)


def is_separate(rel):
    parts = rel.replace(os.sep, "/").split("/")
    return (len(parts) >= 3 and parts[0] == APPS_DIR
            and parts[2] in SEPARATE_APPS.get(parts[1], ()))


def separate_urls():
    """(exact paths, folder prefixes) the site-wide service worker must leave alone."""
    exact, prefixes = [], []
    for folder, names in sorted(SEPARATE_APPS.items()):
        base = URL_BASE + APPS_DIR + "/" + folder + "/"
        exact.append(base)
        for name in sorted(names):
            if os.path.isdir(os.path.join(ROOT, APPS_DIR, folder, name)):
                prefixes.append(base + name + "/")
            else:
                exact.append(base + name)
    return exact, prefixes


def app_files():
    out = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and not d.startswith("."))
        for name in sorted(filenames):
            if name in SKIP_FILES or os.path.splitext(name)[1].lower() not in CACHE_EXT:
                continue
            if is_separate(os.path.relpath(os.path.join(dirpath, name), ROOT)):
                continue
            out.append(os.path.join(dirpath, name))
    return out


def add_head_tags(path):
    with open(path, encoding="utf-8", newline="") as f:
        html = f.read()
    if HEAD_MARKER in html or "</head>" not in html:
        return False
    html = html.replace("</head>", HEAD_TAGS + "</head>", 1)
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(html)
    return True


def build_sw(files):
    digest = hashlib.sha256()
    urls = []
    for path in files:
        rel = os.path.relpath(path, ROOT).replace(os.sep, "/")
        urls.append(URL_BASE + rel)
        digest.update(rel.encode())
        with open(path, "rb") as f:
            digest.update(f.read())
    # The folder itself serves index.html.
    urls.insert(0, URL_BASE)
    version = digest.hexdigest()[:10]
    with open(os.path.join(ROOT, "sw-template.js"), encoding="utf-8") as f:
        template = f.read()
    sw = (template
          .replace("__VERSION__", version)
          .replace("__PRECACHE__", json.dumps(urls, indent=2, ensure_ascii=False))
          .replace("__SEPARATE_EXACT__", json.dumps(separate_urls()[0]))
          .replace("__SEPARATE_PREFIXES__", json.dumps(separate_urls()[1])))
    with open(os.path.join(ROOT, "sw.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write(sw)
    return version, len(urls)


def main():
    files = app_files()
    changed = [f for f in files if f.endswith(".html") and add_head_tags(f)]
    for f in changed:
        print("added app tags:", os.path.relpath(f, ROOT))
    files = [f for f in app_files() if os.path.basename(f) != "sw-template.js"]
    total = sum(os.path.getsize(f) for f in files)
    version, count = build_sw(files)
    print(f"sw.js version {version}: {count} files, {total / 1024 / 1024:.1f} MB saved for offline")


if __name__ == "__main__":
    main()
