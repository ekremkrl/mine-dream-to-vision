import { DEFAULT_CORNERS, type BoardItem, type GoalCategory } from '../types/board';

export interface SamplePhoto {
  id: string;
  src: string;
  titleTr: string;
  titleEn: string;
  category: GoalCategory;
  targetMonth: number;
  aspect: number; // width / height
}

const BASE = import.meta.env.BASE_URL;

export const SAMPLE_PHOTOS: SamplePhoto[] = [
  {
    id: 'sample-villa',
    src: `${BASE}samples/villa.jpg`,
    titleTr: 'Deniz kenarında huzurlu yaşam alanı',
    titleEn: 'Calm sunlit coastal living space',
    category: 'love',
    targetMonth: 7,
    aspect: 0.75,
  },
  {
    id: 'sample-studio',
    src: `${BASE}samples/studio.jpg`,
    titleTr: 'Kendi yaratıcı işimi ve stüdyomu büyütmek',
    titleEn: 'Grow my independent creative studio',
    category: 'career',
    targetMonth: 3,
    aspect: 1.33,
  },
  {
    id: 'sample-wellness',
    src: `${BASE}samples/wellness.jpg`,
    titleTr: 'Her sabah enerjik ve dengeli uyanmak',
    titleEn: 'Daily sunrise movement & inner balance',
    category: 'wellness',
    targetMonth: 2,
    aspect: 0.75,
  },
  {
    id: 'sample-travel',
    src: `${BASE}samples/travel.jpg`,
    titleTr: 'Akdeniz sahillerinde unutulmaz yaz yolculuğu',
    titleEn: 'Unforgettable Mediterranean coast trip',
    category: 'travel',
    targetMonth: 6,
    aspect: 1.0,
  },
  {
    id: 'sample-freedom',
    src: `${BASE}samples/freedom.jpg`,
    titleTr: 'Finansal özgürlük ve dünyayı rahatça gezmek',
    titleEn: 'Financial freedom & effortless travel',
    category: 'finance',
    targetMonth: 10,
    aspect: 1.33,
  },
];

export const DEMO_PORTRAIT_SRC = `${BASE}samples/portrait.jpg`;

/**
 * Arranges the 5 starter editorial photos with balanced breathing room
 * and a clear focal center reserved for the "Final Step: Add Yourself" portrait.
 */
export function buildSampleBoardItems(boardWidth: number, boardHeight: number, lang: 'tr' | 'en'): BoardItem[] {
  const isPhone = boardHeight > boardWidth;
  const scale = isPhone ? 0.68 : 1;

  const items: BoardItem[] = [
    {
      id: 'preset-title',
      type: 'text',
      x: isPhone ? 120 : 415,
      y: isPhone ? 155 : 28,
      width: Math.round(370 * scale),
      height: Math.round(68 * scale),
      rotation: 0,
      zIndex: 6,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'none',
      borderStyle: 'none',
      shadow: false,
      text: lang === 'tr' ? '2027 — Sakin, cesur ve özgür.' : '2027 — Calm, bold & free.',
      fontFamily: 'serif',
      textBg: 'paper',
      fontSize: isPhone ? 22 : 28,
      goalCategory: 'growth',
      targetMonth: 1,
    },
    {
      id: 'preset-villa',
      type: 'image',
      x: isPhone ? 34 : 58,
      y: isPhone ? 235 : 58,
      width: Math.round(230 * scale),
      height: Math.round(306 * scale),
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
      x: isPhone ? 255 : 306,
      y: isPhone ? 250 : 122,
      width: Math.round(234 * scale),
      height: Math.round(176 * scale),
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
      x: isPhone ? 36 : 904,
      y: isPhone ? 520 : 62,
      width: Math.round(232 * scale),
      height: Math.round(310 * scale),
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
      x: isPhone ? 310 : 108,
      y: isPhone ? 560 : 418,
      width: Math.round(236 * scale),
      height: Math.round(236 * scale),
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
      x: isPhone ? 120 : 816,
      y: isPhone ? 810 : 458,
      width: Math.round(296 * scale),
      height: Math.round(222 * scale),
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
