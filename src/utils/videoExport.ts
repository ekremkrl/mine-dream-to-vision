import {
  getBoardPeriodLabel,
  type BoardItem,
  type BoardState,
  type Language,
} from '../types/board';
import { resolveBoardTheme } from '../data/themes';
import { getTapeColors } from '../data/stickers';
import { CATEGORY_LABELS, ZODIAC_META, t } from '../i18n/translations';
import {
  buildStyledImageSurface,
  computeDecorationTransforms,
  drawCoverImage,
  drawThemeBackground,
  drawWarpedImage,
  getTextFontSpec,
  isWarped,
  reflowItemsForRatio,
  renderBoardToCanvas,
  wrapTextLines,
} from './geometry';
import { resolveVideoExportGeometry, type VideoFormatMode } from './boardBounds';
import { loadImage } from './storage';
import { computeDailySky } from './astronomy';
import {
  applyCssFilterFallbackPixels,
  extractBoardColorDna,
  resolveItemCssFilter,
  supportsCanvasFilter,
} from './colorDna';
import { shouldUseCoverFit } from './clipShapes';

export type { VideoFormatMode };
export { resolveVideoExportGeometry };
export type ReelsPacing = 'fast' | 'cinematic';
export type ReelsStyle = 'timelapse' | 'cinematic';

function easeOutBack(x: number): number {
  const c1 = 1.35;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutQuad(x: number): number {
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function drawTape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  angleDeg: number,
  tapeColor?: BoardItem['tapeColor'],
  unrollP = 1
) {
  if (unrollP <= 0.01) return;
  const p = Math.max(0, Math.min(1, unrollP));
  const palette = getTapeColors(tapeColor);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((angleDeg * Math.PI) / 180);
  // Smooth left-to-right tactile tape unroll press
  const curW = Math.max(4, w * (0.1 + 0.9 * p));
  ctx.globalAlpha *= Math.min(1, p * 2.2);
  ctx.shadowColor = `rgba(28, 25, 20, ${(1 - p) * 0.24 + 0.06})`;
  ctx.shadowBlur = 4 + (1 - p) * 10;
  ctx.shadowOffsetY = 2 + (1 - p) * 5;
  ctx.fillStyle = palette.fill;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.fillRect(-w / 2, -h / 2, curW, h);
  ctx.strokeRect(-w / 2, -h / 2, curW, h);
  ctx.restore();
}

function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, pressP = 1) {
  if (pressP <= 0.01) return;
  const p = Math.max(0, Math.min(1, pressP));
  const pinScale = 1 + (1 - easeOutBack(p)) * 0.65;
  ctx.save();
  ctx.translate(x, y - (1 - p) * 14);
  ctx.scale(pinScale, pinScale);
  ctx.globalAlpha *= Math.min(1, p * 2.5);
  ctx.shadowColor = 'rgba(0,0,0,0.34)';
  ctx.shadowBlur = 5 + (1 - p) * 12;
  ctx.shadowOffsetX = 2 + (1 - p) * 4;
  ctx.shadowOffsetY = 3 + (1 - p) * 10;
  const g = ctx.createRadialGradient(-2, -2, 1, 0, 0, 8);
  g.addColorStop(0, '#E3B878');
  g.addColorStop(0.65, '#B78443');
  g.addColorStop(1, '#7D5524');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawWaxSealStamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  periodLabel: string | number,
  stampP: number
) {
  if (stampP <= 0.01) return;
  const p = Math.max(0, Math.min(1, stampP));
  const sc = 1 + (1 - easeOutBack(p)) * 0.58;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sc, sc);
  ctx.globalAlpha *= easeOutCubic(Math.min(1, p * 1.8));
  ctx.shadowColor = 'rgba(92, 22, 20, 0.36)';
  ctx.shadowBlur = 16 + (1 - p) * 18;
  ctx.shadowOffsetY = 6 + (1 - p) * 12;

  // Organic scalloped wax perimeter
  ctx.beginPath();
  const lobes = 12;
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const r = 34 + Math.sin(a * lobes) * 2.1 + Math.cos(a * 5) * 1.1;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const waxGrad = ctx.createRadialGradient(-10, -10, 4, 0, 0, 38);
  waxGrad.addColorStop(0, '#C74942');
  waxGrad.addColorStop(0.55, '#9E322C');
  waxGrad.addColorStop(1, '#6E1E1A');
  ctx.fillStyle = waxGrad;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  // Embossed inner brass ring
  ctx.strokeStyle = 'rgba(255, 228, 205, 0.45)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 25, 0, Math.PI * 2);
  ctx.stroke();

  const sealSub = String(periodLabel).trim().slice(0, 12);
  ctx.fillStyle = 'rgba(255, 241, 228, 0.94)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('MINE', 0, -6);
  ctx.font = `600 ${sealSub.length > 6 ? 9 : 11}px "Instrument Serif", Georgia, serif`;
  ctx.fillText(sealSub, 0, 8, 42);
  ctx.restore();
}

export interface ReelsVideoResult {
  blob: Blob;
  url: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
  durationSec: number;
  engine: 'webcodecs-mp4' | 'mediarecorder';
  width: number;
  height: number;
  formatMode: VideoFormatMode;
  aspectLabel: string;
}

export interface RenderedImageBlob {
  blob: Blob;
  url: string;
}

function pickSupportedRecorderMime(): { mimeType: string; extension: 'mp4' | 'webm' } {
  const candidates: { mimeType: string; extension: 'mp4' | 'webm' }[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', extension: 'webm' };
}

/**
 * Pure helper computing how many leading non-self items have completely finished their landing
 * animation at `elapsedMs` and can therefore be baked onto the single running `settledCanvas`
 * and evicted from temporary per-item RAM.
 */
export function computeSettledPrefixCount(
  normalCount: number,
  elapsedMs: number,
  introDurationMs: number,
  perItemGapMs: number,
  itemAnimMs: number
): number {
  let count = 0;
  while (count < normalCount) {
    const endMs = introDurationMs + count * perItemGapMs + itemAnimMs;
    if (elapsedMs < endMs) break;
    count += 1;
  }
  return count;
}

/**
 * Generates an animated Vision Board video (9:16 framed preserving Desktop/Poster layout,
 * native 16:10 / 3:4 full-bleed, or 9:16 vertical full-screen) 100% locally ($0 cost):
 * - `'timelapse'` (Default Viral Mode): Tactile Creation Time-Lapse — empty board desk establish ->
 *   each photo drops onto the surface in order with elevated drop-shadow landing -> washi tape unrolls /
 *   brass push-pin clicks into place -> Self Portrait finale + crimson wax seal stamp + mantra!
 * - `'cinematic'`: Calm 4-Chapter Editorial Story reveal.
 * - Top header & persistent bottom `MINE · DREAM TO VISION` signature are always rendered in the
 *   topmost layer with safe clearance so branding never vanishes behind photos.
 * - Memory-hardened for iOS Safari: streaming single-canvas `settledCanvas` eviction (~85% less peak RAM).
 * Primary encoder: Mediabunny + WebCodecs hardware-accelerated H.264 `.mp4`; automatic MediaRecorder fallback.
 */
export async function renderBoardToReelsVideo(
  state: BoardState,
  lang: Language,
  onProgress?: (pct: number) => void,
  pacing: ReelsPacing = 'cinematic',
  signal?: AbortSignal,
  style: ReelsStyle = 'timelapse',
  formatMode: VideoFormatMode = 'framed-9x16'
): Promise<ReelsVideoResult> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  const geom = resolveVideoExportGeometry(state.ratioId, formatMode);
  const {
    resolvedMode,
    outW,
    outH,
    boardDims,
    stageX,
    stageY,
    stageW,
    stageH,
    scaleFactor,
    needsReflow,
    isFramed,
    aspectLabel,
  } = geom;
  const isLandscapeOut = outW > outH;
  const SETTLED_PAD = 40; // Extra edge bleed margin so camera pan never clips editorial-bleed edges
  const settledPadLogical = SETTLED_PAD / scaleFactor;

  const isCompactMobile =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
      (typeof window !== 'undefined' && window.innerWidth <= 768));
  const itemSurfaceDpr = isCompactMobile ? 1.0 : 1.5;

  const theme = resolveBoardTheme(state);
  const reflowed = needsReflow
    ? reflowItemsForRatio(state.items, state.ratioId, 'phone', { showClockSafeZone: true })
    : state.items;

  // Regular items first (in creation/zIndex order), saving Self Portrait for the grand finale
  const normalItems = reflowed
    .filter((i) => !i.isSelfPortrait)
    .sort((a, b) => a.zIndex - b.zIndex);
  const selfItems = reflowed.filter((i) => i.isSelfPortrait);
  const ordered = [...normalItems, ...selfItems];

  onProgress?.(6);

  type PreparedEntry = {
    surface: HTMLCanvasElement;
    logicalW: number;
    logicalH: number;
    warped: boolean;
  };
  const preparedImages = new Map<string, PreparedEntry>();
  const preparingPromises = new Map<string, Promise<void>>();
  const settledIds = new Set<string>();
  const failedIds = new Set<string>();

  const releasePreparedItem = (itemId: string) => {
    const prep = preparedImages.get(itemId);
    if (prep) {
      prep.surface.width = 0;
      prep.surface.height = 0;
      preparedImages.delete(itemId);
    }
  };

  const ensureItemPrepared = (item: (typeof ordered)[number]): Promise<void> => {
    if (item.type !== 'image' || !item.src || settledIds.has(item.id) || failedIds.has(item.id)) {
      return Promise.resolve();
    }
    if (preparedImages.has(item.id)) return Promise.resolve();
    const existing = preparingPromises.get(item.id);
    if (existing) return existing;

    const job = (async () => {
      try {
        const img = await loadImage(item.src!);
        if (signal?.aborted || settledIds.has(item.id)) return;
        const styled = buildStyledImageSurface(img, item.width, item.height, {
          borderStyle: item.borderStyle,
          clipShape: item.clipShape,
          clipSeed: item.id,
          coverFit: shouldUseCoverFit(item),
          caption: item.caption,
          flipX: item.flipX,
          warmHarmony: item.warmHarmony,
          cssFilter: resolveItemCssFilter(state.boardFilter, item.warmHarmony, item.isSticker),
          dpr: itemSurfaceDpr,
        });
        if (signal?.aborted || settledIds.has(item.id)) {
          styled.canvas.width = 0;
          styled.canvas.height = 0;
          return;
        }
        preparedImages.set(item.id, {
          surface: styled.canvas,
          logicalW: styled.logicalWidth,
          logicalH: styled.logicalHeight,
          warped: isWarped(item.corners),
        });
      } catch {
        failedIds.add(item.id);
      } finally {
        preparingPromises.delete(item.id);
      }
    })();

    preparingPromises.set(item.id, job);
    return job;
  };

  // Pre-render static theme or custom wallpaper background once
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = outW;
  bgCanvas.height = outH;
  const bgCtx = bgCanvas.getContext('2d')!;
  drawThemeBackground(bgCtx, theme, outW, outH, state.customBgColor);

  const stageRadius = isFramed ? 14 : 0;

  if (isFramed) {
    // Subtle outer studio gallery mat tint so the framed horizontal/poster artboard reads like a tactile print
    bgCtx.save();
    bgCtx.fillStyle = theme.isDark ? 'rgba(0, 0, 0, 0.24)' : 'rgba(28, 25, 20, 0.048)';
    bgCtx.fillRect(0, 0, outW, outH);

    // Elevated artboard card drop shadow
    bgCtx.shadowColor = theme.isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(28, 25, 20, 0.18)';
    bgCtx.shadowBlur = 32;
    bgCtx.shadowOffsetY = 14;
    bgCtx.fillStyle = state.customBgColor || theme.canvasBg;
    bgCtx.beginPath();
    bgCtx.roundRect(stageX, stageY, stageW, stageH, stageRadius);
    bgCtx.fill();
    bgCtx.restore();

    // Paint the exact board surface inside the framed artboard card
    bgCtx.save();
    bgCtx.beginPath();
    bgCtx.roundRect(stageX, stageY, stageW, stageH, stageRadius);
    bgCtx.clip();
    bgCtx.translate(stageX, stageY);
    drawThemeBackground(bgCtx, theme, stageW, stageH, state.customBgColor);
    if (state.customBgImage) {
      try {
        const bgImg = await loadImage(state.customBgImage);
        drawCoverImage(bgCtx, bgImg, stageW, stageH);
      } catch {
        // Fallback to theme background
      }
    }
    bgCtx.restore();

    // Crisp hairline border around framed artboard card
    bgCtx.save();
    bgCtx.strokeStyle = theme.isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(24, 24, 27, 0.1)';
    bgCtx.lineWidth = 1.2;
    bgCtx.beginPath();
    bgCtx.roundRect(stageX, stageY, stageW, stageH, stageRadius);
    bgCtx.stroke();
    bgCtx.restore();
  } else if (state.customBgImage) {
    try {
      const bgImg = await loadImage(state.customBgImage);
      drawCoverImage(bgCtx, bgImg, outW, outH);
    } catch {
      // Fallback to theme background
    }
  }

  // Single running canvas accumulating all already-settled normal items (O(1) draw & constant RAM!)
  const settledCanvas = document.createElement('canvas');
  settledCanvas.width = stageW + SETTLED_PAD * 2;
  settledCanvas.height = stageH + SETTLED_PAD * 2;
  const settledCtx = settledCanvas.getContext('2d')!;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');

  const cleanupResources = () => {
    for (const prep of preparedImages.values()) {
      prep.surface.width = 0;
      prep.surface.height = 0;
    }
    preparedImages.clear();
    preparingPromises.clear();
    bgCanvas.width = 0;
    bgCanvas.height = 0;
    settledCanvas.width = 0;
    settledCanvas.height = 0;
    canvas.width = 0;
    canvas.height = 0;
  };

  if (!ctx) {
    cleanupResources();
    throw new Error('Canvas 2D unavailable');
  }

  // Choreography timing
  const isTimelapse = style === 'timelapse';
  const isCinematicPacing = pacing === 'cinematic';
  const introDurationMs = isTimelapse
    ? isCinematicPacing
      ? 1450
      : 980
    : isCinematicPacing
    ? 2000
    : 1250;

  const perItemGapMs = isTimelapse
    ? isCinematicPacing
      ? Math.max(760, Math.min(1250, Math.round(7600 / Math.max(1, normalItems.length))))
      : Math.max(420, Math.min(720, Math.round(4100 / Math.max(1, normalItems.length))))
    : isCinematicPacing
    ? Math.max(1050, Math.min(1550, Math.round(8400 / Math.max(1, normalItems.length))))
    : Math.max(540, Math.min(860, Math.round(4500 / Math.max(1, normalItems.length))));

  const itemAnimMs = isTimelapse
    ? isCinematicPacing
      ? 860
      : 580
    : isCinematicPacing
    ? 1020
    : 680;

  const normalRevealSpanMs =
    normalItems.length > 0 ? (normalItems.length - 1) * perItemGapMs + itemAnimMs : 1100;
  const selfChapterStartMs = introDurationMs + normalRevealSpanMs + (isCinematicPacing ? 320 : 180);
  const selfChapterDurMs = selfItems.length > 0 ? (isCinematicPacing ? 2250 : 1500) : 0;
  const outroStartMs = selfChapterStartMs + selfChapterDurMs;
  const outroHoldMs = isCinematicPacing ? 2750 : 1950;
  const totalDurationMs = outroStartMs + outroHoldMs;
  const durationSec = Math.round(totalDurationMs / 1000);

  let settledCount = 0;

  const drawSingleBoardItem = (
    targetCtx: CanvasRenderingContext2D,
    item: (typeof ordered)[number],
    anim: {
      alphaAnim: number;
      scaleAnim: number;
      yLift: number;
      rotDelta: number;
      decoP: number;
      airRatio: number;
    }
  ) => {
    const bottomExtra = item.type === 'image' && item.borderStyle === 'polaroid' ? 40 : 0;
    const visualH = item.height + bottomExtra;
    const cx = item.x + item.width / 2;
    const cy = item.y + visualH / 2 + anim.yLift;

    targetCtx.save();
    const itemOpacity = Math.max(0.15, Math.min(1, item.opacity ?? 1));
    targetCtx.globalAlpha = anim.alphaAnim * itemOpacity;
    targetCtx.translate(cx, cy);
    targetCtx.rotate(((item.rotation + anim.rotDelta) * Math.PI) / 180);
    targetCtx.scale(anim.scaleAnim, anim.scaleAnim);
    targetCtx.translate(-item.width / 2, -visualH / 2);

    if (item.type === 'image') {
      const prep = preparedImages.get(item.id);
      if (prep) {
        const stickerOffset = item.borderStyle === 'sticker' ? -6 : 0;
        if (item.shadow || item.borderStyle === 'sticker') {
          targetCtx.shadowColor = theme.isDark ? 'rgba(0,0,0,0.52)' : 'rgba(28, 25, 20, 0.24)';
          targetCtx.shadowBlur = 18 + anim.airRatio * 24;
          targetCtx.shadowOffsetY = 9 + anim.airRatio * 22;
        }
        if (prep.warped) {
          drawWarpedImage(targetCtx, prep.surface, prep.logicalW, prep.logicalH, item.corners, 10, false);
        } else {
          targetCtx.drawImage(prep.surface, stickerOffset, stickerOffset, prep.logicalW, prep.logicalH);
        }
        targetCtx.shadowColor = 'transparent';

        const deco = computeDecorationTransforms(item.corners, item.width, visualH);
        if (item.decoration === 'tape-top') {
          drawTape(targetCtx, deco.topTape.x, deco.topTape.y, 74, 20, deco.topTape.angleDeg, item.tapeColor, anim.decoP);
        } else if (item.decoration === 'tape-corners') {
          const leftP = Math.min(1, anim.decoP * 1.45);
          const rightP = Math.max(0, Math.min(1, (anim.decoP - 0.28) / 0.72));
          drawTape(targetCtx, deco.leftTape.x, deco.leftTape.y, 56, 16, deco.leftTape.angleDeg, item.tapeColor, leftP);
          drawTape(targetCtx, deco.rightTape.x, deco.rightTape.y, 56, 16, deco.rightTape.angleDeg, item.tapeColor, rightP);
        } else if (item.decoration === 'pin') {
          drawPin(targetCtx, deco.pin.x, deco.pin.y, anim.decoP);
        }

        if (item.isSelfPortrait) {
          const badgeText = t(lang, 'selfBadge');
          targetCtx.font = '600 11px "Plus Jakarta Sans", sans-serif';
          const tw = targetCtx.measureText(badgeText).width + 20;
          const bx = item.width / 2 - tw / 2;
          const by = visualH - 12;
          targetCtx.fillStyle = '#18181B';
          targetCtx.beginPath();
          targetCtx.roundRect(bx, by, tw, 24, 12);
          targetCtx.fill();
          targetCtx.fillStyle = '#FAF9F6';
          targetCtx.textAlign = 'center';
          targetCtx.textBaseline = 'middle';
          targetCtx.fillText(badgeText, item.width / 2, by + 12);
        }
        if (item.achieved) {
          targetCtx.save();
          targetCtx.translate(item.width * 0.72, visualH * 0.24);
          targetCtx.rotate(-0.22);
          const stampText = t(lang, 'achievedStamp');
          targetCtx.font = '700 13px "Plus Jakarta Sans", sans-serif';
          const sw = targetCtx.measureText(stampText).width + 18;
          targetCtx.fillStyle = 'rgba(255, 250, 245, 0.92)';
          targetCtx.strokeStyle = '#9E3832';
          targetCtx.lineWidth = 2;
          targetCtx.beginPath();
          targetCtx.roundRect(-sw / 2, -13, sw, 26, 4);
          targetCtx.fill();
          targetCtx.stroke();
          targetCtx.fillStyle = '#9E3832';
          targetCtx.textAlign = 'center';
          targetCtx.textBaseline = 'middle';
          targetCtx.fillText(stampText, 0, 1);
          targetCtx.restore();
        }
      }
    } else if (item.type === 'text' && item.text) {
      if (item.textBg === 'paper') {
        targetCtx.fillStyle = '#FFFFFF';
        targetCtx.beginPath();
        targetCtx.roundRect(0, 0, item.width, item.height, 4);
        targetCtx.fill();
      } else if (item.textBg === 'dark') {
        targetCtx.fillStyle = '#18181B';
        targetCtx.beginPath();
        targetCtx.roundRect(0, 0, item.width, item.height, 4);
        targetCtx.fill();
      }
      const size = item.fontSize || 24;
      const fontSpec = getTextFontSpec(item.fontFamily);
      targetCtx.font = `${fontSpec.weight} ${size}px ${fontSpec.canvasFamily}`;
      targetCtx.fillStyle =
        item.textColor ||
        (item.textBg === 'dark' ? '#FAF9F6' : item.textBg === 'paper' ? '#1C1B18' : theme.inkColor);
      targetCtx.textAlign = 'center';
      targetCtx.textBaseline = 'middle';

      const lines = wrapTextLines(targetCtx, item.text, item.width - 32);
      const lineH = size * 1.24;
      const startY = item.height / 2 - ((lines.length - 1) * lineH) / 2;
      lines.forEach((line, lIdx) => {
        targetCtx.fillText(line, item.width / 2, startY + lIdx * lineH);
      });
    }

    targetCtx.restore();
  };

  /** Bakes every completely-landed leading normal item into `settledCanvas` and frees its temp canvas immediately */
  const bakeSettledItems = (elapsedMs: number) => {
    const targetSettled = computeSettledPrefixCount(
      normalItems.length,
      elapsedMs,
      introDurationMs,
      perItemGapMs,
      itemAnimMs
    );
    while (settledCount < targetSettled) {
      const item = normalItems[settledCount];
      // Wait for image decode if still in flight (MediaRecorder path)
      if (item.type === 'image' && item.src && !preparedImages.has(item.id) && !failedIds.has(item.id)) {
        break;
      }
      settledCtx.save();
      settledCtx.translate(SETTLED_PAD, SETTLED_PAD);
      settledCtx.scale(scaleFactor, scaleFactor);
      drawSingleBoardItem(settledCtx, item, {
        alphaAnim: 1,
        scaleAnim: 1,
        yLift: 0,
        rotDelta: 0,
        decoP: 1,
        airRatio: 0,
      });
      settledCtx.restore();

      settledIds.add(item.id);
      releasePreparedItem(item.id);
      settledCount += 1;
    }
  };

  const ensureWindowPrepared = async (elapsedMs: number, lookaheadMs: number) => {
    const jobs: Promise<void>[] = [];
    for (let idx = settledCount; idx < ordered.length; idx++) {
      const item = ordered[idx];
      const isSelf = Boolean(item.isSelfPortrait);
      const itemStart = isSelf ? selfChapterStartMs : introDurationMs + idx * perItemGapMs;
      if (itemStart <= elapsedMs + lookaheadMs) {
        if (!preparedImages.has(item.id) && !settledIds.has(item.id) && !failedIds.has(item.id)) {
          jobs.push(ensureItemPrepared(item));
        }
      }
    }
    if (jobs.length > 0) {
      await Promise.all(jobs);
    }
  };

  const periodLabel = getBoardPeriodLabel(state);
  const scrimTopColor = theme.isDark ? 'rgba(18, 18, 22, 0.78)' : 'rgba(248, 245, 239, 0.84)';
  const scrimClearColor = theme.isDark ? 'rgba(18, 18, 22, 0)' : 'rgba(248, 245, 239, 0)';

  const renderFrame = (elapsedMs: number) => {
    bakeSettledItems(elapsedMs);
    const progress01 = Math.min(1, elapsedMs / Math.max(1, totalDurationMs));

    ctx.drawImage(bgCanvas, 0, 0);

    // Subtle continuous warm ambient shimmer so MediaRecorder keeps every frame alive
    const shimmerX = outW * (0.35 + 0.3 * Math.sin(progress01 * Math.PI * 2));
    const shimmerY = outH * (0.28 + 0.14 * Math.cos(progress01 * Math.PI * 1.5));
    const amb = ctx.createRadialGradient(shimmerX, shimmerY, 20, shimmerX, shimmerY, 460);
    amb.addColorStop(0, theme.isDark ? 'rgba(232, 202, 140, 0.08)' : 'rgba(255, 252, 244, 0.22)');
    amb.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = amb;
    ctx.fillRect(0, 0, outW, outH);

    // Dynamic Desk Camera
    let camScale = 1;
    let camPanX = 0;
    let camPanY = 0;
    let placedCount = settledCount;

    if (isTimelapse) {
      if (elapsedMs < introDurationMs) {
        const introP = easeOutCubic(elapsedMs / Math.max(1, introDurationMs));
        camScale = 1.05 - 0.05 * introP;
      } else if (elapsedMs < outroStartMs && ordered.length > 0) {
        let activeIdx = -1;
        let localP = 0;
        for (let idx = 0; idx < ordered.length; idx++) {
          const isSelf = Boolean(ordered[idx].isSelfPortrait);
          const itemStart = isSelf ? selfChapterStartMs : introDurationMs + idx * perItemGapMs;
          if (elapsedMs >= itemStart) {
            activeIdx = idx;
            const dur = isSelf ? Math.min(1300, selfChapterDurMs * 0.65) : itemAnimMs;
            localP = Math.min(1, (elapsedMs - itemStart) / Math.max(1, dur));
          }
        }
        if (activeIdx >= 0) {
          const active = ordered[activeIdx];
          const normX = (active.x + active.width / 2) / boardDims.width - 0.5;
          const normY = (active.y + active.height / 2) / boardDims.height - 0.5;
          const focusWeight = Math.sin(Math.min(1, localP) * Math.PI) * 0.72 + 0.16;
          const panAmp = isFramed ? 18 : 38;
          camScale = 1 + (isFramed ? 0.022 : 0.034) * focusWeight;
          camPanX = -normX * panAmp * focusWeight;
          camPanY = -normY * panAmp * focusWeight;
        }
      } else {
        const outroP = Math.min(1, Math.max(0, elapsedMs - outroStartMs) / Math.max(1, outroHoldMs));
        camScale = 1 + 0.015 * easeInOutQuad(outroP);
      }
    } else {
      const outroP = elapsedMs > outroStartMs ? Math.min(1, (elapsedMs - outroStartMs) / outroHoldMs) : 0;
      camScale = 1 + 0.015 * easeInOutQuad(outroP);
    }

    // CHAPTER 2 & 3 (BOARD STAGE — DRAWN BEFORE HEADER & BRAND SIGNATURE SO BRANDING NEVER VANISHES!)
    ctx.save();
    if (isFramed) {
      ctx.beginPath();
      ctx.roundRect(stageX, stageY, stageW, stageH, stageRadius);
      ctx.clip();
    }
    ctx.translate(stageX + stageW / 2 + camPanX, stageY + stageH / 2 + camPanY);
    ctx.scale(camScale, camScale);
    ctx.translate(-stageW / 2, -stageH / 2);
    ctx.scale(scaleFactor, scaleFactor);

    // 1. O(1) blit of all settled items in one drawImage call!
    if (settledCount > 0) {
      ctx.drawImage(
        settledCanvas,
        -settledPadLogical,
        -settledPadLogical,
        boardDims.width + settledPadLogical * 2,
        boardDims.height + settledPadLogical * 2
      );
    }

    let activeCaption: string | null = null;
    let activeCaptionAlpha = 0;
    let activeCaptionOffsetY = 0;

    // Track spotlight caption even for recently settled items whose caption window is still open
    for (let idx = Math.max(0, settledCount - 2); idx < settledCount; idx++) {
      const item = ordered[idx];
      const itemStart = introDurationMs + idx * perItemGapMs;
      const captionDelayMs = 110;
      const captionWindow = Math.max(580, perItemGapMs - 30);
      const captionElapsed = elapsedMs - (itemStart + captionDelayMs);
      if (captionElapsed >= 0 && captionElapsed < captionWindow && item.goalTitle) {
        const fadeInDur = Math.min(captionWindow * 0.42, Math.max(380, itemAnimMs * 0.55));
        const fadeOutDur = Math.min(captionWindow * 0.35, 360);
        const easedIn = easeOutCubic(Math.min(1, captionElapsed / fadeInDur));
        const easedOut = easeInOutQuad(Math.min(1, (captionWindow - captionElapsed) / fadeOutDur));
        activeCaption = item.goalTitle;
        activeCaptionAlpha = Math.max(0, Math.min(easedIn, easedOut));
        activeCaptionOffsetY = (1 - easedIn) * 16 - (1 - easedOut) * 8;
      }
    }

    // 2. Render ONLY the 1–2 currently animating items (+ optional self portrait finale)
    for (let idx = settledCount; idx < ordered.length; idx++) {
      const item = ordered[idx];
      const isSelf = Boolean(item.isSelfPortrait);
      const itemStart = isSelf ? selfChapterStartMs : introDurationMs + idx * perItemGapMs;
      const dur = isSelf ? Math.min(1350, selfChapterDurMs * 0.65) : itemAnimMs;

      if (elapsedMs < itemStart) continue;
      placedCount = idx + 1;

      const p = Math.min(1, (elapsedMs - itemStart) / dur);
      const dropP = isTimelapse ? Math.min(1, p / 0.62) : p;
      const decoP = isTimelapse ? Math.max(0, Math.min(1, (p - 0.46) / 0.48)) : 1;

      const scaleAnim = isTimelapse
        ? 1.26 - 0.26 * easeOutCubic(dropP) + (dropP > 0.7 ? Math.sin(((dropP - 0.7) / 0.3) * Math.PI) * -0.022 : 0)
        : (isSelf ? 0.66 : 0.74) + (isSelf ? 0.34 : 0.26) * easeOutBack(p);

      const alphaAnim = easeOutCubic(Math.min(1, dropP * 1.9));
      const yLift = isTimelapse
        ? -(1 - easeOutCubic(dropP)) * (isSelf ? 58 : 42)
        : (1 - easeOutCubic(p)) * (isSelf ? 44 : 30);
      const rotDelta = isTimelapse
        ? (1 - easeOutCubic(dropP)) * (idx % 2 === 0 ? -10 : 10)
        : (1 - easeOutCubic(p)) * -5.5;
      const airRatio = isTimelapse ? 1 - easeOutCubic(dropP) : 0;

      const captionDelayMs = isSelf ? 160 : 110;
      const captionWindow = isSelf
        ? Math.max(1200, selfChapterDurMs - captionDelayMs - 140)
        : Math.max(580, perItemGapMs - 30);
      const captionElapsed = elapsedMs - (itemStart + captionDelayMs);
      if (captionElapsed >= 0 && captionElapsed < captionWindow && (item.goalTitle || isSelf)) {
        const fadeInDur = Math.min(captionWindow * 0.42, Math.max(380, dur * 0.55));
        const fadeOutDur = Math.min(captionWindow * 0.35, 360);
        const easedIn = easeOutCubic(Math.min(1, captionElapsed / fadeInDur));
        const easedOut = easeInOutQuad(Math.min(1, (captionWindow - captionElapsed) / fadeOutDur));
        activeCaption =
          item.goalTitle || (lang === 'tr' ? `${periodLabel} Başrolü` : `Stepping Into ${periodLabel}`);
        activeCaptionAlpha = Math.max(0, Math.min(easedIn, easedOut));
        activeCaptionOffsetY = (1 - easedIn) * 16 - (1 - easedOut) * 8;
      }

      const bottomExtra = item.type === 'image' && item.borderStyle === 'polaroid' ? 40 : 0;
      const visualH = item.height + bottomExtra;
      const cx = item.x + item.width / 2;
      const cy = item.y + visualH / 2 + yLift;

      // Golden breathing bloom behind Self Portrait grand finale
      if (isSelf) {
        const pulse = 1 + 0.08 * Math.sin((elapsedMs - itemStart) / 360);
        ctx.save();
        ctx.globalAlpha = alphaAnim * 0.5;
        const r = Math.max(item.width, visualH) * 0.94 * pulse;
        const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, r);
        glow.addColorStop(0, '#E8CA8C');
        glow.addColorStop(1, 'rgba(232, 202, 140, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      drawSingleBoardItem(ctx, item, {
        alphaAnim,
        scaleAnim,
        yLift,
        rotDelta,
        decoP,
        airRatio,
      });
    }

    ctx.restore();

    // TOPMOST EDITORIAL LAYER 1: Intro Title Cover -> Parked Top Header (NEVER buried under photos!)
    const introFadeIn = easeOutCubic(Math.min(1, elapsedMs / 560));
    const headerLiftP =
      elapsedMs <= introDurationMs * 0.54
        ? 0
        : easeInOutQuad(Math.min(1, (elapsedMs - introDurationMs * 0.54) / (introDurationMs * 0.46)));

    // Subtle soft top gradient scrim on full-bleed vertical canvases so parked title stays readable over any photo edge
    const keepParkedTopHeader = isFramed || !isLandscapeOut;
    if (!isFramed && keepParkedTopHeader && headerLiftP > 0.25) {
      const scrimH = 178;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (headerLiftP - 0.25) / 0.75);
      const topGrad = ctx.createLinearGradient(0, 0, 0, scrimH);
      topGrad.addColorStop(0, scrimTopColor);
      topGrad.addColorStop(0.62, scrimTopColor);
      topGrad.addColorStop(1, scrimClearColor);
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, outW, scrimH);
      ctx.restore();
    }

    const startTitleSize = isLandscapeOut ? 62 : isTimelapse ? 64 : 70;
    const endTitleSize = isFramed ? 42 : 40;
    const startTitleY = isLandscapeOut ? outH * 0.46 : 580;
    const endTitleY = isFramed ? 124 : 114;

    const headerAlpha = keepParkedTopHeader ? introFadeIn : introFadeIn * (1 - headerLiftP);
    if (headerAlpha > 0.01) {
      const titleSize = keepParkedTopHeader
        ? startTitleSize + (endTitleSize - startTitleSize) * headerLiftP
        : startTitleSize - 10 * headerLiftP;
      const titleCenterY = keepParkedTopHeader
        ? startTitleY + (endTitleY - startTitleY) * headerLiftP
        : startTitleY - 28 * headerLiftP;
      const eyebrowY = titleCenterY - (titleSize * 0.58 + (isLandscapeOut ? 18 : 24));
      const subtitleY = titleCenterY + (titleSize * 0.58 + 26);

      ctx.save();
      ctx.globalAlpha = headerAlpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = theme.mutedInk;
      ctx.font = `600 ${isLandscapeOut ? 13 : 14}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(
        isTimelapse
          ? lang === 'tr'
            ? `VİZYON PANOM · ${periodLabel}`
            : `MY ${periodLabel} VISION BOARD`
          : lang === 'tr'
          ? `${periodLabel} VİZYON PANOM`
          : `${periodLabel} VISION BOARD`,
        outW / 2,
        eyebrowY
      );

      ctx.fillStyle = theme.inkColor;
      ctx.font = `400 ${Math.round(titleSize)}px "Instrument Serif", Georgia, serif`;
      ctx.fillText(state.title || `MINE ${periodLabel}`, outW / 2, titleCenterY, outW - 76);

      if (headerLiftP < 0.95) {
        ctx.globalAlpha = introFadeIn * (1 - headerLiftP);
        ctx.fillStyle = theme.mutedInk;
        ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
        const subText = isTimelapse
          ? lang === 'tr'
            ? `${ordered.length} parça · Tek tek yerleşiyor`
            : `${ordered.length} pieces · Building the board`
          : lang === 'tr'
          ? `${periodLabel} Hayal Panom · ${ordered.length} Görsel`
          : `My ${periodLabel} Vision Board · ${ordered.length} Visuals`;
        ctx.fillText(subText, outW / 2, subtitleY);
      }
      ctx.restore();
    }

    // Subtle Atelier Step Counter Pill in Time-Lapse mode (top-right: "02 / 06")
    if (isTimelapse && placedCount > 0 && elapsedMs < outroStartMs + 400) {
      const fadeOut =
        elapsedMs >= outroStartMs ? Math.max(0, 1 - (elapsedMs - outroStartMs) / 400) : 1;
      ctx.save();
      ctx.globalAlpha = 0.88 * fadeOut;
      const counterStr = `${String(placedCount).padStart(2, '0')} / ${String(ordered.length).padStart(2, '0')}`;
      ctx.font = '600 13px "JetBrains Mono", monospace';
      const cw = ctx.measureText(counterStr).width + 24;
      const cxPill = outW - 26 - cw;
      const cyPill = isLandscapeOut ? 30 : 36;
      ctx.fillStyle = theme.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(24,24,27,0.09)';
      ctx.beginPath();
      ctx.roundRect(cxPill, cyPill, cw, 28, 14);
      ctx.fill();
      ctx.fillStyle = theme.inkColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(counterStr, cxPill + cw / 2, cyPill + 14.5);
      ctx.restore();
    }

    // Floating Goal Spotlight Pill gliding smoothly in sync with each photo (sits cleanly above bottom brand mark)
    if (activeCaption && activeCaptionAlpha > 0.02 && elapsedMs < outroStartMs) {
      ctx.save();
      ctx.globalAlpha = activeCaptionAlpha;
      ctx.font = '500 19px "Plus Jakarta Sans", sans-serif';
      const label = `✦  ${activeCaption}`;
      const pillW = Math.min(outW - 72, ctx.measureText(label).width + 44);
      const pillH = 42;
      const px = (outW - pillW) / 2;
      const basePy = isFramed
        ? Math.min(outH - 122, stageY + stageH + 46)
        : isLandscapeOut
        ? outH - 96
        : outH - 120;
      const py = basePy + activeCaptionOffsetY;
      ctx.fillStyle = theme.isDark ? 'rgba(248, 244, 236, 0.16)' : 'rgba(24, 24, 27, 0.84)';
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 21);
      ctx.fill();
      ctx.fillStyle = '#FAF6EE';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, outW / 2, py + pillH / 2 + 1, pillW - 28);
      ctx.restore();
    }

    // CHAPTER 4: Crimson Wax Seal Stamp (Time-Lapse) + Outro Personal Mantra Reveal
    if (elapsedMs >= outroStartMs) {
      const mp = easeOutCubic(Math.min(1, (elapsedMs - outroStartMs) / 760));
      if (isTimelapse) {
        const waxP = Math.min(1, (elapsedMs - outroStartMs) / 620);
        const waxX = isFramed ? stageX + stageW - 40 : outW - (isLandscapeOut ? 62 : 68);
        const waxY = isFramed ? stageY + stageH - 14 : outH - (isLandscapeOut ? 72 : 98);
        drawWaxSealStamp(ctx, waxX, waxY, periodLabel, waxP);
      }
      if (state.personalMantra) {
        ctx.save();
        ctx.globalAlpha = mp;
        const mantraY = isFramed
          ? Math.min(outH - 86, stageY + stageH + 86)
          : isLandscapeOut
          ? outH - 68
          : outH - 82;
        if (!isFramed) {
          const mGrad = ctx.createLinearGradient(0, mantraY - 46, 0, outH);
          mGrad.addColorStop(0, scrimClearColor);
          mGrad.addColorStop(0.55, scrimTopColor);
          mGrad.addColorStop(1, scrimTopColor);
          ctx.fillStyle = mGrad;
          ctx.fillRect(0, mantraY - 46, outW, outH - (mantraY - 46));
        }
        ctx.font = `italic ${isLandscapeOut ? 24 : 26}px "Instrument Serif", Georgia, serif`;
        ctx.fillStyle = theme.inkColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`“${state.personalMantra}”`, outW / 2, mantraY, outW - 150);
        ctx.restore();
      }
    }

    // TOPMOST PERSISTENT BRAND SIGNATURE: Always visible from frame 1 to end — never covered by photos!
    ctx.save();
    ctx.globalAlpha = introFadeIn;
    const brandFooterText = 'MINE  ·  DREAM TO VISION';
    const footerY = isLandscapeOut ? outH - 28 : outH - 36;
    ctx.font = `600 ${isLandscapeOut ? 12.5 : 13.5}px "Plus Jakarta Sans", sans-serif`;
    if (!isFramed) {
      const tw = ctx.measureText(brandFooterText).width;
      const pillW = tw + 28;
      const pillH = 26;
      ctx.fillStyle = theme.isDark ? 'rgba(18, 18, 22, 0.58)' : 'rgba(252, 250, 246, 0.82)';
      ctx.strokeStyle = theme.isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(24, 24, 27, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect((outW - pillW) / 2, footerY - pillH / 2, pillW, pillH, 13);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = isFramed ? theme.mutedInk : theme.inkColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(brandFooterText, outW / 2, footerY + 0.5);
    ctx.restore();

    // Sleek 3px top Story progress bar
    ctx.fillStyle = theme.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(24,24,27,0.1)';
    ctx.fillRect(24, 16, outW - 48, 3);
    ctx.fillStyle = theme.isDark ? '#E8CA8C' : '#18181B';
    ctx.fillRect(24, 16, (outW - 48) * progress01, 3);
  };

  try {
    // PRIMARY ENGINE: Mediabunny + WebCodecs VideoEncoder -> 5-10x faster genuine H.264 .mp4!
    if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
      try {
        const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, QUALITY_HIGH, canEncodeVideo } =
          await import('mediabunny');
        const supportsAvc = await canEncodeVideo('avc', { width: outW, height: outH });

        if (supportsAvc) {
          const fps = 30;
          const totalFrames = Math.max(60, Math.ceil((totalDurationMs / 1000) * fps));
          const frameDurSec = 1 / fps;
          const frameDurMs = 1000 / fps;

          const target = new BufferTarget();
          const output = new Output({
            format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
            target,
          });
          const videoSource = new CanvasSource(canvas, {
            codec: 'avc',
            bitrate: QUALITY_HIGH,
          });
          output.addVideoTrack(videoSource, { frameRate: fps });
          await output.start();

          for (let f = 0; f < totalFrames; f++) {
            if (signal?.aborted) {
              await output.cancel().catch(() => {});
              throw new DOMException('Aborted', 'AbortError');
            }
            const tMs = f * frameDurMs;
            // Just-in-time streaming: decode ONLY the current/next photo, never 25 canvases at once!
            await ensureWindowPrepared(tMs, 200);
            renderFrame(tMs);
            await videoSource.add(
              f * frameDurSec,
              frameDurSec,
              f % (fps * 2) === 0 ? { keyFrame: true } : undefined
            );
            if (f % 4 === 0 || f === totalFrames - 1) {
              onProgress?.(10 + Math.min(88, Math.round(((f + 1) / totalFrames) * 88)));
            }
          }

          videoSource.close();
          await output.finalize();

          if (signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }

          const buffer = target.buffer;
          if (!buffer) throw new Error('MP4 buffer missing');
          const blob = new Blob([buffer], { type: 'video/mp4' });
          const url = URL.createObjectURL(blob);
          onProgress?.(100);
          return {
            blob,
            url,
            mimeType: 'video/mp4',
            extension: 'mp4',
            durationSec,
            engine: 'webcodecs-mp4',
            width: outW,
            height: outH,
            formatMode: resolvedMode,
            aspectLabel,
          };
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        // Reset settled layer if WebCodecs aborted partway and we fall back to MediaRecorder
        settledCtx.clearRect(0, 0, settledCanvas.width, settledCanvas.height);
        settledCount = 0;
        settledIds.clear();
      }
    }

    // FALLBACK ENGINE: Real-time Canvas + MediaRecorder (with bounded sliding window + AbortSignal safety)
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('Video recording unsupported in this browser');
    }

    // Pre-warm only the opening 2 items before recorder starts (keeps RAM tiny!)
    await ensureWindowPrepared(introDurationMs + perItemGapMs, 400);

    const { mimeType, extension } = pickSupportedRecorderMime();
    const stream = canvas.captureStream(30);
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 })
      : new MediaRecorder(stream);

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<ReelsVideoResult>((resolve, reject) => {
      recorder.onerror = () => reject(new Error('Video recording failed'));
      recorder.onstop = () => {
        if (signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        const finalType = mimeType || 'video/webm';
        const blob = new Blob(chunks, { type: finalType });
        const url = URL.createObjectURL(blob);
        resolve({
          blob,
          url,
          mimeType: finalType,
          extension,
          durationSec,
          engine: 'mediarecorder',
          width: outW,
          height: outH,
          formatMode: resolvedMode,
          aspectLabel,
        });
      };
    });

    if (signal?.aborted) {
      stream.getTracks().forEach((tr) => tr.stop());
      throw new DOMException('Aborted', 'AbortError');
    }

    recorder.start(150);

    await new Promise<void>((resolve, reject) => {
      let rafId = 0;
      let settled = false;
      let virtualElapsed = 0;
      let prevNow = performance.now();

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cancelAnimationFrame(rafId);
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // ignore
          }
        }
        stream.getTracks().forEach((tr) => tr.stop());
        reject(new DOMException('Aborted', 'AbortError'));
      };

      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener('abort', onAbort, { once: true });

      const tick = () => {
        if (settled) return;
        if (signal?.aborted) {
          onAbort();
          return;
        }
        const now = performance.now();
        const dt = Math.min(100, Math.max(0, now - prevNow));
        prevNow = now;
        virtualElapsed += dt;

        // Keep at most 2 upcoming photos warm ahead of playback while settled photos get evicted immediately
        void ensureWindowPrepared(virtualElapsed, perItemGapMs * 1.8);
        renderFrame(virtualElapsed);
        onProgress?.(10 + Math.min(88, Math.round((virtualElapsed / totalDurationMs) * 88)));
        if (virtualElapsed >= totalDurationMs) {
          settled = true;
          signal?.removeEventListener('abort', onAbort);
          resolve();
          return;
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    });

    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((tr) => tr.stop());
    const result = await donePromise;
    onProgress?.(100);
    return result;
  } finally {
    cleanupResources();
  }
}

/**
 * Renders a shareable 1080x1920 Instagram Story "2027 Vision Summary Card" (Wrapped Style)
 * showing a framed miniature of the user's board, key goal stats, achieved count, and mantra.
 */
export async function renderWrappedStoryCard(
  state: BoardState,
  lang: Language
): Promise<RenderedImageBlob> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }
  const W = 1080;
  const H = 1920;
  const theme = resolveBoardTheme(state);
  const sky = computeDailySky(new Date());

  const boardCanvas = await renderBoardToCanvas(state, lang, {
    scale: 1.5,
    includeSignature: false,
  });

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');

    drawThemeBackground(ctx, theme, W, H, state.customBgColor);

    ctx.strokeStyle = theme.isDark ? 'rgba(243,238,227,0.18)' : 'rgba(24,24,27,0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 42, W - 84, H - 84);

    ctx.fillStyle = theme.mutedInk;
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MINE · DREAM TO VISION', W / 2, 128);

    const periodLabel = getBoardPeriodLabel(state);
    ctx.fillStyle = theme.inkColor;
    ctx.font = '400 76px "Instrument Serif", Georgia, serif';
    ctx.fillText(
      lang === 'tr' ? `${periodLabel} Vizyon Özetim` : `My ${periodLabel} Vision Story`,
      W / 2,
      218,
      W - 110
    );

    const maxBoxW = 920;
    const maxBoxH = 920;
    const bAspect = boardCanvas.width / Math.max(1, boardCanvas.height);
    let drawW = maxBoxW;
    let drawH = drawW / bAspect;
    if (drawH > maxBoxH) {
      drawH = maxBoxH;
      drawW = drawH * bAspect;
    }
    const bx = (W - drawW) / 2;
    const by = 278 + (maxBoxH - drawH) / 2;

    ctx.save();
    ctx.shadowColor = theme.isDark ? 'rgba(0,0,0,0.6)' : 'rgba(24,22,18,0.22)';
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 22;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(bx - 16, by - 16, drawW + 32, drawH + 32, 18);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    ctx.beginPath();
    ctx.roundRect(bx, by, drawW, drawH, 10);
    ctx.clip();
    ctx.drawImage(boardCanvas, bx, by, drawW, drawH);
    ctx.restore();

    // Free boardCanvas GPU buffer right after drawing miniature!
    boardCanvas.width = 0;
    boardCanvas.height = 0;

    const goalCount = state.items.filter((i) => i.type === 'image').length;
    const achievedCount = state.items.filter((i) => i.achieved).length;
    const doneSteps = state.monthlySteps.filter((s) => s.completed).length;

    const statsY = 1285;
    const stats = [
      { val: String(goalCount), label: lang === 'tr' ? 'VİZYON GÖRSELİ' : 'VISION VISUALS' },
      { val: String(achievedCount), label: lang === 'tr' ? 'GERÇEKLEŞTİ' : 'ACHIEVED' },
      { val: `${doneSteps}/${state.monthlySteps.length}`, label: lang === 'tr' ? 'AYLIK ADIM' : 'MONTHLY STEPS' },
    ];

    const cardW = 282;
    const gap = 24;
    const startX = (W - (cardW * 3 + gap * 2)) / 2;

    stats.forEach((st, idx) => {
      const sx = startX + idx * (cardW + gap);
      ctx.fillStyle = theme.isDark ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.72)';
      ctx.strokeStyle = theme.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(24,24,27,0.1)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(sx, statsY, cardW, 134, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.inkColor;
      ctx.font = '400 54px "Instrument Serif", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(st.val, sx + cardW / 2, statsY + 72);

      ctx.fillStyle = theme.mutedInk;
      ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(st.label, sx + cardW / 2, statsY + 108);
    });

    const uniqueCats = Array.from(
      new Set(state.items.map((i) => i.goalCategory).filter(Boolean))
    ).slice(0, 4);

    if (uniqueCats.length > 0) {
      const pillY = 1466;
      const labelLine = uniqueCats.map((c) => `✦ ${CATEGORY_LABELS[c!][lang]}`).join('   ');
      ctx.fillStyle = theme.mutedInk;
      ctx.font = '600 21px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(labelLine, W / 2, pillY, W - 120);
    }

    // 2027 Color DNA Swatch Strip + Aura Label
    const dna = await extractBoardColorDna(state.items, state.boardFilter);
    if (dna.swatches.length > 0) {
      const swY = 1528;
      const swR = 17;
      const swGap = 50;
      const swStartX = W / 2 - ((dna.swatches.length - 1) * swGap) / 2;
      dna.swatches.forEach((sw, i) => {
        const cx = swStartX + i * swGap;
        ctx.save();
        ctx.fillStyle = sw.hex;
        ctx.beginPath();
        ctx.arc(cx, swY, swR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = theme.isDark ? 'rgba(255,255,255,0.35)' : 'rgba(24,24,27,0.18)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      });

      ctx.fillStyle = theme.mutedInk;
      ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      const auraTitle = lang === 'tr' ? dna.auraTitleTr : dna.auraTitleEn;
      ctx.fillText(`✦  ${auraTitle}`, W / 2, swY + 46, W - 140);
    }

    const mantraText =
      state.personalMantra ||
      (lang === 'tr'
        ? 'Hayallerime küçük adımlarla her gün biraz daha yaklaşıyorum.'
        : 'Stepping gently closer to my dreams each month.');
    ctx.fillStyle = theme.inkColor;
    ctx.font = 'italic 42px "Instrument Serif", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(`“${mantraText}”`, W / 2, 1664, W - 150);

    if (state.astro.enabled) {
      const moonInfo = ZODIAC_META[sky.moon.sign];
      const moonPart = `${lang === 'tr' ? `Ay ${moonInfo.tr}` : `Moon in ${moonInfo.en}`} (${lang === 'tr' ? sky.moonPhaseNameTr : sky.moonPhaseNameEn})`;
      const signPrefix = state.astro.birthDate
        ? `${ZODIAC_META[state.astro.zodiacSign].symbol} ${ZODIAC_META[state.astro.zodiacSign][lang]}  ·  `
        : '';
      ctx.fillStyle = theme.mutedInk;
      ctx.font = '500 21px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${signPrefix}${moonPart}`, W / 2, 1742);
    }

    ctx.fillStyle = theme.mutedInk;
    ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('visionbymine.com', W / 2, 1834);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Wrapped encode failed'))), 'image/png');
    });
    return { blob, url: URL.createObjectURL(blob) };
  } finally {
    boardCanvas.width = 0;
    boardCanvas.height = 0;
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Renders a shareable 1080x1920 vertical "Dreamed It -> Lived It" (Hayal Ettiğim -> Yaşadığım)
 * Before/After Polaroid split Instagram Story card ($0 local Canvas).
 */
export async function renderBeforeAfterStoryCard(options: {
  state: BoardState;
  item: BoardItem;
  realPhotoSrc: string;
  lang: Language;
}): Promise<RenderedImageBlob> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }
  const { state, item, realPhotoSrc, lang } = options;
  const W = 1080;
  const H = 1920;
  const theme = resolveBoardTheme(state);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');

    drawThemeBackground(ctx, theme, W, H, state.customBgColor);

    // Subtle editorial border frame
    ctx.strokeStyle = theme.isDark ? 'rgba(243,238,227,0.18)' : 'rgba(24,24,27,0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 42, W - 84, H - 84);

    // Header
    ctx.fillStyle = theme.mutedInk;
    ctx.font = '600 23px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`MINE · DREAM TO VISION ${getBoardPeriodLabel(state).toUpperCase()}`, W / 2, 120);

    ctx.fillStyle = theme.inkColor;
    ctx.font = '400 76px "Instrument Serif", Georgia, serif';
    ctx.fillText(
      lang === 'tr' ? 'Hayal Ettiğim → Yaşadığım' : 'Dreamed It → Lived It',
      W / 2,
      208,
      W - 110
    );

    const canFilter = supportsCanvasFilter();

    // Helper to draw a cover-cropped Polaroid card at an angle (Safari filter-safe!)
    const drawPolaroidMemory = async (cfg: {
      src: string;
      cx: number;
      cy: number;
      cardW: number;
      cardH: number;
      angleDeg: number;
      badgeText: string;
      badgeDark: boolean;
      caption: string;
      showStamp?: boolean;
      tapeColor?: BoardItem['tapeColor'];
      cssFilter?: string;
    }) => {
      const img = await loadImage(cfg.src);
      const pad = 26;
      const bottomFooter = 112;
      const photoW = cfg.cardW - pad * 2;
      const photoH = cfg.cardH - pad - bottomFooter;
      const px = -cfg.cardW / 2 + pad;
      const py = -cfg.cardH / 2 + pad;

      const photoCanvas = document.createElement('canvas');
      photoCanvas.width = photoW;
      photoCanvas.height = photoH;
      try {
        const pCtx = photoCanvas.getContext('2d', { willReadFrequently: !canFilter });
        if (pCtx) {
          if (cfg.cssFilter && canFilter) pCtx.filter = cfg.cssFilter;
          const iw = img.naturalWidth || img.width || 1;
          const ih = img.naturalHeight || img.height || 1;
          const sc = Math.max(photoW / iw, photoH / ih);
          const dw = iw * sc;
          const dh = ih * sc;
          pCtx.drawImage(img, (photoW - dw) / 2, (photoH - dh) / 2, dw, dh);
          pCtx.filter = 'none';
          if (cfg.cssFilter && !canFilter) {
            applyCssFilterFallbackPixels(pCtx, 0, 0, photoW, photoH, cfg.cssFilter);
          }
        }

        ctx.save();
        ctx.translate(cfg.cx, cfg.cy);
        ctx.rotate((cfg.angleDeg * Math.PI) / 180);

        // Paper drop shadow & Polaroid card
        ctx.shadowColor = theme.isDark ? 'rgba(0,0,0,0.62)' : 'rgba(28, 24, 18, 0.24)';
        ctx.shadowBlur = 46;
        ctx.shadowOffsetY = 20;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(-cfg.cardW / 2, -cfg.cardH / 2, cfg.cardW, cfg.cardH, 8);
        ctx.fill();
        ctx.shadowColor = 'transparent';

        ctx.drawImage(photoCanvas, px, py, photoW, photoH);

        // Top Washi Tape
        drawTape(ctx, 0, -cfg.cardH / 2 + 4, 152, 36, -2.5, cfg.tapeColor || 'cream');

        // Pill badge on top-left of photo
        ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
        const bw = ctx.measureText(cfg.badgeText).width + 34;
        const bx = px + 18;
        const by = py + 18;
        ctx.fillStyle = cfg.badgeDark ? 'rgba(24, 24, 27, 0.86)' : 'rgba(75, 107, 80, 0.92)';
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 40, 20);
        ctx.fill();
        ctx.fillStyle = '#FAF9F6';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(cfg.badgeText, bx + 17, by + 20);

        // Handwritten caption on bottom Polaroid strip
        ctx.fillStyle = '#2A2723';
        ctx.font = '500 42px "Caveat", cursive';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cfg.caption, 0, cfg.cardH / 2 - bottomFooter / 2 + 4, cfg.cardW - 56);

        // Optional red ACHIEVED stamp on the Lived-It card
        if (cfg.showStamp) {
          ctx.save();
          ctx.translate(cfg.cardW / 2 - 118, -cfg.cardH / 2 + 106);
          ctx.rotate(-0.2);
          const stampText = t(lang, 'achievedStamp');
          ctx.font = '800 24px "Plus Jakarta Sans", sans-serif';
          const sw = ctx.measureText(stampText).width + 36;
          ctx.fillStyle = 'rgba(255, 250, 245, 0.94)';
          ctx.strokeStyle = '#9E3832';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.roundRect(-sw / 2, -24, sw, 48, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#9E3832';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(stampText, 0, 1);
          ctx.restore();
        }

        ctx.restore();
      } finally {
        photoCanvas.width = 0;
        photoCanvas.height = 0;
      }
    };

    const boardFilterCss = resolveItemCssFilter(state.boardFilter, item.warmHarmony, item.isSticker);

    // Card 1: Vision Board Dream Photo (Before)
    if (item.src) {
      await drawPolaroidMemory({
        src: item.src,
        cx: W * 0.45,
        cy: 625,
        cardW: 650,
        cardH: 635,
        angleDeg: -3.2,
        badgeText: lang === 'tr' ? 'PANOMA KOYDUĞUM' : 'ON MY BOARD',
        badgeDark: true,
        caption: item.goalTitle || item.caption || (lang === 'tr' ? 'Panodaki Hayalim' : 'My Vision Dream'),
        tapeColor: item.tapeColor || 'cream',
        cssFilter: boardFilterCss,
      });
    }

    // Center editorial bridge badge between the two polaroids
    ctx.save();
    const bridgeLabel = lang === 'tr' ? '✦  GERÇEK OLDU  ✦' : '✦  IT HAPPENED  ✦';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    const brW = ctx.measureText(bridgeLabel).width + 52;
    ctx.fillStyle = theme.isDark ? '#F3EEE3' : '#18181B';
    ctx.beginPath();
    ctx.roundRect((W - brW) / 2, 956, brW, 48, 24);
    ctx.fill();
    ctx.fillStyle = theme.isDark ? '#18181B' : '#FAF9F6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bridgeLabel, W / 2, 980);
    ctx.restore();

    // Card 2: Real-Life Achieved Moment Photo (After)
    const livedCaption =
      item.achievedNote ||
      (item.achievedDate
        ? `${item.achievedDate} ✓`
        : lang === 'tr'
        ? 'Hayalden gerçeğe ✓'
        : 'Dream turned reality ✓');

    await drawPolaroidMemory({
      src: realPhotoSrc,
      cx: W * 0.55,
      cy: 1355,
      cardW: 650,
      cardH: 635,
      angleDeg: 2.8,
      badgeText: lang === 'tr' ? 'GERÇEKLEŞTİ ✓' : 'LIVED IT ✓',
      badgeDark: false,
      caption: livedCaption,
      showStamp: true,
      tapeColor: 'gold',
      cssFilter: boardFilterCss,
    });

    // Footer date / brand link
    if (item.achievedDate) {
      ctx.fillStyle = theme.inkColor;
      ctx.font = 'italic 34px "Instrument Serif", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        lang === 'tr' ? `Mühürlendi · ${item.achievedDate}` : `Stamped · ${item.achievedDate}`,
        W / 2,
        1752
      );
    }

    ctx.fillStyle = theme.mutedInk;
    ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MINE · Dream to Vision · visionbymine.com', W / 2, 1836);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Before/After encode failed'))), 'image/png');
    });
    return { blob, url: URL.createObjectURL(blob) };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
