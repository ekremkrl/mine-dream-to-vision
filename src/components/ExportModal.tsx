import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Laptop,
  Smartphone,
  Sparkles,
  SplitSquareVertical,
  Tablet,
  X,
} from 'lucide-react';
import {
  BOARD_RATIOS,
  type BoardItem,
  type BoardRatioId,
  type BoardState,
  type Language,
} from '../types/board';
import { t } from '../i18n/translations';
import { renderBoardToDataUrl } from '../utils/geometry';
import { fileToOptimizedDataUrl } from '../utils/storage';
import {
  renderBeforeAfterStoryCard,
  renderBoardToReelsVideo,
  renderWrappedStoryCard,
  type ReelsPacing,
  type ReelsVideoResult,
} from '../utils/videoExport';

export type ExportTab = 'png' | 'mockup' | 'video' | 'wrapped' | 'before-after';
type MockupDevice = 'phone' | 'laptop' | 'tablet';

const DEVICE_IDEAL_RATIO: Record<MockupDevice, BoardRatioId> = {
  phone: 'phone',
  laptop: 'desktop',
  tablet: 'poster',
};

interface ExportModalProps {
  state: BoardState;
  lang: Language;
  initialTab?: ExportTab;
  initialBeforeAfterItemId?: string | null;
  onUpdateItem: (id: string, patch: Partial<BoardItem>, commitHistory?: boolean) => void;
  onRatioChange?: (id: BoardRatioId) => void;
  onClose: () => void;
  onDownloaded: (msg?: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  state,
  lang,
  initialTab = 'png',
  initialBeforeAfterItemId = null,
  onUpdateItem,
  onRatioChange,
  onClose,
  onDownloaded,
}) => {
  const [tab, setTab] = useState<ExportTab>(initialTab);
  const [mockupDevice, setMockupDevice] = useState<MockupDevice>(() => {
    if (state.ratioId === 'phone') return 'phone';
    if (state.ratioId === 'poster') return 'tablet';
    return 'laptop';
  });
  const [includeSignature, setIncludeSignature] = useState(state.showSignature !== false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [rendering, setRendering] = useState<boolean>(true);

  // Reels Video state
  const [videoPacing, setVideoPacing] = useState<ReelsPacing>('cinematic');
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [videoRendering, setVideoRendering] = useState<boolean>(false);
  const [videoResult, setVideoResult] = useState<ReelsVideoResult | null>(null);
  const [videoError, setVideoError] = useState<string>('');

  // 2027 Wrapped Story Card state
  const [wrappedUrl, setWrappedUrl] = useState<string>('');

  // V2.2: Before / After ("Dreamed It -> Lived It") Story Card state
  const eligibleItems = useMemo(
    () => state.items.filter((i) => i.type === 'image' && i.src && !i.isSticker),
    [state.items]
  );
  const [selectedBaId, setSelectedBaId] = useState<string>(() => {
    if (initialBeforeAfterItemId && eligibleItems.some((i) => i.id === initialBeforeAfterItemId)) {
      return initialBeforeAfterItemId;
    }
    const withProof = eligibleItems.find((i) => i.achievedPhotoSrc);
    if (withProof) return withProof.id;
    const achieved = eligibleItems.find((i) => i.achieved);
    if (achieved) return achieved.id;
    return eligibleItems[0]?.id || '';
  });
  const [demoPreviewSrc, setDemoPreviewSrc] = useState<string>('');
  const [beforeAfterUrl, setBeforeAfterUrl] = useState<string>('');
  const baFileInputRef = useRef<HTMLInputElement | null>(null);

  const activeBaItem = useMemo(
    () => eligibleItems.find((i) => i.id === selectedBaId) || eligibleItems[0] || null,
    [eligibleItems, selectedBaId]
  );

  const effectiveRealPhoto = activeBaItem?.achievedPhotoSrc || demoPreviewSrc;

  useEffect(() => {
    let cancelled = false;
    renderBoardToDataUrl(state, lang, { scale: 2, includeSignature })
      .then((url) => {
        if (!cancelled) {
          setPreviewUrl(url);
          setRendering(false);
        }
      })
      .catch(() => {
        if (!cancelled) setRendering(false);
      });
    return () => {
      cancelled = true;
    };
  }, [state, lang, includeSignature]);

  useEffect(() => {
    return () => {
      if (videoResult?.url) URL.revokeObjectURL(videoResult.url);
    };
  }, [videoResult]);

  // Lazy-render 2027 Wrapped Story Card
  useEffect(() => {
    if (tab !== 'wrapped' || wrappedUrl) return;
    let cancelled = false;
    renderWrappedStoryCard(state, lang)
      .then((url) => {
        if (!cancelled) setWrappedUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tab, wrappedUrl, state, lang]);

  // Render Before / After Story Card whenever selected item or real photo changes
  useEffect(() => {
    if (tab !== 'before-after' || !activeBaItem || !effectiveRealPhoto) {
      return;
    }
    let cancelled = false;
    renderBeforeAfterStoryCard({
      state,
      item: activeBaItem,
      realPhotoSrc: effectiveRealPhoto,
      lang,
    })
      .then((url) => {
        if (!cancelled) setBeforeAfterUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tab, activeBaItem, effectiveRealPhoto, state, lang]);

  const handleUploadRealMoment = async (file: File) => {
    if (!activeBaItem) return;
    try {
      const res = await fileToOptimizedDataUrl(file, 1400);
      setDemoPreviewSrc('');
      setBeforeAfterUrl('');
      onUpdateItem(
        activeBaItem.id,
        {
          achieved: true,
          achievedPhotoSrc: res.dataUrl,
          achievedDate: activeBaItem.achievedDate || new Date().toISOString().slice(0, 10),
        },
        true
      );
    } catch {
      // Ignore invalid image
    }
  };

  const handleUseDemoBeforeAfter = () => {
    if (!activeBaItem) return;
    const altItem = eligibleItems.find((i) => i.id !== activeBaItem.id && i.src) || activeBaItem;
    setBeforeAfterUrl('');
    setDemoPreviewSrc(altItem.src || '');
  };

  const handleGenerateVideo = async (overridePacing?: ReelsPacing) => {
    if (videoRendering) return;
    const chosen = overridePacing || videoPacing;
    setVideoError('');
    setVideoRendering(true);
    setVideoProgress(2);
    if (videoResult?.url) URL.revokeObjectURL(videoResult.url);
    setVideoResult(null);

    try {
      const res = await renderBoardToReelsVideo(
        state,
        lang,
        (pct) => setVideoProgress(pct),
        chosen
      );
      setVideoResult(res);
    } catch {
      setVideoError(t(lang, 'exportVideoUnsupported'));
    } finally {
      setVideoRendering(false);
    }
  };

  const handleDownloadPng = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `MINE-DreamToVision-${state.year}-${state.ratioId}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onDownloaded();
  };

  const handleDownloadVideo = () => {
    if (!videoResult) return;
    const link = document.createElement('a');
    link.href = videoResult.url;
    link.download = `MINE-${state.year}-Reels-Story.${videoResult.extension}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onDownloaded(t(lang, 'exportVideoDownloaded'));
  };

  const handleDownloadWrapped = () => {
    if (!wrappedUrl) return;
    const link = document.createElement('a');
    link.href = wrappedUrl;
    link.download = `MINE-${state.year}-Wrapped-Story.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onDownloaded(t(lang, 'exportWrappedDownloaded'));
  };

  const handleDownloadBeforeAfter = () => {
    if (!beforeAfterUrl) return;
    const link = document.createElement('a');
    link.href = beforeAfterUrl;
    link.download = `MINE-${state.year}-Dreamed-vs-Lived.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onDownloaded(t(lang, 'beforeAfterDownloaded'));
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card" id="export-modal" style={{ maxWidth: 780 }}>
        <div className="modal-header">
          <h2 className="modal-title">{t(lang, 'exportTitle')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* Export Mode Tabs */}
          <div className="cutout-tabs" role="tablist" style={{ marginBottom: 16 }}>
            <button
              id="export-tab-png"
              type="button"
              role="tab"
              aria-selected={tab === 'png'}
              className={`cutout-tab ${tab === 'png' ? 'active' : ''}`}
              onClick={() => setTab('png')}
            >
              <ImageIcon size={14} />
              <span>{t(lang, 'exportTabPng')}</span>
            </button>

            <button
              id="export-tab-mockup"
              type="button"
              role="tab"
              aria-selected={tab === 'mockup'}
              className={`cutout-tab ${tab === 'mockup' ? 'active' : ''}`}
              onClick={() => setTab('mockup')}
            >
              {state.ratioId === 'phone' ? <Smartphone size={14} /> : <Laptop size={14} />}
              <span>{t(lang, 'exportTabMockup')}</span>
            </button>

            <button
              id="export-tab-video"
              type="button"
              role="tab"
              aria-selected={tab === 'video'}
              className={`cutout-tab ${tab === 'video' ? 'active' : ''}`}
              onClick={() => setTab('video')}
            >
              <Film size={14} />
              <span>{t(lang, 'exportTabVideo')}</span>
            </button>

            <button
              id="export-tab-wrapped"
              type="button"
              role="tab"
              aria-selected={tab === 'wrapped'}
              className={`cutout-tab ${tab === 'wrapped' ? 'active' : ''}`}
              onClick={() => setTab('wrapped')}
            >
              <Sparkles size={14} />
              <span>{t(lang, 'exportTabWrapped')}</span>
            </button>

            <button
              id="export-tab-before-after"
              type="button"
              role="tab"
              aria-selected={tab === 'before-after'}
              className={`cutout-tab ${tab === 'before-after' ? 'active' : ''}`}
              onClick={() => setTab('before-after')}
            >
              <SplitSquareVertical size={14} />
              <span>{t(lang, 'beforeAfterTab')}</span>
            </button>
          </div>

          {/* TAB 1: High-Res 2x PNG */}
          {tab === 'png' && (
            <>
              <p className="control-hint" style={{ marginBottom: 14 }}>
                {t(lang, 'exportDesc')}
              </p>

              <div className="export-preview-stage">
                {rendering || !previewUrl ? (
                  <span style={{ fontSize: 13, color: '#78756E', padding: 48 }}>
                    {lang === 'tr' ? 'Yüksek kalite görsel hazırlanıyor...' : 'Rendering 2x high-resolution PNG...'}
                  </span>
                ) : (
                  <img
                    src={previewUrl}
                    alt="Exported vision board preview"
                    className="export-preview-img"
                  />
                )}
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={includeSignature}
                  onChange={(e) => {
                    setRendering(true);
                    setIncludeSignature(e.target.checked);
                  }}
                />
                <span>{t(lang, 'exportWatermarkToggle')}</span>
              </label>
            </>
          )}

          {/* TAB 2: Realistic Device Lock Screen / Laptop / Tablet Mockup with Live Switcher */}
          {tab === 'mockup' && (() => {
            const idealRatioId = DEVICE_IDEAL_RATIO[mockupDevice];
            const idealRatioMeta = BOARD_RATIOS[idealRatioId];
            const ratioDiffers = idealRatioId !== state.ratioId;

            return (
              <div className="mockup-stage">
                <div className="mockup-device-switcher" role="group" aria-label="Device preview selector">
                  <button
                    id="mockup-device-phone"
                    type="button"
                    className={`mockup-device-btn ${mockupDevice === 'phone' ? 'active' : ''}`}
                    onClick={() => setMockupDevice('phone')}
                  >
                    <Smartphone size={14} />
                    <span>{t(lang, 'mockupDevicePhone')}</span>
                  </button>
                  <button
                    id="mockup-device-laptop"
                    type="button"
                    className={`mockup-device-btn ${mockupDevice === 'laptop' ? 'active' : ''}`}
                    onClick={() => setMockupDevice('laptop')}
                  >
                    <Laptop size={14} />
                    <span>{t(lang, 'mockupDeviceLaptop')}</span>
                  </button>
                  <button
                    id="mockup-device-tablet"
                    type="button"
                    className={`mockup-device-btn ${mockupDevice === 'tablet' ? 'active' : ''}`}
                    onClick={() => setMockupDevice('tablet')}
                  >
                    <Tablet size={14} />
                    <span>{t(lang, 'mockupDeviceTablet')}</span>
                  </button>
                </div>

                {!previewUrl ? (
                  <span className="control-hint" style={{ padding: 48 }}>...</span>
                ) : mockupDevice === 'phone' ? (
                  <div className="phone-mockup-frame" id="phone-lockscreen-mockup">
                    <div className="phone-mockup-island" />
                    <img src={previewUrl} alt="Phone lock screen preview" className="phone-mockup-wallpaper" />
                    <div className="phone-mockup-clock">
                      <div className="phone-mockup-date">
                        {lang === 'tr' ? 'Cuma, 1 Ocak' : 'Friday, January 1'}
                      </div>
                      <div className="phone-mockup-time">09:41</div>
                    </div>
                    <div className="phone-mockup-homebar" />
                  </div>
                ) : mockupDevice === 'tablet' ? (
                  <div className="tablet-mockup-frame" id="tablet-ipad-mockup">
                    <div className="tablet-mockup-camera" />
                    <img src={previewUrl} alt="Tablet lock screen preview" className="tablet-mockup-wallpaper" />
                    <div className="tablet-mockup-clock">
                      <div className="tablet-mockup-date">
                        {lang === 'tr' ? 'Cuma, 1 Ocak 2027' : 'Friday, January 1, 2027'}
                      </div>
                      <div className="tablet-mockup-time">09:41</div>
                    </div>
                    <div className="tablet-mockup-homebar" />
                  </div>
                ) : (
                  <div className="laptop-mockup-wrap" id="laptop-desktop-mockup">
                    <div className="laptop-mockup-lid">
                      <div className="laptop-mockup-menubar">
                        <span></span>
                        <span>MINE {state.year}</span>
                        <span>09:41</span>
                      </div>
                      <img src={previewUrl} alt="Desktop wallpaper preview" className="laptop-mockup-wallpaper" />
                      <div className="laptop-mockup-dock">
                        <span /><span /><span /><span /><span />
                      </div>
                    </div>
                    <div className="laptop-mockup-base" />
                  </div>
                )}

                {ratioDiffers && onRatioChange && (
                  <div className="mockup-ratio-banner" id="mockup-ratio-banner">
                    <span>{t(lang, 'mockupRatioMismatchHint')}</span>
                    <button
                      id="btn-mockup-adapt-ratio"
                      type="button"
                      className="btn-secondary"
                      style={{ height: 30, fontSize: 12, padding: '0 12px', whiteSpace: 'nowrap' }}
                      onClick={() => {
                        setRendering(true);
                        onRatioChange(idealRatioId);
                      }}
                    >
                      {lang === 'tr' ? idealRatioMeta.labelTr : idealRatioMeta.labelEn} ({idealRatioMeta.ratioLabel}) · {t(lang, 'mockupAdaptRatioBtn')}
                    </button>
                  </div>
                )}

                <p className="control-hint" style={{ textAlign: 'center', marginTop: 10 }}>
                  {t(lang, 'exportMockupHint')}
                </p>
              </div>
            );
          })()}

          {/* TAB 3: Automatic 9:16 Reels / TikTok Making-Of Video */}
          {tab === 'video' && (
            <div className="video-export-stage">
              <p className="control-hint" style={{ marginBottom: 12 }}>
                {t(lang, 'exportVideoDesc')}
              </p>

              <div className="video-pacing-bar" role="group" aria-label="Video duration">
                <button
                  id="video-pacing-cinematic"
                  type="button"
                  className={`shape-btn ${videoPacing === 'cinematic' ? 'active' : ''}`}
                  disabled={videoRendering}
                  onClick={() => setVideoPacing('cinematic')}
                >
                  {t(lang, 'exportVideoPacingCinematic')}
                </button>
                <button
                  id="video-pacing-fast"
                  type="button"
                  className={`shape-btn ${videoPacing === 'fast' ? 'active' : ''}`}
                  disabled={videoRendering}
                  onClick={() => setVideoPacing('fast')}
                >
                  {t(lang, 'exportVideoPacingFast')}
                </button>
                {videoResult && !videoRendering && (
                  <button
                    id="btn-regenerate-reels-video"
                    type="button"
                    className="btn-secondary"
                    style={{ height: 34, fontSize: 12, marginLeft: 'auto' }}
                    onClick={() => handleGenerateVideo(videoPacing)}
                  >
                    <Film size={13} />
                    <span>{t(lang, 'exportVideoRegenerateBtn')}</span>
                  </button>
                )}
              </div>

              {videoResult ? (
                <div className="video-preview-wrap">
                  <video
                    id="reels-preview-video"
                    src={videoResult.url}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="reels-video-player"
                  />
                </div>
              ) : (
                <div className="video-generator-box">
                  <Film size={32} strokeWidth={1.4} color="#7D674C" />
                  {videoRendering ? (
                    <>
                      <p style={{ margin: '8px 0 4px', fontSize: 13.5, fontWeight: 600 }}>
                        {t(lang, 'exportVideoRendering')} ({videoProgress}%)
                      </p>
                      <div className="progress-track" style={{ width: '100%', maxWidth: 280 }}>
                        <div className="progress-fill" style={{ width: `${videoProgress}%` }} />
                      </div>
                    </>
                  ) : (
                    <>
                      <p style={{ margin: '6px 0 12px', fontSize: 13, color: 'var(--ink-secondary)', maxWidth: 380 }}>
                        {t(lang, 'exportVideoReadyHint')}
                      </p>
                      <button
                        id="btn-generate-reels-video"
                        type="button"
                        className="btn-accent"
                        disabled={state.items.length === 0}
                        onClick={() => handleGenerateVideo()}
                      >
                        <Film size={15} />
                        <span>{t(lang, 'exportVideoGenerateBtn')}</span>
                      </button>
                    </>
                  )}
                  {videoError && (
                    <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--stamp-red)' }}>
                      {videoError}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: 2027 Wrapped Instagram Story Summary Card (with 2027 Color DNA) */}
          {tab === 'wrapped' && (
            <div className="wrapped-export-stage">
              <p className="control-hint" style={{ marginBottom: 14 }}>
                {t(lang, 'exportWrappedDesc')}
              </p>
              <div className="export-preview-stage">
                {!wrappedUrl ? (
                  <span style={{ fontSize: 13, color: '#78756E', padding: 48 }}>
                    {lang === 'tr' ? '2027 Özet Kartı & Renk DNA’n hazırlanıyor...' : 'Crafting your 2027 Story Card & Color DNA...'}
                  </span>
                ) : (
                  <img
                    id="wrapped-story-preview"
                    src={wrappedUrl}
                    alt="2027 Vision Story Summary Card"
                    className="export-preview-img"
                    style={{ maxHeight: 400 }}
                  />
                )}
              </div>
            </div>
          )}

          {/* TAB 5: V2.2 "Dreamed It -> Lived It" Before / After Story Card */}
          {tab === 'before-after' && (
            <div className="before-after-stage" id="before-after-panel">
              <input
                ref={baFileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadRealMoment(f);
                  e.target.value = '';
                }}
              />

              <p className="control-hint" style={{ marginBottom: 12 }}>
                {t(lang, 'beforeAfterDesc')}
              </p>

              {eligibleItems.length === 0 ? (
                <div className="video-generator-box">
                  <p className="control-hint">{t(lang, 'beforeAfterEmptyHint')}</p>
                </div>
              ) : (
                <>
                  {/* Select which Vision Board visual to compare */}
                  <div className="ba-item-picker">
                    {eligibleItems.map((it) => (
                      <button
                        key={it.id}
                        type="button"
                        className={`ba-item-chip ${activeBaItem?.id === it.id ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedBaId(it.id);
                          setDemoPreviewSrc('');
                          setBeforeAfterUrl('');
                        }}
                      >
                        <img src={it.src} alt="" className="ba-item-chip-thumb" />
                        <span>{it.goalTitle || it.caption || (lang === 'tr' ? 'Görsel' : 'Visual')}</span>
                        {(it.achieved || it.achievedPhotoSrc) && (
                          <Check size={12} strokeWidth={2.6} style={{ color: 'var(--success)' }} />
                        )}
                      </button>
                    ))}
                  </div>

                  {/* Upload real photo + inline memory note controls */}
                  {activeBaItem && (
                    <div className="ba-controls-bar">
                      <button
                        id="btn-ba-upload-real"
                        type="button"
                        className="btn-accent"
                        style={{ height: 36, fontSize: 12.5 }}
                        onClick={() => baFileInputRef.current?.click()}
                      >
                        <Camera size={14} />
                        <span>
                          {activeBaItem.achievedPhotoSrc
                            ? t(lang, 'beforeAfterReplaceBtn')
                            : t(lang, 'beforeAfterUploadRealBtn')}
                        </span>
                      </button>

                      {!activeBaItem.achievedPhotoSrc && (
                        <button
                          id="btn-ba-demo-preview"
                          type="button"
                          className="btn-secondary"
                          style={{ height: 36, fontSize: 12.5 }}
                          onClick={handleUseDemoBeforeAfter}
                        >
                          <Sparkles size={13} />
                          <span>{t(lang, 'beforeAfterDemoBtn')}</span>
                        </button>
                      )}

                      <input
                        id="input-ba-memory-note"
                        type="text"
                        className="text-input"
                        style={{ flex: 1, minWidth: 180, height: 36, padding: '0 11px', fontSize: 12.5 }}
                        placeholder={t(lang, 'beforeAfterNotePlaceholder')}
                        value={activeBaItem.achievedNote || ''}
                        onChange={(e) => {
                          setBeforeAfterUrl('');
                          onUpdateItem(activeBaItem.id, { achievedNote: e.target.value }, false);
                        }}
                      />
                    </div>
                  )}

                  {/* Live 1080x1920 Before / After Card Preview */}
                  <div className="export-preview-stage" style={{ marginTop: 12 }}>
                    {!effectiveRealPhoto ? (
                      <div style={{ textAlign: 'center', padding: '32px 20px', maxWidth: 380 }}>
                        <SplitSquareVertical size={30} strokeWidth={1.4} color="#7D674C" />
                        <p className="control-hint" style={{ marginTop: 10 }}>
                          {t(lang, 'beforeAfterEmptyHint')}
                        </p>
                      </div>
                    ) : !beforeAfterUrl ? (
                      <span style={{ fontSize: 13, color: '#78756E', padding: 48 }}>
                        {lang === 'tr' ? 'Önce / Sonra Story kartın hazırlanıyor...' : 'Crafting your Before / After Story card...'}
                      </span>
                    ) : (
                      <img
                        id="before-after-story-preview"
                        src={beforeAfterUrl}
                        alt="Dreamed It vs Lived It Story Card"
                        className="export-preview-img"
                        style={{ maxHeight: 390 }}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer modal-footer-responsive">
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t(lang, 'cancelBtn')}
          </button>

          {(tab === 'png' || tab === 'mockup') && (
            <button
              id="btn-download-png"
              type="button"
              className="btn-primary"
              disabled={!previewUrl || rendering}
              onClick={handleDownloadPng}
            >
              <Download size={15} />
              <span>{t(lang, 'exportDownloadBtn')}</span>
            </button>
          )}

          {tab === 'video' && (
            <button
              id="btn-download-reels"
              type="button"
              className="btn-primary"
              disabled={!videoResult || videoRendering}
              onClick={handleDownloadVideo}
            >
              <Download size={15} />
              <span>{t(lang, 'exportVideoDownloadBtn')}</span>
            </button>
          )}

          {tab === 'wrapped' && (
            <button
              id="btn-download-wrapped"
              type="button"
              className="btn-primary"
              disabled={!wrappedUrl}
              onClick={handleDownloadWrapped}
            >
              <Download size={15} />
              <span>{t(lang, 'exportWrappedDownloadBtn')}</span>
            </button>
          )}

          {tab === 'before-after' && (
            <button
              id="btn-download-before-after"
              type="button"
              className="btn-primary"
              disabled={!beforeAfterUrl}
              onClick={handleDownloadBeforeAfter}
            >
              <Download size={15} />
              <span>{t(lang, 'beforeAfterDownloadBtn')}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
