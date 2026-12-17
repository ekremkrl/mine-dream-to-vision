import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Download,
  Hand,
  ImagePlus,
  MessageSquarePlus,
  Palette,
  RotateCcw,
  Shuffle,
  Sparkles,
  Target,
  UserPlus,
  X,
} from 'lucide-react';
import type { ActiveTab, BoardItem, Language } from '../types/board';
import {
  computeTourCardPos,
  measureSafeTopChrome,
  resolveTourTargetPhotoId,
  type BoxRect,
  type TourCardPos,
} from '../utils/studioOverlayPosition';

export interface TourCompletionFlags {
  selectedPhoto: boolean;
  arranged: boolean;
  flippedGoal: boolean;
  visitedTabs: boolean;
  exported: boolean;
}

interface StudioNextStepsBarProps {
  lang: Language;
  /** 'invite' shows the gentle opt-in card; 'tour' runs the live 8-step spotlight walkthrough */
  mode: 'invite' | 'tour';
  activeTab: ActiveTab;
  items: readonly BoardItem[];
  selectedItemId: string | null;
  flippedItemId: string | null;
  hasSelectedItem: boolean;
  hasFlippedItem: boolean;
  flags: TourCompletionFlags;
  onStartTour: () => void;
  onDismiss: () => void;
  onCompleteTour: () => void;
  onSelectPhoto: (photoId: string) => void;
  onDeselectItem: () => void;
  onEnsureStudioTab: () => void;
  onTriggerShuffle: () => void;
  onFlipPhoto: (photoId: string) => void;
  onCloseFlippedCard: () => void;
  onOpenSelfFinale: () => void;
  onOpenExport: () => void;
  onOpenFeedback: () => void;
}

interface TourStepDef {
  id: 'edit' | 'add' | 'arrange' | 'theme' | 'goal' | 'tabs' | 'export' | 'feedback';
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  titleTr: string;
  titleEn: string;
  bodyTr: string;
  bodyEn: string;
  doneNoteTr?: string;
  doneNoteEn?: string;
  /** Elements that receive the subtle spotlight pulse halo */
  spotlightSelectors: (hasSelectedItem: boolean, targetPhotoId: string | null) => string[];
  /** Focused target(s) that the popover card anchors to and points its arrow at */
  anchorSelectors: (
    hasSelectedItem: boolean,
    flippedItemId: string | null,
    targetPhotoId: string | null,
  ) => { mode: 'union' | 'first'; selectors: string[] };
}

interface GhostPointerState {
  x: number;
  y: number;
  kind: 'drag' | 'tap' | 'double-tap' | 'glide';
  label?: string;
  key: number;
}

function boardItemSelector(id: string | null): string | null {
  if (!id) return null;
  return `#board-item-${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id}`;
}

const TOUR_STEPS: TourStepDef[] = [
  {
    id: 'edit',
    icon: Hand,
    titleTr: 'Fotoğrafı Taşı, Büyüt & Biçimlendir',
    titleEn: 'Move, Resize & Shape Photos',
    bodyTr:
      'Herhangi bir fotoğrafa dokun — sürükleyip yerini değiştir, köşesinden büyüt. Araç çubuğundan Biçimlendir (şekil kes), Çerçeve veya Bant ile tarzını ver.',
    bodyEn:
      'Tap any photo to drag, resize, or rotate it. Use Shape, Frame, and Tape on the toolbar to style it.',
    doneNoteTr: 'Harika! Buradaki araçları dene, hazır olunca sonraki adıma geç.',
    doneNoteEn: 'Nice! Try these tools, then continue when ready.',
    spotlightSelectors: (sel, targetId) => {
      if (sel) return ['#btn-cutout-item', '#btn-cycle-border', '#btn-cycle-deco'];
      const itemSel = boardItemSelector(targetId);
      return itemSel ? [itemSel] : [];
    },
    anchorSelectors: (sel, _flippedId, targetId) => {
      if (sel) return { mode: 'union', selectors: ['#item-inspector', '#btn-cutout-item', '#btn-cycle-border', '#btn-cycle-deco'] };
      const itemSel = boardItemSelector(targetId);
      return { mode: 'first', selectors: itemSel ? [itemSel] : [] };
    },
  },
  {
    id: 'add',
    icon: ImagePlus,
    titleTr: 'Yeni Fotoğraf, Pinterest & Metin Ekle',
    titleEn: 'Add Photos, Pinterest & Text',
    bodyTr:
      'Bu çubuktan kendi galerinden fotoğraf yükleyebilir, İlham veya Pinterest’ten görsel çekebilir ya da panona kişisel not/başlık ekleyebilirsin.',
    bodyEn:
      'Use this dock to upload your own photos, pull visuals from Inspiration or Pinterest, or add text notes.',
    spotlightSelectors: () => ['#dock-upload-btn', '#dock-gallery-btn', '#dock-pinterest-btn', '#dock-text-btn'],
    anchorSelectors: () => ({ mode: 'union', selectors: ['#studio-floating-dock', '#dock-gallery-btn'] }),
  },
  {
    id: 'arrange',
    icon: Shuffle,
    titleTr: 'Tek Tıkla Kolaj Stili (Diz & Karıştır)',
    titleEn: 'One-Tap Collage Styles (Arrange & Shuffle)',
    bodyTr:
      'Tek tek dizmekle uğraşmak istemezsen buradan Diz ile 4 farklı kolaj stili dene ya da Karıştır’a basıp anında yeni yerleşimler üret.',
    bodyEn:
      'Skip manual alignment: tap Arrange for 4 collage styles or hit Shuffle for fresh layouts in one tap.',
    doneNoteTr: 'Süper! Beğendiğin yerleşimi bulana kadar istediğin kadar karıştırabilirsin.',
    doneNoteEn: 'Awesome! Shuffle as many times as you like until it clicks.',
    spotlightSelectors: () => ['#btn-auto-arrange', '#btn-shuffle-arrange'],
    anchorSelectors: () => ({ mode: 'union', selectors: ['#btn-auto-arrange', '#btn-shuffle-arrange'] }),
  },
  {
    id: 'theme',
    icon: Palette,
    titleTr: 'Tema, Renk Uyumu & Kişisel Söz',
    titleEn: 'Theme, Film Tone & Personal Mantra',
    bodyTr:
      'Buradan pano dokusunu ve film filtresini değiştir; ayrıca panonun sol altındaki kişisel mantranı tıklayıp kendi cümleni yazabilirsin.',
    bodyEn:
      'Change your board paper texture and film filter here, and tap the bottom-left mantra on the board to make it yours.',
    spotlightSelectors: () => ['#btn-open-theme-picker', '#btn-mobile-settings', '.board-mantra-bar'],
    anchorSelectors: () => ({ mode: 'union', selectors: ['#btn-open-theme-picker', '#btn-mobile-settings'] }),
  },
  {
    id: 'goal',
    icon: Target,
    titleTr: 'Fotoğrafın Arkasına Hayalini Yaz',
    titleEn: 'Write Your Dream Behind Any Photo',
    bodyTr:
      'Herhangi bir fotoğrafa çift dokun — kart arkasına döner. Hayalini ve ayını yaz; yazdığın her hayal Aylık Plan’ına otomatik işlenir.',
    bodyEn:
      'Double-tap any photo to flip it. Write your dream and month on the back — it automatically syncs to your Monthly Plan.',
    doneNoteTr: 'Kartın arkasına yazdığın her hayal Aylık Plan’ına otomatik bağlanır.',
    doneNoteEn: 'Every dream written on the back flows straight into your Monthly Plan.',
    spotlightSelectors: (_sel, targetId) => {
      const itemSel = boardItemSelector(targetId);
      return itemSel ? [itemSel] : [];
    },
    anchorSelectors: (_sel, flippedId, targetId) => {
      const activeId = flippedId || targetId;
      const itemSel = boardItemSelector(activeId);
      if (flippedId && itemSel) {
        return {
          mode: 'first',
          selectors: ['.mobile-flip-sheet', `${itemSel} .board-item-back`, itemSel],
        };
      }
      return { mode: 'first', selectors: itemSel ? [itemSel] : [] };
    },
  },
  {
    id: 'tabs',
    icon: Compass,
    titleTr: 'Aylık Plan, Astroloji & Geleceğe Mektup',
    titleEn: 'Monthly Plan, Astrology & Future Letter',
    bodyTr:
      'Panon sadece bir kolaj değil: hayallerin Aylık Plan’da 12 aylık küçük adımlara dönüşür, Astroloji’den günlük ilham alabilir ve Mektup’ta 2028’e şifreli mektup mühürleyebilirsin.',
    bodyEn:
      'Your board goes beyond a collage: dreams unfold into gentle monthly steps, Astrology offers daily inspiration, and Letter seals an encrypted time capsule.',
    doneNoteTr: 'Sekmeleri inceledin — hazır olunca son adıma geçelim.',
    doneNoteEn: 'You explored the spaces — ready for the final step!',
    spotlightSelectors: () => [
      '#nav-plan',
      '#nav-astrology',
      '#nav-capsule',
      '#mobile-nav-plan',
      '#mobile-nav-astrology',
      '#mobile-nav-capsule',
    ],
    anchorSelectors: () => ({
      mode: 'union',
      selectors: [
        '#nav-plan',
        '#nav-astrology',
        '#nav-capsule',
        '#mobile-nav-plan',
        '#mobile-nav-astrology',
        '#mobile-nav-capsule',
      ],
    }),
  },
  {
    id: 'export',
    icon: Download,
    titleTr: 'Kaydet, Video Üret & İstersen Kendini Ekle',
    titleEn: 'Save, Export Video & Optional Self-Cutout',
    bodyTr:
      'Panonu bitirdiğinde buradan telefon duvar kâğıdı, 2× yüksek çözünürlüklü görsel veya 9:16 yapım videosu indir. İstersen Kendini Ekle ile kendi fotoğrafını da yerleştirebilirsin!',
    bodyEn:
      'Export as a phone wallpaper, 2× high-res board, or 9:16 creation video here. You can also add your own cutout portrait with Add Yourself!',
    spotlightSelectors: () => ['#btn-export-open', '#dock-self-finale-btn'],
    anchorSelectors: () => ({ mode: 'union', selectors: ['#btn-export-open'] }),
  },
  {
    id: 'feedback',
    icon: MessageSquarePlus,
    titleTr: 'Bir Önerin veya Yorumun Var mı?',
    titleEn: 'Have a Suggestion or Feedback?',
    bodyTr:
      'MINE seninle büyüyor. Aklına gelen bir fikir, eksik gördüğün bir detay ya da yorumun olursa istediğin an Öneri Bırak’tan bize doğrudan iletebilirsin.',
    bodyEn:
      'MINE grows with you. If you spot a detail to improve or have an idea in mind, you can send it straight to us anytime via Feedback.',
    spotlightSelectors: () =>
      getUnionRect(['#btn-studio-feedback']) ? ['#btn-studio-feedback'] : ['#btn-open-guide'],
    anchorSelectors: () => ({
      mode: 'first',
      selectors: ['#btn-studio-feedback', '#btn-open-guide'],
    }),
  },
];

function getVisibleRects(selectors: string[]): DOMRect[] {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rects: DOMRect[] = [];
  for (const sel of selectors) {
    try {
      document.querySelectorAll(sel).forEach((node) => {
        const r = (node as HTMLElement).getBoundingClientRect();
        if (r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw) {
          rects.push(r);
        }
      });
    } catch {
      // Ignore malformed selectors
    }
  }
  return rects;
}

function getUnionRect(selectors: string[]): BoxRect | null {
  const rects = getVisibleRects(selectors);
  if (rects.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const r of rects) {
    if (r.left < left) left = r.left;
    if (r.top < top) top = r.top;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  }
  return { left, top, right, bottom };
}

function getFirstVisibleRect(selectors: string[]): BoxRect | null {
  for (const sel of selectors) {
    const rect = getUnionRect([sel]);
    if (rect) return rect;
  }
  return null;
}

function getVisibleCenter(selectors: string[]): { x: number; y: number } | null {
  const rect = getFirstVisibleRect(selectors);
  if (!rect) return null;
  return {
    x: Math.round((rect.left + rect.right) / 2),
    y: Math.round((rect.top + rect.bottom) / 2),
  };
}

export const StudioNextStepsBar: React.FC<StudioNextStepsBarProps> = ({
  lang,
  mode,
  activeTab,
  items,
  selectedItemId,
  flippedItemId,
  hasSelectedItem,
  hasFlippedItem,
  flags,
  onStartTour,
  onDismiss,
  onCompleteTour,
  onSelectPhoto,
  onDeselectItem,
  onEnsureStudioTab,
  onTriggerShuffle,
  onFlipPhoto,
  onCloseFlippedCard,
  onOpenSelfFinale,
  onOpenExport,
  onOpenFeedback,
}) => {
  const isTr = lang === 'tr';
  const [stepIdx, setStepIdx] = useState(0);
  const [ghost, setGhost] = useState<GhostPointerState | null>(null);
  const [flipDemoNonce, setFlipDemoNonce] = useState(0);
  const [anchorPos, setAnchorPos] = useState<TourCardPos | null>(null);
  const [pinnedTargetId, setPinnedTargetId] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const demoTimersRef = useRef<number[]>([]);
  const userInteractedDuringDemoRef = useRef(false);
  const flipCallbacksRef = useRef({ onFlipPhoto, onCloseFlippedCard });

  // Single source of truth for the unique photo ID targeted by animation, spotlight, and flip actions.
  const targetPhotoId = resolveTourTargetPhotoId(items, pinnedTargetId, selectedItemId, flippedItemId);
  const targetPhotoIdRef = useRef<string | null>(targetPhotoId);
  const targetPhoto = targetPhotoId ? items.find((i) => i.id === targetPhotoId) : undefined;
  const targetGeomKey = targetPhoto
    ? `${targetPhoto.id}:${Math.round(targetPhoto.x)}:${Math.round(targetPhoto.y)}:${Math.round(targetPhoto.width)}:${Math.round(targetPhoto.height)}:${Math.round(targetPhoto.rotation)}`
    : '';

  useEffect(() => {
    flipCallbacksRef.current = { onFlipPhoto, onCloseFlippedCard };
  }, [onFlipPhoto, onCloseFlippedCard]);

  useEffect(() => {
    targetPhotoIdRef.current = targetPhotoId;
  }, [targetPhotoId]);

  const clearDemoTimers = useCallback(() => {
    for (const id of demoTimersRef.current) {
      window.clearTimeout(id);
    }
    demoTimersRef.current = [];
  }, []);

  const currentStep = TOUR_STEPS[stepIdx] || TOUR_STEPS[0];

  const isStepDone = (id: TourStepDef['id']): boolean => {
    if (id === 'edit') return flags.selectedPhoto;
    if (id === 'arrange') return flags.arranged;
    if (id === 'goal') return flags.flippedGoal;
    if (id === 'tabs') return flags.visitedTabs;
    if (id === 'export') return flags.exported;
    return false;
  };

  // Compute exact anchored coordinates + arrow beak offset next to the real target element(s),
  // strictly clear of top chrome, inspector bar, and flipped card controls.
  const recomputeAnchor = useCallback(() => {
    if (mode !== 'tour') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(376, vw - 24);
    const cardH = Math.max(136, cardRef.current?.offsetHeight || 162);

    const anchorSpec = currentStep.anchorSelectors(hasSelectedItem, flippedItemId, targetPhotoId);
    const rect =
      anchorSpec.mode === 'first'
        ? getFirstVisibleRect(anchorSpec.selectors)
        : getUnionRect(anchorSpec.selectors);

    const safeTop = measureSafeTopChrome(72, 10);
    const avoidRects: BoxRect[] = [];
    const inspectorRect = getFirstVisibleRect(['#item-inspector']);
    if (inspectorRect && !(currentStep.id === 'edit' && hasSelectedItem)) {
      avoidRects.push(inspectorRect);
    }

    const nextPos = computeTourCardPos({
      viewport: { width: vw, height: vh },
      card: { width: cardW, height: cardH },
      targetRect: rect,
      safeTop,
      avoidRects,
      preferSide: Boolean(flippedItemId),
      margin: 12,
      gap: 14,
    });

    setAnchorPos(nextPos);
  }, [mode, currentStep, hasSelectedItem, flippedItemId, targetPhotoId]);

  useLayoutEffect(() => {
    if (mode !== 'tour') return;
    const rafId = window.requestAnimationFrame(() => recomputeAnchor());
    const settleId = window.setTimeout(() => recomputeAnchor(), 160);
    const onReflow = () => recomputeAnchor();
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    window.addEventListener('mine:inspector-layout', onReflow);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', onReflow);
    vv?.addEventListener('scroll', onReflow);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleId);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
      window.removeEventListener('mine:inspector-layout', onReflow);
      vv?.removeEventListener('resize', onReflow);
      vv?.removeEventListener('scroll', onReflow);
    };
  }, [mode, stepIdx, activeTab, hasSelectedItem, flippedItemId, targetGeomKey, recomputeAnchor]);

  // Apply live spotlight halo to the exact DOM targets of the active step (by unique ID for photos)
  useEffect(() => {
    if (mode !== 'tour') return;
    const selectors = currentStep.spotlightSelectors(hasSelectedItem, targetPhotoId);
    const highlighted: Element[] = [];
    for (const sel of selectors) {
      try {
        document.querySelectorAll(sel).forEach((el) => {
          el.classList.add('tour-spotlight-target');
          highlighted.push(el);
        });
      } catch {
        // Ignore malformed selector
      }
    }
    return () => {
      for (const el of highlighted) {
        el.classList.remove('tour-spotlight-target');
      }
    };
  }, [mode, stepIdx, currentStep, hasSelectedItem, targetPhotoId, activeTab]);

  const hasSelectedItemRef = useRef(hasSelectedItem);
  useEffect(() => {
    hasSelectedItemRef.current = hasSelectedItem;
  }, [hasSelectedItem]);

  // Live SVG Touch-Pointer micro-animations for Steps 1, 3, 5 (real double-tap flip demo!), 6, and 7
  useEffect(() => {
    clearDemoTimers();
    if (mode !== 'tour') {
      const clearId = window.setTimeout(() => setGhost(null), 0);
      demoTimersRef.current.push(clearId);
      return () => clearDemoTimers();
    }

    const schedule = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms);
      demoTimersRef.current.push(id);
    };

    userInteractedDuringDemoRef.current = false;
    const onUserInteract = (ev: Event) => {
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.closest('.board-item-back') ||
          target.closest('.mobile-flip-sheet') ||
          target.closest('input, textarea, select'))
      ) {
        userInteractedDuringDemoRef.current = true;
        setGhost(null);
      }
    };
    document.addEventListener('pointerdown', onUserInteract, true);
    document.addEventListener('keydown', onUserInteract, true);

    if (currentStep.id === 'edit' && !hasSelectedItemRef.current) {
      schedule(() => {
        if (hasSelectedItemRef.current) return;
        const sel = boardItemSelector(targetPhotoIdRef.current);
        const pt = sel ? getVisibleCenter([sel]) : null;
        if (pt) {
          setGhost({
            x: pt.x,
            y: pt.y,
            kind: 'drag',
            label: isTr ? 'Sürükle' : 'Drag',
            key: Date.now(),
          });
        }
      }, 280);
      schedule(() => setGhost(null), 3200);
    } else if (currentStep.id === 'arrange') {
      schedule(() => {
        const pt = getVisibleCenter(['#btn-shuffle-arrange', '#btn-auto-arrange']);
        if (pt) {
          setGhost({
            x: pt.x,
            y: pt.y,
            kind: 'tap',
            label: isTr ? 'Dokun' : 'Tap',
            key: Date.now(),
          });
        }
      }, 260);
      schedule(() => setGhost(null), 2600);
    } else if (currentStep.id === 'goal') {
      const demoId = targetPhotoIdRef.current;
      if (demoId) {
        schedule(() => {
          const activeId = targetPhotoIdRef.current;
          const sel = boardItemSelector(activeId);
          const pt = sel ? getVisibleCenter([sel]) : null;
          if (pt) {
            setGhost({
              x: pt.x,
              y: pt.y,
              kind: 'double-tap',
              label: isTr ? 'Çift dokun' : 'Double-tap',
              key: Date.now(),
            });
          }
        }, 260);
        schedule(() => {
          const activeId = targetPhotoIdRef.current;
          if (!userInteractedDuringDemoRef.current && activeId) {
            flipCallbacksRef.current.onFlipPhoto(activeId);
          }
        }, 1050);
        schedule(() => {
          if (!userInteractedDuringDemoRef.current) {
            setGhost(null);
          }
        }, 1350);
        schedule(() => {
          if (userInteractedDuringDemoRef.current) return;
          const activeId = targetPhotoIdRef.current;
          const sel = boardItemSelector(activeId);
          const closeTargets = [
            '.mobile-flip-sheet .icon-btn',
            ...(sel ? [`${sel} .board-item-back`, sel] : []),
          ];
          const pt = getVisibleCenter(closeTargets);
          if (pt) {
            setGhost({
              x: pt.x,
              y: pt.y,
              kind: 'tap',
              label: isTr ? 'Kapat' : 'Close',
              key: Date.now() + 1,
            });
          }
        }, 3350);
        schedule(() => {
          if (!userInteractedDuringDemoRef.current) {
            flipCallbacksRef.current.onCloseFlippedCard();
            setGhost(null);
          }
        }, 3950);
      }
    } else if (currentStep.id === 'tabs') {
      const tabTargets = [
        ['#nav-plan', '#mobile-nav-plan'],
        ['#nav-astrology', '#mobile-nav-astrology'],
        ['#nav-capsule', '#mobile-nav-capsule'],
      ];
      tabTargets.forEach((sels, idx) => {
        schedule(() => {
          const pt = getVisibleCenter(sels);
          if (pt) {
            setGhost({ x: pt.x, y: pt.y, kind: 'glide', key: Date.now() + idx });
          }
        }, 250 + idx * 820);
      });
      schedule(() => setGhost(null), 2950);
    } else if (currentStep.id === 'export') {
      schedule(() => {
        const pt = getVisibleCenter(['#btn-export-open']);
        if (pt) {
          setGhost({
            x: pt.x,
            y: pt.y,
            kind: 'tap',
            label: isTr ? 'İndir' : 'Export',
            key: Date.now(),
          });
        }
      }, 260);
      schedule(() => setGhost(null), 2600);
    } else {
      schedule(() => setGhost(null), 0);
    }

    return () => {
      clearDemoTimers();
      document.removeEventListener('pointerdown', onUserInteract, true);
      document.removeEventListener('keydown', onUserInteract, true);
    };
  }, [mode, stepIdx, currentStep.id, flipDemoNonce, isTr, clearDemoTimers, targetPhotoId]);

  // Escape exits tour cleanly
  useEffect(() => {
    if (mode !== 'tour') return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !hasFlippedItem) {
        clearDemoTimers();
        setGhost(null);
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, hasFlippedItem, clearDemoTimers, onDismiss]);

  if (mode === 'invite') {
    return (
      <div
        id="studio-tour-invite"
        className="studio-tour-invite"
        role="region"
        aria-label={isTr ? 'İnteraktif rehber daveti' : 'Interactive tour invitation'}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="studio-tour-invite-copy">
          <Sparkles size={15} className="studio-tour-sparkle" />
          <span>
            {isTr
              ? 'Panon hazır! 1 dakikada adım adım nasıl düzenleyip kullanacağını göstereyim mi?'
              : 'Your board is ready! Want a quick 1-minute step-by-step walkthrough?'}
          </span>
        </div>
        <div className="studio-tour-invite-actions">
          <button
            id="btn-tour-start"
            type="button"
            className="btn-primary studio-tour-start-btn"
            onClick={() => {
              setStepIdx(0);
              onStartTour();
            }}
          >
            <span>{isTr ? 'Evet, Göster (8 Adım)' : 'Yes, Show Me (8 Steps)'}</span>
            <ArrowRight size={13} />
          </button>
          <button
            id="btn-tour-dismiss"
            type="button"
            className="btn-secondary studio-tour-skip-btn"
            onClick={onDismiss}
          >
            <span>{isTr ? 'Kendim Keşfederim' : 'I’ll Explore Myself'}</span>
          </button>
        </div>
      </div>
    );
  }

  const StepIcon = currentStep.icon;
  const doneNow = isStepDone(currentStep.id);
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  const goStep = (nextIdx: number) => {
    clearDemoTimers();
    setGhost(null);
    const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, nextIdx));
    const targetStep = TOUR_STEPS[clamped];
    if (hasFlippedItem && targetStep.id !== 'goal') {
      onCloseFlippedCard();
    }
    if (targetStep.id !== 'tabs' && activeTab !== 'studio') {
      onEnsureStudioTab();
    }
    if (targetStep.id === 'add' && hasSelectedItem) {
      onDeselectItem();
    }
    setStepIdx(clamped);
  };

  const placement = anchorPos?.placement || 'floating';
  const cardStyle: React.CSSProperties | undefined = anchorPos
    ? {
        left: `${anchorPos.left}px`,
        top: `${anchorPos.top}px`,
        width: `${anchorPos.width}px`,
      }
    : undefined;

  const arrowStyle: React.CSSProperties | undefined =
    anchorPos && placement !== 'floating'
      ? placement === 'below' || placement === 'above'
        ? { left: `${anchorPos.arrowOffset}px` }
        : { top: `${anchorPos.arrowOffset}px` }
      : undefined;

  return (
    <>
      {ghost && (
        <div
          id="tour-ghost-pointer"
          key={ghost.key}
          className={`tour-ghost-pointer is-${ghost.kind}`}
          style={{ left: `${ghost.x}px`, top: `${ghost.y}px` }}
          aria-hidden="true"
        >
          <span className="tour-ghost-ripple" />
          {ghost.kind === 'double-tap' && <span className="tour-ghost-ripple is-second" />}
          <svg
            className="tour-ghost-hand-svg"
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2" />
            <path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2" />
            <path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8" />
            <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
          </svg>
          {ghost.label && <span className="tour-ghost-label">{ghost.label}</span>}
        </div>
      )}

      <div
        ref={cardRef}
        id="studio-tour-card"
        className={`studio-tour-card is-anchored placement-${placement}`}
        style={cardStyle}
        role="region"
        aria-label={
          isTr
            ? `Adım ${stepIdx + 1} / ${TOUR_STEPS.length}`
            : `Step ${stepIdx + 1} of ${TOUR_STEPS.length}`
        }
        onPointerDown={(e) => e.stopPropagation()}
      >
        {placement !== 'floating' && (
          <span
            id="tour-card-arrow"
            className={`studio-tour-arrow arrow-${placement}`}
            style={arrowStyle}
            aria-hidden="true"
          />
        )}

        <div className="studio-tour-progress" aria-hidden="true">
          {TOUR_STEPS.map((s, idx) => (
            <span
              key={s.id}
              className={`studio-tour-seg ${
                idx < stepIdx ? 'is-passed' : idx === stepIdx ? 'is-current' : ''
              }`}
            />
          ))}
        </div>

        <div className="studio-tour-head">
          <div className="studio-tour-title-row">
            <span className={`studio-tour-badge ${doneNow ? 'is-done' : ''}`}>
              {doneNow ? (
                <Check size={11} strokeWidth={2.6} />
              ) : (
                <StepIcon size={11} strokeWidth={2.2} />
              )}
              {stepIdx + 1}/{TOUR_STEPS.length}
            </span>
            <strong className="studio-tour-title">
              {isTr ? currentStep.titleTr : currentStep.titleEn}
            </strong>
          </div>
          <button
            id="btn-tour-close"
            type="button"
            className="studio-next-steps-icon-btn"
            aria-label={isTr ? 'Turu kapat' : 'Close tour'}
            onClick={() => {
              clearDemoTimers();
              setGhost(null);
              onDismiss();
            }}
          >
            <X size={14} />
          </button>
        </div>

        <p className="studio-tour-body">
          {doneNow && (currentStep.doneNoteTr || currentStep.doneNoteEn)
            ? isTr
              ? currentStep.doneNoteTr
              : currentStep.doneNoteEn
            : isTr
              ? currentStep.bodyTr
              : currentStep.bodyEn}
        </p>

        <div className="studio-tour-actions">
          <div className="studio-tour-quick-slot">
            {currentStep.id === 'edit' && !hasSelectedItem && targetPhotoId && (
              <button
                id="btn-tour-try-edit"
                type="button"
                className="studio-tour-try-btn"
                onClick={() => {
                  setPinnedTargetId(targetPhotoId);
                  onSelectPhoto(targetPhotoId);
                }}
              >
                <Hand size={12} />
                <span>{isTr ? 'İlk Fotoğrafı Seç' : 'Select First Photo'}</span>
              </button>
            )}
            {currentStep.id === 'arrange' && (
              <button
                id="btn-tour-try-shuffle"
                type="button"
                className="studio-tour-try-btn"
                onClick={onTriggerShuffle}
              >
                <Shuffle size={12} />
                <span>{isTr ? 'Şimdi Karıştır' : 'Shuffle Now'}</span>
              </button>
            )}
            {currentStep.id === 'goal' && targetPhotoId && (
              <>
                <button
                  id="btn-tour-replay-flip"
                  type="button"
                  className="studio-tour-try-btn"
                  onClick={() => {
                    clearDemoTimers();
                    setGhost(null);
                    setPinnedTargetId(targetPhotoId);
                    onCloseFlippedCard();
                    setFlipDemoNonce((n) => n + 1);
                  }}
                >
                  <RotateCcw size={12} />
                  <span>{isTr ? 'Animasyonu İzle' : 'Replay Demo'}</span>
                </button>
                {!hasFlippedItem && (
                  <button
                    id="btn-tour-try-flip"
                    type="button"
                    className="studio-tour-try-btn is-soft"
                    onClick={() => {
                      userInteractedDuringDemoRef.current = true;
                      clearDemoTimers();
                      setGhost(null);
                      setPinnedTargetId(targetPhotoId);
                      onFlipPhoto(targetPhotoId);
                    }}
                  >
                    <Target size={12} />
                    <span>{isTr ? 'Kendim Aç' : 'Open Now'}</span>
                  </button>
                )}
              </>
            )}
            {currentStep.id === 'export' && (
              <>
                <button
                  id="btn-tour-open-export"
                  type="button"
                  className="studio-tour-try-btn"
                  onClick={() => {
                    clearDemoTimers();
                    setGhost(null);
                    onCompleteTour();
                    onOpenExport();
                  }}
                >
                  <Download size={12} />
                  <span>{isTr ? 'Dışa Aktar' : 'Export'}</span>
                </button>
                <button
                  id="btn-tour-open-self"
                  type="button"
                  className="studio-tour-try-btn is-soft"
                  onClick={() => {
                    clearDemoTimers();
                    setGhost(null);
                    onCompleteTour();
                    onOpenSelfFinale();
                  }}
                >
                  <UserPlus size={12} />
                  <span>{isTr ? 'Kendini Ekle' : 'Add Yourself'}</span>
                </button>
              </>
            )}
            {currentStep.id === 'feedback' && (
              <button
                id="btn-tour-open-feedback"
                type="button"
                className="studio-tour-try-btn"
                onClick={() => {
                  clearDemoTimers();
                  setGhost(null);
                  onCompleteTour();
                  onOpenFeedback();
                }}
              >
                <MessageSquarePlus size={12} />
                <span>{isTr ? 'Öneri Bırak' : 'Send Feedback'}</span>
              </button>
            )}
          </div>

          <div className="studio-tour-nav">
            {!isFirst && (
              <button
                id="btn-tour-prev"
                type="button"
                className="btn-secondary studio-tour-nav-btn"
                onClick={() => goStep(stepIdx - 1)}
              >
                <ArrowLeft size={13} />
                <span>{isTr ? 'Geri' : 'Back'}</span>
              </button>
            )}
            {!isLast ? (
              <button
                id="btn-tour-next"
                type="button"
                className="btn-primary studio-tour-nav-btn"
                onClick={() => goStep(stepIdx + 1)}
              >
                <span>{isTr ? 'Sonraki' : 'Next'}</span>
                <ArrowRight size={13} />
              </button>
            ) : (
              <button
                id="btn-tour-finish"
                type="button"
                className="btn-primary studio-tour-nav-btn"
                onClick={() => {
                  clearDemoTimers();
                  setGhost(null);
                  onCompleteTour();
                }}
              >
                <Check size={13} />
                <span>{isTr ? 'Turu Bitir' : 'Finish Tour'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
