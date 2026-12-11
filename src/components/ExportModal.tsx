import React, { useEffect, useState } from 'react';
import {
  Download,
  Film,
  Image as ImageIcon,
  Laptop,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import type { BoardState, Language } from '../types/board';
import { t } from '../i18n/translations';
import { renderBoardToDataUrl } from '../utils/geometry';
import {
  renderBoardToReelsVideo,
  renderWrappedStoryCard,
  type ReelsPacing,
  type ReelsVideoResult,
} from '../utils/videoExport';

type ExportTab = 'png' | 'mockup' | 'video' | 'wrapped';

interface ExportModalProps {
  state: BoardState;
  lang: Language;
  onClose: () => void;
  onDownloaded: (msg?: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  state,
  lang,
  onClose,
  onDownloaded,
}) => {
  const [tab, setTab] = useState<ExportTab>('png');
  const [includeSignature, setIncludeSignature] = useState(state.showSignature !== false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [rendering, setRendering] = useState<boolean>(true);

  // Reels Video state
  const [videoPacing, setVideoPacing] = useState<ReelsPacing>('cinematic');
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [videoRendering, setVideoRendering] = useState<boolean>(false);
  const [videoResult, setVideoResult] = useState<ReelsVideoResult | null>(null);
  const [videoError, setVideoError] = useState<string>('');

  // 2027 Wrapped Story Card state (derived loading state: tab === 'wrapped' && !wrappedUrl)
  const [wrappedUrl, setWrappedUrl] = useState<string>('');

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

  // Lazy-render 2027 Wrapped Story Card cleanly when user opens the Wrapped tab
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

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card" id="export-modal" style={{ maxWidth: 740 }}>
        <div className="modal-header">
          <h2 className="modal-title">{t(lang, 'exportTitle')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* V2 Export Mode Tabs */}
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

          {/* TAB 2: Realistic Device Lock Screen / Laptop Mockup */}
          {tab === 'mockup' && (
            <div className="mockup-stage">
              {!previewUrl ? (
                <span className="control-hint">...</span>
              ) : state.ratioId === 'phone' ? (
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
              <p className="control-hint" style={{ textAlign: 'center', marginTop: 12 }}>
                {t(lang, 'exportMockupHint')}
              </p>
            </div>
          )}

          {/* TAB 3: Automatic 9:16 Reels / TikTok Making-Of Video ($0 Local MediaRecorder) */}
          {tab === 'video' && (
            <div className="video-export-stage">
              <p className="control-hint" style={{ marginBottom: 12 }}>
                {t(lang, 'exportVideoDesc')}
              </p>

              {/* Pacing Selector: Fast 8s vs Cinematic 14s */}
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

          {/* TAB 4: 2027 Wrapped Instagram Story Summary Card */}
          {tab === 'wrapped' && (
            <div className="wrapped-export-stage">
              <p className="control-hint" style={{ marginBottom: 14 }}>
                {t(lang, 'exportWrappedDesc')}
              </p>
              <div className="export-preview-stage">
                {!wrappedUrl ? (
                  <span style={{ fontSize: 13, color: '#78756E', padding: 48 }}>
                    {lang === 'tr' ? '2027 Özet Kartı hazırlanıyor...' : 'Crafting your 2027 Story Card...'}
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
        </div>
      </div>
    </div>
  );
};
