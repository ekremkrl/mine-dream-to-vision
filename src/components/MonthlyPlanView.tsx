import React, { useMemo, useRef, useState } from 'react';
import { Award, Check, GripVertical, Pencil, Plus, RefreshCw, Sparkles, X } from 'lucide-react';
import type {
  BoardItem,
  GoalCategory,
  Language,
  MonthlyActionStep,
  TimeCapsuleLetter,
} from '../types/board';
import { CATEGORY_LABELS, MONTHS_EN, MONTHS_TR, t } from '../i18n/translations';
import { computeDailySky } from '../utils/astronomy';
import { classifyGoalCategory, inferTargetMonth } from '../utils/goalClassifier';
import {
  buildMonthCalendarEvent,
  downloadMineCalendarIcs,
  downloadMonthCalendarIcs,
  getCalendarExportSummary,
  getUpcomingBoardCalendarEvent,
} from '../utils/icsExport';
import { resolveBoardItemGoal } from '../utils/planner';
import { CalendarAddMenu } from './CalendarAddMenu';

interface MonthlyPlanViewProps {
  lang: Language;
  boardTitle: string;
  year: number;
  items: BoardItem[];
  steps: MonthlyActionStep[];
  timeCapsule?: TimeCapsuleLetter;
  onToggleStep: (stepId: string) => void;
  onUpdateStep: (
    stepId: string,
    patch: { title: string; category: GoalCategory; month: number }
  ) => void;
  onDeleteStep: (stepId: string) => void;
  onAddStep: (month: number, title: string, category: GoalCategory) => void;
  onMoveStep: (stepId: string, targetMonth: number, beforeStepId?: string) => void;
  onMoveGoalItemMonth: (itemId: string, targetMonth: number) => void;
  onToggleBoardItemAchieved: (itemId: string) => void;
  onQuickTagItem?: (
    itemId: string,
    goalTitle: string,
    goalCategory: GoalCategory,
    targetMonth: number
  ) => void;
  onRegeneratePlan: () => void;
  onExportIcsToast: (customMessage?: string) => void;
}

type DragPayload =
  | { kind: 'step'; id: string; fromMonth: number }
  | { kind: 'goal'; id: string; fromMonth: number };

export const MonthlyPlanView: React.FC<MonthlyPlanViewProps> = ({
  lang,
  boardTitle,
  year,
  items,
  steps,
  timeCapsule,
  onToggleStep,
  onUpdateStep,
  onDeleteStep,
  onAddStep,
  onMoveStep,
  onMoveGoalItemMonth,
  onToggleBoardItemAchieved,
  onQuickTagItem,
  onRegeneratePlan,
  onExportIcsToast,
}) => {
  const [nowDate] = useState(() => new Date());
  const sky = useMemo(() => computeDailySky(nowDate), [nowDate]);
  const upcomingCalendarEvent = useMemo(
    () =>
      getUpcomingBoardCalendarEvent({
        lang,
        boardTitle,
        year,
        items,
        steps,
        sky,
      }),
    [lang, boardTitle, year, items, steps, sky]
  );
  const calendarSummary = useMemo(
    () =>
      getCalendarExportSummary({
        lang,
        items,
        steps,
        sky,
        timeCapsule,
      }),
    [lang, items, steps, sky, timeCapsule]
  );

  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [draftCategories, setDraftCategories] = useState<Record<number, GoalCategory>>({});
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<GoalCategory>('growth');
  const [editMonth, setEditMonth] = useState<number>(1);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropMonth, setDropMonth] = useState<number | null>(null);
  const [dropBeforeStepId, setDropBeforeStepId] = useState<string | null>(null);
  const dragPayloadRef = useRef<DragPayload | null>(null);

  // 10-second Quick-Tag state for user-uploaded photos not yet linked to Monthly Plan
  const [quickTagDismissed, setQuickTagDismissed] = useState(false);
  const [quickTagSkippedIds, setQuickTagSkippedIds] = useState<Record<string, boolean>>({});
  const [quickTagDrafts, setQuickTagDrafts] = useState<
    Record<
      string,
      {
        title: string;
        category: GoalCategory;
        month: number;
        manualCat?: boolean;
        manualMonth?: boolean;
      }
    >
  >({});

  const untaggedPhotos = useMemo(
    () =>
      items.filter(
        (i) =>
          i.type === 'image' &&
          !i.isSticker &&
          !i.isSelfPortrait &&
          !i.locked &&
          !i.goalTitle?.trim() &&
          !quickTagSkippedIds[i.id]
      ),
    [items, quickTagSkippedIds]
  );

  const activeUntagged = untaggedPhotos[0] || null;
  const activeQuickDraft = useMemo(() => {
    if (!activeUntagged) return null;
    const saved = quickTagDrafts[activeUntagged.id];
    if (saved) return saved;
    const seedText = (activeUntagged.goalTitle || activeUntagged.caption || '').trim();
    const guessedCat = activeUntagged.goalCategory || classifyGoalCategory(seedText) || 'growth';
    const guessedMonth = activeUntagged.targetMonth || inferTargetMonth(seedText, guessedCat);
    return {
      title: seedText,
      category: guessedCat,
      month: guessedMonth,
      manualCat: false,
      manualMonth: false,
    };
  }, [activeUntagged, quickTagDrafts]);

  const months = lang === 'tr' ? MONTHS_TR : MONTHS_EN;
  const shortMonths = months.map((m) => m.slice(0, 3));
  const allCategories = Object.keys(CATEGORY_LABELS) as GoalCategory[];

  const totalSteps = steps.length;
  const doneSteps = steps.filter((s) => s.completed).length;
  const pct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;

  const startEditingStep = (step: MonthlyActionStep) => {
    setEditingStepId(step.id);
    setEditTitle(step.title);
    setEditCategory(step.category || 'growth');
    setEditMonth(step.month);
  };

  const cancelEditingStep = () => {
    setEditingStepId(null);
    setEditTitle('');
  };

  const saveEditingStep = (e: React.FormEvent, stepId: string) => {
    e.preventDefault();
    const cleaned = editTitle.trim();
    if (!cleaned) return;
    onUpdateStep(stepId, {
      title: cleaned,
      category: editCategory,
      month: editMonth,
    });
    setEditingStepId(null);
    setEditTitle('');
  };

  const handleAdd = (e: React.FormEvent, month: number) => {
    e.preventDefault();
    const val = (drafts[month] || '').trim();
    if (!val) return;
    onAddStep(month, val, draftCategories[month] || 'growth');
    setDrafts((prev) => ({ ...prev, [month]: '' }));
  };

  const readPayload = (e: React.DragEvent): DragPayload | null => {
    if (dragPayloadRef.current) return dragPayloadRef.current;
    try {
      const raw = e.dataTransfer.getData('text/plain');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<DragPayload>;
      if ((parsed.kind === 'step' || parsed.kind === 'goal') && typeof parsed.id === 'string') {
        return {
          kind: parsed.kind,
          id: parsed.id,
          fromMonth: typeof parsed.fromMonth === 'number' ? parsed.fromMonth : 1,
        };
      }
    } catch {
      // Ignore non-JSON drag payloads
    }
    return null;
  };

  const clearDragState = () => {
    dragPayloadRef.current = null;
    setDraggingId(null);
    setDropMonth(null);
    setDropBeforeStepId(null);
  };

  const startDrag = (e: React.DragEvent, payload: DragPayload) => {
    dragPayloadRef.current = payload;
    setDraggingId(payload.id);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', JSON.stringify(payload));
    } catch {
      // Some browsers restrict setData in synthetic events
    }
  };

  const handleMonthDragOver = (e: React.DragEvent, monthNum: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dropMonth !== monthNum) setDropMonth(monthNum);
  };

  const handleMonthDrop = (e: React.DragEvent, monthNum: number) => {
    e.preventDefault();
    const payload = readPayload(e);
    clearDragState();
    if (!payload) return;

    if (payload.kind === 'step') {
      onMoveStep(payload.id, monthNum);
    } else if (payload.kind === 'goal' && payload.fromMonth !== monthNum) {
      onMoveGoalItemMonth(payload.id, monthNum);
    }
  };

  const handleStepDragOver = (e: React.DragEvent, monthNum: number, targetStepId: string) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (dropMonth !== monthNum) setDropMonth(monthNum);
    if (dropBeforeStepId !== targetStepId) setDropBeforeStepId(targetStepId);
  };

  const handleStepDrop = (e: React.DragEvent, monthNum: number, targetStepId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const payload = readPayload(e);
    clearDragState();
    if (!payload) return;

    if (payload.kind === 'step') {
      if (payload.id !== targetStepId) {
        onMoveStep(payload.id, monthNum, targetStepId);
      }
    } else if (payload.kind === 'goal' && payload.fromMonth !== monthNum) {
      onMoveGoalItemMonth(payload.id, monthNum);
    }
  };

  return (
    <main className="page-scroll" id="monthly-plan-view">
      <div className="page-container">
        <div className="editorial-header">
          <div className="editorial-header-copy">
            <h1 className="editorial-h1">{t(lang, 'planHeaderTitle')}</h1>
            <p className="editorial-sub">{t(lang, 'planHeaderSub')}</p>
          </div>
          <div className="editorial-header-actions">
            <CalendarAddMenu
              id="btn-plan-export-ics"
              lang={lang}
              mode="series"
              singleEvent={upcomingCalendarEvent}
              summary={calendarSummary}
              onDownloadIcs={() =>
                downloadMineCalendarIcs({
                  lang,
                  boardTitle,
                  year,
                  items,
                  steps,
                  sky,
                  timeCapsule,
                })
              }
              onActionToast={onExportIcsToast}
            />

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

        {!quickTagDismissed && activeUntagged && activeQuickDraft && onQuickTagItem && (
          <form
            id="plan-quick-tag-card"
            className="plan-quick-tag-card"
            onSubmit={(e) => {
              e.preventDefault();
              const title = activeQuickDraft.title.trim();
              if (!title) return;
              onQuickTagItem(
                activeUntagged.id,
                title,
                activeQuickDraft.category,
                activeQuickDraft.month
              );
              setQuickTagDrafts((prev) => {
                const next = { ...prev };
                delete next[activeUntagged.id];
                return next;
              });
            }}
          >
            <div className="plan-quick-tag-thumb">
              {activeUntagged.src && (
                <img
                  src={activeUntagged.src}
                  alt=""
                  crossOrigin={/^https?:\/\//i.test(activeUntagged.src) ? 'anonymous' : undefined}
                />
              )}
            </div>

            <div className="plan-quick-tag-body">
              <div className="plan-quick-tag-head">
                <div className="plan-quick-tag-eyebrow">
                  <Sparkles size={13} />
                  <span>
                    {lang === 'tr'
                      ? `Panondaki ${untaggedPhotos.length} fotoğraf henüz plana bağlı değil`
                      : `${untaggedPhotos.length} board ${untaggedPhotos.length === 1 ? 'photo' : 'photos'} not linked to plan yet`}
                  </span>
                </div>
                <button
                  id="btn-quick-tag-dismiss"
                  type="button"
                  className="plan-quick-tag-close"
                  onClick={() => setQuickTagDismissed(true)}
                  aria-label={lang === 'tr' ? 'Gizle' : 'Dismiss'}
                >
                  <X size={14} />
                </button>
              </div>

              <div className="plan-quick-tag-row">
                <input
                  id="quick-tag-title-input"
                  type="text"
                  className="text-input plan-quick-tag-input"
                  value={activeQuickDraft.title}
                  placeholder={
                    lang === 'tr'
                      ? 'Bu fotoğraf hangi hayalini temsil ediyor? (ör. Amalfi tatili, kendi stüdyom...)'
                      : 'What goal does this photo represent? (e.g. Amalfi trip, own studio...)'
                  }
                  onChange={(e) => {
                    const nextText = e.target.value;
                    const detectedCat = classifyGoalCategory(nextText);
                    setQuickTagDrafts((prev) => {
                      const cur = prev[activeUntagged.id] || activeQuickDraft;
                      const nextCat = !cur.manualCat && detectedCat ? detectedCat : cur.category;
                      const nextMonth = cur.manualMonth
                        ? cur.month
                        : inferTargetMonth(nextText, nextCat);
                      return {
                        ...prev,
                        [activeUntagged.id]: {
                          ...cur,
                          title: nextText,
                          category: nextCat,
                          month: nextMonth,
                        },
                      };
                    });
                  }}
                />

                <select
                  id="quick-tag-month-select"
                  className="step-edit-month-select plan-quick-tag-month"
                  value={activeQuickDraft.month}
                  onChange={(e) => {
                    const m = Number(e.target.value);
                    setQuickTagDrafts((prev) => ({
                      ...prev,
                      [activeUntagged.id]: {
                        ...(prev[activeUntagged.id] || activeQuickDraft),
                        month: m,
                        manualMonth: true,
                      },
                    }));
                  }}
                  aria-label={t(lang, 'planMoveToMonthAria')}
                >
                  {months.map((mName, mIdx) => (
                    <option key={mName} value={mIdx + 1}>
                      {mName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="plan-quick-tag-footer">
                <div className="plan-quick-tag-cats" role="group" aria-label={t(lang, 'planCustomCategoryLabel')}>
                  {allCategories.map((catId) => {
                    const active = activeQuickDraft.category === catId;
                    const info = CATEGORY_LABELS[catId];
                    return (
                      <button
                        key={catId}
                        type="button"
                        className={`plan-quick-cat-pill ${active ? 'active' : ''}`}
                        onClick={() => {
                          setQuickTagDrafts((prev) => ({
                            ...prev,
                            [activeUntagged.id]: {
                              ...(prev[activeUntagged.id] || activeQuickDraft),
                              category: catId,
                              manualCat: true,
                            },
                          }));
                        }}
                      >
                        <span className="plan-quick-cat-dot" style={{ backgroundColor: info.color }} />
                        <span>{info[lang]}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="plan-quick-tag-actions">
                  {untaggedPhotos.length > 1 && (
                    <button
                      id="btn-quick-tag-skip"
                      type="button"
                      className="btn-secondary plan-quick-skip-btn"
                      onClick={() =>
                        setQuickTagSkippedIds((prev) => ({ ...prev, [activeUntagged.id]: true }))
                      }
                    >
                      {lang === 'tr' ? 'Atla' : 'Skip'}
                    </button>
                  )}
                  <button
                    id="btn-quick-tag-save"
                    type="submit"
                    className="btn-primary plan-quick-save-btn"
                    disabled={!activeQuickDraft.title.trim()}
                  >
                    <Plus size={13} />
                    <span>{lang === 'tr' ? 'Planıma Ekle' : 'Add to Plan'}</span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        <p className="plan-drag-tip">
          <span className="plan-tip-desktop">{t(lang, 'planDragHint')}</span>
          <span className="plan-tip-mobile">
            {lang === 'tr'
              ? 'İpucu: Kalem ikonuyla metni ve kategoriyi düzenleyebilir, ay seçiciyle başka aya taşıyabilirsin.'
              : 'Tip: Tap the pencil icon to edit text & category, or use the month selector to move steps.'}
          </span>
        </p>

        {items.filter((i) => Boolean(resolveBoardItemGoal(i))).length === 0 && !activeUntagged && (
          <p className="control-hint" style={{ marginBottom: 16 }}>
            {t(lang, 'planEmptyBoardTip')}
          </p>
        )}

        <div className="months-grid">
          {months.map((monthName, idx) => {
            const monthNum = idx + 1;
            const monthSteps = steps.filter((s) => s.month === monthNum);
            const linkedItems = items.filter((i) => {
              const resolved = resolveBoardItemGoal(i);
              return Boolean(resolved && resolved.targetMonth === monthNum);
            });
            const isDropTarget = dropMonth === monthNum;
            const monthCalEvent = buildMonthCalendarEvent({
              lang,
              boardTitle,
              year,
              month: monthNum,
              items,
              steps,
            });

            return (
              <section
                key={monthName}
                id={`month-card-${monthNum}`}
                data-month={monthNum}
                className={`month-card ${isDropTarget ? 'is-drop-target' : ''}`}
                onDragOver={(e) => handleMonthDragOver(e, monthNum)}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    if (dropMonth === monthNum) setDropMonth(null);
                  }
                }}
                onDrop={(e) => handleMonthDrop(e, monthNum)}
              >
                <div className="month-card-head">
                  <h2 className="month-name">{monthName}</h2>
                  {isDropTarget ? (
                    <span className="month-drop-pill">{t(lang, 'planDropHere')}</span>
                  ) : (
                    <div className="month-card-head-right">
                      <span className="month-year">{year}</span>
                      <CalendarAddMenu
                        id={`btn-month-cal-${monthNum}`}
                        lang={lang}
                        mode="single"
                        triggerVariant="icon"
                        align="right"
                        triggerTitle={
                          lang === 'tr'
                            ? `${monthName} planını takvime ekle`
                            : `Add ${monthName} plan to calendar`
                        }
                        singleEvent={monthCalEvent}
                        onDownloadIcs={() =>
                          downloadMonthCalendarIcs({
                            lang,
                            boardTitle,
                            year,
                            month: monthNum,
                            items,
                            steps,
                          })
                        }
                        onActionToast={onExportIcsToast}
                      />
                    </div>
                  )}
                </div>

                {/* Draggable + Clickable linked board goals -> 2-way sync with Vision Board */}
                {linkedItems.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {linkedItems.map((li) => (
                      <button
                        key={li.id}
                        id={`plan-sync-goal-${li.id}`}
                        type="button"
                        draggable
                        onDragStart={(e) =>
                          startDrag(e, { kind: 'goal', id: li.id, fromMonth: monthNum })
                        }
                        onDragEnd={clearDragState}
                        className={`plan-linked-chip ${li.achieved ? 'achieved' : ''} ${draggingId === li.id ? 'is-dragging' : ''}`}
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
                    const isEditing = editingStepId === step.id;
                    const sourceLabel =
                      step.source === 'board-target'
                        ? t(lang, 'planBadgeBoardTarget')
                        : step.source === 'board-prep' || step.source === 'board-review'
                        ? t(lang, 'planBadgeBoardPrep')
                        : step.source === 'custom'
                        ? t(lang, 'planBadgeCustom')
                        : t(lang, 'planBadgeRhythm');

                    if (isEditing) {
                      const editCatInfo = CATEGORY_LABELS[editCategory] || CATEGORY_LABELS.growth;
                      return (
                        <form
                          key={step.id}
                          id={`plan-step-edit-${step.id}`}
                          className="step-edit-form"
                          style={{ borderLeftColor: editCatInfo.color }}
                          onSubmit={(e) => saveEditingStep(e, step.id)}
                        >
                          <input
                            id={`step-edit-input-${step.id}`}
                            type="text"
                            className="step-edit-input"
                            value={editTitle}
                            autoFocus
                            onChange={(e) => setEditTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.stopPropagation();
                                cancelEditingStep();
                              }
                            }}
                            aria-label={lang === 'tr' ? 'Adım metni' : 'Step text'}
                          />
                          <div className="step-edit-controls">
                            <select
                              id={`step-edit-cat-${step.id}`}
                              className="step-cat-select"
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value as GoalCategory)}
                              aria-label={t(lang, 'planCustomCategoryLabel')}
                            >
                              {allCategories.map((catId) => (
                                <option key={catId} value={catId}>
                                  {CATEGORY_LABELS[catId][lang]}
                                </option>
                              ))}
                            </select>
                            <select
                              id={`step-edit-month-${step.id}`}
                              className="step-edit-month-select"
                              value={editMonth}
                              onChange={(e) => setEditMonth(Number(e.target.value))}
                              aria-label={t(lang, 'planMoveToMonthAria')}
                            >
                              {months.map((mName, mIdx) => (
                                <option key={mName} value={mIdx + 1}>
                                  {mName}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="step-edit-footer">
                            <button
                              id={`step-edit-cancel-${step.id}`}
                              type="button"
                              className="step-edit-cancel-btn"
                              onClick={cancelEditingStep}
                            >
                              <X size={12} />
                              <span>{t(lang, 'cancelBtn')}</span>
                            </button>
                            <button
                              id={`step-edit-save-${step.id}`}
                              type="submit"
                              className="step-edit-save-btn"
                              disabled={!editTitle.trim()}
                            >
                              <Check size={12} strokeWidth={2.5} />
                              <span>{t(lang, 'saveGoalBtn')}</span>
                            </button>
                          </div>
                        </form>
                      );
                    }

                    return (
                      <div
                        key={step.id}
                        id={`plan-step-${step.id}`}
                        draggable
                        onDragStart={(e) =>
                          startDrag(e, { kind: 'step', id: step.id, fromMonth: monthNum })
                        }
                        onDragEnd={clearDragState}
                        onDragOver={(e) => handleStepDragOver(e, monthNum, step.id)}
                        onDrop={(e) => handleStepDrop(e, monthNum, step.id)}
                        className={`step-row ${step.completed ? 'done' : ''} ${draggingId === step.id ? 'is-dragging' : ''} ${dropBeforeStepId === step.id && draggingId !== step.id ? 'is-drop-before' : ''}`}
                        style={{ borderLeftColor: catInfo.color }}
                      >
                        <span className="step-drag-grip" aria-hidden="true">
                          <GripVertical size={13} />
                        </span>

                        <button
                          type="button"
                          className="step-toggle-area"
                          onClick={() => onToggleStep(step.id)}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            startEditingStep(step);
                          }}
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

                        <div className="step-row-actions">
                          <button
                            id={`step-edit-btn-${step.id}`}
                            type="button"
                            className="step-edit-btn"
                            onClick={() => startEditingStep(step)}
                            title={lang === 'tr' ? 'Adımı & kategoriyi düzenle' : 'Edit step & category'}
                            aria-label={lang === 'tr' ? 'Adımı düzenle' : 'Edit step'}
                          >
                            <Pencil size={11.5} />
                          </button>

                          <select
                            id={`step-move-month-${step.id}`}
                            className="step-move-month-select"
                            value={step.month}
                            onChange={(e) => onMoveStep(step.id, Number(e.target.value))}
                            title={t(lang, 'planMoveToMonthAria')}
                            aria-label={t(lang, 'planMoveToMonthAria')}
                          >
                            {shortMonths.map((sm, mIdx) => (
                              <option key={sm} value={mIdx + 1}>
                                {sm}
                              </option>
                            ))}
                          </select>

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
                      </div>
                    );
                  })}
                </div>

                {/* Clean 2-row form so input placeholder and category label are NEVER truncated */}
                <form className="step-add-form" onSubmit={(e) => handleAdd(e, monthNum)}>
                  <input
                    id={`plan-add-input-${monthNum}`}
                    type="text"
                    className="step-add-input"
                    placeholder={t(lang, 'planAddStepShortPlaceholder')}
                    value={drafts[monthNum] || ''}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [monthNum]: e.target.value }))}
                  />
                  <div className="step-add-bottom-row">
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
                      id={`plan-add-submit-${monthNum}`}
                      type="submit"
                      className="step-add-submit-btn"
                      title={t(lang, 'planAddBtn')}
                    >
                      <Plus size={13} />
                      <span>{t(lang, 'planAddBtnLabel')}</span>
                    </button>
                  </div>
                </form>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
};
