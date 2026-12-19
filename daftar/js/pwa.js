/* iPhone / web build only (not in the Android app): works offline after the first open, and asks the browser to keep the data. */
(function () {
  if (window.AndroidApp || !('serviceWorker' in navigator) || location.protocol !== 'https:') return;
  var sw = navigator.serviceWorker, had = !!sw.controller, due = false;
  /* A new version is in: open it now, or as soon as nothing is being typed. */
  function fresh() { if (due && !document.querySelector('form, .sheet')) { due = false; location.reload(); } }
  sw.addEventListener('controllerchange', function () { if (had) { due = true; fresh(); } had = true; });
  setInterval(fresh, 1500);
  sw.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
    document.addEventListener('visibilitychange', function () { if (!document.hidden) reg.update().catch(function () {}); });
  }).catch(function () {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
})();
