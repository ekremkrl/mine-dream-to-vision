import type {
  BoardClipShape,
  BoardItem,
  BoardRatioId,
  DecorationStyle,
  QuadCorners,
} from '../types/board';

export type AutoLayoutMode = 'grid' | 'scrapbook' | 'polaroid' | 'editorial';

export const AUTO_LAYOUT_ORDER: readonly AutoLayoutMode[] = [
  'grid',
  'scrapbook',
  'polaroid',
  'editorial',
];

const RESET_CORNERS: QuadCorners = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export function nextAutoLayoutMode(current: AutoLayoutMode | null): AutoLayoutMode {
  if (!current) return 'grid';
  const idx = AUTO_LAYOUT_ORDER.indexOf(current);
  return AUTO_LAYOUT_ORDER[(idx + 1) % AUTO_LAYOUT_ORDER.length];
}

export function getAutoLayoutLabel(mode: AutoLayoutMode, lang: 'tr' | 'en'): string {
  if (mode === 'grid') return lang === 'tr' ? 'Estetik Grid' : 'Clean Grid';
  if (mode === 'scrapbook') return lang === 'tr' ? 'Scrapbook Kolaj' : 'Scrapbook Collage';
  if (mode === 'polaroid') return lang === 'tr' ? 'Polaroid Masa' : 'Polaroid Table';
  return lang === 'tr' ? 'Editorial Kolaj' : 'Editorial Collage';
}

function chooseColumnCount(count: number, ratioId: BoardRatioId): number {
  if (count <= 1) return 1;
  if (ratioId === 'phone') {
    if (count <= 2) return 1;
    if (count <= 6) return 2;
    if (count <= 12) return 3;
    return 4;
  }
  if (ratioId === 'poster') {
    if (count <= 4) return 2;
    if (count <= 9) return 3;
    return 4;
  }
  // desktop (16:10)
  if (count === 2) return 2;
  if (count <= 6) return 3;
  if (count <= 12) return 4;
  return 5;
}

const SCRAPBOOK_ANGLES = [-3.4, 2.8, -2.2, 3.6, -2.9, 2.1, -3.8, 3.1, -1.8, 2.6] as const;
const POLAROID_ANGLES = [-4.2, 3.5, -2.6, 4.0, -3.1, 2.9, -3.7, 3.3, -2.1, 3.8] as const;
const EDITORIAL_ANGLES = [-4.1, 2.9, -1.8, 3.8, -2.7, 2.2, -3.5, 3.4, -1.5, 2.6] as const;
const SCRAPBOOK_DECOS: readonly DecorationStyle[] = ['tape-top', 'tape-corners', 'pin', 'tape-top', 'none'];
const EDITORIAL_DECOS: readonly DecorationStyle[] = ['tape-top', 'none', 'tape-corners', 'none', 'pin', 'none'];
const EDITORIAL_SHAPES: readonly BoardClipShape[] = ['arch', 'torn', 'circle', 'organic', 'rounded'];

function createSeededRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sortByVisualOrder(items: BoardItem[]): BoardItem[] {
  return [...items].sort((a, b) => {
    const cyA = a.y + a.height / 2;
    const cyB = b.y + b.height / 2;
    const rowDiff = Math.round(cyA / 96) - Math.round(cyB / 96);
    if (rowDiff !== 0) return rowDiff;
    return a.x + a.width / 2 - (b.x + b.width / 2);
  });
}

function shuffleOrderGuaranteedChange(items: BoardItem[], rng: () => number): BoardItem[] {
  if (items.length <= 1) return [...items];
  const visualSorted = sortByVisualOrder(items);
  const out = [...visualSorted];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  const sameAsVisual = out.every((it, idx) => it.id === visualSorted[idx].id);
  if (sameAsVisual) {
    const shift = out.length === 2 ? 1 : 1 + Math.floor(rng() * (out.length - 1));
    return [...out.slice(shift), ...out.slice(0, shift)];
  }
  return out;
}

/**
 * Arranges all unlocked, non-sticker image items on a board into a balanced,
 * aesthetic layout while preserving locked items, text notes,
 * stickers, and the phone 09:41 lockscreen clock safe zone.
 *
 * In `editorial` mode, builds a magazine-grade visual hierarchy (hero + mid + accent cards),
 * applies non-destructive mixed clip shapes (arch, torn paper, circle, organic, rounded),
 * and uses controlled organic overlap with center-subject protection so even 15–25 photos
 * look lush and intentional instead of tiny uniform thumbnails.
 */
export function arrangeBoardImages(
  items: BoardItem[],
  boardWidth: number,
  boardHeight: number,
  ratioId: BoardRatioId,
  mode: AutoLayoutMode,
  options: { showClockSafeZone?: boolean; shuffleSeed?: number } = {}
): BoardItem[] {
  const showClock = options.showClockSafeZone !== false;
  const hasShuffle = typeof options.shuffleSeed === 'number' && Number.isFinite(options.shuffleSeed);
  const seed = hasShuffle ? ((options.shuffleSeed as number) >>> 0) || 1 : 1337;
  const rng = createSeededRng(seed);

  const targetIds = new Set<string>();
  const targetImages: BoardItem[] = [];
  let selfPortrait: BoardItem | null = null;

  for (const item of items) {
    if (item.type === 'image' && !item.locked && !item.isSticker) {
      targetIds.add(item.id);
      if (item.isSelfPortrait && !selfPortrait) {
        selfPortrait = item;
      } else {
        targetImages.push(item);
      }
    }
  }

  // Keep self portrait included in the arranged set (placed prominently in the focal/center slot!)
  const arrangedBase: BoardItem[] = hasShuffle
    ? shuffleOrderGuaranteedChange(targetImages, rng)
    : [...targetImages];
  const ordered: BoardItem[] = [...arrangedBase];
  if (selfPortrait) {
    const midIndex = Math.floor(ordered.length / 2);
    ordered.splice(midIndex, 0, selfPortrait);
  }

  if (ordered.length === 0) return items;

  // Detect if there is a top title text note so we leave neat breathing room below it
  const hasTopTextNote = items.some(
    (it) => it.type === 'text' && it.y < (ratioId === 'phone' ? 320 : 140)
  );

  const padX = ratioId === 'phone' ? 24 : ratioId === 'poster' ? 32 : 42;
  // Keep bottom-right editorial MINE signature comfortably unobstructed across all ratios
  const padBottom = ratioId === 'phone' ? 54 : 52;
  let padTop = ratioId === 'phone' ? (showClock ? 226 : 44) : 44;
  if (hasTopTextNote) {
    padTop = Math.max(padTop, ratioId === 'phone' ? (showClock ? 290 : 120) : 122);
  }

  const usableW = Math.max(200, boardWidth - padX * 2);
  const usableH = Math.max(200, boardHeight - padTop - padBottom);

  const cols = chooseColumnCount(ordered.length, ratioId);
  const rows = Math.ceil(ordered.length / cols);

  const gapX =
    mode === 'editorial'
      ? ratioId === 'phone'
        ? 6
        : 8
      : mode === 'grid'
      ? ratioId === 'phone'
        ? 14
        : 18
      : ratioId === 'phone'
      ? 14
      : 20;
  const gapY =
    mode === 'editorial'
      ? ratioId === 'phone'
        ? 6
        : 8
      : mode === 'polaroid'
      ? ratioId === 'phone'
        ? 14
        : 20
      : ratioId === 'phone'
      ? 14
      : 18;

  // Polaroid footer adds ~40px visual height inside BoardCanvas
  const polaroidExtraH = mode === 'polaroid' ? 40 : 0;
  const styleOffset = hasShuffle ? seed % 10 : 0;

  // Editorial multi-hero & accent slot distribution (spatially spread across the board)
  const selfIdx = ordered.findIndex((it) => Boolean(it.isSelfPortrait));
  const heroSet = new Set<number>();
  const accentSet = new Set<number>();
  if (mode === 'editorial') {
    const editorialHeroCandidates = [
      Math.floor(ordered.length / 2),
      Math.min(ordered.length - 1, Math.max(0, Math.floor(cols / 2))),
      Math.max(0, ordered.length - 1 - Math.floor(cols / 2)),
    ];
    const primaryHero =
      selfIdx >= 0 ? selfIdx : editorialHeroCandidates[seed % editorialHeroCandidates.length];
    heroSet.add(primaryHero);

    if (ordered.length >= 7) {
      const hero2 = (primaryHero + Math.max(2, Math.round(ordered.length * 0.42))) % ordered.length;
      heroSet.add(hero2);
    }
    if (ordered.length >= 14) {
      const hero3 = (primaryHero + Math.max(4, Math.round(ordered.length * 0.74))) % ordered.length;
      heroSet.add(hero3);
    }
    for (let i = 0; i < ordered.length; i++) {
      if (!heroSet.has(i) && (i + styleOffset) % 3 === 1) {
        accentSet.add(i);
      }
    }
  }

  // Non-destructive clip-shape plan for Editorial mode (~50% shaped accents: arch, torn, circle, organic, rounded)
  const editorialShapePlan = new Map<number, BoardClipShape>();
  if (mode === 'editorial' && ordered.length >= 4) {
    const eligible: number[] = [];
    ordered.forEach((it, idx) => {
      const hasCustomCutout = Boolean(it.originalSrc && it.src && it.src !== it.originalSrc);
      if (!it.isSelfPortrait && !hasCustomCutout && !heroSet.has(idx)) {
        eligible.push(idx);
      }
    });
    const desiredShaped = Math.max(
      ordered.length >= 6 ? 3 : 2,
      Math.round(eligible.length * 0.52)
    );
    // Rotate starting offset by seed so every Shuffle tries a fresh shape rhythm
    const rotStart = seed % Math.max(1, eligible.length);
    const rotatedEligible = [
      ...eligible.slice(rotStart),
      ...eligible.slice(0, rotStart),
    ];
    let shapeCursor = seed % EDITORIAL_SHAPES.length;
    // Guarantee arch + torn + circle/organic mix first when >= 6 items
    const priorityOrder: BoardClipShape[] = [
      'arch',
      'torn',
      'circle',
      'organic',
      'arch',
      'torn',
      'rounded',
    ];
    rotatedEligible.slice(0, desiredShaped).forEach((targetIdx, pickIdx) => {
      const shape =
        pickIdx < priorityOrder.length
          ? priorityOrder[(pickIdx + (seed % 3)) % priorityOrder.length]
          : EDITORIAL_SHAPES[shapeCursor++ % EDITORIAL_SHAPES.length];
      editorialShapePlan.set(targetIdx, shape);
    });
  }

  // Controlled overlap boost keeps 10–25+ photo boards lush & readable instead of tiny stamps
  const editorialOverlapBoost =
    mode !== 'editorial'
      ? 1
      : ordered.length <= 3
      ? 1.04
      : ordered.length <= 6
      ? 1.15
      : ordered.length <= 12
      ? 1.26
      : 1.36;

  const rawCellH = (usableH - gapY * Math.max(0, rows - 1)) / Math.max(1, rows);
  const cellH = Math.max(polaroidExtraH + 56, rawCellH);
  const effectiveRowStep =
    rows > 1 ? Math.min(cellH + gapY, Math.max(48, (usableH - cellH) / (rows - 1))) : cellH;

  interface DraftPlacement {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    polaroidExtra: number;
    rotation: number;
    zIndex: number;
    borderStyle: BoardItem['borderStyle'];
    clipShape: BoardClipShape | undefined;
    decoration: BoardItem['decoration'];
    tapeColor: BoardItem['tapeColor'];
    isHero: boolean;
  }

  const drafts: DraftPlacement[] = [];
  let zCursor = items.reduce((m, it) => Math.max(m, it.zIndex), 0);

  for (let row = 0; row < rows; row++) {
    const startIdx = row * cols;
    const rowItems = ordered.slice(startIdx, startIdx + cols);
    const rowCols = rowItems.length;

    // Center partial final row naturally without awkward left-aligned orphan gaps
    const effectiveCols = rowCols < cols && ordered.length > 2 ? rowCols : cols;
    const maxCellW = Math.max(
      84,
      (usableW - gapX * Math.max(0, effectiveCols - 1)) / effectiveCols
    );
    // Prevent a lone final photo from stretching too wide compared to normal columns
    const normalCellW = (usableW - gapX * Math.max(0, cols - 1)) / cols;
    const cellW = Math.min(maxCellW, normalCellW * 1.28);

    const totalRowW = rowCols * cellW + Math.max(0, rowCols - 1) * gapX;
    const rowStartX = padX + (usableW - totalRowW) / 2;
    const rowTopY = padTop + row * effectiveRowStep;

    rowItems.forEach((it, colIdx) => {
      const globalIdx = startIdx + colIdx;
      const naturalAspect = it.width / Math.max(1, it.height);
      const assignedClipShape = mode === 'editorial' ? editorialShapePlan.get(globalIdx) : undefined;

      // Harmonize frame aspect for geometric shapes (cover-crop keeps photos crisp & undistorted!)
      let safeAspect = Math.max(0.55, Math.min(1.85, naturalAspect));
      if (assignedClipShape === 'circle' || assignedClipShape === 'organic') {
        safeAspect = 1;
      } else if (assignedClipShape === 'arch') {
        safeAspect = Math.max(0.68, Math.min(0.84, safeAspect));
      }

      const isSelf = Boolean(it.isSelfPortrait);
      const isEditorialHero = mode === 'editorial' && heroSet.has(globalIdx);
      const isEditorialAccent = mode === 'editorial' && accentSet.has(globalIdx) && !isEditorialHero;
      const isEditorialPolaroid =
        mode === 'editorial' &&
        !isSelf &&
        !isEditorialHero &&
        !assignedClipShape &&
        (globalIdx + styleOffset) % 4 === 1;
      const itemPolaroidExtraH = mode === 'polaroid' || isEditorialPolaroid ? 40 : 0;

      let scaleBoost = 1;
      if (mode === 'editorial') {
        if (isEditorialHero) {
          scaleBoost = (ordered.length <= 3 ? 1.08 : 1.26) * editorialOverlapBoost;
        } else if (assignedClipShape) {
          scaleBoost = (0.9 + rng() * 0.14) * editorialOverlapBoost;
        } else if (isEditorialAccent) {
          scaleBoost = (1.06 + rng() * 0.1) * editorialOverlapBoost;
        } else {
          scaleBoost = (0.96 + rng() * 0.14) * editorialOverlapBoost;
        }
      }

      const maxEditorialW = Math.min(usableW * (ratioId === 'phone' ? 0.56 : 0.42), cellW * scaleBoost);
      const maxEditorialH = Math.max(
        58,
        Math.min(usableH * 0.54, cellH * scaleBoost) - itemPolaroidExtraH
      );

      const availW =
        mode === 'editorial' ? maxEditorialW : mode === 'grid' ? cellW : cellW * 0.96;
      const availH =
        mode === 'editorial'
          ? maxEditorialH
          : Math.max(54, (mode === 'grid' ? cellH : cellH * 0.95) - itemPolaroidExtraH);

      let w = availW;
      let h = w / safeAspect;
      if (h > availH) {
        h = availH;
        w = h * safeAspect;
      }
      if (assignedClipShape === 'circle' || assignedClipShape === 'organic') {
        const side = Math.min(w, h);
        w = side;
        h = side;
      }

      // Enforce sensible minimum card dimensions while never exceeding cell
      w = Math.round(Math.max(58, Math.min(availW, w)));
      h = Math.round(Math.max(54, Math.min(availH, h)));

      const cellLeft = rowStartX + colIdx * (cellW + gapX);
      let x = Math.round(cellLeft + (cellW - w) / 2);
      let y = Math.round(rowTopY + (cellH - (h + itemPolaroidExtraH)) / 2);

      // Subtle organic stagger in scrapbook / polaroid / editorial modes so it looks art-directed
      if (mode === 'editorial' && ordered.length >= 2) {
        const jitterX = (rng() - 0.5) * Math.min(34, cellW * 0.22);
        const jitterY = (rng() - 0.5) * Math.min(28, cellH * 0.2);
        x = Math.round(x + jitterX);
        y = Math.round(y + jitterY);
      } else if (mode !== 'grid' && ordered.length >= 3) {
        const sign = (globalIdx + styleOffset) % 2 === 0 ? -1 : 1;
        const staggerY = sign * Math.min(8, gapY * 0.35);
        y = Math.round(y + staggerY);
      }

      // Strict board bounds clamp (especially bottom MINE signature & top 09:41 clock safe zone!)
      x = Math.max(14, Math.min(boardWidth - w - 14, x));
      y = Math.max(padTop, Math.min(boardHeight - (h + itemPolaroidExtraH) - padBottom + 10, y));

      let rotation = 0;
      let borderStyle: BoardItem['borderStyle'] = 'minimal';
      let decoration: BoardItem['decoration'] = 'none';

      if (mode === 'grid') {
        rotation = 0;
        borderStyle = isSelf ? 'sticker' : 'minimal';
        decoration = 'none';
      } else if (mode === 'scrapbook') {
        rotation = isSelf ? 0 : SCRAPBOOK_ANGLES[(globalIdx + styleOffset) % SCRAPBOOK_ANGLES.length];
        borderStyle = isSelf ? 'sticker' : 'minimal';
        decoration = isSelf
          ? 'none'
          : SCRAPBOOK_DECOS[(globalIdx + styleOffset) % SCRAPBOOK_DECOS.length];
      } else if (mode === 'polaroid') {
        rotation = isSelf ? 0 : POLAROID_ANGLES[(globalIdx + styleOffset) % POLAROID_ANGLES.length];
        borderStyle = isSelf ? 'sticker' : 'polaroid';
        decoration = isSelf ? 'none' : (globalIdx + styleOffset) % 3 === 0 ? 'tape-top' : 'none';
      } else {
        // Editorial collage: magazine centerpieces + non-destructive shaped accents + subtle tilts
        const rawAngle = EDITORIAL_ANGLES[(globalIdx + styleOffset) % EDITORIAL_ANGLES.length];
        rotation =
          isSelf || assignedClipShape === 'circle'
            ? 0
            : isEditorialHero
            ? +(rawAngle * 0.35).toFixed(1)
            : rawAngle;
        borderStyle = isSelf
          ? 'sticker'
          : assignedClipShape
          ? 'none'
          : isEditorialPolaroid
          ? 'polaroid'
          : 'minimal';
        decoration =
          isSelf || isEditorialHero || assignedClipShape === 'circle' || assignedClipShape === 'organic'
            ? 'none'
            : assignedClipShape === 'torn'
            ? 'tape-top'
            : EDITORIAL_DECOS[(globalIdx + styleOffset) % EDITORIAL_DECOS.length];
      }

      zCursor += 1;
      const zBoost = isSelf ? 60 : isEditorialHero ? 36 : assignedClipShape ? 22 : isEditorialAccent ? 14 : 0;
      drafts.push({
        id: it.id,
        x,
        y,
        width: w,
        height: h,
        polaroidExtra: itemPolaroidExtraH,
        rotation,
        zIndex: zCursor + zBoost,
        borderStyle,
        clipShape: mode === 'editorial' ? assignedClipShape : undefined,
        decoration,
        tapeColor: it.tapeColor || 'cream',
        isHero: isEditorialHero,
      });
    });
  }

  // Controlled overlap relaxation for Editorial mode: preserve organic 12%–22% overlap while
  // preventing any card's central subject area from getting buried (>34% overlap).
  if (mode === 'editorial' && drafts.length >= 3) {
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < drafts.length; i++) {
        for (let j = i + 1; j < drafts.length; j++) {
          const a = drafts[i];
          const b = drafts[j];
          const ah = a.height + a.polaroidExtra;
          const bh = b.height + b.polaroidExtra;
          const ov = overlapArea(a.x, a.y, a.width, ah, b.x, b.y, b.width, bh);
          const minArea = Math.max(1, Math.min(a.width * ah, b.width * bh));
          const ratio = ov / minArea;
          if (ratio > 0.34) {
            const acx = a.x + a.width / 2;
            const acy = a.y + ah / 2;
            const bcx = b.x + b.width / 2;
            const bcy = b.y + bh / 2;
            let dx = bcx - acx;
            let dy = bcy - acy;
            const dist = Math.hypot(dx, dy);
            if (dist < 1) {
              dx = 1;
              dy = 0.5;
            } else {
              dx /= dist;
              dy /= dist;
            }
            const push = Math.min(24, (ratio - 0.24) * 44);
            const aWeight = a.isHero && !b.isHero ? 0.35 : 0.5;
            const bWeight = 1 - aWeight;
            a.x = Math.round(
              Math.max(14, Math.min(boardWidth - a.width - 14, a.x - dx * push * aWeight))
            );
            a.y = Math.round(
              Math.max(padTop, Math.min(boardHeight - ah - padBottom + 10, a.y - dy * push * aWeight))
            );
            b.x = Math.round(
              Math.max(14, Math.min(boardWidth - b.width - 14, b.x + dx * push * bWeight))
            );
            b.y = Math.round(
              Math.max(padTop, Math.min(boardHeight - bh - padBottom + 10, b.y + dy * push * bWeight))
            );
          }
        }
      }
    }
  }

  const updates = new Map<string, Partial<BoardItem>>();
  for (const d of drafts) {
    updates.set(d.id, {
      x: d.x,
      y: d.y,
      width: d.width,
      height: d.height,
      rotation: d.rotation,
      zIndex: d.zIndex,
      borderStyle: d.borderStyle,
      clipShape: d.clipShape,
      decoration: d.decoration,
      tapeColor: d.tapeColor,
      shadow: true,
      corners: RESET_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
    });
  }

  let highestPhotoZ = zCursor;
  for (const patch of updates.values()) {
    if (typeof patch.zIndex === 'number' && patch.zIndex > highestPhotoZ) {
      highestPhotoZ = patch.zIndex;
    }
  }

  let textZCursor = highestPhotoZ + 4;
  return items.map((it) => {
    const patch = updates.get(it.id);
    if (patch) return { ...it, ...patch };
    // Always keep text notes comfortably above arranged photos so headlines/mantras never hide underneath
    if (it.type === 'text' && it.zIndex <= highestPhotoZ) {
      textZCursor += 1;
      return { ...it, zIndex: textZCursor };
    }
    return it;
  });
}

/**
 * Shuffles unlocked photo positions into a guaranteed fresh visual composition
 * while preserving locked items, stickers, text notes, self-portrait spotlight,
 * and mobile 09:41 / signature safe zones.
 */
export function shuffleBoardImages(
  items: BoardItem[],
  boardWidth: number,
  boardHeight: number,
  ratioId: BoardRatioId,
  mode: AutoLayoutMode = 'editorial',
  options: { showClockSafeZone?: boolean; seed?: number } = {}
): BoardItem[] {
  const seed =
    typeof options.seed === 'number' && Number.isFinite(options.seed)
      ? (options.seed >>> 0) || 1
      : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1;
  return arrangeBoardImages(items, boardWidth, boardHeight, ratioId, mode, {
    showClockSafeZone: options.showClockSafeZone,
    shuffleSeed: seed,
  });
}

function overlapArea(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): number {
  const ox = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx));
  const oy = Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
  return ox * oy;
}

/**
 * Places a newly uploaded batch of photos cleanly so multi-photo selection NEVER stacks
 * in a messy diagonal heap. When added to an empty board (2+ photos), lays them out as an
 * instant aesthetic grid; when appended to an existing board, seeks lowest-overlap free zones.
 */
export function placeUploadedBatch(
  existingItems: BoardItem[],
  newItems: BoardItem[],
  boardWidth: number,
  boardHeight: number,
  ratioId: BoardRatioId,
  showClockSafeZone = true
): BoardItem[] {
  if (newItems.length <= 1) {
    return [...existingItems, ...newItems];
  }

  const existingPhotoCount = existingItems.filter((i) => i.type === 'image' && !i.isSticker).length;
  if (existingPhotoCount === 0) {
    // Fresh board + multi-photo selection -> instant clean aesthetic collage!
    return arrangeBoardImages(
      [...existingItems, ...newItems],
      boardWidth,
      boardHeight,
      ratioId,
      'grid',
      { showClockSafeZone }
    );
  }

  // Board already has user-arranged photos: find the lowest-overlap candidate slots for each new photo
  const padTop = ratioId === 'phone' ? (showClockSafeZone ? 226 : 44) : 44;
  const padBottom = ratioId === 'phone' ? 54 : 52;
  const padX = 24;
  const occupied = existingItems.map((it) => ({
    x: it.x,
    y: it.y,
    w: it.width,
    h: it.height + (it.borderStyle === 'polaroid' ? 40 : 0),
  }));

  let maxZ = existingItems.reduce((m, i) => Math.max(m, i.zIndex), 0);
  const placedNew: BoardItem[] = newItems.map((it, idx) => {
    const w = Math.min(it.width, Math.round(boardWidth * (ratioId === 'phone' ? 0.38 : 0.24)));
    const aspect = it.width / Math.max(1, it.height);
    const h = Math.max(72, Math.min(280, Math.round(w / Math.max(0.55, Math.min(1.85, aspect)))));

    const maxX = Math.max(padX, boardWidth - w - padX);
    const maxY = Math.max(padTop, boardHeight - h - padBottom);
    const stepsX = 5;
    const stepsY = 4;

    let bestX = padX;
    let bestY = padTop;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let gy = 0; gy <= stepsY; gy++) {
      for (let gx = 0; gx <= stepsX; gx++) {
        const cx = Math.round(padX + ((maxX - padX) * gx) / stepsX);
        const cy = Math.round(padTop + ((maxY - padTop) * gy) / stepsY);
        let score = 0;
        for (const box of occupied) {
          score += overlapArea(cx, cy, w, h, box.x, box.y, box.w, box.h);
        }
        if (score < bestScore) {
          bestScore = score;
          bestX = cx;
          bestY = cy;
        }
      }
    }

    occupied.push({ x: bestX, y: bestY, w, h });
    maxZ += 1;
    return {
      ...it,
      x: bestX,
      y: bestY,
      width: w,
      height: h,
      rotation: SCRAPBOOK_ANGLES[idx % SCRAPBOOK_ANGLES.length],
      zIndex: maxZ,
    };
  });

  return [...existingItems, ...placedNew];
}
