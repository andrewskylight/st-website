// Registers the offline service worker for the Phoenix Internal web app.
// Included by every page under /internal/ (see build-app.py).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/internal/sw.js', { scope: '/internal/' })
      .catch(function (err) { console.warn('Service worker not registered:', err); });
  });
}
