/**
 * Zero-cost ($0) client-side Pinterest Pin, Board & Profile importer for MINE.
 * Uses Pinterest's official public widget JSONP endpoints (widgets.pinterest.com/v3/pidgets/)
 * plus wsrv.nl CORS-safe image delivery so imported pins work seamlessly with
 * HTML5 Canvas features (Cutout Studio, 4-Corner Warp, Color DNA, PNG & MP4 Reels export).
 */

export type PinterestTarget =
  | { kind: 'pin'; pinId: string; normalizedUrl: string }
  | { kind: 'board'; username: string; boardSlug: string; normalizedUrl: string }
  | { kind: 'user'; username: string; normalizedUrl: string }
  | { kind: 'shortlink'; url: string }
  | { kind: 'direct_image'; imageUrl: string };

export interface PinterestPinItem {
  id: string;
  title: string;
  thumbUrl: string;
  fullUrl: string;
  fallbackUrl: string;
  rawPinimgUrl: string;
  aspect: number;
  dominantColor?: string;
}

export interface PinterestFetchResult {
  kind: 'pin' | 'board' | 'user' | 'direct_image';
  sourceTitle: string;
  pinCount?: number;
  pins: PinterestPinItem[];
}

export class PinterestError extends Error {
  code: 'INVALID_URL' | 'SHORTLINK_UNRESOLVED' | 'NOT_FOUND_OR_PRIVATE' | 'NETWORK_TIMEOUT';
  constructor(
    code: 'INVALID_URL' | 'SHORTLINK_UNRESOLVED' | 'NOT_FOUND_OR_PRIVATE' | 'NETWORK_TIMEOUT',
    message: string
  ) {
    super(message);
    this.code = code;
  }
}

const RESERVED_PINTEREST_SEGMENTS = new Set([
  'pin',
  'pins',
  'ideas',
  'search',
  'today',
  'explore',
  'settings',
  'business',
  'about',
  'login',
  'signup',
  'join',
  'categories',
  'topics',
  'videos',
  'shop',
  'watch',
  '_',
  'resource',
  'oembed.json',
]);

const SAFE_SLUG_RE = /^[a-zA-Z0-9_.-]{1,90}$/;
const PIN_ID_RE = /^\d{5,25}$/;

function isPinterestMainHost(host: string): boolean {
  // Matches pinterest.com, www.pinterest.com, tr.pinterest.com, uk.pinterest.com, pinterest.co.uk, pinterest.de, etc.
  return /^(?:[a-z]{2,4}\.)?pinterest\.(?:com|co\.uk|ca|de|fr|es|it|jp|kr|pt|se|ch|at|cl|dk|ie|nz|ph|ru|com\.au|com\.mx|co\.kr)$/.test(
    host
  );
}

function isPinimgHost(host: string): boolean {
  return host === 'pinimg.com' || host.endsWith('.pinimg.com');
}

export function isVerifiedPinimgUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && isPinimgHost(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Upgrades Pinterest CDN thumbnail paths (/236x/, /474x/, /564x/) to crisp 736px wide JPG */
export function upgradePinimgUrl(url: string): string {
  return url.replace(/\/(236x|237x|474x|564x)\//, '/736x/');
}

/**
 * Wraps an external HTTPS image URL via wsrv.nl (open-source Cloudflare image proxy)
 * so it arrives with `Access-Control-Allow-Origin: *` for untainted Canvas export & cutouts.
 */
export function buildCorsSafeProxyUrl(imageUrl: string, maxWidth = 1080): string {
  const params = new URLSearchParams({
    url: imageUrl,
    w: String(maxWidth),
    we: '', // without enlargement
    output: 'webp',
    q: '86',
  });
  return `https://wsrv.nl/?${params.toString()}`;
}

/** Parses any Pinterest Pin, Board, Profile, pin.it shortlink, or direct i.pinimg.com image URL */
export function parsePinterestUrl(raw: string): PinterestTarget | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Support users pasting bare domain without protocol (e.g. "tr.pinterest.com/pin/12345")
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(?:(?:[a-z]{2,4}\.)?pinterest\.|pin\.it\/|i\.pinimg\.com\/)/i.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();

  // 1. Direct Pinterest CDN image (https://i.pinimg.com/...)
  if (isPinimgHost(host)) {
    const httpsHref = parsed.href.replace(/^http:\/\//i, 'https://');
    return { kind: 'direct_image', imageUrl: httpsHref };
  }

  // 2. Mobile app short link (https://pin.it/XXXX)
  if (host === 'pin.it' || host === 'www.pin.it') {
    const seg = parsed.pathname.replace(/^\/+|\/+$/g, '');
    if (!seg) return null;
    return { kind: 'shortlink', url: `https://pin.it/${seg}` };
  }

  // 3. Pinterest main domains (pin / board / profile)
  if (!isPinterestMainHost(host)) return null;

  const segments = parsed.pathname
    .split('/')
    .map((s) => decodeURIComponent(s).trim())
    .filter(Boolean);

  if (segments.length === 0) return null;

  // 3a. Single Pin: /pin/123456789/ or /pin/slug--123456789/
  if (segments[0].toLowerCase() === 'pin' && segments[1]) {
    const exactMatch = segments[1].match(/(\d{5,25})$/);
    if (exactMatch && PIN_ID_RE.test(exactMatch[1])) {
      const pinId = exactMatch[1];
      return {
        kind: 'pin',
        pinId,
        normalizedUrl: `https://www.pinterest.com/pin/${pinId}/`,
      };
    }
    return null;
  }

  const first = segments[0];
  if (RESERVED_PINTEREST_SEGMENTS.has(first.toLowerCase()) || !SAFE_SLUG_RE.test(first)) {
    return null;
  }

  // 3b. Public Board: /username/board-slug/
  if (segments.length >= 2) {
    const second = segments[1];
    if (
      second &&
      !RESERVED_PINTEREST_SEGMENTS.has(second.toLowerCase()) &&
      !second.startsWith('_') &&
      SAFE_SLUG_RE.test(second)
    ) {
      return {
        kind: 'board',
        username: first,
        boardSlug: second,
        normalizedUrl: `https://www.pinterest.com/${first}/${second}/`,
      };
    }
  }

  // 3c. Public Profile: /username/
  return {
    kind: 'user',
    username: first,
    normalizedUrl: `https://www.pinterest.com/${first}/`,
  };
}

interface RawPidgetImageVariant {
  url?: string;
  width?: number;
  height?: number;
}

interface RawPidgetPin {
  id?: string;
  description?: string;
  dominant_color?: string;
  images?: Record<string, RawPidgetImageVariant | undefined>;
}

interface RawPidgetResponse {
  status?: string;
  data?:
    | RawPidgetPin[]
    | {
        pins?: RawPidgetPin[];
        board?: { name?: string; pin_count?: number };
        user?: { full_name?: string };
      };
}

/** Secure JSONP call strictly restricted to https://widgets.pinterest.com/v3/pidgets/ */
function fetchPinterestWidgetJsonpOnce(endpointPath: string, timeoutMs = 8500): Promise<RawPidgetResponse> {
  return new Promise((resolve, reject) => {
    const cbName = `__minePinCb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const win = window as unknown as Record<string, unknown>;
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      try {
        delete win[cbName];
      } catch {
        win[cbName] = undefined;
      }
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new PinterestError('NETWORK_TIMEOUT', 'Pinterest request timed out'));
    }, timeoutMs);

    win[cbName] = (payload: RawPidgetResponse) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(payload);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new PinterestError('NOT_FOUND_OR_PRIVATE', 'Pinterest widget script failed to load'));
    };

    const sep = endpointPath.includes('?') ? '&' : '?';
    script.src = `https://widgets.pinterest.com/v3/pidgets/${endpointPath}${sep}callback=${cbName}`;
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    document.head.appendChild(script);
  });
}

async function fetchPinterestWidgetJsonp(endpointPath: string): Promise<RawPidgetResponse> {
  try {
    return await fetchPinterestWidgetJsonpOnce(endpointPath, 8000);
  } catch {
    await new Promise((r) => window.setTimeout(r, 350));
    return fetchPinterestWidgetJsonpOnce(endpointPath, 8500);
  }
}

function mapRawPin(raw: RawPidgetPin, index: number): PinterestPinItem | null {
  const images = raw.images;
  if (!images) return null;

  const preferred = images['564x'] || images['736x'] || images['orig'] || images['236x'] || images['237x'];
  const thumb = images['236x'] || images['237x'] || preferred;
  const rawFullUrl = preferred?.url;
  const rawThumbUrl = thumb?.url || rawFullUrl;

  if (!rawFullUrl || !rawThumbUrl || !isVerifiedPinimgUrl(rawFullUrl) || !isVerifiedPinimgUrl(rawThumbUrl)) {
    return null;
  }

  const w = preferred?.width || thumb?.width || 400;
  const h = preferred?.height || thumb?.height || 500;
  const aspect = Math.max(0.35, Math.min(2.8, w / Math.max(1, h)));
  const upgraded = upgradePinimgUrl(rawFullUrl);
  const cleanTitle = (raw.description || '').replace(/\s+/g, ' ').trim().slice(0, 72);

  return {
    id: raw.id || `pin-${index}-${Date.now()}`,
    title: cleanTitle,
    thumbUrl: buildCorsSafeProxyUrl(rawThumbUrl, 420),
    fullUrl: buildCorsSafeProxyUrl(upgraded, 1080),
    fallbackUrl: buildCorsSafeProxyUrl(rawFullUrl, 1080),
    rawPinimgUrl: upgraded,
    aspect,
    dominantColor: raw.dominant_color,
  };
}

/** Attempts best-effort free expansion of a pin.it mobile shortlink via CORS-open Microlink */
async function resolvePinItShortlink(shortUrl: string): Promise<PinterestFetchResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(shortUrl)}`, {
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new PinterestError('SHORTLINK_UNRESOLVED', 'Could not expand pin.it shortlink');
    }
    const json = (await res.json()) as {
      status?: string;
      data?: {
        url?: string;
        title?: string;
        image?: { url?: string; width?: number; height?: number };
      };
    };

    const resolvedPageUrl = json?.data?.url;
    if (resolvedPageUrl) {
      const parsedInner = parsePinterestUrl(resolvedPageUrl);
      if (parsedInner && parsedInner.kind !== 'shortlink') {
        return await fetchPinterestTarget(parsedInner);
      }
    }

    const imgUrl = json?.data?.image?.url;
    if (imgUrl && isVerifiedPinimgUrl(imgUrl)) {
      const upgraded = upgradePinimgUrl(imgUrl);
      const w = json?.data?.image?.width || 4;
      const h = json?.data?.image?.height || 5;
      return {
        kind: 'pin',
        sourceTitle: (json?.data?.title || 'Pinterest Pin').slice(0, 72),
        pins: [
          {
            id: `pinit-${Date.now()}`,
            title: (json?.data?.title || '').slice(0, 72),
            thumbUrl: buildCorsSafeProxyUrl(imgUrl, 420),
            fullUrl: buildCorsSafeProxyUrl(upgraded, 1080),
            fallbackUrl: buildCorsSafeProxyUrl(imgUrl, 1080),
            rawPinimgUrl: upgraded,
            aspect: Math.max(0.35, Math.min(2.8, w / Math.max(1, h))),
          },
        ],
      };
    }

    throw new PinterestError('SHORTLINK_UNRESOLVED', 'Shortlink did not expose a Pinterest image');
  } catch (err) {
    if (err instanceof PinterestError) throw err;
    throw new PinterestError('SHORTLINK_UNRESOLVED', 'Shortlink lookup failed');
  } finally {
    window.clearTimeout(timer);
  }
}

/** Fetches 1 pin or up to 50 public board/profile pins directly in the browser ($0 cost) */
export async function fetchPinterestTarget(target: PinterestTarget): Promise<PinterestFetchResult> {
  if (target.kind === 'direct_image') {
    const upgraded = upgradePinimgUrl(target.imageUrl);
    return {
      kind: 'direct_image',
      sourceTitle: 'Pinterest',
      pins: [
        {
          id: `pinimg-${Date.now()}`,
          title: '',
          thumbUrl: buildCorsSafeProxyUrl(target.imageUrl, 420),
          fullUrl: buildCorsSafeProxyUrl(upgraded, 1080),
          fallbackUrl: buildCorsSafeProxyUrl(target.imageUrl, 1080),
          rawPinimgUrl: upgraded,
          aspect: 0.8,
        },
      ],
    };
  }

  if (target.kind === 'shortlink') {
    return resolvePinItShortlink(target.url);
  }

  if (target.kind === 'pin') {
    const res = await fetchPinterestWidgetJsonp(`pins/info/?pin_ids=${encodeURIComponent(target.pinId)}`);
    const rawList = Array.isArray(res?.data) ? res.data : [];
    const pins = rawList.map(mapRawPin).filter((p): p is PinterestPinItem => p !== null);
    if (res?.status !== 'success' || pins.length === 0) {
      throw new PinterestError('NOT_FOUND_OR_PRIVATE', 'Pin not found or private');
    }
    return {
      kind: 'pin',
      sourceTitle: pins[0].title || `Pin #${target.pinId}`,
      pinCount: pins.length,
      pins,
    };
  }

  if (target.kind === 'board') {
    const res = await fetchPinterestWidgetJsonp(
      `boards/${encodeURIComponent(target.username)}/${encodeURIComponent(target.boardSlug)}/pins/`
    );
    const dataObj = res?.data && !Array.isArray(res.data) ? res.data : null;
    const rawPins = dataObj?.pins || [];
    const pins = rawPins.map(mapRawPin).filter((p): p is PinterestPinItem => p !== null);
    if (res?.status !== 'success' || pins.length === 0) {
      throw new PinterestError('NOT_FOUND_OR_PRIVATE', 'Board not found or private');
    }
    return {
      kind: 'board',
      sourceTitle: dataObj?.board?.name || target.boardSlug,
      pinCount: dataObj?.board?.pin_count || pins.length,
      pins,
    };
  }

  // Public user profile pins
  const res = await fetchPinterestWidgetJsonp(`users/${encodeURIComponent(target.username)}/pins/`);
  const dataObj = res?.data && !Array.isArray(res.data) ? res.data : null;
  const rawPins = dataObj?.pins || [];
  const pins = rawPins.map(mapRawPin).filter((p): p is PinterestPinItem => p !== null);
  if (res?.status !== 'success' || pins.length === 0) {
    throw new PinterestError('NOT_FOUND_OR_PRIVATE', 'Profile has no public pins');
  }
  return {
    kind: 'user',
    sourceTitle: dataObj?.user?.full_name || `@${target.username}`,
    pinCount: pins.length,
    pins,
  };
}
