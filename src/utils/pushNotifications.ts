import { LAUNCH_CONFIG } from '../config/launch.ts';
import type { Language } from '../types/board.ts';
import { trackFunnelEvent } from './telemetry.ts';

export type PushRitualMode = 'off' | 'weekly' | 'daily';

export interface PushPreferences {
  enabled: boolean;
  dailyAstrology: boolean;
  lunarCycles: boolean;
  monthlyStart: boolean;
  visionRitual: PushRitualMode;
  capsuleUnlock: boolean;
  preferredHour: number; // 7..22
}

export interface PushProfileContext {
  lang: Language;
  sunSign?: string;
  risingSign?: string;
  capsuleUnlockDate?: string; // YYYY-MM-DD
}

export type PushSupportState =
  | 'supported'
  | 'ios-needs-pwa'
  | 'denied'
  | 'unsupported'
  | 'unconfigured';

export interface PushActionResult {
  ok: boolean;
  /** For disableWebPush: true when remote KV record deletion was verified with HTTP 2xx, false if network/server failed. */
  serverDeleted?: boolean;
  reason?:
    | 'UNCONFIGURED'
    | 'SERVER_NOT_READY'
    | 'UNSUPPORTED'
    | 'IOS_NEEDS_PWA'
    | 'PERMISSION_DENIED'
    | 'NETWORK_ERROR'
    | 'NO_ACTIVE_SUBSCRIPTION';
}

const PUSH_PREFS_KEY = 'mine_push_prefs_v1';
const PUSH_MANAGE_TOKEN_KEY = 'mine_push_token_v1';

export function getOrCreatePushManageToken(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem(PUSH_MANAGE_TOKEN_KEY);
      if (existing && existing.length >= 24) return existing;
    }
  } catch {
    // Fall through to ephemeral token generation
  }
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PUSH_MANAGE_TOKEN_KEY, token);
    }
  } catch {
    // Ignore restricted storage
  }
  return token;
}

export const DEFAULT_PUSH_PREFS: PushPreferences = {
  enabled: false,
  dailyAstrology: true,
  lunarCycles: true,
  monthlyStart: true,
  visionRitual: 'weekly',
  capsuleUnlock: true,
  preferredHour: 9,
};

export function loadPushPreferences(): PushPreferences {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_PUSH_PREFS };
    const raw = localStorage.getItem(PUSH_PREFS_KEY);
    if (!raw) return { ...DEFAULT_PUSH_PREFS };
    const parsed = JSON.parse(raw) as Partial<PushPreferences>;
    const ritual: PushRitualMode =
      parsed.visionRitual === 'off' || parsed.visionRitual === 'weekly' || parsed.visionRitual === 'daily'
        ? parsed.visionRitual
        : 'weekly';
    const hourNum = Number(parsed.preferredHour);
    return {
      enabled: Boolean(parsed.enabled),
      dailyAstrology: parsed.dailyAstrology !== false,
      lunarCycles: parsed.lunarCycles !== false,
      monthlyStart: parsed.monthlyStart !== false,
      visionRitual: ritual,
      capsuleUnlock: parsed.capsuleUnlock !== false,
      preferredHour: Number.isFinite(hourNum) ? Math.max(7, Math.min(22, Math.round(hourNum))) : 9,
    };
  } catch {
    return { ...DEFAULT_PUSH_PREFS };
  }
}

export function savePushPreferences(prefs: PushPreferences): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PUSH_PREFS_KEY, JSON.stringify(prefs));
    }
  } catch {
    // Ignore storage quota errors
  }
}

const PUSH_ASTRO_CACHE_KEY = 'mine_push_astro_signs_v1';

export function savePushAstroSigns(sunSign?: string, risingSign?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!sunSign && !risingSign) {
      localStorage.removeItem(PUSH_ASTRO_CACHE_KEY);
      return;
    }
    localStorage.setItem(PUSH_ASTRO_CACHE_KEY, JSON.stringify({ sunSign, risingSign }));
  } catch {
    // Ignore storage errors
  }
}

export function loadPushAstroSigns(): { sunSign?: string; risingSign?: string } {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(PUSH_ASTRO_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { sunSign?: string; risingSign?: string };
    return {
      sunSign: typeof parsed.sunSign === 'string' ? parsed.sunSign : undefined,
      risingSign: typeof parsed.risingSign === 'string' ? parsed.risingSign : undefined,
    };
  } catch {
    return {};
  }
}

export function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function detectPushSupportState(): PushSupportState {
  if (!LAUNCH_CONFIG.edgeProxyUrl) return 'unconfigured';
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'unsupported';

  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

  if (isIos && !isStandalone) {
    return 'ios-needs-pwa';
  }

  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }

  if (Notification.permission === 'denied') {
    return 'denied';
  }

  return 'supported';
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buf = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function buildPushSubscribePayload(
  subscriptionJson: PushSubscriptionJSON,
  prefs: PushPreferences,
  profile: PushProfileContext,
  tz = getBrowserTimeZone(),
  manageToken?: string
): Record<string, unknown> {
  return {
    subscription: {
      endpoint: subscriptionJson.endpoint,
      keys: subscriptionJson.keys,
    },
    lang: profile.lang,
    tz,
    preferredHour: prefs.preferredHour,
    prefs: {
      dailyAstrology: prefs.dailyAstrology,
      lunarCycles: prefs.lunarCycles,
      monthlyStart: prefs.monthlyStart,
      visionRitual: prefs.visionRitual,
      capsuleUnlock: prefs.capsuleUnlock,
    },
    ...(profile.sunSign ? { sunSign: profile.sunSign } : {}),
    ...(profile.risingSign ? { risingSign: profile.risingSign } : {}),
    ...(profile.capsuleUnlockDate ? { capsuleUnlockDate: profile.capsuleUnlockDate } : {}),
    ...(manageToken ? { manageToken } : {}),
  };
}

let cachedVapidStatus: { checkedAt: number; configured: boolean; publicKey: string } | null = null;

export async function fetchVapidPublicKey(forceRefresh = false): Promise<{
  configured: boolean;
  publicKey: string;
}> {
  const edgeBase = LAUNCH_CONFIG.edgeProxyUrl;
  if (!edgeBase) return { configured: false, publicKey: '' };
  if (!forceRefresh && cachedVapidStatus && Date.now() - cachedVapidStatus.checkedAt < 120_000) {
    return { configured: cachedVapidStatus.configured, publicKey: cachedVapidStatus.publicKey };
  }
  try {
    const res = await fetch(`${edgeBase}/push/vapid-public-key`, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { configured: false, publicKey: '' };
    const data = (await res.json()) as { configured?: boolean; publicKey?: string };
    const result = {
      configured: Boolean(data.configured && data.publicKey),
      publicKey: typeof data.publicKey === 'string' ? data.publicKey : '',
    };
    cachedVapidStatus = { checkedAt: Date.now(), ...result };
    return result;
  } catch {
    return { configured: false, publicKey: '' };
  }
}

async function getReadyServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (!existing) {
      await navigator.serviceWorker.register('./sw.js');
    }
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  const reg = await getReadyServiceWorker();
  if (!reg || !reg.pushManager) return null;
  try {
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function enableWebPush(
  prefs: PushPreferences,
  profile: PushProfileContext
): Promise<PushActionResult> {
  const support = detectPushSupportState();
  if (support === 'unconfigured') return { ok: false, reason: 'UNCONFIGURED' };
  if (support === 'ios-needs-pwa') return { ok: false, reason: 'IOS_NEEDS_PWA' };
  if (support === 'denied') return { ok: false, reason: 'PERMISSION_DENIED' };
  if (support === 'unsupported') return { ok: false, reason: 'UNSUPPORTED' };

  const vapid = await fetchVapidPublicKey(true);
  if (!vapid.configured || !vapid.publicKey) {
    return { ok: false, reason: 'SERVER_NOT_READY' };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return { ok: false, reason: 'PERMISSION_DENIED' };
  }

  const reg = await getReadyServiceWorker();
  if (!reg || !reg.pushManager) {
    return { ok: false, reason: 'UNSUPPORTED' };
  }

  try {
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
      });
    }
    const nextPrefs: PushPreferences = { ...prefs, enabled: true };
    const manageToken = getOrCreatePushManageToken();
    const payload = buildPushSubscribePayload(sub.toJSON(), nextPrefs, profile, getBrowserTimeZone(), manageToken);
    const res = await fetch(`${LAUNCH_CONFIG.edgeProxyUrl}/push/subscribe`, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return { ok: false, reason: res.status === 503 ? 'SERVER_NOT_READY' : 'NETWORK_ERROR' };
    }
    savePushPreferences(nextPrefs);
    trackFunnelEvent('push_enabled', {
      dailyAstrology: nextPrefs.dailyAstrology ? 1 : 0,
      lunarCycles: nextPrefs.lunarCycles ? 1 : 0,
      monthlyStart: nextPrefs.monthlyStart ? 1 : 0,
      visionRitual: nextPrefs.visionRitual,
      capsuleUnlock: nextPrefs.capsuleUnlock ? 1 : 0,
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: 'NETWORK_ERROR' };
  }
}

export async function syncPushSubscriptionIfActive(
  profile: PushProfileContext,
  prefsOverride?: PushPreferences
): Promise<boolean> {
  const edgeBase = LAUNCH_CONFIG.edgeProxyUrl;
  if (!edgeBase) return false;
  const prefs = prefsOverride ?? loadPushPreferences();
  if (!prefs.enabled) return false;
  const sub = await getActivePushSubscription();
  if (!sub) return false;

  try {
    const manageToken = getOrCreatePushManageToken();
    const payload = buildPushSubscribePayload(sub.toJSON(), prefs, profile, getBrowserTimeZone(), manageToken);
    const res = await fetch(`${edgeBase}/push/subscribe`, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      savePushPreferences(prefs);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function disableWebPush(): Promise<PushActionResult> {
  const prev = loadPushPreferences();
  const next: PushPreferences = { ...prev, enabled: false };
  savePushPreferences(next);

  const sub = await getActivePushSubscription();
  let serverDeleted = true;
  if (sub) {
    const endpoint = sub.endpoint;
    const manageToken = getOrCreatePushManageToken();
    try {
      await sub.unsubscribe();
    } catch {
      // Continue clearing server record even if browser unsubscribe fails
    }
    if (LAUNCH_CONFIG.edgeProxyUrl && endpoint) {
      serverDeleted = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch(`${LAUNCH_CONFIG.edgeProxyUrl}/push/unsubscribe`, {
            method: 'POST',
            mode: 'cors',
            credentials: 'omit',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint, manageToken }),
          });
          if (res.ok || res.status === 404) {
            serverDeleted = true;
            break;
          }
          if (res.status >= 400 && res.status < 500) {
            // Non-retryable client rejection
            break;
          }
        } catch {
          // Transient network failure — retry once
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 600));
        }
      }
    }
  }
  return { ok: true, serverDeleted };
}

export async function sendTestWebPush(lang: Language): Promise<PushActionResult> {
  const edgeBase = LAUNCH_CONFIG.edgeProxyUrl;
  if (!edgeBase) return { ok: false, reason: 'UNCONFIGURED' };
  const sub = await getActivePushSubscription();
  if (!sub) return { ok: false, reason: 'NO_ACTIVE_SUBSCRIPTION' };

  try {
    const res = await fetch(`${edgeBase}/push/test`, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        lang,
        manageToken: getOrCreatePushManageToken(),
      }),
    });
    if (!res.ok) {
      return { ok: false, reason: res.status === 503 ? 'SERVER_NOT_READY' : 'NETWORK_ERROR' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'NETWORK_ERROR' };
  }
}
