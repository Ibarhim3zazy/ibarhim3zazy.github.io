/* iPhone / web build only (not in the Android app): works offline after the first open, and asks the browser to keep the data. */
(function () {
  if (window.AndroidApp || !('serviceWorker' in navigator) || location.protocol !== 'https:') return;
  navigator.serviceWorker.register('sw.js').catch(function () {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
})();
