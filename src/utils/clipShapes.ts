import type React from 'react';
import type { BoardClipShape, BoardItem } from '../types/board';

export const VALID_CLIP_SHAPES = new Set<BoardClipShape>([
  'none',
  'arch',
  'circle',
  'rounded',
  'organic',
  'torn',
]);

/**
 * Normal un-cutout photos should ALWAYS render with centered cover-crop (never stretched/blurred),
 * while stickers, self-portraits, and user-cutout transparent PNGs keep contain/full-frame fit
 * so masked silhouettes are never clipped.
 */
export function shouldUseCoverFit(
  item: Pick<BoardItem, 'isSticker' | 'isSelfPortrait' | 'src' | 'originalSrc'>
): boolean {
  if (item.isSticker || item.isSelfPortrait) return false;
  if (item.originalSrc && item.src && item.src !== item.originalSrc) return false;
  return true;
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function nextSeeded(state: { s: number }): number {
  state.s = (state.s + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state.s ^ (state.s >>> 15), 1 | state.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Deterministic deckled torn-paper polygon in normalized [0..1] coordinates.
 * Shared identically by live CSS `clip-path: polygon(...)`, 2x PNG export, and 9:16 video export.
 */
export function buildTornPaperPolygon(seedKey = ''): Array<{ x: number; y: number }> {
  const rng = { s: hashSeed(seedKey || 'mine-torn') };
  const pts: Array<{ x: number; y: number }> = [];
  const edgeSteps = 10;
  const insetMin = 0.008;
  const insetMax = 0.036;

  // Top edge (left -> right)
  for (let i = 0; i <= edgeSteps; i++) {
    const t = i / edgeSteps;
    const jitter = i === 0 || i === edgeSteps ? 0.015 : insetMin + nextSeeded(rng) * (insetMax - insetMin);
    pts.push({ x: +t.toFixed(4), y: +jitter.toFixed(4) });
  }
  // Right edge (top -> bottom)
  for (let i = 1; i <= edgeSteps; i++) {
    const t = i / edgeSteps;
    const jitter = i === edgeSteps ? 0.015 : insetMin + nextSeeded(rng) * (insetMax - insetMin);
    pts.push({ x: +(1 - jitter).toFixed(4), y: +t.toFixed(4) });
  }
  // Bottom edge (right -> left)
  for (let i = 1; i <= edgeSteps; i++) {
    const t = 1 - i / edgeSteps;
    const jitter = i === edgeSteps ? 0.015 : insetMin + nextSeeded(rng) * (insetMax - insetMin);
    pts.push({ x: +t.toFixed(4), y: +(1 - jitter).toFixed(4) });
  }
  // Left edge (bottom -> top)
  for (let i = 1; i < edgeSteps; i++) {
    const t = 1 - i / edgeSteps;
    const jitter = insetMin + nextSeeded(rng) * (insetMax - insetMin);
    pts.push({ x: +jitter.toFixed(4), y: +t.toFixed(4) });
  }
  return pts;
}

/**
 * Deterministic smooth editorial pebble/organic silhouette in normalized [0..1] coordinates.
 */
export function buildOrganicPebblePolygon(seedKey = ''): Array<{ x: number; y: number }> {
  const phase = (hashSeed(seedKey || 'mine-organic') % 360) * (Math.PI / 180);
  const pts: Array<{ x: number; y: number }> = [];
  const count = 32;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r =
      0.465 +
      0.024 * Math.cos(2 * a + phase) +
      0.014 * Math.sin(3 * a - phase * 0.6);
    const x = Math.max(0.01, Math.min(0.99, 0.5 + Math.cos(a) * r));
    const y = Math.max(0.01, Math.min(0.99, 0.5 + Math.sin(a) * r));
    pts.push({ x: +x.toFixed(4), y: +y.toFixed(4) });
  }
  return pts;
}

function pointsToCssPolygon(pts: Array<{ x: number; y: number }>): string {
  return `polygon(${pts.map((p) => `${(p.x * 100).toFixed(2)}% ${(p.y * 100).toFixed(2)}%`).join(', ')})`;
}

/**
 * Returns live CSS style properties matching `applyClipShapePath` pixel-for-pixel.
 */
export function getClipShapeCssStyle(
  shape?: BoardClipShape,
  seedKey = ''
): React.CSSProperties {
  if (!shape || shape === 'none') return {};
  switch (shape) {
    case 'arch':
      return {
        borderRadius: '50% 50% 6px 6px / 34% 34% 6px 6px',
        overflow: 'hidden',
      };
    case 'circle':
      return {
        borderRadius: '50%',
        overflow: 'hidden',
      };
    case 'rounded':
      return {
        borderRadius: '20px',
        overflow: 'hidden',
      };
    case 'organic':
      return {
        clipPath: pointsToCssPolygon(buildOrganicPebblePolygon(seedKey)),
      };
    case 'torn':
      return {
        clipPath: pointsToCssPolygon(buildTornPaperPolygon(seedKey)),
      };
    default:
      return {};
  }
}

/**
 * Applies the exact matching Canvas 2D clipping path for PNG/video/warp rendering.
 * Caller should wrap in `ctx.save()` / `ctx.restore()`.
 */
export function applyClipShapePath(
  ctx: CanvasRenderingContext2D,
  shape: BoardClipShape | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  seedKey = ''
): boolean {
  if (!shape || shape === 'none' || w <= 0 || h <= 0) return false;

  ctx.beginPath();
  switch (shape) {
    case 'arch': {
      const rx = w * 0.5;
      const ry = Math.min(h * 0.34, h * 0.5);
      const br = Math.min(6, w * 0.08, h * 0.08);
      ctx.moveTo(x, y + ry);
      ctx.ellipse(x + rx, y + ry, rx, ry, 0, Math.PI, 0, false);
      ctx.lineTo(x + w, y + h - br);
      ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
      ctx.lineTo(x + br, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - br);
      ctx.closePath();
      ctx.clip();
      return true;
    }
    case 'circle': {
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      return true;
    }
    case 'rounded': {
      const r = Math.min(20, w * 0.2, h * 0.2);
      ctx.roundRect(x, y, w, h, r);
      ctx.clip();
      return true;
    }
    case 'organic': {
      const pts = buildOrganicPebblePolygon(seedKey);
      pts.forEach((pt, idx) => {
        const px = x + pt.x * w;
        const py = y + pt.y * h;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.clip();
      return true;
    }
    case 'torn': {
      const pts = buildTornPaperPolygon(seedKey);
      pts.forEach((pt, idx) => {
        const px = x + pt.x * w;
        const py = y + pt.y * h;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.clip();
      return true;
    }
    default:
      return false;
  }
}
