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
  let scanScheduled = false;
  let sessionDeliveredCount = 0;
  let pulseTimer = null;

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

  function hideDock() {
    const dock = document.getElementById('mine-ext-dock');
    if (dock) {
      dock.classList.remove('visible', 'is-pulse');
    }
  }

  function showDock(options) {
    const mode = options && options.mode ? options.mode : 'queued';
    const count = Math.max(1, Number(options && options.count) || 1);

    let dock = document.getElementById('mine-ext-dock');
    if (!dock) {
      dock = document.createElement('div');
      dock.id = 'mine-ext-dock';
      dock.className = 'mine-ext-dock';
      dock.setAttribute('role', 'status');
      dock.setAttribute('aria-live', 'polite');
      document.body.appendChild(dock);
    }

    let msg;
    let ctaLabel;
    if (mode === 'delivered') {
      msg = IS_TR
        ? `${count} görsel MINE panona eklendi`
        : count === 1
        ? '1 photo added to your MINE board'
        : `${count} photos added to your MINE board`;
      ctaLabel = IS_TR ? 'Panoda Gör ↗' : 'View Board ↗';
    } else if (mode === 'full') {
      msg = IS_TR
        ? `Kuyruk dolu (${count}) — aktarmak için MINE’ı aç`
        : `Queue full (${count}) — open MINE to import`;
      ctaLabel = IS_TR ? 'MINE Panonu Aç ↗' : 'Open MINE Board ↗';
    } else {
      msg = IS_TR
        ? `${count} görsel MINE kuyruğunda bekliyor`
        : count === 1
        ? '1 photo queued for your MINE board'
        : `${count} photos queued for your MINE board`;
      ctaLabel = IS_TR ? 'MINE Panonu Aç ↗' : 'Open MINE Board ↗';
    }

    dock.textContent = '';

    const dot = document.createElement('span');
    dot.className = `mine-ext-toast-dot${mode === 'full' ? ' is-warn' : ''}`;

    const textWrap = document.createElement('span');
    textWrap.className = 'mine-ext-dock-text';
    textWrap.textContent = msg;

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'mine-ext-toast-open';
    openBtn.textContent = ctaLabel;
    openBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sessionDeliveredCount = 0;
      hideDock();
      sendMessageSafe({ type: 'MINE_OPEN_STUDIO' });
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'mine-ext-dock-close';
    closeBtn.title = IS_TR ? 'Kapat' : 'Dismiss';
    closeBtn.setAttribute('aria-label', IS_TR ? 'Kapat' : 'Dismiss');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideDock();
    });

    dock.append(dot, textWrap, openBtn, closeBtn);
    dock.classList.add('visible');
    dock.classList.remove('is-pulse');
    void dock.offsetWidth;
    dock.classList.add('is-pulse');
    if (pulseTimer) clearTimeout(pulseTimer);
    pulseTimer = setTimeout(() => {
      dock.classList.remove('is-pulse');
    }, 360);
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
            if (isQuotaFull) {
              showDock({ mode: 'full', count: 12 });
            }
            return;
          }

          btn.dataset.state = 'added';
          btn.classList.add('is-added');
          labelEl.textContent = LABEL_ADDED;
          if (res.deliveredNow) {
            sessionDeliveredCount += 1;
            showDock({ mode: 'delivered', count: sessionDeliveredCount });
          } else {
            showDock({ mode: 'queued', count: Number(res.pendingCount) || 1 });
          }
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

  // If pins are already queued from an earlier Pinterest page, surface the dock immediately
  sendMessageSafe({ type: 'MINE_GET_PINTEREST_STATUS' }, (res, err) => {
    if (!err && res && res.ok && Number(res.pendingCount) > 0) {
      showDock({ mode: 'queued', count: Number(res.pendingCount) });
    }
  });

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
