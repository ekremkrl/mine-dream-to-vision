import React from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Award,
  FlipHorizontal2,
  Frame,
  ImagePlus,
  Layers,
  Move,
  Pin,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  UserPlus,
} from 'lucide-react';
import {
  DEFAULT_CORNERS,
  type BoardItem,
  type BorderStyle,
  type DecorationStyle,
  type Language,
} from '../types/board';
import { t } from '../i18n/translations';
import { isWarped } from '../utils/geometry';

interface FloatingToolbarProps {
  lang: Language;
  selectedItem: BoardItem | null;
  warpMode: boolean;
  hasSelfPortrait: boolean;
  onToggleWarp: () => void;
  onResetCorners: () => void;
  onOpenCutout: () => void;
  onOpenGoalModal: () => void;
  onUpdateSelected: (patch: Partial<BoardItem>) => void;
  onMoveLayer: (dir: 'up' | 'down') => void;
  onDeleteSelected: () => void;
  onUploadClick: () => void;
  onToggleGallery: () => void;
  onOpenAddText: () => void;
  onOpenSelfFinale: () => void;
}

const DECO_CYCLE: DecorationStyle[] = ['none', 'tape-top', 'tape-corners', 'pin'];
const BORDER_CYCLE: BorderStyle[] = ['none', 'minimal', 'polaroid', 'sticker'];

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  lang,
  selectedItem,
  warpMode,
  hasSelfPortrait,
  onToggleWarp,
  onResetCorners,
  onOpenCutout,
  onOpenGoalModal,
  onUpdateSelected,
  onMoveLayer,
  onDeleteSelected,
  onUploadClick,
  onToggleGallery,
  onOpenAddText,
  onOpenSelfFinale,
}) => {
  const nextDeco = () => {
    if (!selectedItem) return;
    const idx = DECO_CYCLE.indexOf(selectedItem.decoration);
    onUpdateSelected({ decoration: DECO_CYCLE[(idx + 1) % DECO_CYCLE.length] });
  };

  const nextBorder = () => {
    if (!selectedItem) return;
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

  return (
    <>
      {/* Contextual Top Inspector when an item is selected */}
      {selectedItem && (
        <div className="inspector-bar" id="item-inspector">
          {selectedItem.type === 'image' && (
            <>
              <button
                id="btn-cutout-item"
                type="button"
                className="inspector-btn"
                onClick={onOpenCutout}
              >
                <Scissors size={14} strokeWidth={1.8} />
                <span>{t(lang, 'cutoutBtn')}</span>
              </button>

              <button
                id="btn-warp-item"
                type="button"
                className={`inspector-btn ${warpMode ? 'active' : ''}`}
                onClick={onToggleWarp}
              >
                <Move size={14} strokeWidth={1.8} />
                <span>{warpMode ? t(lang, 'warpDone') : t(lang, 'warpBtn')}</span>
              </button>

              {isWarped(selectedItem.corners) && (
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

              <div className="inspector-divider" />

              <button
                id="btn-cycle-deco"
                type="button"
                className="inspector-btn"
                onClick={nextDeco}
              >
                <Pin size={14} strokeWidth={1.7} />
                <span>{decoLabel(selectedItem.decoration)}</span>
              </button>

              <button
                id="btn-cycle-border"
                type="button"
                className="inspector-btn"
                onClick={nextBorder}
              >
                <Frame size={14} strokeWidth={1.7} />
                <span>{borderLabel(selectedItem.borderStyle)}</span>
              </button>

              <button
                id="btn-toggle-shadow"
                type="button"
                className={`inspector-btn ${selectedItem.shadow ? 'active' : ''}`}
                onClick={() => onUpdateSelected({ shadow: !selectedItem.shadow })}
              >
                <Layers size={14} strokeWidth={1.7} />
                <span>{t(lang, 'shadowToggle')}</span>
              </button>

              <button
                id="btn-flip-h"
                type="button"
                className="inspector-btn"
                onClick={() => onUpdateSelected({ flipX: !selectedItem.flipX })}
                title={t(lang, 'flipHorizontal')}
              >
                <FlipHorizontal2 size={14} strokeWidth={1.7} />
              </button>
            </>
          )}

          <div className="inspector-divider" />

          <button
            id="btn-layer-up"
            type="button"
            className="inspector-btn"
            onClick={() => onMoveLayer('up')}
            title={t(lang, 'bringForward')}
          >
            <ArrowUpToLine size={14} strokeWidth={1.7} />
          </button>
          <button
            id="btn-layer-down"
            type="button"
            className="inspector-btn"
            onClick={() => onMoveLayer('down')}
            title={t(lang, 'sendBackward')}
          >
            <ArrowDownToLine size={14} strokeWidth={1.7} />
          </button>

          <button
            id="btn-goal-tag"
            type="button"
            className={`inspector-btn ${selectedItem.achieved ? 'active' : ''}`}
            onClick={onOpenGoalModal}
          >
            <Award size={14} strokeWidth={1.8} />
            <span>{t(lang, 'goalTagBtn')}</span>
          </button>

          <button
            id="btn-delete-item"
            type="button"
            className="inspector-btn danger"
            onClick={onDeleteSelected}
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

      {/* Main Minimalist Floating Studio Dock — Fits 100% inside 390px mobile without cutoff */}
      <div className="floating-dock" id="studio-floating-dock">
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
