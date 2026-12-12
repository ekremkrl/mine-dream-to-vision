import type {
  BoardItem,
  BoardState,
  GoalCategory,
  Language,
  RitualFrequency,
  VisionRitualState,
} from '../types/board';
import type { DailySkySnapshot } from './astronomy';

export const DEFAULT_RITUAL_STATE: VisionRitualState = {
  enabled: false,
  frequency: 'daily',
  time: '08:30',
  checkedInDates: [],
};

export interface RitualStreakSummary {
  currentStreak: number;
  longestStreak: number;
  checkedInToday: boolean;
  totalCheckIns: number;
}

export interface FatigueBrakeEvaluation {
  shouldStepDown: boolean;
  missedDays: number;
  suggestedFrequency: RitualFrequency;
}

export interface DailyFocusCard {
  item: BoardItem | null;
  title: string;
  why?: string;
  category?: GoalCategory;
  targetMonth?: number;
  imageSrc?: string;
  mantra?: string;
  skyNote?: string;
  achieved: boolean;
}

export interface RitualNotificationCopy {
  title: string;
  body: string;
  tag: string;
}

export interface RitualDayDot {
  dateIso: string;
  dayShort: string;
  completed: boolean;
  isToday: boolean;
}

export function getLocalTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidRitualTime(time: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time.trim());
}

function isoDateToDayIndex(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return Math.floor(dt.getTime() / 86_400_000);
}

function dayIndexToIso(dayIdx: number): string {
  return new Date(dayIdx * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Computes exact local calendar-day streak without falsely resetting to 0 before today's check-in:
 * if checked in today -> counts backward from today;
 * else if checked in yesterday -> counts backward from yesterday (streak still alive today!).
 */
export function computeRitualStreak(
  checkedInDates: string[],
  todayIso: string = getLocalTodayIso()
): RitualStreakSummary {
  const todayIdx = isoDateToDayIndex(todayIso);
  if (todayIdx === null) {
    return { currentStreak: 0, longestStreak: 0, checkedInToday: false, totalCheckIns: 0 };
  }

  const uniqueDayIndices = Array.from(
    new Set(
      checkedInDates
        .map((d) => isoDateToDayIndex(d))
        .filter((idx): idx is number => idx !== null && idx <= todayIdx)
    )
  ).sort((a, b) => a - b);

  const daySet = new Set(uniqueDayIndices);
  const checkedInToday = daySet.has(todayIdx);

  // Current active streak (today or alive via yesterday)
  let currentStreak = 0;
  let cursor = checkedInToday ? todayIdx : daySet.has(todayIdx - 1) ? todayIdx - 1 : -1;
  while (cursor >= 0 && daySet.has(cursor)) {
    currentStreak++;
    cursor--;
  }

  // Longest historical consecutive run
  let longestStreak = 0;
  let run = 0;
  let prev = -999999;
  for (const idx of uniqueDayIndices) {
    if (idx === prev + 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prev = idx;
  }

  return {
    currentStreak,
    longestStreak,
    checkedInToday,
    totalCheckIns: uniqueDayIndices.length,
  };
}

/** Records today's 15-second focus check-in idempotently (capped at latest 365 days) */
export function recordRitualCheckIn(
  ritual: VisionRitualState | undefined,
  todayIso: string = getLocalTodayIso()
): VisionRitualState {
  const base: VisionRitualState = {
    ...DEFAULT_RITUAL_STATE,
    ...(ritual || {}),
    checkedInDates: Array.isArray(ritual?.checkedInDates) ? [...ritual.checkedInDates] : [],
  };

  if (!base.checkedInDates.includes(todayIso)) {
    base.checkedInDates.push(todayIso);
    base.checkedInDates.sort();
    if (base.checkedInDates.length > 365) {
      base.checkedInDates = base.checkedInDates.slice(-365);
    }
  }

  base.lastActiveDate = todayIso;
  base.fatigueAutoStepped = false;
  return base;
}

/**
 * Smart Anti-Annoyance Fatigue Brake:
 * If the user enabled Daily reminders but hasn't checked in for 3+ consecutive days,
 * gently recommends stepping down to Weekly (Sunday) so MINE stays calm & welcome — never spammy.
 */
export function evaluateFatigueBrake(
  ritual: VisionRitualState | undefined,
  todayIso: string = getLocalTodayIso()
): FatigueBrakeEvaluation {
  if (!ritual || !ritual.enabled || ritual.frequency !== 'daily') {
    return { shouldStepDown: false, missedDays: 0, suggestedFrequency: ritual?.frequency || 'daily' };
  }

  const todayIdx = isoDateToDayIndex(todayIso);
  if (todayIdx === null) {
    return { shouldStepDown: false, missedDays: 0, suggestedFrequency: 'daily' };
  }

  const sortedDates = [...(ritual.checkedInDates || [])].sort();
  const anchorIso = ritual.lastActiveDate || sortedDates[sortedDates.length - 1];
  if (!anchorIso) {
    return { shouldStepDown: false, missedDays: 0, suggestedFrequency: 'daily' };
  }
  const anchorIdx = isoDateToDayIndex(anchorIso);
  if (anchorIdx === null) {
    return { shouldStepDown: false, missedDays: 0, suggestedFrequency: 'daily' };
  }

  const missedDays = Math.max(0, todayIdx - anchorIdx);
  if (missedDays >= 3) {
    return {
      shouldStepDown: true,
      missedDays,
      suggestedFrequency: 'weekly',
    };
  }
  return { shouldStepDown: false, missedDays, suggestedFrequency: 'daily' };
}

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministically picks 1 concrete visual/goal from the user's OWN board for today's 15s focus ritual
 * (preferring unachieved goal-tagged visuals, enriched with today's Sky alignment if enabled).
 */
export function pickDailyFocus(
  state: BoardState,
  lang: Language,
  todayIso: string = getLocalTodayIso(),
  sky?: DailySkySnapshot
): DailyFocusCard {
  const photos = state.items.filter((i) => i.type === 'image' && i.src && !i.isSticker && !i.isSelfPortrait);
  const taggedActive = photos.filter((i) => !i.achieved && (i.goalTitle || i.caption));
  const anyActive = photos.filter((i) => !i.achieved);
  const pool = taggedActive.length > 0 ? taggedActive : anyActive.length > 0 ? anyActive : photos;

  const SIGN_NAMES: Record<string, { tr: string; en: string }> = {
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
  const moonSignLabel = sky ? SIGN_NAMES[sky.moon.sign]?.[lang] || sky.moon.sign : '';

  const skyNote =
    state.astro.enabled && sky
      ? lang === 'tr'
        ? `🌙 ${sky.moonPhaseNameTr} · Ay ${moonSignLabel}`
        : `🌙 ${sky.moonPhaseNameEn} · Moon in ${moonSignLabel}`
      : undefined;

  if (pool.length === 0) {
    return {
      item: null,
      title:
        state.personalMantra ||
        (lang === 'tr'
          ? `${state.year} vizyonun için ilk fotoğrafını panona ekle`
          : `Add your first visual to anchor your ${state.year} vision`),
      why:
        lang === 'tr'
          ? 'Panondaki her görsele bir hedef başlığı eklediğinde sabah odağın otomatik olarak senin hedeflerinden seçilir.'
          : 'Tag any visual on your board with a goal title so your daily focus pulls straight from your own dreams.',
      mantra: state.personalMantra,
      skyNote,
      achieved: false,
    };
  }

  const idx = deterministicHash(`${todayIso}:${state.id}`) % pool.length;
  const chosen = pool[idx];

  return {
    item: chosen,
    title:
      chosen.goalTitle ||
      chosen.caption ||
      (lang === 'tr' ? `${state.title} · Günün Vizyon Karesi` : `${state.title} · Today’s Vision Frame`),
    why:
      chosen.goalWhy ||
      (lang === 'tr'
        ? '15 saniye dur, bu karenin hayatında gerçekleşmiş halini hisset ve bugün tek bir küçük adım at.'
        : 'Pause for 15 seconds, picture this frame already real in your life, and take one tiny move today.'),
    category: chosen.goalCategory,
    targetMonth: chosen.targetMonth,
    imageSrc: chosen.src,
    mantra: state.personalMantra,
    skyNote,
    achieved: Boolean(chosen.achieved),
  };
}

/** Builds personalized (non-generic) notification title & body from the user's OWN board & mantra */
export function buildRitualNotificationCopy(
  state: BoardState,
  lang: Language,
  todayIso: string = getLocalTodayIso(),
  sky?: DailySkySnapshot
): RitualNotificationCopy {
  const focus = pickDailyFocus(state, lang, todayIso, sky);
  const mantraPart = state.personalMantra ? ` “${state.personalMantra}”` : '';

  if (lang === 'tr') {
    const title = focus.item
      ? `☀️ Bugünün Odağı: ${focus.title}`
      : `✦ MINE · ${state.title} Sabah Niyeti`;
    const body = focus.item
      ? `${focus.why || '15 sn gözünde canlandır ve bugün tek küçük adım at.'}${mantraPart}`.slice(0, 170)
      : `Panona 15 saniye göz at ve ${state.year} ritmini tazele.${mantraPart}`.slice(0, 170);
    return { title, body, tag: `mine-ritual-${state.id}` };
  }

  const title = focus.item
    ? `☀️ Today’s Focus: ${focus.title}`
    : `✦ MINE · ${state.title} Morning Focus`;
  const body = focus.item
    ? `${focus.why || 'Take 15 seconds to visualize this and make one small move today.'}${mantraPart}`.slice(0, 170)
    : `Spend 15 calm seconds with your ${state.year} board.${mantraPart}`.slice(0, 170);
  return { title, body, tag: `mine-ritual-${state.id}` };
}

/** Returns the last 7 local calendar days for the compact streak tracker UI */
export function getLast7DaysActivity(
  checkedInDates: string[],
  lang: Language,
  todayIso: string = getLocalTodayIso()
): RitualDayDot[] {
  const todayIdx = isoDateToDayIndex(todayIso);
  if (todayIdx === null) return [];

  const set = new Set(checkedInDates);
  const labelsTr = ['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'];
  const labelsEn = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const labels = lang === 'tr' ? labelsTr : labelsEn;

  const out: RitualDayDot[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const idx = todayIdx - offset;
    const iso = dayIndexToIso(idx);
    const [y, m, d] = iso.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    out.push({
      dateIso: iso,
      dayShort: labels[dow],
      completed: set.has(iso),
      isToday: offset === 0,
    });
  }
  return out;
}

export type NotificationDispatchResult =
  | 'native_scheduled'
  | 'web_sent'
  | 'permission_denied'
  | 'unsupported';

interface CapacitorLocalNotificationsLike {
  requestPermissions?: () => Promise<{ display: string }>;
  schedule?: (opts: {
    notifications: Array<{
      id: number;
      title: string;
      body: string;
      schedule: { on: { hour: number; minute: number; weekday?: number; day?: number }; repeats: boolean };
    }>;
  }) => Promise<void>;
}

/**
 * Unified notification adapter:
 * - When wrapped inside Capacitor (iOS / Android App Store build), automatically schedules
 *   true offline OS LocalNotifications at zero server cost!
 * - On Web browsers with Notification API, requests permission and fires an instant live preview
 *   notification so the user experiences their personalized morning alert immediately.
 */
export async function dispatchRitualNotificationPreviewOrNative(
  ritual: VisionRitualState,
  copy: RitualNotificationCopy
): Promise<NotificationDispatchResult> {
  if (typeof window === 'undefined') return 'unsupported';

  const cap = (
    window as unknown as {
      Capacitor?: { Plugins?: { LocalNotifications?: CapacitorLocalNotificationsLike } };
    }
  ).Capacitor;

  const nativePlugin = cap?.Plugins?.LocalNotifications;
  if (nativePlugin?.schedule) {
    try {
      const perm = nativePlugin.requestPermissions
        ? await nativePlugin.requestPermissions()
        : { display: 'granted' };
      if (perm.display !== 'granted') return 'permission_denied';

      const [hh, mm] = (isValidRitualTime(ritual.time) ? ritual.time : '08:30').split(':').map(Number);
      const onSchedule: { hour: number; minute: number; weekday?: number; day?: number } = {
        hour: hh,
        minute: mm,
      };
      if (ritual.frequency === 'weekly') onSchedule.weekday = 1; // Sunday
      if (ritual.frequency === 'lunar_monthly') onSchedule.day = 1; // 1st of month

      await nativePlugin.schedule({
        notifications: [
          {
            id: 202701,
            title: copy.title,
            body: copy.body,
            schedule: { on: onSchedule, repeats: true },
          },
        ],
      });
      return 'native_scheduled';
    } catch {
      return 'unsupported';
    }
  }

  if (typeof Notification === 'undefined') return 'unsupported';

  try {
    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
    }
    if (perm !== 'granted') return 'permission_denied';

    new Notification(copy.title, {
      body: copy.body,
      tag: copy.tag,
      icon: './icon-192.png',
    });
    return 'web_sent';
  } catch {
    return 'unsupported';
  }
}
