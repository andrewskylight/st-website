/* Offline cache for the app itself (scope: /internal/apps/supervalue/). The work is done by the shared
 * ../google-sheet/app-sw.js; this file says which version this is and which files to keep. */
self.APP_SW = {
  cache: 'sva-v2.3.0',
  files: ['./', 'index.html', 'config.js', 'app.js', 'styles.css', 'manifest.webmanifest',
    'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']
};
importScripts('../google-sheet/app-sw.js');
