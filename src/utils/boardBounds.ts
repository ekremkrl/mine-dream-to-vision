import type { BoardItem, QuadCorners } from '../types/board';

const UNIT_CORNERS: QuadCorners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export const BOARD_EDGE_PADDING = 8;

export function isWarped(corners: QuadCorners): boolean {
  const eps = 0.004;
  return corners.some(
    (pt, idx) =>
      Math.abs(pt.x - UNIT_CORNERS[idx].x) > eps ||
      Math.abs(pt.y - UNIT_CORNERS[idx].y) > eps
  );
}

export function getItemVisualHeight(item: Pick<BoardItem, 'type' | 'borderStyle' | 'height'>): number {
  return item.type === 'image' && item.borderStyle === 'polaroid' ? item.height + 40 : item.height;
}

export function getRotatedCornerExtents(
  width: number,
  visualH: number,
  rotationDeg: number,
  corners?: QuadCorners
): { minRx: number; maxRx: number; minRy: number; maxRy: number } {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const pts = corners && corners.length === 4 ? corners : UNIT_CORNERS;

  let minRx = Infinity;
  let maxRx = -Infinity;
  let minRy = Infinity;
  let maxRy = -Infinity;

  for (const pt of pts) {
    const lx = pt.x * width - width / 2;
    const ly = pt.y * visualH - visualH / 2;
    const rx = lx * cos - ly * sin;
    const ry = lx * sin + ly * cos;
    if (rx < minRx) minRx = rx;
    if (rx > maxRx) maxRx = rx;
    if (ry < minRy) minRy = ry;
    if (ry > maxRy) maxRy = ry;
  }

  return { minRx, maxRx, minRy, maxRy };
}

/**
 * Editorial collage rule:
 * - Photos (`type === 'image' && !isSticker`) may bleed up to ~58% past any board edge
 *   (cleanly cropped by the frame) while keeping at least 42% (min 56px) visible & grabbable.
 * - Text notes & stickers stay strictly inside the board with `pad` margin so copy never clips.
 */
export function isEditorialBleedPhoto(item: Pick<BoardItem, 'type' | 'isSticker'>): boolean {
  return item.type === 'image' && !item.isSticker;
}

export function clampItemToBoardBounds(
  item: Pick<
    BoardItem,
    'x' | 'y' | 'width' | 'height' | 'rotation' | 'type' | 'borderStyle' | 'corners' | 'isSticker'
  >,
  boardW: number,
  boardH: number,
  pad = BOARD_EDGE_PADDING
): { x: number; y: number; hitEdge: boolean } {
  const visualH = getItemVisualHeight(item);
  const { minRx, maxRx, minRy, maxRy } = getRotatedCornerExtents(
    item.width,
    visualH,
    item.rotation,
    item.corners
  );

  let minX: number;
  let maxX: number;
  let minY: number;
  let maxY: number;

  if (isEditorialBleedPhoto(item)) {
    const bboxW = Math.max(1, maxRx - minRx);
    const bboxH = Math.max(1, maxRy - minRy);
    // Keep at least 42% (and at least 56px) of the photo inside the board so it can never be lost off-canvas
    const minVisibleX = Math.min(bboxW, Math.max(56, Math.round(bboxW * 0.42)));
    const minVisibleY = Math.min(bboxH, Math.max(56, Math.round(bboxH * 0.42)));
    minX = minVisibleX - (item.width / 2 + maxRx);
    maxX = boardW - minVisibleX - (item.width / 2 + minRx);
    minY = minVisibleY - (visualH / 2 + maxRy);
    maxY = boardH - minVisibleY - (visualH / 2 + minRy);
  } else {
    minX = pad - (item.width / 2 + minRx);
    maxX = boardW - pad - (item.width / 2 + maxRx);
    minY = pad - (visualH / 2 + minRy);
    maxY = boardH - pad - (visualH / 2 + maxRy);
  }

  const clampedX =
    minX <= maxX ? Math.max(minX, Math.min(maxX, item.x)) : (minX + maxX) / 2;
  const clampedY =
    minY <= maxY ? Math.max(minY, Math.min(maxY, item.y)) : (minY + maxY) / 2;

  const finalX = Math.round(clampedX);
  const finalY = Math.round(clampedY);
  const hitEdge =
    Math.abs(finalX - Math.round(item.x)) >= 1 || Math.abs(finalY - Math.round(item.y)) >= 1;

  return { x: finalX, y: finalY, hitEdge };
}

/**
 * Clamps interactive resize dimensions:
 * - Photos may grow freely past board edges (up to 1.35× board size) for editorial bleed collages.
 * - Text notes & stickers stop strictly against the physical board wall.
 */
export function clampItemResizeToBoard(
  item: Pick<
    BoardItem,
    'x' | 'y' | 'width' | 'height' | 'rotation' | 'type' | 'borderStyle' | 'corners' | 'isSticker'
  >,
  rawW: number,
  rawH: number,
  boardW: number,
  boardH: number,
  preserveAspect: boolean,
  pad = BOARD_EDGE_PADDING
): { width: number; height: number; x: number; y: number } {
  const polaroidExtra = item.type === 'image' && item.borderStyle === 'polaroid' ? 40 : 0;
  const rad = (item.rotation * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));

  const allowBleed = isEditorialBleedPhoto(item);
  const maxAvailW = allowBleed ? Math.round(boardW * 1.35) : Math.max(80, boardW - pad * 2);
  const maxAvailH = allowBleed ? Math.round(boardH * 1.35) : Math.max(80, boardH - pad * 2);
  const aspect = Math.max(0.2, item.width / Math.max(1, item.height));

  let w = Math.max(68, rawW);
  let h = preserveAspect ? Math.max(48, Math.round(w / aspect)) : Math.max(48, rawH);

  const fitCheck = (tw: number, th: number) => {
    const vh = th + polaroidExtra;
    const bboxW = tw * absCos + vh * absSin;
    const bboxH = tw * absSin + vh * absCos;
    return { bboxW, bboxH };
  };

  const initialFit = fitCheck(w, h);
  if (initialFit.bboxW > maxAvailW || initialFit.bboxH > maxAvailH) {
    const shrink = Math.min(maxAvailW / initialFit.bboxW, maxAvailH / initialFit.bboxH);
    w = Math.max(68, Math.floor(w * shrink));
    h = preserveAspect ? Math.max(48, Math.round(w / aspect)) : Math.max(48, Math.floor(h * shrink));
  }

  // Strictly bound anchored growth for text notes & stickers; photos may grow off-edge cleanly
  if (!allowBleed) {
    const availFromAnchorW = Math.max(68, boardW - pad - item.x);
    const availFromAnchorH = Math.max(48, boardH - pad - item.y - polaroidExtra);
    if (Math.abs(item.rotation) < 0.5 && !isWarped(item.corners)) {
      if (preserveAspect) {
        const cappedW = Math.min(w, availFromAnchorW, Math.floor(availFromAnchorH * aspect));
        w = Math.max(68, Math.round(cappedW));
        h = Math.max(48, Math.round(w / aspect));
      } else {
        w = Math.max(68, Math.min(w, Math.round(availFromAnchorW)));
        h = Math.max(48, Math.min(h, Math.round(availFromAnchorH)));
      }
    }
  }

  const clampedPos = clampItemToBoardBounds(
    { ...item, width: w, height: h },
    boardW,
    boardH,
    pad
  );

  return { width: w, height: h, x: clampedPos.x, y: clampedPos.y };
}

/**
 * Clamps a 4-corner warp handle point:
 * - Photos allow bleeding past board edges (up to 35% of board size) within [-0.45, 1.45] quad limits.
 * - Stickers keep warped corners strictly inside the board frame.
 */
export function clampWarpCornerToBoard(
  item: Pick<
    BoardItem,
    'x' | 'y' | 'width' | 'height' | 'rotation' | 'type' | 'borderStyle' | 'isSticker'
  >,
  nx: number,
  ny: number,
  boardW: number,
  boardH: number,
  pad = BOARD_EDGE_PADDING
): { x: number; y: number } {
  const visualH = getItemVisualHeight(item);
  const cx = item.x + item.width / 2;
  const cy = item.y + visualH / 2;
  const rad = (item.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const clampedNx = Math.max(-0.45, Math.min(1.45, nx));
  const clampedNy = Math.max(-0.45, Math.min(1.45, ny));

  const lx = clampedNx * item.width - item.width / 2;
  const ly = clampedNy * visualH - visualH / 2;
  const worldX = cx + lx * cos - ly * sin;
  const worldY = cy + lx * sin + ly * cos;

  const bleedX = isEditorialBleedPhoto(item) ? Math.round(boardW * 0.35) : -pad;
  const bleedY = isEditorialBleedPhoto(item) ? Math.round(boardH * 0.35) : -pad;
  const safeWX = Math.max(-bleedX, Math.min(boardW + bleedX, worldX));
  const safeWY = Math.max(-bleedY, Math.min(boardH + bleedY, worldY));

  const dx = safeWX - cx;
  const dy = safeWY - cy;
  const safeLx = dx * cos + dy * sin;
  const safeLy = -dx * sin + dy * cos;

  const finalNx = Math.max(-0.45, Math.min(1.45, (safeLx + item.width / 2) / Math.max(1, item.width)));
  const finalNy = Math.max(-0.45, Math.min(1.45, (safeLy + visualH / 2) / Math.max(1, visualH)));

  return { x: +finalNx.toFixed(3), y: +finalNy.toFixed(3) };
}

/**
 * Dynamic offscreen padding around warped items so corners pulled out to [-0.45, 1.45]
 * never clip on large photos in either live WarpedImageCanvas or 2x PNG export.
 */
export function getWarpPad(width: number, height: number): number {
  return Math.ceil(Math.max(120, Math.max(width, height) * 0.52));
}
