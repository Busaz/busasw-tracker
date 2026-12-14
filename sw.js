const CACHE_NAME = 'sw-tracker-v59';
const ASSETS = [
  './',
  './index.html',
  './privacy.html',
  './terms.html',
  './legal.css?v=58',
  './fonts/fonts.css?v=59',
  './styles.css?v=59',
  './vendor/supabase.min.js?v=2.120.0',
  './vendor/chart.umd.min.js?v=4.4.4',
  './app.js?v=59',
  './i18n.js',
  './data/exercises.js',
  './manifest.json?v=14',
  './icons/icon-192.png?v=13',
  './icons/icon-512.png?v=13',
  './icons/icon-512-maskable.png?v=14',
  './icons/apple-touch-icon.png?v=13',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Strict same-origin allowlist: never intercept or cache cross-origin/API requests
  if (url.origin !== self.location.origin) return;

  // Never cache authenticated requests or URLs carrying friend-invite UUID parameters
  if (req.headers.has('authorization') || url.searchParams.has('add_friend')) return;

  // Network-first so iOS/Android PWA always gets matching HTML+CSS+JS when online
  event.respondWith(
    fetch(req)
      .then((res) => {
        const cacheControl = (res.headers.get('cache-control') || '').toLowerCase();
        if (res && res.status === 200 && res.type === 'basic' && !cacheControl.includes('no-store')) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./');
    })
  );
});
