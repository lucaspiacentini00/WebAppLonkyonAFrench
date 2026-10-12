// ============================================================
// Carspotting PWA – Service Worker
// Network-first strategy for app shell to prevent stale JS/CSS
// ============================================================

const CACHE_NAME = 'carspotting-v6';
const STATIC_ASSETS = [
  './',
  './index.html',
  './style.css?v=2.5',
  './app.js?v=2.6',
  './manifest.json',
  './icon-porsche-192.png',
  './icon-porsche-512.png',
  './favicon.ico',
];

// ── Install: pre-cache static shell & skip waiting immediately ─
self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS))
  );
});

// ── Activate: purge all old caches & claim clients ───────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// ── Fetch strategy: Network-first for everything ─────────────
self.addEventListener('fetch', event => {
  const { request } = event;

  // Supabase API calls or third-party CDNs: Network-first, fallback to cache
  event.respondWith(
    fetch(request)
      .then(response => {
        // If valid GET response, clone to cache
        if (response && response.ok && request.method === 'GET') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => {
        // Offline fallback
        return caches.match(request);
      })
  );
});
