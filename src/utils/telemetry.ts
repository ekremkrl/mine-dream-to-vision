import { APP_VERSION, LAUNCH_CONFIG } from '../config/launch.ts';

/**
 * Cookie-free, zero-PII, GDPR/KVKK-compliant product telemetry for MINE — Dream to Vision.
 * - Always stores anonymous aggregate event counters locally in localStorage (`mine_funnel_v1`).
 * - When `VITE_POSTHOG_KEY` is configured at build time, forwards zero-cookie anonymous events
 *   to PostHog Cloud EU (`https://eu.i.posthog.com/capture/`) with `$process_person_profile: false`
 *   and an ephemeral per-tab session ID (zero cookies, zero cross-site tracking, zero IP storage).
 * - `app_opened` carries a coarse local return bucket (`visit_recency`) and `saved_work` yes/no; no dates or IDs.
 * - Never captures photo content, text notes, mantras, birth dates, or personal identifiers.
 */
export type StorageDiagnosticEventName =
  | 'storage_load_failed'
  | 'storage_retry_succeeded'
  | 'storage_retry_failed'
  | 'storage_save_failed';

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
  | 'focus_started'
  | 'focus_completed'
  | 'focus_abandoned'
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
  | 'push_enabled'
  | 'journey_viewed'
  | 'journey_started'
  | 'journey_door_opened'
  | 'journey_door_completed'
  | 'journey_door_skipped'
  | 'journey_share_card_created'
  | 'journey_share_initiated'
  | 'journey_referral_arrived'
  | 'journey_finale_viewed'
  | 'journey_board_exported'
  | 'journey_printable_download_initiated'
  | StorageDiagnosticEventName;

export interface FunnelSnapshot {
  version: 1;
  firstSeenAt: string;
  lastEventAt: string;
  counts: Record<FunnelEventName, number>;
}

const STORAGE_KEY = 'mine_funnel_v1';
const SESSION_ID_KEY = 'mine_anon_session_v1';
const SESSION_PH_ID_KEY = 'mine_anon_ph_sid_v1';
const SESSION_UTM_KEY = 'mine_anon_utm_v1';
const MAX_POSTHOG_SESSION_AGE_MS = 23 * 60 * 60 * 1000;
const UUIDV7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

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
  focus_started: 0,
  focus_completed: 0,
  focus_abandoned: 0,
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
  journey_viewed: 0,
  journey_started: 0,
  journey_door_opened: 0,
  journey_door_completed: 0,
  journey_door_skipped: 0,
  journey_share_card_created: 0,
  journey_share_initiated: 0,
  journey_referral_arrived: 0,
  journey_finale_viewed: 0,
  journey_board_exported: 0,
  journey_printable_download_initiated: 0,
  storage_load_failed: 0,
  storage_retry_succeeded: 0,
  storage_retry_failed: 0,
  storage_save_failed: 0,
};

let fallbackSessionId: string | null = null;
let resolvedUiLang: 'tr' | 'en' | null = null;
let pageVisitSignal: VisitSignal | null = null;
let fallbackPostHogSessionId: string | null = null;
let fallbackSessionUtm: UtmAttribution = {};
const storageDiagLastSentAt = new Map<string, number>();
let storageDiagSessionCount = 0;
const STORAGE_DIAG_COOLDOWN_MS = 60_000;
const STORAGE_DIAG_SESSION_CAP = 10;

/**
 * Generates an RFC 9562 UUIDv7 required by PostHog Web Analytics sessions (`$session_id`)
 * and Capture API v1 (`uuid`). Uses 48-bit Unix millisecond timestamp + CSPRNG entropy.
 */
export function generateUuidV7(nowMs = Date.now()): string {
  const ts = Math.max(0, Math.floor(nowMs));
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[0] = Math.floor(ts / 0x10000000000) & 0xff;
  bytes[1] = Math.floor(ts / 0x100000000) & 0xff;
  bytes[2] = (ts >>> 24) & 0xff;
  bytes[3] = (ts >>> 16) & 0xff;
  bytes[4] = (ts >>> 8) & 0xff;
  bytes[5] = ts & 0xff;
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  let hex = '';
  for (let i = 0; i < 16; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function isValidUuidV7(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUIDV7_RE.test(value);
}

export function extractUuidV7TimestampMs(value: string | null | undefined): number | null {
  if (!isValidUuidV7(value)) return null;
  const hex12 = value.replace(/-/g, '').slice(0, 12);
  const parsed = Number.parseInt(hex12, 16);
  return Number.isFinite(parsed) ? parsed : null;
}

export function stripUrlQueryAndHash(rawUrl: string): string {
  if (typeof rawUrl !== 'string' || !rawUrl) return '';
  const withoutHash = rawUrl.split('#')[0] || '';
  return withoutHash.split('?')[0] || '';
}

function parseCleanUrlParts(cleanUrl: string): { url: string; host?: string; pathname?: string } {
  const url = stripUrlQueryAndHash(cleanUrl);
  if (!url) return { url: '' };
  try {
    const parsed = new URL(url);
    return {
      url,
      host: parsed.host || undefined,
      pathname: parsed.pathname || '/',
    };
  } catch {
    return { url };
  }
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
  resolvedUiLang = null;
  pageVisitSignal = null;
  clearSessionTelemetry();
  storageDiagLastSentAt.clear();
  storageDiagSessionCount = 0;
}

function clearSessionTelemetry(): void {
  fallbackSessionId = null;
  fallbackPostHogSessionId = null;
  fallbackSessionUtm = {};
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(SESSION_ID_KEY);
      window.sessionStorage.removeItem(SESSION_PH_ID_KEY);
      window.sessionStorage.removeItem(SESSION_UTM_KEY);
    }
  } catch {
    // Ignore
  }
}

/** Records the UI language the app resolved, so events never depend on when <html lang> is synced. */
export function setTelemetryLanguage(lang: 'tr' | 'en'): void {
  resolvedUiLang = lang;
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

/**
 * Returns a tab-scoped ephemeral RFC 9562 UUIDv7 `$session_id` (sessionStorage only, zero cookies,
 * zero localStorage) whose embedded timestamp satisfies PostHog's session aggregation rules
 * (`sessionTs <= eventTs` and `eventTs - sessionTs < 24h`).
 */
export function getEphemeralPostHogSessionId(nowMs = Date.now()): string {
  const isFreshValid = (candidate: string | null | undefined): candidate is string => {
    const ts = extractUuidV7TimestampMs(candidate);
    if (ts === null) return false;
    return ts <= nowMs && nowMs - ts < MAX_POSTHOG_SESSION_AGE_MS;
  };

  if (typeof window !== 'undefined') {
    try {
      const existing = window.sessionStorage.getItem(SESSION_PH_ID_KEY);
      if (isFreshValid(existing)) {
        fallbackPostHogSessionId = existing;
        return existing;
      }
      const next = generateUuidV7(nowMs);
      fallbackPostHogSessionId = next;
      window.sessionStorage.setItem(SESSION_PH_ID_KEY, next);
      return next;
    } catch {
      // Fallback to per-tab in-memory session ID
    }
  }

  if (isFreshValid(fallbackPostHogSessionId)) {
    return fallbackPostHogSessionId;
  }
  fallbackPostHogSessionId = generateUuidV7(nowMs);
  return fallbackPostHogSessionId;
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

function writeSnapshot(snap: FunnelSnapshot): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
      return true;
    }
  } catch {
    // Ignore quota or privacy mode restrictions
  }
  return false;
}

/**
 * Coarse gap since this browser's previous MINE activity. Derived only from the `lastEventAt` stamp the
 * local counter already keeps; the stamp itself never leaves the device. `no_history` means "nothing
 * stored here" (new, cleared, private window or another browser), not "new person", so these buckets
 * are a rough return signal and must not be reported as D1/D7 retention.
 */
export type VisitRecency =
  | 'no_history'
  | 'same_session'
  | 'same_day'
  | 'next_day'
  | 'days_2_6'
  | 'days_7_plus'
  | 'unknown';

export interface VisitSignal {
  visit_recency: VisitRecency;
  /** Whether this device's last successful load left saved work. Not proof that a board loaded this time. */
  saved_work: 'yes' | 'no' | 'unknown';
}

const SAVED_WORK_HINT_KEY = 'mine_has_saved_items_v1';
const CLOCK_SKEW_TOLERANCE_MS = 10 * 60 * 1000;
const MAX_PLAUSIBLE_GAP_DAYS = 730;

function localDayNumber(ms: number): number {
  const d = new Date(ms);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

export function classifyVisitRecency(
  lastActivityMs: number,
  nowMs: number,
  sameTabSession: boolean
): VisitRecency {
  if (!Number.isFinite(lastActivityMs) || !Number.isFinite(nowMs)) return 'unknown';
  // The stamp lies in the future: the device clock was moved back
  if (lastActivityMs - nowMs > CLOCK_SKEW_TOLERANCE_MS) return 'unknown';
  const days = Math.max(0, localDayNumber(nowMs) - localDayNumber(lastActivityMs));
  if (days > MAX_PLAUSIBLE_GAP_DAYS) return 'unknown';
  if (days === 0) return sameTabSession ? 'same_session' : 'same_day';
  if (days === 1) return 'next_day';
  return days < 7 ? 'days_2_6' : 'days_7_plus';
}

/** Must run before the current event overwrites `lastEventAt`. */
function readVisitSignal(nowMs = Date.now()): VisitSignal {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const hint = localStorage.getItem(SAVED_WORK_HINT_KEY);
    const saved_work = hint === '1' ? 'yes' : hint === '0' || !raw ? 'no' : 'unknown';
    if (!raw) return { visit_recency: 'no_history', saved_work };

    let lastActivityMs = Number.NaN;
    try {
      lastActivityMs = Date.parse(String((JSON.parse(raw) as Partial<FunnelSnapshot>).lastEventAt));
    } catch {
      // Corrupt counter: recency stays unknown
    }
    let sameTabSession = false;
    try {
      sameTabSession = Boolean(window.sessionStorage.getItem(SESSION_ID_KEY));
    } catch {
      // Without sessionStorage a reload is reported as same_day
    }
    return { visit_recency: classifyVisitRecency(lastActivityMs, nowMs, sameTabSession), saved_work };
  } catch {
    return { visit_recency: 'unknown', saved_work: 'unknown' };
  }
}

export function resolvePostHogCaptureEndpoints(posthogHost: string, edgeProxyUrl?: string): string[] {
  const endpoints: string[] = [];
  const cleanEdge = (edgeProxyUrl || '').trim().replace(/\/+$/, '');
  if (cleanEdge) {
    endpoints.push(`${cleanEdge}/m/e`);
  }
  const cleanHost = (posthogHost || 'https://eu.i.posthog.com').trim().replace(/\/+$/, '');
  if (cleanHost) {
    endpoints.push(`${cleanHost}/i/v0/e/`);
  }
  return endpoints;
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

function sendJsonBeaconWithFallback(endpoints: string[], payload: string, contentType: string): void {
  if (endpoints.length === 0) return;
  if (endpoints.length === 1) {
    sendJsonBeacon(endpoints[0], payload, contentType);
    return;
  }

  try {
    if (typeof fetch === 'function') {
      const [primary, fallback] = endpoints;
      void fetch(primary, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers: { 'Content-Type': contentType },
        body: payload,
        keepalive: true,
      })
        .then((res) => {
          if (!res || !res.ok) {
            sendJsonBeacon(fallback, payload, contentType);
          }
        })
        .catch(() => {
          sendJsonBeacon(fallback, payload, contentType);
        });
    } else if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const ok = navigator.sendBeacon(endpoints[0], new Blob([payload], { type: contentType }));
      if (!ok) {
        navigator.sendBeacon(endpoints[1], new Blob([payload], { type: contentType }));
      }
    }
  } catch {
    // Never interrupt user UX for telemetry
  }
}

/**
 * Pure payload builder for PostHog Cloud EU anonymous capture (unit-testable, zero cookies, zero PII).
 * Enforces stripped clean URL (no query/hash), valid RFC 9562 UUIDv7 `$session_id`, `$host`, `$pathname`,
 * `$ip: null`, `$process_person_profile: false`, and allowlisted UTM fields only.
 */
export function buildPostHogCapturePayload(
  apiKey: string,
  event: string,
  distinctId: string,
  cleanUrl: string,
  props?: Record<string, string | number | boolean>,
  utm?: UtmAttribution,
  sessionId?: string,
  eventUuid?: string
): Record<string, unknown> {
  const nowMs = Date.now();
  const safeSessionId = isValidUuidV7(sessionId) ? sessionId : generateUuidV7(nowMs);
  const sessionTsMs = extractUuidV7TimestampMs(safeSessionId) ?? nowMs;
  const eventTsMs = Math.max(nowMs, sessionTsMs);
  const safeEventUuid =
    typeof eventUuid === 'string' && UUID_RE.test(eventUuid.toLowerCase())
      ? eventUuid.toLowerCase()
      : generateUuidV7(eventTsMs);

  const safeUtm = sanitizeUtmObject(utm);
  const safeProps: Record<string, string | number | boolean> = {};
  const urlParts = parseCleanUrlParts(cleanUrl);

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
    uuid: safeEventUuid,
    distinct_id: distinctId,
    properties: {
      ...safeUtm,
      ...safeProps,
      $current_url: urlParts.url,
      ...(urlParts.host ? { $host: urlParts.host } : {}),
      ...(urlParts.pathname ? { $pathname: urlParts.pathname } : {}),
      $session_id: safeSessionId,
      $lib: 'mine-web',
      $ip: null,
      $process_person_profile: false,
      app: 'mine-dream-to-vision',
    },
    timestamp: new Date(eventTsMs).toISOString(),
  };
}

function forwardCookieFreeBeacon(event: FunnelEventName, props?: Record<string, string | number>): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  // Strip query/hash so shared #layout=... or raw URL params are never sent
  const cleanUrl = `${window.location.origin}${window.location.pathname}`;
  const isMobileViewport = window.innerWidth <= 768;
  const langAttr =
    resolvedUiLang ??
    (typeof document !== 'undefined' ? document.documentElement.lang || 'tr' : 'tr');

  // 1. Optional PostHog Cloud EU (zero-cookie anonymous capture via Cloudflare edge relay + direct EU fallback)
  if (LAUNCH_CONFIG.posthogKey) {
    const captureEndpoints = resolvePostHogCaptureEndpoints(
      LAUNCH_CONFIG.posthogHost,
      LAUNCH_CONFIG.edgeProxyUrl
    );
    const distinctId = getEphemeralSessionId();
    const sessionId = getEphemeralPostHogSessionId();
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
        sessionUtm,
        sessionId
      )
    );
    sendJsonBeaconWithFallback(captureEndpoints, body, 'text/plain');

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
          sessionUtm,
          sessionId
        )
      );
      sendJsonBeaconWithFallback(captureEndpoints, pvBody, 'text/plain');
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
  // Read once per page load, before any event refreshes `lastEventAt`
  const isFirstEventOnPage = pageVisitSignal === null;
  const visit = (pageVisitSignal ??= readVisitSignal());
  const snap = readSnapshot();
  snap.counts[event] = (snap.counts[event] || 0) + 1;
  snap.lastEventAt = new Date().toISOString();
  const persisted = writeSnapshot(snap);
  // A stamp that cannot be refreshed would mislabel this and every later visit
  if (isFirstEventOnPage && !persisted) visit.visit_recency = 'unknown';
  forwardCookieFreeBeacon(event, event === 'app_opened' ? { ...props, ...visit } : props);
  return snap;
}

export interface AnonymousClientContext {
  browser_family:
    | 'safari'
    | 'chrome'
    | 'firefox'
    | 'edge'
    | 'samsung'
    | 'opera'
    | 'webview'
    | 'unknown';
  os_family: 'ios' | 'android' | 'macos' | 'windows' | 'linux' | 'unknown';
  in_app_browser:
    | 'instagram'
    | 'tiktok'
    | 'facebook'
    | 'pinterest'
    | 'whatsapp'
    | 'line'
    | 'snapchat'
    | 'x'
    | 'other_webview'
    | 'none';
}

const ALLOWED_STORAGE_ERROR_CODES = new Set<string>([
  'IDB_UNAVAILABLE',
  'IDB_SECURITY_ERROR',
  'IDB_OPEN_BLOCKED',
  'IDB_OPEN_TIMEOUT',
  'IDB_OPEN_FAILED',
  'IDB_STORE_MISSING',
  'IDB_INVALID_STATE',
  'IDB_QUOTA_EXCEEDED',
  'META_READ_ERROR',
  'LEGACY_READ_ERROR',
  'V2_READ_ERROR',
  'TX_READ_ERROR',
  'TX_ABORTED',
  'ALL_BOARDS_UNREADABLE',
  'SCHEMA_CONFLICT',
  'INCOMPATIBLE_SCHEMA',
  'TX_WRITE_ERROR',
  'UNKNOWN_ERROR',
]);

const ALLOWED_STORAGE_STAGES = new Set<string>([
  'open',
  'meta_read',
  'board_read',
  'legacy_read',
  'tx_read',
  'tx_write',
  'schema_check',
]);

const ALLOWED_STORAGE_TRIGGERS = new Set<string>([
  'initial_load',
  'manual_retry',
  'auto_save',
  'peer_sync',
]);

/**
 * Classifies coarse anonymous browser/OS/in-app-browser family from UA tokens only.
 * Never transmits raw User-Agent strings, versions, device models, or personal identifiers.
 */
export function detectAnonymousClientContext(uaOverride?: string): AnonymousClientContext {
  const ua =
    typeof uaOverride === 'string'
      ? uaOverride
      : typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string'
        ? navigator.userAgent
        : '';

  if (!ua) {
    return { browser_family: 'unknown', os_family: 'unknown', in_app_browser: 'none' };
  }

  let os_family: AnonymousClientContext['os_family'] = 'unknown';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile\//i.test(ua))) {
    os_family = 'ios';
  } else if (/Android/i.test(ua)) {
    os_family = 'android';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    os_family = 'macos';
  } else if (/Windows/i.test(ua)) {
    os_family = 'windows';
  } else if (/Linux|X11/i.test(ua)) {
    os_family = 'linux';
  }

  let in_app_browser: AnonymousClientContext['in_app_browser'] = 'none';
  if (/Instagram/i.test(ua)) {
    in_app_browser = 'instagram';
  } else if (/Musical_ly|TikTok|BytedanceWebview|ByteLocale|TTWebView/i.test(ua)) {
    in_app_browser = 'tiktok';
  } else if (/FBAN|FBAV|FB_IAB|FBIOS|Messenger/i.test(ua)) {
    in_app_browser = 'facebook';
  } else if (/Pinterest/i.test(ua)) {
    in_app_browser = 'pinterest';
  } else if (/WhatsApp/i.test(ua)) {
    in_app_browser = 'whatsapp';
  } else if (/\bLine\//i.test(ua)) {
    in_app_browser = 'line';
  } else if (/Snapchat/i.test(ua)) {
    in_app_browser = 'snapchat';
  } else if (/Twitter|X-Client/i.test(ua)) {
    in_app_browser = 'x';
  } else if (
    (os_family === 'android' && /\bwv\b|; wv\)/i.test(ua)) ||
    (os_family === 'ios' && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua))
  ) {
    in_app_browser = 'other_webview';
  }

  let browser_family: AnonymousClientContext['browser_family'] = 'unknown';
  if (in_app_browser !== 'none') {
    browser_family = 'webview';
  } else if (/SamsungBrowser/i.test(ua)) {
    browser_family = 'samsung';
  } else if (/Edg|EdgiOS|EdgA/i.test(ua)) {
    browser_family = 'edge';
  } else if (/OPR|Opera|OPiOS/i.test(ua)) {
    browser_family = 'opera';
  } else if (/Firefox|FxiOS/i.test(ua)) {
    browser_family = 'firefox';
  } else if (/Chrome|CriOS/i.test(ua)) {
    browser_family = 'chrome';
  } else if (/Safari/i.test(ua)) {
    browser_family = 'safari';
  }

  return { browser_family, os_family, in_app_browser };
}

export interface StorageDiagnosticInput {
  errorCode: string;
  stage: string;
  retryCount: number;
  trigger?: 'initial_load' | 'manual_retry' | 'auto_save' | 'peer_sync';
  uaOverride?: string;
  nowMs?: number;
}

/**
 * Emits a strictly allowlisted, rate-limited, zero-PII storage diagnostic event.
 * Never transmits raw error messages, board data, photos, goals, or raw UA strings.
 * Returns `false` when throttled or session-capped to prevent PostHog event spam.
 */
export function trackStorageDiagnosticEvent(
  event: StorageDiagnosticEventName,
  input: StorageDiagnosticInput
): { sent: boolean; props: Record<string, string | number> } {
  const error_code = ALLOWED_STORAGE_ERROR_CODES.has(input.errorCode)
    ? input.errorCode
    : 'UNKNOWN_ERROR';
  const stage = ALLOWED_STORAGE_STAGES.has(input.stage) ? input.stage : 'open';
  const retry_count = Math.max(0, Math.min(20, Math.floor(Number(input.retryCount) || 0)));
  const trigger =
    input.trigger && ALLOWED_STORAGE_TRIGGERS.has(input.trigger)
      ? input.trigger
      : 'initial_load';
  const ctx = detectAnonymousClientContext(input.uaOverride);

  const props: Record<string, string | number> = {
    error_code,
    stage,
    retry_count,
    trigger,
    browser_family: ctx.browser_family,
    os_family: ctx.os_family,
    in_app_browser: ctx.in_app_browser,
    app_version: APP_VERSION,
  };

  const nowMs = typeof input.nowMs === 'number' ? input.nowMs : Date.now();
  const dedupKey = `${event}:${error_code}:${stage}:${trigger}`;
  const lastSent = storageDiagLastSentAt.get(dedupKey);
  if (
    storageDiagSessionCount >= STORAGE_DIAG_SESSION_CAP ||
    (typeof lastSent === 'number' && nowMs - lastSent < STORAGE_DIAG_COOLDOWN_MS)
  ) {
    return { sent: false, props };
  }

  storageDiagLastSentAt.set(dedupKey, nowMs);
  storageDiagSessionCount += 1;
  trackFunnelEvent(event, props);
  return { sent: true, props };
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

/** "Delete all my data on this device": drops the local counter, its visit stamp and this tab's anonymous IDs/UTM.
 *  Never throws; returns false when the stored counter could not be removed. */
export function clearLocalTelemetry(): boolean {
  pageVisitSignal = null;
  clearSessionTelemetry();
  if (typeof window === 'undefined') return true;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

// Expose read-only console helper for founder diagnostics
if (typeof window !== 'undefined') {
  (window as unknown as { __mineFunnel?: () => FunnelSnapshot }).__mineFunnel = getFunnelSummary;
}
