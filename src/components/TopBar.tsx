import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarCheck2,
  Cloud,
  Download,
  Feather,
  FolderKanban,
  HelpCircle,
  Image as ImageIcon,
  LayoutGrid,
  MessageSquarePlus,
  MoonStar,
  Palette,
  Play,
  Redo2,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BOARD_RATIOS,
  type ActiveTab,
  type BoardFilterId,
  type BoardItem,
  type BoardRatioId,
  type BoardThemeId,
  type Language,
} from '../types/board';
import { BOARD_THEMES, getThemeById } from '../data/themes';
import { t } from '../i18n/translations';
import { BOARD_FILTERS, extractBoardColorDna, type BoardColorDna } from '../utils/colorDna';
import { fileToOptimizedDataUrl, toSafeCssUrl } from '../utils/storage';
import { useFocusTrap } from '../hooks/useFocusTrap';
import type { CloudUserProfile } from '../utils/supabaseClient';
import type { CloudSyncState } from '../utils/cloudSync';

interface TopBarProps {
  lang: Language;
  onLangChange: (lang: Language) => void;
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onPreloadTab?: (tab: ActiveTab) => void;
  boardTitle: string;
  boardCount: number;
  items: BoardItem[];
  hasSealedCapsule: boolean;
  hasPlanSteps?: boolean;
  suppressMinimalWhileHydrating?: boolean;
  ritualNeedsCheckIn?: boolean;
  onOpenBoards: () => void;
  onOpenGuide: () => void;
  onOpenFeedback: () => void;
  onOpenInstallApp?: () => void;
  onOpenMindMovie: () => void;
  onOpenRitual: () => void;
  themeId: BoardThemeId;
  boardFilter: BoardFilterId;
  customBgColor?: string;
  customBgImage?: string;
  showSignature: boolean;
  onThemeChange: (id: BoardThemeId) => void;
  onBoardFilterChange: (id: BoardFilterId) => void;
  onCustomBgColorChange: (color: string | undefined) => void;
  onCustomBgImageChange: (dataUrl: string | undefined) => void;
  onToggleSignature: () => void;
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
  cloudUser?: CloudUserProfile | null;
  cloudSyncState?: CloudSyncState;
  onOpenAccount?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  lang,
  onLangChange,
  activeTab,
  onTabChange,
  onPreloadTab,
  boardTitle,
  boardCount,
  items,
  hasSealedCapsule,
  hasPlanSteps = false,
  suppressMinimalWhileHydrating = false,
  ritualNeedsCheckIn = false,
  onOpenBoards,
  onOpenGuide,
  onOpenFeedback,
  onOpenInstallApp,
  onOpenMindMovie,
  onOpenRitual,
  themeId,
  boardFilter,
  customBgColor,
  customBgImage,
  showSignature,
  onThemeChange,
  onBoardFilterChange,
  onCustomBgColorChange,
  onCustomBgImageChange,
  onToggleSignature,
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
  cloudUser = null,
  cloudSyncState = 'idle',
  onOpenAccount,
}) => {
  const [showMobileSettings, setShowMobileSettings] = useState(false);
  const [showThemePopover, setShowThemePopover] = useState(false);
  const [colorDna, setColorDna] = useState<BoardColorDna | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);
  const themeRef = useRef<HTMLDivElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const latestItemsRef = useRef<BoardItem[]>(items);

  useFocusTrap(mobileSheetRef, showMobileSettings);

  useEffect(() => {
    latestItemsRef.current = items;
  }, [items]);

  const activeTheme = getThemeById(themeId);
  const activeSwatch = customBgColor || activeTheme.swatch;
  const closeLabel = lang === 'tr' ? 'Kapat' : 'Close';

  const itemsImageSignature = useMemo(
    () =>
      items
        .filter((i) => i.type === 'image' && i.src)
        .map((i) => `${i.id}:${i.src?.length ?? 0}:${i.src?.slice(-20) ?? ''}:${i.warmHarmony ? 1 : 0}`)
        .join('|'),
    [items]
  );

  useEffect(() => {
    if (!showMobileSettings && !showThemePopover) return;
    const onOutside = (e: PointerEvent) => {
      if (showMobileSettings && settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setShowMobileSettings(false);
      }
      if (showThemePopover && themeRef.current && !themeRef.current.contains(e.target as Node)) {
        setShowThemePopover(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowMobileSettings(false);
        setShowThemePopover(false);
      }
    };
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showMobileSettings, showThemePopover]);

  // Extract real 5-color 2027 Color DNA on-device ONLY when popover opens or image sources / filter change (never on drag)
  useEffect(() => {
    if (!showThemePopover && !showMobileSettings) return;
    let cancelled = false;
    extractBoardColorDna(latestItemsRef.current, boardFilter)
      .then((dna) => {
        if (!cancelled) setColorDna(dna);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showThemePopover, showMobileSettings, itemsImageSignature, boardFilter]);

  const handleUploadCustomBg = async (file: File) => {
    try {
      const res = await fileToOptimizedDataUrl(file, 1600);
      onCustomBgImageChange(res.dataUrl);
    } catch {
      // Ignore invalid image file
    }
  };

  const renderHarmonyAndDna = (idPrefix: string, isMobile: boolean) => (
    <>
      <span className="mobile-settings-label">{t(lang, 'boardHarmonyLabel')}</span>
      <div className="film-filter-row">
        {BOARD_FILTERS.map((flt) => (
          <button
            key={flt.id}
            id={`${idPrefix}${flt.id}`}
            type="button"
            className={`film-filter-chip ${boardFilter === flt.id ? 'active' : ''}`}
            onClick={() => onBoardFilterChange(flt.id)}
          >
            <span className="film-filter-dot" style={{ background: flt.swatch }} />
            <span>{lang === 'tr' ? flt.labelTr : flt.labelEn}</span>
          </button>
        ))}
      </div>

      {colorDna && colorDna.swatches.length > 0 && (
        <div
          className="color-dna-card"
          id={isMobile ? undefined : 'board-color-dna-card'}
          style={isMobile ? { marginTop: 4 } : undefined}
        >
          <div className="color-dna-head">
            <span className="color-dna-eyebrow">
              <Sparkles size={11} />
              <span>{t(lang, 'colorDnaTitle')}</span>
            </span>
            <div className="color-dna-swatches">
              {colorDna.swatches.map((sw) => (
                <span
                  key={sw.hex}
                  className="color-dna-dot"
                  style={{ backgroundColor: sw.hex }}
                  title={sw.hex}
                />
              ))}
            </div>
          </div>
          <div className="color-dna-aura">
            {lang === 'tr' ? colorDna.auraTitleTr : colorDna.auraTitleEn}
          </div>
        </div>
      )}
    </>
  );

  const hasCompanionWorkspaceData = hasSealedCapsule || astroEnabled || hasPlanSteps;
  const isMinimalEmptyStudio =
    activeTab === 'studio' &&
    items.length === 0 &&
    !hasCompanionWorkspaceData &&
    !suppressMinimalWhileHydrating;

  return (
    <header className={`topbar ${isMinimalEmptyStudio ? 'topbar--minimal' : ''}`} id="mine-topbar">
      {/* Hidden input for custom board wallpaper upload */}
      <input
        ref={bgFileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleUploadCustomBg(file);
          e.target.value = '';
        }}
      />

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

          {(!isMinimalEmptyStudio || boardCount > 1) && (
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
          )}

          {!isMinimalEmptyStudio && (
            <button
              id="btn-open-guide"
              type="button"
              className="guide-chip-btn"
              onClick={onOpenGuide}
              title={t(lang, 'guideBtnTitle')}
              aria-label={t(lang, 'guideBtnTitle')}
            >
              <HelpCircle size={14} strokeWidth={1.9} />
              <span>{lang === 'tr' ? 'Rehber' : 'Guide'}</span>
            </button>
          )}
        </div>

        {/* Desktop inline segmented navigation (revealed once board starts or on non-studio tabs) */}
        {!isMinimalEmptyStudio && (
          <nav
            className="segmented-nav topbar-nav-desktop"
            aria-label={lang === 'tr' ? 'Ana çalışma alanı gezintisi' : 'Main workspace navigation'}
          >
            <button
              id="nav-studio"
              className={`segmented-btn ${activeTab === 'studio' ? 'active' : ''}`}
              aria-current={activeTab === 'studio' ? 'page' : undefined}
              onClick={() => onTabChange('studio')}
              type="button"
            >
              <LayoutGrid size={15} strokeWidth={1.7} />
              <span>{t(lang, 'tabStudio')}</span>
            </button>
            <button
              id="nav-plan"
              className={`segmented-btn ${activeTab === 'plan' ? 'active' : ''}`}
              aria-current={activeTab === 'plan' ? 'page' : undefined}
              onMouseEnter={() => onPreloadTab?.('plan')}
              onPointerDown={() => onPreloadTab?.('plan')}
              onClick={() => onTabChange('plan')}
              type="button"
            >
              <CalendarCheck2 size={15} strokeWidth={1.7} />
              <span>{t(lang, 'tabPlan')}</span>
            </button>
            <button
              id="nav-astrology"
              className={`segmented-btn ${activeTab === 'astrology' ? 'active' : ''}`}
              aria-current={activeTab === 'astrology' ? 'page' : undefined}
              onMouseEnter={() => onPreloadTab?.('astrology')}
              onPointerDown={() => onPreloadTab?.('astrology')}
              onClick={() => onTabChange('astrology')}
              type="button"
              style={{ opacity: astroEnabled || activeTab === 'astrology' ? 1 : 0.65 }}
            >
              <MoonStar size={15} strokeWidth={1.7} />
              <span>{t(lang, 'tabAstrology')}</span>
            </button>
            <button
              id="nav-capsule"
              className={`segmented-btn ${activeTab === 'capsule' ? 'active' : ''}`}
              aria-current={activeTab === 'capsule' ? 'page' : undefined}
              onMouseEnter={() => onPreloadTab?.('capsule')}
              onPointerDown={() => onPreloadTab?.('capsule')}
              onClick={() => onTabChange('capsule')}
              type="button"
              title={t(lang, 'capsuleBtnTitle')}
            >
              <Feather size={14} strokeWidth={1.8} />
              <span>{t(lang, 'tabCapsule')}</span>
              {hasSealedCapsule && <span className="nav-wax-dot" aria-hidden="true" />}
            </button>
          </nav>
        )}

        <div className="topbar-right">
          {activeTab === 'studio' && !isMinimalEmptyStudio && (
            <>
              {/* Desktop 12-Theme + Analog Film Harmony + Color DNA Popover */}
              <div className="theme-popover-anchor hide-mobile" ref={themeRef}>
                <button
                  id="btn-open-theme-picker"
                  type="button"
                  className={`theme-picker-trigger ${showThemePopover ? 'active' : ''}`}
                  aria-expanded={showThemePopover}
                  onClick={() => setShowThemePopover((v) => !v)}
                  title={t(lang, 'themePickerTitle')}
                >
                  <span
                    className="theme-trigger-swatch"
                    style={{
                      backgroundColor: activeSwatch,
                      backgroundImage: toSafeCssUrl(customBgImage),
                      backgroundSize: 'cover',
                    }}
                  />
                  <span>{t(lang, 'themeLabel')}</span>
                  <Palette size={13} strokeWidth={1.8} style={{ opacity: 0.72 }} />
                </button>

                {showThemePopover && (
                  <div className="theme-picker-popover" id="theme-picker-popover" role="dialog" aria-label={t(lang, 'themePickerTitle')}>
                    <div className="mobile-settings-head">
                      <span>{t(lang, 'themePickerTitle')}</span>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ height: 24, minWidth: 24 }}
                        onClick={() => setShowThemePopover(false)}
                        aria-label={closeLabel}
                      >
                        <X size={13} />
                      </button>
                    </div>

                    <div className="theme-popover-grid">
                      {BOARD_THEMES.map((theme) => {
                        const isSelected = !customBgColor && !customBgImage && themeId === theme.id;
                        return (
                          <button
                            key={theme.id}
                            id={`theme-${theme.id}`}
                            type="button"
                            className={`theme-tile-btn ${isSelected ? 'active' : ''}`}
                            onClick={() => {
                              onCustomBgColorChange(undefined);
                              onCustomBgImageChange(undefined);
                              onThemeChange(theme.id);
                            }}
                          >
                            <span
                              className={`theme-tile-swatch board-texture-${theme.texture}`}
                              style={{ backgroundColor: theme.swatch }}
                            />
                            <span className="theme-tile-name">
                              {lang === 'tr' ? theme.nameTr : theme.nameEn}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="theme-harmony-section">
                      {renderHarmonyAndDna('filter-', false)}
                    </div>

                    {/* Custom Color + Custom Wallpaper + Watermark Toggle */}
                    <div className="theme-custom-controls">
                      <label className="theme-custom-color-row">
                        <span className="theme-custom-label">{t(lang, 'themeCustomColor')}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <input
                            id="input-custom-bg-color"
                            type="color"
                            className="theme-color-picker"
                            value={customBgColor || activeTheme.canvasBg}
                            onChange={(e) => {
                              onCustomBgImageChange(undefined);
                              onCustomBgColorChange(e.target.value);
                            }}
                          />
                          {customBgColor && (
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ height: 24, minWidth: 24 }}
                              onClick={() => onCustomBgColorChange(undefined)}
                              title={t(lang, 'cancelBtn')}
                              aria-label={t(lang, 'cancelBtn')}
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      </label>

                      <div className="theme-custom-bg-row">
                        <button
                          id="btn-upload-custom-bg"
                          type="button"
                          className="btn-secondary"
                          style={{ flex: 1, height: 32, fontSize: 12 }}
                          onClick={() => bgFileInputRef.current?.click()}
                        >
                          <ImageIcon size={13} />
                          <span>{t(lang, 'themeCustomImage')}</span>
                        </button>
                        {customBgImage && (
                          <button
                            id="btn-clear-custom-bg"
                            type="button"
                            className="icon-btn"
                            style={{ height: 32, minWidth: 32, border: '1px solid var(--border-strong)' }}
                            onClick={() => onCustomBgImageChange(undefined)}
                            title={t(lang, 'themeCustomImageClear')}
                            aria-label={t(lang, 'themeCustomImageClear')}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>

                      <label className="checkbox-row" style={{ fontSize: 12, paddingTop: 2 }}>
                        <input
                          id="toggle-board-signature"
                          type="checkbox"
                          checked={showSignature}
                          onChange={onToggleSignature}
                        />
                        <span>{t(lang, 'themeShowSignature')}</span>
                      </label>
                    </div>
                  </div>
                )}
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
                  aria-label={t(lang, 'clockSafeZone')}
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
                aria-label={t(lang, 'undo')}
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
                aria-label={t(lang, 'redo')}
              >
                <Redo2 size={15} strokeWidth={1.7} />
              </button>

              <button
                id="btn-sound"
                type="button"
                className="icon-btn hide-mobile"
                onClick={onToggleSound}
                title={soundEnabled ? t(lang, 'soundOn') : t(lang, 'soundOff')}
                aria-label={soundEnabled ? t(lang, 'soundOn') : t(lang, 'soundOff')}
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

              <button
                id="btn-open-ritual"
                type="button"
                className="icon-btn hide-mobile ritual-bell-btn"
                onClick={onOpenRitual}
                title={lang === 'tr' ? 'Günlük 15 sn Odak & Bildirimler' : 'Daily 15s Focus & Alerts'}
                aria-label={lang === 'tr' ? 'Günlük 15 sn Odak & Bildirimler' : 'Daily 15s Focus & Alerts'}
              >
                <Bell size={15} strokeWidth={1.85} />
                {ritualNeedsCheckIn && <span className="ritual-bell-dot" aria-hidden="true" />}
              </button>

              {/* Mobile Studio Settings Sheet Trigger */}
              <div className="mobile-settings-anchor show-mobile-only" ref={settingsRef}>
                <button
                  id="btn-mobile-settings"
                  type="button"
                  className={`icon-btn mobile-settings-trigger ${showMobileSettings ? 'active' : ''}`}
                  aria-expanded={showMobileSettings}
                  onClick={() => setShowMobileSettings((v) => !v)}
                  title={t(lang, 'studioSettingsTitle')}
                  aria-label={t(lang, 'studioSettingsTitle')}
                >
                  <SlidersHorizontal size={15} strokeWidth={1.8} />
                </button>

                {showMobileSettings && (
                  <div
                    ref={mobileSheetRef}
                    className="mobile-settings-popover"
                    id="mobile-settings-sheet"
                    role="dialog"
                    aria-modal="true"
                    aria-label={t(lang, 'studioSettingsTitle')}
                  >
                    <div className="mobile-settings-head">
                      <span>{t(lang, 'studioSettingsTitle')}</span>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ height: 32, minWidth: 32 }}
                        onClick={() => setShowMobileSettings(false)}
                        aria-label={closeLabel}
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <div className="mobile-settings-section">
                      <span className="mobile-settings-label">{t(lang, 'themeLabel')} (12)</span>
                      <div className="mobile-themes-row">
                        {BOARD_THEMES.map((theme) => (
                          <button
                            key={theme.id}
                            id={`mobile-theme-${theme.id}`}
                            type="button"
                            className={`mobile-theme-pill ${!customBgColor && !customBgImage && themeId === theme.id ? 'active' : ''}`}
                            onClick={() => {
                              onCustomBgColorChange(undefined);
                              onCustomBgImageChange(undefined);
                              onThemeChange(theme.id);
                            }}
                          >
                            <span
                              className="theme-dot"
                              style={{ backgroundColor: theme.swatch, width: 13, height: 13 }}
                            />
                            <span>{lang === 'tr' ? theme.nameTr : theme.nameEn}</span>
                          </button>
                        ))}
                      </div>

                      <div className="mobile-custom-bg-row">
                        <label className="mobile-color-chip">
                          <span>{t(lang, 'themeCustomColor')}</span>
                          <input
                            type="color"
                            className="theme-color-picker"
                            value={customBgColor || activeTheme.canvasBg}
                            onChange={(e) => {
                              onCustomBgImageChange(undefined);
                              onCustomBgColorChange(e.target.value);
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ flex: 1, height: 34, fontSize: 11.5, padding: '0 8px' }}
                          onClick={() => bgFileInputRef.current?.click()}
                        >
                          <ImageIcon size={12} />
                          <span>{t(lang, 'themeCustomImage')}</span>
                        </button>
                      </div>
                    </div>

                    {/* Mobile Analog Film Tone & Color DNA */}
                    <div className="mobile-settings-section">
                      {renderHarmonyAndDna('mobile-filter-', true)}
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

                    <label className="checkbox-row" style={{ fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={showSignature}
                        onChange={onToggleSignature}
                      />
                      <span>{t(lang, 'themeShowSignature')}</span>
                    </label>

                    <button
                      id="mobile-btn-ritual"
                      type="button"
                      className="btn-accent"
                      style={{ width: '100%', height: 38, fontSize: 12.5 }}
                      onClick={() => {
                        setShowMobileSettings(false);
                        onOpenRitual();
                      }}
                    >
                      <Bell size={13} />
                      <span>{lang === 'tr' ? 'Günlük 15 sn Odak & Bildirimler' : 'Daily 15s Focus & Alerts'}</span>
                    </button>

                    <button
                      id="mobile-btn-mind-movie"
                      type="button"
                      className="btn-primary"
                      style={{ width: '100%', height: 38, fontSize: 12.5 }}
                      onClick={() => {
                        setShowMobileSettings(false);
                        onOpenMindMovie();
                      }}
                    >
                      <Play size={13} />
                      <span>{t(lang, 'mindMovieBtn')}</span>
                    </button>

                    <button
                      id="mobile-btn-guide"
                      type="button"
                      className="btn-secondary"
                      style={{ width: '100%', height: 38, fontSize: 12 }}
                      onClick={() => {
                        setShowMobileSettings(false);
                        onOpenGuide();
                      }}
                    >
                      <HelpCircle size={13} />
                      <span>{t(lang, 'guideMobileBtn')}</span>
                    </button>

                    {onOpenInstallApp && (
                      <button
                        id="mobile-btn-install-app"
                        type="button"
                        className="btn-secondary"
                        style={{ width: '100%', height: 38, fontSize: 12 }}
                        onClick={() => {
                          setShowMobileSettings(false);
                          onOpenInstallApp();
                        }}
                      >
                        <Smartphone size={13} />
                        <span>{lang === 'tr' ? 'Uygulamayı Kur' : 'Install App'}</span>
                      </button>
                    )}

                    <button
                      id="mobile-btn-feedback"
                      type="button"
                      className="btn-secondary"
                      style={{ width: '100%', height: 38, fontSize: 12 }}
                      onClick={() => {
                        setShowMobileSettings(false);
                        onOpenFeedback();
                      }}
                    >
                      <MessageSquarePlus size={13} />
                      <span>{lang === 'tr' ? 'Öneri Bırak' : 'Feedback'}</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {onOpenAccount && (
            <button
              id="btn-topbar-account"
              type="button"
              className={`topbar-account-btn ${cloudUser ? 'is-signed-in' : ''}`}
              onClick={onOpenAccount}
              title={
                cloudUser
                  ? `@${cloudUser.username}`
                  : lang === 'tr'
                    ? 'Bulut Hesabı (İsteğe Bağlı)'
                    : 'Cloud Account (Optional)'
              }
            >
              {cloudUser ? (
                <>
                  <span className={`topbar-account-dot is-${cloudSyncState}`} aria-hidden="true" />
                  <span className="topbar-account-handle">@{cloudUser.username}</span>
                </>
              ) : (
                <>
                  <Cloud size={13} strokeWidth={2} />
                  <User size={13} strokeWidth={2} style={{ display: 'none' }} />
                  <span>{lang === 'tr' ? 'Bulut' : 'Cloud'}</span>
                </>
              )}
            </button>
          )}

          <div
            className="lang-toggle"
            role="group"
            aria-label={lang === 'tr' ? 'Dil seçimi' : 'Language switch'}
          >
            <button
              id="lang-tr"
              type="button"
              className={`lang-pill ${lang === 'tr' ? 'active' : ''}`}
              aria-pressed={lang === 'tr'}
              onClick={() => onLangChange('tr')}
            >
              TR
            </button>
            <button
              id="lang-en"
              type="button"
              className={`lang-pill ${lang === 'en' ? 'active' : ''}`}
              aria-pressed={lang === 'en'}
              onClick={() => onLangChange('en')}
            >
              EN
            </button>
          </div>

          {activeTab === 'studio' && items.length > 0 && (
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
          {activeTab === 'studio' && items.length === 0 && suppressMinimalWhileHydrating && (
            <button
              type="button"
              className="btn-primary topbar-export-btn"
              disabled
              aria-hidden="true"
              tabIndex={-1}
              style={{ visibility: 'hidden', pointerEvents: 'none' }}
            >
              <Download size={14} strokeWidth={2} />
              <span className="label-full">{t(lang, 'exportBtn')}</span>
              <span className="label-short">{t(lang, 'exportShort')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Dedicated clean Row 2 mobile navigation bar (4 primary tabs — hidden on empty board) */}
      {!isMinimalEmptyStudio && (
        <nav
          className="segmented-nav topbar-nav-mobile"
          aria-label={lang === 'tr' ? 'Mobil çalışma alanı gezintisi' : 'Mobile workspace navigation'}
        >
          <button
            id="mobile-nav-studio"
            className={`segmented-btn ${activeTab === 'studio' ? 'active' : ''}`}
            aria-current={activeTab === 'studio' ? 'page' : undefined}
            onClick={() => onTabChange('studio')}
            type="button"
          >
            <LayoutGrid size={13} strokeWidth={1.7} />
            <span>{t(lang, 'tabStudio')}</span>
          </button>
          <button
            id="mobile-nav-plan"
            className={`segmented-btn ${activeTab === 'plan' ? 'active' : ''}`}
            aria-current={activeTab === 'plan' ? 'page' : undefined}
            onPointerDown={() => onPreloadTab?.('plan')}
            onClick={() => onTabChange('plan')}
            type="button"
          >
            <CalendarCheck2 size={13} strokeWidth={1.7} />
            <span>{t(lang, 'tabPlan')}</span>
          </button>
          <button
            id="mobile-nav-astrology"
            className={`segmented-btn ${activeTab === 'astrology' ? 'active' : ''}`}
            aria-current={activeTab === 'astrology' ? 'page' : undefined}
            onPointerDown={() => onPreloadTab?.('astrology')}
            onClick={() => onTabChange('astrology')}
            type="button"
            style={{ opacity: astroEnabled || activeTab === 'astrology' ? 1 : 0.65 }}
          >
            <MoonStar size={13} strokeWidth={1.7} />
            <span>{t(lang, 'tabAstrology')}</span>
          </button>
          <button
            id="mobile-nav-capsule"
            className={`segmented-btn ${activeTab === 'capsule' ? 'active' : ''}`}
            aria-current={activeTab === 'capsule' ? 'page' : undefined}
            onPointerDown={() => onPreloadTab?.('capsule')}
            onClick={() => onTabChange('capsule')}
            type="button"
          >
            <Feather size={13} strokeWidth={1.8} />
            <span>{t(lang, 'tabCapsule')}</span>
            {hasSealedCapsule && <span className="nav-wax-dot" aria-hidden="true" />}
          </button>
        </nav>
      )}
    </header>
  );
};
