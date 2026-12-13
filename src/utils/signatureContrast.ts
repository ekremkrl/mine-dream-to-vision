import type { BoardItem } from '../types/board';

export interface SignatureRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LuminanceAnalysis {
  meanLuminance: number;
  contrastSpread: number;
  opaqueRatio: number;
}

export interface AdaptiveSignatureStyle {
  mode: 'clean' | 'over-dark' | 'over-light';
  textColor: string;
  pillBg: string | null;
  pillBorder: string | null;
  shadowColor: string | null;
}

/**
 * Returns the bottom-right editorial signature bounding box in logical board coordinates.
 */
export function getSignatureBox(boardWidth: number, boardHeight: number): SignatureRect {
  const width = Math.min(238, Math.max(150, boardWidth - 36));
  const height = 30;
  return {
    x: Math.max(12, boardWidth - width - 16),
    y: Math.max(12, boardHeight - height - 10),
    width,
    height,
  };
}

/**
 * ITU-R BT.709 relative luminance in [0, 1].
 */
export function computeRelativeLuminance(r: number, g: number, b: number): number {
  return Math.max(0, Math.min(1, (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255));
}

export function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b];
  }
  return null;
}

/**
 * Computes weighted average luminance & spread from an RGBA ImageData buffer.
 */
export function analyzeRgbaBuffer(data: Uint8ClampedArray): LuminanceAnalysis {
  let sumL = 0;
  let sumL2 = 0;
  let weightTotal = 0;
  let opaquePixels = 0;
  const totalPixels = Math.floor(data.length / 4);

  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha < 24) continue;
    opaquePixels += 1;
    const w = alpha / 255;
    const lum = computeRelativeLuminance(data[i], data[i + 1], data[i + 2]);
    sumL += lum * w;
    sumL2 += lum * lum * w;
    weightTotal += w;
  }

  if (weightTotal <= 0) {
    return { meanLuminance: 0.9, contrastSpread: 0, opaqueRatio: 0 };
  }

  const meanLuminance = sumL / weightTotal;
  const variance = Math.max(0, sumL2 / weightTotal - meanLuminance * meanLuminance);
  return {
    meanLuminance,
    contrastSpread: Math.sqrt(variance),
    opaqueRatio: totalPixels > 0 ? opaquePixels / totalPixels : 0,
  };
}

/**
 * Computes the axis-aligned bounding box of a (possibly rotated) BoardItem in board coordinates.
 */
function getItemAabb(item: BoardItem): SignatureRect {
  const extraH = item.type === 'image' && item.borderStyle === 'polaroid' ? 40 : 0;
  const w = item.width;
  const h = item.height + extraH;
  const rad = ((item.rotation || 0) * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  const rotW = w * absCos + h * absSin;
  const rotH = w * absSin + h * absCos;
  const cx = item.x + w / 2;
  const cy = item.y + h / 2;
  return {
    x: cx - rotW / 2,
    y: cy - rotH / 2,
    width: rotW,
    height: rotH,
  };
}

export function rectsIntersect(a: SignatureRect, b: SignatureRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/**
 * Returns the topmost (highest zIndex) item overlapping the bottom-right signature rectangle, if any.
 */
export function findTopOverlappingItem(
  items: BoardItem[],
  sigBox: SignatureRect
): BoardItem | null {
  const sortedTopFirst = [...items].sort((a, b) => b.zIndex - a.zIndex);
  for (const item of sortedTopFirst) {
    if (rectsIntersect(getItemAabb(item), sigBox)) {
      return item;
    }
  }
  return null;
}

/**
 * Picks crisp, magazine-grade typography & subtle frosted backing when a photo or custom surface
 * sits directly beneath the MINE signature so it NEVER disappears or clashes with nearby colors.
 */
export function pickSignaturePalette(options: {
  meanLuminance: number;
  contrastSpread: number;
  hasOverlap: boolean;
  hasCustomBg?: boolean;
  fallbackInk: string;
}): AdaptiveSignatureStyle {
  const { meanLuminance, contrastSpread, hasOverlap, hasCustomBg = false, fallbackInk } = options;

  // Clean borderless typography when sitting on an unobstructed theme surface
  if (!hasOverlap && !hasCustomBg) {
    return {
      mode: 'clean',
      textColor: fallbackInk,
      pillBg: null,
      pillBorder: null,
      shadowColor: null,
    };
  }

  // Unobstructed solid custom background color: adapt ink cleanly without adding a box unless busy
  if (!hasOverlap && hasCustomBg && contrastSpread < 0.1) {
    return {
      mode: 'clean',
      textColor: meanLuminance < 0.5 ? '#FAF6EE' : '#18181B',
      pillBg: null,
      pillBorder: null,
      shadowColor: null,
    };
  }

  // Photo, sticker, text card, or busy custom photo underneath -> flip to high-contrast ink + whisper glass
  if (meanLuminance < 0.52) {
    return {
      mode: 'over-dark',
      textColor: '#FAF6EE',
      pillBg: 'rgba(18, 18, 21, 0.56)',
      pillBorder: 'rgba(250, 246, 238, 0.16)',
      shadowColor: 'rgba(0, 0, 0, 0.35)',
    };
  }

  return {
    mode: 'over-light',
    textColor: '#18181B',
    pillBg: 'rgba(252, 250, 246, 0.80)',
    pillBorder: 'rgba(24, 24, 27, 0.10)',
    shadowColor: 'rgba(255, 255, 255, 0.55)',
  };
}
