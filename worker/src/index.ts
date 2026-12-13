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

export interface Env {
  ALLOWED_ORIGINS?: string;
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
const SAFE_PIDGETS_PATH_PATTERNS = [
  /^pins\/info\/\?pin_ids=\d{5,25}$/,
  /^boards\/[a-zA-Z0-9_-]{1,90}\/[a-zA-Z0-9_-]{1,90}\/pins\/$/,
  /^users\/[a-zA-Z0-9_-]{1,90}\/pins\/$/,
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
    headers['Access-Control-Allow-Methods'] = 'GET, OPTIONS';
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
    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; MINEVisionStudio/1.0; +https://visionbymine.com)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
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

  const upstream = await fetch(parsed.href, {
    method: 'GET',
    redirect: 'error',
    headers: {
      Accept: 'image/jpeg,image/png,image/webp,image/avif,*/*;q=0.8',
    },
    cf: { cacheTtl: 86400, cacheEverything: true },
  } as RequestInit);

  if (!upstream.ok) {
    return jsonResponse({ ok: false, error: `UPSTREAM_${upstream.status}` }, upstream.status === 404 ? 404 : 502, origin);
  }

  const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(contentType)) {
    return jsonResponse({ ok: false, error: 'DISALLOWED_CONTENT_TYPE' }, 415, origin);
  }

  const contentLen = Number(upstream.headers.get('content-length') || '0');
  if (contentLen > MAX_IMAGE_BYTES) {
    return jsonResponse({ ok: false, error: 'IMAGE_TOO_LARGE' }, 413, origin);
  }

  const buf = await upstream.arrayBuffer();
  if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) {
    return jsonResponse({ ok: false, error: 'INVALID_IMAGE_SIZE' }, 413, origin);
  }

  return new Response(buf, {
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
  const res = await fetch(upstreamUrl, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (compatible; MINEVisionStudio/1.0; +https://visionbymine.com)',
    },
    cf: { cacheTtl: 900, cacheEverything: true },
  } as RequestInit);

  if (res.ok) {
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

  return jsonResponse({ ok: false, error: `PINTEREST_HTTP_${res.status}` }, res.status === 404 ? 404 : 502, origin);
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const reqUrl = new URL(request.url);
    const origin = isAllowedOrigin(request.headers.get('Origin'), env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method !== 'GET') {
      return jsonResponse({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405, origin);
    }

    if (reqUrl.pathname === '/health' || reqUrl.pathname === '/') {
      return jsonResponse({ ok: true, service: 'mine-edge', version: '1.0.0' }, 200, origin, 'public, max-age=60');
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
};
