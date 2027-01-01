const CACHE_VERSION = 'taxcalc-pwa-v4';
const APP_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-1024.png',
  '/maskable-512.png',
  '/maskable-1024.png',
  '/apple-touch-icon.png',
];

const STATIC_ASSET_EXT = /\.(?:js|mjs|css|wasm|woff2?|png|jpe?g|svg|webp|ico|webmanifest)$/i;
const ALLOWED_CDN_HOSTS = new Set([
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdn.jsdelivr.net',
  'unpkg.com',
  'cdnjs.cloudflare.com',
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(APP_SHELL_URLS.map((url) => cache.add(url))),
      )
      .then(() => {
        if (!self.registration.active) {
          return self.skipWaiting();
        }
        return undefined;
      }),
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
        Promise.all(
          keys
            .filter(
              (key) =>
                key !== CACHE_VERSION &&
                (key.startsWith('taxcalc-') || key.startsWith('tax-calc-')),
            )
            .map((staleKey) => caches.delete(staleKey)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isDevModuleRequest(url) {
  return (
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/')
  );
}

function staleWhileRevalidate(request) {
  return caches.match(request).then((cached) => {
    const networkFetch = fetch(request)
      .then((response) => {
        if (response && (response.ok || response.type === 'opaque')) {
          const clone = response.clone();
          caches
            .open(CACHE_VERSION)
            .then((cache) => cache.put(request, clone))
            .catch(() => undefined);
        }
        return response;
      })
      .catch(() => cached);

    return cached || networkFetch;
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // 1. Ignore non-GET and non-http(s) requests (e.g. chrome-extension://)
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isSameOrigin = url.origin === self.location.origin;

  // Ignore Vite dev modules
  if (isSameOrigin && isDevModuleRequest(url)) return;

  // 2. Bypass /api/ completely — never cache API responses
  if (isSameOrigin && url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request));
    return;
  }

  // 3. Cross-origin requests: allow only fonts/CDN via stale-while-revalidate
  if (!isSameOrigin) {
    if (ALLOWED_CDN_HOSTS.has(url.hostname)) {
      event.respondWith(staleWhileRevalidate(request));
    }
    return;
  }

  // 4. Navigation requests: Network-First with cached /index.html fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const clone = response.clone();
            caches
              .open(CACHE_VERSION)
              .then((cache) => cache.put('/index.html', clone))
              .catch(() => undefined);
          }
          return response;
        })
        .catch(() =>
          caches
            .match('/index.html')
            .then((cached) => cached || caches.match('/')),
        ),
    );
    return;
  }

  // 5. Static assets (/assets/*, JS, CSS, WASM, fonts, images, manifest):
  //    Cache-First with background refresh (stale-while-revalidate)
  if (url.pathname.startsWith('/assets/') || STATIC_ASSET_EXT.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
