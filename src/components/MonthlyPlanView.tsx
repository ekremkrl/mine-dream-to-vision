import React, { useState } from 'react';
import { Award, CalendarPlus, Check, Plus, RefreshCw, X } from 'lucide-react';
import type {
  BoardItem,
  GoalCategory,
  Language,
  MonthlyActionStep,
} from '../types/board';
import { CATEGORY_LABELS, MONTHS_EN, MONTHS_TR, t } from '../i18n/translations';
import { computeDailySky } from '../utils/astronomy';
import { downloadMineCalendarIcs } from '../utils/icsExport';

interface MonthlyPlanViewProps {
  lang: Language;
  boardTitle: string;
  year: number;
  items: BoardItem[];
  steps: MonthlyActionStep[];
  onToggleStep: (stepId: string) => void;
  onDeleteStep: (stepId: string) => void;
  onAddStep: (month: number, title: string, category: GoalCategory) => void;
  onToggleBoardItemAchieved: (itemId: string) => void;
  onRegeneratePlan: () => void;
  onExportIcsToast: () => void;
}

export const MonthlyPlanView: React.FC<MonthlyPlanViewProps> = ({
  lang,
  boardTitle,
  year,
  items,
  steps,
  onToggleStep,
  onDeleteStep,
  onAddStep,
  onToggleBoardItemAchieved,
  onRegeneratePlan,
  onExportIcsToast,
}) => {
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [draftCategories, setDraftCategories] = useState<Record<number, GoalCategory>>({});
  const months = lang === 'tr' ? MONTHS_TR : MONTHS_EN;
  const allCategories = Object.keys(CATEGORY_LABELS) as GoalCategory[];

  const totalSteps = steps.length;
  const doneSteps = steps.filter((s) => s.completed).length;
  const pct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;

  const handleAdd = (e: React.FormEvent, month: number) => {
    e.preventDefault();
    const val = (drafts[month] || '').trim();
    if (!val) return;
    onAddStep(month, val, draftCategories[month] || 'growth');
    setDrafts((prev) => ({ ...prev, [month]: '' }));
  };

  return (
    <main className="page-scroll" id="monthly-plan-view">
      <div className="page-container">
        <div className="editorial-header">
          <div>
            <h1 className="editorial-h1">{t(lang, 'planHeaderTitle')}</h1>
            <p className="editorial-sub">{t(lang, 'planHeaderSub')}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              id="btn-plan-export-ics"
              type="button"
              className="btn-secondary"
              onClick={() => {
                downloadMineCalendarIcs({
                  lang,
                  boardTitle,
                  year,
                  items,
                  sky: computeDailySky(new Date()),
                });
                onExportIcsToast();
              }}
            >
              <CalendarPlus size={14} strokeWidth={1.8} />
              <span>{t(lang, 'calendarExportIcsBtn')}</span>
            </button>

            <button
              id="btn-sync-plan"
              type="button"
              className="btn-secondary"
              onClick={onRegeneratePlan}
            >
              <RefreshCw size={14} strokeWidth={1.8} />
              <span>{t(lang, 'planRegenerate')}</span>
            </button>
          </div>
        </div>

        <div className="progress-strip">
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            {t(lang, 'planProgress')}: {doneSteps} / {totalSteps}
          </span>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <span style={{ fontSize: 13, fontWeight: 700, minWidth: 38, textAlign: 'right' }}>
            {lang === 'tr' ? `%${pct}` : `${pct}%`}
          </span>
        </div>

        {items.filter((i) => i.goalTitle).length === 0 && (
          <p className="control-hint" style={{ marginBottom: 20 }}>
            {t(lang, 'planEmptyBoardTip')}
          </p>
        )}

        <div className="months-grid">
          {months.map((monthName, idx) => {
            const monthNum = idx + 1;
            const monthSteps = steps.filter((s) => s.month === monthNum);
            const linkedItems = items.filter((i) => i.goalTitle && i.targetMonth === monthNum);

            return (
              <section key={monthName} className="month-card">
                <div className="month-card-head">
                  <h2 className="month-name">{monthName}</h2>
                  <span className="month-year">{year}</span>
                </div>

                {/* Clickable linked board goals -> 2-way sync stamps "GERÇEKLEŞTİ" live onto the Vision Board! */}
                {linkedItems.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {linkedItems.map((li) => (
                      <button
                        key={li.id}
                        id={`plan-sync-goal-${li.id}`}
                        type="button"
                        className={`plan-linked-chip ${li.achieved ? 'achieved' : ''}`}
                        onClick={() => onToggleBoardItemAchieved(li.id)}
                        title={t(lang, 'planToggleAchievedHint')}
                      >
                        <Award size={11} />
                        <span>{li.goalTitle}</span>
                        {li.achieved && <strong>✓</strong>}
                      </button>
                    ))}
                  </div>
                )}

                <div className="step-list">
                  {monthSteps.map((step) => {
                    const catInfo = CATEGORY_LABELS[step.category] || CATEGORY_LABELS.growth;
                    const sourceLabel =
                      step.source === 'board-target'
                        ? t(lang, 'planBadgeBoardTarget')
                        : step.source === 'board-prep' || step.source === 'board-review'
                        ? t(lang, 'planBadgeBoardPrep')
                        : step.source === 'custom'
                        ? t(lang, 'planBadgeCustom')
                        : t(lang, 'planBadgeRhythm');

                    return (
                      <div
                        key={step.id}
                        className={`step-row ${step.completed ? 'done' : ''}`}
                        style={{ borderLeftColor: catInfo.color }}
                      >
                        <button
                          type="button"
                          className="step-toggle-area"
                          onClick={() => onToggleStep(step.id)}
                        >
                          <span className={`step-check ${step.completed ? 'checked' : ''}`}>
                            {step.completed && <Check size={12} strokeWidth={2.8} />}
                          </span>
                          <span className="step-body-col">
                            <span className="step-text">{step.title}</span>
                            <span className="step-meta-row">
                              <span
                                className="step-source-tag"
                                style={{ color: catInfo.color }}
                              >
                                {catInfo[lang]}
                              </span>
                              <span className="step-source-sep">·</span>
                              <span className="step-source-kind">{sourceLabel}</span>
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          className="step-delete-btn"
                          onClick={() => onDeleteStep(step.id)}
                          title={t(lang, 'deleteItem')}
                          aria-label={t(lang, 'deleteItem')}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <form className="step-add-form" onSubmit={(e) => handleAdd(e, monthNum)}>
                  <input
                    id={`plan-add-input-${monthNum}`}
                    type="text"
                    className="step-add-input"
                    placeholder={t(lang, 'planAddStepPlaceholder')}
                    value={drafts[monthNum] || ''}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [monthNum]: e.target.value }))}
                  />
                  <select
                    id={`plan-add-cat-${monthNum}`}
                    className="step-cat-select"
                    value={draftCategories[monthNum] || 'growth'}
                    onChange={(e) =>
                      setDraftCategories((prev) => ({
                        ...prev,
                        [monthNum]: e.target.value as GoalCategory,
                      }))
                    }
                    aria-label={t(lang, 'planCustomCategoryLabel')}
                  >
                    {allCategories.map((catId) => (
                      <option key={catId} value={catId}>
                        {CATEGORY_LABELS[catId][lang]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="icon-btn"
                    title={t(lang, 'planAddBtn')}
                    aria-label={t(lang, 'planAddBtn')}
                    style={{ border: '1px solid var(--border-hairline)' }}
                  >
                    <Plus size={14} />
                  </button>
                </form>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
};
