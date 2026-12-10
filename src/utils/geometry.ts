import {
  BOARD_RATIOS,
  DEFAULT_CORNERS,
  type BoardItem,
  type BoardRatioId,
  type BoardState,
  type BorderStyle,
  type Language,
  type QuadCorners,
} from '../types/board';
import { getThemeById, type BoardTheme } from '../data/themes';
import { getTapeColors } from '../data/stickers';
import { t } from '../i18n/translations';
import { loadImage } from './storage';

export function isWarped(corners: QuadCorners): boolean {
  const eps = 0.004;
  return corners.some(
    (pt, idx) =>
      Math.abs(pt.x - DEFAULT_CORNERS[idx].x) > eps ||
      Math.abs(pt.y - DEFAULT_CORNERS[idx].y) > eps
  );
}

/**
 * Smartly reflows all items when switching canvas aspect ratio (e.g., 16:10 Desktop -> 9:16 Phone)
 * so no photos get clipped off-screen and Phone Lock Screen keeps the top 09:41 clock zone clear.
 */
export function reflowItemsForRatio(
  items: BoardItem[],
  fromRatio: BoardRatioId,
  toRatio: BoardRatioId
): BoardItem[] {
  if (fromRatio === toRatio || items.length === 0) return items;

  const toDims = BOARD_RATIOS[toRatio];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const item of items) {
    const extraH = item.type === 'image' && item.borderStyle === 'polaroid' ? 40 : 0;
    minX = Math.min(minX, item.x);
    minY = Math.min(minY, item.y);
    maxX = Math.max(maxX, item.x + item.width);
    maxY = Math.max(maxY, item.y + item.height + extraH);
  }

  const bboxW = Math.max(120, maxX - minX);
  const bboxH = Math.max(120, maxY - minY);

  const marginX = toRatio === 'phone' ? 22 : 34;
  const topSafe = toRatio === 'phone' ? 168 : 30;
  const bottomSafe = 46;

  const availW = Math.max(180, toDims.width - marginX * 2);
  const availH = Math.max(220, toDims.height - topSafe - bottomSafe);

  const scale = Math.max(0.32, Math.min(availW / bboxW, availH / bboxH, 1.15));

  const scaledW = bboxW * scale;
  const scaledH = bboxH * scale;
  const offsetX = marginX + (availW - scaledW) / 2;
  const offsetY = topSafe + (availH - scaledH) / 2;

  return items.map((item) => {
    const extraH = item.type === 'image' && item.borderStyle === 'polaroid' ? 40 : 0;
    const nextW = Math.max(68, Math.round(item.width * scale));
    const nextH = Math.max(44, Math.round(item.height * scale));
    const rawX = Math.round(offsetX + (item.x - minX) * scale);
    const rawY = Math.round(offsetY + (item.y - minY) * scale);

    const maxAllowedX = Math.max(marginX, toDims.width - marginX - nextW);
    const maxAllowedY = Math.max(topSafe, toDims.height - bottomSafe - (nextH + extraH));

    return {
      ...item,
      x: Math.max(marginX, Math.min(maxAllowedX, rawX)),
      y: Math.max(topSafe, Math.min(maxAllowedY, rawY)),
      width: nextW,
      height: nextH,
      fontSize:
        item.type === 'text' && item.fontSize
          ? Math.max(14, Math.min(44, Math.round(item.fontSize * scale)))
          : item.fontSize,
    };
  });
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
    caption?: string;
    flipX?: boolean;
    warmHarmony?: boolean;
    dpr?: number;
  }
): { canvas: HTMLCanvasElement; logicalWidth: number; logicalHeight: number } {
  const dpr = options.dpr ?? 2;
  const isPolaroid = options.borderStyle === 'polaroid';
  const isMinimal = options.borderStyle === 'minimal';
  const isSticker = options.borderStyle === 'sticker';

  const pad = isMinimal ? 8 : isPolaroid ? 12 : isSticker ? 6 : 0;
  const bottomExtra = isPolaroid ? 40 : 0;
  const logicalWidth = Math.max(10, width + (isSticker ? pad * 2 : 0));
  const logicalHeight = Math.max(10, height + bottomExtra + (isSticker ? pad * 2 : 0));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(logicalWidth * dpr);
  canvas.height = Math.round(logicalHeight * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, logicalWidth, logicalHeight };

  ctx.scale(dpr, dpr);

  const drawSourceImg = (targetCtx: CanvasRenderingContext2D, dx: number, dy: number, dw: number, dh: number) => {
    targetCtx.save();
    if (options.warmHarmony) {
      targetCtx.filter = 'contrast(1.03) saturate(1.04) sepia(0.08)';
    }
    if (options.flipX) {
      targetCtx.translate(dx + dw, dy);
      targetCtx.scale(-1, 1);
      targetCtx.drawImage(img, 0, 0, dw, dh);
    } else {
      targetCtx.drawImage(img, dx, dy, dw, dh);
    }
    targetCtx.restore();
  };

  if (isMinimal || isPolaroid) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(0, 0, logicalWidth, logicalHeight, 3);
    ctx.fill();

    const innerW = Math.max(10, width - pad * 2);
    const innerH = Math.max(10, height - pad * 2);
    drawSourceImg(ctx, pad, pad, innerW, innerH);

    if (isPolaroid && options.caption) {
      ctx.fillStyle = '#2A2723';
      ctx.font = '500 18px "Caveat", cursive';
      ctx.textAlign = 'center';
      ctx.fillText(options.caption, logicalWidth / 2, logicalHeight - 14, logicalWidth - 20);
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
      drawSourceImg(sCtx, 0, 0, width, height);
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
    drawSourceImg(ctx, pad, pad, width, height);
    return { canvas, logicalWidth, logicalHeight };
  }

  drawSourceImg(ctx, 0, 0, logicalWidth, logicalHeight);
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
 * Draws the subtle theme surface texture onto an export canvas.
 */
export function drawThemeBackground(
  ctx: CanvasRenderingContext2D,
  theme: BoardTheme,
  width: number,
  height: number
) {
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
  } else if (theme.texture === 'cork') {
    for (let i = 0; i < 1800; i++) {
      const x = rand() * width;
      const y = rand() * height;
      const w = rand() * 4 + 1;
      const h = rand() * 2 + 1;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(92, 62, 34, 0.11)' : 'rgba(255, 240, 215, 0.12)';
      ctx.fillRect(x, y, w, h);
    }
  } else if (theme.texture === 'linen') {
    ctx.strokeStyle = 'rgba(70, 88, 72, 0.045)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else {
    const count = theme.texture === 'kraft' ? 1400 : 800;
    for (let i = 0; i < count; i++) {
      const x = rand() * width;
      const y = rand() * height;
      ctx.fillStyle =
        theme.texture === 'kraft'
          ? `rgba(110, 82, 54, ${rand() * 0.08})`
          : `rgba(80, 75, 65, ${rand() * 0.04})`;
      ctx.fillRect(x, y, rand() * 2 + 1, rand() * 2 + 1);
    }
  }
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

/**
 * Renders the complete MINE board at 2x Retina quality for download or preview,
 * preserving die-cut stickers, warped Polaroid/minimal frames, tapes, stamps, and mantras.
 */
export async function renderBoardToDataUrl(
  state: BoardState,
  lang: Language,
  options: { scale?: number; includeSignature?: boolean } = {}
): Promise<string> {
  const scale = options.scale ?? 2;
  const dims = BOARD_RATIOS[state.ratioId];
  const theme = getThemeById(state.themeId);

  const canvas = document.createElement('canvas');
  canvas.width = dims.width * scale;
  canvas.height = dims.height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  ctx.scale(scale, scale);
  drawThemeBackground(ctx, theme, dims.width, dims.height);

  const sorted = [...state.items].sort((a, b) => a.zIndex - b.zIndex);

  for (const item of sorted) {
    ctx.save();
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

        // Composite the framed / sticker card onto a crisp offscreen surface
        const styled = buildStyledImageSurface(img, item.width, item.height, {
          borderStyle: item.borderStyle,
          caption: item.caption,
          flipX: item.flipX,
          warmHarmony: item.warmHarmony,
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
          // Render warped card to an intermediate canvas first so drop shadow wraps cleanly around the entire mesh
          const pad = 120;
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
              false // flipX already applied inside styled.canvas
            );
            ctx.drawImage(
              warpCanvas,
              stickerOffset - pad,
              stickerOffset - pad,
              styled.logicalWidth + pad * 2,
              styled.logicalHeight + pad * 2
            );
          }
        } else {
          ctx.drawImage(
            styled.canvas,
            stickerOffset,
            stickerOffset,
            styled.logicalWidth,
            styled.logicalHeight
          );
        }

        // Decorations
        ctx.shadowColor = 'transparent';
        const topMidX = ((item.corners[0].x + item.corners[1].x) / 2) * item.width;
        const topMidY = ((item.corners[0].y + item.corners[1].y) / 2) * visualH;

        if (item.decoration === 'tape-top') {
          drawWashiTape(ctx, topMidX, topMidY + 2, 74, 20, -2.5, item.tapeColor);
        } else if (item.decoration === 'tape-corners') {
          drawWashiTape(ctx, item.corners[0].x * item.width + 12, item.corners[0].y * visualH + 10, 56, 16, -38, item.tapeColor);
          drawWashiTape(ctx, item.corners[1].x * item.width - 12, item.corners[1].y * visualH + 10, 56, 16, 38, item.tapeColor);
        } else if (item.decoration === 'pin') {
          drawPushPin(ctx, topMidX, topMidY + 12);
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
      const padX = 18;
      if (item.textBg === 'paper') {
        ctx.shadowColor = 'rgba(24, 22, 18, 0.12)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(0, 0, item.width, item.height, 4);
        ctx.fill();
      } else if (item.textBg === 'dark') {
        ctx.shadowColor = 'rgba(0,0,0,0.22)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = '#18181B';
        ctx.beginPath();
        ctx.roundRect(0, 0, item.width, item.height, 4);
        ctx.fill();
      }
      ctx.shadowColor = 'transparent';

      const size = item.fontSize || 28;
      const family =
        item.fontFamily === 'serif'
          ? '"Instrument Serif", Georgia, serif'
          : item.fontFamily === 'handwriting'
          ? '"Caveat", cursive'
          : '"Plus Jakarta Sans", sans-serif';
      ctx.font = `${item.fontFamily === 'sans' ? '600' : '400'} ${size}px ${family}`;
      ctx.fillStyle =
        item.textColor ||
        (item.textBg === 'dark' ? '#FAF9F6' : item.textBg === 'paper' ? '#1C1B18' : theme.inkColor);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const words = item.text.split(' ');
      const lines: string[] = [];
      let current = '';
      const maxW = item.width - padX * 2;
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (ctx.measureText(test).width > maxW && current) {
          lines.push(current);
          current = word;
        } else {
          current = test;
        }
      }
      if (current) lines.push(current);

      const lineH = size * 1.24;
      const startY = item.height / 2 - ((lines.length - 1) * lineH) / 2;
      lines.forEach((line, idx) => {
        ctx.fillText(line, item.width / 2, startY + idx * lineH);
      });
    }

    ctx.restore();
  }

  // Personal Mantra footer if sealed
  if (state.personalMantra) {
    ctx.save();
    ctx.font = 'italic 20px "Instrument Serif", Georgia, serif';
    ctx.fillStyle = theme.mutedInk;
    ctx.textAlign = 'left';
    ctx.fillText(`“${state.personalMantra}”`, 28, dims.height - 22);
    ctx.restore();
  }

  if (options.includeSignature !== false) {
    ctx.save();
    ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = theme.mutedInk;
    ctx.globalAlpha = 0.72;
    ctx.textAlign = 'right';
    ctx.fillText(`MINE · Dream to Vision ${state.year}`, dims.width - 26, dims.height - 20);
    ctx.restore();
  }

  return canvas.toDataURL('image/png');
}

export function getItemBoundingRatio(item: BoardItem): number {
  return item.width / Math.max(1, item.height);
}
