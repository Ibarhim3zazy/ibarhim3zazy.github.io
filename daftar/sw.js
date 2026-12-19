/* Daftari offline worker: every file of the app is kept on the phone, so it opens with no internet. Data stays in the phone's IndexedDB; nothing is sent anywhere. */
const CACHE = 'daftari-5.21-20261219110355';
const FILES = ["./","app.css","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable.png","index.html","js/app.js","js/calc.js","js/i18n.js","js/icons.js","js/logic.js","js/outvoice.js","js/parse.js","js/pwa.js","js/share.js","js/store.js","js/sync-config.js","js/sync.js","manifest.json"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k.startsWith('daftari-') && k !== CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    /* Versions up to 5.20 can't reload themselves after an update, so it's done for them once. */
    if (old.some(k => /^daftari-([0-4]\.|5\.(\d|1\d|20)-)/.test(k))) for (const c of await self.clients.matchAll({ type: 'window' })) { if (c.navigate) await c.navigate('./').catch(() => {}); }
  })());
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).catch(() => caches.match('./index.html'))));
});
