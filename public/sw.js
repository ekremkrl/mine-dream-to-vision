// MINE — Dream to Vision PWA Service Worker (V3.9 lean core precache + ORT cache + stale-HTML protection)
const CACHE_NAME = '__CACHE_VERSION__';
const IS_PREVIEW_CACHE = CACHE_NAME.startsWith('mine-preview-');
const FONT_CACHE = IS_PREVIEW_CACHE ? 'mine-preview-google-fonts-v1' : 'mine-google-fonts-v1';
const ORT_WASM_CACHE = IS_PREVIEW_CACHE ? 'mine-preview-ort-wasm-v1' : 'mine-ort-wasm-v1';
const SOUND_CACHE = IS_PREVIEW_CACHE ? 'mine-preview-sounds-v1' : 'mine-sounds-v1';
const MAX_FONT_ENTRIES = 30;
const MAX_ORT_ENTRIES = 8;
const MAX_SOUND_ENTRIES = 12;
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
        // Retain 1 previous cache generation within the same environment prefix (prod vs preview)
        // so already-open tabs requesting a prior build's lazy chunk during rollover never hit a sudden 404.
        // External & long-lived asset caches (fonts, ORT WASM, sounds, transformers-cache) are preserved across deploys.
        const preservedCaches = new Set([FONT_CACHE, ORT_WASM_CACHE, SOUND_CACHE]);
        const isManagedCache = (k) =>
          !preservedCaches.has(k) &&
          (IS_PREVIEW_CACHE
            ? k.startsWith('mine-preview-') && k !== CACHE_NAME
            : k.startsWith('mine-v') && k !== CACHE_NAME);
        const previousAppCaches = keys.filter(isManagedCache).sort();
        const retainedPrev = previousAppCaches.length > 0 ? previousAppCaches[previousAppCaches.length - 1] : null;
        return Promise.all(
          keys
            .filter((k) => isManagedCache(k) && k !== retainedPrev)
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

  // Same-origin caching
  if (url.origin === self.location.origin) {
    // Dedicated version-independent cache for heavy ONNX Runtime WASM binaries (/ort/)
    if (url.pathname.includes('/ort/')) {
      event.respondWith(
        caches.open(ORT_WASM_CACHE).then(async (cache) => {
          const cached = await cache.match(req);
          if (cached) return cached;
          try {
            const res = await fetch(req);
            if (res && res.status === 200) {
              cache
                .put(req, res.clone())
                .then(() => trimCache(ORT_WASM_CACHE, MAX_ORT_ENTRIES))
                .catch(() => {});
            }
            return res;
          } catch {
            return new Response('', { status: 504, statusText: 'Offline' });
          }
        })
      );
      return;
    }

    // On-demand bounded cache for focus ambience MP3 recordings (/sounds/*.mp3) — HTTP 200 only
    if (url.pathname.includes('/sounds/') && /\.mp3$/i.test(url.pathname)) {
      event.respondWith(
        caches.open(SOUND_CACHE).then(async (cache) => {
          const cached = await cache.match(req);
          if (cached) return cached;
          try {
            const res = await fetch(req);
            if (res && res.status === 200) {
              cache
                .put(req, res.clone())
                .then(() => trimCache(SOUND_CACHE, MAX_SOUND_ENTRIES))
                .catch(() => {});
            }
            return res;
          } catch {
            return new Response('', { status: 504, statusText: 'Offline' });
          }
        })
      );
      return;
    }

    const isHashedAsset = url.pathname.includes('/assets/');

    if (isHashedAsset) {
      event.respondWith(
        (async () => {
          const currentCache = await caches.open(CACHE_NAME);
          const currentHit = await currentCache.match(req);
          if (currentHit) return currentHit;
          const anyCached = await caches.match(req);
          if (anyCached) return anyCached;
          try {
            const res = await fetch(req);
            const contentType = (res && res.headers ? res.headers.get('content-type') || '' : '').toLowerCase();
            const isJsRequest = /\.(?:m?js)$/i.test(url.pathname);
            if (res && res.status === 200 && (!isJsRequest || !contentType.includes('text/html'))) {
              currentCache.put(req, res.clone()).catch(() => {});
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
          // Always check the active CACHE_NAME first so stale retainedPrev HTML is never served over current build
          const currentCache = await caches.open(CACHE_NAME);
          const currentCached = await currentCache.match(req);
          if (currentCached) return currentCached;
          const anyCached = await caches.match(req);
          if (anyCached) return anyCached;
          if (req.mode === 'navigate') {
            const currentIndex = await currentCache.match('./index.html');
            if (currentIndex) return currentIndex;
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

// ---------------------------------------------------------------------------
// Automatic Web Push Notifications (Daily Astrology, Lunar Cycles, Monthly Plan,
// Vision Ritual, and Time Capsule Unlock Day)
// ---------------------------------------------------------------------------
self.addEventListener('push', (event) => {
  let data = {
    title: 'MINE — Dream to Vision',
    body: 'Bugünkü vizyon adımın seni bekliyor.',
    url: '/#studio',
    tag: 'mine-push-default',
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        data = {
          title: typeof parsed.title === 'string' && parsed.title ? parsed.title : data.title,
          body: typeof parsed.body === 'string' && parsed.body ? parsed.body : data.body,
          url: typeof parsed.url === 'string' && parsed.url.startsWith('/') ? parsed.url : '/#studio',
          tag: typeof parsed.tag === 'string' && parsed.tag ? parsed.tag : data.tag,
        };
      }
    }
  } catch {
    try {
      const txt = event.data ? event.data.text() : '';
      if (txt) data.body = txt.slice(0, 220);
    } catch {
      // Keep safe defaults
    }
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: data.tag,
      renotify: true,
      data: { url: data.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawPath =
    event.notification && event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/#studio';
  const safePath = rawPath.startsWith('/') ? rawPath : '/#studio';
  const targetUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url && client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client
            .navigate(targetUrl)
            .catch(() => client)
            .then(() => client.focus());
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

