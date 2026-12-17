import { useMoment } from './useMoment';
import { DurationPicker } from './DurationPicker';
import { formatFocusStartLabel, formatShortMinutes } from '../utils/focusClock';
import { loadTimedFocusPref, saveFocusPref } from '../utils/focusPrefs';
import { isPartialForStepTitle } from '../utils/dailyActions/copy';
import { Play, Timer } from 'lucide-react';
import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  History,
  Lightbulb,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import type {
  BoardItem,
  BoardState,
  GoalCategory,
  Language,
  MetaSource,
  MonthlyActionStep,
  PlanKind,
  TimeCapsuleLetter,
} from '../types/board';
import { CATEGORY_LABELS, MONTHS_EN, MONTHS_TR, t } from '../i18n/translations';
import { computeDailySky } from '../utils/astronomy';
import {
  classifyGoalCategory,
  classifyGoalIntent,
  inferTargetMonth,
} from '../utils/goalClassifier';
import {
  buildMonthCalendarEvent,
  downloadMineCalendarIcs,
  downloadMonthCalendarIcs,
  getCalendarExportSummary,
  getUpcomingBoardCalendarEvent,
} from '../utils/icsExport';
import {
  PLAN_KIND_LABELS,
  buildMonthView,
  getOptionalMonthSuggestions,
  previewLegacyToV2Migration,
  resolveBoardItemGoal,
  summarizePostMigrationChanges,
} from '../utils/planner';
import type { LegacyPlanBackupRecord } from '../utils/storage';
import { CalendarAddMenu } from './CalendarAddMenu';

interface MonthlyPlanViewProps {
  lang: Language;
  board?: BoardState;
  boardTitle: string;
  year: number;
  items: BoardItem[];
  steps: MonthlyActionStep[];
  timeCapsule?: TimeCapsuleLetter;
  hasLegacyBackup?: boolean;
  legacyBackup?: LegacyPlanBackupRecord | null;
  canUndo?: boolean;
  onUndo?: () => void;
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
    targetMonth: number,
    extra?: { planKind?: PlanKind; kindSource?: MetaSource; planTone?: 'singular' | 'plural' }
  ) => void;
  onRemoveGoalFromPlan?: (itemId: string) => void;
  onJumpToBoardItem?: (itemId: string) => void;
  onUpgradeLegacyToV2?: () => void;
  onRevertLegacyFromV2?: (mode?: 'merge' | 'clone') => void;
  onRegeneratePlan: () => void;
  onExportIcsToast: (customMessage?: string) => void;
}

type DragPayload =
  | { kind: 'step'; id: string; fromMonth: number }
  | { kind: 'goal'; id: string; fromMonth: number };

interface QuickTagDraft {
  title: string;
  category: GoalCategory;
  month: number;
  planKind?: PlanKind;
  kindSource?: MetaSource;
  planTone?: 'singular' | 'plural';
  manualCat?: boolean;
  manualMonth?: boolean;
}

export const MonthlyPlanView: React.FC<MonthlyPlanViewProps> = ({
  lang,
  board,
  boardTitle,
  year,
  items,
  steps,
  timeCapsule,
  hasLegacyBackup = false,
  legacyBackup = null,
  canUndo = false,
  onUndo,
  onToggleStep,
  onUpdateStep,
  onDeleteStep,
  onAddStep,
  onMoveStep,
  onMoveGoalItemMonth,
  onToggleBoardItemAchieved,
  onQuickTagItem,
  onRemoveGoalFromPlan,
  onJumpToBoardItem,
  onUpgradeLegacyToV2,
  onRevertLegacyFromV2,
  onRegeneratePlan,
  onExportIcsToast,
}) => {
  const { launch, running, openTimer } = useMoment();
  const [planMinutes, setPlanMinutes] = useState<number>(() => loadTimedFocusPref('plan'));
  const [focusPickerStepId, setFocusPickerStepId] = useState<string | null>(null);
  const plannerVersion: 1 | 2 = board?.plannerVersion === 2 ? 2 : 1;
  const isV2 = plannerVersion === 2;
  const isLegacy = Boolean(board && board.plannerVersion !== 2);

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
        plannerVersion,
      }),
    [lang, boardTitle, year, items, steps, sky, plannerVersion]
  );
  const calendarSummary = useMemo(
    () =>
      getCalendarExportSummary({
        lang,
        items,
        steps,
        sky,
        timeCapsule,
        plannerVersion,
      }),
    [lang, items, steps, sky, timeCapsule, plannerVersion]
  );

  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [draftCategories, setDraftCategories] = useState<Record<number, GoalCategory>>({});
  const [openAddForms, setOpenAddForms] = useState<Record<number, boolean>>({});
  const [openSuggestions, setOpenSuggestions] = useState<Record<number, boolean>>({});
  const [expandedGoalTitles, setExpandedGoalTitles] = useState<Record<string, boolean>>({});
  const [showLegacyModal, setShowLegacyModal] = useState(false);
  const [showRollbackModal, setShowRollbackModal] = useState(false);

  const rollbackSummary = useMemo(() => {
    if (!showRollbackModal || !board || !legacyBackup) return null;
    return summarizePostMigrationChanges(board, legacyBackup);
  }, [showRollbackModal, board, legacyBackup]);

  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<GoalCategory>('growth');
  const [editMonth, setEditMonth] = useState<number>(1);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropMonth, setDropMonth] = useState<number | null>(null);
  const [dropBeforeStepId, setDropBeforeStepId] = useState<string | null>(null);
  const dragPayloadRef = useRef<DragPayload | null>(null);

  // Quick-Tag / Unplanned Dreams queue
  const [quickTagDismissed, setQuickTagDismissed] = useState(false);
  const [quickTagSkippedIds, setQuickTagSkippedIds] = useState<Record<string, boolean>>({});
  const [quickTagDrafts, setQuickTagDrafts] = useState<Record<string, QuickTagDraft>>({});

  const untaggedPhotos = useMemo(() => {
    const candidates = items.filter((i) => {
      if (i.type !== 'image' || i.isSticker || i.isSelfPortrait || i.locked) return false;
      if (quickTagSkippedIds[i.id]) return false;
      if (isV2) {
        // On V2 boards: any image not yet active in the plan (dreams prioritized first)
        return i.goalState !== 'active';
      }
      return !i.goalTitle?.trim();
    });
    if (isV2) {
      return [...candidates].sort((a, b) => {
        const aHasDream = a.goalTitle?.trim() ? 1 : 0;
        const bHasDream = b.goalTitle?.trim() ? 1 : 0;
        return bHasDream - aHasDream;
      });
    }
    return candidates;
  }, [items, quickTagSkippedIds, isV2]);

  const activeUntagged = untaggedPhotos[0] || null;
  const activeQuickDraft: QuickTagDraft | null = useMemo(() => {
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
      planKind: activeUntagged.planKind,
      kindSource: activeUntagged.kindSource,
      planTone: activeUntagged.planTone,
      manualCat: Boolean(activeUntagged.goalCategory && activeUntagged.categorySource === 'manual'),
      manualMonth: Boolean(activeUntagged.targetMonth && activeUntagged.monthSource === 'manual'),
    };
  }, [activeUntagged, quickTagDrafts]);

  const quickTagIntent = useMemo(() => {
    if (!activeQuickDraft || !activeQuickDraft.title.trim()) return null;
    return classifyGoalIntent({
      title: activeQuickDraft.title,
      why: activeUntagged?.goalWhy,
      manualCategory: activeQuickDraft.manualCat ? activeQuickDraft.category : undefined,
      categorySource: activeQuickDraft.manualCat ? 'manual' : 'suggested',
      manualPlanKind:
        activeQuickDraft.kindSource === 'manual' ? activeQuickDraft.planKind : undefined,
      kindSource: activeQuickDraft.kindSource,
    });
  }, [activeQuickDraft, activeUntagged?.goalWhy]);

  const months = lang === 'tr' ? MONTHS_TR : MONTHS_EN;
  const shortMonths = months.map((m) => m.slice(0, 3));
  const allCategories = Object.keys(CATEGORY_LABELS) as GoalCategory[];

  const monthViews = useMemo(
    () => buildMonthView({ items, monthlySteps: steps }),
    [items, steps]
  );

  const preferredCategories = useMemo(() => {
    const cats: GoalCategory[] = [];
    for (const it of items) {
      const resolved = resolveBoardItemGoal(it, { plannerVersion });
      if (resolved) cats.push(resolved.goalCategory);
    }
    for (const s of steps) {
      if (s.category) cats.push(s.category);
    }
    return cats;
  }, [items, steps, plannerVersion]);

  const activeGoalItems = useMemo(
    () => items.filter((i) => Boolean(resolveBoardItemGoal(i, { plannerVersion }))),
    [items, plannerVersion]
  );

  const legacyPreview = useMemo(() => {
    if (!showLegacyModal || !board || board.plannerVersion === 2) return null;
    return previewLegacyToV2Migration(board, lang, nowDate);
  }, [showLegacyModal, board, lang, nowDate]);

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
    if (isV2) {
      setOpenAddForms((prev) => ({ ...prev, [month]: false }));
    }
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

  const renderStepEditForm = (step: MonthlyActionStep) => {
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
  };

  const renderStepRow = (
    step: MonthlyActionStep,
    monthNum: number,
    options?: {
      linkedItem?: BoardItem;
      goalTitle?: string;
      showInlineGoalHeader?: boolean;
    }
  ) => {
    const catInfo = CATEGORY_LABELS[step.category] || CATEGORY_LABELS.growth;
    if (editingStepId === step.id) {
      return renderStepEditForm(step);
    }

    const linkedItem = options?.linkedItem;
    const goalTitle = options?.goalTitle;
    const showInlineGoalHeader = Boolean(options?.showInlineGoalHeader && goalTitle);
    const isLongGoalTitle = Boolean(goalTitle && goalTitle.length > 52);
    const titleExpandKey = `${monthNum}:${linkedItem?.id || step.id}`;
    const isTitleExpanded = Boolean(expandedGoalTitles[titleExpandKey]);

    const sourceLabel =
      step.source === 'custom'
        ? t(lang, 'planBadgeCustom')
        : step.editedFields && step.editedFields.length > 0
        ? lang === 'tr'
          ? 'Düzenlendi'
          : 'Edited'
        : step.source === 'board-target'
        ? t(lang, 'planBadgeBoardTarget')
        : step.source === 'board-stage' || step.source === 'board-prep' || step.source === 'board-review'
        ? t(lang, 'planBadgeBoardPrep')
        : t(lang, 'planBadgeRhythm');

    return (
      <React.Fragment key={step.id}>
      <div
        id={`plan-step-${step.id}`}
        draggable
        onDragStart={(e) => startDrag(e, { kind: 'step', id: step.id, fromMonth: monthNum })}
        onDragEnd={clearDragState}
        onDragOver={(e) => handleStepDragOver(e, monthNum, step.id)}
        onDrop={(e) => handleStepDrop(e, monthNum, step.id)}
        className={`step-row ${isV2 ? 'step-row-v2' : ''} ${step.completed ? 'done' : ''} ${draggingId === step.id ? 'is-dragging' : ''} ${dropBeforeStepId === step.id && draggingId !== step.id ? 'is-drop-before' : ''}`}
        style={{ borderLeftColor: catInfo.color }}
      >
        <span className="step-drag-grip" aria-hidden="true">
          <GripVertical size={13} />
        </span>

        <div className="step-v2-main">
          {showInlineGoalHeader && goalTitle && (
            <div className="step-v2-goal-line">
              {linkedItem?.src && (
                <button
                  type="button"
                  className="step-v2-thumb-btn"
                  onClick={() => onJumpToBoardItem?.(linkedItem.id)}
                  title={lang === 'tr' ? 'Panodaki fotoğrafa git' : 'Jump to board photo'}
                  aria-label={lang === 'tr' ? 'Panodaki fotoğrafa git' : 'Jump to board photo'}
                >
                  <img
                    src={linkedItem.src}
                    alt=""
                    crossOrigin={/^https?:\/\//i.test(linkedItem.src) ? 'anonymous' : undefined}
                  />
                </button>
              )}
              <div className="step-v2-goal-title-wrap">
                {linkedItem && onJumpToBoardItem ? (
                  <button
                    type="button"
                    id={`plan-jump-goal-${linkedItem.id}-${monthNum}`}
                    className={`step-v2-goal-title-btn ${isLongGoalTitle && !isTitleExpanded ? 'clamped' : ''}`}
                    onClick={() => onJumpToBoardItem(linkedItem.id)}
                    title={lang === 'tr' ? 'Panodaki fotoğrafa git' : 'Jump to photo on board'}
                  >
                    {goalTitle}
                  </button>
                ) : (
                  <span
                    className={`step-v2-goal-title-text ${isLongGoalTitle && !isTitleExpanded ? 'clamped' : ''}`}
                  >
                    {goalTitle}
                  </span>
                )}
                {isLongGoalTitle && (
                  <button
                    type="button"
                    className="step-v2-expand-btn"
                    onClick={() =>
                      setExpandedGoalTitles((prev) => ({
                        ...prev,
                        [titleExpandKey]: !prev[titleExpandKey],
                      }))
                    }
                    aria-expanded={isTitleExpanded}
                  >
                    {isTitleExpanded
                      ? lang === 'tr'
                        ? 'Kısalt'
                        : 'Less'
                      : lang === 'tr'
                      ? 'Tamamı'
                      : 'More'}
                  </button>
                )}
              </div>
              {linkedItem && (
                <button
                  type="button"
                  id={`plan-sync-goal-${linkedItem.id}-${monthNum}`}
                  className={`step-v2-seal-btn ${linkedItem.achieved ? 'achieved' : ''}`}
                  onClick={() => onToggleBoardItemAchieved(linkedItem.id)}
                  title={t(lang, 'planToggleAchievedHint')}
                  aria-label={t(lang, 'planToggleAchievedHint')}
                >
                  <Award size={12} />
                </button>
              )}
              {!linkedItem && step.detachedGoalTitle && (
                <span className="step-v2-detached-badge">
                  {lang === 'tr' ? 'Bağımsız kayıt' : 'Detached'}
                </span>
              )}
            </div>
          )}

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
                <span className="step-source-tag" style={{ color: catInfo.color }}>
                  {catInfo[lang]}
                </span>
                <span className="step-source-sep">·</span>
                <span className="step-source-kind">{sourceLabel}</span>
              </span>
            </span>
          </button>
        </div>

        <div className="step-row-actions">
          {!step.completed && (
            <button
              type="button"
              className="plan-focus-button"
              aria-expanded={!running && focusPickerStepId === step.id}
              aria-label={
                running
                  ? lang === 'tr'
                    ? 'Sayaca dön'
                    : 'Back to timer'
                  : lang === 'tr'
                    ? `Bu adım için süre seç (${planMinutes} dk)`
                    : `Choose focus duration for this step (${planMinutes} min)`
              }
              onClick={() => {
                if (running) {
                  openTimer();
                  return;
                }
                setFocusPickerStepId((prev) => (prev === step.id ? null : step.id));
              }}
            >
              <Timer size={15} />
              {running
                ? lang === 'tr'
                  ? 'Sayaca dön'
                  : 'Back to timer'
                : formatShortMinutes(planMinutes, lang)}
            </button>
          )}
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
      {!step.completed && !running && focusPickerStepId === step.id && (() => {
        const partial = isPartialForStepTitle(step.title, planMinutes);
        return (
          <div className="plan-focus-drawer" role="region" aria-label={lang === 'tr' ? 'Odak süresi seç' : 'Choose focus duration'}>
            <DurationPicker
              entry="plan"
              compact
              lang={lang}
              value={{ mode: 'timed', minutes: planMinutes }}
              onChange={(next) => {
                if (next.mode === 'timed') {
                  setPlanMinutes(next.minutes);
                  saveFocusPref('plan', next);
                }
              }}
            />
            {partial && (
              <p className="plan-focus-partial-note">
                {lang === 'tr'
                  ? 'Bu çalışma ana adımı tamamlamaz.'
                  : 'This session leaves the larger step open.'}
              </p>
            )}
            <div className="plan-focus-drawer-actions">
              <button
                type="button"
                className="plan-focus-start-btn"
                onClick={() => {
                  setFocusPickerStepId(null);
                  launch({
                    kind: 'plan',
                    mode: 'timed',
                    minutes: planMinutes,
                    title: step.title,
                    stepId: step.id,
                    itemId: step.linkedItemId,
                    image: linkedItem?.src,
                    partialNote: partial,
                    fullStepTitle: step.title,
                  });
                }}
              >
                <Play size={13} fill="currentColor" />
                {formatFocusStartLabel(planMinutes, lang)}
              </button>
              <button
                type="button"
                className="plan-focus-close-btn"
                onClick={() => setFocusPickerStepId(null)}
              >
                {lang === 'tr' ? 'Vazgeç' : 'Cancel'}
              </button>
            </div>
          </div>
        );
      })()}
      </React.Fragment>
    );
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
            {canUndo && onUndo && (
              <button
                id="btn-plan-undo"
                type="button"
                className="btn-secondary"
                onClick={onUndo}
                title={lang === 'tr' ? 'Son işlemi geri al' : 'Undo last change'}
              >
                <Undo2 size={14} strokeWidth={1.8} />
                <span>{lang === 'tr' ? 'Geri Al' : 'Undo'}</span>
              </button>
            )}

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
                  plannerVersion,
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

        {/* LEGACY V1 -> V2 OPT-IN MIGRATION BANNER */}
        {isLegacy && onUpgradeLegacyToV2 && (
          <div id="plan-legacy-banner" className="plan-v2-legacy-banner" role="region">
            <div className="plan-v2-legacy-copy">
              <div className="plan-v2-legacy-title">
                <History size={14} />
                <span>
                  {lang === 'tr'
                    ? 'Bu pano eski Aylık Plan düzenini kullanıyor'
                    : 'This board uses the previous Monthly Plan layout'}
                </span>
              </div>
              <p className="plan-v2-legacy-desc">
                {lang === 'tr'
                  ? 'Mevcut adımlarına dokunulmadı. İstersen tüm manuel ve tamamlanan kayıtlarını koruyarak yeni plana geçebilirsin.'
                  : 'Your existing steps were left untouched. You can inspect a safe upgrade to the new plan while keeping all manual and completed records.'}
              </p>
            </div>
            <button
              id="btn-open-legacy-migration"
              type="button"
              className="btn-primary plan-v2-legacy-btn"
              onClick={() => setShowLegacyModal(true)}
            >
              <span>{lang === 'tr' ? 'Yeni Plana Geçişi İncele' : 'Preview New Plan'}</span>
              <ArrowRight size={14} />
            </button>
          </div>
        )}

        {/* REVERT BANNER WHEN A VERIFIED LEGACY BACKUP EXISTS */}
        {isV2 && hasLegacyBackup && onRevertLegacyFromV2 && (
          <div id="plan-legacy-revert-bar" className="plan-v2-revert-bar" role="region">
            <span>
              {lang === 'tr'
                ? 'Eski plan yedeğin cihazında güvende.'
                : 'Your previous plan backup is safely stored on this device.'}
            </span>
            <button
              id="btn-revert-legacy-plan"
              type="button"
              className="btn-secondary plan-v2-revert-btn"
              onClick={() => setShowRollbackModal(true)}
            >
              <RotateCcw size={13} />
              <span>{lang === 'tr' ? 'Eski Plana Geri Dön' : 'Revert to Previous Plan'}</span>
            </button>
          </div>
        )}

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

        {/* UNPLANNED DREAMS / PHOTOS OPT-IN CARD */}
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
                activeQuickDraft.month,
                {
                  planKind: activeQuickDraft.planKind || quickTagIntent?.planKind,
                  kindSource:
                    activeQuickDraft.kindSource ||
                    (quickTagIntent?.planKind ? 'suggested' : undefined),
                  planTone:
                    activeQuickDraft.planTone ||
                    (quickTagIntent?.isPluralWe ? 'plural' : 'singular'),
                }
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
                    {isV2
                      ? activeUntagged.goalTitle?.trim()
                        ? lang === 'tr'
                          ? `Plana eklenmeyi bekleyen hayalin (${untaggedPhotos.length})`
                          : `Dream waiting to join your plan (${untaggedPhotos.length})`
                        : lang === 'tr'
                        ? `İstersen panondaki bu fotoğrafı plana bağla (${untaggedPhotos.length})`
                        : `Optionally add this board photo to your plan (${untaggedPhotos.length})`
                      : lang === 'tr'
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
                      ? 'Bu fotoğraf hangi hayalini temsil ediyor? (ör. İtalya seyahati, sabah pilates...)'
                      : 'What dream does this photo represent? (e.g. Trip to Tokyo, morning run...)'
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
                          planKind: cur.kindSource === 'manual' ? cur.planKind : undefined,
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

              {/* Optional short intent disambiguation pills when title is ambiguous */}
              {isV2 &&
                quickTagIntent?.isAmbiguous &&
                quickTagIntent.options &&
                quickTagIntent.options.length > 0 && (
                  <div className="plan-v2-disambig-row" role="group">
                    <span className="plan-v2-disambig-label">
                      {lang === 'tr'
                        ? quickTagIntent.clarificationPromptTr || 'Hangi yöne odaklanalım?'
                        : quickTagIntent.clarificationPromptEn || 'Which focus fits best?'}
                    </span>
                    <div className="plan-v2-disambig-pills">
                      {quickTagIntent.options.map((opt) => {
                        const isPicked =
                          activeQuickDraft.kindSource === 'manual' &&
                          activeQuickDraft.planKind === opt.planKind;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            className={`plan-quick-cat-pill ${isPicked ? 'active' : ''}`}
                            onClick={() => {
                              setQuickTagDrafts((prev) => ({
                                ...prev,
                                [activeUntagged.id]: {
                                  ...(prev[activeUntagged.id] || activeQuickDraft),
                                  planKind: opt.planKind,
                                  kindSource: 'manual',
                                  planTone: opt.tone || (prev[activeUntagged.id] || activeQuickDraft).planTone,
                                },
                              }));
                            }}
                          >
                            <span>{lang === 'tr' ? opt.labelTr : opt.labelEn}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        className="plan-quick-cat-pill"
                        onClick={() =>
                          setQuickTagSkippedIds((prev) => ({
                            ...prev,
                            [activeUntagged.id]: true,
                          }))
                        }
                      >
                        <span>{lang === 'tr' ? 'Sadece ilham' : 'Inspiration only'}</span>
                      </button>
                    </div>
                  </div>
                )}

              <div className="plan-quick-tag-footer">
                <div
                  className="plan-quick-tag-cats"
                  role="group"
                  aria-label={t(lang, 'planCustomCategoryLabel')}
                >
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
                        <span
                          className="plan-quick-cat-dot"
                          style={{ backgroundColor: info.color }}
                        />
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
                    <span>
                      {isV2
                        ? lang === 'tr'
                          ? `${months[activeQuickDraft.month - 1]} Planına Ekle`
                          : `Add to ${months[activeQuickDraft.month - 1]}`
                        : lang === 'tr'
                        ? 'Planıma Ekle'
                        : 'Add to Plan'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {/* Active V2 Goals compact strip with 1-click jump & remove from plan */}
        {isV2 && activeGoalItems.length > 0 && (
          <div className="plan-v2-active-goals-strip" aria-label={lang === 'tr' ? 'Plandaki hayaller' : 'Active dreams'}>
            <span className="plan-v2-active-goals-label">
              {lang === 'tr'
                ? `Plandaki hayallerin (${activeGoalItems.length})`
                : `Active dreams (${activeGoalItems.length})`}
            </span>
            <div className="plan-v2-active-goals-list">
              {activeGoalItems.map((it) => {
                const resolved = resolveBoardItemGoal(it, { plannerVersion });
                if (!resolved) return null;
                const mShort = shortMonths[resolved.targetMonth - 1] || '';
                const kindLabel = it.planKind ? PLAN_KIND_LABELS[it.planKind]?.[lang] : '';
                return (
                  <div key={it.id} className="plan-v2-active-goal-pill">
                    <button
                      type="button"
                      className="plan-v2-active-goal-jump"
                      onClick={() => onJumpToBoardItem?.(it.id)}
                      title={lang === 'tr' ? 'Panodaki fotoğrafa git' : 'Jump to photo on board'}
                    >
                      <span className="plan-v2-active-goal-name">{resolved.goalTitle}</span>
                      <span className="plan-v2-active-goal-meta">
                        {mShort}
                        {kindLabel ? ` · ${kindLabel}` : ''}
                      </span>
                    </button>
                    {onRemoveGoalFromPlan && (
                      <button
                        type="button"
                        className="plan-v2-active-goal-remove"
                        onClick={() => onRemoveGoalFromPlan(it.id)}
                        title={
                          lang === 'tr'
                            ? 'Plandan çıkar (fotoğraf panoda kalır)'
                            : 'Remove from plan (keeps photo on board)'
                        }
                        aria-label={lang === 'tr' ? 'Plandan çıkar' : 'Remove from plan'}
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <p className="plan-drag-tip">
          <span className="plan-tip-desktop">{t(lang, 'planDragHint')}</span>
          <span className="plan-tip-mobile">
            {lang === 'tr'
              ? 'İpucu: Kalem ikonuyla metni düzenleyebilir, ay seçiciyle başka aya taşıyabilirsin.'
              : 'Tip: Tap the pencil icon to edit text & category, or use the month selector to move steps.'}
          </span>
        </p>

        {activeGoalItems.length === 0 && !activeUntagged && steps.length === 0 && (
          <p className="control-hint" style={{ marginBottom: 16 }}>
            {t(lang, 'planEmptyBoardTip')}
          </p>
        )}

        <div className="months-grid">
          {months.map((monthName, idx) => {
            const monthNum = idx + 1;
            const monthView = monthViews[idx];
            const monthSteps = monthView?.steps || [];
            const monthGroups = monthView?.groups || [];
            const linkedItems = isLegacy
              ? items.filter((i) => {
                  const resolved = resolveBoardItemGoal(i, { plannerVersion });
                  return Boolean(resolved && resolved.targetMonth === monthNum);
                })
              : [];
            const isDropTarget = dropMonth === monthNum;
            const isAddOpen = !isV2 || Boolean(openAddForms[monthNum]);
            const showSuggest = Boolean(openSuggestions[monthNum]);
            const optionalSuggestions =
              isV2 && showSuggest
                ? getOptionalMonthSuggestions(monthNum, lang, preferredCategories)
                : [];

            const monthCalEvent = buildMonthCalendarEvent({
              lang,
              boardTitle,
              year,
              month: monthNum,
              items,
              steps,
              plannerVersion,
            });

            return (
              <section
                key={monthName}
                id={`month-card-${monthNum}`}
                data-month={monthNum}
                className={`month-card ${monthSteps.length === 0 ? 'is-empty-month' : ''} ${isDropTarget ? 'is-drop-target' : ''}`}
                onDragOver={(e) => handleMonthDragOver(e, monthNum)}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    if (dropMonth === monthNum) setDropMonth(null);
                  }
                }}
                onDrop={(e) => handleMonthDrop(e, monthNum)}
              >
                <div className="month-card-head">
                  <div className="month-card-title-group">
                    <h2 className="month-name">{monthName}</h2>
                    {monthView && monthView.totalCount > 0 && (
                      <span className="month-count-pill">
                        {monthView.completedCount}/{monthView.totalCount}
                      </span>
                    )}
                  </div>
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
                            plannerVersion,
                          })
                        }
                        onActionToast={onExportIcsToast}
                      />
                    </div>
                  )}
                </div>

                {/* Legacy-only top goal chip row (V2 displays goal title cleanly inside each task group) */}
                {isLegacy && linkedItems.length > 0 && (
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
                  {isV2
                    ? monthGroups.map((group) => {
                        const isMultiStepGroup = Boolean(
                          group.goalTitle && group.steps.length > 1
                        );
                        if (isMultiStepGroup && group.goalTitle) {
                          const linkedItem = group.linkedItem;
                          const isLongGoalTitle = group.goalTitle.length > 52;
                          const expandKey = `grp:${monthNum}:${linkedItem?.id || group.groupKey}`;
                          const isExpanded = Boolean(expandedGoalTitles[expandKey]);
                          return (
                            <div key={group.groupKey} className="plan-v2-goal-group">
                              <div className="plan-v2-goal-group-head">
                                {linkedItem?.src && (
                                  <button
                                    type="button"
                                    className="step-v2-thumb-btn"
                                    onClick={() => onJumpToBoardItem?.(linkedItem.id)}
                                    aria-label={
                                      lang === 'tr'
                                        ? 'Panodaki fotoğrafa git'
                                        : 'Jump to board photo'
                                    }
                                  >
                                    <img
                                      src={linkedItem.src}
                                      alt=""
                                      crossOrigin={
                                        /^https?:\/\//i.test(linkedItem.src)
                                          ? 'anonymous'
                                          : undefined
                                      }
                                    />
                                  </button>
                                )}
                                <div className="step-v2-goal-title-wrap">
                                  {linkedItem && onJumpToBoardItem ? (
                                    <button
                                      type="button"
                                      className={`step-v2-goal-title-btn ${isLongGoalTitle && !isExpanded ? 'clamped' : ''}`}
                                      onClick={() => onJumpToBoardItem(linkedItem.id)}
                                    >
                                      {group.goalTitle}
                                    </button>
                                  ) : (
                                    <span
                                      className={`step-v2-goal-title-text ${isLongGoalTitle && !isExpanded ? 'clamped' : ''}`}
                                    >
                                      {group.goalTitle}
                                    </span>
                                  )}
                                  {isLongGoalTitle && (
                                    <button
                                      type="button"
                                      className="step-v2-expand-btn"
                                      onClick={() =>
                                        setExpandedGoalTitles((prev) => ({
                                          ...prev,
                                          [expandKey]: !prev[expandKey],
                                        }))
                                      }
                                    >
                                      {isExpanded
                                        ? lang === 'tr'
                                          ? 'Kısalt'
                                          : 'Less'
                                        : lang === 'tr'
                                        ? 'Tamamı'
                                        : 'More'}
                                    </button>
                                  )}
                                </div>
                                {linkedItem && (
                                  <button
                                    type="button"
                                    className={`step-v2-seal-btn ${linkedItem.achieved ? 'achieved' : ''}`}
                                    onClick={() => onToggleBoardItemAchieved(linkedItem.id)}
                                    title={t(lang, 'planToggleAchievedHint')}
                                    aria-label={t(lang, 'planToggleAchievedHint')}
                                  >
                                    <Award size={12} />
                                  </button>
                                )}
                              </div>
                              <div className="plan-v2-goal-group-steps">
                                {group.steps.map((step) =>
                                  renderStepRow(step, monthNum, {
                                    linkedItem: group.linkedItem,
                                    goalTitle: group.goalTitle,
                                    showInlineGoalHeader: false,
                                  })
                                )}
                              </div>
                            </div>
                          );
                        }

                        return group.steps.map((step) =>
                          renderStepRow(step, monthNum, {
                            linkedItem: group.linkedItem,
                            goalTitle: group.goalTitle,
                            showInlineGoalHeader: Boolean(group.goalTitle),
                          })
                        );
                      })
                    : monthSteps.map((step) => renderStepRow(step, monthNum))}
                </div>

                {/* V2 Empty-month calm controls (Add step on demand + Optional suggestions) */}
                {isV2 && (
                  <div className="month-v2-footer-actions">
                    <button
                      id={`btn-open-add-step-${monthNum}`}
                      type="button"
                      className="month-v2-ghost-btn"
                      onClick={() =>
                        setOpenAddForms((prev) => ({ ...prev, [monthNum]: !prev[monthNum] }))
                      }
                      aria-expanded={isAddOpen}
                    >
                      <Plus size={12} />
                      <span>{lang === 'tr' ? 'Adım ekle' : 'Add step'}</span>
                      {isAddOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                    </button>

                    {monthSteps.length === 0 && (
                      <button
                        id={`btn-month-suggest-${monthNum}`}
                        type="button"
                        className={`month-v2-ghost-btn ${showSuggest ? 'active' : ''}`}
                        onClick={() =>
                          setOpenSuggestions((prev) => ({
                            ...prev,
                            [monthNum]: !prev[monthNum],
                          }))
                        }
                        aria-expanded={showSuggest}
                      >
                        <Lightbulb size={12} />
                        <span>{lang === 'tr' ? 'Öneri al' : 'Get ideas'}</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Optional user-requested suggestions (NEVER counted in progress or ICS until accepted!) */}
                {isV2 && showSuggest && optionalSuggestions.length > 0 && (
                  <div
                    id={`month-suggestions-${monthNum}`}
                    className="month-v2-suggestions-box"
                  >
                    <div className="month-v2-suggestions-head">
                      <span>
                        {lang === 'tr'
                          ? 'İsteğe bağlı fikirler (eklemeden plana girmez)'
                          : 'Optional ideas (only added if you tap Add)'}
                      </span>
                      <button
                        type="button"
                        className="month-v2-suggest-close"
                        onClick={() =>
                          setOpenSuggestions((prev) => ({ ...prev, [monthNum]: false }))
                        }
                        aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
                      >
                        <X size={12} />
                      </button>
                    </div>
                    {optionalSuggestions.map((sug) => (
                      <div key={sug.id} className="month-v2-suggestion-item">
                        <span className="month-v2-suggestion-text">{sug.title}</span>
                        <button
                          type="button"
                          className="month-v2-suggestion-add"
                          onClick={() => {
                            onAddStep(monthNum, sug.title, sug.category);
                            setOpenSuggestions((prev) => ({ ...prev, [monthNum]: false }));
                          }}
                        >
                          <Plus size={11} />
                          <span>{lang === 'tr' ? 'Ekle' : 'Add'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Clean 2-row form (collapsed by default on V2 until user clicks + Adım ekle) */}
                {isAddOpen && (
                  <form className="step-add-form" onSubmit={(e) => handleAdd(e, monthNum)}>
                    <input
                      id={`plan-add-input-${monthNum}`}
                      type="text"
                      className="step-add-input"
                      placeholder={t(lang, 'planAddStepShortPlaceholder')}
                      value={drafts[monthNum] || ''}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [monthNum]: e.target.value }))
                      }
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
                        id={`plan-add-btn-${monthNum}`}
                        type="submit"
                        className="step-add-btn"
                        aria-label={lang === 'tr' ? 'Adım ekle' : 'Add step'}
                        disabled={!(drafts[monthNum] || '').trim()}
                      >
                        <Plus size={14} />
                        <span>{lang === 'tr' ? 'Ekle' : 'Add'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </section>
            );
          })}
        </div>
      </div>

      {/* LEGACY V1 -> V2 MIGRATION DIFF MODAL */}
      {showLegacyModal && legacyPreview && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'tr' ? 'Yeni Plana Geçiş Özeti' : 'New Plan Upgrade Summary'}
          onMouseDown={(e) => e.target === e.currentTarget && setShowLegacyModal(false)}
        >
          <div id="legacy-migration-modal" className="modal-card compact plan-v2-migration-modal">
            <div className="modal-header">
              <h2 className="modal-title">
                {lang === 'tr' ? 'Yeni Aylık Plana Geçiş Özeti' : 'Monthly Plan Upgrade Preview'}
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowLegacyModal(false)}
                aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body plan-v2-migration-body">
              <p className="plan-v2-migration-intro">
                {lang === 'tr'
                  ? 'Geçiş öncesi mevcut planının tam yedeği cihazına alınır. İstediğin zaman tek tıkla eski plana dönebilirsin.'
                  : 'A full local backup of your current plan is verified before upgrading. You can revert anytime in one click.'}
              </p>

              <div className="plan-v2-migration-stats">
                <div className="plan-v2-stat">
                  <span className="plan-v2-stat-val">
                    {legacyPreview.beforeStepCount} → {legacyPreview.afterStepCount}
                  </span>
                  <span className="plan-v2-stat-lbl">
                    {lang === 'tr' ? 'Toplam adım' : 'Total steps'}
                  </span>
                </div>
                <div className="plan-v2-stat">
                  <span className="plan-v2-stat-val">
                    {legacyPreview.keptManualCount +
                      legacyPreview.keptCompletedCount +
                      legacyPreview.keptAmbiguousCount}
                  </span>
                  <span className="plan-v2-stat-lbl">
                    {lang === 'tr' ? 'Korunan kayıt' : 'Preserved'}
                  </span>
                </div>
                <div className="plan-v2-stat">
                  <span className="plan-v2-stat-val">{legacyPreview.removedRhythmCount}</span>
                  <span className="plan-v2-stat-lbl">
                    {lang === 'tr' ? 'Kaldırılan dolgu' : 'Filler removed'}
                  </span>
                </div>
              </div>

              {legacyPreview.recordDiffs.length > 0 && (
                <div className="plan-v2-diff-list">
                  {legacyPreview.recordDiffs.map((rec) => {
                    const mName = shortMonths[rec.month - 1] || '';
                    const badgeLabel =
                      rec.action === 'keep-manual'
                        ? lang === 'tr'
                          ? 'Manuel korundu'
                          : 'Manual kept'
                        : rec.action === 'keep-completed'
                        ? lang === 'tr'
                          ? 'Tamamlanan korundu'
                          : 'Completed kept'
                        : rec.action === 'keep-ambiguous'
                        ? lang === 'tr'
                          ? 'Güvenle korundu'
                          : 'Kept safely'
                        : rec.action === 'refresh-auto'
                        ? lang === 'tr'
                          ? 'Doğal adımla yenilendi'
                          : 'Refreshed'
                        : lang === 'tr'
                        ? 'Dolgu kaldırıldı'
                        : 'Filler removed';

                    return (
                      <div key={rec.id} className={`plan-v2-diff-row action-${rec.action}`}>
                        <span className="plan-v2-diff-month">{mName}</span>
                        <span className="plan-v2-diff-title">{rec.title}</span>
                        <span className="plan-v2-diff-badge">{badgeLabel}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                id="btn-legacy-migration-cancel"
                type="button"
                className="btn-secondary"
                onClick={() => setShowLegacyModal(false)}
              >
                {t(lang, 'cancelBtn')}
              </button>
              <button
                id="btn-legacy-migration-confirm"
                type="button"
                className="btn-primary"
                onClick={() => {
                  setShowLegacyModal(false);
                  onUpgradeLegacyToV2?.();
                }}
              >
                {lang === 'tr' ? 'Yedek Al ve Yeni Plana Geç' : 'Backup & Upgrade'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXPLICIT ROLLBACK CONFIRMATION MODAL (MERGE VS SEPARATE BOARD CLONE) */}
      {showRollbackModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'tr' ? 'Eski Plana Geri Dönüş Onayı' : 'Confirm Revert to Previous Plan'}
          onMouseDown={(e) => e.target === e.currentTarget && setShowRollbackModal(false)}
        >
          <div id="legacy-rollback-modal" className="modal-card compact plan-v2-migration-modal">
            <div className="modal-header">
              <h2 className="modal-title">
                {lang === 'tr' ? 'Eski Plana Nasıl Dönelim?' : 'How Should We Restore Your Previous Plan?'}
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowRollbackModal(false)}
                aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body plan-v2-migration-body">
              <p className="plan-v2-migration-intro">
                {lang === 'tr'
                  ? 'Geçiş sonrası yaptığın değişiklikler (yeni fotoğraflar, manuel adımlar ve tamamlamalar) asla sessizce silinmez. Nasıl geri dönmek istediğini seç:'
                  : 'Changes made after upgrading (new photos, manual steps, and completions) are never silently erased. Choose how to restore:'}
              </p>

              {rollbackSummary && rollbackSummary.hasPostMigrationChanges && (
                <div className="plan-v2-migration-stats">
                  <div className="plan-v2-stat">
                    <span className="plan-v2-stat-val">{rollbackSummary.newPhotosCount}</span>
                    <span className="plan-v2-stat-lbl">
                      {lang === 'tr' ? 'Yeni fotoğraf' : 'New photos'}
                    </span>
                  </div>
                  <div className="plan-v2-stat">
                    <span className="plan-v2-stat-val">
                      {rollbackSummary.postMigrationManualStepsCount}
                    </span>
                    <span className="plan-v2-stat-lbl">
                      {lang === 'tr' ? 'Yeni manuel adım' : 'New manual steps'}
                    </span>
                  </div>
                  <div className="plan-v2-stat">
                    <span className="plan-v2-stat-val">
                      {rollbackSummary.postMigrationCompletedStepsCount}
                    </span>
                    <span className="plan-v2-stat-lbl">
                      {lang === 'tr' ? 'Yeni tamamlama' : 'New completions'}
                    </span>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
                <button
                  id="btn-rollback-clone"
                  type="button"
                  className="btn-primary"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => {
                    setShowRollbackModal(false);
                    onRevertLegacyFromV2?.('clone');
                  }}
                >
                  {lang === 'tr'
                    ? 'Mevcut V2 panoyu koru, eski planı ayrı pano olarak aç'
                    : 'Keep V2 board & restore previous plan as separate board'}
                </button>
                <button
                  id="btn-rollback-merge"
                  type="button"
                  className="btn-secondary"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => {
                    setShowRollbackModal(false);
                    onRevertLegacyFromV2?.('merge');
                  }}
                >
                  {lang === 'tr'
                    ? 'Bu panoda eski plana dön (yeni fotoğraf ve adımları koru)'
                    : 'Revert this board (preserve new photos & manual steps)'}
                </button>
              </div>
            </div>

            <div className="modal-footer">
              <button
                id="btn-rollback-cancel"
                type="button"
                className="btn-secondary"
                onClick={() => setShowRollbackModal(false)}
              >
                {t(lang, 'cancelBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
