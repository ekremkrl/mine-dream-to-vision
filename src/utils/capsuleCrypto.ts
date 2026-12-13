/**
 * MINE V3.0 — Dual-Key Cryptographic Time Capsule Envelope ($0 cost, 100% client-side)
 *
 * Architecture:
 * 1. Content Encryption: The letter (`message` + `promises`) is encrypted on-device with a random
 *    32-byte Content Encryption Key (`CEK`) via WebCrypto `AES-256-GCM` (`message: ""` at rest —
 *    ZERO plaintext in IndexedDB or `.mine.json` backups!).
 * 2. Lock 1 — Zero-Passcode Unlock-Day Timelock (`drand` Quicknet BLS12-381 Fujisaki-Okamoto IBE):
 *    `CEK` is encrypted offline to the future League of Entropy `quicknet` round corresponding to
 *    `unlockDate 00:00` local time (`bls-unchained-g1-rfc9380`).
 *    - Before unlock day: impossible to decrypt — even via DevTools, `.mine.json` inspection, or
 *      advancing the device's system clock to 2030, because the BLS threshold signature doesn't exist yet!
 *    - On/after unlock day: browser fetches the 48-byte (96 hex) G1 public round signature from 4 redundant
 *      League of Entropy CDNs, verifies the BLS12-381 pairing, unwraps `CEK`, and decrypts the letter
 *      in 1 click with ZERO passcode to remember!
 * 3. Lock 2 — Optional Early-Break Passcode (`PBKDF2-HMAC-SHA256` 210,000 iterations + `AES-256-GCM`):
 *    In `passcode` mode, `CEK` is ALSO wrapped with a strong user passcode so the user can break
 *    the seal early if desired (while forgetting the passcode never blocks opening on unlock day!).
 *    In `strict` mode, Lock 2 is omitted so nobody — not even the author — can open early.
 */

import { bls12_381 } from '@noble/curves/bls12-381';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, concatBytes, hexToBytes } from '@noble/hashes/utils';
import { LAUNCH_CONFIG } from '../config/launch.ts';
import type { TimeCapsuleLetter } from '../types/board';

export interface PasscodeChecks {
  length: boolean;
  upper: boolean;
  lower: boolean;
  digit: boolean;
  symbol: boolean;
  ok: boolean;
}

export interface DecryptedCapsulePayload {
  message: string;
  promises?: string[];
}

export type CapsuleUnlockErrorCode =
  | 'TOO_EARLY_NETWORK_TIME'
  | 'OFFLINE_TIMELOCK'
  | 'WRONG_PASSCODE'
  | 'CORRUPT_CIPHERTEXT';

export class CapsuleUnlockError extends Error {
  code: CapsuleUnlockErrorCode;
  constructor(code: CapsuleUnlockErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

// Official League of Entropy Mainnet `quicknet` (unchained G1 RFC9380, 3s period)
export const QUICKNET_CHAIN_HASH =
  '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
const QUICKNET_PUBLIC_KEY_HEX =
  '83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a';
const QUICKNET_GENESIS_SEC = 1692803367;
const QUICKNET_PERIOD_SEC = 3;
const QUICKNET_DST = 'BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_';
const QUICKNET_ENDPOINTS = [
  'https://drand.cloudflare.com',
  'https://api.drand.sh',
  'https://api2.drand.sh',
  'https://api3.drand.sh',
] as const;

export function getQuicknetEndpoints(edgeOverride?: string): string[] {
  const edge = (edgeOverride ?? LAUNCH_CONFIG.edgeProxyUrl).trim().replace(/\/+$/, '');
  return edge ? [...QUICKNET_ENDPOINTS, `${edge}/drand`] : [...QUICKNET_ENDPOINTS];
}

export const DEFAULT_PBKDF2_ITERATIONS = 210_000;

/**
 * Enforces a strong multi-character-class passcode for breaking a sealed Time Capsule early:
 * at least 8 characters with uppercase, lowercase, number, and symbol.
 */
export function validatePasscodeStrength(code: string): PasscodeChecks {
  const length = code.length >= 8;
  const upper = /[A-ZÇĞİÖŞÜ]/.test(code);
  const lower = /[a-zçğıöşü]/.test(code);
  const digit = /\d/.test(code);
  const symbol = /[^A-Za-z0-9ÇĞİÖŞÜçğıöşü\s]/.test(code);
  return {
    length,
    upper,
    lower,
    digit,
    symbol,
    ok: length && upper && lower && digit && symbol,
  };
}

/** Deterministic drand Quicknet round number for a given Unix millisecond timestamp */
export function quicknetRoundAt(unixMs: number): number {
  const sec = Math.floor(unixMs / 1000);
  if (sec < QUICKNET_GENESIS_SEC) return 1;
  return Math.floor((sec - QUICKNET_GENESIS_SEC) / QUICKNET_PERIOD_SEC) + 1;
}

/** Exact UTC Unix millisecond epoch corresponding to a drand Quicknet round */
export function quicknetTimestampMs(round: number): number {
  const safeRound = Number.isFinite(round) && round >= 1 ? Math.floor(round) : 1;
  return (QUICKNET_GENESIS_SEC + (safeRound - 1) * QUICKNET_PERIOD_SEC) * 1000;
}

function csprngBytes(byteLen: number): Uint8Array {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('Secure WebCrypto CSPRNG unavailable');
  }
  const out = new Uint8Array(byteLen);
  crypto.getRandomValues(out);
  return out;
}

function requireSubtle(): SubtleCrypto {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('WebCrypto SubtleCrypto unavailable');
  }
  return crypto.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64.trim());
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(u8.byteLength);
  copy.set(u8);
  return copy.buffer;
}

function roundToQuicknetDigest(round: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigUint64(0, BigInt(round), false);
  return sha256(new Uint8Array(buf));
}

function roundToG1IdentityPoint(round: number) {
  const digest = roundToQuicknetDigest(round);
  const hashed = bls12_381.G1.hashToCurve(digest, { DST: QUICKNET_DST });
  return bls12_381.G1.ProjectivePoint.fromAffine(hashed.toAffine());
}

const ENC_H2_TAG = new TextEncoder().encode('IBE-H2');
const ENC_H3_TAG = new TextEncoder().encode('IBE-H3');
const ENC_H4_TAG = new TextEncoder().encode('IBE-H4');

function ibeH2(gidBytes: Uint8Array): Uint8Array {
  return sha256(concatBytes(ENC_H2_TAG, gidBytes));
}

function ibeH3(sigma: Uint8Array, msg32: Uint8Array): bigint {
  const digest = sha256(concatBytes(ENC_H3_TAG, sigma, msg32));
  let acc = 0n;
  for (let i = 0; i < digest.length; i++) {
    acc = (acc << 8n) | BigInt(digest[i]);
  }
  const r = acc % bls12_381.fields.Fr.ORDER;
  return r === 0n ? 1n : r;
}

function ibeH4(sigma: Uint8Array): Uint8Array {
  return sha256(concatBytes(ENC_H4_TAG, sigma));
}

function xor32(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = a[i] ^ b[i];
  }
  return out;
}

function buildCapsuleAad(unlockDate: string, lockMode: string | undefined, timelockRound: number): Uint8Array {
  return new TextEncoder().encode(`mine-capsule-v2|${unlockDate}|${lockMode || 'passcode'}|${timelockRound}`);
}

/**
 * Offline Fujisaki-Okamoto CCA2 Identity-Based Encryption of a 32-byte CEK
 * towards future Quicknet `round` (G1 signature / G2 master public key).
 * Output layout: `U (96B compressed G2) || V (32B) || W (32B)` = 160 bytes -> base64.
 */
export function wrapCekForQuicknetRound(cek32: Uint8Array, round: number): string {
  if (cek32.length !== 32) throw new Error('CEK must be 32 bytes');
  const pk = bls12_381.G2.ProjectivePoint.fromHex(QUICKNET_PUBLIC_KEY_HEX);
  const qId = roundToG1IdentityPoint(round);

  const sigma = csprngBytes(32);
  const r = ibeH3(sigma, cek32);
  const U = bls12_381.G2.ProjectivePoint.BASE.multiply(r);
  const gid = bls12_381.pairing(qId, pk.multiply(r));
  const gidBytes = bls12_381.fields.Fp12.toBytes(gid);

  const V = xor32(sigma, ibeH2(gidBytes));
  const W = xor32(cek32, ibeH4(sigma));
  sigma.fill(0);

  return bytesToBase64(concatBytes(U.toRawBytes(true), V, W));
}

/**
 * Quicknet (`bls-unchained-g1-rfc9380`) signatures are compressed BLS12-381 G1 points:
 * 48 bytes = 96 hexadecimal characters (while the master public key is G2 = 96 bytes / 192 hex).
 */
export function isValidQuicknetSignatureHex(signatureHex: string): boolean {
  return /^[0-9a-fA-F]{96}$/.test(signatureHex.trim());
}

/**
 * Cryptographically verifies a 48-byte (96 hex) drand Quicknet G1 threshold signature
 * for `round` against League of Entropy's master public key: `e(sig, G2) == e(H(round), PK)`.
 * Never throws on malformed hex, off-curve bytes, or zero points.
 */
export function verifyQuicknetRoundSignature(round: number, signatureHex: string): boolean {
  if (!Number.isInteger(round) || round < 1 || !isValidQuicknetSignatureHex(signatureHex)) {
    return false;
  }
  try {
    const sigPoint = bls12_381.G1.ProjectivePoint.fromHex(hexToBytes(signatureHex.trim()));
    if (sigPoint.equals(bls12_381.G1.ProjectivePoint.ZERO)) return false;
    sigPoint.assertValidity();
    const pk = bls12_381.G2.ProjectivePoint.fromHex(QUICKNET_PUBLIC_KEY_HEX);
    const qId = roundToG1IdentityPoint(round);
    const lhs = bls12_381.pairing(sigPoint, bls12_381.G2.ProjectivePoint.BASE);
    const rhs = bls12_381.pairing(qId, pk);
    return bls12_381.fields.Fp12.eql(lhs, rhs);
  } catch {
    return false;
  }
}

/**
 * Verifies the 48-byte (96 hex) BLS12-381 G1 threshold signature for `round` against League of Entropy
 * Quicknet master public key and unwraps the 32-byte CEK via Fujisaki-Okamoto CCA2 check.
 */
export function unwrapCekWithQuicknetSignature(
  wrappedB64: string,
  round: number,
  signatureHex: string
): Uint8Array {
  let packed: Uint8Array;
  try {
    packed = base64ToBytes(wrappedB64);
  } catch {
    throw new CapsuleUnlockError('CORRUPT_CIPHERTEXT', 'Invalid timelock key base64 encoding');
  }
  if (packed.length !== 160) {
    throw new CapsuleUnlockError('CORRUPT_CIPHERTEXT', 'Invalid timelock key envelope length');
  }
  if (!verifyQuicknetRoundSignature(round, signatureHex)) {
    throw new CapsuleUnlockError('CORRUPT_CIPHERTEXT', 'Invalid BLS signature for round');
  }

  const uBytes = packed.slice(0, 96);
  const V = packed.slice(96, 128);
  const W = packed.slice(128, 160);

  let sigPoint;
  let U;
  try {
    sigPoint = bls12_381.G1.ProjectivePoint.fromHex(hexToBytes(signatureHex.trim()));
    U = bls12_381.G2.ProjectivePoint.fromHex(uBytes);
    U.assertValidity();
  } catch {
    throw new CapsuleUnlockError('CORRUPT_CIPHERTEXT', 'Malformed BLS12-381 curve point');
  }

  const gid = bls12_381.pairing(sigPoint, U);
  const gidBytes = bls12_381.fields.Fp12.toBytes(gid);

  const sigma = xor32(V, ibeH2(gidBytes));
  const cek = xor32(W, ibeH4(sigma));
  const rCheck = ibeH3(sigma, cek);
  sigma.fill(0);

  const uExpected = bls12_381.G2.ProjectivePoint.BASE.multiply(rCheck);
  if (!U.equals(uExpected)) {
    cek.fill(0);
    throw new CapsuleUnlockError('CORRUPT_CIPHERTEXT', 'Fujisaki-Okamoto integrity check failed');
  }
  return cek;
}

async function derivePasscodeAesKey(
  passcode: string,
  saltBytes: Uint8Array,
  iterations: number,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const subtle = requireSubtle();
  const baseKey = await subtle.importKey(
    'raw',
    toArrayBuffer(new TextEncoder().encode(passcode)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(saltBytes),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

async function aesGcmEncrypt(
  rawKey32: Uint8Array | CryptoKey,
  plaintext: Uint8Array,
  aad?: Uint8Array
): Promise<{ ciphertextB64: string; ivB64: string }> {
  const subtle = requireSubtle();
  const iv = csprngBytes(12);
  const cryptoKey =
    rawKey32 instanceof Uint8Array
      ? await subtle.importKey('raw', toArrayBuffer(rawKey32), { name: 'AES-GCM' }, false, ['encrypt'])
      : rawKey32;
  const alg: AesGcmParams = aad
    ? { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: toArrayBuffer(aad) }
    : { name: 'AES-GCM', iv: toArrayBuffer(iv) };
  const ctBuf = await subtle.encrypt(alg, cryptoKey, toArrayBuffer(plaintext));
  return {
    ciphertextB64: bytesToBase64(new Uint8Array(ctBuf)),
    ivB64: bytesToBase64(iv),
  };
}

async function aesGcmDecrypt(
  rawKey32: Uint8Array | CryptoKey,
  ciphertextB64: string,
  ivB64: string,
  aad?: Uint8Array
): Promise<Uint8Array> {
  const subtle = requireSubtle();
  const ct = base64ToBytes(ciphertextB64);
  const iv = base64ToBytes(ivB64);
  const cryptoKey =
    rawKey32 instanceof Uint8Array
      ? await subtle.importKey('raw', toArrayBuffer(rawKey32), { name: 'AES-GCM' }, false, ['decrypt'])
      : rawKey32;
  const alg: AesGcmParams = aad
    ? { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: toArrayBuffer(aad) }
    : { name: 'AES-GCM', iv: toArrayBuffer(iv) };
  const ptBuf = await subtle.decrypt(alg, cryptoKey, toArrayBuffer(ct));
  return new Uint8Array(ptBuf);
}

/**
 * Seals a Time Capsule using V3.9 Dual-Envelope cryptography:
 * - Zero plaintext stored (`message: ""`)
 * - AES-256-GCM with metadata AAD binding (`unlockDate|lockMode|timelockRound`, `cryptoVersion: 2`)
 * - Offline BLS12-381 Timelock wrap for `unlockDate 00:00` local time (zero passcode needed on unlock day!)
 * - Optional PBKDF2 (210k SHA-256) + AES-256-GCM wrap when `lockMode === 'passcode'`
 */
export async function sealCapsuleDualEnvelope(params: {
  message: string;
  promises?: string[];
  unlockDate: string;
  lockMode: 'passcode' | 'strict';
  passcode?: string;
}): Promise<TimeCapsuleLetter> {
  const cleanMessage = params.message.trim();
  const cleanPromises = params.promises?.map((p) => p.trim()).filter(Boolean);
  const unlockTargetMs = new Date(`${params.unlockDate}T00:00:00`).getTime();
  const timelockRound = quicknetRoundAt(
    Number.isFinite(unlockTargetMs) ? unlockTargetMs : Date.now() + 86_400_000
  );
  const payloadAad = buildCapsuleAad(params.unlockDate, params.lockMode, timelockRound);

  const cek = csprngBytes(32);
  try {
    const encodedBody = new TextEncoder().encode(
      JSON.stringify({
        v: 3,
        message: cleanMessage,
        promises: cleanPromises && cleanPromises.length > 0 ? cleanPromises : undefined,
      })
    );
    const { ciphertextB64: encryptedPayload, ivB64: payloadIv } = await aesGcmEncrypt(
      cek,
      encodedBody,
      payloadAad
    );
    const timelockWrappedKey = wrapCekForQuicknetRound(cek, timelockRound);

    let passcodeWrappedKey: string | undefined;
    let passcodeWrapIv: string | undefined;
    let passcodeSalt: string | undefined;
    let pbkdf2Iterations: number | undefined;

    if (params.lockMode === 'passcode' && params.passcode) {
      const saltBytes = csprngBytes(16);
      passcodeSalt = bytesToHex(saltBytes);
      pbkdf2Iterations = DEFAULT_PBKDF2_ITERATIONS;
      const kek = await derivePasscodeAesKey(params.passcode, saltBytes, pbkdf2Iterations, ['encrypt']);
      const wrapped = await aesGcmEncrypt(kek, cek);
      passcodeWrappedKey = wrapped.ciphertextB64;
      passcodeWrapIv = wrapped.ivB64;
    }

    return {
      message: '',
      unlockDate: params.unlockDate,
      sealedAt: new Date().toISOString(),
      lockMode: params.lockMode,
      encryptedPayload,
      payloadIv,
      timelockRound,
      timelockWrappedKey,
      passcodeWrappedKey,
      passcodeWrapIv,
      pbkdf2Iterations,
      cryptoVersion: 2,
      passcodeSalt,
    };
  } finally {
    cek.fill(0);
  }
}

function decodeDecryptedBody(plainBytes: Uint8Array): DecryptedCapsulePayload {
  const parsed = JSON.parse(new TextDecoder().decode(plainBytes)) as {
    message?: unknown;
    promises?: unknown;
  };
  if (typeof parsed?.message !== 'string') {
    throw new CapsuleUnlockError('CORRUPT_CIPHERTEXT', 'Decrypted capsule missing message');
  }
  const promises = Array.isArray(parsed.promises)
    ? parsed.promises.filter((p): p is string => typeof p === 'string' && Boolean(p.trim()))
    : undefined;
  return {
    message: parsed.message,
    promises: promises && promises.length > 0 ? promises : undefined,
  };
}

interface QuicknetBeaconJson {
  round?: number;
  signature?: string;
}

async function fetchQuicknetSignature(round: number): Promise<string> {
  let sawTooEarlyHttp = false;

  for (const base of getQuicknetEndpoints()) {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 5500);
    try {
      const res = await fetch(`${base}/${QUICKNET_CHAIN_HASH}/public/${round}`, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
      if (res.status === 404 || res.status === 400 || res.status === 425) {
        // Double-check `/public/latest` on this healthy node to confirm the round hasn't been emitted yet!
        try {
          const latestRes = await fetch(`${base}/${QUICKNET_CHAIN_HASH}/public/latest`, {
            method: 'GET',
            mode: 'cors',
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            signal: controller.signal,
          });
          if (latestRes.ok) {
            const latestJson = (await latestRes.json()) as QuicknetBeaconJson;
            if (typeof latestJson.round === 'number' && latestJson.round < round) {
              throw new CapsuleUnlockError(
                'TOO_EARLY_NETWORK_TIME',
                `Unlock round ${round} has not arrived yet (current network round: ${latestJson.round})`
              );
            }
          }
        } catch (innerErr) {
          if (innerErr instanceof CapsuleUnlockError) throw innerErr;
        }
        sawTooEarlyHttp = true;
        continue;
      }

      if (!res.ok) continue;
      const json = (await res.json()) as QuicknetBeaconJson;
      if (
        json.round === round &&
        typeof json.signature === 'string' &&
        verifyQuicknetRoundSignature(round, json.signature)
      ) {
        return json.signature.trim();
      }
      // Corrupted or tampered signature on this mirror — seamlessly fail over to next mirror!
    } catch (err) {
      if (err instanceof CapsuleUnlockError) throw err;
      // Network timeout or offline on this mirror — try next mirror
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  if (sawTooEarlyHttp) {
    throw new CapsuleUnlockError(
      'TOO_EARLY_NETWORK_TIME',
      'Cryptographic unlock date has not arrived on the drand network yet'
    );
  }
  throw new CapsuleUnlockError(
    'OFFLINE_TIMELOCK',
    'Could not reach League of Entropy drand beacon while offline'
  );
}

/**
 * Opens a Time Capsule on/after `unlockDate` with ZERO passcode by fetching the public
 * League of Entropy Quicknet round signature and unwrapping the AES-256-GCM key.
 */
export async function unsealCapsuleViaTimelock(
  capsule: TimeCapsuleLetter
): Promise<DecryptedCapsulePayload> {
  // Backward compatibility for legacy pre-V3 capsules
  if (!capsule.encryptedPayload || !capsule.payloadIv) {
    return { message: capsule.message, promises: capsule.promises };
  }
  if (!capsule.timelockRound || !capsule.timelockWrappedKey) {
    throw new CapsuleUnlockError('CORRUPT_CIPHERTEXT', 'Missing timelock envelope metadata');
  }

  const signatureHex = await fetchQuicknetSignature(capsule.timelockRound);
  const cek = unwrapCekWithQuicknetSignature(
    capsule.timelockWrappedKey,
    capsule.timelockRound,
    signatureHex
  );
  const aad =
    capsule.cryptoVersion === 2
      ? buildCapsuleAad(capsule.unlockDate, capsule.lockMode, capsule.timelockRound)
      : undefined;
  try {
    const plainBytes = await aesGcmDecrypt(cek, capsule.encryptedPayload, capsule.payloadIv, aad);
    return decodeDecryptedBody(plainBytes);
  } catch (err) {
    if (err instanceof CapsuleUnlockError) throw err;
    throw new CapsuleUnlockError('CORRUPT_CIPHERTEXT', 'AES-256-GCM payload authentication failed');
  } finally {
    cek.fill(0);
  }
}

/** Legacy constant-time salted SHA-256 verification (for pre-V3 capsules only) */
export async function verifyLegacyCapsulePasscode(
  passcode: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!salt || !expectedHash) return false;
  const payload = new TextEncoder().encode(`mine-capsule-v1:${salt}:${passcode}`);
  const candidate = bytesToHex(sha256(payload));
  if (candidate.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < candidate.length; i++) {
    diff |= candidate.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Unwraps a `passcode`-mode Time Capsule early (or offline on unlock day) via
 * PBKDF2-HMAC-SHA256 (210,000 iterations) + AES-256-GCM.
 */
export async function unsealCapsuleViaPasscode(
  capsule: TimeCapsuleLetter,
  passcode: string
): Promise<DecryptedCapsulePayload> {
  // Legacy V2.5 capsule compatibility
  if (!capsule.encryptedPayload || !capsule.payloadIv) {
    if (!capsule.passcodeSalt || !capsule.passcodeHash) {
      throw new CapsuleUnlockError('WRONG_PASSCODE', 'No passcode configured');
    }
    const ok = await verifyLegacyCapsulePasscode(passcode, capsule.passcodeSalt, capsule.passcodeHash);
    if (!ok) {
      throw new CapsuleUnlockError('WRONG_PASSCODE', 'Incorrect passcode');
    }
    return { message: capsule.message, promises: capsule.promises };
  }

  if (!capsule.passcodeWrappedKey || !capsule.passcodeWrapIv || !capsule.passcodeSalt) {
    throw new CapsuleUnlockError('WRONG_PASSCODE', 'Strict timelock capsule has no passcode wrap');
  }

  const saltBytes = hexToBytes(capsule.passcodeSalt);
  const iterations = capsule.pbkdf2Iterations || DEFAULT_PBKDF2_ITERATIONS;
  const kek = await derivePasscodeAesKey(passcode, saltBytes, iterations, ['decrypt']);

  let cek: Uint8Array;
  try {
    cek = await aesGcmDecrypt(kek, capsule.passcodeWrappedKey, capsule.passcodeWrapIv);
  } catch {
    throw new CapsuleUnlockError('WRONG_PASSCODE', 'Incorrect passcode');
  }

  const aad =
    capsule.cryptoVersion === 2 && capsule.timelockRound
      ? buildCapsuleAad(capsule.unlockDate, capsule.lockMode, capsule.timelockRound)
      : undefined;

  try {
    const plainBytes = await aesGcmDecrypt(cek, capsule.encryptedPayload, capsule.payloadIv, aad);
    return decodeDecryptedBody(plainBytes);
  } catch (err) {
    if (err instanceof CapsuleUnlockError) throw err;
    throw new CapsuleUnlockError('CORRUPT_CIPHERTEXT', 'AES-256-GCM payload decryption failed');
  } finally {
    cek.fill(0);
  }
}
