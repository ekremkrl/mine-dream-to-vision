import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPwnedPassword, countInRange, sha1Hex, PWNED_RANGE_URL } from '../src/utils/pwnedPassword.ts';

// SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
const PASSWORD_HASH = '5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8';

test('pwned: SHA-1 hex matches the known vector', async () => {
  assert.equal(await sha1Hex('password'), PASSWORD_HASH);
});

test('pwned: only the 5-char prefix is sent, never the password or full hash', async () => {
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    seen.push({ url: String(url), headers: init.headers as Record<string, string> });
    return new Response(`${PASSWORD_HASH.slice(5)}:9659365\r\n0018A45C4D1DEF81644B54AB7F969B88D65:0\r\n`);
  }) as unknown as typeof fetch;
  const res = await checkPwnedPassword('password', { fetchImpl: fakeFetch });
  assert.deepEqual(res, { status: 'pwned', count: 9659365 });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, PWNED_RANGE_URL + '5BAA6');
  assert.equal(seen[0].headers['Add-Padding'], 'true');
  const sent = seen[0].url.slice(PWNED_RANGE_URL.length);
  assert.equal(sent, '5BAA6');
  assert.ok(!sent.includes('password') && !seen[0].url.includes(PASSWORD_HASH.slice(5)));
});

test('pwned: padding rows (count 0) and absent suffixes are clean', async () => {
  assert.equal(countInRange('ABC:0\nDEF:3', 'abc'), 0);
  assert.equal(countInRange('ABC:0\nDEF:3', 'def'), 3);
  const fakeFetch = (async () => new Response('FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:0\n')) as unknown as typeof fetch;
  assert.deepEqual(await checkPwnedPassword('a-unique-passphrase-4821', { fetchImpl: fakeFetch }), { status: 'clean' });
});

test('pwned: network failure, HTTP error or timeout fails open (unknown)', async () => {
  const boom = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  assert.deepEqual(await checkPwnedPassword('password', { fetchImpl: boom }), { status: 'unknown' });
  const http503 = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;
  assert.deepEqual(await checkPwnedPassword('password', { fetchImpl: http503 }), { status: 'unknown' });
  const hang = ((_u: string, init: RequestInit) => new Promise((_, rej) => init.signal?.addEventListener('abort', () => rej(new Error('aborted'))))) as unknown as typeof fetch;
  assert.deepEqual(await checkPwnedPassword('password', { fetchImpl: hang, timeoutMs: 20 }), { status: 'unknown' });
  assert.deepEqual(await checkPwnedPassword(''), { status: 'unknown' });
});
