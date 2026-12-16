import {
  BOARD_RATIOS,
  DEFAULT_CORNERS,
  type BoardItem,
  type BoardRatioId,
  type BoardState,
  type Language,
} from '../types/board.ts';
import { INSPIRATION_CATALOG } from '../data/inspirationCatalog.ts';
import { arrangeBoardImages } from './autoLayout.ts';
import { generateMonthlyPlanFromBoard } from './planner.ts';

export type PreviewDemoId = 'demo-11-inspiration' | 'demo-july-2027' | 'demo-legacy-v1';

export const PREVIEW_DEMO_BOARD_IDS: Record<PreviewDemoId, string> = {
  'demo-11-inspiration': 'preview-demo-11-inspiration',
  'demo-july-2027': 'preview-demo-july-2027',
  'demo-legacy-v1': 'preview-demo-legacy-v1',
};

export function isPreviewDemoBoardId(boardId: string): boolean {
  return boardId.startsWith('preview-demo-');
}

function makeUnitCorners(): BoardItem['corners'] {
  return DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'];
}

function pickCatalogPhoto(index: number, baseUrl: string): { src: string; aspect: number } {
  const entry = INSPIRATION_CATALOG[index % INSPIRATION_CATALOG.length];
  if (entry?.src) return { src: entry.src, aspect: entry.aspect || 0.8 };
  const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return { src: `${cleanBase}samples/villa.jpg`, aspect: 0.8 };
}

export function buildPreviewDemoBoard(
  demoId: PreviewDemoId,
  lang: Language,
  ratioId: BoardRatioId = 'desktop',
  baseUrl = './'
): BoardState {
  const dims = BOARD_RATIOS[ratioId] || BOARD_RATIOS.desktop;
  const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const nowIso = new Date().toISOString();

  if (demoId === 'demo-11-inspiration') {
    const rawItems: BoardItem[] = Array.from({ length: 11 }, (_, idx) => {
      const pic = pickCatalogPhoto(idx * 7, baseUrl);
      const w = ratioId === 'phone' ? 180 : 210;
      const h = Math.max(110, Math.min(290, Math.round(w / Math.max(0.55, Math.min(1.6, pic.aspect)))));
      return {
        id: `demo11-img-${idx + 1}`,
        type: 'image',
        x: 60 + (idx % 4) * 140,
        y: (ratioId === 'phone' ? 230 : 60) + Math.floor(idx / 4) * 180,
        width: w,
        height: h,
        rotation: 0,
        zIndex: idx + 1,
        src: pic.src,
        originalSrc: pic.src,
        corners: makeUnitCorners(),
        decoration: 'tape-top',
        tapeColor: 'cream',
        borderStyle: 'minimal',
        shadow: true,
        goalState: 'inspiration',
      };
    });
    const arranged = arrangeBoardImages(rawItems, dims.width, dims.height, ratioId, 'editorial', {
      showClockSafeZone: true,
    });
    return {
      id: PREVIEW_DEMO_BOARD_IDS['demo-11-inspiration'],
      title: lang === 'tr' ? 'Demo 1 · 11 Görselli Pano (0 Adım)' : 'Demo 1 · 11-Photo Board (0 Steps)',
      year: 2027,
      periodLabel: '2027',
      updatedAt: nowIso,
      themeId: 'warm-paper',
      boardFilter: 'none',
      ratioId,
      items: arranged,
      showClockSafeZone: true,
      soundEnabled: true,
      plannerVersion: 2,
      monthlySteps: [],
      astro: {
        enabled: true,
        birthDate: '',
        birthTime: '',
        birthCityId: '',
        zodiacSign: 'sagittarius',
      },
    };
  }

  if (demoId === 'demo-july-2027') {
    const rawItems: BoardItem[] = [
      {
        id: 'demo-july-business',
        type: 'image',
        x: 70,
        y: ratioId === 'phone' ? 240 : 80,
        width: ratioId === 'phone' ? 250 : 270,
        height: ratioId === 'phone' ? 210 : 220,
        rotation: -1.5,
        zIndex: 1,
        src: `${cleanBase}samples/studio.jpg`,
        originalSrc: `${cleanBase}samples/studio.jpg`,
        corners: makeUnitCorners(),
        decoration: 'tape-top',
        tapeColor: 'kraft',
        borderStyle: 'minimal',
        shadow: true,
        goalTitle:
          lang === 'tr'
            ? 'İlk kurduğumuz işte başarıyı yakalayıp kutlayacağız'
            : 'Reach success in our first business and celebrate together',
        goalWhy:
          lang === 'tr'
            ? 'Birlikte kurduğumuz işi somut bir eşiğe taşıyıp kutlamak.'
            : 'Bring the business we built together to a real milestone and celebrate.',
        goalCategory: 'love',
        categorySource: 'manual',
        targetMonth: 7,
        monthSource: 'manual',
        goalState: 'active',
        planKind: 'project',
        kindSource: 'manual',
        planStartMonth: 2,
        planTone: 'plural',
      },
      {
        id: 'demo-july-italy',
        type: 'image',
        x: ratioId === 'phone' ? 310 : 380,
        y: ratioId === 'phone' ? 255 : 95,
        width: ratioId === 'phone' ? 240 : 260,
        height: ratioId === 'phone' ? 280 : 290,
        rotation: 1.8,
        zIndex: 2,
        src: `${cleanBase}samples/travel.jpg`,
        originalSrc: `${cleanBase}samples/travel.jpg`,
        corners: makeUnitCorners(),
        decoration: 'tape-corners',
        tapeColor: 'cream',
        borderStyle: 'minimal',
        shadow: true,
        goalTitle: lang === 'tr' ? 'İtalya seyahati' : 'Italy trip',
        goalCategory: 'travel',
        categorySource: 'manual',
        targetMonth: 7,
        monthSource: 'manual',
        goalState: 'active',
        planKind: 'trip',
        kindSource: 'manual',
        planStartMonth: 1,
      },
      {
        id: 'demo-dream-villa',
        type: 'image',
        x: 90,
        y: ratioId === 'phone' ? 560 : 380,
        width: ratioId === 'phone' ? 235 : 260,
        height: ratioId === 'phone' ? 250 : 250,
        rotation: -1.2,
        zIndex: 3,
        src: `${cleanBase}samples/villa.jpg`,
        originalSrc: `${cleanBase}samples/villa.jpg`,
        corners: makeUnitCorners(),
        decoration: 'pin',
        borderStyle: 'minimal',
        shadow: true,
        goalTitle: lang === 'tr' ? 'Deniz kenarında villa' : 'Coastal villa',
        goalState: 'dream',
      },
      {
        id: 'demo-inspo-wellness',
        type: 'image',
        x: ratioId === 'phone' ? 345 : 700,
        y: ratioId === 'phone' ? 585 : 130,
        width: ratioId === 'phone' ? 210 : 230,
        height: ratioId === 'phone' ? 235 : 250,
        rotation: 2.1,
        zIndex: 4,
        src: `${cleanBase}samples/wellness.jpg`,
        originalSrc: `${cleanBase}samples/wellness.jpg`,
        corners: makeUnitCorners(),
        decoration: 'none',
        borderStyle: 'minimal',
        shadow: true,
        goalState: 'inspiration',
      },
    ];
    const arranged = arrangeBoardImages(rawItems, dims.width, dims.height, ratioId, 'editorial', {
      showClockSafeZone: true,
    });
    const steps = generateMonthlyPlanFromBoard(arranged, lang, [], {
      plannerVersion: 2,
      boardId: PREVIEW_DEMO_BOARD_IDS['demo-july-2027'],
      boardYear: 2027,
      today: new Date(2026, 11, 16),
    });
    return {
      id: PREVIEW_DEMO_BOARD_IDS['demo-july-2027'],
      title: lang === 'tr' ? 'Demo 2 · Temmuz 2027 Hayalli Pano' : 'Demo 2 · July 2027 Dreams Board',
      year: 2027,
      periodLabel: '2027',
      updatedAt: nowIso,
      themeId: 'minimalist',
      boardFilter: 'none',
      ratioId,
      items: arranged,
      showClockSafeZone: true,
      soundEnabled: true,
      plannerVersion: 2,
      monthlySteps: steps,
      astro: {
        enabled: true,
        birthDate: '',
        birthTime: '',
        birthCityId: '',
        zodiacSign: 'sagittarius',
      },
    };
  }

  // Demo 3: Synthetic Legacy V1 board (plannerVersion: undefined) with edited, completed, unknown-source, custom & rhythm steps
  const legacyItems: BoardItem[] = [
    {
      id: 'legacy-item-trip',
      type: 'image',
      x: 75,
      y: ratioId === 'phone' ? 250 : 90,
      width: ratioId === 'phone' ? 240 : 260,
      height: ratioId === 'phone' ? 270 : 280,
      rotation: -1.5,
      zIndex: 1,
      src: `${cleanBase}samples/travel.jpg`,
      originalSrc: `${cleanBase}samples/travel.jpg`,
      corners: makeUnitCorners(),
      decoration: 'tape-top',
      tapeColor: 'cream',
      borderStyle: 'minimal',
      shadow: true,
      goalTitle: lang === 'tr' ? 'Akdeniz sahil yolculuğu' : 'Mediterranean coastal trip',
      goalCategory: 'travel',
      targetMonth: 6,
    },
    {
      id: 'legacy-item-studio',
      type: 'image',
      x: ratioId === 'phone' ? 330 : 390,
      y: ratioId === 'phone' ? 265 : 105,
      width: ratioId === 'phone' ? 235 : 265,
      height: ratioId === 'phone' ? 240 : 250,
      rotation: 1.6,
      zIndex: 2,
      src: `${cleanBase}samples/studio.jpg`,
      originalSrc: `${cleanBase}samples/studio.jpg`,
      corners: makeUnitCorners(),
      decoration: 'tape-corners',
      tapeColor: 'kraft',
      borderStyle: 'minimal',
      shadow: true,
      goalTitle: lang === 'tr' ? 'Kendi tasarım stüdyom' : 'My own design studio',
      goalCategory: 'career',
      targetMonth: 4,
    },
  ];
  const arrangedLegacy = arrangeBoardImages(legacyItems, dims.width, dims.height, ratioId, 'grid', {
    showClockSafeZone: true,
  });

  return {
    id: PREVIEW_DEMO_BOARD_IDS['demo-legacy-v1'],
    title: lang === 'tr' ? 'Demo 3 · Eski Sürüm (V1) Pano' : 'Demo 3 · Legacy V1 Board',
    year: 2027,
    periodLabel: '2027',
    updatedAt: nowIso,
    themeId: 'soft-linen',
    boardFilter: 'none',
    ratioId,
    items: arrangedLegacy,
    showClockSafeZone: true,
    soundEnabled: true,
    // plannerVersion intentionally omitted -> Legacy board!
    monthlySteps: [
      {
        id: 'rhythm-m1-career',
        month: 1,
        category: 'career',
        title:
          lang === 'tr'
            ? 'Ocak: Yıllık kariyer odak cümleni yaz ve ilk 90 gün çıktını netleştir'
            : 'January: Define your one-line career focus and first 90-day output',
        completed: true,
        source: 'rhythm',
      },
      {
        id: 'rhythm-m2-travel',
        month: 2,
        category: 'travel',
        title:
          lang === 'tr'
            ? 'Şubat: Seyahat fonunu ayrı bir hesaba ayır ve erken rezervasyon bak'
            : 'February: Separate your travel fund and watch early-bird fares',
        completed: false,
        source: 'rhythm',
      },
      {
        id: 'board-prep-legacy-item-studio',
        month: 3,
        category: 'career',
        title:
          lang === 'tr'
            ? '“Kendi tasarım stüdyom” için portföy/teklif materyallerini yenile'
            : 'Refresh portfolio/pitch materials for “My own design studio”',
        completed: false,
        linkedItemId: 'legacy-item-studio',
        source: 'board-prep',
      },
      {
        id: 'board-target-legacy-item-studio',
        month: 4,
        category: 'career',
        title:
          lang === 'tr'
            ? 'İlk 5 tasarım müşterisiyle birebir görüşme yap (elle düzenlendi)'
            : 'Hold 1-on-1 discovery calls with first 5 clients (manually edited)',
        completed: false,
        linkedItemId: 'legacy-item-studio',
        source: 'custom',
      },
      {
        id: 'legacy-unknown-source-1',
        month: 5,
        category: 'growth',
        title:
          lang === 'tr'
            ? 'Kaynağı belirsiz eski not (geçişte kesinlikle korunmalı)'
            : 'Legacy step with unknown source (must stay preserved on upgrade)',
        completed: false,
      },
      {
        id: 'board-target-legacy-item-trip',
        month: 6,
        category: 'travel',
        title:
          lang === 'tr'
            ? '“Akdeniz sahil yolculuğu” seyahatini gerçekleştir'
            : 'Take the “Mediterranean coastal trip” journey',
        completed: false,
        linkedItemId: 'legacy-item-trip',
        source: 'board-target',
      },
      {
        id: 'custom-legacy-manual-1',
        month: 8,
        category: 'finance',
        title:
          lang === 'tr'
            ? 'Ağustos bütçe gözden geçirmesi (özel manuel adım)'
            : 'August budget review (custom manual step)',
        completed: false,
        source: 'custom',
      },
    ],
    astro: {
      enabled: true,
      birthDate: '',
      birthTime: '',
      birthCityId: '',
      zodiacSign: 'sagittarius',
    },
  };
}
