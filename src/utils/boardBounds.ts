import {
  BOARD_RATIOS,
  type BoardItem,
  type BoardRatioId,
  type BoardState,
  type QuadCorners,
  type RatioItemLayout,
  type RatioLayoutsMap,
} from '../types/board.ts';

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
 * - Photos and notes may bleed up to ~58% past any board edge
 *   (cleanly cropped by the frame) while keeping at least 42% (min 56px) visible & grabbable.
 * - Stickers retain the inset margin. Only photos support warp.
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

  if (isEditorialBleedPhoto(item) || item.type === "text") {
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

  let clampedX =
    minX <= maxX ? Math.max(minX, Math.min(maxX, item.x)) : (minX + maxX) / 2;
  let clampedY =
    minY <= maxY ? Math.max(minY, Math.min(maxY, item.y)) : (minY + maxY) / 2;

  // A long, tilted note can miss a board corner even when its bounding box overlaps.
  // Project onto the two note axes as well, reserving a draggable inner patch.
  if (item.type === 'text' && item.rotation % 90 !== 0) {
    const angle = item.rotation * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const dx = clampedX + (item.width - boardW) / 2;
    const dy = clampedY + (visualH - boardH) / 2;
    const limit = (a:number, b:number, size:number) =>
      (Math.abs(a)*(boardW-32) + Math.abs(b)*(boardH-32) + Math.max(0,size-32))/2 /
      Math.max(1, Math.abs(dx*a + dy*b));
    const k = Math.min(1,limit(c,s,item.width),limit(-s,c,visualH));
    clampedX -= dx*(1-k);
    clampedY -= dy*(1-k);
  }

  const finalX = Math.round(clampedX);
  const finalY = Math.round(clampedY);
  const hitEdge =
    Math.abs(finalX - Math.round(item.x)) >= 1 || Math.abs(finalY - Math.round(item.y)) >= 1;

  return { x: finalX, y: finalY, hitEdge };
}

/**
 * Clamps interactive resize dimensions:
 * - Photos and notes may grow freely past board edges (up to 1.35× board size) for editorial bleed collages.
 * - Stickers stop strictly against the physical board wall.
 */
export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

export type NoteEdge = 'n' | 'e' | 's' | 'w';

// Limit the projected dimensions without stretching the perpendicular axis.
// The opposite edge stays fixed even when the note is rotated.
export function resizeNoteEdge(
  item: Pick<BoardItem,'width'|'height'|'rotation'|'x'|'y'>, edge: NoteEdge,
  delta: number, boardW: number, boardH: number, minSize: number, pad = BOARD_EDGE_PADDING
) {
  const horizontal = edge === 'w' || edge === 'e';
  const sign = edge === 'w' || edge === 'n' ? -1 : 1;
  const rad = item.rotation * Math.PI / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  const vx = sign * (horizontal ? c : -s), vy = sign * (horizontal ? s : c);
  const size = horizontal ? item.width : item.height;
  const ext = getRotatedCornerExtents(item.width,item.height,item.rotation);
  const cap = Math.max(0, Math.floor(Math.min(
    (boardW*1.35 - (ext.maxRx-ext.minRx))/Math.max(1e-8,Math.abs(vx)),
    (boardH*1.35 - (ext.maxRy-ext.minRy))/Math.max(1e-8,Math.abs(vy))
  )));
  const d = Math.min(cap, Math.max(Math.min(0, minSize - size), Math.round(delta * sign)));
  const box = {
    width: item.width + (horizontal ? d : 0),
    height: item.height + (horizontal ? 0 : d),
    x: item.x + (vx - (horizontal ? 1 : 0)) * d / 2,
    y: item.y + (vy - (horizontal ? 0 : 1)) * d / 2,
  };
  const pos = clampItemToBoardBounds({...box, rotation:item.rotation, type:'text',
    borderStyle:'none',corners:UNIT_CORNERS}, boardW, boardH, pad);
  return pos.hitEdge ? {...box,x:pos.x,y:pos.y} : box;
}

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

  const allowBleed = isEditorialBleedPhoto(item) || item.type === 'text';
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

  // Strictly bound anchored growth for stickers; photos may grow off-edge cleanly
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
  edgeHandles: { edge:NoteEdge; lx:number; ly:number }[];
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

  const edgeHandles = item.type !== 'text' ? [] : (['w','e','n','s'] as const).map(edge => {
    const vertical = edge === 'w' || edge === 'e';
    const x = edge === 'e' ? item.width : 0, y = edge === 's' ? visualH : 0;
    const a = localToWorld(x,y);
    const b = localToWorld(vertical ? x : item.width,vertical ? visualH : y);
    // Center on the visible part, including a proxy grip for an off-board edge.
    const mid = (lo:number, hi:number, limit:number) => {
      const bound = (n:number) => Math.max(edgeSafe, Math.min(limit-edgeSafe,n));
      return (bound(lo)+bound(hi))/2;
    };
    return {edge,...worldToLocal(mid(a.wx,b.wx,boardW),mid(a.wy,b.wy,boardH))};
  });
  return { resizeHandles, rotateHandle, edgeHandles };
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

export interface ReflowRatioOptions {
  /** Whether Phone 9:16 should reserve top 09:41 lock-screen clock clearance (default true) */
  showClockSafeZone?: boolean;
}

/** Captures lightweight per-item geometry for lossless switching between Desktop / Phone / Poster */
export function snapshotRatioLayout(items: BoardItem[]): Record<string, RatioItemLayout> {
  const map: Record<string, RatioItemLayout> = {};
  for (const item of items) {
    map[item.id] = {
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
      rotation: item.rotation,
      ...(item.type === 'text' && typeof item.fontSize === 'number'
        ? { fontSize: item.fontSize }
        : {}),
    };
  }
  return map;
}

function chooseReflowColumns(photoCount: number, toRatio: BoardRatioId): number {
  if (photoCount <= 1) return 1;
  if (toRatio === 'phone') {
    if (photoCount <= 2) return 1;
    if (photoCount <= 6) return 2;
    if (photoCount <= 12) return 3;
    return 4;
  }
  if (toRatio === 'poster') {
    if (photoCount <= 4) return 2;
    if (photoCount <= 9) return 3;
    return 4;
  }
  // desktop (16:10)
  if (photoCount === 2) return 2;
  if (photoCount <= 6) return 3;
  if (photoCount <= 12) return 4;
  return 5;
}

/**
 * Smartly reflows all items when switching canvas aspect ratio (e.g., 16:10 Desktop <-> 9:16 Phone).
 * - On sharp orientation changes (landscape <-> portrait with 2+ photos), reorganizes photos into the
 *   target canvas's natural column structure (e.g., 3x2 Desktop -> 2x3 Phone) so photos stay large and
 *   vibrant instead of shrinking into a tiny horizontal strip, while 100% preserving each photo's custom
 *   frame, tape, cutout, corner warp, aspect ratio, and tilt angle.
 * - On same-orientation or small-board switches, scales proportionally to fill the target canvas cleanly
 *   without the old destructive 1.15x upscale cap.
 */
export function reflowItemsForRatio(
  items: BoardItem[],
  fromRatio: BoardRatioId,
  toRatio: BoardRatioId,
  options: ReflowRatioOptions = {}
): BoardItem[] {
  if (fromRatio === toRatio || items.length === 0) return items;

  const fromDims = BOARD_RATIOS[fromRatio];
  const toDims = BOARD_RATIOS[toRatio];
  const showClock = options.showClockSafeZone !== false;

  const marginX = toRatio === 'phone' ? 22 : toRatio === 'poster' ? 30 : 38;
  const topSafe = toRatio === 'phone' ? (showClock ? 224 : 44) : toRatio === 'poster' ? 36 : 32;
  const bottomSafe = toRatio === 'phone' ? 54 : 50;

  const fromAspect = fromDims.width / fromDims.height;
  const toAspect = toDims.width / toDims.height;
  const aspectDivergence = Math.max(fromAspect / toAspect, toAspect / fromAspect);

  const primaryPhotos = items.filter((it) => it.type === 'image' && !it.isSticker);
  const estimateWrappedNoteHeight = (txt: BoardItem, width: number, fontSize?: number): number => {
    const size = fontSize ?? txt.fontSize ?? 28;
    const content = (txt.text || '').replace(/\r\n/g, '\n');
    const innerW = Math.max(40, width - 36);
    // Slightly conservative average character width (0.58em) so wrapped lines never clip vertically
    const charsPerLine = Math.max(4, Math.floor(innerW / Math.max(6, size * 0.58)));
    let lines = 0;
    for (const para of content.split('\n')) {
      if (!para.trim()) {
        lines += 1;
        continue;
      }
      let curLen = 0;
      let paraLines = 1;
      for (const word of para.split(/\s+/)) {
        if (word.length > charsPerLine) {
          if (curLen > 0) {
            paraLines += 1;
            curLen = 0;
          }
          paraLines += Math.ceil(word.length / charsPerLine) - 1;
          curLen = word.length % charsPerLine || charsPerLine;
          continue;
        }
        const nextLen = curLen ? curLen + 1 + word.length : word.length;
        if (nextLen > charsPerLine && curLen > 0) {
          paraLines += 1;
          curLen = word.length;
        } else {
          curLen = nextLen;
        }
      }
      lines += paraLines;
    }
    return Math.ceil(28 + Math.max(1, lines) * size * 1.24);
  };

  // Branch A: Sharp orientation shift (Desktop 16:10 <-> Phone 9:16 or Desktop <-> Poster) with 2+ photos
  if (aspectDivergence >= 1.55 && primaryPhotos.length >= 2) {
    const patches = new Map<string, Partial<BoardItem>>();
    const areaScaleSqrt = Math.sqrt(
      (toDims.width * toDims.height) / Math.max(1, fromDims.width * fromDims.height)
    );

    const textItems = items.filter((it) => it.type === 'text');
    const topTexts = textItems
      .filter((it) => it.y + it.height / 2 < fromDims.height * 0.34)
      .sort((a, b) => a.y - b.y || a.x - b.x);
    const bottomTexts = textItems
      .filter((it) => it.y + it.height / 2 >= fromDims.height * 0.34)
      .sort((a, b) => a.y - b.y || a.x - b.x);

    const fontScale = Math.max(
      0.78,
      Math.min(1.24, areaScaleSqrt * (toRatio === 'phone' ? 0.92 : 1.04))
    );

    // 1. Place top header/title notes cleanly starting at topSafe (below 09:41 clock on phone)
    let photoTop = topSafe;

    for (const txt of topTexts) {
      const nextFont = txt.fontSize
        ? Math.max(12, Math.min(72, Math.round(txt.fontSize * fontScale)))
        : undefined;
      const maxTextW = toDims.width - marginX * 2;
      const nextW = Math.round(
        Math.min(maxTextW, Math.max(200, txt.width * Math.min(1.2, toDims.width / fromDims.width + 0.16)))
      );
      const heightRatio = nextFont && txt.fontSize ? nextFont / Math.max(1, txt.fontSize) : 1;
      const wrappedMinH = estimateWrappedNoteHeight(txt, nextW, nextFont);
      const nextH = Math.min(
        Math.round(toDims.height * 0.85),
        Math.max(48, wrappedMinH, Math.round(txt.height * Math.max(0.85, heightRatio)))
      );
      const rawX = Math.round((toDims.width - nextW) / 2);
      const rawY = Math.round(photoTop);
      const clamped = clampItemToBoardBounds(
        { ...txt, x: rawX, y: rawY, width: nextW, height: nextH },
        toDims.width,
        toDims.height,
        BOARD_EDGE_PADDING
      );
      patches.set(txt.id, {
        x: clamped.x,
        y: clamped.y,
        width: nextW,
        height: nextH,
        ...(nextFont ? { fontSize: nextFont } : {}),
      });
      photoTop = clamped.y + nextH + 24;
    }

    // Reserve tidy space for bottom/lower notes if present
    let bottomTextReserve = 0;
    const bottomTextGeoms: { item: BoardItem; width: number; height: number; fontSize?: number }[] = [];
    for (const txt of bottomTexts) {
      const nextFont = txt.fontSize
        ? Math.max(12, Math.min(72, Math.round(txt.fontSize * fontScale)))
        : undefined;
      const maxTextW = toDims.width - marginX * 2;
      const nextW = Math.round(
        Math.min(maxTextW, Math.max(200, txt.width * Math.min(1.2, toDims.width / fromDims.width + 0.16)))
      );
      const heightRatio = nextFont && txt.fontSize ? nextFont / Math.max(1, txt.fontSize) : 1;
      const wrappedMinH = estimateWrappedNoteHeight(txt, nextW, nextFont);
      const nextH = Math.min(
        Math.round(toDims.height * 0.85),
        Math.max(48, wrappedMinH, Math.round(txt.height * Math.max(0.85, heightRatio)))
      );
      bottomTextGeoms.push({ item: txt, width: nextW, height: nextH, fontSize: nextFont });
      bottomTextReserve += nextH + 10;
    }
    if (bottomTextReserve > 0) {
      bottomTextReserve = Math.min(220, bottomTextReserve + 6);
    }

    // 2. Preserve natural visual reading order (top-to-bottom, left-to-right), keeping self-portrait centered
    const rowBand = Math.max(80, fromDims.height / 4);
    const selfPhoto = primaryPhotos.find((p) => p.isSelfPortrait) || null;
    const regularPhotos = primaryPhotos
      .filter((p) => p !== selfPhoto)
      .sort((a, b) => {
        const ra = Math.round((a.y + a.height / 2) / rowBand);
        const rb = Math.round((b.y + b.height / 2) / rowBand);
        if (ra !== rb) return ra - rb;
        return a.x - b.x;
      });
    const orderedPhotos = [...regularPhotos];
    if (selfPhoto) {
      orderedPhotos.splice(Math.floor(orderedPhotos.length / 2), 0, selfPhoto);
    }

    const usableW = Math.max(200, toDims.width - marginX * 2);
    const usableH = Math.max(220, toDims.height - photoTop - bottomSafe - bottomTextReserve);
    const cols = chooseReflowColumns(orderedPhotos.length, toRatio);
    const rows = Math.ceil(orderedPhotos.length / cols);
    const gapX = toRatio === 'phone' ? 14 : 18;
    const gapY = toRatio === 'phone' ? 14 : 18;

    const rawCellH = (usableH - gapY * Math.max(0, rows - 1)) / Math.max(1, rows);
    const cellH = Math.max(96, rawCellH);
    const rowStep =
      rows > 1 ? Math.min(cellH + gapY, Math.max(64, (usableH - cellH) / (rows - 1))) : cellH;
    const totalGridH = rows > 1 ? (rows - 1) * rowStep + cellH : cellH;
    const gridStartY = photoTop + Math.max(0, (usableH - totalGridH) / 2);

    const normalCellW = (usableW - gapX * Math.max(0, cols - 1)) / cols;

    for (let row = 0; row < rows; row++) {
      const slice = orderedPhotos.slice(row * cols, row * cols + cols);
      const rowCols = slice.length;
      const effectiveCols = rowCols < cols && orderedPhotos.length > 2 ? rowCols : cols;
      const maxCellW = Math.max(
        84,
        (usableW - gapX * Math.max(0, effectiveCols - 1)) / effectiveCols
      );
      const cellW = Math.min(maxCellW, normalCellW * 1.26);
      const totalRowW = rowCols * cellW + Math.max(0, rowCols - 1) * gapX;
      const rowStartX = marginX + (usableW - totalRowW) / 2;
      const rowTopY = gridStartY + row * rowStep;

      slice.forEach((photo, colIdx) => {
        const aspect = Math.max(0.42, Math.min(2.35, photo.width / Math.max(1, photo.height)));
        const polaroidExtra = photo.borderStyle === 'polaroid' ? 40 : 0;
        const availW = cellW * 0.96;
        const availH = Math.max(64, cellH * 0.96 - polaroidExtra);

        let nextW = availW;
        let nextH = nextW / aspect;
        if (nextH > availH) {
          nextH = availH;
          nextW = nextH * aspect;
        }
        nextW = Math.max(76, Math.round(nextW));
        nextH = Math.max(60, Math.round(nextH));

        const cellLeft = rowStartX + colIdx * (cellW + gapX);
        const rawX = Math.round(cellLeft + (cellW - nextW) / 2);
        const rawY = Math.max(
          photoTop,
          Math.round(rowTopY + (cellH - (nextH + polaroidExtra)) / 2)
        );
        const clamped = clampItemToBoardBounds(
          { ...photo, x: rawX, y: rawY, width: nextW, height: nextH },
          toDims.width,
          toDims.height,
          BOARD_EDGE_PADDING
        );
        patches.set(photo.id, {
          x: clamped.x,
          y: Math.max(photoTop, clamped.y),
          width: nextW,
          height: nextH,
        });
      });
    }

    // 3. Place lower/bottom text notes cleanly under the photo grid
    if (bottomTextGeoms.length > 0) {
      let cursorY = Math.min(
        toDims.height - bottomSafe - bottomTextGeoms[0].height,
        gridStartY + totalGridH + 14
      );
      for (const entry of bottomTextGeoms) {
        const rawX = Math.round((toDims.width - entry.width) / 2);
        const clamped = clampItemToBoardBounds(
          { ...entry.item, x: rawX, y: Math.round(cursorY), width: entry.width, height: entry.height },
          toDims.width,
          toDims.height,
          BOARD_EDGE_PADDING
        );
        patches.set(entry.item.id, {
          x: clamped.x,
          y: clamped.y,
          width: entry.width,
          height: entry.height,
          ...(entry.fontSize ? { fontSize: entry.fontSize } : {}),
        });
        cursorY = clamped.y + entry.height + 10;
      }
    }

    // 4. Proportionally re-anchor decorative stickers inside the new photo area
    const stickerScale = Math.max(0.76, Math.min(1.28, areaScaleSqrt));
    for (const stk of items) {
      if (!(stk.type === 'image' && stk.isSticker)) continue;
      const nextW = Math.max(68, Math.round(stk.width * stickerScale));
      const nextH = Math.max(52, Math.round(stk.height * stickerScale));
      const relX = (stk.x + stk.width / 2) / Math.max(1, fromDims.width);
      const relY = (stk.y + stk.height / 2) / Math.max(1, fromDims.height);
      const rawX = Math.round(marginX + relX * usableW - nextW / 2);
      const rawY = Math.round(photoTop + relY * usableH - nextH / 2);
      const clamped = clampItemToBoardBounds(
        { ...stk, x: rawX, y: rawY, width: nextW, height: nextH },
        toDims.width,
        toDims.height,
        BOARD_EDGE_PADDING
      );
      patches.set(stk.id, {
        x: clamped.x,
        y: Math.max(topSafe, clamped.y),
        width: nextW,
        height: nextH,
      });
    }

    return items.map((it) => {
      const patch = patches.get(it.id);
      return patch ? { ...it, ...patch } : it;
    });
  }

  // Branch B: Same-orientation switch (e.g. Poster <-> Phone) or single-item board — scale freely without the old 1.15x cap
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const item of items) {
    const visualH = getItemVisualHeight(item);
    const cx = item.x + item.width / 2;
    const cy = item.y + visualH / 2;
    const ext = getRotatedCornerExtents(item.width, visualH, item.rotation, item.corners);
    minX = Math.min(minX, cx + ext.minRx);
    maxX = Math.max(maxX, cx + ext.maxRx);
    minY = Math.min(minY, cy + ext.minRy);
    maxY = Math.max(maxY, cy + ext.maxRy);
  }

  const bboxW = Math.max(120, maxX - minX);
  const bboxH = Math.max(120, maxY - minY);

  const availW = Math.max(180, toDims.width - marginX * 2);
  const availH = Math.max(220, toDims.height - topSafe - bottomSafe);

  const scale = Math.max(0.45, Math.min(availW / bboxW, availH / bboxH, 2.4));

  const scaledW = bboxW * scale;
  const scaledH = bboxH * scale;
  const offsetX = marginX + (availW - scaledW) / 2;
  const offsetY = topSafe + (availH - scaledH) / 2;

  return items.map((item) => {
    const nextW = Math.max(76, Math.round(item.width * scale));
    const nextFont =
      item.type === 'text' && item.fontSize
        ? Math.max(12, Math.min(72, Math.round(item.fontSize * scale)))
        : item.fontSize;
    const baseH = Math.max(52, Math.round(item.height * scale));
    const nextH =
      item.type === 'text'
        ? Math.min(
            Math.round(toDims.height * 0.85),
            Math.max(baseH, estimateWrappedNoteHeight(item, nextW, nextFont))
          )
        : baseH;
    const rawX = Math.round(offsetX + (item.x - minX) * scale);
    const rawY = Math.max(topSafe, Math.round(offsetY + (item.y - minY) * scale));

    const clamped = clampItemToBoardBounds(
      { ...item, x: rawX, y: rawY, width: nextW, height: nextH },
      toDims.width,
      toDims.height,
      BOARD_EDGE_PADDING
    );

    return {
      ...item,
      x: clamped.x,
      y: clamped.y,
      width: nextW,
      height: nextH,
      fontSize: nextFont,
    };
  });
}

/**
 * Losslessly switches a board's aspect ratio:
 * 1. Snapshots the current ratio's exact item geometry into `board.ratioLayouts[fromRatio]`.
 * 2. If `board.ratioLayouts[toRatio]` has saved geometry for existing items, restores them pixel-for-pixel
 *    (and places any newly added items cleanly via smart reflow so nothing overlaps or disappears).
 * 3. Otherwise runs orientation-aware `reflowItemsForRatio` so Desktop <-> Phone always fills the canvas nicely.
 */
export function switchBoardRatio(
  board: BoardState,
  nextRatioId: BoardRatioId
): { board: BoardState; restoredFromMemory: boolean } {
  if (board.ratioId === nextRatioId) {
    return { board, restoredFromMemory: false };
  }

  const fromRatio = board.ratioId;
  const nextLayouts: RatioLayoutsMap = {
    ...(board.ratioLayouts || {}),
    [fromRatio]: snapshotRatioLayout(board.items),
  };

  if (board.items.length === 0) {
    return {
      board: {
        ...board,
        ratioId: nextRatioId,
        ratioLayouts: nextLayouts,
      },
      restoredFromMemory: false,
    };
  }

  const savedTarget = nextLayouts[nextRatioId];
  const hasAnySavedMatch =
    Boolean(savedTarget) && board.items.some((it) => Boolean(savedTarget?.[it.id]));

  let nextItems: BoardItem[];
  let restoredFromMemory = false;

  if (hasAnySavedMatch && savedTarget) {
    restoredFromMemory = true;
    const toDims = BOARD_RATIOS[nextRatioId];
    const missingItems = board.items.filter((it) => !savedTarget[it.id]);
    const reflowedFallbackMap = new Map<string, BoardItem>();
    if (missingItems.length > 0) {
      const reflowedAll = reflowItemsForRatio(board.items, fromRatio, nextRatioId, {
        showClockSafeZone: board.showClockSafeZone,
      });
      for (const r of reflowedAll) {
        reflowedFallbackMap.set(r.id, r);
      }
    }

    nextItems = board.items.map((item) => {
      const saved = savedTarget[item.id];
      if (saved) {
        let restoredW = saved.width;
        let restoredH = saved.height;
        let restoredX = saved.x;
        let restoredY = saved.y;

        if (item.type === 'image') {
          const curAspect = item.width / Math.max(1, item.height);
          const savedAspect = saved.width / Math.max(1, saved.height);
          if (Math.abs(curAspect / Math.max(0.01, savedAspect) - 1) > 0.08) {
            const savedArea = Math.max(1, saved.width * saved.height);
            restoredW = Math.max(76, Math.round(Math.sqrt(savedArea * curAspect)));
            restoredH = Math.max(60, Math.round(restoredW / curAspect));
            restoredX = Math.round(saved.x + (saved.width - restoredW) / 2);
            restoredY = Math.round(saved.y + (saved.height - restoredH) / 2);
          }
        }

        const clamped = clampItemToBoardBounds(
          {
            ...item,
            x: restoredX,
            y: restoredY,
            width: restoredW,
            height: restoredH,
            rotation: saved.rotation,
          },
          toDims.width,
          toDims.height,
          BOARD_EDGE_PADDING
        );
        return {
          ...item,
          x: clamped.x,
          y: clamped.y,
          width: restoredW,
          height: restoredH,
          rotation: saved.rotation,
          fontSize:
            item.type === 'text' && typeof saved.fontSize === 'number'
              ? saved.fontSize
              : item.fontSize,
        };
      }
      return reflowedFallbackMap.get(item.id) ?? item;
    });
  } else {
    nextItems = reflowItemsForRatio(board.items, fromRatio, nextRatioId, {
      showClockSafeZone: board.showClockSafeZone,
    });
  }

  nextLayouts[nextRatioId] = snapshotRatioLayout(nextItems);

  return {
    board: {
      ...board,
      ratioId: nextRatioId,
      items: nextItems,
      ratioLayouts: nextLayouts,
    },
    restoredFromMemory,
  };
}

export type VideoFormatMode = 'framed-9x16' | 'native' | 'reflow-9x16';

export interface ResolvedVideoGeometry {
  resolvedMode: VideoFormatMode;
  outW: number;
  outH: number;
  boardDims: { width: number; height: number };
  stageX: number;
  stageY: number;
  stageW: number;
  stageH: number;
  scaleFactor: number;
  needsReflow: boolean;
  isFramed: boolean;
  aspectLabel: string;
}

/**
 * Pure geometry resolver for Video Export so Desktop (16:10) and Poster (3:4) boards
 * can export either as a framed 9:16 vertical Reels/Story (preserving exact layout),
 * native landscape 16:10 / 3:4 full-bleed video, or reflowed 9:16 full-screen vertical video.
 */
export function resolveVideoExportGeometry(
  ratioId: BoardRatioId,
  requestedMode: VideoFormatMode = 'framed-9x16'
): ResolvedVideoGeometry {
  if (ratioId === 'phone') {
    const phoneDims = BOARD_RATIOS.phone;
    return {
      resolvedMode: 'reflow-9x16',
      outW: 720,
      outH: 1280,
      boardDims: { width: phoneDims.width, height: phoneDims.height },
      stageX: 0,
      stageY: 0,
      stageW: 720,
      stageH: 1280,
      scaleFactor: 720 / phoneDims.width,
      needsReflow: false,
      isFramed: false,
      aspectLabel: '9:16',
    };
  }

  if (requestedMode === 'reflow-9x16') {
    const phoneDims = BOARD_RATIOS.phone;
    return {
      resolvedMode: 'reflow-9x16',
      outW: 720,
      outH: 1280,
      boardDims: { width: phoneDims.width, height: phoneDims.height },
      stageX: 0,
      stageY: 0,
      stageW: 720,
      stageH: 1280,
      scaleFactor: 720 / phoneDims.width,
      needsReflow: true,
      isFramed: false,
      aspectLabel: '9:16',
    };
  }

  const nativeDims = BOARD_RATIOS[ratioId];

  if (requestedMode === 'native') {
    // Even dimensions divisible by 16 for hardware WebCodecs H.264 compatibility
    const outW = ratioId === 'desktop' ? 1280 : 768;
    const outH = ratioId === 'desktop' ? 800 : 960;
    return {
      resolvedMode: 'native',
      outW,
      outH,
      boardDims: { width: nativeDims.width, height: nativeDims.height },
      stageX: 0,
      stageY: 0,
      stageW: outW,
      stageH: outH,
      scaleFactor: outW / nativeDims.width,
      needsReflow: false,
      isFramed: false,
      aspectLabel: ratioId === 'desktop' ? '16:10' : '4:5',
    };
  }

  // Default for Desktop / Poster: 'framed-9x16' — keep user's exact layout framed cleanly in 9:16
  // with generous breathing room for the top header and bottom MINE · DREAM TO VISION signature.
  const outW = 720;
  const outH = 1280;
  const padX = 22;
  const topClearance = 210;
  const bottomClearance = 216;
  const availW = outW - padX * 2;
  const availH = outH - topClearance - bottomClearance;
  const scaleFactor = Math.min(availW / nativeDims.width, availH / nativeDims.height);
  const stageW = Math.round(nativeDims.width * scaleFactor);
  const stageH = Math.round(nativeDims.height * scaleFactor);
  const stageX = Math.round((outW - stageW) / 2);
  const stageY = Math.round(topClearance + (availH - stageH) / 2);

  return {
    resolvedMode: 'framed-9x16',
    outW,
    outH,
    boardDims: { width: nativeDims.width, height: nativeDims.height },
    stageX,
    stageY,
    stageW,
    stageH,
    scaleFactor,
    needsReflow: false,
    isFramed: true,
    aspectLabel: '9:16',
  };
}

export type PhoneWallpaperFitMode = 'contain' | 'rotate90' | 'cover';

export interface PhoneWallpaperTransform {
  fitMode: PhoneWallpaperFitMode;
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
  centerX: number;
  centerY: number;
  rotationRad: number;
  cornerRadius: number;
}

/**
 * Pure geometry calculator for adapting a non-phone (e.g., 16:10 Desktop or 3:4 Poster)
 * vision board into a crisp 9:16 phone lockscreen wallpaper without destructive center-cropping.
 */
export function computePhoneWallpaperTransform(
  srcW: number,
  srcH: number,
  outW: number,
  outH: number,
  fitMode: PhoneWallpaperFitMode,
  focusX = 50
): PhoneWallpaperTransform {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const clampedFocus = Math.max(0, Math.min(100, Number.isFinite(focusX) ? focusX : 50)) / 100;

  if (fitMode === 'rotate90') {
    const padX = Math.round(outW * 0.036);
    const padY = Math.round(outH * 0.038);
    // After +90deg rotation, source height spans outW and source width spans outH
    const scale = Math.min((outW - padX * 2) / safeSrcH, (outH - padY * 2) / safeSrcW);
    const drawW = Math.round(safeSrcW * scale);
    const drawH = Math.round(safeSrcH * scale);
    const centerX = Math.round(outW / 2);
    const centerY = Math.round(outH / 2);
    return {
      fitMode,
      drawX: Math.round(centerX - drawW / 2),
      drawY: Math.round(centerY - drawH / 2),
      drawW,
      drawH,
      centerX,
      centerY,
      rotationRad: Math.PI / 2,
      cornerRadius: Math.round(outW * 0.014),
    };
  }

  if (fitMode === 'cover') {
    const scale = Math.max(outW / safeSrcW, outH / safeSrcH);
    const drawW = Math.round(safeSrcW * scale);
    const drawH = Math.round(safeSrcH * scale);
    const drawX = -Math.round(Math.max(0, drawW - outW) * clampedFocus) || 0;
    const drawY = -Math.round(Math.max(0, drawH - outH) / 2) || 0;
    return {
      fitMode,
      drawX,
      drawY,
      drawW,
      drawH,
      centerX: Math.round(drawX + drawW / 2),
      centerY: Math.round(drawY + drawH / 2),
      rotationRad: 0,
      cornerRadius: 0,
    };
  }

  // Default: 'contain' — entire board preserved cleanly below the 09:41 lockscreen clock zone
  const padX = Math.round(outW * 0.038);
  const topClockSafe = Math.round(outH * 0.215);
  const bottomSafe = Math.round(outH * 0.065);
  const availW = outW - padX * 2;
  const availH = outH - topClockSafe - bottomSafe;
  const scale = Math.min(availW / safeSrcW, availH / safeSrcH);
  const drawW = Math.round(safeSrcW * scale);
  const drawH = Math.round(safeSrcH * scale);
  const drawX = Math.round((outW - drawW) / 2);
  const drawY = Math.round(topClockSafe + (availH - drawH) / 2);
  return {
    fitMode: 'contain',
    drawX,
    drawY,
    drawW,
    drawH,
    centerX: Math.round(drawX + drawW / 2),
    centerY: Math.round(drawY + drawH / 2),
    rotationRad: 0,
    cornerRadius: Math.round(outW * 0.016),
  };
}


