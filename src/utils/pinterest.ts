import { LAUNCH_CONFIG } from '../config/launch.ts';

/**
 * Zero-cost ($0) client-side Pinterest Pin, Board & Profile importer for MINE.
 * Uses optional self-owned Cloudflare Edge Worker (`VITE_EDGE_PROXY_URL`, 100k req/day free)
 * as primary zero-SPOF gateway, with Pinterest's official public widget CORS JSON endpoints
 * (`widgets.pinterest.com/v3/pidgets/`) + `wsrv.nl` as automatic fallback.
 * ZERO third-party <script> JSONP injection — compatible with strict CSP `script-src 'self'`.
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
  /** Direct i.pinimg.com thumbnail URL for fast, rate-limit-free grid browsing */
  thumbUrl: string;
  /** CORS-enabled 1080px proxy URL used once when encoding the chosen pin to an offline DataURL */
  fullUrl: string;
  /** Secondary CORS-enabled proxy URL (wsrv.nl / original size variant) for multi-origin redundancy */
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

// Strict slug whitelist: Unicode letters/digits, underscore, hyphen ONLY (blocks dots -> no `..` / `%2e%2e` traversal)
const SAFE_SLUG_RE = /^[\p{L}\p{N}_-]{1,90}$/u;
const PIN_ID_RE = /^\d{5,25}$/;
const SHORTLINK_SEG_RE = /^[a-zA-Z0-9_-]{3,40}$/;

function isPinterestMainHost(host: string): boolean {
  // Matches pinterest.com, www.pinterest.com, tr.pinterest.com, uk.pinterest.com, pinterest.co.uk, pinterest.de, etc.
  return /^(?:[a-z]{2,4}\.)?pinterest\.(?:com|co\.uk|ca|de|fr|es|it|jp|kr|pt|se|ch|at|cl|dk|ie|nz|ph|ru|tw|com\.au|com\.mx|com\.br|co\.kr)$/.test(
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

function buildWsrvProxyUrl(imageUrl: string, maxWidth = 1200): string {
  const params = new URLSearchParams({
    url: imageUrl,
    w: String(maxWidth),
    we: '', // without enlargement
    output: 'jpg',
    q: '88',
  });
  return `https://wsrv.nl/?${params.toString()}`;
}

/**
 * Wraps a verified `pinimg.com` HTTPS image URL so it arrives with CORS headers for one-time
 * conversion into an untainted on-device offline DataURL.
 * Prefers self-owned Cloudflare Edge Worker (`VITE_EDGE_PROXY_URL/pin-img`) when configured,
 * falling back to `wsrv.nl` cleanly.
 */
export function buildCorsSafeProxyUrl(
  imageUrl: string,
  maxWidth = 1200,
  edgeProxyOverride?: string
): string {
  const edgeBase = (edgeProxyOverride ?? LAUNCH_CONFIG.edgeProxyUrl).trim().replace(/\/+$/, '');
  if (edgeBase && isVerifiedPinimgUrl(imageUrl)) {
    return `${edgeBase}/pin-img?url=${encodeURIComponent(imageUrl)}`;
  }
  return buildWsrvProxyUrl(imageUrl, maxWidth);
}

function safeDecodeSegment(seg: string): string | null {
  try {
    return decodeURIComponent(seg).trim();
  } catch {
    return null;
  }
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  hellip: '…',
};

/** Pure-JS safe HTML entity decoder (never touches innerHTML / DOM) */
export function decodeHtmlEntities(input: string): string {
  if (!input || !input.includes('&')) return input;
  return input.replace(/&(?:#(\d{1,7})|#x([0-9a-fA-F]{1,6})|([a-zA-Z]{2,8}));/g, (match, dec, hex, named) => {
    if (dec) {
      const cp = Number.parseInt(dec, 10);
      if (cp >= 0x20 && cp <= 0x10ffff) {
        try {
          return String.fromCodePoint(cp);
        } catch {
          return match;
        }
      }
      return match;
    }
    if (hex) {
      const cp = Number.parseInt(hex, 16);
      if (cp >= 0x20 && cp <= 0x10ffff) {
        try {
          return String.fromCodePoint(cp);
        } catch {
          return match;
        }
      }
      return match;
    }
    if (named) {
      return NAMED_HTML_ENTITIES[named.toLowerCase()] ?? match;
    }
    return match;
  });
}

// Reject raw path-traversal segments BEFORE new URL() collapses "/user/%2e%2e/other/" -> "/other/"
const RAW_TRAVERSAL_RE = /(?:^|[/?#\\])(?:\.\.?|%2e%2e|%2e|%252e%252e)(?:[/?#\\]|$)/i;

/** Extracts a Pinterest / pin.it / pinimg URL even when mobile Share sheets include caption prose around the link */
function extractPinterestUrlToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Look for an explicit http(s) URL first (mobile Pinterest shares often say "Bu Pine göz at! https://pin.it/xyz")
  const explicitMatch = trimmed.match(/https?:\/\/[^\s<>"')]+/i);
  if (explicitMatch) {
    return explicitMatch[0].replace(/[.,!?;:]+$/, '');
  }
  // Or bare domain pasted inside prose (e.g. "pin.it/abc123" or "tr.pinterest.com/user/board")
  const bareMatch = trimmed.match(
    /(?:(?:[a-z]{2,4}\.)?pinterest\.[a-z.]{2,10}\/[^\s<>"')]+|pin\.it\/[^\s<>"')]+|i\.pinimg\.com\/[^\s<>"')]+)/i
  );
  if (bareMatch) {
    return bareMatch[0].replace(/[.,!?;:]+$/, '');
  }
  return trimmed;
}

/** Parses any Pinterest Pin, Board, Profile, pin.it shortlink, or direct i.pinimg.com image URL */
export function parsePinterestUrl(raw: string): PinterestTarget | null {
  const extracted = extractPinterestUrlToken(raw);
  if (!extracted) return null;

  // Support users pasting bare domain without protocol (e.g. "tr.pinterest.com/pin/12345")
  const candidate = /^https?:\/\//i.test(extracted)
    ? extracted
    : /^(?:(?:[a-z]{2,4}\.)?pinterest\.|pin\.it\/|i\.pinimg\.com\/)/i.test(extracted)
    ? `https://${extracted}`
    : extracted;

  // Inspect raw path before WHATWG URL normalization can silently resolve ".." or "%2e%2e"
  const afterScheme = candidate.replace(/^https?:\/\//i, '');
  const firstSlashIdx = afterScheme.indexOf('/');
  const rawPathAndQuery = firstSlashIdx >= 0 ? afterScheme.slice(firstSlashIdx) : '';
  if (rawPathAndQuery && (RAW_TRAVERSAL_RE.test(rawPathAndQuery) || rawPathAndQuery.includes('\\'))) {
    return null;
  }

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
    const rawSeg = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '';
    const seg = safeDecodeSegment(rawSeg);
    if (!seg || !SHORTLINK_SEG_RE.test(seg)) return null;
    return { kind: 'shortlink', url: `https://pin.it/${seg}` };
  }

  // 3. Pinterest main domains (pin / board / profile)
  if (!isPinterestMainHost(host)) return null;

  const rawSegments = parsed.pathname.split('/').filter(Boolean);
  const segments: string[] = [];
  for (const rawSeg of rawSegments) {
    const decoded = safeDecodeSegment(rawSeg);
    if (decoded === null) return null;
    if (decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
      return null;
    }
    if (decoded) segments.push(decoded);
  }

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

  // Reject any path containing dot-traversal anywhere in subsequent segments too
  const first = segments[0];
  if (RESERVED_PINTEREST_SEGMENTS.has(first.toLowerCase()) || !SAFE_SLUG_RE.test(first)) {
    return null;
  }

  // 3b. Public Board: /username/board-slug/
  if (segments.length >= 2) {
    const second = segments[1];
    if (
      !second ||
      RESERVED_PINTEREST_SEGMENTS.has(second.toLowerCase()) ||
      second.startsWith('_') ||
      !SAFE_SLUG_RE.test(second)
    ) {
      return null;
    }
    return {
      kind: 'board',
      username: first,
      boardSlug: second,
      normalizedUrl: `https://www.pinterest.com/${first}/${second}/`,
    };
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

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new PinterestError('NOT_FOUND_OR_PRIVATE', `Pinterest HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof PinterestError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new PinterestError('NETWORK_TIMEOUT', 'Pinterest request timed out');
    }
    throw new PinterestError('NOT_FOUND_OR_PRIVATE', 'Pinterest widget fetch failed');
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Pure CORS JSON fetch preferring self-owned Cloudflare Edge Worker (`/pin-meta`, 15-min edge cache)
 * when configured, falling back automatically to https://widgets.pinterest.com/v3/pidgets/.
 */
async function fetchPinterestWidgetJson(endpointPath: string): Promise<RawPidgetResponse> {
  const edgeBase = LAUNCH_CONFIG.edgeProxyUrl;
  if (edgeBase) {
    try {
      return await fetchJsonWithTimeout<RawPidgetResponse>(
        `${edgeBase}/pin-meta?path=${encodeURIComponent(endpointPath)}`,
        7500
      );
    } catch {
      // Edge temporarily unreachable -> seamlessly fall back to direct Pinterest widget endpoint
    }
  }

  const directUrl = `https://widgets.pinterest.com/v3/pidgets/${endpointPath}`;
  try {
    return await fetchJsonWithTimeout<RawPidgetResponse>(directUrl, 7500);
  } catch {
    await new Promise((r) => globalThis.setTimeout(r, 320));
    return fetchJsonWithTimeout<RawPidgetResponse>(directUrl, 8000);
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
  const cleanTitle = decodeHtmlEntities(raw.description || '').replace(/\s+/g, ' ').trim().slice(0, 72);
  const safeColor =
    typeof raw.dominant_color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(raw.dominant_color)
      ? raw.dominant_color
      : undefined;

  return {
    id: raw.id || `pin-${index}-${Date.now()}`,
    title: cleanTitle,
    // Direct i.pinimg.com CDN URL for fast, zero-proxy grid thumbnails
    thumbUrl: rawThumbUrl,
    fullUrl: buildCorsSafeProxyUrl(upgraded, 1200),
    // Multi-origin redundancy: if Edge proxy is primary, wsrv.nl acts as automatic backup!
    fallbackUrl: LAUNCH_CONFIG.edgeProxyUrl
      ? buildWsrvProxyUrl(upgraded, 1200)
      : buildWsrvProxyUrl(rawFullUrl, 1200),
    rawPinimgUrl: upgraded,
    aspect,
    dominantColor: safeColor,
  };
}

/**
 * Expands a `pin.it` mobile shortlink:
 * 1. Primary (0 rate-limit): self-owned Cloudflare Edge Worker (`/pin-resolve`) following HTTP 301/302 directly.
 * 2. Fallback: CORS-open Microlink metadata resolver when Edge Worker isn't configured yet.
 */
async function resolvePinItShortlink(shortUrl: string): Promise<PinterestFetchResult> {
  const edgeBase = LAUNCH_CONFIG.edgeProxyUrl;
  if (edgeBase) {
    try {
      const edgeJson = await fetchJsonWithTimeout<{ ok?: boolean; resolvedUrl?: string }>(
        `${edgeBase}/pin-resolve?url=${encodeURIComponent(shortUrl)}`,
        5500
      );
      if (edgeJson?.ok && edgeJson.resolvedUrl) {
        const parsedInner = parsePinterestUrl(edgeJson.resolvedUrl);
        if (parsedInner && parsedInner.kind !== 'shortlink') {
          return await fetchPinterestTarget(parsedInner);
        }
      }
    } catch {
      // Fall back cleanly to Microlink below if Edge is unreachable
    }
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(shortUrl)}`, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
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
      const decodedTitle = decodeHtmlEntities(json?.data?.title || '').replace(/\s+/g, ' ').trim();
      return {
        kind: 'pin',
        sourceTitle: (decodedTitle || 'Pinterest Pin').slice(0, 72),
        pins: [
          {
            id: `pinit-${Date.now()}`,
            title: decodedTitle.slice(0, 72),
            thumbUrl: imgUrl,
            fullUrl: buildCorsSafeProxyUrl(upgraded, 1200),
            fallbackUrl: buildWsrvProxyUrl(imgUrl, 1200),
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
    globalThis.clearTimeout(timer);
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
          thumbUrl: target.imageUrl,
          fullUrl: buildCorsSafeProxyUrl(upgraded, 1200),
          fallbackUrl: buildCorsSafeProxyUrl(target.imageUrl, 1200),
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
    const res = await fetchPinterestWidgetJson(`pins/info/?pin_ids=${encodeURIComponent(target.pinId)}`);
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
    const res = await fetchPinterestWidgetJson(
      `boards/${encodeURIComponent(target.username)}/${encodeURIComponent(target.boardSlug)}/pins/`
    );
    const dataObj = res?.data && !Array.isArray(res.data) ? res.data : null;
    const rawPins = dataObj?.pins || [];
    const pins = rawPins.map(mapRawPin).filter((p): p is PinterestPinItem => p !== null);
    if (res?.status !== 'success' || pins.length === 0) {
      throw new PinterestError('NOT_FOUND_OR_PRIVATE', 'Board not found or private');
    }
    const cleanBoardName = decodeHtmlEntities(dataObj?.board?.name || '').replace(/\s+/g, ' ').trim();
    return {
      kind: 'board',
      sourceTitle: cleanBoardName || target.boardSlug,
      pinCount: dataObj?.board?.pin_count || pins.length,
      pins,
    };
  }

  // Public user profile pins
  const res = await fetchPinterestWidgetJson(`users/${encodeURIComponent(target.username)}/pins/`);
  const dataObj = res?.data && !Array.isArray(res.data) ? res.data : null;
  const rawPins = dataObj?.pins || [];
  const pins = rawPins.map(mapRawPin).filter((p): p is PinterestPinItem => p !== null);
  if (res?.status !== 'success' || pins.length === 0) {
    throw new PinterestError('NOT_FOUND_OR_PRIVATE', 'Profile has no public pins');
  }
  const cleanFullName = decodeHtmlEntities(dataObj?.user?.full_name || '').replace(/\s+/g, ' ').trim();
  return {
    kind: 'user',
    sourceTitle: cleanFullName || `@${target.username}`,
    pinCount: pins.length,
    pins,
  };
}
