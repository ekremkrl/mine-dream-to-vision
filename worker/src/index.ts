/**
 * MINE — Dream to Vision · Zero-Cost Cloudflare Edge Worker (`api.visionbymine.com`)
 *
 * Eliminates all 3 third-party SPOFs on Cloudflare's free tier (100,000 req/day, $0/mo):
 *  1. GET /pin-resolve?url=https://pin.it/...   -> Direct HTTP 301/302 redirect expansion (replaces Microlink 50/day limit!)
 *  2. GET /pin-img?url=https://i.pinimg.com/... -> CORS-safe verified pinimg.com image proxy with 24h Edge Cache (replaces wsrv.nl SPOF!)
 *  3. GET /pin-meta?path=...                    -> 15-min Edge-cached Pinterest widget JSON + HTML OG fallback for single pins
 *  4. GET /drand/:round                         -> 5th immutable backup mirror for League of Entropy Quicknet timelock capsules
 *  5. GET /health                               -> Liveness check
 *
 * Security:
 *  - Strict CORS origin allowlist (visionbymine.com + localhost dev)
 *  - SSRF-proof host allowlists on every route & every redirect hop (HTTPS-only, zero private IPs)
 *  - Strict MIME & byte-size validation on /pin-img (blocks SVG/HTML)
 *  - Zero cookies, zero user PII, zero database
 */

import {
  getSubscriberLocalClock,
  isAllowedPushEndpoint,
  isValidDateYmd,
  isValidTimeZone,
  isValidZodiacSign,
  selectNotificationForSubscriber,
  sendWebPushMessage,
  sha256Hex,
  type KVNamespaceLike,
  type StoredPushSubscription,
} from './push.ts';

export interface Env {
  ALLOWED_ORIGINS?: string;
  PUSH_KV?: KVNamespaceLike;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

const DEFAULT_ALLOWED_ORIGINS = new Set([
  'https://visionbymine.com',
  'https://www.visionbymine.com',
  'http://localhost:5173',
  'http://localhost:4173',
]);

const QUICKNET_CHAIN_HASH =
  '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const PIN_IT_PATH_RE = /^\/[a-zA-Z0-9_-]{3,40}\/?$/;
const SAFE_SLUG_SEGMENT = '(?:[a-zA-Z0-9_-]|%(?!(?:2[eEfF]|5[cC]|00))[0-9a-fA-F]{2}){1,180}';
const SAFE_PIDGETS_PATH_PATTERNS = [
  /^pins\/info\/\?pin_ids=\d{5,25}$/,
  new RegExp(`^boards/${SAFE_SLUG_SEGMENT}/${SAFE_SLUG_SEGMENT}/pins/$`),
  new RegExp(`^users/${SAFE_SLUG_SEGMENT}/pins/$`),
];

function isAllowedOrigin(origin: string | null, env: Env): string | null {
  if (!origin) return null;
  if (DEFAULT_ALLOWED_ORIGINS.has(origin)) return origin;
  if (env.ALLOWED_ORIGINS) {
    const extras = env.ALLOWED_ORIGINS.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (extras.includes(origin)) return origin;
  }
  return null;
}

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    Vary: 'Origin',
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Accept, Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

function jsonResponse(
  body: unknown,
  status: number,
  origin: string | null,
  cacheControl = 'no-store'
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      ...corsHeaders(origin),
    },
  });
}

function isPinterestHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return /^(?:[a-z]{2,4}\.)?pinterest\.(?:com|co\.uk|ca|de|fr|es|it|jp|kr|pt|se|ch|at|cl|dk|ie|nz|ph|ru|tw|com\.au|com\.mx|com\.br|co\.kr)$/.test(
    h
  );
}

function isPinimgHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'pinimg.com' || h.endsWith('.pinimg.com');
}

function isPinItHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'pin.it' || h === 'www.pin.it';
}

async function handlePinResolve(reqUrl: URL, origin: string | null): Promise<Response> {
  const raw = (reqUrl.searchParams.get('url') || '').trim();
  let current: URL;
  try {
    current = new URL(raw);
  } catch {
    return jsonResponse({ ok: false, error: 'INVALID_URL' }, 400, origin);
  }
  if (current.protocol !== 'https:' || !isPinItHost(current.hostname) || !PIN_IT_PATH_RE.test(current.pathname)) {
    return jsonResponse({ ok: false, error: 'INVALID_PIN_IT_URL' }, 400, origin);
  }

  let currentUrl = `https://pin.it${current.pathname}`;
  for (let hop = 0; hop < 4; hop++) {
    let res: Response;
    try {
      res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; MINEVisionStudio/1.0; +https://visionbymine.com)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
    } catch {
      return jsonResponse({ ok: false, error: 'UPSTREAM_UNREACHABLE' }, 502, origin);
    }
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) {
      let nextUrl: URL;
      try {
        nextUrl = new URL(loc, currentUrl);
      } catch {
        return jsonResponse({ ok: false, error: 'INVALID_REDIRECT' }, 502, origin);
      }
      if (nextUrl.protocol !== 'https:') {
        return jsonResponse({ ok: false, error: 'NON_HTTPS_REDIRECT' }, 502, origin);
      }
      if (isPinterestHost(nextUrl.hostname)) {
        // Strip tracking query params; keep clean canonical Pinterest URL
        const clean = `https://${nextUrl.hostname}${nextUrl.pathname}`;
        return jsonResponse(
          { ok: true, resolvedUrl: clean },
          200,
          origin,
          'public, max-age=86400'
        );
      }
      if (isPinItHost(nextUrl.hostname)) {
        currentUrl = nextUrl.href;
        continue;
      }
      return jsonResponse({ ok: false, error: 'DISALLOWED_REDIRECT_HOST' }, 502, origin);
    }
    break;
  }

  return jsonResponse({ ok: false, error: 'UNRESOLVED_SHORTLINK' }, 404, origin);
}

async function handlePinImg(reqUrl: URL, origin: string | null): Promise<Response> {
  const raw = (reqUrl.searchParams.get('url') || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return jsonResponse({ ok: false, error: 'INVALID_URL' }, 400, origin);
  }
  if (parsed.protocol !== 'https:' || !isPinimgHost(parsed.hostname)) {
    return jsonResponse({ ok: false, error: 'ONLY_PINIMG_ALLOWED' }, 403, origin);
  }

  let fetchUrl = parsed.href;
  let upstream: Response | null = null;
  for (let hop = 0; hop < 2; hop++) {
    try {
      // Cloudflare Workers only accepts 'follow' or 'manual' redirect modes; enforce pinimg host check manually
      upstream = await fetch(fetchUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'image/jpeg,image/png,image/webp,image/avif,*/*;q=0.8',
        },
        cf: { cacheTtl: 86400, cacheEverything: true },
      } as RequestInit);
    } catch {
      return jsonResponse({ ok: false, error: 'UPSTREAM_FETCH_FAILED' }, 502, origin);
    }

    if (upstream.status >= 300 && upstream.status < 400) {
      const loc = upstream.headers.get('location');
      if (!loc) return jsonResponse({ ok: false, error: 'INVALID_IMAGE_REDIRECT' }, 502, origin);
      let nextUrl: URL;
      try {
        nextUrl = new URL(loc, fetchUrl);
      } catch {
        return jsonResponse({ ok: false, error: 'INVALID_IMAGE_REDIRECT' }, 502, origin);
      }
      if (nextUrl.protocol !== 'https:' || !isPinimgHost(nextUrl.hostname)) {
        return jsonResponse({ ok: false, error: 'DISALLOWED_IMAGE_REDIRECT' }, 403, origin);
      }
      fetchUrl = nextUrl.href;
      continue;
    }
    break;
  }

  if (!upstream || !upstream.ok) {
    const code = upstream?.status || 502;
    return jsonResponse({ ok: false, error: `UPSTREAM_${code}` }, code === 404 ? 404 : 502, origin);
  }

  const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(contentType)) {
    return jsonResponse({ ok: false, error: 'DISALLOWED_CONTENT_TYPE' }, 415, origin);
  }

  const contentLen = Number(upstream.headers.get('content-length') || '0');
  if (contentLen > MAX_IMAGE_BYTES) {
    return jsonResponse({ ok: false, error: 'IMAGE_TOO_LARGE' }, 413, origin);
  }

  let bytes: Uint8Array;
  if (upstream.body && typeof upstream.body.getReader === 'function') {
    const reader = upstream.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          total += value.byteLength;
          if (total > MAX_IMAGE_BYTES) {
            await reader.cancel().catch(() => {});
            return jsonResponse({ ok: false, error: 'IMAGE_TOO_LARGE' }, 413, origin);
          }
          chunks.push(value);
        }
      }
    } catch {
      return jsonResponse({ ok: false, error: 'UPSTREAM_STREAM_ERROR' }, 502, origin);
    }
    if (total === 0) {
      return jsonResponse({ ok: false, error: 'INVALID_IMAGE_SIZE' }, 413, origin);
    }
    bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    const buf = await upstream.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) {
      return jsonResponse({ ok: false, error: 'INVALID_IMAGE_SIZE' }, 413, origin);
    }
    bytes = new Uint8Array(buf);
  }

  return new Response(bytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400, immutable',
      ...corsHeaders(origin),
    },
  });
}

async function fallbackPinOgMetadata(pinId: string): Promise<unknown | null> {
  try {
    const res = await fetch(`https://www.pinterest.com/pin/${pinId}/`, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; MINEVisionStudio/1.0; +https://visionbymine.com)',
        Accept: 'text/html',
      },
    });
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 120_000);
    const imgMatch =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https:\/\/[^"']+pinimg\.com\/[^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["'](https:\/\/[^"']+pinimg\.com\/[^"']+)["'][^>]+property=["']og:image["']/i);
    if (!imgMatch || !imgMatch[1]) return null;
    const rawImg = imgMatch[1];
    let parsedImg: URL;
    try {
      parsedImg = new URL(rawImg);
    } catch {
      return null;
    }
    if (parsedImg.protocol !== 'https:' || !isPinimgHost(parsedImg.hostname)) return null;

    const titleMatch =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{1,160})["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']{1,160})["'][^>]+property=["']og:title["']/i);

    return {
      status: 'success',
      data: [
        {
          id: pinId,
          description: titleMatch?.[1] || '',
          images: {
            '736x': { url: rawImg, width: 736, height: 920 },
            '236x': { url: rawImg.replace(/\/(736x|originals|564x)\//, '/236x/'), width: 236, height: 295 },
          },
        },
      ],
    };
  } catch {
    return null;
  }
}

async function handlePinMeta(reqUrl: URL, origin: string | null): Promise<Response> {
  const endpointPath = (reqUrl.searchParams.get('path') || '').trim();
  const isSafe = SAFE_PIDGETS_PATH_PATTERNS.some((re) => re.test(endpointPath));
  if (!isSafe) {
    return jsonResponse({ ok: false, error: 'INVALID_PIDGETS_PATH' }, 400, origin);
  }

  const upstreamUrl = `https://widgets.pinterest.com/v3/pidgets/${endpointPath}`;
  let res: Response | null = null;
  try {
    res = await fetch(upstreamUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; MINEVisionStudio/1.0; +https://visionbymine.com)',
      },
      cf: { cacheTtl: 900, cacheEverything: true },
    } as RequestInit);
  } catch {
    res = null;
  }

  if (res && res.ok) {
    const text = await res.text();
    return new Response(text, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=900',
        ...corsHeaders(origin),
      },
    });
  }

  // Automatic HTML OG fallback if pidgets ever rate-limits single pin lookups!
  const pinMatch = endpointPath.match(/^pins\/info\/\?pin_ids=(\d{5,25})$/);
  if (pinMatch) {
    const ogPayload = await fallbackPinOgMetadata(pinMatch[1]);
    if (ogPayload) {
      return jsonResponse(ogPayload, 200, origin, 'public, max-age=900');
    }
  }

  const status = res?.status || 502;
  return jsonResponse({ ok: false, error: `PINTEREST_HTTP_${status}` }, status === 404 ? 404 : 502, origin);
}

async function handleDrandMirror(roundParam: string, origin: string | null): Promise<Response> {
  const isLatest = roundParam === 'latest';
  if (!isLatest && !/^\d{1,12}$/.test(roundParam)) {
    return jsonResponse({ ok: false, error: 'INVALID_DRAND_ROUND' }, 400, origin);
  }

  const mirrors = [
    `https://drand.cloudflare.com/${QUICKNET_CHAIN_HASH}/public/${roundParam}`,
    `https://api.drand.sh/${QUICKNET_CHAIN_HASH}/public/${roundParam}`,
  ];

  for (const url of mirrors) {
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cf: { cacheTtl: isLatest ? 3 : 31536000, cacheEverything: true },
      } as RequestInit);
      if (res.status === 404 || res.status === 400 || res.status === 425) {
        return jsonResponse({ ok: false, error: 'ROUND_NOT_READY' }, 404, origin, 'no-store');
      }
      if (res.ok) {
        const body = await res.text();
        return new Response(body, {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': isLatest ? 'public, max-age=3' : 'public, max-age=31536000, immutable',
            ...corsHeaders(origin),
          },
        });
      }
    } catch {
      // Try next upstream mirror
    }
  }

  return jsonResponse({ ok: false, error: 'DRAND_UNREACHABLE' }, 502, origin);
}

const SUB_PREFIX = 'sub:';
const SUB_TTL_SECONDS = 365 * 24 * 3600;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

function isPushConfigured(env: Env): boolean {
  return Boolean(
    env.PUSH_KV &&
      env.VAPID_PUBLIC_KEY &&
      env.VAPID_PRIVATE_KEY &&
      env.VAPID_PUBLIC_KEY.length >= 80 &&
      env.VAPID_PRIVATE_KEY.length >= 40
  );
}

async function readSafeJsonBody(request: Request, maxBytes = 8192): Promise<Record<string, unknown> | null> {
  try {
    const declaredLen = Number(request.headers.get('content-length') || '0');
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      return null;
    }
    let raw = '';
    if (request.body && typeof request.body.getReader === 'function') {
      const reader = request.body.getReader();
      const decoder = new TextDecoder();
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            return null;
          }
          raw += decoder.decode(value, { stream: true });
        }
      }
      raw += decoder.decode();
    } else {
      raw = await request.text();
      if (raw.length > maxBytes) return null;
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function parseOptionalManageToken(body: Record<string, unknown>): string | null {
  const raw = typeof body.manageToken === 'string' ? body.manageToken.trim() : '';
  if (!raw || raw.length < 24 || raw.length > 128 || !/^[A-Za-z0-9_-]+$/.test(raw)) {
    return null;
  }
  return raw;
}

function parseValidatedPushKeys(body: Record<string, unknown>): {
  endpoint: string;
  p256dh: string;
  auth: string;
} | null {
  const subRaw =
    body.subscription && typeof body.subscription === 'object'
      ? (body.subscription as Record<string, unknown>)
      : body;
  const endpoint = typeof subRaw.endpoint === 'string' ? subRaw.endpoint.trim() : '';
  if (!endpoint || endpoint.length > 2048 || !isAllowedPushEndpoint(endpoint)) return null;

  const keysRaw =
    subRaw.keys && typeof subRaw.keys === 'object' ? (subRaw.keys as Record<string, unknown>) : null;
  const p256dh = typeof keysRaw?.p256dh === 'string' ? keysRaw.p256dh.trim() : '';
  const auth = typeof keysRaw?.auth === 'string' ? keysRaw.auth.trim() : '';
  if (
    p256dh.length < 80 ||
    p256dh.length > 120 ||
    !BASE64URL_RE.test(p256dh) ||
    auth.length < 20 ||
    auth.length > 40 ||
    !BASE64URL_RE.test(auth)
  ) {
    return null;
  }

  return { endpoint, p256dh, auth };
}

async function handlePushSubscribe(request: Request, env: Env, origin: string | null): Promise<Response> {
  if (!origin) return jsonResponse({ ok: false, error: 'FORBIDDEN_ORIGIN' }, 403, origin);
  if (!isPushConfigured(env) || !env.PUSH_KV) {
    return jsonResponse({ ok: false, error: 'PUSH_NOT_CONFIGURED' }, 503, origin);
  }
  const body = await readSafeJsonBody(request);
  if (!body) return jsonResponse({ ok: false, error: 'INVALID_JSON' }, 400, origin);

  const subKeys = parseValidatedPushKeys(body);
  if (!subKeys) return jsonResponse({ ok: false, error: 'INVALID_SUBSCRIPTION' }, 400, origin);

  const manageToken = parseOptionalManageToken(body);
  const manageTokenHash = manageToken ? await sha256Hex(manageToken) : undefined;

  const lang: 'tr' | 'en' = body.lang === 'tr' ? 'tr' : 'en';
  const tz = isValidTimeZone(body.tz) ? body.tz : 'UTC';
  const rawHour = Number(body.preferredHour);
  const preferredHour = Number.isFinite(rawHour) ? Math.max(7, Math.min(22, Math.round(rawHour))) : 9;

  const rawPrefs =
    body.prefs && typeof body.prefs === 'object' ? (body.prefs as Record<string, unknown>) : {};
  const ritualVal = rawPrefs.visionRitual;
  const visionRitual: 'off' | 'weekly' | 'daily' =
    ritualVal === 'daily' || ritualVal === 'weekly' || ritualVal === 'off' ? ritualVal : 'weekly';

  const keyHash = await sha256Hex(subKeys.endpoint);
  const kvKey = `${SUB_PREFIX}${keyHash}`;
  let existingLastSent: string | undefined;
  let existingTokenHash: string | undefined;
  try {
    const prev = (await env.PUSH_KV.get(kvKey, 'json')) as Partial<StoredPushSubscription> | null;
    if (prev) {
      if (typeof prev.lastSentDate === 'string' && isValidDateYmd(prev.lastSentDate)) {
        existingLastSent = prev.lastSentDate;
      }
      if (typeof prev.manageTokenHash === 'string' && prev.manageTokenHash.length === 64) {
        existingTokenHash = prev.manageTokenHash;
        const keysMatch =
          prev.keys?.p256dh === subKeys.p256dh && prev.keys?.auth === subKeys.auth;
        if (!keysMatch && manageTokenHash !== existingTokenHash) {
          return jsonResponse({ ok: false, error: 'OWNERSHIP_MISMATCH' }, 403, origin);
        }
      }
    }
  } catch {
    // Ignore read error on first write
  }

  const record: StoredPushSubscription = {
    endpoint: subKeys.endpoint,
    keys: { p256dh: subKeys.p256dh, auth: subKeys.auth },
    lang,
    tz,
    preferredHour,
    prefs: {
      dailyAstrology: Boolean(rawPrefs.dailyAstrology),
      lunarCycles: rawPrefs.lunarCycles !== false,
      monthlyStart: rawPrefs.monthlyStart !== false,
      visionRitual,
      capsuleUnlock: rawPrefs.capsuleUnlock !== false,
    },
    ...(isValidZodiacSign(body.sunSign) ? { sunSign: body.sunSign } : {}),
    ...(isValidZodiacSign(body.risingSign) ? { risingSign: body.risingSign } : {}),
    ...(isValidDateYmd(body.capsuleUnlockDate) ? { capsuleUnlockDate: body.capsuleUnlockDate } : {}),
    ...(existingLastSent ? { lastSentDate: existingLastSent } : {}),
    ...(manageTokenHash || existingTokenHash
      ? { manageTokenHash: manageTokenHash || existingTokenHash }
      : {}),
    updatedAt: new Date().toISOString(),
  };

  await env.PUSH_KV.put(kvKey, JSON.stringify(record), { expirationTtl: SUB_TTL_SECONDS });
  return jsonResponse({ ok: true, id: keyHash.slice(0, 12) }, 200, origin);
}

async function handlePushUnsubscribe(request: Request, env: Env, origin: string | null): Promise<Response> {
  if (!origin) return jsonResponse({ ok: false, error: 'FORBIDDEN_ORIGIN' }, 403, origin);
  if (!env.PUSH_KV) return jsonResponse({ ok: false, error: 'PUSH_NOT_CONFIGURED' }, 503, origin);

  const body = await readSafeJsonBody(request);
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
  if (!endpoint || !isAllowedPushEndpoint(endpoint)) {
    return jsonResponse({ ok: false, error: 'INVALID_ENDPOINT' }, 400, origin);
  }
  const kvKey = `${SUB_PREFIX}${await sha256Hex(endpoint)}`;
  try {
    const existing = (await env.PUSH_KV.get(kvKey, 'json')) as Partial<StoredPushSubscription> | null;
    if (existing && typeof existing.manageTokenHash === 'string' && existing.manageTokenHash.length === 64) {
      const token = parseOptionalManageToken(body || {});
      const tokenHash = token ? await sha256Hex(token) : '';
      if (tokenHash !== existing.manageTokenHash) {
        return jsonResponse({ ok: false, error: 'OWNERSHIP_MISMATCH' }, 403, origin);
      }
    }
  } catch {
    // Proceed to delete if record cannot be parsed
  }
  await env.PUSH_KV.delete(kvKey);
  return jsonResponse({ ok: true }, 200, origin);
}

async function handlePushTest(request: Request, env: Env, origin: string | null): Promise<Response> {
  if (!origin) return jsonResponse({ ok: false, error: 'FORBIDDEN_ORIGIN' }, 403, origin);
  if (!isPushConfigured(env) || !env.PUSH_KV) {
    return jsonResponse({ ok: false, error: 'PUSH_NOT_CONFIGURED' }, 503, origin);
  }
  const body = await readSafeJsonBody(request);
  if (!body) return jsonResponse({ ok: false, error: 'INVALID_JSON' }, 400, origin);
  const subKeys = parseValidatedPushKeys(body);
  if (!subKeys) return jsonResponse({ ok: false, error: 'INVALID_SUBSCRIPTION' }, 400, origin);

  const kvKey = `${SUB_PREFIX}${await sha256Hex(subKeys.endpoint)}`;
  let existing: StoredPushSubscription | null = null;
  try {
    existing = (await env.PUSH_KV.get(kvKey, 'json')) as StoredPushSubscription | null;
  } catch {
    existing = null;
  }
  if (!existing || !existing.endpoint || !existing.keys) {
    return jsonResponse({ ok: false, error: 'SUBSCRIPTION_NOT_FOUND' }, 404, origin);
  }

  const keysMatch =
    existing.keys.p256dh === subKeys.p256dh && existing.keys.auth === subKeys.auth;
  if (!keysMatch) {
    return jsonResponse({ ok: false, error: 'OWNERSHIP_MISMATCH' }, 403, origin);
  }

  if (typeof existing.manageTokenHash === 'string' && existing.manageTokenHash.length === 64) {
    const token = parseOptionalManageToken(body);
    const tokenHash = token ? await sha256Hex(token) : '';
    if (tokenHash !== existing.manageTokenHash) {
      return jsonResponse({ ok: false, error: 'OWNERSHIP_MISMATCH' }, 403, origin);
    }
  }

  const nowMs = Date.now();
  if (typeof existing.lastTestSentAt === 'number' && nowMs - existing.lastTestSentAt < 15_000) {
    return jsonResponse({ ok: false, error: 'TEST_RATE_LIMITED' }, 429, origin);
  }

  const isTr = body.lang === 'tr';
  const result = await sendWebPushMessage(
    { endpoint: existing.endpoint, keys: { p256dh: existing.keys.p256dh, auth: existing.keys.auth } },
    {
      type: 'vision_ritual',
      title: isTr ? '✨ MINE Bildirimleri Aktif!' : '✨ MINE Notifications Are Live!',
      body: isTr
        ? 'Hazır — seçtiğin astroloji, ay başı ve zaman kapsülü bildirimleri artık zamanında buraya gelecek.'
        : 'All set — your chosen astrology, monthly plan, and time capsule alerts will arrive right here.',
      url: '/#astrology',
      tag: 'mine-push-test',
    },
    env.VAPID_PUBLIC_KEY!,
    env.VAPID_PRIVATE_KEY!,
    env.VAPID_SUBJECT || 'mailto:minedreamtovision@gmail.com'
  );

  if (!result.ok) {
    if (result.expired) {
      await env.PUSH_KV.delete(kvKey).catch(() => {});
    }
    return jsonResponse(
      { ok: false, error: `PUSH_PROVIDER_${result.status}`, expired: result.expired },
      result.expired ? 410 : 502,
      origin
    );
  }

  const updated: StoredPushSubscription = { ...existing, lastTestSentAt: nowMs };
  await env.PUSH_KV.put(kvKey, JSON.stringify(updated), { expirationTtl: SUB_TTL_SECONDS });
  return jsonResponse({ ok: true, status: result.status }, 200, origin);
}

async function runScheduledPushDispatch(env: Env, now = new Date()): Promise<{ checked: number; sent: number; pruned: number }> {
  if (!isPushConfigured(env) || !env.PUSH_KV) {
    return { checked: 0, sent: 0, pruned: 0 };
  }
  let checked = 0;
  let sent = 0;
  let pruned = 0;
  let cursor: string | undefined;

  for (let page = 0; page < 25; page++) {
    const listed = await env.PUSH_KV.list({ prefix: SUB_PREFIX, cursor, limit: 100 });
    for (const item of listed.keys) {
      checked++;
      try {
        const sub = (await env.PUSH_KV.get(item.name, 'json')) as StoredPushSubscription | null;
        if (!sub || !sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) continue;
        const payload = selectNotificationForSubscriber(sub, now);
        if (!payload) continue;

        const res = await sendWebPushMessage(
          sub,
          payload,
          env.VAPID_PUBLIC_KEY!,
          env.VAPID_PRIVATE_KEY!,
          env.VAPID_SUBJECT || 'mailto:minedreamtovision@gmail.com'
        );
        if (res.expired) {
          await env.PUSH_KV.delete(item.name);
          pruned++;
        } else if (res.ok) {
          const clock = getSubscriberLocalClock(now, sub.tz);
          const updated: StoredPushSubscription = { ...sub, lastSentDate: clock.ymd };
          await env.PUSH_KV.put(item.name, JSON.stringify(updated), { expirationTtl: SUB_TTL_SECONDS });
          sent++;
        }
      } catch {
        // Isolate per-subscriber failures so one bad record never blocks the cron batch
      }
    }
    if (listed.list_complete || !listed.cursor) break;
    cursor = listed.cursor;
  }

  return { checked, sent, pruned };
}

const MAX_TELEMETRY_BYTES = 8192;
const POSTHOG_EU_CAPTURE_V1_URL = 'https://eu.i.posthog.com/i/v1/analytics/events';
const POSTHOG_PROJECT_TOKEN_RE = /^phc_[A-Za-z0-9_-]{16,128}$/;
const UUID_ANY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUIDV7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ALLOWED_RELAY_UTM_KEYS = new Set(['utm_source', 'utm_medium', 'utm_campaign']);

function generateWorkerUuidV7(nowMs = Date.now()): string {
  const ts = Math.max(0, Math.floor(nowMs));
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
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

function stripQueryHashServer(raw: string): string {
  const withoutHash = raw.split('#')[0] || '';
  return withoutHash.split('?')[0] || '';
}

/**
 * Privacy-preserving PostHog Cloud EU relay (`POST /m/e`).
 * - Strictly origin-gated (403 for unknown origins) so it cannot be abused as an open proxy.
 * - Strips client IP/cookies/referer (never forwards CF-Connecting-IP / X-Forwarded-For / User-Agent).
 * - Server-side re-enforces `$ip: null`, `process_person_profile: false`, clean URL (no query/hash),
 *   and allowlisted UTM keys only before forwarding to PostHog Cloud EU Capture API v1.
 */
async function handleTelemetryRelay(
  request: Request,
  origin: string | null
): Promise<Response> {
  if (!origin) {
    return jsonResponse({ ok: false, error: 'FORBIDDEN_ORIGIN' }, 403, null);
  }

  const declaredLen = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLen) && declaredLen > MAX_TELEMETRY_BYTES) {
    return jsonResponse({ ok: false, error: 'PAYLOAD_TOO_LARGE' }, 413, origin);
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ ok: false, error: 'INVALID_BODY' }, 400, origin);
  }
  if (!rawText || rawText.length > MAX_TELEMETRY_BYTES) {
    return jsonResponse(
      { ok: false, error: !rawText ? 'EMPTY_BODY' : 'PAYLOAD_TOO_LARGE' },
      !rawText ? 400 : 413,
      origin
    );
  }

  let parsed: Record<string, unknown>;
  try {
    const obj = JSON.parse(rawText);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return jsonResponse({ ok: false, error: 'INVALID_JSON' }, 400, origin);
    }
    parsed = obj as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: 'INVALID_JSON' }, 400, origin);
  }

  const apiKey = typeof parsed.api_key === 'string' ? parsed.api_key.trim() : '';
  const eventName = typeof parsed.event === 'string' ? parsed.event.trim() : '';
  const distinctId = typeof parsed.distinct_id === 'string' ? parsed.distinct_id.trim() : '';

  if (!POSTHOG_PROJECT_TOKEN_RE.test(apiKey)) {
    return jsonResponse({ ok: false, error: 'INVALID_PROJECT_TOKEN' }, 400, origin);
  }
  if (!eventName || eventName.length > 100) {
    return jsonResponse({ ok: false, error: 'INVALID_EVENT' }, 400, origin);
  }
  if (!distinctId || distinctId.length > 128) {
    return jsonResponse({ ok: false, error: 'INVALID_DISTINCT_ID' }, 400, origin);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const rawProps =
    parsed.properties && typeof parsed.properties === 'object' && !Array.isArray(parsed.properties)
      ? (parsed.properties as Record<string, unknown>)
      : {};

  const sanitizedProps: Record<string, string | number | boolean | null> = {};
  let keyCount = 0;
  for (const [k, v] of Object.entries(rawProps)) {
    if (keyCount >= 40) break;
    if (!k || k.length > 64) continue;
    if (k.startsWith('utm_') && !ALLOWED_RELAY_UTM_KEYS.has(k)) continue;
    if (k === '$ip' || k === '$process_person_profile' || k === '$referrer' || k === '$referring_domain') {
      continue;
    }
    if (typeof v === 'string') {
      const cleaned = k === '$current_url' ? stripQueryHashServer(v) : v;
      sanitizedProps[k] = cleaned.slice(0, 256);
      keyCount++;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      sanitizedProps[k] = v;
      keyCount++;
    } else if (typeof v === 'boolean') {
      sanitizedProps[k] = v;
      keyCount++;
    }
  }

  // Server-side privacy invariants (defense in depth)
  sanitizedProps.$ip = null;
  sanitizedProps.$process_person_profile = false;
  if (typeof sanitizedProps.$current_url === 'string' && sanitizedProps.$current_url) {
    try {
      const u = new URL(sanitizedProps.$current_url);
      if (!sanitizedProps.$host) sanitizedProps.$host = u.host;
      if (!sanitizedProps.$pathname) sanitizedProps.$pathname = u.pathname || '/';
    } catch {
      // Keep sanitized string as-is
    }
  }

  const rawSessionId = typeof sanitizedProps.$session_id === 'string' ? sanitizedProps.$session_id.toLowerCase() : '';
  const validSessionId = UUIDV7_RE.test(rawSessionId) ? rawSessionId : undefined;
  if (validSessionId) {
    sanitizedProps.$session_id = validSessionId;
  } else {
    delete sanitizedProps.$session_id;
  }

  const rawUuid = typeof parsed.uuid === 'string' ? parsed.uuid.trim().toLowerCase() : '';
  const eventUuid = UUID_ANY_RE.test(rawUuid) ? rawUuid : generateWorkerUuidV7(nowMs);

  let eventTsMs = nowMs;
  if (typeof parsed.timestamp === 'string') {
    const parsedTs = Date.parse(parsed.timestamp);
    if (Number.isFinite(parsedTs) && Math.abs(nowMs - parsedTs) < 12 * 60 * 60 * 1000) {
      eventTsMs = parsedTs;
    }
  }
  if (validSessionId) {
    const sidTs = Number.parseInt(validSessionId.replace(/-/g, '').slice(0, 12), 16);
    if (Number.isFinite(sidTs) && eventTsMs < sidTs) {
      eventTsMs = sidTs;
    }
  }

  const captureV1Body = {
    created_at: nowIso,
    batch: [
      {
        event: eventName,
        uuid: eventUuid,
        distinct_id: distinctId,
        timestamp: new Date(eventTsMs).toISOString(),
        ...(validSessionId ? { session_id: validSessionId } : {}),
        options: {
          process_person_profile: false,
        },
        properties: sanitizedProps,
      },
    ],
  };

  let upstream: Response;
  try {
    upstream = await fetch(POSTHOG_EU_CAPTURE_V1_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'mine-edge/1.2.0',
        'PostHog-Sdk-Info': 'mine-web/3.23.4',
        'PostHog-Request-Id': crypto.randomUUID(),
        'PostHog-Attempt': '1',
        'PostHog-Request-Timestamp': nowIso,
      },
      body: JSON.stringify(captureV1Body),
    });
  } catch {
    return jsonResponse({ ok: false, error: 'UPSTREAM_UNREACHABLE' }, 502, origin);
  }

  let upstreamJson: { results?: Record<string, { result?: string; details?: string }> } | null = null;
  try {
    upstreamJson = (await upstream.json()) as {
      results?: Record<string, { result?: string; details?: string }>;
    };
  } catch {
    upstreamJson = null;
  }

  if (!upstream.ok) {
    return jsonResponse(
      { ok: false, error: `UPSTREAM_${upstream.status}` },
      upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502,
      origin
    );
  }

  const eventStatus = upstreamJson?.results?.[eventUuid];
  if (eventStatus && eventStatus.result === 'drop') {
    return jsonResponse(
      { ok: false, error: 'EVENT_DROPPED', details: eventStatus.details || 'unknown' },
      422,
      origin
    );
  }

  return jsonResponse(
    {
      ok: true,
      accepted: true,
      result: eventStatus?.result || 'ok',
    },
    200,
    origin
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const reqUrl = new URL(request.url);
    const origin = isAllowedOrigin(request.headers.get('Origin'), env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    // POST endpoints strictly scoped to Web Push management & anonymous telemetry relay
    if (request.method === 'POST') {
      if (reqUrl.pathname === '/m/e') {
        return handleTelemetryRelay(request, origin);
      }
      if (reqUrl.pathname === '/push/subscribe') {
        return handlePushSubscribe(request, env, origin);
      }
      if (reqUrl.pathname === '/push/unsubscribe') {
        return handlePushUnsubscribe(request, env, origin);
      }
      if (reqUrl.pathname === '/push/test') {
        return handlePushTest(request, env, origin);
      }
      return jsonResponse({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405, origin);
    }

    if (request.method !== 'GET') {
      return jsonResponse({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405, origin);
    }

    if (reqUrl.pathname === '/health' || reqUrl.pathname === '/') {
      return jsonResponse(
        { ok: true, service: 'mine-edge', version: '1.2.0', pushReady: isPushConfigured(env) },
        200,
        origin,
        'public, max-age=60'
      );
    }

    if (reqUrl.pathname === '/push/vapid-public-key') {
      const ready = isPushConfigured(env);
      return jsonResponse(
        { ok: true, configured: ready, publicKey: ready ? env.VAPID_PUBLIC_KEY : '' },
        200,
        origin,
        'public, max-age=300'
      );
    }

    if (reqUrl.pathname === '/pin-resolve') {
      return handlePinResolve(reqUrl, origin);
    }

    if (reqUrl.pathname === '/pin-img') {
      return handlePinImg(reqUrl, origin);
    }

    if (reqUrl.pathname === '/pin-meta') {
      return handlePinMeta(reqUrl, origin);
    }

    const drandMatch = reqUrl.pathname.match(
      new RegExp(`^/drand(?:/${QUICKNET_CHAIN_HASH}/public)?/([^/]+)$`)
    );
    if (drandMatch) {
      return handleDrandMirror(drandMatch[1], origin);
    }

    return jsonResponse({ ok: false, error: 'NOT_FOUND' }, 404, origin);
  },

  async scheduled(_event: unknown, env: Env): Promise<void> {
    await runScheduledPushDispatch(env, new Date());
  },
};

export { runScheduledPushDispatch };
