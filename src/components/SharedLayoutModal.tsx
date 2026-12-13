import React, { useRef } from 'react';
import { LayoutTemplate, ShieldCheck, Sparkles, X } from 'lucide-react';
import { BOARD_RATIOS, type Language } from '../types/board';
import { BOARD_THEMES } from '../data/themes';
import type { SharedLayoutPayload } from '../utils/shareLayout';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface SharedLayoutModalProps {
  payload: SharedLayoutPayload;
  lang: Language;
  onAccept: () => void;
  onClose: () => void;
}

export const SharedLayoutModal: React.FC<SharedLayoutModalProps> = ({
  payload,
  lang,
  onAccept,
  onClose,
}) => {
  const isTr = lang === 'tr';
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const theme = BOARD_THEMES.find((t) => t.id === payload.th) || BOARD_THEMES[0];
  const ratio = BOARD_RATIOS[payload.rt] || BOARD_RATIOS.desktop;
  const textCount = payload.it.filter((i) => i.k === 'tx').length;
  const photoCount = payload.it.length - textCount;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Paylaşılan Pano Düzeni' : 'Shared Board Layout'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        className="modal-card"
        id="shared-layout-modal"
        style={{ maxWidth: 480 }}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <LayoutTemplate size={18} strokeWidth={1.8} />
            <h2 className="modal-title" style={{ fontSize: 22 }}>
              {isTr ? 'Paylaşılan Pano Düzeni' : 'Shared Vision Layout'}
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="shared-layout-preview-card">
            <div className="shared-layout-swatch-row">
              <span
                className="shared-layout-swatch"
                style={{ backgroundColor: theme.swatch }}
              />
              <div className="shared-layout-meta">
                <strong>{payload.t}</strong>
                <span>
                  {isTr ? theme.nameTr : theme.nameEn} · {isTr ? ratio.labelTr : ratio.labelEn} (
                  {ratio.ratioLabel})
                  {payload.pl ? ` · ${payload.pl}` : ''}
                </span>
              </div>
            </div>

            {payload.mn && <p className="shared-layout-mantra">“{payload.mn}”</p>}

            <div className="shared-layout-pills">
              <span className="shared-layout-pill">
                {photoCount} {isTr ? 'görsel alanı' : 'visual slots'}
              </span>
              {textCount > 0 && (
                <span className="shared-layout-pill">
                  {textCount} {isTr ? 'not' : 'notes'}
                </span>
              )}
              {payload.pc && payload.pc > 0 ? (
                <span className="shared-layout-pill soft">
                  <ShieldCheck size={12} />
                  <span>
                    {isTr
                      ? `${payload.pc} özel fotoğraf yer tutucuya çevrildi`
                      : `${payload.pc} private photos replaced with placeholders`}
                  </span>
                </span>
              ) : null}
            </div>
          </div>

          <p className="control-hint" style={{ margin: 0 }}>
            {isTr
              ? 'Bu düzen mevcut panolarına dokunmadan çalışma alanına yeni bir pano olarak eklenir. Kendi fotoğraflarını sürükleyip saniyeler içinde özelleştirebilirsin.'
              : 'This layout will be added as a brand-new board without touching your existing boards. Swap in your own photos in seconds.'}
          </p>
        </div>

        <div className="modal-footer modal-footer-responsive">
          <button type="button" className="btn-secondary" onClick={onClose}>
            {isTr ? 'Şimdi Değil' : 'Not Now'}
          </button>
          <button
            id="btn-accept-shared-layout"
            type="button"
            className="btn-primary"
            onClick={onAccept}
          >
            <Sparkles size={15} />
            <span>{isTr ? 'Bu Düzenle Pano Başlat' : 'Start Board With This Layout'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
