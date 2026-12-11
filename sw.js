// Offline: keep a copy of every file after the first visit; data refreshes from the network when it can.
const CACHE = 'wog-v1';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'index.html', 'style.css', 'app.js', 'geo.js', 'data/gardens.json', 'data/world-gardens.json', 'data/logos.json', 'data/photos.json', 'assets/logo.svg', 'fonts/fonts.css']))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;  // photos stay on Commons: don't fill the cache with them
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
