/* Daftari offline worker: every file of the app is kept on the phone, so it opens with no internet. Data stays in the phone's IndexedDB; nothing is sent anywhere. */
const CACHE = 'daftari-5.11-20261215222739';
const FILES = ["./","app.css","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable.png","index.html","js/app.js","js/calc.js","js/i18n.js","js/icons.js","js/logic.js","js/outvoice.js","js/parse.js","js/pwa.js","js/share.js","js/store.js","js/sync-config.js","js/sync.js","manifest.json"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).catch(() => caches.match('./index.html'))));
});
