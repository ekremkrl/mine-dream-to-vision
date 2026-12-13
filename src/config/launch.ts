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
  /** Flip to your custom domain once DNS CNAME is pointed (e.g. 'https://minevision.app/') */
  publicAppUrl: (env.VITE_PUBLIC_APP_URL || '').trim() || 'https://ekremkrl.github.io/mine-dream-to-vision/',

  /**
   * Paste your approved Chrome Web Store listing URL here (or set VITE_CHROME_WEB_STORE_URL).
   * Once non-empty, the "Coming Soon" pill in Pinterest Studio automatically becomes a live
   * "Add to Chrome" install button!
   */
  chromeWebStoreUrl: (env.VITE_CHROME_WEB_STORE_URL || '').trim(),

  /**
   * Optional cookie-free Plausible domain (e.g. 'minevision.app') or custom analytics endpoint.
   * Left empty by default -> 100% on-device local funnel counter only (zero network telemetry).
   */
  plausibleDomain: (env.VITE_PLAUSIBLE_DOMAIN || '').trim(),
  analyticsEndpoint: (env.VITE_ANALYTICS_ENDPOINT || '').trim(),
} as const;

export function getCanonicalShareBaseUrl(): string {
  if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.href)) {
    return `${window.location.origin}${window.location.pathname}`;
  }
  return LAUNCH_CONFIG.publicAppUrl;
}
