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
    textColor?: string;
    fontSize?: number;
  }) => void;
}

const TEXT_COLORS = [
  { id: 'auto', value: '', swatch: 'linear-gradient(135deg, #1C1B18 50%, #FAF9F6 50%)' },
  { id: 'ink', value: '#1C1B18', swatch: '#1C1B18' },
  { id: 'cream', value: '#FAF9F6', swatch: '#FAF9F6' },
  { id: 'bronze', value: '#7D6344', swatch: '#7D6344' },
  { id: 'crimson', value: '#9E3832', swatch: '#9E3832' },
  { id: 'forest', value: '#3E5B45', swatch: '#3E5B45' },
];

export const AddTextModal: React.FC<AddTextModalProps> = ({ lang, onClose, onAdd }) => {
  const [text, setText] = useState('');
  const [fontFamily, setFontFamily] = useState<NonNullable<BoardItem['fontFamily']>>('serif');
  const [textBg, setTextBg] = useState<NonNullable<BoardItem['textBg']>>('paper');
  const [textColor, setTextColor] = useState<string>('');
  const [sizePreset, setSizePreset] = useState<'sm' | 'md' | 'lg'>('md');

  const sizeMap = { sm: 20, md: 28, lg: 36 };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const baseSize = sizeMap[sizePreset];
    onAdd({
      text: text.trim(),
      fontFamily,
      textBg,
      textColor: textColor || undefined,
      fontSize: fontFamily === 'handwriting' ? baseSize + 5 : baseSize,
    });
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

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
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

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 12, alignItems: 'end' }}>
            <div className="field-group">
              <span className="field-label">{lang === 'tr' ? 'Yazı Rengi' : 'Text Color'}</span>
              <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
                {TEXT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`theme-dot ${textColor === c.value ? 'active' : ''}`}
                    style={{ background: c.swatch, width: 22, height: 22 }}
                    onClick={() => setTextColor(c.value)}
                    aria-label={c.id}
                  />
                ))}
              </div>
            </div>

            <div className="field-group">
              <span className="field-label">{lang === 'tr' ? 'Boyut' : 'Size'}</span>
              <div style={{ display: 'flex', gap: 5 }}>
                {(['sm', 'md', 'lg'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    className={`shape-btn ${sizePreset === sz ? 'active' : ''}`}
                    style={{ padding: '7px 11px' }}
                    onClick={() => setSizePreset(sz)}
                  >
                    {sz.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer modal-footer-responsive">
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
