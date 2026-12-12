import React, { useRef, useState } from 'react';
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
  Lock,
  Move,
  Pin,
  Repeat2,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Unlock,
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
import { t } from '../i18n/translations';
import { isWarped } from '../utils/geometry';

interface FloatingToolbarProps {
  lang: Language;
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

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  lang,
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
    kind: 'opacity' | 'nudge';
  } | null>(null);
  const [nudgeStep, setNudgeStep] = useState<4 | 12>(4);
  const isDraggingOpacityRef = useRef(false);
  const opacityStartRef = useRef<number>(1);
  const opacityLatestRef = useRef<number>(1);

  const activePopover =
    selectedItem && !isLocked && popoverState?.itemId === selectedItem.id
      ? popoverState.kind
      : null;

  const togglePopover = (kind: 'opacity' | 'nudge') => {
    if (!selectedItem || isLocked) return;
    isDraggingOpacityRef.current = false;
    setPopoverState((curr) =>
      curr && curr.itemId === selectedItem.id && curr.kind === kind
        ? null
        : { itemId: selectedItem.id, kind }
    );
  };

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

  return (
    <>
      {/* Canva-Style Compact Floating Popover (Opacity Slider or Precision Nudge D-Pad) */}
      {selectedItem && !isLocked && activePopover && (
        <div
          id="inspector-popover-card"
          className="inspector-popover-card"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {activePopover === 'opacity' && (
            <div className="inspector-opacity-pop">
              <div className="inspector-pop-head">
                <span>{lang === 'tr' ? 'Opaklık' : 'Opacity'}</span>
                <strong>{opacityPct}%</strong>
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
                  const next = Math.max(0.15, Math.min(1, Number(e.target.value) / 100));
                  opacityLatestRef.current = next;
                  if (isDraggingOpacityRef.current) {
                    onLiveOpacityChange(next);
                  } else {
                    onCommitOpacity(next, currentOpacity);
                  }
                }}
                onPointerUp={() => {
                  if (!isDraggingOpacityRef.current) return;
                  isDraggingOpacityRef.current = false;
                  onCommitOpacity(opacityLatestRef.current, opacityStartRef.current);
                }}
                onPointerCancel={() => {
                  if (!isDraggingOpacityRef.current) return;
                  isDraggingOpacityRef.current = false;
                  onCommitOpacity(opacityLatestRef.current, opacityStartRef.current);
                }}
              />
              <div className="inspector-opacity-presets">
                {OPACITY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`opacity-preset-chip ${Math.abs(currentOpacity - preset) < 0.03 ? 'active' : ''}`}
                    onClick={() => onCommitOpacity(preset, currentOpacity)}
                  >
                    {Math.round(preset * 100)}%
                  </button>
                ))}
              </div>
            </div>
          )}

          {activePopover === 'nudge' && (
            <div className="inspector-nudge-pop" id="popover-nudge">
              <div className="inspector-pop-head">
                <span>{lang === 'tr' ? 'Hassas Hizalama' : 'Precision Nudge'}</span>
                <button
                  type="button"
                  className="nudge-step-pill"
                  onClick={() => setNudgeStep((s) => (s === 4 ? 12 : 4))}
                >
                  {nudgeStep}px
                </button>
              </div>
              <div className="nudge-pad-row">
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
        </div>
      )}

      {/* Contextual Inspector (Top on Desktop, Canva Thumb-Zone Bottom on Mobile <= 768px) */}
      {selectedItem && (
        <div className="inspector-bar" id="item-inspector">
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

          {selectedItem.type === 'text' && (
            <>
              <button
                id="btn-goal-tag"
                type="button"
                className={`inspector-btn ${selectedItem.achieved ? 'active' : 'active-soft'}`}
                onClick={onOpenGoalModal}
                disabled={isLocked}
              >
                <Type size={14} strokeWidth={1.9} />
                <span>{lang === 'tr' ? 'Yazı Stili & Hedef' : 'Text Style & Goal'}</span>
              </button>
              <div className="inspector-divider" />
            </>
          )}

          {selectedItem.type === 'image' && (
            <>
              <button
                id="btn-cutout-item"
                type="button"
                className="inspector-btn"
                onClick={onOpenCutout}
                disabled={isLocked}
              >
                <Scissors size={14} strokeWidth={1.8} />
                <span>{t(lang, 'cutoutBtn')}</span>
              </button>

              <button
                id="btn-warp-item"
                type="button"
                className={`inspector-btn ${warpMode ? 'active' : ''}`}
                onClick={onToggleWarp}
                disabled={isLocked}
              >
                <Move size={14} strokeWidth={1.8} />
                <span>{warpMode ? t(lang, 'warpDone') : t(lang, 'warpBtn')}</span>
              </button>

              {isWarped(selectedItem.corners) && !isLocked && (
                <button
                  id="btn-warp-reset"
                  type="button"
                  className="inspector-btn"
                  onClick={onResetCorners}
                  title={t(lang, 'warpReset')}
                >
                  <RotateCcw size={13} strokeWidth={1.8} />
                </button>
              )}

              <button
                id="btn-flip-card"
                type="button"
                className={`inspector-btn ${isCardFlipped ? 'active' : ''}`}
                onClick={onToggleFlipCard}
                disabled={isLocked}
                title={t(lang, 'flipCardBtn')}
              >
                <Repeat2 size={14} strokeWidth={1.8} />
                <span>{isCardFlipped ? t(lang, 'flipFrontBtn') : t(lang, 'flipCardBtn')}</span>
              </button>

              <div className="inspector-divider" />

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
                id="btn-toggle-shadow"
                type="button"
                className={`inspector-btn ${selectedItem.shadow ? 'active' : ''}`}
                onClick={() => !isLocked && onUpdateSelected({ shadow: !selectedItem.shadow })}
                disabled={isLocked}
              >
                <Layers size={14} strokeWidth={1.7} />
                <span>{t(lang, 'shadowToggle')}</span>
              </button>

              <button
                id="btn-flip-h"
                type="button"
                className="inspector-btn"
                onClick={() => !isLocked && onUpdateSelected({ flipX: !selectedItem.flipX })}
                disabled={isLocked}
                title={t(lang, 'flipHorizontal')}
              >
                <FlipHorizontal2 size={14} strokeWidth={1.7} />
              </button>

              {!selectedItem.isSticker && (
                <button
                  id="btn-set-as-bg"
                  type="button"
                  className="inspector-btn"
                  onClick={onSetAsBackground}
                  disabled={isLocked}
                  title={lang === 'tr' ? 'Fotoğrafı pano arka planı yap' : 'Set photo as board background'}
                >
                  <ImageIcon size={14} strokeWidth={1.7} />
                  <span>{lang === 'tr' ? 'Arka Plan Yap' : 'Set as BG'}</span>
                </button>
              )}

              <div className="inspector-divider" />
            </>
          )}

          {/* Canva-style Opacity & Precision Nudge Mini Controls */}
          <button
            id="btn-opacity-item"
            type="button"
            className={`inspector-btn ${activePopover === 'opacity' || opacityPct < 100 ? 'active-soft' : ''}`}
            onClick={() => togglePopover('opacity')}
            disabled={isLocked}
            title={lang === 'tr' ? 'Opaklık / Saydamlık' : 'Opacity / Transparency'}
          >
            <Droplets size={14} strokeWidth={1.7} />
            <span>{opacityPct}%</span>
          </button>

          <button
            id="btn-nudge-item"
            type="button"
            className={`inspector-btn ${activePopover === 'nudge' ? 'active' : ''}`}
            onClick={() => togglePopover('nudge')}
            disabled={isLocked}
            title={lang === 'tr' ? 'Hassas Hizalama (Oklar)' : 'Precision Nudge'}
          >
            <Crosshair size={14} strokeWidth={1.7} />
            <span>{lang === 'tr' ? 'Hizala' : 'Nudge'}</span>
          </button>

          <div className="inspector-divider" />

          <button
            id="btn-duplicate-item"
            type="button"
            className="inspector-btn"
            onClick={onDuplicateSelected}
            title={`${t(lang, 'duplicateItem')} (Ctrl+D)`}
          >
            <Copy size={14} strokeWidth={1.7} />
          </button>

          <button
            id="btn-lock-item"
            type="button"
            className={`inspector-btn ${selectedItem.locked ? 'active' : ''}`}
            onClick={() => onUpdateSelected({ locked: !selectedItem.locked })}
            title={selectedItem.locked ? t(lang, 'unlockLayer') : t(lang, 'lockLayer')}
          >
            {selectedItem.locked ? <Lock size={14} strokeWidth={1.8} /> : <Unlock size={14} strokeWidth={1.7} />}
          </button>

          <button
            id="btn-layer-up"
            type="button"
            className="inspector-btn"
            onClick={() => onMoveLayer('up')}
            disabled={isLocked}
            title={t(lang, 'bringForward')}
          >
            <ArrowUpToLine size={14} strokeWidth={1.7} />
          </button>
          <button
            id="btn-layer-down"
            type="button"
            className="inspector-btn"
            onClick={() => onMoveLayer('down')}
            disabled={isLocked}
            title={t(lang, 'sendBackward')}
          >
            <ArrowDownToLine size={14} strokeWidth={1.7} />
          </button>

          {selectedItem.type === 'image' && (
            <button
              id="btn-goal-tag"
              type="button"
              className={`inspector-btn ${selectedItem.achieved ? 'active' : ''}`}
              onClick={onOpenGoalModal}
              disabled={isLocked}
            >
              <Award size={14} strokeWidth={1.8} />
              <span>{t(lang, 'goalTagBtn')}</span>
            </button>
          )}

          <button
            id="btn-delete-item"
            type="button"
            className="inspector-btn danger"
            onClick={onDeleteSelected}
            disabled={isLocked}
            title={t(lang, 'deleteItem')}
          >
            <Trash2 size={14} strokeWidth={1.8} />
          </button>
        </div>
      )}

      {/* Helpful hint pill while 4-corner warp is active */}
      {selectedItem && warpMode && (
        <div className="warp-hint-banner">{t(lang, 'warpHint')}</div>
      )}

      {/* Main Minimalist Floating Studio Dock — 5-button Mobile Dock with Pinterest (swaps cleanly to Inspector when selected) */}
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
          <span className="pinterest-dot" aria-hidden="true" />
          <span className="label-full">Pinterest</span>
          <span className="label-short">Pin</span>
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
    </>
  );
};

export { DEFAULT_CORNERS };
