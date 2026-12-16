import React, { useRef, useState } from 'react';
import { Award, Camera, Trash2, X } from 'lucide-react';
import type { BoardItem, GoalCategory, Language, TextFontFamily } from '../types/board';
import type { BoardTheme } from '../data/themes';
import { CATEGORY_LABELS, MONTHS_EN, MONTHS_TR, t } from '../i18n/translations';
import { getTextFontSpec } from '../utils/geometry';
import { classifyGoalCategory, inferTargetMonth } from '../utils/goalClassifier';
import { fileToOptimizedDataUrl } from '../utils/storage';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface GoalNoteModalProps {
  item: BoardItem;
  lang: Language;
  year: number;
  theme: BoardTheme;
  plannerVersion?: 1 | 2;
  onClose: () => void;
  onSave: (patch: Partial<BoardItem>) => void;
}

const FONT_OPTIONS: { id: TextFontFamily; labelKey: 'fontSerif' | 'fontSans' | 'fontHand' | 'fontMono' | 'fontDisplay' }[] = [
  { id: 'serif', labelKey: 'fontSerif' },
  { id: 'sans', labelKey: 'fontSans' },
  { id: 'handwriting', labelKey: 'fontHand' },
  { id: 'mono', labelKey: 'fontMono' },
  { id: 'display', labelKey: 'fontDisplay' },
];

const TEXT_COLOR_PRESETS = ['#1C1B18', '#FAF9F6', '#7D674C', '#9E3832', '#3F5D47', '#3B4D6B'];

export const GoalNoteModal: React.FC<GoalNoteModalProps> = ({
  item,
  lang,
  year,
  theme,
  plannerVersion = 1,
  onClose,
  onSave,
}) => {
  const isV2 = plannerVersion === 2;
  const [goalTitle, setGoalTitle] = useState(item.goalTitle || '');
  const [goalWhy, setGoalWhy] = useState(item.goalWhy || '');
  const [goalCategory, setGoalCategory] = useState<GoalCategory>(
    () => item.goalCategory || classifyGoalCategory(item.goalTitle || '') || 'career'
  );
  const [targetMonth, setTargetMonth] = useState<number>(
    () =>
      item.targetMonth ||
      inferTargetMonth(
        item.goalTitle || '',
        item.goalCategory || classifyGoalCategory(item.goalTitle || '') || 'career'
      )
  );
  const [includeInPlan, setIncludeInPlan] = useState<boolean>(item.goalState === 'active');
  const [manualCategory, setManualCategory] = useState<boolean>(
    Boolean(item.goalCategory && (!isV2 || item.categorySource === 'manual'))
  );
  const [manualMonth, setManualMonth] = useState<boolean>(
    Boolean(item.targetMonth && (!isV2 || item.monthSource === 'manual'))
  );
  const [achieved, setAchieved] = useState<boolean>(!!item.achieved);
  const [achievedPhotoSrc, setAchievedPhotoSrc] = useState<string>(item.achievedPhotoSrc || '');
  const [achievedDate, setAchievedDate] = useState<string>(
    () => item.achievedDate || new Date().toISOString().slice(0, 10)
  );
  const [achievedNote, setAchievedNote] = useState<string>(item.achievedNote || '');
  const [caption, setCaption] = useState<string>(item.caption || '');

  // Full post-creation Text Note styling state
  const [textValue, setTextValue] = useState<string>(item.text || '');
  const [fontFamily, setFontFamily] = useState<TextFontFamily>(item.fontFamily || 'serif');
  const [textBg, setTextBg] = useState<NonNullable<BoardItem['textBg']>>(item.textBg || 'paper');
  const [textColor, setTextColor] = useState<string>(item.textColor || '');
  const [fontSize, setFontSize] = useState<number>(item.fontSize || (item.fontFamily === 'handwriting' ? 32 : 26));

  const proofInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLFormElement | null>(null);
  useFocusTrap(dialogRef, true);
  const months = lang === 'tr' ? MONTHS_TR : MONTHS_EN;

  const fontSpec = getTextFontSpec(fontFamily);
  const resolvedPreviewColor =
    textColor || (textBg === 'dark' ? '#FAF9F6' : textBg === 'paper' ? '#1C1B18' : theme.inkColor);

  const handleUploadProof = async (file: File) => {
    try {
      const res = await fileToOptimizedDataUrl(file, 1400);
      setAchievedPhotoSrc(res.dataUrl);
      setAchieved(true);
    } catch {
      // Ignore invalid image
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedTitle = goalTitle.trim();
    const nextGoalState: BoardItem['goalState'] = isV2
      ? !cleanedTitle
        ? 'inspiration'
        : includeInPlan
        ? 'active'
        : 'dream'
      : item.goalState;

    const basePatch: Partial<BoardItem> = {
      goalTitle: cleanedTitle || undefined,
      goalWhy: goalWhy.trim() || undefined,
      goalCategory,
      targetMonth: isV2 && nextGoalState !== 'active' && !manualMonth ? item.targetMonth : targetMonth,
      ...(isV2
        ? {
            goalState: nextGoalState,
            categorySource: manualCategory ? 'manual' : item.categorySource || 'suggested',
            monthSource: manualMonth || includeInPlan ? 'manual' : item.monthSource,
            planStartMonth:
              nextGoalState === 'active'
                ? item.planStartMonth || (new Date().getMonth() + 1)
                : item.planStartMonth,
          }
        : {}),
      achieved,
      achievedPhotoSrc: achievedPhotoSrc || undefined,
      achievedDate: achieved ? achievedDate : item.achievedDate,
      achievedNote: achievedNote.trim() || undefined,
      caption: item.borderStyle === 'polaroid' ? caption : item.caption,
    };

    if (item.type === 'text') {
      const nextText = textValue.trim() || item.text || '';
      const explicitLines = nextText.split(/\r?\n/).length;
      const charsPerLine = Math.max(10, Math.floor((item.width - 28) / Math.max(8, fontSize * 0.56)));
      const estLines = Math.max(explicitLines, Math.ceil(nextText.length / charsPerLine));
      const nextH = Math.max(58, Math.min(280, Math.round(estLines * fontSize * 1.32 + 34)));
      onSave({
        ...basePatch,
        text: nextText,
        fontFamily,
        textBg,
        textColor: textColor || undefined,
        fontSize,
        height: nextH,
      });
      return;
    }

    onSave(basePatch);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={item.type === 'text' ? t(lang, 'textStyleEditTitle') : t(lang, 'goalModalTitle')}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        ref={dialogRef}
        className="modal-card compact"
        id="goal-note-modal"
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <h2 className="modal-title">
            {item.type === 'text' ? t(lang, 'textStyleEditTitle') : t(lang, 'goalModalTitle')}
          </h2>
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
          {item.type === 'text' ? (
            <>
              {/* Live WYSIWYG Preview when editing an existing text note */}
              <div className="field-group">
                <span className="field-label">{t(lang, 'textLivePreview')}</span>
                <div
                  className="note-live-preview-stage"
                  style={{ backgroundColor: theme.canvasBg }}
                >
                  <div
                    id="edit-text-live-preview"
                    className="note-live-preview-card"
                    style={{
                      background:
                        textBg === 'paper'
                          ? '#FFFFFF'
                          : textBg === 'dark'
                          ? '#18181B'
                          : 'transparent',
                      boxShadow:
                        textBg !== 'none' ? '0 8px 20px rgba(24, 22, 18, 0.12)' : undefined,
                      color: resolvedPreviewColor,
                      fontFamily: fontSpec.cssFamily,
                      fontSize,
                      fontWeight: Number(fontSpec.weight),
                      letterSpacing: fontSpec.letterSpacing,
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {textValue || t(lang, 'textPlaceholder')}
                  </div>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="edit-text-input">
                  <span>{t(lang, 'textModalTitle')}</span>
                </label>
                <textarea
                  id="edit-text-input"
                  className="textarea-input"
                  rows={3}
                  value={textValue}
                  onChange={(e) => setTextValue(e.target.value)}
                />
              </div>

              {/* Font Picker (5 Editorial Fonts) */}
              <div className="note-font-grid">
                {FONT_OPTIONS.map((opt) => {
                  const spec = getTextFontSpec(opt.id);
                  return (
                    <button
                      key={opt.id}
                      id={`edit-font-${opt.id}`}
                      type="button"
                      className={`shape-btn note-font-btn ${fontFamily === opt.id ? 'active' : ''}`}
                      style={{ fontFamily: spec.cssFamily }}
                      onClick={() => setFontFamily(opt.id)}
                    >
                      {t(lang, opt.labelKey)}
                    </button>
                  );
                })}
              </div>

              {/* Background Style Switcher */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                {(
                  [
                    ['none', 'textBgNone'],
                    ['paper', 'textBgPaper'],
                    ['dark', 'textBgDark'],
                  ] as const
                ).map(([bgId, labelKey]) => (
                  <button
                    key={bgId}
                    id={`edit-bg-${bgId}`}
                    type="button"
                    className={`shape-btn ${textBg === bgId ? 'active' : ''}`}
                    onClick={() => setTextBg(bgId)}
                  >
                    {t(lang, labelKey)}
                  </button>
                ))}
              </div>

              {/* Color Swatches + Auto Reset + Font Size Slider */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignItems: 'center' }}>
                <div className="field-group">
                  <span className="field-label">{t(lang, 'textColorLabel')}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`shape-btn ${!textColor ? 'active' : ''}`}
                      style={{ height: 24, padding: '0 7px', fontSize: 11 }}
                      onClick={() => setTextColor('')}
                    >
                      {lang === 'tr' ? 'Oto' : 'Auto'}
                    </button>
                    {TEXT_COLOR_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className={`note-color-dot ${textColor === hex ? 'active' : ''}`}
                        style={{ backgroundColor: hex }}
                        onClick={() => setTextColor(hex)}
                        aria-label={hex}
                      />
                    ))}
                    <input
                      type="color"
                      className="theme-color-picker"
                      value={resolvedPreviewColor}
                      onChange={(e) => setTextColor(e.target.value)}
                      aria-label={t(lang, 'textColorLabel')}
                    />
                  </div>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="edit-text-size-range">
                    <span>{t(lang, 'textSizeLabel')}</span>
                    <span>{fontSize}px</span>
                  </label>
                  <input
                    id="edit-text-size-range"
                    type="range"
                    className="range-slider"
                    min={16}
                    max={46}
                    step={1}
                    value={fontSize}
                    onChange={(e) => setFontSize(parseInt(e.target.value, 10))}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="field-group">
                <label className="field-label" htmlFor="goal-title-input">
                  <span>{t(lang, 'goalTitleLabel')}</span>
                </label>
                <input
                  id="goal-title-input"
                  type="text"
                  className="text-input"
                  placeholder={t(lang, 'goalTitlePlaceholder')}
                  value={goalTitle}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setGoalTitle(nextTitle);
                    const detectedCat = classifyGoalCategory(nextTitle);
                    const nextCat = !manualCategory && detectedCat ? detectedCat : goalCategory;
                    if (!manualCategory && detectedCat) {
                      setGoalCategory(detectedCat);
                    }
                    if (!manualMonth) {
                      setTargetMonth(inferTargetMonth(nextTitle, nextCat));
                    }
                  }}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="goal-why-input">
                  <span>{lang === 'tr' ? 'Neden Önemli? (Kartın Arkası)' : 'Why It Matters (Card Back)'}</span>
                </label>
                <textarea
                  id="goal-why-input"
                  className="textarea-input"
                  rows={2}
                  placeholder={t(lang, 'flipWhyPlaceholder')}
                  value={goalWhy}
                  onChange={(e) => setGoalWhy(e.target.value)}
                />
              </div>

              {item.borderStyle === 'polaroid' && (
                <div className="field-group">
                  <label className="field-label" htmlFor="polaroid-caption-edit">
                    <span>{lang === 'tr' ? 'Fotoğraf Notu' : 'Photo Note'}</span>
                  </label>
                  <input
                    id="polaroid-caption-edit"
                    type="text"
                    className="text-input"
                    placeholder={t(lang, 'polaroidCaptionPlaceholder')}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                  />
                </div>
              )}
            </>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="field-group">
              <label className="field-label" htmlFor="goal-category-select">
                <span>{t(lang, 'goalCategoryLabel')}</span>
              </label>
              <select
                id="goal-category-select"
                className="text-input"
                value={goalCategory}
                onChange={(e) => {
                  setGoalCategory(e.target.value as GoalCategory);
                  setManualCategory(true);
                }}
              >
                {(Object.keys(CATEGORY_LABELS) as GoalCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat][lang]}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="goal-month-select">
                <span>{t(lang, 'goalMonthLabel')} ({year})</span>
              </label>
              <select
                id="goal-month-select"
                className="text-input"
                value={targetMonth}
                onChange={(e) => {
                  setTargetMonth(parseInt(e.target.value, 10));
                  setManualMonth(true);
                }}
              >
                {months.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m} {year}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {item.type === 'image' && isV2 && (
            <label className="checkbox-row">
              <input
                id="goal-include-in-plan-checkbox"
                type="checkbox"
                checked={includeInPlan}
                disabled={!goalTitle.trim()}
                onChange={(e) => setIncludeInPlan(e.target.checked)}
              />
              <span>
                {lang === 'tr'
                  ? 'Aylık Plana dahil et (adım önerileri oluştur)'
                  : 'Include in Monthly Plan (create step suggestions)'}
              </span>
            </label>
          )}

          {item.type === 'image' && (
            <>
              <label className="checkbox-row">
                <input
                  id="goal-achieved-checkbox"
                  type="checkbox"
                  checked={achieved}
                  onChange={(e) => setAchieved(e.target.checked)}
                />
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Award size={14} color="#9E3832" />
                  {t(lang, 'goalAchievedLabel')}
                </span>
              </label>

              {!item.isSticker && (
                <div className="goal-proof-section">
                  <input
                    ref={proofInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadProof(f);
                      e.target.value = '';
                    }}
                  />

                  <div className="goal-proof-row">
                    <button
                      id="btn-goal-upload-proof"
                      type="button"
                      className="btn-secondary"
                      style={{ flex: 1, height: 34, fontSize: 12 }}
                      onClick={() => proofInputRef.current?.click()}
                    >
                      <Camera size={13} />
                      <span>
                        {achievedPhotoSrc
                          ? t(lang, 'beforeAfterReplaceBtn')
                          : t(lang, 'beforeAfterUploadRealBtn')}
                      </span>
                    </button>
                    {achievedPhotoSrc && (
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ height: 34, minWidth: 34, border: '1px solid var(--border-strong)' }}
                        onClick={() => setAchievedPhotoSrc('')}
                        title={t(lang, 'deleteItem')}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>

                  {achievedPhotoSrc && (
                    <div className="goal-proof-preview-row">
                      <img src={achievedPhotoSrc} alt="" className="goal-proof-thumb" />
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <input
                          type="date"
                          className="text-input"
                          style={{ height: 32, fontSize: 12 }}
                          value={achievedDate}
                          onChange={(e) => setAchievedDate(e.target.value)}
                          aria-label={t(lang, 'beforeAfterDateLabel')}
                        />
                        <input
                          type="text"
                          className="text-input"
                          style={{ height: 32, fontSize: 12 }}
                          placeholder={t(lang, 'beforeAfterNotePlaceholder')}
                          value={achievedNote}
                          onChange={(e) => setAchievedNote(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t(lang, 'cancelBtn')}
          </button>
          <button id="btn-save-goal-note" type="submit" className="btn-primary">
            {t(lang, 'saveGoalBtn')}
          </button>
        </div>
      </form>
    </div>
  );
};
