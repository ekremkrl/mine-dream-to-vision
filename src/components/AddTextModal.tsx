import React, { useRef, useState } from 'react';
import { Type, X } from 'lucide-react';
import type { BoardItem, Language, TextFontFamily } from '../types/board';
import type { BoardTheme } from '../data/themes';
import { t } from '../i18n/translations';
import { getTextFontSpec } from '../utils/geometry';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface AddTextModalProps {
  lang: Language;
  theme: BoardTheme;
  onClose: () => void;
  onAdd: (payload: {
    text: string;
    fontFamily: TextFontFamily;
    textBg: NonNullable<BoardItem['textBg']>;
    textColor?: string;
    fontSize?: number;
  }) => void;
}

const TEXT_COLORS = [
  { id: 'auto', labelTr: 'Otomatik', labelEn: 'Auto', value: '', swatch: 'linear-gradient(135deg, #1C1B18 50%, #FAF9F6 50%)' },
  { id: 'ink', labelTr: 'Koyu Mürekkep', labelEn: 'Dark Ink', value: '#1C1B18', swatch: '#1C1B18' },
  { id: 'cream', labelTr: 'Krem', labelEn: 'Cream', value: '#FAF9F6', swatch: '#FAF9F6' },
  { id: 'bronze', labelTr: 'Bronz', labelEn: 'Bronze', value: '#7D6344', swatch: '#7D6344' },
  { id: 'crimson', labelTr: 'Bordo', labelEn: 'Crimson', value: '#9E3832', swatch: '#9E3832' },
  { id: 'forest', labelTr: 'Orman Yeşili', labelEn: 'Forest Green', value: '#3E5B45', swatch: '#3E5B45' },
];

const FONT_OPTIONS: readonly [TextFontFamily, 'fontSerif' | 'fontSans' | 'fontHand' | 'fontMono' | 'fontDisplay'][] = [
  ['serif', 'fontSerif'],
  ['sans', 'fontSans'],
  ['handwriting', 'fontHand'],
  ['mono', 'fontMono'],
  ['display', 'fontDisplay'],
];

export const AddTextModal: React.FC<AddTextModalProps> = ({ lang, theme, onClose, onAdd }) => {
  const [text, setText] = useState('');
  const [fontFamily, setFontFamily] = useState<TextFontFamily>('serif');
  const [textBg, setTextBg] = useState<NonNullable<BoardItem['textBg']>>('paper');
  const [textColor, setTextColor] = useState<string>('');
  const [sizePreset, setSizePreset] = useState<'sm' | 'md' | 'lg'>('md');
  const dialogRef = useRef<HTMLFormElement | null>(null);
  useFocusTrap(dialogRef, true);

  const sizeMap = { sm: 20, md: 28, lg: 36 };
  const activeFont = getTextFontSpec(fontFamily);
  const computedFontSize =
    fontFamily === 'handwriting'
      ? sizeMap[sizePreset] + 5
      : fontFamily === 'mono'
      ? Math.max(15, sizeMap[sizePreset] - 5)
      : sizeMap[sizePreset];

  const resolvedColor =
    textColor ||
    (textBg === 'dark' ? '#FAF9F6' : textBg === 'paper' ? '#1C1B18' : theme.inkColor);

  const previewText =
    text.trim() ||
    (lang === 'tr' ? 'Daha sade bir yıl, daha net kararlar.' : 'Less noise, clearer priorities.');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onAdd({
      text: text.trim(),
      fontFamily,
      textBg,
      textColor: textColor || undefined,
      fontSize: computedFontSize,
    });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'textModalTitle')}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form ref={dialogRef} className="modal-card compact" id="add-text-modal" onSubmit={handleSubmit}>
        <div className="modal-header">
          <h2 className="modal-title">{t(lang, 'textModalTitle')}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Live WYSIWYG Preview tinted with the user's active board surface */}
          <div className="field-group">
            <span className="field-label">{t(lang, 'textLivePreview')}</span>
            <div
              id="note-live-preview-stage"
              className="note-live-preview-stage"
              style={{ backgroundColor: theme.canvasBg }}
            >
              <div
                id="note-live-preview-card"
                className="note-live-preview-card"
                style={{
                  background:
                    textBg === 'paper'
                      ? '#FFFFFF'
                      : textBg === 'dark'
                      ? '#18181B'
                      : 'transparent',
                  boxShadow:
                    textBg !== 'none' ? '0 8px 20px rgba(24, 22, 18, 0.14)' : 'none',
                  color: resolvedColor,
                  fontFamily: activeFont.cssFamily,
                  fontWeight: Number(activeFont.weight),
                  letterSpacing: activeFont.letterSpacing,
                  fontSize: Math.min(34, computedFontSize),
                  opacity: text.trim() ? 1 : 0.72,
                }}
              >
                {previewText}
              </div>
            </div>
          </div>

          <textarea
            id="note-text-input"
            className="textarea-input"
            rows={2}
            placeholder={t(lang, 'textPlaceholder')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />

          <div className="field-group">
            <span className="field-label">{lang === 'tr' ? 'Yazı Tipi' : 'Font'}</span>
            <div className="note-font-grid">
              {FONT_OPTIONS.map(([id, key]) => {
                const spec = getTextFontSpec(id);
                return (
                  <button
                    key={id}
                    id={`font-opt-${id}`}
                    type="button"
                    className={`shape-btn note-font-btn ${fontFamily === id ? 'active' : ''}`}
                    style={{
                      fontFamily: spec.cssFamily,
                      fontWeight: Number(spec.weight),
                      fontSize: id === 'handwriting' ? 17 : id === 'mono' ? 11.5 : 14.5,
                    }}
                    onClick={() => setFontFamily(id)}
                  >
                    {t(lang, key)}
                  </button>
                );
              })}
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
                    aria-label={lang === 'tr' ? c.labelTr : c.labelEn}
                    title={lang === 'tr' ? c.labelTr : c.labelEn}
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
                    style={{ padding: '7px 10px' }}
                    onClick={() => setSizePreset(sz)}
                  >
                    {sz === 'sm'
                      ? lang === 'tr'
                        ? 'Küçük'
                        : 'Small'
                      : sz === 'md'
                      ? lang === 'tr'
                        ? 'Orta'
                        : 'Medium'
                      : lang === 'tr'
                      ? 'Büyük'
                      : 'Large'}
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
