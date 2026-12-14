/* global chrome */
(() => {
  // Expose installed marker so MINE Studio knows the Chrome Extension is active
  document.documentElement.dataset.mineExtension = '1.0.5';

  function sendMessageSafe(payload) {
    try {
      chrome.runtime.sendMessage(payload, () => {
        // Consume lastError silently if service worker is waking up
        void chrome.runtime.lastError;
      });
    } catch {
      // Ignore invalidated extension context after live reload/update
    }
  }

  function deliverToWebApp(pins) {
    if (!Array.isArray(pins) || pins.length === 0) return;
    window.postMessage(
      {
        source: 'mine-chrome-extension',
        type: 'ADD_PINS',
        pins,
      },
      window.location.origin
    );
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === 'MINE_PING') {
      sendResponse({ ok: true, bridge: true });
      return false;
    }
    if (message && message.type === 'MINE_DELIVER_PINS' && Array.isArray(message.pins)) {
      deliverToWebApp(message.pins);
      sendResponse({ ok: true });
    }
    return false;
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.source !== 'mine-web-app') return;

    if (data.type === 'ACK_PINS' && Array.isArray(data.ids) && data.ids.length > 0) {
      sendMessageSafe({ type: 'MINE_ACK_PINS', ids: data.ids });
    } else if (data.type === 'REQUEST_PENDING_PINS') {
      sendMessageSafe({ type: 'MINE_BRIDGE_READY' });
    }
  });

  // Notify service worker once MINE mounts so any queued pins flow straight onto the board
  sendMessageSafe({ type: 'MINE_BRIDGE_READY' });
})();
