import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';

// Clickjacking guard until the host can send frame-ancestors / X-Frame-Options headers:
// when another site frames MINE, hide the page and try to move it to the top window.
if (typeof window !== 'undefined' && window.top !== window.self) {
  let sameOrigin = false;
  try {
    sameOrigin = window.top!.location.origin === window.location.origin;
  } catch {
    sameOrigin = false;
  }
  if (!sameOrigin) {
    document.documentElement.style.display = 'none';
    try {
      window.top!.location.href = window.location.href;
    } catch {
      // Top navigation blocked: the page simply stays hidden inside the foreign frame
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      const key = 'mine_preload_reload_ts';
      const last = Number(sessionStorage.getItem(key) || '0');
      const now = Date.now();
      if (!Number.isFinite(last) || now - last > 20_000) {
        sessionStorage.setItem(key, String(now));
        sessionStorage.setItem('mine_restore_tab_once_v1', '1');
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      // Ignore storage errors in restricted private browsing modes
    }
  });
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  let hadControllerAtBoot = Boolean(navigator.serviceWorker.controller);
  let swReloadQueued = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadControllerAtBoot) {
      hadControllerAtBoot = true;
      return;
    }
    if (swReloadQueued) return;
    try {
      const key = 'mine_sw_controller_reload_ts';
      const last = Number(sessionStorage.getItem(key) || '0');
      const now = Date.now();
      if (!Number.isFinite(last) || now - last > 20_000) {
        swReloadQueued = true;
        sessionStorage.setItem(key, String(now));
        sessionStorage.setItem('mine_restore_tab_once_v1', '1');
        window.location.reload();
      }
    } catch {
      // Ignore storage errors in restricted private browsing modes
    }
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}

if (navigator.storage && typeof navigator.storage.persist === 'function') {
  navigator.storage.persist().catch(() => {});
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
