import { notePaint } from './noteStyle';
import {
  BOARD_RATIOS,
  getBoardPeriodLabel,
  type BoardClipShape,
  type BoardItem,
  type BoardState,
  type BorderStyle,
  type Language,
  type QuadCorners,
  type TextFontFamily,
} from '../types/board';
import { resolveBoardTheme, type BoardTheme } from '../data/themes';
import { getTapeColors } from '../data/stickers';
import { t } from '../i18n/translations';
import {
  applyCssFilterFallbackPixels,
  resolveItemCssFilter,
  supportsCanvasFilter,
} from './colorDna';
import { applyClipShapePath, shouldUseCoverFit } from './clipShapes';
import { loadImage } from './storage';
import {
  BOARD_EDGE_PADDING,
  clampItemResizeToBoard,
  clampItemToBoardBounds,
  clampWarpCornerToBoard,
  computePhoneWallpaperTransform,
  getWarpPad,
  isEditorialBleedPhoto,
  isWarped,
  reflowItemsForRatio,
  snapshotRatioLayout,
  switchBoardRatio,
  type PhoneWallpaperFitMode,
  type PhoneWallpaperTransform,
  type ReflowRatioOptions,
} from './boardBounds';
import {
  analyzeRgbaBuffer,
  computeRelativeLuminance,
  findTopOverlappingItem,
  getSignatureBox,
  parseHexRgb,
  pickSignaturePalette,
} from './signatureContrast';

export {
  BOARD_EDGE_PADDING,
  clampItemResizeToBoard,
  clampItemToBoardBounds,
  clampWarpCornerToBoard,
  computePhoneWallpaperTransform,
  getWarpPad,
  isEditorialBleedPhoto,
  isWarped,
  reflowItemsForRatio,
  snapshotRatioLayout,
  switchBoardRatio,
  type PhoneWallpaperFitMode,
  type PhoneWallpaperTransform,
  type ReflowRatioOptions,
};

/**
 * Shared typography mapping used consistently by Live Canvas, AddTextModal preview,
 * 2x PNG export, and 9:16 Reels video export.
 */
export function getTextFontSpec(fontFamily?: TextFontFamily): {
  cssFamily: string;
  canvasFamily: string;
  weight: string;
  letterSpacing: string;
} {
  switch (fontFamily) {
    case 'serif':
      return {
        cssFamily: 'var(--font-serif)',
        canvasFamily: '"Instrument Serif", Georgia, serif',
        weight: '400',
        letterSpacing: '0em',
      };
    case 'handwriting':
      return {
        cssFamily: 'var(--font-hand)',
        canvasFamily: '"Caveat", cursive',
        weight: '500',
        letterSpacing: '0em',
      };
    case 'mono':
      return {
        cssFamily: 'var(--font-mono)',
        canvasFamily: '"JetBrains Mono", monospace',
        weight: '500',
        letterSpacing: '0.02em',
      };
    case 'display':
      return {
        cssFamily: 'var(--font-display)',
        canvasFamily: '"Playfair Display", Georgia, serif',
        weight: '700',
        letterSpacing: '-0.015em',
      };
    case 'sans':
    default:
      return {
        cssFamily: 'var(--font-sans)',
        canvasFamily: '"Plus Jakarta Sans", sans-serif',
        weight: '600',
        letterSpacing: '-0.01em',
      };
  }
}

export interface DecorationPlacement {
  topTape: { x: number; y: number; angleDeg: number };
  leftTape: { x: number; y: number; angleDeg: number };
  rightTape: { x: number; y: number; angleDeg: number };
  pin: { x: number; y: number };
}

/**
 * Computes exact pixel anchors & angles for washi tapes and push pins so they stay
 * physically stuck to warped 4-corner boundaries across Live Canvas, PNG, and Video.
 */
export function computeDecorationTransforms(
  corners: QuadCorners,
  width: number,
  visualH: number
): DecorationPlacement {
  const tl = { x: corners[0].x * width, y: corners[0].y * visualH };
  const tr = { x: corners[1].x * width, y: corners[1].y * visualH };
  const br = { x: corners[2].x * width, y: corners[2].y * visualH };
  const bl = { x: corners[3].x * width, y: corners[3].y * visualH };

  const unit = (ax: number, ay: number, bx: number, by: number, fbX: number, fbY: number) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return { x: fbX, y: fbY };
    return { x: dx / len, y: dy / len };
  };

  // Top edge direction & center
  const topDir = unit(tl.x, tl.y, tr.x, tr.y, 1, 0);
  const topAngleDeg = (Math.atan2(topDir.y, topDir.x) * 180) / Math.PI;
  const topMidX = (tl.x + tr.x) / 2;
  const topMidY = (tl.y + tr.y) / 2;

  // Inward perpendicular to top edge (points into photo body)
  const topInward = { x: -topDir.y, y: topDir.x };

  // Left corner bisector (between TL->TR and TL->BL)
  const leftDown = unit(tl.x, tl.y, bl.x, bl.y, 0, 1);
  const leftBis = unit(0, 0, topDir.x + leftDown.x, topDir.y + leftDown.y, 0.707, 0.707);
  // Tape runs perpendicular to the corner bisector across the corner tip
  const leftTapeAngle = (Math.atan2(leftBis.y, leftBis.x) * 180) / Math.PI - 90;

  // Right corner bisector (between TR->TL and TR->BR)
  const topRev = { x: -topDir.x, y: -topDir.y };
  const rightDown = unit(tr.x, tr.y, br.x, br.y, 0, 1);
  const rightBis = unit(0, 0, topRev.x + rightDown.x, topRev.y + rightDown.y, -0.707, 0.707);
  const rightTapeAngle = (Math.atan2(rightBis.y, rightBis.x) * 180) / Math.PI + 90;

  return {
    topTape: {
      x: topMidX + topInward.x * 1,
      y: topMidY + topInward.y * 1,
      angleDeg: topAngleDeg - 2.5,
    },
    leftTape: {
      x: tl.x + leftBis.x * 11,
      y: tl.y + leftBis.y * 11,
      angleDeg: leftTapeAngle,
    },
    rightTape: {
      x: tr.x + rightBis.x * 11,
      y: tr.y + rightBis.y * 11,
      angleDeg: rightTapeAngle,
    },
    pin: {
      x: topMidX + topInward.x * 11,
      y: topMidY + topInward.y * 11,
    },
  };
}

/**
 * Builds an offscreen canvas containing the crisp image composited inside its
 * minimal/polaroid paper frame or white die-cut sticker outline.
 * Used identically by BOTH live WarpedImageCanvas and 2x PNG export for 100% WYSIWYG parity.
 */
export function buildStyledImageSurface(
  img: HTMLImageElement | HTMLCanvasElement,
  width: number,
  height: number,
  options: {
    borderStyle: BorderStyle;
    clipShape?: BoardClipShape;
    clipSeed?: string;
    coverFit?: boolean;
    caption?: string;
    flipX?: boolean;
    warmHarmony?: boolean;
    cssFilter?: string;
    dpr?: number;
    reuseCanvas?: HTMLCanvasElement;
  }
): { canvas: HTMLCanvasElement; logicalWidth: number; logicalHeight: number } {
  const dpr = options.dpr ?? 2;
  const isPolaroid = options.borderStyle === 'polaroid';
  const isMinimal = options.borderStyle === 'minimal';
  const isSticker = options.borderStyle === 'sticker';
  const activeClipShape =
    options.clipShape && options.clipShape !== 'none' ? options.clipShape : undefined;

  const pad = isMinimal ? 8 : isPolaroid ? 12 : isSticker ? 6 : 0;
  const bottomExtra = isPolaroid ? 40 : 0;
  const logicalWidth = Math.max(10, width + (isSticker ? pad * 2 : 0));
  const logicalHeight = Math.max(10, height + bottomExtra + (isSticker ? pad * 2 : 0));

  const targetW = Math.round(logicalWidth * dpr);
  const targetH = Math.round(logicalHeight * dpr);
  const canvas = options.reuseCanvas || document.createElement('canvas');
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: !supportsCanvasFilter() });
  if (!ctx) return { canvas, logicalWidth, logicalHeight };

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, logicalWidth, logicalHeight);

  const effectiveFilter =
    options.cssFilter || (options.warmHarmony ? 'contrast(1.03) saturate(1.04) sepia(0.08)' : '');
  const canFilter = supportsCanvasFilter();

  const drawSourceImg = (
    targetCtx: CanvasRenderingContext2D,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    applyFilter = true,
    withClipShape = false
  ) => {
    const natW = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
    const natH = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;

    let sx = 0;
    let sy = 0;
    let sw = natW;
    let sh = natH;
    if (options.coverFit && natW > 0 && natH > 0 && dw > 0 && dh > 0) {
      const imgAspect = natW / natH;
      const boxAspect = dw / dh;
      if (Math.abs(imgAspect - boxAspect) > 0.01) {
        if (imgAspect > boxAspect) {
          sw = natH * boxAspect;
          sx = (natW - sw) / 2;
        } else {
          sh = natW / boxAspect;
          sy = (natH - sh) / 2;
        }
      }
    }

    targetCtx.save();
    if (withClipShape && activeClipShape) {
      applyClipShapePath(targetCtx, activeClipShape, dx, dy, dw, dh, options.clipSeed || '');
    }
    if (applyFilter && effectiveFilter && canFilter) {
      targetCtx.filter = effectiveFilter;
    }
    if (options.flipX) {
      targetCtx.translate(dx + dw, dy);
      targetCtx.scale(-1, 1);
      if (natW > 0 && natH > 0) {
        targetCtx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
      } else {
        targetCtx.drawImage(img, 0, 0, dw, dh);
      }
    } else if (natW > 0 && natH > 0) {
      targetCtx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    } else {
      targetCtx.drawImage(img, dx, dy, dw, dh);
    }
    targetCtx.restore();

    if (applyFilter && effectiveFilter && !canFilter) {
      applyCssFilterFallbackPixels(targetCtx, dx * dpr, dy * dpr, dw * dpr, dh * dpr, effectiveFilter);
    }
  };

  if (isMinimal || isPolaroid) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(0, 0, logicalWidth, logicalHeight, 3);
    ctx.fill();

    const innerW = Math.max(10, width - pad * 2);
    const innerH = Math.max(10, height - pad * 2);
    drawSourceImg(ctx, pad, pad, innerW, innerH, true, true);

    if (isPolaroid && options.caption) {
      const maxCapW = Math.max(24, logicalWidth - 14);
      let capSize = 17.5;
      ctx.font = `500 ${capSize}px "Caveat", cursive`;
      const measured = ctx.measureText(options.caption).width;
      if (measured > maxCapW) {
        capSize = Math.max(13, +(capSize * (maxCapW / measured)).toFixed(1));
        ctx.font = `500 ${capSize}px "Caveat", cursive`;
      }
      ctx.fillStyle = '#2A2723';
      ctx.textAlign = 'center';
      ctx.fillText(options.caption, logicalWidth / 2, logicalHeight - 14, maxCapW);
    }
    return { canvas, logicalWidth, logicalHeight };
  }

  if (isSticker) {
    // Build a crisp solid-white silhouette matching the image's alpha channel
    const sil = document.createElement('canvas');
    sil.width = Math.round(width * dpr);
    sil.height = Math.round(height * dpr);
    const sCtx = sil.getContext('2d');
    if (sCtx) {
      sCtx.scale(dpr, dpr);
      drawSourceImg(sCtx, 0, 0, width, height, false, true);
      sCtx.globalCompositeOperation = 'source-in';
      sCtx.fillStyle = '#FFFFFF';
      sCtx.fillRect(0, 0, width, height);

      // Stamp 12 radial offsets to create an authentic die-cut white sticker rim
      const steps = 12;
      const rim = 4.2;
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        ctx.drawImage(
          sil,
          pad + Math.cos(angle) * rim,
          pad + Math.sin(angle) * rim,
          width,
          height
        );
      }
    }
    sil.width = 0;
    sil.height = 0;
    drawSourceImg(ctx, pad, pad, width, height, true, true);
    return { canvas, logicalWidth, logicalHeight };
  }

  drawSourceImg(ctx, 0, 0, logicalWidth, logicalHeight, true, true);
  return { canvas, logicalWidth, logicalHeight };
}

/**
 * Draws a single textured triangle with tiny dilation to prevent hairline seams
 * between adjacent mesh triangles.
 */
function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  sx0: number, sy0: number,
  sx1: number, sy1: number,
  sx2: number, sy2: number,
  dx0: number, dy0: number,
  dx1: number, dy1: number,
  dx2: number, dy2: number
) {
  const det = (sx1 - sx0) * (sy2 - sy0) - (sx2 - sx0) * (sy1 - sy0);
  if (Math.abs(det) < 1e-6) return;

  const a = ((dx1 - dx0) * (sy2 - sy0) - (dx2 - dx0) * (sy1 - sy0)) / det;
  const c = ((dx2 - dx0) * (sx1 - sx0) - (dx1 - dx0) * (sx2 - sx0)) / det;
  const e = dx0 - a * sx0 - c * sy0;

  const b = ((dy1 - dy0) * (sy2 - sy0) - (dy2 - dy0) * (sy1 - sy0)) / det;
  const d = ((dy2 - dy0) * (sx1 - sx0) - (dy1 - dy0) * (sx2 - sx0)) / det;
  const f = dy0 - b * sx0 - d * sy0;

  // Slightly expand destination triangle from its centroid by 0.65px to seal sub-pixel seams
  const cx = (dx0 + dx1 + dx2) / 3;
  const cy = (dy0 + dy1 + dy2) / 3;
  const expand = (px: number, py: number) => {
    const vx = px - cx;
    const vy = py - cy;
    const len = Math.hypot(vx, vy) || 1;
    return [px + (vx / len) * 0.65, py + (vy / len) * 0.65];
  };

  const [ex0, ey0] = expand(dx0, dy0);
  const [ex1, ey1] = expand(dx1, dy1);
  const [ex2, ey2] = expand(dx2, dy2);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ex0, ey0);
  ctx.lineTo(ex1, ey1);
  ctx.lineTo(ex2, ey2);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/**
 * Renders an image warped freely to any 4 corners (tl, tr, br, bl) inside (width, height)
 * using a smooth subdivided bilinear/quad mesh.
 */
export function drawWarpedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  width: number,
  height: number,
  corners: QuadCorners,
  subdivisions = 10,
  flipX = false
) {
  const srcW = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
  const srcH = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;

  const [tl, tr, br, bl] = corners.map((p) => ({ x: p.x * width, y: p.y * height }));

  const interp = (u: number, v: number) => {
    const topX = tl.x + (tr.x - tl.x) * u;
    const topY = tl.y + (tr.y - tl.y) * u;
    const botX = bl.x + (br.x - bl.x) * u;
    const botY = bl.y + (br.y - bl.y) * u;
    return {
      x: topX + (botX - topX) * v,
      y: topY + (botY - topY) * v,
    };
  };

  for (let row = 0; row < subdivisions; row++) {
    const v0 = row / subdivisions;
    const v1 = (row + 1) / subdivisions;
    const sy0 = v0 * srcH;
    const sy1 = v1 * srcH;

    for (let col = 0; col < subdivisions; col++) {
      const u0 = col / subdivisions;
      const u1 = (col + 1) / subdivisions;
      const sx0 = (flipX ? 1 - u0 : u0) * srcW;
      const sx1 = (flipX ? 1 - u1 : u1) * srcW;

      const p00 = interp(u0, v0);
      const p10 = interp(u1, v0);
      const p11 = interp(u1, v1);
      const p01 = interp(u0, v1);

      drawTexturedTriangle(
        ctx, img,
        sx0, sy0, sx1, sy0, sx1, sy1,
        p00.x, p00.y, p10.x, p10.y, p11.x, p11.y
      );
      drawTexturedTriangle(
        ctx, img,
        sx0, sy0, sx1, sy1, sx0, sy1,
        p00.x, p00.y, p11.x, p11.y, p01.x, p01.y
      );
    }
  }
}

/**
 * Draws the subtle theme surface texture onto an export canvas (supports all 12 themes + custom color).
 */
export function drawThemeBackground(
  ctx: CanvasRenderingContext2D,
  theme: BoardTheme,
  width: number,
  height: number,
  customBgColor?: string
) {
  if (customBgColor) {
    ctx.fillStyle = customBgColor;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, theme.canvasBg);
  grad.addColorStop(1, theme.canvasAccent);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (theme.texture === 'starlight') {
    for (let i = 0; i < 160; i++) {
      const x = rand() * width;
      const y = rand() * height;
      const r = rand() * 1.4 + 0.3;
      ctx.fillStyle = `rgba(243, 232, 206, ${rand() * 0.45 + 0.1})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme.texture === 'dotgrid') {
    ctx.fillStyle = 'rgba(98, 86, 68, 0.22)';
    const step = 24;
    for (let y = step; y < height; y += step) {
      for (let x = step; x < width; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (theme.texture === 'cork') {
    for (let i = 0; i < 1800; i++) {
      const x = rand() * width;
      const y = rand() * height;
      const w = rand() * 4 + 1;
      const h = rand() * 2 + 1;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(92, 62, 34, 0.11)' : 'rgba(255, 240, 215, 0.12)';
      ctx.fillRect(x, y, w, h);
    }
  } else if (theme.texture === 'linen' || theme.texture === 'mist') {
    ctx.strokeStyle = theme.texture === 'mist' ? 'rgba(54, 76, 94, 0.045)' : 'rgba(70, 88, 72, 0.045)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 7) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 7) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (theme.texture === 'stone') {
    for (let i = 0; i < 1600; i++) {
      const x = rand() * width;
      const y = rand() * height;
      const w = rand() * 8 + 2;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(110, 102, 90, 0.055)' : 'rgba(255, 252, 245, 0.09)';
      ctx.fillRect(x, y, w, 1.5);
    }
  } else if (theme.texture === 'velvet' || theme.texture === 'matcha' || theme.texture === 'wine') {
    // Soft editorial radial spotlight + fine matte grain
    const spot = ctx.createRadialGradient(width * 0.5, height * 0.35, 20, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
    spot.addColorStop(0, 'rgba(255, 244, 224, 0.075)');
    spot.addColorStop(1, 'rgba(0, 0, 0, 0.18)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 1200; i++) {
      const x = rand() * width;
      const y = rand() * height;
      ctx.fillStyle = `rgba(255, 248, 236, ${rand() * 0.04})`;
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  } else {
    const count = theme.texture === 'kraft' ? 1400 : 850;
    for (let i = 0; i < count; i++) {
      const x = rand() * width;
      const y = rand() * height;
      ctx.fillStyle =
        theme.texture === 'kraft'
          ? `rgba(110, 82, 54, ${rand() * 0.08})`
          : theme.texture === 'blush'
          ? `rgba(148, 98, 92, ${rand() * 0.05})`
          : `rgba(80, 75, 65, ${rand() * 0.04})`;
      ctx.fillRect(x, y, rand() * 2 + 1, rand() * 2 + 1);
    }
  }
}

export function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number
) {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.max(width / iw, height / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
}

function drawWashiTape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  angleDeg: number,
  tapeColor?: BoardItem['tapeColor']
) {
  const palette = getTapeColors(tapeColor);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.fillStyle = palette.fill;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.restore();
}

function drawPushPin(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.32)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 3;
  const g = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, 8);
  g.addColorStop(0, '#E3B878');
  g.addColorStop(0.65, '#B78443');
  g.addColorStop(1, '#7D5524');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const safeMaxW = Math.max(1, maxWidth);
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      if (ctx.measureText(word).width > safeMaxW) {
        if (current) lines.push(current);
        current = '';
        for (const char of word) {
          if (current && ctx.measureText(current + char).width > safeMaxW) {
            lines.push(current);
            current = '';
          }
          current += char;
        }
        continue;
      }
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > safeMaxW && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

type NoteContent = Pick<BoardItem,'fontFamily'|'text'|'fontSize'|'width'>;
function noteLines(ctx: CanvasRenderingContext2D, note: NoteContent) {
  const spec = getTextFontSpec(note.fontFamily);
  const size = note.fontSize || 28;
  ctx.font = `${spec.weight} ${size}px ${spec.canvasFamily}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = parseFloat(spec.letterSpacing) * size + 'px';
  return wrapTextLines(ctx, note.text || '', note.width - 36);
}

let measureContext: CanvasRenderingContext2D | null = null;
export function noteMinHeight(note: NoteContent) {
  measureContext ??= document.createElement('canvas').getContext('2d');
  const lines = measureContext ? noteLines(measureContext, note).length : 1;
  return Math.ceil(24 + lines * (note.fontSize || 28) * 1.2);
}

export function drawNote(ctx: CanvasRenderingContext2D, item: BoardItem, theme: BoardTheme) {
  const paint = notePaint(item, theme.canvasBg, theme.inkColor);
  ctx.save();
  if (paint.filled) {
    ctx.shadowColor = 'rgba(24,22,18,0.12)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = paint.background;
    ctx.beginPath();
    ctx.roundRect(0, 0, item.width, item.height, 4);
    ctx.fill();
  }
  ctx.shadowColor = 'transparent';
  const lines = noteLines(ctx, item);
  ctx.fillStyle = paint.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lineH = (item.fontSize || 28) * 1.2;
  const y = (item.height - (lines.length - 1) * lineH) / 2;
  lines.forEach((line,i) => ctx.fillText(line, item.width / 2, y + i * lineH));
  ctx.restore();
}

export async function renderBoardToCanvas(
  state: BoardState,
  lang: Language,
  options: { scale?: number; includeSignature?: boolean } = {}
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  const scale = options.scale ?? 2;
  const dims = BOARD_RATIOS[state.ratioId] || BOARD_RATIOS.desktop;
  const theme = resolveBoardTheme(state);

  const canvas = document.createElement('canvas');
  canvas.width = dims.width * scale;
  canvas.height = dims.height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  ctx.scale(scale, scale);
  drawThemeBackground(ctx, theme, dims.width, dims.height, state.customBgColor);

  if (state.customBgImage) {
    try {
      const bgImg = await loadImage(state.customBgImage);
      drawCoverImage(ctx, bgImg, dims.width, dims.height);
    } catch {
      // Fallback to theme background if custom bg fails
    }
  }

  const sorted = [...state.items].sort((a, b) => a.zIndex - b.zIndex);

  for (const item of sorted) {
    ctx.save();
    ctx.globalAlpha = Math.max(0.15, Math.min(1, item.opacity ?? 1));
    const bottomExtra = item.type === 'image' && item.borderStyle === 'polaroid' ? 40 : 0;
    const visualH = item.height + bottomExtra;
    const cx = item.x + item.width / 2;
    const cy = item.y + visualH / 2;
    ctx.translate(cx, cy);
    ctx.rotate((item.rotation * Math.PI) / 180);
    ctx.translate(-item.width / 2, -visualH / 2);

    if (item.type === 'image' && item.src) {
      try {
        const img = await loadImage(item.src);
        const warped = isWarped(item.corners);

        const styled = buildStyledImageSurface(img, item.width, item.height, {
          borderStyle: item.borderStyle,
          clipShape: item.clipShape,
          clipSeed: item.id,
          coverFit: shouldUseCoverFit(item),
          caption: item.caption,
          flipX: item.flipX,
          warmHarmony: item.warmHarmony,
          cssFilter: resolveItemCssFilter(state.boardFilter, item.warmHarmony, item.isSticker),
          dpr: scale,
        });

        const stickerOffset = item.borderStyle === 'sticker' ? -6 : 0;

        if (item.shadow || item.borderStyle === 'sticker') {
          ctx.shadowColor = theme.isDark ? 'rgba(0,0,0,0.55)' : 'rgba(28, 25, 20, 0.22)';
          ctx.shadowBlur = 22;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 10;
        }

        if (warped) {
          const pad = getWarpPad(styled.logicalWidth, styled.logicalHeight);
          const warpCanvas = document.createElement('canvas');
          warpCanvas.width = Math.round((styled.logicalWidth + pad * 2) * scale);
          warpCanvas.height = Math.round((styled.logicalHeight + pad * 2) * scale);
          const wCtx = warpCanvas.getContext('2d');
          if (wCtx) {
            wCtx.scale(scale, scale);
            wCtx.translate(pad, pad);
            drawWarpedImage(
              wCtx,
              styled.canvas,
              styled.logicalWidth,
              styled.logicalHeight,
              item.corners,
              14,
              false
            );
            ctx.drawImage(
              warpCanvas,
              stickerOffset - pad,
              stickerOffset - pad,
              styled.logicalWidth + pad * 2,
              styled.logicalHeight + pad * 2
            );
          }
          warpCanvas.width = 0;
          warpCanvas.height = 0;
        } else {
          ctx.drawImage(
            styled.canvas,
            stickerOffset,
            stickerOffset,
            styled.logicalWidth,
            styled.logicalHeight
          );
        }

        // Release per-item offscreen GPU buffer immediately (iOS Safari canvas budget safety)
        styled.canvas.width = 0;
        styled.canvas.height = 0;

        // Dynamic warped-corner Decorations (1:1 parity with Live BoardCanvas)
        ctx.shadowColor = 'transparent';
        const deco = computeDecorationTransforms(item.corners, item.width, visualH);

        if (item.decoration === 'tape-top') {
          drawWashiTape(ctx, deco.topTape.x, deco.topTape.y, 74, 20, deco.topTape.angleDeg, item.tapeColor);
        } else if (item.decoration === 'tape-corners') {
          drawWashiTape(ctx, deco.leftTape.x, deco.leftTape.y, 56, 16, deco.leftTape.angleDeg, item.tapeColor);
          drawWashiTape(ctx, deco.rightTape.x, deco.rightTape.y, 56, 16, deco.rightTape.angleDeg, item.tapeColor);
        } else if (item.decoration === 'pin') {
          drawPushPin(ctx, deco.pin.x, deco.pin.y);
        }

        // Self portrait badge
        if (item.isSelfPortrait) {
          ctx.save();
          const badgeText = t(lang, 'selfBadge');
          ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
          const tw = ctx.measureText(badgeText).width + 20;
          const bx = item.width / 2 - tw / 2;
          const by = visualH - 12;
          ctx.fillStyle = '#18181B';
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, 24, 12);
          ctx.fill();
          ctx.fillStyle = '#FAF9F6';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, item.width / 2, by + 12);
          ctx.restore();
        }

        // Achieved Stamp
        if (item.achieved) {
          ctx.save();
          ctx.translate(item.width * 0.72, visualH * 0.24);
          ctx.rotate(-0.22);
          const stampText = t(lang, 'achievedStamp');
          ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
          const sw = ctx.measureText(stampText).width + 18;
          ctx.fillStyle = 'rgba(255, 250, 245, 0.9)';
          ctx.strokeStyle = '#9E3832';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-sw / 2, -13, sw, 26, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#9E3832';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(stampText, 0, 1);
          ctx.restore();
        }
      } catch {
        // Skip broken image gracefully
      }
    } else if (item.type === 'text' && item.text) {
      drawNote(ctx, item, theme);
    }

    ctx.restore();
  }

  // Personal Mantra footer if sealed
  if (state.personalMantra) {
    ctx.save();
    ctx.font = 'italic 20px "Instrument Serif", Georgia, serif';
    const customRgb = state.customBgColor ? parseHexRgb(state.customBgColor) : null;
    const mantraInk = customRgb
      ? computeRelativeLuminance(customRgb[0], customRgb[1], customRgb[2]) < 0.45
        ? 'rgba(250, 246, 238, 0.86)'
        : 'rgba(28, 25, 23, 0.72)'
      : theme.mutedInk;
    ctx.fillStyle = mantraInk;
    ctx.textAlign = 'left';
    const mantraMaxW = Math.max(120, dims.width - 210);
    ctx.fillText(`“${state.personalMantra}”`, 28, dims.height - 22, mantraMaxW);
    ctx.restore();
  }

  // Top-layer Editorial Magazine Signature with real pixel-luminance auto-contrast
  if (options.includeSignature !== false && state.showSignature !== false) {
    ctx.save();
    const subText = `·  ${getBoardPeriodLabel(state)}`;
    const brandText = 'M I N E';

    ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
    const subWidth = ctx.measureText(subText).width;
    ctx.font = '600 17px "Instrument Serif", Georgia, serif';
    const brandWidth = ctx.measureText(brandText).width;

    const totalTextW = brandWidth + 8 + subWidth;
    const padX = 11;
    const pillH = 26;
    const pillW = totalTextW + padX * 2;
    const pillX = Math.max(12, dims.width - 18 - pillW);
    const pillY = Math.max(12, dims.height - 12 - pillH);

    const sigBox = getSignatureBox(dims.width, dims.height);
    const hasOverlap = Boolean(findTopOverlappingItem(state.items, sigBox));
    const hasCustomBg = Boolean(state.customBgColor || state.customBgImage);

    let meanLuminance = theme.isDark ? 0.14 : 0.92;
    let contrastSpread = 0;
    try {
      const px = Math.max(0, Math.floor(pillX * scale));
      const py = Math.max(0, Math.floor(pillY * scale));
      const pw = Math.max(1, Math.min(canvas.width - px, Math.ceil(pillW * scale)));
      const ph = Math.max(1, Math.min(canvas.height - py, Math.ceil(pillH * scale)));
      const imgData = ctx.getImageData(px, py, pw, ph);
      const stats = analyzeRgbaBuffer(imgData.data);
      meanLuminance = stats.meanLuminance;
      contrastSpread = stats.contrastSpread;
    } catch {
      // Fallback to theme polarity if canvas is ever tainted
    }

    const palette = pickSignaturePalette({
      meanLuminance,
      contrastSpread,
      hasOverlap,
      hasCustomBg,
      fallbackInk: theme.inkColor,
    });

    if (palette.pillBg) {
      const r = pillH / 2;
      ctx.beginPath();
      ctx.moveTo(pillX + r, pillY);
      ctx.lineTo(pillX + pillW - r, pillY);
      ctx.quadraticCurveTo(pillX + pillW, pillY, pillX + pillW, pillY + r);
      ctx.lineTo(pillX + pillW, pillY + pillH - r);
      ctx.quadraticCurveTo(pillX + pillW, pillY + pillH, pillX + pillW - r, pillY + pillH);
      ctx.lineTo(pillX + r, pillY + pillH);
      ctx.quadraticCurveTo(pillX, pillY + pillH, pillX, pillY + pillH - r);
      ctx.lineTo(pillX, pillY + r);
      ctx.quadraticCurveTo(pillX, pillY, pillX + r, pillY);
      ctx.closePath();
      ctx.fillStyle = palette.pillBg;
      ctx.fill();
      if (palette.pillBorder) {
        ctx.strokeStyle = palette.pillBorder;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    const rightX = pillX + pillW - (palette.pillBg ? padX : 4);
    const baseY = pillY + 18;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = palette.textColor;

    ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
    ctx.globalAlpha = palette.pillBg ? 0.86 : 0.72;
    ctx.fillText(subText, rightX, baseY);

    ctx.font = '600 17px "Instrument Serif", Georgia, serif';
    ctx.globalAlpha = palette.pillBg ? 0.98 : 0.88;
    ctx.fillText(brandText, rightX - subWidth - 8, baseY);
    ctx.restore();
  }

  return canvas;
}

/**
 * Renders the complete MINE board as a crisp PNG Blob (preferred for downloads,
 * ObjectURL previews, and Web Share API — avoids multi-MB base64 DOM bloat).
 */
export async function renderBoardToBlob(
  state: BoardState,
  lang: Language,
  options: { scale?: number; includeSignature?: boolean } = {}
): Promise<Blob> {
  const canvas = await renderBoardToCanvas(state, lang, options);
  try {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
    });
    return blob;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Renders the complete MINE board as a Data URL (used by Mind Movie & Wrapped thumbnail composition).
 */
export async function renderBoardToDataUrl(
  state: BoardState,
  lang: Language,
  options: { scale?: number; includeSignature?: boolean } = {}
): Promise<string> {
  const canvas = await renderBoardToCanvas(state, lang, options);
  try {
    return canvas.toDataURL('image/png');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Adapts a non-phone (e.g., 16:10 Desktop or 3:4 Poster) vision board into a crisp 1260×2240 (9:16)
 * phone lockscreen wallpaper PNG Blob matching the user's chosen fit mode:
 * - `'contain'`: full intact board framed below the 09:41 lockscreen clock over seamless theme background
 * - `'rotate90'`: full intact board rotated +90° clockwise to fill the tall screen large & uncropped
 * - `'cover'`: full-bleed vertical fill with user-selected horizontal focusX (0..100)
 */
export async function renderAdaptedPhoneWallpaperBlob(
  state: BoardState,
  lang: Language,
  options: {
    fitMode: PhoneWallpaperFitMode;
    focusX?: number;
    includeSignature?: boolean;
  }
): Promise<Blob> {
  const srcCanvas = await renderBoardToCanvas(state, lang, {
    scale: 2,
    includeSignature: options.includeSignature,
  });

  const phoneDims = BOARD_RATIOS.phone;
  const outW = phoneDims.width * 2; // 1260
  const outH = phoneDims.height * 2; // 2240
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;

  try {
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) throw new Error('Canvas 2D unavailable');

    const theme = resolveBoardTheme(state);
    drawThemeBackground(outCtx, theme, outW, outH, state.customBgColor);

    if (options.fitMode !== 'cover') {
      if (state.customBgImage) {
        try {
          const bgImg = await loadImage(state.customBgImage);
          drawCoverImage(outCtx, bgImg, outW, outH);
          outCtx.fillStyle = theme.isDark ? 'rgba(14, 14, 18, 0.36)' : 'rgba(250, 248, 244, 0.28)';
          outCtx.fillRect(0, 0, outW, outH);
        } catch {
          // Theme backdrop already painted
        }
      } else {
        outCtx.fillStyle = theme.isDark ? 'rgba(0, 0, 0, 0.2)' : 'rgba(28, 25, 20, 0.045)';
        outCtx.fillRect(0, 0, outW, outH);
      }
    }

    const tx = computePhoneWallpaperTransform(
      srcCanvas.width,
      srcCanvas.height,
      outW,
      outH,
      options.fitMode,
      options.focusX ?? 50
    );

    if (tx.fitMode === 'cover') {
      outCtx.drawImage(srcCanvas, tx.drawX, tx.drawY, tx.drawW, tx.drawH);
    } else {
      outCtx.save();
      outCtx.translate(tx.centerX, tx.centerY);
      if (tx.rotationRad !== 0) {
        outCtx.rotate(tx.rotationRad);
      }

      // Soft elevated artboard shadow
      outCtx.save();
      outCtx.shadowColor = theme.isDark ? 'rgba(0, 0, 0, 0.54)' : 'rgba(28, 25, 20, 0.18)';
      outCtx.shadowBlur = 44;
      outCtx.shadowOffsetY = 18;
      outCtx.fillStyle = state.customBgColor || theme.canvasBg;
      outCtx.beginPath();
      outCtx.roundRect(-tx.drawW / 2, -tx.drawH / 2, tx.drawW, tx.drawH, tx.cornerRadius);
      outCtx.fill();
      outCtx.restore();

      // Clipped crisp board surface
      outCtx.save();
      outCtx.beginPath();
      outCtx.roundRect(-tx.drawW / 2, -tx.drawH / 2, tx.drawW, tx.drawH, tx.cornerRadius);
      outCtx.clip();
      outCtx.drawImage(srcCanvas, -tx.drawW / 2, -tx.drawH / 2, tx.drawW, tx.drawH);
      outCtx.restore();

      // Delicate hairline edge
      outCtx.strokeStyle = theme.isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(24, 24, 27, 0.1)';
      outCtx.lineWidth = 2;
      outCtx.beginPath();
      outCtx.roundRect(-tx.drawW / 2, -tx.drawH / 2, tx.drawW, tx.drawH, tx.cornerRadius);
      outCtx.stroke();

      outCtx.restore();
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Phone PNG encode failed'))), 'image/png');
    });
    return blob;
  } finally {
    srcCanvas.width = 0;
    srcCanvas.height = 0;
    outCanvas.width = 0;
    outCanvas.height = 0;
  }
}

