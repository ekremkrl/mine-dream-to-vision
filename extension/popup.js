/* global chrome */
(() => {
  const IS_TR = (navigator.language || '').toLowerCase().startsWith('tr');

  const statusDot = document.getElementById('status-dot');
  const statusText = document.getElementById('status-text');
  const statusHint = document.getElementById('status-hint');
  const queueCard = document.getElementById('queue-card');
  const queueCount = document.getElementById('queue-count');
  const queueLabel = document.getElementById('queue-label');
  const btnClearQueue = document.getElementById('btn-clear-queue');
  const btnOpenStudio = document.getElementById('btn-open-studio');
  const btnOpenPinterest = document.getElementById('btn-open-pinterest');
  const recentSection = document.getElementById('recent-section');
  const recentGrid = document.getElementById('recent-grid');

  if (IS_TR) {
    document.documentElement.lang = 'tr';
    document.title = 'MINE — Pinterest’ten Vizyon Panosuna';
    document.getElementById('lbl-sub').textContent = 'Pinterest → Vizyon Panosu';
    statusText.textContent = 'Durum kontrol ediliyor…';
    statusHint.textContent =
      'Pinterest’te herhangi bir görselin üzerine gel ve “+ MINE’a Ekle” butonuna tıkla.';
    btnClearQueue.textContent = 'Temizle';
    document.getElementById('lbl-open-studio').textContent = 'MINE Stüdyo’yu Aç ↗';
    document.getElementById('lbl-open-pinterest').textContent = 'Pinterest’te İlham Ara ↗';
    document.getElementById('lbl-recent').textContent = 'Son Eklenenler';
    document.getElementById('lbl-privacy').textContent = 'Cihaz içi · Çerezsiz · Üyeliksiz';
    const privLink = document.getElementById('lbl-privacy-link');
    if (privLink) {
      privLink.textContent = 'Gizlilik';
      privLink.href = 'https://visionbymine.com/privacy.html#tr';
    }
  }

  function renderStatus(res) {
    if (!res || !res.ok) return;

    if (res.mineTabOpen) {
      statusDot.classList.add('online');
      statusText.textContent = IS_TR
        ? 'MINE Stüdyo açık — görseller anında düşer'
        : 'MINE Studio is open — instant sync active';
    } else {
      statusDot.classList.remove('online');
      statusText.textContent = IS_TR
        ? 'Kuyruk modu aktif — Stüdyo açılınca aktarılır'
        : 'Queue mode active — syncs when Studio opens';
    }

    const pending = Number(res.pendingCount) || 0;
    if (pending > 0) {
      queueCard.classList.remove('hidden');
      queueCount.textContent = String(pending);
      queueLabel.textContent = IS_TR
        ? 'görsel MINE panona aktarılmayı bekliyor'
        : pending === 1
        ? 'photo queued for your MINE board'
        : 'photos queued for your MINE board';
    } else {
      queueCard.classList.add('hidden');
    }

    const recent = Array.isArray(res.recent) ? res.recent.slice(0, 6) : [];
    recentGrid.innerHTML = '';
    if (recent.length > 0) {
      recentSection.classList.remove('hidden');
      for (const item of recent) {
        if (!item || typeof item.thumbUrl !== 'string') continue;
        try {
          const u = new URL(item.thumbUrl);
          const h = u.hostname.toLowerCase();
          if (u.protocol !== 'https:' || !(h === 'pinimg.com' || h.endsWith('.pinimg.com'))) continue;
        } catch {
          continue;
        }
        const img = document.createElement('img');
        img.className = 'recent-thumb';
        img.src = item.thumbUrl;
        img.alt = item.title || 'Pinterest pin';
        img.referrerPolicy = 'no-referrer';
        img.loading = 'lazy';
        recentGrid.appendChild(img);
      }
    } else {
      recentSection.classList.add('hidden');
    }
  }

  function refresh() {
    chrome.runtime.sendMessage({ type: 'MINE_GET_STATUS' }, (res) => {
      if (chrome.runtime.lastError) return;
      renderStatus(res);
    });
  }

  btnOpenStudio.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'MINE_OPEN_STUDIO' }, () => {
      window.close();
    });
  });

  btnOpenPinterest.addEventListener('click', () => {
    chrome.tabs.create({
      url: 'https://www.pinterest.com/search/pins/?q=vision+board+aesthetic',
    });
    window.close();
  });

  btnClearQueue.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'MINE_CLEAR_QUEUE' }, () => {
      refresh();
    });
  });

  refresh();
})();
