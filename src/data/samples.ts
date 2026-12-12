import { DEFAULT_CORNERS, type BoardItem } from '../types/board';
import { EDITORIAL_STICKERS, getStickerDataUrl } from './stickers';

const BASE = import.meta.env.BASE_URL;

/**
 * Arranges the 5 starter editorial photos with balanced breathing room
 * and a clear focal center reserved for the "Final Step: Add Yourself" portrait.
 */
export function buildSampleBoardItems(boardWidth: number, boardHeight: number, lang: 'tr' | 'en'): BoardItem[] {
  const ratio = boardWidth / Math.max(1, boardHeight);
  const isPhone = ratio < 0.7;
  const isPoster = ratio >= 0.7 && ratio < 0.92;
  const isSquare = ratio >= 0.92 && ratio < 1.2;

  const layout = isPhone
    ? {
        title: { x: Math.round((boardWidth - 266) / 2), y: 232, w: 266, h: 48, fontSize: 20 },
        villa: { x: 26, y: 294, w: 158, h: 210 },
        studio: { x: 326, y: 298, w: 184, h: 138 },
        wellness: { x: 32, y: 528, w: 158, h: 210 },
        travel: { x: 316, y: 492, w: 184, h: 184 },
        freedom: { x: 146, y: 748, w: 236, h: 174 },
      }
    : isPoster
    ? {
        title: { x: Math.round((boardWidth - 370) / 2), y: 44, w: 370, h: 66, fontSize: 28 },
        villa: { x: 46, y: 156, w: 240, h: 320 },
        studio: { x: 326, y: 196, w: 248, h: 186 },
        wellness: { x: 614, y: 156, w: 240, h: 320 },
        travel: { x: 76, y: 616, w: 256, h: 256 },
        freedom: { x: 528, y: 668, w: 316, h: 238 },
      }
    : isSquare
    ? {
        title: { x: Math.round((boardWidth - 370) / 2), y: 34, w: 370, h: 66, fontSize: 28 },
        villa: { x: 54, y: 122, w: 224, h: 298 },
        studio: { x: 356, y: 146, w: 238, h: 180 },
        wellness: { x: 722, y: 122, w: 224, h: 298 },
        travel: { x: 84, y: 524, w: 236, h: 236 },
        freedom: { x: 626, y: 566, w: 306, h: 228 },
      }
    : {
        title: { x: 415, y: 28, w: 370, h: 68, fontSize: 28 },
        villa: { x: 58, y: 58, w: 230, h: 306 },
        studio: { x: 306, y: 122, w: 234, h: 176 },
        wellness: { x: 904, y: 62, w: 232, h: 310 },
        travel: { x: 108, y: 418, w: 236, h: 236 },
        freedom: { x: 816, y: 458, w: 296, h: 222 },
      };

  const items: BoardItem[] = [
    {
      id: 'preset-title',
      type: 'text',
      x: layout.title.x,
      y: layout.title.y,
      width: layout.title.w,
      height: layout.title.h,
      rotation: 0,
      zIndex: 6,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'none',
      borderStyle: 'none',
      shadow: false,
      text: lang === 'tr' ? '2027 — Sakin, cesur ve özgür.' : '2027 — Calm, bold & free.',
      fontFamily: 'serif',
      textBg: 'paper',
      fontSize: layout.title.fontSize,
      goalCategory: 'growth',
      targetMonth: 1,
    },
    {
      id: 'preset-villa',
      type: 'image',
      x: layout.villa.x,
      y: layout.villa.y,
      width: layout.villa.w,
      height: layout.villa.h,
      rotation: -3.2,
      zIndex: 1,
      originalSrc: `${BASE}samples/villa.jpg`,
      src: `${BASE}samples/villa.jpg`,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'tape-top',
      borderStyle: 'minimal',
      shadow: true,
      goalTitle: lang === 'tr' ? 'Huzurlu yaşam alanı' : 'Calm sunlit living',
      goalCategory: 'love',
      targetMonth: 7,
    },
    {
      id: 'preset-studio',
      type: 'image',
      x: layout.studio.x,
      y: layout.studio.y,
      width: layout.studio.w,
      height: layout.studio.h,
      rotation: -1.8,
      zIndex: 2,
      originalSrc: `${BASE}samples/studio.jpg`,
      src: `${BASE}samples/studio.jpg`,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'pin',
      borderStyle: 'polaroid',
      caption: lang === 'tr' ? 'Kendi işimi büyütüyorum' : 'Building my dream craft',
      shadow: true,
      goalTitle: lang === 'tr' ? 'Kendi yaratıcı projemi ölçeklemek' : 'Scale my creative studio',
      goalCategory: 'career',
      targetMonth: 3,
    },
    {
      id: 'preset-wellness',
      type: 'image',
      x: layout.wellness.x,
      y: layout.wellness.y,
      width: layout.wellness.w,
      height: layout.wellness.h,
      rotation: 2.8,
      zIndex: 3,
      originalSrc: `${BASE}samples/wellness.jpg`,
      src: `${BASE}samples/wellness.jpg`,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'tape-corners',
      borderStyle: 'minimal',
      shadow: true,
      goalTitle: lang === 'tr' ? 'Sabah rutini ve sağlıklı beden' : 'Morning movement & energy',
      goalCategory: 'wellness',
      targetMonth: 2,
    },
    {
      id: 'preset-travel',
      type: 'image',
      x: layout.travel.x,
      y: layout.travel.y,
      width: layout.travel.w,
      height: layout.travel.h,
      rotation: 3.4,
      zIndex: 4,
      originalSrc: `${BASE}samples/travel.jpg`,
      src: `${BASE}samples/travel.jpg`,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'none',
      borderStyle: 'polaroid',
      caption: lang === 'tr' ? 'İtalya kıyıları, Yaz 2027' : 'Amalfi Coast, Summer 2027',
      shadow: true,
      goalTitle: lang === 'tr' ? 'Akdeniz sahil yolculuğu' : 'Mediterranean summer trip',
      goalCategory: 'travel',
      targetMonth: 6,
    },
    {
      id: 'preset-freedom',
      type: 'image',
      x: layout.freedom.x,
      y: layout.freedom.y,
      width: layout.freedom.w,
      height: layout.freedom.h,
      rotation: -2.2,
      zIndex: 5,
      originalSrc: `${BASE}samples/freedom.jpg`,
      src: `${BASE}samples/freedom.jpg`,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'tape-top',
      borderStyle: 'minimal',
      shadow: true,
      goalTitle: lang === 'tr' ? 'Finansal özgürlük ve yatırım' : 'Financial freedom & calm wealth',
      goalCategory: 'finance',
      targetMonth: 10,
    },
  ];

  return items;
}

/**
 * Built-in starter preset & self-portrait TR <-> EN string pairs.
 * Used to translate untouched built-in sample/catalog text when the user switches language,
 * while strictly leaving any custom user-authored text untouched.
 */
const BUILT_IN_BILINGUAL_PAIRS: readonly [string, string][] = [
  ['2027 — Sakin, cesur ve özgür.', '2027 — Calm, bold & free.'],
  ['Huzurlu yaşam alanı', 'Calm sunlit living'],
  ['Kendi işimi büyütüyorum', 'Building my dream craft'],
  ['Kendi yaratıcı projemi ölçeklemek', 'Scale my creative studio'],
  ['Sabah rutini ve sağlıklı beden', 'Morning movement & energy'],
  ['İtalya kıyıları, Yaz 2027', 'Amalfi Coast, Summer 2027'],
  ['Akdeniz sahil yolculuğu', 'Mediterranean summer trip'],
  ['Finansal özgürlük ve yatırım', 'Financial freedom & calm wealth'],
  ['2027’nin En İyi Versiyonu', 'My Best 2027 Self'],
  ["2027'nin En İyi Versiyonu", 'My Best 2027 Self'],
];

const BUILT_IN_TO_EN = new Map<string, string>(
  BUILT_IN_BILINGUAL_PAIRS.map(([tr, en]) => [tr, en])
);
const BUILT_IN_TO_TR = new Map<string, string>(
  BUILT_IN_BILINGUAL_PAIRS.map(([tr, en]) => [en, tr])
);

export function localizeBuiltInText(
  value: string | undefined,
  nextLang: 'tr' | 'en',
  extraLookup?: ReadonlyMap<string, string>
): string | undefined {
  if (!value) return value;
  const trimmed = value.trim();
  const baseMap = nextLang === 'en' ? BUILT_IN_TO_EN : BUILT_IN_TO_TR;
  const mapped = baseMap.get(trimmed) ?? extraLookup?.get(trimmed);
  return mapped ?? value;
}

export function localizeAutoBoardTitle(title: string, nextLang: 'tr' | 'en'): string {
  if (nextLang === 'en') {
    const m = /^Yeni Pano (\d+)$/.exec(title.trim());
    if (m) return `Vision Board ${m[1]}`;
  } else {
    const m = /^Vision Board (\d+)$/.exec(title.trim());
    if (m) return `Yeni Pano ${m[1]}`;
  }
  return title;
}

const BILINGUAL_STICKERS = EDITORIAL_STICKERS.filter((s) => Boolean(s.svgMarkupTr)).map((stk) => ({
  id: stk.id,
  trUrl: getStickerDataUrl(stk, 'tr'),
  enUrl: getStickerDataUrl(stk, 'en'),
}));

export function localizeBuiltInBoardItems(
  items: BoardItem[],
  nextLang: 'tr' | 'en',
  extraPairs?: readonly [string, string][]
): { items: BoardItem[]; changed: boolean } {
  let extraLookup: Map<string, string> | undefined;
  if (extraPairs && extraPairs.length > 0) {
    extraLookup = new Map<string, string>(
      extraPairs.map(([tr, en]) => (nextLang === 'en' ? [tr, en] : [en, tr]))
    );
  }

  let changed = false;
  const nextItems = items.map((item) => {
    const nextGoalTitle = localizeBuiltInText(item.goalTitle, nextLang, extraLookup);
    const nextCaption = localizeBuiltInText(item.caption, nextLang, extraLookup);
    const nextText = localizeBuiltInText(item.text, nextLang, extraLookup);

    let nextStickerSrc = item.src;
    if (item.isSticker && item.src) {
      const matched = BILINGUAL_STICKERS.find(
        (s) =>
          (item.stickerId && s.id === item.stickerId) ||
          item.src === s.trUrl ||
          item.src === s.enUrl
      );
      if (matched) {
        nextStickerSrc = nextLang === 'tr' ? matched.trUrl : matched.enUrl;
      }
    }

    if (
      nextGoalTitle === item.goalTitle &&
      nextCaption === item.caption &&
      nextText === item.text &&
      nextStickerSrc === item.src
    ) {
      return item;
    }

    changed = true;
    return {
      ...item,
      ...(nextGoalTitle !== item.goalTitle ? { goalTitle: nextGoalTitle } : {}),
      ...(nextCaption !== item.caption ? { caption: nextCaption } : {}),
      ...(nextText !== item.text ? { text: nextText } : {}),
      ...(nextStickerSrc !== item.src
        ? {
            src: nextStickerSrc,
            ...(item.originalSrc ? { originalSrc: nextStickerSrc } : {}),
          }
        : {}),
    };
  });

  return { items: changed ? nextItems : items, changed };
}

