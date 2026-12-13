// MINE — Dream to Vision PWA Service Worker (V3.0 lean core precache + stale-chunk safety)
const CACHE_NAME = '__CACHE_VERSION__';
const FONT_CACHE = 'mine-google-fonts-v1';
const MAX_FONT_ENTRIES = 30;
const PRECACHE_URLS = __PRECACHE_ASSETS__;

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const excess = keys.slice(0, keys.length - maxEntries);
      await Promise.all(excess.map((req) => cache.delete(req)));
    }
  } catch {
    // Ignore quota / cache trim errors
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const list =
        Array.isArray(PRECACHE_URLS) && PRECACHE_URLS.length > 0
          ? PRECACHE_URLS
          : [
              './',
              './index.html',
              './manifest.webmanifest',
              './icon-192.png',
              './icon-512.png',
              './icon-maskable-192.png',
              './icon-maskable-512.png',
              './apple-touch-icon.png',
              './samples/villa.jpg',
              './samples/studio.jpg',
              './samples/wellness.jpg',
              './samples/travel.jpg',
              './samples/freedom.jpg',
            ];
      return Promise.allSettled(list.map((url) => cache.add(url)));
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        // Retain 1 previous `mine-v*` cache generation so already-open tabs requesting
        // a prior build's lazy chunk during rollover never hit a sudden offline/stale 404.
        const previousAppCaches = keys
          .filter((k) => k.startsWith('mine-v') && k !== CACHE_NAME)
          .sort();
        const retainedPrev = previousAppCaches.length > 0 ? previousAppCaches[previousAppCaches.length - 1] : null;
        return Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== FONT_CACHE && k !== retainedPrev)
            .map((k) => caches.delete(k))
        );
      })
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

  // Stale-while-revalidate for Google Fonts (capped to MAX_FONT_ENTRIES)
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && (res.status === 200 || res.type === 'opaque')) {
              cache
                .put(req, res.clone())
                .then(() => trimCache(FONT_CACHE, MAX_FONT_ENTRIES))
                .catch(() => {});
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

  // Same-origin: cache-first for immutable hashed /assets/ bundles, network-first for HTML/samples
  if (url.origin === self.location.origin) {
    const isHashedAsset = url.pathname.includes('/assets/');

    if (isHashedAsset) {
      event.respondWith(
        (async () => {
          const anyCached = await caches.match(req);
          if (anyCached) return anyCached;
          try {
            const res = await fetch(req);
            if (res && res.status === 200) {
              const cache = await caches.open(CACHE_NAME);
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          } catch {
            return new Response('', { status: 504, statusText: 'Offline' });
          }
        })()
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
