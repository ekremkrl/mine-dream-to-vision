import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  CapsuleUnlockError,
  isValidQuicknetSignatureHex,
  sealCapsuleDualEnvelope,
  unsealCapsuleViaPasscode,
  unsealCapsuleViaTimelock,
  unwrapCekWithQuicknetSignature,
  wrapCekForQuicknetRound,
} from '../src/utils/capsuleCrypto.ts';
import { decodeHtmlEntities, parsePinterestUrl } from '../src/utils/pinterest.ts';

// Real historical League of Entropy drand Quicknet (bls-unchained-g1-rfc9380) round 1000 signature (48 bytes = 96 hex)
const REAL_QUICKNET_ROUND = 1000;
const REAL_QUICKNET_SIG_HEX =
  'b44679b9a59af2ec876b1a6b1ad52ea9b1615fc3982b19576350f93447cb1125e342b73a8dd2bacbe47e4b6b63ed5e39';

test('capsuleCrypto: Quicknet G1 signature validator accepts real 96-hex signature and rejects 192-hex', () => {
  assert.equal(REAL_QUICKNET_SIG_HEX.length, 96);
  assert.equal(isValidQuicknetSignatureHex(REAL_QUICKNET_SIG_HEX), true);
  assert.equal(isValidQuicknetSignatureHex(REAL_QUICKNET_SIG_HEX + REAL_QUICKNET_SIG_HEX), false);
  assert.equal(isValidQuicknetSignatureHex('not-hex'), false);
});

test('capsuleCrypto: BLS12-381 Fujisaki-Okamoto wrap/unwrap roundtrip against real Quicknet round 1000', () => {
  const cek = new Uint8Array(32);
  crypto.getRandomValues(cek);
  const wrapped = wrapCekForQuicknetRound(cek, REAL_QUICKNET_ROUND);
  const unwrapped = unwrapCekWithQuicknetSignature(wrapped, REAL_QUICKNET_ROUND, REAL_QUICKNET_SIG_HEX);
  assert.deepEqual(unwrapped, cek);
});

test('capsuleCrypto: sealCapsuleDualEnvelope stores zero plaintext & opens via passcode AND zero-passcode timelock', async () => {
  const secretMessage = 'MINE v3.0.1 zero-plaintext timelock test — 2027 hayallerim gerçek oldu!';
  const sealed = await sealCapsuleDualEnvelope({
    message: secretMessage,
    promises: ['Stay calm and build'],
    unlockDate: '2023-08-24', // historical date -> already past
    lockMode: 'passcode',
    passcode: 'Mine2028!',
  });

  // Zero plaintext at rest
  assert.equal(sealed.message, '');
  assert.equal(sealed.promises, undefined);
  assert.ok(sealed.encryptedPayload && sealed.payloadIv);
  assert.ok(sealed.timelockWrappedKey && sealed.passcodeWrappedKey);

  // Wrong passcode rejected
  await assert.rejects(
    () => unsealCapsuleViaPasscode(sealed, 'WrongPass9!'),
    (err: unknown) => err instanceof CapsuleUnlockError && err.code === 'WRONG_PASSCODE'
  );

  // Correct early-break passcode decrypts
  const openedPasscode = await unsealCapsuleViaPasscode(sealed, 'Mine2028!');
  assert.equal(openedPasscode.message, secretMessage);
  assert.deepEqual(openedPasscode.promises, ['Stay calm and build']);

  // Zero-passcode timelock unlock (exercises fetchQuicknetSignature 96-hex validation end-to-end!)
  const cek = new Uint8Array(32);
  crypto.getRandomValues(cek);
  const historicalSealed = await sealCapsuleDualEnvelope({
    message: secretMessage,
    unlockDate: '2023-08-24',
    lockMode: 'strict',
  });
  assert.equal(historicalSealed.passcodeWrappedKey, undefined);

  // Re-wrap a fresh strict capsule targeting exact historical round 1000 to verify live beacon parsing
  const realRoundCapsule = {
    ...historicalSealed,
    timelockRound: REAL_QUICKNET_ROUND,
    timelockWrappedKey: wrapCekForQuicknetRound(cek, REAL_QUICKNET_ROUND),
  };
  // Encrypt real payload with `cek` via AES-256-GCM to verify full unsealCapsuleViaTimelock pipeline
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const pt = new TextEncoder().encode(JSON.stringify({ message: secretMessage, promises: ['Timelock OK'] }));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, pt));
  realRoundCapsule.payloadIv = Buffer.from(iv).toString('base64');
  realRoundCapsule.encryptedPayload = Buffer.from(ct).toString('base64');

  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ round: REAL_QUICKNET_ROUND, signature: REAL_QUICKNET_SIG_HEX }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const openedTimelock = await unsealCapsuleViaTimelock(realRoundCapsule);
    assert.equal(openedTimelock.message, secretMessage);
    assert.deepEqual(openedTimelock.promises, ['Timelock OK']);

    // Also verify TOO_EARLY_NETWORK_TIME when beacon returns 404 + older latest round
    globalThis.fetch = (async (url: string | URL | Request) => {
      const href = String(url);
      if (href.endsWith('/public/latest')) {
        return new Response(JSON.stringify({ round: 500, signature: REAL_QUICKNET_SIG_HEX }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    await assert.rejects(
      () => unsealCapsuleViaTimelock(realRoundCapsule),
      (err: unknown) => err instanceof CapsuleUnlockError && err.code === 'TOO_EARLY_NETWORK_TIME'
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('pinterest: rejects %2e%2e and dot path traversal BEFORE URL normalization and decodes HTML entities', () => {
  assert.equal(parsePinterestUrl('https://www.pinterest.com/user/%2e%2e/other/'), null);
  assert.equal(parsePinterestUrl('https://www.pinterest.com/user/%2E%2E/other/'), null);
  assert.equal(parsePinterestUrl('https://www.pinterest.com/user/../other/'), null);
  assert.equal(parsePinterestUrl('https://www.pinterest.com/user/%252e%252e/other/'), null);
  assert.equal(parsePinterestUrl('https://www.pinterest.com/user/%ZZ/board/'), null);

  const validPin = parsePinterestUrl('https://tr.pinterest.com/pin/99360735523397542/');
  assert.deepEqual(validPin, {
    kind: 'pin',
    pinId: '99360735523397542',
    normalizedUrl: 'https://www.pinterest.com/pin/99360735523397542/',
  });

  const validBoard = parsePinterestUrl('https://www.pinterest.com/boredpanda/animals/');
  assert.equal(validBoard?.kind, 'board');

  assert.equal(
    decodeHtmlEntities('&#1058;&#1072;&#1090;&#1100;&#1103;&#1085;&#1072; &amp; &quot;MINE&quot; &#x2764;'),
    'Татьяна & "MINE" ❤'
  );
});

test('regression guards: .inspector-btn flex-shrink: 0 and strict CSP in index.html', () => {
  const studioCss = fs.readFileSync(path.resolve('src/styles/studio.css'), 'utf8');
  const inspectorMatch = studioCss.match(/\.inspector-btn\s*\{[^}]+\}/);
  assert.ok(inspectorMatch, '.inspector-btn rule must exist');
  assert.match(inspectorMatch[0], /flex-shrink:\s*0;/);

  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /script-src\s+'self'/);
});
