import React, { useRef, useState } from 'react';
import { FileText, Lock, ShieldCheck, X } from 'lucide-react';
import type { Language } from '../types/board';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { LEGAL_CONTACT, LEGAL_CONTROLLER, LEGAL_UPDATED, PRIVACY_SECTIONS, TERMS_SECTIONS } from '../data/legalContent';

export type LegalTab = 'privacy' | 'terms';

interface LegalModalProps {
  lang: Language;
  initialTab?: LegalTab;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({ lang, initialTab = 'privacy', onClose }) => {
  const [tab, setTab] = useState<LegalTab>(initialTab);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);
  const isTr = lang === 'tr';

  const docBody = (
    <>
      <p className="legal-controller" id="legal-controller">
        <strong>{isTr ? 'Veri Sorumlusu:' : 'Data Controller:'}</strong>{' '}
        {isTr ? LEGAL_CONTROLLER.tr : LEGAL_CONTROLLER.en}
        {' · '}
        <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>
      </p>
      <p className="legal-updated">
        {isTr ? `Son güncelleme: ${LEGAL_UPDATED.tr} · İletişim: ` : `Last updated: ${LEGAL_UPDATED.en} · Contact: `}
        <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>
        {' · '}
        <a href={tab === 'privacy' ? './privacy.html' : './terms.html'} target="_blank" rel="noopener noreferrer">
          {isTr ? 'Sayfa olarak aç' : 'Open as a page'}
        </a>
      </p>
      {(tab === 'privacy' ? PRIVACY_SECTIONS : TERMS_SECTIONS).map((sec) => (
        <section key={sec.id}>
          <h3>{isTr ? sec.title.tr : sec.title.en}</h3>
          {(isTr ? sec.paragraphs.tr : sec.paragraphs.en).map((para) => (
            <p key={para.slice(0, 32)}>{para}</p>
          ))}
          {sec.items && (
            <ul>
              {sec.items.map((it) => (
                <li key={it.label.en}>
                  <strong>{isTr ? it.label.tr : it.label.en}:</strong> {isTr ? it.text.tr : it.text.en}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isTr ? 'Gizlilik Politikası ve Kullanım Koşulları' : 'Privacy Policy & Terms of Use'}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="modal-card legal-modal" id="legal-modal">
        <div className="modal-header">
          <div>
            <span className="guide-head-eyebrow">
              <ShieldCheck size={12} />
              <span>MINE · DREAM TO VISION</span>
            </span>
            <h2 className="modal-title" style={{ marginTop: 2 }}>
              {isTr ? 'Gizlilik & Kullanım Koşulları' : 'Privacy Policy & Terms of Use'}
            </h2>
          </div>
          <button
            id="btn-close-legal"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="legal-tabs" role="tablist">
          <button
            id="legal-tab-privacy"
            type="button"
            role="tab"
            aria-selected={tab === 'privacy'}
            className={`guide-pill-btn ${tab === 'privacy' ? 'active' : ''}`}
            onClick={() => setTab('privacy')}
          >
            <Lock size={13} />
            <span>{isTr ? 'Gizlilik Politikası' : 'Privacy Policy'}</span>
          </button>
          <button
            id="legal-tab-terms"
            type="button"
            role="tab"
            aria-selected={tab === 'terms'}
            className={`guide-pill-btn ${tab === 'terms' ? 'active' : ''}`}
            onClick={() => setTab('terms')}
          >
            <FileText size={13} />
            <span>{isTr ? 'Kullanım Koşulları' : 'Terms of Use'}</span>
          </button>
        </div>

        <div className="modal-body legal-modal-body">
          {tab === 'privacy' ? (
            <article className="legal-doc" id="legal-doc-privacy">
              {docBody}
            </article>
          ) : (
            <article className="legal-doc" id="legal-doc-terms">
              {docBody}
            </article>
          )}
        </div>

        <div className="modal-footer">
          <button id="btn-legal-done" type="button" className="btn-primary" onClick={onClose}>
            {isTr ? 'Kapat' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
