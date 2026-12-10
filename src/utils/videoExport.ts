import { BOARD_RATIOS, type BoardItem, type BoardState, type Language } from '../types/board';
import { getThemeById } from '../data/themes';
import { getTapeColors } from '../data/stickers';
import { CATEGORY_LABELS, ZODIAC_META, t } from '../i18n/translations';
import {
  buildStyledImageSurface,
  drawThemeBackground,
  drawWarpedImage,
  isWarped,
  reflowItemsForRatio,
  renderBoardToDataUrl,
} from './geometry';
import { loadImage } from './storage';
import { computeDailySky } from './astronomy';

function easeOutBack(x: number): number {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - x, 3);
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
 * Generates an animated 9:16 vertical "2027 Making-Of Story" video (Reels / TikTok / Shorts)
 * 100% locally in the browser using Canvas + MediaRecorder ($0 server cost).
 */
export async function renderBoardToReelsVideo(
  state: BoardState,
  lang: Language,
  onProgress?: (pct: number) => void
): Promise<ReelsVideoResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder unsupported in this browser');
  }

  const outW = 720;
  const outH = 1280;
  const phoneDims = BOARD_RATIOS.phone; // 630 x 1120 -> exact 9:16
  const scaleFactor = outW / phoneDims.width;

  const theme = getThemeById(state.themeId);
  const reflowed =
    state.ratioId === 'phone'
      ? state.items
      : reflowItemsForRatio(state.items, state.ratioId, 'phone');

  // Put regular items first (by zIndex) and save the user's Self Portrait for the dramatic finale!
  const normalItems = reflowed
    .filter((i) => !i.isSelfPortrait)
    .sort((a, b) => a.zIndex - b.zIndex);
  const selfItems = reflowed.filter((i) => i.isSelfPortrait);
  const ordered = [...normalItems, ...selfItems];

  onProgress?.(5);

  // Pre-build offscreen image surfaces once so 30fps animation stays silky smooth
  const preparedImages = new Map<
    string,
    { surface: HTMLCanvasElement; logicalW: number; logicalH: number; warped: boolean }
  >();

  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    if (item.type === 'image' && item.src) {
      try {
        const img = await loadImage(item.src);
        const styled = buildStyledImageSurface(img, item.width, item.height, {
          borderStyle: item.borderStyle,
          caption: item.caption,
          flipX: item.flipX,
          warmHarmony: item.warmHarmony,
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
    onProgress?.(5 + Math.round(((i + 1) / Math.max(1, ordered.length)) * 18));
  }

  // Pre-render static theme background once
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = outW;
  bgCanvas.height = outH;
  const bgCtx = bgCanvas.getContext('2d')!;
  drawThemeBackground(bgCtx, theme, outW, outH);

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const { mimeType, extension } = pickSupportedRecorderMime();
  const stream = canvas.captureStream(30);
  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_600_000 })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const donePromise = new Promise<ReelsVideoResult>((resolve, reject) => {
    recorder.onerror = () => reject(new Error('Video recording failed'));
    recorder.onstop = () => {
      const finalType = mimeType || 'video/webm';
      const blob = new Blob(chunks, { type: finalType });
      const url = URL.createObjectURL(blob);
      resolve({ blob, url, mimeType: finalType, extension });
    };
  });

  // Timeline choreography (total ~8.5 seconds for crisp, snappy Reels pacing)
  const introDurationMs = 950;
  const staggerSpanMs = Math.min(4800, Math.max(1800, ordered.length * 520));
  const itemAnimMs = 680;
  const outroHoldMs = 2100;
  const totalDurationMs = introDurationMs + staggerSpanMs + itemAnimMs + outroHoldMs;

  recorder.start(200);
  const startTime = performance.now();

  const renderFrame = (elapsedMs: number) => {
    ctx.drawImage(bgCanvas, 0, 0);

    // Subtle editorial intro header in top safe zone (0..160px)
    const headerAlpha = easeOutCubic(Math.min(1, elapsedMs / 750));
    ctx.save();
    ctx.globalAlpha = headerAlpha;
    ctx.fillStyle = theme.mutedInk;
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`MINE · DREAM TO VISION`, outW / 2, 74);

    ctx.fillStyle = theme.inkColor;
    ctx.font = '400 50px "Instrument Serif", Georgia, serif';
    ctx.fillText(state.title || `MINE ${state.year}`, outW / 2, 128);
    ctx.restore();

    // Scale logical 630x1120 board into 720x1280 video canvas
    ctx.save();
    ctx.scale(scaleFactor, scaleFactor);

    const count = ordered.length;
    for (let idx = 0; idx < count; idx++) {
      const item = ordered[idx];
      const itemStart =
        introDurationMs +
        (count > 1 ? (idx / (count - 1)) * staggerSpanMs : 0) +
        (item.isSelfPortrait ? 280 : 0);

      if (elapsedMs < itemStart) continue;

      const p = Math.min(1, (elapsedMs - itemStart) / itemAnimMs);
      const scaleAnim = 0.72 + 0.28 * easeOutBack(p);
      const alphaAnim = easeOutCubic(Math.min(1, p * 1.4));
      const yLift = (1 - easeOutCubic(p)) * 34;

      const bottomExtra = item.type === 'image' && item.borderStyle === 'polaroid' ? 40 : 0;
      const visualH = item.height + bottomExtra;
      const cx = item.x + item.width / 2;
      const cy = item.y + visualH / 2 + yLift;

      // Golden bloom behind Self Portrait grand finale
      if (item.isSelfPortrait) {
        ctx.save();
        ctx.globalAlpha = alphaAnim * 0.42;
        const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, Math.max(item.width, visualH) * 0.85);
        glow.addColorStop(0, '#E8CA8C');
        glow.addColorStop(1, 'rgba(232, 202, 140, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(item.width, visualH) * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = alphaAnim;
      ctx.translate(cx, cy);
      ctx.rotate(((item.rotation + (1 - easeOutCubic(p)) * -6) * Math.PI) / 180);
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

          const topMidX = ((item.corners[0].x + item.corners[1].x) / 2) * item.width;
          const topMidY = ((item.corners[0].y + item.corners[1].y) / 2) * visualH;
          if (item.decoration === 'tape-top') {
            drawTape(ctx, topMidX, topMidY + 2, 74, 20, -2.5, item.tapeColor);
          } else if (item.decoration === 'tape-corners') {
            drawTape(ctx, item.corners[0].x * item.width + 12, item.corners[0].y * visualH + 10, 56, 16, -38, item.tapeColor);
            drawTape(ctx, item.corners[1].x * item.width - 12, item.corners[1].y * visualH + 10, 56, 16, 38, item.tapeColor);
          } else if (item.decoration === 'pin') {
            drawPin(ctx, topMidX, topMidY + 12);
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

        // Multi-line word wrap matching 2x PNG export
        const words = item.text.split(' ');
        const lines: string[] = [];
        let current = '';
        const maxW = Math.max(40, item.width - 32);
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
        lines.forEach((line, lIdx) => {
          ctx.fillText(line, item.width / 2, startY + lIdx * lineH);
        });
      }

      ctx.restore();
    }

    ctx.restore();

    // Footer mantra & signature reveal near the end
    const mantraStart = introDurationMs + staggerSpanMs + 250;
    if (elapsedMs >= mantraStart) {
      const mp = easeOutCubic(Math.min(1, (elapsedMs - mantraStart) / 700));
      ctx.save();
      ctx.globalAlpha = mp;
      if (state.personalMantra) {
        ctx.font = 'italic 26px "Instrument Serif", Georgia, serif';
        ctx.fillStyle = theme.inkColor;
        ctx.textAlign = 'center';
        ctx.fillText(`“${state.personalMantra}”`, outW / 2, outH - 72, outW - 72);
      }
      ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = theme.mutedInk;
      ctx.textAlign = 'center';
      ctx.fillText(`MINE · Dream to Vision ${state.year}`, outW / 2, outH - 34);
      ctx.restore();
    }
  };

  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = performance.now() - startTime;
      renderFrame(elapsed);
      onProgress?.(23 + Math.min(75, Math.round((elapsed / totalDurationMs) * 75)));
      if (elapsed >= totalDurationMs) {
        resolve();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  recorder.stop();
  stream.getTracks().forEach((tr) => tr.stop());
  const result = await donePromise;
  onProgress?.(100);
  return result;
}

/**
 * Renders a shareable 1080x1920 Instagram Story "2027 Vision Summary Card" (Wrapped Style)
 * showing a framed miniature of the user's board, key goal stats, achieved count, and mantra.
 */
export async function renderWrappedStoryCard(
  state: BoardState,
  lang: Language
): Promise<string> {
  const W = 1080;
  const H = 1920;
  const theme = getThemeById(state.themeId);
  const sky = computeDailySky(new Date());

  const boardPngUrl = await renderBoardToDataUrl(state, lang, {
    scale: 1.5,
    includeSignature: false,
  });
  const boardImg = await loadImage(boardPngUrl);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  // Rich warm editorial background
  drawThemeBackground(ctx, theme, W, H);

  // Subtle decorative editorial frame border
  ctx.strokeStyle = theme.isDark ? 'rgba(243,238,227,0.18)' : 'rgba(24,24,27,0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(42, 42, W - 84, H - 84);

  // Header
  ctx.fillStyle = theme.mutedInk;
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`MINE · DREAM TO VISION`, W / 2, 128);

  ctx.fillStyle = theme.inkColor;
  ctx.font = '400 76px "Instrument Serif", Georgia, serif';
  ctx.fillText(
    lang === 'tr' ? `${state.year} Vizyon Özetim` : `My ${state.year} Vision Story`,
    W / 2,
    218
  );

  // Framed Board Miniature
  const maxBoxW = 920;
  const maxBoxH = 920;
  const bAspect = (boardImg.naturalWidth || boardImg.width) / Math.max(1, boardImg.naturalHeight || boardImg.height);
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
  ctx.drawImage(boardImg, bx, by, drawW, drawH);
  ctx.restore();

  // Stats Row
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

  // Top Focus Categories pills
  const uniqueCats = Array.from(
    new Set(state.items.map((i) => i.goalCategory).filter(Boolean))
  ).slice(0, 4);

  if (uniqueCats.length > 0) {
    const pillY = 1475;
    const labelLine = uniqueCats.map((c) => `✦ ${CATEGORY_LABELS[c!][lang]}`).join('   ');
    ctx.fillStyle = theme.mutedInk;
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labelLine, W / 2, pillY, W - 120);
  }

  // Personal Mantra
  const mantraText =
    state.personalMantra ||
    (lang === 'tr' ? 'Hayallerimi kendi ellerimle gerçeğe dönüştürüyorum.' : 'Shaping my 2027 vision with calm clarity.');
  ctx.fillStyle = theme.inkColor;
  ctx.font = 'italic 44px "Instrument Serif", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`“${mantraText}”`, W / 2, 1610, W - 150);

  // Subtle Cosmic Sign Badge
  if (state.astro.enabled) {
    const signInfo = ZODIAC_META[state.astro.zodiacSign];
    const moonInfo = ZODIAC_META[sky.moon.sign];
    ctx.fillStyle = theme.mutedInk;
    ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `${signInfo.symbol} ${signInfo[lang]}  ·  ${lang === 'tr' ? `Ay ${moonInfo.tr}` : `Moon in ${moonInfo.en}`} (${lang === 'tr' ? sky.moonPhaseNameTr : sky.moonPhaseNameEn})`,
      W / 2,
      1710
    );
  }

  // Brand footer
  ctx.fillStyle = theme.mutedInk;
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ekremkrl.github.io/mine-dream-to-vision', W / 2, 1824);

  return canvas.toDataURL('image/png');
}
