/**
 * Single-source-of-truth Launch & Distribution configuration for MINE — Dream to Vision.
 * All optional integrations default to empty so zero unauthorized external requests fire
 * until explicitly enabled via build-time VITE_* variables or a 1-line flip below.
 */

const env =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env as Record<string, string | undefined>)
    : {};

export const LAUNCH_CONFIG = {
  /** Canonical production domain */
  publicAppUrl: (env.VITE_PUBLIC_APP_URL || '').trim() || 'https://visionbymine.com/',

  /**
   * Approved Chrome Web Store listing URL (overridable via VITE_CHROME_WEB_STORE_URL).
   * Activates the live "Chrome'a Ekle / Add to Chrome" button inside Pinterest Studio.
   */
  chromeWebStoreUrl:
    (env.VITE_CHROME_WEB_STORE_URL || '').trim() ||
    'https://chromewebstore.google.com/detail/cnnomdhkpbhdlooifbfnlhpofadegjkc',

  /**
   * Optional cookie-free PostHog Cloud EU (1M events/mo free, Frankfurt EU hosting, no IP storage)
   * or Plausible / custom analytics endpoint. Left empty by default -> local funnel counter only.
   */
  posthogKey: (env.VITE_POSTHOG_KEY || '').trim(),
  posthogHost: (env.VITE_POSTHOG_HOST || '').trim() || 'https://eu.i.posthog.com',
  plausibleDomain: (env.VITE_PLAUSIBLE_DOMAIN || '').trim(),
  analyticsEndpoint: (env.VITE_ANALYTICS_ENDPOINT || '').trim(),

  /**
   * Public Web3Forms form key (free tier, client-safe form ID from web3forms.com).
   * When configured via VITE_WEB3FORMS_KEY or pasted below, user feedback submitted in FeedbackModal
   * lands straight in the founder's inbox with zero backend server!
   */
  feedbackFormKey: (env.VITE_WEB3FORMS_KEY || '').trim(),

  /**
   * Optional self-owned Cloudflare Edge Worker URL (e.g. https://api.visionbymine.com or
   * https://mine-edge.<account>.workers.dev — 100k req/day free tier).
   * Eliminates Microlink (50/day), wsrv.nl, Pinterest pidgets, and regional drand SPOFs while
   * keeping direct endpoints as automatic fallback when unset.
   */
  edgeProxyUrl: (env.VITE_EDGE_PROXY_URL || '').trim().replace(/\/+$/, ''),

  /**
   * Optional Supabase EU (Ireland, eu-west-1) project for v4.0 hybrid Cloud Accounts & Cross-Device Sync.
   * Both URL and Publishable key are client-safe public identifiers (all access is enforced by Postgres RLS).
   * Gated behind the opt-in `?cloud=1` preview flag until public v4.0 launch so regular visitors load 0 bytes
   * of Supabase and experience the exact local-first guest studio.
   */
  supabaseUrl:
    (env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '') ||
    'https://lsxgxgguwvwdgdbassus.supabase.co',
  supabaseAnonKey:
    (env.VITE_SUPABASE_ANON_KEY || '').trim() ||
    'sb_publishable_yAzXglrs07X2kKoCsP3frQ_-q8guI--',
  /** Enable Google OAuth button once Google Cloud Client ID/Secret are added in Supabase Auth */
  enableGoogleOAuth: (env.VITE_ENABLE_GOOGLE_OAUTH || '').trim() === 'true',
} as const;

const CLOUD_PREVIEW_STORAGE_KEY = 'mine_cloud_preview_v1';

export function isCloudPreviewEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const flag = params.get('cloud');
    if (flag === '1' || flag === 'true') {
      window.localStorage.setItem(CLOUD_PREVIEW_STORAGE_KEY, '1');
      return true;
    }
    if (flag === '0' || flag === 'false') {
      window.localStorage.removeItem(CLOUD_PREVIEW_STORAGE_KEY);
      return false;
    }
    return window.localStorage.getItem(CLOUD_PREVIEW_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function isCloudAuthConfigured(): boolean {
  return Boolean(
    LAUNCH_CONFIG.supabaseUrl && LAUNCH_CONFIG.supabaseAnonKey && isCloudPreviewEnabled()
  );
}

export function getCanonicalShareBaseUrl(): string {
  if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.href)) {
    return `${window.location.origin}${window.location.pathname}`;
  }
  return LAUNCH_CONFIG.publicAppUrl;
}
