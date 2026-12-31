import type { BoardItem } from '../types/board.ts';

export interface BoxRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface InspectorDesktopPos {
  left: number;
  top: number;
  placement: 'above' | 'below' | 'top-safe';
}

export type TourCardPlacement = 'below' | 'above' | 'right' | 'left' | 'floating';

export interface TourCardPos {
  left: number;
  top: number;
  width: number;
  placement: TourCardPlacement;
  arrowOffset: number;
}

export function rectOverlapArea(a: BoxRect, b: BoxRect): number {
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return x * y;
}

/**
 * Measures the true rendered bottom edge of all visible top chrome elements
 * (TopBar, Preview Banner, Minimized Focus Timer) so overlays never slide behind them
 * at any viewport size or browser zoom level.
 */
export function measureSafeTopChrome(fallbackTop = 72, gap = 10): number {
  if (typeof document === 'undefined') return fallbackTop;
  const selectors = ['header.top-bar', '.top-bar', '#mpv2-preview-banner', '.moment-mini'];
  let maxBottom = 0;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  for (const sel of selectors) {
    document.querySelectorAll(sel).forEach((el) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      if (r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < vh * 0.4) {
        if (r.bottom > maxBottom) maxBottom = r.bottom;
      }
    });
  }
  return maxBottom > 0 ? Math.ceil(maxBottom + gap) : fallbackTop;
}

/**
 * Measures the true rendered top edge of the bottom studio floating dock
 * so desktop overlays stay clear of bottom controls.
 */
export function measureSafeBottomChrome(vh: number, gap = 10): number {
  if (typeof document === 'undefined') return vh - 12;
  const dock = document.getElementById('studio-floating-dock');
  if (dock) {
    const r = dock.getBoundingClientRect();
    if (r.width > 4 && r.height > 4 && r.top > vh * 0.5 && r.top < vh) {
      return Math.floor(r.top - gap);
    }
  }
  return vh - 12;
}

/**
 * Pure desktop positioning for the contextual photo/text editing toolbar (.inspector-bar).
 * Anchors to the selected item's actual screen coordinates with safe fallback:
 * 1. Above the selected item (if >= safeTop)
 * 2. Below the selected item (if <= safeBottom - bar.height)
 * 3. Top safe band (guaranteed below all top chrome and never clipped off-screen).
 */
export function computeInspectorDesktopPos(params: {
  viewport: { width: number; height: number };
  bar: { width: number; height: number };
  itemRect: BoxRect | null;
  safeTop: number;
  safeBottom: number;
  margin?: number;
  gap?: number;
  /** Floating chrome the bar must never cover (e.g. #canvas-studio-controls). */
  avoidRects?: BoxRect[];
}): InspectorDesktopPos {
  const { viewport, bar, itemRect, safeTop, safeBottom } = params;
  const margin = params.margin ?? 12;
  const gap = params.gap ?? 12;
  const avoidRects = (params.avoidRects || []).filter(
    (r) => r.right - r.left > 4 && r.bottom - r.top > 4
  );

  const maxLeft = Math.max(margin, viewport.width - bar.width - margin);
  const centerX = itemRect ? (itemRect.left + itemRect.right) / 2 : viewport.width / 2;
  const left = Math.round(Math.max(margin, Math.min(maxLeft, centerX - bar.width / 2)));

  const maxTop = Math.max(safeTop, safeBottom - bar.height);

  const collides = (l: number, t: number) =>
    avoidRects.some(
      (r) => rectOverlapArea({ left: l, top: t, right: l + bar.width, bottom: t + bar.height }, r) > 0
    );

  // Returns a collision-free left for the given top, sliding the bar left of any blocking chrome.
  const resolveLeft = (t: number): number | null => {
    if (!collides(left, t)) return left;
    const blockers = avoidRects.filter(
      (r) => rectOverlapArea({ left, top: t, right: left + bar.width, bottom: t + bar.height }, r) > 0
    );
    const minBlockerLeft = Math.min(...blockers.map((r) => r.left));
    const shifted = Math.round(minBlockerLeft - 8 - bar.width);
    if (shifted >= margin && !collides(shifted, t)) return shifted;
    return null;
  };

  const candidates: { top: number; placement: InspectorDesktopPos['placement'] }[] = [];
  if (itemRect) {
    const aboveTop = Math.round(itemRect.top - gap - bar.height);
    if (aboveTop >= safeTop && aboveTop <= maxTop) candidates.push({ top: aboveTop, placement: 'above' });
    const belowTop = Math.round(itemRect.bottom + gap);
    if (belowTop >= safeTop && belowTop <= maxTop) candidates.push({ top: belowTop, placement: 'below' });
  }
  const topSafe = Math.round(Math.max(safeTop, Math.min(maxTop, safeTop)));
  candidates.push({ top: topSafe, placement: 'top-safe' });

  for (const c of candidates) {
    const l = resolveLeft(c.top);
    if (l !== null) return { left: l, top: c.top, placement: c.placement };
  }

  // Nothing collision-free: keep original anchoring behaviour.
  const first = candidates[0];
  return { left, top: first.top, placement: first.placement };
}

/**
 * Computes safe vertical position for .inspector-popover-card relative to the live inspector bar.
 */
export function computeInspectorPopoverPos(params: {
  barRect: BoxRect;
  popoverHeight: number;
  safeTop: number;
  safeBottom: number;
  gap?: number;
}): number {
  const { barRect, popoverHeight, safeTop, safeBottom } = params;
  const gap = params.gap ?? 8;
  const below = Math.round(barRect.bottom + gap);
  if (below + popoverHeight <= safeBottom) return below;
  const above = Math.round(barRect.top - gap - popoverHeight);
  if (above >= safeTop) return above;
  return Math.round(Math.max(safeTop, Math.min(safeBottom - popoverHeight, below)));
}

/**
 * Single source of truth for which unlocked photo the onboarding tour targets.
 * Guarantees double-tap animation, spotlight, Open Now, Replay Demo, and flipped card
 * always reference the exact same unique item ID (never DOM order or zIndex order).
 */
export function resolveTourTargetPhotoId(
  items: readonly Pick<BoardItem, 'id' | 'type' | 'locked'>[],
  currentTargetId: string | null,
  selectedItemId: string | null,
  flippedItemId: string | null,
): string | null {
  const validPhotos = items.filter((i) => i.type === 'image' && !i.locked);
  if (validPhotos.length === 0) return null;

  if (flippedItemId && validPhotos.some((p) => p.id === flippedItemId)) {
    return flippedItemId;
  }
  if (currentTargetId && validPhotos.some((p) => p.id === currentTargetId)) {
    return currentTargetId;
  }
  if (selectedItemId && validPhotos.some((p) => p.id === selectedItemId)) {
    return selectedItemId;
  }
  return validPhotos[0].id;
}

/**
 * Pure placement calculator for the onboarding tour card.
 * Keeps card strictly inside [safeTop, vh - margin], avoids overlapping targetRect and avoidRects
 * (such as the inspector bar or flipped card back form), and prefers side placement when a
 * flipped photo back face is open on desktop.
 */
export function computeTourCardPos(params: {
  viewport: { width: number; height: number };
  card: { width: number; height: number };
  targetRect: BoxRect | null;
  safeTop: number;
  avoidRects?: readonly BoxRect[];
  preferSide?: boolean;
  margin?: number;
  gap?: number;
}): TourCardPos {
  const { viewport, card, targetRect, safeTop } = params;
  const margin = params.margin ?? 12;
  const gap = params.gap ?? 14;
  const avoidRects = params.avoidRects ?? [];
  const vw = viewport.width;
  const vh = viewport.height;
  const cardW = Math.min(card.width, vw - margin * 2);
  const cardH = card.height;

  if (!targetRect) {
    return {
      left: Math.round((vw - cardW) / 2),
      top: Math.max(safeTop, Math.round(vh - cardH - 86)),
      width: cardW,
      placement: 'floating',
      arrowOffset: Math.round(cardW / 2),
    };
  }

  const cx = (targetRect.left + targetRect.right) / 2;
  const cy = (targetRect.top + targetRect.bottom) / 2;
  const minTop = Math.max(margin, safeTop);
  const maxTop = Math.max(minTop, vh - cardH - margin);
  const maxLeft = Math.max(margin, vw - cardW - margin);

  type Candidate = {
    placement: Exclude<TourCardPlacement, 'floating'>;
    left: number;
    top: number;
    fits: boolean;
    arrowOffset: number;
  };

  const centeredLeft = Math.round(Math.max(margin, Math.min(maxLeft, cx - cardW / 2)));
  const centeredTop = Math.round(Math.max(minTop, Math.min(maxTop, cy - cardH / 2)));

  const belowTop = Math.round(targetRect.bottom + gap);
  const aboveTop = Math.round(targetRect.top - gap - cardH);
  const rightLeft = Math.round(targetRect.right + gap);
  const leftLeft = Math.round(targetRect.left - gap - cardW);

  const candidates: Candidate[] = [
    {
      placement: 'below',
      left: centeredLeft,
      top: Math.max(minTop, Math.min(maxTop, belowTop)),
      fits: belowTop >= minTop && belowTop + cardH <= vh - margin,
      arrowOffset: Math.max(24, Math.min(cardW - 24, Math.round(cx - centeredLeft))),
    },
    {
      placement: 'above',
      left: centeredLeft,
      top: Math.max(minTop, Math.min(maxTop, aboveTop)),
      fits: aboveTop >= minTop && aboveTop + cardH <= vh - margin,
      arrowOffset: Math.max(24, Math.min(cardW - 24, Math.round(cx - centeredLeft))),
    },
    {
      placement: 'right',
      left: Math.max(margin, Math.min(maxLeft, rightLeft)),
      top: centeredTop,
      fits: vw >= 720 && rightLeft + cardW <= vw - margin,
      arrowOffset: Math.max(22, Math.min(cardH - 22, Math.round(cy - centeredTop))),
    },
    {
      placement: 'left',
      left: Math.max(margin, Math.min(maxLeft, leftLeft)),
      top: centeredTop,
      fits: vw >= 720 && leftLeft >= margin,
      arrowOffset: Math.max(22, Math.min(cardH - 22, Math.round(cy - centeredTop))),
    },
  ];

  const order: Exclude<TourCardPlacement, 'floating'>[] = params.preferSide
    ? ['right', 'left', 'below', 'above']
    : cy < vh * 0.48
      ? ['below', 'right', 'left', 'above']
      : ['above', 'right', 'left', 'below'];

  const allObstacles: BoxRect[] = [targetRect, ...avoidRects];

  let best = candidates[0];
  let bestScore = Infinity;

  for (const dir of order) {
    const cand = candidates.find((c) => c.placement === dir)!;
    const box: BoxRect = {
      left: cand.left,
      top: cand.top,
      right: cand.left + cardW,
      bottom: cand.top + cardH,
    };
    let overlap = 0;
    for (const obs of allObstacles) {
      overlap += rectOverlapArea(box, obs);
    }
    const orderRank = order.indexOf(dir);
    // Heavily penalize overlap and non-fitting placements; break ties by preference order.
    const score = overlap * 100 + (cand.fits ? 0 : 1_000_000) + orderRank;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return {
    left: best.left,
    top: best.top,
    width: cardW,
    placement: best.placement,
    arrowOffset: best.arrowOffset,
  };
}
