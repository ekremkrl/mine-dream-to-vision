import React, { useState } from 'react';
import { Check, Plus, RefreshCw } from 'lucide-react';
import type {
  BoardItem,
  GoalCategory,
  Language,
  MonthlyActionStep,
} from '../types/board';
import { CATEGORY_LABELS, MONTHS_EN, MONTHS_TR, t } from '../i18n/translations';

interface MonthlyPlanViewProps {
  lang: Language;
  items: BoardItem[];
  steps: MonthlyActionStep[];
  onToggleStep: (stepId: string) => void;
  onAddStep: (month: number, title: string, category: GoalCategory) => void;
  onRegeneratePlan: () => void;
}

export const MonthlyPlanView: React.FC<MonthlyPlanViewProps> = ({
  lang,
  items,
  steps,
  onToggleStep,
  onAddStep,
  onRegeneratePlan,
}) => {
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const months = lang === 'tr' ? MONTHS_TR : MONTHS_EN;

  const totalSteps = steps.length;
  const doneSteps = steps.filter((s) => s.completed).length;
  const pct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;

  const handleAdd = (e: React.FormEvent, month: number) => {
    e.preventDefault();
    const val = (drafts[month] || '').trim();
    if (!val) return;
    onAddStep(month, val, 'growth');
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
                  <span className="month-year">2027</span>
                </div>

                {linkedItems.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {linkedItems.map((li) => (
                      <span
                        key={li.id}
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: '3px 9px',
                          borderRadius: 999,
                          background: 'var(--accent-soft)',
                          color: 'var(--ink-primary)',
                        }}
                      >
                        {li.goalTitle} {li.achieved ? '✓' : ''}
                      </span>
                    ))}
                  </div>
                )}

                <div className="step-list">
                  {monthSteps.map((step) => (
                    <div
                      key={step.id}
                      className={`step-row ${step.completed ? 'done' : ''}`}
                      onClick={() => onToggleStep(step.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onToggleStep(step.id);
                        }
                      }}
                    >
                      <span className={`step-check ${step.completed ? 'checked' : ''}`}>
                        {step.completed && <Check size={12} strokeWidth={2.8} />}
                      </span>
                      <span className="step-text">
                        <span
                          className="cat-dot"
                          style={{ backgroundColor: CATEGORY_LABELS[step.category].color }}
                        />
                        {step.title}
                      </span>
                    </div>
                  ))}
                </div>

                <form className="step-add-form" onSubmit={(e) => handleAdd(e, monthNum)}>
                  <input
                    type="text"
                    className="step-add-input"
                    placeholder={t(lang, 'planAddStepPlaceholder')}
                    value={drafts[monthNum] || ''}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [monthNum]: e.target.value }))}
                  />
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
