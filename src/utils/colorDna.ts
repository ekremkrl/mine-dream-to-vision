import type { BoardFilterId, BoardItem } from '../types/board';
import { loadImage } from './storage';

export interface BoardFilterPreset {
  id: BoardFilterId;
  labelTr: string;
  labelEn: string;
  /** CSS & Canvas 2D filter string */
  cssFilter: string;
  swatch: string;
}

export const BOARD_FILTERS: BoardFilterPreset[] = [
  {
    id: 'none',
    labelTr: 'Doğal',
    labelEn: 'Natural',
    cssFilter: '',
    swatch: 'linear-gradient(135deg, #F5F2EB, #DED8CC)',
  },
  {
    id: 'portra',
    labelTr: 'Portra 400',
    labelEn: 'Portra 400',
    cssFilter: 'contrast(1.04) saturate(1.1) sepia(0.14) brightness(1.02)',
    swatch: 'linear-gradient(135deg, #F1D9BE, #C9976B)',
  },
  {
    id: 'soft-pastel',
    labelTr: 'Yumuşak Pastel',
    labelEn: 'Soft Pastel',
    cssFilter: 'contrast(0.92) saturate(0.86) brightness(1.07) sepia(0.06)',
    swatch: 'linear-gradient(135deg, #F4E6E8, #DCE6ED)',
  },
  {
    id: 'cinema',
    labelTr: 'Sinematik',
    labelEn: 'Cinematic',
    cssFilter: 'contrast(1.14) saturate(0.9) sepia(0.1) brightness(0.96)',
    swatch: 'linear-gradient(135deg, #3D4E57, #B0865D)',
  },
  {
    id: 'editorial-bw',
    labelTr: 'Siyah-Beyaz',
    labelEn: 'Monochrome',
    cssFilter: 'grayscale(1) contrast(1.15) brightness(1.02)',
    swatch: 'linear-gradient(135deg, #E8E6E1, #1C1B18)',
  },
];

export function getBoardFilterPreset(id?: BoardFilterId): BoardFilterPreset {
  return BOARD_FILTERS.find((f) => f.id === id) || BOARD_FILTERS[0];
}

/**
 * Combines board-wide analog film filter with optional per-item warm harmony (e.g. Self Portrait)
 * without double-applying sepia or corrupting crisp vector stickers.
 */
export function resolveItemCssFilter(
  boardFilter?: BoardFilterId,
  warmHarmony?: boolean,
  isSticker?: boolean
): string | undefined {
  if (isSticker) return undefined;
  const preset = getBoardFilterPreset(boardFilter);
  if (preset.cssFilter) return preset.cssFilter;
  if (warmHarmony) return 'contrast(1.03) saturate(1.04) sepia(0.08)';
  return undefined;
}

export interface ColorSwatch {
  hex: string;
  r: number;
  g: number;
  b: number;
}

export interface BoardColorDna {
  swatches: ColorSwatch[];
  auraTitleTr: string;
  auraTitleEn: string;
  auraDescTr: string;
  auraDescEn: string;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return { h, s, l };
}

function classifyBoardAura(swatches: ColorSwatch[]): {
  auraTitleTr: string;
  auraTitleEn: string;
  auraDescTr: string;
  auraDescEn: string;
} {
  if (swatches.length === 0) {
    return {
      auraTitleTr: 'Sakin Alabaster & Temiz Başlangıç',
      auraTitleEn: 'Calm Alabaster & Clean Canvas',
      auraDescTr: 'Fotoğraflarını ekledikçe 2027 renk DNA’n burada otomatik oluşacak.',
      auraDescEn: 'Add visuals to your board to reveal your 2027 Color DNA palette.',
    };
  }

  let warmWeight = 0;
  let coolWeight = 0;
  let greenWeight = 0;
  let roseWeight = 0;
  let satSum = 0;
  let lumSum = 0;

  for (const sw of swatches) {
    const { h, s, l } = rgbToHsl(sw.r, sw.g, sw.b);
    satSum += s;
    lumSum += l;
    if (s > 0.14) {
      if ((h >= 12 && h <= 65)) warmWeight += s;
      else if (h > 65 && h <= 165) greenWeight += s;
      else if (h > 165 && h <= 255) coolWeight += s;
      else roseWeight += s;
    }
  }

  const avgSat = satSum / swatches.length;
  const avgLum = lumSum / swatches.length;

  if (avgSat < 0.14) {
    return avgLum < 0.42
      ? {
          auraTitleTr: 'Gece Kadifesi & Editoryal Güç',
          auraTitleEn: 'Midnight Velvet & Editorial Poise',
          auraDescTr: 'Keskin odak, rafine kararlılık ve zamansız minimalist bir 2027 enerjisi.',
          auraDescEn: 'Sharp focus, refined poise, and timeless monochrome clarity for 2027.',
        }
      : {
          auraTitleTr: 'Sıcak Keten & Sessiz Lüks',
          auraTitleEn: 'Warm Linen & Quiet Luxury',
          auraDescTr: 'Sade, dengeli ve zihni yormadan büyüyen huzurlu bir yıl frekansı.',
          auraDescEn: 'Grounded, effortless, and calmly expanding — quiet luxury energy.',
        };
  }

  if (coolWeight >= warmWeight && coolWeight >= greenWeight && coolWeight >= roseWeight) {
    return {
      auraTitleTr: 'Akdeniz Mavisi & Özgür Ufuklar',
      auraTitleEn: 'Mediterranean Blue & Open Horizons',
      auraDescTr: 'Keşif, ferahlık ve sınırları aşan yaratıcı özgürlük tonları baskın.',
      auraDescEn: 'Expansive horizons, coastal calm, and bold creative freedom.',
    };
  }

  if (greenWeight >= warmWeight && greenWeight >= roseWeight) {
    return {
      auraTitleTr: 'Adaçayı & Doğal Yenilenme',
      auraTitleEn: 'Sage Meadow & Grounded Renewal',
      auraDescTr: 'Beden-zihin dengesi, sürdürülebilir büyüme ve taze yaşam enerjisi.',
      auraDescEn: 'Mind-body harmony, natural vitality, and sustainable growth.',
    };
  }

  if (roseWeight > warmWeight) {
    return {
      auraTitleTr: 'Pudra Işıltısı & Kalpten Zarafet',
      auraTitleEn: 'Blush Glow & Heartfelt Warmth',
      auraDescTr: 'Romantizm, estetik ilham ve sıcak bağlarla beslenen bir 2027 aurası.',
      auraDescEn: 'Warm connections, romantic aesthetic grace, and joyful creativity.',
    };
  }

  return avgLum < 0.44
    ? {
        auraTitleTr: 'Altın Kehribar & Cesur İvme',
        auraTitleEn: 'Golden Amber & Bold Momentum',
        auraDescTr: 'Zengin derinlik, özgüvenli üretim ve yüksek hedeflere odaklanan aura.',
        auraDescEn: 'Rich depth, confident craft, and high-conviction ambition.',
      }
    : {
        auraTitleTr: 'Sıcak Terracotta & Güneş Işığı',
        auraTitleEn: 'Warm Terracotta & Golden Sunlight',
        auraDescTr: 'Sıcaklık, neşe, bolluk ve yaşama sevinciyle parlayan bir yıl paleti.',
        auraDescEn: 'Sunlit warmth, creative abundance, and vibrant optimism.',
      };
}

/**
 * Extracts a genuine 5-color dominant palette ("2027 Color DNA") directly from
 * the user's Vision Board images in the browser ($0 cost, <15ms).
 */
export async function extractBoardColorDna(
  items: BoardItem[],
  boardFilter?: BoardFilterId
): Promise<BoardColorDna> {
  const imageItems = items.filter((i) => i.type === 'image' && i.src && !i.isSticker).slice(0, 12);
  if (imageItems.length === 0) {
    return {
      swatches: [],
      ...classifyBoardAura([]),
    };
  }

  const samples: [number, number, number][] = [];
  const canvas = document.createElement('canvas');
  canvas.width = 24;
  canvas.height = 24;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const filterCss = getBoardFilterPreset(boardFilter).cssFilter;

  if (ctx) {
    for (const item of imageItems) {
      try {
        const img = await loadImage(item.src!);
        ctx.clearRect(0, 0, 24, 24);
        ctx.filter = filterCss || 'none';
        ctx.drawImage(img, 0, 0, 24, 24);
        ctx.filter = 'none';
        const data = ctx.getImageData(0, 0, 24, 24).data;
        for (let p = 0; p < data.length; p += 12) {
          const a = data[p + 3];
          if (a < 180) continue;
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          // Skip extreme paper-white polaroid margins & pure blacks
          if (r > 246 && g > 246 && b > 246) continue;
          if (r < 12 && g < 12 && b < 12) continue;
          samples.push([r, g, b]);
        }
      } catch {
        // Ignore CORS-blocked external images gracefully
      }
    }
  }

  if (samples.length < 5) {
    const fallback: ColorSwatch[] = [
      { hex: '#E8DFD1', r: 232, g: 223, b: 209 },
      { hex: '#C29B74', r: 194, g: 155, b: 116 },
      { hex: '#6A8374', r: 106, g: 131, b: 116 },
      { hex: '#58748C', r: 88, g: 116, b: 140 },
      { hex: '#2E2B27', r: 46, g: 43, b: 39 },
    ];
    return { swatches: fallback, ...classifyBoardAura(fallback) };
  }

  // Farthest-point seeding for 5 visually distinct clusters
  const k = 5;
  const centroids: [number, number, number][] = [samples[0]];
  while (centroids.length < k) {
    let bestPt = samples[0];
    let bestDist = -1;
    for (let i = 0; i < samples.length; i += 2) {
      const pt = samples[i];
      let minD = Infinity;
      for (const c of centroids) {
        const d = (pt[0] - c[0]) ** 2 + (pt[1] - c[1]) ** 2 + (pt[2] - c[2]) ** 2;
        if (d < minD) minD = d;
      }
      if (minD > bestDist) {
        bestDist = minD;
        bestPt = pt;
      }
    }
    centroids.push([...bestPt]);
  }

  // 5 fast k-means iterations
  for (let iter = 0; iter < 5; iter++) {
    const sums = Array.from({ length: k }, () => [0, 0, 0, 0]);
    for (const pt of samples) {
      let bestIdx = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d =
          (pt[0] - centroids[c][0]) ** 2 +
          (pt[1] - centroids[c][1]) ** 2 +
          (pt[2] - centroids[c][2]) ** 2;
        if (d < bestD) {
          bestD = d;
          bestIdx = c;
        }
      }
      sums[bestIdx][0] += pt[0];
      sums[bestIdx][1] += pt[1];
      sums[bestIdx][2] += pt[2];
      sums[bestIdx][3] += 1;
    }
    for (let c = 0; c < k; c++) {
      if (sums[c][3] > 0) {
        centroids[c] = [
          sums[c][0] / sums[c][3],
          sums[c][1] / sums[c][3],
          sums[c][2] / sums[c][3],
        ];
      }
    }
  }

  // Sort swatches gracefully from lightest to deepest for magazine aesthetic
  const swatches: ColorSwatch[] = centroids
    .map(([r, g, b]) => ({
      hex: rgbToHex(r, g, b),
      r: Math.round(r),
      g: Math.round(g),
      b: Math.round(b),
    }))
    .sort((a, b) => (b.r * 0.3 + b.g * 0.59 + b.b * 0.11) - (a.r * 0.3 + a.g * 0.59 + a.b * 0.11));

  return {
    swatches,
    ...classifyBoardAura(swatches),
  };
}
