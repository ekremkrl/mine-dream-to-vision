import { BOARD_RATIOS, DEFAULT_CORNERS, type BoardItem, type BoardState, type Language, type QuadCorners } from '../types/board';
import { getThemeById, type BoardTheme } from '../data/themes';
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

  // Slightly expand destination triangle from its centroid by 0.6px to seal sub-pixel seams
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

  // Subtle deterministic tactile texture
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
    // Paper / Kraft fine organic grain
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

function drawWashiTape(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, angleDeg: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.fillStyle = 'rgba(237, 229, 212, 0.78)';
  ctx.strokeStyle = 'rgba(180, 168, 145, 0.35)';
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
 * Renders the complete MyVision board at 2x Retina quality for download or preview.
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
    const cx = item.x + item.width / 2;
    const cy = item.y + item.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((item.rotation * Math.PI) / 180);
    ctx.translate(-item.width / 2, -item.height / 2);

    if (item.type === 'image' && item.src) {
      try {
        const img = await loadImage(item.src);
        const pad =
          item.borderStyle === 'minimal' ? 8 : item.borderStyle === 'polaroid' ? 12 : 0;
        const bottomExtra = item.borderStyle === 'polaroid' ? 40 : 0;

        const warped = isWarped(item.corners);

        // Draw frame / shadow container
        if (item.shadow) {
          ctx.shadowColor = theme.isDark ? 'rgba(0,0,0,0.55)' : 'rgba(28, 25, 20, 0.22)';
          ctx.shadowBlur = 22;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 10;
        }

        if ((item.borderStyle === 'minimal' || item.borderStyle === 'polaroid') && !warped) {
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.roundRect(0, 0, item.width, item.height + bottomExtra, 3);
          ctx.fill();
          ctx.shadowColor = 'transparent';
        }

        if (item.borderStyle === 'sticker' && !warped) {
          // Subtle sticker paper outline behind transparent PNG
          ctx.shadowColor = '#FFFFFF';
          ctx.shadowBlur = 0;
        }

        const innerW = Math.max(10, item.width - pad * 2);
        const innerH = Math.max(10, item.height - pad * 2);

        ctx.save();
        if (item.warmHarmony) {
          ctx.filter = 'contrast(1.03) saturate(1.04) sepia(0.08)';
        }

        if (warped) {
          drawWarpedImage(ctx, img, item.width, item.height, item.corners, 14, !!item.flipX);
        } else {
          ctx.save();
          if (item.flipX) {
            ctx.translate(pad + innerW, pad);
            ctx.scale(-1, 1);
            ctx.drawImage(img, 0, 0, innerW, innerH);
          } else {
            ctx.drawImage(img, pad, pad, innerW, innerH);
          }
          ctx.restore();
        }
        ctx.restore();

        // Polaroid caption
        if (item.borderStyle === 'polaroid' && !warped && item.caption) {
          ctx.shadowColor = 'transparent';
          ctx.fillStyle = '#2A2723';
          ctx.font = '500 18px "Caveat", cursive';
          ctx.textAlign = 'center';
          ctx.fillText(item.caption, item.width / 2, item.height + bottomExtra - 14, item.width - 20);
        }

        // Decorations
        ctx.shadowColor = 'transparent';
        const topMidX = ((item.corners[0].x + item.corners[1].x) / 2) * item.width;
        const topMidY = ((item.corners[0].y + item.corners[1].y) / 2) * item.height;

        if (item.decoration === 'tape-top') {
          drawWashiTape(ctx, topMidX, topMidY + 2, 74, 20, -2.5);
        } else if (item.decoration === 'tape-corners') {
          drawWashiTape(ctx, item.corners[0].x * item.width + 12, item.corners[0].y * item.height + 10, 56, 16, -38);
          drawWashiTape(ctx, item.corners[1].x * item.width - 12, item.corners[1].y * item.height + 10, 56, 16, 38);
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
          const by = item.height + bottomExtra - 12;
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
          ctx.translate(item.width * 0.72, item.height * 0.24);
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
      const padY = 12;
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

      // Simple word wrap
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
        ctx.fillText(line, item.width / 2, startY + idx * lineH + padY * 0);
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
