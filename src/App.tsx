import {useLayoutEffect} from 'react';
import { planningYear } from './utils/planningYear';
import { langFromPath } from './utils/seoPages';
import {clearDaily} from './utils/dailyActions/history';
import { FocusHost } from './components/FocusMoment';
import { noteMinHeight } from './utils/geometry';
import { Suspense, lazy, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { MessageSquarePlus, Smartphone, X } from 'lucide-react';
import {
  BOARD_RATIOS,
  DEFAULT_CORNERS,
  type ActiveTab,
  type AstroProfile,
  type BoardFilterId,
  type BoardItem,
  type BoardRatioId,
  type BoardState,
  type BoardThemeId,
  type GoalCategory,
  type Language,
  type MetaSource,
  type MonthlyActionStep,
  type PlanKind,
  type RatioLayoutsMap,
  type StepEditedField,
  type VisionRitualState,
  type WorkspaceState,
} from './types/board';
import {
  buildSampleBoardItems,
  localizeAutoBoardTitle,
  localizeBuiltInBoardItems,
  localizeBuiltInText,
} from './data/samples';
import {
  buildTemplateBoardItems,
  getAllTemplateBilingualPairs,
  getBoardTemplateById,
  type BoardTemplateId,
} from './data/templates';
import { BOARD_THEMES, resolveBoardTheme } from './data/themes';
import type { InspirationPhoto } from './data/inspirationCatalog';
import {
  EDITORIAL_STICKERS,
  getStickerDataUrl,
  type EditorialSticker,
} from './data/stickers';
import { MONTHS_EN, MONTHS_TR, t } from './i18n/translations';
import {
  clearAllLocalDataFromDB,
  computeBoardEditSignature,
  computeWorkspaceBoardEditSignatures,
  CURRENT_SCHEMA_VERSION,
  deleteLegacyPlanBackup,
  exportBoardToJsonFile,
  fileToOptimizedDataUrl,
  imageElementToOptimizedDataUrl,
  loadImage,
  loadLegacyPlanBackup,
  loadWorkspaceWithStatus,
  mergePausedEditsIntoRecoveredWorkspace,
  parseImportedBoardBackup,
  sanitizeImageSrc,
  saveLegacyPlanBackup,
  saveVoiceMantraToDB,
  saveWorkspaceToDB,
  type LegacyPlanBackupRecord,
  type StorageErrorCode,
  type StorageOperationStage,
} from './utils/storage';
import {
  BOARD_EDGE_PADDING,
  clampItemToBoardBounds,
  switchBoardRatio,
} from './utils/geometry';
import {
  arrangeBoardImages,
  getAutoLayoutLabel,
  nextAutoLayoutMode,
  placeUploadedBatch,
  shuffleBoardImages,
  type AutoLayoutMode,
} from './utils/autoLayout';
import {
  applyLegacyToV2Migration,
  buildClonedLegacyRestoreBoard,
  generateMonthlyPlanFromBoard,
  localizeTemplateStepTitle,
  normalizeBoardGoalItems,
  reconcileSteps,
  rescopeBoardV2Keys,
  resolveBoardItemGoal,
  restoreLegacyPlanFromBackup,
} from './utils/planner';
import {
  classifyGoalCategory,
  inferGoalFromText,
  inferTargetMonth,
} from './utils/goalClassifier';
import type { PreviewDemoId } from './utils/previewDemos';

/**
 * Legacy helper for pre-V2 boards; on V2 boards (`plannerVersion === 2`), field-level
 * `editedFields` are strictly respected so manual step text/month/category edits are NEVER wiped.
 */
function refreshLinkedStepsForItem(
  steps: MonthlyActionStep[],
  itemId: string,
  plannerVersion?: 1 | 2
): MonthlyActionStep[] {
  if (plannerVersion === 2) {
    return steps;
  }
  return steps.map((s) =>
    s.linkedItemId === itemId && s.source === 'custom'
      ? { ...s, source: 'board-target' as const }
      : s
  );
}

function syncBoardPlan(
  board: Pick<BoardState, 'id' | 'year' | 'plannerVersion' | 'dismissedStageKeys' | 'monthlySteps'>,
  nextItems: BoardItem[],
  lang: Language,
  baseSteps?: MonthlyActionStep[],
  nextDismissed?: string[]
): MonthlyActionStep[] {
  return generateMonthlyPlanFromBoard(nextItems, lang, baseSteps ?? board.monthlySteps, {
    plannerVersion: board.plannerVersion,
    boardId: board.id,
    boardYear: board.year,
    dismissedStageKeys: nextDismissed ?? board.dismissedStageKeys,
  });
}

import { getLocalTodayIso } from './utils/ritual';
import { playPasteSound, playSealChime, playStampSound } from './utils/sound';
import { setTelemetryLanguage, trackFunnelEvent, trackStorageDiagnosticEvent } from './utils/telemetry';
import {
  dismissInstallBanner,
  getBrowserInstallInfo,
  isInstallBannerDismissed,
  isRunningStandalone,
  type BeforeInstallPromptEvent,
  type InstallPlatformInfo,
} from './utils/pwaInstall';
import {
  getPreviewBuildStamp,
  isCloudAuthConfigured,
  isIsolatedPreviewMode,
} from './config/launch';
import type { CloudUserProfile } from './utils/supabaseClient';
import type { CloudSyncState } from './utils/cloudSync';
import type { SharedLayoutPayload } from './utils/shareLayout';
import { TopBar } from './components/TopBar';
import { BoardCanvas } from './components/BoardCanvas';
import { FloatingToolbar } from './components/FloatingToolbar';
import { StudioNextStepsBar } from './components/StudioNextStepsBar';
import { JourneyEntryCard } from './components/JourneyEntryCard';
import {
  CAMPAIGNS,
  JOURNEY_INTRO_SEEN_KEY,
  NEWYEAR_2027,
  getCampaignPhase,
  hasMark,
  isPromoVisible,
  markOnce,
  parseJourneyLink,
  parseLocalDate,
} from './utils/journey/engine';
import { BoardsModal } from './components/BoardsModal';
import { SelfFinaleModal } from './components/SelfFinaleModal';
import { GoalNoteModal } from './components/GoalNoteModal';
import { AddTextModal } from './components/AddTextModal';
import { CutoutModal } from './components/CutoutModal';
import type { ExportTab } from './components/ExportModal';
import type { LegalTab } from './components/LegalModal';

// Code-split heavy secondary tabs & media/astronomy/legal modals so initial Studio bundle loads fast.
// Retry transient dynamic-import failures twice before bubbling, and share loaders for idle/hover preloading.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithRetry<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await loader();
    } catch (firstErr) {
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      try {
        return await loader();
      } catch {
        await new Promise((resolve) => window.setTimeout(resolve, 450));
        try {
          return await loader();
        } catch {
          throw firstErr;
        }
      }
    }
  });
}

const loadMonthlyPlanView = () =>
  import('./components/MonthlyPlanView').then((m) => ({ default: m.MonthlyPlanView }));
const loadAstrologyView = () =>
  import('./components/AstrologyView').then((m) => ({ default: m.AstrologyView }));
const loadTimeCapsuleView = () =>
  import('./components/TimeCapsuleView').then((m) => ({ default: m.TimeCapsuleView }));
const loadInspirationModal = () =>
  import('./components/InspirationModal').then((m) => ({ default: m.InspirationModal }));
const loadExportModal = () =>
  import('./components/ExportModal').then((m) => ({ default: m.ExportModal }));
const loadGuidedBoardModal = () =>
  import('./components/GuidedBoardModal').then((m) => ({ default: m.GuidedBoardModal }));
const loadJourneyModal = () => import('./components/JourneyModal');

const MonthlyPlanView = lazyWithRetry(loadMonthlyPlanView);
const AstrologyView = lazyWithRetry(loadAstrologyView);
const TimeCapsuleView = lazyWithRetry(loadTimeCapsuleView);
const InspirationModal = lazyWithRetry(loadInspirationModal);
const ExportModal = lazyWithRetry(loadExportModal);
const JourneyModal = lazyWithRetry(loadJourneyModal);
const MindMovieModal = lazyWithRetry(() =>
  import('./components/MindMovieModal').then((m) => ({ default: m.MindMovieModal }))
);
const GuideModal = lazyWithRetry(() =>
  import('./components/GuideModal').then((m) => ({ default: m.GuideModal }))
);
const RitualModal = lazyWithRetry(() =>
  import('./components/RitualModal').then((m) => ({ default: m.RitualModal }))
);
const LegalModal = lazyWithRetry(() =>
  import('./components/LegalModal').then((m) => ({ default: m.LegalModal }))
);
const SharedLayoutModal = lazyWithRetry(() =>
  import('./components/SharedLayoutModal').then((m) => ({ default: m.SharedLayoutModal }))
);
const FeedbackModal = lazyWithRetry(() =>
  import('./components/FeedbackModal').then((m) => ({ default: m.FeedbackModal }))
);
const InstallAppModal = lazyWithRetry(() =>
  import('./components/InstallAppModal').then((m) => ({ default: m.InstallAppModal }))
);
const ProWaitlistModal = lazyWithRetry(() =>
  import('./components/ProWaitlistModal').then((m) => ({ default: m.ProWaitlistModal }))
);
const AccountModal = lazyWithRetry(() =>
  import('./components/AccountModal').then((m) => ({ default: m.AccountModal }))
);
const GuidedBoardModal = lazyWithRetry(loadGuidedBoardModal);

const MAX_HISTORY_STEPS = 30;
const TEMPLATE_BILINGUAL_PAIRS = getAllTemplateBilingualPairs();

interface HistorySnapshot {
  items: BoardItem[];
  ratioId: BoardRatioId;
  ratioLayouts?: RatioLayoutsMap;
  themeId?: BoardThemeId;
  customBgImage?: string;
  personalMantra?: string;
  sealedAt?: string;
  monthlySteps?: MonthlyActionStep[];
  dismissedStageKeys?: string[];
}

interface EditorState {
  workspace: WorkspaceState;
  past: HistorySnapshot[];
  future: HistorySnapshot[];
}

type EditorAction =
  | { type: 'HYDRATE'; workspace: WorkspaceState }
  | {
      type: 'UPDATE_BOARD';
      updater: (prev: BoardState) => BoardState;
      recordHistory?: boolean;
      historyBaselineItems?: BoardItem[];
    }
  | {
      type: 'UPDATE_BOARD_BY_ID';
      boardId: string;
      updater: (prev: BoardState) => BoardState;
      recordHistory?: boolean;
    }
  | { type: 'MAP_BOARDS'; mapper: (board: BoardState) => BoardState }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'SELECT_BOARD'; boardId: string }
  | { type: 'CREATE_BOARD'; board: BoardState }
  | { type: 'DELETE_BOARD'; boardId: string }
  | { type: 'IMPORT_BOARD'; board: BoardState };

function getActiveBoard(ws: WorkspaceState): BoardState {
  return ws.boards.find((b) => b.id === ws.activeBoardId) || ws.boards[0];
}

function clampBoardItems(board: BoardState): BoardState {
  const dims = BOARD_RATIOS[board.ratioId];
  let changed = false;
  const clampedItems = board.items.map((it) => {
    const pos = clampItemToBoardBounds(it, dims.width, dims.height, BOARD_EDGE_PADDING);
    if (pos.x === it.x && pos.y === it.y) return it;
    changed = true;
    return { ...it, x: pos.x, y: pos.y };
  });
  return changed ? { ...board, items: clampedItems } : board;
}

function localizeBoardForLanguage(
  board: BoardState,
  nextLang: Language,
  options: { extraPairs?: readonly [string, string][]; alwaysRegeneratePlan?: boolean } = {}
): BoardState {
  const mergedPairs =
    options.extraPairs && options.extraPairs.length > 0
      ? [...TEMPLATE_BILINGUAL_PAIRS, ...options.extraPairs]
      : TEMPLATE_BILINGUAL_PAIRS;

  const templateLookup = new Map<string, string>(
    TEMPLATE_BILINGUAL_PAIRS.map(([tr, en]) => (nextLang === 'en' ? [tr, en] : [en, tr]))
  );

  const { items: nextItems, changed: itemsChanged } = localizeBuiltInBoardItems(
    board.items,
    nextLang,
    mergedPairs
  );
  const translatedTplTitle = localizeBuiltInText(board.title, nextLang, templateLookup) ?? board.title;
  const nextTitle =
    translatedTplTitle !== board.title
      ? translatedTplTitle
      : localizeAutoBoardTitle(board.title, nextLang);
  const nextPeriodLabel = localizeBuiltInText(board.periodLabel, nextLang, templateLookup);
  const nextMantra = localizeBuiltInText(board.personalMantra, nextLang, templateLookup);

  const metaChanged =
    nextTitle !== board.title ||
    nextPeriodLabel !== board.periodLabel ||
    nextMantra !== board.personalMantra;

  // V2 boards: ONLY localize unedited system step templates — NEVER translate user text or generate filler steps!
  if (board.plannerVersion === 2) {
    let stepsChanged = false;
    const nextSteps = board.monthlySteps.map((step) => {
      if (
        !step.templateKey ||
        step.source === 'custom' ||
        step.editedFields?.includes('title')
      ) {
        return step;
      }
      const localized = localizeTemplateStepTitle(step.templateKey, nextLang);
      if (!localized || localized === step.title) return step;
      stepsChanged = true;
      return { ...step, title: localized };
    });

    if (!itemsChanged && !metaChanged && !stepsChanged) return board;
    return {
      ...board,
      title: nextTitle,
      periodLabel: nextPeriodLabel,
      personalMantra: nextMantra,
      items: nextItems,
      monthlySteps: stepsChanged ? nextSteps : board.monthlySteps,
    };
  }

  const needsPlan =
    options.alwaysRegeneratePlan ||
    itemsChanged ||
    board.monthlySteps.length === 0 ||
    board.monthlySteps.some((s) => !s.source);

  if (!itemsChanged && !metaChanged && !needsPlan) return board;

  return {
    ...board,
    title: nextTitle,
    periodLabel: nextPeriodLabel,
    personalMantra: nextMantra,
    items: nextItems,
    monthlySteps: needsPlan
      ? generateMonthlyPlanFromBoard(nextItems, nextLang, board.monthlySteps)
      : board.monthlySteps,
  };
}

function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'HYDRATE':
      return {
        workspace: {
          ...action.workspace,
          boards: action.workspace.boards.map(clampBoardItems),
        },
        past: [],
        future: [],
      };

    case 'UPDATE_BOARD': {
      const current = getActiveBoard(state.workspace);
      const nextBoard: BoardState = {
        ...action.updater(current),
        updatedAt: new Date().toISOString(),
      };
      const nextWorkspace: WorkspaceState = {
        ...state.workspace,
        boards: state.workspace.boards.map((b) => (b.id === current.id ? nextBoard : b)),
      };
      if (action.recordHistory) {
        const snap: HistorySnapshot = {
          items: action.historyBaselineItems ?? current.items,
          ratioId: current.ratioId,
          ratioLayouts: current.ratioLayouts,
          themeId: current.themeId,
          customBgImage: current.customBgImage,
          personalMantra: current.personalMantra,
          sealedAt: current.sealedAt,
          monthlySteps: current.monthlySteps,
          dismissedStageKeys: current.dismissedStageKeys,
        };
        return {
          workspace: nextWorkspace,
          past: [...state.past.slice(-(MAX_HISTORY_STEPS - 1)), snap],
          future: [],
        };
      }
      return {
        ...state,
        workspace: nextWorkspace,
      };
    }

    case 'UPDATE_BOARD_BY_ID': {
      const target = state.workspace.boards.find((b) => b.id === action.boardId);
      if (!target) return state;
      const updated = action.updater(target);
      if (updated === target) return state;
      const nextBoard: BoardState = { ...updated, updatedAt: new Date().toISOString() };
      const nextWorkspace: WorkspaceState = {
        ...state.workspace,
        boards: state.workspace.boards.map((b) => (b.id === target.id ? nextBoard : b)),
      };
      if (action.recordHistory && target.id === state.workspace.activeBoardId) {
        const snap: HistorySnapshot = {
          items: target.items,
          ratioId: target.ratioId,
          ratioLayouts: target.ratioLayouts,
          themeId: target.themeId,
          customBgImage: target.customBgImage,
          personalMantra: target.personalMantra,
          sealedAt: target.sealedAt,
          monthlySteps: target.monthlySteps,
          dismissedStageKeys: target.dismissedStageKeys,
        };
        return {
          workspace: nextWorkspace,
          past: [...state.past.slice(-(MAX_HISTORY_STEPS - 1)), snap],
          future: [],
        };
      }
      return { ...state, workspace: nextWorkspace };
    }

    case 'MAP_BOARDS': {
      let anyChanged = false;
      const mappedBoards = state.workspace.boards.map((b) => {
        const next = action.mapper(b);
        if (next !== b) anyChanged = true;
        return next;
      });
      if (!anyChanged) return state;
      return {
        ...state,
        workspace: {
          ...state.workspace,
          boards: mappedBoards,
        },
      };
    }

    case 'UNDO': {
      if (state.past.length === 0) return state;
      const current = getActiveBoard(state.workspace);
      const previous = state.past[state.past.length - 1];
      const currentSnap: HistorySnapshot = {
        items: current.items,
        ratioId: current.ratioId,
        ratioLayouts: current.ratioLayouts,
        themeId: current.themeId,
        customBgImage: current.customBgImage,
        personalMantra: current.personalMantra,
        sealedAt: current.sealedAt,
        monthlySteps: current.monthlySteps,
        dismissedStageKeys: current.dismissedStageKeys,
      };
      const restoredBoard: BoardState = {
        ...current,
        items: previous.items,
        ratioId: previous.ratioId,
        ratioLayouts: previous.ratioLayouts,
        themeId: previous.themeId ?? current.themeId,
        customBgImage: previous.customBgImage,
        personalMantra: previous.personalMantra,
        sealedAt: previous.sealedAt,
        monthlySteps: previous.monthlySteps ?? current.monthlySteps,
        dismissedStageKeys: previous.dismissedStageKeys,
        updatedAt: new Date().toISOString(),
      };
      return {
        workspace: {
          ...state.workspace,
          boards: state.workspace.boards.map((b) => (b.id === current.id ? restoredBoard : b)),
        },
        past: state.past.slice(0, -1),
        future: [currentSnap, ...state.future.slice(0, MAX_HISTORY_STEPS - 1)],
      };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const current = getActiveBoard(state.workspace);
      const nextSnap = state.future[0];
      const currentSnap: HistorySnapshot = {
        items: current.items,
        ratioId: current.ratioId,
        ratioLayouts: current.ratioLayouts,
        themeId: current.themeId,
        customBgImage: current.customBgImage,
        personalMantra: current.personalMantra,
        sealedAt: current.sealedAt,
        monthlySteps: current.monthlySteps,
        dismissedStageKeys: current.dismissedStageKeys,
      };
      const restoredBoard: BoardState = {
        ...current,
        items: nextSnap.items,
        ratioId: nextSnap.ratioId,
        ratioLayouts: nextSnap.ratioLayouts,
        themeId: nextSnap.themeId ?? current.themeId,
        customBgImage: nextSnap.customBgImage,
        personalMantra: nextSnap.personalMantra,
        sealedAt: nextSnap.sealedAt,
        monthlySteps: nextSnap.monthlySteps ?? current.monthlySteps,
        dismissedStageKeys: nextSnap.dismissedStageKeys,
        updatedAt: new Date().toISOString(),
      };
      return {
        workspace: {
          ...state.workspace,
          boards: state.workspace.boards.map((b) => (b.id === current.id ? restoredBoard : b)),
        },
        past: [...state.past.slice(-(MAX_HISTORY_STEPS - 1)), currentSnap],
        future: state.future.slice(1),
      };
    }

    case 'SELECT_BOARD':
      if (action.boardId === state.workspace.activeBoardId) return state;
      return {
        workspace: { ...state.workspace, activeBoardId: action.boardId },
        past: [],
        future: [],
      };

    case 'CREATE_BOARD':
      return {
        workspace: {
          activeBoardId: action.board.id,
          boards: [clampBoardItems(action.board), ...state.workspace.boards],
        },
        past: [],
        future: [],
      };

    case 'DELETE_BOARD': {
      if (state.workspace.boards.length <= 1) return state;
      const remaining = state.workspace.boards.filter((b) => b.id !== action.boardId);
      const nextActive =
        state.workspace.activeBoardId === action.boardId
          ? remaining[0].id
          : state.workspace.activeBoardId;
      return {
        workspace: {
          activeBoardId: nextActive,
          boards: remaining,
        },
        past: [],
        future: [],
      };
    }

    case 'IMPORT_BOARD':
      return {
        workspace: {
          activeBoardId: action.board.id,
          boards: [clampBoardItems(action.board), ...state.workspace.boards],
        },
        past: [],
        future: [],
      };

    default:
      return state;
  }
}

function detectInitialLang(): Language {
  if (typeof window !== 'undefined') {
    const fromPath = langFromPath(window.location.pathname);
    if (fromPath) return fromPath;
  }
  try {
    const stored = localStorage.getItem('mine_lang');
    if (stored === 'tr' || stored === 'en') return stored;
  } catch {
    // Ignore storage access errors
  }
  const nav = typeof navigator !== 'undefined' ? navigator.language.toLowerCase() : 'en';
  return nav.startsWith('tr') ? 'tr' : 'en';
}

function detectInitialRatio(): BoardRatioId {
  if (typeof window !== 'undefined' && window.innerWidth <= 768) {
    return 'phone';
  }
  return 'desktop';
}

function createBoard(
  lang: Language,
  options: { id?: string; title?: string; year?: number; ratioId?: BoardRatioId; withSample?: boolean } = {}
): BoardState {
  const ratioId = options.ratioId ?? detectInitialRatio();
  const dims = BOARD_RATIOS[ratioId];
  const initialItems: BoardItem[] = options.withSample
    ? buildSampleBoardItems(dims.width, dims.height, lang).map((it) => ({
        ...it,
        goalState: it.goalTitle?.trim() ? ('dream' as const) : ('inspiration' as const),
      }))
    : [];

  return {
    id: options.id || `board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: options.title || `MINE ${options.year ?? planningYear()}`,
    year: options.year ?? planningYear(),
    updatedAt: new Date().toISOString(),
    themeId: 'minimalist',
    boardFilter: 'none',
    ratioId,
    items: initialItems,
    showClockSafeZone: true,
    soundEnabled: true,
    plannerVersion: 2,
    monthlySteps: [],
    astro: {
      enabled: true,
      birthDate: '',
      birthTime: '',
      birthCityId: '',
      zodiacSign: 'sagittarius',
    },
  };
}

interface BoardBootMeta {
  ratioId?: BoardRatioId;
  themeId?: BoardThemeId;
  title?: string;
  customBgColor?: string;
}

const VALID_THEME_IDS = new Set<string>(BOARD_THEMES.map((t) => t.id));

function readBoardBootMeta(): BoardBootMeta | null {
  try {
    // Inside try: with storage blocked, even `typeof localStorage` throws SecurityError
    if (typeof localStorage === 'undefined') return null;
    if (localStorage.getItem('mine_has_saved_items_v1') !== '1') return null;
    const raw = localStorage.getItem('mine_board_boot_meta_v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    const ratioId =
      typeof parsed.ratioId === 'string' && parsed.ratioId in BOARD_RATIOS
        ? (parsed.ratioId as BoardRatioId)
        : undefined;
    const themeId =
      typeof parsed.themeId === 'string' && VALID_THEME_IDS.has(parsed.themeId)
        ? (parsed.themeId as BoardThemeId)
        : undefined;
    const title =
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim().slice(0, 60)
        : undefined;
    const customBgColor =
      typeof parsed.customBgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.customBgColor)
        ? parsed.customBgColor
        : undefined;
    return { ratioId, themeId, title, customBgColor };
  } catch {
    return null;
  }
}

function createInitialEditorState(lang: Language): EditorState {
  const boot = readBoardBootMeta();
  const first = createBoard(lang, {
    id: 'board-main-2027',
    title: boot?.title || `MINE ${planningYear()}`,
    ratioId: boot?.ratioId,
  });
  if (boot?.themeId) first.themeId = boot.themeId;
  if (boot?.customBgColor) first.customBgColor = boot.customBgColor;
  return {
    workspace: {
      activeBoardId: first.id,
      boards: [first],
    },
    past: [],
    future: [],
  };
}

export function App() {
  const [lang, setLang] = useState<Language>(detectInitialLang);
  const [editor, dispatch] = useReducer(editorReducer, undefined, () =>
    createInitialEditorState(detectInitialLang())
  );
  const { workspace, past, future } = editor;
  const [hydrated, setHydrated] = useState(false);
  const [hadSavedBoardHint] = useState<boolean>(() => {
    try {
      return (
        typeof localStorage !== 'undefined' &&
        localStorage.getItem('mine_has_saved_items_v1') === '1'
      );
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (typeof window === 'undefined') return 'studio';
    try {
      const h = window.location.hash.toLowerCase();
      if (h === '#plan' || h === '#astrology' || h === '#capsule' || h === '#studio') {
        return h.slice(1) as ActiveTab;
      }
      if (sessionStorage.getItem('mine_restore_tab_once_v1') === '1') {
        sessionStorage.removeItem('mine_restore_tab_once_v1');
        const raw = sessionStorage.getItem('mine_last_nav_tab_v1');
        if (raw) {
          const parsed = JSON.parse(raw) as { tab?: ActiveTab; ts?: number };
          if (
            parsed.tab &&
            ['studio', 'plan', 'astrology', 'capsule'].includes(parsed.tab) &&
            typeof parsed.ts === 'number' &&
            Date.now() - parsed.ts < 30_000
          ) {
            return parsed.tab;
          }
        }
      }
    } catch {
      // Ignore storage errors in restricted private browsing modes
    }
    return 'studio';
  });

  const preloadTabChunk = useCallback((tab: ActiveTab) => {
    if (tab === 'astrology') void loadAstrologyView().catch(() => {});
    else if (tab === 'plan') void loadMonthlyPlanView().catch(() => {});
    else if (tab === 'capsule') void loadTimeCapsuleView().catch(() => {});
  }, []);

  // Quietly warm secondary tab, gallery & export chunks during idle time so first tap is instant
  useEffect(() => {
    const warm = () => {
      void loadInspirationModal().catch(() => {});
      void loadExportModal().catch(() => {});
      void loadGuidedBoardModal().catch(() => {});
      void loadAstrologyView().catch(() => {});
      void loadMonthlyPlanView().catch(() => {});
      void loadTimeCapsuleView().catch(() => {});
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(warm, { timeout: 3500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warm, 1800);
    return () => window.clearTimeout(timer);
  }, []);
  const [focusMode, setFocusMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [peekRealDepthId, setPeekRealDepthId] = useState<string | null>(null);
  const [flippedId, setFlippedId] = useState<string | null>(null);
  const [warpMode, setWarpMode] = useState(false);
  const [captionFocusId, setCaptionFocusId] = useState<string | null>(null);

  // Modals
  const [showGallery, setShowGallery] = useState(false);
  const [galleryInitialTab, setGalleryInitialTab] = useState<'all' | 'pinterest'>('all');
  const [pendingPinterestUrl, setPendingPinterestUrl] = useState<string | null>(null);
  const [replacingItemId, setReplacingItemId] = useState<string | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const openGallery = useCallback((tab: 'all' | 'pinterest' = 'all') => {
    setReplacingItemId(null);
    setGalleryInitialTab(tab);
    setShowGallery(true);
  }, []);
  const [showGuidedBuilder, setShowGuidedBuilder] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        window.localStorage.getItem('mine_interactive_tour_v2_done') === '1'
      );
    } catch {
      return false;
    }
  });
  const [tourActive, setTourActive] = useState(false);
  const [onboardingArranged, setOnboardingArranged] = useState(false);
  const [onboardingGoalFlipped, setOnboardingGoalFlipped] = useState(false);
  const [onboardingVisitedTabs, setOnboardingVisitedTabs] = useState(false);
  const [onboardingExported, setOnboardingExported] = useState(false);
  const [hasSelectedPhotoOnce, setHasSelectedPhotoOnce] = useState(false);
  const dismissOnboardingStrip = useCallback(() => {
    setTourActive(false);
    setOnboardingDismissed(true);
    try {
      window.localStorage.setItem('mine_interactive_tour_v2_done', '1');
    } catch {
      // Ignore storage restrictions
    }
  }, []);
  const [showBoardsModal, setShowBoardsModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [cloudUser, setCloudUser] = useState<CloudUserProfile | null>(null);
  const [cloudSyncState, setCloudSyncState] = useState<CloudSyncState>('idle');
  const [cloudLastSyncedAt, setCloudLastSyncedAt] = useState<string | null>(null);
  const cloudRevisionRef = useRef<number>(0);
  const cloudSyncedUserRef = useRef<string | null>(null);
  const skipNextCloudPushRef = useRef<boolean>(false);
  const [showMindMovie, setShowMindMovie] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showRitual, setShowRitual] = useState(false);
  const [showFeedback, setShowFeedback] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.location.hash.toLowerCase() === '#feedback';
  });
  const [showInstallModal, setShowInstallModal] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.location.hash.toLowerCase() === '#install';
  });
  const [installPlatformInfo, setInstallPlatformInfo] = useState<InstallPlatformInfo>(() =>
    getBrowserInstallInfo()
  );
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(
    null
  );
  const [installedJustNow, setInstalledJustNow] = useState(false);
  const [installBannerDismissed, setInstallBannerDismissed] = useState<boolean>(() =>
    isInstallBannerDismissed()
  );
  const [legalTab, setLegalTab] = useState<LegalTab | null>(() => {
    if (typeof window === 'undefined') return null;
    const h = window.location.hash.toLowerCase();
    if (h === '#privacy') return 'privacy';
    if (h === '#terms') return 'terms';
    return null;
  });
  const [showCutout, setShowCutout] = useState(false);
  const [showSelfFinale, setShowSelfFinale] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [showAddText, setShowAddText] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [journeyCampaignId, setJourneyCampaignId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return parseJourneyLink(window.location.search, window.location.hash)?.campaignId ?? null;
  });
  const [journeyEntryDismissed, setJourneyEntryDismissed] = useState(false);
  const [capsuleDefaultUnlockDate, setCapsuleDefaultUnlockDate] = useState<string | undefined>(
    undefined
  );
  const [proWaitlistSource, setProWaitlistSource] = useState<string | null>(null);
  const [exportInitialTab, setExportInitialTab] = useState<ExportTab>('png');
  const [exportBaItemId, setExportBaItemId] = useState<string | null>(null);
  const [pendingSharedLayout, setPendingSharedLayout] = useState<SharedLayoutPayload | null>(null);
  const [autoLayoutMode, setAutoLayoutMode] = useState<AutoLayoutMode | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Isolated-preview-only date override (?journeyDate=YYYY-MM-DD) for deterministic QA; production always uses new Date()
  const getJourneyNow = useCallback((): Date => {
    if (typeof window !== 'undefined' && isIsolatedPreviewMode()) {
      try {
        const params = new URLSearchParams(window.location.search);
        const rawDate = params.get('journeyDate');
        if (rawDate) {
          const parsed = parseLocalDate(rawDate);
          if (parsed) {
            return new Date(parsed.y, parsed.m - 1, parsed.d, 12, 0, 0, 0);
          }
        }
      } catch {
        // Fallback to real clock
      }
    }
    return new Date();
  }, []);

  const closeJourneyModal = useCallback(() => {
    setJourneyCampaignId(null);
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        let changed = false;
        if (url.searchParams.has('journey')) {
          url.searchParams.delete('journey');
          changed = true;
        }
        if (url.searchParams.get('ref') === 'share') {
          url.searchParams.delete('ref');
          changed = true;
        }
        const h = url.hash.toLowerCase();
        if (h === '#journey' || h === '#advent') {
          url.hash = '';
          changed = true;
        }
        if (changed) {
          window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
        }
      } catch {
        // Ignore history restrictions
      }
    }
  }, []);

  const openProWaitlist = useCallback((source: string) => {
    trackFunnelEvent('pro_interest_clicked', { source });
    setProWaitlistSource(source);
  }, []);

  const isIosSafariNonStandalone =
    !installPlatformInfo.isStandalone &&
    !installedJustNow &&
    (installPlatformInfo.platform === 'ios-safari' || installPlatformInfo.platform === 'ios-other');

  const openLegal = useCallback((tab: LegalTab) => {
    setLegalTab(tab);
    if (typeof window !== 'undefined') {
      try {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${tab}`);
      } catch {
        // Ignore history restrictions
      }
    }
  }, []);

  const closeLegal = useCallback(() => {
    setLegalTab(null);
    if (typeof window !== 'undefined') {
      const h = window.location.hash.toLowerCase();
      if (h === '#privacy' || h === '#terms') {
        try {
          window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
        } catch {
          // Ignore history restrictions
        }
      }
    }
  }, []);

  const openFeedback = useCallback(() => {
    setShowFeedback(true);
  }, []);

  const closeFeedback = useCallback(() => {
    setShowFeedback(false);
    if (typeof window !== 'undefined' && window.location.hash.toLowerCase() === '#feedback') {
      try {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      } catch {
        // Ignore history restrictions
      }
    }
  }, []);

  const openInstallModal = useCallback(() => {
    trackFunnelEvent('install_app_opened');
    setShowInstallModal(true);
  }, []);

  const closeInstallModal = useCallback(() => {
    setShowInstallModal(false);
    if (typeof window !== 'undefined' && window.location.hash.toLowerCase() === '#install') {
      try {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      } catch {
        // Ignore history restrictions
      }
    }
  }, []);

  const handleDismissInstallBanner = useCallback(() => {
    dismissInstallBanner();
    setInstallBannerDismissed(true);
  }, []);

  const closeSharedLayout = useCallback(() => {
    setPendingSharedLayout(null);
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#layout=')) {
      try {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      } catch {
        // Ignore history restrictions
      }
    }
  }, []);

  useEffect(() => {
    trackFunnelEvent('app_opened');

    const closeAllWorkspaceModals = () => {
      setShowGallery(false);
      setReplacingItemId(null);
      setShowGuidedBuilder(false);
      setShowBoardsModal(false);
      setShowAccountModal(false);
      setShowMindMovie(false);
      setShowGuide(false);
      setShowRitual(false);
      setShowFeedback(false);
      setShowInstallModal(false);
      setLegalTab(null);
      setShowCutout(false);
      setShowSelfFinale(false);
      setShowGoalModal(false);
      setShowAddText(false);
      setShowExport(false);
      setJourneyCampaignId(null);
      setProWaitlistSource(null);
      setPendingSharedLayout(null);
    };

    const inspectHash = () => {
      const rawHash = window.location.hash || '';
      const h = rawHash.toLowerCase();
      if (h === '#privacy') {
        closeAllWorkspaceModals();
        setLegalTab('privacy');
        return;
      }
      if (h === '#terms') {
        closeAllWorkspaceModals();
        setLegalTab('terms');
        return;
      }
      if (h === '#feedback') {
        closeAllWorkspaceModals();
        setShowFeedback(true);
        return;
      }
      if (h === '#install') {
        closeAllWorkspaceModals();
        setShowInstallModal(true);
        return;
      }
      if (h === '#studio' || h === '#plan' || h === '#astrology' || h === '#capsule') {
        closeAllWorkspaceModals();
        const targetTab = h.slice(1) as ActiveTab;
        setActiveTab(targetTab);
        if (targetTab !== 'studio') setFocusMode(false);
        return;
      }
      if (h === '#ritual') {
        closeAllWorkspaceModals();
        setActiveTab('studio');
        setFocusMode(false);
        setShowRitual(true);
        return;
      }
      const journeyLink = parseJourneyLink(window.location.search, rawHash);
      if (journeyLink) {
        closeAllWorkspaceModals();
        setJourneyCampaignId(journeyLink.campaignId);
        if (journeyLink.referral) {
          let store: Storage | null = null;
          try {
            store = window.sessionStorage;
          } catch {
            store = null;
          }
          if (markOnce(store, 'mine_journey_tracked_v1', `ref:${journeyLink.campaignId}`)) {
            trackFunnelEvent('journey_referral_arrived', { campaign_id: journeyLink.campaignId });
          }
        }
        return;
      }
      if (rawHash.startsWith('#layout=')) {
        import('./utils/shareLayout')
          .then(({ decodeSharedLayoutFromHash }) => decodeSharedLayoutFromHash(rawHash))
          .then((decoded) => {
            if (decoded) {
              closeAllWorkspaceModals();
              setPendingSharedLayout(decoded);
            }
          })
          .catch(() => {});
      }
    };

    inspectHash();
    window.addEventListener('hashchange', inspectHash);
    return () => window.removeEventListener('hashchange', inspectHash);
  }, []);

  const [storageLoadError, setStorageLoadError] = useState<string | null>(null);
  const [storageErrorMeta, setStorageErrorMeta] = useState<{
    code: StorageErrorCode;
    stage: StorageOperationStage;
    retryCount: number;
    transient: boolean;
    detectedSchemaVersion?: number;
  } | null>(null);
  const [storageRetrying, setStorageRetrying] = useState<boolean>(false);
  const [storageSaveIssue, setStorageSaveIssue] = useState<{
    code: StorageErrorCode;
    quotaExceeded?: boolean;
  } | null>(null);
  const [pausedBaselineBoardSigs, setPausedBaselineBoardSigs] = useState<Record<string, string> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const latestWorkspaceRef = useRef<WorkspaceState>(workspace);
  const hydratedRef = useRef<boolean>(false);
  const storageLockedRef = useRef<boolean>(false);
  const storageErrorMetaRef = useRef(storageErrorMeta);
  const pausedBaselineBoardSigsRef = useRef<Record<string, string> | null>(null);
  const hasPausedEditsRef = useRef<boolean>(false);
  const storageSaveIssueRef = useRef(storageSaveIssue);
  const unreadableBoardIdsRef = useRef<string[]>([]);
  const deletedBoardIdsRef = useRef<Set<string>>(new Set());
  const quotaWarnedRef = useRef<boolean>(false);
  const saveErrorWarnedRef = useRef<boolean>(false);
  const tabIdRef = useRef<string>('');
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const langRef = useRef<Language>(lang);
  const boardStartedTrackedRef = useRef<boolean>(false);
  const prevBoardMetricsRef = useRef<{ boardId: string; totalCount: number; photoCount: number } | null>(null);

  const hasPausedEdits = Boolean(
    storageLoadError &&
      pausedBaselineBoardSigs !== null &&
      workspace.boards.some((b) => computeBoardEditSignature(b) !== pausedBaselineBoardSigs[b.id])
  );

  useEffect(() => {
    latestWorkspaceRef.current = workspace;
    hydratedRef.current = hydrated;
    storageLockedRef.current = Boolean(storageLoadError);
    storageErrorMetaRef.current = storageErrorMeta;
    pausedBaselineBoardSigsRef.current = pausedBaselineBoardSigs;
    hasPausedEditsRef.current = hasPausedEdits;
    storageSaveIssueRef.current = storageSaveIssue;
    langRef.current = lang;
  }, [
    workspace,
    hydrated,
    storageLoadError,
    storageErrorMeta,
    pausedBaselineBoardSigs,
    hasPausedEdits,
    storageSaveIssue,
    lang,
  ]);

  const state: BoardState = getActiveBoard(workspace);
  const selectedItem = state.items.find((i) => i.id === selectedId) || null;
  const hasSelfPortrait = state.items.some((i) => i.isSelfPortrait);

  const activePhotoCount = state.items.filter((i) => i.type === 'image' && !i.isSticker).length;
  useEffect(() => {
    if (!hydrated || storageLoadError) return;
    const prev = prevBoardMetricsRef.current;
    const totalCount = state.items.length;
    if (prev && prev.boardId === state.id) {
      if (prev.totalCount === 0 && totalCount > 0 && !boardStartedTrackedRef.current) {
        boardStartedTrackedRef.current = true;
        trackFunnelEvent('board_started');
      }
      if (prev.photoCount === 0 && activePhotoCount > 0) {
        trackFunnelEvent('first_photo_added');
      }
    }
    prevBoardMetricsRef.current = {
      boardId: state.id,
      totalCount,
      photoCount: activePhotoCount,
    };
  }, [hydrated, storageLoadError, state.id, state.items.length, activePhotoCount]);

  const updateActiveBoard = useCallback(
    (
      updater: (prev: BoardState) => BoardState,
      recordHistory = false,
      historyBaselineItems?: BoardItem[]
    ) => {
      dispatch({ type: 'UPDATE_BOARD', updater, recordHistory, historyBaselineItems });
    },
    []
  );

  // Lazy-load the 300-photo catalog only when needed so initial bundle stays lean
  const localizeCatalogBoardsAsync = useCallback((targetLang: Language) => {
    import('./data/inspirationCatalog')
      .then(({ INSPIRATION_CATALOG }) => {
        if (langRef.current !== targetLang) return;
        const catalogPairs = INSPIRATION_CATALOG.map(
          (p) => [p.titleTr, p.titleEn] as [string, string]
        );
        dispatch({
          type: 'MAP_BOARDS',
          mapper: (b) => localizeBoardForLanguage(b, targetLang, { extraPairs: catalogPairs }),
        });
      })
      .catch(() => {});
  }, []);

  const triggerToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Capture browser native PWA install prompt (Android Chrome/Edge/Samsung + Desktop Chrome/Edge)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setInstalledJustNow(true);
      setInstallPlatformInfo((prev) => ({ ...prev, isStandalone: true }));
      triggerToast(
        langRef.current === 'tr'
          ? 'MINE ana ekranına kuruldu! Tam ekran açabilirsin. ✨'
          : 'MINE is installed on your Home Screen! ✨'
      );
    };

    const mq = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayModeChange = () => {
      const standalone = isRunningStandalone();
      setInstallPlatformInfo((prev) => ({ ...prev, isStandalone: standalone }));
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    mq?.addEventListener?.('change', onDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      mq?.removeEventListener?.('change', onDisplayModeChange);
    };
  }, [triggerToast]);

  const handleTriggerNativeInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredInstallPrompt) return 'unavailable';
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      setDeferredInstallPrompt(null);
      if (choice.outcome === 'accepted') {
        setInstalledJustNow(true);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      setDeferredInstallPrompt(null);
      return 'unavailable';
    }
  }, [deferredInstallPrompt]);

  const handleDirectInstallAction = useCallback(async () => {
    if (deferredInstallPrompt && !installPlatformInfo.isInAppBrowser) {
      const res = await handleTriggerNativeInstall();
      if (res === 'unavailable') {
        setShowInstallModal(true);
      }
      return;
    }
    setShowInstallModal(true);
  }, [deferredInstallPrompt, handleTriggerNativeInstall, installPlatformInfo.isInAppBrowser]);

  const isAppInstalled = installPlatformInfo.isStandalone || installedJustNow;

  // Sync HTML lang attribute, document title & persist user choice.
  // Layout effect: must run before the passive effects that send app_opened / $pageview.
  useLayoutEffect(() => {
    setTelemetryLanguage(lang);
    document.documentElement.lang = lang;
    // On /tr/ or /en/ keep the URL in step with the chosen language
    const pathLang = langFromPath(window.location.pathname);
    if (pathLang && pathLang !== lang) {
      window.history.replaceState(window.history.state, '', `/${lang}/${window.location.search}${window.location.hash}`);
    }
    document.title =
      lang === 'tr'
        ? 'MINE — Hayalden Vizyona · Vizyon Panosu Stüdyosu'
        : 'MINE — Dream to Vision · Vision Board Studio';
    try {
      localStorage.setItem('mine_lang', lang);
    } catch {
      // Ignore storage access errors
    }
  }, [lang]);

  // Lock page scroll in Studio & always reset scroll top when switching between Plan / Sky / Letter tabs
  useEffect(() => {
    const isStudio = activeTab === 'studio';
    document.documentElement.classList.toggle('studio-scroll-lock', isStudio);
    document.body.classList.toggle('studio-scroll-lock', isStudio);
    if (typeof window !== 'undefined') {
      if (window.scrollY !== 0) window.scrollTo(0, 0);
      window.requestAnimationFrame(() => {
        document.querySelectorAll('.page-scroll').forEach((el) => {
          el.scrollTop = 0;
        });
      });
    }
    return () => {
      document.documentElement.classList.remove('studio-scroll-lock');
      document.body.classList.remove('studio-scroll-lock');
    };
  }, [activeTab]);

  // Load persisted workspace using 5-state hydration (ok / empty / partial / incompatible_schema / error)
  // Auto-save stays STRICTLY LOCKED on `error` / `incompatible_schema` so existing boards can never be overwritten!
  const applyHydrationResult = useCallback(
    (
      res: Awaited<ReturnType<typeof loadWorkspaceWithStatus>>,
      trigger: 'initial_load' | 'manual_retry' = 'initial_load'
    ) => {
      const initialLang = langRef.current || detectInitialLang();
      if (res.status === 'incompatible_schema') {
        storageLockedRef.current = true;
        setStorageLoadError(`INCOMPATIBLE_SCHEMA_V${res.detectedSchemaVersion}`);
        setStorageErrorMeta({
          code: 'INCOMPATIBLE_SCHEMA',
          stage: 'schema_check',
          retryCount: 0,
          transient: false,
          detectedSchemaVersion: res.detectedSchemaVersion,
        });
        if (pausedBaselineBoardSigsRef.current === null) {
          setPausedBaselineBoardSigs(computeWorkspaceBoardEditSignatures(latestWorkspaceRef.current));
        }
        setHydrated(false);
        trackStorageDiagnosticEvent(
          trigger === 'manual_retry' ? 'storage_retry_failed' : 'storage_load_failed',
          {
            errorCode: 'INCOMPATIBLE_SCHEMA',
            stage: 'schema_check',
            retryCount: 0,
            trigger,
          }
        );
        triggerToast(
          initialLang === 'tr'
            ? 'Bu cihazdaki panolar daha yeni bir MINE sürümüyle kaydedilmiş — verini korumak için lütfen sayfayı yenile.'
            : 'Boards on this device were saved by a newer MINE version — please refresh to protect your data.'
        );
        return;
      }
      if (res.status === 'error') {
        storageLockedRef.current = true;
        setStorageLoadError(res.errorCode);
        setStorageErrorMeta({
          code: res.errorCode,
          stage: res.stage,
          retryCount: res.retryCount,
          transient: res.transient,
        });
        if (pausedBaselineBoardSigsRef.current === null) {
          setPausedBaselineBoardSigs(computeWorkspaceBoardEditSignatures(latestWorkspaceRef.current));
        }
        setHydrated(false);
        trackStorageDiagnosticEvent(
          trigger === 'manual_retry' ? 'storage_retry_failed' : 'storage_load_failed',
          {
            errorCode: res.errorCode || 'UNKNOWN_ERROR',
            stage: res.stage || 'open',
            retryCount: res.retryCount ?? 0,
            trigger,
          }
        );
        return;
      }

      // Emit recovery telemetry when transient retry succeeded automatically OR user clicked Retry and recovered
      if (trigger === 'manual_retry') {
        trackStorageDiagnosticEvent('storage_retry_succeeded', {
          errorCode: storageErrorMetaRef.current?.code || res.recoveredFromErrorCode || 'UNKNOWN_ERROR',
          stage: storageErrorMetaRef.current?.stage || res.recoveredFromStage || 'open',
          retryCount: (res.recoveredAfterRetries ?? 0) + 1,
          trigger: 'manual_retry',
        });
      } else if (res.recoveredAfterRetries && res.recoveredAfterRetries > 0) {
        trackStorageDiagnosticEvent('storage_retry_succeeded', {
          errorCode: res.recoveredFromErrorCode || 'UNKNOWN_ERROR',
          stage: res.recoveredFromStage || 'open',
          retryCount: res.recoveredAfterRetries,
          trigger: 'initial_load',
        });
      }

      const baselineSigs = pausedBaselineBoardSigsRef.current;
      const hadUnsavedPausedEdits =
        trigger === 'manual_retry' &&
        baselineSigs !== null &&
        latestWorkspaceRef.current.boards.some(
          (b) => computeBoardEditSignature(b) !== baselineSigs[b.id]
        );

      storageLockedRef.current = false;
      setStorageLoadError(null);
      setStorageErrorMeta(null);
      setStorageSaveIssue(null);
      setPausedBaselineBoardSigs(null);

      if (res.status === 'ok' || res.status === 'partial') {
        unreadableBoardIdsRef.current =
          res.status === 'partial' ? [...res.unreadableBoardIds] : [];
        const upgradedBoards = res.workspace.boards.map((b) =>
          localizeBoardForLanguage(b, initialLang)
        );
        const recoveredWorkspace: WorkspaceState = {
          ...res.workspace,
          boards: upgradedBoards,
        };

        if (hadUnsavedPausedEdits) {
          // NEVER silently wipe edits made while auto-save was paused AND NEVER overwrite stored boards!
          const merged = mergePausedEditsIntoRecoveredWorkspace(
            recoveredWorkspace,
            latestWorkspaceRef.current,
            initialLang,
            baselineSigs
          );
          dispatch({ type: 'HYDRATE', workspace: merged.workspace });
          if (merged.preservedDraftCount > 0) {
            triggerToast(
              initialLang === 'tr'
                ? 'Kayıtlı panoların geri yüklendi; duraklatma sırasında yaptığın düzenlemeler ayrı bir taslak pano olarak korundu.'
                : 'Your saved boards were restored, and edits made while paused were preserved as a separate draft board.'
            );
          }
        } else {
          dispatch({ type: 'HYDRATE', workspace: recoveredWorkspace });
        }

        if (upgradedBoards.some((b) => b.items.some((it) => it.id.startsWith('insp-')))) {
          localizeCatalogBoardsAsync(initialLang);
        }
        if (res.status === 'partial') {
          triggerToast(
            initialLang === 'tr'
              ? `${res.unreadableBoardIds.length} pano geçici olarak okunamadı; verini korumak için kaydı saklı tutuldu.`
              : `${res.unreadableBoardIds.length} board(s) could not be read and were safely preserved in storage.`
          );
        }
      } else {
        unreadableBoardIdsRef.current = [];
        if (hadUnsavedPausedEdits) {
          triggerToast(
            initialLang === 'tr'
              ? 'Depolama bağlantısı yeniden kuruldu; yaptığın düzenlemeler şimdi otomatik kaydediliyor ✓'
              : 'Storage reconnected; your recent edits are now auto-saving ✓'
          );
        }
      }
      setHydrated(true);
    },
    [localizeCatalogBoardsAsync, triggerToast]
  );

  const hydrateFromStorage = useCallback(async () => {
    if (storageRetrying) return;
    setStorageRetrying(true);
    try {
      const res = await loadWorkspaceWithStatus({
        forceResetBeforeFirstAttempt: true,
        maxRetries: 1,
        retryDelaysMs: [200],
      });
      applyHydrationResult(res, 'manual_retry');
    } catch {
      applyHydrationResult(
        {
          status: 'error',
          error: 'IDB_OPEN_FAILED',
          errorCode: 'IDB_OPEN_FAILED',
          stage: 'open',
          retryCount: 1,
          transient: true,
        },
        'manual_retry'
      );
    } finally {
      setStorageRetrying(false);
    }
  }, [applyHydrationResult, storageRetrying]);

  useEffect(() => {
    let active = true;
    loadWorkspaceWithStatus()
      .then((res) => {
        if (active) applyHydrationResult(res, 'initial_load');
      })
      .catch(() => {
        if (active) {
          applyHydrationResult(
            {
              status: 'error',
              error: 'IDB_OPEN_FAILED',
              errorCode: 'IDB_OPEN_FAILED',
              stage: 'open',
              retryCount: 0,
              transient: true,
            },
            'initial_load'
          );
        }
      });
    return () => {
      active = false;
    };
  }, [applyHydrationResult]);

  // Multi-tab BroadcastChannel listener: syncs deletions & peer-tab saves cleanly without bounce-writes
  const skipNextSaveRef = useRef<boolean>(false);

  useEffect(() => {
    if (!tabIdRef.current) {
      tabIdRef.current = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    }
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('mine-workspace-sync-v1');
      broadcastChannelRef.current = channel;
      channel.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as {
          sender?: string;
          type?: string;
          deletedBoardId?: string;
          schemaVersion?: number;
        } | null;
        if (!msg || msg.sender === tabIdRef.current) return;
        // Schema version fencing: if a newer client version is active in another tab, lock auto-save immediately
        if (
          typeof msg.schemaVersion === 'number' &&
          msg.schemaVersion > CURRENT_SCHEMA_VERSION
        ) {
          storageLockedRef.current = true;
          setStorageLoadError(`INCOMPATIBLE_SCHEMA_V${msg.schemaVersion}`);
          setStorageErrorMeta({
            code: 'INCOMPATIBLE_SCHEMA',
            stage: 'schema_check',
            retryCount: 0,
            transient: false,
            detectedSchemaVersion: msg.schemaVersion,
          });
          return;
        }
        if (msg.type === 'BOARD_DELETED' && typeof msg.deletedBoardId === 'string') {
          deletedBoardIdsRef.current.add(msg.deletedBoardId);
          if (
            latestWorkspaceRef.current.boards.length > 1 &&
            latestWorkspaceRef.current.boards.some((b) => b.id === msg.deletedBoardId)
          ) {
            skipNextSaveRef.current = true;
            dispatch({ type: 'DELETE_BOARD', boardId: msg.deletedBoardId });
          }
          return;
        }
        if (msg.type === 'WORKSPACE_SAVED' && !storageLockedRef.current) {
          void loadWorkspaceWithStatus({ maxRetries: 1, retryDelaysMs: [150] })
            .then((res) => {
              if (res.status === 'incompatible_schema') {
                storageLockedRef.current = true;
                setStorageLoadError(`INCOMPATIBLE_SCHEMA_V${res.detectedSchemaVersion}`);
                setStorageErrorMeta({
                  code: 'INCOMPATIBLE_SCHEMA',
                  stage: 'schema_check',
                  retryCount: 0,
                  transient: false,
                  detectedSchemaVersion: res.detectedSchemaVersion,
                });
                return;
              }
              if (res.status !== 'ok' && res.status !== 'partial') return;
              const cur = latestWorkspaceRef.current;
              const curSig = cur.boards.map((b) => `${b.id}:${b.updatedAt}`).join('|');
              const incomingSig = res.workspace.boards.map((b) => `${b.id}:${b.updatedAt}`).join('|');
              if (curSig === incomingSig) return;
              const preservedActiveId = res.workspace.boards.some((b) => b.id === cur.activeBoardId)
                ? cur.activeBoardId
                : res.workspace.activeBoardId;
              skipNextSaveRef.current = true;
              dispatch({
                type: 'HYDRATE',
                workspace: { ...res.workspace, activeBoardId: preservedActiveId },
              });
            })
            .catch(() => {});
        }
      };
    } catch {
      broadcastChannelRef.current = null;
    }
    return () => {
      try {
        channel?.close();
      } catch {
        // Ignore close errors
      }
      broadcastChannelRef.current = null;
    };
  }, []);

  const persistWorkspaceNow = useCallback(
    async (ws: WorkspaceState, trigger: 'auto_save' | 'manual_retry' = 'auto_save') => {
      if (storageLockedRef.current) return false;
      const deletedList = Array.from(deletedBoardIdsRef.current);
      const res = await saveWorkspaceToDB(ws, {
        preserveBoardIds: unreadableBoardIdsRef.current,
        deletedBoardIds: deletedList,
      });
      if (res.ok) {
        quotaWarnedRef.current = false;
        saveErrorWarnedRef.current = false;
        setStorageSaveIssue(null);
        for (const id of deletedList) deletedBoardIdsRef.current.delete(id);
        if (trigger === 'manual_retry' || (res.retryCount ?? 0) > 0) {
          trackStorageDiagnosticEvent('storage_retry_succeeded', {
            errorCode: storageSaveIssueRef.current?.code || 'TX_WRITE_ERROR',
            stage: 'tx_write',
            retryCount: trigger === 'manual_retry' ? (res.retryCount ?? 0) + 1 : res.retryCount ?? 1,
            trigger,
          });
        }
        try {
          broadcastChannelRef.current?.postMessage({
            sender: tabIdRef.current,
            type: 'WORKSPACE_SAVED',
            schemaVersion: CURRENT_SCHEMA_VERSION,
          });
        } catch {
          // Ignore broadcast errors
        }
        return true;
      }

      const errCode = res.errorCode || (res.schemaConflict ? 'SCHEMA_CONFLICT' : res.quotaExceeded ? 'IDB_QUOTA_EXCEEDED' : 'TX_WRITE_ERROR');
      const errStage = res.stage || (res.schemaConflict ? 'schema_check' : 'tx_write');
      trackStorageDiagnosticEvent('storage_save_failed', {
        errorCode: errCode,
        stage: errStage,
        retryCount: res.retryCount ?? 0,
        trigger,
      });

      if (res.schemaConflict) {
        storageLockedRef.current = true;
        setStorageLoadError('SCHEMA_CONFLICT');
        setStorageErrorMeta({
          code: 'SCHEMA_CONFLICT',
          stage: 'schema_check',
          retryCount: 0,
          transient: false,
        });
        if (pausedBaselineBoardSigsRef.current === null) {
          setPausedBaselineBoardSigs(computeWorkspaceBoardEditSignatures(latestWorkspaceRef.current));
        }
        triggerToast(
          lang === 'tr'
            ? 'Daha yeni bir MINE sürümü bu cihazda kayıt yaptı — verini korumak için sayfayı yenile.'
            : 'A newer MINE version saved on this device — refresh to protect your data.'
        );
      } else if (res.quotaExceeded) {
        setStorageSaveIssue({ code: 'IDB_QUOTA_EXCEEDED', quotaExceeded: true });
        if (!quotaWarnedRef.current) {
          quotaWarnedRef.current = true;
          triggerToast(t(lang, 'quotaExceededToast'));
        }
      } else {
        setStorageSaveIssue({ code: errCode, quotaExceeded: false });
        if (!saveErrorWarnedRef.current) {
          saveErrorWarnedRef.current = true;
          triggerToast(
            lang === 'tr'
              ? 'Değişikliklerin cihaz hafızasına yazılamadı — çalışmanı korumak için .mine.json yedeği alabilirsin.'
              : 'Changes could not be saved to device storage — export a .mine.json backup to keep your work.'
          );
        }
      }
      return false;
    },
    [lang, triggerToast]
  );

  // Debounced Auto-Save to IndexedDB with write-lock protection + quota & schema-conflict surfacing
  useEffect(() => {
    if (!hydrated || storageLoadError) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void persistWorkspaceNow(workspace, 'auto_save');
    }, 350);
    return () => window.clearTimeout(timer);
  }, [workspace, hydrated, storageLoadError, persistWorkspaceNow]);

  // Best-effort flush on visibilitychange (hidden), pagehide & beforeunload (blocked if storage read failed!)
  // Also warns before leaving if user made unsaved edits while auto-save is paused/failing.
  useEffect(() => {
    const flushNow = () => {
      if (!hydratedRef.current || storageLockedRef.current) return;
      void saveWorkspaceToDB(latestWorkspaceRef.current, {
        preserveBoardIds: unreadableBoardIdsRef.current,
        deletedBoardIds: Array.from(deletedBoardIdsRef.current),
        maxRetries: 0,
      });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (
        (storageLockedRef.current && hasPausedEditsRef.current) ||
        Boolean(storageSaveIssueRef.current)
      ) {
        e.preventDefault();
        e.returnValue = '';
        return;
      }
      flushNow();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  // Optional v4.0 Cloud Account & Cross-Device Sync (zero runtime/bundle impact when unconfigured)
  useEffect(() => {
    if (!isCloudAuthConfigured()) return;
    let active = true;
    let unsubscribe: (() => void) | null = null;

    void import('./utils/supabaseClient')
      .then(async ({ getCurrentCloudUser, subscribeCloudAuth }) => {
        if (!active) return;
        const initialUser = await getCurrentCloudUser();
        if (!active) return;
        setCloudUser(initialUser);
        if (!initialUser) {
          cloudSyncedUserRef.current = null;
          cloudRevisionRef.current = 0;
          setCloudSyncState('idle');
          setCloudLastSyncedAt(null);
        }
        unsubscribe = await subscribeCloudAuth((nextUser) => {
          if (!active) return;
          setCloudUser(nextUser);
          if (!nextUser) {
            cloudSyncedUserRef.current = null;
            cloudRevisionRef.current = 0;
            setCloudSyncState('idle');
            setCloudLastSyncedAt(null);
          }
        });
      })
      .catch(() => {
        if (active) setCloudSyncState('error');
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  // Initial pull & conflict-safe merge whenever a cloud user signs in (after IndexedDB hydration)
  useEffect(() => {
    if (!isCloudAuthConfigured() || !cloudUser || !hydrated || storageLoadError) return;
    if (cloudSyncedUserRef.current === cloudUser.id) return;

    let cancelled = false;
    cloudSyncedUserRef.current = cloudUser.id;
    setCloudSyncState('syncing');

    void import('./utils/cloudSync')
      .then(({ pullAndMergeCloudWorkspace }) =>
        pullAndMergeCloudWorkspace(cloudUser.id, latestWorkspaceRef.current)
      )
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setCloudSyncState(navigator.onLine ? 'error' : 'offline');
          return;
        }
        if (typeof res.revision === 'number') {
          cloudRevisionRef.current = res.revision;
        }
        if (res.workspace) {
          skipNextCloudPushRef.current = true;
          dispatch({ type: 'HYDRATE', workspace: res.workspace });
        }
        setCloudSyncState('synced');
        setCloudLastSyncedAt(res.syncedAt || new Date().toISOString());
      })
      .catch(() => {
        if (!cancelled) {
          setCloudSyncState(navigator.onLine ? 'error' : 'offline');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [cloudUser, hydrated, storageLoadError]);

  // Debounced cloud push on workspace edits for signed-in users
  useEffect(() => {
    if (!isCloudAuthConfigured() || !cloudUser || !hydrated || storageLoadError) return;
    if (cloudSyncedUserRef.current !== cloudUser.id) return;
    if (skipNextCloudPushRef.current) {
      skipNextCloudPushRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setCloudSyncState('offline');
        return;
      }
      setCloudSyncState('syncing');
      void import('./utils/cloudSync')
        .then(({ pushCloudWorkspace }) =>
          pushCloudWorkspace(cloudUser.id, latestWorkspaceRef.current, cloudRevisionRef.current)
        )
        .then((res) => {
          if (!res.ok) {
            if (res.workspace) {
              skipNextCloudPushRef.current = true;
              dispatch({ type: 'HYDRATE', workspace: res.workspace });
            }
            if (typeof res.revision === 'number') {
              cloudRevisionRef.current = res.revision;
            }
            setCloudSyncState(navigator.onLine ? 'error' : 'offline');
            return;
          }
          if (res.workspace && res.conflictResolved) {
            skipNextCloudPushRef.current = true;
            dispatch({ type: 'HYDRATE', workspace: res.workspace });
          }
          if (typeof res.revision === 'number') {
            cloudRevisionRef.current = res.revision;
          }
          setCloudSyncState('synced');
          setCloudLastSyncedAt(res.syncedAt || new Date().toISOString());
        })
        .catch(() => {
          setCloudSyncState(navigator.onLine ? 'error' : 'offline');
        });
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [workspace, cloudUser, hydrated, storageLoadError]);

  // Asynchronously track whether the active board has a verified IndexedDB legacy migration backup
  const [activeBoardLegacyBackup, setActiveBoardLegacyBackup] =
    useState<LegacyPlanBackupRecord | null>(null);
  useEffect(() => {
    let active = true;
    void loadLegacyPlanBackup(state.id)
      .then((rec) => {
        if (active) setActiveBoardLegacyBackup(rec);
      })
      .catch(() => {
        if (active) setActiveBoardLegacyBackup(null);
      });
    return () => {
      active = false;
    };
  }, [state.id, state.plannerVersion]);

  const handleCloudSyncNow = useCallback(async () => {
    if (!isCloudAuthConfigured() || !cloudUser || !hydrated || storageLoadError) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setCloudSyncState('offline');
      return;
    }
    setCloudSyncState('syncing');
    try {
      const { pullAndMergeCloudWorkspace, pushCloudWorkspace } = await import('./utils/cloudSync');
      const pulled = await pullAndMergeCloudWorkspace(cloudUser.id, latestWorkspaceRef.current);
      if (!pulled.ok) {
        setCloudSyncState('error');
        return;
      }
      const nextWs = pulled.workspace || latestWorkspaceRef.current;
      if (pulled.workspace) {
        skipNextCloudPushRef.current = true;
        dispatch({ type: 'HYDRATE', workspace: pulled.workspace });
      }
      const baseRev = typeof pulled.revision === 'number' ? pulled.revision : cloudRevisionRef.current;
      const pushed = await pushCloudWorkspace(cloudUser.id, nextWs, baseRev);
      if (!pushed.ok) {
        if (pushed.workspace) {
          skipNextCloudPushRef.current = true;
          dispatch({ type: 'HYDRATE', workspace: pushed.workspace });
        }
        setCloudSyncState('error');
        return;
      }
      if (pushed.workspace && pushed.conflictResolved) {
        skipNextCloudPushRef.current = true;
        dispatch({ type: 'HYDRATE', workspace: pushed.workspace });
      }
      if (typeof pushed.revision === 'number') {
        cloudRevisionRef.current = pushed.revision;
      }
      setCloudSyncState('synced');
      setCloudLastSyncedAt(pushed.syncedAt || new Date().toISOString());
    } catch {
      setCloudSyncState(navigator.onLine ? 'error' : 'offline');
    }
  }, [cloudUser, hydrated, storageLoadError]);

  // Bidirectional same-origin bridge for the MINE Chrome Extension ("+ MINE'a Ekle" on Pinterest)
  const processedExtPinIdsRef = useRef<Set<string>>(new Set());
  const pendingExtToastCountRef = useRef<number>(0);
  useEffect(() => {
    if (!hydrated || storageLoadError) return;

    const requestPendingPins = () => {
      window.postMessage(
        {
          source: 'mine-web-app',
          type: 'REQUEST_PENDING_PINS',
        },
        window.location.origin
      );
    };

    const formatExtToast = (count: number, activeLang: Language) =>
      activeLang === 'tr'
        ? `Pinterest’ten ${count} görsel Stüdyo panona eklendi! ✨`
        : `Added ${count} Pinterest ${count === 1 ? 'photo' : 'photos'} to your Studio board! ✨`;

    const flushVisibleExtSync = () => {
      if (document.visibilityState === 'hidden') return;
      if (pendingExtToastCountRef.current > 0) {
        const count = pendingExtToastCountRef.current;
        pendingExtToastCountRef.current = 0;
        triggerToast(formatExtToast(count, langRef.current));
      }
      requestPendingPins();
    };

    const handleExtensionMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as
        | {
            source?: string;
            type?: string;
            pins?: Array<{
              id?: string;
              dataUrl?: string;
              title?: string;
              aspect?: number;
            }>;
          }
        | null
        | undefined;
      if (!data || data.source !== 'mine-chrome-extension' || data.type !== 'ADD_PINS') return;
      if (!Array.isArray(data.pins) || data.pins.length === 0) return;

      const eligiblePins = data.pins.filter((p) => {
        if (!p || typeof p.id !== 'string' || typeof p.dataUrl !== 'string') return false;
        return !processedExtPinIdsRef.current.has(p.id);
      });
      const hasMoreQueued = eligiblePins.length > 10;
      const freshPins = eligiblePins.slice(0, 10);
      if (freshPins.length === 0) return;
      for (const pin of freshPins) {
        processedExtPinIdsRef.current.add(pin.id!);
      }

      void (async () => {
        const prepared: Array<{ id: string; dataUrl: string; aspect: number; title?: string }> = [];
        const invalidIds: string[] = [];

        for (const pin of freshPins) {
          const pinId = pin.id!;
          const safeUrl = sanitizeImageSrc(pin.dataUrl!, { allowSvgSticker: false });
          if (!safeUrl || !safeUrl.startsWith('data:image/')) {
            invalidIds.push(pinId);
            continue;
          }
          try {
            const img = await loadImage(safeUrl);
            const encoded = imageElementToOptimizedDataUrl(img, 1280, false);
            const cleanTitle =
              typeof pin.title === 'string' && pin.title.trim()
                ? pin.title.trim().slice(0, 70)
                : undefined;
            prepared.push({
              id: pinId,
              dataUrl: encoded.dataUrl,
              aspect: encoded.aspect,
              title: cleanTitle,
            });
          } catch {
            // Allow retry on transient decode failure instead of silently dropping from queue
            processedExtPinIdsRef.current.delete(pinId);
          }
        }

        const ackIds: string[] = [...invalidIds];

        if (prepared.length > 0) {
          const activeLang = langRef.current;
          const currentWs = latestWorkspaceRef.current;
          const prevBoard = getActiveBoard(currentWs);
          const soundOn = prevBoard.soundEnabled;
          const batchTs = Date.now();
          const preGeneratedIds = prepared.map(
            (_, idx) => `pin-ext-${batchTs}-${idx}-${Math.random().toString(36).slice(2, 5)}`
          );
          const lastCreatedId = preGeneratedIds[preGeneratedIds.length - 1] || null;

          const dims = BOARD_RATIOS[prevBoard.ratioId];
          let maxZ = prevBoard.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
          const topSafe = prevBoard.ratioId === 'phone' ? 226 : 44;
          const created: BoardItem[] = prepared.map((entry, idx) => {
            const safeAspect = entry.aspect > 0.25 && entry.aspect < 4 ? entry.aspect : 0.8;
            const w = Math.min(256, Math.round(dims.width * (prevBoard.ratioId === 'phone' ? 0.4 : 0.24)));
            const h = Math.max(100, Math.min(340, Math.round(w / safeAspect)));
            const maxX = Math.max(24, dims.width - w - 32);
            const maxY = Math.max(topSafe, dims.height - h - 64);
            const rawX = Math.round(24 + ((0.22 + idx * 0.17 + Math.random() * 0.35) % 0.85) * (maxX - 24));
            const rawY = Math.round(topSafe + ((0.18 + idx * 0.14 + Math.random() * 0.35) % 0.82) * (maxY - topSafe));
            maxZ += 1;
            const itemId = preGeneratedIds[idx];
            const isLegacyBoard = prevBoard.plannerVersion !== 2;
            const inferred = isLegacyBoard ? inferGoalFromText(entry.title || '', activeLang) : null;
            const draft: BoardItem = {
              id: itemId,
              type: 'image',
              x: rawX,
              y: rawY,
              width: w,
              height: h,
              rotation: +((Math.random() - 0.5) * 6).toFixed(1),
              zIndex: maxZ,
              originalSrc: entry.dataUrl,
              src: entry.dataUrl,
              corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
              decoration: 'tape-top',
              tapeColor: 'cream',
              borderStyle: 'minimal',
              shadow: true,
              ...(isLegacyBoard
                ? inferred
                  ? {
                      goalTitle: inferred.goalTitle,
                      goalCategory: inferred.goalCategory,
                      targetMonth: inferred.targetMonth,
                    }
                  : {}
                : {
                    goalState: 'inspiration' as const,
                    ...(entry.title?.trim() ? { caption: entry.title.trim().slice(0, 80) } : {}),
                  }),
            };
            const pos = clampItemToBoardBounds(draft, dims.width, dims.height, BOARD_EDGE_PADDING);
            return { ...draft, x: pos.x, y: pos.y };
          });

          // Build durable snapshot so we persist to IndexedDB BEFORE sending ACK_PINS to clear extension queue!
          const nextBoardItems = [...prevBoard.items, ...created];
          const persistedBoard: BoardState = {
            ...prevBoard,
            items: nextBoardItems,
            monthlySteps:
              prevBoard.plannerVersion === 2
                ? prevBoard.monthlySteps
                : syncBoardPlan(prevBoard, nextBoardItems, activeLang, prevBoard.monthlySteps),
            updatedAt: new Date().toISOString(),
          };
          const durableWorkspace: WorkspaceState = {
            ...currentWs,
            boards: currentWs.boards.map((b) => (b.id === prevBoard.id ? persistedBoard : b)),
          };

          const saveRes = await saveWorkspaceToDB(durableWorkspace, {
            preserveBoardIds: unreadableBoardIdsRef.current,
            deletedBoardIds: Array.from(deletedBoardIdsRef.current),
          });

          updateActiveBoard((prev) => {
            const existingIds = new Set(prev.items.map((i) => i.id));
            const toAppend = created.filter((c) => !existingIds.has(c.id));
            if (toAppend.length === 0) return prev;
            const nextItems = [...prev.items, ...toAppend];
            return {
              ...prev,
              items: nextItems,
              monthlySteps:
                prev.plannerVersion === 2
                  ? prev.monthlySteps
                  : syncBoardPlan(prev, nextItems, activeLang, prev.monthlySteps),
            };
          }, true);

          if (saveRes.ok) {
            for (const entry of prepared) ackIds.push(entry.id);
          } else {
            // Keep unpersisted pins safely in extension queue instead of acknowledging them early
            for (const entry of prepared) processedExtPinIdsRef.current.delete(entry.id);
            triggerToast(
              saveRes.quotaExceeded
                ? t(activeLang, 'quotaExceededToast')
                : activeLang === 'tr'
                ? 'Görseller eklendi ancak cihaz hafızasına yazılamadı — eklenti kuyruğunda güvenle tutuldu.'
                : 'Photos appeared on canvas but could not be saved yet — kept safely in your extension queue.'
            );
          }

          // Reveal the newly added Pinterest photos immediately even if the user left the Inspiration modal or another tab open
          setActiveTab('studio');
          setShowGallery(false);
          if (lastCreatedId) setSelectedId(lastCreatedId);
          playPasteSound(soundOn);
          if (saveRes.ok) {
            if (document.visibilityState === 'hidden') {
              pendingExtToastCountRef.current += prepared.length;
            } else {
              pendingExtToastCountRef.current = 0;
              triggerToast(formatExtToast(prepared.length, activeLang));
            }
          }
        }

        if (ackIds.length > 0) {
          window.postMessage(
            {
              source: 'mine-web-app',
              type: 'ACK_PINS',
              ids: ackIds,
            },
            window.location.origin
          );
          if (hasMoreQueued) {
            window.setTimeout(requestPendingPins, 160);
          }
        }
      })();
    };

    window.addEventListener('message', handleExtensionMessage);
    window.addEventListener('focus', flushVisibleExtSync);
    document.addEventListener('visibilitychange', flushVisibleExtSync);
    // Ask the bridge script (if installed) to flush any pins queued while MINE was closed
    requestPendingPins();
    return () => {
      window.removeEventListener('message', handleExtensionMessage);
      window.removeEventListener('focus', flushVisibleExtSync);
      document.removeEventListener('visibilitychange', flushVisibleExtSync);
    };
  }, [hydrated, storageLoadError, updateActiveBoard, triggerToast]);

  const commitItems = useCallback(
    (updater: (prev: BoardItem[]) => BoardItem[], recordHistory = true) => {
      updateActiveBoard((prev) => {
        const dims = BOARD_RATIOS[prev.ratioId];
        const nextItems = updater(prev.items).map((it) => {
          const pos = clampItemToBoardBounds(it, dims.width, dims.height, BOARD_EDGE_PADDING);
          return pos.x === it.x && pos.y === it.y ? it : { ...it, x: pos.x, y: pos.y };
        });
        return { ...prev, items: nextItems };
      }, recordHistory);
    },
    [updateActiveBoard]
  );

  const handleUndo = useCallback(() => {
    dispatch({ type: 'UNDO' });
    setWarpMode(false);
    setFlippedId(null);
  }, []);

  const handleRedo = useCallback(() => {
    dispatch({ type: 'REDO' });
    setWarpMode(false);
    setFlippedId(null);
  }, []);

  const handleUpdateItem = useCallback(
    (id: string, patch: Partial<BoardItem>, commitHistory = true) => {
      const curr = state.items.find((it) => it.id === id);
      // Enforce layer lock globally: only unlocking (`patch.locked === false`) is permitted while locked
      if (curr?.locked && patch.locked !== false) {
        return;
      }
      if (patch.achieved && curr && !curr.achieved) {
        playStampSound(state.soundEnabled);
      }

      const isV2 = state.plannerVersion === 2;
      let effectivePatch: Partial<BoardItem> = patch;
      if (commitHistory && curr) {
        if (isV2) {
          if (patch.goalTitle !== undefined) {
            const cleanTitle = (patch.goalTitle || '').trim();
            if (cleanTitle) {
              const nextGoalState =
                patch.goalState ??
                (curr.goalState === 'active' ? 'active' : ('dream' as const));
              effectivePatch = {
                ...patch,
                goalTitle: cleanTitle,
                goalState: nextGoalState,
              };
            } else {
              effectivePatch = {
                ...patch,
                goalTitle: undefined,
                goalState: 'inspiration',
              };
            }
          }
        } else {
          // Legacy V1 board behavior preserved intact
          if (patch.goalTitle !== undefined) {
            const cleanTitle = (patch.goalTitle || '').trim();
            if (cleanTitle) {
              const resolvedCat: GoalCategory =
                patch.goalCategory || curr.goalCategory || classifyGoalCategory(cleanTitle) || 'growth';
              const resolvedMonth =
                patch.targetMonth || curr.targetMonth || inferTargetMonth(cleanTitle, resolvedCat);
              effectivePatch = {
                ...patch,
                goalTitle: cleanTitle,
                goalCategory: resolvedCat,
                targetMonth: resolvedMonth,
              };
            } else {
              effectivePatch = {
                ...patch,
                goalTitle: undefined,
              };
            }
          } else if (!curr.isSticker && !curr.isSelfPortrait) {
            const textSource =
              typeof patch.caption === 'string'
                ? patch.caption
                : typeof patch.text === 'string'
                ? patch.text
                : '';
            if (textSource.trim() && !curr.goalCategory && !patch.goalCategory) {
              const inferred = inferGoalFromText(textSource, lang);
              if (inferred) {
                effectivePatch = {
                  ...patch,
                  goalTitle: inferred.goalTitle,
                  goalCategory: inferred.goalCategory,
                  targetMonth: curr.targetMonth || inferred.targetMonth,
                };
              }
            }
          }
        }
      }

      const goalSyncNeeded =
        commitHistory &&
        (effectivePatch.goalTitle !== undefined ||
          effectivePatch.goalCategory !== undefined ||
          effectivePatch.targetMonth !== undefined ||
          effectivePatch.goalState !== undefined ||
          effectivePatch.planKind !== undefined ||
          effectivePatch.planTone !== undefined ||
          effectivePatch.achieved !== undefined);

      if (goalSyncNeeded) {
        updateActiveBoard((prev) => {
          const dims = BOARD_RATIOS[prev.ratioId];
          const nextItems = prev.items.map((it) => {
            if (it.id !== id) return it;
            if (it.locked && effectivePatch.locked !== false) return it;
            const merged = { ...it, ...effectivePatch };
            const pos = clampItemToBoardBounds(merged, dims.width, dims.height, BOARD_EDGE_PADDING);
            return pos.x === merged.x && pos.y === merged.y ? merged : { ...merged, x: pos.x, y: pos.y };
          });

          // Handle Seal / Unseal on V2 without wiping manually completed steps
          let baseSteps =
            effectivePatch.goalTitle !== undefined ||
            effectivePatch.goalCategory !== undefined ||
            effectivePatch.targetMonth !== undefined
              ? refreshLinkedStepsForItem(prev.monthlySteps, id, prev.plannerVersion)
              : prev.monthlySteps;

          if (effectivePatch.achieved !== undefined && curr && effectivePatch.achieved !== curr.achieved) {
            const nextAchieved = Boolean(effectivePatch.achieved);
            baseSteps = baseSteps.map((s) => {
              if (s.linkedItemId !== id || s.source !== 'board-target') return s;
              if (nextAchieved) {
                if (s.completed) return s; // Preserve existing manual completion!
                return { ...s, completed: true, autoCompletedBySeal: true };
              }
              // Unsealing: ONLY revert steps that were auto-completed by sealing
              return s.autoCompletedBySeal
                ? { ...s, completed: false, autoCompletedBySeal: undefined }
                : s;
            });
          }

          return {
            ...prev,
            items: nextItems,
            monthlySteps: syncBoardPlan(prev, nextItems, lang, baseSteps),
          };
        }, true);
        return;
      }

      commitItems(
        (prev) =>
          prev.map((it) => {
            if (it.id !== id) return it;
            if (it.locked && effectivePatch.locked !== false) return it;
            return { ...it, ...effectivePatch };
          }),
        commitHistory
      );
    },
    [commitItems, updateActiveBoard, state.items, state.plannerVersion, state.soundEnabled, lang]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedItem || selectedItem.locked) return;
    const targetId = selectedItem.id;
    const targetTitle = selectedItem.goalTitle?.trim();
    const linkedSteps = state.monthlySteps.filter((s) => s.linkedItemId === targetId);
    const preservedLinked = linkedSteps.filter(
      (s) => s.completed || s.source === 'custom' || (s.editedFields && s.editedFields.length > 0)
    );
    const prunedLinkedCount = linkedSteps.length - preservedLinked.length;

    if (targetTitle || linkedSteps.length > 0) {
      updateActiveBoard((prev) => {
        const nextItems = prev.items.filter((it) => it.id !== targetId);
        // Detach preserved manual/completed steps cleanly so zero dangling pointers or silent losses occur
        const detachedSteps = prev.monthlySteps.map((s) => {
          if (s.linkedItemId !== targetId) return s;
          const keep =
            s.completed || s.source === 'custom' || (s.editedFields && s.editedFields.length > 0);
          if (!keep) return s;
          return {
            ...s,
            linkedItemId: undefined,
            detachedGoalTitle: s.detachedGoalTitle || targetTitle,
          };
        });
        return {
          ...prev,
          items: nextItems,
          monthlySteps: syncBoardPlan(prev, nextItems, lang, detachedSteps),
        };
      }, true);

      if (preservedLinked.length > 0) {
        triggerToast(
          lang === 'tr'
            ? `Fotoğraf silindi · Tamamlanan/özel ${preservedLinked.length} adım planında korundu.`
            : `Photo removed · ${preservedLinked.length} completed/custom step(s) kept in your plan.`
        );
      } else if (prunedLinkedCount > 0) {
        triggerToast(
          lang === 'tr'
            ? `Fotoğraf ve bağlı ${prunedLinkedCount} otomatik adım kaldırıldı (Geri Al ile dönebilirsin).`
            : `Photo and ${prunedLinkedCount} auto step(s) removed (use Undo to restore).`
        );
      }
    } else {
      commitItems((prev) => prev.filter((it) => it.id !== targetId), true);
    }
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
  }, [selectedItem, state.monthlySteps, commitItems, updateActiveBoard, lang, triggerToast]);

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedItem) return;
    const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const clone: BoardItem = {
      ...selectedItem,
      id: `dup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x: selectedItem.x + 24,
      y: selectedItem.y + 24,
      zIndex: maxZ + 1,
      locked: false,
      isSelfPortrait: false,
      corners: selectedItem.corners.map((p) => ({ ...p })) as BoardItem['corners'],
    };
    commitItems((prev) => [...prev, clone], true);
    setSelectedId(clone.id);
    setFlippedId(null);
    playPasteSound(state.soundEnabled);
  }, [selectedItem, state.items, state.soundEnabled, commitItems]);

  // Ratio Change with Per-Ratio Layout Memory + Orientation-Aware Reflow (recorded atomically with ratioId so Undo restores BOTH!)
  const handleRatioChange = useCallback(
    (nextRatioId: BoardRatioId) => {
      if (nextRatioId === state.ratioId) return;
      const savedTarget = state.ratioLayouts?.[nextRatioId];
      const willRestore =
        Boolean(savedTarget) && state.items.some((it) => Boolean(savedTarget?.[it.id]));
      updateActiveBoard(
        (prev) => switchBoardRatio(prev, nextRatioId).board,
        state.items.length > 0
      );
      setWarpMode(false);
      setFlippedId(null);
      if (state.items.length > 0) {
        triggerToast(t(lang, willRestore ? 'reflowRestoredToast' : 'reflowToast'));
      }
    },
    [state.ratioId, state.ratioLayouts, state.items, updateActiveBoard, triggerToast, lang]
  );

  // Upload multiple photos via File Picker, Drag & Drop, or Clipboard Paste
  const addUploadedFiles = useCallback(
    async (files: FileList | File[]) => {
      const dims = BOARD_RATIOS[state.ratioId];
      const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (fileArr.length === 0) return;

      const added: BoardItem[] = [];
      let maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
      const topMin = state.ratioId === 'phone' ? 226 : 48;

      for (let i = 0; i < fileArr.length; i++) {
        try {
          const { dataUrl, width, height } = await fileToOptimizedDataUrl(fileArr[i], 1400);
          const baseW = Math.min(280, Math.round(dims.width * (state.ratioId === 'phone' ? 0.42 : 0.28)));
          const aspect = width / Math.max(1, height);
          const itemW = baseW;
          const itemH = Math.max(90, Math.min(360, Math.round(itemW / aspect)));
          const offset = i * 24;
          maxZ += 1;

          added.push({
            id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: 'image',
            x: Math.max(20, Math.round(dims.width / 2 - itemW / 2 + offset - 16)),
            y: Math.max(topMin, Math.round(dims.height / 2 - itemH / 2 + offset - 16)),
            width: itemW,
            height: itemH,
            rotation: +((Math.random() - 0.5) * 6).toFixed(1),
            zIndex: maxZ,
            originalSrc: dataUrl,
            src: dataUrl,
            corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
            decoration: 'tape-top',
            tapeColor: 'cream',
            borderStyle: 'minimal',
            shadow: true,
            ...(state.plannerVersion === 2 ? { goalState: 'inspiration' as const } : {}),
          });
        } catch {
          // Skip invalid image
        }
      }

      if (added.length > 0) {
        const hadNoPhotos = state.items.filter((i) => i.type === 'image' && !i.isSticker).length === 0;
        commitItems(
          (prev) =>
            placeUploadedBatch(
              prev,
              added,
              dims.width,
              dims.height,
              state.ratioId,
              state.showClockSafeZone
            ),
          true
        );
        setSelectedId(added.length === 1 ? added[0].id : null);
        setWarpMode(false);
        setFlippedId(null);
        playPasteSound(state.soundEnabled);
        if (added.length >= 2) {
          if (hadNoPhotos) setAutoLayoutMode('grid');
          triggerToast(
            lang === 'tr'
              ? `${added.length} fotoğraf otomatik dizildi ✨ · “Diz” ile stili değiştirebilirsin`
              : `${added.length} photos auto-arranged ✨ · Tap “Arrange” to switch styles`
          );
        }
      }
    },
    [state.ratioId, state.items, state.soundEnabled, state.showClockSafeZone, state.plannerVersion, lang, commitItems, triggerToast]
  );

  const handleSelectAutoLayout = useCallback(
    (nextMode: AutoLayoutMode) => {
      const dims = BOARD_RATIOS[state.ratioId];
      setAutoLayoutMode(nextMode);
      commitItems(
        (prev) =>
          arrangeBoardImages(prev, dims.width, dims.height, state.ratioId, nextMode, {
            showClockSafeZone: state.showClockSafeZone,
          }),
        true
      );
      setWarpMode(false);
      setFlippedId(null);
      playPasteSound(state.soundEnabled);
      trackFunnelEvent('auto_arrange_used', { mode: nextMode });
      const label = getAutoLayoutLabel(nextMode, lang);
      triggerToast(
        lang === 'tr'
          ? `✦ ${label} uygulandı · Geri almak için Geri Al’a basabilirsin`
          : `✦ ${label} applied · Undo anytime`
      );
    },
    [
      state.ratioId,
      state.showClockSafeZone,
      state.soundEnabled,
      lang,
      commitItems,
      triggerToast,
    ]
  );

  const handleAutoArrange = useCallback(() => {
    const nextMode = nextAutoLayoutMode(autoLayoutMode);
    handleSelectAutoLayout(nextMode);
  }, [autoLayoutMode, handleSelectAutoLayout]);

  const shuffleTickRef = useRef<number>(0);

  const handleShuffleArrange = useCallback(() => {
    const dims = BOARD_RATIOS[state.ratioId];
    // Start in Editorial Collage if user hasn't picked a layout style yet; otherwise shuffle within active style
    const targetMode: AutoLayoutMode = autoLayoutMode ?? 'editorial';
    if (!autoLayoutMode) {
      setAutoLayoutMode(targetMode);
    }
    shuffleTickRef.current += 1;
    const seed = ((Date.now() & 0xffffffff) ^ Math.imul(shuffleTickRef.current, 2654435761)) >>> 0;
    commitItems(
      (prev) =>
        shuffleBoardImages(prev, dims.width, dims.height, state.ratioId, targetMode, {
          showClockSafeZone: state.showClockSafeZone,
          seed,
        }),
      true
    );
    setOnboardingArranged(true);
    setWarpMode(false);
    setFlippedId(null);
    playPasteSound(state.soundEnabled);
    trackFunnelEvent('auto_arrange_used', { mode: targetMode, shuffled: 1 });
    const label = getAutoLayoutLabel(targetMode, lang);
    triggerToast(
      lang === 'tr'
        ? `🔀 Karıştırıldı (${label}) · Beğenmezsen Geri Al’a basabilirsin`
        : `🔀 Shuffled (${label}) · Undo anytime`
    );
  }, [
    state.ratioId,
    state.showClockSafeZone,
    state.soundEnabled,
    autoLayoutMode,
    lang,
    commitItems,
    triggerToast,
  ]);

  const handleAddCustomUrl = useCallback(
    (url: string, aspect: number, title?: string) => {
      const dims = BOARD_RATIOS[state.ratioId];
      const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
      const w = Math.min(260, Math.round(dims.width * (state.ratioId === 'phone' ? 0.42 : 0.24)));
      const h = Math.max(100, Math.min(340, Math.round(w / Math.max(0.3, Math.min(3.5, aspect)))));
      const topSafe = state.ratioId === 'phone' ? 226 : 52;
      const maxX = Math.max(24, dims.width - w - 32);
      const maxY = Math.max(topSafe, dims.height - h - 64);

      const isV2 = state.plannerVersion === 2;
      const inferred = isV2 ? null : inferGoalFromText(title || '', lang);
      const newItem: BoardItem = {
        id: `url-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'image',
        x: Math.round(24 + Math.random() * (maxX - 24)),
        y: Math.round(topSafe + Math.random() * (maxY - topSafe)),
        width: w,
        height: h,
        rotation: +((Math.random() - 0.5) * 6).toFixed(1),
        zIndex: maxZ + 1,
        originalSrc: url,
        src: url,
        corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
        decoration: 'tape-top',
        tapeColor: 'cream',
        borderStyle: 'minimal',
        shadow: true,
        ...(isV2
          ? {
              goalState: 'inspiration' as const,
              ...(title?.trim() ? { caption: title.trim().slice(0, 80) } : {}),
            }
          : inferred
          ? {
              goalTitle: inferred.goalTitle,
              goalCategory: inferred.goalCategory,
              targetMonth: inferred.targetMonth,
            }
          : {}),
      };

      updateActiveBoard((prev) => {
        const clampedPos = clampItemToBoardBounds(newItem, dims.width, dims.height, BOARD_EDGE_PADDING);
        const placed =
          clampedPos.x === newItem.x && clampedPos.y === newItem.y
            ? newItem
            : { ...newItem, x: clampedPos.x, y: clampedPos.y };
        const nextItems = [...prev.items, placed];
        return {
          ...prev,
          items: nextItems,
          monthlySteps:
            prev.plannerVersion === 2 || !inferred
              ? prev.monthlySteps
              : syncBoardPlan(prev, nextItems, lang, prev.monthlySteps),
        };
      }, true);
      setSelectedId(newItem.id);
      playPasteSound(state.soundEnabled);
      triggerToast(lang === 'tr' ? 'Görsel panona eklendi!' : 'Image added to your board!');
    },
    [state.ratioId, state.items, state.plannerVersion, state.soundEnabled, updateActiveBoard, triggerToast, lang]
  );

  const handleAddCustomUrlsBatch = useCallback(
    (entries: { url: string; aspect: number; title?: string }[]) => {
      if (entries.length === 0) return;
      const dims = BOARD_RATIOS[state.ratioId];
      let maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
      const topSafe = state.ratioId === 'phone' ? 226 : 52;
      const hadNoPhotos = state.items.filter((i) => i.type === 'image' && !i.isSticker).length === 0;
      const isV2 = state.plannerVersion === 2;

      const created: BoardItem[] = entries.map((entry, idx) => {
        const w = Math.min(260, Math.round(dims.width * (state.ratioId === 'phone' ? 0.42 : 0.25)));
        const safeAspect = Math.max(0.3, Math.min(3.5, entry.aspect || 0.8));
        const h = Math.max(100, Math.min(340, Math.round(w / safeAspect)));
        maxZ += 1;
        const inferred = isV2 ? null : inferGoalFromText(entry.title || '', lang);
        return {
          id: `pin-batch-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          type: 'image',
          x: Math.max(20, Math.round(dims.width / 2 - w / 2 + idx * 18)),
          y: Math.max(topSafe, Math.round(dims.height / 2 - h / 2 + idx * 18)),
          width: w,
          height: h,
          rotation: +((Math.random() - 0.5) * 6).toFixed(1),
          zIndex: maxZ,
          originalSrc: entry.url,
          src: entry.url,
          corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
          decoration: 'tape-top',
          tapeColor: 'cream',
          borderStyle: 'minimal',
          shadow: true,
          ...(isV2
            ? {
                goalState: 'inspiration' as const,
                ...(entry.title?.trim() ? { caption: entry.title.trim().slice(0, 80) } : {}),
              }
            : inferred
            ? {
                goalTitle: inferred.goalTitle,
                goalCategory: inferred.goalCategory,
                targetMonth: inferred.targetMonth,
              }
            : {}),
        };
      });

      updateActiveBoard((prev) => {
        const placedItems = placeUploadedBatch(
          prev.items,
          created,
          dims.width,
          dims.height,
          prev.ratioId,
          prev.showClockSafeZone
        ).map((it) => {
          const pos = clampItemToBoardBounds(it, dims.width, dims.height, BOARD_EDGE_PADDING);
          return pos.x === it.x && pos.y === it.y ? it : { ...it, x: pos.x, y: pos.y };
        });

        const hasAnyInferred = !isV2 && created.some((c) => Boolean(c.goalTitle && c.goalCategory));
        return {
          ...prev,
          items: placedItems,
          monthlySteps: hasAnyInferred
            ? syncBoardPlan(prev, placedItems, lang, prev.monthlySteps)
            : prev.monthlySteps,
        };
      }, true);

      setSelectedId(created.length === 1 ? created[0].id : null);
      setWarpMode(false);
      setFlippedId(null);
      if (created.length >= 2 && hadNoPhotos) setAutoLayoutMode('grid');
      playPasteSound(state.soundEnabled);
      trackFunnelEvent('pinterest_batch_added', { count: created.length });
      triggerToast(
        created.length > 1
          ? lang === 'tr'
            ? `Pinterest’ten ${created.length} fotoğraf kolaj olarak eklendi ✨`
            : `${created.length} Pinterest photos added as a collage ✨`
          : lang === 'tr'
          ? 'Pinterest fotoğrafı panona eklendi!'
          : 'Pinterest photo added to your board!'
      );
    },
    [state.ratioId, state.items, state.soundEnabled, state.plannerVersion, updateActiveBoard, triggerToast, lang]
  );

  const handleNudgeSelected = useCallback(
    (dx: number, dy: number) => {
      if (!selectedItem || selectedItem.locked) return;
      handleUpdateItem(
        selectedItem.id,
        { x: Math.round(selectedItem.x + dx), y: Math.round(selectedItem.y + dy) },
        true
      );
    },
    [selectedItem, handleUpdateItem]
  );

  const handleLiveOpacityChange = useCallback(
    (opacity: number) => {
      if (!selectedItem || selectedItem.locked) return;
      const clamped = Math.max(0.15, Math.min(1, +opacity.toFixed(2)));
      handleUpdateItem(selectedItem.id, { opacity: clamped >= 0.995 ? undefined : clamped }, false);
    },
    [selectedItem, handleUpdateItem]
  );

  const handleCommitOpacity = useCallback(
    (nextOpacity: number, startOpacity?: number) => {
      if (!selectedItem || selectedItem.locked) return;
      const targetId = selectedItem.id;
      const clamped = Math.max(0.15, Math.min(1, +nextOpacity.toFixed(2)));
      const normalized = clamped >= 0.995 ? undefined : clamped;
      const startNorm =
        startOpacity !== undefined
          ? Math.max(0.15, Math.min(1, +startOpacity.toFixed(2)))
          : selectedItem.opacity ?? 1;

      if (Math.abs(clamped - startNorm) < 0.005) {
        handleUpdateItem(targetId, { opacity: normalized }, false);
        return;
      }

      const baselineOpacity = startNorm >= 0.995 ? undefined : startNorm;
      const baselineItems = state.items.map((it) =>
        it.id === targetId ? { ...it, opacity: baselineOpacity } : it
      );

      updateActiveBoard(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id === targetId && !it.locked ? { ...it, opacity: normalized } : it
          ),
        }),
        true,
        baselineItems
      );
    },
    [selectedItem, state.items, handleUpdateItem, updateActiveBoard]
  );

  const handleSetSelectedAsBackground = useCallback(() => {
    if (!selectedItem || selectedItem.type !== 'image' || selectedItem.isSticker || selectedItem.locked) {
      return;
    }
    const bgSrc = selectedItem.originalSrc || selectedItem.src;
    if (!bgSrc) return;
    updateActiveBoard((prev) => ({ ...prev, customBgImage: bgSrc }), true);
    playPasteSound(state.soundEnabled);
    triggerToast(
      lang === 'tr'
        ? 'Fotoğraf pano arka planı yapıldı! ✨'
        : 'Photo set as board background! ✨'
    );
  }, [selectedItem, state.soundEnabled, updateActiveBoard, triggerToast, lang]);

  const handleAcceptSharedLayout = useCallback(async () => {
    if (!pendingSharedLayout) return;
    const payload = pendingSharedLayout;
    const { materializeSharedLayoutItems } = await import('./utils/shareLayout');

    const stickerMap = new Map(EDITORIAL_STICKERS.map((s) => [s.id, s]));
    const items = materializeSharedLayoutItems(
      payload,
      lang,
      import.meta.env.BASE_URL,
      (sid, currentLang) => {
        const found = stickerMap.get(sid);
        return found ? getStickerDataUrl(found, currentLang) : null;
      }
    );

    const base = createBoard(lang, {
      title: payload.t,
      ratioId: payload.rt,
      withSample: false,
    });
    const nextBoard: BoardState = {
      ...base,
      periodLabel: payload.pl,
      themeId: payload.th,
      boardFilter: payload.bf || 'none',
      personalMantra: payload.mn,
      items,
      monthlySteps: [],
    };

    dispatch({ type: 'CREATE_BOARD', board: nextBoard });
    setActiveTab('studio');
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
    closeSharedLayout();
    playPasteSound(state.soundEnabled);
    trackFunnelEvent('layout_link_imported', { items: items.length });
    triggerToast(
      lang === 'tr'
        ? `“${payload.t}” düzeni yeni panona eklendi! ✨`
        : `“${payload.t}” layout loaded into your new board! ✨`
    );
  }, [pendingSharedLayout, lang, closeSharedLayout, state.soundEnabled, triggerToast]);

  const anyModalOpen =
    showGallery ||
    showGuidedBuilder ||
    showBoardsModal ||
    showAccountModal ||
    showMindMovie ||
    showGuide ||
    showRitual ||
    showFeedback ||
    showInstallModal ||
    Boolean(legalTab) ||
    Boolean(pendingSharedLayout) ||
    Boolean(proWaitlistSource) ||
    showCutout ||
    showSelfFinale ||
    showGoalModal ||
    showAddText ||
    showExport ||
    Boolean(journeyCampaignId);

  // House of Dreams first visit: show the full house (with its countdown) once, then only the compact card.
  // Stored per device, independent of campaign progress and board data.
  const [journeyIntroSeen, setJourneyIntroSeen] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && hasMark(window.localStorage, JOURNEY_INTRO_SEEN_KEY, NEWYEAR_2027.id);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (journeyCampaignId !== NEWYEAR_2027.id || journeyIntroSeen) return;
    try {
      markOnce(window.localStorage, JOURNEY_INTRO_SEEN_KEY, NEWYEAR_2027.id);
    } catch {
      // Storage unavailable: still avoid re-opening in this session
    }
    setJourneyIntroSeen(true);
  }, [journeyCampaignId, journeyIntroSeen]);
  const journeyAutoIntroPhase = getCampaignPhase(NEWYEAR_2027, getJourneyNow());
  const journeyAutoIntroEligible =
    hydrated &&
    !storageLoadError &&
    !journeyIntroSeen &&
    !journeyEntryDismissed &&
    !tourActive &&
    activeTab === 'studio' &&
    !focusMode &&
    !anyModalOpen &&
    (journeyAutoIntroPhase === 'intro' || journeyAutoIntroPhase === 'active');
  useEffect(() => {
    if (!journeyAutoIntroEligible) return;
    const id = window.setTimeout(() => setJourneyCampaignId(NEWYEAR_2027.id), 900);
    return () => window.clearTimeout(id);
  }, [journeyAutoIntroEligible]);

  // Register global keyboard + clipboard listeners ONCE using latest-handlers ref (zero 60fps thrashing!)
  const shortcutHandlersRef = useRef({
    activeTab,
    anyModalOpen,
    lang,
    selectedId,
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleNudgeSelected,
    addUploadedFiles,
    handleAddCustomUrlRef: handleAddCustomUrl,
    triggerToast,
    closeLegal,
    closeFeedback,
    closeInstallModal,
    closeSharedLayout,
  });
  useEffect(() => {
    shortcutHandlersRef.current = {
      activeTab,
      anyModalOpen,
      lang,
      selectedId,
      handleUndo,
      handleRedo,
      handleDuplicateSelected,
      handleDeleteSelected,
      handleNudgeSelected,
      addUploadedFiles,
      handleAddCustomUrlRef: handleAddCustomUrl,
      triggerToast,
      closeLegal,
      closeFeedback,
      closeInstallModal,
      closeSharedLayout,
    };
  }, [
    activeTab,
    anyModalOpen,
    lang,
    selectedId,
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleNudgeSelected,
    addUploadedFiles,
    handleAddCustomUrl,
    triggerToast,
    closeLegal,
    closeFeedback,
    closeInstallModal,
    closeSharedLayout,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('.mine-moment[open]')) return;
      const h = shortcutHandlersRef.current;
      if (e.key === 'Escape') {
        setFocusMode(false);
        setWarpMode(false);
        setFlippedId(null);
        setSelectedId(null);
        setShowGallery(false);
        setShowGuidedBuilder(false);
        setReplacingItemId(null);
        setShowBoardsModal(false);
        setShowMindMovie(false);
        setShowGuide(false);
        setShowRitual(false);
        h.closeFeedback();
        h.closeInstallModal();
        h.closeLegal();
        h.closeSharedLayout();
        setProWaitlistSource(null);
        setShowCutout(false);
        setShowSelfFinale(false);
        setShowGoalModal(false);
        setShowAddText(false);
        setShowExport(false);
        return;
      }

      if (h.anyModalOpen) return;

      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (typing) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && h.activeTab === 'studio') {
        e.preventDefault();
        if (e.shiftKey) h.handleRedo();
        else h.handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && h.activeTab === 'studio') {
        e.preventDefault();
        h.handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && h.selectedId && h.activeTab === 'studio') {
        e.preventDefault();
        h.handleDuplicateSelected();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && h.selectedId && h.activeTab === 'studio') {
        e.preventDefault();
        h.handleDeleteSelected();
      } else if (
        h.selectedId &&
        h.activeTab === 'studio' &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 12 : 4;
        if (e.key === 'ArrowLeft') h.handleNudgeSelected(-step, 0);
        else if (e.key === 'ArrowRight') h.handleNudgeSelected(step, 0);
        else if (e.key === 'ArrowUp') h.handleNudgeSelected(0, -step);
        else if (e.key === 'ArrowDown') h.handleNudgeSelected(0, step);
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      const h = shortcutHandlersRef.current;
      if (h.activeTab !== 'studio' || h.anyModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const items = e.clipboardData?.items;
      if (items) {
        const files: File[] = [];
        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            const f = item.getAsFile();
            if (f) files.push(f);
          }
        }
        if (files.length > 0) {
          e.preventDefault();
          h.addUploadedFiles(files);
          return;
        }
      }

      // Direct Ctrl+V Pinterest Pin / Board link support straight on the Studio canvas
      const pastedText = e.clipboardData?.getData('text/plain')?.trim() || '';
      if (pastedText && /(?:pinterest\.|pin\.it\/|pinimg\.com\/)/i.test(pastedText)) {
        e.preventDefault();
        import('./utils/pinterest')
          .then(async ({ parsePinterestUrl, fetchPinterestTarget }) => {
            const parsed = parsePinterestUrl(pastedText);
            if (!parsed) return;
            if (parsed.kind === 'board' || parsed.kind === 'user') {
              setPendingPinterestUrl(pastedText);
              setShowGallery(true);
              return;
            }
            h.triggerToast(
              h.lang === 'tr' ? 'Pinterest görseli çekiliyor...' : 'Fetching Pinterest image...'
            );
            const result = await fetchPinterestTarget(parsed);
            const first = result.pins[0];
            if (!first) return;
            let img: HTMLImageElement;
            try {
              img = await loadImage(first.fullUrl);
            } catch {
              img = await loadImage(first.fallbackUrl);
            }
            const encoded = imageElementToOptimizedDataUrl(img, 1280, false);
            shortcutHandlersRef.current.handleAddCustomUrlRef(
              encoded.dataUrl,
              encoded.aspect,
              first.title || undefined
            );
          })
          .catch(() => {
            setPendingPinterestUrl(pastedText);
            setShowGallery(true);
          });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, []);

  // Add from 120-Photo Curated Inspiration Library
  const handleAddInspirationPhoto = (photo: InspirationPhoto, measuredAspect?: number) => {
    const dims = BOARD_RATIOS[state.ratioId];
    const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const aspect = measuredAspect && measuredAspect > 0.25 && measuredAspect < 4 ? measuredAspect : photo.aspect;
    const w = Math.min(256, Math.round(dims.width * (state.ratioId === 'phone' ? 0.4 : 0.24)));
    const h = Math.max(100, Math.min(340, Math.round(w / aspect)));
    const topSafe = state.ratioId === 'phone' ? 226 : 44;
    const maxX = Math.max(24, dims.width - w - 32);
    const maxY = Math.max(topSafe, dims.height - h - 64);

    const isV2 = state.plannerVersion === 2;
    const newItemId = `insp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newItem: BoardItem = {
      id: newItemId,
      type: 'image',
      x: Math.round(24 + Math.random() * (maxX - 24)),
      y: Math.round(topSafe + Math.random() * (maxY - topSafe)),
      width: w,
      height: h,
      rotation: +((Math.random() - 0.5) * 7).toFixed(1),
      zIndex: maxZ + 1,
      originalSrc: photo.src,
      src: photo.src,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'tape-top',
      tapeColor: 'cream',
      borderStyle: 'minimal',
      shadow: true,
      ...(isV2
        ? { goalState: 'inspiration' as const }
        : {
            goalTitle: lang === 'tr' ? photo.titleTr : photo.titleEn,
            goalCategory: photo.category,
            targetMonth: photo.targetMonth,
          }),
    };

    updateActiveBoard((prev) => {
      const nextItems = [...prev.items, newItem];
      return {
        ...prev,
        items: nextItems,
        monthlySteps:
          prev.plannerVersion === 2
            ? prev.monthlySteps
            : syncBoardPlan(prev, nextItems, lang, prev.monthlySteps),
      };
    }, true);
    setSelectedId(newItemId);
    playPasteSound(state.soundEnabled);

    if (!measuredAspect) {
      loadImage(photo.src)
        .then((img) => {
          const natAspect = (img.naturalWidth || img.width) / Math.max(1, img.naturalHeight || img.height);
          if (natAspect > 0.25 && natAspect < 4) {
            const refinedH = Math.max(100, Math.min(340, Math.round(w / natAspect)));
            updateActiveBoard((prev) => ({
              ...prev,
              items: prev.items.map((it) => (it.id === newItemId ? { ...it, height: refinedH } : it)),
            }));
          }
        })
        .catch(() => {});
    }
  };

  // Batch add multi-selected curated photos as a balanced collage via placeUploadedBatch
  const handleAddInspirationPhotosBatch = (
    entries: { photo: InspirationPhoto; naturalAspect?: number }[]
  ) => {
    if (entries.length === 0) return;
    if (entries.length === 1) {
      handleAddInspirationPhoto(entries[0].photo, entries[0].naturalAspect);
      return;
    }

    const dims = BOARD_RATIOS[state.ratioId];
    let maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const topSafe = state.ratioId === 'phone' ? 226 : 52;
    const hadNoPhotos = state.items.filter((i) => i.type === 'image' && !i.isSticker).length === 0;
    const isV2 = state.plannerVersion === 2;

    const created: BoardItem[] = entries.map(({ photo, naturalAspect }, idx) => {
      const safeAspect =
        naturalAspect && naturalAspect > 0.25 && naturalAspect < 4
          ? naturalAspect
          : photo.aspect || 0.8;
      const w = Math.min(256, Math.round(dims.width * (state.ratioId === 'phone' ? 0.42 : 0.24)));
      const h = Math.max(100, Math.min(340, Math.round(w / safeAspect)));
      maxZ += 1;
      return {
        id: `insp-batch-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        type: 'image',
        x: Math.max(20, Math.round(dims.width / 2 - w / 2 + idx * 14)),
        y: Math.max(topSafe, Math.round(dims.height / 2 - h / 2 + idx * 14)),
        width: w,
        height: h,
        rotation: +((Math.random() - 0.5) * 6).toFixed(1),
        zIndex: maxZ,
        originalSrc: photo.src,
        src: photo.src,
        corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
        decoration: 'tape-top',
        tapeColor: 'cream',
        borderStyle: 'minimal',
        shadow: true,
        ...(isV2
          ? { goalState: 'inspiration' as const }
          : {
              goalTitle: lang === 'tr' ? photo.titleTr : photo.titleEn,
              goalCategory: photo.category,
              targetMonth: photo.targetMonth,
            }),
      };
    });

    updateActiveBoard((prev) => {
      const placedItems = placeUploadedBatch(
        prev.items,
        created,
        dims.width,
        dims.height,
        prev.ratioId,
        prev.showClockSafeZone
      ).map((it) => {
        const pos = clampItemToBoardBounds(it, dims.width, dims.height, BOARD_EDGE_PADDING);
        return pos.x === it.x && pos.y === it.y ? it : { ...it, x: pos.x, y: pos.y };
      });
      return {
        ...prev,
        items: placedItems,
        monthlySteps:
          prev.plannerVersion === 2
            ? prev.monthlySteps
            : syncBoardPlan(prev, placedItems, lang, prev.monthlySteps),
      };
    }, true);

    setSelectedId(null);
    setWarpMode(false);
    setFlippedId(null);
    if (hadNoPhotos) setAutoLayoutMode('grid');
    playPasteSound(state.soundEnabled);
    trackFunnelEvent('gallery_batch_added', { count: created.length });
    triggerToast(
      lang === 'tr'
        ? `${created.length} fotoğraf kolaj olarak eklendi ✨ · “Diz” ile stili değiştirebilirsin`
        : `${created.length} photos added as a collage ✨ · Tap “Arrange” to switch styles`
    );
  };

  // Layout-preserving 1-click Replace Photo (keeps x, y, width, height, rotation, border, tape, corners & existing goal!)
  const handleReplaceItemPhotoFromGallery = (photo: InspirationPhoto) => {
    const targetId = replacingItemId || selectedId;
    if (!targetId) return;
    const target = state.items.find((i) => i.id === targetId);
    if (!target || target.type !== 'image' || target.locked) return;

    updateActiveBoard((prev) => {
      const isV2 = prev.plannerVersion === 2;
      const nextItems = prev.items.map((it) => {
        if (it.id !== targetId || it.locked) return it;
        const keepExistingGoal = Boolean(it.goalTitle?.trim());
        return {
          ...it,
          src: photo.src,
          originalSrc: photo.src,
          appliedShape: undefined,
          ...(isV2
            ? {}
            : {
                goalTitle: keepExistingGoal ? it.goalTitle : lang === 'tr' ? photo.titleTr : photo.titleEn,
                goalCategory: keepExistingGoal ? it.goalCategory : photo.category,
                targetMonth: keepExistingGoal ? it.targetMonth : photo.targetMonth,
              }),
        };
      });
      return {
        ...prev,
        items: nextItems,
        monthlySteps:
          prev.plannerVersion === 2
            ? prev.monthlySteps
            : syncBoardPlan(prev, nextItems, lang, prev.monthlySteps),
      };
    }, true);

    setReplacingItemId(null);
    playPasteSound(state.soundEnabled);
    triggerToast(
      lang === 'tr'
        ? 'Fotoğraf değiştirildi ✓ Konumun ve çerçeven korundu.'
        : 'Photo replaced ✓ Your layout and frame stayed intact.'
    );
  };

  const handleReplaceItemPhotoFromFile = async (file: File) => {
    const targetId = replacingItemId || selectedId;
    if (!targetId) return;
    const target = state.items.find((i) => i.id === targetId);
    if (!target || target.type !== 'image' || target.locked) return;
    try {
      const { dataUrl } = await fileToOptimizedDataUrl(file, 1400);
      handleUpdateItem(
        targetId,
        {
          src: dataUrl,
          originalSrc: dataUrl,
          appliedShape: undefined,
        },
        true
      );
      setReplacingItemId(null);
      playPasteSound(state.soundEnabled);
      triggerToast(
        lang === 'tr'
          ? 'Fotoğraf değiştirildi ✓ Konumun ve çerçeven korundu.'
          : 'Photo replaced ✓ Your layout and frame stayed intact.'
      );
    } catch {
      setReplacingItemId(null);
    }
  };

  // Optional 2-step Guided Board Builder completion (zero AI cost, instant balanced collage!)
  const handleCompleteGuidedBuilder = (payload: {
    photos: InspirationPhoto[];
    layoutMode: AutoLayoutMode;
    boardTitle?: string;
    periodLabel?: string;
  }) => {
    if (payload.photos.length === 0) return;
    const dims = BOARD_RATIOS[state.ratioId];
    const topSafe = state.ratioId === 'phone' ? 226 : 52;
    const isV2 = state.plannerVersion === 2;
    const rawItems: BoardItem[] = payload.photos.map((photo, idx) => {
      const safeAspect = photo.aspect > 0.25 && photo.aspect < 4 ? photo.aspect : 0.8;
      const w = Math.min(260, Math.round(dims.width * (state.ratioId === 'phone' ? 0.42 : 0.24)));
      const h = Math.max(100, Math.min(340, Math.round(w / safeAspect)));
      return {
        id: `guided-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        type: 'image',
        x: Math.max(20, Math.round(dims.width / 2 - w / 2)),
        y: Math.min(dims.height - h - 12, Math.max(topSafe, Math.round(dims.height / 2 - h / 2))),
        width: w,
        height: h,
        rotation: 0,
        zIndex: idx + 1,
        originalSrc: photo.src,
        src: photo.src,
        corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
        decoration: 'tape-top',
        tapeColor: 'cream',
        borderStyle: 'minimal',
        shadow: true,
        ...(isV2
          ? { goalState: 'inspiration' as const }
          : {
              goalTitle: lang === 'tr' ? photo.titleTr : photo.titleEn,
              goalCategory: photo.category,
              targetMonth: photo.targetMonth,
            }),
      };
    });

    const arranged = arrangeBoardImages(
      rawItems,
      dims.width,
      dims.height,
      state.ratioId,
      payload.layoutMode,
      { showClockSafeZone: state.showClockSafeZone }
    );

    updateActiveBoard((prev) => ({
      ...prev,
      title: payload.boardTitle || prev.title,
      periodLabel: payload.periodLabel || prev.periodLabel,
      items: arranged,
      ratioLayouts: undefined,
      monthlySteps:
        prev.plannerVersion === 2
          ? prev.monthlySteps
          : syncBoardPlan(prev, arranged, lang, prev.monthlySteps),
    }), true);

    setAutoLayoutMode(payload.layoutMode);
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
    setShowGuidedBuilder(false);
    playSealChime(state.soundEnabled);
    if (!boardStartedTrackedRef.current) {
      boardStartedTrackedRef.current = true;
      trackFunnelEvent('board_started');
    }
    trackFunnelEvent('guided_board_created', {
      count: arranged.length,
      mode: payload.layoutMode,
    });
    if (onboardingDismissed) {
      triggerToast(
        lang === 'tr'
          ? `Panon ${arranged.length} fotoğrafla hazır ✨ İstediğini değiştirebilir veya sürükleyebilirsin.`
          : `Your board is ready with ${arranged.length} visuals ✨ Drag, swap, or export anytime.`
      );
    }
  };

  // Add from 18 Minimalist Editorial Stickers
  const handleAddSticker = (sticker: EditorialSticker, dataUrl: string) => {
    const dims = BOARD_RATIOS[state.ratioId];
    const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const baseW = state.ratioId === 'phone' ? 112 : 138;
    const w = Math.round(baseW * Math.min(1.35, Math.max(0.85, sticker.aspect * 0.85)));
    const h = Math.max(64, Math.round(w / Math.max(0.4, sticker.aspect)));
    const topSafe = state.ratioId === 'phone' ? 226 : 60;

    const newItem: BoardItem = {
      id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      type: 'image',
      x: Math.round(dims.width * 0.35 + (Math.random() - 0.5) * 140),
      y: Math.max(topSafe, Math.round(dims.height * 0.4 + (Math.random() - 0.5) * 140)),
      width: w,
      height: h,
      rotation: +((Math.random() - 0.5) * 14).toFixed(1),
      zIndex: maxZ + 2,
      originalSrc: dataUrl,
      src: dataUrl,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'none',
      borderStyle: 'none',
      shadow: true,
      isSticker: true,
      stickerId: sticker.id,
    };

    commitItems((prev) => [...prev, newItem], true);
    setSelectedId(newItem.id);
    playPasteSound(state.soundEnabled);
  };

  const handleLoadFullSampleBoard = () => {
    const dims = BOARD_RATIOS[state.ratioId];
    const preset = buildSampleBoardItems(dims.width, dims.height, lang);
    updateActiveBoard(
      (prev) => {
        const nextItems =
          prev.plannerVersion === 2
            ? preset.map((it) => ({
                ...it,
                goalState: it.goalTitle?.trim() ? ('dream' as const) : ('inspiration' as const),
              }))
            : preset;
        return {
          ...prev,
          items: nextItems,
          ratioLayouts: undefined,
          monthlySteps:
            prev.plannerVersion === 2
              ? prev.monthlySteps
              : syncBoardPlan(prev, nextItems, lang, prev.monthlySteps),
        };
      },
      true
    );
    setSelectedId(preset[1]?.id || null);
    setFlippedId(null);
    setShowGallery(false);
    playPasteSound(state.soundEnabled);
  };

  const handleAddTextItem = (payload: {
    text: string;
    fontFamily: NonNullable<BoardItem['fontFamily']>;
    textBg: NonNullable<BoardItem['textBg']>;
    textBgColor?: string;
    textBgOpacity?: number;
    textColor?: string;
    fontSize?: number;
  }) => {
    const dims = BOARD_RATIOS[state.ratioId];
    const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const w = Math.min(280, dims.width - 60);
    const topSafe = state.ratioId === 'phone' ? 228 : 60;
    const fontSize = payload.fontSize ?? (payload.fontFamily === 'handwriting' ? 32 : 26);
    const h = Math.max(76, Math.min(dims.height - 24, noteMinHeight({...payload, width:w, fontSize})));
    const isV2 = state.plannerVersion === 2;
    const inferred = isV2 ? null : inferGoalFromText(payload.text, lang);

    const newItem: BoardItem = {
      id: `txt-${Date.now()}`,
      type: 'text',
      x: Math.round(dims.width / 2 - w / 2),
      y: Math.max(topSafe, Math.round(dims.height / 2 - h / 2)),
      width: w,
      height: h,
      rotation: 0,
      zIndex: maxZ + 1,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'none',
      borderStyle: 'none',
      shadow: false,
      text: payload.text,
      fontFamily: payload.fontFamily,
      textBg: payload.textBg,
      textBgOpacity: payload.textBgOpacity,
      textBgColor: payload.textBgColor,
      textColor: payload.textColor,
      fontSize,
      ...(isV2
        ? { goalState: 'inspiration' as const }
        : {
            goalTitle: inferred?.goalTitle,
            goalCategory: inferred?.goalCategory || 'growth',
            targetMonth: inferred?.targetMonth || 1,
          }),
    };

    updateActiveBoard((prev) => {
      const nextItems = [...prev.items, newItem];
      return {
        ...prev,
        items: nextItems,
        monthlySteps:
          prev.plannerVersion === 2 || !inferred
            ? prev.monthlySteps
            : syncBoardPlan(prev, nextItems, lang, prev.monthlySteps),
      };
    }, true);
    setSelectedId(newItem.id);
    setShowAddText(false);
    playPasteSound(state.soundEnabled);
  };

  const handleApplyCutout = (result: {
    dataUrl: string;
    aspect: number;
    caption?: string;
    borderStyle?: BoardItem['borderStyle'];
    appliedShape?: BoardItem['appliedShape'];
    resetOriginal?: boolean;
  }) => {
    if (!selectedItem || selectedItem.locked) return;
    const preservedOriginalSrc = selectedItem.originalSrc || selectedItem.src;
    const isReset = Boolean(result.resetOriginal && preservedOriginalSrc);
    const dims = BOARD_RATIOS[state.ratioId];

    // Area-preserving centered resize so switching Circle <-> Arch <-> Heart <-> Original never shrinks or explodes
    const oldArea = Math.max(84 * 84, selectedItem.width * selectedItem.height);
    const safeAspect = Math.max(0.32, Math.min(2.6, result.aspect || 1));
    const maxW = Math.round(dims.width * 0.78);
    const maxH = Math.round(dims.height * 0.78);
    let nextW = Math.round(Math.sqrt(oldArea * safeAspect));
    let nextH = Math.round(nextW / safeAspect);
    if (nextW > maxW) {
      nextW = maxW;
      nextH = Math.round(nextW / safeAspect);
    }
    if (nextH > maxH) {
      nextH = maxH;
      nextW = Math.round(nextH * safeAspect);
    }
    nextW = Math.max(72, nextW);
    nextH = Math.max(64, nextH);

    const oldVisualH =
      selectedItem.borderStyle === 'polaroid' ? selectedItem.height + 40 : selectedItem.height;
    const cx = selectedItem.x + selectedItem.width / 2;
    const cy = selectedItem.y + oldVisualH / 2;
    const nextBorder = result.borderStyle ?? (isReset ? 'minimal' : 'none');
    const nextVisualH = nextBorder === 'polaroid' ? nextH + 40 : nextH;
    const rawX = Math.round(cx - nextW / 2);
    const rawY = Math.round(cy - nextVisualH / 2);
    const clamped = clampItemToBoardBounds(
      {
        ...selectedItem,
        x: rawX,
        y: rawY,
        width: nextW,
        height: nextH,
        borderStyle: nextBorder,
      },
      dims.width,
      dims.height
    );

    handleUpdateItem(
      selectedItem.id,
      {
        x: clamped.x,
        y: clamped.y,
        width: nextW,
        height: nextH,
        src: isReset ? preservedOriginalSrc : result.dataUrl,
        originalSrc: preservedOriginalSrc,
        caption: result.caption,
        borderStyle: nextBorder,
        clipShape: undefined,
        appliedShape: isReset ? undefined : result.appliedShape,
        decoration: isReset ? selectedItem.decoration : 'none',
        corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      },
      true
    );
    setShowCutout(false);
  };

  const handleCompleteSelfFinale = (payload: {
    originalSrc: string;
    processedSrc: string;
    aspect: number;
    warmHarmony: boolean;
    mantra: string;
  }) => {
    const dims = BOARD_RATIOS[state.ratioId];
    const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const w = Math.round(dims.width * (state.ratioId === 'phone' ? 0.42 : 0.24));
    const h = Math.round(w / Math.max(0.35, payload.aspect));
    const topSafe = state.ratioId === 'phone' ? 226 : 40;

    const isV2 = state.plannerVersion === 2;
    const selfItem: BoardItem = {
      id: `self-${Date.now()}`,
      type: 'image',
      x: Math.round(dims.width / 2 - w / 2),
      y: Math.max(topSafe, Math.round(dims.height / 2 - h / 2)),
      width: w,
      height: h,
      rotation: 0,
      zIndex: maxZ + 5,
      originalSrc: payload.originalSrc,
      src: payload.processedSrc,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'none',
      borderStyle: 'none',
      shadow: true,
      isSelfPortrait: true,
      warmHarmony: payload.warmHarmony,
      ...(isV2
        ? { goalState: 'inspiration' as const }
        : {
            goalTitle: lang === 'tr' ? 'Benim Portrem' : 'My Portrait',
            goalCategory: 'growth' as const,
            targetMonth: 12,
          }),
    };

    updateActiveBoard((prev) => {
      const filtered = prev.items.filter((i) => !i.isSelfPortrait);
      const nextItems = [...filtered, selfItem];
      return {
        ...prev,
        items: nextItems,
        personalMantra: payload.mantra || prev.personalMantra,
        sealedAt: new Date().toISOString(),
        monthlySteps:
          prev.plannerVersion === 2
            ? prev.monthlySteps
            : syncBoardPlan(prev, nextItems, lang, prev.monthlySteps),
      };
    }, true);

    setSelectedId(selfItem.id);
    setShowSelfFinale(false);
    playSealChime(state.soundEnabled);
    trackFunnelEvent('self_sealed');
    triggerToast(t(lang, 'sealedBadge'));
  };

  // Normalized sequential 1..N layer swap (fixes 0-lock and zIndex collision bugs)
  const handleMoveItemLayer = useCallback(
    (targetId: string, dir: 'up' | 'down') => {
      const target = state.items.find((i) => i.id === targetId);
      if (!target || target.locked) return;
      setPeekRealDepthId(targetId);
      commitItems((prev) => {
        const ordered = [...prev].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
        const idx = ordered.findIndex((i) => i.id === targetId);
        if (idx === -1) return prev;
        const swapIdx = dir === 'up' ? idx + 1 : idx - 1;
        if (swapIdx < 0 || swapIdx >= ordered.length) return prev;
        const temp = ordered[idx];
        ordered[idx] = ordered[swapIdx];
        ordered[swapIdx] = temp;
        const zMap = new Map<string, number>();
        ordered.forEach((it, index) => zMap.set(it.id, index + 1));
        return prev.map((it) => ({ ...it, zIndex: zMap.get(it.id) ?? it.zIndex }));
      }, true);
    },
    [state.items, commitItems]
  );

  const handleMoveLayer = (dir: 'up' | 'down') => {
    if (!selectedItem || selectedItem.locked) return;
    handleMoveItemLayer(selectedItem.id, dir);
  };

  const handleSaveGoalNote = (patch: Partial<BoardItem>) => {
    if (!selectedItem || selectedItem.locked) return;
    if (patch.achieved && !selectedItem.achieved) {
      playStampSound(state.soundEnabled);
    }
    const targetId = selectedItem.id;
    updateActiveBoard((prev) => {
      const nextItems = prev.items.map((it) =>
        it.id === targetId && !it.locked ? { ...it, ...patch } : it
      );
      let baseSteps = refreshLinkedStepsForItem(prev.monthlySteps, targetId, prev.plannerVersion);
      if (patch.achieved !== undefined && patch.achieved !== selectedItem.achieved) {
        const nextAchieved = Boolean(patch.achieved);
        baseSteps = baseSteps.map((s) => {
          if (s.linkedItemId !== targetId || s.source !== 'board-target') return s;
          if (nextAchieved) {
            return s.completed ? s : { ...s, completed: true, autoCompletedBySeal: true };
          }
          return s.autoCompletedBySeal
            ? { ...s, completed: false, autoCompletedBySeal: undefined }
            : s;
        });
      }
      return {
        ...prev,
        items: nextItems,
        monthlySteps: syncBoardPlan(prev, nextItems, lang, baseSteps),
      };
    }, true);
    setShowGoalModal(false);
  };

  const handleToggleBoardItemAchieved = (itemId: string) => {
    const target = state.items.find((i) => i.id === itemId);
    if (!target || target.locked) return;
    const nextAchieved = !target.achieved;
    if (nextAchieved) playStampSound(state.soundEnabled);
    updateActiveBoard((prev) => {
      const nextItems = prev.items.map((it) =>
        it.id === itemId && !it.locked ? { ...it, achieved: nextAchieved } : it
      );
      const nextSteps = prev.monthlySteps.map((s) => {
        const isTargetStep = s.linkedItemId === itemId && s.source === 'board-target';
        const isLegacyTargetId = s.id === `board-target-${itemId}`;
        if (!isTargetStep && !isLegacyTargetId) return s;
        if (nextAchieved) {
          // Never overwrite an already manually completed step's autoCompletedBySeal flag
          return s.completed ? s : { ...s, completed: true, autoCompletedBySeal: true };
        }
        // Unsealing: only undo steps that were auto-completed by sealing (preserve manual completion!)
        if (prev.plannerVersion === 2) {
          return s.autoCompletedBySeal
            ? { ...s, completed: false, autoCompletedBySeal: undefined }
            : s;
        }
        return { ...s, completed: false };
      });
      return {
        ...prev,
        items: nextItems,
        monthlySteps: nextSteps,
      };
    }, true);
  };

  const handleTogglePlanStep = (stepId: string) => {
    const existing = state.monthlySteps.find((s) => s.id === stepId);
    const becomingCompleted = Boolean(existing && !existing.completed);
    updateActiveBoard((prev) => ({
      ...prev,
      monthlySteps: prev.monthlySteps.map((s) =>
        s.id === stepId
          ? { ...s, completed: !s.completed, autoCompletedBySeal: undefined }
          : s
      ),
    }), true);
    if (becomingCompleted) {
      playStampSound(state.soundEnabled);
      trackFunnelEvent('plan_step_completed');
      if (activeTab === 'astrology') {
        triggerToast(
          lang === 'tr'
            ? 'Adım tamamlandı ✓ Aylık Planın güncellendi.'
            : 'Step completed ✓ Monthly Plan updated.'
        );
      }
    }
  };

  const dailyBoard = useRef(state);
  useLayoutEffect(() => { dailyBoard.current = state }, [state]);
  const handleSyncAstroPlanSteps = (
    updater: (prevSteps: MonthlyActionStep[]) => MonthlyActionStep[],
    options?: { completed?: boolean; toastMessage?: string }, item?: BoardItem
  ) => {
    const board = dailyBoard.current;
    if (board.id !== state.id || board.year !== state.year || (item && !board.items.includes(item))) return false;
    const next = updater(board.monthlySteps);
    if (next === board.monthlySteps) return false;
    updateActiveBoard(prev => prev.id === board.id && prev.monthlySteps === board.monthlySteps ? {...prev, monthlySteps: next} : prev, true);
    if (options?.completed) {
      playStampSound(state.soundEnabled);
      trackFunnelEvent('plan_step_completed');
      if (options.toastMessage) {
        triggerToast(options.toastMessage);
      }
    }
    return true;
  };

  const handleActivateItemInPlan = (
    itemId: string,
    payload: {
      goalTitle: string;
      goalWhy?: string;
      goalCategory: GoalCategory;
      targetMonth: number;
      planKind?: PlanKind;
      kindSource?: MetaSource;
      categorySource?: MetaSource;
      planTone?: 'singular' | 'plural';
    }
  ) => {
    const cleanTitle = payload.goalTitle.trim();
    if (!cleanTitle) return;
    const safeMonth = Math.max(1, Math.min(12, Math.round(payload.targetMonth)));
    const now = new Date();
    updateActiveBoard((prev) => {
      const anchoredStart =
        prev.year > now.getFullYear()
          ? 1
          : prev.year < now.getFullYear()
          ? safeMonth
          : Math.max(1, Math.min(safeMonth, now.getMonth() + 1));
      const nextItems = prev.items.map((it) =>
        it.id === itemId && !it.locked
          ? {
              ...it,
              goalTitle: cleanTitle,
              ...(payload.goalWhy !== undefined
                ? { goalWhy: payload.goalWhy.trim() || undefined }
                : {}),
              goalCategory: payload.goalCategory,
              targetMonth: safeMonth,
              goalState: 'active' as const,
              monthSource: 'manual' as const,
              categorySource: payload.categorySource ?? 'manual',
              ...(payload.planKind
                ? {
                    planKind: payload.planKind,
                    kindSource: payload.kindSource ?? 'manual',
                  }
                : {}),
              ...(payload.planTone ? { planTone: payload.planTone } : {}),
              planStartMonth: it.goalState === 'active' && it.planStartMonth ? it.planStartMonth : anchoredStart,
            }
          : it
      );
      return {
        ...prev,
        items: nextItems,
        monthlySteps: syncBoardPlan(
          prev,
          nextItems,
          lang,
          refreshLinkedStepsForItem(prev.monthlySteps, itemId, prev.plannerVersion)
        ),
      };
    }, true);
    playPasteSound(state.soundEnabled);
    triggerToast(
      lang === 'tr'
        ? `“${cleanTitle}” ${MONTHS_TR[safeMonth - 1]} planına eklendi ✓`
        : `“${cleanTitle}” added to ${MONTHS_EN[safeMonth - 1]} plan ✓`
    );
  };

  const handleRemoveItemFromPlan = (itemId: string) => {
    const target = state.items.find((it) => it.id === itemId);
    if (!target || target.locked) return;
    const linkedSteps = state.monthlySteps.filter((s) => s.linkedItemId === itemId);
    const preservedCount = linkedSteps.filter(
      (s) => s.completed || s.source === 'custom' || (s.editedFields && s.editedFields.length > 0)
    ).length;

    updateActiveBoard((prev) => {
      const nextItems = prev.items.map((it) =>
        it.id === itemId && !it.locked
          ? {
              ...it,
              goalState: it.goalTitle?.trim() ? ('dream' as const) : ('inspiration' as const),
              planStartMonth: undefined,
            }
          : it
      );
      return {
        ...prev,
        items: nextItems,
        monthlySteps: syncBoardPlan(prev, nextItems, lang, prev.monthlySteps),
      };
    }, true);

    triggerToast(
      preservedCount > 0
        ? lang === 'tr'
          ? `Plandan çıkarıldı · Fotoğrafın, hayalin ve ${preservedCount} özel/tamamlanan adım korundu.`
          : `Removed from plan · Photo, dream note, and ${preservedCount} completed/custom step(s) kept.`
        : lang === 'tr'
        ? 'Plandan çıkarıldı · Fotoğrafın ve hayal notun panoda korundu.'
        : 'Removed from plan · Your photo and dream note stay on your board.'
    );
  };

  const handleQuickTagItem = (
    itemId: string,
    goalTitle: string,
    goalCategory: GoalCategory,
    targetMonth: number,
    extra?: { planKind?: PlanKind; kindSource?: MetaSource; planTone?: 'singular' | 'plural' }
  ) => {
    handleActivateItemInPlan(itemId, {
      goalTitle,
      goalCategory,
      targetMonth,
      planKind: extra?.planKind,
      kindSource: extra?.kindSource,
      categorySource: 'manual',
      planTone: extra?.planTone,
    });
  };

  const handleUpdatePlanStep = (
    stepId: string,
    patch: { title: string; category: GoalCategory; month: number }
  ) => {
    const cleanTitle = patch.title.trim();
    if (!cleanTitle) return;
    const safeMonth = Math.max(1, Math.min(12, Math.round(patch.month)));
    updateActiveBoard((prev) => {
      const targetStep = prev.monthlySteps.find((s) => s.id === stepId);
      if (!targetStep) return prev;

      // V2 rule: editing a step NEVER mutates the board photo's goalTitle or targetMonth!
      const isLegacy = prev.plannerVersion !== 2;
      const linkedId = targetStep.linkedItemId;
      const isLegacyPrimaryTarget = Boolean(
        isLegacy && linkedId && stepId === `board-target-${linkedId}`
      );
      const nextItems = isLegacyPrimaryTarget
        ? prev.items.map((it) =>
            it.id === linkedId && !it.locked
              ? {
                  ...it,
                  goalTitle: cleanTitle,
                  goalCategory: patch.category,
                  targetMonth: safeMonth,
                }
              : it
          )
        : prev.items;

      const nextEdited = new Set<StepEditedField>(targetStep.editedFields || []);
      if (cleanTitle !== targetStep.title) nextEdited.add('title');
      if (patch.category !== targetStep.category) nextEdited.add('category');
      if (safeMonth !== targetStep.month) nextEdited.add('month');

      return {
        ...prev,
        items: nextItems,
        monthlySteps: prev.monthlySteps.map((s) =>
          s.id === stepId
            ? {
                ...s,
                title: cleanTitle,
                category: patch.category,
                month: safeMonth,
                source: isLegacy ? 'custom' : s.source || 'custom',
                editedFields: nextEdited.size > 0 ? Array.from(nextEdited) : s.editedFields,
              }
            : s
        ),
      };
    }, true);
    playPasteSound(state.soundEnabled);
    triggerToast(lang === 'tr' ? 'Adım güncellendi.' : 'Step updated.');
  };

  const handleDeletePlanStep = (stepId: string) => {
    updateActiveBoard((prev) => {
      const victim = prev.monthlySteps.find((s) => s.id === stepId);
      const nextDismissed = new Set<string>(prev.dismissedStageKeys || []);
      if (victim) {
        if (victim.stageKey) nextDismissed.add(victim.stageKey);
        if (victim.source !== 'custom') nextDismissed.add(victim.id);
      }
      return {
        ...prev,
        dismissedStageKeys: nextDismissed.size > 0 ? Array.from(nextDismissed) : prev.dismissedStageKeys,
        monthlySteps: prev.monthlySteps.filter((s) => s.id !== stepId),
      };
    }, true);
  };

  const handleAddPlanStep = (month: number, title: string, category: GoalCategory) => {
    const clean = title.trim();
    if (!clean) return;
    const safeMonth = Math.max(1, Math.min(12, Math.round(month)));
    updateActiveBoard((prev) => {
      const monthCount = prev.monthlySteps.filter((s) => s.month === safeMonth).length;
      return {
        ...prev,
        monthlySteps: [
          ...prev.monthlySteps,
          {
            id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            month: safeMonth,
            category,
            title: clean,
            completed: false,
            source: 'custom',
            order: monthCount,
          },
        ],
      };
    }, true);
  };

  const handleMovePlanStep = (stepId: string, targetMonth: number, beforeStepId?: string) => {
    const safeMonth = Math.max(1, Math.min(12, Math.round(targetMonth)));
    const currentStep = state.monthlySteps.find((s) => s.id === stepId);
    const monthChanged = Boolean(currentStep && currentStep.month !== safeMonth);

    const rewriteMonthPrefix = (title: string, oldMonth: number, nextMonth: number): string => {
      if (oldMonth === nextMonth) return title;
      const oldTr = MONTHS_TR[oldMonth - 1];
      const nextTr = MONTHS_TR[nextMonth - 1];
      if (oldTr && title.startsWith(`${oldTr}: `)) {
        return `${nextTr}: ${title.slice(oldTr.length + 2)}`;
      }
      const oldEn = MONTHS_EN[oldMonth - 1];
      const nextEn = MONTHS_EN[nextMonth - 1];
      if (oldEn && title.startsWith(`${oldEn}: `)) {
        return `${nextEn}: ${title.slice(oldEn.length + 2)}`;
      }
      return title;
    };

    updateActiveBoard((prev) => {
      const idx = prev.monthlySteps.findIndex((s) => s.id === stepId);
      if (idx === -1) return prev;
      const moving = prev.monthlySteps[idx];
      const edited = new Set<StepEditedField>(moving.editedFields || []);
      if (moving.month !== safeMonth) edited.add('month');
      edited.add('order');

      const updatedStep: MonthlyActionStep = {
        ...moving,
        month: safeMonth,
        title: rewriteMonthPrefix(moving.title, moving.month, safeMonth),
        editedFields: Array.from(edited),
      };

      const remaining = prev.monthlySteps.filter((s) => s.id !== stepId);
      let nextList: MonthlyActionStep[];
      if (beforeStepId) {
        const targetIdx = remaining.findIndex((s) => s.id === beforeStepId);
        if (targetIdx !== -1) {
          nextList = [...remaining];
          nextList.splice(targetIdx, 0, updatedStep);
        } else {
          nextList = [...remaining, updatedStep];
        }
      } else {
        nextList = [...remaining, updatedStep];
      }

      // Stamp deterministic numeric order for steps in the target month so re-sync preserves manual position
      let seq = 0;
      const orderedList = nextList.map((s) => {
        if (s.month !== safeMonth) return s;
        const o = seq++;
        return s.order === o ? s : { ...s, order: o };
      });
      return { ...prev, monthlySteps: orderedList };
    }, true);

    if (monthChanged) {
      playPasteSound(state.soundEnabled);
      triggerToast(t(lang, 'planMovedToast'));
    }
  };

  const handleMoveGoalItemMonth = (itemId: string, targetMonth: number) => {
    const safeMonth = Math.max(1, Math.min(12, Math.round(targetMonth)));
    updateActiveBoard((prev) => {
      const nextItems = prev.items.map((it) =>
        it.id === itemId
          ? {
              ...it,
              targetMonth: safeMonth,
              monthSource: 'manual' as const,
            }
          : it
      );
      return {
        ...prev,
        items: nextItems,
        monthlySteps: syncBoardPlan(
          prev,
          nextItems,
          lang,
          refreshLinkedStepsForItem(prev.monthlySteps, itemId, prev.plannerVersion)
        ),
      };
    }, true);
    playPasteSound(state.soundEnabled);
    triggerToast(t(lang, 'planGoalMovedToast'));
  };

  const handleRegeneratePlan = () => {
    const isV2 = state.plannerVersion === 2;
    const goalCount = state.items.reduce(
      (acc, it) => acc + (resolveBoardItemGoal(it, { plannerVersion: state.plannerVersion }) ? 1 : 0),
      0
    );
    updateActiveBoard((prev) => {
      const { items: normalizedItems } = normalizeBoardGoalItems(prev.items, {
        plannerVersion: prev.plannerVersion,
      });
      return {
        ...prev,
        items: normalizedItems,
        monthlySteps: syncBoardPlan(prev, normalizedItems, lang, prev.monthlySteps),
      };
    });
    if (goalCount > 0) {
      triggerToast(
        lang === 'tr'
          ? `Planındaki ${goalCount} aktif hayal güncellendi ✓`
          : `${goalCount} active ${goalCount === 1 ? 'dream' : 'dreams'} synced ✓`
      );
    } else {
      triggerToast(
        isV2
          ? lang === 'tr'
            ? 'Planına eklenmiş hayal yok — bir fotoğrafı çevirip “Planıma ekle”ye basabilirsin.'
            : 'No active plan dreams yet — flip any photo and tap “Add to Plan”.'
          : lang === 'tr'
          ? 'Panonda hayal yazılı fotoğraf yok — fotoğrafa çift tıklayıp hayalini yazabilirsin.'
          : 'No board photos have a dream yet — double-click any photo to add one.'
      );
    }
  };

  const handleJumpToBoardItem = (itemId: string) => {
    const found = state.items.find((it) => it.id === itemId);
    if (!found) return;
    setActiveTab('studio');
    setSelectedId(itemId);
    setFlippedId(null);
    setWarpMode(false);
  };

  const handleUpgradeLegacyBoardToV2 = async (): Promise<boolean> => {
    if (state.plannerVersion === 2) return true;
    const backupRes = await saveLegacyPlanBackup(state);
    if (!backupRes.ok || !backupRes.record) {
      triggerToast(
        lang === 'tr'
          ? 'Yerel yedek doğrulanamadı — veri güvenliği için eski planına dokunulmadı.'
          : 'Local backup could not be verified — your legacy plan was left untouched.'
      );
      return false;
    }

    const upgradedBoard = {
      ...applyLegacyToV2Migration(state, lang),
      updatedAt: new Date().toISOString(),
    };
    const nextWs: WorkspaceState = {
      ...latestWorkspaceRef.current,
      boards: latestWorkspaceRef.current.boards.map((b) =>
        b.id === state.id ? upgradedBoard : b
      ),
    };
    const persistRes = await saveWorkspaceToDB(nextWs, {
      forceAll: true,
      preserveBoardIds: unreadableBoardIdsRef.current,
      deletedBoardIds: Array.from(deletedBoardIdsRef.current),
    });
    if (!persistRes.ok) {
      triggerToast(
        lang === 'tr'
          ? 'Yeni plan diske kaydedilemedi — eski planın olduğu gibi korundu.'
          : 'Upgraded plan could not be saved to storage — your legacy plan was kept untouched.'
      );
      return false;
    }

    skipNextSaveRef.current = true;
    updateActiveBoard(() => upgradedBoard, true);
    setActiveBoardLegacyBackup(backupRes.record);
    playSealChime(state.soundEnabled);
    triggerToast(
      lang === 'tr'
        ? 'Yeni plana geçildi ✓ İstediğin zaman eski plan yedeğine dönebilirsin.'
        : 'Switched to the new Monthly Plan ✓ You can go back to your saved copy anytime.'
    );
    return true;
  };

  const handleRevertLegacyBoardFromV2 = async (
    mode: 'merge' | 'clone' = 'merge'
  ): Promise<boolean> => {
    const backup = await loadLegacyPlanBackup(state.id);
    if (!backup) {
      triggerToast(
        lang === 'tr'
          ? 'Bu pano için doğrulanmış eski plan yedeği bulunamadı.'
          : 'No verified legacy backup found for this board.'
      );
      return false;
    }

    if (mode === 'clone') {
      const clonedLegacyBoard = buildClonedLegacyRestoreBoard(state, backup, lang);
      const nextWs: WorkspaceState = {
        activeBoardId: clonedLegacyBoard.id,
        boards: [clonedLegacyBoard, ...latestWorkspaceRef.current.boards],
      };
      const persistRes = await saveWorkspaceToDB(nextWs, {
        forceAll: true,
        preserveBoardIds: unreadableBoardIdsRef.current,
        deletedBoardIds: Array.from(deletedBoardIdsRef.current),
      });
      if (!persistRes.ok) {
        triggerToast(
          lang === 'tr'
            ? 'Geri yüklenen pano kaydedilemedi — mevcut panon ve yedeğin korundu.'
            : 'Restored board could not be saved — your current board and backup remain intact.'
        );
        return false;
      }
      skipNextSaveRef.current = true;
      dispatch({ type: 'IMPORT_BOARD', board: clonedLegacyBoard });
      playPasteSound(state.soundEnabled);
      triggerToast(
        lang === 'tr'
          ? 'Güncel panon korundu; eski plan ayrı bir pano olarak geri yüklendi ✓'
          : 'Your current board is unchanged; the previous plan was restored as a separate board ✓'
      );
      return true;
    }

    const restoredBoard = restoreLegacyPlanFromBackup(state, backup);
    const nextWs: WorkspaceState = {
      ...latestWorkspaceRef.current,
      boards: latestWorkspaceRef.current.boards.map((b) =>
        b.id === state.id ? restoredBoard : b
      ),
    };
    const persistRes = await saveWorkspaceToDB(nextWs, {
      forceAll: true,
      preserveBoardIds: unreadableBoardIdsRef.current,
      deletedBoardIds: Array.from(deletedBoardIdsRef.current),
    });
    if (!persistRes.ok) {
      triggerToast(
        lang === 'tr'
          ? 'Eski plan diske yazılamadı — veri kaybını önlemek için yedeğin silinmedi.'
          : 'Rollback could not be persisted — your backup was preserved safely.'
      );
      return false;
    }

    // ONLY delete backup AFTER rolled-back workspace persistence succeeded!
    skipNextSaveRef.current = true;
    updateActiveBoard(() => restoredBoard, true);
    await deleteLegacyPlanBackup(state.id);
    setActiveBoardLegacyBackup(null);
    playPasteSound(state.soundEnabled);
    triggerToast(
      lang === 'tr'
        ? 'Eski plan geri yüklendi (yeni fotoğrafların ve manuel adımların korundu) ✓'
        : 'Legacy plan restored (new photos and manual steps preserved) ✓'
    );
    return true;
  };

  const handleLoadPreviewDemo = async (demoId: PreviewDemoId) => {
    if (import.meta.env.VITE_PREVIEW_MODE !== 'monthly-plan-v2' || !isIsolatedPreviewMode()) return;
    const { buildPreviewDemoBoard, PREVIEW_DEMO_BOARD_IDS } = await import('./utils/previewDemos');
    const targetId = PREVIEW_DEMO_BOARD_IDS[demoId];
    const existing = latestWorkspaceRef.current.boards.find((b) => b.id === targetId);
    if (existing) {
      dispatch({ type: 'SELECT_BOARD', boardId: targetId });
    } else {
      const demoBoard = buildPreviewDemoBoard(
        demoId,
        lang,
        detectInitialRatio(),
        import.meta.env.BASE_URL
      );
      dispatch({ type: 'IMPORT_BOARD', board: demoBoard });
    }
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
  };

  const handleResetPreviewDemos = async () => {
    if (import.meta.env.VITE_PREVIEW_MODE !== 'monthly-plan-v2' || !isIsolatedPreviewMode()) return;
    const { buildPreviewDemoBoard, isPreviewDemoBoardId, PREVIEW_DEMO_BOARD_IDS } = await import(
      './utils/previewDemos'
    );
    const demoIds: PreviewDemoId[] = ['demo-11-inspiration', 'demo-july-2027', 'demo-legacy-v1'];
    const ratio = detectInitialRatio();
    for (const did of demoIds) {
      await deleteLegacyPlanBackup(PREVIEW_DEMO_BOARD_IDS[did]);
    }
    const freshDemos = demoIds.map((did) =>
      buildPreviewDemoBoard(did, lang, ratio, import.meta.env.BASE_URL)
    );
    const nonDemoBoards = latestWorkspaceRef.current.boards.filter(
      (b) => !isPreviewDemoBoardId(b.id)
    );
    const nextActiveId = isPreviewDemoBoardId(latestWorkspaceRef.current.activeBoardId)
      ? latestWorkspaceRef.current.activeBoardId
      : freshDemos[0].id;
    setActiveBoardLegacyBackup(null);
    dispatch({
      type: 'HYDRATE',
      workspace: {
        activeBoardId: nextActiveId,
        boards: [...nonDemoBoards, ...freshDemos],
      },
    });
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
    triggerToast(
      lang === 'tr'
        ? 'Önizleme demo panoları sıfırlandı ✓'
        : 'Preview demo boards reset ✓'
    );
  };

  const handleChangeAstro = (patch: Partial<AstroProfile>) => {
    updateActiveBoard((prev) => ({
      ...prev,
      astro: { ...prev.astro, ...patch },
    }));
  };

  // Multi-Board Management Handlers
  const handleSelectBoard = (boardId: string) => {
    if (boardId === workspace.activeBoardId) return;
    dispatch({ type: 'SELECT_BOARD', boardId });
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
  };

  const handleCreateBoard = (withSample: boolean) => {
    const num = workspace.boards.length + 1;
    const title = lang === 'tr' ? `Yeni Pano ${num}` : `Vision Board ${num}`;
    const next = createBoard(lang, { title, ratioId: state.ratioId, withSample });
    dispatch({ type: 'CREATE_BOARD', board: next });
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
    playPasteSound(state.soundEnabled);
  };

  const handleApplyTemplateToActiveBoard = (templateId: BoardTemplateId) => {
    const tpl = getBoardTemplateById(templateId);
    const dims = BOARD_RATIOS[state.ratioId];
    const rawItems = buildTemplateBoardItems(
      templateId,
      dims.width,
      dims.height,
      lang,
      import.meta.env.BASE_URL
    );
    updateActiveBoard(
      (prev) => {
        const items =
          prev.plannerVersion === 2
            ? rawItems.map((it) => ({
                ...it,
                goalState: it.goalTitle?.trim() ? ('dream' as const) : ('inspiration' as const),
              }))
            : rawItems;
        return {
          ...prev,
          title: lang === 'tr' ? tpl.boardTitleTr : tpl.boardTitleEn,
          periodLabel: lang === 'tr' ? tpl.periodLabelTr : tpl.periodLabelEn,
          themeId: tpl.themeId,
          customBgColor: undefined,
          customBgImage: undefined,
          personalMantra: lang === 'tr' ? tpl.mantraTr : tpl.mantraEn,
          items,
          ratioLayouts: undefined,
          monthlySteps:
            prev.plannerVersion === 2
              ? prev.monthlySteps
              : syncBoardPlan(prev, items, lang, prev.monthlySteps),
        };
      },
      true
    );
    setSelectedId(rawItems[1]?.id || null);
    setFlippedId(null);
    setWarpMode(false);
    playPasteSound(state.soundEnabled);
    trackFunnelEvent('template_applied', { templateId });
    triggerToast(
      lang === 'tr'
        ? `“${tpl.nameTr}” konsepti panona yüklendi!`
        : `“${tpl.nameEn}” concept loaded onto your board!`
    );
  };

  const handleCreateBoardFromTemplate = (templateId: BoardTemplateId) => {
    if (state.items.length === 0) {
      handleApplyTemplateToActiveBoard(templateId);
      setShowBoardsModal(false);
      return;
    }
    const tpl = getBoardTemplateById(templateId);
    const dims = BOARD_RATIOS[state.ratioId];
    const items = buildTemplateBoardItems(
      templateId,
      dims.width,
      dims.height,
      lang,
      import.meta.env.BASE_URL
    ).map((it) => ({
      ...it,
      goalState: it.goalTitle?.trim() ? ('dream' as const) : ('inspiration' as const),
    }));
    const base = createBoard(lang, {
      title: lang === 'tr' ? tpl.boardTitleTr : tpl.boardTitleEn,
      ratioId: state.ratioId,
      withSample: false,
    });
    const next: BoardState = {
      ...base,
      periodLabel: lang === 'tr' ? tpl.periodLabelTr : tpl.periodLabelEn,
      themeId: tpl.themeId,
      personalMantra: lang === 'tr' ? tpl.mantraTr : tpl.mantraEn,
      items,
      monthlySteps: [],
    };
    dispatch({ type: 'CREATE_BOARD', board: next });
    setSelectedId(items[1]?.id || null);
    setFlippedId(null);
    setWarpMode(false);
    playPasteSound(state.soundEnabled);
    if (!boardStartedTrackedRef.current) {
      boardStartedTrackedRef.current = true;
      trackFunnelEvent('board_started');
    }
    trackFunnelEvent('template_applied', { templateId });
    triggerToast(
      lang === 'tr'
        ? `“${tpl.nameTr}” ile yeni pano oluşturuldu!`
        : `Created new board from “${tpl.nameEn}”!`
    );
  };

  const handleRenameActiveBoard = (title: string) => {
    updateActiveBoard((prev) => ({ ...prev, title }));
  };

  const handleUpdateActivePeriod = (periodLabel: string) => {
    const clean = periodLabel.slice(0, 32);
    updateActiveBoard((prev) => ({
      ...prev,
      periodLabel: clean.trim() ? clean : undefined,
    }));
  };

  const handleUpdateActiveYear = (year: number) => {
    const safeYear = Math.max(2025, Math.min(2030, Math.round(year)));
    updateActiveBoard((prev) => {
      const oldYearStr = String(prev.year);
      const nextPeriod =
        prev.periodLabel && prev.periodLabel.trim() === oldYearStr
          ? String(safeYear)
          : prev.periodLabel;
      const nextTitle =
        prev.title.trim() === `MINE ${oldYearStr}` ? `MINE ${safeYear}` : prev.title;

      if (prev.plannerVersion !== 2 || prev.year === safeYear) {
        return {
          ...prev,
          year: safeYear,
          title: nextTitle,
          periodLabel: nextPeriod,
        };
      }

      const now = new Date();
      const curYear = now.getFullYear();
      const curMonth = now.getMonth() + 1;
      const nextItems = prev.items.map((it) => {
        if (it.goalState !== 'active') return it;
        const tMonth = it.targetMonth || 6;
        const nextPlanStart =
          safeYear > curYear
            ? 1
            : safeYear === curYear
              ? Math.min(tMonth, curMonth)
              : tMonth;
        return { ...it, planStartMonth: nextPlanStart };
      });
      const reconciledSteps = reconcileSteps({
        boardId: prev.id,
        boardYear: safeYear,
        items: nextItems,
        existingSteps: prev.monthlySteps,
        dismissedStageKeys: prev.dismissedStageKeys,
        lang,
        today: now,
      });

      return {
        ...prev,
        year: safeYear,
        title: nextTitle,
        periodLabel: nextPeriod,
        items: nextItems,
        monthlySteps: reconciledSteps,
      };
    });
  };

  const handleDuplicateBoard = () => {
    const suffix = lang === 'tr' ? 'Kopya' : 'Copy';
    const nextBoardId = `board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const clonedBase: BoardState = {
      ...state,
      id: nextBoardId,
      title: `${state.title} (${suffix})`,
      updatedAt: new Date().toISOString(),
      items: state.items.map((it) => ({
        ...it,
        corners: it.corners.map((c) => ({ ...c })) as BoardItem['corners'],
      })),
      dismissedStageKeys: state.dismissedStageKeys ? [...state.dismissedStageKeys] : undefined,
      monthlySteps: state.monthlySteps.map((s) => ({
        ...s,
        editedFields: s.editedFields ? [...s.editedFields] : undefined,
      })),
      timeCapsule: undefined,
    };
    const clonedBoard = rescopeBoardV2Keys(clonedBase, state.id, nextBoardId);
    dispatch({ type: 'CREATE_BOARD', board: clonedBoard });
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
    playPasteSound(state.soundEnabled);
    triggerToast(
      lang === 'tr'
        ? `“${clonedBoard.title}” kopyası oluşturuldu ✓`
        : `Duplicated as “${clonedBoard.title}” ✓`
    );
  };

  const handleClearActiveBoard = () => {
    if (state.items.length === 0) return;
    updateActiveBoard(
      (prev) => {
        const titleByItemId = new Map<string, string>();
        for (const it of prev.items) {
          if (it.goalTitle?.trim()) titleByItemId.set(it.id, it.goalTitle.trim());
        }
        const preservedSteps: MonthlyActionStep[] = [];
        for (const s of prev.monthlySteps) {
          const isCustom = s.source === 'custom';
          const isPreservableHistory =
            s.completed || Boolean(s.editedFields && s.editedFields.length > 0);
          if (!isCustom && !isPreservableHistory) continue;
          if (s.linkedItemId) {
            preservedSteps.push({
              ...s,
              linkedItemId: undefined,
              detachedGoalTitle:
                s.detachedGoalTitle || titleByItemId.get(s.linkedItemId) || undefined,
            });
          } else {
            preservedSteps.push(s);
          }
        }
        return {
          ...prev,
          items: [],
          monthlySteps: preservedSteps,
          ratioLayouts: undefined,
          personalMantra: undefined,
          sealedAt: undefined,
        };
      },
      true
    );
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
    triggerToast(t(lang, 'boardClearedToast'));
  };

  const handleDeleteBoard = (boardId: string) => {
    if (workspace.boards.length <= 1) return;
    deletedBoardIdsRef.current.add(boardId);
    clearDaily(boardId);
    void deleteLegacyPlanBackup(boardId);
    try {
      broadcastChannelRef.current?.postMessage({
        sender: tabIdRef.current,
        type: 'BOARD_DELETED',
        deletedBoardId: boardId,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      });
    } catch {
      // Ignore broadcast errors
    }
    dispatch({ type: 'DELETE_BOARD', boardId });
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
  };

  const handleExportBackup = useCallback(async () => {
    const res = await exportBoardToJsonFile(state);
    if (!res.ok && res.reason === 'TOO_LARGE') {
      triggerToast(
        lang === 'tr'
          ? 'Pano boyutu 48 MB yedek sınırını aşıyor — birkaç yüksek boyutlu görseli sadeleştirip tekrar dene.'
          : 'Board size exceeds the 48 MB portable backup cap — trim a few very large photos and retry.'
      );
      return;
    }
    if (res.ok && res.includesVoiceMantra) {
      triggerToast(
        lang === 'tr'
          ? 'Pano ve sesli mantra yedeği (.mine.json) indirildi ✓'
          : 'Board & voice mantra backup (.mine.json) downloaded ✓'
      );
    }
  }, [state, lang, triggerToast]);

  const handleImportBackup = async (file: File) => {
    try {
      if (file.size > 50 * 1024 * 1024) {
        triggerToast(t(lang, 'boardImportErrorToast'));
        return;
      }
      const text = await file.text();
      const imported = parseImportedBoardBackup(text);
      if (!imported) {
        triggerToast(t(lang, 'boardImportErrorToast'));
        return;
      }
      if (imported.voiceMantra) {
        await saveVoiceMantraToDB(imported.board.id, imported.voiceMantra);
      }
      dispatch({ type: 'IMPORT_BOARD', board: imported.board });
      setSelectedId(null);
      setFlippedId(null);
      setWarpMode(false);
      setShowBoardsModal(false);
      triggerToast(t(lang, 'boardImportedToast'));
    } catch {
      triggerToast(t(lang, 'boardImportErrorToast'));
    }
  };

  const handleResetAllLocalData = async () => {
    const clearRes = await clearAllLocalDataFromDB();
    if (!clearRes.ok) {
      triggerToast(
        lang === 'tr'
          ? 'Yerel veriler tamamen silinemedi. Lütfen tekrar dene veya tarayıcı site verilerini temizle.'
          : 'Could not verify full local data deletion. Please retry or clear site storage in browser settings.'
      );
      return;
    }
    deletedBoardIdsRef.current.clear();
    unreadableBoardIdsRef.current = [];
    setActiveBoardLegacyBackup(null);
    const freshWorkspace = createInitialEditorState(lang).workspace;
    dispatch({ type: 'HYDRATE', workspace: freshWorkspace });
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
    setActiveTab('studio');
    setFocusMode(false);
    setShowBoardsModal(false);
    setTourActive(false);
    setOnboardingDismissed(false);
    setOnboardingArranged(false);
    setOnboardingGoalFlipped(false);
    setOnboardingVisitedTabs(false);
    setOnboardingExported(false);
    setHasSelectedPhotoOnce(false);
    triggerToast(
      lang === 'tr'
        ? 'Bu cihazdaki tüm panoların ve verilerin silindi.'
        : 'All boards and data on this device have been deleted.'
    );
  };

  const handleShareApp = async () => {
    const shareUrl = window.location.origin + window.location.pathname;
    const shareTitle = 'MINE — Dream to Vision';
    const shareText =
      lang === 'tr'
        ? 'Vizyon panomu MINE ile hazırladım — ücretsiz, cihaz içi vizyon panosu stüdyosu:'
        : 'Build your vision board with MINE — free, on-device Vision Board Studio:';

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      triggerToast(t(lang, 'shareLinkCopiedToast'));
    } catch {
      triggerToast(shareUrl);
    }
  };

  const lazyFallback = (
    <div className="lazy-loading-pill" role="status" aria-live="polite">
      {lang === 'tr' ? 'Yükleniyor...' : 'Loading...'}
    </div>
  );

  const isHydrating = !hydrated && !storageLoadError;
  const isBoardEmpty = state.items.length === 0;
  const isCalmEmptyStudio = activeTab === 'studio' && (isHydrating ? !hadSavedBoardHint : isBoardEmpty);

  useEffect(() => {
    if (!hydrated || storageLoadError) return;
    try {
      const hasSaved =
        state.items.length > 0 ||
        workspace.boards.length > 1 ||
        Boolean(state.timeCapsule && !state.timeCapsule.openedAt) ||
        Boolean(state.astro.enabled && state.astro.birthDate) ||
        state.monthlySteps.length > 0;
      localStorage.setItem('mine_has_saved_items_v1', hasSaved ? '1' : '0');
      if (hasSaved) {
        const bootMeta: BoardBootMeta = {
          ratioId: state.ratioId,
          themeId: state.themeId,
          title: state.title,
          customBgColor: state.customBgColor,
        };
        localStorage.setItem('mine_board_boot_meta_v1', JSON.stringify(bootMeta));
      } else {
        localStorage.removeItem('mine_board_boot_meta_v1');
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [
    hydrated,
    storageLoadError,
    state.items.length,
    workspace.boards.length,
    state.timeCapsule,
    state.astro.enabled,
    state.astro.birthDate,
    state.monthlySteps.length,
    state.ratioId,
    state.themeId,
    state.title,
    state.customBgColor,
  ]);

  return (
    <FocusHost boardId={state.id} year={state.year} steps={state.monthlySteps} lang={lang} onPlanDone={handleTogglePlanStep}>
    <div className={`app-shell ${focusMode && activeTab === 'studio' ? 'studio-focus-mode' : ''}`}>
      {!isAppInstalled && !installBannerDismissed && !focusMode && !isCalmEmptyStudio && (
        <div
          id="mobile-install-banner"
          className="mobile-install-banner"
          role="region"
          aria-label={lang === 'tr' ? 'Uygulamayı telefonuna kur' : 'Install MINE app'}
        >
          <div className="mobile-install-banner-left">
            <img
              src="./icon-maskable-192.png"
              alt=""
              width={22}
              height={22}
              className="mobile-install-banner-icon"
              aria-hidden="true"
            />
            <span className="mobile-install-banner-text">
              {installPlatformInfo.isInAppBrowser
                ? installPlatformInfo.platform === 'ios-other' || installPlatformInfo.platform === 'ios-safari'
                  ? lang === 'tr'
                    ? 'Kurmak için Safari’de aç'
                    : 'Open in Safari to install'
                  : lang === 'tr'
                    ? 'Kurmak için Chrome’da aç'
                    : 'Open in Chrome to install'
                : lang === 'tr'
                  ? 'MINE’ı telefonuna kur'
                  : 'Install MINE on your phone'}
            </span>
          </div>
          <div className="mobile-install-banner-actions">
            <button
              id="btn-mobile-install-banner"
              type="button"
              className="mobile-install-banner-cta"
              onClick={() => void handleDirectInstallAction()}
            >
              {installPlatformInfo.isInAppBrowser
                ? lang === 'tr'
                  ? 'Tarayıcıda Aç'
                  : 'Open'
                : lang === 'tr'
                  ? 'Kur'
                  : 'Install'}
            </button>
            <button
              id="btn-dismiss-install-banner"
              type="button"
              className="mobile-install-banner-close"
              onClick={handleDismissInstallBanner}
              aria-label={lang === 'tr' ? 'Kapat' : 'Dismiss'}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      <TopBar
        lang={lang}
        onLangChange={(nextLang) => {
          langRef.current = nextLang;
          setLang(nextLang);
          dispatch({
            type: 'MAP_BOARDS',
            mapper: (b) =>
              localizeBoardForLanguage(b, nextLang, { alwaysRegeneratePlan: true }),
          });
          if (workspace.boards.some((b) => b.items.some((it) => Boolean(it.goalTitle)))) {
            localizeCatalogBoardsAsync(nextLang);
          }
        }}
        activeTab={activeTab}
        onPreloadTab={preloadTabChunk}
        onTabChange={(tab) => {
          try {
            sessionStorage.setItem(
              'mine_last_nav_tab_v1',
              JSON.stringify({ tab, ts: Date.now() })
            );
          } catch {
            // Ignore storage errors
          }
          preloadTabChunk(tab);
          setActiveTab(tab);
          if (tab !== 'studio') {
            setFocusMode(false);
            setOnboardingVisitedTabs(true);
          }
          setWarpMode(false);
          setFlippedId(null);
        }}
        boardTitle={state.title}
        boardCount={workspace.boards.length}
        items={state.items}
        hasSealedCapsule={Boolean(state.timeCapsule && !state.timeCapsule.openedAt)}
        hasPlanSteps={state.monthlySteps.length > 0}
        suppressMinimalWhileHydrating={isHydrating && hadSavedBoardHint}
        ritualNeedsCheckIn={
          state.items.length > 0 && !(state.ritual?.checkedInDates || []).includes(getLocalTodayIso())
        }
        onOpenBoards={() => setShowBoardsModal(true)}
        cloudUser={cloudUser}
        cloudSyncState={cloudSyncState}
        onOpenAccount={isCloudAuthConfigured() ? () => setShowAccountModal(true) : undefined}
        onOpenGuide={() => setShowGuide(true)}
        onOpenFeedback={openFeedback}
        onOpenInstallApp={!isAppInstalled ? openInstallModal : undefined}
        onOpenMindMovie={() => setShowMindMovie(true)}
        onOpenRitual={() => setShowRitual(true)}
        themeId={state.themeId}
        boardFilter={state.boardFilter || 'none'}
        customBgColor={state.customBgColor}
        customBgImage={state.customBgImage}
        showSignature={state.showSignature !== false}
        onThemeChange={(id: BoardThemeId) => updateActiveBoard((prev) => ({ ...prev, themeId: id }))}
        onBoardFilterChange={(id: BoardFilterId) => updateActiveBoard((prev) => ({ ...prev, boardFilter: id }))}
        onCustomBgColorChange={(color) => updateActiveBoard((prev) => ({ ...prev, customBgColor: color }))}
        onCustomBgImageChange={(img) => updateActiveBoard((prev) => ({ ...prev, customBgImage: img }))}
        onToggleSignature={() =>
          updateActiveBoard((prev) => ({ ...prev, showSignature: prev.showSignature === false }))
        }
        ratioId={state.ratioId}
        onRatioChange={handleRatioChange}
        showClockGuide={state.showClockSafeZone}
        onToggleClockGuide={() =>
          updateActiveBoard((prev) => ({ ...prev, showClockSafeZone: !prev.showClockSafeZone }))
        }
        soundEnabled={state.soundEnabled}
        onToggleSound={() => updateActiveBoard((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenExport={() => {
          setExportInitialTab('png');
          setExportBaItemId(null);
          setShowExport(true);
        }}
        astroEnabled={state.astro.enabled}
      />

      {import.meta.env.VITE_PREVIEW_MODE === 'monthly-plan-v2' && isIsolatedPreviewMode() && (
        <div id="mpv2-preview-banner" className="mpv2-preview-banner" role="region" aria-label="Preview">
          <div className="mpv2-preview-stamp">
            <span className="mpv2-preview-dot" aria-hidden="true" />
            <strong>PREVIEW</strong>
            <span>{getPreviewBuildStamp()}</span>
          </div>
          <div className="mpv2-preview-demos">
            <button
              id="btn-demo-11-inspiration"
              type="button"
              className={`mpv2-demo-btn ${state.id === 'preview-demo-11-inspiration' ? 'active' : ''}`}
              onClick={() => handleLoadPreviewDemo('demo-11-inspiration')}
            >
              {lang === 'tr' ? '11 Görsel (Boş Plan)' : '11 Photos (Empty)'}
            </button>
            <button
              id="btn-demo-july-2027"
              type="button"
              className={`mpv2-demo-btn ${state.id === 'preview-demo-july-2027' ? 'active' : ''}`}
              onClick={() => handleLoadPreviewDemo('demo-july-2027')}
            >
              {lang === 'tr' ? 'Temmuz 2027' : 'July 2027'}
            </button>
            <button
              id="btn-demo-legacy-v1"
              type="button"
              className={`mpv2-demo-btn ${state.id === 'preview-demo-legacy-v1' ? 'active' : ''}`}
              onClick={() => handleLoadPreviewDemo('demo-legacy-v1')}
            >
              {lang === 'tr' ? 'Eski Pano (V1)' : 'Legacy (V1)'}
            </button>
            <button
              id="btn-demo-reset"
              type="button"
              className="mpv2-demo-btn mpv2-demo-reset"
              onClick={handleResetPreviewDemos}
            >
              {lang === 'tr' ? 'Sıfırla' : 'Reset'}
            </button>
          </div>
        </div>
      )}

      {storageLoadError && (
        <div
          id="storage-error-banner"
          role="alert"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            padding: '10px 16px',
            background: '#FEF3F2',
            borderBottom: '1px solid #FECDCA',
            color: '#912018',
            fontSize: 13,
            fontWeight: 500,
            zIndex: 25,
          }}
        >
          <span>
            {(() => {
              const code = storageErrorMeta?.code;
              if (code === 'INCOMPATIBLE_SCHEMA' || code === 'SCHEMA_CONFLICT') {
                return lang === 'tr'
                  ? 'Bu cihazdaki panolar daha yeni bir MINE sürümüyle kaydedilmiş — verilerini korumak için otomatik kayıt duraklatıldı. Lütfen sayfayı yenile.'
                  : 'Boards on this device were saved by a newer MINE version — auto-save is paused to protect your data. Please refresh.';
              }
              if (code === 'IDB_SECURITY_ERROR' || code === 'IDB_UNAVAILABLE') {
                return lang === 'tr'
                  ? 'Bu tarayıcı modu (ör. gizli sekme veya uygulama içi tarayıcı) yerel depolamayı kısıtlıyor — otomatik kayıt şu an kapalı. Çalışmanı korumak için .mine.json yedeği alabilirsin.'
                  : 'This browser mode (e.g. private browsing or an in-app browser) restricts local storage — auto-save is currently paused. Export a .mine.json backup to keep your work.';
              }
              if (code === 'ALL_BOARDS_UNREADABLE') {
                return lang === 'tr'
                  ? 'Kayıtlı pano kayıtlarına bu oturumda ulaşılamadı — mevcut verilerini korumak için otomatik kayıt duraklatıldı.'
                  : 'Your saved board records could not be read in this session — auto-save is paused to protect your existing data.';
              }
              return lang === 'tr'
                ? 'Kayıtlı panoların geçici olarak okunamadı — verilerini korumak için otomatik kayıt duraklatıldı.'
                : 'Your saved boards could not be read temporarily — auto-save is paused to protect your existing data.';
            })()}
            {hasPausedEdits && (
              <span style={{ display: 'block', fontSize: 12, fontWeight: 400, marginTop: 2 }}>
                {lang === 'tr'
                  ? 'Şu an yaptığın düzenlemeler otomatik kaydedilmiyor; tekrar denediğinde ayrı taslak olarak korunur ya da hemen yedekleyebilirsin.'
                  : 'Current edits are not auto-saving; retrying preserves them as a separate draft, or you can export a backup now.'}
              </span>
            )}
          </span>
          {storageErrorMeta?.code === 'INCOMPATIBLE_SCHEMA' ||
          storageErrorMeta?.code === 'SCHEMA_CONFLICT' ? (
            <button
              id="btn-refresh-storage-schema"
              type="button"
              className="btn-secondary"
              style={{ height: 32, padding: '0 12px', fontSize: 12 }}
              onClick={() => window.location.reload()}
            >
              {lang === 'tr' ? 'Sayfayı Yenile' : 'Refresh Page'}
            </button>
          ) : (
            <button
              id="btn-retry-storage-load"
              type="button"
              className="btn-secondary"
              style={{ height: 32, padding: '0 12px', fontSize: 12 }}
              disabled={storageRetrying}
              onClick={() => void hydrateFromStorage()}
            >
              {storageRetrying
                ? lang === 'tr'
                  ? 'Deneniyor…'
                  : 'Retrying…'
                : lang === 'tr'
                  ? 'Tekrar Dene'
                  : 'Retry'}
            </button>
          )}
          <button
            id="btn-storage-backup-json"
            type="button"
            className="btn-secondary"
            style={{ height: 32, padding: '0 12px', fontSize: 12 }}
            onClick={() => void handleExportBackup()}
          >
            {lang === 'tr' ? '.mine.json Yedekle' : 'Export .mine.json'}
          </button>
        </div>
      )}

      {!storageLoadError && storageSaveIssue && (
        <div
          id="storage-save-error-banner"
          role="alert"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            padding: '10px 16px',
            background: '#FFF8EC',
            borderBottom: '1px solid #F3D9A4',
            color: '#7A4F01',
            fontSize: 13,
            fontWeight: 500,
            zIndex: 25,
          }}
        >
          <span>
            {storageSaveIssue.quotaExceeded
              ? lang === 'tr'
                ? 'Cihaz depolama alanı doldu — son değişikliklerin otomatik kaydedilemedi. Birkaç büyük görseli sadeleştirebilir veya .mine.json yedeği alabilirsin.'
                : 'Device storage is full — your latest changes could not auto-save. Trim a few large images or export a .mine.json backup.'
              : lang === 'tr'
                ? 'Otomatik kayıt şu an cihaz hafızasına yazılamıyor — çalışmanı korumak için tekrar deneyebilir veya .mine.json yedeği alabilirsin.'
                : 'Auto-save could not write to device storage — retry saving or export a .mine.json backup to keep your work.'}
          </span>
          <button
            id="btn-retry-storage-save"
            type="button"
            className="btn-secondary"
            style={{ height: 32, padding: '0 12px', fontSize: 12 }}
            onClick={() => void persistWorkspaceNow(latestWorkspaceRef.current, 'manual_retry')}
          >
            {lang === 'tr' ? 'Tekrar Kaydet' : 'Retry Save'}
          </button>
          <button
            id="btn-storage-save-backup-json"
            type="button"
            className="btn-secondary"
            style={{ height: 32, padding: '0 12px', fontSize: 12 }}
            onClick={() => void handleExportBackup()}
          >
            {lang === 'tr' ? '.mine.json Yedekle' : 'Export .mine.json'}
          </button>
        </div>
      )}

      {/* Hidden File Input for Multi-Image Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files) {
            addUploadedFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Hidden File Input for Layout-Preserving 1-Click Photo Replacement */}
      <input
        ref={replaceFileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleReplaceItemPhotoFromFile(file);
            e.target.value = '';
          }
        }}
      />

      {/* TAB 1: Interactive Minimalist Vision Board Studio */}
      {activeTab === 'studio' && (
        <main className="studio-main">
          <BoardCanvas
            state={state}
            lang={lang}
            selectedId={selectedId}
            peekRealDepthId={peekRealDepthId}
            flippedId={flippedId}
            warpMode={warpMode}
            focusMode={focusMode}
            isHydrating={isHydrating}
            expectStudioControls={hadSavedBoardHint}
            canUndo={past.length > 0}
            canRedo={future.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            captionFocusId={captionFocusId}
            onCaptionFocusHandled={() => setCaptionFocusId(null)}
            onToggleFocusMode={() => setFocusMode((v) => !v)}
            onMoveItemLayer={handleMoveItemLayer}
            onSelect={(id) => {
              if (id) setHasSelectedPhotoOnce(true);
              setSelectedId(id);
              setPeekRealDepthId(null);
              if (id !== selectedId) {
                setWarpMode(false);
                setFlippedId(null);
              }
            }}
            onToggleFlipCard={(id) => {
              if (id) {
                const target = state.items.find((i) => i.id === id);
                if (target?.locked) return;
                setOnboardingGoalFlipped(true);
              }
              setFlippedId(id);
              setWarpMode(false);
            }}
            onOpenBeforeAfter={(itemId) => {
              setFlippedId(null);
              setExportInitialTab('before-after');
              setExportBaItemId(itemId);
              setShowExport(true);
            }}
            onUpdateItem={handleUpdateItem}
            onActivateItemInPlan={handleActivateItemInPlan}
            onRemoveItemFromPlan={handleRemoveItemFromPlan}
            onUpdatePersonalMantra={(nextMantra) => {
              const cleaned = nextMantra?.trim().slice(0, 120) || undefined;
              if (cleaned === state.personalMantra) return;
              updateActiveBoard(
                (prev) => ({
                  ...prev,
                  personalMantra: cleaned,
                }),
                true
              );
            }}
            onDoubleClickItem={(item) => {
              if (item.locked) return;
              setSelectedId(item.id);
              setShowGoalModal(true);
            }}
            onDropFiles={addUploadedFiles}
            onTriggerUpload={() => fileInputRef.current?.click()}
            onLoadSampleBoard={handleLoadFullSampleBoard}
            onOpenTemplates={() => setShowBoardsModal(true)}
            onOpenGallery={() => openGallery('all')}
            onOpenPinterest={() => openGallery('pinterest')}
            onOpenGuidedBuilder={() => setShowGuidedBuilder(true)}
            onOpenGuide={() => setShowGuide(true)}
            onAutoArrange={handleAutoArrange}
            onSelectAutoLayout={handleSelectAutoLayout}
            onShuffleArrange={handleShuffleArrange}
            autoLayoutMode={autoLayoutMode}
            autoLayoutLabel={autoLayoutMode ? getAutoLayoutLabel(autoLayoutMode, lang) : undefined}
          />

          <FloatingToolbar
            lang={lang}
            isBoardEmpty={isHydrating ? !hadSavedBoardHint : isBoardEmpty}
            selectedItem={selectedItem}
            flippedId={flippedId}
            warpMode={warpMode}
            hasSelfPortrait={hasSelfPortrait}
            onDeselect={() => {
              setSelectedId(null);
              setFlippedId(null);
              setWarpMode(false);
            }}
            onToggleWarp={() => {
              if (selectedItem?.locked) return;
              setFlippedId(null);
              setWarpMode((w) => !w);
            }}
            onToggleFlipCard={() => {
              if (!selectedItem || selectedItem.type !== 'image' || selectedItem.locked) return;
              setWarpMode(false);
              setFlippedId((curr) => (curr === selectedItem.id ? null : selectedItem.id));
            }}
            onDuplicateSelected={handleDuplicateSelected}
            onResetCorners={() => {
              if (!selectedItem || selectedItem.locked) return;
              handleUpdateItem(
                selectedItem.id,
                { corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'] },
                true
              );
            }}
            onOpenCutout={() => {
              if (selectedItem?.locked) return;
              setShowCutout(true);
            }}
            onReplaceFromDevice={() => {
              if (!selectedItem || selectedItem.type !== 'image' || selectedItem.locked) return;
              setReplacingItemId(selectedItem.id);
              replaceFileInputRef.current?.click();
            }}
            onReplaceFromGallery={() => {
              if (!selectedItem || selectedItem.type !== 'image' || selectedItem.locked) return;
              setReplacingItemId(selectedItem.id);
              setGalleryInitialTab('all');
              setShowGallery(true);
            }}
            onOpenGoalModal={() => {
              if (selectedItem?.locked) return;
              setShowGoalModal(true);
            }}
            onFocusPolaroidCaption={() => {
              if (!selectedItem || selectedItem.locked) return;
              setFlippedId(null);
              setWarpMode(false);
              setCaptionFocusId(selectedItem.id);
            }}
            onUpdateSelected={(patch) => {
              if (!selectedItem) return;
              // Allow toggling `locked` itself; guard all other mutations when locked
              if (selectedItem.locked && patch.locked === undefined) return;
              handleUpdateItem(selectedItem.id, patch, true);
            }}
            onLiveOpacityChange={handleLiveOpacityChange}
            onCommitOpacity={handleCommitOpacity}
            onNudgeSelected={handleNudgeSelected}
            onSetAsBackground={handleSetSelectedAsBackground}
            onMoveLayer={handleMoveLayer}
            onDeleteSelected={handleDeleteSelected}
            onUploadClick={() => fileInputRef.current?.click()}
            onToggleGallery={() => {
              if (showGallery) {
                setReplacingItemId(null);
                setShowGallery(false);
              } else {
                openGallery('all');
              }
            }}
            onOpenPinterest={() => openGallery('pinterest')}
            onOpenAddText={() => setShowAddText(true)}
            onOpenSelfFinale={() => setShowSelfFinale(true)}
          />
        </main>
      )}

      {/* TAB 2: Monthly Action Plan with 2-way ACHIEVED Sync + Quick-Tag + Inline Step Edit + Calendar Export */}
      {activeTab === 'plan' && (
        <Suspense fallback={lazyFallback}>
          <MonthlyPlanView
            key={`plan-${state.id}`}
            lang={lang}
            board={state}
            boardTitle={state.title}
            year={state.year}
            items={state.items}
            steps={state.monthlySteps}
            timeCapsule={state.timeCapsule && !state.timeCapsule.openedAt ? state.timeCapsule : undefined}
            hasLegacyBackup={Boolean(activeBoardLegacyBackup)}
            legacyBackup={activeBoardLegacyBackup}
            canUndo={past.length > 0}
            onUndo={handleUndo}
            onToggleStep={handleTogglePlanStep}
            onUpdateStep={handleUpdatePlanStep}
            onDeleteStep={handleDeletePlanStep}
            onAddStep={handleAddPlanStep}
            onMoveStep={handleMovePlanStep}
            onMoveGoalItemMonth={handleMoveGoalItemMonth}
            onToggleBoardItemAchieved={handleToggleBoardItemAchieved}
            onQuickTagItem={handleQuickTagItem}
            onRemoveGoalFromPlan={handleRemoveItemFromPlan}
            onJumpToBoardItem={handleJumpToBoardItem}
            onUpgradeLegacyToV2={() => {
              void handleUpgradeLegacyBoardToV2();
            }}
            onRevertLegacyFromV2={(mode) => {
              void handleRevertLegacyBoardFromV2(mode);
            }}
            onRegeneratePlan={handleRegeneratePlan}
            onExportIcsToast={(msg) => triggerToast(msg || t(lang, 'calendarExportIcsToast'))}
          />
        </Suspense>
      )}

      {/* TAB 3: Optional Daily Astrology, Retrogrades, Ascendant & Living Plan Actions */}
      {activeTab === 'astrology' && (
        <Suspense fallback={lazyFallback}>
          <AstrologyView
            key={`astro-${state.id}`}
            lang={lang}
            astro={state.astro}
            boardTitle={state.title}
            year={state.year}
            items={state.items}
            monthlySteps={state.monthlySteps}
            plannerVersion={state.plannerVersion}
            capsuleUnlockDate={
              state.timeCapsule && !state.timeCapsule.openedAt ? state.timeCapsule.unlockDate : undefined
            }
            onChangeAstro={handleChangeAstro}
            boardId={state.id}
            onSyncAstroPlanSteps={handleSyncAstroPlanSteps}
            onOpenMonthlyPlan={() => setActiveTab('plan')}
            onOpenInstall={openInstallModal}
            onOpenNotificationSettings={() => setShowRitual(true)}
            onExportIcsToast={(msg) => triggerToast(msg || t(lang, 'calendarExportIcsToast'))}
          />
        </Suspense>
      )}

      {/* TAB 4: Dedicated Editorial Time Capsule Desk (key resets drafts & scroll per board/tab!) */}
      {activeTab === 'capsule' && (
        <Suspense fallback={lazyFallback}>
          <TimeCapsuleView
            key={`capsule-${state.id}`}
            state={state}
            lang={lang}
            onBackToStudio={() => setActiveTab('studio')}
            onSealCapsule={(capsule) => {
              updateActiveBoard((prev) => ({ ...prev, timeCapsule: capsule }));
              playSealChime(state.soundEnabled);
              trackFunnelEvent('capsule_sealed', { mode: capsule.lockMode || 'strict' });
              triggerToast(t(lang, 'capsuleSealedToast'));
              // Silently sync unlock date if user already opted into Web Push
              void import('./utils/pushNotifications')
                .then(({ loadPushAstroSigns, syncPushSubscriptionIfActive }) => {
                  const signs = loadPushAstroSigns();
                  return syncPushSubscriptionIfActive({
                    lang,
                    sunSign: signs.sunSign || (state.astro?.enabled ? state.astro.zodiacSign : undefined),
                    risingSign: signs.risingSign,
                    capsuleUnlockDate: capsule.unlockDate,
                  });
                })
                .catch(() => {});
            }}
            onOpenCapsule={(decrypted) => {
              updateActiveBoard((prev) =>
                prev.timeCapsule
                  ? {
                      ...prev,
                      timeCapsule: {
                        ...prev.timeCapsule,
                        message: decrypted?.message ?? prev.timeCapsule.message,
                        promises: decrypted?.promises ?? prev.timeCapsule.promises,
                        openedAt: new Date().toISOString(),
                        encryptedPayload: undefined,
                        payloadIv: undefined,
                        timelockRound: undefined,
                        timelockWrappedKey: undefined,
                        passcodeWrappedKey: undefined,
                        passcodeWrapIv: undefined,
                        pbkdf2Iterations: undefined,
                      },
                    }
                  : prev
              );
              playSealChime(state.soundEnabled);
            }}
            onResetCapsule={() => {
              updateActiveBoard((prev) => ({ ...prev, timeCapsule: undefined }));
            }}
            onCalendarDownloaded={(msg) => triggerToast(msg || t(lang, 'calendarExportIcsToast'))}
            onExportBackup={() => void handleExportBackup()}
            onOpenInstall={openInstallModal}
            onOpenNotificationSettings={() => setShowRitual(true)}
            isIosSafariNonStandalone={isIosSafariNonStandalone}
            isAppInstalled={isAppInstalled}
            defaultUnlockDate={capsuleDefaultUnlockDate}
          />
        </Suspense>
      )}

      {/* 344-Photo Full HD Zero-Duplicate Inspiration Library + Pinterest Importer + 18 Editorial Stickers Modal */}
      {showGallery && (
        <Suspense fallback={null}>
          <InspirationModal
            lang={lang}
            initialCollection={galleryInitialTab}
            initialPinterestUrl={pendingPinterestUrl}
            existingBoardSrcs={state.items
              .filter((it) => it.type === 'image')
              .flatMap((it) => [it.src, it.originalSrc].filter((s): s is string => Boolean(s)))}
            replaceMode={Boolean(replacingItemId)}
            onInitialPinterestHandled={() => setPendingPinterestUrl(null)}
            onClose={() => {
              setPendingPinterestUrl(null);
              setReplacingItemId(null);
              setGalleryInitialTab('all');
              setShowGallery(false);
            }}
            onAddPhoto={handleAddInspirationPhoto}
            onAddPhotosBatch={handleAddInspirationPhotosBatch}
            onPickReplacementPhoto={handleReplaceItemPhotoFromGallery}
            onAddSticker={handleAddSticker}
            onAddCustomUrl={handleAddCustomUrl}
            onAddCustomUrlsBatch={handleAddCustomUrlsBatch}
            onAddFiles={(files) => {
              addUploadedFiles(files);
              triggerToast(t(lang, 'galleryPasteClipboardSuccess'));
            }}
            onLoadFullPreset={handleLoadFullSampleBoard}
          />
        </Suspense>
      )}

      {/* Optional 2-Step Guided Vision Board Builder */}
      {showGuidedBuilder && (
        <Suspense fallback={null}>
          <GuidedBoardModal
            lang={lang}
            defaultYear={state.year}
            onClose={() => setShowGuidedBuilder(false)}
            onComplete={handleCompleteGuidedBuilder}
          />
        </Suspense>
      )}

      {/* Multi-Board Manager & JSON Backup Modal */}
      {showBoardsModal && (
        <BoardsModal
          lang={lang}
          boards={workspace.boards}
          activeBoardId={workspace.activeBoardId}
          onClose={() => setShowBoardsModal(false)}
          onSelectBoard={handleSelectBoard}
          onCreateBoard={handleCreateBoard}
          onDuplicateActiveBoard={handleDuplicateBoard}
          onCreateBoardFromTemplate={handleCreateBoardFromTemplate}
          onRenameActiveBoard={handleRenameActiveBoard}
          onUpdateActivePeriod={handleUpdateActivePeriod}
          onUpdateActiveYear={handleUpdateActiveYear}
          onClearActiveBoard={handleClearActiveBoard}
          onDeleteBoard={handleDeleteBoard}
          onExportBackup={() => void handleExportBackup()}
          onImportBackup={handleImportBackup}
          onResetAllData={() => void handleResetAllLocalData()}
          onOpenLegal={openLegal}
          onOpenProWaitlist={openProWaitlist}
        />
      )}

      {/* 60-Second Fullscreen Mind Movie Cinema Mode */}
      {showMindMovie && (
        <Suspense fallback={null}>
          <MindMovieModal
            state={state}
            lang={lang}
            onClose={() => setShowMindMovie(false)}
          />
        </Suspense>
      )}

      {showCutout && selectedItem && selectedItem.type === 'image' && (
        <CutoutModal
          item={selectedItem}
          lang={lang}
          soundEnabled={state.soundEnabled}
          onClose={() => setShowCutout(false)}
          onApply={handleApplyCutout}
        />
      )}

      {showSelfFinale && (
        <SelfFinaleModal
          lang={lang}
          initialMantra={state.personalMantra}
          onClose={() => setShowSelfFinale(false)}
          onComplete={handleCompleteSelfFinale}
        />
      )}

      {showGoalModal && selectedItem && (
        <GoalNoteModal
          item={selectedItem}
          lang={lang}
          year={state.year}
          theme={resolveBoardTheme(state)}
          plannerVersion={state.plannerVersion}
          onClose={() => setShowGoalModal(false)}
          onSave={handleSaveGoalNote}
        />
      )}

      {showAddText && (
        <AddTextModal
          lang={lang}
          theme={resolveBoardTheme(state)}
          onClose={() => setShowAddText(false)}
          onAdd={handleAddTextItem}
        />
      )}

      {showExport && (
        <Suspense fallback={null}>
          <ExportModal
            state={state}
            lang={lang}
            initialTab={exportInitialTab}
            initialBeforeAfterItemId={exportBaItemId}
            onUpdateItem={handleUpdateItem}
            onRatioChange={handleRatioChange}
            onOpenRitual={() => setShowRitual(true)}
            onOpenMonthlyPlan={() => setActiveTab('plan')}
            onOpenTimeCapsule={() => setActiveTab('capsule')}
            onOpenFeedback={openFeedback}
            onOpenInstall={openInstallModal}
            isIosSafariNonStandalone={isIosSafariNonStandalone}
            onOpenProWaitlist={openProWaitlist}
            onClose={() => setShowExport(false)}
            onDownloaded={(customMsg) => {
              setOnboardingExported(true);
              trackFunnelEvent('exported_output');
              triggerToast(customMsg || t(lang, 'exportSuccessToast'));
            }}
          />
        </Suspense>
      )}

      {showRitual && (
        <Suspense fallback={null}>
          <RitualModal
            state={state}
            lang={lang}
            onClose={() => setShowRitual(false)}
            onUpdateRitual={(ritual: VisionRitualState) =>
              updateActiveBoard((prev) => ({ ...prev, ritual }))
            }
            onOpenMindMovie={() => setShowMindMovie(true)}
            onToggleItemAchieved={handleToggleBoardItemAchieved}
            onOpenInstall={openInstallModal}
            onToast={triggerToast}
          />
        </Suspense>
      )}

      {showGuide && (
        <Suspense fallback={null}>
          <GuideModal
            lang={lang}
            hasItems={state.items.length > 0}
            onClose={() => setShowGuide(false)}
            onNavigateTab={(tab) => {
              setActiveTab(tab);
              if (tab !== 'studio') setFocusMode(false);
              setWarpMode(false);
              setFlippedId(null);
            }}
            onLoadSampleBoard={handleLoadFullSampleBoard}
            onShareApp={handleShareApp}
            onOpenLegal={openLegal}
            onOpenFeedback={openFeedback}
            onOpenInstallApp={!isAppInstalled ? openInstallModal : undefined}
            onStartInteractiveTour={() => {
              setActiveTab('studio');
              setFocusMode(false);
              setTourActive(true);
            }}
          />
        </Suspense>
      )}

      {showFeedback && (
        <Suspense fallback={null}>
          <FeedbackModal
            lang={lang}
            onClose={closeFeedback}
            onToast={triggerToast}
          />
        </Suspense>
      )}

      {proWaitlistSource && (
        <Suspense fallback={null}>
          <ProWaitlistModal
            lang={lang}
            source={proWaitlistSource}
            onClose={() => setProWaitlistSource(null)}
            onToast={triggerToast}
          />
        </Suspense>
      )}

      {showInstallModal && (
        <Suspense fallback={null}>
          <InstallAppModal
            lang={lang}
            platformInfo={installPlatformInfo}
            canTriggerNativePrompt={Boolean(deferredInstallPrompt)}
            installedJustNow={installedJustNow}
            onTriggerNativeInstall={handleTriggerNativeInstall}
            onClose={closeInstallModal}
            onToast={triggerToast}
          />
        </Suspense>
      )}

      {legalTab && (
        <Suspense fallback={null}>
          <LegalModal
            key={legalTab}
            lang={lang}
            initialTab={legalTab}
            onClose={closeLegal}
          />
        </Suspense>
      )}

      {pendingSharedLayout && (
        <Suspense fallback={null}>
          <SharedLayoutModal
            payload={pendingSharedLayout}
            lang={lang}
            onAccept={() => void handleAcceptSharedLayout()}
            onClose={closeSharedLayout}
          />
        </Suspense>
      )}

      {showAccountModal && (
        <Suspense fallback={null}>
          <AccountModal
            lang={lang}
            user={cloudUser}
            syncState={cloudSyncState}
            lastSyncedAt={cloudLastSyncedAt}
            boardCount={workspace.boards.length}
            onUserChange={(nextUser) => {
              setCloudUser(nextUser);
              if (!nextUser) {
                cloudSyncedUserRef.current = null;
                cloudRevisionRef.current = 0;
                setCloudSyncState('idle');
                setCloudLastSyncedAt(null);
              }
            }}
            onSyncNow={handleCloudSyncNow}
            onOpenPrivacy={() => {
              setShowAccountModal(false);
              openLegal('privacy');
            }}
            onClose={() => setShowAccountModal(false)}
          />
        </Suspense>
      )}

      {(() => {
        const journeyNow = getJourneyNow();
        const showJourneyEntry =
          !journeyEntryDismissed &&
          !tourActive &&
          activeTab === 'studio' &&
          !focusMode &&
          !anyModalOpen &&
          !selectedId &&
          !flippedId &&
          isPromoVisible(NEWYEAR_2027, journeyNow);
        const hasEnoughPhotos = state.items.filter((i) => i.type === 'image').length >= 2;
        const showTour = tourActive && !anyModalOpen && !focusMode && hasEnoughPhotos;
        const showInvite =
          !showJourneyEntry &&
          !tourActive &&
          !onboardingDismissed &&
          activeTab === 'studio' &&
          !focusMode &&
          !anyModalOpen &&
          !selectedId &&
          !flippedId &&
          hasEnoughPhotos;
        if (showJourneyEntry) {
          return (
            <JourneyEntryCard
              lang={lang}
              def={NEWYEAR_2027}
              boards={workspace.boards}
              activeBoardId={workspace.activeBoardId}
              getNow={getJourneyNow}
              onOpen={() => setJourneyCampaignId(NEWYEAR_2027.id)}
              onDismiss={() => setJourneyEntryDismissed(true)}
            />
          );
        }
        if (!showTour && !showInvite) return null;
        return (
          <StudioNextStepsBar
            lang={lang}
            mode={showTour ? 'tour' : 'invite'}
            activeTab={activeTab}
            items={state.items}
            selectedItemId={selectedId}
            flippedItemId={flippedId}
            hasSelectedItem={Boolean(selectedId)}
            hasFlippedItem={Boolean(flippedId)}
            flags={{
              selectedPhoto: hasSelectedPhotoOnce,
              arranged: onboardingArranged,
              flippedGoal: onboardingGoalFlipped,
              visitedTabs: onboardingVisitedTabs,
              exported: onboardingExported,
            }}
            onStartTour={() => setTourActive(true)}
            onDismiss={dismissOnboardingStrip}
            onCompleteTour={() => {
              dismissOnboardingStrip();
              triggerToast(
                lang === 'tr'
                  ? 'Harikasın! Artık stüdyon tamamen senin.'
                  : 'You’re all set! The studio is all yours.'
              );
            }}
            onSelectPhoto={(photoId) => {
              const targetPhoto = state.items.find(
                (i) => i.id === photoId && i.type === 'image' && !i.locked
              );
              if (targetPhoto) {
                setHasSelectedPhotoOnce(true);
                setSelectedId(targetPhoto.id);
                setFlippedId(null);
                setWarpMode(false);
              }
            }}
            onDeselectItem={() => {
              setSelectedId(null);
              setFlippedId(null);
              setWarpMode(false);
            }}
            onEnsureStudioTab={() => {
              setActiveTab('studio');
              setFocusMode(false);
            }}
            onTriggerShuffle={handleShuffleArrange}
            onFlipPhoto={(photoId) => {
              const targetPhoto = state.items.find(
                (i) => i.id === photoId && i.type === 'image' && !i.locked
              );
              if (targetPhoto) {
                setHasSelectedPhotoOnce(true);
                setOnboardingGoalFlipped(true);
                setSelectedId(targetPhoto.id);
                setFlippedId(targetPhoto.id);
                setWarpMode(false);
              }
            }}
            onCloseFlippedCard={() => {
              setFlippedId(null);
              setSelectedId(null);
            }}
            onOpenSelfFinale={() => setShowSelfFinale(true)}
            onOpenExport={() => {
              setExportInitialTab('png');
              setShowExport(true);
            }}
            onOpenFeedback={openFeedback}
          />
        );
      })()}

      {activeTab === 'studio' && !focusMode && !anyModalOpen && !isCalmEmptyStudio && (
        <div className="studio-corner-pills">
          <button
            id="btn-studio-feedback"
            type="button"
            className="studio-feedback-pill"
            onClick={openFeedback}
            title={lang === 'tr' ? 'Öneri veya fikir bırak' : 'Share an idea or feedback'}
          >
            <MessageSquarePlus size={14} strokeWidth={1.9} />
            <span>{lang === 'tr' ? 'Öneri Bırak' : 'Feedback'}</span>
          </button>
          {!isAppInstalled && (
            <button
              id="btn-studio-install"
              type="button"
              className="studio-feedback-pill studio-install-pill"
              onClick={openInstallModal}
              title={
                lang === 'tr'
                  ? 'MINE’ı telefonuna veya bilgisayarına uygulama olarak kur'
                  : 'Install MINE as an app on your phone or desktop'
              }
            >
              <Smartphone size={14} strokeWidth={1.9} />
              <span>{lang === 'tr' ? 'Uygulamayı Kur' : 'Install App'}</span>
            </button>
          )}
        </div>
      )}

      {journeyCampaignId && (
        <Suspense fallback={null}>
          <JourneyModal
            lang={lang}
            def={CAMPAIGNS[journeyCampaignId] ?? NEWYEAR_2027}
            boards={workspace.boards}
            activeBoardId={workspace.activeBoardId}
            getNow={getJourneyNow}
            onClose={closeJourneyModal}
            onApply={(boardId, updater, recordHistory) => {
              dispatch({ type: 'UPDATE_BOARD_BY_ID', boardId, updater, recordHistory });
            }}
            onCreateBoard={() => {
              const next = createBoard(lang, {
                title: `MINE ${NEWYEAR_2027.boardYear}`,
                year: NEWYEAR_2027.boardYear,
                ratioId: state.ratioId,
                withSample: false,
              });
              dispatch({ type: 'CREATE_BOARD', board: next });
              setSelectedId(null);
              setFlippedId(null);
              setWarpMode(false);
              return next.id;
            }}
            onOpenGallery={() => {
              closeJourneyModal();
              openGallery('all');
            }}
            onOpenTab={(tab) => {
              closeJourneyModal();
              if (tab === 'capsule') setCapsuleDefaultUnlockDate('2027-12-31');
              setActiveTab(tab);
              setFocusMode(false);
            }}
            onOpenRituals={() => {
              closeJourneyModal();
              setShowRitual(true);
            }}
            onOpenExport={(boardId) => {
              closeJourneyModal();
              if (boardId !== workspace.activeBoardId) {
                dispatch({ type: 'SELECT_BOARD', boardId });
              }
              setExportInitialTab('mockup');
              setShowExport(true);
            }}
            onReviewBoard={(boardId) => {
              closeJourneyModal();
              if (boardId !== workspace.activeBoardId) {
                dispatch({ type: 'SELECT_BOARD', boardId });
              }
              setActiveTab('studio');
              setFocusMode(false);
            }}
          />
        </Suspense>
      )}

      {toast && <div className="toast-pill">{toast}</div>}
    </div>
    </FocusHost>
  );
}

export default App;
