/**
 * Security checks for the Cloudflare Worker (worker/src/index.ts), run locally with a stubbed
 * network and an in-memory KV. No request leaves the machine.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/src/index.ts';

type Scripted = (url: string) => Response;
const realFetch = globalThis.fetch;
let fetched: string[] = [];
function stubNetwork(script: Scripted) {
  fetched = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    fetched.push(url);
    return script(url);
  }) as typeof fetch;
}
function restoreNetwork() {
  globalThis.fetch = realFetch;
}
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to } });
const png = () => new Response(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]), { status: 200, headers: { 'Content-Type': 'image/png', 'Content-Length': '10' } });

function memoryKv() {
  const m = new Map<string, string>();
  return {
    store: m,
    async get(k: string, type?: string) {
      const v = m.get(k);
      if (v === undefined) return null;
      return type === 'json' ? JSON.parse(v) : v;
    },
    async put(k: string, v: string) {
      m.set(k, v);
    },
    async delete(k: string) {
      m.delete(k);
    },
    async list() {
      return { keys: [...m.keys()].map((name) => ({ name })), list_complete: true };
    },
  };
}
const env = (kv = memoryKv()) =>
  ({
    PUSH_KV: kv,
    VAPID_PUBLIC_KEY: 'B'.repeat(87),
    VAPID_PRIVATE_KEY: 'p'.repeat(43),
    VAPID_SUBJECT: 'mailto:test@example.test',
    ALLOWED_ORIGINS: 'https://visionbymine.com',
  }) as never;
const call = (path: string, init: RequestInit = {}, e = env()) =>
  (worker as { fetch: (r: Request, e: unknown) => Promise<Response> }).fetch(new Request(`https://edge.test${path}`, init), e);

test('worker pin-img: only https pinimg.com hosts; redirects off pinimg are refused', async () => {
  try {
    stubNetwork(() => png());
    for (const bad of [
      'http://i.pinimg.com/a.png',
      'https://localhost/a.png',
      'https://127.0.0.1/a.png',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.1/a.png',
      'https://pinimg.com.evil.test/a.png',
      'https://evilpinimg.com/a.png',
      'file:///etc/passwd',
    ]) {
      const r = await call(`/pin-img?url=${encodeURIComponent(bad)}`);
      assert.ok(r.status === 400 || r.status === 403, `${bad} -> ${r.status}`);
    }
    assert.equal(fetched.length, 0, 'no upstream fetch for refused URLs');

    for (const target of ['https://127.0.0.1/x.png', 'https://169.254.169.254/', 'https://evil.test/x.png', 'http://i.pinimg.com/x.png']) {
      stubNetwork((u) => (u.includes('i.pinimg.com/ok') ? redirect(target) : png()));
      const r = await call(`/pin-img?url=${encodeURIComponent('https://i.pinimg.com/ok.png')}`);
      assert.equal(r.status, 403, `redirect to ${target}`);
      assert.deepEqual(fetched, ['https://i.pinimg.com/ok.png'], 'redirect target never fetched');
    }

    stubNetwork(() => png());
    const ok = await call(`/pin-img?url=${encodeURIComponent('https://i.pinimg.com/736x/a.png')}`);
    assert.equal(ok.status, 200);

    stubNetwork(() => new Response('<svg onload=alert(1)>', { status: 200, headers: { 'Content-Type': 'image/svg+xml' } }));
    const svg = await call(`/pin-img?url=${encodeURIComponent('https://i.pinimg.com/a.svg')}`);
    assert.equal(svg.status, 415, 'SVG/HTML content refused');
  } finally {
    restoreNetwork();
  }
});

test('worker pin-resolve: only pin.it short links; redirects only to Pinterest', async () => {
  try {
    stubNetwork(() => redirect('https://www.pinterest.com/pin/123/'));
    for (const bad of ['https://localhost/abc', 'https://evil.test/abc', 'http://pin.it/abc', 'https://pin.it.evil.test/abc', 'https://10.0.0.1/abc']) {
      const r = await call(`/pin-resolve?url=${encodeURIComponent(bad)}`);
      assert.equal(r.status, 400, bad);
    }
    assert.equal(fetched.length, 0);

    for (const target of ['https://127.0.0.1/', 'https://169.254.169.254/latest', 'https://evil.test/', 'http://www.pinterest.com/pin/1/']) {
      stubNetwork(() => redirect(target));
      const r = await call(`/pin-resolve?url=${encodeURIComponent('https://pin.it/abc123')}`);
      assert.equal(r.status, 502, `redirect to ${target}`);
      assert.equal(fetched.length, 1, 'redirect target never fetched');
    }

    stubNetwork(() => redirect('https://www.pinterest.com/pin/123/?utm=x'));
    const ok = await call(`/pin-resolve?url=${encodeURIComponent('https://pin.it/abc123')}`);
    assert.equal(ok.status, 200);
    assert.equal(((await ok.json()) as { resolvedUrl: string }).resolvedUrl, 'https://www.pinterest.com/pin/123/');
  } finally {
    restoreNetwork();
  }
});

test('worker pin-meta: fixed Pinterest widget host; path cannot escape or point elsewhere', async () => {
  try {
    stubNetwork(() => new Response('{"data":[]}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
    for (const bad of [
      '../../etc/passwd',
      'pins/info/?pin_ids=1;rm',
      '//evil.test/x',
      'https://evil.test/',
      'boards/%2e%2e/%2e%2e/pins/',
      'users/a/pins/?x=http://127.0.0.1',
    ]) {
      const r = await call(`/pin-meta?path=${encodeURIComponent(bad)}`);
      assert.equal(r.status, 400, bad);
    }
    assert.equal(fetched.length, 0);
    const ok = await call(`/pin-meta?path=${encodeURIComponent('pins/info/?pin_ids=123456')}`);
    assert.equal(ok.status, 200);
    assert.ok(fetched.every((u) => u.startsWith('https://widgets.pinterest.com/v3/pidgets/')), fetched.join());
  } finally {
    restoreNetwork();
  }
});

test('worker push: foreign Origin is refused; nobody can replace or delete another subscription', async () => {
  const kv = memoryKv();
  const e = env(kv);
  const endpoint = 'https://fcm.googleapis.com/fcm/send/victim-endpoint-123';
  const keys = { p256dh: 'B' + 'a'.repeat(86), auth: 'c'.repeat(22) };
  const ownerToken = 'owner_token_' + 'x'.repeat(20);
  const post = (path: string, body: unknown, origin = 'https://visionbymine.com') =>
    call(path, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, e);

  // Foreign or missing origin
  for (const origin of ['https://evil.test', 'null']) {
    for (const path of ['/push/subscribe', '/push/unsubscribe', '/push/test']) {
      const r = await post(path, { subscription: { endpoint, keys }, manageToken: ownerToken }, origin);
      assert.equal(r.status, 403, `${origin} ${path}`);
    }
  }
  assert.equal(kv.store.size, 0);

  // Owner subscribes
  const own = await post('/push/subscribe', { subscription: { endpoint, keys }, manageToken: ownerToken, lang: 'tr' });
  assert.equal(own.status, 200);
  const before = [...kv.store.values()][0];

  const attackerKeys = { p256dh: 'B' + 'z'.repeat(86), auth: 'q'.repeat(22) };
  const attackerToken = 'attacker_token_' + 'y'.repeat(20);
  // Replace with other keys (no token / wrong token)
  assert.equal((await post('/push/subscribe', { subscription: { endpoint, keys: attackerKeys } })).status, 403);
  assert.equal((await post('/push/subscribe', { subscription: { endpoint, keys: attackerKeys }, manageToken: attackerToken })).status, 403);
  // Delete without / with wrong token
  assert.equal((await post('/push/unsubscribe', { endpoint })).status, 403);
  assert.equal((await post('/push/unsubscribe', { endpoint, manageToken: attackerToken })).status, 403);
  // Trigger a test push with other keys
  assert.equal((await post('/push/test', { subscription: { endpoint, keys: attackerKeys }, manageToken: attackerToken })).status, 403);
  assert.equal([...kv.store.values()][0], before, 'stored subscription unchanged');

  // Owner can delete
  assert.equal((await post('/push/unsubscribe', { endpoint, manageToken: ownerToken })).status, 200);
  assert.equal(kv.store.size, 0);

  // Endpoints outside push services are refused (SSRF)
  for (const bad of ['https://127.0.0.1/x', 'https://evil.test/push', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x']) {
    assert.equal((await post('/push/subscribe', { subscription: { endpoint: bad, keys }, manageToken: ownerToken })).status, 400, bad);
  }
});
