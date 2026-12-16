import {
  BOARD_RATIOS,
  DEFAULT_CORNERS,
  type AppliedCutoutShape,
  type BoardClipShape,
  type BoardFilterId,
  type BoardItem,
  type BoardRatioId,
  type BoardState,
  type BoardThemeId,
  type BorderStyle,
  type DecorationStyle,
  type GoalCategory,
  type GoalState,
  type MetaSource,
  type MonthlyActionStep,
  type PlanKind,
  type QuadCorners,
  type RatioItemLayout,
  type RatioLayoutsMap,
  type RitualFrequency,
  type StepEditedField,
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
const legacyPlanBackupKey = (id: string) => `mine_legacy_plan_backup_v2_${id}`;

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

const VALID_GOAL_STATES = new Set<GoalState>(['inspiration', 'dream', 'active']);

const VALID_PLAN_KINDS = new Set<PlanKind>([
  'purchase',
  'trip',
  'habit',
  'performance',
  'savings',
  'project',
  'skill',
  'relationship',
  'home',
  'pet',
  'general',
]);

const VALID_META_SOURCES = new Set<MetaSource>(['suggested', 'manual']);

const VALID_STEP_EDITED_FIELDS = new Set<StepEditedField>(['title', 'month', 'category', 'order']);

const VALID_DECORATIONS = new Set<DecorationStyle>(['none', 'tape-top', 'tape-corners', 'pin']);
const VALID_TAPE_COLORS = new Set<TapeColorId>(['cream', 'kraft', 'sage', 'rose', 'gold', 'ink']);
const VALID_BORDERS = new Set<BorderStyle>(['none', 'minimal', 'polaroid', 'sticker']);
const VALID_CLIP_SHAPES = new Set<BoardClipShape>([
  'none',
  'arch',
  'circle',
  'rounded',
  'organic',
  'torn',
]);
const VALID_APPLIED_SHAPES = new Set<AppliedCutoutShape>([
  'arch',
  'polaroid',
  'circle',
  'rounded',
  'organic',
  'heart',
  'torn',
]);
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
    clipShape:
      typeof r.clipShape === 'string' &&
      r.clipShape !== 'none' &&
      VALID_CLIP_SHAPES.has(r.clipShape as BoardClipShape)
        ? (r.clipShape as BoardClipShape)
        : undefined,
    appliedShape:
      typeof r.appliedShape === 'string' &&
      VALID_APPLIED_SHAPES.has(r.appliedShape as AppliedCutoutShape)
        ? (r.appliedShape as AppliedCutoutShape)
        : undefined,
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
    goalState:
      typeof r.goalState === 'string' && VALID_GOAL_STATES.has(r.goalState as GoalState)
        ? (r.goalState as GoalState)
        : undefined,
    planKind:
      typeof r.planKind === 'string' && VALID_PLAN_KINDS.has(r.planKind as PlanKind)
        ? (r.planKind as PlanKind)
        : undefined,
    kindSource:
      typeof r.kindSource === 'string' && VALID_META_SOURCES.has(r.kindSource as MetaSource)
        ? (r.kindSource as MetaSource)
        : undefined,
    categorySource:
      typeof r.categorySource === 'string' &&
      VALID_META_SOURCES.has(r.categorySource as MetaSource)
        ? (r.categorySource as MetaSource)
        : undefined,
    monthSource:
      typeof r.monthSource === 'string' && VALID_META_SOURCES.has(r.monthSource as MetaSource)
        ? (r.monthSource as MetaSource)
        : undefined,
    planStartMonth:
      r.planStartMonth !== undefined
        ? Math.round(finiteNum(r.planStartMonth, 1, 1, 12))
        : undefined,
    planTone: r.planTone === 'plural' || r.planTone === 'singular' ? r.planTone : undefined,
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
  const validSources = [
    'board-prep',
    'board-target',
    'board-review',
    'board-stage',
    'rhythm',
    'custom',
  ] as const;
  const source =
    typeof r.source === 'string' && (validSources as readonly string[]).includes(r.source)
      ? (r.source as MonthlyActionStep['source'])
      : undefined;
  const editedFields = Array.isArray(r.editedFields)
    ? Array.from(
        new Set(
          r.editedFields.filter(
            (f): f is StepEditedField =>
              typeof f === 'string' && VALID_STEP_EDITED_FIELDS.has(f as StepEditedField)
          )
        )
      )
    : undefined;

  return {
    id: typeof r.id === 'string' && r.id.trim() ? r.id.slice(0, 80) : `step-${idx}`,
    month: Math.round(finiteNum(r.month, 1, 1, 12)),
    category,
    title: r.title.slice(0, 240),
    completed: Boolean(r.completed),
    linkedItemId: typeof r.linkedItemId === 'string' ? r.linkedItemId.slice(0, 80) : undefined,
    source,
    stageKey:
      typeof r.stageKey === 'string' && r.stageKey.trim()
        ? r.stageKey.trim().slice(0, 120)
        : undefined,
    templateKey:
      typeof r.templateKey === 'string' && r.templateKey.trim()
        ? r.templateKey.trim().slice(0, 80)
        : undefined,
    editedFields: editedFields && editedFields.length > 0 ? editedFields : undefined,
    order:
      typeof r.order === 'number' && Number.isFinite(r.order)
        ? Math.round(finiteNum(r.order, 0, -1000, 10000))
        : undefined,
    autoCompletedBySeal: r.autoCompletedBySeal === true ? true : undefined,
    detachedGoalTitle:
      typeof r.detachedGoalTitle === 'string' && r.detachedGoalTitle.trim()
        ? r.detachedGoalTitle.trim().slice(0, 140)
        : undefined,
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

  const encryptedPayload = sanitizeB64Field(r.encryptedPayload, 64000);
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
    plannerVersion: raw.plannerVersion === 2 ? 2 : raw.plannerVersion === 1 ? 1 : undefined,
    dismissedStageKeys: Array.isArray(raw.dismissedStageKeys)
      ? Array.from(
          new Set(
            raw.dismissedStageKeys
              .filter((k): k is string => typeof k === 'string' && Boolean(k.trim()))
              .map((k) => k.trim().slice(0, 120))
          )
        ).slice(0, 500)
      : undefined,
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
  errorName?: string;
}

export interface SaveWorkspaceOptions {
  forceAll?: boolean;
  /** Board IDs that failed to read during a partial hydration and must NEVER be dropped from metadata. */
  preserveBoardIds?: string[];
  /** Board IDs explicitly deleted by the user in this tab. */
  deletedBoardIds?: string[];
}

export type WorkspaceLoadResult =
  | { status: 'ok'; workspace: WorkspaceState }
  | { status: 'empty' }
  | { status: 'partial'; workspace: WorkspaceState; unreadableBoardIds: string[] }
  | { status: 'error'; error: string };

/**
 * Strips redundant `originalSrc` duplicates before persisting and writes each board
 * under its own IDB key (`board_v3_<id>`) alongside a tiny `workspace_meta_v3` index.
 * Avoids rewriting untouched boards and surfaces QuotaExceededError cleanly.
 */
function compactBoardForStorage(board: BoardState, stripAllOriginals = false): BoardState {
  return {
    ...board,
    items: board.items.map((it) =>
      it.originalSrc && (stripAllOriginals || it.originalSrc === it.src)
        ? { ...it, originalSrc: undefined }
        : it
    ),
  };
}

/**
 * Merges workspace metadata board IDs safely across concurrent tabs and partial reads:
 * - Keeps all IDs in the current tab's workspace.
 * - Preserves unreadable partial-load board IDs (`preserveBoardIds`).
 * - Preserves board IDs created by peer tabs (present in `existingMetaIds`, unknown to this tab,
 *   and NOT explicitly deleted by this tab).
 */
export function mergeWorkspaceMetaBoardIds(
  currentBoardIds: string[],
  existingMetaIds: string[],
  knownInTabIds: ReadonlySet<string>,
  preserveBoardIds: readonly string[] = [],
  deletedBoardIds: readonly string[] = []
): string[] {
  const deletedSet = new Set(deletedBoardIds);
  const preserveSet = new Set(preserveBoardIds);
  const merged: string[] = [];
  const seen = new Set<string>();

  for (const id of currentBoardIds) {
    if (!deletedSet.has(id) && !seen.has(id)) {
      seen.add(id);
      merged.push(id);
    }
  }

  for (const id of preserveSet) {
    if (!deletedSet.has(id) && !seen.has(id)) {
      seen.add(id);
      merged.push(id);
    }
  }

  for (const id of existingMetaIds) {
    if (deletedSet.has(id) || seen.has(id)) continue;
    // If this tab never owned/loaded `id`, another tab created it — preserve its reference!
    if (!knownInTabIds.has(id)) {
      seen.add(id);
      merged.push(id);
    }
  }

  return merged;
}

const lastSavedStampByBoard = new Map<string, string>();
let legacyKeysPurged = false;

export async function saveWorkspaceToDB(
  workspace: WorkspaceState,
  options: SaveWorkspaceOptions = {}
): Promise<SaveWorkspaceResult> {
  try {
    const db = await openDB();
    const currentIds = workspace.boards.map((b) => b.id);
    const deletedIds = options.deletedBoardIds ?? [];
    const preserveIds = options.preserveBoardIds ?? [];

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const existingMetaReq = store.get(WORKSPACE_META_KEY);

      existingMetaReq.onsuccess = () => {
        const existingMeta = existingMetaReq.result as WorkspaceMetaV3 | undefined;
        const existingIds = Array.isArray(existingMeta?.boardIds) ? existingMeta.boardIds : [];
        const knownInTab = new Set<string>(lastSavedStampByBoard.keys());
        const mergedBoardIds = mergeWorkspaceMetaBoardIds(
          currentIds,
          existingIds,
          knownInTab,
          preserveIds,
          deletedIds
        );

        const meta: WorkspaceMetaV3 = {
          activeBoardId: workspace.activeBoardId,
          boardIds: mergedBoardIds,
        };
        store.put(meta, WORKSPACE_META_KEY);

        for (const board of workspace.boards) {
          const prevStamp = lastSavedStampByBoard.get(board.id);
          if (options.forceAll || prevStamp !== board.updatedAt) {
            store.put(compactBoardForStorage(board), boardKey(board.id));
          }
        }

        // Remove ONLY explicitly deleted boards (or boards owned by this tab that are no longer in mergedBoardIds)
        const mergedSet = new Set(mergedBoardIds);
        const toDelete = new Set<string>(deletedIds);
        for (const cachedId of Array.from(lastSavedStampByBoard.keys())) {
          if (!mergedSet.has(cachedId)) {
            toDelete.add(cachedId);
          }
        }
        for (const delId of toDelete) {
          if (!mergedSet.has(delId)) {
            store.delete(boardKey(delId));
            store.delete(`voice_v1_${delId}`);
            lastSavedStampByBoard.delete(delId);
          }
        }

        // Purge obsolete V1 / V2 monolithic entries once V3 boards are safely persisted
        if (!legacyKeysPurged) {
          store.delete(LEGACY_WORKSPACE_KEY);
          store.delete(LEGACY_BOARD_KEY);
        }
      };

      existingMetaReq.onerror = () => reject(existingMetaReq.error);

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
    const errName = err instanceof DOMException || err instanceof Error ? err.name : 'UnknownError';
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return { ok: false, quotaExceeded: isQuota, errorName: errName };
  }
}

/**
 * 4-state IndexedDB workspace loader that cleanly distinguishes:
 * - `ok`: all stored boards loaded cleanly (safe to enable auto-save)
 * - `empty`: verified fresh/empty database (safe to initialize default workspace)
 * - `partial`: some boards loaded while others failed (preserve unreadable IDs in metadata!)
 * - `error`: IndexedDB read/open error or all listed boards unreadable (MUST lock auto-save!)
 */
export async function loadWorkspaceWithStatus(): Promise<WorkspaceLoadResult> {
  try {
    const db = await openDB();
    return await new Promise<WorkspaceLoadResult>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);

      const metaReq = store.get(WORKSPACE_META_KEY);
      metaReq.onsuccess = () => {
        const meta = metaReq.result as WorkspaceMetaV3 | undefined;
        if (meta && Array.isArray(meta.boardIds) && meta.boardIds.length > 0) {
          const loaded: (BoardState | null)[] = new Array(meta.boardIds.length).fill(null);
          const unreadableIds: string[] = [];
          let remaining = meta.boardIds.length;

          const finishMetaRead = () => {
            const boards = loaded.filter((b): b is BoardState => b !== null);
            if (boards.length === 0) {
              resolve({ status: 'error', error: 'ALL_BOARDS_UNREADABLE' });
              return;
            }
            const activeExists = boards.some((b) => b.id === meta.activeBoardId);
            const ws: WorkspaceState = {
              activeBoardId: activeExists ? meta.activeBoardId : boards[0].id,
              boards,
            };
            if (unreadableIds.length > 0) {
              resolve({ status: 'partial', workspace: ws, unreadableBoardIds: unreadableIds });
            } else {
              resolve({ status: 'ok', workspace: ws });
            }
          };

          meta.boardIds.forEach((id, idx) => {
            const bReq = store.get(boardKey(id));
            bReq.onsuccess = () => {
              const raw = bReq.result as Partial<BoardState> | undefined;
              if (raw && typeof raw === 'object') {
                const norm = normalizeBoard(raw, id);
                loaded[idx] = norm;
                lastSavedStampByBoard.set(norm.id, norm.updatedAt);
              } else {
                unreadableIds.push(id);
              }
              remaining -= 1;
              if (remaining === 0) finishMetaRead();
            };
            bReq.onerror = () => {
              unreadableIds.push(id);
              remaining -= 1;
              if (remaining === 0) finishMetaRead();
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
              status: 'ok',
              workspace: {
                activeBoardId: activeExists ? ws.activeBoardId : normalizedBoards[0].id,
                boards: normalizedBoards,
              },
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
                status: 'ok',
                workspace: {
                  activeBoardId: migrated.id,
                  boards: [migrated],
                },
              });
            } else {
              resolve({ status: 'empty' });
            }
          };
          legacyReq.onerror = () =>
            resolve({ status: 'error', error: legacyReq.error?.message || 'LEGACY_READ_ERROR' });
        };
        v2Req.onerror = () =>
          resolve({ status: 'error', error: v2Req.error?.message || 'V2_READ_ERROR' });
      };
      metaReq.onerror = () =>
        resolve({ status: 'error', error: metaReq.error?.message || 'META_READ_ERROR' });
      tx.onerror = () =>
        resolve({ status: 'error', error: tx.error?.message || 'TX_READ_ERROR' });
      tx.onabort = () =>
        resolve({ status: 'error', error: tx.error?.message || 'TX_ABORTED' });
    });
  } catch (err) {
    return {
      status: 'error',
      error: err instanceof Error ? err.message : 'IDB_OPEN_FAILED',
    };
  }
}

export async function loadWorkspaceFromDB(): Promise<WorkspaceState | null> {
  const res = await loadWorkspaceWithStatus();
  if (res.status === 'ok' || res.status === 'partial') {
    return res.workspace;
  }
  return null;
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

export const MAX_BACKUP_JSON_BYTES = 48_000_000; // Strictly below the 50 MB import cap so every exported backup is guaranteed re-importable
const MAX_BACKUP_VOICE_BYTES = 4 * 1024 * 1024;
const SAFE_AUDIO_DATA_URL_RE = /^data:audio\/(?:webm|mp4|mpeg|ogg|wav|aac|x-m4a)(?:;[^,]{0,60})?;base64,[A-Za-z0-9+/=\s]+$/i;

export interface SerializedVoiceBackup {
  dataUrl: string;
  mimeType: string;
  durationSec: number;
  updatedAt: string;
}

export interface ExportBackupResult {
  ok: boolean;
  reason?: 'TOO_LARGE';
  includesVoiceMantra: boolean;
  byteLength: number;
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    } catch {
      resolve(null);
    }
  });
}

export function dataUrlToAudioBlob(dataUrl: string, fallbackMime = 'audio/webm'): Blob | null {
  try {
    if (!SAFE_AUDIO_DATA_URL_RE.test(dataUrl)) return null;
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const header = dataUrl.slice(5, commaIdx);
    const mime = header.split(';')[0]?.trim() || fallbackMime;
    const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
    const bin = atob(b64);
    if (bin.length === 0 || bin.length > MAX_BACKUP_VOICE_BYTES) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export function serializeBoardBackupJson(
  board: BoardState,
  voiceMantra?: SerializedVoiceBackup | null
): { json: string; byteLength: number; fitsImportLimit: boolean } {
  const build = (stripAllOriginals: boolean, includeVoice: boolean) =>
    JSON.stringify({
      app: 'MINE — Dream to Vision',
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      board: compactBoardForStorage(board, stripAllOriginals),
      ...(includeVoice && voiceMantra ? { voiceMantra } : {}),
    });

  let json = build(false, Boolean(voiceMantra));
  let byteLength = new TextEncoder().encode(json).byteLength;
  if (byteLength > MAX_BACKUP_JSON_BYTES) {
    // Strip non-essential originalSrc duplicates so large cutout boards still stay re-importable
    json = build(true, Boolean(voiceMantra));
    byteLength = new TextEncoder().encode(json).byteLength;
  }
  if (byteLength > MAX_BACKUP_JSON_BYTES && voiceMantra) {
    json = build(true, false);
    byteLength = new TextEncoder().encode(json).byteLength;
  }
  return { json, byteLength, fitsImportLimit: byteLength <= MAX_BACKUP_JSON_BYTES };
}

export async function exportBoardToJsonFile(board: BoardState): Promise<ExportBackupResult> {
  let voiceBackup: SerializedVoiceBackup | null = null;
  try {
    const storedVoice = await loadVoiceMantraFromDB(board.id);
    if (storedVoice && storedVoice.blob.size > 0 && storedVoice.blob.size <= MAX_BACKUP_VOICE_BYTES) {
      const dataUrl = await blobToDataUrl(storedVoice.blob);
      if (dataUrl && SAFE_AUDIO_DATA_URL_RE.test(dataUrl)) {
        voiceBackup = {
          dataUrl,
          mimeType: storedVoice.mimeType || storedVoice.blob.type || 'audio/webm',
          durationSec: storedVoice.durationSec,
          updatedAt: storedVoice.updatedAt,
        };
      }
    }
  } catch {
    // Voice mantra is optional; continue exporting board safely
  }

  const serialized = serializeBoardBackupJson(board, voiceBackup);
  if (!serialized.fitsImportLimit) {
    return {
      ok: false,
      reason: 'TOO_LARGE',
      includesVoiceMantra: false,
      byteLength: serialized.byteLength,
    };
  }

  const blob = new Blob([serialized.json], { type: 'application/json' });
  const safeName = (board.title || 'mine-2027')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/gi, '-')
    .replace(/^-+|-+$/g, '');
  triggerBlobDownload(blob, `${safeName || 'mine-2027'}.mine.json`);
  return {
    ok: true,
    includesVoiceMantra: Boolean(voiceBackup && serialized.json.includes('"voiceMantra"')),
    byteLength: serialized.byteLength,
  };
}

export interface ImportedBoardBackup {
  board: BoardState;
  voiceMantra?: StoredVoiceMantra;
}

export function parseImportedBoardBackup(text: string): ImportedBoardBackup | null {
  try {
    if (!text || text.length > 50_000_000) return null;
    const parsed = JSON.parse(text);
    const candidate = parsed?.board && Array.isArray(parsed.board.items) ? parsed.board : parsed;
    if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.items)) return null;
    const board = normalizeBoard(
      {
        ...candidate,
        id: `board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        updatedAt: new Date().toISOString(),
      },
      `board-${Date.now()}`
    );

    let voiceMantra: StoredVoiceMantra | undefined;
    const rawVoice = parsed?.voiceMantra as Partial<SerializedVoiceBackup> | undefined;
    if (rawVoice && typeof rawVoice.dataUrl === 'string' && SAFE_AUDIO_DATA_URL_RE.test(rawVoice.dataUrl)) {
      const audioBlob = dataUrlToAudioBlob(rawVoice.dataUrl, rawVoice.mimeType);
      if (audioBlob) {
        voiceMantra = {
          blob: audioBlob,
          mimeType: typeof rawVoice.mimeType === 'string' ? rawVoice.mimeType.slice(0, 48) : audioBlob.type,
          durationSec:
            typeof rawVoice.durationSec === 'number' && Number.isFinite(rawVoice.durationSec)
              ? Math.max(1, Math.min(60, Math.round(rawVoice.durationSec)))
              : 10,
          updatedAt:
            typeof rawVoice.updatedAt === 'string' ? rawVoice.updatedAt.slice(0, 40) : new Date().toISOString(),
        };
      }
    }

    return { board, ...(voiceMantra ? { voiceMantra } : {}) };
  } catch {
    return null;
  }
}

export function parseImportedBoardJson(text: string): BoardState | null {
  return parseImportedBoardBackup(text)?.board ?? null;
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

/**
 * Permanently wipes all locally stored boards, photos, monthly plans, astrology charts,
 * Time Capsule letters, and voice mantras from IndexedDB on this device.
 */
export async function clearAllLocalDataFromDB(): Promise<void> {
  lastSavedStampByBoard.clear();
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage cleanup error
  }
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('mine_has_saved_board_v1');
      window.localStorage.removeItem('mine_has_saved_items_v1');
      window.localStorage.removeItem('mine_interactive_tour_v2_done');
      window.localStorage.removeItem('mine_onboarding_strip_dismissed_v1');
      window.sessionStorage.removeItem('mine_last_nav_tab_v1');
    }
  } catch {
    // Ignore storage restrictions
  }
}

export interface LegacyPlanBackupRecord {
  boardId: string;
  createdAt: string;
  plannerVersion?: 1 | 2;
  items: BoardItem[];
  monthlySteps: MonthlyActionStep[];
  dismissedStageKeys?: string[];
}

export interface LegacyBackupAdapter {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

function resolveBackupStorage(adapter?: LegacyBackupAdapter): LegacyBackupAdapter | null {
  if (adapter) return adapter;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

/**
 * Writes a lossless local backup of a legacy board's pre-migration plan state BEFORE applying V2.
 * - Idempotent: if a backup already exists for this boardId, returns `{ ok: true, existed: true }`
 *   without creating a duplicate copy.
 * - Strict write verification: if storage throws or read-back fails, returns `{ ok: false }`
 *   so the caller NEVER mutates the legacy board without a verified restore point.
 */
export function saveLegacyPlanBackup(
  board: BoardState,
  adapter?: LegacyBackupAdapter
): { ok: boolean; existed: boolean; record?: LegacyPlanBackupRecord } {
  const store = resolveBackupStorage(adapter);
  if (!store) return { ok: false, existed: false };
  const key = legacyPlanBackupKey(board.id);
  try {
    const existingRaw = store.getItem(key);
    if (existingRaw) {
      const parsed = JSON.parse(existingRaw) as LegacyPlanBackupRecord;
      if (parsed && parsed.boardId === board.id && Array.isArray(parsed.monthlySteps)) {
        return { ok: true, existed: true, record: parsed };
      }
    }
    const record: LegacyPlanBackupRecord = {
      boardId: board.id,
      createdAt: new Date().toISOString(),
      plannerVersion: board.plannerVersion,
      items: board.items.map((it) => ({
        ...it,
        corners: it.corners.map((c) => ({ ...c })) as BoardItem['corners'],
      })),
      monthlySteps: board.monthlySteps.map((s) => ({
        ...s,
        editedFields: s.editedFields ? [...s.editedFields] : undefined,
      })),
      dismissedStageKeys: board.dismissedStageKeys ? [...board.dismissedStageKeys] : undefined,
    };
    const serialized = JSON.stringify(record);
    store.setItem(key, serialized);
    // Verify write actually persisted before declaring success
    const verified = store.getItem(key);
    if (!verified || verified.length !== serialized.length) {
      return { ok: false, existed: false };
    }
    return { ok: true, existed: false, record };
  } catch {
    return { ok: false, existed: false };
  }
}

export function loadLegacyPlanBackup(
  boardId: string,
  adapter?: LegacyBackupAdapter
): LegacyPlanBackupRecord | null {
  const store = resolveBackupStorage(adapter);
  if (!store) return null;
  try {
    const raw = store.getItem(legacyPlanBackupKey(boardId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LegacyPlanBackupRecord;
    if (!parsed || parsed.boardId !== boardId || !Array.isArray(parsed.monthlySteps)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function hasLegacyPlanBackup(boardId: string, adapter?: LegacyBackupAdapter): boolean {
  return loadLegacyPlanBackup(boardId, adapter) !== null;
}

export function deleteLegacyPlanBackup(boardId: string, adapter?: LegacyBackupAdapter): void {
  const store = resolveBackupStorage(adapter);
  if (!store) return;
  try {
    store.removeItem(legacyPlanBackupKey(boardId));
  } catch {
    // Ignore storage cleanup error
  }
}



