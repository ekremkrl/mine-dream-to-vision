import { LAUNCH_CONFIG } from '../config/launch.ts';

/**
 * Cookie-free, zero-PII, GDPR/KVKK-compliant product telemetry for MINE — Dream to Vision.
 * - Always stores anonymous aggregate event counters locally in localStorage (`mine_funnel_v1`).
 * - When `VITE_POSTHOG_KEY` is configured at build time, forwards zero-cookie anonymous events
 *   to PostHog Cloud EU (`https://eu.i.posthog.com/capture/`) with `$process_person_profile: false`
 *   and an ephemeral per-tab session ID (zero cookies, zero cross-site tracking, zero IP storage).
 * - Never captures photo content, text notes, mantras, birth dates, or personal identifiers.
 */
export type FunnelEventName =
  | 'app_opened'
  | 'board_started'
  | 'first_photo_added'
  | 'pinterest_fetched'
  | 'pinterest_batch_added'
  | 'gallery_batch_added'
  | 'guided_board_created'
  | 'auto_arrange_used'
  | 'template_applied'
  | 'astrology_calculated'
  | 'plan_step_completed'
  | 'install_app_opened'
  | 'self_sealed'
  | 'exported_output'
  | 'capsule_sealed'
  | 'ai_cutout_used'
  | 'layout_link_shared'
  | 'layout_link_imported'
  | 'voice_mantra_recorded'
  | 'feedback_submitted'
  | 'pro_interest_clicked'
  | 'pro_waitlist_submitted'
  | 'push_enabled';

export interface FunnelSnapshot {
  version: 1;
  firstSeenAt: string;
  lastEventAt: string;
  counts: Record<FunnelEventName, number>;
}

const STORAGE_KEY = 'mine_funnel_v1';
const SESSION_ID_KEY = 'mine_anon_session_v1';
const SESSION_UTM_KEY = 'mine_anon_utm_v1';

export interface UtmAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}

export const ALLOWED_UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign'] as const;
const ALLOWED_UTM_KEY_SET = new Set<string>(ALLOWED_UTM_KEYS);

export const ALLOWED_UTM_SOURCES = new Set<string>([
  'instagram',
  'tiktok',
  'pinterest',
  'x',
  'twitter',
  'youtube',
  'linkedin',
  'reddit',
  'producthunt',
  'chromewebstore',
  'share',
  'direct',
  'newsletter',
  'partner',
  'whatsapp',
  'telegram',
]);

export const ALLOWED_UTM_MEDIUMS = new Set<string>([
  'bio',
  'story',
  'reel',
  'reels',
  'carousel',
  'post',
  'dm',
  'profile',
  'social',
  'organic',
  'paid',
  'referral',
  'creator',
  'extension',
  'email',
  'qr',
]);

const UTM_CAMPAIGN_RE = /^[a-z0-9]+(?:[_-][a-z0-9]+)*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX_HASH_RE = /^[0-9a-f]{16,}$/;
const LONG_DIGITS_RE = /\d{9,}/;
const BLOCKED_CAMPAIGN_SEGMENTS = new Set<string>([
  'gmail',
  'hotmail',
  'outlook',
  'icloud',
  'yahoo',
  'proton',
  'mailto',
  'http',
  'https',
  'www',
  'email',
  'phone',
  'tel',
  'tcno',
  'ssn',
]);

const EMPTY_COUNTS: Record<FunnelEventName, number> = {
  app_opened: 0,
  board_started: 0,
  first_photo_added: 0,
  pinterest_fetched: 0,
  pinterest_batch_added: 0,
  gallery_batch_added: 0,
  guided_board_created: 0,
  auto_arrange_used: 0,
  template_applied: 0,
  astrology_calculated: 0,
  plan_step_completed: 0,
  install_app_opened: 0,
  self_sealed: 0,
  exported_output: 0,
  capsule_sealed: 0,
  ai_cutout_used: 0,
  layout_link_shared: 0,
  layout_link_imported: 0,
  voice_mantra_recorded: 0,
  feedback_submitted: 0,
  pro_interest_clicked: 0,
  pro_waitlist_submitted: 0,
  push_enabled: 0,
};

let fallbackSessionId: string | null = null;
let fallbackSessionUtm: UtmAttribution = {};

export function stripUrlQueryAndHash(rawUrl: string): string {
  if (typeof rawUrl !== 'string' || !rawUrl) return '';
  const withoutHash = rawUrl.split('#')[0] || '';
  return withoutHash.split('?')[0] || '';
}

/**
 * Validates a controlled campaign slug (2..48 lowercase ASCII alphanumeric chars with `_`/`-` separators,
 * max 5 segments) while rejecting emails, URLs, UUIDs, opaque hashes, long numeric IDs/phones, and PII hints.
 */
export function sanitizeUtmCampaign(raw: string | null | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 2 || normalized.length > 48) return undefined;
  if (!UTM_CAMPAIGN_RE.test(normalized)) return undefined;
  if (UUID_RE.test(normalized) || HEX_HASH_RE.test(normalized)) return undefined;
  if (LONG_DIGITS_RE.test(normalized)) return undefined;
  const segments = normalized.split(/[_-]/);
  if (segments.length > 5) return undefined;
  if (segments.length === 1 && normalized.length > 24) return undefined;
  if (segments.some((seg) => BLOCKED_CAMPAIGN_SEGMENTS.has(seg))) return undefined;
  return normalized;
}

function sanitizeUtmObject(candidate: unknown): UtmAttribution {
  if (!candidate || typeof candidate !== 'object') return {};
  const rec = candidate as Record<string, unknown>;
  const out: UtmAttribution = {};

  if (typeof rec.utm_source === 'string') {
    const src = rec.utm_source.trim().toLowerCase();
    if (ALLOWED_UTM_SOURCES.has(src)) out.utm_source = src;
  }
  if (typeof rec.utm_medium === 'string') {
    const med = rec.utm_medium.trim().toLowerCase();
    if (ALLOWED_UTM_MEDIUMS.has(med)) out.utm_medium = med;
  }
  if (typeof rec.utm_campaign === 'string') {
    const camp = sanitizeUtmCampaign(rec.utm_campaign);
    if (camp) out.utm_campaign = camp;
  }

  return out;
}

function hasAnyUtm(utm: UtmAttribution): boolean {
  return Boolean(utm.utm_source || utm.utm_medium || utm.utm_campaign);
}

/**
 * Extracts ONLY allowlisted (`utm_source`, `utm_medium`, `utm_campaign`) and strictly validated
 * campaign values from a query string. Ignores all other params (e.g. fbclid, igshid, utm_term) and hashes.
 */
export function extractControlledUtmAttribution(search: string | null | undefined): UtmAttribution {
  if (typeof search !== 'string' || !search.trim()) return {};
  const withoutHash = search.split('#')[0] || '';
  const queryPart = withoutHash.includes('?')
    ? withoutHash.slice(withoutHash.indexOf('?') + 1)
    : withoutHash;
  if (!queryPart) return {};

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(queryPart);
  } catch {
    return {};
  }

  return sanitizeUtmObject({
    utm_source: params.get('utm_source'),
    utm_medium: params.get('utm_medium'),
    utm_campaign: params.get('utm_campaign'),
  });
}

/**
 * Captures controlled UTM tags from the current landing URL into ephemeral tab-scoped sessionStorage
 * (never localStorage or cookies), or retrieves the already-captured tags for the same anonymous session.
 */
export function getOrCaptureSessionUtmAttribution(searchOverride?: string): UtmAttribution {
  const search =
    typeof searchOverride === 'string'
      ? searchOverride
      : typeof window !== 'undefined' && window.location
        ? window.location.search
        : '';
  const fromUrl = extractControlledUtmAttribution(search);

  if (hasAnyUtm(fromUrl)) {
    fallbackSessionUtm = fromUrl;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(SESSION_UTM_KEY, JSON.stringify(fromUrl));
      }
    } catch {
      // Fallback to in-memory per-tab state when sessionStorage is unavailable
    }
    return fromUrl;
  }

  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(SESSION_UTM_KEY);
      if (raw) {
        const validated = sanitizeUtmObject(JSON.parse(raw));
        if (hasAnyUtm(validated)) {
          fallbackSessionUtm = validated;
          return validated;
        }
      }
    }
  } catch {
    // Ignore storage access errors
  }

  return sanitizeUtmObject(fallbackSessionUtm);
}

export function resetSessionTelemetryForTests(): void {
  fallbackSessionId = null;
  fallbackSessionUtm = {};
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(SESSION_ID_KEY);
      window.sessionStorage.removeItem(SESSION_UTM_KEY);
    }
  } catch {
    // Ignore
  }
}

function getEphemeralSessionId(): string {
  if (typeof window === 'undefined') return 'ssr-anon';
  try {
    const existing = window.sessionStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const next =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `anon_${crypto.randomUUID()}`
        : `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_ID_KEY, next);
    return next;
  } catch {
    if (!fallbackSessionId) {
      fallbackSessionId = `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    }
    return fallbackSessionId;
  }
}

function readSnapshot(): FunnelSnapshot {
  const now = new Date().toISOString();
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<FunnelSnapshot>;
        if (parsed && parsed.version === 1 && parsed.counts && typeof parsed.counts === 'object') {
          const merged = { ...EMPTY_COUNTS };
          for (const key of Object.keys(EMPTY_COUNTS) as FunnelEventName[]) {
            const val = Number((parsed.counts as Record<string, unknown>)[key]);
            if (Number.isFinite(val) && val >= 0) merged[key] = Math.floor(val);
          }
          return {
            version: 1,
            firstSeenAt: typeof parsed.firstSeenAt === 'string' ? parsed.firstSeenAt : now,
            lastEventAt: typeof parsed.lastEventAt === 'string' ? parsed.lastEventAt : now,
            counts: merged,
          };
        }
      }
    }
  } catch {
    // Ignore restricted storage environments
  }
  return {
    version: 1,
    firstSeenAt: now,
    lastEventAt: now,
    counts: { ...EMPTY_COUNTS },
  };
}

function writeSnapshot(snap: FunnelSnapshot): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
    }
  } catch {
    // Ignore quota or privacy mode restrictions
  }
}

function sendJsonBeacon(endpoint: string, payload: string, contentType: string): void {
  try {
    if (typeof fetch === 'function') {
      void fetch(endpoint, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers: { 'Content-Type': contentType },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    } else if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon(endpoint, new Blob([payload], { type: contentType }));
    }
  } catch {
    // Never interrupt user UX for telemetry
  }
}

/**
 * Pure payload builder for PostHog Cloud EU anonymous capture (unit-testable, zero cookies, zero PII).
 * Enforces stripped clean URL (no query/hash), `$ip: null`, `$process_person_profile: false`, and allowlisted UTM only.
 */
export function buildPostHogCapturePayload(
  apiKey: string,
  event: string,
  distinctId: string,
  cleanUrl: string,
  props?: Record<string, string | number | boolean>,
  utm?: UtmAttribution
): Record<string, unknown> {
  const safeUtm = sanitizeUtmObject(utm);
  const safeProps: Record<string, string | number | boolean> = {};

  if (props) {
    for (const [key, val] of Object.entries(props)) {
      if (key.startsWith('$')) continue;
      if (key.startsWith('utm_')) {
        if (!ALLOWED_UTM_KEY_SET.has(key)) continue;
        const cleanVal = sanitizeUtmObject({ [key]: val })[key as keyof UtmAttribution];
        if (cleanVal) safeProps[key] = cleanVal;
        continue;
      }
      safeProps[key] = val;
    }
  }

  return {
    api_key: apiKey,
    event,
    distinct_id: distinctId,
    properties: {
      ...safeUtm,
      ...safeProps,
      $current_url: stripUrlQueryAndHash(cleanUrl),
      $ip: null,
      $process_person_profile: false,
      app: 'mine-dream-to-vision',
    },
    timestamp: new Date().toISOString(),
  };
}

function forwardCookieFreeBeacon(event: FunnelEventName, props?: Record<string, string | number>): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  // Strip query/hash so shared #layout=... or raw URL params are never sent
  const cleanUrl = `${window.location.origin}${window.location.pathname}`;
  const isMobileViewport = window.innerWidth <= 768;
  const langAttr = typeof document !== 'undefined' ? document.documentElement.lang || 'tr' : 'tr';

  // 1. Optional PostHog Cloud EU (zero-cookie anonymous REST capture, 1M free events/mo)
  if (LAUNCH_CONFIG.posthogKey) {
    const baseHost = LAUNCH_CONFIG.posthogHost.replace(/\/+$/, '');
    const captureUrl = `${baseHost}/i/v0/e/`;
    const distinctId = getEphemeralSessionId();
    const sessionUtm = getOrCaptureSessionUtmAttribution();
    const enrichedProps: Record<string, string | number | boolean> = {
      viewport: isMobileViewport ? 'mobile' : 'desktop',
      lang: langAttr,
      ...(props || {}),
    };

    const body = JSON.stringify(
      buildPostHogCapturePayload(
        LAUNCH_CONFIG.posthogKey,
        event,
        distinctId,
        cleanUrl,
        enrichedProps,
        sessionUtm
      )
    );
    sendJsonBeacon(captureUrl, body, 'text/plain');

    // Also emit standard $pageview on app open so PostHog Web Analytics works accurately without conflating with board_started
    if (event === 'app_opened') {
      const pvBody = JSON.stringify(
        buildPostHogCapturePayload(
          LAUNCH_CONFIG.posthogKey,
          '$pageview',
          distinctId,
          cleanUrl,
          {
            viewport: isMobileViewport ? 'mobile' : 'desktop',
            lang: langAttr,
          },
          sessionUtm
        )
      );
      sendJsonBeacon(captureUrl, pvBody, 'text/plain');
    }
  }

  // 2. Optional Plausible or custom analytics endpoint
  const endpoint = LAUNCH_CONFIG.analyticsEndpoint
    ? LAUNCH_CONFIG.analyticsEndpoint
    : LAUNCH_CONFIG.plausibleDomain
    ? 'https://plausible.io/api/event'
    : '';
  if (!endpoint) return;

  const payload = JSON.stringify({
    name: event,
    url: cleanUrl,
    domain: LAUNCH_CONFIG.plausibleDomain || window.location.hostname,
    ...(props ? { props } : {}),
  });
  sendJsonBeacon(endpoint, payload, 'text/plain');
}

export function trackFunnelEvent(
  event: FunnelEventName,
  props?: Record<string, string | number>
): FunnelSnapshot {
  const snap = readSnapshot();
  snap.counts[event] = (snap.counts[event] || 0) + 1;
  snap.lastEventAt = new Date().toISOString();
  writeSnapshot(snap);
  forwardCookieFreeBeacon(event, props);
  return snap;
}

export function getFunnelSummary(): FunnelSnapshot {
  return readSnapshot();
}

export function resetFunnelSummary(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

// Expose read-only console helper for founder diagnostics
if (typeof window !== 'undefined') {
  (window as unknown as { __mineFunnel?: () => FunnelSnapshot }).__mineFunnel = getFunnelSummary;
}
