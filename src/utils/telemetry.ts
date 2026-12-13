import { LAUNCH_CONFIG } from '../config/launch';

/**
 * Cookie-free, zero-PII, GDPR/KVKK-compliant funnel telemetry for MINE — Dream to Vision.
 * - Stores ONLY anonymous aggregate event counters locally in localStorage (`mine_funnel_v1`).
 * - Fires ZERO external network requests unless `VITE_PLAUSIBLE_DOMAIN` or `VITE_ANALYTICS_ENDPOINT`
 *   is explicitly configured at build time.
 * - Never captures photo content, text notes, mantras, birth dates, or personal identifiers.
 */
export type FunnelEventName =
  | 'board_started'
  | 'first_photo_added'
  | 'self_sealed'
  | 'exported_output'
  | 'capsule_sealed'
  | 'ai_cutout_used'
  | 'layout_link_shared'
  | 'layout_link_imported'
  | 'voice_mantra_recorded'
  | 'feedback_submitted';

export interface FunnelSnapshot {
  version: 1;
  firstSeenAt: string;
  lastEventAt: string;
  counts: Record<FunnelEventName, number>;
}

const STORAGE_KEY = 'mine_funnel_v1';

const EMPTY_COUNTS: Record<FunnelEventName, number> = {
  board_started: 0,
  first_photo_added: 0,
  self_sealed: 0,
  exported_output: 0,
  capsule_sealed: 0,
  ai_cutout_used: 0,
  layout_link_shared: 0,
  layout_link_imported: 0,
  voice_mantra_recorded: 0,
  feedback_submitted: 0,
};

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

function forwardCookieFreeBeacon(event: FunnelEventName, props?: Record<string, string | number>): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;

  const endpoint = LAUNCH_CONFIG.analyticsEndpoint
    ? LAUNCH_CONFIG.analyticsEndpoint
    : LAUNCH_CONFIG.plausibleDomain
    ? 'https://plausible.io/api/event'
    : '';
  if (!endpoint) return;

  // Strip query/hash so shared #layout=... or private URL params are never sent
  const cleanUrl = `${window.location.origin}${window.location.pathname}`;
  const payload = JSON.stringify({
    name: event,
    url: cleanUrl,
    domain: LAUNCH_CONFIG.plausibleDomain || window.location.hostname,
    ...(props ? { props } : {}),
  });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon(endpoint, new Blob([payload], { type: 'text/plain' }));
    } else {
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // Never interrupt user UX for telemetry
  }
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
