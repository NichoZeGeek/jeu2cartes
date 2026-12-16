// Simply Play Cards — service worker : l'appli s'ouvre même hors connexion (réseau d'abord, cache en secours). L'API n'est jamais mise en cache.
const C = 'spc-v1.8';
const SHELL = ['/', '/index.html', '/css/app.css', '/js/boot.js', '/fonts/dm-serif-display-latin-400-normal.woff2', '/fonts/work-sans-latin-400-normal.woff2', '/fonts/work-sans-latin-600-normal.woff2', '/fonts/work-sans-latin-700-normal.woff2', '/fonts/caveat-latin-700-normal.woff2', '/js/belote.js', '/js/main.js', '/js/util.js', '/js/store.js', '/js/game.js', '/js/editor.js', '/js/qr.js', '/js/offline.js', '/js/fx.js', '/js/rtc.js', '/js/charts.js', '/js/mock.js', '/js/ai-worker.js', '/img/icon.svg', '/manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/admin')) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('/index.html'))));
});

/* notification touchée : on revient sur la partie */
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { for (const c of l) { if ('focus' in c) { c.navigate ? c.navigate(url).catch(() => {}) : 0; return c.focus(); } } return clients.openWindow(url); }));
});
