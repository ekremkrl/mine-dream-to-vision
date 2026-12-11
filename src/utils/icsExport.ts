import type { BoardItem, Language, TimeCapsuleLetter } from '../types/board';
import type { DailySkySnapshot } from './astronomy';
import { triggerBlobDownload } from './storage';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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

/**
 * Generates an RFC 5545 .ics calendar file containing:
 * - Next New Moon (Intention Ritual) & Next Full Moon (Reflection Ritual)
 * - Monthly 2027 Vision Board Goal Checkpoints
 * - Optional Time Capsule Unlock Day
 * Works natively in Apple Calendar, Google Calendar, and Outlook ($0 cost).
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
        ? 'MINE panona 3 dakika göz at, yeni ay niyetini belirle ve bu ayın ilk küçük adımını seç.'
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
    pushAllDayEvent(
      `capsule-${timeCapsule.unlockDate}`,
      timeCapsule.unlockDate,
      lang === 'tr' ? `💌 MINE Zaman Kapsülü Açılış Günü — ${boardTitle}` : `💌 Open Your MINE Time Capsule — ${boardTitle}`,
      lang === 'tr'
        ? 'Kendine mühürlediğin mektubu açma günü geldi! MINE uygulamasını aç ve balmumu mührü kır.'
        : 'Today is the day to break the wax seal on your future-self letter inside MINE.'
    );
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
  const safeUnlockDate = isValidIsoDate(capsule.unlockDate) ? capsule.unlockDate : '2028-01-01';
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const summary =
    lang === 'tr'
      ? `💌 MINE Zaman Kapsülünü Aç — ${boardTitle}`
      : `💌 Open Your MINE Time Capsule — ${boardTitle}`;
  const desc =
    lang === 'tr'
      ? 'Mühürlediğin gelecek mektubunu açma günü geldi! MINE panonu aç, gerçekleşen hayallerini kutla ve balmumu mührü kır.'
      : 'Today is the unlock day for your sealed future-self letter in MINE. Open your board and break the wax seal!';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MINE Dream to Vision//Time Capsule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:mine-capsule-${sanitizeUid(safeUnlockDate)}@mine-dream-to-vision`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART;VALUE=DATE:${formatIcsDate(safeUnlockDate)}`,
    `DTEND;VALUE=DATE:${formatIcsDate(nextDayIso(safeUnlockDate))}`,
    `SUMMARY:${escapeIcs(summary)}`,
    `DESCRIPTION:${escapeIcs(desc)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  triggerBlobDownload(blob, `MINE-TimeCapsule-${safeUnlockDate}.ics`);
}
