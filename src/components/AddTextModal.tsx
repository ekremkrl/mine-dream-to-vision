import React, { useState } from 'react';
import { Type, X } from 'lucide-react';
import type { BoardItem, Language } from '../types/board';
import { t } from '../i18n/translations';

interface AddTextModalProps {
  lang: Language;
  onClose: () => void;
  onAdd: (payload: {
    text: string;
    fontFamily: NonNullable<BoardItem['fontFamily']>;
    textBg: NonNullable<BoardItem['textBg']>;
  }) => void;
}

export const AddTextModal: React.FC<AddTextModalProps> = ({ lang, onClose, onAdd }) => {
  const [text, setText] = useState('');
  const [fontFamily, setFontFamily] = useState<NonNullable<BoardItem['fontFamily']>>('serif');
  const [textBg, setTextBg] = useState<NonNullable<BoardItem['textBg']>>('paper');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onAdd({ text: text.trim(), fontFamily, textBg });
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal-card compact" id="add-text-modal" onSubmit={handleSubmit}>
        <div className="modal-header">
          <h2 className="modal-title">{t(lang, 'textModalTitle')}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <textarea
            id="note-text-input"
            className="textarea-input"
            rows={3}
            placeholder={t(lang, 'textPlaceholder')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />

          <div className="field-group">
            <span className="field-label">Font</span>
            <div style={{ display: 'flex', gap: 8 }}>
              {(
                [
                  ['serif', 'fontSerif'],
                  ['sans', 'fontSans'],
                  ['handwriting', 'fontHand'],
                ] as const
              ).map(([id, key]) => (
                <button
                  key={id}
                  type="button"
                  className={`shape-btn ${fontFamily === id ? 'active' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => setFontFamily(id)}
                >
                  {t(lang, key)}
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">{t(lang, 'borderLabel')}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              {(
                [
                  ['paper', 'textBgPaper'],
                  ['dark', 'textBgDark'],
                  ['none', 'textBgNone'],
                ] as const
              ).map(([id, key]) => (
                <button
                  key={id}
                  type="button"
                  className={`shape-btn ${textBg === id ? 'active' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => setTextBg(id)}
                >
                  {t(lang, key)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t(lang, 'cancelBtn')}
          </button>
          <button id="btn-confirm-add-text" type="submit" className="btn-primary" disabled={!text.trim()}>
            <Type size={14} />
            <span>{t(lang, 'addToBoardBtn')}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
