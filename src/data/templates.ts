import type {
  BoardItem,
  BoardThemeId,
  BorderStyle,
  DecorationStyle,
  GoalCategory,
  Language,
} from '../types/board';

const UNIT_CORNERS: BoardItem['corners'] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export type BoardTemplateId =
  | 'year-2027'
  | 'reset-90'
  | 'career-founder'
  | 'summer-travel'
  | 'new-home'
  | 'couples-us';

interface TemplatePhotoSlot {
  slotKey: 'a' | 'b' | 'c' | 'd' | 'e';
  /** Either local sample path (e.g. "samples/villa.jpg") or verified Pexels numeric ID */
  source: { kind: 'local'; path: string } | { kind: 'pexels'; pexelsId: number };
  rotation: number;
  decoration: DecorationStyle;
  borderStyle: BorderStyle;
  goalTitleTr: string;
  goalTitleEn: string;
  captionTr?: string;
  captionEn?: string;
  category: GoalCategory;
  targetMonth: number;
}

export interface BoardTemplateDefinition {
  id: BoardTemplateId;
  badgeTr: string;
  badgeEn: string;
  nameTr: string;
  nameEn: string;
  boardTitleTr: string;
  boardTitleEn: string;
  periodLabelTr: string;
  periodLabelEn: string;
  headlineTr: string;
  headlineEn: string;
  mantraTr: string;
  mantraEn: string;
  themeId: BoardThemeId;
  swatch: string;
  slots: [TemplatePhotoSlot, TemplatePhotoSlot, TemplatePhotoSlot, TemplatePhotoSlot, TemplatePhotoSlot];
}

function resolveSlotSrc(source: TemplatePhotoSlot['source'], baseUrl: string): string {
  if (source.kind === 'local') {
    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    return `${cleanBase}${source.path}`;
  }
  return `https://images.pexels.com/photos/${source.pexelsId}/pexels-photo-${source.pexelsId}.jpeg?auto=compress&cs=tinysrgb&w=1920&q=90`;
}

export function getTemplateSlotThumbUrl(
  source: TemplatePhotoSlot['source'],
  baseUrl = './'
): string {
  if (source.kind === 'local') {
    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    return `${cleanBase}${source.path}`;
  }
  return `https://images.pexels.com/photos/${source.pexelsId}/pexels-photo-${source.pexelsId}.jpeg?auto=compress&cs=tinysrgb&w=360&q=78`;
}

export const BOARD_TEMPLATES: readonly BoardTemplateDefinition[] = [
  {
    id: 'year-2027',
    badgeTr: 'Yıllık',
    badgeEn: 'Yearly',
    nameTr: '2027 Yılım',
    nameEn: 'My 2027 Year',
    boardTitleTr: 'MINE 2027',
    boardTitleEn: 'MINE 2027',
    periodLabelTr: '2027',
    periodLabelEn: '2027',
    headlineTr: '2027 — Sakin, cesur ve özgür.',
    headlineEn: '2027 — Calm, bold & free.',
    mantraTr: 'Sakin bir zihinle üretiyor, özgürce yaşıyorum.',
    mantraEn: 'Creating with calm clarity and living freely.',
    themeId: 'minimalist',
    swatch: '#F4F1EA',
    slots: [
      {
        slotKey: 'a',
        source: { kind: 'local', path: 'samples/villa.jpg' },
        rotation: -3.2,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: 'Huzurlu yaşam alanı',
        goalTitleEn: 'Calm sunlit living',
        category: 'love',
        targetMonth: 7,
      },
      {
        slotKey: 'b',
        source: { kind: 'local', path: 'samples/studio.jpg' },
        rotation: -1.8,
        decoration: 'pin',
        borderStyle: 'polaroid',
        captionTr: 'Kendi işimi büyütüyorum',
        captionEn: 'Building my dream craft',
        goalTitleTr: 'Kendi yaratıcı projemi ölçeklemek',
        goalTitleEn: 'Scale my creative studio',
        category: 'career',
        targetMonth: 3,
      },
      {
        slotKey: 'c',
        source: { kind: 'local', path: 'samples/wellness.jpg' },
        rotation: 2.8,
        decoration: 'tape-corners',
        borderStyle: 'minimal',
        goalTitleTr: 'Sabah rutini ve sağlıklı beden',
        goalTitleEn: 'Morning movement & energy',
        category: 'wellness',
        targetMonth: 2,
      },
      {
        slotKey: 'd',
        source: { kind: 'local', path: 'samples/travel.jpg' },
        rotation: 3.4,
        decoration: 'none',
        borderStyle: 'polaroid',
        captionTr: 'İtalya kıyıları, Yaz 2027',
        captionEn: 'Amalfi Coast, Summer 2027',
        goalTitleTr: 'Akdeniz sahil yolculuğu',
        goalTitleEn: 'Mediterranean summer trip',
        category: 'travel',
        targetMonth: 6,
      },
      {
        slotKey: 'e',
        source: { kind: 'local', path: 'samples/freedom.jpg' },
        rotation: -2.2,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: 'Finansal özgürlük ve yatırım',
        goalTitleEn: 'Financial freedom & calm wealth',
        category: 'finance',
        targetMonth: 10,
      },
    ],
  },
  {
    id: 'reset-90',
    badgeTr: '90 Gün',
    badgeEn: '90 Days',
    nameTr: '90 Günlük Reset',
    nameEn: '90-Day Reset',
    boardTitleTr: '90 Günlük Reset',
    boardTitleEn: '90-Day Reset',
    periodLabelTr: '90 Gün',
    periodLabelEn: '90 Days',
    headlineTr: '90 Gün — Temiz düzen, net alışkanlıklar.',
    headlineEn: '90 Days — Clear routine, steady habits.',
    mantraTr: 'Her sabah küçük bir adım, 90 günde kalıcı düzen.',
    mantraEn: 'Small morning habits, lasting progress in 90 days.',
    themeId: 'soft-linen',
    swatch: '#EFECE5',
    slots: [
      {
        slotKey: 'a',
        source: { kind: 'pexels', pexelsId: 8436771 },
        rotation: -3.0,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: 'Haftada 4 gün yoga & esneklik',
        goalTitleEn: '4x weekly yoga & mobility',
        category: 'wellness',
        targetMonth: 1,
      },
      {
        slotKey: 'b',
        source: { kind: 'pexels', pexelsId: 36177121 },
        rotation: -1.6,
        decoration: 'pin',
        borderStyle: 'polaroid',
        captionTr: 'Sakin sabah ritüelim',
        captionEn: 'Slow morning ritual',
        goalTitleTr: 'Temiz beslenme & sabah kahvesi',
        goalTitleEn: 'Clean eating & slow mornings',
        category: 'wellness',
        targetMonth: 1,
      },
      {
        slotKey: 'c',
        source: { kind: 'pexels', pexelsId: 28735804 },
        rotation: 2.6,
        decoration: 'tape-corners',
        borderStyle: 'minimal',
        goalTitleTr: 'Gün doğumu park koşuları',
        goalTitleEn: 'Sunrise park runs',
        category: 'wellness',
        targetMonth: 2,
      },
      {
        slotKey: 'd',
        source: { kind: 'pexels', pexelsId: 6724446 },
        rotation: 3.1,
        decoration: 'none',
        borderStyle: 'polaroid',
        captionTr: 'Akşam bakım & dinlenme',
        captionEn: 'Evening wind-down care',
        goalTitleTr: 'Ekran detoksu & uyku düzeni',
        goalTitleEn: 'Screen detox & deep sleep',
        category: 'growth',
        targetMonth: 2,
      },
      {
        slotKey: 'e',
        source: { kind: 'pexels', pexelsId: 39325653 },
        rotation: -2.0,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: '90 günde 6 kitap bitirmek',
        goalTitleEn: 'Read 6 books in 90 days',
        category: 'growth',
        targetMonth: 3,
      },
    ],
  },
  {
    id: 'career-founder',
    badgeTr: 'Kariyer',
    badgeEn: 'Career',
    nameTr: 'Kariyer & Girişim',
    nameEn: 'Career & Founder',
    boardTitleTr: 'Kariyer & Girişim',
    boardTitleEn: 'Career & Founder',
    periodLabelTr: 'Kariyer',
    periodLabelEn: 'Career',
    headlineTr: 'Derin odak, büyük cesaret, net sonuç.',
    headlineEn: 'Deep craft, bold moves, real scale.',
    mantraTr: 'Değer üretiyorum, cesur kararlar alıyorum ve büyüyorum.',
    mantraEn: 'Building real value, deciding boldly, and scaling calmly.',
    themeId: 'travertine',
    swatch: '#E8E0D3',
    slots: [
      {
        slotKey: 'a',
        source: { kind: 'pexels', pexelsId: 36023875 },
        rotation: -2.8,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: 'Her gün 3 saat derin çalışma',
        goalTitleEn: '3 hours of deep work daily',
        category: 'career',
        targetMonth: 1,
      },
      {
        slotKey: 'b',
        source: { kind: 'pexels', pexelsId: 35779124 },
        rotation: -1.5,
        decoration: 'pin',
        borderStyle: 'polaroid',
        captionTr: 'Kendi ürünümü lansmana çıkar',
        captionEn: 'Ship my flagship launch',
        goalTitleTr: 'Kendi ürünümü veya markamı kurmak',
        goalTitleEn: 'Launch my independent product',
        category: 'career',
        targetMonth: 4,
      },
      {
        slotKey: 'c',
        source: { kind: 'pexels', pexelsId: 7383469 },
        rotation: 2.5,
        decoration: 'tape-corners',
        borderStyle: 'minimal',
        goalTitleTr: 'Sahnede konuşma & görünürlük',
        goalTitleEn: 'Keynote stage & leadership',
        category: 'career',
        targetMonth: 6,
      },
      {
        slotKey: 'd',
        source: { kind: 'pexels', pexelsId: 30812807 },
        rotation: 3.0,
        decoration: 'none',
        borderStyle: 'polaroid',
        captionTr: 'Net haftalık planlama',
        captionEn: 'Clear weekly execution',
        goalTitleTr: 'Disiplinli haftalık strateji',
        goalTitleEn: 'Disciplined weekly strategy',
        category: 'growth',
        targetMonth: 2,
      },
      {
        slotKey: 'e',
        source: { kind: 'pexels', pexelsId: 6770609 },
        rotation: -2.1,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: 'Düzenli nakit akışı & gelir artışı',
        goalTitleEn: 'Recurring revenue & cash flow',
        category: 'finance',
        targetMonth: 9,
      },
    ],
  },
  {
    id: 'summer-travel',
    badgeTr: 'Seyahat',
    badgeEn: 'Travel',
    nameTr: 'Yaz & Seyahat',
    nameEn: 'Summer & Travel',
    boardTitleTr: 'Yaz & Seyahat Rotam',
    boardTitleEn: 'Summer & Travel Atlas',
    periodLabelTr: 'Seyahat',
    periodLabelEn: 'Travel',
    headlineTr: 'Yeni şehirler, tuzlu deniz, sonsuz yaz.',
    headlineEn: 'New cities, sunlit seas, endless summer.',
    mantraTr: 'Dünyayı merakla geziyor, her durakta anı biriktiriyorum.',
    mantraEn: 'Exploring the world with curiosity and light luggage.',
    themeId: 'coastal-mist',
    swatch: '#E9EEF0',
    slots: [
      {
        slotKey: 'a',
        source: { kind: 'pexels', pexelsId: 1010656 },
        rotation: -3.2,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: 'Ege adaları & beyaz sokaklar',
        goalTitleEn: 'Aegean islands & blue domes',
        category: 'travel',
        targetMonth: 7,
      },
      {
        slotKey: 'b',
        source: { kind: 'pexels', pexelsId: 38889643 },
        rotation: -1.7,
        decoration: 'pin',
        borderStyle: 'polaroid',
        captionTr: 'Baharda Paris kaçamağı',
        captionEn: 'Spring weekend in Paris',
        goalTitleTr: 'Avrupa bahar şehir gezisi',
        goalTitleEn: 'Spring city escape in Europe',
        category: 'travel',
        targetMonth: 5,
      },
      {
        slotKey: 'c',
        source: { kind: 'pexels', pexelsId: 15499730 },
        rotation: 2.8,
        decoration: 'tape-corners',
        borderStyle: 'minimal',
        goalTitleTr: 'Kapadokya’da gün doğumu',
        goalTitleEn: 'Sunrise balloons in Cappadocia',
        category: 'travel',
        targetMonth: 4,
      },
      {
        slotKey: 'd',
        source: { kind: 'pexels', pexelsId: 39233945 },
        rotation: 3.3,
        decoration: 'none',
        borderStyle: 'polaroid',
        captionTr: 'Okyanus & yavaş yaz',
        captionEn: 'Ocean waves & slow summer',
        goalTitleTr: 'Uzaktan çalışarak sahil tatili',
        goalTitleEn: 'Remote work by the ocean',
        category: 'travel',
        targetMonth: 8,
      },
      {
        slotKey: 'e',
        source: { kind: 'pexels', pexelsId: 37751474 },
        rotation: -2.2,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: 'Seyahat fonunu önceden hazırlamak',
        goalTitleEn: 'Fund every trip stress-free',
        category: 'finance',
        targetMonth: 3,
      },
    ],
  },
  {
    id: 'new-home',
    badgeTr: 'Yeni Ev',
    badgeEn: 'New Home',
    nameTr: 'Yeni Ev & Yaşam',
    nameEn: 'New Home & Sanctuary',
    boardTitleTr: 'Yeni Ev & Yaşam',
    boardTitleEn: 'New Home & Sanctuary',
    periodLabelTr: 'Yeni Ev',
    periodLabelEn: 'New Home',
    headlineTr: 'Gün ışığı, sıcaklık ve kendi alanım.',
    headlineEn: 'Warm sunlight, calm rooms, my sanctuary.',
    mantraTr: 'İçine girdiğimde nefes aldığım sakin bir ev kuruyorum.',
    mantraEn: 'Creating a bright, calm home I love coming back to.',
    themeId: 'warm-paper',
    swatch: '#F3ECE1',
    slots: [
      {
        slotKey: 'a',
        source: { kind: 'pexels', pexelsId: 41389905 },
        rotation: -3.0,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: 'Doğal taş & ahşap ferah salon',
        goalTitleEn: 'Warm stone & wood living room',
        category: 'love',
        targetMonth: 5,
      },
      {
        slotKey: 'b',
        source: { kind: 'pexels', pexelsId: 19846379 },
        rotation: -1.8,
        decoration: 'pin',
        borderStyle: 'polaroid',
        captionTr: 'Aydınlık mutfak & kahve köşesi',
        captionEn: 'Sunlit kitchen & coffee bar',
        goalTitleTr: 'Minimalist mutfak düzeni',
        goalTitleEn: 'Bright minimalist kitchen',
        category: 'love',
        targetMonth: 4,
      },
      {
        slotKey: 'c',
        source: { kind: 'pexels', pexelsId: 33287940 },
        rotation: 2.7,
        decoration: 'tape-corners',
        borderStyle: 'minimal',
        goalTitleTr: 'Bitkili balkon & yeşil köşe',
        goalTitleEn: 'Sunlit balcony garden corner',
        category: 'wellness',
        targetMonth: 6,
      },
      {
        slotKey: 'd',
        source: { kind: 'pexels', pexelsId: 7301137 },
        rotation: 3.1,
        decoration: 'none',
        borderStyle: 'polaroid',
        captionTr: 'Sakin okuma koltuğum',
        captionEn: 'Warm reading corner',
        goalTitleTr: 'Sade ve dingin dinlenme alanı',
        goalTitleEn: 'Minimal beige lounge corner',
        category: 'love',
        targetMonth: 8,
      },
      {
        slotKey: 'e',
        source: { kind: 'pexels', pexelsId: 34378030 },
        rotation: -2.1,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: 'Ev birikimi & anahtar hayali',
        goalTitleEn: 'Home savings & keys in hand',
        category: 'finance',
        targetMonth: 10,
      },
    ],
  },
  {
    id: 'couples-us',
    badgeTr: 'Çiftler',
    badgeEn: 'Couples',
    nameTr: 'Çiftler · Bizim Yılımız',
    nameEn: 'Couples · Our Year',
    boardTitleTr: 'Bizim Yılımız',
    boardTitleEn: 'Our Year Together',
    periodLabelTr: 'Bizim Yılımız',
    periodLabelEn: 'Our Year',
    headlineTr: 'Birlikte keşfet, gül ve yuva kur.',
    headlineEn: 'Explore, laugh & build a home together.',
    mantraTr: 'Birlikte hayal ediyor, ortak yaşamımızı adım adım kuruyoruz.',
    mantraEn: 'Planning together, sharing adventures, and enjoying every season.',
    themeId: 'blush-atelier',
    swatch: '#F3E9E6',
    slots: [
      {
        slotKey: 'a',
        source: { kind: 'pexels', pexelsId: 33360448 },
        rotation: -3.2,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: 'Birlikte gün batımı sahil kaçamağı',
        goalTitleEn: 'Sunset beach getaway together',
        category: 'love',
        targetMonth: 6,
      },
      {
        slotKey: 'b',
        source: { kind: 'pexels', pexelsId: 30072069 },
        rotation: -1.8,
        decoration: 'pin',
        borderStyle: 'polaroid',
        captionTr: 'Ayda bir özel randevu günü',
        captionEn: 'Monthly slow date ritual',
        goalTitleTr: 'Aylık kesintisiz randevu geleneği',
        goalTitleEn: 'Unplugged monthly date days',
        category: 'love',
        targetMonth: 2,
      },
      {
        slotKey: 'c',
        source: { kind: 'pexels', pexelsId: 4009376 },
        rotation: 2.6,
        decoration: 'tape-corners',
        borderStyle: 'minimal',
        goalTitleTr: 'Ortak ev & sıcak hafta sonları',
        goalTitleEn: 'Shared home & cozy weekends',
        category: 'love',
        targetMonth: 5,
      },
      {
        slotKey: 'd',
        source: { kind: 'pexels', pexelsId: 39498373 },
        rotation: 3.4,
        decoration: 'none',
        borderStyle: 'polaroid',
        captionTr: 'İtalya’da baş başa tatil',
        captionEn: 'Venice trip for two',
        goalTitleTr: 'Yurt dışı ortak tatil planı',
        goalTitleEn: 'International trip together',
        category: 'travel',
        targetMonth: 7,
      },
      {
        slotKey: 'e',
        source: { kind: 'pexels', pexelsId: 6954050 },
        rotation: -2.1,
        decoration: 'tape-top',
        borderStyle: 'minimal',
        goalTitleTr: 'Sevdiklerimizle uzun sofralar',
        goalTitleEn: 'Candlelit dinners with loved ones',
        category: 'love',
        targetMonth: 11,
      },
    ],
  },
];

export function getBoardTemplateById(id: BoardTemplateId): BoardTemplateDefinition {
  return BOARD_TEMPLATES.find((tpl) => tpl.id === id) || BOARD_TEMPLATES[0];
}

/**
 * Generates balanced, clamped board items for any of the 6 evergreen starter templates
 * across Desktop (16:10), Phone (9:16 with 09:41 safe zone), and Poster (4:5).
 */
export function buildTemplateBoardItems(
  templateId: BoardTemplateId,
  boardWidth: number,
  boardHeight: number,
  lang: Language,
  baseUrl = './'
): BoardItem[] {
  const tpl = getBoardTemplateById(templateId);
  const ratio = boardWidth / Math.max(1, boardHeight);
  const isPhone = ratio < 0.7;
  const isPoster = ratio >= 0.7 && ratio < 0.92;
  const isSquare = ratio >= 0.92 && ratio < 1.2;

  const layout = isPhone
    ? {
        title: { x: Math.round((boardWidth - 280) / 2), y: 232, w: 280, h: 50, fontSize: 20 },
        a: { x: 32, y: 298, w: 208, h: 268 },
        b: { x: 368, y: 304, w: 224, h: 168 },
        c: { x: 34, y: 596, w: 204, h: 262 },
        d: { x: 372, y: 514, w: 218, h: 218 },
        e: { x: 184, y: 842, w: 264, h: 196 },
      }
    : isPoster
    ? {
        title: { x: Math.round((boardWidth - 380) / 2), y: 44, w: 380, h: 66, fontSize: 27 },
        a: { x: 46, y: 156, w: 240, h: 320 },
        b: { x: 326, y: 196, w: 248, h: 186 },
        c: { x: 614, y: 156, w: 240, h: 320 },
        d: { x: 76, y: 616, w: 256, h: 256 },
        e: { x: 528, y: 668, w: 316, h: 238 },
      }
    : isSquare
    ? {
        title: { x: Math.round((boardWidth - 380) / 2), y: 34, w: 380, h: 66, fontSize: 27 },
        a: { x: 54, y: 122, w: 224, h: 298 },
        b: { x: 356, y: 146, w: 238, h: 180 },
        c: { x: 722, y: 122, w: 224, h: 298 },
        d: { x: 84, y: 524, w: 236, h: 236 },
        e: { x: 626, y: 566, w: 306, h: 228 },
      }
    : {
        title: { x: 405, y: 28, w: 390, h: 68, fontSize: 27 },
        a: { x: 58, y: 58, w: 230, h: 306 },
        b: { x: 306, y: 122, w: 234, h: 176 },
        c: { x: 904, y: 62, w: 232, h: 310 },
        d: { x: 108, y: 418, w: 236, h: 236 },
        e: { x: 816, y: 458, w: 296, h: 222 },
      };

  const titleItem: BoardItem = {
    id: `tpl-${tpl.id}-title`,
    type: 'text',
    x: layout.title.x,
    y: layout.title.y,
    width: layout.title.w,
    height: layout.title.h,
    rotation: 0,
    zIndex: 6,
    corners: UNIT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
    decoration: 'none',
    borderStyle: 'none',
    shadow: false,
    text: lang === 'tr' ? tpl.headlineTr : tpl.headlineEn,
    fontFamily: 'serif',
    textBg: 'paper',
    fontSize: layout.title.fontSize,
    goalCategory: 'growth',
    targetMonth: 1,
  };

  const photoItems: BoardItem[] = tpl.slots.map((slot, idx) => {
    const box = layout[slot.slotKey];
    const src = resolveSlotSrc(slot.source, baseUrl);
    return {
      id: `tpl-${tpl.id}-${slot.slotKey}`,
      type: 'image',
      x: box.x,
      y: box.y,
      width: box.w,
      height: box.h,
      rotation: slot.rotation,
      zIndex: idx + 1,
      originalSrc: src,
      src,
      corners: UNIT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: slot.decoration,
      borderStyle: slot.borderStyle,
      caption: slot.captionTr && slot.captionEn ? (lang === 'tr' ? slot.captionTr : slot.captionEn) : undefined,
      shadow: true,
      goalTitle: lang === 'tr' ? slot.goalTitleTr : slot.goalTitleEn,
      goalCategory: slot.category,
      targetMonth: slot.targetMonth,
    };
  });

  return [titleItem, ...photoItems];
}

/** Collects all TR <-> EN bilingual pairs across all 6 templates for seamless TR/EN switching */
export function getAllTemplateBilingualPairs(): [string, string][] {
  const pairs: [string, string][] = [];
  for (const tpl of BOARD_TEMPLATES) {
    pairs.push([tpl.headlineTr, tpl.headlineEn]);
    pairs.push([tpl.boardTitleTr, tpl.boardTitleEn]);
    pairs.push([tpl.periodLabelTr, tpl.periodLabelEn]);
    pairs.push([tpl.mantraTr, tpl.mantraEn]);
    for (const slot of tpl.slots) {
      pairs.push([slot.goalTitleTr, slot.goalTitleEn]);
      if (slot.captionTr && slot.captionEn) {
        pairs.push([slot.captionTr, slot.captionEn]);
      }
    }
  }
  return pairs;
}
