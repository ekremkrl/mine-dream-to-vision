import { useCallback, useEffect, useRef, useState } from 'react';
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
  type WorkspaceState,
} from './types/board';
import { buildSampleBoardItems } from './data/samples';
import { resolveBoardTheme } from './data/themes';
import type { InspirationPhoto } from './data/inspirationCatalog';
import type { EditorialSticker } from './data/stickers';
import { t } from './i18n/translations';
import {
  exportBoardToJsonFile,
  fileToOptimizedDataUrl,
  loadImage,
  loadWorkspaceFromDB,
  parseImportedBoardJson,
  saveWorkspaceToDB,
} from './utils/storage';
import { reflowItemsForRatio } from './utils/geometry';
import { generateMonthlyPlanFromBoard } from './utils/planner';
import { playPasteSound, playSealChime, playStampSound } from './utils/sound';
import { TopBar } from './components/TopBar';
import { BoardCanvas } from './components/BoardCanvas';
import { FloatingToolbar } from './components/FloatingToolbar';
import { InspirationModal } from './components/InspirationModal';
import { BoardsModal } from './components/BoardsModal';
import { CutoutModal } from './components/CutoutModal';
import { SelfFinaleModal } from './components/SelfFinaleModal';
import { GoalNoteModal } from './components/GoalNoteModal';
import { AddTextModal } from './components/AddTextModal';
import { MonthlyPlanView } from './components/MonthlyPlanView';
import { AstrologyView } from './components/AstrologyView';
import { ExportModal, type ExportTab } from './components/ExportModal';
import { MindMovieModal } from './components/MindMovieModal';
import { TimeCapsuleModal } from './components/TimeCapsuleModal';

function detectInitialLang(): Language {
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
  if (typeof window !== 'undefined' && window.innerWidth < 768) {
    return 'phone';
  }
  return 'desktop';
}

function createBoard(
  lang: Language,
  options: { id?: string; title?: string; ratioId?: BoardRatioId; withSample?: boolean } = {}
): BoardState {
  const ratioId = options.ratioId ?? detectInitialRatio();
  const dims = BOARD_RATIOS[ratioId];
  const initialItems: BoardItem[] = options.withSample
    ? buildSampleBoardItems(dims.width, dims.height, lang)
    : [];

  return {
    id: options.id || `board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: options.title || 'MINE 2027',
    year: 2027,
    updatedAt: new Date().toISOString(),
    themeId: 'minimalist',
    boardFilter: 'none',
    ratioId,
    items: initialItems,
    showClockSafeZone: true,
    soundEnabled: true,
    monthlySteps: generateMonthlyPlanFromBoard(initialItems, lang),
    astro: {
      enabled: true,
      birthDate: '',
      birthTime: '',
      birthCityId: 'istanbul',
      zodiacSign: 'sagittarius',
    },
  };
}

function createInitialWorkspace(lang: Language): WorkspaceState {
  const first = createBoard(lang, { id: 'board-main-2027', title: 'MINE 2027' });
  return {
    activeBoardId: first.id,
    boards: [first],
  };
}

export function App() {
  const [lang, setLang] = useState<Language>(detectInitialLang);
  const [workspace, setWorkspace] = useState<WorkspaceState>(() => createInitialWorkspace(detectInitialLang()));
  const [hydrated, setHydrated] = useState(false);

  // Undo / Redo Stacks (for currently active board)
  const [past, setPast] = useState<BoardItem[][]>([]);
  const [future, setFuture] = useState<BoardItem[][]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [flippedId, setFlippedId] = useState<string | null>(null);
  const [warpMode, setWarpMode] = useState(false);
  const [captionFocusId, setCaptionFocusId] = useState<string | null>(null);

  // Modals
  const [showGallery, setShowGallery] = useState(false);
  const [showBoardsModal, setShowBoardsModal] = useState(false);
  const [showMindMovie, setShowMindMovie] = useState(false);
  const [showTimeCapsule, setShowTimeCapsule] = useState(false);
  const [showCutout, setShowCutout] = useState(false);
  const [showSelfFinale, setShowSelfFinale] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [showAddText, setShowAddText] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [exportInitialTab, setExportInitialTab] = useState<ExportTab>('png');
  const [exportBaItemId, setExportBaItemId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const state: BoardState =
    workspace.boards.find((b) => b.id === workspace.activeBoardId) || workspace.boards[0];

  const updateActiveBoard = useCallback((updater: (prev: BoardState) => BoardState) => {
    setWorkspace((ws) => ({
      ...ws,
      boards: ws.boards.map((b) =>
        b.id === ws.activeBoardId
          ? { ...updater(b), updatedAt: new Date().toISOString() }
          : b
      ),
    }));
  }, []);

  const triggerToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  // Sync HTML lang attribute & persist user choice
  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('mine_lang', lang);
    } catch {
      // Ignore storage access errors
    }
  }, [lang]);

  // Load persisted workspace (or auto-migrate V1.0/V2.0 board & legacy plan steps) on startup
  useEffect(() => {
    const initialLang = detectInitialLang();
    loadWorkspaceFromDB()
      .then((saved) => {
        if (saved && saved.boards.length > 0) {
          const upgradedBoards = saved.boards.map((b) => {
            const needsPlanUpgrade =
              b.monthlySteps.length === 0 || b.monthlySteps.some((s) => !s.source);
            if (!needsPlanUpgrade) return b;
            return {
              ...b,
              monthlySteps: generateMonthlyPlanFromBoard(b.items, initialLang, b.monthlySteps),
            };
          });
          setWorkspace({ ...saved, boards: upgradedBoards });
        }
      })
      .finally(() => setHydrated(true));
  }, []);

  // Debounced Auto-Save to IndexedDB
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      saveWorkspaceToDB(workspace);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [workspace, hydrated]);

  const selectedItem = state.items.find((i) => i.id === selectedId) || null;
  const hasSelfPortrait = state.items.some((i) => i.isSelfPortrait);

  const pushHistory = useCallback((prevItems: BoardItem[]) => {
    setPast((p) => [...p.slice(-24), prevItems]);
    setFuture([]);
  }, []);

  const commitItems = useCallback(
    (updater: (prev: BoardItem[]) => BoardItem[], recordHistory = true) => {
      updateActiveBoard((prev) => {
        const nextItems = updater(prev.items);
        if (recordHistory) {
          pushHistory(prev.items);
        }
        return { ...prev, items: nextItems };
      });
    },
    [pushHistory, updateActiveBoard]
  );

  const handleUndo = useCallback(() => {
    setPast((p) => {
      if (p.length === 0) return p;
      const previous = p[p.length - 1];
      setFuture((f) => [state.items, ...f.slice(0, 24)]);
      updateActiveBoard((curr) => ({ ...curr, items: previous }));
      setWarpMode(false);
      setFlippedId(null);
      return p.slice(0, -1);
    });
  }, [state.items, updateActiveBoard]);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setPast((p) => [...p.slice(-24), state.items]);
      updateActiveBoard((curr) => ({ ...curr, items: next }));
      setWarpMode(false);
      setFlippedId(null);
      return f.slice(1);
    });
  }, [state.items, updateActiveBoard]);

  const handleUpdateItem = useCallback(
    (id: string, patch: Partial<BoardItem>, commitHistory = true) => {
      if (patch.achieved) {
        const curr = state.items.find((it) => it.id === id);
        if (curr && !curr.achieved) playStampSound(state.soundEnabled);
      }
      commitItems(
        (prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)),
        commitHistory
      );
    },
    [commitItems, state.items, state.soundEnabled]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    commitItems((prev) => prev.filter((it) => it.id !== selectedId), true);
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
  }, [selectedId, commitItems]);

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

  // Ratio Change with Smart Auto-Reflow
  const handleRatioChange = useCallback(
    (nextRatioId: BoardRatioId) => {
      if (nextRatioId === state.ratioId) return;
      if (state.items.length > 0) {
        pushHistory(state.items);
      }
      updateActiveBoard((prev) => ({
        ...prev,
        ratioId: nextRatioId,
        items: reflowItemsForRatio(prev.items, prev.ratioId, nextRatioId),
      }));
      setWarpMode(false);
      setFlippedId(null);
      if (state.items.length > 0) {
        triggerToast(t(lang, 'reflowToast'));
      }
    },
    [state.ratioId, state.items, pushHistory, updateActiveBoard, triggerToast, lang]
  );

  // Upload multiple photos via File Picker, Drag & Drop, or Clipboard Paste
  const addUploadedFiles = useCallback(
    async (files: FileList | File[]) => {
      const dims = BOARD_RATIOS[state.ratioId];
      const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (fileArr.length === 0) return;

      const added: BoardItem[] = [];
      let maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
      const topMin = state.ratioId === 'phone' ? 180 : 48;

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
          });
        } catch {
          // Skip invalid image
        }
      }

      if (added.length > 0) {
        commitItems((prev) => [...prev, ...added], true);
        setSelectedId(added[added.length - 1].id);
        setWarpMode(false);
        playPasteSound(state.soundEnabled);
      }
    },
    [state.ratioId, state.items, state.soundEnabled, commitItems]
  );

  // Keyboard shortcuts: Ctrl+Z, Ctrl+Y, Ctrl+D (Duplicate), Delete, Escape, Clipboard Image Paste
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (typing) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && selectedId && activeTab === 'studio') {
        e.preventDefault();
        handleDuplicateSelected();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && activeTab === 'studio') {
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.key === 'Escape') {
        setWarpMode(false);
        setFlippedId(null);
        setSelectedId(null);
        setShowGallery(false);
        setShowBoardsModal(false);
        setShowMindMovie(false);
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (activeTab !== 'studio') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        addUploadedFiles(files);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [activeTab, selectedId, handleUndo, handleRedo, handleDuplicateSelected, handleDeleteSelected, addUploadedFiles]);

  // Add from 120-Photo Curated Inspiration Library
  const handleAddInspirationPhoto = (photo: InspirationPhoto, measuredAspect?: number) => {
    const dims = BOARD_RATIOS[state.ratioId];
    const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const aspect = measuredAspect && measuredAspect > 0.25 && measuredAspect < 4 ? measuredAspect : photo.aspect;
    const w = Math.min(256, Math.round(dims.width * (state.ratioId === 'phone' ? 0.4 : 0.24)));
    const h = Math.max(100, Math.min(340, Math.round(w / aspect)));
    const topSafe = state.ratioId === 'phone' ? 185 : 44;
    const maxX = Math.max(24, dims.width - w - 32);
    const maxY = Math.max(topSafe, dims.height - h - 64);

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
      goalTitle: lang === 'tr' ? photo.titleTr : photo.titleEn,
      goalCategory: photo.category,
      targetMonth: photo.targetMonth,
    };

    pushHistory(state.items);
    updateActiveBoard((prev) => {
      const nextItems = [...prev.items, newItem];
      return {
        ...prev,
        items: nextItems,
        monthlySteps: generateMonthlyPlanFromBoard(nextItems, lang, prev.monthlySteps),
      };
    });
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

  // Add from 18 Minimalist Editorial Stickers
  const handleAddSticker = (sticker: EditorialSticker, dataUrl: string) => {
    const dims = BOARD_RATIOS[state.ratioId];
    const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const baseW = state.ratioId === 'phone' ? 112 : 138;
    const w = Math.round(baseW * Math.min(1.35, Math.max(0.85, sticker.aspect * 0.85)));
    const h = Math.max(64, Math.round(w / Math.max(0.4, sticker.aspect)));
    const topSafe = state.ratioId === 'phone' ? 190 : 60;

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
    };

    commitItems((prev) => [...prev, newItem], true);
    setSelectedId(newItem.id);
    playPasteSound(state.soundEnabled);
  };

  const handleAddCustomUrl = (url: string, aspect: number) => {
    const dims = BOARD_RATIOS[state.ratioId];
    const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const w = Math.min(260, Math.round(dims.width * (state.ratioId === 'phone' ? 0.42 : 0.25)));
    const h = Math.max(100, Math.min(340, Math.round(w / Math.max(0.3, Math.min(3.5, aspect)))));
    const topSafe = state.ratioId === 'phone' ? 190 : 60;

    const newItem: BoardItem = {
      id: `url-${Date.now()}`,
      type: 'image',
      x: Math.round(dims.width / 2 - w / 2),
      y: Math.max(topSafe, Math.round(dims.height / 2 - h / 2)),
      width: w,
      height: h,
      rotation: +((Math.random() - 0.5) * 5).toFixed(1),
      zIndex: maxZ + 1,
      originalSrc: url,
      src: url,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'tape-top',
      tapeColor: 'cream',
      borderStyle: 'minimal',
      shadow: true,
    };

    commitItems((prev) => [...prev, newItem], true);
    setSelectedId(newItem.id);
    playPasteSound(state.soundEnabled);
    triggerToast(lang === 'tr' ? 'Görsel panona eklendi!' : 'Image added to your board!');
  };

  const handleLoadFullSampleBoard = () => {
    const dims = BOARD_RATIOS[state.ratioId];
    const preset = buildSampleBoardItems(dims.width, dims.height, lang);
    pushHistory(state.items);
    updateActiveBoard((prev) => ({
      ...prev,
      items: preset,
      monthlySteps: generateMonthlyPlanFromBoard(preset, lang, prev.monthlySteps),
    }));
    setSelectedId(preset[1]?.id || null);
    setFlippedId(null);
    setShowGallery(false);
    playPasteSound(state.soundEnabled);
  };

  const handleAddTextItem = (payload: {
    text: string;
    fontFamily: NonNullable<BoardItem['fontFamily']>;
    textBg: NonNullable<BoardItem['textBg']>;
    textColor?: string;
    fontSize?: number;
  }) => {
    const dims = BOARD_RATIOS[state.ratioId];
    const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const w = Math.min(280, dims.width - 60);
    const topSafe = state.ratioId === 'phone' ? 228 : 60;
    const newItem: BoardItem = {
      id: `txt-${Date.now()}`,
      type: 'text',
      x: Math.round(dims.width / 2 - w / 2),
      y: Math.max(topSafe, Math.round(dims.height / 2 - 46)),
      width: w,
      height: 92,
      rotation: 0,
      zIndex: maxZ + 1,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'none',
      borderStyle: 'none',
      shadow: false,
      text: payload.text,
      fontFamily: payload.fontFamily,
      textBg: payload.textBg,
      textColor: payload.textColor,
      fontSize: payload.fontSize ?? (payload.fontFamily === 'handwriting' ? 32 : 26),
      goalCategory: 'growth',
      targetMonth: 1,
    };

    commitItems((prev) => [...prev, newItem], true);
    setSelectedId(newItem.id);
    setShowAddText(false);
    playPasteSound(state.soundEnabled);
  };

  const handleApplyCutout = (result: {
    dataUrl: string;
    aspect: number;
    caption?: string;
    borderStyle?: BoardItem['borderStyle'];
  }) => {
    if (!selectedItem) return;
    const nextW = selectedItem.width;
    const nextH = Math.max(60, Math.round(nextW / Math.max(0.25, result.aspect)));
    handleUpdateItem(
      selectedItem.id,
      {
        src: result.dataUrl,
        height: nextH,
        caption: result.caption,
        borderStyle: result.borderStyle ?? 'none',
        decoration: 'none',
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
    const topSafe = state.ratioId === 'phone' ? 185 : 40;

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
      goalTitle: lang === 'tr' ? '2027’nin En İyi Versiyonu' : 'My Best 2027 Self',
      goalCategory: 'growth',
      targetMonth: 12,
    };

    pushHistory(state.items);
    updateActiveBoard((prev) => {
      const filtered = prev.items.filter((i) => !i.isSelfPortrait);
      const nextItems = [...filtered, selfItem];
      return {
        ...prev,
        items: nextItems,
        personalMantra: payload.mantra || prev.personalMantra,
        sealedAt: new Date().toISOString(),
        monthlySteps: generateMonthlyPlanFromBoard(nextItems, lang, prev.monthlySteps),
      };
    });

    setSelectedId(selfItem.id);
    setShowSelfFinale(false);
    playSealChime(state.soundEnabled);
    triggerToast(t(lang, 'sealedBadge'));
  };

  const handleMoveLayer = (dir: 'up' | 'down') => {
    if (!selectedItem) return;
    const sorted = [...state.items].sort((a, b) => a.zIndex - b.zIndex);
    const idx = sorted.findIndex((i) => i.id === selectedItem.id);
    if (dir === 'up' && idx < sorted.length - 1) {
      const swap = sorted[idx + 1];
      commitItems((prev) =>
        prev.map((it) => {
          if (it.id === selectedItem.id) return { ...it, zIndex: swap.zIndex + 1 };
          return it;
        })
      );
    } else if (dir === 'down' && idx > 0) {
      const swap = sorted[idx - 1];
      commitItems((prev) =>
        prev.map((it) => {
          if (it.id === selectedItem.id) return { ...it, zIndex: Math.max(0, swap.zIndex - 1) };
          return it;
        })
      );
    }
  };

  const handleSaveGoalNote = (patch: Partial<BoardItem>) => {
    if (!selectedItem) return;
    if (patch.achieved && !selectedItem.achieved) {
      playStampSound(state.soundEnabled);
    }
    const nextItems = state.items.map((it) => (it.id === selectedItem.id ? { ...it, ...patch } : it));
    pushHistory(state.items);
    updateActiveBoard((prev) => ({
      ...prev,
      items: nextItems,
      monthlySteps: generateMonthlyPlanFromBoard(nextItems, lang, prev.monthlySteps),
    }));
    setShowGoalModal(false);
  };

  const handleToggleBoardItemAchieved = (itemId: string) => {
    const target = state.items.find((i) => i.id === itemId);
    if (!target) return;
    const nextAchieved = !target.achieved;
    if (nextAchieved) playStampSound(state.soundEnabled);
    commitItems(
      (prev) => prev.map((it) => (it.id === itemId ? { ...it, achieved: nextAchieved } : it)),
      true
    );
  };

  const handleTogglePlanStep = (stepId: string) => {
    updateActiveBoard((prev) => ({
      ...prev,
      monthlySteps: prev.monthlySteps.map((s) =>
        s.id === stepId ? { ...s, completed: !s.completed } : s
      ),
    }));
  };

  const handleDeletePlanStep = (stepId: string) => {
    updateActiveBoard((prev) => ({
      ...prev,
      monthlySteps: prev.monthlySteps.filter((s) => s.id !== stepId),
    }));
  };

  const handleAddPlanStep = (month: number, title: string, category: GoalCategory) => {
    updateActiveBoard((prev) => ({
      ...prev,
      monthlySteps: [
        ...prev.monthlySteps,
        {
          id: `custom-${Date.now()}`,
          month,
          category,
          title,
          completed: false,
        },
      ],
    }));
  };

  const handleRegeneratePlan = () => {
    updateActiveBoard((prev) => ({
      ...prev,
      monthlySteps: generateMonthlyPlanFromBoard(prev.items, lang, prev.monthlySteps),
    }));
    triggerToast(lang === 'tr' ? 'Aylık plan panonla senkronize edildi.' : 'Monthly plan synced with your board.');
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
    setWorkspace((ws) => ({ ...ws, activeBoardId: boardId }));
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
    setPast([]);
    setFuture([]);
  };

  const handleCreateBoard = (withSample: boolean) => {
    const num = workspace.boards.length + 1;
    const title = lang === 'tr' ? `Yeni Pano ${num}` : `Vision Board ${num}`;
    const next = createBoard(lang, { title, ratioId: state.ratioId, withSample });
    setWorkspace((ws) => ({
      activeBoardId: next.id,
      boards: [next, ...ws.boards],
    }));
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
    setPast([]);
    setFuture([]);
    playPasteSound(state.soundEnabled);
  };

  const handleRenameActiveBoard = (title: string) => {
    updateActiveBoard((prev) => ({ ...prev, title }));
  };

  const handleClearActiveBoard = () => {
    if (state.items.length === 0) return;
    pushHistory(state.items);
    updateActiveBoard((prev) => ({
      ...prev,
      items: [],
      personalMantra: undefined,
      sealedAt: undefined,
    }));
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
    triggerToast(t(lang, 'boardClearedToast'));
  };

  const handleDeleteBoard = (boardId: string) => {
    if (workspace.boards.length <= 1) return;
    setWorkspace((ws) => {
      const remaining = ws.boards.filter((b) => b.id !== boardId);
      const nextActive = ws.activeBoardId === boardId ? remaining[0].id : ws.activeBoardId;
      return {
        activeBoardId: nextActive,
        boards: remaining,
      };
    });
    setSelectedId(null);
    setFlippedId(null);
    setWarpMode(false);
    setPast([]);
    setFuture([]);
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const imported = parseImportedBoardJson(text);
      if (!imported) {
        triggerToast(t(lang, 'boardImportErrorToast'));
        return;
      }
      setWorkspace((ws) => ({
        activeBoardId: imported.id,
        boards: [imported, ...ws.boards],
      }));
      setSelectedId(null);
      setFlippedId(null);
      setWarpMode(false);
      setPast([]);
      setFuture([]);
      setShowBoardsModal(false);
      triggerToast(t(lang, 'boardImportedToast'));
    } catch {
      triggerToast(t(lang, 'boardImportErrorToast'));
    }
  };

  return (
    <div className="app-shell">
      <TopBar
        lang={lang}
        onLangChange={(nextLang) => {
          setLang(nextLang);
          updateActiveBoard((prev) => ({
            ...prev,
            monthlySteps: generateMonthlyPlanFromBoard(prev.items, nextLang, prev.monthlySteps),
          }));
        }}
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          setWarpMode(false);
          setFlippedId(null);
        }}
        boardTitle={state.title}
        boardCount={workspace.boards.length}
        items={state.items}
        hasSealedCapsule={Boolean(state.timeCapsule && !state.timeCapsule.openedAt)}
        onOpenBoards={() => setShowBoardsModal(true)}
        onOpenMindMovie={() => setShowMindMovie(true)}
        onOpenTimeCapsule={() => setShowTimeCapsule(true)}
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

      {/* TAB 1: Interactive Minimalist Vision Board Studio */}
      {activeTab === 'studio' && (
        <main className="studio-main">
          <BoardCanvas
            state={state}
            lang={lang}
            selectedId={selectedId}
            flippedId={flippedId}
            warpMode={warpMode}
            captionFocusId={captionFocusId}
            onCaptionFocusHandled={() => setCaptionFocusId(null)}
            onSelect={(id) => {
              setSelectedId(id);
              if (id !== selectedId) {
                setWarpMode(false);
                setFlippedId(null);
              }
            }}
            onToggleFlipCard={(id) => {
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
            onDoubleClickItem={(item) => {
              setSelectedId(item.id);
              setShowGoalModal(true);
            }}
            onDropFiles={addUploadedFiles}
            onTriggerUpload={() => fileInputRef.current?.click()}
            onLoadSampleBoard={handleLoadFullSampleBoard}
          />

          <FloatingToolbar
            lang={lang}
            selectedItem={selectedItem}
            flippedId={flippedId}
            warpMode={warpMode}
            hasSelfPortrait={hasSelfPortrait}
            onToggleWarp={() => {
              setFlippedId(null);
              setWarpMode((w) => !w);
            }}
            onToggleFlipCard={() => {
              if (!selectedItem || selectedItem.type !== 'image') return;
              setWarpMode(false);
              setFlippedId((curr) => (curr === selectedItem.id ? null : selectedItem.id));
            }}
            onDuplicateSelected={handleDuplicateSelected}
            onResetCorners={() => {
              if (!selectedItem) return;
              handleUpdateItem(
                selectedItem.id,
                { corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'] },
                true
              );
            }}
            onOpenCutout={() => setShowCutout(true)}
            onOpenGoalModal={() => setShowGoalModal(true)}
            onFocusPolaroidCaption={() => {
              if (!selectedItem) return;
              setFlippedId(null);
              setWarpMode(false);
              setCaptionFocusId(selectedItem.id);
            }}
            onUpdateSelected={(patch) => {
              if (selectedItem) handleUpdateItem(selectedItem.id, patch, true);
            }}
            onMoveLayer={handleMoveLayer}
            onDeleteSelected={handleDeleteSelected}
            onUploadClick={() => fileInputRef.current?.click()}
            onToggleGallery={() => setShowGallery((g) => !g)}
            onOpenAddText={() => setShowAddText(true)}
            onOpenSelfFinale={() => setShowSelfFinale(true)}
          />
        </main>
      )}

      {/* TAB 2: 2027 Monthly Action Plan with 2-way ACHIEVED Sync + .ics Calendar Export */}
      {activeTab === 'plan' && (
        <MonthlyPlanView
          lang={lang}
          boardTitle={state.title}
          year={state.year}
          items={state.items}
          steps={state.monthlySteps}
          onToggleStep={handleTogglePlanStep}
          onDeleteStep={handleDeletePlanStep}
          onAddStep={handleAddPlanStep}
          onToggleBoardItemAchieved={handleToggleBoardItemAchieved}
          onRegeneratePlan={handleRegeneratePlan}
          onExportIcsToast={() => triggerToast(t(lang, 'calendarExportIcsToast'))}
        />
      )}

      {/* TAB 3: Optional Daily Sky Guide, Retrogrades, Ascendant & .ics Calendar Export */}
      {activeTab === 'astrology' && (
        <AstrologyView
          lang={lang}
          astro={state.astro}
          boardTitle={state.title}
          year={state.year}
          items={state.items}
          onChangeAstro={handleChangeAstro}
          onExportIcsToast={() => triggerToast(t(lang, 'calendarExportIcsToast'))}
        />
      )}

      {/* 120-Photo Inspiration Library + 18 Editorial Stickers Modal */}
      {showGallery && (
        <InspirationModal
          lang={lang}
          onClose={() => setShowGallery(false)}
          onAddPhoto={handleAddInspirationPhoto}
          onAddSticker={handleAddSticker}
          onAddCustomUrl={handleAddCustomUrl}
          onAddFiles={(files) => {
            addUploadedFiles(files);
            triggerToast(t(lang, 'galleryPasteClipboardSuccess'));
          }}
          onLoadFullPreset={handleLoadFullSampleBoard}
        />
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
          onRenameActiveBoard={handleRenameActiveBoard}
          onClearActiveBoard={handleClearActiveBoard}
          onDeleteBoard={handleDeleteBoard}
          onExportBackup={() => exportBoardToJsonFile(state)}
          onImportBackup={handleImportBackup}
        />
      )}

      {/* 60-Second Fullscreen Mind Movie Cinema Mode */}
      {showMindMovie && (
        <MindMovieModal
          state={state}
          lang={lang}
          onClose={() => setShowMindMovie(false)}
        />
      )}

      {/* V2.2: 2027 Time Capsule Wax-Sealed Future Letter Modal */}
      {showTimeCapsule && (
        <TimeCapsuleModal
          state={state}
          lang={lang}
          onClose={() => setShowTimeCapsule(false)}
          onSealCapsule={(capsule) => {
            updateActiveBoard((prev) => ({ ...prev, timeCapsule: capsule }));
            playSealChime(state.soundEnabled);
            triggerToast(t(lang, 'capsuleSealedToast'));
          }}
          onOpenCapsule={() => {
            updateActiveBoard((prev) =>
              prev.timeCapsule
                ? {
                    ...prev,
                    timeCapsule: {
                      ...prev.timeCapsule,
                      openedAt: new Date().toISOString(),
                    },
                  }
                : prev
            );
            playSealChime(state.soundEnabled);
          }}
          onResetCapsule={() => {
            updateActiveBoard((prev) => ({ ...prev, timeCapsule: undefined }));
          }}
          onCalendarDownloaded={() => triggerToast(t(lang, 'calendarExportIcsToast'))}
        />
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
        <ExportModal
          state={state}
          lang={lang}
          initialTab={exportInitialTab}
          initialBeforeAfterItemId={exportBaItemId}
          onUpdateItem={handleUpdateItem}
          onClose={() => setShowExport(false)}
          onDownloaded={(customMsg) => {
            triggerToast(customMsg || t(lang, 'exportSuccessToast'));
          }}
        />
      )}

      {toast && <div className="toast-pill">{toast}</div>}
    </div>
  );
}

export default App;
