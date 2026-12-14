import {
  BOARD_RATIOS,
  DEFAULT_CORNERS,
  type BoardFilterId,
  type BoardItem,
  type BoardRatioId,
  type BoardState,
  type BoardThemeId,
  type BorderStyle,
  type DecorationStyle,
  type GoalCategory,
  type MonthlyActionStep,
  type QuadCorners,
  type RatioItemLayout,
  type RatioLayoutsMap,
  type RitualFrequency,
  type TapeColorId,
  type TextFontFamily,
  type TimeCapsuleLetter,
  type VisionRitualState,
  type WorkspaceState,
  type ZodiacSignId,
} from '../types/board.ts';

// Keep DB_NAME unchanged so all existing user boards migrate seamlessly with zero data loss
const DB_NAME = 'myvision_studio_db';
const STORE_NAME = 'boards';
const LEGACY_BOARD_KEY = 'active_board_v1';
const LEGACY_WORKSPACE_KEY = 'workspace_v2';
const WORKSPACE_META_KEY = 'workspace_meta_v3';
const boardKey = (id: string) => `board_v3_${id}`;

const VALID_THEMES = new Set<BoardThemeId>([
  'minimalist',
  'warm-paper',
  'corkboard',
  'soft-linen',
  'blush-atelier',
  'travertine',
  'cream-grid',
  'coastal-mist',
  'espresso-velvet',
  'deep-matcha',
  'burgundy-wine',
  'starlight',
]);

const VALID_FILTERS = new Set<BoardFilterId>([
  'none',
  'portra',
  'editorial-bw',
  'soft-pastel',
  'cinema',
]);

const VALID_RATIOS = new Set<BoardRatioId>(Object.keys(BOARD_RATIOS) as BoardRatioId[]);

const VALID_CATEGORIES = new Set<GoalCategory>([
  'career',
  'finance',
  'wellness',
  'travel',
  'love',
  'growth',
]);

const VALID_DECORATIONS = new Set<DecorationStyle>(['none', 'tape-top', 'tape-corners', 'pin']);
const VALID_TAPE_COLORS = new Set<TapeColorId>(['cream', 'kraft', 'sage', 'rose', 'gold', 'ink']);
const VALID_BORDERS = new Set<BorderStyle>(['none', 'minimal', 'polaroid', 'sticker']);
const VALID_FONTS = new Set<TextFontFamily>(['serif', 'sans', 'handwriting', 'mono', 'display']);
const VALID_ZODIAC = new Set<ZodiacSignId>([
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
]);

const SAFE_HEX_RE = /^#[0-9a-fA-F]{3,8}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_B64_RE = /^[A-Za-z0-9+/=]+$/;

/**
 * Validates that a YYYY-MM-DD string represents an actual calendar date
 * (e.g. rejects '2027-02-31' or '2027-13-01' that JS Date silently rolls over).
 */
export function isRealIsoCalendarDate(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !ISO_DATE_RE.test(raw)) return false;
  const [yStr, mStr, dStr] = raw.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const day = Number(dStr);
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, day));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === day
  );
}

const DANGEROUS_SVG_PATTERN =
  /<script\b|on[a-z]+\s*=|javascript:|data:\s*text\/html|<foreignObject\b|<iframe\b|<embed\b|<object\b|<use\b|xlink:href\s*=\s*["']?(?!#)|<image[^>]+href\s*=\s*["']?https?:/i;

function decodeSvgDataUrlPayload(svgDataUrl: string): string | null {
  try {
    const commaIdx = svgDataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const header = svgDataUrl.slice(0, commaIdx).toLowerCase();
    const body = svgDataUrl.slice(commaIdx + 1).trim();
    if (!body) return null;

    if (header.includes(';base64')) {
      const cleanB64 = body.replace(/\s+/g, '');
      if (!SAFE_B64_RE.test(cleanB64)) return null;
      const bin = atob(cleanB64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }

    return decodeURIComponent(body);
  } catch {
    return null;
  }
}

/**
 * Validates and sanitizes image URLs before storing, rendering, or injecting into CSS.
 * Blocks SVG script payloads (`data:image/svg+xml` — both base64 and percent-encoded — unless
 * verified safe internal stickers), `javascript:`, `http://` mixed content, and malformed URLs.
 */
export function sanitizeImageSrc(
  raw: unknown,
  options: { allowSvgSticker?: boolean } = {}
): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Raster data URLs (PNG / JPEG / WebP / GIF / AVIF) — always safe
  if (/^data:image\/(png|jpe?g|webp|gif|avif);base64,[a-zA-Z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }

  // Only allow internal SVG data URLs on stickers after decoding (base64 or URI) and rejecting active payloads
  if (options.allowSvgSticker && /^data:image\/svg\+xml[;,]/i.test(trimmed)) {
    const decodedSvg = decodeSvgDataUrlPayload(trimmed);
    if (decodedSvg && /<svg\b/i.test(decodedSvg) && !DANGEROUS_SVG_PATTERN.test(decodedSvg)) {
      return trimmed;
    }
    return undefined;
  }

  // Same-origin relative asset paths (e.g. ./samples/villa.jpg or /mine-dream-to-vision/samples/...)
  if (/^(\.\/|\/(?!\/))[^"'<>\\\s]+$/i.test(trimmed)) {
    return trimmed;
  }

  // Strict HTTPS external URLs only
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/** Safely wraps a sanitized URL for CSS `backgroundImage: url("...")` without injection risk */
export function toSafeCssUrl(raw: unknown): string | undefined {
  const safe = sanitizeImageSrc(raw);
  if (!safe) return undefined;
  const escaped = safe.replace(/["\\()]/g, encodeURIComponent);
  return `url("${escaped}")`;
}

function finiteNum(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeCorners(raw: unknown): QuadCorners {
  if (!Array.isArray(raw) || raw.length !== 4) {
    return DEFAULT_CORNERS.map((p) => ({ ...p })) as QuadCorners;
  }
  const out = raw.map((pt, idx) => {
    const def = DEFAULT_CORNERS[idx];
    if (!pt || typeof pt !== 'object') return { ...def };
    const p = pt as Record<string, unknown>;
    return {
      x: finiteNum(p.x, def.x, -0.5, 1.5),
      y: finiteNum(p.y, def.y, -0.5, 1.5),
    };
  });
  return out as QuadCorners;
}

function sanitizeBoardItem(raw: unknown, idx: number): BoardItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const type = r.type === 'text' ? 'text' : r.type === 'image' ? 'image' : null;
  if (!type) return null;

  const isSticker = Boolean(r.isSticker);
  const src = type === 'image' ? sanitizeImageSrc(r.src, { allowSvgSticker: isSticker }) : undefined;
  if (type === 'image' && !src) return null;

  const origCandidate =
    type === 'image' ? sanitizeImageSrc(r.originalSrc, { allowSvgSticker: isSticker }) : undefined;
  // Deduplicate originalSrc when identical to src to save 50% RAM & IndexedDB storage
  const originalSrc = origCandidate && origCandidate !== src ? origCandidate : undefined;

  const achievedPhotoSrc = sanitizeImageSrc(r.achievedPhotoSrc);
  const goalCategory =
    typeof r.goalCategory === 'string' && VALID_CATEGORIES.has(r.goalCategory as GoalCategory)
      ? (r.goalCategory as GoalCategory)
      : undefined;
  const stickerId =
    isSticker && typeof r.stickerId === 'string' && /^[a-zA-Z0-9_-]{1,60}$/.test(r.stickerId)
      ? r.stickerId
      : undefined;

  return {
    id: typeof r.id === 'string' && r.id.trim() ? r.id.slice(0, 80) : `item-${Date.now()}-${idx}`,
    type,
    x: finiteNum(r.x, 80, -2000, 4000),
    y: finiteNum(r.y, 80, -2000, 4000),
    width: finiteNum(r.width, type === 'text' ? 260 : 200, 40, 2000),
    height: finiteNum(r.height, type === 'text' ? 92 : 200, 32, 2000),
    rotation: finiteNum(r.rotation, 0, -360, 360),
    zIndex: finiteNum(r.zIndex, idx + 1, 0, 10000),
    src,
    originalSrc,
    corners: sanitizeCorners(r.corners),
    flipX: Boolean(r.flipX),
    decoration:
      typeof r.decoration === 'string' && VALID_DECORATIONS.has(r.decoration as DecorationStyle)
        ? (r.decoration as DecorationStyle)
        : 'none',
    tapeColor:
      typeof r.tapeColor === 'string' && VALID_TAPE_COLORS.has(r.tapeColor as TapeColorId)
        ? (r.tapeColor as TapeColorId)
        : undefined,
    borderStyle:
      typeof r.borderStyle === 'string' && VALID_BORDERS.has(r.borderStyle as BorderStyle)
        ? (r.borderStyle as BorderStyle)
        : 'none',
    shadow: r.shadow !== false,
    opacity:
      r.opacity !== undefined
        ? (() => {
            const v = +finiteNum(r.opacity, 1, 0.15, 1).toFixed(2);
            return v >= 0.995 ? undefined : v;
          })()
        : undefined,
    locked: Boolean(r.locked),
    isSticker,
    stickerId,
    caption: typeof r.caption === 'string' ? r.caption.slice(0, 80) : undefined,
    text: type === 'text' && typeof r.text === 'string' ? r.text.slice(0, 500) : undefined,
    fontFamily:
      typeof r.fontFamily === 'string' && VALID_FONTS.has(r.fontFamily as TextFontFamily)
        ? (r.fontFamily as TextFontFamily)
        : undefined,
    textColor:
      typeof r.textColor === 'string' && SAFE_HEX_RE.test(r.textColor) ? r.textColor : undefined,
    textBg:
      r.textBg === 'paper' || r.textBg === 'dark' || r.textBg === 'none' ? r.textBg : undefined,
    fontSize:
      r.fontSize !== undefined ? finiteNum(r.fontSize, 26, 12, 72) : undefined,
    goalTitle: typeof r.goalTitle === 'string' ? r.goalTitle.slice(0, 140) : undefined,
    goalWhy: typeof r.goalWhy === 'string' ? r.goalWhy.slice(0, 1000) : undefined,
    goalCategory,
    targetMonth:
      r.targetMonth !== undefined ? Math.round(finiteNum(r.targetMonth, 1, 1, 12)) : undefined,
    achieved: Boolean(r.achieved),
    achievedPhotoSrc,
    achievedDate: isRealIsoCalendarDate(r.achievedDate) ? r.achievedDate : undefined,
    achievedNote: typeof r.achievedNote === 'string' ? r.achievedNote.slice(0, 200) : undefined,
    isSelfPortrait: Boolean(r.isSelfPortrait),
    warmHarmony: Boolean(r.warmHarmony),
  };
}

function sanitizeStep(raw: unknown, idx: number): MonthlyActionStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.title !== 'string' || !r.title.trim()) return null;
  const category =
    typeof r.category === 'string' && VALID_CATEGORIES.has(r.category as GoalCategory)
      ? (r.category as GoalCategory)
      : 'growth';
  const validSources = ['board-prep', 'board-target', 'board-review', 'rhythm', 'custom'] as const;
  const source =
    typeof r.source === 'string' && (validSources as readonly string[]).includes(r.source)
      ? (r.source as MonthlyActionStep['source'])
      : undefined;

  return {
    id: typeof r.id === 'string' && r.id.trim() ? r.id.slice(0, 80) : `step-${idx}`,
    month: Math.round(finiteNum(r.month, 1, 1, 12)),
    category,
    title: r.title.slice(0, 240),
    completed: Boolean(r.completed),
    linkedItemId: typeof r.linkedItemId === 'string' ? r.linkedItemId.slice(0, 80) : undefined,
    source,
  };
}

function sanitizeB64Field(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > maxLen || !SAFE_B64_RE.test(trimmed)) return undefined;
  return trimmed;
}

function sanitizeTimeCapsule(raw: unknown): TimeCapsuleLetter | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;

  const encryptedPayload = sanitizeB64Field(r.encryptedPayload, 32000);
  const payloadIv = sanitizeB64Field(r.payloadIv, 64);
  const hasV3Ciphertext = Boolean(encryptedPayload && payloadIv);

  const rawMessage = typeof r.message === 'string' ? r.message : '';
  if (!hasV3Ciphertext && !rawMessage.trim()) return undefined;

  const unlockDate = isRealIsoCalendarDate(r.unlockDate) ? r.unlockDate : '2028-01-01';
  const sealedAt =
    typeof r.sealedAt === 'string' && !Number.isNaN(Date.parse(r.sealedAt))
      ? r.sealedAt
      : new Date().toISOString();
  const openedAt =
    typeof r.openedAt === 'string' && !Number.isNaN(Date.parse(r.openedAt))
      ? r.openedAt
      : undefined;
  const promises = Array.isArray(r.promises)
    ? r.promises.filter((p): p is string => typeof p === 'string' && Boolean(p.trim())).slice(0, 5)
    : undefined;
  const lockMode =
    r.lockMode === 'strict' || r.lockMode === 'passcode' ? r.lockMode : undefined;

  const timelockRound =
    typeof r.timelockRound === 'number' && Number.isInteger(r.timelockRound) && r.timelockRound >= 1
      ? r.timelockRound
      : undefined;
  const timelockWrappedKey = sanitizeB64Field(r.timelockWrappedKey, 512);
  const passcodeWrappedKey =
    lockMode === 'passcode' ? sanitizeB64Field(r.passcodeWrappedKey, 512) : undefined;
  const passcodeWrapIv =
    lockMode === 'passcode' ? sanitizeB64Field(r.passcodeWrapIv, 64) : undefined;
  const pbkdf2Iterations =
    lockMode === 'passcode' && typeof r.pbkdf2Iterations === 'number'
      ? Math.round(finiteNum(r.pbkdf2Iterations, 210000, 50000, 1000000))
      : undefined;

  const passcodeHash =
    typeof r.passcodeHash === 'string' && /^[a-f0-9]{64}$/i.test(r.passcodeHash)
      ? r.passcodeHash.toLowerCase()
      : undefined;
  const passcodeSalt =
    typeof r.passcodeSalt === 'string' && /^[a-f0-9]{16,64}$/i.test(r.passcodeSalt)
      ? r.passcodeSalt.toLowerCase()
      : undefined;

  return {
    message: hasV3Ciphertext && !openedAt ? '' : rawMessage.slice(0, 8000),
    unlockDate,
    sealedAt,
    openedAt,
    promises:
      hasV3Ciphertext && !openedAt
        ? undefined
        : promises && promises.length > 0
        ? promises
        : undefined,
    lockMode,
    encryptedPayload: hasV3Ciphertext && !openedAt ? encryptedPayload : undefined,
    payloadIv: hasV3Ciphertext && !openedAt ? payloadIv : undefined,
    timelockRound: hasV3Ciphertext && !openedAt ? timelockRound : undefined,
    timelockWrappedKey: hasV3Ciphertext && !openedAt ? timelockWrappedKey : undefined,
    passcodeWrappedKey: hasV3Ciphertext && !openedAt ? passcodeWrappedKey : undefined,
    passcodeWrapIv: hasV3Ciphertext && !openedAt ? passcodeWrapIv : undefined,
    pbkdf2Iterations: hasV3Ciphertext && !openedAt ? pbkdf2Iterations : undefined,
    cryptoVersion: hasV3Ciphertext && !openedAt && r.cryptoVersion === 2 ? 2 : undefined,
    passcodeHash: lockMode === 'passcode' && !hasV3Ciphertext ? passcodeHash : undefined,
    passcodeSalt: lockMode === 'passcode' ? passcodeSalt : undefined,
  };
}

const VALID_RITUAL_FREQ = new Set<RitualFrequency>(['daily', 'weekly', 'lunar_monthly']);

function sanitizeRitual(raw: unknown): VisionRitualState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const frequency: RitualFrequency =
    typeof r.frequency === 'string' && VALID_RITUAL_FREQ.has(r.frequency as RitualFrequency)
      ? (r.frequency as RitualFrequency)
      : 'daily';
  const time =
    typeof r.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time.trim())
      ? r.time.trim()
      : '08:30';
  const checkedInDates = Array.isArray(r.checkedInDates)
    ? Array.from(
        new Set(
          r.checkedInDates.filter((d): d is string => typeof d === 'string' && isRealIsoCalendarDate(d))
        )
      )
        .sort()
        .slice(-365)
    : [];
  const lastActiveDate =
    typeof r.lastActiveDate === 'string' && isRealIsoCalendarDate(r.lastActiveDate)
      ? r.lastActiveDate
      : undefined;
  const calendarSyncedAt =
    typeof r.calendarSyncedAt === 'string' && !Number.isNaN(Date.parse(r.calendarSyncedAt))
      ? r.calendarSyncedAt
      : undefined;

  return {
    enabled: Boolean(r.enabled),
    frequency,
    time,
    checkedInDates,
    lastActiveDate,
    fatigueAutoStepped: Boolean(r.fatigueAutoStepped),
    calendarSyncedAt,
  };
}

function sanitizeRatioLayouts(
  raw: unknown,
  validItemIds: Set<string>
): RatioLayoutsMap | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const source = raw as Record<string, unknown>;
  const clean: RatioLayoutsMap = {};
  let hasAnyRatio = false;

  for (const ratioKey of Object.keys(source)) {
    if (!VALID_RATIOS.has(ratioKey as BoardRatioId)) continue;
    const rawMap = source[ratioKey];
    if (!rawMap || typeof rawMap !== 'object') continue;
    const entries: Record<string, RatioItemLayout> = {};
    let hasAnyEntry = false;

    for (const [itemId, val] of Object.entries(rawMap as Record<string, unknown>)) {
      if (!validItemIds.has(itemId) || !val || typeof val !== 'object') continue;
      const g = val as Record<string, unknown>;
      if (
        typeof g.x !== 'number' ||
        !Number.isFinite(g.x) ||
        typeof g.y !== 'number' ||
        !Number.isFinite(g.y) ||
        typeof g.width !== 'number' ||
        !Number.isFinite(g.width) ||
        typeof g.height !== 'number' ||
        !Number.isFinite(g.height)
      ) {
        continue;
      }
      const entry: RatioItemLayout = {
        x: Math.round(finiteNum(g.x, 40, -2500, 5000)),
        y: Math.round(finiteNum(g.y, 40, -2500, 5000)),
        width: Math.round(finiteNum(g.width, 200, 40, 2400)),
        height: Math.round(finiteNum(g.height, 200, 32, 2400)),
        rotation: finiteNum(g.rotation, 0, -360, 360),
      };
      if (typeof g.fontSize === 'number' && Number.isFinite(g.fontSize)) {
        entry.fontSize = Math.round(finiteNum(g.fontSize, 24, 12, 80));
      }
      entries[itemId] = entry;
      hasAnyEntry = true;
    }

    if (hasAnyEntry) {
      clean[ratioKey as BoardRatioId] = entries;
      hasAnyRatio = true;
    }
  }

  return hasAnyRatio ? clean : undefined;
}

function normalizeBoard(raw: Partial<BoardState> & { items?: unknown }, fallbackId: string): BoardState {
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items = rawItems
    .slice(0, 200)
    .map((it, idx) => sanitizeBoardItem(it, idx))
    .filter((it): it is BoardItem => it !== null);
  const validItemIds = new Set(items.map((it) => it.id));

  const rawSteps = Array.isArray(raw.monthlySteps) ? raw.monthlySteps : [];
  const monthlySteps = rawSteps
    .slice(0, 300)
    .map((st, idx) => sanitizeStep(st, idx))
    .filter((st): st is MonthlyActionStep => st !== null);

  const rawAstro = (raw.astro && typeof raw.astro === 'object' ? raw.astro : {}) as Record<
    string,
    unknown
  >;
  const zodiacSign =
    typeof rawAstro.zodiacSign === 'string' && VALID_ZODIAC.has(rawAstro.zodiacSign as ZodiacSignId)
      ? (rawAstro.zodiacSign as ZodiacSignId)
      : 'sagittarius';

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.slice(0, 80) : fallbackId,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.slice(0, 80) : 'MINE 2027',
    year: Math.round(finiteNum(raw.year, 2027, 2020, 2100)),
    periodLabel:
      typeof raw.periodLabel === 'string' && raw.periodLabel.trim()
        ? raw.periodLabel.trim().slice(0, 32)
        : undefined,
    updatedAt:
      typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt))
        ? raw.updatedAt
        : new Date().toISOString(),
    themeId:
      typeof raw.themeId === 'string' && VALID_THEMES.has(raw.themeId as BoardThemeId)
        ? (raw.themeId as BoardThemeId)
        : 'minimalist',
    boardFilter:
      typeof raw.boardFilter === 'string' && VALID_FILTERS.has(raw.boardFilter as BoardFilterId)
        ? (raw.boardFilter as BoardFilterId)
        : 'none',
    customBgColor:
      typeof raw.customBgColor === 'string' && SAFE_HEX_RE.test(raw.customBgColor)
        ? raw.customBgColor
        : undefined,
    customBgImage: sanitizeImageSrc(raw.customBgImage),
    showSignature: raw.showSignature ?? true,
    ratioId:
      typeof raw.ratioId === 'string' && VALID_RATIOS.has(raw.ratioId as BoardRatioId)
        ? (raw.ratioId as BoardRatioId)
        : 'desktop',
    ratioLayouts: sanitizeRatioLayouts(raw.ratioLayouts, validItemIds),
    items,
    showClockSafeZone: raw.showClockSafeZone ?? true,
    soundEnabled: raw.soundEnabled ?? true,
    sealedAt: typeof raw.sealedAt === 'string' ? raw.sealedAt : undefined,
    personalMantra:
      typeof raw.personalMantra === 'string' ? raw.personalMantra.slice(0, 200) : undefined,
    timeCapsule: sanitizeTimeCapsule(raw.timeCapsule),
    ritual: sanitizeRitual(raw.ritual),
    monthlySteps,
    astro: {
      enabled: rawAstro.enabled !== false,
      birthDate: isRealIsoCalendarDate(rawAstro.birthDate) ? rawAstro.birthDate : '',
      birthTime:
        typeof rawAstro.birthTime === 'string' && /^\d{2}:\d{2}$/.test(rawAstro.birthTime)
          ? rawAstro.birthTime
          : '',
      birthCityId:
        typeof rawAstro.birthCityId === 'string' && rawAstro.birthCityId.trim()
          ? rawAstro.birthCityId.slice(0, 40)
          : '',
      zodiacSign,
    },
  };
}

/** Singleton cached IndexedDB connection — avoids leaking connections on every auto-save */
let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

interface WorkspaceMetaV3 {
  activeBoardId: string;
  boardIds: string[];
}

export interface SaveWorkspaceResult {
  ok: boolean;
  quotaExceeded?: boolean;
}

/**
 * Strips redundant `originalSrc` duplicates before persisting and writes each board
 * under its own IDB key (`board_v3_<id>`) alongside a tiny `workspace_meta_v3` index.
 * Avoids rewriting untouched boards and surfaces QuotaExceededError cleanly.
 */
function compactBoardForStorage(board: BoardState): BoardState {
  return {
    ...board,
    items: board.items.map((it) =>
      it.originalSrc && it.originalSrc === it.src ? { ...it, originalSrc: undefined } : it
    ),
  };
}

const lastSavedStampByBoard = new Map<string, string>();
let legacyKeysPurged = false;

export async function saveWorkspaceToDB(
  workspace: WorkspaceState,
  options: { forceAll?: boolean } = {}
): Promise<SaveWorkspaceResult> {
  try {
    const db = await openDB();
    const meta: WorkspaceMetaV3 = {
      activeBoardId: workspace.activeBoardId,
      boardIds: workspace.boards.map((b) => b.id),
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(meta, WORKSPACE_META_KEY);

      for (const board of workspace.boards) {
        const prevStamp = lastSavedStampByBoard.get(board.id);
        if (options.forceAll || prevStamp !== board.updatedAt) {
          store.put(compactBoardForStorage(board), boardKey(board.id));
        }
      }

      // Remove deleted board entries (and their local voice affirmations) cleanly
      const activeSet = new Set(meta.boardIds);
      for (const cachedId of Array.from(lastSavedStampByBoard.keys())) {
        if (!activeSet.has(cachedId)) {
          store.delete(boardKey(cachedId));
          store.delete(`voice_v1_${cachedId}`);
          lastSavedStampByBoard.delete(cachedId);
        }
      }

      // Purge obsolete V1 / V2 monolithic entries once V3 boards are safely persisted
      if (!legacyKeysPurged) {
        store.delete(LEGACY_WORKSPACE_KEY);
        store.delete(LEGACY_BOARD_KEY);
      }

      tx.oncomplete = () => {
        legacyKeysPurged = true;
        for (const board of workspace.boards) {
          lastSavedStampByBoard.set(board.id, board.updatedAt);
        }
        resolve();
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new DOMException('Transaction aborted', 'AbortError'));
    });

    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return { ok: false, quotaExceeded: isQuota };
  }
}

export async function loadWorkspaceFromDB(): Promise<WorkspaceState | null> {
  try {
    const db = await openDB();
    return await new Promise<WorkspaceState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);

      const metaReq = store.get(WORKSPACE_META_KEY);
      metaReq.onsuccess = () => {
        const meta = metaReq.result as WorkspaceMetaV3 | undefined;
        if (meta && Array.isArray(meta.boardIds) && meta.boardIds.length > 0) {
          const loaded: (BoardState | null)[] = new Array(meta.boardIds.length).fill(null);
          let remaining = meta.boardIds.length;
          meta.boardIds.forEach((id, idx) => {
            const bReq = store.get(boardKey(id));
            bReq.onsuccess = () => {
              const raw = bReq.result as Partial<BoardState> | undefined;
              if (raw) {
                const norm = normalizeBoard(raw, id);
                loaded[idx] = norm;
                lastSavedStampByBoard.set(norm.id, norm.updatedAt);
              }
              remaining -= 1;
              if (remaining === 0) {
                const boards = loaded.filter((b): b is BoardState => b !== null);
                if (boards.length > 0) {
                  const activeExists = boards.some((b) => b.id === meta.activeBoardId);
                  resolve({
                    activeBoardId: activeExists ? meta.activeBoardId : boards[0].id,
                    boards,
                  });
                } else {
                  resolve(null);
                }
              }
            };
            bReq.onerror = () => {
              remaining -= 1;
              if (remaining === 0) {
                const boards = loaded.filter((b): b is BoardState => b !== null);
                resolve(boards.length > 0 ? { activeBoardId: boards[0].id, boards } : null);
              }
            };
          });
          return;
        }

        // Seamless migration from V2 monolithic workspace_v2 key
        const v2Req = store.get(LEGACY_WORKSPACE_KEY);
        v2Req.onsuccess = () => {
          const ws = v2Req.result as WorkspaceState | undefined;
          if (ws && Array.isArray(ws.boards) && ws.boards.length > 0) {
            const normalizedBoards = ws.boards.map((b, i) => normalizeBoard(b, `board-${i + 1}`));
            const activeExists = normalizedBoards.some((b) => b.id === ws.activeBoardId);
            resolve({
              activeBoardId: activeExists ? ws.activeBoardId : normalizedBoards[0].id,
              boards: normalizedBoards,
            });
            return;
          }

          // Seamless migration from V1 single-board persistence
          const legacyReq = store.get(LEGACY_BOARD_KEY);
          legacyReq.onsuccess = () => {
            const legacy = legacyReq.result as BoardState | undefined;
            if (legacy && Array.isArray(legacy.items)) {
              const migrated = normalizeBoard(legacy, 'board-main-2027');
              resolve({
                activeBoardId: migrated.id,
                boards: [migrated],
              });
            } else {
              resolve(null);
            }
          };
          legacyReq.onerror = () => resolve(null);
        };
        v2Req.onerror = () => resolve(null);
      };
      metaReq.onerror = () => reject(metaReq.error);
    });
  } catch {
    return null;
  }
}

/**
 * Triggers a Safari-safe Blob file download with delayed ObjectURL revocation (4s)
 * so iOS Safari never aborts the download stream before reading.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Checks whether the current browser supports native Web Share API for files (iOS Safari / Android Chrome).
 */
export function canNativeShareFile(mimeType: string, filename = 'mine.png'): boolean {
  try {
    if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) return false;
    const probe = new File([new Uint8Array([0])], filename, { type: mimeType });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/**
 * Shares a Blob via native OS share sheet (Instagram Story / WhatsApp / Save to Photos)
 * or falls back cleanly to a Blob download on desktop/unsupported browsers.
 */
export async function shareOrDownloadBlob(
  blob: Blob,
  filename: string,
  title: string
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  try {
    const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
  }
  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

export function exportBoardToJsonFile(board: BoardState): void {
  const payload = {
    app: 'MINE — Dream to Vision',
    schemaVersion: 3,
    exportedAt: new Date().toISOString(),
    board: compactBoardForStorage(board),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const safeName = (board.title || 'mine-2027')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/gi, '-')
    .replace(/^-+|-+$/g, '');
  triggerBlobDownload(blob, `${safeName || 'mine-2027'}.mine.json`);
}

export function parseImportedBoardJson(text: string): BoardState | null {
  try {
    if (!text || text.length > 50_000_000) return null;
    const parsed = JSON.parse(text);
    const candidate = parsed?.board && Array.isArray(parsed.board.items) ? parsed.board : parsed;
    if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.items)) return null;
    return normalizeBoard(
      {
        ...candidate,
        id: `board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        updatedAt: new Date().toISOString(),
      },
      `board-${Date.now()}`
    );
  } catch {
    return null;
  }
}

/** Fast sampled scan to check whether a drawn image canvas actually contains transparent pixels */
function canvasHasTransparency(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  try {
    const data = ctx.getImageData(0, 0, w, h).data;
    const stride = Math.max(4, Math.floor((w * h) / 2500)) * 4;
    for (let i = 3; i < data.length; i += stride) {
      if (data[i] < 248) return true;
    }
    // Also check the 4 corners explicitly
    const cornerOffsets = [3, (w - 1) * 4 + 3, (h - 1) * w * 4 + 3, (h * w - 1) * 4 + 3];
    for (const off of cornerOffsets) {
      if (off >= 0 && off < data.length && data[off] < 248) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Converts an already-loaded CORS-clean `HTMLImageElement` (e.g. from Pinterest / custom URL)
 * into a compact on-device DataURL (JPEG 0.88 for opaque photos, WebP/PNG for transparent cutouts)
 * so board items work 100% offline forever without hotlink rot or proxy outages.
 */
export function imageElementToOptimizedDataUrl(
  img: HTMLImageElement,
  maxDimension = 1280,
  checkAlpha = true
): { dataUrl: string; width: number; height: number; aspect: number } {
  let width = img.naturalWidth || img.width || 600;
  let height = img.naturalHeight || img.height || 600;
  const aspect = Math.max(0.2, Math.min(5, width / Math.max(1, height)));
  if (width > maxDimension || height > maxDimension) {
    const ratio = Math.min(maxDimension / width, maxDimension / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: checkAlpha });
    if (!ctx) {
      throw new Error('Canvas context unavailable');
    }
    ctx.drawImage(img, 0, 0, width, height);
    const hasAlpha = checkAlpha && canvasHasTransparency(ctx, width, height);

    let dataUrl: string;
    if (!hasAlpha) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    } else {
      const webpAttempt = canvas.toDataURL('image/webp', 0.9);
      dataUrl = webpAttempt.startsWith('data:image/webp')
        ? webpAttempt
        : canvas.toDataURL('image/png');
    }
    return { dataUrl, width, height, aspect };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Decodes an uploaded image via ObjectURL (avoiding 2x FileReader base64 RAM bloat),
 * resizes to `maxDimension`, and encodes intelligently:
 * - Opaque photos (including opaque PNG/WebP) -> crisp JPEG 0.88 (10-25x smaller & 100% iOS Safari native)
 * - Transparent images -> WebP if browser encodes WebP, otherwise PNG (iOS Safari fallback)
 */
export function fileToOptimizedDataUrl(
  file: File,
  maxDimension = 1400
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const mayHaveAlpha =
          file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/gif';
        const res = imageElementToOptimizedDataUrl(img, maxDimension, mayHaveAlpha);
        URL.revokeObjectURL(objUrl);
        resolve({ dataUrl: res.dataUrl, width: res.width, height: res.height });
      } catch (e) {
        URL.revokeObjectURL(objUrl);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('Invalid image'));
    };
    img.src = objUrl;
  });
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

export interface StoredVoiceMantra {
  blob: Blob;
  mimeType: string;
  durationSec: number;
  updatedAt: string;
}

export async function saveVoiceMantraToDB(
  boardId: string,
  record: StoredVoiceMantra
): Promise<boolean> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record, `voice_v1_${boardId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new DOMException('Transaction aborted', 'AbortError'));
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadVoiceMantraFromDB(boardId: string): Promise<StoredVoiceMantra | null> {
  try {
    const db = await openDB();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(`voice_v1_${boardId}`);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (
      raw &&
      typeof raw === 'object' &&
      'blob' in raw &&
      (raw as StoredVoiceMantra).blob instanceof Blob
    ) {
      return raw as StoredVoiceMantra;
    }
    return null;
  } catch {
    return null;
  }
}

export async function deleteVoiceMantraFromDB(boardId: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(`voice_v1_${boardId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage cleanup error
  }
}

