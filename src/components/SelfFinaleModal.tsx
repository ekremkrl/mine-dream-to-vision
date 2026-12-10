import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Upload, UserCheck, X } from 'lucide-react';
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
  const [rawSrc, setRawSrc] = useState<string>('');
  const [processedSrc, setProcessedSrc] = useState<string>('');
  const [aspect, setAspect] = useState<number>(0.75);
  const [autoCutBg, setAutoCutBg] = useState<boolean>(true);
  const [bgTolerance, setBgTolerance] = useState<number>(22);
  const [warmHarmony, setWarmHarmony] = useState<boolean>(true);
  const [mantra, setMantra] = useState<string>(initialMantra);
  const [processing, setProcessing] = useState<boolean>(false);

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
    const { dataUrl } = await fileToOptimizedDataUrl(file, 1200);
    setRawSrc(dataUrl);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card" id="self-finale-modal" style={{ maxWidth: 680 }}>
        <div className="modal-header">
          <h2 className="modal-title">{t(lang, 'selfTitle')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <p className="control-hint" style={{ marginBottom: 18 }}>
            {t(lang, 'selfDesc')}
          </p>

          <div className="self-grid">
            <div className="portrait-preview-box">
              {processedSrc ? (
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
                  <Upload size={26} strokeWidth={1.5} color="#78756E" />
                  <span style={{ fontSize: 12.5, color: '#78756E' }}>
                    {t(lang, 'selfUploadBtn')}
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

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  id="self-upload-btn"
                  type="button"
                  className="btn-primary"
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
                    const mod = await import('../data/demoPortrait');
                    setRawSrc(mod.DEMO_PORTRAIT_DATA_URL);
                  }}
                >
                  <Sparkles size={14} />
                  <span>{t(lang, 'selfDemoBtn')}</span>
                </button>
              </div>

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
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t(lang, 'cancelBtn')}
          </button>
          <button
            id="btn-seal-self-portrait"
            type="button"
            className="btn-accent"
            disabled={!processedSrc || processing}
            onClick={() =>
              onComplete({
                originalSrc: rawSrc,
                processedSrc,
                aspect,
                warmHarmony,
                mantra: mantra.trim(),
              })
            }
          >
            <UserCheck size={15} />
            <span>{t(lang, 'selfPlaceBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
