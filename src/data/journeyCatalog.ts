/** Approved TR copy + natural EN copy for "2027'ye 7 Kapı / 7 Days to Dream". Content only. */
import type { Language } from '../types/board.ts';
import type { DoorType } from '../utils/journey/engine.ts';

type Copy = { tr: string; en: string };

export interface DoorCopy {
  type: DoorType;
  dateTr: string;
  dateEn: string;
  title: Copy;
  prompt: Copy;
}

export const JOURNEY_NAME: Copy = { tr: "2027'ye 7 Kapı", en: '7 Days to Dream' };
export const JOURNEY_TAGLINE: Copy = {
  tr: 'Her gün bir kapı. Hayallerine yakın hissetmek için küçük, sakin anlar.',
  en: 'One door a day. Small, calm moments to feel close to your dreams.',
};

export const DOOR_COPY: readonly DoorCopy[] = [
  {
    type: 'carry',
    dateTr: '25 Aralık',
    dateEn: 'Dec 25',
    title: { tr: 'Yanında Kalanlar', en: 'What We Carry' },
    prompt: {
      tr: "2026'dan 2027'ye yanında taşımak istediğin şey ne?",
      en: 'What would you like to carry with you from 2026 into 2027?',
    },
  },
  {
    type: 'imagine',
    dateTr: '26 Aralık',
    dateEn: 'Dec 26',
    title: { tr: 'Hayalindeki Hayat', en: 'The Life You Imagine' },
    prompt: {
      tr: "2027'de sıradan bir günün nasıl hissettirsin?",
      en: 'How would you like an ordinary day in 2027 to feel?',
    },
  },
  {
    type: 'moment',
    dateTr: '27 Aralık',
    dateEn: 'Dec 27',
    title: { tr: 'Kendine Bir An', en: 'A Moment for Yourself' },
    prompt: {
      tr: 'Sevdiğin sesleri seç, birkaç dakika kendinle kal. Meditasyon isteğe bağlı.',
      en: 'Pick the sounds you love and stay with yourself for a few minutes. Meditation is optional.',
    },
  },
  {
    type: 'sky',
    dateTr: '28 Aralık',
    dateEn: 'Dec 28',
    title: { tr: 'Gökyüzünden İlham', en: 'Inspired by the Sky' },
    prompt: {
      tr: 'Bugünün gökyüzü sana hangi cümleyi fısıldıyor?',
      en: 'What line does today’s sky whisper to you?',
    },
  },
  {
    type: 'beginning',
    dateTr: '29 Aralık',
    dateEn: 'Dec 29',
    title: { tr: 'Küçük Bir Başlangıç', en: 'A Small Beginning' },
    prompt: {
      tr: 'Bir hayalini seç. Ocak ayı için tek bir küçük adım yeter.',
      en: 'Pick one dream. A single small step for January is enough.',
    },
  },
  {
    type: 'future',
    dateTr: '30 Aralık',
    dateEn: 'Dec 30',
    title: { tr: 'Gelecekteki Sen', en: 'Dear Future Me' },
    prompt: {
      tr: '2027 sonunda açılacak bir mektup yaz. Sadece sen okuyacaksın.',
      en: 'Write a letter that opens at the end of 2027. Only you will read it.',
    },
  },
  {
    type: 'finale',
    dateTr: '31 Aralık',
    dateEn: 'Dec 31',
    title: { tr: "Senin 2027'n", en: 'Your 2027' },
    prompt: {
      tr: "2027'ni tek bir cümleyle anlat.",
      en: 'Describe your 2027 in a single sentence.',
    },
  },
];

export const IMAGINE_THEMES: readonly { key: string; tr: string; en: string }[] = [
  { key: 'peace', tr: 'Huzur', en: 'Peace' },
  { key: 'freedom', tr: 'Özgürlük', en: 'Freedom' },
  { key: 'love', tr: 'Sevgi', en: 'Love' },
  { key: 'create', tr: 'Üretmek', en: 'Creating' },
  { key: 'self', tr: 'Kendim', en: 'Myself' },
  { key: 'abundance', tr: 'Bolluk', en: 'Abundance' },
];

export function t(c: Copy, lang: Language): string {
  return lang === 'tr' ? c.tr : c.en;
}

export const UI = {
  open: { tr: 'Kapıyı aç', en: 'Open door' },
  continue: { tr: 'Devam et', en: 'Continue' },
  revisit: { tr: 'Tekrar bak', en: 'Revisit' },
  complete: { tr: 'Tamamla', en: 'Complete' },
  skip: { tr: 'Şimdilik geç', en: 'Skip for now' },
  back: { tr: 'Kapılara dön', en: 'Back to doors' },
  close: { tr: 'Kapat', en: 'Close' },
  share: { tr: 'Paylaşım kartı', en: 'Share card' },
  addToBoard: { tr: 'Panoma da ekle (isteğe bağlı)', en: 'Also add to my board (optional)' },
  savedNote: { tr: 'Kaydedildi', en: 'Saved' },
} as const;

export const STATUS_LABEL: Record<string, Copy> = {
  locked: { tr: 'kilitli', en: 'locked' },
  today: { tr: 'bugün açık', en: 'open today' },
  past: { tr: 'açılabilir', en: 'available' },
  opened: { tr: 'açıldı', en: 'opened' },
  in_progress: { tr: 'devam ediyor', en: 'in progress' },
  completed: { tr: 'tamamlandı', en: 'completed' },
  skipped: { tr: 'geçildi', en: 'skipped' },
};
