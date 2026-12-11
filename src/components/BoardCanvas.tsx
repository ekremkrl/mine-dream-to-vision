import React, { useEffect, useRef, useState } from 'react';
import { Award, Camera, ImagePlus, Lock, RotateCw, Sparkles, Upload } from 'lucide-react';
import {
  BOARD_RATIOS,
  type BoardItem,
  type BoardState,
  type Language,
  type QuadCorners,
} from '../types/board';
import { resolveBoardTheme } from '../data/themes';
import { getTapeColors } from '../data/stickers';
import { MONTHS_EN, MONTHS_TR, t } from '../i18n/translations';
import {
  buildStyledImageSurface,
  computeDecorationTransforms,
  drawWarpedImage,
  getTextFontSpec,
  isWarped,
} from '../utils/geometry';
import { resolveItemCssFilter } from '../utils/colorDna';
import { loadImage } from '../utils/storage';

interface WarpedPreviewProps {
  src: string;
  width: number;
  height: number;
  corners: QuadCorners;
  borderStyle: BoardItem['borderStyle'];
  caption?: string;
  flipX?: boolean;
  warmHarmony?: boolean;
  cssFilter?: string;
}

const WarpedImageCanvas: React.FC<WarpedPreviewProps> = ({
  src,
  width,
  height,
  corners,
  borderStyle,
  caption,
  flipX,
  warmHarmony,
  cssFilter,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string>('');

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

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || loadedSrc !== src) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const styled = buildStyledImageSurface(img, width, height, {
      borderStyle,
      caption,
      flipX,
      warmHarmony,
      cssFilter,
      dpr,
    });

    const pad = 120;
    const totalW = Math.ceil(styled.logicalWidth + pad * 2);
    const totalH = Math.ceil(styled.logicalHeight + pad * 2);

    canvas.width = totalW * dpr;
    canvas.height = totalH * dpr;
    canvas.style.width = `${totalW}px`;
    canvas.style.height = `${totalH}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, totalW, totalH);
    ctx.translate(pad, pad);
    drawWarpedImage(ctx, styled.canvas, styled.logicalWidth, styled.logicalHeight, corners, 10, false);
  }, [loadedSrc, src, width, height, corners, borderStyle, caption, flipX, warmHarmony, cssFilter]);

  const stickerShift = borderStyle === 'sticker' ? -6 : 0;

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        left: -120 + stickerShift,
        top: -120 + stickerShift,
        pointerEvents: 'none',
      }}
    />
  );
};

interface BoardCanvasProps {
  state: BoardState;
  lang: Language;
  selectedId: string | null;
  flippedId: string | null;
  warpMode: boolean;
  captionFocusId?: string | null;
  onCaptionFocusHandled?: () => void;
  onSelect: (id: string | null) => void;
  onToggleFlipCard: (id: string | null) => void;
  onOpenBeforeAfter: (itemId: string) => void;
  onUpdateItem: (id: string, patch: Partial<BoardItem>, commitHistory?: boolean) => void;
  onDoubleClickItem: (item: BoardItem) => void;
  onDropFiles: (files: FileList) => void;
  onTriggerUpload: () => void;
  onLoadSampleBoard: () => void;
}

export const BoardCanvas: React.FC<BoardCanvasProps> = ({
  state,
  lang,
  selectedId,
  flippedId,
  warpMode,
  captionFocusId,
  onCaptionFocusHandled,
  onSelect,
  onToggleFlipCard,
  onOpenBeforeAfter,
  onUpdateItem,
  onDoubleClickItem,
  onDropFiles,
  onTriggerUpload,
  onLoadSampleBoard,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Magnetic Snap Alignment Guides
  const [snapGuideX, setSnapGuideX] = useState<number | null>(null);
  const [snapGuideY, setSnapGuideY] = useState<number | null>(null);

  // Active pointers per item for mobile Two-Finger Pinch-to-Zoom & Rotate
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchGestureRef = useRef<{
    itemId: string;
    startDist: number;
    startAngle: number;
    origW: number;
    origH: number;
    origRot: number;
  } | null>(null);

  const dims = BOARD_RATIOS[state.ratioId];
  const theme = resolveBoardTheme(state);
  const months = lang === 'tr' ? MONTHS_TR : MONTHS_EN;

  useEffect(() => {
    if (!captionFocusId) return;
    const input = document.getElementById(`polaroid-caption-input-${captionFocusId}`) as HTMLInputElement | null;
    if (input) {
      input.focus();
      input.select();
    }
    onCaptionFocusHandled?.();
  }, [captionFocusId, onCaptionFocusHandled]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const recalc = () => {
      const rect = el.getBoundingClientRect();
      const padX = 16;
      const padY = 16;
      const availW = Math.max(240, rect.width - padX);
      const availH = Math.max(240, rect.height - padY);
      const nextScale = Math.min(availW / dims.width, availH / dims.height, 1.05);
      setScale(nextScale);
    };

    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dims.width, dims.height]);

  const toBoardDelta = (dxScreen: number, dyScreen: number) => ({
    dx: dxScreen / Math.max(0.1, scale),
    dy: dyScreen / Math.max(0.1, scale),
  });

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

  // Drag Item + Mobile Two-Finger Pinch & Rotate
  const startMove = (e: React.PointerEvent, item: BoardItem) => {
    // Allow interactive typing on flipped backside without hijacking drag
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'BUTTON' ||
        target.closest('button'))
    ) {
      return;
    }

    if (warpMode && selectedId === item.id) return;
    e.stopPropagation();
    onSelect(item.id);
    if (item.locked) return;

    // Track multi-touch pointers for 2-finger pinch resize & rotate on touchscreens
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2) {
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
        };
      }
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerType === 'touch' && activeTouchesRef.current.has(ev.pointerId)) {
        activeTouchesRef.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (activeTouchesRef.current.size === 2 && pinchGestureRef.current?.itemId === item.id) {
          const pts = Array.from(activeTouchesRef.current.values());
          const curDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
          const curAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
          const ratio = curDist / pinchGestureRef.current.startDist;
          const nextW = Math.max(68, Math.min(dims.width * 0.92, Math.round(pinchGestureRef.current.origW * ratio)));
          const nextH = Math.max(48, Math.min(dims.height * 0.92, Math.round(pinchGestureRef.current.origH * ratio)));
          const degDelta = ((curAngle - pinchGestureRef.current.startAngle) * 180) / Math.PI;
          const nextRot = Math.round((pinchGestureRef.current.origRot + degDelta) * 10) / 10;
          moved = true;
          onUpdateItem(item.id, { width: nextW, height: nextH, rotation: nextRot }, false);
          return;
        }
      }

      if (pinchGestureRef.current) return;

      const { dx, dy } = toBoardDelta(ev.clientX - startX, ev.clientY - startY);
      if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) moved = true;
      const snapped = computeSnappedPos(item, Math.round(origX + dx), Math.round(origY + dy));
      setSnapGuideX(snapped.guideX);
      setSnapGuideY(snapped.guideY);
      onUpdateItem(item.id, { x: snapped.x, y: snapped.y }, false);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setSnapGuideX(null);
      setSnapGuideY(null);

      if (ev.pointerType === 'touch') {
        activeTouchesRef.current.delete(ev.pointerId);
        if (activeTouchesRef.current.size < 2 && pinchGestureRef.current) {
          pinchGestureRef.current = null;
          if (moved) onUpdateItem(item.id, {}, true);
          return;
        }
      }

      if (moved) {
        const { dx, dy } = toBoardDelta(ev.clientX - startX, ev.clientY - startY);
        const snapped = computeSnappedPos(item, Math.round(origX + dx), Math.round(origY + dy));
        onUpdateItem(item.id, { x: snapped.x, y: snapped.y }, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Resize Item (maintains proportion unless Shift is held)
  const startResize = (e: React.PointerEvent, item: BoardItem) => {
    if (item.locked) return;
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = item.width;
    const origH = item.height;
    const aspect = origW / Math.max(1, origH);

    const onMove = (ev: PointerEvent) => {
      const { dx, dy } = toBoardDelta(ev.clientX - startX, ev.clientY - startY);
      const nextW = Math.max(68, Math.round(origW + dx));
      const nextH = ev.shiftKey
        ? Math.max(48, Math.round(origH + dy))
        : Math.max(48, Math.round(nextW / aspect));
      onUpdateItem(item.id, { width: nextW, height: nextH }, false);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const { dx, dy } = toBoardDelta(ev.clientX - startX, ev.clientY - startY);
      const nextW = Math.max(68, Math.round(origW + dx));
      const nextH = ev.shiftKey
        ? Math.max(48, Math.round(origH + dy))
        : Math.max(48, Math.round(nextW / aspect));
      onUpdateItem(item.id, { width: nextW, height: nextH }, true);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Rotate Item
  const startRotate = (e: React.PointerEvent, item: BoardItem) => {
    if (item.locked) return;
    e.stopPropagation();
    const stageRect = stageRef.current?.getBoundingClientRect();
    if (!stageRect) return;

    const centerX = stageRect.left + (item.x + item.width / 2) * scale;
    const centerY = stageRect.top + (item.y + item.height / 2) * scale;
    const startAngle = Math.atan2(e.clientY - centerY, e.clientX - centerX);
    const origRot = item.rotation;

    const onMove = (ev: PointerEvent) => {
      const currAngle = Math.atan2(ev.clientY - centerY, ev.clientX - centerX);
      let deg = origRot + ((currAngle - startAngle) * 180) / Math.PI;
      if (Math.abs(deg % 90) < 2.2) deg = Math.round(deg / 90) * 90;
      onUpdateItem(item.id, { rotation: Math.round(deg * 10) / 10 }, false);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const currAngle = Math.atan2(ev.clientY - centerY, ev.clientX - centerX);
      const deg = origRot + ((currAngle - startAngle) * 180) / Math.PI;
      onUpdateItem(item.id, { rotation: Math.round(deg * 10) / 10 }, true);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Free 4-Corner Perspective / Shape Warping
  const startCornerWarp = (e: React.PointerEvent, item: BoardItem, cornerIndex: 0 | 1 | 2 | 3) => {
    if (item.locked) return;
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origCorner = { ...item.corners[cornerIndex] };
    const rad = (-item.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    const calcCorners = (ev: PointerEvent): QuadCorners => {
      const { dx, dy } = toBoardDelta(ev.clientX - startX, ev.clientY - startY);
      const localDx = dx * cos - dy * sin;
      const localDy = dx * sin + dy * cos;
      const nx = Math.max(-0.45, Math.min(1.45, origCorner.x + localDx / item.width));
      const ny = Math.max(-0.45, Math.min(1.45, origCorner.y + localDy / item.height));
      const next: QuadCorners = [
        { ...item.corners[0] },
        { ...item.corners[1] },
        { ...item.corners[2] },
        { ...item.corners[3] },
      ];
      next[cornerIndex] = { x: +nx.toFixed(3), y: +ny.toFixed(3) };
      return next;
    };

    const onMove = (ev: PointerEvent) => {
      onUpdateItem(item.id, { corners: calcCorners(ev) }, false);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onUpdateItem(item.id, { corners: calcCorners(ev) }, true);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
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

  const sortedItems = [...state.items].sort((a, b) => a.zIndex - b.zIndex);

  return (
    <div
      ref={viewportRef}
      className="studio-viewport"
      onPointerDown={() => {
        onSelect(null);
        onToggleFlipCard(null);
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div
        style={{
          width: dims.width * scale,
          height: dims.height * scale,
          position: 'relative',
          flexShrink: 0,
        }}
      >
        <div
          ref={stageRef}
          id="vision-board-stage"
          className={`board-stage-frame ${state.customBgColor ? '' : `board-texture-${theme.texture}`}`}
          style={{
            width: dims.width,
            height: dims.height,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            color: theme.inkColor,
            backgroundColor: state.customBgColor || undefined,
          }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              onSelect(null);
              onToggleFlipCard(null);
            }
          }}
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
            <div
              className="snap-guide-v"
              style={{ left: snapGuideX }}
              aria-hidden="true"
            />
          )}
          {snapGuideY !== null && (
            <div
              className="snap-guide-h"
              style={{ top: snapGuideY }}
              aria-hidden="true"
            />
          )}

          {/* Lock Screen Clock Safe-Zone Guide (Phone 9:16) */}
          {state.ratioId === 'phone' && state.showClockSafeZone && (
            <div className="clock-safe-guide" style={{ color: theme.inkColor }}>
              <div className="clock-safe-date">
                {lang === 'tr' ? 'Cuma, 1 Ocak 2027' : 'Friday, January 1, 2027'}
              </div>
              <div className="clock-safe-time">09:41</div>
            </div>
          )}

          {/* Empty Canvas Call-to-Action */}
          {state.items.length === 0 && (
            <div className="empty-board-prompt">
              <div className="empty-board-card">
                <h1 className="empty-board-title">{t(lang, 'emptyTitle')}</h1>
                <p className="empty-board-desc">{t(lang, 'emptyDesc')}</p>
                <div className="empty-board-actions">
                  <button
                    id="empty-upload-btn"
                    type="button"
                    className="btn-primary"
                    onClick={onTriggerUpload}
                  >
                    <ImagePlus size={15} strokeWidth={1.8} />
                    <span>{t(lang, 'emptyUploadCta')}</span>
                  </button>
                  <button
                    id="empty-sample-btn"
                    type="button"
                    className="btn-secondary"
                    onClick={onLoadSampleBoard}
                  >
                    <Sparkles size={15} strokeWidth={1.8} />
                    <span>{t(lang, 'emptySampleCta')}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Subtle Corner Watermark & Personal Mantra sit cleanly BEHIND board items */}
          {state.personalMantra && (
            <div className="board-mantra-bar" style={{ color: theme.mutedInk }}>
              “{state.personalMantra}”
            </div>
          )}
          {state.showSignature !== false && (
            <div className="board-signature" style={{ color: theme.mutedInk }}>
              MINE · Dream to Vision {state.year}
            </div>
          )}

          {/* Render All Vision Board Items */}
          {sortedItems.map((item) => {
            const isSelected = selectedId === item.id;
            const isFlipped = flippedId === item.id && item.type === 'image';
            const itemWarped = item.type === 'image' && isWarped(item.corners);
            const showWarpHandles = isSelected && warpMode && item.type === 'image' && !item.locked && !isFlipped;
            const tapePalette = getTapeColors(item.tapeColor);

            const frameClass =
              item.type === 'image' && !itemWarped
                ? item.borderStyle === 'minimal'
                  ? 'item-frame-minimal'
                  : item.borderStyle === 'polaroid'
                  ? 'item-frame-polaroid'
                  : ''
                : '';

            const visualHeight = item.type === 'image' && item.borderStyle === 'polaroid' ? item.height + 40 : item.height;

            const effectClass =
              item.borderStyle === 'sticker' && !itemWarped
                ? 'item-sticker-border'
                : item.shadow || (item.borderStyle === 'sticker' && itemWarped)
                ? 'item-shadow-on'
                : '';

            // Dynamic corner-tracked tape/pin anchors matching warped quad boundaries 1:1
            const deco =
              item.type === 'image'
                ? computeDecorationTransforms(item.corners, item.width, visualHeight)
                : null;

            // Smart edge-clamping synchronized 1:1 with rendered .flip-card-back dimensions
            const backW = Math.min(dims.width - 32, Math.max(item.width, 286));
            const backH = Math.min(dims.height - 32, Math.max(visualHeight, 316));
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

            const textFontSpec = item.type === 'text' ? getTextFontSpec(item.fontFamily) : null;

            return (
              <div
                key={item.id}
                id={`board-item-${item.id}`}
                className={`board-item ${isSelected ? 'selected' : ''} ${showWarpHandles ? 'warp-active' : ''} ${item.locked ? 'locked' : ''} ${isFlipped ? 'is-flipped-item' : ''}`}
                style={{
                  left: renderLeft,
                  top: renderTop,
                  width: item.width,
                  height: visualHeight,
                  transform: `rotate(${isFlipped ? 0 : item.rotation}deg)`,
                  zIndex: isFlipped ? 500 : (item.zIndex || 1) + 4,
                }}
                onPointerDown={(e) => startMove(e, item)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (item.type === 'image') {
                    onToggleFlipCard(isFlipped ? null : item.id);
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

                {/* Image Item with 3D Flip-the-Photo Backside */}
                {item.type === 'image' && item.src && (
                  <div className={`flip-card-scene ${isFlipped ? 'is-flipped' : ''}`}>
                    <div className="flip-card-inner">
                      {/* Front Face */}
                      <div className={`flip-card-front ${frameClass} ${effectClass}`}>
                        {itemWarped ? (
                          <WarpedImageCanvas
                            src={item.src}
                            width={item.width}
                            height={item.height}
                            corners={item.corners}
                            borderStyle={item.borderStyle}
                            caption={item.caption}
                            flipX={item.flipX}
                            warmHarmony={item.warmHarmony}
                            cssFilter={resolveItemCssFilter(state.boardFilter, item.warmHarmony, item.isSticker)}
                          />
                        ) : (
                          <img
                            src={item.src}
                            alt={item.goalTitle || 'Vision item'}
                            draggable={false}
                            style={{
                              width: '100%',
                              height: '100%',
                              objectFit: item.isSticker ? 'contain' : 'fill',
                              display: 'block',
                              transform: item.flipX ? 'scaleX(-1)' : undefined,
                              filter: resolveItemCssFilter(state.boardFilter, item.warmHarmony, item.isSticker),
                              borderRadius: item.borderStyle === 'none' ? 2 : 1,
                            }}
                          />
                        )}

                        {/* Directly click-to-edit Polaroid caption strip */}
                        {item.borderStyle === 'polaroid' && !itemWarped && !isFlipped && (
                          <input
                            id={`polaroid-caption-input-${item.id}`}
                            type="text"
                            className={`polaroid-caption-input ${isSelected ? 'is-selected' : ''}`}
                            value={item.caption || ''}
                            placeholder={isSelected ? t(lang, 'polaroidInlinePlaceholder') : ''}
                            maxLength={48}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onSelect(item.id);
                            }}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              onUpdateItem(item.id, { caption: e.target.value }, false)
                            }
                            onBlur={() => onUpdateItem(item.id, {}, true)}
                            aria-label={t(lang, 'polaroidCaptionBtn')}
                          />
                        )}
                      </div>

                      {/* 3D Cream Paper Backside (Write Why This Dream Matters + Before/After) */}
                      <div
                        className="flip-card-back"
                        id={`flip-back-${item.id}`}
                        style={{ width: backW, height: backH }}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <div className="flip-back-head">
                          <span>
                            {item.targetMonth ? `${months[(item.targetMonth - 1) % 12]} ${state.year}` : `${state.year}`}
                          </span>
                          <button
                            type="button"
                            className="flip-back-close"
                            onClick={() => onToggleFlipCard(null)}
                          >
                            {t(lang, 'flipFrontBtn')}
                          </button>
                        </div>

                        <input
                          type="text"
                          className="flip-back-title-input"
                          placeholder={t(lang, 'goalTitlePlaceholder')}
                          value={item.goalTitle || ''}
                          onChange={(e) => onUpdateItem(item.id, { goalTitle: e.target.value }, false)}
                        />

                        <textarea
                          className="flip-back-why-input"
                          placeholder={t(lang, 'flipWhyPlaceholder')}
                          value={item.goalWhy || ''}
                          onChange={(e) => onUpdateItem(item.id, { goalWhy: e.target.value }, false)}
                        />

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
                              onClick={() => onOpenBeforeAfter(item.id)}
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
                {!isFlipped && item.type === 'image' && item.borderStyle === 'polaroid' && itemWarped && isSelected && (
                  <input
                    id={`polaroid-caption-input-${item.id}`}
                    type="text"
                    className="polaroid-warped-caption-editor"
                    value={item.caption || ''}
                    placeholder={t(lang, 'polaroidInlinePlaceholder')}
                    maxLength={48}
                    onPointerDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                    onChange={(e) => onUpdateItem(item.id, { caption: e.target.value }, false)}
                    onBlur={() => onUpdateItem(item.id, {}, true)}
                    aria-label={t(lang, 'polaroidCaptionBtn')}
                  />
                )}

                {/* Text / Affirmation Item Content */}
                {item.type === 'text' && textFontSpec && (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      padding: '12px 18px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      borderRadius: 4,
                      background:
                        item.textBg === 'paper'
                          ? '#FFFFFF'
                          : item.textBg === 'dark'
                          ? '#18181B'
                          : 'transparent',
                      boxShadow:
                        item.textBg && item.textBg !== 'none'
                          ? '0 8px 20px rgba(24, 22, 18, 0.12)'
                          : undefined,
                      color:
                        item.textColor ||
                        (item.textBg === 'dark'
                          ? '#FAF9F6'
                          : item.textBg === 'paper'
                          ? '#1C1B18'
                          : theme.inkColor),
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

                {/* Standard Transform Handles (Resize + Rotate) */}
                {isSelected && !showWarpHandles && !item.locked && !isFlipped && (
                  <>
                    <div
                      className="handle-rotate"
                      onPointerDown={(e) => startRotate(e, item)}
                      title="Rotate"
                    >
                      <RotateCw size={11} strokeWidth={2.2} />
                    </div>
                    <div
                      className="handle-resize"
                      onPointerDown={(e) => startResize(e, item)}
                      title="Resize"
                    />
                  </>
                )}

                {/* Interactive 4-Corner Free Warp Handles */}
                {showWarpHandles && (
                  <>
                    <svg
                      style={{
                        position: 'absolute',
                        left: -120,
                        top: -120,
                        width: item.width + 240,
                        height: visualHeight + 240,
                        pointerEvents: 'none',
                        zIndex: 25,
                      }}
                    >
                      <polygon
                        points={item.corners
                          .map((c) => `${c.x * item.width + 120},${c.y * visualHeight + 120}`)
                          .join(' ')}
                        fill="none"
                        stroke="rgba(125, 103, 76, 0.85)"
                        strokeWidth="1.5"
                        strokeDasharray="5 4"
                      />
                    </svg>
                    {([0, 1, 2, 3] as const).map((idx) => (
                      <div
                        key={idx}
                        id={`warp-handle-${idx}`}
                        className="warp-corner-handle"
                        style={{
                          left: `${item.corners[idx].x * 100}%`,
                          top: `${item.corners[idx].y * 100}%`,
                        }}
                        onPointerDown={(e) => startCornerWarp(e, item, idx)}
                      />
                    ))}
                  </>
                )}
              </div>
            );
          })}

          {/* Drag-and-Drop Overlay */}
          {isDraggingFile && (
            <div className="drop-overlay">
              <Upload size={28} strokeWidth={1.6} />
              <span>{t(lang, 'dropHint')}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
