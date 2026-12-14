/* global chrome, OffscreenCanvas, createImageBitmap */
const MINE_STUDIO_URL = 'https://visionbymine.com/';
const MINE_TAB_PATTERNS = [
  'https://visionbymine.com/*',
  'https://www.visionbymine.com/*',
];
const STORAGE_PENDING_KEY = 'minePendingPins';
const STORAGE_RECENT_KEY = 'mineRecentPins';
const MAX_PENDING = 12;
const MAX_RECENT = 12;
const MAX_QUEUE_BYTES = 7 * 1024 * 1024; // Hard safety ceiling below Chrome's 10 MB storage.local limit
const MAX_FETCH_BYTES = 10 * 1024 * 1024;
const MAX_STORED_DATAURL_CHARS = 950_000; // ~700 KB binary max per pin so 10 MB chrome.storage.local never blows up
const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

// Serialized storage write mutex so rapid multi-pin clicks and multi-tab delivery never race
let storageMutex = Promise.resolve();
let inFlightDeliveryUntil = 0;
let inFlightDeliveryTabId = null;

function withStorageLock(task) {
  const next = storageMutex.then(task, task);
  storageMutex = next.then(
    () => {},
    () => {}
  );
  return next;
}

function isAllowedPinimgUrl(raw) {
  if (typeof raw !== 'string') return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return h === 'pinimg.com' || h.endsWith('.pinimg.com');
  } catch {
    return false;
  }
}

function isAllowedPinterestPageUrl(raw) {
  if (typeof raw !== 'string') return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return /(?:^|\.)pinterest\.(?:com|co\.uk|de|fr|ca|es|it|jp|com\.au|com\.mx|com\.br|ch|at|nl|pt|se|dk|ie|nz|cl|co\.kr|ph|ru|tw)$/.test(
      h
    );
  } catch {
    return false;
  }
}

function isAllowedMineStudioUrl(raw) {
  if (typeof raw !== 'string') return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return h === 'visionbymine.com' || h === 'www.visionbymine.com';
  } catch {
    return false;
  }
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, sub);
  }
  return btoa(binary);
}

async function compressBlobToJpegDataUrl(blob, maxEdge = 1280) {
  if (typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function') {
    let bmp = null;
    try {
      bmp = await createImageBitmap(blob);
      const scale = Math.min(1, maxEdge / Math.max(1, bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * scale));
      const h = Math.max(1, Math.round(bmp.height * scale));
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(bmp, 0, 0, w, h);
        const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.84 });
        const buf = await outBlob.arrayBuffer();
        const dataUrl = `data:image/jpeg;base64,${arrayBufferToBase64(buf)}`;
        return { dataUrl, aspect: w / Math.max(1, h) };
      }
    } catch {
      // Fallback to raw safe raster encoding below
    } finally {
      if (bmp && typeof bmp.close === 'function') bmp.close();
    }
  }

  const buf = await blob.arrayBuffer();
  const safeMime = ALLOWED_IMAGE_MIMES.has(blob.type) ? blob.type : 'image/jpeg';
  const dataUrl = `data:${safeMime};base64,${arrayBufferToBase64(buf)}`;
  return { dataUrl, aspect: null };
}

async function fetchImageAsDataUrl(primaryUrl, fallbackUrl) {
  const candidates = [primaryUrl, fallbackUrl].filter((u) => isAllowedPinimgUrl(u));
  for (const url of candidates) {
    try {
      const res = await fetch(url, { credentials: 'omit' });
      if (!res.ok) continue;
      const blob = await res.blob();
      const mime = (blob.type || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_IMAGE_MIMES.has(mime) || blob.size === 0 || blob.size > MAX_FETCH_BYTES) {
        continue;
      }
      const compressed = await compressBlobToJpegDataUrl(blob, 1280);
      if (compressed.dataUrl.length > MAX_STORED_DATAURL_CHARS) continue;
      return {
        dataUrl: compressed.dataUrl,
        aspect: compressed.aspect,
        verifiedThumbUrl: url,
      };
    } catch {
      // Try fallback URL
    }
  }
  return null;
}

async function updateBadge(pendingCount) {
  try {
    if (pendingCount > 0) {
      await chrome.action.setBadgeBackgroundColor({ color: '#E60023' });
      await chrome.action.setBadgeText({ text: String(pendingCount) });
    } else {
      await chrome.action.setBadgeText({ text: '' });
    }
  } catch {
    // Ignore badge API errors
  }
}

async function getPendingPins() {
  const data = await chrome.storage.local.get([STORAGE_PENDING_KEY]);
  return Array.isArray(data[STORAGE_PENDING_KEY]) ? data[STORAGE_PENDING_KEY] : [];
}

async function getRecentPins() {
  const data = await chrome.storage.local.get([STORAGE_RECENT_KEY]);
  return Array.isArray(data[STORAGE_RECENT_KEY]) ? data[STORAGE_RECENT_KEY] : [];
}

function estimateQueueBytes(queue) {
  let total = 0;
  for (const item of queue) {
    if (!item) continue;
    total += (typeof item.dataUrl === 'string' ? item.dataUrl.length : 0) + 512;
  }
  return total;
}

async function saveQueueSafely(nextPending, nextRecent) {
  // Never silently discard older user-selected pins — fail explicitly with QUOTA_EXCEEDED
  // so the overlay button prompts the user to open MINE Studio and flush the queue.
  if (nextPending.length > MAX_PENDING || estimateQueueBytes(nextPending) > MAX_QUEUE_BYTES) {
    return { ok: false, count: nextPending.length - 1 };
  }
  try {
    await chrome.storage.local.set({
      [STORAGE_PENDING_KEY]: nextPending,
      [STORAGE_RECENT_KEY]: nextRecent,
    });
    return { ok: true, count: nextPending.length };
  } catch {
    return { ok: false, count: nextPending.length - 1 };
  }
}

async function deliverPendingToOpenMineTabs(preferredTabId = null) {
  return withStorageLock(async () => {
    const pending = await getPendingPins();
    await updateBadge(pending.length);
    if (pending.length === 0) return false;

    const now = Date.now();
    if (inFlightDeliveryUntil > now && preferredTabId !== null && preferredTabId !== inFlightDeliveryTabId) {
      // Another MINE Studio tab is already importing this batch; skip duplicate delivery
      return false;
    }

    let delivered = false;
    try {
      const tabs = await chrome.tabs.query({ url: MINE_TAB_PATTERNS });
      const sorted = [...tabs].sort((a, b) => {
        if (preferredTabId !== null) {
          if (a.id === preferredTabId) return -1;
          if (b.id === preferredTabId) return 1;
        }
        return Number(Boolean(b.active)) - Number(Boolean(a.active));
      });
      for (const tab of sorted) {
        if (typeof tab.id !== 'number') continue;
        try {
          await chrome.tabs.sendMessage(tab.id, {
            type: 'MINE_DELIVER_PINS',
            pins: pending,
          });
          inFlightDeliveryTabId = tab.id;
          inFlightDeliveryUntil = Date.now() + 2500;
          delivered = true;
          break;
        } catch {
          // Content script may still be initializing
        }
      }
    } catch {
      // Ignore query errors
    }
    return delivered;
  });
}

async function isMineTabBridgeAlive(tabId) {
  if (typeof tabId !== 'number') return false;
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'MINE_PING' });
    return Boolean(res && res.ok);
  } catch {
    return false;
  }
}

async function openOrFocusMineTab() {
  try {
    const tabs = await chrome.tabs.query({ url: MINE_TAB_PATTERNS });
    const existing =
      tabs.find((t) => t.active && typeof t.id === 'number') ||
      tabs.find((t) => typeof t.id === 'number');
    if (existing && typeof existing.id === 'number') {
      await chrome.tabs.update(existing.id, { active: true });
      if (typeof existing.windowId === 'number') {
        await chrome.windows.update(existing.windowId, { focused: true });
      }
      const alive = await isMineTabBridgeAlive(existing.id);
      if (alive) {
        await deliverPendingToOpenMineTabs(existing.id);
      } else {
        // Tab was open before extension install/update (no bridge injected yet) — reload so queued pins flush immediately
        await chrome.tabs.reload(existing.id);
      }
      return;
    }
  } catch {
    // Fallback to opening a new tab
  }
  await chrome.tabs.create({ url: MINE_STUDIO_URL });
}

// Auto-heal MINE Studio tabs that were already open before installing/updating the extension
// (Chrome does not auto-inject static content_scripts into preexisting tabs; reload needs no extra permissions)
chrome.runtime.onInstalled.addListener((details) => {
  if (!details || (details.reason !== 'install' && details.reason !== 'update')) return;
  void (async () => {
    try {
      const tabs = await chrome.tabs.query({ url: MINE_TAB_PATTERNS });
      for (const tab of tabs) {
        if (typeof tab.id !== 'number') continue;
        const alive = await isMineTabBridgeAlive(tab.id);
        if (!alive) {
          await chrome.tabs.reload(tab.id).catch(() => {});
        }
      }
    } catch {
      // Ignore query/reload errors
    }
  })();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!sender || sender.id !== chrome.runtime.id) return false;
  if (!message || typeof message.type !== 'string') return false;

  const senderUrl = sender.tab?.url || sender.url || '';
  const isPopup = !sender.tab && senderUrl.startsWith(`chrome-extension://${chrome.runtime.id}/`);

  if (message.type === 'MINE_SAVE_PIN') {
    if (!isAllowedPinterestPageUrl(senderUrl)) {
      sendResponse({ ok: false, error: 'UNAUTHORIZED_SENDER' });
      return false;
    }

    (async () => {
      try {
        const fetched = await fetchImageAsDataUrl(message.imageUrl, message.fallbackUrl);
        if (!fetched) {
          sendResponse({ ok: false, error: 'FETCH_FAILED' });
          return;
        }

        const pinId = `ext-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const title = typeof message.title === 'string' ? message.title.trim().slice(0, 80) : '';
        const aspect =
          typeof fetched.aspect === 'number' && fetched.aspect > 0.2 && fetched.aspect < 4.5
            ? fetched.aspect
            : typeof message.aspect === 'number' && message.aspect > 0.2 && message.aspect < 4.5
            ? message.aspect
            : 0.8;

        const safePinUrl = isAllowedPinterestPageUrl(message.pinUrl) ? message.pinUrl : '';
        const safeThumbUrl = isAllowedPinimgUrl(message.fallbackUrl)
          ? message.fallbackUrl
          : fetched.verifiedThumbUrl;

        const item = {
          id: pinId,
          dataUrl: fetched.dataUrl,
          title,
          aspect,
          sourceUrl: safePinUrl,
          savedAt: new Date().toISOString(),
        };

        const saved = await withStorageLock(async () => {
          const [pending, recent] = await Promise.all([getPendingPins(), getRecentPins()]);
          if (pending.length >= MAX_PENDING) {
            return { ok: false, count: pending.length };
          }
          const nextPending = [...pending, item];
          const nextRecent = [
            {
              id: pinId,
              thumbUrl: safeThumbUrl,
              title,
              savedAt: item.savedAt,
            },
            ...recent.slice(0, MAX_RECENT - 1),
          ];
          return saveQueueSafely(nextPending, nextRecent);
        });

        if (!saved.ok) {
          sendResponse({ ok: false, error: 'QUOTA_EXCEEDED' });
          return;
        }

        const deliveredNow = await deliverPendingToOpenMineTabs();
        sendResponse({
          ok: true,
          id: pinId,
          deliveredNow,
          pendingCount: saved.count,
        });
      } catch {
        sendResponse({ ok: false, error: 'INTERNAL_ERROR' });
      }
    })();
    return true;
  }

  if (message.type === 'MINE_BRIDGE_READY') {
    if (!isAllowedMineStudioUrl(senderUrl)) {
      sendResponse({ ok: false });
      return false;
    }

    (async () => {
      const tabId = sender.tab && typeof sender.tab.id === 'number' ? sender.tab.id : null;
      await deliverPendingToOpenMineTabs(tabId);
      const pending = await getPendingPins();
      sendResponse({ ok: true, pendingCount: pending.length });
    })();
    return true;
  }

  if (message.type === 'MINE_ACK_PINS') {
    if (!isAllowedMineStudioUrl(senderUrl)) {
      sendResponse({ ok: false });
      return false;
    }

    (async () => {
      const remainingCount = await withStorageLock(async () => {
        const ackIds = new Set(Array.isArray(message.ids) ? message.ids : []);
        const pending = await getPendingPins();
        const remaining = pending.filter((p) => !ackIds.has(p.id));
        await chrome.storage.local.set({ [STORAGE_PENDING_KEY]: remaining });
        inFlightDeliveryUntil = 0;
        inFlightDeliveryTabId = null;
        await updateBadge(remaining.length);
        return remaining.length;
      });
      sendResponse({ ok: true, remaining: remainingCount });
    })();
    return true;
  }

  if (message.type === 'MINE_GET_PINTEREST_STATUS') {
    if (!isAllowedPinterestPageUrl(senderUrl)) {
      sendResponse({ ok: false });
      return false;
    }

    (async () => {
      const pending = await getPendingPins();
      sendResponse({ ok: true, pendingCount: pending.length });
    })();
    return true;
  }

  if (message.type === 'MINE_GET_STATUS') {
    if (!isPopup) {
      sendResponse({ ok: false });
      return false;
    }

    (async () => {
      const [pending, recent, tabs] = await Promise.all([
        getPendingPins(),
        getRecentPins(),
        chrome.tabs.query({ url: MINE_TAB_PATTERNS }).catch(() => []),
      ]);
      let mineTabOpen = false;
      for (const tab of tabs) {
        if (typeof tab.id === 'number' && (await isMineTabBridgeAlive(tab.id))) {
          mineTabOpen = true;
          break;
        }
      }
      sendResponse({
        ok: true,
        pendingCount: pending.length,
        recent: recent.filter((r) => r && isAllowedPinimgUrl(r.thumbUrl)),
        mineTabOpen,
      });
    })();
    return true;
  }

  if (message.type === 'MINE_CLEAR_QUEUE') {
    if (!isPopup) {
      sendResponse({ ok: false });
      return false;
    }

    (async () => {
      await withStorageLock(async () => {
        await chrome.storage.local.set({ [STORAGE_PENDING_KEY]: [] });
        await updateBadge(0);
      });
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message.type === 'MINE_OPEN_STUDIO') {
    if (!isPopup && !isAllowedPinterestPageUrl(senderUrl)) {
      sendResponse({ ok: false });
      return false;
    }
    openOrFocusMineTab().then(() => sendResponse({ ok: true }));
    return true;
  }

  return false;
});
