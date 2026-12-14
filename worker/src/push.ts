/**
 * MINE — Dream to Vision · Zero-Dependency RFC 8291 (aes128gcm) + RFC 8292 (VAPID ES256)
 * Web Push Cryptography, Meeus Lunar/Solar Ephemeris & 5-Type Daily Notification Engine.
 *
 * Runs identically in Cloudflare Workers and Node.js 22 (zero npm dependencies).
 */

export interface KVNamespaceLike {
  get(key: string, type?: 'text' | 'json'): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<{
    keys: Array<{ name: string }>;
    list_complete: boolean;
    cursor?: string;
  }>;
}

export type ZodiacSignId =
  | 'aries'
  | 'taurus'
  | 'gemini'
  | 'cancer'
  | 'leo'
  | 'virgo'
  | 'libra'
  | 'scorpio'
  | 'sagittarius'
  | 'capricorn'
  | 'aquarius'
  | 'pisces';

export interface StoredPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  lang: 'tr' | 'en';
  tz: string;
  preferredHour: number; // 7..22 local hour
  prefs: {
    dailyAstrology: boolean;
    lunarCycles: boolean;
    monthlyStart: boolean;
    visionRitual: 'off' | 'weekly' | 'daily';
    capsuleUnlock: boolean;
  };
  sunSign?: ZodiacSignId;
  risingSign?: ZodiacSignId;
  capsuleUnlockDate?: string; // YYYY-MM-DD
  lastSentDate?: string; // YYYY-MM-DD (subscriber local date)
  lastTestSentAt?: number; // Epoch ms of last /push/test dispatch (cooldown guard)
  manageTokenHash?: string; // SHA-256 hex of per-device ownership token
  updatedAt: string;
}

export interface PushNotificationPayload {
  type: 'capsule_unlock' | 'capsule_countdown' | 'monthly_start' | 'lunar_new' | 'lunar_full' | 'daily_astrology' | 'vision_ritual';
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface SkySnapshotLite {
  sunLon: number;
  moonLon: number;
  sunSign: ZodiacSignId;
  moonSign: ZodiacSignId;
  elongationDeg: number;
  illuminationPct: number;
  isNewMoonDay: boolean;
  isFullMoonDay: boolean;
  phaseTr: string;
  phaseEn: string;
}

export const ZODIAC_ORDER: readonly ZodiacSignId[] = [
  'aries',
  'taurus',
  'gemini',
  'cancer',
  'leo',
  'virgo',
  'libra',
  'scorpio',
  'sagittarius',
  'capricorn',
  'aquarius',
  'pisces',
] as const;

const ZODIAC_NAMES: Record<ZodiacSignId, { tr: string; en: string }> = {
  aries: { tr: 'Koç', en: 'Aries' },
  taurus: { tr: 'Boğa', en: 'Taurus' },
  gemini: { tr: 'İkizler', en: 'Gemini' },
  cancer: { tr: 'Yengeç', en: 'Cancer' },
  leo: { tr: 'Aslan', en: 'Leo' },
  virgo: { tr: 'Başak', en: 'Virgo' },
  libra: { tr: 'Terazi', en: 'Libra' },
  scorpio: { tr: 'Akrep', en: 'Scorpio' },
  sagittarius: { tr: 'Yay', en: 'Sagittarius' },
  capricorn: { tr: 'Oğlak', en: 'Capricorn' },
  aquarius: { tr: 'Kova', en: 'Aquarius' },
  pisces: { tr: 'Balık', en: 'Pisces' },
};

const HOUSE_PUSH_COPY: Record<
  number,
  { themeTr: string; themeEn: string; tipTr: string; tipEn: string }
> = {
  1: {
    themeTr: 'Benlik & Yeni Başlangıç',
    themeEn: 'Identity & Fresh Momentum',
    tipTr: 'Bugün kendinle ilgili net bir karar vermek veya ilk adımı atmak için iyi bir gün.',
    tipEn: 'A strong day for a clear personal decision — take one concrete first step today.',
  },
  2: {
    themeTr: 'Para & Değerler',
    themeEn: 'Finances & Self-Worth',
    tipTr: 'Gelir, tasarruf veya bütçe hedefin için 15 dakikalık somut bir düzenleme yap.',
    tipEn: 'Spend 15 focused minutes strengthening one income, savings, or value goal today.',
  },
  3: {
    themeTr: 'İletişim & Öğrenme',
    themeEn: 'Communication & Learning',
    tipTr: 'Ertelediğin o önemli mesajı at, bir konuyu araştır veya fikrini net bir nota dök.',
    tipEn: 'Send that overdue message, study for 15 minutes, or write down your next clear move.',
  },
  4: {
    themeTr: 'Ev & İç Huzur',
    themeEn: 'Home & Inner Sanctuary',
    tipTr: 'Yaşam alanını sadeleştir ve kendini güvende hissettirecek küçük bir ev hedefini ilerlet.',
    tipEn: 'Reset your space and move one home or grounding vision forward today.',
  },
  5: {
    themeTr: 'Yaratıcılık & Keyif',
    themeEn: 'Creativity & Joy',
    tipTr: 'Kalbinden geçen yaratıcı bir fikre veya tutku projene bugün mutlaka alan aç.',
    tipEn: 'Carve out space for a creative spark, joy ritual, or passion project today.',
  },
  6: {
    themeTr: 'Rutin & Sağlık',
    themeEn: 'Health & Daily Craft',
    tipTr: 'Bedenine ve günlük disiplinine odaklan — küçük ama istikrarlı bir rutin adımı at.',
    tipEn: 'Focus on your body and daily rhythm — lock in one crisp, consistent habit today.',
  },
  7: {
    themeTr: 'İlişkiler & Ortaklıklar',
    themeEn: 'Relationships & Partnerships',
    tipTr: 'Değer verdiğin biriyle anlamlı bir sohbet başlat veya önemli bir iş birliğini ilerlet.',
    tipEn: 'Reach out to someone who matters or advance a meaningful partnership today.',
  },
  8: {
    themeTr: 'Dönüşüm & Derin Finans',
    themeEn: 'Transformation & Long-Term Wealth',
    tipTr: 'Uzun vadeli finansal planını veya seni geride tutan bir alışkanlığı sakin kafayla gözden geçir.',
    tipEn: 'Review your long-term financial plan or release one draining habit with clarity.',
  },
  9: {
    themeTr: 'Seyahat & Büyük Vizyon',
    themeEn: 'Travel & Expansion',
    tipTr: 'Büyük resme bak — seyahat, eğitim veya yeni ufuk hedefin için 1 araştırma adımı at.',
    tipEn: 'Zoom out to the big picture — research one travel, study, or expansion milestone today.',
  },
  10: {
    themeTr: 'Kariyer & Görünürlük',
    themeEn: 'Career & Visibility',
    tipTr: 'Panondaki büyük kariyer veya proje hedefin için bugün 15 dakikalık somut bir hamle yap.',
    tipEn: 'Make one visible 15-minute move on your flagship career or ambition goal today.',
  },
  11: {
    themeTr: 'Topluluk & Gelecek Hayalleri',
    themeEn: 'Community & Future Dreams',
    tipTr: 'Sana ilham veren bir topluluğa veya gelecek hayalini paylaşabileceğin doğru kişiye dokun.',
    tipEn: 'Connect with an inspiring peer or take one step toward your bigger future vision.',
  },
  12: {
    themeTr: 'Dinlenme & Sezgi',
    themeEn: 'Rest & Intuition',
    tipTr: 'Zihnini gürültüden arındır, panona 15 saniye sakinlikle bak ve iç sesini dinle.',
    tipEn: 'Step back from the noise, gaze at your board for 15 calm seconds, and recharge.',
  },
};

const MONTHS_TR = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

const MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// ---------------------------------------------------------------------------
// Strict Push Endpoint Validation (SSRF-proof allowlist)
// ---------------------------------------------------------------------------

export function isAllowedPushEndpoint(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || (parsed.port && parsed.port !== '443')) return false;
  const h = parsed.hostname.toLowerCase();
  return (
    h === 'fcm.googleapis.com' ||
    h === 'android.googleapis.com' ||
    h === 'web.push.apple.com' ||
    h.endsWith('.push.apple.com') ||
    h === 'updates.push.services.mozilla.com' ||
    h.endsWith('.push.services.mozilla.com') ||
    h.endsWith('.notify.windows.com') ||
    h.endsWith('.push.samsungosp.com')
  );
}

export function isValidZodiacSign(v: unknown): v is ZodiacSignId {
  return typeof v === 'string' && (ZODIAC_ORDER as readonly string[]).includes(v);
}

export function isValidDateYmd(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length < 2 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Base64URL & Byte Helpers
// ---------------------------------------------------------------------------

export function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ---------------------------------------------------------------------------
// RFC 5869 HKDF-SHA-256 via Web Crypto HMAC
// ---------------------------------------------------------------------------

async function hmacSha256(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, toArrayBuffer(data));
  return new Uint8Array(sig);
}

async function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  // Single-block expand is always sufficient here (length <= 32)
  const t1 = await hmacSha256(prk, concatBytes(info, new Uint8Array([1])));
  return t1.slice(0, length);
}

// ---------------------------------------------------------------------------
// RFC 8292 VAPID ES256 Authorization Header
// ---------------------------------------------------------------------------

export async function buildVapidAuthHeader(
  endpoint: string,
  vapidPublicKeyB64u: string,
  vapidPrivateKeyB64u: string,
  subject = 'mailto:minedreamtovision@gmail.com'
): Promise<string> {
  const aud = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const enc = new TextEncoder();

  const headerB64 = bytesToBase64Url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadB64 = bytesToBase64Url(enc.encode(JSON.stringify({ aud, exp, sub: subject })));
  const signingInput = `${headerB64}.${payloadB64}`;

  const pubRaw = base64UrlToBytes(vapidPublicKeyB64u);
  if (pubRaw.length !== 65 || pubRaw[0] !== 0x04) {
    throw new Error('INVALID_VAPID_PUBLIC_KEY');
  }
  const x = bytesToBase64Url(pubRaw.slice(1, 33));
  const y = bytesToBase64Url(pubRaw.slice(33, 65));

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d: vapidPrivateKeyB64u, ext: false },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    enc.encode(signingInput)
  );
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));
  return `vapid t=${signingInput}.${sigB64}, k=${vapidPublicKeyB64u}`;
}

// ---------------------------------------------------------------------------
// RFC 8291 (aes128gcm) Web Push Payload Encryption (+ Decrypt helper for tests)
// ---------------------------------------------------------------------------

const WEBPUSH_INFO_PREFIX = new TextEncoder().encode('WebPush: info\0');
const CEK_INFO = new TextEncoder().encode('Content-Encoding: aes128gcm\0');
const NONCE_INFO = new TextEncoder().encode('Content-Encoding: nonce\0');

export async function encryptWebPushPayload(
  payloadText: string,
  uaPublicKeyB64u: string,
  authSecretB64u: string
): Promise<Uint8Array> {
  const uaPubRaw = base64UrlToBytes(uaPublicKeyB64u);
  const authSecret = base64UrlToBytes(authSecretB64u);
  if (uaPubRaw.length !== 65 || uaPubRaw[0] !== 0x04) {
    throw new Error('INVALID_SUBSCRIBER_P256DH');
  }
  if (authSecret.length !== 16) {
    throw new Error('INVALID_SUBSCRIBER_AUTH');
  }

  const uaPubKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(uaPubRaw),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const asPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaPubKey }, asKeyPair.privateKey, 256)
  );

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(WEBPUSH_INFO_PREFIX, uaPubRaw, asPubRaw);
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  const prk = await hmacSha256(salt, ikm);
  const cek = await hkdfExpand(prk, CEK_INFO, 16);
  const nonce = await hkdfExpand(prk, NONCE_INFO, 12);

  const aesKey = await crypto.subtle.importKey('raw', toArrayBuffer(cek), { name: 'AES-GCM' }, false, [
    'encrypt',
  ]);
  const plain = concatBytes(new TextEncoder().encode(payloadText), new Uint8Array([0x02]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(nonce), tagLength: 128 },
      aesKey,
      toArrayBuffer(plain)
    )
  );

  // RFC 8188 header: salt(16) || rs(4, BE uint32 = 4096) || idlen(1 = 65) || asPub(65)
  const header = new Uint8Array(16 + 4 + 1 + 65);
  header.set(salt, 0);
  const dv = new DataView(header.buffer);
  dv.setUint32(16, 4096, false);
  header[20] = 65;
  header.set(asPubRaw, 21);

  return concatBytes(header, ciphertext);
}

/** Inverse of encryptWebPushPayload — used by CI tests to verify bit-for-bit RFC 8291 compliance */
export async function decryptWebPushPayload(
  encryptedBody: Uint8Array,
  uaPrivateKey: CryptoKey,
  uaPubRaw: Uint8Array,
  authSecret: Uint8Array
): Promise<string> {
  const salt = encryptedBody.slice(0, 16);
  const idlen = encryptedBody[20];
  const asPubRaw = encryptedBody.slice(21, 21 + idlen);
  const ciphertext = encryptedBody.slice(21 + idlen);

  const asPubKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(asPubRaw),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: asPubKey }, uaPrivateKey, 256)
  );

  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(WEBPUSH_INFO_PREFIX, uaPubRaw, asPubRaw);
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  const prk = await hmacSha256(salt, ikm);
  const cek = await hkdfExpand(prk, CEK_INFO, 16);
  const nonce = await hkdfExpand(prk, NONCE_INFO, 12);

  const aesKey = await crypto.subtle.importKey('raw', toArrayBuffer(cek), { name: 'AES-GCM' }, false, [
    'decrypt',
  ]);
  const decrypted = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(nonce), tagLength: 128 },
      aesKey,
      toArrayBuffer(ciphertext)
    )
  );

  // Strip trailing 0x00 padding and RFC 8188 0x02 final record delimiter
  let end = decrypted.length;
  while (end > 0 && decrypted[end - 1] === 0x00) end--;
  if (end === 0 || decrypted[end - 1] !== 0x02) {
    throw new Error('INVALID_RFC8188_DELIMITER');
  }
  return new TextDecoder().decode(decrypted.slice(0, end - 1));
}

export async function sendWebPushMessage(
  sub: Pick<StoredPushSubscription, 'endpoint' | 'keys'>,
  payload: PushNotificationPayload,
  vapidPublicKey: string,
  vapidPrivateKey: string,
  subject = 'mailto:minedreamtovision@gmail.com'
): Promise<{ ok: boolean; status: number; expired: boolean }> {
  const body = await encryptWebPushPayload(JSON.stringify(payload), sub.keys.p256dh, sub.keys.auth);
  const authHeader = await buildVapidAuthHeader(sub.endpoint, vapidPublicKey, vapidPrivateKey, subject);

  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      TTL: '86400',
      Urgency: 'normal',
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      Authorization: authHeader,
    },
    body: toArrayBuffer(body),
  });

  return {
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    expired: res.status === 404 || res.status === 410,
  };
}

// ---------------------------------------------------------------------------
// Zero-Dependency Jean Meeus Solar/Lunar Ephemeris (<0.25° Moon accuracy)
// ---------------------------------------------------------------------------

function norm360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function sinD(deg: number): number {
  return Math.sin((deg * Math.PI) / 180);
}

function computeElongationAt(msUtc: number): { sunLon: number; moonLon: number; elong: number } {
  const d = msUtc / 86400000 + 2440587.5 - 2451545.0;
  const g = norm360(357.5291092 + 0.98560028 * d);
  const q = norm360(280.459 + 0.98564736 * d);
  const sunLon = norm360(q + 1.915 * sinD(g) + 0.02 * sinD(2 * g));

  const L0 = norm360(218.3164477 + 13.17639648 * d);
  const Mm = norm360(134.9633964 + 13.06499295 * d);
  const D = norm360(297.8501921 + 12.19074912 * d);
  const F = norm360(93.272095 + 13.22935024 * d);

  const moonLon = norm360(
    L0 +
      6.289 * sinD(Mm) +
      1.274 * sinD(2 * D - Mm) +
      0.658 * sinD(2 * D) +
      0.214 * sinD(2 * Mm) -
      0.186 * sinD(g) -
      0.114 * sinD(2 * F) +
      0.059 * sinD(2 * D - 2 * Mm) +
      0.057 * sinD(2 * D - g - Mm) +
      0.053 * sinD(2 * D + Mm) +
      0.046 * sinD(2 * D - g)
  );
  const elong = norm360(moonLon - sunLon);
  return { sunLon, moonLon, elong };
}

export function computeSkySnapshotLite(date: Date): SkySnapshotLite {
  const noon = date.getTime();
  const prev = computeElongationAt(noon - 12 * 3600_000);
  const curr = computeElongationAt(noon);
  const next = computeElongationAt(noon + 12 * 3600_000);

  const illuminationPct = Math.round(((1 - Math.cos((curr.elong * Math.PI) / 180)) / 2) * 100);
  // Exact New Moon / Full Moon crossing inside the surrounding 24h window
  const isNewMoonDay = prev.elong > 300 && next.elong < 60;
  const isFullMoonDay = prev.elong <= 180 && next.elong > 180;

  let phaseTr = 'Büyüyen Hilal';
  let phaseEn = 'Waxing Crescent';
  if (isNewMoonDay || curr.elong < 11.25 || curr.elong >= 348.75) {
    phaseTr = 'Yeni Ay';
    phaseEn = 'New Moon';
  } else if (curr.elong < 78.75) {
    phaseTr = 'Büyüyen Hilal';
    phaseEn = 'Waxing Crescent';
  } else if (curr.elong < 101.25) {
    phaseTr = 'İlk Dördün';
    phaseEn = 'First Quarter';
  } else if (curr.elong < 168.75) {
    phaseTr = 'Büyüyen Ay';
    phaseEn = 'Waxing Gibbous';
  } else if (isFullMoonDay || curr.elong < 191.25) {
    phaseTr = 'Dolunay';
    phaseEn = 'Full Moon';
  } else if (curr.elong < 258.75) {
    phaseTr = 'Küçülen Ay';
    phaseEn = 'Waning Gibbous';
  } else if (curr.elong < 281.25) {
    phaseTr = 'Son Dördün';
    phaseEn = 'Last Quarter';
  } else {
    phaseTr = 'Küçülen Hilal';
    phaseEn = 'Waning Crescent';
  }

  return {
    sunLon: curr.sunLon,
    moonLon: curr.moonLon,
    sunSign: ZODIAC_ORDER[Math.floor(curr.sunLon / 30) % 12],
    moonSign: ZODIAC_ORDER[Math.floor(curr.moonLon / 30) % 12],
    elongationDeg: curr.elong,
    illuminationPct,
    isNewMoonDay,
    isFullMoonDay,
    phaseTr,
    phaseEn,
  };
}

// ---------------------------------------------------------------------------
// 5-Type Daily Notification Selector (Max 1 Push / Subscriber / Local Day)
// ---------------------------------------------------------------------------

export function getSubscriberLocalClock(
  now: Date,
  timeZone: string
): { ymd: string; year: number; month: number; day: number; hour: number; weekday: number } {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;

  const year = Number(map.year) || now.getUTCFullYear();
  const month = Number(map.month) || now.getUTCMonth() + 1;
  const day = Number(map.day) || now.getUTCDate();
  const hour = Number(map.hour) % 24;
  const wdMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const weekday = wdMap[map.weekday || 'Sun'] ?? 0;
  const ymd = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { ymd, year, month, day, hour, weekday };
}

function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const [fy, fm, fd] = fromYmd.split('-').map(Number);
  const [ty, tm, td] = toYmd.split('-').map(Number);
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((b - a) / 86400000);
}

/**
 * Pure priority selector for the 5 MINE notification types:
 * 1. Time Capsule Unlock Day / 7-Day Countdown
 * 2. Monthly Start (1st of every month)
 * 3. New Moon / Full Moon Ritual
 * 4. Daily Astrology Cosmic Step (Moon House via Rising/Sun sign)
 * 5. Vision Ritual (Weekly Sunday 20:00 or Daily)
 *
 * Guarantees strictly at most ONE push notification per subscriber per local calendar day.
 */
export function selectNotificationForSubscriber(
  sub: StoredPushSubscription,
  now: Date
): PushNotificationPayload | null {
  const clock = getSubscriberLocalClock(now, sub.tz);
  if (sub.lastSentDate === clock.ymd) return null;

  const prefHour = Math.max(7, Math.min(22, Math.round(sub.preferredHour || 9)));
  const isTr = sub.lang === 'tr';

  // Priority 1–4 fire at the subscriber's preferred hour (default 09:00)
  if (clock.hour === prefHour) {
    // 1. Time Capsule Unlock Day / 7-Day Countdown
    if (sub.prefs.capsuleUnlock && sub.capsuleUnlockDate && isValidDateYmd(sub.capsuleUnlockDate)) {
      const daysLeft = diffDaysYmd(clock.ymd, sub.capsuleUnlockDate);
      if (daysLeft === 0) {
        return {
          type: 'capsule_unlock',
          title: isTr ? '💌 Zaman Kapsülünün Kilidi BUGÜN Açıldı!' : '💌 Your Time Capsule Unlocks TODAY!',
          body: isTr
            ? 'Kendine yazdığın mühürlü mektubu şimdi okuyabilir ve panondaki yolculuğuna bakabilirsin.'
            : 'The seal is ready to break. Open the letter you wrote to your future self.',
          url: '/#capsule',
          tag: `mine-capsule-open-${clock.ymd}`,
        };
      }
      if (daysLeft === 7) {
        return {
          type: 'capsule_countdown',
          title: isTr ? '⏳ Mühürlü Mektubuna 7 Gün Kaldı' : '⏳ 7 Days Until Your Time Capsule Opens',
          body: isTr
            ? 'Geçmişte kendine bıraktığın Zaman Kapsülü 1 hafta sonra açılıyor. Panona göz atmaya hazır mısın?'
            : 'The Time Capsule you sealed for your future self unlocks in 1 week.',
          url: '/#capsule',
          tag: `mine-capsule-7d-${clock.ymd}`,
        };
      }
    }

    // 2. Monthly Start (1st of every month)
    if (sub.prefs.monthlyStart && clock.day === 1) {
      const monthLabel = isTr ? MONTHS_TR[clock.month - 1] : MONTHS_EN[clock.month - 1];
      return {
        type: 'monthly_start',
        title: isTr
          ? `🗓️ ${monthLabel} Başladı — Yeni Ayın Adımları Hazır`
          : `🗓️ ${monthLabel} Starts Today — Your Monthly Roadmap`,
        body: isTr
          ? `Vizyon panondan çıkan ${monthLabel} hedeflerine 1 dakika göz at ve bu ayın ilk adımını seç.`
          : `Take 1 minute to review your ${monthLabel} vision board steps and pick your first move.`,
        url: '/#plan',
        tag: `mine-month-${clock.ymd}`,
      };
    }

    // 3. New Moon & Full Moon Reminders (twice a month)
    const sky = computeSkySnapshotLite(now);
    if (sub.prefs.lunarCycles) {
      if (sky.isNewMoonDay) {
        return {
          type: 'lunar_new',
          title: isTr ? '🌑 Bugün Yeni Ay — Yeni Başlangıçlar' : '🌑 New Moon Today — Fresh Start',
          body: isTr
            ? 'Panona göz at, eklemek istediğin yeni bir hedefin varsa yerleştir ve önümüzdeki 2 haftanın odağını seç.'
            : 'Revisit your board, add a fresh goal if anything new surfaced, and choose your focus for the next two weeks.',
          url: '/#studio',
          tag: `mine-lunar-new-${clock.ymd}`,
        };
      }
      if (sky.isFullMoonDay) {
        return {
          type: 'lunar_full',
          title: isTr ? '🌕 Bugün Dolunay — İlerlemeni Gözden Geçir' : '🌕 Full Moon Today — Review Your Progress',
          body: isTr
            ? 'Bu ay tamamladığın adımları Aylık Planında işaretle, panonda gerçekleşen hedefin varsa güncelle.'
            : 'Check off completed steps in your Monthly Plan and update any goals that came true on your board.',
          url: '/#plan',
          tag: `mine-lunar-full-${clock.ymd}`,
        };
      }
    }

    // 4. Daily Astrology Step (Moon Whole-Sign House from Rising or Sun sign)
    if (sub.prefs.dailyAstrology) {
      const anchor = sub.risingSign || sub.sunSign;
      if (anchor && isValidZodiacSign(anchor)) {
        const anchorIdx = ZODIAC_ORDER.indexOf(anchor);
        const moonIdx = ZODIAC_ORDER.indexOf(sky.moonSign);
        const house = ((moonIdx - anchorIdx + 12) % 12) + 1;
        const copy = HOUSE_PUSH_COPY[house] || HOUSE_PUSH_COPY[1];
        const moonSignName = isTr ? ZODIAC_NAMES[sky.moonSign].tr : ZODIAC_NAMES[sky.moonSign].en;
        return {
          type: 'daily_astrology',
          title: isTr
            ? `🌙 Ay ${house}. Evinde (${moonSignName}) · ${copy.themeTr}`
            : `🌙 Moon in Your ${house}${house === 1 ? 'st' : house === 2 ? 'nd' : house === 3 ? 'rd' : 'th'} House (${moonSignName}) · ${copy.themeEn}`,
          body: isTr
            ? `${sky.phaseTr} (%${sky.illuminationPct}) — ${copy.tipTr} Adımını gör →`
            : `${sky.phaseEn} (${sky.illuminationPct}%) — ${copy.tipEn} View today’s step →`,
          url: '/#astrology',
          tag: `mine-astro-${clock.ymd}`,
        };
      }
    }

    // 5a. Daily Board Check-in (only if dailyAstrology didn't already fire)
    if (sub.prefs.visionRitual === 'daily') {
      return {
        type: 'vision_ritual',
        title: isTr ? '✨ 15 Saniyelik Pano Hatırlatman' : '✨ Your 15-Second Board Check-in',
        body: isTr
          ? 'Panona 15 saniye göz at, bugünkü önceliğini hatırla ve serini koru.'
          : 'Take 15 seconds with your vision board, revisit today’s priority, and keep your streak alive.',
        url: '/#ritual',
        tag: `mine-ritual-${clock.ymd}`,
      };
    }
  }

  // 5b. Weekly Board Check-in (Sunday evening 20:00 local time — zero weekday fatigue!)
  if (sub.prefs.visionRitual === 'weekly' && clock.weekday === 0 && clock.hour === 20) {
    return {
      type: 'vision_ritual',
      title: isTr ? '✨ Yeni Haftaya Panonla Başla (15 sn)' : '✨ Start the New Week with Your Board (15s)',
      body: isTr
        ? 'Yeni hafta başlamadan önce panona 15 saniye bak, sesli notunu dinle ve bu haftanın önceliğini belirle.'
        : 'Before Monday begins, take 15 seconds with your vision board and pick this week’s top priority.',
      url: '/#ritual',
      tag: `mine-ritual-wk-${clock.ymd}`,
    };
  }

  return null;
}
