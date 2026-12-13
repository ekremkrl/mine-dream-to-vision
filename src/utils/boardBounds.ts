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
export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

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
  pad = BOARD_EDGE_PADDING,
  corner: ResizeCorner = 'se'
): { width: number; height: number; x: number; y: number } {
  const polaroidExtra = item.type === 'image' && item.borderStyle === 'polaroid' ? 40 : 0;
  const rad = (item.rotation * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));

  const allowBleed = isEditorialBleedPhoto(item);
  const maxAvailW = allowBleed ? Math.round(boardW * 1.35) : Math.max(80, boardW - pad * 2);
  const maxAvailH = allowBleed ? Math.round(boardH * 1.35) : Math.max(80, boardH - pad * 2);
  const aspect = Math.max(0.2, item.width / Math.max(1, item.height));
  const anchorLeft = corner === 'ne' || corner === 'se';
  const anchorTop = corner === 'sw' || corner === 'se';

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
    const availFromAnchorW = anchorLeft
      ? Math.max(68, boardW - pad - item.x)
      : Math.max(68, item.x + item.width - pad);
    const availFromAnchorH = anchorTop
      ? Math.max(48, boardH - pad - item.y - polaroidExtra)
      : Math.max(48, item.y + item.height - pad);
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

  // Pin opposite corner in exact world coordinates so both straight and tilted photos stay rock-solid
  const origVH = item.height + polaroidExtra;
  const newVH = h + polaroidExtra;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const signX = anchorLeft ? -1 : 1;
  const signY = anchorTop ? -1 : 1;
  const origCx = item.x + item.width / 2;
  const origCy = item.y + origVH / 2;
  const oldPinLx = signX * (item.width / 2);
  const oldPinLy = signY * (origVH / 2);
  const pinWorldX = origCx + oldPinLx * cos - oldPinLy * sin;
  const pinWorldY = origCy + oldPinLx * sin + oldPinLy * cos;
  const newPinLx = signX * (w / 2);
  const newPinLy = signY * (newVH / 2);
  const anchoredX = Math.round(pinWorldX - (newPinLx * cos - newPinLy * sin) - w / 2);
  const anchoredY = Math.round(pinWorldY - (newPinLx * sin + newPinLy * cos) - newVH / 2);

  const clampedPos = clampItemToBoardBounds(
    { ...item, x: anchoredX, y: anchoredY, width: w, height: h },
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

export interface VisibleResizeHandle {
  corner: ResizeCorner;
  lx: number;
  ly: number;
  worldX: number;
  worldY: number;
  clampedToEdge: boolean;
}

export interface VisibleRotateHandle {
  placement: 'top' | 'bottom' | 'floating';
  lx: number;
  ly: number;
  worldX: number;
  worldY: number;
}

/**
 * Computes Canva-grade visible transform handles inside the board frame so editorial-bleed
 * photos extending past any board edge NEVER lose their resize or rotate handles to overflow:hidden.
 */
export function computeVisibleTransformHandles(
  item: Pick<BoardItem, 'x' | 'y' | 'width' | 'height' | 'rotation' | 'type' | 'borderStyle'>,
  boardW: number,
  boardH: number,
  scale = 1
): {
  resizeHandles: VisibleResizeHandle[];
  rotateHandle: VisibleRotateHandle;
} {
  const visualH = getItemVisualHeight(item);
  const cx = item.x + item.width / 2;
  const cy = item.y + visualH / 2;
  const rad = (item.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const localToWorld = (lx: number, ly: number) => {
    const dx = lx - item.width / 2;
    const dy = ly - visualH / 2;
    return {
      wx: cx + dx * cos - dy * sin,
      wy: cy + dx * sin + dy * cos,
    };
  };

  const worldToLocal = (wx: number, wy: number) => {
    const dx = wx - cx;
    const dy = wy - cy;
    return {
      lx: dx * cos + dy * sin + item.width / 2,
      ly: -dx * sin + dy * cos + visualH / 2,
    };
  };

  const invScale = Math.max(1, Math.min(5, 1 / Math.max(0.15, scale)));
  const edgeSafe = Math.min(Math.round(12 * invScale), Math.floor(Math.min(boardW, boardH) * 0.12));
  const rotSafe = Math.min(Math.round(16 * invScale), Math.floor(Math.min(boardW, boardH) * 0.14));
  const rotOffset = Math.round(30 * invScale);

  const cornerDefs: Array<{ corner: ResizeCorner; lx: number; ly: number }> = [
    { corner: 'nw', lx: 0, ly: 0 },
    { corner: 'ne', lx: item.width, ly: 0 },
    { corner: 'sw', lx: 0, ly: visualH },
    { corner: 'se', lx: item.width, ly: visualH },
  ];

  const resizeHandles: VisibleResizeHandle[] = [];
  for (const def of cornerDefs) {
    const { wx, wy } = localToWorld(def.lx, def.ly);
    // Keep any corner whose world anchor sits on or within 6px of the visible board
    if (wx >= -6 && wx <= boardW + 6 && wy >= -6 && wy <= boardH + 6) {
      const safeWx = Math.max(edgeSafe, Math.min(boardW - edgeSafe, wx));
      const safeWy = Math.max(edgeSafe, Math.min(boardH - edgeSafe, wy));
      const clampedToEdge = Math.abs(safeWx - wx) > 0.5 || Math.abs(safeWy - wy) > 0.5;
      const local = clampedToEdge ? worldToLocal(safeWx, safeWy) : { lx: def.lx, ly: def.ly };
      resizeHandles.push({
        corner: def.corner,
        lx: local.lx,
        ly: local.ly,
        worldX: safeWx,
        worldY: safeWy,
        clampedToEdge,
      });
    }
  }

  // Fallback for full-bleed photos larger than the entire board where all 4 corners lie off-canvas
  if (resizeHandles.length === 0) {
    const fallbackWx = Math.max(edgeSafe, Math.min(boardW - edgeSafe, item.x + item.width - edgeSafe));
    const fallbackWy = Math.max(edgeSafe, Math.min(boardH - edgeSafe, item.y + visualH - edgeSafe));
    const local = worldToLocal(fallbackWx, fallbackWy);
    resizeHandles.push({
      corner: 'se',
      lx: local.lx,
      ly: local.ly,
      worldX: fallbackWx,
      worldY: fallbackWy,
      clampedToEdge: true,
    });
  }

  const isRotInside = (wx: number, wy: number) =>
    wx >= rotSafe && wx <= boardW - rotSafe && wy >= rotSafe && wy <= boardH - rotSafe;

  // 1) Preferred: above top-center
  const topLocal = { lx: item.width / 2, ly: -rotOffset };
  const topWorld = localToWorld(topLocal.lx, topLocal.ly);
  let rotateHandle: VisibleRotateHandle;

  if (isRotInside(topWorld.wx, topWorld.wy)) {
    rotateHandle = {
      placement: 'top',
      lx: topLocal.lx,
      ly: topLocal.ly,
      worldX: topWorld.wx,
      worldY: topWorld.wy,
    };
  } else {
    // 2) Flip cleanly below bottom-center when photo bleeds off the top edge
    const bottomLocal = { lx: item.width / 2, ly: visualH + rotOffset };
    const bottomWorld = localToWorld(bottomLocal.lx, bottomLocal.ly);
    if (isRotInside(bottomWorld.wx, bottomWorld.wy)) {
      rotateHandle = {
        placement: 'bottom',
        lx: bottomLocal.lx,
        ly: bottomLocal.ly,
        worldX: bottomWorld.wx,
        worldY: bottomWorld.wy,
      };
    } else {
      // 3) Clamp into the visible slice of the bleeding item so rotate is ALWAYS reachable
      const { minRx, maxRx, minRy, maxRy } = getRotatedCornerExtents(item.width, visualH, item.rotation);
      const visLeft = Math.max(rotSafe, cx + minRx);
      const visRight = Math.min(boardW - rotSafe, cx + maxRx);
      const visTop = Math.max(rotSafe, cy + minRy);
      const visBottom = Math.min(boardH - rotSafe, cy + maxRy);
      const targetWx = visLeft <= visRight ? (visLeft + visRight) / 2 : boardW / 2;
      const aboveVis = cy + minRy - rotOffset;
      const belowVis = cy + maxRy + rotOffset;
      let targetWy: number;
      if (aboveVis >= rotSafe && aboveVis <= boardH - rotSafe) {
        targetWy = aboveVis;
      } else if (belowVis >= rotSafe && belowVis <= boardH - rotSafe) {
        targetWy = belowVis;
      } else {
        targetWy = Math.max(rotSafe, Math.min(boardH - rotSafe, visTop + Math.min(26 * invScale, Math.max(0, (visBottom - visTop) * 0.25))));
      }
      const local = worldToLocal(targetWx, targetWy);
      rotateHandle = {
        placement: 'floating',
        lx: local.lx,
        ly: local.ly,
        worldX: targetWx,
        worldY: targetWy,
      };
    }
  }

  return { resizeHandles, rotateHandle };
}

/**
 * Clamps a 4-corner warp handle knob visually inside the board frame when a warped corner
 * extends past the board border, so users can always grab and pull it back onto the canvas.
 */
export function computeVisibleWarpHandlePos(
  item: Pick<BoardItem, 'x' | 'y' | 'width' | 'height' | 'rotation' | 'type' | 'borderStyle'>,
  nx: number,
  ny: number,
  boardW: number,
  boardH: number,
  scale = 1
): { lx: number; ly: number; clampedToEdge: boolean } {
  const visualH = getItemVisualHeight(item);
  const cx = item.x + item.width / 2;
  const cy = item.y + visualH / 2;
  const rad = (item.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rawLx = nx * item.width;
  const rawLy = ny * visualH;
  const dx = rawLx - item.width / 2;
  const dy = rawLy - visualH / 2;
  const wx = cx + dx * cos - dy * sin;
  const wy = cy + dx * sin + dy * cos;

  const invScale = Math.max(1, Math.min(5, 1 / Math.max(0.15, scale)));
  const edgeSafe = Math.min(Math.round(14 * invScale), Math.floor(Math.min(boardW, boardH) * 0.12));
  const safeWx = Math.max(edgeSafe, Math.min(boardW - edgeSafe, wx));
  const safeWy = Math.max(edgeSafe, Math.min(boardH - edgeSafe, wy));
  const clampedToEdge = Math.abs(safeWx - wx) > 0.5 || Math.abs(safeWy - wy) > 0.5;

  if (!clampedToEdge) {
    return { lx: rawLx, ly: rawLy, clampedToEdge: false };
  }

  const sdx = safeWx - cx;
  const sdy = safeWy - cy;
  return {
    lx: sdx * cos + sdy * sin + item.width / 2,
    ly: -sdx * sin + sdy * cos + visualH / 2,
    clampedToEdge: true,
  };
}
