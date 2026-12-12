import { BOARD_RATIOS, type BoardItem, type BoardState, type Language } from '../types/board';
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
import { loadImage } from './storage';
import { computeDailySky } from './astronomy';
import {
  applyCssFilterFallbackPixels,
  extractBoardColorDna,
  resolveItemCssFilter,
  supportsCanvasFilter,
} from './colorDna';

export type ReelsPacing = 'fast' | 'cinematic';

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

function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number) {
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

export interface ReelsVideoResult {
  blob: Blob;
  url: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
  durationSec: number;
  engine: 'webcodecs-mp4' | 'mediarecorder';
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
 * Generates an animated 9:16 vertical 4-Chapter "2027 Making-Of Story" video (Reels / TikTok / Shorts)
 * 100% locally in the browser ($0 server cost):
 * - Primary engine: Mediabunny + WebCodecs hardware-accelerated H.264 `.mp4` (5–10x faster than realtime,
 *   Instagram/TikTok/iOS Photos ready, immune to tab-switch throttling, abortable).
 * - Automatic fallback: Canvas + MediaRecorder for legacy browsers lacking WebCodecs VideoEncoder.
 */
export async function renderBoardToReelsVideo(
  state: BoardState,
  lang: Language,
  onProgress?: (pct: number) => void,
  pacing: ReelsPacing = 'cinematic',
  signal?: AbortSignal
): Promise<ReelsVideoResult> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  const outW = 720;
  const outH = 1280;
  const phoneDims = BOARD_RATIOS.phone; // 630 x 1120 -> exact 9:16
  const scaleFactor = outW / phoneDims.width;

  const theme = resolveBoardTheme(state);
  const reflowed =
    state.ratioId === 'phone'
      ? state.items
      : reflowItemsForRatio(state.items, state.ratioId, 'phone');

  // Regular items first (by zIndex), saving user's Self Portrait for Chapter 3 grand finale
  const normalItems = reflowed
    .filter((i) => !i.isSelfPortrait)
    .sort((a, b) => a.zIndex - b.zIndex);
  const selfItems = reflowed.filter((i) => i.isSelfPortrait);
  const ordered = [...normalItems, ...selfItems];

  onProgress?.(4);

  const preparedImages = new Map<
    string,
    { surface: HTMLCanvasElement; logicalW: number; logicalH: number; warped: boolean }
  >();

  const cleanupResources = (bgCanvas?: HTMLCanvasElement, mainCanvas?: HTMLCanvasElement) => {
    for (const prep of preparedImages.values()) {
      prep.surface.width = 0;
      prep.surface.height = 0;
    }
    preparedImages.clear();
    if (bgCanvas) {
      bgCanvas.width = 0;
      bgCanvas.height = 0;
    }
    if (mainCanvas) {
      mainCanvas.width = 0;
      mainCanvas.height = 0;
    }
  };

  for (let i = 0; i < ordered.length; i++) {
    if (signal?.aborted) {
      cleanupResources();
      throw new DOMException('Aborted', 'AbortError');
    }
    const item = ordered[i];
    if (item.type === 'image' && item.src) {
      try {
        const img = await loadImage(item.src);
        const styled = buildStyledImageSurface(img, item.width, item.height, {
          borderStyle: item.borderStyle,
          caption: item.caption,
          flipX: item.flipX,
          warmHarmony: item.warmHarmony,
          cssFilter: resolveItemCssFilter(state.boardFilter, item.warmHarmony, item.isSticker),
          dpr: 1.5,
        });
        preparedImages.set(item.id, {
          surface: styled.canvas,
          logicalW: styled.logicalWidth,
          logicalH: styled.logicalHeight,
          warped: isWarped(item.corners),
        });
      } catch {
        // Skip broken image gracefully
      }
    }
    onProgress?.(4 + Math.round(((i + 1) / Math.max(1, ordered.length)) * 18));
  }

  // Pre-render static theme or custom wallpaper background once
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = outW;
  bgCanvas.height = outH;
  const bgCtx = bgCanvas.getContext('2d')!;
  drawThemeBackground(bgCtx, theme, outW, outH, state.customBgColor);
  if (state.customBgImage) {
    try {
      const bgImg = await loadImage(state.customBgImage);
      drawCoverImage(bgCtx, bgImg, outW, outH);
    } catch {
      // Fallback to theme background
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    cleanupResources(bgCanvas, canvas);
    throw new Error('Canvas 2D unavailable');
  }

  // 4-Chapter Story Choreography
  const isCinematic = pacing === 'cinematic';
  const introDurationMs = isCinematic ? 2000 : 1250;
  const perItemGapMs = isCinematic
    ? Math.max(1050, Math.min(1550, Math.round(8400 / Math.max(1, normalItems.length))))
    : Math.max(540, Math.min(860, Math.round(4500 / Math.max(1, normalItems.length))));
  const itemAnimMs = isCinematic ? 1020 : 680;

  const normalRevealSpanMs =
    normalItems.length > 0 ? (normalItems.length - 1) * perItemGapMs + itemAnimMs : 1200;
  const selfChapterStartMs = introDurationMs + normalRevealSpanMs + (isCinematic ? 380 : 220);
  const selfChapterDurMs = selfItems.length > 0 ? (isCinematic ? 2350 : 1550) : 0;
  const outroStartMs = selfChapterStartMs + selfChapterDurMs;
  const outroHoldMs = isCinematic ? 2800 : 1900;
  const totalDurationMs = outroStartMs + outroHoldMs;
  const durationSec = Math.round(totalDurationMs / 1000);

  const renderFrame = (elapsedMs: number) => {
    const progress01 = Math.min(1, elapsedMs / Math.max(1, totalDurationMs));

    ctx.drawImage(bgCanvas, 0, 0);

    // Subtle continuous warm ambient shimmer so MediaRecorder keeps every frame alive
    const shimmerX = outW * (0.35 + 0.3 * Math.sin(progress01 * Math.PI * 2));
    const shimmerY = outH * (0.28 + 0.14 * Math.cos(progress01 * Math.PI * 1.5));
    const amb = ctx.createRadialGradient(shimmerX, shimmerY, 20, shimmerX, shimmerY, 460);
    amb.addColorStop(0, theme.isDark ? 'rgba(232, 202, 140, 0.08)' : 'rgba(255, 252, 244, 0.24)');
    amb.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = amb;
    ctx.fillRect(0, 0, outW, outH);

    // CHAPTER 1: Editorial Intro Title Cover (smoothly moves up into header with airy spacing)
    const introFadeIn = easeOutCubic(Math.min(1, elapsedMs / 700));
    const headerLiftP =
      elapsedMs <= introDurationMs * 0.62
        ? 0
        : easeInOutQuad(Math.min(1, (elapsedMs - introDurationMs * 0.62) / (introDurationMs * 0.45)));

    const titleSize = 72 + (46 - 72) * headerLiftP;
    const titleCenterY = 580 + (132 - 580) * headerLiftP;
    const eyebrowY = titleCenterY - (titleSize * 0.65 + 26);
    const subtitleY = titleCenterY + (titleSize * 0.62 + 28);

    ctx.save();
    ctx.globalAlpha = introFadeIn;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = theme.mutedInk;
    ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('MINE · DREAM TO VISION', outW / 2, eyebrowY);

    ctx.fillStyle = theme.inkColor;
    ctx.font = `400 ${Math.round(titleSize)}px "Instrument Serif", Georgia, serif`;
    ctx.fillText(state.title || `MINE ${state.year}`, outW / 2, titleCenterY, outW - 76);

    // Subtitle visible during Intro Chapter only
    if (headerLiftP < 0.95) {
      ctx.globalAlpha = introFadeIn * (1 - headerLiftP);
      ctx.fillStyle = theme.mutedInk;
      ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
      const subText =
        lang === 'tr'
          ? `${state.year} Hayal Panom · ${ordered.length} Vizyon`
          : `My ${state.year} Vision Board · ${ordered.length} Visuals`;
      ctx.fillText(subText, outW / 2, subtitleY);
    }
    ctx.restore();

    // Subtle Ken Burns gentle breathing scale during Chapter 4 Outro Hold
    const outroP = elapsedMs > outroStartMs ? Math.min(1, (elapsedMs - outroStartMs) / outroHoldMs) : 0;
    const boardBreath = 1 + 0.018 * easeInOutQuad(outroP);

    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    ctx.scale(boardBreath, boardBreath);
    ctx.translate(-outW / 2, -outH / 2);
    ctx.scale(scaleFactor, scaleFactor);

    let activeCaption: string | null = null;
    let activeCaptionAlpha = 0;
    let activeCaptionOffsetY = 0;

    for (let idx = 0; idx < ordered.length; idx++) {
      const item = ordered[idx];
      const isSelf = Boolean(item.isSelfPortrait);
      const itemStart = isSelf
        ? selfChapterStartMs
        : introDurationMs + idx * perItemGapMs;
      const dur = isSelf ? Math.min(1350, selfChapterDurMs * 0.65) : itemAnimMs;

      if (elapsedMs < itemStart) continue;

      const p = Math.min(1, (elapsedMs - itemStart) / dur);
      const scaleAnim = (isSelf ? 0.66 : 0.74) + (isSelf ? 0.34 : 0.26) * easeOutBack(p);
      const alphaAnim = easeOutCubic(Math.min(1, p * 1.35));
      const yLift = (1 - easeOutCubic(p)) * (isSelf ? 44 : 30);

      // Sync bottom goal caption smoothly to photo glide speed (no harsh pop-up!)
      const captionDelayMs = isSelf ? 160 : 120;
      const captionWindow = isSelf
        ? Math.max(1200, selfChapterDurMs - captionDelayMs - 140)
        : Math.max(650, perItemGapMs - 40);
      const captionElapsed = elapsedMs - (itemStart + captionDelayMs);
      if (captionElapsed >= 0 && captionElapsed < captionWindow && (item.goalTitle || isSelf)) {
        const fadeInDur = Math.min(captionWindow * 0.45, Math.max(460, dur * 0.65));
        const fadeOutDur = Math.min(captionWindow * 0.35, 420);
        const inP = Math.min(1, captionElapsed / fadeInDur);
        const outP = Math.min(1, (captionWindow - captionElapsed) / fadeOutDur);
        const easedIn = easeOutCubic(inP);
        const easedOut = easeInOutQuad(outP);
        activeCaption = item.goalTitle || (lang === 'tr' ? '2027’nin Başrolü' : 'Stepping Into 2027');
        activeCaptionAlpha = Math.max(0, Math.min(easedIn, easedOut));
        activeCaptionOffsetY = (1 - easedIn) * 18 - (1 - easedOut) * 8;
      }

      const bottomExtra = item.type === 'image' && item.borderStyle === 'polaroid' ? 40 : 0;
      const visualH = item.height + bottomExtra;
      const cx = item.x + item.width / 2;
      const cy = item.y + visualH / 2 + yLift;

      // Golden breathing bloom behind Self Portrait grand finale (Chapter 3)
      if (isSelf) {
        const pulse = 1 + 0.08 * Math.sin((elapsedMs - itemStart) / 360);
        ctx.save();
        ctx.globalAlpha = alphaAnim * 0.48;
        const r = Math.max(item.width, visualH) * 0.92 * pulse;
        const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, r);
        glow.addColorStop(0, '#E8CA8C');
        glow.addColorStop(1, 'rgba(232, 202, 140, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = alphaAnim;
      ctx.translate(cx, cy);
      ctx.rotate(((item.rotation + (1 - easeOutCubic(p)) * -5.5) * Math.PI) / 180);
      ctx.scale(scaleAnim, scaleAnim);
      ctx.translate(-item.width / 2, -visualH / 2);

      if (item.type === 'image') {
        const prep = preparedImages.get(item.id);
        if (prep) {
          const stickerOffset = item.borderStyle === 'sticker' ? -6 : 0;
          if (item.shadow || item.borderStyle === 'sticker') {
            ctx.shadowColor = theme.isDark ? 'rgba(0,0,0,0.52)' : 'rgba(28, 25, 20, 0.22)';
            ctx.shadowBlur = 18;
            ctx.shadowOffsetY = 9;
          }
          if (prep.warped) {
            drawWarpedImage(ctx, prep.surface, prep.logicalW, prep.logicalH, item.corners, 10, false);
          } else {
            ctx.drawImage(prep.surface, stickerOffset, stickerOffset, prep.logicalW, prep.logicalH);
          }
          ctx.shadowColor = 'transparent';

          const deco = computeDecorationTransforms(item.corners, item.width, visualH);
          if (item.decoration === 'tape-top') {
            drawTape(ctx, deco.topTape.x, deco.topTape.y, 74, 20, deco.topTape.angleDeg, item.tapeColor);
          } else if (item.decoration === 'tape-corners') {
            drawTape(ctx, deco.leftTape.x, deco.leftTape.y, 56, 16, deco.leftTape.angleDeg, item.tapeColor);
            drawTape(ctx, deco.rightTape.x, deco.rightTape.y, 56, 16, deco.rightTape.angleDeg, item.tapeColor);
          } else if (item.decoration === 'pin') {
            drawPin(ctx, deco.pin.x, deco.pin.y);
          }

          if (item.isSelfPortrait) {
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
          }
          if (item.achieved) {
            ctx.save();
            ctx.translate(item.width * 0.72, visualH * 0.24);
            ctx.rotate(-0.22);
            const stampText = t(lang, 'achievedStamp');
            ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
            const sw = ctx.measureText(stampText).width + 18;
            ctx.fillStyle = 'rgba(255, 250, 245, 0.92)';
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
        }
      } else if (item.type === 'text' && item.text) {
        if (item.textBg === 'paper') {
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.roundRect(0, 0, item.width, item.height, 4);
          ctx.fill();
        } else if (item.textBg === 'dark') {
          ctx.fillStyle = '#18181B';
          ctx.beginPath();
          ctx.roundRect(0, 0, item.width, item.height, 4);
          ctx.fill();
        }
        const size = item.fontSize || 24;
        const fontSpec = getTextFontSpec(item.fontFamily);
        ctx.font = `${fontSpec.weight} ${size}px ${fontSpec.canvasFamily}`;
        ctx.fillStyle =
          item.textColor ||
          (item.textBg === 'dark' ? '#FAF9F6' : item.textBg === 'paper' ? '#1C1B18' : theme.inkColor);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const lines = wrapTextLines(ctx, item.text, item.width - 32);
        const lineH = size * 1.24;
        const startY = item.height / 2 - ((lines.length - 1) * lineH) / 2;
        lines.forEach((line, lIdx) => {
          ctx.fillText(line, item.width / 2, startY + lIdx * lineH);
        });
      }

      ctx.restore();
    }

    ctx.restore();

    // Floating Goal Spotlight Pill gliding smoothly in sync with each photo
    if (activeCaption && activeCaptionAlpha > 0.02 && elapsedMs < outroStartMs) {
      ctx.save();
      ctx.globalAlpha = activeCaptionAlpha;
      ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
      const label = `✦  ${activeCaption}`;
      const pillW = Math.min(outW - 72, ctx.measureText(label).width + 44);
      const pillH = 44;
      const px = (outW - pillW) / 2;
      const py = outH - 110 + activeCaptionOffsetY;
      ctx.fillStyle = theme.isDark ? 'rgba(248, 244, 236, 0.14)' : 'rgba(24, 24, 27, 0.82)';
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 22);
      ctx.fill();
      ctx.fillStyle = '#FAF6EE';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, outW / 2, py + pillH / 2 + 1, pillW - 28);
      ctx.restore();
    }

    // CHAPTER 4: Footer Mantra & Signature Reveal
    if (elapsedMs >= outroStartMs) {
      const mp = easeOutCubic(Math.min(1, (elapsedMs - outroStartMs) / 800));
      ctx.save();
      ctx.globalAlpha = mp;
      if (state.personalMantra) {
        ctx.font = 'italic 28px "Instrument Serif", Georgia, serif';
        ctx.fillStyle = theme.inkColor;
        ctx.textAlign = 'center';
        ctx.fillText(`“${state.personalMantra}”`, outW / 2, outH - 76, outW - 72);
      }
      ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = theme.mutedInk;
      ctx.textAlign = 'center';
      ctx.fillText(`MINE · Dream to Vision ${state.year}`, outW / 2, outH - 34);
      ctx.restore();
    }

    // Sleek 3px top Story progress bar
    ctx.fillStyle = theme.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(24,24,27,0.1)';
    ctx.fillRect(24, 18, outW - 48, 3);
    ctx.fillStyle = theme.isDark ? '#E8CA8C' : '#18181B';
    ctx.fillRect(24, 18, (outW - 48) * progress01, 3);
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
            renderFrame(f * frameDurMs);
            await videoSource.add(
              f * frameDurSec,
              frameDurSec,
              f % (fps * 2) === 0 ? { keyFrame: true } : undefined
            );
            if (f % 4 === 0 || f === totalFrames - 1) {
              onProgress?.(22 + Math.min(76, Math.round(((f + 1) / totalFrames) * 76)));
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
          };
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        // Gracefully fall through to MediaRecorder fallback on unsupported hardware encoders
      }
    }

    // FALLBACK ENGINE: Real-time Canvas + MediaRecorder (with AbortSignal safety)
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('Video recording unsupported in this browser');
    }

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
        // Cap per-frame delta at 100ms so backgrounding the tab pauses timeline instead of producing a 1-frame jump!
        const dt = Math.min(100, Math.max(0, now - prevNow));
        prevNow = now;
        virtualElapsed += dt;

        renderFrame(virtualElapsed);
        onProgress?.(22 + Math.min(76, Math.round((virtualElapsed / totalDurationMs) * 76)));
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
    cleanupResources(bgCanvas, canvas);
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

    ctx.fillStyle = theme.inkColor;
    ctx.font = '400 76px "Instrument Serif", Georgia, serif';
    ctx.fillText(
      lang === 'tr' ? `${state.year} Vizyon Özetim` : `My ${state.year} Vision Story`,
      W / 2,
      218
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
        ? 'Hayallerimi kendi ellerimle gerçeğe dönüştürüyorum.'
        : 'Shaping my 2027 vision with calm clarity.');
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
    ctx.fillText('ekremkrl.github.io/mine-dream-to-vision', W / 2, 1834);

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
    ctx.fillText(`MINE · DREAM TO VISION ${state.year}`, W / 2, 120);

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
        caption: item.goalTitle || item.caption || (lang === 'tr' ? '2027 Hayalim' : 'My 2027 Dream'),
        tapeColor: item.tapeColor || 'cream',
        cssFilter: boardFilterCss,
      });
    }

    // Center editorial bridge badge between the two polaroids
    ctx.save();
    const bridgeLabel = lang === 'tr' ? '✦  GERÇEK OLDU  ✦' : '✦  MANIFESTED  ✦';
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
    ctx.fillText('MINE · Dream to Vision · ekremkrl.github.io/mine-dream-to-vision', W / 2, 1836);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Before/After encode failed'))), 'image/png');
    });
    return { blob, url: URL.createObjectURL(blob) };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
