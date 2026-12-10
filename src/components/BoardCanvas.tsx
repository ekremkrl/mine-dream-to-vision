import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCw, Sparkles, Upload } from 'lucide-react';
import {
  BOARD_RATIOS,
  type BoardItem,
  type BoardState,
  type Language,
  type QuadCorners,
} from '../types/board';
import { getThemeById } from '../data/themes';
import { t } from '../i18n/translations';
import { buildStyledImageSurface, drawWarpedImage, isWarped } from '../utils/geometry';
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
      dpr,
    });

    const pad = 120; // Allow corners dragged outside original bounds to remain visible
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
  }, [loadedSrc, src, width, height, corners, borderStyle, caption, flipX, warmHarmony]);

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
  warpMode: boolean;
  onSelect: (id: string | null) => void;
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
  warpMode,
  onSelect,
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

  const dims = BOARD_RATIOS[state.ratioId];
  const theme = getThemeById(state.themeId);

  // Compute responsive fit scale for both wide PC monitors and small phones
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

  // Drag Item
  const startMove = (e: React.PointerEvent, item: BoardItem) => {
    if (warpMode && selectedId === item.id) return;
    e.stopPropagation();
    onSelect(item.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const { dx, dy } = toBoardDelta(ev.clientX - startX, ev.clientY - startY);
      if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) moved = true;
      onUpdateItem(item.id, { x: Math.round(origX + dx), y: Math.round(origY + dy) }, false);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        const { dx, dy } = toBoardDelta(ev.clientX - startX, ev.clientY - startY);
        onUpdateItem(item.id, { x: Math.round(origX + dx), y: Math.round(origY + dy) }, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Resize Item (maintains proportion unless Shift is held)
  const startResize = (e: React.PointerEvent, item: BoardItem) => {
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
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origCorner = { ...item.corners[cornerIndex] };
    const rad = (-item.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    const calcCorners = (ev: PointerEvent): QuadCorners => {
      const { dx, dy } = toBoardDelta(ev.clientX - startX, ev.clientY - startY);
      // Transform pointer delta into item's local rotated frame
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
      onPointerDown={() => onSelect(null)}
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
          className={`board-stage-frame board-texture-${theme.texture}`}
          style={{
            width: dims.width,
            height: dims.height,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            color: theme.inkColor,
          }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) onSelect(null);
          }}
        >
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

          {/* Render All Vision Board Items */}
          {sortedItems.map((item) => {
            const isSelected = selectedId === item.id;
            const itemWarped = item.type === 'image' && isWarped(item.corners);
            const showWarpHandles = isSelected && warpMode && item.type === 'image';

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

            return (
              <div
                key={item.id}
                id={`board-item-${item.id}`}
                className={`board-item ${isSelected ? 'selected' : ''} ${showWarpHandles ? 'warp-active' : ''}`}
                style={{
                  left: item.x,
                  top: item.y,
                  width: item.width,
                  height: visualHeight,
                  transform: `rotate(${item.rotation}deg)`,
                  zIndex: item.zIndex,
                }}
                onPointerDown={(e) => startMove(e, item)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onDoubleClickItem(item);
                }}
              >
                {/* Decorative Tape / Push Pin */}
                {item.type === 'image' && item.decoration === 'tape-top' && (
                  <div className="deco-tape-top" />
                )}
                {item.type === 'image' && item.decoration === 'tape-corners' && (
                  <>
                    <div className="deco-tape-left" />
                    <div className="deco-tape-right" />
                  </>
                )}
                {item.type === 'image' && item.decoration === 'pin' && (
                  <div className="deco-pin" />
                )}

                {/* Image Item Content */}
                {item.type === 'image' && item.src && (
                  <div
                    className={`${frameClass} ${effectClass}`}
                    style={{
                      width: '100%',
                      height: '100%',
                      position: 'relative',
                    }}
                  >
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
                      />
                    ) : (
                      <img
                        src={item.src}
                        alt={item.goalTitle || 'Vision item'}
                        draggable={false}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'fill',
                          display: 'block',
                          transform: item.flipX ? 'scaleX(-1)' : undefined,
                          filter: item.warmHarmony
                            ? 'contrast(1.03) saturate(1.04) sepia(0.08)'
                            : undefined,
                          borderRadius: item.borderStyle === 'none' ? 2 : 1,
                        }}
                      />
                    )}

                    {item.borderStyle === 'polaroid' && !itemWarped && item.caption && (
                      <div className="polaroid-caption-line">{item.caption}</div>
                    )}
                  </div>
                )}

                {/* Text / Affirmation Item Content */}
                {item.type === 'text' && (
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
                      fontFamily:
                        item.fontFamily === 'serif'
                          ? 'var(--font-serif)'
                          : item.fontFamily === 'handwriting'
                          ? 'var(--font-hand)'
                          : 'var(--font-sans)',
                      fontSize: item.fontSize || 28,
                      fontWeight: item.fontFamily === 'sans' ? 600 : 400,
                      lineHeight: 1.2,
                    }}
                  >
                    {item.text}
                  </div>
                )}

                {/* Self Portrait Badge ("2027'de Ben") */}
                {item.isSelfPortrait && (
                  <div className="self-portrait-badge">{t(lang, 'selfBadge')}</div>
                )}

                {/* Achieved Stamp ("GERÇEKLEŞTİ") */}
                {item.achieved && (
                  <div className="achieved-stamp-badge">{t(lang, 'achievedStamp')}</div>
                )}

                {/* Subtle Goal Tag Pill on Hover / Selection */}
                {item.type === 'image' && item.goalTitle && !item.isSelfPortrait && !showWarpHandles && (
                  <div className="goal-dot-tag">{item.goalTitle}</div>
                )}

                {/* Standard Transform Handles (Resize + Rotate) */}
                {isSelected && !showWarpHandles && (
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
                        height: item.height + 240,
                        pointerEvents: 'none',
                        zIndex: 25,
                      }}
                    >
                      <polygon
                        points={item.corners
                          .map((c) => `${c.x * item.width + 120},${c.y * item.height + 120}`)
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

          {/* Personal Mantra & Minimal Signature */}
          {state.personalMantra && (
            <div className="board-mantra-bar" style={{ color: theme.mutedInk }}>
              “{state.personalMantra}”
            </div>
          )}
          <div className="board-signature" style={{ color: theme.mutedInk }}>
            MINE · Dream to Vision {state.year}
          </div>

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
