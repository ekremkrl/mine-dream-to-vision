import type { BoardItem, Language, TimeCapsuleLetter } from '../types/board';
import type { DailySkySnapshot } from './astronomy';
import { triggerBlobDownload } from './storage';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const GOOGLE_CALENDAR_IMPORT_URL =
  'https://calendar.google.com/calendar/u/0/r/settings/export';

export interface CalendarEventPayload {
  title: string;
  dateIso: string; // YYYY-MM-DD
  description: string;
}

function isValidIsoDate(dateIso: string): boolean {
  if (!ISO_DATE_RE.test(dateIso)) return false;
  const d = new Date(`${dateIso}T12:00:00Z`);
  return !Number.isNaN(d.getTime());
}

function formatIcsDate(dateIso: string): string {
  return dateIso.replace(/-/g, '');
}

function nextDayIso(dateIso: string): string {
  if (!isValidIsoDate(dateIso)) return '2028-01-02';
  const d = new Date(`${dateIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Escapes RFC 5545 text fields and strips CR/LF injection sequences (\r, \n) */
function escapeIcs(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

function sanitizeUid(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 80);
}

function safeDateOrFallback(dateIso: string, fallback = '2027-01-01'): string {
  return isValidIsoDate(dateIso) ? dateIso : fallback;
}

/** Builds a direct 1-click Google Calendar all-day event link */
export function buildGoogleCalendarUrl(event: CalendarEventPayload): string {
  const start = safeDateOrFallback(event.dateIso);
  const end = nextDayIso(start);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${formatIcsDate(start)}/${formatIcsDate(end)}`,
    details: event.description,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Builds a direct 1-click Outlook.com / Microsoft 365 all-day event link */
export function buildOutlookCalendarUrl(event: CalendarEventPayload): string {
  const start = safeDateOrFallback(event.dateIso);
  const end = nextDayIso(start);
  const params = new URLSearchParams({
    rru: 'addevent',
    path: '/calendar/action/compose',
    subject: event.title,
    startdt: start,
    enddt: end,
    allday: 'true',
    body: event.description,
  });
  return `https://outlook.live.com/calendar/0/action/compose?${params.toString()}`;
}

/** Builds a direct 1-click Yahoo Calendar all-day event link */
export function buildYahooCalendarUrl(event: CalendarEventPayload): string {
  const start = safeDateOrFallback(event.dateIso);
  const end = nextDayIso(start);
  const params = new URLSearchParams({
    v: '60',
    title: event.title,
    st: formatIcsDate(start),
    et: formatIcsDate(end),
    dur: 'allday',
    desc: event.description,
  });
  return `https://calendar.yahoo.com/?${params.toString()}`;
}

/** Builds the canonical calendar event payload for a sealed Time Capsule unlock date */
export function getTimeCapsuleCalendarEvent(
  capsule: TimeCapsuleLetter,
  boardTitle: string,
  lang: Language
): CalendarEventPayload {
  const safeUnlockDate = safeDateOrFallback(capsule.unlockDate, '2028-01-01');
  return {
    dateIso: safeUnlockDate,
    title:
      lang === 'tr'
        ? `💌 MINE Zaman Kapsülünü Aç — ${boardTitle}`
        : `💌 Open Your MINE Time Capsule — ${boardTitle}`,
    description:
      lang === 'tr'
        ? 'Mühürlediğin gelecek mektubunu açma günü geldi. MINE stüdyonu aç, gerçekleşen hedeflerini kutla ve balmumu mührü kır.'
        : 'Today is the unlock day for your sealed letter in MINE. Open your board, celebrate what came true, and break the wax seal.',
  };
}

/**
 * Selects the nearest upcoming milestone (board goal checkpoint or New Moon ritual)
 * for direct 1-click Google / Outlook / Yahoo Calendar single-event links.
 */
export function getUpcomingBoardCalendarEvent(options: {
  lang: Language;
  boardTitle: string;
  year: number;
  items: BoardItem[];
  sky?: DailySkySnapshot;
  preferSky?: boolean;
}): CalendarEventPayload {
  const { lang, boardTitle, year, items, sky, preferSky } = options;
  const safeYear = Number.isFinite(year) ? Math.max(2020, Math.min(2100, Math.round(year))) : 2027;
  const todayIso = new Date().toISOString().slice(0, 10);

  const skyEvent: CalendarEventPayload | null =
    sky?.nextNewMoonDate && isValidIsoDate(sky.nextNewMoonDate)
      ? {
          dateIso: sky.nextNewMoonDate,
          title:
            lang === 'tr'
              ? `🌑 Yeni Ay Niyet Ritüeli — ${boardTitle}`
              : `🌑 New Moon Intention Ritual — ${boardTitle}`,
          description:
            lang === 'tr'
              ? 'MINE vizyon panona göz at, yeni ay niyetini belirle ve bu ayın ilk somut adımını netleştir.'
              : 'Review your MINE vision board, set your New Moon intention, and pick this month’s first concrete move.',
        }
      : null;

  const goalEvents: CalendarEventPayload[] = items
    .filter((i) => i.goalTitle && i.targetMonth)
    .map((item) => {
      const m = String(Math.max(1, Math.min(12, item.targetMonth || 1))).padStart(2, '0');
      return {
        dateIso: `${safeYear}-${m}-01`,
        title:
          lang === 'tr'
            ? `✦ MINE Hedef Kontrolü: ${item.goalTitle}`
            : `✦ MINE Goal Check-in: ${item.goalTitle}`,
        description:
          item.goalWhy ||
          (lang === 'tr'
            ? `${boardTitle} panondaki bu hedef için aylık adımlarını gözden geçir.`
            : `Review your monthly steps for this goal on your ${boardTitle} board.`),
      };
    })
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  const nextGoal = goalEvents.find((ev) => ev.dateIso >= todayIso) || goalEvents[0] || null;

  if (preferSky && skyEvent) return skyEvent;
  if (nextGoal) return nextGoal;
  if (skyEvent) return skyEvent;

  return {
    dateIso: `${safeYear}-01-01`,
    title: lang === 'tr' ? `✦ ${boardTitle} Başlangıç Günü` : `✦ ${boardTitle} Kickoff Day`,
    description:
      lang === 'tr'
        ? `${safeYear} vizyon panonu ve aylık adımlarını gözden geçir.`
        : `Review your ${safeYear} vision board and monthly roadmap.`,
  };
}

/**
 * Generates an RFC 5545 .ics calendar file containing:
 * - Next New Moon (Intention Ritual) & Next Full Moon (Reflection Ritual)
 * - Monthly Vision Board Goal Checkpoints
 * - Optional Time Capsule Unlock Day
 * Works natively in Apple Calendar, Google Calendar, Outlook, and Samsung Calendar ($0 cost).
 */
export function downloadMineCalendarIcs(options: {
  lang: Language;
  boardTitle: string;
  year: number;
  items: BoardItem[];
  sky?: DailySkySnapshot;
  timeCapsule?: TimeCapsuleLetter;
}): void {
  const { lang, boardTitle, year, items, sky, timeCapsule } = options;
  const safeYear = Number.isFinite(year) ? Math.max(2020, Math.min(2100, Math.round(year))) : 2027;
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MINE Dream to Vision//2027 Vision Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  const pushAllDayEvent = (uid: string, dateIso: string, summary: string, description: string) => {
    if (!isValidIsoDate(dateIso)) return;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${sanitizeUid(uid)}@mine-dream-to-vision`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${formatIcsDate(dateIso)}`,
      `DTEND;VALUE=DATE:${formatIcsDate(nextDayIso(dateIso))}`,
      `SUMMARY:${escapeIcs(summary)}`,
      `DESCRIPTION:${escapeIcs(description)}`,
      'END:VEVENT'
    );
  };

  if (sky?.nextNewMoonDate && isValidIsoDate(sky.nextNewMoonDate)) {
    pushAllDayEvent(
      `new-moon-${sky.nextNewMoonDate}`,
      sky.nextNewMoonDate,
      lang === 'tr' ? `🌑 Yeni Ay Niyet Ritüeli — ${boardTitle}` : `🌑 New Moon Intention Ritual — ${boardTitle}`,
      lang === 'tr'
        ? 'MINE panona göz at, yeni ay niyetini belirle ve bu ayın ilk küçük adımını seç.'
        : 'Spend 3 calm minutes reviewing your MINE vision board and set your New Moon intention.'
    );
  }

  if (sky?.nextFullMoonDate && isValidIsoDate(sky.nextFullMoonDate)) {
    pushAllDayEvent(
      `full-moon-${sky.nextFullMoonDate}`,
      sky.nextFullMoonDate,
      lang === 'tr' ? `🌕 Dolunay Değerlendirme — ${boardTitle}` : `🌕 Full Moon Reflection — ${boardTitle}`,
      lang === 'tr'
        ? 'Gerçekleşen hedeflerine MINE üzerinde GERÇEKLEŞTİ mührü bas ve ilerlemeni kutla.'
        : 'Celebrate your progress and stamp ACHIEVED on completed goals inside MINE.'
    );
  }

  if (timeCapsule?.unlockDate && isValidIsoDate(timeCapsule.unlockDate)) {
    const ev = getTimeCapsuleCalendarEvent(timeCapsule, boardTitle, lang);
    pushAllDayEvent(`capsule-${ev.dateIso}`, ev.dateIso, ev.title, ev.description);
  }

  const goalItems = items.filter((i) => i.goalTitle && i.targetMonth);
  for (const item of goalItems) {
    const m = String(Math.max(1, Math.min(12, item.targetMonth || 1))).padStart(2, '0');
    const dateIso = `${safeYear}-${m}-01`;
    pushAllDayEvent(
      `goal-${item.id}`,
      dateIso,
      lang === 'tr' ? `✦ MINE Hedef Kontrolü: ${item.goalTitle}` : `✦ MINE Goal Check-in: ${item.goalTitle}`,
      item.goalWhy
        ? item.goalWhy
        : lang === 'tr'
        ? `${boardTitle} panondaki bu hedef için bu ayki adımlarını kontrol et.`
        : `Review your monthly steps for this goal on your ${boardTitle} vision board.`
    );
  }

  if (lines.length <= 5) {
    pushAllDayEvent(
      `kickoff-${safeYear}`,
      `${safeYear}-01-01`,
      lang === 'tr' ? `✦ ${boardTitle} Başlangıç Günü` : `✦ ${boardTitle} Kickoff Day`,
      lang === 'tr'
        ? `${safeYear} Vision Board hedeflerini gözden geçir.`
        : `Review your ${safeYear} Vision Board goals.`
    );
  }

  lines.push('END:VCALENDAR');

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  triggerBlobDownload(blob, `MINE-${safeYear}-Calendar.ics`);
}

/**
 * Downloads a dedicated single-event .ics reminder for opening the user's sealed Time Capsule.
 */
export function downloadTimeCapsuleIcs(
  capsule: TimeCapsuleLetter,
  boardTitle: string,
  lang: Language
): void {
  const ev = getTimeCapsuleCalendarEvent(capsule, boardTitle, lang);
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MINE Dream to Vision//Time Capsule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:mine-capsule-${sanitizeUid(ev.dateIso)}@mine-dream-to-vision`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART;VALUE=DATE:${formatIcsDate(ev.dateIso)}`,
    `DTEND;VALUE=DATE:${formatIcsDate(nextDayIso(ev.dateIso))}`,
    `SUMMARY:${escapeIcs(ev.title)}`,
    `DESCRIPTION:${escapeIcs(ev.description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  triggerBlobDownload(blob, `MINE-TimeCapsule-${ev.dateIso}.ics`);
}
