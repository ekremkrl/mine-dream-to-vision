/**
 * Geometry of the photographic "House of Dreams" layers, in natural pixels of
 * `house-base.webp` (1086 x 1248). Every interactive layer is positioned in
 * percentages of this box, so hit areas stay glued to the artwork at any screen size.
 * Sprites live in `house-atlas.webp` (1024 x 508); `ax/ay` is the sprite origin there.
 * Generated from the reference artwork; do not hand-edit individual numbers.
 */

export interface PxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AtlasSprite extends PxRect {
  ax: number;
  ay: number;
}

export interface HouseWindowGeo {
  n: number;
  /** Left shutter as painted in its open position (hinge = right edge) */
  left: AtlasSprite;
  /** Right shutter as painted in its open position (hinge = left edge) */
  right: AtlasSprite;
  /** Lit window opening between the two hinges */
  glass: PxRect;
  /** Blank cream plaque under the window box that carries the dynamic date */
  plaque: PxRect;
  numberCenter: { x: number; y: number };
}

export const HOUSE_IMAGE = { width: 1086, height: 1248 } as const;
export const HOUSE_ATLAS = { width: 1024, height: 508 } as const;

export const HOUSE_WINDOWS: readonly HouseWindowGeo[] = [
  {
    n: 1,
    left: { x: 414, y: 138, w: 76, h: 157, ax: 804, ay: 0 },
    right: { x: 605, y: 139, w: 76, h: 151, ax: 882, ay: 0 },
    glass: { x: 490, y: 150, w: 115, h: 130 },
    plaque: { x: 500, y: 320, w: 105, h: 35 },
    numberCenter: { x: 547, y: 220 },
  },
  {
    n: 2,
    left: { x: 169, y: 416, w: 55, h: 179, ax: 690, ay: 0 },
    right: { x: 340, y: 413, w: 53, h: 182, ax: 529, ay: 0 },
    glass: { x: 224, y: 420, w: 116, h: 152 },
    plaque: { x: 229, y: 598, w: 103, h: 34 },
    numberCenter: { x: 285, y: 506 },
  },
  {
    n: 3,
    left: { x: 449, y: 415, w: 51, h: 180, ax: 584, ay: 0 },
    right: { x: 605, y: 411, w: 54, h: 184, ax: 473, ay: 0 },
    glass: { x: 500, y: 420, w: 105, h: 152 },
    plaque: { x: 500, y: 592, w: 104, h: 34 },
    numberCenter: { x: 553, y: 507 },
  },
  {
    n: 4,
    left: { x: 707, y: 415, w: 51, h: 180, ax: 637, ay: 0 },
    right: { x: 872, y: 416, w: 55, h: 179, ax: 747, ay: 0 },
    glass: { x: 758, y: 420, w: 114, h: 152 },
    plaque: { x: 776, y: 598, w: 106, h: 34 },
    numberCenter: { x: 815, y: 507 },
  },
  {
    n: 5,
    left: { x: 136, y: 715, w: 62, h: 200, ax: 224, ay: 0 },
    right: { x: 315, y: 726, w: 63, h: 189, ax: 346, ay: 0 },
    glass: { x: 198, y: 725, w: 117, h: 170 },
    plaque: { x: 199, y: 931, w: 103, h: 34 },
    numberCenter: { x: 260, y: 825 },
  },
  {
    n: 6,
    left: { x: 722, y: 726, w: 60, h: 189, ax: 411, ay: 0 },
    right: { x: 897, y: 725, w: 56, h: 190, ax: 288, ay: 0 },
    glass: { x: 782, y: 725, w: 115, h: 170 },
    plaque: { x: 793, y: 931, w: 102, h: 34 },
    numberCenter: { x: 840, y: 827 },
  },
];

export const HOUSE_FRONT_DOOR = {
  n: 7,
  leaf: { x: 441, y: 681, w: 222, h: 378, ax: 0, ay: 0 },
  seal: { x: 515, y: 845, w: 77, h: 128, ax: 0, ay: 380 },
  plaque: { x: 503, y: 997, w: 104, h: 34 },
  numberCenter: { x: 553, y: 790 },
} as const;

const pct = (v: number, total: number) => `${+((v / total) * 100).toFixed(4)}%`;

/** Absolute box of `r`, expressed in % of `frame` (defaults to the whole artwork). */
export function boxStyle(r: PxRect, frame: PxRect = { x: 0, y: 0, w: HOUSE_IMAGE.width, h: HOUSE_IMAGE.height }) {
  return {
    left: pct(r.x - frame.x, frame.w),
    top: pct(r.y - frame.y, frame.h),
    width: pct(r.w, frame.w),
    height: pct(r.h, frame.h),
  };
}

/** background-size / background-position that show exactly one sprite from the atlas. */
export function spriteBackground(s: AtlasSprite) {
  const spanX = HOUSE_ATLAS.width - s.w;
  const spanY = HOUSE_ATLAS.height - s.h;
  return {
    backgroundSize: `${pct(HOUSE_ATLAS.width, s.w)} ${pct(HOUSE_ATLAS.height, s.h)}`,
    backgroundPosition: `${spanX > 0 ? pct(s.ax, spanX) : '0%'} ${spanY > 0 ? pct(s.ay, spanY) : '0%'}`,
  };
}

/** Interactive box of a window door: both open shutters, the opening and the date plaque. */
export function windowHitBox(w: HouseWindowGeo): PxRect {
  const x0 = w.left.x;
  const x1 = w.right.x + w.right.w;
  const y0 = Math.min(w.left.y, w.right.y, w.glass.y);
  const y1 = w.plaque.y + w.plaque.h;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Scale applied to a closed shutter so the pair meets in the middle of the opening
 * without a light seam (the painted shutters are a few px narrower/wider than half the opening).
 */
export function closedShutterScale(w: HouseWindowGeo, side: 'left' | 'right'): number {
  const half = w.glass.w / 2 + 1;
  return +(half / w[side].w).toFixed(4);
}

/** "25 Aralık" -> "25 Ara", "Dec 25" stays: keeps plaques short and legible on 320px screens. */
export function plaqueDate(date: string, tr: boolean): string {
  if (!tr) return date;
  const [day, month = ''] = date.split(' ');
  return `${day} ${month.slice(0, 3)}`.trim();
}
