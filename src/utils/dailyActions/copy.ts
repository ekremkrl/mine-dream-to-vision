import type { Language } from '../../types/board.ts';
import { catalog } from './catalog.ts';
import { ACTION_META } from './actionMeta.ts';

export type CatalogAction = (typeof catalog)[number];

const EMPTY_BOARD_TEXT = {
  tr: {
    micro: 'Bu yıl daha çok yaşamak istediğin bir duyguyu seç.',
    m5: 'Bu yıl hayatında daha çok yer vermek istediğin bir şeyi yaz.',
    m10: 'Bu yıl yaşamak istediğin üç anı yaz. İçlerinden birini seç.',
    m15: 'Bu yıl yaşamak istediğin bir anı seç. Onu hatırlatacak bir fotoğraf bul.',
  },
  en: {
    micro: 'Pick one feeling you’d like more of this year.',
    m5: 'Write down one thing you want more of this year.',
    m10: 'Write down three moments you want to experience this year. Pick one.',
    m15: 'Choose a moment you want to experience this year. Find a photo that captures it.',
  },
} as const;

/**
 * Resolves the exact action copy for any valid minute 1..180 and language TR/EN.
 * - 1..4: micro copy from MINE_Focus_Actions.tsv
 * - 5, 10, 15: exact existing 540 catalog texts verbatim (zero regex mutation)
 * - 6..9, 11..14, 16..180: custom copy if defined, otherwise 5 / 10 / 15 tier respectively.
 */
export function resolveActionText(
  action: CatalogAction,
  minutes: number,
  lang: Language,
): string {
  const safeMin = Number.isInteger(minutes) ? Math.max(1, Math.min(180, minutes)) : 10;
  const meta = ACTION_META[action.action_id];

  if (safeMin <= 4) {
    if (meta) return lang === 'tr' ? meta.micro_tr : meta.micro_en;
    return lang === 'tr' ? action.tr_5 : action.en_5;
  }
  if (safeMin === 5) return lang === 'tr' ? action.tr_5 : action.en_5;
  if (safeMin === 10) return lang === 'tr' ? action.tr_10 : action.en_10;
  if (safeMin === 15) return lang === 'tr' ? action.tr_15 : action.en_15;

  const custom = meta ? (lang === 'tr' ? meta.custom_tr : meta.custom_en) : null;
  if (custom) return custom;

  if (safeMin <= 9) return lang === 'tr' ? action.tr_5 : action.en_5;
  if (safeMin <= 14) return lang === 'tr' ? action.tr_10 : action.en_10;
  return lang === 'tr' ? action.tr_15 : action.en_15;
}

export function resolveEmptyBoardText(minutes: number, lang: Language): string {
  const safeMin = Number.isInteger(minutes) ? Math.max(1, Math.min(180, minutes)) : 10;
  const bucket = EMPTY_BOARD_TEXT[lang];
  if (safeMin <= 4) return bucket.micro;
  if (safeMin <= 9) return bucket.m5;
  if (safeMin <= 14) return bucket.m10;
  return bucket.m15;
}

/**
 * Extracts explicit duration in minutes if a manual step title mentions a time commitment
 * (e.g. "60 dk derin çalışma" -> 60, "2 saat" -> 120, "30 min" -> 30).
 * Returns null if no explicit duration is stated.
 */
export function extractExplicitDurationMinutes(title: string): number | null {
  if (!title) return null;
  const hourMatch = title.match(/\b(\d+(?:[.,]\d+)?)\s*(saat|hours?|hrs?)\b/i);
  if (hourMatch) {
    const val = Number(hourMatch[1].replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 60);
  }
  const minMatch = title.match(/\b(\d+)\s*(dk|dakika|mins?|minutes?)\b/i);
  if (minMatch) {
    const val = Number(minMatch[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  return null;
}

export function isPartialForStepTitle(stepTitle: string, sessionMinutes: number): boolean {
  const explicit = extractExplicitDurationMinutes(stepTitle);
  if (explicit === null) return false;
  return sessionMinutes < explicit;
}
