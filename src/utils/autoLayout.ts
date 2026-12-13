import type { BoardItem, BoardRatioId, DecorationStyle, QuadCorners } from '../types/board';

export type AutoLayoutMode = 'grid' | 'scrapbook' | 'polaroid';

export const AUTO_LAYOUT_ORDER: readonly AutoLayoutMode[] = ['grid', 'scrapbook', 'polaroid'];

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
  return lang === 'tr' ? 'Polaroid Masa' : 'Polaroid Table';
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
const SCRAPBOOK_DECOS: readonly DecorationStyle[] = ['tape-top', 'tape-corners', 'pin', 'tape-top', 'none'];

/**
 * Arranges all unlocked, non-sticker image items on a board into a balanced,
 * non-overlapping aesthetic layout while preserving locked items, text notes,
 * stickers, and the phone 09:41 lockscreen clock safe zone.
 */
export function arrangeBoardImages(
  items: BoardItem[],
  boardWidth: number,
  boardHeight: number,
  ratioId: BoardRatioId,
  mode: AutoLayoutMode,
  options: { showClockSafeZone?: boolean } = {}
): BoardItem[] {
  const showClock = options.showClockSafeZone !== false;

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

  // Keep self portrait included in the arranged set (placed prominently in the center slot!)
  const ordered: BoardItem[] = [...targetImages];
  if (selfPortrait) {
    const midIndex = Math.floor(ordered.length / 2);
    ordered.splice(midIndex, 0, selfPortrait);
  }

  if (ordered.length === 0) return items;

  // Detect if there is a top title text note so we leave neat breathing room below it
  const hasTopTextNote = items.some(
    (it) => it.type === 'text' && it.y < (ratioId === 'phone' ? 320 : 140)
  );

  const padX = ratioId === 'phone' ? 26 : ratioId === 'poster' ? 34 : 44;
  const padBottom = ratioId === 'phone' ? 36 : 42;
  let padTop = ratioId === 'phone' ? (showClock ? 226 : 44) : 44;
  if (hasTopTextNote) {
    padTop = Math.max(padTop, ratioId === 'phone' ? (showClock ? 290 : 120) : 122);
  }

  const usableW = Math.max(200, boardWidth - padX * 2);
  const usableH = Math.max(200, boardHeight - padTop - padBottom);

  const cols = chooseColumnCount(ordered.length, ratioId);
  const rows = Math.ceil(ordered.length / cols);

  const gapX = mode === 'grid' ? (ratioId === 'phone' ? 14 : 18) : ratioId === 'phone' ? 16 : 22;
  const gapY = mode === 'polaroid' ? (ratioId === 'phone' ? 22 : 26) : ratioId === 'phone' ? 16 : 20;

  // Polaroid footer adds ~42px visual height inside BoardCanvas
  const polaroidExtraH = mode === 'polaroid' ? 40 : 0;

  const cellH = Math.max(84, (usableH - gapY * Math.max(0, rows - 1)) / rows);
  const updates = new Map<string, Partial<BoardItem>>();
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
    const rowTopY = padTop + row * (cellH + gapY);

    rowItems.forEach((it, colIdx) => {
      const globalIdx = startIdx + colIdx;
      const naturalAspect = it.width / Math.max(1, it.height);
      const safeAspect = Math.max(0.55, Math.min(1.85, naturalAspect));

      const availW = mode === 'grid' ? cellW : cellW * 0.96;
      const availH = Math.max(68, (mode === 'grid' ? cellH : cellH * 0.95) - polaroidExtraH);

      let w = availW;
      let h = w / safeAspect;
      if (h > availH) {
        h = availH;
        w = h * safeAspect;
      }

      // Enforce sensible minimum card dimensions while never exceeding cell
      w = Math.round(Math.max(72, Math.min(availW, w)));
      h = Math.round(Math.max(68, Math.min(availH, h)));

      const cellLeft = rowStartX + colIdx * (cellW + gapX);
      let x = Math.round(cellLeft + (cellW - w) / 2);
      let y = Math.round(rowTopY + (cellH - (h + polaroidExtraH)) / 2);

      // Subtle organic stagger in scrapbook / polaroid modes so it looks art-directed
      if (mode !== 'grid' && ordered.length >= 3) {
        const staggerY = ((globalIdx % 2 === 0 ? -1 : 1) * Math.min(8, gapY * 0.35));
        y = Math.round(y + staggerY);
      }

      // Strict board bounds clamp (especially bottom & top clock safe zone!)
      x = Math.max(14, Math.min(boardWidth - w - 14, x));
      y = Math.max(padTop - 4, Math.min(boardHeight - (h + polaroidExtraH) - 14, y));

      const isSelf = Boolean(it.isSelfPortrait);
      let rotation = 0;
      let borderStyle: BoardItem['borderStyle'] = 'minimal';
      let decoration: BoardItem['decoration'] = 'none';

      if (mode === 'grid') {
        rotation = 0;
        borderStyle = isSelf ? 'sticker' : 'minimal';
        decoration = 'none';
      } else if (mode === 'scrapbook') {
        rotation = isSelf ? 0 : SCRAPBOOK_ANGLES[globalIdx % SCRAPBOOK_ANGLES.length];
        borderStyle = isSelf ? 'sticker' : 'minimal';
        decoration = isSelf ? 'none' : SCRAPBOOK_DECOS[globalIdx % SCRAPBOOK_DECOS.length];
      } else {
        rotation = isSelf ? 0 : POLAROID_ANGLES[globalIdx % POLAROID_ANGLES.length];
        borderStyle = isSelf ? 'sticker' : 'polaroid';
        decoration = isSelf ? 'none' : globalIdx % 3 === 0 ? 'tape-top' : 'none';
      }

      zCursor += 1;
      updates.set(it.id, {
        x,
        y,
        width: w,
        height: h,
        rotation,
        zIndex: isSelf ? zCursor + 50 : zCursor,
        borderStyle,
        decoration,
        tapeColor: it.tapeColor || 'cream',
        shadow: true,
        corners: RESET_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      });
    });
  }

  return items.map((it) => {
    const patch = updates.get(it.id);
    return patch ? { ...it, ...patch } : it;
  });
}

/**
 * Places a newly uploaded batch of photos cleanly so multi-photo selection NEVER stacks
 * in a messy diagonal heap. When added to an empty board (2+ photos), lays them out as an
 * instant aesthetic grid; when appended to an existing board, lays the batch in clean tiles.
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

  // Board already has user-arranged items: arrange ONLY the newly added batch neatly
  // without touching existing photos!
  const arrangedNew = arrangeBoardImages(
    newItems,
    boardWidth,
    boardHeight,
    ratioId,
    'scrapbook',
    { showClockSafeZone }
  );
  const maxZ = existingItems.reduce((m, i) => Math.max(m, i.zIndex), 0);
  const bumpedNew = arrangedNew.map((it, idx) => ({ ...it, zIndex: maxZ + idx + 1 }));
  return [...existingItems, ...bumpedNew];
}
