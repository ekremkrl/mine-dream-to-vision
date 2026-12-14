import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw, ShieldCheck, Sparkles, Upload, UserCheck, Wand2, X } from 'lucide-react';
import type { Language } from '../types/board';
import { t } from '../i18n/translations';
import { applyShapeCutout, applySmartBackgroundRemoval } from '../utils/cutout';
import { fileToOptimizedDataUrl, loadImage } from '../utils/storage';
import { trackFunnelEvent } from '../utils/telemetry';
import { useFocusTrap } from '../hooks/useFocusTrap';

type SelfPortraitStyle = 'ai-cutout' | 'cutout' | 'arch' | 'polaroid' | 'full';

interface SelfFinaleModalProps {
  lang: Language;
  initialMantra?: string;
  onClose: () => void;
  onComplete: (payload: {
    originalSrc: string;
    processedSrc: string;
    aspect: number;
    warmHarmony: boolean;
    mantra: string;
  }) => void;
}

export const SelfFinaleModal: React.FC<SelfFinaleModalProps> = ({
  lang,
  initialMantra = '',
  onClose,
  onComplete,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef<boolean>(true);
  const aiCacheRef = useRef<{ rawSrc: string; dataUrl: string; aspect: number } | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const [rawSrc, setRawSrc] = useState<string>('');
  const [processedSrc, setProcessedSrc] = useState<string>('');
  const [aspect, setAspect] = useState<number>(0.75);
  const [portraitStyle, setPortraitStyle] = useState<SelfPortraitStyle>('cutout');
  const [bgTolerance, setBgTolerance] = useState<number>(22);
  const [warmHarmony, setWarmHarmony] = useState<boolean>(true);
  const [mantra, setMantra] = useState<string>(initialMantra);
  const [processing, setProcessing] = useState<boolean>(false);
  const [aiProgress, setAiProgress] = useState<{ stage: 'loading' | 'segmenting'; percent: number } | null>(
    null
  );
  const [aiError, setAiError] = useState<string>('');

  // Live Camera State
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string>('');

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (mountedRef.current) {
      setCameraActive(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      nativeCameraRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 960 },
          height: { ideal: 1280 },
        },
        audio: false,
      });
      // Critical leak guard: if modal closed while permission dialog was open, stop hardware immediately!
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      if (mountedRef.current) {
        setCameraError(t(lang, 'selfCameraError'));
      }
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    const w = video.videoWidth;
    const h = video.videoHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }

    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, w, h);

    const capturedDataUrl = canvas.toDataURL('image/jpeg', 0.9);
    canvas.width = 0;
    canvas.height = 0;
    stopCamera();
    setRawSrc(capturedDataUrl);
  };

  useEffect(() => {
    if (!rawSrc) return;
    let cancelled = false;
    const delay = portraitStyle === 'cutout' ? 140 : 0;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setAiError('');
      setProcessing(true);

      if (portraitStyle === 'ai-cutout') {
        // Reuse cached AI matte immediately if user already ran AI on this photo
        if (aiCacheRef.current && aiCacheRef.current.rawSrc === rawSrc) {
          setProcessedSrc(aiCacheRef.current.dataUrl);
          setAspect(aiCacheRef.current.aspect);
          setAiProgress(null);
          setProcessing(false);
          return;
        }

        setAiProgress({ stage: 'loading', percent: 4 });
        loadImage(rawSrc)
          .then(async (img) => {
            if (cancelled) return;
            const { applyAiPortraitBackgroundRemoval } = await import('../utils/aiCutout');
            const res = await applyAiPortraitBackgroundRemoval(img, (p) => {
              if (!cancelled && mountedRef.current) setAiProgress(p);
            });
            if (cancelled || !mountedRef.current) return;
            const nextAspect = res.width / Math.max(1, res.height);
            aiCacheRef.current = { rawSrc, dataUrl: res.dataUrl, aspect: nextAspect };
            setProcessedSrc(res.dataUrl);
            setAspect(nextAspect);
            trackFunnelEvent('ai_cutout_used', { surface: 'self_finale' });
          })
          .catch(() => {
            if (cancelled || !mountedRef.current) return;
            setAiError(
              lang === 'tr'
                ? 'AI modeli yüklenemedi (çevrimdışı olabilirsin). Hızlı Kesim moduna geçildi.'
                : 'AI model could not load (you may be offline). Switched to Fast Cutout.'
            );
            setPortraitStyle('cutout');
          })
          .finally(() => {
            if (!cancelled && mountedRef.current) {
              setAiProgress(null);
              setProcessing(false);
            }
          });
        return;
      }

      setAiProgress(null);
      loadImage(rawSrc)
        .then((img) => {
          if (cancelled) return;
          if (portraitStyle === 'cutout') {
            const res = applySmartBackgroundRemoval(img, {
              tolerance: bgTolerance,
              feather: 8,
              autoBorders: true,
            });
            setProcessedSrc(res.dataUrl);
            setAspect(res.width / Math.max(1, res.height));
          } else if (portraitStyle === 'arch') {
            const res = applyShapeCutout(img, 'arch');
            setProcessedSrc(res.dataUrl);
            setAspect(res.width / Math.max(1, res.height));
          } else if (portraitStyle === 'polaroid') {
            const res = applyShapeCutout(img, 'polaroid', t(lang, 'selfBadge'));
            setProcessedSrc(res.dataUrl);
            setAspect(res.width / Math.max(1, res.height));
          } else {
            setProcessedSrc(rawSrc);
            setAspect((img.naturalWidth || img.width) / Math.max(1, img.naturalHeight || img.height));
          }
        })
        .catch(() => {
          if (!cancelled) setProcessedSrc(rawSrc);
        })
        .finally(() => {
          if (!cancelled) setProcessing(false);
        });
    }, delay);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [rawSrc, portraitStyle, bgTolerance, lang]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    setCameraError('');
    try {
      const { dataUrl } = await fileToOptimizedDataUrl(file, 1200);
      if (mountedRef.current) {
        setRawSrc(dataUrl);
      }
    } catch {
      if (mountedRef.current) {
        setCameraError(
          lang === 'tr'
            ? 'Bu görsel formatı okunamadı — lütfen JPG, PNG veya WebP bir fotoğraf seç.'
            : 'Could not decode this image format — please pick a JPG, PNG, or WebP photo.'
        );
      }
    } finally {
      e.target.value = '';
    }
  };

  const handleClose = () => {
    stopCamera();
    onClose();
  };

  const styles: { id: SelfPortraitStyle; label: string; isAi?: boolean }[] = [
    {
      id: 'ai-cutout',
      label: lang === 'tr' ? 'Akıllı Portre Kesimi' : 'AI Portrait Cutout',
      isAi: true,
    },
    { id: 'cutout', label: t(lang, 'selfStyleCutout') },
    { id: 'arch', label: t(lang, 'selfStyleArch') },
    { id: 'polaroid', label: t(lang, 'selfStylePolaroid') },
    { id: 'full', label: t(lang, 'selfStyleFull') },
  ];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'selfTitle')}
      onMouseDown={(e) => e.target === e.currentTarget && handleClose()}
    >
      <div ref={dialogRef} className="modal-card" id="self-finale-modal" style={{ maxWidth: 720 }}>
        <div className="modal-header">
          <h2 className="modal-title">{t(lang, 'selfTitle')}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={handleClose}
            aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <p className="control-hint" style={{ marginBottom: 18 }}>
            {t(lang, 'selfDesc')}
          </p>

          <div className="self-grid">
            <div className="portrait-preview-box" style={{ position: 'relative' }}>
              {cameraActive ? (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transform: 'scaleX(-1)',
                      borderRadius: 8,
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 12,
                      left: 12,
                      right: 12,
                      display: 'flex',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <button
                      id="btn-camera-capture"
                      type="button"
                      className="btn-primary"
                      onClick={captureFromCamera}
                    >
                      <Camera size={15} />
                      <span>{t(lang, 'selfCaptureBtn')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={stopCamera}
                      title={t(lang, 'selfCameraClose')}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </>
              ) : processedSrc ? (
                <img
                  src={processedSrc}
                  alt="Self portrait preview"
                  style={{
                    filter: warmHarmony ? 'contrast(1.03) saturate(1.04) sepia(0.08)' : undefined,
                    opacity: processing ? 0.55 : 1,
                  }}
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
                  <Camera size={28} strokeWidth={1.5} color="#78756E" />
                  <span style={{ fontSize: 12.5, color: '#78756E' }}>
                    {t(lang, 'selfCameraBtn')} / {t(lang, 'selfUploadBtn')}
                  </span>
                </div>
              )}
            </div>

            <div className="cutout-controls">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
              <input
                ref={nativeCameraRef}
                type="file"
                accept="image/*"
                capture="user"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  id="self-camera-btn"
                  type="button"
                  className="btn-primary"
                  onClick={cameraActive ? captureFromCamera : startCamera}
                >
                  {rawSrc && !cameraActive ? <RotateCcw size={14} /> : <Camera size={14} />}
                  <span>
                    {cameraActive
                      ? t(lang, 'selfCaptureBtn')
                      : rawSrc
                      ? t(lang, 'selfRetakeBtn')
                      : t(lang, 'selfCameraBtn')}
                  </span>
                </button>

                <button
                  id="self-upload-btn"
                  type="button"
                  className="btn-secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={14} />
                  <span>{t(lang, 'selfUploadBtn')}</span>
                </button>

                <button
                  id="self-demo-btn"
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    stopCamera();
                    setCameraError('');
                    const mod = await import('../data/demoPortrait');
                    setRawSrc(mod.DEMO_PORTRAIT_DATA_URL);
                  }}
                >
                  <Sparkles size={14} />
                  <span>{t(lang, 'selfDemoBtn')}</span>
                </button>
              </div>

              {cameraError && (
                <p style={{ margin: 0, fontSize: 12, color: 'var(--stamp-red)', lineHeight: 1.45 }}>
                  {cameraError}
                </p>
              )}

              {/* Quick Editorial Style Chips */}
              <div className="field-group" style={{ marginTop: 4 }}>
                <span className="field-label">{t(lang, 'selfStyleLabel')}</span>
                <div className="self-style-pills">
                  {styles.map((s) => (
                    <button
                      key={s.id}
                      id={`self-style-${s.id}`}
                      type="button"
                      className={`shape-btn ${s.isAi ? 'ai-cutout-chip' : ''} ${portraitStyle === s.id ? 'active' : ''}`}
                      onClick={() => setPortraitStyle(s.id)}
                    >
                      {s.isAi && <Wand2 size={12} />}
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {portraitStyle === 'ai-cutout' && (
                <div className="ai-cutout-status-box" id="self-ai-status">
                  <div className="ai-cutout-status-head">
                    <ShieldCheck size={13} />
                    <span>
                      {aiProgress
                        ? aiProgress.stage === 'loading'
                          ? lang === 'tr'
                            ? `Cihaz-içi AI modeli hazırlanıyor… %${aiProgress.percent}`
                            : `Preparing on-device AI model… ${aiProgress.percent}%`
                          : lang === 'tr'
                          ? 'Saç ve omuz konturları ayrıştırılıyor…'
                          : 'Refining hair & shoulder contours…'
                        : lang === 'tr'
                        ? 'AI Portre Dekupe · %100 cihaz içi (sunucuya gitmez)'
                        : 'AI Portrait Cutout · 100% on-device (never uploaded)'}
                    </span>
                  </div>
                  {aiProgress && (
                    <div className="ai-progress-track" aria-hidden="true">
                      <div
                        className="ai-progress-fill"
                        style={{ width: `${Math.max(6, aiProgress.percent)}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              {aiError && (
                <p style={{ margin: 0, fontSize: 12, color: 'var(--stamp-red)', lineHeight: 1.45 }}>
                  {aiError}
                </p>
              )}

              {portraitStyle === 'cutout' && rawSrc && (
                <div className="field-group">
                  <label className="field-label">
                    <span>{t(lang, 'toleranceLabel')}</span>
                    <span>{bgTolerance}</span>
                  </label>
                  <input
                    type="range"
                    className="range-slider"
                    min={10}
                    max={55}
                    step={2}
                    value={bgTolerance}
                    onChange={(e) => setBgTolerance(parseInt(e.target.value, 10))}
                  />
                </div>
              )}

              <label className="checkbox-row">
                <input
                  id="self-warmtone-toggle"
                  type="checkbox"
                  checked={warmHarmony}
                  onChange={(e) => setWarmHarmony(e.target.checked)}
                />
                <span>{t(lang, 'selfWarmTone')}</span>
              </label>

              <div className="field-group" style={{ marginTop: 4 }}>
                <label className="field-label" htmlFor="self-mantra-input">
                  <span>{t(lang, 'selfMantraLabel')}</span>
                </label>
                <input
                  id="self-mantra-input"
                  type="text"
                  className="text-input"
                  placeholder={t(lang, 'selfMantraPlaceholder')}
                  value={mantra}
                  onChange={(e) => setMantra(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer modal-footer-responsive">
          <button id="btn-self-cancel" type="button" className="btn-secondary" onClick={handleClose}>
            {t(lang, 'cancelBtn')}
          </button>
          <button
            id="btn-seal-self-portrait"
            type="button"
            className="btn-accent"
            disabled={!processedSrc || processing || cameraActive}
            onClick={() => {
              stopCamera();
              onComplete({
                originalSrc: rawSrc,
                processedSrc,
                aspect,
                warmHarmony,
                mantra: mantra.trim(),
              });
            }}
          >
            <UserCheck size={15} />
            <span>{t(lang, 'selfPlaceBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
