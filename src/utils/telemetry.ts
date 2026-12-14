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
 */
export function buildPostHogCapturePayload(
  apiKey: string,
  event: string,
  distinctId: string,
  cleanUrl: string,
  props?: Record<string, string | number | boolean>
): Record<string, unknown> {
  return {
    api_key: apiKey,
    event,
    distinct_id: distinctId,
    properties: {
      $current_url: cleanUrl,
      $ip: null,
      $process_person_profile: false,
      app: 'mine-dream-to-vision',
      ...(props || {}),
    },
    timestamp: new Date().toISOString(),
  };
}

function forwardCookieFreeBeacon(event: FunnelEventName, props?: Record<string, string | number>): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  // Strip query/hash so shared #layout=... or private URL params are never sent
  const cleanUrl = `${window.location.origin}${window.location.pathname}`;
  const isMobileViewport = window.innerWidth <= 768;
  const langAttr = typeof document !== 'undefined' ? document.documentElement.lang || 'tr' : 'tr';

  // 1. Optional PostHog Cloud EU (zero-cookie anonymous REST capture, 1M free events/mo)
  if (LAUNCH_CONFIG.posthogKey) {
    const baseHost = LAUNCH_CONFIG.posthogHost.replace(/\/+$/, '');
    const captureUrl = `${baseHost}/i/v0/e/`;
    const distinctId = getEphemeralSessionId();
    const enrichedProps: Record<string, string | number | boolean> = {
      viewport: isMobileViewport ? 'mobile' : 'desktop',
      lang: langAttr,
      ...(props || {}),
    };

    const body = JSON.stringify(
      buildPostHogCapturePayload(LAUNCH_CONFIG.posthogKey, event, distinctId, cleanUrl, enrichedProps)
    );
    sendJsonBeacon(captureUrl, body, 'text/plain');

    // Also emit standard $pageview on app open so PostHog Web Analytics works accurately without conflating with board_started
    if (event === 'app_opened') {
      const pvBody = JSON.stringify(
        buildPostHogCapturePayload(LAUNCH_CONFIG.posthogKey, '$pageview', distinctId, cleanUrl, {
          viewport: isMobileViewport ? 'mobile' : 'desktop',
          lang: langAttr,
        })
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
