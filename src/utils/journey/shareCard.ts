/**
 * Daily share card (1080×1920 PNG). Privacy by default: no answers, photos, birth data or letters.
 * Only the year mantra may be added, and only with explicit consent. Sealed capsule content never.
 */
import type { Language } from '../../types/board.ts';

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1920;

export interface ShareCardInput {
  lang: Language;
  campaignName: string;
  door: number;
  doorCount: number;
  doorTitle: string;
  completedDoors: number[];
  /** Optional consented line (mantra only) */
  consentedLine?: string;
  includeConsentedLine?: boolean;
}

export interface ShareCardSpec {
  width: number;
  height: number;
  brand: string;
  campaignName: string;
  dayLabel: string;
  doorTitle: string;
  progress: boolean[];
  personalLine: string | null;
  footer: string;
}

export function buildShareCardSpec(input: ShareCardInput): ShareCardSpec {
  const done = new Set(input.completedDoors);
  const line =
    input.includeConsentedLine && typeof input.consentedLine === 'string'
      ? input.consentedLine.replace(/\s+/g, ' ').trim().slice(0, 120)
      : '';
  return {
    width: SHARE_CARD_WIDTH,
    height: SHARE_CARD_HEIGHT,
    brand: 'MINE',
    campaignName: input.campaignName,
    dayLabel:
      input.lang === 'tr'
        ? `${input.door}. Kapı · ${input.door}/${input.doorCount}`
        : `Door ${input.door} · ${input.door}/${input.doorCount}`,
    doorTitle: input.doorTitle,
    progress: Array.from({ length: input.doorCount }, (_, i) => done.has(i + 1)),
    personalLine: line || null,
    footer: 'visionbymine.com',
  };
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
    } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}

export async function renderShareCard(spec: ShareCardSpec): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  try {
    await document.fonts?.ready;
  } catch {
    // Fonts are optional; system fallbacks are fine
  }
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const W = spec.width;
  const H = spec.height;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#f7f2ea');
  g.addColorStop(1, '#e9dfd1');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(110, 88, 64, 0.28)';
  ctx.lineWidth = 3;
  ctx.strokeRect(60, 60, W - 120, H - 120);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#1c1916';
  ctx.font = "600 64px 'Plus Jakarta Sans', -apple-system, sans-serif";
  ctx.fillText(spec.brand, W / 2, 230);
  ctx.fillStyle = '#7a6a58';
  ctx.font = "500 40px 'Plus Jakarta Sans', -apple-system, sans-serif";
  ctx.fillText(spec.campaignName, W / 2, 300);

  ctx.fillStyle = '#7a6a58';
  ctx.font = "500 44px 'Plus Jakarta Sans', -apple-system, sans-serif";
  ctx.fillText(spec.dayLabel, W / 2, 760);
  ctx.fillStyle = '#1c1916';
  ctx.font = "400 120px 'Instrument Serif', Georgia, serif";
  const titleLines = wrap(ctx, spec.doorTitle, W - 220);
  titleLines.forEach((l, i) => ctx.fillText(l, W / 2, 900 + i * 132));

  let y = 900 + titleLines.length * 132 + 40;
  if (spec.personalLine) {
    ctx.fillStyle = '#4f453b';
    ctx.font = "italic 400 60px 'Instrument Serif', Georgia, serif";
    const lines = wrap(ctx, `“${spec.personalLine}”`, W - 260);
    lines.forEach((l, i) => ctx.fillText(l, W / 2, y + 40 + i * 76));
    y += 40 + lines.length * 76;
  }

  const n = spec.progress.length;
  const gap = 34;
  const r = 20;
  const total = n * r * 2 + (n - 1) * gap;
  let x = W / 2 - total / 2 + r;
  const py = Math.max(y + 120, 1460);
  for (const done of spec.progress) {
    ctx.beginPath();
    ctx.arc(x, py, r, 0, Math.PI * 2);
    if (done) {
      ctx.fillStyle = '#6e5840';
      ctx.fill();
    } else {
      ctx.strokeStyle = '#a8957f';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    x += r * 2 + gap;
  }

  ctx.fillStyle = '#6e5840';
  ctx.font = "500 40px 'Plus Jakarta Sans', -apple-system, sans-serif";
  ctx.fillText(spec.footer, W / 2, H - 170);

  return new Promise((resolveBlob) => canvas.toBlob((b) => resolveBlob(b), 'image/png'));
}
