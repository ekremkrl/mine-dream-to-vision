import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  computeInspectorDesktopPos,
  computeInspectorPopoverPos,
  measureSafeBottomChrome,
  measureSafeTopChrome,
} from '../utils/studioOverlayPosition';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Award,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Crosshair,
  Droplets,
  FlipHorizontal2,
  Frame,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Link2,
  Lock,
  MoreHorizontal,
  Move,
  Pin,
  RefreshCw,
  Repeat2,
  RotateCcw,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  DEFAULT_CORNERS,
  type BoardItem,
  type BorderStyle,
  type DecorationStyle,
  type Language,
} from '../types/board';
import { TAPE_PALETTE, getTapeColors } from '../data/stickers';
import { t, formatPercent } from '../i18n/translations';
import { isWarped } from '../utils/geometry';

interface FloatingToolbarProps {
  lang: Language;
  isBoardEmpty?: boolean;
  selectedItem: BoardItem | null;
  flippedId: string | null;
  warpMode: boolean;
  hasSelfPortrait: boolean;
  onDeselect: () => void;
  onToggleWarp: () => void;
  onToggleFlipCard: () => void;
  onDuplicateSelected: () => void;
  onResetCorners: () => void;
  onOpenCutout: () => void;
  onReplaceFromDevice?: () => void;
  onReplaceFromGallery?: () => void;
  onOpenGoalModal: () => void;
  onFocusPolaroidCaption: () => void;
  onUpdateSelected: (patch: Partial<BoardItem>) => void;
  onLiveOpacityChange: (opacity: number) => void;
  onCommitOpacity: (nextOpacity: number, startOpacity?: number) => void;
  onNudgeSelected: (dx: number, dy: number) => void;
  onSetAsBackground: () => void;
  onMoveLayer: (dir: 'up' | 'down') => void;
  onDeleteSelected: () => void;
  onUploadClick: () => void;
  onToggleGallery: () => void;
  onOpenPinterest: () => void;
  onOpenAddText: () => void;
  onOpenSelfFinale: () => void;
}

const DECO_CYCLE: DecorationStyle[] = ['none', 'tape-top', 'tape-corners', 'pin'];
const BORDER_CYCLE: BorderStyle[] = ['none', 'minimal', 'polaroid', 'sticker'];
const OPACITY_PRESETS = [1, 0.8, 0.6, 0.4, 0.25] as const;

type InspectorPopoverKind = 'more' | 'opacity' | 'nudge' | 'replace';

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  lang,
  isBoardEmpty = false,
  selectedItem,
  flippedId,
  warpMode,
  hasSelfPortrait,
  onDeselect,
  onToggleWarp,
  onToggleFlipCard,
  onDuplicateSelected,
  onResetCorners,
  onOpenCutout,
  onReplaceFromDevice,
  onReplaceFromGallery,
  onOpenGoalModal,
  onFocusPolaroidCaption,
  onUpdateSelected,
  onLiveOpacityChange,
  onCommitOpacity,
  onNudgeSelected,
  onSetAsBackground,
  onMoveLayer,
  onDeleteSelected,
  onUploadClick,
  onToggleGallery,
  onOpenPinterest,
  onOpenAddText,
  onOpenSelfFinale,
}) => {
  const isLocked = Boolean(selectedItem?.locked);
  const [popoverState, setPopoverState] = useState<{
    itemId: string;
    kind: InspectorPopoverKind;
  } | null>(null);
  const [nudgeStep, setNudgeStep] = useState<4 | 12>(4);
  const isDraggingOpacityRef = useRef(false);
  const opacityStartRef = useRef<number>(1);
  const opacityLatestRef = useRef<number>(1);
  const inspectorRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (inspectorRef.current) {
      inspectorRef.current.scrollLeft = 0;
    }
  }, [warpMode, selectedItem?.id]);

  // Dynamically position desktop inspector bar from the selected item's live screen rect,
  // guaranteed clear of TopBar, preview banner, minimized focus timer, and bottom dock.
  useLayoutEffect(() => {
    const barEl = inspectorRef.current;
    if (!selectedItem || !barEl) return;

    const reposition = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw <= 768) {
        barEl.style.left = '';
        barEl.style.top = '';
        barEl.style.transform = '';
        if (popoverRef.current) {
          popoverRef.current.style.top = '';
        }
        window.dispatchEvent(new Event('mine:inspector-layout'));
        return;
      }

      const itemEl = document.getElementById(`board-item-${selectedItem.id}`);
      const rawItemRect = itemEl ? itemEl.getBoundingClientRect() : null;
      const itemRect =
        rawItemRect && rawItemRect.width > 4 && rawItemRect.height > 4
          ? {
              left: rawItemRect.left,
              top: rawItemRect.top,
              right: rawItemRect.right,
              bottom: rawItemRect.bottom,
            }
          : null;

      const barW = Math.min(barEl.offsetWidth || 360, vw - 24);
      const barH = barEl.offsetHeight || 46;
      const safeTop = measureSafeTopChrome(72, 10);
      const safeBottom = measureSafeBottomChrome(vh, 10);
      const avoidRects: { left: number; top: number; right: number; bottom: number }[] = [];
      const controlsEl = document.getElementById('canvas-studio-controls');
      if (controlsEl) {
        const r = controlsEl.getBoundingClientRect();
        avoidRects.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }

      const pos = computeInspectorDesktopPos({
        viewport: { width: vw, height: vh },
        bar: { width: barW, height: barH },
        itemRect,
        safeTop,
        safeBottom,
        margin: 12,
        gap: 12,
        avoidRects,
      });

      barEl.style.left = `${pos.left}px`;
      barEl.style.top = `${pos.top}px`;
      barEl.style.transform = 'none';

      if (popoverRef.current) {
        const popH = popoverRef.current.offsetHeight || 220;
        const popTop = computeInspectorPopoverPos({
          barRect: {
            left: pos.left,
            top: pos.top,
            right: pos.left + barW,
            bottom: pos.top + barH,
          },
          popoverHeight: popH,
          safeTop,
          safeBottom,
        });
        popoverRef.current.style.top = `${popTop}px`;
      }

      window.dispatchEvent(new Event('mine:inspector-layout'));
    };

    reposition();
    const rafId = window.requestAnimationFrame(reposition);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', reposition);
    vv?.addEventListener('scroll', reposition);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(reposition);
      ro.observe(barEl);
      const itemEl = document.getElementById(`board-item-${selectedItem.id}`);
      if (itemEl) ro.observe(itemEl);
      document
        .querySelectorAll('header.top-bar, .top-bar, #mpv2-preview-banner, .moment-mini')
        .forEach((node) => ro?.observe(node));
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      vv?.removeEventListener('resize', reposition);
      vv?.removeEventListener('scroll', reposition);
      ro?.disconnect();
    };
  }, [
    selectedItem,
    selectedItem?.id,
    selectedItem?.x,
    selectedItem?.y,
    selectedItem?.width,
    selectedItem?.height,
    selectedItem?.rotation,
    warpMode,
    popoverState,
  ]);

  const activePopover: InspectorPopoverKind | null =
    selectedItem && popoverState?.itemId === selectedItem.id
      ? isLocked && popoverState.kind !== 'more'
        ? null
        : popoverState.kind
      : null;

  const togglePopover = (kind: InspectorPopoverKind) => {
    if (!selectedItem) return;
    if (isLocked && kind !== 'more') return;
    isDraggingOpacityRef.current = false;
    setPopoverState((curr) =>
      curr && curr.itemId === selectedItem.id && curr.kind === kind
        ? null
        : { itemId: selectedItem.id, kind }
    );
  };

  const closePopover = () => setPopoverState(null);

  // Dismiss any open inspector popover (More, Opacity, Nudge, Replace) when tapping anywhere outside or pressing Escape
  useEffect(() => {
    if (!activePopover) return;
    const onOutsidePointerDown = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest('#inspector-popover-card') ||
        target.closest('#btn-inspector-more') ||
        target.closest('#btn-replace-photo')
      ) {
        return;
      }
      setPopoverState(null);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setPopoverState(null);
        ev.stopPropagation();
      }
    };
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onOutsidePointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [activePopover]);

  const nextDeco = () => {
    if (!selectedItem || selectedItem.locked) return;
    const idx = DECO_CYCLE.indexOf(selectedItem.decoration);
    onUpdateSelected({ decoration: DECO_CYCLE[(idx + 1) % DECO_CYCLE.length] });
  };

  const nextTapeColor = () => {
    if (!selectedItem || selectedItem.locked) return;
    const idx = TAPE_PALETTE.findIndex((p) => p.id === (selectedItem.tapeColor || 'cream'));
    const next = TAPE_PALETTE[(idx + 1) % TAPE_PALETTE.length];
    onUpdateSelected({ tapeColor: next.id });
  };

  const nextBorder = () => {
    if (!selectedItem || selectedItem.locked) return;
    const idx = BORDER_CYCLE.indexOf(selectedItem.borderStyle);
    onUpdateSelected({ borderStyle: BORDER_CYCLE[(idx + 1) % BORDER_CYCLE.length] });
  };

  const decoLabel = (d: DecorationStyle) => {
    if (d === 'tape-top') return t(lang, 'tapeTop');
    if (d === 'tape-corners') return t(lang, 'tapeCorners');
    if (d === 'pin') return t(lang, 'pinStyle');
    return t(lang, 'tapeNone');
  };

  const borderLabel = (b: BorderStyle) => {
    if (b === 'minimal') return t(lang, 'borderMinimal');
    if (b === 'polaroid') return t(lang, 'borderPolaroid');
    if (b === 'sticker') return t(lang, 'borderSticker');
    return t(lang, 'borderNone');
  };

  const isTapeActive =
    selectedItem?.type === 'image' &&
    (selectedItem.decoration === 'tape-top' || selectedItem.decoration === 'tape-corners');
  const currentTape = getTapeColors(selectedItem?.tapeColor);
  const isCardFlipped = !!selectedItem && flippedId === selectedItem.id;
  const currentOpacity = Math.max(0.15, Math.min(1, selectedItem?.opacity ?? 1));
  const opacityPct = Math.round(currentOpacity * 100);
  const itemIsWarped = selectedItem ? isWarped(selectedItem.corners) : false;

  return (
    <>
      {/* Compact Floating Popover: Pro "More" Grid, Opacity Slider, or Precision Nudge D-Pad */}
      {selectedItem && activePopover && (
        <div
          ref={popoverRef}
          id="inspector-popover-card"
          className={`inspector-popover-card ${activePopover === 'more' || activePopover === 'replace' ? 'inspector-more-card' : ''}`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {activePopover === 'more' && (
            <div className="inspector-more-pop" id="inspector-more-popover">
              <div className="inspector-pop-head">
                <span>{lang === 'tr' ? 'Diğer Araçlar' : 'More Tools'}</span>
                <button
                  type="button"
                  className="inspector-pop-back"
                  onClick={closePopover}
                >
                  {lang === 'tr' ? 'Kapat' : 'Close'}
                </button>
              </div>
              <div className="inspector-more-grid">
                {selectedItem.type === 'image' && (
                  <>
                    <button
                      id="btn-warp-item"
                      type="button"
                      className={`inspector-more-item ${warpMode ? 'active' : ''}`}
                      disabled={isLocked}
                      onClick={() => {
                        onToggleWarp();
                        closePopover();
                      }}
                    >
                      <Move size={14} strokeWidth={1.8} />
                      <span>{warpMode ? t(lang, 'warpDone') : t(lang, 'warpBtn')}</span>
                    </button>

                    <button
                      id="btn-flip-card"
                      type="button"
                      className={`inspector-more-item ${isCardFlipped ? 'active' : ''}`}
                      disabled={isLocked}
                      onClick={() => {
                        onToggleFlipCard();
                        closePopover();
                      }}
                    >
                      <Repeat2 size={14} strokeWidth={1.8} />
                      <span>{isCardFlipped ? t(lang, 'flipFrontBtn') : t(lang, 'flipCardBtn')}</span>
                    </button>

                    <button
                      id="btn-goal-tag"
                      type="button"
                      className={`inspector-more-item ${selectedItem.achieved ? 'active' : ''}`}
                      disabled={isLocked}
                      onClick={() => {
                        onOpenGoalModal();
                        closePopover();
                      }}
                    >
                      <Award size={14} strokeWidth={1.8} />
                      <span>{t(lang, 'goalTagBtn')}</span>
                    </button>

                    <button
                      id="btn-toggle-shadow"
                      type="button"
                      className={`inspector-more-item ${selectedItem.shadow ? 'active' : ''}`}
                      disabled={isLocked}
                      onClick={() => !isLocked && onUpdateSelected({ shadow: !selectedItem.shadow })}
                    >
                      <Layers size={14} strokeWidth={1.7} />
                      <span>{t(lang, 'shadowToggle')}</span>
                    </button>

                    <button
                      id="btn-flip-h"
                      type="button"
                      className="inspector-more-item"
                      disabled={isLocked}
                      onClick={() => !isLocked && onUpdateSelected({ flipX: !selectedItem.flipX })}
                    >
                      <FlipHorizontal2 size={14} strokeWidth={1.7} />
                      <span>{t(lang, 'flipHorizontal')}</span>
                    </button>

                    {!selectedItem.isSticker && (
                      <button
                        id="btn-set-as-bg"
                        type="button"
                        className="inspector-more-item"
                        disabled={isLocked}
                        onClick={() => {
                          onSetAsBackground();
                          closePopover();
                        }}
                      >
                        <ImageIcon size={14} strokeWidth={1.7} />
                        <span>{lang === 'tr' ? 'Arka Plan Yap' : 'Set as BG'}</span>
                      </button>
                    )}

                    {itemIsWarped && !isLocked && (
                      <button
                        id="btn-warp-reset"
                        type="button"
                        className="inspector-more-item"
                        onClick={() => {
                          onResetCorners();
                          closePopover();
                        }}
                      >
                        <RotateCcw size={14} strokeWidth={1.8} />
                        <span>{t(lang, 'warpReset')}</span>
                      </button>
                    )}
                  </>
                )}

                <button
                  id="btn-opacity-item"
                  type="button"
                  className={`inspector-more-item ${opacityPct < 100 ? 'active-soft' : ''}`}
                  disabled={isLocked}
                  onClick={() => togglePopover('opacity')}
                >
                  <Droplets size={14} strokeWidth={1.7} />
                  <span>{lang === 'tr' ? `Opaklık (${formatPercent(opacityPct, lang)})` : `Opacity (${formatPercent(opacityPct, lang)})`}</span>
                </button>

                <button
                  id="btn-nudge-item"
                  type="button"
                  className="inspector-more-item"
                  disabled={isLocked}
                  onClick={() => togglePopover('nudge')}
                >
                  <Crosshair size={14} strokeWidth={1.7} />
                  <span>{lang === 'tr' ? 'Hassas Hizala' : 'Precision Nudge'}</span>
                </button>

                <button
                  id="btn-layer-down"
                  type="button"
                  className="inspector-more-item"
                  disabled={isLocked}
                  onClick={() => onMoveLayer('down')}
                >
                  <ArrowDownToLine size={14} strokeWidth={1.7} />
                  <span>{t(lang, 'sendBackward')}</span>
                </button>

                <button
                  id="btn-duplicate-item"
                  type="button"
                  className="inspector-more-item"
                  onClick={() => {
                    onDuplicateSelected();
                    closePopover();
                  }}
                >
                  <Copy size={14} strokeWidth={1.7} />
                  <span>{t(lang, 'duplicateItem')}</span>
                </button>

                <button
                  id="btn-lock-item"
                  type="button"
                  className={`inspector-more-item ${selectedItem.locked ? 'active' : ''}`}
                  onClick={() => {
                    onUpdateSelected({ locked: !selectedItem.locked });
                    closePopover();
                  }}
                >
                  {selectedItem.locked ? <Unlock size={14} strokeWidth={1.8} /> : <Lock size={14} strokeWidth={1.7} />}
                  <span>{selectedItem.locked ? t(lang, 'unlockLayer') : t(lang, 'lockLayer')}</span>
                </button>
              </div>
            </div>
          )}

          {activePopover === 'opacity' && (
            <div className="inspector-opacity-pop">
              <div className="inspector-pop-head">
                <button
                  type="button"
                  className="inspector-pop-back"
                  onClick={() => setPopoverState({ itemId: selectedItem.id, kind: 'more' })}
                >
                  ← {lang === 'tr' ? 'Daha' : 'More'}
                </button>
                <span>{lang === 'tr' ? 'Opaklık' : 'Opacity'}</span>
                <strong>{formatPercent(opacityPct, lang)}</strong>
              </div>
              <input
                id="input-item-opacity"
                type="range"
                min={15}
                max={100}
                step={1}
                value={opacityPct}
                className="inspector-opacity-slider"
                aria-label={lang === 'tr' ? 'Opaklık yüzdesi' : 'Opacity percentage'}
                onPointerDown={() => {
                  isDraggingOpacityRef.current = true;
                  opacityStartRef.current = currentOpacity;
                  opacityLatestRef.current = currentOpacity;
                }}
                onChange={(e) => {
                  const next = Number(e.target.value) / 100;
                  opacityLatestRef.current = next;
                  onLiveOpacityChange(next);
                }}
                onPointerUp={() => {
                  if (isDraggingOpacityRef.current) {
                    isDraggingOpacityRef.current = false;
                    onCommitOpacity(opacityLatestRef.current, opacityStartRef.current);
                  }
                }}
                onKeyUp={(e) => {
                  const next = Number((e.currentTarget as HTMLInputElement).value) / 100;
                  onCommitOpacity(next);
                }}
              />
              <div className="inspector-opacity-presets">
                {OPACITY_PRESETS.map((val) => {
                  const pct = Math.round(val * 100);
                  const active = Math.abs(opacityPct - pct) <= 2;
                  return (
                    <button
                      key={val}
                      type="button"
                      className={`inspector-preset-chip ${active ? 'active' : ''}`}
                      onClick={() => onCommitOpacity(val, currentOpacity)}
                    >
                      {formatPercent(pct, lang)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activePopover === 'nudge' && (
            <div className="inspector-nudge-pop">
              <div className="inspector-pop-head">
                <button
                  type="button"
                  className="inspector-pop-back"
                  onClick={() => setPopoverState({ itemId: selectedItem.id, kind: 'more' })}
                >
                  ← {lang === 'tr' ? 'Daha' : 'More'}
                </button>
                <span>{lang === 'tr' ? 'Hassas Hizala' : 'Precision Nudge'}</span>
                <button
                  type="button"
                  className="inspector-step-toggle"
                  onClick={() => setNudgeStep((s) => (s === 4 ? 12 : 4))}
                >
                  {nudgeStep}px
                </button>
              </div>
              <div className="inspector-nudge-dpad">
                <button
                  id="nudge-left"
                  type="button"
                  className="nudge-dir-btn"
                  onClick={(e) => onNudgeSelected(-(e.shiftKey ? 12 : nudgeStep), 0)}
                  title={lang === 'tr' ? 'Sola kaydır' : 'Nudge left'}
                  aria-label={lang === 'tr' ? 'Sola kaydır' : 'Nudge left'}
                >
                  <ChevronLeft size={16} strokeWidth={2.2} />
                </button>
                <button
                  id="nudge-up"
                  type="button"
                  className="nudge-dir-btn"
                  onClick={(e) => onNudgeSelected(0, -(e.shiftKey ? 12 : nudgeStep))}
                  title={lang === 'tr' ? 'Yukarı kaydır' : 'Nudge up'}
                  aria-label={lang === 'tr' ? 'Yukarı kaydır' : 'Nudge up'}
                >
                  <ChevronUp size={16} strokeWidth={2.2} />
                </button>
                <button
                  id="nudge-down"
                  type="button"
                  className="nudge-dir-btn"
                  onClick={(e) => onNudgeSelected(0, e.shiftKey ? 12 : nudgeStep)}
                  title={lang === 'tr' ? 'Aşağı kaydır' : 'Nudge down'}
                  aria-label={lang === 'tr' ? 'Aşağı kaydır' : 'Nudge down'}
                >
                  <ChevronDown size={16} strokeWidth={2.2} />
                </button>
                <button
                  id="nudge-right"
                  type="button"
                  className="nudge-dir-btn"
                  onClick={(e) => onNudgeSelected(e.shiftKey ? 12 : nudgeStep, 0)}
                  title={lang === 'tr' ? 'Sağa kaydır' : 'Nudge right'}
                  aria-label={lang === 'tr' ? 'Sağa kaydır' : 'Nudge right'}
                >
                  <ChevronRight size={16} strokeWidth={2.2} />
                </button>
              </div>
            </div>
          )}
          {activePopover === 'replace' && selectedItem.type === 'image' && (
            <div className="inspector-replace-pop" id="inspector-replace-popover">
              <div className="inspector-pop-head">
                <span>{lang === 'tr' ? 'Fotoğrafı Değiştir' : 'Replace Photo'}</span>
                <button
                  type="button"
                  className="inspector-pop-back"
                  onClick={closePopover}
                >
                  {lang === 'tr' ? 'Kapat' : 'Close'}
                </button>
              </div>
              <p className="inspector-replace-hint">
                {lang === 'tr'
                  ? 'Konumun, çerçeven, döndürmen ve hayalin korunur.'
                  : 'Position, frame, rotation & dream stay intact.'}
              </p>
              <div className="inspector-replace-actions">
                {onReplaceFromDevice && (
                  <button
                    id="btn-replace-from-device"
                    type="button"
                    className="inspector-more-item"
                    onClick={() => {
                      closePopover();
                      onReplaceFromDevice();
                    }}
                  >
                    <Upload size={14} strokeWidth={1.9} />
                    <span>{lang === 'tr' ? 'Cihazdan Seç' : 'From Device'}</span>
                  </button>
                )}
                {onReplaceFromGallery && (
                  <button
                    id="btn-replace-from-gallery"
                    type="button"
                    className="inspector-more-item"
                    onClick={() => {
                      closePopover();
                      onReplaceFromGallery();
                    }}
                  >
                    <Sparkles size={14} strokeWidth={1.9} />
                    <span>{lang === 'tr' ? 'İlham Galerisi' : 'From Gallery'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Calm Minimalist Contextual Inspector — Core Actions + "More" Drawer */}
      {selectedItem && (
        <div className="inspector-bar" id="item-inspector" ref={inspectorRef}>
          {/* Mobile-only Left-Pinned Done Button for effortless 1-thumb deselect */}
          <button
            id="btn-inspector-done"
            type="button"
            className="inspector-btn inspector-done-mobile"
            onClick={onDeselect}
            title={lang === 'tr' ? 'Seçimi Kapat' : 'Done'}
            aria-label={lang === 'tr' ? 'Seçimi Kapat' : 'Done'}
          >
            <Check size={14} strokeWidth={2.4} />
            <span>{lang === 'tr' ? 'Tamam' : 'Done'}</span>
          </button>

          {/* Direct 1-tap Unlock pill whenever the selected item is locked */}
          {isLocked && (
            <button
              id="btn-unlock-quick"
              type="button"
              className="inspector-btn active"
              onClick={() => onUpdateSelected({ locked: false })}
              title={t(lang, 'unlockLayer')}
            >
              <Unlock size={14} strokeWidth={2} />
              <span>{t(lang, 'unlockLayer')}</span>
            </button>
          )}

          {/* Direct 1-tap Finish Warp pill whenever 4-corner warp mode is active */}
          {selectedItem.type === 'image' && warpMode && !isLocked && (
            <>
              <button
                id="btn-warp-done-quick"
                type="button"
                className="inspector-btn active"
                onClick={onToggleWarp}
              >
                <Check size={14} strokeWidth={2.2} />
                <span>{t(lang, 'warpDone')}</span>
              </button>
              {itemIsWarped && (
                <button
                  id="btn-warp-reset-quick"
                  type="button"
                  className="inspector-btn"
                  onClick={onResetCorners}
                  title={t(lang, 'warpReset')}
                >
                  <RotateCcw size={13} strokeWidth={1.8} />
                </button>
              )}
              <div className="inspector-divider" />
            </>
          )}

          {selectedItem.type === 'text' && (
            <button
              id="btn-goal-tag"
              type="button"
              className={`inspector-btn ${selectedItem.achieved ? 'active' : 'active-soft'}`}
              onClick={onOpenGoalModal}
              disabled={isLocked}
            >
              <Type size={14} strokeWidth={1.9} />
              <span>{lang === 'tr' ? 'Yazı Stili & Hayal' : 'Text Style & Dream'}</span>
            </button>
          )}

          {selectedItem.type === 'image' && (
            <>
              <button
                id="btn-cutout-item"
                type="button"
                className="inspector-btn"
                onClick={onOpenCutout}
                disabled={isLocked}
                title={
                  lang === 'tr'
                    ? 'Şekil ver, yırtık kağıt yap, arka plan sil veya kes'
                    : 'Apply shapes, torn paper, remove background, or cut'
                }
              >
                <Shapes size={14} strokeWidth={1.8} />
                <span>{t(lang, 'cutoutBtn')}</span>
              </button>

              {!selectedItem.isSticker && (onReplaceFromDevice || onReplaceFromGallery) && (
                <button
                  id="btn-replace-photo"
                  type="button"
                  className={`inspector-btn ${activePopover === 'replace' ? 'active' : ''}`}
                  onClick={() => togglePopover('replace')}
                  disabled={isLocked}
                  title={
                    lang === 'tr'
                      ? 'Fotoğrafı düzeni bozmadan değiştir'
                      : 'Replace photo while keeping layout'
                  }
                >
                  <RefreshCw size={13} strokeWidth={1.9} />
                  <span>{lang === 'tr' ? 'Değiştir' : 'Replace'}</span>
                </button>
              )}

              <button
                id="btn-cycle-border"
                type="button"
                className="inspector-btn"
                onClick={nextBorder}
                disabled={isLocked}
              >
                <Frame size={14} strokeWidth={1.7} />
                <span>{borderLabel(selectedItem.borderStyle)}</span>
              </button>

              {selectedItem.borderStyle === 'polaroid' && (
                <button
                  id="btn-polaroid-caption"
                  type="button"
                  className="inspector-btn active-soft"
                  onClick={onFocusPolaroidCaption}
                  disabled={isLocked}
                >
                  <Type size={13} strokeWidth={1.9} />
                  <span>{t(lang, 'polaroidCaptionBtn')}</span>
                </button>
              )}

              <button
                id="btn-cycle-deco"
                type="button"
                className="inspector-btn"
                onClick={nextDeco}
                disabled={isLocked}
              >
                <Pin size={14} strokeWidth={1.7} />
                <span>{decoLabel(selectedItem.decoration)}</span>
              </button>

              {isTapeActive && (
                <button
                  id="btn-cycle-tape-color"
                  type="button"
                  className="inspector-btn"
                  onClick={nextTapeColor}
                  disabled={isLocked}
                  title={lang === 'tr' ? currentTape.labelTr : currentTape.labelEn}
                >
                  <span
                    className="tape-swatch-dot"
                    style={{ backgroundColor: currentTape.swatch }}
                  />
                </button>
              )}
            </>
          )}

          <div className="inspector-divider" />

          <button
            id="btn-layer-up"
            type="button"
            className="inspector-btn"
            onClick={() => onMoveLayer('up')}
            disabled={isLocked}
            title={t(lang, 'bringForward')}
            aria-label={t(lang, 'bringForward')}
          >
            <ArrowUpToLine size={14} strokeWidth={1.7} />
            <span className="hide-mobile">{t(lang, 'bringForward')}</span>
          </button>

          <button
            id="btn-inspector-more"
            type="button"
            className={`inspector-btn ${activePopover ? 'active' : ''}`}
            onClick={() => togglePopover('more')}
            aria-expanded={Boolean(activePopover)}
            title={lang === 'tr' ? 'Daha Fazla Araç' : 'More Tools'}
          >
            <MoreHorizontal size={15} strokeWidth={2} />
            <span>{lang === 'tr' ? 'Daha' : 'More'}</span>
          </button>

          <button
            id="btn-delete-item"
            type="button"
            className="inspector-btn danger"
            onClick={onDeleteSelected}
            disabled={isLocked}
            title={t(lang, 'deleteItem')}
            aria-label={t(lang, 'deleteItem')}
          >
            <Trash2 size={14} strokeWidth={1.8} />
          </button>
        </div>
      )}

      {/* Helpful hint pill while 4-corner warp is active */}
      {selectedItem && warpMode && (
        <div className="warp-hint-banner">{t(lang, 'warpHint')}</div>
      )}

      {/* Main Minimalist Floating Studio Dock — Hidden on empty board to eliminate duplicate clutter */}
      {!isBoardEmpty && (
        <div
          className={`floating-dock ${selectedItem ? 'mobile-hide-when-selected' : ''}`}
          id="studio-floating-dock"
        >
          <button
            id="dock-upload-btn"
            type="button"
            className="dock-btn"
            onClick={onUploadClick}
          >
            <ImagePlus size={16} strokeWidth={1.7} />
            <span className="label-full">{t(lang, 'uploadPhoto')}</span>
            <span className="label-short">{t(lang, 'uploadShort')}</span>
          </button>

          <button
            id="dock-gallery-btn"
            type="button"
            className="dock-btn"
            onClick={onToggleGallery}
          >
            <Sparkles size={16} strokeWidth={1.7} />
            <span className="label-full">{t(lang, 'starterGallery')}</span>
            <span className="label-short">{t(lang, 'galleryShort')}</span>
          </button>

          <button
            id="dock-pinterest-btn"
            type="button"
            className="dock-btn dock-pinterest-btn"
            onClick={onOpenPinterest}
          >
            <Link2 size={16} strokeWidth={1.7} />
            <span className="label-full">
              {lang === 'tr' ? 'Pinterest’ten Çek' : 'From Pinterest'}
            </span>
            <span className="label-short">
              {lang === 'tr' ? 'Pin Çek' : 'Import'}
            </span>
          </button>

          <button
            id="dock-text-btn"
            type="button"
            className="dock-btn"
            onClick={onOpenAddText}
          >
            <Type size={16} strokeWidth={1.7} />
            <span className="label-full">{t(lang, 'addNote')}</span>
            <span className="label-short">{t(lang, 'noteShort')}</span>
          </button>

          <div className="inspector-divider dock-divider" />

          <button
            id="dock-self-finale-btn"
            type="button"
            className="btn-accent dock-self-btn"
            onClick={onOpenSelfFinale}
          >
            <UserPlus size={15} strokeWidth={2} />
            <span className="label-full">
              {hasSelfPortrait ? t(lang, 'finalSelfDone') : t(lang, 'finalSelfStep')}
            </span>
            <span className="label-short">
              {hasSelfPortrait ? t(lang, 'selfDoneShort') : t(lang, 'selfShort')}
            </span>
          </button>
        </div>
      )}
    </>
  );
};

export { DEFAULT_CORNERS };
