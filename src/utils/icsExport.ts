import type { BoardItem, Language, MonthlyActionStep, TimeCapsuleLetter } from '../types/board';
import type { DailySkySnapshot } from './astronomy';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function isRealIsoCalendarDate(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !ISO_DATE_RE.test(raw)) return false;
  const [y, m, day] = raw.split('-').map(Number);
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === day;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// Account-neutral Google Calendar Import page (avoids forcing /u/0/ on multi-account users)
export const GOOGLE_CALENDAR_IMPORT_URL =
  'https://calendar.google.com/calendar/r/settings/export';

export interface CalendarEventPayload {
  title: string;
  dateIso: string; // YYYY-MM-DD
  description: string;
}

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatIcsDate(dateIso: string): string {
  return dateIso.replace(/-/g, '');
}

function nextDayIso(dateIso: string): string {
  if (!isRealIsoCalendarDate(dateIso)) return '2028-01-02';
  const [y, m, day] = dateIso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, day));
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

/**
 * RFC 5545 Section 3.1: Content lines MUST NOT exceed 75 octets (UTF-8 bytes) excluding CRLF.
 * Continuation lines begin with a single linear white-space character (' ').
 * Splits strictly on Unicode code-point boundaries so multi-byte Turkish & emoji UTF-8 sequences never tear!
 */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > limit && current.length > 0) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
      limit = 74; // Continuation lines start with 1 space octet (' '), leaving 74 octets
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.join('\r\n ');
}

function serializeIcsLines(lines: string[]): string {
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

function sanitizeUid(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 80);
}

function safeDateOrFallback(dateIso: string, fallback = '2027-01-01'): string {
  return isRealIsoCalendarDate(dateIso) ? dateIso : fallback;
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

/** Builds a direct 1-click Outlook.com Web all-day event link */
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
        ? 'Mühürlediğin gelecek mektubunu açma günü geldi. MINE stüdyonu aç, gerçekleşen hedeflerini kutla ve şifresiz balmumu mührü kır.'
        : 'Today is the unlock day for your sealed letter in MINE. Open your board, celebrate what came true, and break the wax seal in one click.',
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
  const todayIso = toLocalIsoDate(new Date());

  const skyEvent: CalendarEventPayload | null =
    sky?.nextNewMoonDate && isRealIsoCalendarDate(sky.nextNewMoonDate)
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
 * Generates an RFC 5545 compliant (75-octet folded) .ics calendar file containing:
 * - Next New Moon (Intention Ritual) & Next Full Moon (Reflection Ritual)
 * - Monthly Vision Board Goal Checkpoints
 * - Optional Time Capsule Unlock Day
 */
export function buildMineCalendarIcsString(options: {
  lang: Language;
  boardTitle: string;
  year: number;
  items: BoardItem[];
  steps?: MonthlyActionStep[];
  sky?: DailySkySnapshot;
  timeCapsule?: TimeCapsuleLetter;
}): string {
  const { lang, boardTitle, year, items, steps = [], sky, timeCapsule } = options;
  const safeYear = Number.isFinite(year) ? Math.max(2020, Math.min(2100, Math.round(year))) : 2027;
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MINE Dream to Vision//Vision Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  const pushAllDayEvent = (uid: string, dateIso: string, summary: string, description: string) => {
    if (!isRealIsoCalendarDate(dateIso)) return;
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

  if (sky?.nextNewMoonDate && isRealIsoCalendarDate(sky.nextNewMoonDate)) {
    pushAllDayEvent(
      `new-moon-${sky.nextNewMoonDate}`,
      sky.nextNewMoonDate,
      lang === 'tr' ? `🌑 Yeni Ay Niyet Ritüeli — ${boardTitle}` : `🌑 New Moon Intention Ritual — ${boardTitle}`,
      lang === 'tr'
        ? 'MINE panona göz at, yeni ay niyetini belirle ve bu ayın ilk küçük adımını seç.'
        : 'Spend 3 calm minutes reviewing your MINE vision board and set your New Moon intention.'
    );
  }

  if (sky?.nextFullMoonDate && isRealIsoCalendarDate(sky.nextFullMoonDate)) {
    pushAllDayEvent(
      `full-moon-${sky.nextFullMoonDate}`,
      sky.nextFullMoonDate,
      lang === 'tr' ? `🌕 Dolunay Değerlendirme — ${boardTitle}` : `🌕 Full Moon Reflection — ${boardTitle}`,
      lang === 'tr'
        ? 'Gerçekleşen hedeflerine MINE üzerinde GERÇEKLEŞTİ mührü bas ve ilerlemeni kutla.'
        : 'Celebrate your progress and stamp ACHIEVED on completed goals inside MINE.'
    );
  }

  if (timeCapsule?.unlockDate && isRealIsoCalendarDate(timeCapsule.unlockDate)) {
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

  // Export open Monthly Action Plan steps grouped cleanly on the 5th of each month (never skipped!)
  const openSteps = steps.filter((s) => !s.completed && s.title.trim());
  for (const step of openSteps) {
    const m = String(Math.max(1, Math.min(12, step.month || 1))).padStart(2, '0');
    const dateIso = `${safeYear}-${m}-05`;
    pushAllDayEvent(
      `step-${step.id}`,
      dateIso,
      lang === 'tr' ? `✓ MINE Adım: ${step.title}` : `✓ MINE Step: ${step.title}`,
      lang === 'tr'
        ? `${boardTitle} · Aylık Eylem Planı adımı.`
        : `${boardTitle} · Monthly Action Plan step.`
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
  return serializeIcsLines(lines);
}

export function downloadMineCalendarIcs(options: {
  lang: Language;
  boardTitle: string;
  year: number;
  items: BoardItem[];
  steps?: MonthlyActionStep[];
  sky?: DailySkySnapshot;
  timeCapsule?: TimeCapsuleLetter;
}): void {
  const safeYear = Number.isFinite(options.year)
    ? Math.max(2020, Math.min(2100, Math.round(options.year)))
    : 2027;
  const icsText = buildMineCalendarIcsString(options);
  const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' });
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

  const blob = new Blob([serializeIcsLines(lines)], { type: 'text/calendar;charset=utf-8' });
  triggerBlobDownload(blob, `MINE-TimeCapsule-${ev.dateIso}.ics`);
}

export interface RitualCalendarOptions {
  lang: Language;
  boardTitle: string;
  frequency: 'daily' | 'weekly' | 'lunar_monthly';
  time: string; // HH:MM (local 24h)
  summary: string;
  description: string;
  appUrl?: string;
  sky?: DailySkySnapshot;
  startDateIso?: string; // Optional override for deterministic unit testing
}

function normalizeRitualTime(time: string): { hh: number; mm: number; hhStr: string; mmStr: string } {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((time || '').trim());
  const hh = m ? Number(m[1]) : 8;
  const mm = m ? Number(m[2]) : 30;
  return {
    hh,
    mm,
    hhStr: String(hh).padStart(2, '0'),
    mmStr: String(mm).padStart(2, '0'),
  };
}

function addMinutesToTime(
  hh: number,
  mm: number,
  addMin: number
): { hhStr: string; mmStr: string; dayOffset: number } {
  const raw = hh * 60 + mm + addMin;
  const dayOffset = Math.floor(raw / (24 * 60));
  const rem = raw % (24 * 60);
  return {
    hhStr: String(Math.floor(rem / 60)).padStart(2, '0'),
    mmStr: String(rem % 60).padStart(2, '0'),
    dayOffset,
  };
}

/**
 * RFC 5545 Section 3.8.5.3: Align DTSTART to the first date on or after `baseIso`
 * that actually satisfies the RRULE (Sunday for BYDAY=SU, 1st of month for BYMONTHDAY=1)
 * so Apple Calendar & Outlook never synthesize an extra mismatched first instance.
 */
function alignRitualStartDate(
  baseIso: string,
  frequency: RitualCalendarOptions['frequency']
): string {
  if (!isRealIsoCalendarDate(baseIso)) return baseIso;
  const [y, m, day] = baseIso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, day));
  if (frequency === 'weekly') {
    const dow = d.getUTCDay(); // 0 = Sunday
    if (dow !== 0) {
      d.setUTCDate(d.getUTCDate() + (7 - dow));
    }
    return d.toISOString().slice(0, 10);
  }
  if (frequency === 'lunar_monthly') {
    if (day !== 1) {
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + 1);
    }
    return d.toISOString().slice(0, 10);
  }
  return baseIso;
}

function getRitualRrule(frequency: RitualCalendarOptions['frequency']): string {
  switch (frequency) {
    case 'weekly':
      return 'FREQ=WEEKLY;BYDAY=SU;COUNT=52';
    case 'lunar_monthly':
      return 'FREQ=MONTHLY;BYMONTHDAY=1;COUNT=12';
    case 'daily':
    default:
      return 'FREQ=DAILY;COUNT=365';
  }
}

/**
 * Generates an RFC 5545 folded `.ics` string for recurring lock-screen Vision Ritual alarms
 * (Apple Calendar, iOS, macOS, Outlook, Google import) with aligned `DTSTART` + `RRULE` + `BEGIN:VALARM`.
 */
export function generateRitualRecurringIcs(options: RitualCalendarOptions): string {
  const { lang, boardTitle, frequency, time, summary, description, appUrl, sky, startDateIso } = options;
  const rawStartIso =
    startDateIso && isRealIsoCalendarDate(startDateIso) ? startDateIso : toLocalIsoDate(new Date());
  const startIso = alignRitualStartDate(rawStartIso, frequency);
  const { hh, mm, hhStr, mmStr } = normalizeRitualTime(time);
  const endT = addMinutesToTime(hh, mm, 15);
  const endIso = endT.dayOffset > 0 ? nextDayIso(startIso) : startIso;
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const rrule = getRitualRrule(frequency);

  const safeUrl =
    appUrl && /^https:\/\/[^\s]+$/i.test(appUrl.trim()) ? appUrl.trim().slice(0, 300) : '';
  const fullDesc = safeUrl ? `${description}\n\n${safeUrl}` : description;

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MINE Dream to Vision//Vision Ritual Alarm//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:mine-ritual-${frequency}-${sanitizeUid(boardTitle)}-${hhStr}${mmStr}@mine-dream-to-vision`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${formatIcsDate(startIso)}T${hhStr}${mmStr}00`,
    `DTEND:${formatIcsDate(endIso)}T${endT.hhStr}${endT.mmStr}00`,
    `RRULE:${rrule}`,
    `SUMMARY:${escapeIcs(summary)}`,
    `DESCRIPTION:${escapeIcs(fullDesc)}`,
  ];
  if (safeUrl) {
    lines.push(`URL:${safeUrl}`);
  }
  lines.push(
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcs(summary)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT'
  );

  // In Lunar & Monthly mode, also include exact upcoming New Moon & Full Moon timed alarms
  if (frequency === 'lunar_monthly' && sky) {
    const pushLunarAlarm = (uid: string, dateIso: string | undefined, title: string, desc: string) => {
      if (!dateIso || !isRealIsoCalendarDate(dateIso)) return;
      const lunarEndIso = endT.dayOffset > 0 ? nextDayIso(dateIso) : dateIso;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${sanitizeUid(uid)}@mine-dream-to-vision`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART:${formatIcsDate(dateIso)}T${hhStr}${mmStr}00`,
        `DTEND:${formatIcsDate(lunarEndIso)}T${endT.hhStr}${endT.mmStr}00`,
        `SUMMARY:${escapeIcs(title)}`,
        `DESCRIPTION:${escapeIcs(desc)}`,
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcs(title)}`,
        'TRIGGER:PT0M',
        'END:VALARM',
        'END:VEVENT'
      );
    };

    pushLunarAlarm(
      `ritual-new-moon-${sky.nextNewMoonDate}`,
      sky.nextNewMoonDate,
      lang === 'tr' ? `🌑 Yeni Ay Niyet Ritüeli — ${boardTitle}` : `🌑 New Moon Intention Ritual — ${boardTitle}`,
      fullDesc
    );
    pushLunarAlarm(
      `ritual-full-moon-${sky.nextFullMoonDate}`,
      sky.nextFullMoonDate,
      lang === 'tr' ? `🌕 Dolunay Kutlama & Mühür — ${boardTitle}` : `🌕 Full Moon Reflection & Stamp — ${boardTitle}`,
      fullDesc
    );
  }

  lines.push('END:VCALENDAR');
  return serializeIcsLines(lines);
}

/** Downloads the recurring Vision Ritual `.ics` file for Apple Calendar / iOS / Outlook */
export function downloadRitualRecurringIcs(options: RitualCalendarOptions): void {
  const ics = generateRitualRecurringIcs(options);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  triggerBlobDownload(blob, `MINE-Vision-Ritual-${options.frequency}.ics`);
}

/** Builds a 1-click Google Calendar recurring reminder template URL with aligned DTSTART & RRULE */
export function buildGoogleCalendarRitualUrl(options: RitualCalendarOptions): string {
  const rawStartIso =
    options.startDateIso && isRealIsoCalendarDate(options.startDateIso)
      ? options.startDateIso
      : toLocalIsoDate(new Date());
  const startIso = alignRitualStartDate(rawStartIso, options.frequency);
  const { hh, mm, hhStr, mmStr } = normalizeRitualTime(options.time);
  const endT = addMinutesToTime(hh, mm, 15);
  const endIso = endT.dayOffset > 0 ? nextDayIso(startIso) : startIso;
  const rrule = getRitualRrule(options.frequency);
  const safeUrl =
    options.appUrl && /^https:\/\/[^\s]+$/i.test(options.appUrl.trim()) ? options.appUrl.trim() : '';
  const details = safeUrl ? `${options.description}\n\n${safeUrl}` : options.description;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: options.summary,
    dates: `${formatIcsDate(startIso)}T${hhStr}${mmStr}00/${formatIcsDate(endIso)}T${endT.hhStr}${endT.mmStr}00`,
    recur: `RRULE:${rrule}`,
    details,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}


