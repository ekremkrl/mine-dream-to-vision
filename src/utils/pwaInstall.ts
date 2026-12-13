/**
 * Cross-platform PWA Direct Install helper (Android Rich Install, iOS Safari Add to Home Screen,
 * Desktop Chrome/Edge install, and Instagram/TikTok/WhatsApp in-app browser detection).
 * Zero external dependencies and zero extensionless runtime imports so node --test can test it directly.
 */

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export type InstallPlatform = 'ios-safari' | 'ios-other' | 'android' | 'desktop';

export interface InstallPlatformInfo {
  platform: InstallPlatform;
  isStandalone: boolean;
  isInAppBrowser: boolean;
  isMobileDevice: boolean;
  isSafariDesktop: boolean;
}

const DISMISS_STORAGE_KEY = 'mine_install_banner_dismissed_v1';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const IN_APP_UA_RE =
  /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Musical_ly|BytedanceWebview|TikTok|Line\/|Twitter|Snapchat|MicroMessenger|WhatsApp/i;

/**
 * Pure platform detection suitable for both browser runtime and unit tests.
 */
export function detectInstallPlatform(
  userAgent: string,
  maxTouchPoints: number,
  isStandalone: boolean
): InstallPlatformInfo {
  const ua = userAgent || '';
  const isInAppBrowser = IN_APP_UA_RE.test(ua);
  const isIosUa = /iPhone|iPad|iPod/i.test(ua);
  const isIpadDesktopUa = /Macintosh/i.test(ua) && maxTouchPoints > 1;
  const isIos = isIosUa || isIpadDesktopUa;
  const isAndroid = /Android/i.test(ua);

  // On iOS, CriOS = Chrome, FxiOS = Firefox, EdgiOS = Edge, OPiOS = Opera
  const isIosThirdPartyBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
  const isIosSafari = isIos && !isIosThirdPartyBrowser && !isInAppBrowser && /Safari/i.test(ua);

  const isSafariDesktop =
    !isIos &&
    !isAndroid &&
    /Safari/i.test(ua) &&
    !/Chrome|Chromium|Edg\/|OPR\/|Brave|Firefox/i.test(ua);

  let platform: InstallPlatform = 'desktop';
  if (isIos) {
    platform = isIosSafari ? 'ios-safari' : 'ios-other';
  } else if (isAndroid) {
    platform = 'android';
  }

  return {
    platform,
    isStandalone,
    isInAppBrowser,
    isMobileDevice: isIos || isAndroid,
    isSafariDesktop,
  };
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
      return true;
    }
    if (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) {
      return true;
    }
    if ((window.navigator as { standalone?: boolean }).standalone === true) {
      return true;
    }
    if (typeof document !== 'undefined' && document.referrer.startsWith('android-app://')) {
      return true;
    }
  } catch {
    // Ignore restricted environments
  }
  return false;
}

export function getBrowserInstallInfo(): InstallPlatformInfo {
  if (typeof navigator === 'undefined') {
    return {
      platform: 'desktop',
      isStandalone: false,
      isInAppBrowser: false,
      isMobileDevice: false,
      isSafariDesktop: false,
    };
  }
  return detectInstallPlatform(
    navigator.userAgent || '',
    navigator.maxTouchPoints || 0,
    isRunningStandalone()
  );
}

export function isInstallBannerDismissed(nowMs = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return nowMs - ts < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export function dismissInstallBanner(nowMs = Date.now()): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, String(nowMs));
  } catch {
    // Ignore private mode / quota
  }
}
