import { clearLocalTelemetry } from './telemetry.ts';
import {clearDaily} from './dailyActions/history.ts';
import {clearFocusPrefs} from './focusPrefs.ts';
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
import { isIsolatedPreviewMode } from '../config/launch.ts';
import { rescopeBoardV2Keys } from './planner.ts';
import { sanitizeJourneys } from './journey/engine.ts';

export const CURRENT_SCHEMA_VERSION = 2;
export const MAX_LOCAL_STEPS = 5000;
export const MAX_LOCAL_DISMISSED_KEYS = 5000;
export const MAX_IMPORT_STEPS = 5000;
export const MAX_IMPORT_DISMISSED_KEYS = 5000;

// Keep production DB_NAME unchanged; isolate preview mode into a dedicated IndexedDB database
const DB_NAME = isIsolatedPreviewMode() ? 'myvision_studio_preview_v2_db' : 'myvision_studio_db';
const STORE_NAME = 'boards';
const LEGACY_BOARD_KEY = 'active_board_v1';
const LEGACY_WORKSPACE_KEY = 'workspace_v2';
const WORKSPACE_META_KEY = 'workspace_meta_v3';
const boardKey = (id: string) => `board_v3_${id}`;
const boardV2MetaKey = (id: string) => `board_v2_meta_${id}`;
const LEGACY_PLAN_BACKUP_IDB_PREFIX = 'legacy_plan_backup_v2_';
const LEGACY_PLAN_BACKUP_LS_PREFIX = 'mine_legacy_plan_backup_v2_';
const legacyPlanBackupIdbKey = (id: string) => `${LEGACY_PLAN_BACKUP_IDB_PREFIX}${id}`;
const legacyPlanBackupLsKey = (id: string) => `${LEGACY_PLAN_BACKUP_LS_PREFIX}${id}`;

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
      r.textBg === 'custom' && typeof r.textBgColor === 'string' && /^#[0-9a-f]{6}$/i.test(r.textBgColor)
        ? 'custom' : r.textBg === 'paper' || r.textBg === 'dark' || r.textBg === 'none' ? r.textBg : undefined,
    textBgColor: r.textBg === 'custom' && typeof r.textBgColor === 'string' && /^#[0-9a-f]{6}$/i.test(r.textBgColor)
      ? r.textBgColor : undefined,
    textBgOpacity: typeof r.textBgOpacity === 'number' ? finiteNum(r.textBgOpacity, 1, 0, 1) : undefined,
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

export function normalizeBoard(
  raw: Partial<BoardState> & { items?: unknown },
  fallbackId: string,
  limits: { maxSteps?: number; maxDismissed?: number } = {}
): BoardState {
  const maxSteps = limits.maxSteps ?? MAX_LOCAL_STEPS;
  const maxDismissed = limits.maxDismissed ?? MAX_LOCAL_DISMISSED_KEYS;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items = rawItems
    .slice(0, 200)
    .map((it, idx) => sanitizeBoardItem(it, idx))
    .filter((it): it is BoardItem => it !== null);
  const validItemIds = new Set(items.map((it) => it.id));

  const rawSteps = Array.isArray(raw.monthlySteps) ? raw.monthlySteps : [];
  const monthlySteps = rawSteps
    .slice(0, maxSteps)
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

  const plannerVersion = raw.plannerVersion === 2 ? 2 : raw.plannerVersion === 1 ? 1 : undefined;
  const schemaVersion =
    typeof raw.schemaVersion === 'number' && Number.isFinite(raw.schemaVersion)
      ? Math.max(1, Math.round(raw.schemaVersion))
      : plannerVersion === 2
      ? CURRENT_SCHEMA_VERSION
      : undefined;

  const journeys = sanitizeJourneys((raw as { journeys?: unknown }).journeys);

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
    plannerVersion,
    ...(schemaVersion ? { schemaVersion } : {}),
    dismissedStageKeys: Array.isArray(raw.dismissedStageKeys)
      ? Array.from(
          new Set(
            raw.dismissedStageKeys
              .filter((k): k is string => typeof k === 'string' && Boolean(k.trim()))
              .map((k) => k.trim().slice(0, 120))
          )
        ).slice(0, maxDismissed)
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
    ...(journeys ? { journeys } : {}),
  };
}

/**
 * Lightweight V2 metadata sidecar stored separately under `board_v2_meta_<id>`.
 * Older PWA/clients (`4cd2067` or rollback builds) do not know about this key, so even if an old tab
 * reads & re-saves `board_v3_<id>` (stripping V2 fields), a V2 client automatically heals V2 metadata
 * without losing any user edits or completions written by the old tab!
 */
export interface BoardV2MetaSidecar {
  schemaVersion: number;
  boardId: string;
  updatedAt: string;
  plannerVersion: 1 | 2;
  dismissedStageKeys?: string[];
  itemMetaById: Record<
    string,
    {
      goalState?: GoalState;
      planKind?: PlanKind;
      kindSource?: MetaSource;
      categorySource?: MetaSource;
      monthSource?: MetaSource;
      planStartMonth?: number;
      planTone?: 'singular' | 'plural';
    }
  >;
  stepMetaById: Record<
    string,
    {
      stageKey?: string;
      templateKey?: string;
      editedFields?: StepEditedField[];
      order?: number;
      autoCompletedBySeal?: boolean;
      detachedGoalTitle?: string;
    }
  >;
}

export function extractBoardV2Sidecar(board: BoardState): BoardV2MetaSidecar | null {
  if (board.plannerVersion !== 2) return null;
  const itemMetaById: BoardV2MetaSidecar['itemMetaById'] = {};
  for (const it of board.items) {
    if (
      it.goalState ||
      it.planKind ||
      it.kindSource ||
      it.categorySource ||
      it.monthSource ||
      it.planStartMonth ||
      it.planTone
    ) {
      itemMetaById[it.id] = {
        ...(it.goalState ? { goalState: it.goalState } : {}),
        ...(it.planKind ? { planKind: it.planKind } : {}),
        ...(it.kindSource ? { kindSource: it.kindSource } : {}),
        ...(it.categorySource ? { categorySource: it.categorySource } : {}),
        ...(it.monthSource ? { monthSource: it.monthSource } : {}),
        ...(it.planStartMonth ? { planStartMonth: it.planStartMonth } : {}),
        ...(it.planTone ? { planTone: it.planTone } : {}),
      };
    }
  }
  const stepMetaById: BoardV2MetaSidecar['stepMetaById'] = {};
  for (const st of board.monthlySteps) {
    if (
      st.stageKey ||
      st.templateKey ||
      st.editedFields?.length ||
      typeof st.order === 'number' ||
      st.autoCompletedBySeal ||
      st.detachedGoalTitle
    ) {
      stepMetaById[st.id] = {
        ...(st.stageKey ? { stageKey: st.stageKey } : {}),
        ...(st.templateKey ? { templateKey: st.templateKey } : {}),
        ...(st.editedFields?.length ? { editedFields: [...st.editedFields] } : {}),
        ...(typeof st.order === 'number' ? { order: st.order } : {}),
        ...(st.autoCompletedBySeal ? { autoCompletedBySeal: true } : {}),
        ...(st.detachedGoalTitle ? { detachedGoalTitle: st.detachedGoalTitle } : {}),
      };
    }
  }
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    boardId: board.id,
    updatedAt: board.updatedAt,
    plannerVersion: 2,
    ...(board.dismissedStageKeys?.length
      ? { dismissedStageKeys: [...board.dismissedStageKeys] }
      : {}),
    itemMetaById,
    stepMetaById,
  };
}

/**
 * Heals a board whose V2 fields were stripped by an older client (`4cd2067` or rollback deploy)
 * using the preserved `BoardV2MetaSidecar` while keeping any newer user text/completions intact.
 */
export function rehydrateStrippedV2BoardFromSidecar(
  board: BoardState,
  sidecar: BoardV2MetaSidecar | null | undefined
): BoardState {
  if (!sidecar || sidecar.boardId !== board.id || sidecar.plannerVersion !== 2) return board;
  // Already intact V2 board — keep as-is
  if (board.plannerVersion === 2) return board;

  const healedItems = board.items.map((it) => {
    const meta = sidecar.itemMetaById[it.id];
    if (!meta) return it;
    return {
      ...it,
      ...meta,
    };
  });

  const healedSteps = board.monthlySteps.map((st) => {
    const meta = sidecar.stepMetaById[st.id];
    if (!meta) return st;
    return {
      ...st,
      ...meta,
    };
  });

  return {
    ...board,
    plannerVersion: 2,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    dismissedStageKeys: board.dismissedStageKeys?.length
      ? board.dismissedStageKeys
      : sidecar.dismissedStageKeys
      ? [...sidecar.dismissedStageKeys]
      : undefined,
    items: healedItems,
    monthlySteps: healedSteps,
  };
}

export type StorageErrorCode =
  | 'IDB_UNAVAILABLE'
  | 'IDB_SECURITY_ERROR'
  | 'IDB_OPEN_BLOCKED'
  | 'IDB_OPEN_TIMEOUT'
  | 'IDB_OPEN_FAILED'
  | 'IDB_STORE_MISSING'
  | 'IDB_INVALID_STATE'
  | 'IDB_QUOTA_EXCEEDED'
  | 'META_READ_ERROR'
  | 'LEGACY_READ_ERROR'
  | 'V2_READ_ERROR'
  | 'TX_READ_ERROR'
  | 'TX_ABORTED'
  | 'ALL_BOARDS_UNREADABLE'
  | 'SCHEMA_CONFLICT'
  | 'INCOMPATIBLE_SCHEMA'
  | 'TX_WRITE_ERROR'
  | 'UNKNOWN_ERROR';

export type StorageOperationStage =
  | 'open'
  | 'meta_read'
  | 'board_read'
  | 'legacy_read'
  | 'tx_read'
  | 'tx_write'
  | 'schema_check';

class StorageCodedError extends Error {
  readonly code: StorageErrorCode;
  readonly stage: StorageOperationStage;

  constructor(code: StorageErrorCode, stage: StorageOperationStage, message?: string) {
    super(message || code);
    this.name = code;
    this.code = code;
    this.stage = stage;
  }
}

const TRANSIENT_STORAGE_ERROR_CODES = new Set<StorageErrorCode>([
  'IDB_OPEN_FAILED',
  'IDB_OPEN_BLOCKED',
  'IDB_OPEN_TIMEOUT',
  'IDB_INVALID_STATE',
  'META_READ_ERROR',
  'LEGACY_READ_ERROR',
  'V2_READ_ERROR',
  'TX_READ_ERROR',
  'TX_ABORTED',
  'TX_WRITE_ERROR',
  'UNKNOWN_ERROR',
]);

export function isTransientStorageError(code: StorageErrorCode): boolean {
  return TRANSIENT_STORAGE_ERROR_CODES.has(code);
}

export function classifyStorageError(
  err: unknown,
  fallbackCode: StorageErrorCode = 'UNKNOWN_ERROR'
): StorageErrorCode {
  if (err instanceof StorageCodedError) {
    return err.code;
  }
  const name =
    err && typeof err === 'object' && 'name' in err && typeof (err as { name: unknown }).name === 'string'
      ? (err as { name: string }).name
      : '';
  const msg =
    err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
      ? (err as { message: string }).message
      : '';

  if (name === 'SecurityError' || /securityerror|denied|not allowed|private/i.test(msg)) {
    return 'IDB_SECURITY_ERROR';
  }
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return 'IDB_QUOTA_EXCEEDED';
  }
  if (name === 'InvalidStateError' || name === 'TransactionInactiveError' || /closing|closed/i.test(msg)) {
    return 'IDB_INVALID_STATE';
  }
  if (name === 'AbortError') {
    return 'TX_ABORTED';
  }
  if (name === 'NotFoundError') {
    return 'IDB_STORE_MISSING';
  }
  if (name === 'DataError') {
    return 'ALL_BOARDS_UNREADABLE';
  }
  if (name === 'UnknownError') {
    return fallbackCode;
  }
  return fallbackCode;
}

function waitMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Singleton cached IndexedDB connection — avoids leaking connections on every auto-save */
let dbPromise: Promise<IDBDatabase> | null = null;
let activeDbInstance: IDBDatabase | null = null;

/**
 * Safely closes any cached IndexedDB connection and clears the singleton promise so the next
 * operation opens a fresh handle (crucial after iOS/WebView background suspension or InvalidStateError).
 * Never deletes or modifies stored data.
 */
export function resetDBConnection(): void {
  const existing = activeDbInstance;
  activeDbInstance = null;
  dbPromise = null;
  if (existing) {
    try {
      existing.close();
    } catch {
      // Ignore close errors on already-terminated connections
    }
  }
}

function openDB(timeoutMs = 6000): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  let settledSyncReject = false;
  let pendingRef: Promise<IDBDatabase> | null = null;
  const clearIfCurrent = () => {
    if (pendingRef && dbPromise === pendingRef) {
      dbPromise = null;
    }
  };

  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined' || !indexedDB || typeof indexedDB.open !== 'function') {
      settledSyncReject = true;
      clearIfCurrent();
      reject(new StorageCodedError('IDB_UNAVAILABLE', 'open'));
      return;
    }

    let settled = false;
    let blockedTimer: ReturnType<typeof setTimeout> | null = null;
    const clearTimers = () => {
      if (timeoutTimer !== null) {
        clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
      if (blockedTimer !== null) {
        clearTimeout(blockedTimer);
        blockedTimer = null;
      }
    };
    const settleResolve = (db: IDBDatabase) => {
      if (settled) return;
      settled = true;
      clearTimers();
      resolve(db);
    };
    const settleReject = (err: unknown, fallbackCode: StorageErrorCode) => {
      if (settled) return;
      settled = true;
      settledSyncReject = true;
      clearTimers();
      clearIfCurrent();
      activeDbInstance = null;
      const code = classifyStorageError(err, fallbackCode);
      reject(new StorageCodedError(code, 'open', err instanceof Error ? err.message : code));
    };

    let timeoutTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      settleReject(new StorageCodedError('IDB_OPEN_TIMEOUT', 'open'), 'IDB_OPEN_TIMEOUT');
    }, Math.max(150, timeoutMs));

    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch (syncErr) {
      settleReject(syncErr, 'IDB_OPEN_FAILED');
      return;
    }

    req.onupgradeneeded = () => {
      try {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      } catch (upgradeErr) {
        settleReject(upgradeErr, 'IDB_OPEN_FAILED');
      }
    };
    req.onblocked = () => {
      if (blockedTimer === null) {
        blockedTimer = setTimeout(() => {
          settleReject(new StorageCodedError('IDB_OPEN_BLOCKED', 'open'), 'IDB_OPEN_BLOCKED');
        }, Math.min(1200, Math.max(100, timeoutMs)));
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      if (settled) {
        try {
          db.close();
        } catch {
          // Ignore late close
        }
        return;
      }
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        try {
          db.close();
        } catch {
          // Ignore close error
        }
        settleReject(new StorageCodedError('IDB_STORE_MISSING', 'open'), 'IDB_STORE_MISSING');
        return;
      }
      activeDbInstance = db;
      db.onclose = () => {
        if (activeDbInstance === db) activeDbInstance = null;
        clearIfCurrent();
      };
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // Ignore close error
        }
        if (activeDbInstance === db) activeDbInstance = null;
        clearIfCurrent();
      };
      settleResolve(db);
    };
    req.onerror = () => {
      settleReject(req.error, 'IDB_OPEN_FAILED');
    };
  });
  pendingRef = pending;
  if (!settledSyncReject) {
    dbPromise = pending;
  }
  return pending;
}

interface WorkspaceMetaV3 {
  activeBoardId: string;
  boardIds: string[];
  schemaVersion?: number;
}

export interface SaveWorkspaceResult {
  ok: boolean;
  quotaExceeded?: boolean;
  schemaConflict?: boolean;
  errorName?: string;
  errorCode?: StorageErrorCode;
  stage?: StorageOperationStage;
  retryCount?: number;
}

export interface SaveWorkspaceOptions {
  forceAll?: boolean;
  /** Board IDs that failed to read during a partial hydration and must NEVER be dropped from metadata. */
  preserveBoardIds?: string[];
  /** Board IDs explicitly deleted by the user in this tab. */
  deletedBoardIds?: string[];
  /** Bounded automatic retries on transient IndexedDB write/connection errors (defaults to 1). */
  maxRetries?: number;
  /** Delay before transient write retry in milliseconds (defaults to 200). */
  retryDelayMs?: number;
  /** Open timeout in milliseconds (defaults to 6000). */
  openTimeoutMs?: number;
}

export interface LoadWorkspaceOptions {
  /** Bounded automatic retries on transient IndexedDB read/open errors (defaults to 2). */
  maxRetries?: number;
  /** Backoff delays per retry attempt in milliseconds (defaults to [180, 450]). */
  retryDelaysMs?: number[];
  /** Force a fresh IndexedDB connection before the first attempt (used on manual Retry). */
  forceResetBeforeFirstAttempt?: boolean;
  /** Open timeout in milliseconds (defaults to 6000). */
  openTimeoutMs?: number;
}

export type WorkspaceLoadResult =
  | {
      status: 'ok';
      workspace: WorkspaceState;
      recoveredAfterRetries?: number;
      recoveredFromErrorCode?: StorageErrorCode;
      recoveredFromStage?: StorageOperationStage;
    }
  | {
      status: 'empty';
      recoveredAfterRetries?: number;
      recoveredFromErrorCode?: StorageErrorCode;
      recoveredFromStage?: StorageOperationStage;
    }
  | {
      status: 'partial';
      workspace: WorkspaceState;
      unreadableBoardIds: string[];
      recoveredAfterRetries?: number;
      recoveredFromErrorCode?: StorageErrorCode;
      recoveredFromStage?: StorageOperationStage;
    }
  | {
      status: 'incompatible_schema';
      detectedSchemaVersion: number;
      errorCode: 'INCOMPATIBLE_SCHEMA';
      stage: 'schema_check';
    }
  | {
      status: 'error';
      error: string;
      errorCode: StorageErrorCode;
      stage: StorageOperationStage;
      retryCount: number;
      transient: boolean;
    };

/**
 * Strips redundant `originalSrc` duplicates before persisting and writes each board
 * under its own IDB key (`board_v3_<id>`) alongside a tiny `workspace_meta_v3` index.
 * Avoids rewriting untouched boards and surfaces QuotaExceededError cleanly.
 */
function compactBoardForStorage(board: BoardState, stripAllOriginals = false): BoardState {
  return {
    ...board,
    ...(board.plannerVersion === 2 ? { schemaVersion: CURRENT_SCHEMA_VERSION } : {}),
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

/**
 * Resets ONLY in-memory connection and stamp caches (never deletes IndexedDB data).
 * Used for clean test isolation and recovery routines.
 */
export function resetStorageRuntimeStateForTests(): void {
  resetDBConnection();
  lastSavedStampByBoard.clear();
  legacyKeysPurged = false;
}

async function saveWorkspaceOnce(
  workspace: WorkspaceState,
  options: SaveWorkspaceOptions
): Promise<SaveWorkspaceResult> {
  let schemaConflict = false;
  let stage: StorageOperationStage = 'open';
  try {
    const db = await openDB(options.openTimeoutMs ?? 6000);
    stage = 'tx_write';
    const currentIds = workspace.boards.map((b) => b.id);
    const deletedIds = options.deletedBoardIds ?? [];
    const preserveIds = options.preserveBoardIds ?? [];

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const doneResolve = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const doneReject = (err: unknown) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const existingMetaReq = store.get(WORKSPACE_META_KEY);

      existingMetaReq.onsuccess = () => {
        const existingMeta = existingMetaReq.result as WorkspaceMetaV3 | undefined;
        // Stale-client write protection: refuse destructive overwrite if DB was written by a newer schema
        if (
          typeof existingMeta?.schemaVersion === 'number' &&
          existingMeta.schemaVersion > CURRENT_SCHEMA_VERSION
        ) {
          schemaConflict = true;
          stage = 'schema_check';
          tx.abort();
          return;
        }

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
          schemaVersion: Math.max(CURRENT_SCHEMA_VERSION, existingMeta?.schemaVersion || 1),
        };
        store.put(meta, WORKSPACE_META_KEY);

        const preserveSet = new Set(preserveIds);
        for (const board of workspace.boards) {
          if (preserveSet.has(board.id)) {
            // Hard safety invariant: never overwrite an unreadable V3 board or delete its V2 sidecar
            continue;
          }
          const prevStamp = lastSavedStampByBoard.get(board.id);
          if (options.forceAll || prevStamp !== board.updatedAt) {
            store.put(compactBoardForStorage(board), boardKey(board.id));
            const sidecar = extractBoardV2Sidecar(board);
            if (sidecar) {
              store.put(sidecar, boardV2MetaKey(board.id));
            } else {
              store.delete(boardV2MetaKey(board.id));
            }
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
            store.delete(boardV2MetaKey(delId));
            store.delete(legacyPlanBackupIdbKey(delId));
            store.delete(`voice_v1_${delId}`);
            lastSavedStampByBoard.delete(delId);
            try {
              if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.removeItem(legacyPlanBackupLsKey(delId));
              }
            } catch {
              // Ignore localStorage cleanup restriction
            }
          }
        }

        // Purge obsolete V1 / V2 monolithic entries once V3 boards are safely persisted
        if (!legacyKeysPurged) {
          store.delete(LEGACY_WORKSPACE_KEY);
          store.delete(LEGACY_BOARD_KEY);
        }
      };

      existingMetaReq.onerror = () => doneReject(existingMetaReq.error);

      tx.oncomplete = () => {
        legacyKeysPurged = true;
        for (const board of workspace.boards) {
          lastSavedStampByBoard.set(board.id, board.updatedAt);
        }
        doneResolve();
      };
      tx.onerror = () => doneReject(tx.error);
      tx.onabort = () => doneReject(tx.error || new DOMException('Transaction aborted', 'AbortError'));
    });

    return { ok: true, retryCount: 0 };
  } catch (err) {
    if (schemaConflict) {
      return {
        ok: false,
        schemaConflict: true,
        errorName: 'SCHEMA_CONFLICT',
        errorCode: 'SCHEMA_CONFLICT',
        stage: 'schema_check',
        retryCount: 0,
      };
    }
    const errStage = err instanceof StorageCodedError ? err.stage : stage;
    const fallbackCode: StorageErrorCode = errStage === 'open' ? 'IDB_OPEN_FAILED' : 'TX_WRITE_ERROR';
    const errorCode = classifyStorageError(err, fallbackCode);
    const errName = err instanceof DOMException || err instanceof Error ? err.name : 'UnknownError';
    const isQuota = errorCode === 'IDB_QUOTA_EXCEEDED';
    return {
      ok: false,
      quotaExceeded: isQuota,
      errorName: errName,
      errorCode,
      stage: errStage,
      retryCount: 0,
    };
  }
}

export async function saveWorkspaceToDB(
  workspace: WorkspaceState,
  options: SaveWorkspaceOptions = {}
): Promise<SaveWorkspaceResult> {
  const maxRetries = Math.max(0, Math.min(2, options.maxRetries ?? 1));
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? 200);

  let lastRes: SaveWorkspaceResult = { ok: false, errorCode: 'UNKNOWN_ERROR', stage: 'tx_write', retryCount: 0 };
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await saveWorkspaceOnce(workspace, options);
    if (res.ok) {
      return { ...res, retryCount: attempt };
    }
    lastRes = { ...res, retryCount: attempt };
    const code = res.errorCode ?? 'UNKNOWN_ERROR';
    if (res.schemaConflict || res.quotaExceeded || !isTransientStorageError(code) || attempt >= maxRetries) {
      return lastRes;
    }
    resetDBConnection();
    await waitMs(retryDelayMs);
  }
  return lastRes;
}

/**
 * Single-attempt 5-state IndexedDB workspace loader with per-key abort isolation and
 * read-only orphan/legacy fallback when `workspace_meta_v3` points to missing keys.
 * NEVER interprets failed or mismatched reads as an empty database.
 */
async function loadWorkspaceOnce(openTimeoutMs: number): Promise<WorkspaceLoadResult> {
  let stage: StorageOperationStage = 'open';
  try {
    const db = await openDB(openTimeoutMs);
    stage = 'tx_read';
    return await new Promise<WorkspaceLoadResult>((resolve) => {
      let settled = false;
      const resolveOnce = (result: WorkspaceLoadResult) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);

      const readLegacyFallbacks = (
        preserveUnreadableIds: string[] | null,
        transientFallbackErr: { code: StorageErrorCode; stage: StorageOperationStage } | null = null
      ) => {
        stage = 'legacy_read';
        const unreadableIdSet = new Set(preserveUnreadableIds || []);
        const avoidUnreadableCollision = (boards: BoardState[], preferredActiveId: string): WorkspaceState => {
          if (unreadableIdSet.size === 0) {
            const activeExists = boards.some((b) => b.id === preferredActiveId);
            return {
              activeBoardId: activeExists ? preferredActiveId : boards[0].id,
              boards,
            };
          }
          const usedIds = new Set<string>(unreadableIdSet);
          let mappedActiveId = preferredActiveId;
          const safeBoards = boards.map((b) => {
            if (!usedIds.has(b.id)) {
              usedIds.add(b.id);
              return b;
            }
            let nextId = `${b.id}-legacy`;
            let n = 2;
            while (usedIds.has(nextId)) {
              nextId = `${b.id}-legacy-${n++}`;
            }
            usedIds.add(nextId);
            if (preferredActiveId === b.id) {
              mappedActiveId = nextId;
            }
            return rescopeBoardV2Keys({ ...b, id: nextId }, b.id, nextId);
          });
          const activeExists = safeBoards.some((b) => b.id === mappedActiveId);
          return {
            activeBoardId: activeExists ? mappedActiveId : safeBoards[0].id,
            boards: safeBoards,
          };
        };

        const resolveUnreadableOrTransient = () => {
          if (transientFallbackErr) {
            resolveOnce({
              status: 'error',
              error: transientFallbackErr.code,
              errorCode: transientFallbackErr.code,
              stage: transientFallbackErr.stage,
              retryCount: 0,
              transient: true,
            });
            return;
          }
          resolveOnce({
            status: 'error',
            error: 'ALL_BOARDS_UNREADABLE',
            errorCode: 'ALL_BOARDS_UNREADABLE',
            stage: 'board_read',
            retryCount: 0,
            transient: false,
          });
        };

        const v2Req = store.get(LEGACY_WORKSPACE_KEY);
        v2Req.onsuccess = () => {
          const ws = v2Req.result as WorkspaceState | undefined;
          if (ws && Array.isArray(ws.boards) && ws.boards.length > 0) {
            const normalizedBoards = ws.boards.map((b, i) => normalizeBoard(b, `board-${i + 1}`));
            const recoveredWs = avoidUnreadableCollision(normalizedBoards, ws.activeBoardId);
            if (preserveUnreadableIds && preserveUnreadableIds.length > 0) {
              resolveOnce({
                status: 'partial',
                workspace: recoveredWs,
                unreadableBoardIds: preserveUnreadableIds,
              });
            } else {
              resolveOnce({ status: 'ok', workspace: recoveredWs });
            }
            return;
          }

          // Seamless migration from V1 single-board persistence
          const legacyReq = store.get(LEGACY_BOARD_KEY);
          legacyReq.onsuccess = () => {
            const legacy = legacyReq.result as BoardState | undefined;
            if (legacy && Array.isArray(legacy.items)) {
              const migrated = normalizeBoard(legacy, 'board-main-2027');
              const recoveredWs = avoidUnreadableCollision([migrated], migrated.id);
              if (preserveUnreadableIds && preserveUnreadableIds.length > 0) {
                resolveOnce({
                  status: 'partial',
                  workspace: recoveredWs,
                  unreadableBoardIds: preserveUnreadableIds,
                });
              } else {
                resolveOnce({ status: 'ok', workspace: recoveredWs });
              }
            } else if ((preserveUnreadableIds && preserveUnreadableIds.length > 0) || transientFallbackErr) {
              resolveUnreadableOrTransient();
            } else {
              resolveOnce({ status: 'empty' });
            }
          };
          legacyReq.onerror = (ev) => {
            ev?.preventDefault?.();
            ev?.stopPropagation?.();
            if ((preserveUnreadableIds && preserveUnreadableIds.length > 0) || transientFallbackErr) {
              resolveUnreadableOrTransient();
              return;
            }
            const code = classifyStorageError(legacyReq.error, 'LEGACY_READ_ERROR');
            resolveOnce({
              status: 'error',
              error: legacyReq.error?.message || code,
              errorCode: code,
              stage: 'legacy_read',
              retryCount: 0,
              transient: isTransientStorageError(code),
            });
          };
        };
        v2Req.onerror = (ev) => {
          ev?.preventDefault?.();
          ev?.stopPropagation?.();
          if ((preserveUnreadableIds && preserveUnreadableIds.length > 0) || transientFallbackErr) {
            resolveUnreadableOrTransient();
            return;
          }
          const code = classifyStorageError(v2Req.error, 'V2_READ_ERROR');
          resolveOnce({
            status: 'error',
            error: v2Req.error?.message || code,
            errorCode: code,
            stage: 'legacy_read',
            retryCount: 0,
            transient: isTransientStorageError(code),
          });
        };
      };

      const readBoardIdsBatch = (
        idsToRead: string[],
        preferredActiveId: string,
        priorUnreadableIds: string[],
        onZeroLoaded: (ctx: {
          unreadableIds: string[];
          firstTransientErr: { code: StorageErrorCode; stage: StorageOperationStage } | null;
        }) => void
      ) => {
        stage = 'board_read';
        const loaded: (BoardState | null)[] = new Array(idsToRead.length).fill(null);
        const unreadableIds: string[] = [...priorUnreadableIds];
        const unreadableSet = new Set<string>(priorUnreadableIds);
        let detectedFutureSchema = 0;
        let firstTransientErr: { code: StorageErrorCode; stage: StorageOperationStage } | null = null;
        let remaining = idsToRead.length;

        const recordUnreadable = (id: string) => {
          if (!unreadableSet.has(id)) {
            unreadableSet.add(id);
            unreadableIds.push(id);
          }
        };

        const finishBatch = () => {
          if (detectedFutureSchema > CURRENT_SCHEMA_VERSION) {
            resolveOnce({
              status: 'incompatible_schema',
              detectedSchemaVersion: detectedFutureSchema,
              errorCode: 'INCOMPATIBLE_SCHEMA',
              stage: 'schema_check',
            });
            return;
          }
          const boards = loaded.filter((b): b is BoardState => b !== null);
          if (boards.length === 0) {
            onZeroLoaded({ unreadableIds, firstTransientErr });
            return;
          }
          const activeExists = boards.some((b) => b.id === preferredActiveId);
          const ws: WorkspaceState = {
            activeBoardId: activeExists ? preferredActiveId : boards[0].id,
            boards,
          };
          if (unreadableIds.length > 0) {
            resolveOnce({ status: 'partial', workspace: ws, unreadableBoardIds: unreadableIds });
          } else {
            resolveOnce({ status: 'ok', workspace: ws });
          }
        };

        idsToRead.forEach((id, idx) => {
          const bReq = store.get(boardKey(id));
          const sReq = store.get(boardV2MetaKey(id));
          let boardDone = false;
          let sidecarDone = false;
          let rawBoard: Partial<BoardState> | undefined;
          let rawSidecar: BoardV2MetaSidecar | undefined;
          let boardErr = false;
          let sidecarErr = false;

          const tryFinishItem = () => {
            if (!boardDone || !sidecarDone) return;
            // Finding #2: NEVER treat a sidecar read error as "sidecar absent" — loading a board
            // whose V2 sidecar failed to read could drop V2 metadata and cause the next save to
            // delete `board_v2_meta_<id>`. Keep the board unreadable (or retry if transient)!
            if (boardErr || sidecarErr || !rawBoard || typeof rawBoard !== 'object') {
              recordUnreadable(id);
            } else {
              const rawSv =
                typeof rawBoard.schemaVersion === 'number' ? rawBoard.schemaVersion : 1;
              const scSv =
                typeof rawSidecar?.schemaVersion === 'number' ? rawSidecar.schemaVersion : 1;
              if (Math.max(rawSv, scSv) > CURRENT_SCHEMA_VERSION) {
                detectedFutureSchema = Math.max(detectedFutureSchema, rawSv, scSv);
              } else {
                const norm = normalizeBoard(rawBoard, id);
                const healed = rehydrateStrippedV2BoardFromSidecar(norm, rawSidecar);
                loaded[idx] = healed;
                lastSavedStampByBoard.set(healed.id, healed.updatedAt);
              }
            }
            remaining -= 1;
            if (remaining === 0) finishBatch();
          };

          bReq.onsuccess = () => {
            rawBoard = bReq.result as Partial<BoardState> | undefined;
            boardDone = true;
            tryFinishItem();
          };
          bReq.onerror = (ev) => {
            // Prevent per-key read errors from bubbling and aborting the entire readonly transaction
            ev?.preventDefault?.();
            ev?.stopPropagation?.();
            boardErr = true;
            const code = classifyStorageError(bReq.error, 'TX_READ_ERROR');
            if (!firstTransientErr && isTransientStorageError(code)) {
              firstTransientErr = { code, stage: 'board_read' };
            }
            boardDone = true;
            tryFinishItem();
          };
          sReq.onsuccess = () => {
            rawSidecar = sReq.result as BoardV2MetaSidecar | undefined;
            sidecarDone = true;
            tryFinishItem();
          };
          sReq.onerror = (ev) => {
            // Prevent transaction abort, but record sidecar read error so stripped V2 boards are never
            // loaded incomplete and their sidecar is never deleted by a subsequent auto-save.
            ev?.preventDefault?.();
            ev?.stopPropagation?.();
            sidecarErr = true;
            const code = classifyStorageError(sReq.error, 'TX_READ_ERROR');
            if (!firstTransientErr && isTransientStorageError(code)) {
              firstTransientErr = { code, stage: 'board_read' };
            }
            sidecarDone = true;
            tryFinishItem();
          };
        });
      };

      const attemptOrphanBoardRecovery = (
        triedIds: Set<string>,
        priorUnreadableIds: string[],
        preferredActiveId: string,
        allowLegacyFallbackIfNoneFound: boolean
      ) => {
        // Read-only scan for existing `board_v3_*` records when workspace_meta_v3 is missing,
        // invalid, or points only to missing keys. Never overwrites newer V3 boards with legacy data.
        // Never returns `empty` if the store cannot be verified empty!
        if (typeof store.getAllKeys !== 'function') {
          if (typeof store.count === 'function') {
            try {
              const cntReq = store.count();
              cntReq.onsuccess = () => {
                if (cntReq.result === 0 && priorUnreadableIds.length === 0) {
                  resolveOnce({ status: 'empty' });
                  return;
                }
                if (allowLegacyFallbackIfNoneFound) {
                  readLegacyFallbacks(
                    priorUnreadableIds.length > 0 ? priorUnreadableIds : ['__unverified_store__']
                  );
                } else {
                  resolveOnce({
                    status: 'error',
                    error: 'ALL_BOARDS_UNREADABLE',
                    errorCode: 'ALL_BOARDS_UNREADABLE',
                    stage: 'board_read',
                    retryCount: 0,
                    transient: false,
                  });
                }
              };
              cntReq.onerror = (ev) => {
                ev?.preventDefault?.();
                ev?.stopPropagation?.();
                const code = classifyStorageError(cntReq.error, 'TX_READ_ERROR');
                resolveOnce({
                  status: 'error',
                  error: cntReq.error?.message || code,
                  errorCode: code,
                  stage: 'board_read',
                  retryCount: 0,
                  transient: isTransientStorageError(code),
                });
              };
              return;
            } catch (cntErr) {
              const code = classifyStorageError(cntErr, 'TX_READ_ERROR');
              resolveOnce({
                status: 'error',
                error: cntErr instanceof Error ? cntErr.message : code,
                errorCode: code,
                stage: 'board_read',
                retryCount: 0,
                transient: isTransientStorageError(code),
              });
              return;
            }
          }
          resolveOnce({
            status: 'error',
            error: 'TX_READ_ERROR',
            errorCode: 'TX_READ_ERROR',
            stage: 'board_read',
            retryCount: 0,
            transient: false,
          });
          return;
        }
        try {
          const keysReq = store.getAllKeys();
          keysReq.onsuccess = () => {
            const allKeys = Array.isArray(keysReq.result) ? keysReq.result : [];
            const orphanIds = allKeys
              .filter(
                (k): k is string =>
                  typeof k === 'string' &&
                  k.startsWith('board_v3_') &&
                  k.length > 'board_v3_'.length
              )
              .map((k) => k.slice('board_v3_'.length))
              .filter((id) => !triedIds.has(id));

            if (orphanIds.length === 0) {
              if (allowLegacyFallbackIfNoneFound) {
                readLegacyFallbacks(priorUnreadableIds.length > 0 ? priorUnreadableIds : null);
              } else {
                resolveOnce({
                  status: 'error',
                  error: 'ALL_BOARDS_UNREADABLE',
                  errorCode: 'ALL_BOARDS_UNREADABLE',
                  stage: 'board_read',
                  retryCount: 0,
                  transient: false,
                });
              }
              return;
            }

            readBoardIdsBatch(orphanIds, preferredActiveId, priorUnreadableIds, ({ unreadableIds, firstTransientErr }) => {
              // Existing board_v3_* keys were found on disk but none could be read:
              // - If a transient error occurred, surface transient error so bounded retry runs!
              // - Otherwise NEVER return `empty` (existing V3 records exist on disk!); check legacy only
              //   while preserving unreadableIds, or fail safely with ALL_BOARDS_UNREADABLE.
              if (firstTransientErr) {
                resolveOnce({
                  status: 'error',
                  error: firstTransientErr.code,
                  errorCode: firstTransientErr.code,
                  stage: firstTransientErr.stage,
                  retryCount: 0,
                  transient: true,
                });
                return;
              }
              if (allowLegacyFallbackIfNoneFound) {
                readLegacyFallbacks(unreadableIds, null);
              } else {
                resolveOnce({
                  status: 'error',
                  error: 'ALL_BOARDS_UNREADABLE',
                  errorCode: 'ALL_BOARDS_UNREADABLE',
                  stage: 'board_read',
                  retryCount: 0,
                  transient: false,
                });
              }
            });
          };
          keysReq.onerror = (ev) => {
            // Hard data-safety invariant: if `getAllKeys()` fails, we CANNOT verify the database is empty
            // (hidden `board_v3_*` records may exist). NEVER fall back to `empty` — always return `error`!
            ev?.preventDefault?.();
            ev?.stopPropagation?.();
            const code = classifyStorageError(keysReq.error, 'TX_READ_ERROR');
            resolveOnce({
              status: 'error',
              error: keysReq.error?.message || code,
              errorCode: code,
              stage: 'board_read',
              retryCount: 0,
              transient: isTransientStorageError(code),
            });
          };
        } catch (scanErr) {
          // Hard data-safety invariant: synchronous `getAllKeys()` failure must NEVER return `empty`.
          const code = classifyStorageError(scanErr, 'TX_READ_ERROR');
          resolveOnce({
            status: 'error',
            error: scanErr instanceof Error ? scanErr.message : code,
            errorCode: code,
            stage: 'board_read',
            retryCount: 0,
            transient: isTransientStorageError(code),
          });
        }
      };

      stage = 'meta_read';
      const metaReq = store.get(WORKSPACE_META_KEY);
      metaReq.onsuccess = () => {
        const meta = metaReq.result as WorkspaceMetaV3 | undefined;
        if (
          typeof meta?.schemaVersion === 'number' &&
          meta.schemaVersion > CURRENT_SCHEMA_VERSION
        ) {
          resolveOnce({
            status: 'incompatible_schema',
            detectedSchemaVersion: meta.schemaVersion,
            errorCode: 'INCOMPATIBLE_SCHEMA',
            stage: 'schema_check',
          });
          return;
        }

        const validMetaBoardIds =
          meta && Array.isArray(meta.boardIds)
            ? meta.boardIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            : [];

        if (validMetaBoardIds.length > 0) {
          const triedIds = new Set<string>(validMetaBoardIds);
          readBoardIdsBatch(
            validMetaBoardIds,
            typeof meta?.activeBoardId === 'string' ? meta.activeBoardId : validMetaBoardIds[0],
            [],
            ({ unreadableIds, firstTransientErr }) => {
              // Finding #1: If all board reads failed due to a transient request error (e.g. UnknownError /
              // AbortError / InvalidStateError), surface the transient error immediately so `loadWorkspaceWithStatus`
              // triggers bounded retry with a fresh connection instead of skipping retry as ALL_BOARDS_UNREADABLE!
              if (firstTransientErr) {
                resolveOnce({
                  status: 'error',
                  error: firstTransientErr.code,
                  errorCode: firstTransientErr.code,
                  stage: firstTransientErr.stage,
                  retryCount: 0,
                  transient: true,
                });
                return;
              }
              attemptOrphanBoardRecovery(
                triedIds,
                unreadableIds,
                typeof meta?.activeBoardId === 'string' ? meta.activeBoardId : '',
                true
              );
            }
          );
          return;
        }

        // Finding #3: Even when workspace_meta_v3 is missing, corrupt, or has an empty boardIds list,
        // scan for existing `board_v3_*` records FIRST before falling back to legacy V2/V1 or returning `empty`.
        attemptOrphanBoardRecovery(
          new Set<string>(),
          [],
          typeof meta?.activeBoardId === 'string' ? meta.activeBoardId : '',
          true
        );
      };
      metaReq.onerror = (ev) => {
        ev?.preventDefault?.();
        ev?.stopPropagation?.();
        const code = classifyStorageError(metaReq.error, 'META_READ_ERROR');
        resolveOnce({
          status: 'error',
          error: metaReq.error?.message || code,
          errorCode: code,
          stage: 'meta_read',
          retryCount: 0,
          transient: isTransientStorageError(code),
        });
      };
      tx.onerror = () => {
        const code = classifyStorageError(tx.error, 'TX_READ_ERROR');
        resolveOnce({
          status: 'error',
          error: tx.error?.message || code,
          errorCode: code,
          stage: 'tx_read',
          retryCount: 0,
          transient: isTransientStorageError(code),
        });
      };
      tx.onabort = () => {
        const code = classifyStorageError(tx.error, 'TX_ABORTED');
        resolveOnce({
          status: 'error',
          error: tx.error?.message || code,
          errorCode: code,
          stage: 'tx_read',
          retryCount: 0,
          transient: isTransientStorageError(code),
        });
      };
    });
  } catch (err) {
    const errStage = err instanceof StorageCodedError ? err.stage : stage;
    const fallbackCode: StorageErrorCode = errStage === 'open' ? 'IDB_OPEN_FAILED' : 'TX_READ_ERROR';
    const errorCode = classifyStorageError(err, fallbackCode);
    return {
      status: 'error',
      error: err instanceof Error ? err.message : errorCode,
      errorCode,
      stage: errStage,
      retryCount: 0,
      transient: isTransientStorageError(errorCode),
    };
  }
}

/**
 * 5-state IndexedDB workspace loader with bounded automatic retry & connection refresh on
 * transient failures. Never treats an error or unreadable store as an empty database.
 * - `ok`: all stored boards loaded cleanly (safe to enable auto-save)
 * - `empty`: verified fresh/empty database (safe to initialize default workspace)
 * - `partial`: some boards loaded while others failed (preserve unreadable IDs in metadata!)
 * - `incompatible_schema`: stored schemaVersion exceeds this client's supported version (MUST lock auto-save!)
 * - `error`: IndexedDB read/open error or all listed boards unreadable (MUST lock auto-save!)
 */
export async function loadWorkspaceWithStatus(
  options: LoadWorkspaceOptions = {}
): Promise<WorkspaceLoadResult> {
  const maxRetries = Math.max(0, Math.min(3, options.maxRetries ?? 2));
  const retryDelaysMs = options.retryDelaysMs ?? [180, 450];
  const openTimeoutMs = options.openTimeoutMs ?? 6000;

  if (options.forceResetBeforeFirstAttempt) {
    resetDBConnection();
  }

  let firstErrorCode: StorageErrorCode | undefined;
  let firstErrorStage: StorageOperationStage | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await loadWorkspaceOnce(openTimeoutMs);
    if (res.status !== 'error') {
      if (attempt > 0 && res.status !== 'incompatible_schema') {
        return {
          ...res,
          recoveredAfterRetries: attempt,
          recoveredFromErrorCode: firstErrorCode,
          recoveredFromStage: firstErrorStage,
        };
      }
      return res;
    }

    if (!firstErrorCode) {
      firstErrorCode = res.errorCode;
      firstErrorStage = res.stage;
    }

    if (!res.transient || attempt >= maxRetries) {
      return {
        ...res,
        retryCount: attempt,
      };
    }

    // Transient IndexedDB hiccup (stale WebKit/WebView handle, aborted tx, brief lock):
    // reset singleton handle and retry with short bounded backoff.
    resetDBConnection();
    const delay = retryDelaysMs[attempt] ?? retryDelaysMs[retryDelaysMs.length - 1] ?? 250;
    await waitMs(delay);
  }

  return {
    status: 'error',
    error: firstErrorCode || 'IDB_OPEN_FAILED',
    errorCode: firstErrorCode || 'IDB_OPEN_FAILED',
    stage: firstErrorStage || 'open',
    retryCount: maxRetries,
    transient: true,
  };
}

function compactMediaFingerprint(val: string | undefined): string {
  if (!val) return '';
  if (val.length <= 128) return val;
  const mid = Math.floor(val.length / 2);
  return `len:${val.length}:${val.slice(0, 32)}:${val.slice(mid - 16, mid + 16)}:${val.slice(-32)}`;
}

/**
 * Deterministic canonical edit signature for a single board covering ALL user-editable
 * fields (title, theme, mantra, filter, background, ratio, item geometry/size/rotation/crop/
 * warp/style/text/goal metadata, monthly steps, astrology profile, time capsule, ritual),
 * while ignoring volatile `updatedAt` and compacting large image data URLs for speed.
 */
export function computeBoardEditSignature(board: BoardState): string {
  const { updatedAt: _ignoreUpdatedAt, customBgImage, items, ...restBoard } = board;
  const normalized = {
    ...restBoard,
    customBgImage: compactMediaFingerprint(customBgImage),
    items: items.map((it) => ({
      ...it,
      src: compactMediaFingerprint(it.src),
      originalSrc: compactMediaFingerprint(it.originalSrc),
    })),
  };
  return JSON.stringify(normalized);
}

/**
 * Per-board edit signature map (`boardId -> signature`) captured when auto-save pauses,
 * allowing recovery to detect strictly which board(s) the user actually edited.
 */
export function computeWorkspaceBoardEditSignatures(ws: WorkspaceState): Record<string, string> {
  const map: Record<string, string> = {};
  for (const b of ws.boards) {
    map[b.id] = computeBoardEditSignature(b);
  }
  return map;
}

/**
 * Lightweight structural signature used to detect whether the user made real edits
 * while auto-save was paused (so recovery NEVER silently overwrites unsaved edits).
 */
export function computeWorkspaceEditSignature(ws: WorkspaceState): string {
  return ws.boards.map((b) => `${b.id}=${computeBoardEditSignature(b)}`).join('||');
}

function boardSignatureWithoutId(board: BoardState): string {
  return computeBoardEditSignature({ ...board, id: '__cmp__' });
}

/**
 * Safely merges ONLY boards genuinely edited while auto-save was paused into a recovered
 * IndexedDB workspace:
 * - Preserves 100% of recovered stored boards (never overwrites or drops them).
 * - Uses `baselineBoardSigs` (captured when auto-save locked) so even title/theme/mantra/
 *   resize/rotate/crop/goal-metadata edits are detected, while untouched boards NEVER
 *   produce unnecessary duplicate copies.
 * - Also skips boards whose exact content already exists in `recovered.boards`.
 */
export function mergePausedEditsIntoRecoveredWorkspace(
  recovered: WorkspaceState,
  pausedWorkspace: WorkspaceState,
  lang: 'tr' | 'en',
  baselineBoardSigs?: Readonly<Record<string, string>> | null
): { workspace: WorkspaceState; preservedDraftCount: number } {
  const recoveredContentSigs = new Set(recovered.boards.map(boardSignatureWithoutId));

  const draftBoards = pausedWorkspace.boards.filter((board) => {
    const currentSig = computeBoardEditSignature(board);
    if (baselineBoardSigs) {
      const baseSig = baselineBoardSigs[board.id];
      // Skip untouched boards (same signature as when auto-save paused)
      if (baseSig !== undefined && currentSig === baseSig) {
        return false;
      }
    } else {
      const hasAnyContent =
        board.items.length > 0 ||
        board.monthlySteps.length > 0 ||
        Boolean(board.timeCapsule) ||
        Boolean(board.astro?.birthDate) ||
        Boolean(board.astro?.zodiacSign) ||
        Boolean(board.personalMantra?.trim());
      if (!hasAnyContent) return false;
    }

    // Never create an unnecessary duplicate if an identical board already exists in recovered storage
    if (recoveredContentSigs.has(boardSignatureWithoutId(board))) {
      return false;
    }
    return true;
  });

  if (draftBoards.length === 0) {
    return { workspace: recovered, preservedDraftCount: 0 };
  }

  const existingIds = new Set(recovered.boards.map((b) => b.id));
  const suffix = lang === 'tr' ? '(Kurtarılan Taslak)' : '(Recovered Draft)';
  const nowIso = new Date().toISOString();
  const stamp = Date.now().toString(36);

  const clonedDrafts: BoardState[] = draftBoards.map((draft, idx) => {
    let nextId = `board-draft-${stamp}-${idx + 1}`;
    while (existingIds.has(nextId)) {
      nextId = `${nextId}-x`;
    }
    existingIds.add(nextId);
    const rescoped = rescopeBoardV2Keys(
      {
        ...draft,
        id: nextId,
        title: draft.title.includes(suffix) ? draft.title : `${draft.title} ${suffix}`.slice(0, 64),
        updatedAt: nowIso,
      },
      draft.id,
      nextId
    );
    return rescoped;
  });

  const mergedBoards = [...recovered.boards, ...clonedDrafts];
  return {
    workspace: {
      activeBoardId: clonedDrafts[0].id,
      boards: mergedBoards,
    },
    preservedDraftCount: clonedDrafts.length,
  };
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

    // Never silently drop user steps/dismissals on untrusted import: fail closed above safety cap
    if (Array.isArray(candidate.monthlySteps) && candidate.monthlySteps.length > MAX_IMPORT_STEPS) {
      return null;
    }
    if (
      Array.isArray(candidate.dismissedStageKeys) &&
      candidate.dismissedStageKeys.length > MAX_IMPORT_DISMISSED_KEYS
    ) {
      return null;
    }

    const originalBoardId =
      typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id.trim() : '';
    const newBoardId = `board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const normalized = normalizeBoard(
      {
        ...candidate,
        id: newBoardId,
        updatedAt: new Date().toISOString(),
      },
      newBoardId,
      { maxSteps: MAX_IMPORT_STEPS, maxDismissed: MAX_IMPORT_DISMISSED_KEYS }
    );
    const board = originalBoardId
      ? rescopeBoardV2Keys(normalized, originalBoardId, newBoardId)
      : normalized;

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

function removeAllLocalStorageLegacyBackups(): { ok: boolean; error?: string } {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ok: true };
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(LEGACY_PLAN_BACKUP_LS_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'LS_CLEAR_FAILED' };
  }
}

/**
 * Permanently wipes all locally stored boards, photos, monthly plans, astrology charts,
 * Time Capsule letters, voice mantras, V2 metadata sidecars, and migration backups
 * (both IndexedDB and any previous localStorage keys). Returns `{ ok: false }` on failure
 * so callers NEVER show a false success toast when deletion did not complete.
 */
export async function clearAllLocalDataFromDB(): Promise<{ ok: boolean; error?: string }> {
  lastSavedStampByBoard.clear();
  // First, so a failure in any later step cannot leave the usage counter or tab signal behind
  const telemetryCleared = clearLocalTelemetry();
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('CLEAR_ABORTED'));
    });

    // Verify IndexedDB store is actually empty before declaring success
    const remainingCount = await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const countReq = tx.objectStore(STORE_NAME).count();
      countReq.onsuccess = () => resolve(countReq.result);
      countReq.onerror = () => reject(countReq.error);
    });
    if (remainingCount !== 0) {
      return { ok: false, error: `IDB_NOT_EMPTY:${remainingCount}` };
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'IDB_CLEAR_FAILED' };
  }

  const lsBackupRes = removeAllLocalStorageLegacyBackups();
  if (!lsBackupRes.ok) {
    return { ok: false, error: lsBackupRes.error || 'LS_BACKUP_CLEAR_FAILED' };
  }

  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('mine_has_saved_board_v1');
      window.localStorage.removeItem('mine_has_saved_items_v1');
      window.localStorage.removeItem('mine_interactive_tour_v2_done');
      window.localStorage.removeItem('mine_onboarding_strip_dismissed_v1');
      clearDaily();
      clearFocusPrefs();
      window.localStorage.removeItem('mine_atmosphere_v1');
      window.localStorage.removeItem('mine_journey_tracked_v1');
      window.localStorage.removeItem('mine_journey_intro_seen_v1');
      try {
        window.sessionStorage.removeItem('mine_last_nav_tab_v1');
      } catch {
        // Blocked sessionStorage only ever holds the last tab name, gone when the tab closes
      }
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'LS_CLEAR_FAILED' };
  }
  return telemetryCleared ? { ok: true } : { ok: false, error: 'TELEMETRY_CLEAR_FAILED' };
}

/**
 * Lightweight metadata-only snapshot of a board item's goal fields before V2 migration.
 * NEVER duplicates image binaries, base64 data URLs, or layout geometry!
 */
export interface LegacyItemGoalSnapshot {
  id: string;
  goalTitle?: string;
  goalWhy?: string;
  goalCategory?: GoalCategory;
  targetMonth?: number;
  achieved?: boolean;
  goalState?: GoalState;
  planKind?: PlanKind;
  kindSource?: MetaSource;
  categorySource?: MetaSource;
  monthSource?: MetaSource;
  planStartMonth?: number;
  planTone?: 'singular' | 'plural';
}

export interface LegacyPlanBackupRecord {
  schemaVersion: 2;
  boardId: string;
  createdAt: string;
  plannerVersion?: 1 | 2;
  itemGoalSnapshots: LegacyItemGoalSnapshot[];
  monthlySteps: MonthlyActionStep[];
  dismissedStageKeys?: string[];
  integrityHash: string;
}

export interface LegacyBackupStore {
  get: (key: string) => Promise<unknown>;
  set: (key: string, value: unknown) => Promise<void>;
  delete: (key: string) => Promise<void>;
  keys: () => Promise<string[]>;
}

function createIdbLegacyBackupStore(): LegacyBackupStore {
  return {
    async get(key: string): Promise<unknown> {
      const db = await openDB();
      return new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
    },
    async set(key: string, value: unknown): Promise<void> {
      const db = await openDB();
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('BACKUP_TX_ABORTED'));
      });
    },
    async delete(key: string): Promise<void> {
      const db = await openDB();
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('BACKUP_DELETE_ABORTED'));
      });
    },
    async keys(): Promise<string[]> {
      const db = await openDB();
      return new Promise<string[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAllKeys();
        req.onsuccess = () =>
          resolve((req.result || []).filter((k): k is string => typeof k === 'string'));
        req.onerror = () => reject(req.error);
      });
    },
  };
}

/** Deterministic 64-bit dual FNV-1a hex digest for real backup payload integrity verification */
export function computeBackupIntegrityHash(
  payload: Omit<LegacyPlanBackupRecord, 'integrityHash'>
): string {
  const canonical = JSON.stringify({
    schemaVersion: payload.schemaVersion,
    boardId: payload.boardId,
    createdAt: payload.createdAt,
    plannerVersion: payload.plannerVersion ?? null,
    itemGoalSnapshots: payload.itemGoalSnapshots,
    monthlySteps: payload.monthlySteps,
    dismissedStageKeys: payload.dismissedStageKeys ?? null,
  });
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function validateBackupRecord(raw: unknown, expectedBoardId: string): LegacyPlanBackupRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<LegacyPlanBackupRecord> & { items?: BoardItem[] };
  if (rec.boardId !== expectedBoardId || !Array.isArray(rec.monthlySteps)) return null;

  // Backward-compat normalization for any older localStorage backup created before v2 metadata-only format
  if (!Array.isArray(rec.itemGoalSnapshots) && Array.isArray(rec.items)) {
    const snapshots: LegacyItemGoalSnapshot[] = rec.items.map((it) => ({
      id: it.id,
      goalTitle: it.goalTitle,
      goalWhy: it.goalWhy,
      goalCategory: it.goalCategory,
      targetMonth: it.targetMonth,
      achieved: it.achieved,
      goalState: it.goalState,
      planKind: it.planKind,
      kindSource: it.kindSource,
      categorySource: it.categorySource,
      monthSource: it.monthSource,
      planStartMonth: it.planStartMonth,
      planTone: it.planTone,
    }));
    const base: Omit<LegacyPlanBackupRecord, 'integrityHash'> = {
      schemaVersion: 2,
      boardId: rec.boardId,
      createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
      plannerVersion: rec.plannerVersion,
      itemGoalSnapshots: snapshots,
      monthlySteps: rec.monthlySteps,
      ...(rec.dismissedStageKeys ? { dismissedStageKeys: [...rec.dismissedStageKeys] } : {}),
    };
    return { ...base, integrityHash: computeBackupIntegrityHash(base) };
  }

  if (!Array.isArray(rec.itemGoalSnapshots) || typeof rec.integrityHash !== 'string') {
    return null;
  }

  const base: Omit<LegacyPlanBackupRecord, 'integrityHash'> = {
    schemaVersion: 2,
    boardId: rec.boardId,
    createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : '',
    plannerVersion: rec.plannerVersion,
    itemGoalSnapshots: rec.itemGoalSnapshots,
    monthlySteps: rec.monthlySteps,
    ...(rec.dismissedStageKeys ? { dismissedStageKeys: [...rec.dismissedStageKeys] } : {}),
  };
  const expectedHash = computeBackupIntegrityHash(base);
  if (expectedHash !== rec.integrityHash) {
    return null;
  }
  return { ...base, integrityHash: rec.integrityHash };
}

/**
 * Writes a metadata-only pre-migration backup into IndexedDB (NEVER duplicating photo DataURLs
 * and NEVER relying on 5 MB localStorage). Verifies persistence via fresh read-back + structural
 * schema check + cryptographic/FNV integrity hash comparison.
 */
export async function saveLegacyPlanBackup(
  board: BoardState,
  store?: LegacyBackupStore
): Promise<{ ok: boolean; existed: boolean; record?: LegacyPlanBackupRecord; error?: string }> {
  const backing = store ?? createIdbLegacyBackupStore();
  const key = legacyPlanBackupIdbKey(board.id);
  try {
    const existingRaw = await backing.get(key);
    const existingValid = validateBackupRecord(existingRaw, board.id);
    if (existingValid) {
      return { ok: true, existed: true, record: existingValid };
    }

    const itemGoalSnapshots: LegacyItemGoalSnapshot[] = board.items.map((it) => ({
      id: it.id,
      ...(it.goalTitle !== undefined ? { goalTitle: it.goalTitle } : {}),
      ...(it.goalWhy !== undefined ? { goalWhy: it.goalWhy } : {}),
      ...(it.goalCategory !== undefined ? { goalCategory: it.goalCategory } : {}),
      ...(it.targetMonth !== undefined ? { targetMonth: it.targetMonth } : {}),
      ...(it.achieved !== undefined ? { achieved: it.achieved } : {}),
      ...(it.goalState !== undefined ? { goalState: it.goalState } : {}),
      ...(it.planKind !== undefined ? { planKind: it.planKind } : {}),
      ...(it.kindSource !== undefined ? { kindSource: it.kindSource } : {}),
      ...(it.categorySource !== undefined ? { categorySource: it.categorySource } : {}),
      ...(it.monthSource !== undefined ? { monthSource: it.monthSource } : {}),
      ...(it.planStartMonth !== undefined ? { planStartMonth: it.planStartMonth } : {}),
      ...(it.planTone !== undefined ? { planTone: it.planTone } : {}),
    }));

    const base: Omit<LegacyPlanBackupRecord, 'integrityHash'> = {
      schemaVersion: 2,
      boardId: board.id,
      createdAt: new Date().toISOString(),
      plannerVersion: board.plannerVersion,
      itemGoalSnapshots,
      monthlySteps: board.monthlySteps.map((s) => ({
        ...s,
        ...(s.editedFields ? { editedFields: [...s.editedFields] } : {}),
      })),
      ...(board.dismissedStageKeys ? { dismissedStageKeys: [...board.dismissedStageKeys] } : {}),
    };
    const record: LegacyPlanBackupRecord = {
      ...base,
      integrityHash: computeBackupIntegrityHash(base),
    };

    await backing.set(key, record);

    // Fresh read-back + structural & integrity hash verification (never string length alone!)
    const readBack = await backing.get(key);
    const verified = validateBackupRecord(readBack, board.id);
    if (
      !verified ||
      verified.integrityHash !== record.integrityHash ||
      verified.monthlySteps.length !== record.monthlySteps.length ||
      verified.itemGoalSnapshots.length !== record.itemGoalSnapshots.length
    ) {
      return { ok: false, existed: false, error: 'BACKUP_VERIFY_MISMATCH' };
    }
    return { ok: true, existed: false, record: verified };
  } catch (err) {
    return {
      ok: false,
      existed: false,
      error: err instanceof Error ? err.message : 'BACKUP_WRITE_FAILED',
    };
  }
}

export async function loadLegacyPlanBackup(
  boardId: string,
  store?: LegacyBackupStore
): Promise<LegacyPlanBackupRecord | null> {
  const backing = store ?? createIdbLegacyBackupStore();
  try {
    const raw = await backing.get(legacyPlanBackupIdbKey(boardId));
    const valid = validateBackupRecord(raw, boardId);
    if (valid) return valid;
  } catch {
    // Fall through to legacy localStorage lookup only when default store is used
  }

  // Backward-compatible read for any pre-hardening localStorage backup
  if (!store) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const lsRaw = window.localStorage.getItem(legacyPlanBackupLsKey(boardId));
        if (lsRaw) {
          return validateBackupRecord(JSON.parse(lsRaw), boardId);
        }
      }
    } catch {
      // Ignore malformed legacy localStorage entry
    }
  }
  return null;
}

export async function hasLegacyPlanBackup(
  boardId: string,
  store?: LegacyBackupStore
): Promise<boolean> {
  return (await loadLegacyPlanBackup(boardId, store)) !== null;
}

export async function deleteLegacyPlanBackup(
  boardId: string,
  store?: LegacyBackupStore
): Promise<{ ok: boolean; error?: string }> {
  const backing = store ?? createIdbLegacyBackupStore();
  try {
    await backing.delete(legacyPlanBackupIdbKey(boardId));
    if (!store && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(legacyPlanBackupLsKey(boardId));
    }
    const stillPresent = await backing.get(legacyPlanBackupIdbKey(boardId));
    if (stillPresent) {
      return { ok: false, error: 'BACKUP_DELETE_VERIFY_FAILED' };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'BACKUP_DELETE_FAILED' };
  }
}

export async function clearAllLegacyPlanBackups(
  store?: LegacyBackupStore
): Promise<{ ok: boolean; error?: string }> {
  const backing = store ?? createIdbLegacyBackupStore();
  try {
    const allKeys = await backing.keys();
    const backupKeys = allKeys.filter((k) => k.startsWith(LEGACY_PLAN_BACKUP_IDB_PREFIX));
    for (const k of backupKeys) {
      await backing.delete(k);
    }
    if (!store) {
      const lsRes = removeAllLocalStorageLegacyBackups();
      if (!lsRes.ok) return lsRes;
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'BACKUP_CLEAR_ALL_FAILED' };
  }
}



