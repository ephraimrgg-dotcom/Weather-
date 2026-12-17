/**
 * AETHERWX Service Worker (PWA)
 * Caches static workstation shell for fast loading & installability.
 * Live meteorological APIs (Open-Meteo, EUMETSAT, RainViewer) always hit network directly
 * so stale data is never presented as live telemetry.
 */
const CACHE_NAME = 'aetherwx-shell-v1';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/config.js',
  './js/api.js',
  './js/charts.js',
  './js/maps.js',
  './js/satellite.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg'
];

const LIVE_METEO_HOSTS = [
  'api.open-meteo.com',
  'geocoding-api.open-meteo.com',
  'view.eumetsat.int',
  'api.rainviewer.com',
  'tilecache.rainviewer.com'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never serve cached live weather/satellite/radar data as live
  if (LIVE_METEO_HOSTS.includes(url.hostname)) {
    return;
  }

  // Same-origin app shell: network-first with cache fallback for smooth updates
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  // Static CDN assets (Leaflet, Chart.js, Font Awesome, Google Fonts): stale-while-revalidate
  if (
    url.hostname === 'unpkg.com' ||
    url.hostname === 'cdn.jsdelivr.net' ||
    url.hostname === 'cdnjs.cloudflare.com' ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});
