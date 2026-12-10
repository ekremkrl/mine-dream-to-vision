import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import type { BoardState, Language } from '../types/board';
import { t } from '../i18n/translations';
import { renderBoardToDataUrl } from '../utils/geometry';

interface ExportModalProps {
  state: BoardState;
  lang: Language;
  onClose: () => void;
  onDownloaded: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  state,
  lang,
  onClose,
  onDownloaded,
}) => {
  const [includeSignature, setIncludeSignature] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [rendering, setRendering] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    setRendering(true);
    renderBoardToDataUrl(state, lang, { scale: 2, includeSignature })
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });
    return () => {
      cancelled = true;
    };
  }, [state, lang, includeSignature]);

  const handleDownload = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `MINE-DreamToVision-${state.year}-${state.ratioId}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onDownloaded();
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card" id="export-modal" style={{ maxWidth: 680 }}>
        <div className="modal-header">
          <h2 className="modal-title">{t(lang, 'exportTitle')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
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
              onChange={(e) => setIncludeSignature(e.target.checked)}
            />
            <span>{t(lang, 'exportWatermarkToggle')}</span>
          </label>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t(lang, 'cancelBtn')}
          </button>
          <button
            id="btn-download-png"
            type="button"
            className="btn-primary"
            disabled={!previewUrl || rendering}
            onClick={handleDownload}
          >
            <Download size={15} />
            <span>{t(lang, 'exportDownloadBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
