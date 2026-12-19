/**
 * Pure geometry & timing helpers for the 5-frame Advent House -> Experience Card FLIP transition.
 * Forward total: ~820ms (340ms hinge swing + 480ms card emergence).
 * Reverse total: ~660ms (380ms card return + 280ms shutter settle).
 */

export interface BoxRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FlipTransform {
  dx: number;
  dy: number;
  sx: number;
  sy: number;
  css: string;
}

export const HOUSE_MOTION = {
  doorOpenMs: 340,
  finaleDoorOpenMs: 400,
  cardEnterMs: 460,
  cardLeaveMs: 360,
  doorCloseMs: 260,
} as const;

export function getMotionTimings(reducedMotion: boolean, isFinale: boolean) {
  if (reducedMotion) {
    return { doorOpenMs: 0, cardEnterMs: 0, cardLeaveMs: 0, doorCloseMs: 0 };
  }
  return {
    doorOpenMs: isFinale ? HOUSE_MOTION.finaleDoorOpenMs : HOUSE_MOTION.doorOpenMs,
    cardEnterMs: HOUSE_MOTION.cardEnterMs,
    cardLeaveMs: HOUSE_MOTION.cardLeaveMs,
    doorCloseMs: HOUSE_MOTION.doorCloseMs,
  };
}

/**
 * Computes the CSS transform that maps a centered target card back onto the exact
 * bounding box of the clicked door so FLIP can animate smoothly from door -> center
 * and back from center -> door.
 */
export function computeCardFlipFromDoor(doorRect: BoxRect, cardRect: BoxRect): FlipTransform {
  const safeCardW = Math.max(1, cardRect.width);
  const safeCardH = Math.max(1, cardRect.height);
  const doorCx = doorRect.left + doorRect.width / 2;
  const doorCy = doorRect.top + doorRect.height / 2;
  const cardCx = cardRect.left + safeCardW / 2;
  const cardCy = cardRect.top + safeCardH / 2;

  const dx = +(doorCx - cardCx).toFixed(2);
  const dy = +(doorCy - cardCy).toFixed(2);
  const sx = +Math.max(0.08, Math.min(1, doorRect.width / safeCardW)).toFixed(4);
  const sy = +Math.max(0.08, Math.min(1, doorRect.height / safeCardH)).toFixed(4);

  return {
    dx,
    dy,
    sx,
    sy,
    css: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
  };
}
