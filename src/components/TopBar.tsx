import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarCheck2,
  Download,
  FolderKanban,
  LayoutGrid,
  MoonStar,
  Play,
  Redo2,
  SlidersHorizontal,
  Smartphone,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BOARD_RATIOS,
  type ActiveTab,
  type BoardRatioId,
  type BoardThemeId,
  type Language,
} from '../types/board';
import { BOARD_THEMES } from '../data/themes';
import { t } from '../i18n/translations';

interface TopBarProps {
  lang: Language;
  onLangChange: (lang: Language) => void;
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  boardTitle: string;
  boardCount: number;
  onOpenBoards: () => void;
  onOpenMindMovie: () => void;
  themeId: BoardThemeId;
  onThemeChange: (id: BoardThemeId) => void;
  ratioId: BoardRatioId;
  onRatioChange: (id: BoardRatioId) => void;
  showClockGuide: boolean;
  onToggleClockGuide: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenExport: () => void;
  astroEnabled: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  lang,
  onLangChange,
  activeTab,
  onTabChange,
  boardTitle,
  boardCount,
  onOpenBoards,
  onOpenMindMovie,
  themeId,
  onThemeChange,
  ratioId,
  onRatioChange,
  showClockGuide,
  onToggleClockGuide,
  soundEnabled,
  onToggleSound,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenExport,
  astroEnabled,
}) => {
  const [showMobileSettings, setShowMobileSettings] = useState(false);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showMobileSettings) return;
    const onOutside = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setShowMobileSettings(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [showMobileSettings]);

  return (
    <header className="topbar" id="mine-topbar">
      <div className="topbar-row-primary">
        <div className="topbar-brand-group">
          <div className="brand-mark">
            <div className="brand-logo-box">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="30" height="30" fill="none" aria-hidden="true">
                <rect width="64" height="64" rx="16" fill="#18181B" />
                <rect x="13" y="15" width="22" height="27" rx="3" transform="rotate(-7 24 28.5)" fill="#FAF9F6" fillOpacity="0.92" />
                <rect x="29" y="21" width="22" height="27" rx="3" transform="rotate(6 40 34.5)" fill="#E7DFD3" />
                <path d="M32 23.5L33.8 29.2L39.5 31L33.8 32.8L32 38.5L30.2 32.8L24.5 31L30.2 29.2L32 23.5Z" fill="#18181B" />
              </svg>
            </div>
            <div>
              <span className="brand-title">MINE</span>
              <span className="brand-sub" lang="en">{t(lang, 'brandSubtitle')}</span>
            </div>
          </div>

          <button
            id="btn-open-boards"
            type="button"
            className="boards-chip-btn"
            onClick={onOpenBoards}
            title={t(lang, 'boardsTitle')}
          >
            <FolderKanban size={14} strokeWidth={1.8} />
            <span className="boards-chip-title">{boardTitle}</span>
            {boardCount > 1 && <span className="boards-chip-count">{boardCount}</span>}
          </button>
        </div>

        {/* Desktop inline segmented navigation */}
        <nav className="segmented-nav topbar-nav-desktop" aria-label="Main workspace navigation">
          <button
            id="nav-studio"
            className={`segmented-btn ${activeTab === 'studio' ? 'active' : ''}`}
            onClick={() => onTabChange('studio')}
            type="button"
          >
            <LayoutGrid size={15} strokeWidth={1.7} />
            <span>{t(lang, 'tabStudio')}</span>
          </button>
          <button
            id="nav-plan"
            className={`segmented-btn ${activeTab === 'plan' ? 'active' : ''}`}
            onClick={() => onTabChange('plan')}
            type="button"
          >
            <CalendarCheck2 size={15} strokeWidth={1.7} />
            <span>{t(lang, 'tabPlan')}</span>
          </button>
          <button
            id="nav-astrology"
            className={`segmented-btn ${activeTab === 'astrology' ? 'active' : ''}`}
            onClick={() => onTabChange('astrology')}
            type="button"
            style={{ opacity: astroEnabled || activeTab === 'astrology' ? 1 : 0.65 }}
          >
            <MoonStar size={15} strokeWidth={1.7} />
            <span>{t(lang, 'tabAstrology')}</span>
          </button>
        </nav>

        <div className="topbar-right">
          {activeTab === 'studio' && (
            <>
              <div className="theme-swatches hide-mobile" title={t(lang, 'themeLabel')}>
                {BOARD_THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    id={`theme-${theme.id}`}
                    type="button"
                    className={`theme-dot ${themeId === theme.id ? 'active' : ''}`}
                    style={{ backgroundColor: theme.swatch }}
                    title={lang === 'tr' ? theme.nameTr : theme.nameEn}
                    aria-label={lang === 'tr' ? theme.nameTr : theme.nameEn}
                    onClick={() => onThemeChange(theme.id)}
                  />
                ))}
              </div>

              <select
                id="ratio-selector"
                className="pill-select hide-mobile"
                value={ratioId}
                onChange={(e) => onRatioChange(e.target.value as BoardRatioId)}
                aria-label={t(lang, 'ratioLabel')}
              >
                {(Object.keys(BOARD_RATIOS) as BoardRatioId[]).map((id) => (
                  <option key={id} value={id}>
                    {lang === 'tr' ? BOARD_RATIOS[id].labelTr : BOARD_RATIOS[id].labelEn} ({BOARD_RATIOS[id].ratioLabel})
                  </option>
                ))}
              </select>

              {ratioId === 'phone' && (
                <button
                  id="toggle-clock-guide"
                  type="button"
                  className={`icon-btn hide-mobile ${showClockGuide ? 'active' : ''}`}
                  onClick={onToggleClockGuide}
                  title={t(lang, 'clockSafeZone')}
                >
                  <Smartphone size={15} strokeWidth={1.7} />
                </button>
              )}

              <button
                id="btn-undo"
                type="button"
                className="icon-btn hide-mobile"
                onClick={onUndo}
                disabled={!canUndo}
                title={`${t(lang, 'undo')} (Ctrl+Z)`}
              >
                <Undo2 size={15} strokeWidth={1.7} />
              </button>

              <button
                id="btn-redo"
                type="button"
                className="icon-btn hide-mobile"
                onClick={onRedo}
                disabled={!canRedo}
                title={`${t(lang, 'redo')} (Ctrl+Y)`}
              >
                <Redo2 size={15} strokeWidth={1.7} />
              </button>

              <button
                id="btn-sound"
                type="button"
                className="icon-btn hide-mobile"
                onClick={onToggleSound}
                title={soundEnabled ? t(lang, 'soundOn') : t(lang, 'soundOff')}
              >
                {soundEnabled ? <Volume2 size={15} strokeWidth={1.7} /> : <VolumeX size={15} strokeWidth={1.7} />}
              </button>

              <button
                id="btn-mind-movie"
                type="button"
                className="icon-btn hide-mobile"
                onClick={onOpenMindMovie}
                title={t(lang, 'mindMovieBtn')}
                aria-label={t(lang, 'mindMovieBtn')}
              >
                <Play size={15} strokeWidth={1.9} />
              </button>

              {/* Mobile Studio Settings Sheet Trigger (Theme, Ratio, Undo/Redo, Sound, Mind Movie) */}
              <div className="mobile-settings-anchor show-mobile-only" ref={settingsRef}>
                <button
                  id="btn-mobile-settings"
                  type="button"
                  className={`icon-btn ${showMobileSettings ? 'active' : ''}`}
                  onClick={() => setShowMobileSettings((v) => !v)}
                  title={t(lang, 'studioSettingsTitle')}
                  aria-label={t(lang, 'studioSettingsTitle')}
                >
                  <SlidersHorizontal size={15} strokeWidth={1.8} />
                </button>

                {showMobileSettings && (
                  <div className="mobile-settings-popover" id="mobile-settings-sheet">
                    <div className="mobile-settings-head">
                      <span>{t(lang, 'studioSettingsTitle')}</span>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ height: 26, minWidth: 26 }}
                        onClick={() => setShowMobileSettings(false)}
                        aria-label="Close"
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <div className="mobile-settings-section">
                      <span className="mobile-settings-label">{t(lang, 'themeLabel')}</span>
                      <div className="mobile-themes-row">
                        {BOARD_THEMES.map((theme) => (
                          <button
                            key={theme.id}
                            id={`mobile-theme-${theme.id}`}
                            type="button"
                            className={`mobile-theme-pill ${themeId === theme.id ? 'active' : ''}`}
                            onClick={() => onThemeChange(theme.id)}
                          >
                            <span
                              className="theme-dot"
                              style={{ backgroundColor: theme.swatch, width: 14, height: 14 }}
                            />
                            <span>{lang === 'tr' ? theme.nameTr : theme.nameEn}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mobile-settings-section">
                      <span className="mobile-settings-label">{t(lang, 'ratioLabel')}</span>
                      <div className="mobile-ratios-row">
                        {(Object.keys(BOARD_RATIOS) as BoardRatioId[]).map((id) => (
                          <button
                            key={id}
                            id={`mobile-ratio-${id}`}
                            type="button"
                            className={`mobile-ratio-btn ${ratioId === id ? 'active' : ''}`}
                            onClick={() => onRatioChange(id)}
                          >
                            <span>{lang === 'tr' ? BOARD_RATIOS[id].labelTr : BOARD_RATIOS[id].labelEn}</span>
                            <small>{BOARD_RATIOS[id].ratioLabel}</small>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mobile-settings-actions">
                      <button
                        id="mobile-btn-undo"
                        type="button"
                        className="btn-secondary"
                        disabled={!canUndo}
                        onClick={onUndo}
                      >
                        <Undo2 size={14} />
                        <span>{t(lang, 'undo')}</span>
                      </button>
                      <button
                        id="mobile-btn-redo"
                        type="button"
                        className="btn-secondary"
                        disabled={!canRedo}
                        onClick={onRedo}
                      >
                        <Redo2 size={14} />
                        <span>{t(lang, 'redo')}</span>
                      </button>
                    </div>

                    <div className="mobile-settings-actions">
                      <button
                        id="mobile-btn-sound"
                        type="button"
                        className={`btn-secondary ${soundEnabled ? 'active-subtle' : ''}`}
                        onClick={onToggleSound}
                      >
                        {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                        <span>{soundEnabled ? t(lang, 'soundOn') : t(lang, 'soundOff')}</span>
                      </button>
                      {ratioId === 'phone' && (
                        <button
                          id="mobile-btn-clock"
                          type="button"
                          className={`btn-secondary ${showClockGuide ? 'active-subtle' : ''}`}
                          onClick={onToggleClockGuide}
                        >
                          <Smartphone size={14} />
                          <span>09:41</span>
                        </button>
                      )}
                    </div>

                    <button
                      id="mobile-btn-mind-movie"
                      type="button"
                      className="btn-primary"
                      style={{ width: '100%', height: 36 }}
                      onClick={() => {
                        setShowMobileSettings(false);
                        onOpenMindMovie();
                      }}
                    >
                      <Play size={14} />
                      <span>{t(lang, 'mindMovieBtn')}</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          <div className="lang-toggle" role="group" aria-label="Language switch">
            <button
              id="lang-tr"
              type="button"
              className={`lang-pill ${lang === 'tr' ? 'active' : ''}`}
              onClick={() => onLangChange('tr')}
            >
              TR
            </button>
            <button
              id="lang-en"
              type="button"
              className={`lang-pill ${lang === 'en' ? 'active' : ''}`}
              onClick={() => onLangChange('en')}
            >
              EN
            </button>
          </div>

          {activeTab === 'studio' && (
            <button
              id="btn-export-open"
              type="button"
              className="btn-primary topbar-export-btn"
              onClick={onOpenExport}
            >
              <Download size={14} strokeWidth={2} />
              <span className="label-full">{t(lang, 'exportBtn')}</span>
              <span className="label-short">{t(lang, 'exportShort')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Dedicated clean Row 2 mobile navigation bar (eliminates header overlap at 390px) */}
      <nav className="segmented-nav topbar-nav-mobile" aria-label="Mobile workspace navigation">
        <button
          id="mobile-nav-studio"
          className={`segmented-btn ${activeTab === 'studio' ? 'active' : ''}`}
          onClick={() => onTabChange('studio')}
          type="button"
        >
          <LayoutGrid size={14} strokeWidth={1.7} />
          <span>{t(lang, 'tabStudio')}</span>
        </button>
        <button
          id="mobile-nav-plan"
          className={`segmented-btn ${activeTab === 'plan' ? 'active' : ''}`}
          onClick={() => onTabChange('plan')}
          type="button"
        >
          <CalendarCheck2 size={14} strokeWidth={1.7} />
          <span>{t(lang, 'tabPlan')}</span>
        </button>
        <button
          id="mobile-nav-astrology"
          className={`segmented-btn ${activeTab === 'astrology' ? 'active' : ''}`}
          onClick={() => onTabChange('astrology')}
          type="button"
          style={{ opacity: astroEnabled || activeTab === 'astrology' ? 1 : 0.65 }}
        >
          <MoonStar size={14} strokeWidth={1.7} />
          <span>{t(lang, 'tabAstrology')}</span>
        </button>
      </nav>
    </header>
  );
};
