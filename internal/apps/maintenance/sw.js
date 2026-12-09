/* Offline cache for the app itself (scope: /internal/apps/maintenance/). The work is done by the shared
 * ../google-sheet/app-sw.js; this file says which version this is and which files to keep. */
self.APP_SW = {
  cache: 'ma-v1.12.0',
  files: ['./', 'index.html', 'app.js', 'config.js', 'styles.css', 'manifest.webmanifest',
    'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png']
};
importScripts('../google-sheet/app-sw.js');
