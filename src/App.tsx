import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  BOARD_RATIOS,
  DEFAULT_CORNERS,
  type ActiveTab,
  type AstroProfile,
  type BoardItem,
  type BoardRatioId,
  type BoardState,
  type BoardThemeId,
  type GoalCategory,
  type Language,
} from './types/board';
import { SAMPLE_PHOTOS, type SamplePhoto, buildSampleBoardItems } from './data/samples';
import { t } from './i18n/translations';
import { fileToOptimizedDataUrl, loadBoardFromDB, saveBoardToDB } from './utils/storage';
import { generateMonthlyPlanFromBoard } from './utils/planner';
import { playPasteSound, playSealChime, playStampSound } from './utils/sound';
import { TopBar } from './components/TopBar';
import { BoardCanvas } from './components/BoardCanvas';
import { FloatingToolbar } from './components/FloatingToolbar';
import { CutoutModal } from './components/CutoutModal';
import { SelfFinaleModal } from './components/SelfFinaleModal';
import { GoalNoteModal } from './components/GoalNoteModal';
import { AddTextModal } from './components/AddTextModal';
import { MonthlyPlanView } from './components/MonthlyPlanView';
import { AstrologyView } from './components/AstrologyView';
import { ExportModal } from './components/ExportModal';

function createInitialState(lang: Language): BoardState {
  const initialItems: BoardItem[] = [];
  return {
    title: 'MINE 2027',
    year: 2027,
    themeId: 'minimalist',
    ratioId: 'desktop',
    items: initialItems,
    showClockSafeZone: true,
    soundEnabled: true,
    monthlySteps: generateMonthlyPlanFromBoard(initialItems, lang),
    astro: {
      enabled: true,
      birthDate: '',
      zodiacSign: 'sagittarius',
    },
  };
}

export function App() {
  const [lang, setLang] = useState<Language>(() => {
    const nav = typeof navigator !== 'undefined' ? navigator.language.toLowerCase() : 'tr';
    return nav.startsWith('tr') ? 'tr' : 'tr'; // Default TR with instant 1-click EN switch
  });

  const [state, setState] = useState<BoardState>(() => createInitialState('tr'));
  const [hydrated, setHydrated] = useState(false);

  // Undo / Redo Stacks (snapshot of items)
  const [past, setPast] = useState<BoardItem[][]>([]);
  const [future, setFuture] = useState<BoardItem[][]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [warpMode, setWarpMode] = useState(false);

  // Overlays & Modals
  const [showGallery, setShowGallery] = useState(false);
  const [showCutout, setShowCutout] = useState(false);
  const [showSelfFinale, setShowSelfFinale] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [showAddText, setShowAddText] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const triggerToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  // Keep HTML lang attribute synced so CSS text-transform follows TR/EN rules cleanly
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Load persisted board from IndexedDB on startup
  useEffect(() => {
    loadBoardFromDB()
      .then((saved) => {
        if (saved && Array.isArray(saved.items)) {
          setState(saved);
        }
      })
      .finally(() => setHydrated(true));
  }, []);

  // Debounced Auto-Save to IndexedDB
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      saveBoardToDB(state);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [state, hydrated]);

  const selectedItem = state.items.find((i) => i.id === selectedId) || null;
  const hasSelfPortrait = state.items.some((i) => i.isSelfPortrait);

  const pushHistory = useCallback((prevItems: BoardItem[]) => {
    setPast((p) => [...p.slice(-24), prevItems]);
    setFuture([]);
  }, []);

  const commitItems = useCallback(
    (updater: (prev: BoardItem[]) => BoardItem[], recordHistory = true) => {
      setState((prev) => {
        const nextItems = updater(prev.items);
        if (recordHistory) {
          pushHistory(prev.items);
        }
        return { ...prev, items: nextItems };
      });
    },
    [pushHistory]
  );

  const handleUndo = useCallback(() => {
    setPast((p) => {
      if (p.length === 0) return p;
      const previous = p[p.length - 1];
      setFuture((f) => [state.items, ...f.slice(0, 24)]);
      setState((curr) => ({ ...curr, items: previous }));
      setWarpMode(false);
      return p.slice(0, -1);
    });
  }, [state.items]);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setPast((p) => [...p.slice(-24), state.items]);
      setState((curr) => ({ ...curr, items: next }));
      setWarpMode(false);
      return f.slice(1);
    });
  }, [state.items]);

  const handleUpdateItem = useCallback(
    (id: string, patch: Partial<BoardItem>, commitHistory = true) => {
      commitItems(
        (prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)),
        commitHistory
      );
    },
    [commitItems]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    commitItems((prev) => prev.filter((it) => it.id !== selectedId), true);
    setSelectedId(null);
    setWarpMode(false);
  }, [selectedId, commitItems]);

  // Upload multiple photos via File Picker, Drag & Drop, or Clipboard Paste
  const addUploadedFiles = useCallback(
    async (files: FileList | File[]) => {
      const dims = BOARD_RATIOS[state.ratioId];
      const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (fileArr.length === 0) return;

      const added: BoardItem[] = [];
      let maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);

      for (let i = 0; i < fileArr.length; i++) {
        try {
          const { dataUrl, width, height } = await fileToOptimizedDataUrl(fileArr[i], 1400);
          const baseW = Math.min(280, Math.round(dims.width * 0.28));
          const aspect = width / Math.max(1, height);
          const itemW = baseW;
          const itemH = Math.max(90, Math.min(360, Math.round(itemW / aspect)));
          const offset = i * 26;
          maxZ += 1;

          added.push({
            id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: 'image',
            x: Math.round(dims.width / 2 - itemW / 2 + offset - 20),
            y: Math.round(dims.height / 2 - itemH / 2 + offset - 20),
            width: itemW,
            height: itemH,
            rotation: +((Math.random() - 0.5) * 6).toFixed(1),
            zIndex: maxZ,
            originalSrc: dataUrl,
            src: dataUrl,
            corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
            decoration: 'tape-top',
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

  // Keyboard shortcuts: Ctrl+Z, Ctrl+Y, Delete, Escape, Clipboard Image Paste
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
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && activeTab === 'studio') {
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.key === 'Escape') {
        setWarpMode(false);
        setSelectedId(null);
        setShowGallery(false);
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
  }, [activeTab, selectedId, handleUndo, handleRedo, handleDeleteSelected, addUploadedFiles]);

  const handleAddSamplePhoto = (sample: SamplePhoto) => {
    const dims = BOARD_RATIOS[state.ratioId];
    const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const w = Math.min(260, Math.round(dims.width * 0.28));
    const h = Math.round(w / sample.aspect);

    const newItem: BoardItem = {
      id: `sample-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'image',
      x: Math.round(dims.width * 0.2 + Math.random() * (dims.width * 0.45)),
      y: Math.round(dims.height * 0.16 + Math.random() * (dims.height * 0.36)),
      width: w,
      height: h,
      rotation: +((Math.random() - 0.5) * 8).toFixed(1),
      zIndex: maxZ + 1,
      originalSrc: sample.src,
      src: sample.src,
      corners: DEFAULT_CORNERS.map((p) => ({ ...p })) as BoardItem['corners'],
      decoration: 'tape-top',
      borderStyle: 'minimal',
      shadow: true,
      goalTitle: lang === 'tr' ? sample.titleTr : sample.titleEn,
      goalCategory: sample.category,
      targetMonth: sample.targetMonth,
    };

    commitItems((prev) => {
      const next = [...prev, newItem];
      return next;
    }, true);

    setState((prev) => ({
      ...prev,
      monthlySteps: generateMonthlyPlanFromBoard([...prev.items, newItem], lang, prev.monthlySteps),
    }));
    setSelectedId(newItem.id);
    setShowGallery(false);
    playPasteSound(state.soundEnabled);
  };

  const handleLoadFullSampleBoard = () => {
    const dims = BOARD_RATIOS[state.ratioId];
    const preset = buildSampleBoardItems(dims.width, dims.height, lang);
    pushHistory(state.items);
    setState((prev) => ({
      ...prev,
      items: preset,
      monthlySteps: generateMonthlyPlanFromBoard(preset, lang, prev.monthlySteps),
    }));
    setSelectedId(preset[1]?.id || null);
    setShowGallery(false);
    playPasteSound(state.soundEnabled);
  };

  const handleAddTextItem = (payload: {
    text: string;
    fontFamily: NonNullable<BoardItem['fontFamily']>;
    textBg: NonNullable<BoardItem['textBg']>;
  }) => {
    const dims = BOARD_RATIOS[state.ratioId];
    const maxZ = state.items.reduce((m, i) => Math.max(m, i.zIndex), 0);
    const newItem: BoardItem = {
      id: `txt-${Date.now()}`,
      type: 'text',
      x: Math.round(dims.width / 2 - 140),
      y: Math.round(dims.height / 2 - 46),
      width: 280,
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
      fontSize: payload.fontFamily === 'handwriting' ? 32 : 26,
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

    const selfItem: BoardItem = {
      id: `self-${Date.now()}`,
      type: 'image',
      x: Math.round(dims.width / 2 - w / 2),
      y: Math.round(dims.height / 2 - h / 2),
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
    setState((prev) => {
      // Replace any previous self portrait cleanly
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
    setState((prev) => ({
      ...prev,
      items: nextItems,
      monthlySteps: generateMonthlyPlanFromBoard(nextItems, lang, prev.monthlySteps),
    }));
    setShowGoalModal(false);
  };

  const handleTogglePlanStep = (stepId: string) => {
    setState((prev) => ({
      ...prev,
      monthlySteps: prev.monthlySteps.map((s) =>
        s.id === stepId ? { ...s, completed: !s.completed } : s
      ),
    }));
  };

  const handleAddPlanStep = (month: number, title: string, category: GoalCategory) => {
    setState((prev) => ({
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
    setState((prev) => ({
      ...prev,
      monthlySteps: generateMonthlyPlanFromBoard(prev.items, lang, prev.monthlySteps),
    }));
    triggerToast(lang === 'tr' ? 'Aylık plan panonla senkronize edildi.' : 'Monthly plan synced with your board.');
  };

  const handleChangeAstro = (patch: Partial<AstroProfile>) => {
    setState((prev) => ({
      ...prev,
      astro: { ...prev.astro, ...patch },
    }));
  };

  return (
    <div className="app-shell">
      <TopBar
        lang={lang}
        onLangChange={(nextLang) => {
          setLang(nextLang);
          setState((prev) => ({
            ...prev,
            monthlySteps: generateMonthlyPlanFromBoard(prev.items, nextLang, prev.monthlySteps),
          }));
        }}
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          setWarpMode(false);
        }}
        themeId={state.themeId}
        onThemeChange={(id: BoardThemeId) => setState((prev) => ({ ...prev, themeId: id }))}
        ratioId={state.ratioId}
        onRatioChange={(id: BoardRatioId) => setState((prev) => ({ ...prev, ratioId: id }))}
        showClockGuide={state.showClockSafeZone}
        onToggleClockGuide={() =>
          setState((prev) => ({ ...prev, showClockSafeZone: !prev.showClockSafeZone }))
        }
        soundEnabled={state.soundEnabled}
        onToggleSound={() => setState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenExport={() => setShowExport(true)}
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
            warpMode={warpMode}
            onSelect={(id) => {
              setSelectedId(id);
              if (id !== selectedId) setWarpMode(false);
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
            warpMode={warpMode}
            hasSelfPortrait={hasSelfPortrait}
            onToggleWarp={() => setWarpMode((w) => !w)}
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

          {/* Curated Starter Inspiration Drawer */}
          {showGallery && (
            <aside className="gallery-drawer" id="inspiration-gallery-drawer">
              <div className="modal-header" style={{ padding: '14px 16px' }}>
                <div>
                  <h3 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 21, fontWeight: 400 }}>
                    {t(lang, 'galleryTitle')}
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {t(lang, 'gallerySub')}
                  </p>
                </div>
                <button type="button" className="icon-btn" onClick={() => setShowGallery(false)}>
                  <X size={16} />
                </button>
              </div>
              <div className="gallery-grid">
                {SAMPLE_PHOTOS.map((sp) => (
                  <button
                    key={sp.id}
                    id={`add-${sp.id}`}
                    type="button"
                    className="gallery-tile"
                    onClick={() => handleAddSamplePhoto(sp)}
                  >
                    <img src={sp.src} alt={lang === 'tr' ? sp.titleTr : sp.titleEn} />
                    <span className="gallery-tile-label">
                      {lang === 'tr' ? sp.titleTr : sp.titleEn}
                    </span>
                  </button>
                ))}
              </div>
              <div style={{ padding: '10px 14px 14px', borderTop: '1px solid var(--border-hairline)' }}>
                <button
                  id="btn-load-all-preset"
                  type="button"
                  className="btn-secondary"
                  style={{ width: '100%' }}
                  onClick={handleLoadFullSampleBoard}
                >
                  <Sparkles size={14} />
                  <span>{t(lang, 'loadFullPreset')}</span>
                </button>
              </div>
            </aside>
          )}
        </main>
      )}

      {/* TAB 2: 2027 Monthly Action Plan */}
      {activeTab === 'plan' && (
        <MonthlyPlanView
          lang={lang}
          items={state.items}
          steps={state.monthlySteps}
          onToggleStep={handleTogglePlanStep}
          onAddStep={handleAddPlanStep}
          onRegeneratePlan={handleRegeneratePlan}
        />
      )}

      {/* TAB 3: Optional Daily Sky Guide & Astrology */}
      {activeTab === 'astrology' && (
        <AstrologyView
          lang={lang}
          astro={state.astro}
          items={state.items}
          onChangeAstro={handleChangeAstro}
        />
      )}

      {/* Modals */}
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
          onClose={() => setShowAddText(false)}
          onAdd={handleAddTextItem}
        />
      )}

      {showExport && (
        <ExportModal
          state={state}
          lang={lang}
          onClose={() => setShowExport(false)}
          onDownloaded={() => {
            setShowExport(false);
            triggerToast(t(lang, 'exportSuccessToast'));
          }}
        />
      )}

      {toast && <div className="toast-pill">{toast}</div>}
    </div>
  );
}

export default App;
