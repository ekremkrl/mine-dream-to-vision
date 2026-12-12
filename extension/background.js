const MINE_STUDIO_URL = 'https://ekremkrl.github.io/mine-dream-to-vision/';
const MINE_TAB_PATTERNS = [
  'https://ekremkrl.github.io/mine-dream-to-vision/*',
  'http://localhost:*/*',
];
const STORAGE_PENDING_KEY = 'minePendingPins';
const STORAGE_RECENT_KEY = 'mineRecentPins';
const MAX_PENDING = 40;
const MAX_RECENT = 12;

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

async function fetchImageAsDataUrl(primaryUrl, fallbackUrl) {
  const candidates = [primaryUrl, fallbackUrl].filter(
    (u) => typeof u === 'string' && /^https:\/\/[a-z0-9.-]*pinimg\.com\//i.test(u)
  );
  for (const url of candidates) {
    try {
      const res = await fetch(url, { credentials: 'omit' });
      if (!res.ok) continue;
      const blob = await res.blob();
      if (!blob.type.startsWith('image/') || blob.size > 12 * 1024 * 1024) continue;
      const buf = await blob.arrayBuffer();
      const b64 = arrayBufferToBase64(buf);
      return `data:${blob.type};base64,${b64}`;
    } catch {
      // Try fallback URL
    }
  }
  return '';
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

async function deliverPendingToOpenMineTabs() {
  const pending = await getPendingPins();
  await updateBadge(pending.length);
  if (pending.length === 0) return false;

  let delivered = false;
  try {
    const tabs = await chrome.tabs.query({ url: MINE_TAB_PATTERNS });
    for (const tab of tabs) {
      if (typeof tab.id !== 'number') continue;
      try {
        await chrome.tabs.sendMessage(tab.id, {
          type: 'MINE_DELIVER_PINS',
          pins: pending,
        });
        delivered = true;
        break; // Deliver to one active MINE tab to prevent duplicates across multiple tabs
      } catch {
        // Content script may still be initializing
      }
    }
  } catch {
    // Ignore query errors
  }
  return delivered;
}

async function openOrFocusMineTab() {
  try {
    const tabs = await chrome.tabs.query({ url: MINE_TAB_PATTERNS });
    const existing = tabs.find((t) => typeof t.id === 'number');
    if (existing && typeof existing.id === 'number') {
      await chrome.tabs.update(existing.id, { active: true });
      if (typeof existing.windowId === 'number') {
        await chrome.windows.update(existing.windowId, { focused: true });
      }
      return;
    }
  } catch {
    // Fallback to opening a new tab
  }
  await chrome.tabs.create({ url: MINE_STUDIO_URL });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  if (message.type === 'MINE_SAVE_PIN') {
    (async () => {
      const dataUrl = await fetchImageAsDataUrl(message.imageUrl, message.fallbackUrl);
      const pinId = `ext-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const title = typeof message.title === 'string' ? message.title.trim().slice(0, 80) : '';
      const aspect =
        typeof message.aspect === 'number' && message.aspect > 0.2 && message.aspect < 4.5
          ? message.aspect
          : 0.8;

      if (!dataUrl) {
        sendResponse({ ok: false, error: 'FETCH_FAILED' });
        return;
      }

      const item = {
        id: pinId,
        dataUrl,
        title,
        aspect,
        sourceUrl: typeof message.pinUrl === 'string' ? message.pinUrl : '',
        savedAt: new Date().toISOString(),
      };

      const pending = await getPendingPins();
      const nextPending = [...pending.slice(-(MAX_PENDING - 1)), item];
      const recent = await getRecentPins();
      const nextRecent = [
        {
          id: pinId,
          thumbUrl: typeof message.fallbackUrl === 'string' ? message.fallbackUrl : message.imageUrl,
          title,
          savedAt: item.savedAt,
        },
        ...recent.slice(0, MAX_RECENT - 1),
      ];

      await chrome.storage.local.set({
        [STORAGE_PENDING_KEY]: nextPending,
        [STORAGE_RECENT_KEY]: nextRecent,
      });

      const deliveredNow = await deliverPendingToOpenMineTabs();
      sendResponse({
        ok: true,
        id: pinId,
        deliveredNow,
        pendingCount: nextPending.length,
      });
    })();
    return true;
  }

  if (message.type === 'MINE_BRIDGE_READY') {
    (async () => {
      const pending = await getPendingPins();
      await updateBadge(pending.length);
      if (pending.length > 0 && sender.tab && typeof sender.tab.id === 'number') {
        try {
          await chrome.tabs.sendMessage(sender.tab.id, {
            type: 'MINE_DELIVER_PINS',
            pins: pending,
          });
        } catch {
          // Ignore transient send failures
        }
      }
      sendResponse({ ok: true, pendingCount: pending.length });
    })();
    return true;
  }

  if (message.type === 'MINE_ACK_PINS') {
    (async () => {
      const ackIds = new Set(Array.isArray(message.ids) ? message.ids : []);
      const pending = await getPendingPins();
      const remaining = pending.filter((p) => !ackIds.has(p.id));
      await chrome.storage.local.set({ [STORAGE_PENDING_KEY]: remaining });
      await updateBadge(remaining.length);
      sendResponse({ ok: true, remaining: remaining.length });
    })();
    return true;
  }

  if (message.type === 'MINE_GET_STATUS') {
    (async () => {
      const [pending, recent, tabs] = await Promise.all([
        getPendingPins(),
        getRecentPins(),
        chrome.tabs.query({ url: MINE_TAB_PATTERNS }).catch(() => []),
      ]);
      sendResponse({
        ok: true,
        pendingCount: pending.length,
        recent,
        mineTabOpen: tabs.length > 0,
      });
    })();
    return true;
  }

  if (message.type === 'MINE_CLEAR_QUEUE') {
    (async () => {
      await chrome.storage.local.set({ [STORAGE_PENDING_KEY]: [] });
      await updateBadge(0);
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message.type === 'MINE_OPEN_STUDIO') {
    openOrFocusMineTab().then(() => sendResponse({ ok: true }));
    return true;
  }

  return false;
});
