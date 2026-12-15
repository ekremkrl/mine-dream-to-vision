// Tactile Cutout Engine: Freehand Scissors, Procedural Torn Paper, Shapes, and 100% On-Device Smart Background Removal

export interface Point2D {
  x: number;
  y: number;
}

export type CutoutShapeId = 'arch' | 'polaroid' | 'circle' | 'rounded' | 'organic' | 'heart';

/**
 * Crops a transparent canvas tightly around its non-transparent pixels with optional padding.
 */
export function cropToOpaqueBounds(source: HTMLCanvasElement, pad = 6): { dataUrl: string; width: number; height: number } {
  const ctx = source.getContext('2d');
  if (!ctx) return { dataUrl: source.toDataURL('image/png'), width: source.width, height: source.height };

  const { width, height } = source;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = imgData[(y * width + x) * 4 + 3];
      if (alpha > 12) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!found || maxX - minX < 8 || maxY - minY < 8) {
    return { dataUrl: source.toDataURL('image/png'), width, height };
  }

  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(width - sx, maxX - minX + pad * 2 + 1);
  const sh = Math.min(height - sy, maxY - minY + pad * 2 + 1);

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const octx = out.getContext('2d');
  if (!octx) return { dataUrl: source.toDataURL('image/png'), width, height };
  octx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  const dataUrl = out.toDataURL('image/png');
  out.width = 0;
  out.height = 0;
  return { dataUrl, width: sw, height: sh };
}

/**
 * Freehand Scissors cutout: traces a smooth closed path from user pointer points.
 */
export function applyFreehandScissorsCutout(
  img: HTMLImageElement,
  normalizedPoints: Point2D[],
  paperRim = false
): { dataUrl: string; width: number; height: number } {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const pts = normalizedPoints.map((p) => ({ x: p.x * w, y: p.y * h }));
  if (pts.length < 3) {
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/png');
    canvas.width = 0;
    canvas.height = 0;
    return { dataUrl, width: w, height: h };
  }

  const buildSmoothPath = (targetCtx: CanvasRenderingContext2D) => {
    targetCtx.beginPath();
    targetCtx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      targetCtx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    targetCtx.closePath();
  };

  if (paperRim) {
    ctx.save();
    buildSmoothPath(ctx);
    ctx.lineWidth = Math.max(10, Math.min(w, h) * 0.028);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#F7F4ED';
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  buildSmoothPath(ctx);
  ctx.clip();
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();

  const res = cropToOpaqueBounds(canvas, paperRim ? 14 : 4);
  canvas.width = 0;
  canvas.height = 0;
  return res;
}

/**
 * Generates an organic jagged torn-paper polygon along either a freehand path or the photo's rectangular edges.
 */
export function applyTornPaperCutout(
  img: HTMLImageElement,
  options: {
    roughness?: number; // 0..1
    whiteRim?: boolean;
    freehandPoints?: Point2D[];
  } = {}
): { dataUrl: string; width: number; height: number } {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const roughness = options.roughness ?? 0.55;
  const whiteRim = options.whiteRim ?? true;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const basePts: Point2D[] =
    options.freehandPoints && options.freehandPoints.length >= 6
      ? options.freehandPoints.map((p) => ({ x: p.x * w, y: p.y * h }))
      : buildRectanglePerimeterPoints(w, h, Math.min(w, h) * 0.045);

  const amp = Math.min(w, h) * (0.008 + roughness * 0.018);

  // Subdivide and perturb points organically for realistic torn magazine fibers
  const outerPts: Point2D[] = [];
  const innerPts: Point2D[] = [];
  const rimWidth = whiteRim ? Math.max(5, Math.min(w, h) * 0.014) : 0;

  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < basePts.length; i++) {
    const p1 = basePts[i];
    const p2 = basePts[(i + 1) % basePts.length];
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(1, Math.min(18, Math.floor(segLen / Math.max(8, Math.min(w, h) * 0.014))));
    const nx = -(p2.y - p1.y) / (segLen || 1);
    const ny = (p2.x - p1.x) / (segLen || 1);

    for (let s = 0; s < steps; s++) {
      const tVal = s / steps;
      const bx = p1.x + (p2.x - p1.x) * tVal;
      const by = p1.y + (p2.y - p1.y) * tVal;
      const jitter = (nextRand() - 0.5) * 2 * amp;
      const ox = bx + nx * jitter;
      const oy = by + ny * jitter;
      outerPts.push({ x: ox, y: oy });

      // Inner image mask slightly inset toward center so the fibrous white paper rim peeks out naturally
      const cx = w / 2;
      const cy = h / 2;
      const dx = cx - ox;
      const dy = cy - oy;
      const dLen = Math.hypot(dx, dy) || 1;
      const rimJitter = rimWidth * (0.65 + nextRand() * 0.7);
      innerPts.push({
        x: ox + (dx / dLen) * rimJitter,
        y: oy + (dy / dLen) * rimJitter,
      });
    }
  }

  const tracePoly = (pts: Point2D[]) => {
    ctx.beginPath();
    pts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
  };

  if (whiteRim) {
    ctx.save();
    tracePoly(outerPts);
    ctx.fillStyle = '#F6F3EC';
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  tracePoly(whiteRim ? innerPts : outerPts);
  ctx.clip();
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();

  const res = cropToOpaqueBounds(canvas, 6);
  canvas.width = 0;
  canvas.height = 0;
  return res;
}

function buildRectanglePerimeterPoints(w: number, h: number, margin: number): Point2D[] {
  return [
    { x: margin, y: margin },
    { x: w - margin, y: margin },
    { x: w - margin, y: h - margin },
    { x: margin, y: h - margin },
  ];
}

export interface ShapeFrameTransform {
  zoom: number; // 1.0 .. 2.6
  offsetX: number; // normalized pan relative to mask width
  offsetY: number; // normalized pan relative to mask height
}

export const DEFAULT_SHAPE_FRAME: ShapeFrameTransform = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
};

export interface ShapeBoxGeometry {
  outW: number;
  outH: number;
  winX: number;
  winY: number;
  winW: number;
  winH: number;
  pad: number;
  bottomPad: number;
}

/**
 * Shared canonical output & window geometry for each shape so live 60fps framing
 * in CutoutModal and full-resolution PNG export match 100% pixel-for-pixel.
 */
export function getShapeBoxGeometry(
  shape: CutoutShapeId,
  imgW: number,
  imgH: number,
  maxDim?: number
): ShapeBoxGeometry {
  const baseDim = maxDim
    ? Math.min(maxDim, Math.max(imgW, imgH))
    : Math.max(imgW, imgH);
  const minDim = maxDim
    ? Math.min(maxDim, Math.min(imgW, imgH))
    : Math.min(imgW, imgH);
  const naturalAspect = imgW / Math.max(1, imgH);

  if (shape === 'polaroid') {
    const size = Math.max(120, Math.round(minDim));
    const pad = Math.round(size * 0.065);
    const bottomPad = Math.round(size * 0.24);
    return {
      outW: size + pad * 2,
      outH: size + pad + bottomPad,
      winX: pad,
      winY: pad,
      winW: size,
      winH: size,
      pad,
      bottomPad,
    };
  }

  let aspect = 1;
  if (shape === 'circle' || shape === 'heart') {
    aspect = 1;
  } else if (shape === 'arch') {
    // Classic editorial portrait arch (lets landscape photos pan freely left/right too!)
    aspect = 0.78;
  } else if (shape === 'organic') {
    aspect = Math.max(0.82, Math.min(1.18, naturalAspect));
  } else {
    // rounded rectangle: keep natural aspect within balanced frame so zooming lets user pan
    aspect = Math.max(0.68, Math.min(1.45, naturalAspect));
  }

  let outW: number;
  let outH: number;
  if (aspect >= 1) {
    outW = Math.max(120, Math.round(baseDim));
    outH = Math.max(120, Math.round(outW / aspect));
  } else {
    outH = Math.max(120, Math.round(baseDim));
    outW = Math.max(120, Math.round(outH * aspect));
  }

  return {
    outW,
    outH,
    winX: 0,
    winY: 0,
    winW: outW,
    winH: outH,
    pad: 0,
    bottomPad: 0,
  };
}

/**
 * Computes cover-fit + zoom + clamped pan coordinates for drawing an image inside a shape window,
 * guaranteeing zero empty transparent gaps inside the mask while letting the user reframe freely.
 */
export function computeShapeImageRect(
  imgW: number,
  imgH: number,
  winX: number,
  winY: number,
  winW: number,
  winH: number,
  frame: ShapeFrameTransform = DEFAULT_SHAPE_FRAME
): {
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
  maxShiftX: number;
  maxShiftY: number;
  clampedOffsetX: number;
  clampedOffsetY: number;
} {
  const safeZoom = Math.max(1, Math.min(2.6, frame.zoom || 1));
  const baseScale = Math.max(winW / Math.max(1, imgW), winH / Math.max(1, imgH));
  const drawW = imgW * baseScale * safeZoom;
  const drawH = imgH * baseScale * safeZoom;

  const maxShiftX = Math.max(0, (drawW - winW) / 2);
  const maxShiftY = Math.max(0, (drawH - winH) / 2);

  const rawDx = (frame.offsetX || 0) * winW;
  const rawDy = (frame.offsetY || 0) * winH;
  const dx = Math.max(-maxShiftX, Math.min(maxShiftX, rawDx));
  const dy = Math.max(-maxShiftY, Math.min(maxShiftY, rawDy));

  return {
    drawX: winX + (winW - drawW) / 2 + dx,
    drawY: winY + (winH - drawH) / 2 + dy,
    drawW,
    drawH,
    maxShiftX,
    maxShiftY,
    clampedOffsetX: winW > 0 ? dx / winW : 0,
    clampedOffsetY: winH > 0 ? dy / winH : 0,
  };
}

/**
 * Traces any editorial cutout shape path inside the given rectangle (x, y, w, h).
 */
/**
 * Canonical normalized [0..1] 6-segment cubic Bezier editorial heart contour:
 * - 90% width × 83% height (1.084 classic plump aspect ratio), optically centered at (0.50, 0.495)
 * - G1-smooth quarter-ellipse circular upper lobes, classic 23% top cleft, and clean 93° bottom tip.
 */
export const EDITORIAL_HEART_CONTOUR = {
  start: { x: 0.5, y: 0.27 },
  segments: [
    // Top cleft -> left upper lobe apex (horizontal tangent at apex)
    { cp1x: 0.445, cp1y: 0.14, cp2x: 0.37, cp2y: 0.08, x: 0.27, y: 0.08 },
    // Left upper lobe apex -> left widest cheek (smooth circular arc, vertical tangent at cheek)
    { cp1x: 0.145, cp1y: 0.08, cp2x: 0.05, cp2y: 0.2, x: 0.05, y: 0.35 },
    // Left widest cheek -> bottom tip (plump lower curve tapering cleanly to a crisp point)
    { cp1x: 0.05, cp1y: 0.56, cp2x: 0.31, cp2y: 0.73, x: 0.5, y: 0.91 },
    // Bottom tip -> right widest cheek (exact horizontal mirror)
    { cp1x: 0.69, cp1y: 0.73, cp2x: 0.95, cp2y: 0.56, x: 0.95, y: 0.35 },
    // Right widest cheek -> right upper lobe apex
    { cp1x: 0.95, cp1y: 0.2, cp2x: 0.855, cp2y: 0.08, x: 0.73, y: 0.08 },
    // Right upper lobe apex -> top cleft
    { cp1x: 0.63, cp1y: 0.08, cp2x: 0.555, cp2y: 0.14, x: 0.5, y: 0.27 },
  ],
} as const;

export function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const safeR = Math.max(0, Math.min(r, w / 2, h / 2));
  if (safeR <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, safeR);
    return;
  }
  ctx.moveTo(x + safeR, y);
  ctx.lineTo(x + w - safeR, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + safeR);
  ctx.lineTo(x + w, y + h - safeR);
  ctx.quadraticCurveTo(x + w, y + h, x + w - safeR, y + h);
  ctx.lineTo(x + safeR, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - safeR);
  ctx.lineTo(x, y + safeR);
  ctx.quadraticCurveTo(x, y, x + safeR, y);
  ctx.closePath();
}

export function buildShapeMaskPath(
  ctx: CanvasRenderingContext2D,
  shape: CutoutShapeId,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  ctx.beginPath();

  if (shape === 'circle') {
    const r = Math.min(w, h) / 2;
    ctx.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2);
  } else if (shape === 'rounded' || shape === 'polaroid') {
    const r = shape === 'polaroid' ? 0 : Math.min(w, h) * 0.14;
    traceRoundedRect(ctx, x, y, w, h, r);
  } else if (shape === 'arch') {
    const archR = w / 2;
    const archTopY = y + Math.min(archR, h * 0.55);
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, archTopY);
    ctx.arc(x + w / 2, archTopY, w / 2, Math.PI, 0, false);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  } else if (shape === 'organic') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rx = w * 0.44;
    const ry = h * 0.44;
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const mod = 1 + 0.08 * Math.sin(3 * a + 0.5) + 0.05 * Math.cos(2 * a - 0.8);
      const px = cx + Math.cos(a) * rx * mod;
      const py = cy + Math.sin(a) * ry * mod;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (shape === 'heart') {
    const s = Math.min(w, h);
    const ox = x + (w - s) / 2;
    const oy = y + (h - s) / 2;
    ctx.moveTo(ox + EDITORIAL_HEART_CONTOUR.start.x * s, oy + EDITORIAL_HEART_CONTOUR.start.y * s);
    for (const seg of EDITORIAL_HEART_CONTOUR.segments) {
      ctx.bezierCurveTo(
        ox + seg.cp1x * s,
        oy + seg.cp1y * s,
        ox + seg.cp2x * s,
        oy + seg.cp2y * s,
        ox + seg.x * s,
        oy + seg.y * s
      );
    }
    ctx.closePath();
  }
}

/**
 * Clean editorial shape cutouts (Arch, Circle, Rounded, Organic Pebble, Heart, Polaroid)
 * with interactive Pan + Zoom reframing support.
 */
export function applyShapeCutout(
  img: HTMLImageElement,
  shape: CutoutShapeId,
  polaroidCaption = '',
  frame: ShapeFrameTransform = DEFAULT_SHAPE_FRAME
): { dataUrl: string; width: number; height: number } {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const geom = getShapeBoxGeometry(shape, iw, ih, 1100);
  const rect = computeShapeImageRect(iw, ih, geom.winX, geom.winY, geom.winW, geom.winH, frame);

  const canvas = document.createElement('canvas');
  canvas.width = geom.outW;
  canvas.height = geom.outH;
  const ctx = canvas.getContext('2d')!;

  if (shape === 'polaroid') {
    ctx.fillStyle = '#FAF8F4';
    ctx.beginPath();
    traceRoundedRect(ctx, 0, 0, geom.outW, geom.outH, Math.round(geom.winW * 0.015));
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.rect(geom.winX, geom.winY, geom.winW, geom.winH);
    ctx.clip();
    ctx.drawImage(img, rect.drawX, rect.drawY, rect.drawW, rect.drawH);
    ctx.restore();

    if (polaroidCaption.trim()) {
      ctx.fillStyle = '#2A2622';
      ctx.font = `500 ${Math.round(geom.winW * 0.095)}px "Caveat", cursive`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        polaroidCaption.trim(),
        geom.outW / 2,
        geom.winY + geom.winH + geom.bottomPad * 0.52,
        geom.outW - geom.pad * 2
      );
    }

    const dataUrl = canvas.toDataURL('image/png');
    canvas.width = 0;
    canvas.height = 0;
    return { dataUrl, width: geom.outW, height: geom.outH };
  }

  ctx.save();
  buildShapeMaskPath(ctx, shape, 0, 0, geom.outW, geom.outH);
  ctx.clip();
  ctx.drawImage(img, rect.drawX, rect.drawY, rect.drawW, rect.drawH);
  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  return { dataUrl, width: geom.outW, height: geom.outH };
}

/**
 * 100% On-Device, Zero-Cost Smart Background Removal:
 * Edge-aware multi-seed flood fill from image borders (or user-clicked seed points)
 * using perceptual color distance + smooth alpha feathering so subjects pop cleanly.
 */
export function applySmartBackgroundRemoval(
  img: HTMLImageElement,
  options: {
    tolerance?: number; // 12..85
    feather?: number; // 0..24
    extraSeeds?: Point2D[]; // normalized 0..1 user clicks to clear interior islands
    autoBorders?: boolean;
    protectCenter?: boolean;
    crop?: boolean;
  } = {}
): { dataUrl: string; width: number; height: number } {
  const maxWork = 960;
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  const scale = Math.min(1, maxWork / Math.max(origW, origH));
  const w = Math.max(16, Math.round(origW * scale));
  const h = Math.max(16, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const tolerance = options.tolerance ?? 36;
  const feather = options.feather ?? 10;
  const autoBorders = options.autoBorders ?? true;
  const protectCenter = options.protectCenter ?? true;

  const visited = new Uint8Array(w * h);
  const alphaMask = new Uint8Array(w * h).fill(255);
  // Single reusable BFS queue shared across all border & interior seeds (~3.6 MB max vs 360 MB churn!)
  const queue = new Int32Array(w * h);

  const colorDist = (r1: number, g1: number, b1: number, r2: number, g2: number, b2: number) => {
    const rm = (r1 + r2) * 0.5;
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    return Math.sqrt((((512 + rm) * dr * dr) >> 8) + 4 * dg * dg + (((767 - rm) * db * db) >> 8)) / 3;
  };

  const floodFromSeed = (sx: number, sy: number, localTol: number, respectCenter: boolean) => {
    const startIdx = sy * w + sx;
    if (visited[startIdx]) return;

    const baseOffset = startIdx * 4;
    if (data[baseOffset + 3] < 20) return;

    const br = data[baseOffset];
    const bg = data[baseOffset + 1];
    const bb = data[baseOffset + 2];

    let head = 0;
    let tail = 0;
    queue[tail++] = startIdx;
    visited[startIdx] = 1;

    while (head < tail) {
      const idx = queue[head++];
      const off = idx * 4;
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];

      const x = idx % w;
      const y = (idx - x) / w;

      // Center-weighted subject protection: tighten tolerance inside the central torso/head oval
      let effTol = localTol;
      if (respectCenter) {
        const nx = (x / w - 0.5) / 0.28;
        const ny = (y / h - 0.54) / 0.38;
        const ellDist = nx * nx + ny * ny;
        if (ellDist < 1) {
          effTol = localTol * (0.42 + 0.58 * ellDist);
        }
      }
      const softOuter = effTol + feather;

      const dBase = colorDist(r, g, b, br, bg, bb);

      if (dBase <= effTol) {
        alphaMask[idx] = 0;
      } else if (dBase < softOuter) {
        const ratio = (dBase - effTol) / Math.max(1, feather);
        alphaMask[idx] = Math.min(alphaMask[idx], Math.round(ratio * 255));
        continue;
      } else {
        continue;
      }

      const n0 = x > 0 ? idx - 1 : -1;
      const n1 = x < w - 1 ? idx + 1 : -1;
      const n2 = y > 0 ? idx - w : -1;
      const n3 = y < h - 1 ? idx + w : -1;

      if (n0 >= 0 && !visited[n0]) {
        const nOff = n0 * 4;
        if (
          colorDist(data[nOff], data[nOff + 1], data[nOff + 2], br, bg, bb) <= softOuter &&
          colorDist(r, g, b, data[nOff], data[nOff + 1], data[nOff + 2]) <= effTol * 0.42 + 5
        ) {
          visited[n0] = 1;
          queue[tail++] = n0;
        }
      }
      if (n1 >= 0 && !visited[n1]) {
        const nOff = n1 * 4;
        if (
          colorDist(data[nOff], data[nOff + 1], data[nOff + 2], br, bg, bb) <= softOuter &&
          colorDist(r, g, b, data[nOff], data[nOff + 1], data[nOff + 2]) <= effTol * 0.42 + 5
        ) {
          visited[n1] = 1;
          queue[tail++] = n1;
        }
      }
      if (n2 >= 0 && !visited[n2]) {
        const nOff = n2 * 4;
        if (
          colorDist(data[nOff], data[nOff + 1], data[nOff + 2], br, bg, bb) <= softOuter &&
          colorDist(r, g, b, data[nOff], data[nOff + 1], data[nOff + 2]) <= effTol * 0.42 + 5
        ) {
          visited[n2] = 1;
          queue[tail++] = n2;
        }
      }
      if (n3 >= 0 && !visited[n3]) {
        const nOff = n3 * 4;
        if (
          colorDist(data[nOff], data[nOff + 1], data[nOff + 2], br, bg, bb) <= softOuter &&
          colorDist(r, g, b, data[nOff], data[nOff + 1], data[nOff + 2]) <= effTol * 0.42 + 5
        ) {
          visited[n3] = 1;
          queue[tail++] = n3;
        }
      }
    }
  };

  if (autoBorders) {
    const stepX = Math.max(4, Math.floor(w / 28));
    const stepY = Math.max(4, Math.floor(h / 28));
    for (let x = 0; x < w; x += stepX) {
      floodFromSeed(x, 0, tolerance, protectCenter);
      floodFromSeed(x, h - 1, tolerance, protectCenter);
    }
    for (let y = 0; y < h; y += stepY) {
      floodFromSeed(0, y, tolerance, protectCenter);
      floodFromSeed(w - 1, y, tolerance, protectCenter);
    }
  }

  if (options.extraSeeds) {
    for (const pt of options.extraSeeds) {
      const sx = Math.max(0, Math.min(w - 1, Math.round(pt.x * w)));
      const sy = Math.max(0, Math.min(h - 1, Math.round(pt.y * h)));
      visited[sy * w + sx] = 0;
      floodFromSeed(sx, sy, tolerance, false);
    }
  }

  // Soft 1-pass 3x3 alpha smoothing along cutout edge for natural hair/clothing rim
  const smoothed = new Uint8Array(alphaMask);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const c = alphaMask[idx];
      if (c > 0 && c < 255) {
        const avg =
          (alphaMask[idx - w - 1] +
            alphaMask[idx - w] +
            alphaMask[idx - w + 1] +
            alphaMask[idx - 1] +
            c * 2 +
            alphaMask[idx + 1] +
            alphaMask[idx + w - 1] +
            alphaMask[idx + w] +
            alphaMask[idx + w + 1]) /
          10;
        smoothed[idx] = Math.round(avg);
      }
    }
  }

  for (let i = 0; i < w * h; i++) {
    data[i * 4 + 3] = Math.min(data[i * 4 + 3], smoothed[i]);
  }

  ctx.putImageData(imgData, 0, 0);
  if (options.crop === false) {
    const dataUrl = canvas.toDataURL('image/png');
    canvas.width = 0;
    canvas.height = 0;
    return { dataUrl, width: w, height: h };
  }
  const cropped = cropToOpaqueBounds(canvas, 6);
  canvas.width = 0;
  canvas.height = 0;
  return cropped;
}
