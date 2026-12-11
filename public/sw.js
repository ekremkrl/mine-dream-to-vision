// MINE — Dream to Vision PWA Service Worker (cache version & asset list stamped at build time)
const CACHE_NAME = '__CACHE_VERSION__';
const FONT_CACHE = 'mine-google-fonts-v1';
const PRECACHE_URLS = __PRECACHE_ASSETS__;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const list = Array.isArray(PRECACHE_URLS) && PRECACHE_URLS.length > 0
        ? PRECACHE_URLS
        : ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
      return Promise.allSettled(list.map((url) => cache.add(url)));
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== FONT_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Stale-while-revalidate for Google Fonts so typography works offline too
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && (res.status === 200 || res.type === 'opaque')) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => null);
        if (cached) return cached;
        const net = await networkPromise;
        return net || new Response('', { status: 504, statusText: 'Offline' });
      })
    );
    return;
  }

  // Same-origin: network-first for HTML navigations, cache-first for hashed /assets/ bundles
  if (url.origin === self.location.origin) {
    const isHashedAsset = url.pathname.includes('/assets/');

    if (isHashedAsset) {
      event.respondWith(
        caches.open(CACHE_NAME).then(async (cache) => {
          const cached = await cache.match(req);
          if (cached) return cached;
          try {
            const res = await fetch(req);
            if (res && res.status === 200) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          } catch {
            return new Response('', { status: 504, statusText: 'Offline' });
          }
        })
      );
      return;
    }

    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          if (req.mode === 'navigate') {
            const fallback = await caches.match('./index.html');
            if (fallback) return fallback;
          }
          return new Response('Offline', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        })
    );
  }
});
