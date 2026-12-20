import { notePaint } from '../utils/noteStyle';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  Camera,
  ImageOff,
  ImagePlus,
  Layers,
  LayoutGrid,
  Link2,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Pencil,
  Plus,
  Redo2,
  RotateCw,
  Shuffle,
  Sparkles,
  Type,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  BOARD_RATIOS,
  getBoardPeriodLabel,
  type BoardClipShape,
  type BoardItem,
  type BoardState,
  type GoalCategory,
  type Language,
  type MetaSource,
  type PlanKind,
  type QuadCorners,
} from '../types/board';
import { resolveBoardTheme } from '../data/themes';
import { getTapeColors } from '../data/stickers';
import { CATEGORY_LABELS, MONTHS_EN, MONTHS_TR, t, formatPercent } from '../i18n/translations';
import {
  classifyGoalCategory,
  classifyGoalIntent,
  extractExplicitMonth,
  inferTargetMonth,
} from '../utils/goalClassifier';
import { computeScheduleWindow, PLAN_KIND_LABELS } from '../utils/planner';
import {
  BOARD_EDGE_PADDING,
  buildStyledImageSurface,
  clampItemResizeToBoard,
  clampItemToBoardBounds,
  clampWarpCornerToBoard,
  computeDecorationTransforms,
  drawWarpedImage,
  getTextFontSpec, noteMinHeight,
  getWarpPad,
  isWarped,
} from '../utils/geometry';
import {
  computeVisibleTransformHandles,
  computeVisibleWarpHandlePos,
  type ResizeCorner, type NoteEdge, resizeNoteEdge,
} from '../utils/boardBounds';
import { resolveItemCssFilter } from '../utils/colorDna';
import { getClipShapeCssStyle, shouldUseCoverFit } from '../utils/clipShapes';
import {
  analyzeRgbaBuffer,
  computeRelativeLuminance,
  findTopOverlappingItem,
  getSignatureBox,
  parseHexRgb,
  pickSignaturePalette,
  type AdaptiveSignatureStyle,
} from '../utils/signatureContrast';
import { loadImage } from '../utils/storage';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  AUTO_LAYOUT_ORDER,
  getAutoLayoutLabel,
  type AutoLayoutMode,
} from '../utils/autoLayout';
import { LayoutStyleMiniIcon } from './LayoutStyleMiniIcon';

interface WarpedPreviewProps {
  src: string;
  width: number;
  height: number;
  corners: QuadCorners;
  borderStyle: BoardItem['borderStyle'];
  clipShape?: BoardClipShape;
  clipSeed?: string;
  coverFit?: boolean;
  caption?: string;
  flipX?: boolean;
  warmHarmony?: boolean;
  cssFilter?: string;
}

const WarpedImageCanvas: React.FC<WarpedPreviewProps> = React.memo(({
  src,
  width,
  height,
  corners,
  borderStyle,
  clipShape,
  clipSeed,
  coverFit,
  caption,
  flipX,
  warmHarmony,
  cssFilter,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const surfaceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const surfaceSizeRef = useRef<{ logicalWidth: number; logicalHeight: number } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string>('');
  const [surfaceVersion, setSurfaceVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadImage(src)
      .then((img) => {
        if (!cancelled) {
          imgRef.current = img;
          setLoadedSrc(src);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [src]);

  // Release both cached offscreen surface and rendered warp canvas on unmount (iOS canvas memory safety)
  useEffect(() => {
    const mainCanvas = canvasRef.current;
    return () => {
      if (surfaceCanvasRef.current) {
        surfaceCanvasRef.current.width = 0;
        surfaceCanvasRef.current.height = 0;
        surfaceCanvasRef.current = null;
      }
      if (mainCanvas) {
        mainCanvas.width = 0;
        mainCanvas.height = 0;
      }
    };
  }, []);

  // Effect 1: Rebuild styled source surface ONLY when visual appearance changes (NOT during 60fps corner drag!)
  useEffect(() => {
    const img = imgRef.current;
    if (!img || loadedSrc !== src) return;

    if (!surfaceCanvasRef.current) {
      surfaceCanvasRef.current = document.createElement('canvas');
    }

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const styled = buildStyledImageSurface(img, width, height, {
      borderStyle,
      clipShape,
      clipSeed,
      coverFit,
      caption,
      flipX,
      warmHarmony,
      cssFilter,
      dpr,
      reuseCanvas: surfaceCanvasRef.current,
    });
    surfaceSizeRef.current = {
      logicalWidth: styled.logicalWidth,
      logicalHeight: styled.logicalHeight,
    };
    setSurfaceVersion((v) => v + 1);
  }, [
    loadedSrc,
    src,
    width,
    height,
    borderStyle,
    clipShape,
    clipSeed,
    coverFit,
    caption,
    flipX,
    warmHarmony,
    cssFilter,
  ]);

  const stickerShift = borderStyle === 'sticker' ? -6 : 0;
  const estLogicalW = Math.max(10, width + (borderStyle === 'sticker' ? 12 : 0));
  const estLogicalH = Math.max(
    10,
    height + (borderStyle === 'polaroid' ? 40 : 0) + (borderStyle === 'sticker' ? 12 : 0)
  );
  const pad = getWarpPad(estLogicalW, estLogicalH);

  // Effect 2: Lightweight 60fps mesh triangle redraw when corners change (pixel-capped for iOS Safari 16.7MP limit)
  useEffect(() => {
    const canvas = canvasRef.current;
    const surfaceCanvas = surfaceCanvasRef.current;
    const surfaceSize = surfaceSizeRef.current;
    if (!canvas || !surfaceCanvas || !surfaceSize || surfaceVersion === 0) return;

    const rawDpr = Math.min(2, window.devicePixelRatio || 1);
    const activePad = getWarpPad(surfaceSize.logicalWidth, surfaceSize.logicalHeight);
    const totalW = Math.ceil(surfaceSize.logicalWidth + activePad * 2);
    const totalH = Math.ceil(surfaceSize.logicalHeight + activePad * 2);
    const MAX_PIXELS = 8_500_000;
    const rawPixels = totalW * totalH * rawDpr * rawDpr;
    const dpr =
      rawPixels > MAX_PIXELS ? Math.max(0.5, rawDpr * Math.sqrt(MAX_PIXELS / rawPixels)) : rawDpr;
    const targetW = Math.max(1, Math.round(totalW * dpr));
    const targetH = Math.max(1, Math.round(totalH * dpr));

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = `${totalW}px`;
      canvas.style.height = `${totalH}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, totalW, totalH);
    ctx.translate(activePad, activePad);
    drawWarpedImage(
      ctx,
      surfaceCanvas,
      surfaceSize.logicalWidth,
      surfaceSize.logicalHeight,
      corners,
      10,
      false
    );
  }, [surfaceVersion, corners]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        left: -pad + stickerShift,
        top: -pad + stickerShift,
        pointerEvents: 'none',
      }}
    />
  );
});

interface BoardCanvasProps {
  state: BoardState;
  lang: Language;
  selectedId: string | null;
  peekRealDepthId?: string | null;
  flippedId: string | null;
  warpMode: boolean;
  captionFocusId?: string | null;
  onCaptionFocusHandled?: () => void;
  onSelect: (id: string | null) => void;
  onToggleFlipCard: (id: string | null) => void;
  onOpenBeforeAfter: (itemId: string) => void;
  onUpdateItem: (id: string, patch: Partial<BoardItem>, commitHistory?: boolean) => void;
  onActivateItemInPlan?: (
    itemId: string,
    payload: {
      goalTitle: string;
      goalWhy?: string;
      goalCategory: GoalCategory;
      targetMonth: number;
      planKind?: PlanKind;
      kindSource?: MetaSource;
      categorySource?: MetaSource;
      planTone?: 'singular' | 'plural';
    }
  ) => void;
  onRemoveItemFromPlan?: (itemId: string) => void;
  onUpdatePersonalMantra?: (mantra: string | undefined) => void;
  onDoubleClickItem: (item: BoardItem) => void;
  onDropFiles: (files: FileList) => void;
  onTriggerUpload: () => void;
  onLoadSampleBoard: () => void;
  onOpenTemplates?: () => void;
  onOpenGallery?: () => void;
  onOpenPinterest?: () => void;
  onOpenGuidedBuilder?: () => void;
  onOpenGuide: () => void;
  onAutoArrange?: () => void;
  onSelectAutoLayout?: (mode: AutoLayoutMode) => void;
  onShuffleArrange?: () => void;
  autoLayoutMode?: AutoLayoutMode | null;
  autoLayoutLabel?: string;
  focusMode?: boolean;
  isHydrating?: boolean;
  expectStudioControls?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onToggleFocusMode?: () => void;
  onMoveItemLayer?: (id: string, dir: 'up' | 'down') => void;
}

export const BoardCanvas: React.FC<BoardCanvasProps> = ({
  state,
  lang,
  selectedId,
  peekRealDepthId = null,
  flippedId,
  warpMode,
  captionFocusId,
  onCaptionFocusHandled,
  onSelect,
  onToggleFlipCard,
  onOpenBeforeAfter,
  onUpdateItem,
  onActivateItemInPlan,
  onRemoveItemFromPlan,
  onUpdatePersonalMantra,
  onDoubleClickItem,
  onDropFiles,
  onTriggerUpload,
  onLoadSampleBoard,
  onOpenTemplates,
  onOpenGallery,
  onOpenPinterest,
  onOpenGuidedBuilder,
  onOpenGuide,
  onAutoArrange,
  onSelectAutoLayout,
  onShuffleArrange,
  autoLayoutMode = null,
  autoLayoutLabel,
  focusMode = false,
  isHydrating = false,
  expectStudioControls = false,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onToggleFocusMode,
  onMoveItemLayer,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const mobileFlipSheetRef = useRef<HTMLDivElement | null>(null);
  const itemElRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const activeTouchLocksRef = useRef<Set<() => void>>(new Set());
  const [scale, setScale] = useState(1);
  const [measuredStageKey, setMeasuredStageKey] = useState<string | null>(null);
  const scaleRef = useRef(1);
  // Canva-style Canvas Pinch-to-Zoom & Pan (1.0x .. 2.6x) + Layers Mini-Drawer
  const [viewTransform, setViewTransform] = useState<{
    ratioId: BoardState['ratioId'];
    zoom: number;
    pan: { x: number; y: number };
  }>({ ratioId: state.ratioId, zoom: 1, pan: { x: 0, y: 0 } });
  const isActiveRatioView = viewTransform.ratioId === state.ratioId;
  const viewZoom = isActiveRatioView ? viewTransform.zoom : 1;
  const viewPanX = isActiveRatioView ? viewTransform.pan.x : 0;
  const viewPanY = isActiveRatioView ? viewTransform.pan.y : 0;
  const viewPan = { x: viewPanX, y: viewPanY };
  const viewZoomRef = useRef(1);
  const viewPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showLayers, setShowLayers] = useState(false);
  const [showArrangePicker, setShowArrangePicker] = useState(false);
  const vpPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const vpPinchRef = useRef<{
    startDist: number;
    startZoom: number;
    startMidX: number;
    startMidY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const vpPanDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  } | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  // Maps item.id -> failed src string so updating item.src automatically clears broken state
  const [brokenImgSrcs, setBrokenImgSrcs] = useState<Record<string, string>>({});

  // Live imperative transform ref so mid-drag React re-renders (select, snap guides, edge glow)
  // NEVER snap the dragged/resized/rotated item back to its stale pre-drag coordinates!
  const liveTransformRef = useRef<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
  } | null>(null);

  // Local draft states so warp dragging & text editing NEVER trigger App re-renders or corrupt Undo!
  const [warpDraft, setWarpDraft] = useState<{ id: string; corners: QuadCorners } | null>(null);
  const [captionDraft, setCaptionDraft] = useState<{ id: string; value: string } | null>(null);
  const [editingMantra, setEditingMantra] = useState(false);
  const [mantraDraft, setMantraDraft] = useState('');
  const [backDraft, setBackDraft] = useState<{
    id: string;
    title: string;
    why: string;
    month?: number;
    category?: GoalCategory;
    planKind?: PlanKind;
    planTone?: 'singular' | 'plural';
    manualMonth?: boolean;
    manualCategory?: boolean;
    manualKind?: boolean;
  } | null>(null);
  const [confirmRemovePlanId, setConfirmRemovePlanId] = useState<string | null>(null);

  // Magnetic Snap Alignment Guides & Physical Board Edge Contact Feedback
  const [snapGuideX, setSnapGuideX] = useState<number | null>(null);
  const [snapGuideY, setSnapGuideY] = useState<number | null>(null);
  const [edgeContact, setEdgeContact] = useState(false);
  const lastGuideRef = useRef<{ x: number | null; y: number | null }>({ x: null, y: null });
  const lastEdgeContactRef = useRef(false);

  // Active pointers per item for mobile Two-Finger Pinch-to-Zoom & Rotate
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const activeTouchItemRef = useRef<BoardItem | null>(null);
  const pinchGestureRef = useRef<{
    itemId: string;
    startDist: number;
    startAngle: number;
    origW: number;
    origH: number;
    origRot: number;
    lastX: number;
    lastY: number;
    lastW: number;
    lastH: number;
    lastRot: number;
  } | null>(null);
  const pinchCompletedRef = useRef<string | null>(null);

  const dims = BOARD_RATIOS[state.ratioId];
  const theme = resolveBoardTheme(state);
  const months = lang === 'tr' ? MONTHS_TR : MONTHS_EN;
  const isCompactScale = scale < 0.72;

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  // Guarantee zero window touchmove scroll-lock leaks if BoardCanvas unmounts mid-gesture
  useEffect(() => {
    const locks = activeTouchLocksRef.current;
    return () => {
      locks.forEach((release) => release());
      locks.clear();
    };
  }, []);

  // Imperatively reposition the 4 corner resize handles & rotate knob at 60fps during
  // zero-re-render drag/resize/rotate so grabbed corners never lag or freeze at stale pixel coords.
  const syncLiveTransformHandles = (
    node: HTMLElement | null,
    baseItem: BoardItem,
    live: { x: number; y: number; width: number; height: number; rotation: number }
  ) => {
    if (!node) return;
    const { resizeHandles, rotateHandle, edgeHandles } = computeVisibleTransformHandles(
      {
        ...baseItem,
        x: live.x,
        y: live.y,
        width: live.width,
        height: live.height,
        rotation: live.rotation,
      },
      dims.width,
      dims.height,
      scaleRef.current * viewZoomRef.current
    );
    for (const h of edgeHandles) {
      const el = node.querySelector<HTMLElement>(`.note-edge[data-edge="${h.edge}"]`);
      if (el) { el.style.left = h.lx+'px'; el.style.top = h.ly+'px'; }
    }
    for (const rh of resizeHandles) {
      const hEl = node.querySelector<HTMLElement>(`.handle-resize[data-corner="${rh.corner}"]`);
      if (hEl) {
        hEl.style.left = `${rh.lx}px`;
        hEl.style.top = `${rh.ly}px`;
      }
    }
    const rotEl = node.querySelector<HTMLElement>('.handle-rotate');
    if (rotEl) {
      rotEl.style.left = `${rotateHandle.lx}px`;
      rotEl.style.top = `${rotateHandle.ly}px`;
      rotEl.classList.remove('handle-rotate-top', 'handle-rotate-bottom', 'handle-rotate-floating');
      rotEl.classList.add(`handle-rotate-${rotateHandle.placement}`);
    }
  };

  // Synchronously re-apply active drag/resize/rotate DOM coordinates before paint if any mid-drag
  // React re-render occurs (e.g. selection outline, snap guide lines, edge-contact glow, or viewport resize)
  useLayoutEffect(() => {
    const live = liveTransformRef.current;
    if (!live) return;
    const node = itemElRefs.current.get(live.id);
    if (!node) return;
    const targetItem = state.items.find((i) => i.id === live.id);
    const isPol = targetItem?.type === 'image' && targetItem.borderStyle === 'polaroid';
    node.style.left = `${live.x}px`;
    node.style.top = `${live.y}px`;
    node.style.width = `${live.width}px`;
    node.style.height = `${isPol ? live.height + 40 : live.height}px`;
    node.style.transform = `rotate(${live.rotation}deg)`;
    if (targetItem) {
      syncLiveTransformHandles(node, targetItem, live);
    }
  });

  // Bulletproof iOS Safari & Android Chrome non-passive touchmove guard on the studio canvas viewport
  // Prevents page scrolling, URL bar shift, rubber-banding, and pull-to-refresh from the first pixel of touch!
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const preventCanvasTouchScroll = (ev: TouchEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'OPTION' ||
          target.closest('.mobile-flip-sheet') ||
          target.closest('.flip-card-back') ||
          target.closest('.empty-board-card') ||
          target.closest('.layers-drawer'))
      ) {
        return;
      }
      if (ev.cancelable) ev.preventDefault();
    };
    vp.addEventListener('touchmove', preventCanvasTouchScroll, { passive: false });
    return () => {
      vp.removeEventListener('touchmove', preventCanvasTouchScroll);
    };
  }, []);

  const clampViewPan = useCallback(
    (px: number, py: number, z: number) => {
      if (z <= 1.01) return { x: 0, y: 0 };
      const baseW = dims.width * scaleRef.current;
      const baseH = dims.height * scaleRef.current;
      const maxX = Math.max(80, (baseW * (z - 1)) / 2 + 80);
      const maxY = Math.max(80, (baseH * (z - 1)) / 2 + 80);
      return {
        x: Math.round(Math.max(-maxX, Math.min(maxX, px))),
        y: Math.round(Math.max(-maxY, Math.min(maxY, py))),
      };
    },
    [dims.width, dims.height]
  );

  const applyViewZoom = useCallback(
    (nextZoomRaw: number, nextPan?: { x: number; y: number }) => {
      const z = +Math.max(1, Math.min(2.6, nextZoomRaw)).toFixed(3);
      const p = nextPan
        ? clampViewPan(nextPan.x, nextPan.y, z)
        : clampViewPan(viewPanRef.current.x, viewPanRef.current.y, z);
      viewZoomRef.current = z;
      viewPanRef.current = p;
      setViewTransform({ ratioId: state.ratioId, zoom: z, pan: p });
    },
    [clampViewPan, state.ratioId]
  );

  const resetViewTransform = useCallback(() => {
    viewZoomRef.current = 1;
    viewPanRef.current = { x: 0, y: 0 };
    setViewTransform({ ratioId: state.ratioId, zoom: 1, pan: { x: 0, y: 0 } });
  }, [state.ratioId]);

  useEffect(() => {
    viewZoomRef.current = viewZoom;
    viewPanRef.current = { x: viewPanX, y: viewPanY };
  }, [viewZoom, viewPanX, viewPanY]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (ev: WheelEvent) => {
      if (!ev.ctrlKey && !ev.metaKey) return;
      ev.preventDefault();
      const factor = ev.deltaY < 0 ? 1.12 : 0.89;
      applyViewZoom(viewZoomRef.current * factor);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [applyViewZoom]);

  // Dismiss Layers drawer & Arrange Style popover on ANY tap/click outside (capture phase bypasses stopPropagation!) or Escape
  useEffect(() => {
    if (!showLayers && !showArrangePicker) return;
    const onOutsidePointerDown = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      if (
        showLayers &&
        !target.closest('#layers-drawer-panel') &&
        !target.closest('#btn-layers-toggle')
      ) {
        setShowLayers(false);
      }
      if (
        showArrangePicker &&
        !target.closest('#arrange-style-popover') &&
        !target.closest('#btn-auto-arrange')
      ) {
        setShowArrangePicker(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setShowLayers(false);
        setShowArrangePicker(false);
        ev.stopPropagation();
      }
    };
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onOutsidePointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [showLayers, showArrangePicker]);

  const adoptSecondTouchForPinch = (e: React.PointerEvent): boolean => {
    if (e.pointerType !== 'touch') return false;
    const activeItem = activeTouchItemRef.current;
    if (!activeItem || activeItem.locked) return false;
    if (activeTouchesRef.current.size !== 1 || activeTouchesRef.current.has(e.pointerId)) {
      return false;
    }
    e.stopPropagation();
    e.preventDefault();
    const secondId = e.pointerId;
    activeTouchesRef.current.set(secondId, { x: e.clientX, y: e.clientY });
    pinchCompletedRef.current = null;
    const pts = Array.from(activeTouchesRef.current.values());
    const startDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
    const startAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
    const live = liveTransformRef.current?.id === activeItem.id ? liveTransformRef.current : null;
    const curX = live?.x ?? activeItem.x;
    const curY = live?.y ?? activeItem.y;
    const curW = live?.width ?? activeItem.width;
    const curH = live?.height ?? activeItem.height;
    const curRot = live?.rotation ?? activeItem.rotation;
    pinchGestureRef.current = {
      itemId: activeItem.id,
      startDist,
      startAngle,
      origW: curW,
      origH: curH,
      origRot: curRot,
      lastX: curX,
      lastY: curY,
      lastW: curW,
      lastH: curH,
      lastRot: curRot,
    };
    const cleanupSecond = (ev: PointerEvent) => {
      if (ev.pointerId !== secondId) return;
      activeTouchesRef.current.delete(secondId);
      if (activeTouchesRef.current.size === 0) {
        activeTouchItemRef.current = null;
        pinchCompletedRef.current = null;
      }
      window.removeEventListener('pointerup', cleanupSecond);
      window.removeEventListener('pointercancel', cleanupSecond);
    };
    window.addEventListener('pointerup', cleanupSecond);
    window.addEventListener('pointercancel', cleanupSecond);
    return true;
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (adoptSecondTouchForPinch(e)) return;

    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.closest('.board-item') ||
        target.closest('.board-mantra-bar') ||
        target.closest('.canvas-studio-controls') ||
        target.closest('.arrange-style-popover') ||
        target.closest('.layers-drawer') ||
        target.closest('.empty-board-card') ||
        target.closest('.mobile-flip-sheet'))
    ) {
      return;
    }

    setShowArrangePicker(false);
    setShowLayers(false);
    vpPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (vpPointersRef.current.size === 2) {
      vpPanDragRef.current = null;
      const pts = Array.from(vpPointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      vpPinchRef.current = {
        startDist: Math.max(20, dist),
        startZoom: viewZoomRef.current,
        startMidX: (pts[0].x + pts[1].x) / 2,
        startMidY: (pts[0].y + pts[1].y) / 2,
        startPanX: viewPanRef.current.x,
        startPanY: viewPanRef.current.y,
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors
      }
      return;
    }

    if (vpPointersRef.current.size === 1) {
      if (viewZoomRef.current > 1.02) {
        vpPanDragRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          startPanX: viewPanRef.current.x,
          startPanY: viewPanRef.current.y,
          moved: false,
        };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors
        }
      } else {
        onSelect(null);
        onToggleFlipCard(null);
      }
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!vpPointersRef.current.has(e.pointerId)) return;
    vpPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (vpPinchRef.current && vpPointersRef.current.size >= 2) {
      const pts = Array.from(vpPointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const nextZ = vpPinchRef.current.startZoom * (dist / vpPinchRef.current.startDist);
      const nextPan = {
        x: vpPinchRef.current.startPanX + (midX - vpPinchRef.current.startMidX),
        y: vpPinchRef.current.startPanY + (midY - vpPinchRef.current.startMidY),
      };
      applyViewZoom(nextZ, nextPan);
      return;
    }

    const pan = vpPanDragRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      const dx = e.clientX - pan.startX;
      const dy = e.clientY - pan.startY;
      if (Math.hypot(dx, dy) > 5) pan.moved = true;
      if (pan.moved) {
        const clamped = clampViewPan(pan.startPanX + dx, pan.startPanY + dy, viewZoomRef.current);
        viewPanRef.current = clamped;
        setViewTransform({ ratioId: state.ratioId, zoom: viewZoomRef.current, pan: clamped });
      }
    }
  };

  const handleViewportPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    vpPointersRef.current.delete(e.pointerId);
    if (vpPointersRef.current.size < 2) {
      vpPinchRef.current = null;
    }
    const pan = vpPanDragRef.current;
    if (pan && pan.pointerId === e.pointerId) {
      if (!pan.moved) {
        onSelect(null);
        onToggleFlipCard(null);
      }
      vpPanDragRef.current = null;
    }
  };

  const acquireTouchScrollLock = () => {
    const blockTouchMove = (ev: TouchEvent) => {
      if (ev.cancelable) ev.preventDefault();
    };
    window.addEventListener('touchmove', blockTouchMove, { passive: false });
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      window.removeEventListener('touchmove', blockTouchMove);
      activeTouchLocksRef.current.delete(release);
    };
    activeTouchLocksRef.current.add(release);
    return release;
  };

  const isV2Planner = state.plannerVersion === 2;

  const buildBackDraftPatch = (
    draft: NonNullable<typeof backDraft>,
    target: BoardItem
  ): Partial<BoardItem> | null => {
    const cleanTitle = draft.title.trim();
    const cleanWhy = draft.why.trim();
    const prevTitle = (target.goalTitle || '').trim();
    const prevWhy = (target.goalWhy || '').trim();

    if (isV2Planner) {
      if (!cleanTitle) {
        const patch: Partial<BoardItem> = {};
        let changed = false;
        if (prevTitle) {
          patch.goalTitle = undefined;
          patch.goalState = 'inspiration';
          changed = true;
        }
        if (cleanWhy !== prevWhy) {
          patch.goalWhy = cleanWhy || undefined;
          changed = true;
        }
        return changed ? patch : null;
      }

      const isActive = target.goalState === 'active';
      const nextCat = draft.manualCategory ? draft.category : target.goalCategory;
      const nextMonth = isActive ? draft.month ?? target.targetMonth : draft.manualMonth ? draft.month : target.targetMonth;
      const nextKind = draft.manualKind ? draft.planKind : target.planKind;
      const nextTone = draft.planTone ?? target.planTone;
      const nextGoalState = isActive ? 'active' : ('dream' as const);

      const changed =
        cleanTitle !== prevTitle ||
        cleanWhy !== prevWhy ||
        nextGoalState !== target.goalState ||
        nextCat !== target.goalCategory ||
        nextMonth !== target.targetMonth ||
        nextKind !== target.planKind ||
        nextTone !== target.planTone;

      if (!changed) return null;
      return {
        goalTitle: cleanTitle,
        goalWhy: cleanWhy || undefined,
        goalState: nextGoalState,
        ...(nextCat ? { goalCategory: nextCat, ...(draft.manualCategory ? { categorySource: 'manual' as const } : {}) } : {}),
        ...(nextMonth ? { targetMonth: nextMonth, ...(draft.manualMonth ? { monthSource: 'manual' as const } : {}) } : {}),
        ...(nextKind ? { planKind: nextKind, ...(draft.manualKind ? { kindSource: 'manual' as const } : {}) } : {}),
        ...(nextTone ? { planTone: nextTone } : {}),
      };
    }

    // Legacy V1 board path preserved unchanged
    if (cleanTitle) {
      const nextCat: GoalCategory =
        draft.category || target.goalCategory || classifyGoalCategory(cleanTitle) || 'growth';
      const nextMonth =
        draft.month || target.targetMonth || inferTargetMonth(cleanTitle, nextCat);
      const changed =
        cleanTitle !== prevTitle ||
        cleanWhy !== prevWhy ||
        nextCat !== target.goalCategory ||
        nextMonth !== target.targetMonth;
      if (!changed) return null;
      return {
        goalTitle: cleanTitle,
        goalWhy: cleanWhy || undefined,
        goalCategory: nextCat,
        targetMonth: nextMonth,
      };
    }

    const patch: Partial<BoardItem> = {};
    let changed = false;
    if (prevTitle) {
      patch.goalTitle = undefined;
      changed = true;
    }
    if (cleanWhy !== prevWhy) {
      patch.goalWhy = cleanWhy || undefined;
      changed = true;
    }
    if (draft.category && draft.category !== target.goalCategory) {
      patch.goalCategory = draft.category;
      changed = true;
    }
    if (draft.month && draft.month !== target.targetMonth) {
      patch.targetMonth = draft.month;
      changed = true;
    }
    return changed ? patch : null;
  };

  const commitBackDraft = (item: BoardItem) => {
    if (!backDraft || backDraft.id !== item.id) return;
    const patch = buildBackDraftPatch(backDraft, item);
    if (patch) {
      onUpdateItem(item.id, patch, true);
    }
    setBackDraft(null);
  };

  const getActiveBackValues = (item: BoardItem) => {
    const draft = backDraft?.id === item.id ? backDraft : null;
    const title = draft ? draft.title : item.goalTitle || '';
    const why = draft ? draft.why : item.goalWhy || '';
    const manualCategory = draft?.manualCategory ?? item.categorySource === 'manual';
    const manualMonth = draft?.manualMonth ?? (item.goalState === 'active' || item.monthSource === 'manual');
    const manualKind = draft?.manualKind ?? item.kindSource === 'manual';
    const intent = classifyGoalIntent({
      title,
      why,
      manualCategory: draft?.category || item.goalCategory,
      categorySource: manualCategory ? 'manual' : undefined,
      manualPlanKind: draft?.planKind || item.planKind,
      kindSource: manualKind ? 'manual' : undefined,
    });
    const category: GoalCategory =
      draft?.category ||
      item.goalCategory ||
      intent.suggestedCategory ||
      'growth';
    const explicitMonth = extractExplicitMonth(`${title} ${why}`);
    const selectedMonth: number | undefined = isV2Planner
      ? draft?.month ?? (manualMonth ? item.targetMonth : undefined)
      : draft?.month || item.targetMonth || (title.trim() ? inferTargetMonth(title, category) : 3);
    const suggestedMonth: number =
      selectedMonth ??
      explicitMonth ??
      (state.year > new Date().getFullYear()
        ? inferTargetMonth(title, category)
        : Math.max(new Date().getMonth() + 1, inferTargetMonth(title, category)));
    const month: number = selectedMonth ?? suggestedMonth;
    const planKind: PlanKind =
      (manualKind && (draft?.planKind || item.planKind)) || intent.planKind;
    const planTone: 'singular' | 'plural' =
      draft?.planTone ?? item.planTone ?? (intent.isPluralWe ? 'plural' : 'singular');

    return {
      title,
      why,
      category,
      month,
      selectedMonth,
      suggestedMonth,
      planKind,
      planTone,
      intent,
      manualCategory,
      manualMonth,
      manualKind,
      draft,
    };
  };

  const handleBackTitleChange = (item: BoardItem, nextTitle: string) => {
    const cur = getActiveBackValues(item);
    const detectedCat = classifyGoalCategory(nextTitle);
    const nextCat: GoalCategory = !cur.manualCategory && detectedCat ? detectedCat : cur.category;
    const nextMonth = isV2Planner
      ? cur.manualMonth
        ? cur.selectedMonth
        : undefined
      : cur.manualMonth
      ? cur.month
      : inferTargetMonth(nextTitle, nextCat);
    setBackDraft({
      id: item.id,
      title: nextTitle,
      why: cur.why,
      category: nextCat,
      month: nextMonth,
      planKind: cur.manualKind ? cur.planKind : undefined,
      planTone: cur.manualKind ? cur.planTone : undefined,
      manualCategory: cur.manualCategory,
      manualMonth: cur.manualMonth,
      manualKind: cur.manualKind,
    });
  };

  const handleBackWhyChange = (item: BoardItem, nextWhy: string) => {
    const cur = getActiveBackValues(item);
    setBackDraft({
      id: item.id,
      title: cur.title,
      why: nextWhy,
      category: cur.category,
      month: isV2Planner ? cur.selectedMonth : cur.month,
      planKind: cur.manualKind ? cur.planKind : undefined,
      planTone: cur.manualKind ? cur.planTone : undefined,
      manualCategory: cur.manualCategory,
      manualMonth: cur.manualMonth,
      manualKind: cur.manualKind,
    });
  };

  const handleBackMonthChange = (item: BoardItem, nextMonthRaw: number) => {
    const cur = getActiveBackValues(item);
    if (!nextMonthRaw || Number.isNaN(nextMonthRaw)) {
      setBackDraft({
        id: item.id,
        title: cur.title,
        why: cur.why,
        category: cur.category,
        month: undefined,
        planKind: cur.manualKind ? cur.planKind : undefined,
        planTone: cur.planTone,
        manualCategory: cur.manualCategory,
        manualMonth: false,
        manualKind: cur.manualKind,
      });
      return;
    }
    const safeMonth = Math.max(1, Math.min(12, Math.round(nextMonthRaw)));
    const nextDraft = {
      id: item.id,
      title: cur.title,
      why: cur.why,
      category: cur.category,
      month: safeMonth,
      planKind: cur.manualKind ? cur.planKind : undefined,
      planTone: cur.planTone,
      manualCategory: cur.manualCategory,
      manualMonth: true,
      manualKind: cur.manualKind,
    };
    setBackDraft(nextDraft);
    // In V2: if already active in plan, immediately sync month change; if still a dream, wait for explicit "Planıma ekle" tap!
    if (!isV2Planner || item.goalState === 'active') {
      const patch = buildBackDraftPatch(nextDraft, item);
      if (patch) {
        onUpdateItem(item.id, patch, true);
      }
    }
  };

  const handleBackCategoryChange = (item: BoardItem, nextCategory: GoalCategory) => {
    const cur = getActiveBackValues(item);
    const nextDraft = {
      id: item.id,
      title: cur.title,
      why: cur.why,
      category: nextCategory,
      month: isV2Planner ? cur.selectedMonth : cur.month,
      planKind: cur.manualKind ? cur.planKind : undefined,
      planTone: cur.planTone,
      manualCategory: true,
      manualMonth: cur.manualMonth,
      manualKind: cur.manualKind,
    };
    setBackDraft(nextDraft);
    if (!isV2Planner || item.goalState === 'active') {
      const patch = buildBackDraftPatch(nextDraft, item);
      if (patch) {
        onUpdateItem(item.id, patch, true);
      }
    }
  };

  const handleBackPlanKindSelect = (
    item: BoardItem,
    nextKind: PlanKind,
    tone?: 'singular' | 'plural'
  ) => {
    const cur = getActiveBackValues(item);
    const nextDraft = {
      id: item.id,
      title: cur.title,
      why: cur.why,
      category: cur.category,
      month: isV2Planner ? cur.selectedMonth : cur.month,
      planKind: nextKind,
      planTone: tone ?? cur.planTone,
      manualCategory: cur.manualCategory,
      manualMonth: cur.manualMonth,
      manualKind: true,
    };
    setBackDraft(nextDraft);
    if (isV2Planner && item.goalState === 'active') {
      onUpdateItem(
        item.id,
        {
          planKind: nextKind,
          kindSource: 'manual',
          planTone: tone ?? cur.planTone,
        },
        true
      );
    }
  };

  const handleBackConfirmAddToPlan = (item: BoardItem) => {
    const cur = getActiveBackValues(item);
    const cleanTitle = cur.title.trim();
    if (!cleanTitle || !onActivateItemInPlan) return;
    const chosenMonth = cur.selectedMonth ?? cur.suggestedMonth;
    onActivateItemInPlan(item.id, {
      goalTitle: cleanTitle,
      goalWhy: cur.why,
      goalCategory: cur.category,
      targetMonth: chosenMonth,
      planKind: cur.planKind,
      kindSource: cur.manualKind ? 'manual' : 'suggested',
      categorySource: cur.manualCategory ? 'manual' : 'suggested',
      planTone: cur.planTone,
    });
    setBackDraft(null);
    setConfirmRemovePlanId(null);
  };

  const renderBackPlanSection = (
    item: BoardItem,
    activeBack: ReturnType<typeof getActiveBackValues>,
    prefix: 'flip' | 'mobile-flip'
  ) => {
    if (!isV2Planner) return null;
    const hasTitle = Boolean(activeBack.title.trim());
    const isActive = item.goalState === 'active';
    const targetMonth = activeBack.selectedMonth ?? activeBack.suggestedMonth;
    const targetMonthName = months[(targetMonth - 1) % 12];
    const scheduleWin = computeScheduleWindow({
      boardYear: state.year,
      targetMonth,
      planStartMonth: item.planStartMonth,
    });

    if (!hasTitle) {
      return (
        <div className="flip-v2-plan-hint">
          {lang === 'tr'
            ? 'Bu fotoğraf şu an ilham olarak duruyor. Başlık yazıp hayal olarak saklayabilir veya planına ekleyebilirsin.'
            : 'Currently kept as inspiration. Write a dream title to save it or add it to your plan.'}
        </div>
      );
    }

    if (isActive) {
      const linkedSteps = state.monthlySteps.filter((s) => s.linkedItemId === item.id);
      const preservedSteps = linkedSteps.filter(
        (s) => s.completed || s.source === 'custom' || (s.editedFields && s.editedFields.length > 0)
      ).length;
      const autoSteps = Math.max(0, linkedSteps.length - preservedSteps);
      const confirmingRemove = confirmRemovePlanId === item.id;

      return (
        <div className="flip-v2-plan-box is-active">
          <div className="flip-v2-plan-row">
            <span className="flip-v2-active-badge">
              {lang === 'tr'
                ? `${targetMonthName} ${state.year} planında ✓`
                : `In ${targetMonthName} ${state.year} plan ✓`}
            </span>
            <select
              id={`${prefix}-kind-${item.id}`}
              className="flip-back-select flip-v2-kind-select"
              value={activeBack.planKind}
              onChange={(e) => handleBackPlanKindSelect(item, e.target.value as PlanKind)}
              aria-label={lang === 'tr' ? 'Plan türü' : 'Plan type'}
            >
              {(Object.keys(PLAN_KIND_LABELS) as PlanKind[]).map((k) => (
                <option key={k} value={k}>
                  {PLAN_KIND_LABELS[k][lang]}
                </option>
              ))}
            </select>
          </div>

          {!confirmingRemove ? (
            <button
              id={`${prefix}-remove-plan-${item.id}`}
              type="button"
              className="flip-v2-remove-btn"
              onClick={() => setConfirmRemovePlanId(item.id)}
            >
              {lang === 'tr' ? 'Plandan çıkar' : 'Remove from plan'}
            </button>
          ) : (
            <div className="flip-v2-confirm-box">
              <p className="flip-v2-confirm-copy">
                {lang === 'tr'
                  ? `Fotoğrafın ve hayal notun kalır. ${autoSteps} otomatik adım silinir${preservedSteps > 0 ? `, ${preservedSteps} tamamlanan/özel adım korunur` : ''}.`
                  : `Your photo and dream note stay. ${autoSteps} auto step(s) will be removed${preservedSteps > 0 ? ` while ${preservedSteps} completed/custom step(s) stay` : ''}.`}
              </p>
              <div className="flip-v2-confirm-actions">
                <button
                  type="button"
                  className="flip-v2-mini-btn"
                  onClick={() => setConfirmRemovePlanId(null)}
                >
                  {t(lang, 'cancelBtn')}
                </button>
                <button
                  id={`${prefix}-confirm-remove-plan-${item.id}`}
                  type="button"
                  className="flip-v2-mini-btn danger"
                  onClick={() => {
                    setConfirmRemovePlanId(null);
                    onRemoveItemFromPlan?.(item.id);
                  }}
                >
                  {lang === 'tr' ? 'Evet, çıkar' : 'Yes, remove'}
                </button>
              </div>
            </div>
          )}
        </div>
      );
    }

    // Dream state (saved title, not yet in Monthly Plan) -> explicit opt-in activation!
    const showIntentOptions =
      activeBack.intent.isAmbiguous &&
      activeBack.intent.options &&
      activeBack.intent.options.length > 0;

    return (
      <div className="flip-v2-plan-box">
        {showIntentOptions && (
          <div className="flip-v2-intent-wrap">
            <span className="flip-v2-intent-q">
              {lang === 'tr'
                ? activeBack.intent.clarificationPromptTr
                : activeBack.intent.clarificationPromptEn}
            </span>
            <div className="flip-v2-intent-pills">
              {activeBack.intent.options!.map((opt) => {
                const picked = activeBack.manualKind && activeBack.planKind === opt.planKind;
                return (
                  <button
                    key={opt.id}
                    id={`${prefix}-intent-${opt.id}`}
                    type="button"
                    className={`flip-v2-intent-pill ${picked ? 'active' : ''}`}
                    onClick={() => handleBackPlanKindSelect(item, opt.planKind, opt.tone)}
                  >
                    {lang === 'tr' ? opt.labelTr : opt.labelEn}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {scheduleWin.isPastTarget && (
          <p className="flip-v2-past-warn">
            {lang === 'tr'
              ? `${targetMonthName} ${state.year} geçmişte kalıyor — istersen önümüzdeki bir ayı seç.`
              : `${targetMonthName} ${state.year} is in the past — consider picking an upcoming month.`}
          </p>
        )}

        <button
          id={`${prefix}-add-to-plan-${item.id}`}
          type="button"
          className="flip-v2-add-btn"
          onClick={() => handleBackConfirmAddToPlan(item)}
        >
          <Plus size={13} />
          <span>
            {activeBack.selectedMonth
              ? lang === 'tr'
                ? `${targetMonthName} planına ekle`
                : `Add to ${targetMonthName}`
              : lang === 'tr'
              ? `Planıma ekle (${targetMonthName} önerisi)`
              : `Add to Plan (${targetMonthName} suggested)`}
          </span>
        </button>
      </div>
    );
  };

  // Auto-flush unsaved backside draft if flipped card is closed externally (Escape, canvas click, OR tab switch unmount!)
  const latestFlushCtxRef = useRef({ backDraft, items: state.items, onUpdateItem });
  useEffect(() => {
    latestFlushCtxRef.current = { backDraft, items: state.items, onUpdateItem };
  }, [backDraft, state.items, onUpdateItem]);

  useEffect(() => {
    const draft = latestFlushCtxRef.current.backDraft;
    if (!draft || flippedId === draft.id) return;
    const target = latestFlushCtxRef.current.items.find((i) => i.id === draft.id);
    if (target && !target.locked) {
      const patch = buildBackDraftPatch(draft, target);
      if (patch) {
        latestFlushCtxRef.current.onUpdateItem(target.id, patch, true);
      }
    }
    setBackDraft(null);
  }, [flippedId]);

  useEffect(() => {
    return () => {
      const draft = latestFlushCtxRef.current.backDraft;
      if (!draft) return;
      const target = latestFlushCtxRef.current.items.find((i) => i.id === draft.id);
      if (target && !target.locked) {
        const patch = buildBackDraftPatch(draft, target);
        if (patch) {
          latestFlushCtxRef.current.onUpdateItem(target.id, patch, true);
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!captionFocusId) return;
    const input = document.getElementById(`polaroid-caption-input-${captionFocusId}`) as HTMLInputElement | null;
    if (input) {
      input.focus();
      input.select();
    }
    onCaptionFocusHandled?.();
  }, [captionFocusId, onCaptionFocusHandled]);

  const hasStudioControls =
    state.items.length > 0 || Boolean(canUndo && onUndo) || (isHydrating && expectStudioControls);
  const currentStageKey = `${dims.width}x${dims.height}:${hasStudioControls ? 1 : 0}`;
  const isStageReady = !isHydrating && measuredStageKey === currentStageKey;

  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const recalc = () => {
      const rect = el.getBoundingClientRect();
      const isNarrow = typeof window !== 'undefined' && window.innerWidth <= 768;
      const padX = isNarrow ? 6 : 16;
      const padY = isNarrow ? 54 : hasStudioControls ? 58 : 16;
      const availW = Math.max(240, rect.width - padX);
      const availH = Math.max(240, rect.height - padY);
      const nextScale = Math.min(availW / dims.width, availH / dims.height, 1.05);
      scaleRef.current = nextScale;
      setScale((prev) => (Math.abs(prev - nextScale) < 0.0005 ? prev : nextScale));
      setMeasuredStageKey((prev) => (prev === currentStageKey ? prev : currentStageKey));
    };

    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dims.width, dims.height, hasStudioControls, currentStageKey]);

  const toBoardDelta = (dxScreen: number, dyScreen: number) => {
    const s = Math.max(0.1, scaleRef.current * viewZoomRef.current);
    return {
      dx: dxScreen / s,
      dy: dyScreen / s,
    };
  };

  // Compute Magnetic Snap (snaps within 7px to board center & neighbor centers)
  const computeSnappedPos = (item: BoardItem, rawX: number, rawY: number) => {
    const SNAP_THRESHOLD = 7;
    const visualH = item.type === 'image' && item.borderStyle === 'polaroid' ? item.height + 40 : item.height;
    const cx = rawX + item.width / 2;
    const cy = rawY + visualH / 2;

    const targetXs: number[] = [dims.width / 2];
    const targetYs: number[] = [dims.height / 2];
    for (const other of state.items) {
      if (other.id === item.id) continue;
      const oh = other.type === 'image' && other.borderStyle === 'polaroid' ? other.height + 40 : other.height;
      targetXs.push(other.x + other.width / 2);
      targetYs.push(other.y + oh / 2);
    }

    let snappedX = rawX;
    let snappedY = rawY;
    let guideX: number | null = null;
    let guideY: number | null = null;

    for (const tx of targetXs) {
      if (Math.abs(cx - tx) <= SNAP_THRESHOLD) {
        snappedX = Math.round(tx - item.width / 2);
        guideX = tx;
        break;
      }
    }
    for (const ty of targetYs) {
      if (Math.abs(cy - ty) <= SNAP_THRESHOLD) {
        snappedY = Math.round(ty - visualH / 2);
        guideY = ty;
        break;
      }
    }

    return { x: snappedX, y: snappedY, guideX, guideY };
  };

  // Zero-re-render 60fps Drag Item + Mobile Two-Finger Pinch & Rotate (commits ONCE on pointerup for exact Undo!)
  const startMove = (e: React.PointerEvent, item: BoardItem) => {
    if (adoptSecondTouchForPinch(e)) return;

    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'OPTION' ||
        target.tagName === 'BUTTON' ||
        target.closest('button'))
    ) {
      return;
    }

    if (warpMode && selectedId === item.id) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    e.stopPropagation();
    if (e.pointerType === 'touch') {
      if (
        document.activeElement instanceof HTMLElement &&
        (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')
      ) {
        document.activeElement.blur();
      }
      e.preventDefault();
    }

    if (selectedId !== item.id) {
      onSelect(item.id);
    }
    if (item.locked) return;

    const primaryPointerId = e.pointerId;
    const captureEl = e.currentTarget as HTMLElement | null;
    try {
      captureEl?.setPointerCapture?.(primaryPointerId);
    } catch {
      // Ignore synthetic pointer capture failures
    }

    const releaseTouchLock = e.pointerType === 'touch' ? acquireTouchScrollLock() : null;
    const el = itemElRefs.current.get(item.id);

    // Track multi-touch pointers for 2-finger pinch resize & rotate on touchscreens
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(primaryPointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 1) {
        activeTouchItemRef.current = item;
        pinchCompletedRef.current = null;
      } else if (activeTouchesRef.current.size === 2) {
        pinchCompletedRef.current = null;
        const pts = Array.from(activeTouchesRef.current.values());
        const startDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const startAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
        pinchGestureRef.current = {
          itemId: item.id,
          startDist,
          startAngle,
          origW: item.width,
          origH: item.height,
          origRot: item.rotation,
          lastX: item.x,
          lastY: item.y,
          lastW: item.width,
          lastH: item.height,
          lastRot: item.rotation,
        };
      }
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    const isPolaroid = item.type === 'image' && item.borderStyle === 'polaroid';
    let moved = false;
    let lastX = origX;
    let lastY = origY;
    let rafId = 0;

    liveTransformRef.current = {
      id: item.id,
      x: origX,
      y: origY,
      width: item.width,
      height: item.height,
      rotation: item.rotation,
    };

    const setEdgeFeedback = (hit: boolean) => {
      if (lastEdgeContactRef.current !== hit) {
        lastEdgeContactRef.current = hit;
        setEdgeContact(hit);
      }
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerType === 'touch' && activeTouchesRef.current.has(ev.pointerId)) {
        activeTouchesRef.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (activeTouchesRef.current.size === 2 && pinchGestureRef.current?.itemId === item.id) {
          const pts = Array.from(activeTouchesRef.current.values());
          const curDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
          const curAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
          const ratio = curDist / pinchGestureRef.current.startDist;
          const rawW = Math.round(pinchGestureRef.current.origW * ratio);
          const rawH = Math.round(pinchGestureRef.current.origH * ratio);
          const degDelta = ((curAngle - pinchGestureRef.current.startAngle) * 180) / Math.PI;
          const nextRot = Math.round((pinchGestureRef.current.origRot + degDelta) * 10) / 10;

          const bounded = clampItemResizeToBoard(
            { ...item, rotation: nextRot },
            rawW,
            rawH,
            dims.width,
            dims.height,
            true,
            BOARD_EDGE_PADDING
          );

          pinchGestureRef.current.lastX = bounded.x;
          pinchGestureRef.current.lastY = bounded.y;
          pinchGestureRef.current.lastW = bounded.width;
          pinchGestureRef.current.lastH = bounded.height;
          pinchGestureRef.current.lastRot = nextRot;
          moved = true;

          liveTransformRef.current = {
            id: item.id,
            x: bounded.x,
            y: bounded.y,
            width: bounded.width,
            height: bounded.height,
            rotation: nextRot,
          };

          if (el) {
            if (rafId) cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
              el.style.left = `${bounded.x}px`;
              el.style.top = `${bounded.y}px`;
              el.style.width = `${bounded.width}px`;
              el.style.height = `${isPolaroid ? bounded.height + 40 : bounded.height}px`;
              el.style.transform = `rotate(${nextRot}deg)`;
              syncLiveTransformHandles(el, item, {
                x: bounded.x,
                y: bounded.y,
                width: bounded.width,
                height: bounded.height,
                rotation: nextRot,
              });
            });
          }
          return;
        }
      }

      if (pinchGestureRef.current || pinchCompletedRef.current === item.id) return;
      if (ev.pointerId !== primaryPointerId) return;

      const { dx, dy } = toBoardDelta(ev.clientX - startX, ev.clientY - startY);
      if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) moved = true;
      const snapped = computeSnappedPos(item, Math.round(origX + dx), Math.round(origY + dy));
      const clamped = clampItemToBoardBounds(
        { ...item, x: snapped.x, y: snapped.y },
        dims.width,
        dims.height,
        BOARD_EDGE_PADDING
      );
      lastX = clamped.x;
      lastY = clamped.y;

      liveTransformRef.current = {
        id: item.id,
        x: lastX,
        y: lastY,
        width: item.width,
        height: item.height,
        rotation: item.rotation,
      };

      setEdgeFeedback(clamped.hitEdge);

      const nextGuideX = clamped.x === snapped.x ? snapped.guideX : null;
      const nextGuideY = clamped.y === snapped.y ? snapped.guideY : null;
      if (lastGuideRef.current.x !== nextGuideX) {
        lastGuideRef.current.x = nextGuideX;
        setSnapGuideX(nextGuideX);
      }
      if (lastGuideRef.current.y !== nextGuideY) {
        lastGuideRef.current.y = nextGuideY;
        setSnapGuideY(nextGuideY);
      }

      if (el) {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          el.style.left = `${lastX}px`;
          el.style.top = `${lastY}px`;
          syncLiveTransformHandles(el, item, {
            x: lastX,
            y: lastY,
            width: item.width,
            height: item.height,
            rotation: item.rotation,
          });
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerType === 'touch') {
        activeTouchesRef.current.delete(ev.pointerId);
        if (activeTouchesRef.current.size < 2 && pinchGestureRef.current) {
          const finalPinch = pinchGestureRef.current;
          pinchGestureRef.current = null;
          pinchCompletedRef.current = item.id;
          if (liveTransformRef.current?.id === item.id) {
            liveTransformRef.current = null;
          }
          if (moved) {
            onUpdateItem(
              item.id,
              {
                x: finalPinch.lastX,
                y: finalPinch.lastY,
                width: finalPinch.lastW,
                height: finalPinch.lastH,
                rotation: finalPinch.lastRot,
              },
              true
            );
          }
        }
      }

      if (ev.pointerId !== primaryPointerId) return;

      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      releaseTouchLock?.();
      try {
        captureEl?.releasePointerCapture?.(primaryPointerId);
      } catch {
        // Ignore if capture already released
      }

      if (liveTransformRef.current?.id === item.id) {
        liveTransformRef.current = null;
      }

      setEdgeFeedback(false);

      if (lastGuideRef.current.x !== null) {
        lastGuideRef.current.x = null;
        setSnapGuideX(null);
      }
      if (lastGuideRef.current.y !== null) {
        lastGuideRef.current.y = null;
        setSnapGuideY(null);
      }

      const wasPinched = pinchCompletedRef.current === item.id;
      if (activeTouchesRef.current.size === 0) {
        activeTouchItemRef.current = null;
        pinchCompletedRef.current = null;
      }

      if (!wasPinched && moved && (lastX !== origX || lastY !== origY)) {
        onUpdateItem(item.id, { x: lastX, y: lastY }, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Zero-re-render 60fps 4-Corner Resize Item (works seamlessly even when photos bleed past board edges!)
  const startResize = (e: React.PointerEvent, item: BoardItem, corner: ResizeCorner | NoteEdge = 'se') => {
    if (item.locked) return;
    e.stopPropagation();
    if (e.pointerType === 'touch') e.preventDefault();

    const primaryPointerId = e.pointerId;
    const captureEl = e.currentTarget as HTMLElement | null;
    try {
      captureEl?.setPointerCapture?.(primaryPointerId);
    } catch {
      // Ignore
    }
    const releaseTouchLock = e.pointerType === 'touch' ? acquireTouchScrollLock() : null;

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    const origW = item.width;
    const origH = item.height;
    const aspect = origW / Math.max(1, origH);
    const side = corner.length === 1 ? corner as NoteEdge : null;
    const horizontal = side === 'w' || side === 'e';
    const originalFont = item.fontSize ?? 28;
    const minimumHeight = side ? noteMinHeight(item) : 48;
    let nextFont = originalFont;
    const noteEl = item.type === 'text' ? itemElRefs.current.get(item.id)?.querySelector<HTMLElement>('.board-note') : null;
    const isPolaroid = item.type === 'image' && item.borderStyle === 'polaroid';
    const sx = corner === 'ne' || corner === 'se' ? 1 : -1;
    const sy = corner === 'sw' || corner === 'se' ? 1 : -1;
    const rad = (item.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const el = itemElRefs.current.get(item.id);
    let lastX = origX;
    let lastY = origY;
    let lastW = origW;
    let lastH = origH;
    let rafId = 0;

    liveTransformRef.current = {
      id: item.id,
      x: origX,
      y: origY,
      width: origW,
      height: origH,
      rotation: item.rotation,
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== primaryPointerId) return;
      const { dx, dy } = toBoardDelta(ev.clientX - startX, ev.clientY - startY);
      // Project pointer delta onto item's local rotated axes & outward corner diagonal for smooth proportional resize
      const ldx = dx * cos + dy * sin;
      const ldy = -dx * sin + dy * cos;
      const diagLenSq = origW * origW + origH * origH;
      const scaleDelta = (sx * ldx * origW + sy * ldy * origH) / Math.max(1, diagLenSq);
      const deltaW = origW * scaleDelta;
      const free = ev.shiftKey && item.type !== 'text';
      const rawW = free
        ? Math.max(68, Math.round(origW + sx * ldx))
        : Math.max(68, Math.round(origW + deltaW));
      const rawH = free
        ? Math.max(48, Math.round(origH + sy * ldy))
        : Math.max(48, Math.round(rawW / aspect));

      const bounded = side
        ? resizeNoteEdge(item, side, horizontal ? ldx : ldy, dims.width, dims.height,
            horizontal ? Math.max(68, originalFont + 36) : Math.max(48, minimumHeight))
        : clampItemResizeToBoard(item, rawW, rawH, dims.width, dims.height, !free,
            BOARD_EDGE_PADDING, corner as ResizeCorner);
      if (item.type === 'text') {
        if (!side) nextFont = Math.max(12, Math.min(72, Math.round(originalFont * bounded.width / origW)));
        if (horizontal || !side) {
          const minH = noteMinHeight({...item, width: bounded.width, fontSize: nextFont});
          if (minH > bounded.height) {
            const taller = resizeNoteEdge({...bounded,rotation:item.rotation}, 's', minH - bounded.height,
              dims.width, dims.height, 48);
            if (taller.height < minH && bounded.width < origW) return;
            Object.assign(bounded, taller);
          }
        }
      }
      lastX = bounded.x;
      lastY = bounded.y;
      lastW = bounded.width;
      lastH = bounded.height;

      liveTransformRef.current = {
        id: item.id,
        x: lastX,
        y: lastY,
        width: lastW,
        height: lastH,
        rotation: item.rotation,
      };

      const hit = !side && (bounded.width < rawW - 1 || bounded.height < rawH - 1);
      if (lastEdgeContactRef.current !== hit) {
        lastEdgeContactRef.current = hit;
        setEdgeContact(hit);
      }

      if (el) {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          if (noteEl) noteEl.style.fontSize = nextFont + 'px';
          el.style.left = `${lastX}px`;
          el.style.top = `${lastY}px`;
          el.style.width = `${lastW}px`;
          el.style.height = `${isPolaroid ? lastH + 40 : lastH}px`;
          syncLiveTransformHandles(el, item, {
            x: lastX,
            y: lastY,
            width: lastW,
            height: lastH,
            rotation: item.rotation,
          });
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== primaryPointerId) return;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      releaseTouchLock?.();
      try {
        captureEl?.releasePointerCapture?.(primaryPointerId);
      } catch {
        // Ignore
      }
      if (liveTransformRef.current?.id === item.id) {
        liveTransformRef.current = null;
      }
      if (lastEdgeContactRef.current) {
        lastEdgeContactRef.current = false;
        setEdgeContact(false);
      }
      if (lastW !== origW || lastH !== origH || lastX !== origX || lastY !== origY) {
        onUpdateItem(item.id, { x: lastX, y: lastY, width: lastW, height: lastH,
          ...(item.type === 'text' && !side ? {fontSize:nextFont} : {}) }, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Zero-re-render 60fps Rotate Item with 90-degree snap + automatic inward edge clamping
  const startRotate = (e: React.PointerEvent, item: BoardItem) => {
    if (item.locked) return;
    e.stopPropagation();
    if (e.pointerType === 'touch') e.preventDefault();
    const stageRect = stageRef.current?.getBoundingClientRect();
    if (!stageRect) return;

    const primaryPointerId = e.pointerId;
    const captureEl = e.currentTarget as HTMLElement | null;
    try {
      captureEl?.setPointerCapture?.(primaryPointerId);
    } catch {
      // Ignore
    }
    const releaseTouchLock = e.pointerType === 'touch' ? acquireTouchScrollLock() : null;

    const visualH = item.type === 'image' && item.borderStyle === 'polaroid' ? item.height + 40 : item.height;
    const activeScale = scaleRef.current * viewZoomRef.current;
    const centerX = stageRect.left + (item.x + item.width / 2) * activeScale;
    const centerY = stageRect.top + (item.y + visualH / 2) * activeScale;
    const startAngle = Math.atan2(e.clientY - centerY, e.clientX - centerX);
    const origRot = item.rotation;
    const el = itemElRefs.current.get(item.id);
    let lastRot = origRot;
    let lastX = item.x;
    let lastY = item.y;
    let rafId = 0;

    liveTransformRef.current = {
      id: item.id,
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
      rotation: origRot,
    };

    const computeSnappedRot = (ev: PointerEvent) => {
      const currAngle = Math.atan2(ev.clientY - centerY, ev.clientX - centerX);
      let deg = origRot + ((currAngle - startAngle) * 180) / Math.PI;
      const mod90 = ((deg % 90) + 90) % 90;
      if (mod90 < 2.2 || mod90 > 87.8) {
        deg = Math.round(deg / 90) * 90;
      }
      return Math.round(deg * 10) / 10;
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== primaryPointerId) return;
      lastRot = computeSnappedRot(ev);
      const clamped = clampItemToBoardBounds(
        { ...item, rotation: lastRot },
        dims.width,
        dims.height,
        BOARD_EDGE_PADDING
      );
      lastX = clamped.x;
      lastY = clamped.y;
      liveTransformRef.current = {
        id: item.id,
        x: lastX,
        y: lastY,
        width: item.width,
        height: item.height,
        rotation: lastRot,
      };
      if (el) {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          el.style.left = `${lastX}px`;
          el.style.top = `${lastY}px`;
          el.style.transform = `rotate(${lastRot}deg)`;
          syncLiveTransformHandles(el, item, {
            x: lastX,
            y: lastY,
            width: item.width,
            height: item.height,
            rotation: lastRot,
          });
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== primaryPointerId) return;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      releaseTouchLock?.();
      try {
        captureEl?.releasePointerCapture?.(primaryPointerId);
      } catch {
        // Ignore
      }
      if (liveTransformRef.current?.id === item.id) {
        liveTransformRef.current = null;
      }
      const finalRot = computeSnappedRot(ev);
      const finalPos = clampItemToBoardBounds(
        { ...item, rotation: finalRot },
        dims.width,
        dims.height,
        BOARD_EDGE_PADDING
      );
      if (finalRot !== origRot || finalPos.x !== item.x || finalPos.y !== item.y) {
        onUpdateItem(item.id, { x: finalPos.x, y: finalPos.y, rotation: finalRot }, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Free 4-Corner Perspective / Shape Warping clamped strictly inside the physical board frame
  const startCornerWarp = (e: React.PointerEvent, item: BoardItem, cornerIndex: 0 | 1 | 2 | 3) => {
    if (item.locked) return;
    e.stopPropagation();
    if (e.pointerType === 'touch') e.preventDefault();

    const primaryPointerId = e.pointerId;
    const captureEl = e.currentTarget as HTMLElement | null;
    try {
      captureEl?.setPointerCapture?.(primaryPointerId);
    } catch {
      // Ignore
    }
    const releaseTouchLock = e.pointerType === 'touch' ? acquireTouchScrollLock() : null;

    const startX = e.clientX;
    const startY = e.clientY;
    const origCorners = item.corners.map((p) => ({ ...p })) as QuadCorners;
    const origCorner = { ...origCorners[cornerIndex] };
    const rad = (-item.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const visualH = item.type === 'image' && item.borderStyle === 'polaroid' ? item.height + 40 : item.height;
    let latestCorners: QuadCorners = origCorners;
    let moved = false;
    let warpRafId = 0;

    const calcCorners = (ev: PointerEvent): QuadCorners => {
      const { dx, dy } = toBoardDelta(ev.clientX - startX, ev.clientY - startY);
      const localDx = dx * cos - dy * sin;
      const localDy = dx * sin + dy * cos;
      const rawNx = origCorner.x + localDx / item.width;
      const rawNy = origCorner.y + localDy / visualH;
      const safePt = clampWarpCornerToBoard(
        item,
        rawNx,
        rawNy,
        dims.width,
        dims.height,
        BOARD_EDGE_PADDING
      );
      const next: QuadCorners = [
        { ...origCorners[0] },
        { ...origCorners[1] },
        { ...origCorners[2] },
        { ...origCorners[3] },
      ];
      next[cornerIndex] = safePt;
      return next;
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== primaryPointerId) return;
      moved = true;
      latestCorners = calcCorners(ev);
      if (!warpRafId) {
        warpRafId = requestAnimationFrame(() => {
          warpRafId = 0;
          setWarpDraft({ id: item.id, corners: latestCorners });
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== primaryPointerId) return;
      if (warpRafId) {
        cancelAnimationFrame(warpRafId);
        warpRafId = 0;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      releaseTouchLock?.();
      try {
        captureEl?.releasePointerCapture?.(primaryPointerId);
      } catch {
        // Ignore
      }
      setWarpDraft(null);
      if (moved) {
        onUpdateItem(item.id, { corners: calcCorners(ev) }, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDraggingFile(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFiles(e.dataTransfer.files);
    }
  };

  const sortedItems = useMemo(
    () => [...state.items].sort((a, b) => a.zIndex - b.zIndex),
    [state.items]
  );
  const maxItemZ = useMemo(
    () => sortedItems.reduce((m, it) => Math.max(m, it.zIndex || 1), 1),
    [sortedItems]
  );

  // Sample exact pixels behind the bottom-right MINE signature so it stays crisp over dark, light, or busy photos
  const sigBox = useMemo(() => getSignatureBox(dims.width, dims.height), [dims.width, dims.height]);
  const topSigOverlap = useMemo(
    () => findTopOverlappingItem(state.items, sigBox),
    [state.items, sigBox]
  );

  const defaultSigStyle = useMemo<AdaptiveSignatureStyle>(() => {
    const customRgb = state.customBgColor ? parseHexRgb(state.customBgColor) : null;
    const baseLum = customRgb
      ? computeRelativeLuminance(customRgb[0], customRgb[1], customRgb[2])
      : theme.isDark
      ? 0.14
      : 0.92;
    return pickSignaturePalette({
      meanLuminance: baseLum,
      contrastSpread: 0,
      hasOverlap: Boolean(topSigOverlap),
      hasCustomBg: Boolean(state.customBgColor || state.customBgImage),
      fallbackInk: theme.inkColor,
    });
  }, [state.customBgColor, state.customBgImage, theme.isDark, theme.inkColor, topSigOverlap]);

  const [sampledSigStyle, setSampledSigStyle] = useState<{
    key: string;
    style: AdaptiveSignatureStyle;
  } | null>(null);

  const sigSampleKey = topSigOverlap
    ? `item:${topSigOverlap.id}:${Math.round(topSigOverlap.x)}:${Math.round(topSigOverlap.y)}:${Math.round(topSigOverlap.width)}:${Math.round(topSigOverlap.height)}:${Math.round(topSigOverlap.rotation)}:${topSigOverlap.borderStyle}:${topSigOverlap.flipX ? 1 : 0}:${topSigOverlap.textBg || ''}:${topSigOverlap.textBgColor}:${topSigOverlap.textBgOpacity}:${topSigOverlap.src?.length || 0}:${topSigOverlap.src?.slice(0, 64) || ''}:${topSigOverlap.src?.slice(-24) || ''}:${dims.width}x${dims.height}`
    : state.customBgImage
    ? `bgimg:${state.customBgImage.length}:${state.customBgImage.slice(0, 64)}:${state.customBgImage.slice(-24)}:${dims.width}x${dims.height}`
    : '';

  useEffect(() => {
    if (state.showSignature === false || !sigSampleKey) return;
    let cancelled = false;

    const sampleSurface = async () => {
      try {
        if (topSigOverlap) {
          if (topSigOverlap.type === 'text') {
            const textLum = notePaint(topSigOverlap, theme.canvasBg, theme.inkColor).luminance;
            if (!cancelled) {
              setSampledSigStyle({
                key: sigSampleKey,
                style: pickSignaturePalette({
                  meanLuminance: textLum,
                  contrastSpread: 0.05,
                  hasOverlap: true,
                  fallbackInk: theme.inkColor,
                }),
              });
            }
            return;
          }

          if (topSigOverlap.type === 'image' && topSigOverlap.src) {
            const sigMidY = sigBox.y + sigBox.height / 2;
            if (
              topSigOverlap.borderStyle === 'polaroid' &&
              sigMidY > topSigOverlap.y + topSigOverlap.height
            ) {
              if (!cancelled) {
                setSampledSigStyle({
                  key: sigSampleKey,
                  style: pickSignaturePalette({
                    meanLuminance: 0.95,
                    contrastSpread: 0.02,
                    hasOverlap: true,
                    fallbackInk: theme.inkColor,
                  }),
                });
              }
              return;
            }

            const img = await loadImage(topSigOverlap.src);
            if (cancelled) return;
            const sampleW = 32;
            const sampleH = 12;
            const off = document.createElement('canvas');
            off.width = sampleW;
            off.height = sampleH;
            const octx = off.getContext('2d', { willReadFrequently: true });
            if (!octx) return;

            const ix0 = Math.max(0, Math.min(1, (sigBox.x - topSigOverlap.x) / Math.max(1, topSigOverlap.width)));
            const ix1 = Math.max(
              ix0 + 0.04,
              Math.min(1, (sigBox.x + sigBox.width - topSigOverlap.x) / Math.max(1, topSigOverlap.width))
            );
            const iy0 = Math.max(0, Math.min(1, (sigBox.y - topSigOverlap.y) / Math.max(1, topSigOverlap.height)));
            const iy1 = Math.max(
              iy0 + 0.04,
              Math.min(1, (sigBox.y + sigBox.height - topSigOverlap.y) / Math.max(1, topSigOverlap.height))
            );
            const natW = img.naturalWidth || img.width || 1;
            const natH = img.naturalHeight || img.height || 1;
            const sx = (topSigOverlap.flipX ? 1 - ix1 : ix0) * natW;
            const sy = iy0 * natH;
            const sw = Math.max(1, (ix1 - ix0) * natW);
            const sh = Math.max(1, (iy1 - iy0) * natH);

            octx.drawImage(img, sx, sy, sw, sh, 0, 0, sampleW, sampleH);
            const stats = analyzeRgbaBuffer(octx.getImageData(0, 0, sampleW, sampleH).data);
            off.width = 0;
            off.height = 0;

            if (!cancelled && stats.opaqueRatio > 0.15) {
              setSampledSigStyle({
                key: sigSampleKey,
                style: pickSignaturePalette({
                  meanLuminance: stats.meanLuminance,
                  contrastSpread: stats.contrastSpread,
                  hasOverlap: true,
                  fallbackInk: theme.inkColor,
                }),
              });
            }
            return;
          }
        }

        if (state.customBgImage) {
          const img = await loadImage(state.customBgImage);
          if (cancelled) return;
          const sampleW = 32;
          const sampleH = 12;
          const off = document.createElement('canvas');
          off.width = sampleW;
          off.height = sampleH;
          const octx = off.getContext('2d', { willReadFrequently: true });
          if (!octx) return;

          const natW = img.naturalWidth || img.width || 1;
          const natH = img.naturalHeight || img.height || 1;
          const sx = (sigBox.x / Math.max(1, dims.width)) * natW;
          const sy = (sigBox.y / Math.max(1, dims.height)) * natH;
          const sw = Math.max(1, (sigBox.width / Math.max(1, dims.width)) * natW);
          const sh = Math.max(1, (sigBox.height / Math.max(1, dims.height)) * natH);

          octx.drawImage(img, sx, sy, sw, sh, 0, 0, sampleW, sampleH);
          const stats = analyzeRgbaBuffer(octx.getImageData(0, 0, sampleW, sampleH).data);
          off.width = 0;
          off.height = 0;

          if (!cancelled) {
            setSampledSigStyle({
              key: sigSampleKey,
              style: pickSignaturePalette({
                meanLuminance: stats.meanLuminance,
                contrastSpread: Math.max(0.15, stats.contrastSpread),
                hasOverlap: false,
                hasCustomBg: true,
                fallbackInk: theme.inkColor,
              }),
            });
          }
        }
      } catch {
        // Keep graceful default palette if an image fails to sample
      }
    };

    void sampleSurface();
    return () => {
      cancelled = true;
    };
  }, [sigSampleKey, state.showSignature, state.customBgImage, topSigOverlap, sigBox, dims.width, dims.height, theme.isDark, theme.canvasBg, theme.inkColor]);

  const signatureStyle: AdaptiveSignatureStyle =
    sigSampleKey && sampledSigStyle?.key === sigSampleKey
      ? sampledSigStyle.style
      : defaultSigStyle;

  const mobileFlippedItem =
    isCompactScale && flippedId
      ? state.items.find((i) => i.id === flippedId && i.type === 'image') || null
      : null;
  const mobileFlippedItemId = mobileFlippedItem?.id ?? null;
  const [mobileFlipViewport, setMobileFlipViewport] = useState<{
    top: number;
    height: number;
    keyboardOpen: boolean;
  } | null>(null);

  useEffect(() => {
    if (!mobileFlippedItemId) {
      setMobileFlipViewport(null);
      return;
    }
    const timers: number[] = [];
    const syncViewport = () => {
      if (typeof window === 'undefined') return;
      const vv = window.visualViewport;
      if (!vv) {
        setMobileFlipViewport(null);
        return;
      }
      const nextTop = Math.max(0, Math.round(vv.offsetTop));
      const nextHeight = Math.max(220, Math.round(vv.height));
      const keyboardOpen = window.innerHeight - vv.height > 120;
      setMobileFlipViewport((prev) =>
        prev &&
        prev.top === nextTop &&
        prev.height === nextHeight &&
        prev.keyboardOpen === keyboardOpen
          ? prev
          : { top: nextTop, height: nextHeight, keyboardOpen }
      );
    };
    const scheduleSettleSync = () => {
      syncViewport();
      timers.push(window.setTimeout(syncViewport, 120));
      timers.push(window.setTimeout(syncViewport, 320));
    };

    syncViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport);
    vv?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    const sheetEl = mobileFlipSheetRef.current;
    sheetEl?.addEventListener('focusin', scheduleSettleSync);
    sheetEl?.addEventListener('focusout', scheduleSettleSync);

    return () => {
      vv?.removeEventListener('resize', syncViewport);
      vv?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
      sheetEl?.removeEventListener('focusin', scheduleSettleSync);
      sheetEl?.removeEventListener('focusout', scheduleSettleSync);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [mobileFlippedItemId]);

  useFocusTrap(mobileFlipSheetRef, Boolean(mobileFlippedItem));

  return (
    <div
      ref={viewportRef}
      className={`studio-viewport ${viewZoom > 1.02 ? 'is-zoomed' : ''} ${hasStudioControls ? 'has-studio-controls' : ''}`}
      onPointerDown={handleViewportPointerDown}
      onPointerMove={handleViewportPointerMove}
      onPointerUp={handleViewportPointerEnd}
      onPointerCancel={handleViewportPointerEnd}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div
        className="studio-stage-pan-layer"
        style={{
          width: dims.width * scale,
          height: dims.height * scale,
          position: 'relative',
          flexShrink: 0,
          transform: `translate(${viewPan.x}px, ${viewPan.y}px) scale(${viewZoom})`,
          transformOrigin: 'center center',
        }}
      >
        <div
          ref={stageRef}
          id="vision-board-stage"
          className={`board-stage-frame ${state.customBgColor ? '' : `board-texture-${theme.texture}`} ${edgeContact ? 'edge-contact' : ''}`}
          style={
            {
              width: dims.width,
              height: dims.height,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              color: theme.inkColor,
              backgroundColor: state.customBgColor || undefined,
              opacity: isStageReady ? 1 : 0,
              visibility: isStageReady ? 'visible' : 'hidden',
              transition: isStageReady
                ? 'opacity 110ms ease, background-color var(--transition-smooth), box-shadow var(--transition-smooth)'
                : 'none',
              '--board-scale': scale * viewZoom,
            } as React.CSSProperties
          }
        >
          {/* Optional Custom Wallpaper Background Photo */}
          {state.customBgImage && (
            <img
              src={state.customBgImage}
              alt=""
              className="board-custom-bg-img"
              draggable={false}
              aria-hidden="true"
            />
          )}

          {/* Magnetic Snap Alignment Guides */}
          {snapGuideX !== null && (
            <div className="snap-guide-v" style={{ left: snapGuideX }} aria-hidden="true" />
          )}
          {snapGuideY !== null && (
            <div className="snap-guide-h" style={{ top: snapGuideY }} aria-hidden="true" />
          )}

          {/* Lock Screen Clock Safe-Zone Guide (Phone 9:16) */}
          {state.ratioId === 'phone' && state.showClockSafeZone && (
            <div className="clock-safe-guide" style={{ color: theme.inkColor }}>
              <div className="clock-safe-date">
                {`MINE · ${getBoardPeriodLabel(state)}`}
              </div>
              <div className="clock-safe-time">09:41</div>
            </div>
          )}

          {/* Personal Mantra sits cleanly at bottom-left — directly click-to-edit inline */}
          {(state.personalMantra || editingMantra) && (() => {
            const customBgRgb = state.customBgColor ? parseHexRgb(state.customBgColor) : null;
            const isDarkBoardSurface = customBgRgb
              ? computeRelativeLuminance(customBgRgb[0], customBgRgb[1], customBgRgb[2]) < 0.45
              : theme.isDark;
            const mantraTriggerColor = customBgRgb
              ? isDarkBoardSurface
                ? 'rgba(250, 246, 238, 0.86)'
                : 'rgba(28, 25, 23, 0.72)'
              : theme.mutedInk;

            return (
              <div
                id="board-mantra-bar"
                className={`board-mantra-bar ${isDarkBoardSurface ? 'is-dark-surface' : ''} ${editingMantra ? 'is-editing' : ''} ${onUpdatePersonalMantra ? 'is-editable' : ''}`}
                style={{ color: mantraTriggerColor }}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                {editingMantra ? (
                  <div className="board-mantra-editor">
                    <input
                      id="board-mantra-input"
                      type="text"
                      className="board-mantra-input"
                      value={mantraDraft}
                      maxLength={120}
                      autoFocus
                      placeholder={
                        lang === 'tr' ? 'Kişisel mantranı yaz...' : 'Write your personal mantra...'
                      }
                      onChange={(e) => setMantraDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          onUpdatePersonalMantra?.(mantraDraft);
                          setEditingMantra(false);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setEditingMantra(false);
                        }
                      }}
                      onBlur={() => {
                        onUpdatePersonalMantra?.(mantraDraft);
                        setEditingMantra(false);
                      }}
                      aria-label={lang === 'tr' ? 'Kişisel mantra düzenle' : 'Edit personal mantra'}
                    />
                    <button
                      id="btn-clear-mantra"
                      type="button"
                      className="board-mantra-clear"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onUpdatePersonalMantra?.(undefined);
                        setMantraDraft('');
                        setEditingMantra(false);
                      }}
                      title={lang === 'tr' ? 'Pano Cümleni Kaldır' : 'Remove Board Mantra'}
                      aria-label={lang === 'tr' ? 'Pano Cümleni Kaldır' : 'Remove Board Mantra'}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <button
                    id="btn-edit-mantra"
                    type="button"
                    className="board-mantra-trigger"
                    style={{ color: mantraTriggerColor }}
                    title={
                      lang === 'tr'
                        ? 'Düzenlemek için tıkla'
                        : 'Click to edit personal mantra'
                    }
                    onClick={() => {
                      if (!onUpdatePersonalMantra) return;
                      setMantraDraft(state.personalMantra || '');
                      setEditingMantra(true);
                    }}
                  >
                    <span>“{state.personalMantra}”</span>
                    {onUpdatePersonalMantra && (
                      <Pencil size={12} className="board-mantra-pencil" aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
            );
          })()}

          {/* Render All Vision Board Items */}
          {sortedItems.map((item) => {
            const isSelected = selectedId === item.id;
            const isFlipped = !isCompactScale && flippedId === item.id && item.type === 'image';
            const activeCorners = warpDraft?.id === item.id ? warpDraft.corners : item.corners;
            const itemWarped = item.type === 'image' && isWarped(activeCorners);
            const showWarpHandles = isSelected && warpMode && item.type === 'image' && !item.locked && !isFlipped;
            const tapePalette = getTapeColors(item.tapeColor);
            const hasClipShape = Boolean(item.clipShape && item.clipShape !== 'none');
            const clipCssStyle =
              item.type === 'image' && hasClipShape && !itemWarped
                ? getClipShapeCssStyle(item.clipShape, item.id)
                : {};
            const useCoverFit = item.type === 'image' ? shouldUseCoverFit(item) : false;

            const frameClass =
              item.type === 'image' && !itemWarped
                ? item.borderStyle === 'minimal'
                  ? 'item-frame-minimal'
                  : item.borderStyle === 'polaroid'
                  ? 'item-frame-polaroid'
                  : ''
                : '';

            const visualHeight = item.type === 'image' && item.borderStyle === 'polaroid' ? item.height + 40 : item.height;
            const warpSvgPad = showWarpHandles ? getWarpPad(item.width, visualHeight) : 120;

            const effectClass =
              item.borderStyle === 'sticker' && !itemWarped
                ? 'item-sticker-border'
                : hasClipShape && item.borderStyle === 'none' && !itemWarped
                ? item.shadow
                  ? 'item-clip-shaped'
                  : ''
                : item.shadow || (item.borderStyle === 'sticker' && itemWarped)
                ? 'item-shadow-on'
                : '';

            // Dynamic corner-tracked tape/pin anchors matching warped quad boundaries 1:1
            const deco =
              item.type === 'image'
                ? computeDecorationTransforms(activeCorners, item.width, visualHeight)
                : null;

            // Smart edge-clamping synchronized 1:1 with rendered .flip-card-back dimensions (Desktop 3D flip)
            const backW = Math.min(dims.width - 32, Math.max(item.width, 304));
            const backH = Math.min(dims.height - 32, Math.max(visualHeight, 348));
            let renderLeft = item.x;
            let renderTop = item.y;
            if (isFlipped) {
              const pad = 16;
              const rawCx = item.x + item.width / 2;
              const rawCy = item.y + visualHeight / 2;
              const minCx = Math.min(dims.width / 2, backW / 2 + pad);
              const maxCx = Math.max(dims.width / 2, dims.width - backW / 2 - pad);
              const minCy = Math.min(dims.height / 2, backH / 2 + pad);
              const maxCy = Math.max(dims.height / 2, dims.height - backH / 2 - pad);
              const clampedCx = Math.max(minCx, Math.min(maxCx, rawCx));
              const clampedCy = Math.max(minCy, Math.min(maxCy, rawCy));
              renderLeft = Math.round(clampedCx - item.width / 2);
              renderTop = Math.round(clampedCy - visualHeight / 2);
            }

            const paint = item.type === 'text' ? notePaint(item, theme.canvasBg, theme.inkColor) : null;
            const textFontSpec = item.type === 'text' ? getTextFontSpec(item.fontFamily) : null;
            const currentCaptionValue =
              captionDraft?.id === item.id ? captionDraft.value : item.caption || '';
            const availCaptionPx = Math.max(80, item.width - 14);
            const estCaptionNeedPx = Math.max(1, currentCaptionValue.length) * 8.1;
            const autoCaptionFontPx =
              estCaptionNeedPx > availCaptionPx
                ? Math.max(13, +(17.5 * (availCaptionPx / estCaptionNeedPx)).toFixed(1))
                : 17.5;
            const activeBack = getActiveBackValues(item);
            const isBrokenImg = Boolean(item.src && brokenImgSrcs[item.id] === item.src);
            const isTemporarilyElevated =
              isSelected && !item.locked && !isFlipped && peekRealDepthId !== item.id;
            const renderZIndex = isFlipped
              ? Math.min(950, Math.max(500, maxItemZ + 20))
              : isTemporarilyElevated
              ? Math.min(900, Math.max(490, maxItemZ + 10))
              : (item.zIndex || 1) + 4;

            return (
              <div
                key={item.id}
                ref={(node) => {
                  if (node) itemElRefs.current.set(item.id, node);
                  else itemElRefs.current.delete(item.id);
                }}
                id={`board-item-${item.id}`}
                data-item-id={item.id}
                data-clip-shape={item.clipShape || 'none'}
                data-elevated={isTemporarilyElevated ? 'true' : undefined}
                className={`board-item ${isSelected ? 'selected' : ''} ${showWarpHandles ? 'warp-active' : ''} ${item.locked ? 'locked' : ''} ${isFlipped ? 'is-flipped-item' : ''}`}
                style={{
                  left: renderLeft,
                  top: renderTop,
                  width: item.width,
                  height: visualHeight,
                  transform: `rotate(${isFlipped ? 0 : item.rotation}deg)`,
                  zIndex: renderZIndex,
                }}
                onPointerDown={(e) => startMove(e, item)}
                onContextMenu={(e) => {
                  const target = e.target as HTMLElement | null;
                  if (
                    target &&
                    (target.tagName === 'INPUT' ||
                      target.tagName === 'TEXTAREA' ||
                      target.tagName === 'SELECT')
                  ) {
                    return;
                  }
                  e.preventDefault();
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (item.locked) return;
                  if (item.type === 'image') {
                    onToggleFlipCard(flippedId === item.id ? null : item.id);
                  } else {
                    onDoubleClickItem(item);
                  }
                }}
              >
                {/* Decorative Washi Tape (6 Colors) / Push Pin dynamically tracking warped corners */}
                {!isFlipped && deco && item.type === 'image' && item.decoration === 'tape-top' && (
                  <div
                    className="deco-tape-top"
                    style={{
                      left: deco.topTape.x,
                      top: deco.topTape.y,
                      transform: `translate(-50%, -50%) rotate(${deco.topTape.angleDeg}deg)`,
                      background: tapePalette.fill,
                      borderColor: tapePalette.border,
                    }}
                  />
                )}
                {!isFlipped && deco && item.type === 'image' && item.decoration === 'tape-corners' && (
                  <>
                    <div
                      className="deco-tape-left"
                      style={{
                        left: deco.leftTape.x,
                        top: deco.leftTape.y,
                        transform: `translate(-50%, -50%) rotate(${deco.leftTape.angleDeg}deg)`,
                        background: tapePalette.fill,
                        borderColor: tapePalette.border,
                      }}
                    />
                    <div
                      className="deco-tape-right"
                      style={{
                        left: deco.rightTape.x,
                        top: deco.rightTape.y,
                        transform: `translate(-50%, -50%) rotate(${deco.rightTape.angleDeg}deg)`,
                        background: tapePalette.fill,
                        borderColor: tapePalette.border,
                      }}
                    />
                  </>
                )}
                {!isFlipped && deco && item.type === 'image' && item.decoration === 'pin' && (
                  <div
                    className="deco-pin"
                    style={{
                      left: deco.pin.x,
                      top: deco.pin.y,
                      transform: 'translate(-50%, -50%)',
                    }}
                  />
                )}

                {/* Image Item with 3D Flip-the-Photo Backside (Desktop) */}
                {item.type === 'image' && item.src && (
                  <div className={`flip-card-scene ${isFlipped ? 'is-flipped' : ''}`}>
                    <div className="flip-card-inner">
                      {/* Front Face */}
                      <div
                        className={`flip-card-front ${frameClass} ${effectClass}`}
                        style={{ opacity: item.opacity ?? 1 }}
                      >
                        {isBrokenImg ? (
                          <div className="broken-img-placeholder">
                            <ImageOff size={22} strokeWidth={1.6} />
                          </div>
                        ) : itemWarped ? (
                          <WarpedImageCanvas
                            src={item.src}
                            width={item.width}
                            height={item.height}
                            corners={activeCorners}
                            borderStyle={item.borderStyle}
                            clipShape={item.clipShape}
                            clipSeed={item.id}
                            coverFit={useCoverFit}
                            caption={currentCaptionValue}
                            flipX={item.flipX}
                            warmHarmony={item.warmHarmony}
                            cssFilter={resolveItemCssFilter(state.boardFilter, item.warmHarmony, item.isSticker)}
                          />
                        ) : (
                          <img
                            src={item.src}
                            alt={item.goalTitle || 'Vision item'}
                            crossOrigin={/^https?:\/\//i.test(item.src) ? 'anonymous' : undefined}
                            draggable={false}
                            onError={() => {
                              const failedSrc = item.src;
                              if (failedSrc) {
                                setBrokenImgSrcs((prev) => ({ ...prev, [item.id]: failedSrc }));
                              }
                            }}
                            style={{
                              width: '100%',
                              height: '100%',
                              objectFit: useCoverFit ? 'cover' : item.isSticker ? 'contain' : 'fill',
                              objectPosition: 'center center',
                              display: 'block',
                              transform: item.flipX ? 'scaleX(-1)' : undefined,
                              filter: resolveItemCssFilter(state.boardFilter, item.warmHarmony, item.isSticker),
                              borderRadius: item.borderStyle === 'none' ? 2 : 1,
                              ...clipCssStyle,
                            }}
                          />
                        )}

                        {/* Directly click-to-edit Polaroid caption strip (auto-fits text width & locked until selected so mobile dragging never pops up the keyboard!) */}
                        {item.borderStyle === 'polaroid' && !itemWarped && !isFlipped && (
                          <input
                            id={`polaroid-caption-input-${item.id}`}
                            type="text"
                            className={`polaroid-caption-input ${isSelected ? 'is-selected' : ''}`}
                            style={{
                              pointerEvents: isSelected ? 'auto' : 'none',
                              fontSize: `${autoCaptionFontPx}px`,
                            }}
                            tabIndex={isSelected ? 0 : -1}
                            value={currentCaptionValue}
                            placeholder={isSelected ? t(lang, 'polaroidInlinePlaceholder') : ''}
                            maxLength={48}
                            readOnly={Boolean(item.locked)}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onSelect(item.id);
                            }}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onFocus={() => setCaptionDraft({ id: item.id, value: item.caption || '' })}
                            onChange={(e) => setCaptionDraft({ id: item.id, value: e.target.value })}
                            onBlur={() => {
                              if (captionDraft?.id === item.id && captionDraft.value !== (item.caption || '')) {
                                onUpdateItem(item.id, { caption: captionDraft.value }, true);
                              }
                              setCaptionDraft(null);
                            }}
                            aria-label={t(lang, 'polaroidCaptionBtn')}
                          />
                        )}
                      </div>

                      {/* Desktop 3D Cream Paper Backside (inert + aria-hidden when unflipped so off-face controls never hijack Tab focus!) */}
                      <div
                        className="flip-card-back"
                        id={`flip-back-${item.id}`}
                        style={{ width: backW, height: backH }}
                        aria-hidden={!isFlipped}
                        inert={!isFlipped || undefined}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <div className="flip-back-head">
                          <span>
                            {isV2Planner
                              ? item.goalState === 'active' && activeBack.selectedMonth
                                ? `${months[(activeBack.selectedMonth - 1) % 12]} ${state.year}`
                                : activeBack.title.trim()
                                ? lang === 'tr'
                                  ? `HAYAL · ${getBoardPeriodLabel(state)}`
                                  : `DREAM · ${getBoardPeriodLabel(state)}`
                                : lang === 'tr'
                                ? `İLHAM · ${getBoardPeriodLabel(state)}`
                                : `INSPIRATION · ${getBoardPeriodLabel(state)}`
                              : activeBack.title.trim()
                              ? `${months[(activeBack.month - 1) % 12]} ${getBoardPeriodLabel(state)}`
                              : lang === 'tr'
                              ? `HAYAL · ${getBoardPeriodLabel(state)}`
                              : `DREAM · ${getBoardPeriodLabel(state)}`}
                          </span>
                          <button
                            type="button"
                            className="flip-back-close"
                            onClick={() => {
                              commitBackDraft(item);
                              onToggleFlipCard(null);
                            }}
                          >
                            {t(lang, 'flipFrontBtn')}
                          </button>
                        </div>

                        <input
                          id={`flip-back-title-${item.id}`}
                          type="text"
                          className="flip-back-title-input"
                          placeholder={t(lang, 'goalTitlePlaceholderShort')}
                          value={activeBack.title}
                          onChange={(e) => handleBackTitleChange(item, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitBackDraft(item);
                              (e.currentTarget as HTMLInputElement).blur();
                            }
                          }}
                          onBlur={() => commitBackDraft(item)}
                        />

                        <div className="flip-back-meta-row">
                          <select
                            id={`flip-back-month-${item.id}`}
                            className="flip-back-select"
                            value={isV2Planner ? activeBack.selectedMonth ?? '' : activeBack.month}
                            onChange={(e) => handleBackMonthChange(item, Number(e.target.value))}
                            aria-label={t(lang, 'goalMonthLabel')}
                          >
                            {isV2Planner && item.goalState !== 'active' && (
                              <option value="">
                                {lang === 'tr'
                                  ? `Ay seç (öneri: ${months[(activeBack.suggestedMonth - 1) % 12]})`
                                  : `Pick month (sugg: ${months[(activeBack.suggestedMonth - 1) % 12]})`}
                              </option>
                            )}
                            {months.map((mName, mIdx) => (
                              <option key={mName} value={mIdx + 1}>
                                {mName}
                              </option>
                            ))}
                          </select>

                          <select
                            id={`flip-back-cat-${item.id}`}
                            className="flip-back-select"
                            value={activeBack.category}
                            onChange={(e) =>
                              handleBackCategoryChange(item, e.target.value as GoalCategory)
                            }
                            aria-label={t(lang, 'goalCategoryLabel')}
                          >
                            {(Object.keys(CATEGORY_LABELS) as GoalCategory[]).map((catKey) => (
                              <option key={catKey} value={catKey}>
                                {CATEGORY_LABELS[catKey][lang]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <textarea
                          id={`flip-back-why-${item.id}`}
                          className="flip-back-why-input"
                          placeholder={t(lang, 'flipWhyPlaceholder')}
                          value={activeBack.why}
                          onChange={(e) => handleBackWhyChange(item, e.target.value)}
                          onBlur={() => commitBackDraft(item)}
                        />

                        {renderBackPlanSection(item, activeBack, 'flip')}

                        <div className="flip-back-actions-row">
                          <button
                            type="button"
                            className={`flip-back-stamp-btn ${item.achieved ? 'stamped' : ''}`}
                            onClick={() =>
                              onUpdateItem(
                                item.id,
                                {
                                  achieved: !item.achieved,
                                  achievedDate: !item.achieved
                                    ? item.achievedDate || new Date().toISOString().slice(0, 10)
                                    : item.achievedDate,
                                },
                                true
                              )
                            }
                          >
                            <Award size={13} />
                            <span>
                              {item.achieved ? t(lang, 'achievedStamp') : t(lang, 'flipStampCta')}
                            </span>
                          </button>

                          {!item.isSticker && (
                            <button
                              type="button"
                              className="flip-back-ba-btn"
                              onClick={() => {
                                commitBackDraft(item);
                                onOpenBeforeAfter(item.id);
                              }}
                              title={t(lang, 'beforeAfterCardShortcut')}
                            >
                              <Camera size={13} />
                              <span>{item.achievedPhotoSrc ? t(lang, 'beforeAfterCardShortcut') : t(lang, 'beforeAfterAddProofMini')}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Inline caption input pill for Warped Polaroids when selected */}
                {!isFlipped && item.type === 'image' && item.borderStyle === 'polaroid' && itemWarped && isSelected && !item.locked && (
                  <input
                    id={`polaroid-caption-input-${item.id}`}
                    type="text"
                    className="polaroid-warped-caption-editor"
                    value={currentCaptionValue}
                    placeholder={t(lang, 'polaroidInlinePlaceholder')}
                    maxLength={48}
                    onPointerDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                    onFocus={() => setCaptionDraft({ id: item.id, value: item.caption || '' })}
                    onChange={(e) => setCaptionDraft({ id: item.id, value: e.target.value })}
                    onBlur={() => {
                      if (captionDraft?.id === item.id && captionDraft.value !== (item.caption || '')) {
                        onUpdateItem(item.id, { caption: captionDraft.value }, true);
                      }
                      setCaptionDraft(null);
                    }}
                    aria-label={t(lang, 'polaroidCaptionBtn')}
                  />
                )}

                {/* Text / Affirmation Item Content */}
                {item.type === 'text' && textFontSpec && paint && (
                  <div className="board-note"
                    style={{
                      width: '100%',
                      height: '100%',
                      opacity: item.opacity ?? 1,
                      padding: '12px 18px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      whiteSpace: 'pre-wrap',
                      borderRadius: 4,
                      overflowWrap: 'anywhere',
                      background: paint.background,
                      boxShadow: paint.filled ? '0 8px 20px rgba(24, 22, 18, 0.12)' : undefined,
                      color: paint.color,
                      fontFamily: textFontSpec.cssFamily,
                      fontSize: item.fontSize || 28,
                      fontWeight: Number(textFontSpec.weight),
                      letterSpacing: textFontSpec.letterSpacing,
                      lineHeight: 1.2,
                    }}
                  >
                    {item.text}
                  </div>
                )}

                {/* Self Portrait Badge */}
                {!isFlipped && item.isSelfPortrait && (
                  <div className="self-portrait-badge">{t(lang, 'selfBadge')}</div>
                )}

                {/* Achieved Stamp */}
                {!isFlipped && item.achieved && (
                  <div className="achieved-stamp-badge">{t(lang, 'achievedStamp')}</div>
                )}

                {/* Lock indicator */}
                {isSelected && item.locked && (
                  <div className="item-lock-pill" title={t(lang, 'unlockLayer')}>
                    <Lock size={11} />
                  </div>
                )}

                {/* Subtle Goal Tag Pill on Hover / Selection */}
                {!isFlipped && item.type === 'image' && item.goalTitle && !item.isSelfPortrait && !showWarpHandles && (
                  <div className="goal-dot-tag">{item.goalTitle}</div>
                )}

                {/* Canva-Grade Visible 4-Corner Transform Handles (never clipped by editorial photo bleed!) */}
                {isSelected && !showWarpHandles && !item.locked && !isFlipped && (() => {
                  const { resizeHandles, rotateHandle, edgeHandles } = computeVisibleTransformHandles(
                    item,
                    dims.width,
                    dims.height,
                    scale * viewZoom
                  );
                  return (
                    <>
                      <div
                        className={`handle-rotate handle-rotate-${rotateHandle.placement}`}
                        style={{
                          left: `${rotateHandle.lx}px`,
                          top: `${rotateHandle.ly}px`,
                        }}
                        onPointerDown={(e) => startRotate(e, item)}
                        title={t(lang, 'rotateHandleTitle')}
                      >
                        <RotateCw size={11} strokeWidth={2.2} />
                      </div>
                      {edgeHandles.map(({edge,lx,ly}) => (
                        <div key={edge} className={`handle-resize note-edge note-edge-${edge}`}
                          data-edge={edge} style={{left:lx,top:ly}} onPointerDown={e => startResize(e, item, edge)}
                          onDoubleClick={e => e.stopPropagation()}
                          title={t(lang,'resizeHandleTitle')} />
                      ))}
                      {resizeHandles.map((rh) => (
                        <div
                          key={rh.corner}
                          className={`handle-resize handle-resize-${rh.corner}`}
                          data-corner={rh.corner}
                          style={{
                            left: `${rh.lx}px`,
                            top: `${rh.ly}px`,
                          }}
                          onPointerDown={(e) => startResize(e, item, rh.corner)}
                          title={t(lang, 'resizeHandleTitle')}
                        />
                      ))}
                    </>
                  );
                })()}

                {/* Interactive 4-Corner Free Warp Handles (edge-visible even on editorial-bleed photos!) */}
                {showWarpHandles && (
                  <>
                    <svg
                      style={{
                        position: 'absolute',
                        left: -warpSvgPad,
                        top: -warpSvgPad,
                        width: item.width + warpSvgPad * 2,
                        height: visualHeight + warpSvgPad * 2,
                        pointerEvents: 'none',
                        zIndex: 25,
                      }}
                    >
                      <polygon
                        points={activeCorners
                          .map((c) => `${c.x * item.width + warpSvgPad},${c.y * visualHeight + warpSvgPad}`)
                          .join(' ')}
                        fill="none"
                        stroke="rgba(125, 103, 76, 0.85)"
                        strokeWidth="1.5"
                        strokeDasharray="5 4"
                      />
                    </svg>
                    {([0, 1, 2, 3] as const).map((idx) => {
                      const pos = computeVisibleWarpHandlePos(
                        item,
                        activeCorners[idx].x,
                        activeCorners[idx].y,
                        dims.width,
                        dims.height,
                        scale * viewZoom
                      );
                      return (
                        <div
                          key={idx}
                          id={`warp-handle-${idx}`}
                          className="warp-corner-handle"
                          style={{
                            left: `${pos.lx}px`,
                            top: `${pos.ly}px`,
                          }}
                          onPointerDown={(e) => startCornerWarp(e, item, idx)}
                        />
                      );
                    })}
                  </>
                )}
              </div>
            );
          })}

          {/* Topmost-Layer Adaptive Editorial Signature (never buried behind photos, auto-contrasts!) */}
          {state.showSignature !== false && (
            <div
              className={`board-signature ${
                signatureStyle.mode !== 'clean' ? `is-${signatureStyle.mode}` : ''
              }`}
              data-contrast-mode={signatureStyle.mode}
              style={{
                color: signatureStyle.textColor,
                backgroundColor: signatureStyle.pillBg || undefined,
                borderColor: signatureStyle.pillBorder || undefined,
                textShadow: signatureStyle.shadowColor
                  ? `0 1px 2px ${signatureStyle.shadowColor}`
                  : undefined,
              }}
            >
              <span className="board-signature-brand">MINE</span>
              <span className="board-signature-sep" aria-hidden="true">·</span>
              <span className="board-signature-sub">
                {getBoardPeriodLabel(state)}
              </span>
            </div>
          )}

          {/* Drag-and-Drop Overlay */}
          {isDraggingFile && (
            <div className="drop-overlay">
              <Upload size={28} strokeWidth={1.6} />
              <span>{t(lang, 'dropHint')}</span>
            </div>
          )}
        </div>
      </div>

      {/* Viewport-Level Native 1:1 Calm Minimalist Empty Canvas Onboarding */}
      {!isHydrating && state.items.length === 0 && (
        <div
          className="empty-board-prompt"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="empty-board-card empty-board-card--calm">
            <div className="empty-board-preview-fan" aria-hidden="true">
              <img src="./samples/villa.jpg" alt="" className="empty-fan-img empty-fan-left" />
              <img src="./samples/travel.jpg" alt="" className="empty-fan-img empty-fan-center" />
              <img src="./samples/studio.jpg" alt="" className="empty-fan-img empty-fan-right" />
            </div>

            <h1 className="empty-board-title">{t(lang, 'emptyTitle')}</h1>
            <p className="empty-board-desc">{t(lang, 'emptyDesc')}</p>

            <div className="empty-primary-tracks">
              <button
                id="empty-upload-btn"
                type="button"
                className="btn-primary empty-primary-cta"
                onClick={onTriggerUpload}
              >
                <ImagePlus size={16} strokeWidth={1.9} />
                <span>{t(lang, 'emptyUploadCta')}</span>
              </button>

              {onOpenGuidedBuilder && (
                <button
                  id="empty-guided-btn"
                  type="button"
                  className="btn-secondary empty-guided-cta"
                  onClick={onOpenGuidedBuilder}
                >
                  <Sparkles size={15} strokeWidth={1.9} />
                  <span>
                    {lang === 'tr' ? 'Birlikte Oluşturalım (2 dk)' : 'Build Together (2 min)'}
                  </span>
                </button>
              )}
            </div>
            <span className="empty-multi-hint">
              {lang === 'tr'
                ? 'Birden fazla fotoğraf seç — otomatik kolaja dizelim'
                : 'Select multiple photos — we’ll auto-arrange them'}
            </span>

            <div className="empty-secondary-row">
              {onOpenGallery && (
                <button
                  id="empty-gallery-btn"
                  type="button"
                  className="btn-secondary empty-gallery-btn"
                  onClick={onOpenGallery}
                >
                  <LayoutGrid size={14} strokeWidth={1.8} />
                  <span>{lang === 'tr' ? 'İlham Galerisi' : 'Inspiration Gallery'}</span>
                </button>
              )}
              {onOpenPinterest && (
                <button
                  id="empty-pinterest-btn"
                  type="button"
                  className="btn-secondary empty-pinterest-btn"
                  onClick={onOpenPinterest}
                >
                  <Link2 size={14} strokeWidth={1.8} />
                  <span>{lang === 'tr' ? 'Pinterest’ten Çek' : 'From Pinterest'}</span>
                </button>
              )}
            </div>

            <div className="empty-quiet-links">
              <button
                id="empty-sample-btn"
                type="button"
                className="empty-guide-link"
                onClick={onLoadSampleBoard}
              >
                <span>{t(lang, 'emptySampleCta')}</span>
              </button>
              {onOpenTemplates && (
                <>
                  <span className="empty-quiet-dot" aria-hidden="true">·</span>
                  <button
                    id="empty-templates-btn"
                    type="button"
                    className="empty-guide-link"
                    onClick={onOpenTemplates}
                  >
                    <span>{lang === 'tr' ? 'Hazır Şablonlar (6)' : 'Templates (6)'}</span>
                  </button>
                </>
              )}
              <span className="empty-quiet-dot" aria-hidden="true">·</span>
              <button
                id="empty-guide-btn"
                type="button"
                className="empty-guide-link"
                onClick={onOpenGuide}
              >
                <span>{t(lang, 'emptyGuideCta')}</span>
              </button>
            </div>

            <div className="empty-legal-row" id="empty-legal-links">
              <a
                href={lang === 'tr' ? './privacy.html#tr' : './privacy.html'}
                target="_blank"
                rel="noopener noreferrer"
                className="empty-legal-link"
              >
                {lang === 'tr' ? 'Gizlilik Politikası' : 'Privacy Policy'}
              </a>
              <span className="empty-quiet-dot" aria-hidden="true">·</span>
              <a
                href={lang === 'tr' ? './terms.html#tr' : './terms.html'}
                target="_blank"
                rel="noopener noreferrer"
                className="empty-legal-link"
              >
                {lang === 'tr' ? 'Kullanım Koşulları' : 'Terms of Use'}
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Native 1:1 Cream-Paper Backside Sheet (when canvas scale < 0.72) */}
      {mobileFlippedItem && (() => {
        const activeMobileBack = getActiveBackValues(mobileFlippedItem);
        const scrollFieldIntoView = (el: HTMLElement) => {
          window.setTimeout(() => {
            try {
              el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            } catch {
              // Ignore unsupported scrollIntoView options
            }
          }, 120);
        };
        return (
        <div
          className={`mobile-flip-sheet-backdrop ${mobileFlipViewport?.keyboardOpen ? 'keyboard-open' : ''}`}
          style={
            mobileFlipViewport
              ? {
                  top: `${mobileFlipViewport.top}px`,
                  height: `${mobileFlipViewport.height}px`,
                  bottom: 'auto',
                }
              : undefined
          }
          role="dialog"
          aria-modal="true"
          aria-label={t(lang, 'flipCardBtn')}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) {
              commitBackDraft(mobileFlippedItem);
              onToggleFlipCard(null);
            }
          }}
        >
          <div
            ref={mobileFlipSheetRef}
            tabIndex={-1}
            className="mobile-flip-sheet"
            id={`flip-back-${mobileFlippedItem.id}`}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flip-back-head">
              <span>
                {isV2Planner
                  ? mobileFlippedItem.goalState === 'active' && activeMobileBack.selectedMonth
                    ? `${months[(activeMobileBack.selectedMonth - 1) % 12]} ${state.year}`
                    : activeMobileBack.title.trim()
                    ? lang === 'tr'
                      ? `HAYAL · ${getBoardPeriodLabel(state)}`
                      : `DREAM · ${getBoardPeriodLabel(state)}`
                    : lang === 'tr'
                    ? `İLHAM · ${getBoardPeriodLabel(state)}`
                    : `INSPIRATION · ${getBoardPeriodLabel(state)}`
                  : activeMobileBack.title.trim()
                  ? `${months[(activeMobileBack.month - 1) % 12]} ${getBoardPeriodLabel(state)}`
                  : lang === 'tr'
                  ? `HAYAL · ${getBoardPeriodLabel(state)}`
                  : `DREAM · ${getBoardPeriodLabel(state)}`}
              </span>
              <button
                type="button"
                className="flip-back-close"
                onClick={() => {
                  commitBackDraft(mobileFlippedItem);
                  onToggleFlipCard(null);
                }}
              >
                {t(lang, 'flipFrontBtn')}
              </button>
            </div>

            <input
              id={`mobile-flip-title-${mobileFlippedItem.id}`}
              type="text"
              className="flip-back-title-input"
              placeholder={t(lang, 'goalTitlePlaceholderShort')}
              value={activeMobileBack.title}
              onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
              onChange={(e) => handleBackTitleChange(mobileFlippedItem, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitBackDraft(mobileFlippedItem);
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              onBlur={() => commitBackDraft(mobileFlippedItem)}
            />

            <div className="flip-back-meta-row">
              <select
                id={`mobile-flip-month-${mobileFlippedItem.id}`}
                className="flip-back-select"
                value={isV2Planner ? activeMobileBack.selectedMonth ?? '' : activeMobileBack.month}
                onChange={(e) => handleBackMonthChange(mobileFlippedItem, Number(e.target.value))}
                aria-label={t(lang, 'goalMonthLabel')}
              >
                {isV2Planner && mobileFlippedItem.goalState !== 'active' && (
                  <option value="">
                    {lang === 'tr'
                      ? `Ay seç (öneri: ${months[(activeMobileBack.suggestedMonth - 1) % 12]})`
                      : `Pick month (sugg: ${months[(activeMobileBack.suggestedMonth - 1) % 12]})`}
                  </option>
                )}
                {months.map((mName, mIdx) => (
                  <option key={mName} value={mIdx + 1}>
                    {mName}
                  </option>
                ))}
              </select>

              <select
                id={`mobile-flip-cat-${mobileFlippedItem.id}`}
                className="flip-back-select"
                value={activeMobileBack.category}
                onChange={(e) =>
                  handleBackCategoryChange(mobileFlippedItem, e.target.value as GoalCategory)
                }
                aria-label={t(lang, 'goalCategoryLabel')}
              >
                {(Object.keys(CATEGORY_LABELS) as GoalCategory[]).map((catKey) => (
                  <option key={catKey} value={catKey}>
                    {CATEGORY_LABELS[catKey][lang]}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              id={`mobile-flip-why-${mobileFlippedItem.id}`}
              className="flip-back-why-input"
              placeholder={t(lang, 'flipWhyPlaceholder')}
              value={activeMobileBack.why}
              onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
              onChange={(e) => handleBackWhyChange(mobileFlippedItem, e.target.value)}
              onBlur={() => commitBackDraft(mobileFlippedItem)}
            />

            {renderBackPlanSection(mobileFlippedItem, activeMobileBack, 'mobile-flip')}

            <div className="flip-back-actions-row">
              <button
                type="button"
                className={`flip-back-stamp-btn ${mobileFlippedItem.achieved ? 'stamped' : ''}`}
                onClick={() =>
                  onUpdateItem(
                    mobileFlippedItem.id,
                    {
                      achieved: !mobileFlippedItem.achieved,
                      achievedDate: !mobileFlippedItem.achieved
                        ? mobileFlippedItem.achievedDate || new Date().toISOString().slice(0, 10)
                        : mobileFlippedItem.achievedDate,
                    },
                    true
                  )
                }
              >
                <Award size={14} />
                <span>
                  {mobileFlippedItem.achieved ? t(lang, 'achievedStamp') : t(lang, 'flipStampCta')}
                </span>
              </button>

              {!mobileFlippedItem.isSticker && (
                <button
                  type="button"
                  className="flip-back-ba-btn"
                  onClick={() => {
                    commitBackDraft(mobileFlippedItem);
                    onOpenBeforeAfter(mobileFlippedItem.id);
                  }}
                >
                  <Camera size={14} />
                  <span>
                    {mobileFlippedItem.achievedPhotoSrc
                      ? t(lang, 'beforeAfterCardShortcut')
                      : t(lang, 'beforeAfterAddProofMini')}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {/* Canva-style Floating Viewport Controls: Undo/Redo, Auto-Arrange, Layers, Zoom (- / 100% / +) & Focus Expand */}
      {(state.items.length > 0 || (canUndo && onUndo)) && (() => {
        const arrangeablePhotoCount = state.items.filter(
          (it) => it.type === 'image' && !it.locked && !it.isSticker
        ).length;
        const isEmptyUndoOnly = state.items.length === 0;
        return (
          <div
            id="canvas-studio-controls"
            className="canvas-studio-controls"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {onUndo && (
              <>
                <button
                  id="btn-canvas-undo"
                  type="button"
                  className={`canvas-ctrl-btn ${
                    isEmptyUndoOnly
                      ? 'canvas-undo-empty-btn'
                      : `canvas-undo-btn ${canUndo ? 'is-available' : ''}`
                  }`}
                  disabled={!canUndo}
                  onClick={onUndo}
                  title={lang === 'tr' ? 'Geri Al (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
                  aria-label={t(lang, 'undo')}
                >
                  <Undo2 size={14} strokeWidth={2} />
                  {isEmptyUndoOnly && <span>{t(lang, 'undo')}</span>}
                </button>
                {onRedo && canRedo && (
                  <button
                    id="btn-canvas-redo"
                    type="button"
                    className="canvas-ctrl-btn canvas-undo-btn is-available"
                    onClick={onRedo}
                    title={lang === 'tr' ? 'İleri Al (Ctrl+Y)' : 'Redo (Ctrl+Y)'}
                    aria-label={t(lang, 'redo')}
                  >
                    <Redo2 size={14} strokeWidth={2} />
                  </button>
                )}
                {!isEmptyUndoOnly && <span className="canvas-ctrl-sep" aria-hidden="true" />}
              </>
            )}

            {!isEmptyUndoOnly && (onSelectAutoLayout || onAutoArrange || onShuffleArrange) && arrangeablePhotoCount >= 2 && (
              <>
                {(onSelectAutoLayout || onAutoArrange) && (
                  <button
                    id="btn-auto-arrange"
                    type="button"
                    className={`canvas-ctrl-btn canvas-arrange-btn ${showArrangePicker ? 'active' : ''}`}
                    aria-expanded={onSelectAutoLayout ? showArrangePicker : undefined}
                    onClick={() => {
                      setShowLayers(false);
                      if (onSelectAutoLayout) {
                        setShowArrangePicker((v) => !v);
                      } else if (onAutoArrange) {
                        onAutoArrange();
                      }
                    }}
                    title={
                      autoLayoutLabel
                        ? lang === 'tr'
                          ? `Düzeni Seç (Şu an: ${autoLayoutLabel})`
                          : `Choose Layout (Current: ${autoLayoutLabel})`
                        : lang === 'tr'
                          ? 'Fotoğrafları Diz (Grid / Scrapbook / Polaroid / Editorial)'
                          : 'Auto-Arrange Photos (Grid / Scrapbook / Polaroid / Editorial)'
                    }
                  >
                    <LayoutGrid size={13} strokeWidth={2} />
                    <span>{lang === 'tr' ? 'Diz' : 'Arrange'}</span>
                  </button>
                )}
                {onShuffleArrange && (
                  <button
                    id="btn-shuffle-arrange"
                    type="button"
                    className="canvas-ctrl-btn canvas-shuffle-btn"
                    onClick={() => {
                      setShowArrangePicker(false);
                      setShowLayers(false);
                      onShuffleArrange();
                    }}
                    title={
                      lang === 'tr'
                        ? 'Fotoğrafları Karıştır (Her tıkta yeni yerleşim dener)'
                        : 'Shuffle Photos (Try a fresh collage layout)'
                    }
                    aria-label={lang === 'tr' ? 'Karıştır' : 'Shuffle'}
                  >
                    <Shuffle size={13} strokeWidth={2} />
                    <span className="canvas-shuffle-label">
                      {lang === 'tr' ? 'Karıştır' : 'Shuffle'}
                    </span>
                  </button>
                )}
                <span className="canvas-ctrl-sep" aria-hidden="true" />
              </>
            )}

            {!isEmptyUndoOnly && (
              <>

            <button
              id="btn-layers-toggle"
              type="button"
              className={`canvas-ctrl-btn ${showLayers ? 'active' : ''}`}
              aria-expanded={showLayers}
              onClick={() => {
                setShowArrangePicker(false);
                setShowLayers((v) => !v);
              }}
              title={lang === 'tr' ? 'Katmanlar (Alttaki öğeyi seç)' : 'Layers (Select any item)'}
              aria-label={lang === 'tr' ? 'Katmanlar' : 'Layers'}
            >
              <Layers size={14} strokeWidth={1.9} />
              <span className="canvas-ctrl-count">{state.items.length}</span>
            </button>

            <span className="canvas-ctrl-sep" aria-hidden="true" />

          <button
            id="btn-zoom-out"
            type="button"
            className="canvas-ctrl-btn"
            disabled={viewZoom <= 1.01}
            onClick={() => applyViewZoom(viewZoomRef.current - 0.3)}
            title={lang === 'tr' ? 'Uzaklaştır' : 'Zoom Out'}
            aria-label={lang === 'tr' ? 'Uzaklaştır' : 'Zoom Out'}
          >
            <Minus size={13} strokeWidth={2.1} />
          </button>

          <button
            id="btn-zoom-reset"
            type="button"
            className={`canvas-ctrl-zoom-label ${viewZoom > 1.02 ? 'is-active' : ''}`}
            onClick={resetViewTransform}
            title={lang === 'tr' ? 'Panoyu Ekrana Sığdır' : 'Fit Board to Screen'}
          >
            {formatPercent(Math.round(viewZoom * 100), lang)}
          </button>

          <button
            id="btn-zoom-in"
            type="button"
            className="canvas-ctrl-btn"
            disabled={viewZoom >= 2.55}
            onClick={() => applyViewZoom(viewZoomRef.current + 0.35)}
            title={lang === 'tr' ? 'Yakınlaştır' : 'Zoom In'}
            aria-label={lang === 'tr' ? 'Yakınlaştır' : 'Zoom In'}
          >
            <Plus size={13} strokeWidth={2.1} />
          </button>

          {onToggleFocusMode && (
            <>
              <span className="canvas-ctrl-sep" aria-hidden="true" />
              <button
                id="btn-studio-focus"
                type="button"
                className={`canvas-ctrl-btn ${focusMode ? 'active' : ''}`}
                onClick={onToggleFocusMode}
                title={
                  focusMode
                    ? lang === 'tr'
                      ? 'Üst Çubuğu Göster (Esc)'
                      : 'Exit Focus Mode (Esc)'
                    : lang === 'tr'
                    ? 'Odak Modu (Panoyu Büyüt)'
                    : 'Focus Mode (Expand Canvas)'
                }
                aria-label={lang === 'tr' ? 'Odak Modu' : 'Focus Mode'}
              >
                {focusMode ? <Minimize2 size={14} strokeWidth={2} /> : <Maximize2 size={14} strokeWidth={1.9} />}
              </button>
            </>
          )}
              </>
            )}
          </div>
        );
      })()}

      {/* Visual 4-Style Collage Layout Picker Popover */}
      {showArrangePicker && onSelectAutoLayout && state.items.length >= 2 && (
        <div
          id="arrange-style-popover"
          className="arrange-style-popover"
          role="dialog"
          aria-label={lang === 'tr' ? 'Kolaj Düzeni Seç' : 'Choose Collage Layout'}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="arrange-style-head">
            <span>{lang === 'tr' ? 'Kolaj Stili Seç' : 'Choose Collage Style'}</span>
            <button
              type="button"
              className="arrange-style-close"
              onClick={() => setShowArrangePicker(false)}
              aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
            >
              <X size={13} />
            </button>
          </div>
          <div className="arrange-style-grid">
            {AUTO_LAYOUT_ORDER.map((mode) => (
              <button
                key={mode}
                id={`btn-arrange-mode-${mode}`}
                type="button"
                className={`layout-style-card ${autoLayoutMode === mode ? 'active' : ''}`}
                aria-pressed={autoLayoutMode === mode}
                onClick={() => {
                  onSelectAutoLayout(mode);
                  setShowArrangePicker(false);
                }}
              >
                <LayoutStyleMiniIcon mode={mode} />
                <span>{getAutoLayoutLabel(mode, lang)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Canva-Style Layers Mini-Drawer — 1-tap select & reorder buried photos */}
      {showLayers && state.items.length > 0 && (
        <aside
          id="layers-drawer-panel"
          className="layers-drawer"
          aria-label={lang === 'tr' ? 'Pano Katmanları' : 'Board Layers'}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="layers-drawer-head">
            <strong>
              {lang === 'tr' ? `Katmanlar (${state.items.length})` : `Layers (${state.items.length})`}
            </strong>
            <button
              id="btn-close-layers"
              type="button"
              className="icon-btn"
              onClick={() => setShowLayers(false)}
              aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
            >
              <X size={15} />
            </button>
          </div>
          <div className="layers-drawer-list">
            {[...sortedItems].reverse().map((it, revIdx) => {
              const active = selectedId === it.id;
              const isTop = revIdx === 0;
              const isBottom = revIdx === sortedItems.length - 1;
              const label =
                it.type === 'text'
                  ? (it.text || '').trim().slice(0, 28) || (lang === 'tr' ? 'Metin Notu' : 'Text Note')
                  : it.goalTitle?.trim() ||
                    it.caption?.trim() ||
                    (it.isSelfPortrait
                      ? t(lang, 'selfBadge')
                      : it.isSticker
                      ? lang === 'tr'
                        ? 'Çıkartma'
                        : 'Sticker'
                      : `${lang === 'tr' ? 'Fotoğraf' : 'Photo'} #${sortedItems.length - revIdx}`);

              return (
                <div
                  key={it.id}
                  className={`layer-row ${active ? 'active' : ''}`}
                  onClick={() => {
                    onSelect(it.id);
                    onToggleFlipCard(null);
                  }}
                >
                  <div className="layer-row-thumb">
                    {it.type === 'image' && it.src ? (
                      <img
                        src={it.src}
                        alt=""
                        crossOrigin={/^https?:\/\//i.test(it.src) ? 'anonymous' : undefined}
                      />
                    ) : (
                      <Type size={14} strokeWidth={1.9} />
                    )}
                  </div>
                  <div className="layer-row-info">
                    <span className="layer-row-title">{label}</span>
                    <span className="layer-row-sub">
                      {it.locked ? (lang === 'tr' ? 'Kilitli · ' : 'Locked · ') : ''}
                      {formatPercent(Math.round((it.opacity ?? 1) * 100), lang)}
                    </span>
                  </div>
                  {onMoveItemLayer && !it.locked && (
                    <div className="layer-row-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="layer-order-btn"
                        disabled={isTop}
                        onClick={() => onMoveItemLayer(it.id, 'up')}
                        title={t(lang, 'bringForward')}
                        aria-label={t(lang, 'bringForward')}
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        className="layer-order-btn"
                        disabled={isBottom}
                        onClick={() => onMoveItemLayer(it.id, 'down')}
                        title={t(lang, 'sendBackward')}
                        aria-label={t(lang, 'sendBackward')}
                      >
                        <ArrowDown size={12} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>
      )}
    </div>
  );
};
