/* global chrome */
(() => {
  const IS_TR = (navigator.language || '').toLowerCase().startsWith('tr');
  const LABEL_ADD = IS_TR ? "MINE'a Ekle" : 'Add to MINE';
  const LABEL_SAVING = IS_TR ? 'Ekleniyor…' : 'Saving…';
  const LABEL_ADDED = IS_TR ? 'Eklendi ✓' : 'Added ✓';
  const LABEL_RETRY = IS_TR ? 'Tekrar Dene' : 'Retry';
  const LABEL_FULL = IS_TR ? "MINE'ı Aç" : 'Open MINE';

  const PIN_IMG_SELECTOR = 'img[src*="pinimg.com"]';
  const BUTTON_CLASS = 'mine-ext-save-btn';

  // Track images already wired with a one-time load listener so MutationObserver never piles up duplicates
  const observedImgs = new WeakSet();
  let toastTimer = null;
  let scanScheduled = false;

  function sendMessageSafe(payload, cb) {
    try {
      chrome.runtime.sendMessage(payload, (res) => {
        if (cb) cb(res, chrome.runtime.lastError || null);
      });
    } catch {
      if (cb) cb(null, new Error('CONTEXT_INVALIDATED'));
    }
  }

  function upgradePinImageUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    return rawUrl.replace(/\/(170x|236x|474x|564x)\//i, '/736x/');
  }

  function showToast(deliveredNow) {
    let toast = document.getElementById('mine-ext-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'mine-ext-toast';
      toast.className = 'mine-ext-toast';
      document.body.appendChild(toast);
    }

    const msg = deliveredNow
      ? IS_TR
        ? 'MINE panona anında eklendi!'
        : 'Added straight to your MINE board!'
      : IS_TR
      ? 'MINE kuyruğuna eklendi — Stüdyo açılınca panona düşer.'
      : 'Queued for MINE — opens right onto your board.';

    toast.innerHTML = '';
    const dot = document.createElement('span');
    dot.className = 'mine-ext-toast-dot';
    const text = document.createElement('span');
    text.textContent = msg;
    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'mine-ext-toast-open';
    openBtn.textContent = IS_TR ? "MINE'ı Aç ↗" : 'Open MINE ↗';
    openBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sendMessageSafe({ type: 'MINE_OPEN_STUDIO' });
    });

    toast.append(dot, text, openBtn);
    toast.classList.add('visible');

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('visible');
    }, 3400);
  }

  function findPinHostContainer(img) {
    const rect = img.getBoundingClientRect();
    if (rect.width < 110 || rect.height < 110) return null;
    if (/\/75x75_RS\/|\/30x30_RS\/|\/140x140_RS\//i.test(img.src)) return null;

    return (
      img.closest('[data-test-id="pinWrapper"]') ||
      img.closest('[data-test-id="pin"]') ||
      img.closest('[data-test-id="closeup-image"]') ||
      img.closest('div[role="listitem"]') ||
      img.parentElement
    );
  }

  function extractPinUrl(host) {
    const link = host.querySelector('a[href*="/pin/"]');
    if (link && link.href) return link.href;
    if (window.location.pathname.includes('/pin/')) return window.location.href;
    return window.location.origin + '/';
  }

  function attachSaveButton(img) {
    const host = findPinHostContainer(img);
    if (!host) return;
    if (host.querySelector(`:scope > .${BUTTON_CLASS}`)) return;

    const computedPos = window.getComputedStyle(host).position;
    if (computedPos === 'static') {
      host.style.position = 'relative';
    }
    host.classList.add('mine-ext-pin-host');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = BUTTON_CLASS;
    btn.title = LABEL_ADD;
    const markEl = document.createElement('span');
    markEl.className = 'mine-ext-btn-mark';
    markEl.setAttribute('aria-hidden', 'true');
    markEl.textContent = '+';
    const labelEl = document.createElement('span');
    labelEl.className = 'mine-ext-btn-label';
    labelEl.textContent = LABEL_ADD;
    btn.append(markEl, labelEl);

    const handleSave = (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (btn.dataset.state === 'full') {
        sendMessageSafe({ type: 'MINE_OPEN_STUDIO' });
        return;
      }

      if (btn.dataset.state === 'saving') return;
      btn.dataset.state = 'saving';
      btn.classList.add('is-saving');
      btn.classList.remove('is-added', 'is-error');
      labelEl.textContent = LABEL_SAVING;

      const rawSrc = img.currentSrc || img.src;
      const imageUrl = upgradePinImageUrl(rawSrc);
      const natW = img.naturalWidth || img.clientWidth || 400;
      const natH = img.naturalHeight || img.clientHeight || 500;
      const aspect = natW / Math.max(1, natH);
      const altText = (img.alt || '').replace(/^This contains an image of:\s*/i, '').trim();

      sendMessageSafe(
        {
          type: 'MINE_SAVE_PIN',
          imageUrl,
          fallbackUrl: rawSrc,
          title: altText,
          aspect,
          pinUrl: extractPinUrl(host),
        },
        (res, err) => {
          btn.classList.remove('is-saving');
          if (err || !res || !res.ok) {
            const isQuotaFull = Boolean(res && res.error === 'QUOTA_EXCEEDED');
            btn.dataset.state = isQuotaFull ? 'full' : 'error';
            btn.classList.add('is-error');
            labelEl.textContent = isQuotaFull ? LABEL_FULL : LABEL_RETRY;
            return;
          }

          btn.dataset.state = 'added';
          btn.classList.add('is-added');
          labelEl.textContent = LABEL_ADDED;
          showToast(Boolean(res.deliveredNow));
        }
      );
    };

    btn.addEventListener('click', handleSave, true);
    btn.addEventListener(
      'mousedown',
      (e) => {
        e.stopPropagation();
      },
      true
    );

    host.appendChild(btn);
  }

  function scanPins() {
    scanScheduled = false;
    const imgs = document.querySelectorAll(PIN_IMG_SELECTOR);
    for (const img of imgs) {
      if (img.complete) {
        attachSaveButton(img);
      } else if (!observedImgs.has(img)) {
        observedImgs.add(img);
        img.addEventListener('load', () => attachSaveButton(img), { once: true });
      }
    }
  }

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    window.requestAnimationFrame(scanPins);
  }

  scanPins();

  const observer = new MutationObserver(() => scheduleScan());
  observer.observe(document.body, { childList: true, subtree: true });

  document.addEventListener(
    'mouseover',
    (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      const img = target.matches(PIN_IMG_SELECTOR)
        ? target
        : target.closest('[data-test-id="pinWrapper"], [data-test-id="pin"]')?.querySelector(PIN_IMG_SELECTOR);
      if (img instanceof HTMLImageElement) {
        attachSaveButton(img);
      }
    },
    true
  );
})();
