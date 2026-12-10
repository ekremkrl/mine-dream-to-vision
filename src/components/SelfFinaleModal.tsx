import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw, Sparkles, Upload, UserCheck, X } from 'lucide-react';
import type { Language } from '../types/board';
import { t } from '../i18n/translations';
import { applySmartBackgroundRemoval } from '../utils/cutout';
import { fileToOptimizedDataUrl, loadImage } from '../utils/storage';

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

  const [rawSrc, setRawSrc] = useState<string>('');
  const [processedSrc, setProcessedSrc] = useState<string>('');
  const [aspect, setAspect] = useState<number>(0.75);
  const [autoCutBg, setAutoCutBg] = useState<boolean>(true);
  const [bgTolerance, setBgTolerance] = useState<number>(22);
  const [warmHarmony, setWarmHarmony] = useState<boolean>(true);
  const [mantra, setMantra] = useState<string>(initialMantra);
  const [processing, setProcessing] = useState<boolean>(false);

  // Live Camera State
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string>('');

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  // Ensure camera hardware stops cleanly on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  // Attach active MediaStream once video element mounts
  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      // Fallback to native mobile camera picker if WebRTC camera API isn't supported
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
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      setCameraError(t(lang, 'selfCameraError'));
      // On mobile browsers where getUserMedia fails, user can still use native camera or gallery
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
    if (!ctx) return;

    // Mirror horizontally to match natural selfie preview
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, w, h);

    const capturedDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCamera();
    setRawSrc(capturedDataUrl);
  };

  useEffect(() => {
    if (!rawSrc) return;
    let cancelled = false;
    setProcessing(true);

    loadImage(rawSrc)
      .then((img) => {
        if (cancelled) return;
        if (autoCutBg) {
          const res = applySmartBackgroundRemoval(img, {
            tolerance: bgTolerance,
            feather: 8,
            autoBorders: true,
          });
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

    return () => {
      cancelled = true;
    };
  }, [rawSrc, autoCutBg, bgTolerance]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    setCameraError('');
    const { dataUrl } = await fileToOptimizedDataUrl(file, 1200);
    setRawSrc(dataUrl);
    e.target.value = '';
  };

  const handleClose = () => {
    stopCamera();
    onClose();
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && handleClose()}>
      <div className="modal-card" id="self-finale-modal" style={{ maxWidth: 700 }}>
        <div className="modal-header">
          <h2 className="modal-title">{t(lang, 'selfTitle')}</h2>
          <button type="button" className="icon-btn" onClick={handleClose} aria-label="Close">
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

              <label className="checkbox-row" style={{ marginTop: 6 }}>
                <input
                  id="self-autocut-toggle"
                  type="checkbox"
                  checked={autoCutBg}
                  onChange={(e) => setAutoCutBg(e.target.checked)}
                />
                <span>{t(lang, 'selfAutoCut')}</span>
              </label>

              {autoCutBg && rawSrc && (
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

              <div className="field-group" style={{ marginTop: 8 }}>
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

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={handleClose}>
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
