/* Offline cache for the app itself (scope: /internal/apps/ledger/). The work is done by the shared
 * ../google-sheet/app-sw.js; this file says which version this is and which files to keep. */
self.APP_SW = {
  cache: 'lg-v1.6.1',
  files: ['./', 'index.html', 'app.js', 'dates.js', 'config.js', 'styles.css', 'manifest.webmanifest',
    'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
    'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png']
};
importScripts('../google-sheet/app-sw.js');
