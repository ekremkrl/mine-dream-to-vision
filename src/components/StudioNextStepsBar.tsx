import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Download,
  Hand,
  ImagePlus,
  Palette,
  Shuffle,
  Sparkles,
  Target,
  UserPlus,
  X,
} from 'lucide-react';
import type { ActiveTab, Language } from '../types/board';

export interface TourCompletionFlags {
  selectedPhoto: boolean;
  arranged: boolean;
  flippedGoal: boolean;
  visitedTabs: boolean;
  exported: boolean;
}

interface StudioNextStepsBarProps {
  lang: Language;
  /** 'invite' shows the gentle opt-in card; 'tour' runs the live 7-step spotlight walkthrough */
  mode: 'invite' | 'tour';
  activeTab: ActiveTab;
  hasSelectedItem: boolean;
  hasFlippedItem: boolean;
  flags: TourCompletionFlags;
  onStartTour: () => void;
  onDismiss: () => void;
  onCompleteTour: () => void;
  onSelectFirstPhoto: () => void;
  onDeselectItem: () => void;
  onEnsureStudioTab: () => void;
  onTriggerShuffle: () => void;
  onFlipFirstPhoto: () => void;
  onOpenSelfFinale: () => void;
  onOpenExport: () => void;
}

interface TourStepDef {
  id: 'edit' | 'add' | 'arrange' | 'theme' | 'goal' | 'tabs' | 'export';
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  titleTr: string;
  titleEn: string;
  bodyTr: string;
  bodyEn: string;
  doneNoteTr?: string;
  doneNoteEn?: string;
  /** Place card at top so bottom dock / selected inspector stays 100% unobstructed */
  preferTop?: boolean;
  selectors: (hasSelectedItem: boolean) => string[];
}

const TOUR_STEPS: TourStepDef[] = [
  {
    id: 'edit',
    icon: Hand,
    titleTr: 'Fotoğrafı Taşı, Büyüt & Biçimlendir',
    titleEn: 'Move, Resize & Shape Photos',
    bodyTr:
      'Herhangi bir fotoğrafa dokun — sürükleyip yerini değiştir, köşesinden büyüt. Alttaki çubuktan Biçimlendir (şekil kes), Çerçeve veya Bant ile tarzını ver.',
    bodyEn:
      'Tap any photo to drag, resize, or rotate it. Use Shape, Frame, and Tape on the bottom bar to style it.',
    doneNoteTr: 'Harika! Alttaki araçları dene, hazır olunca sonraki adıma geç.',
    doneNoteEn: 'Nice! Try the tools below, then continue when ready.',
    selectors: (sel) =>
      sel ? ['#btn-cutout-item', '#btn-cycle-border', '#btn-cycle-deco'] : ['.board-item'],
  },
  {
    id: 'add',
    icon: ImagePlus,
    titleTr: 'Yeni Fotoğraf, Pinterest & Metin Ekle',
    titleEn: 'Add Photos, Pinterest & Text',
    bodyTr:
      'Alttaki çubuktan kendi galerinden fotoğraf yükleyebilir, İlham veya Pinterest’ten görsel çekebilir ya da panona kişisel not/başlık ekleyebilirsin.',
    bodyEn:
      'Use the bottom dock to upload your own photos, pull visuals from Inspiration or Pinterest, or add text notes.',
    preferTop: true,
    selectors: () => ['#dock-upload-btn', '#dock-gallery-btn', '#dock-pinterest-btn', '#dock-text-btn'],
  },
  {
    id: 'arrange',
    icon: Shuffle,
    titleTr: 'Tek Tıkla Kolaj Stili (Diz & Karıştır)',
    titleEn: 'One-Tap Collage Styles (Arrange & Shuffle)',
    bodyTr:
      'Tek tek dizmekle uğraşmak istemezsen sağ üstteki Diz ile 4 farklı kolaj stili dene ya da Karıştır’a basıp anında yeni yerleşimler üret.',
    bodyEn:
      'Skip manual alignment: tap Arrange for 4 collage styles or hit Shuffle for fresh layouts in one tap.',
    doneNoteTr: 'Süper! Beğendiğin yerleşimi bulana kadar istediğin kadar karıştırabilirsin.',
    doneNoteEn: 'Awesome! Shuffle as many times as you like until it clicks.',
    selectors: () => ['#btn-auto-arrange', '#btn-shuffle-arrange'],
  },
  {
    id: 'theme',
    icon: Palette,
    titleTr: 'Tema, Renk Uyumu & Kişisel Söz',
    titleEn: 'Theme, Film Tone & Personal Mantra',
    bodyTr:
      'Üstteki Tema (mobilde Ayarlar) menüsünden pano dokusunu ve film filtresini değiştir; panonun sol altındaki kişisel mantranı tıklayıp kendi cümleni yaz.',
    bodyEn:
      'Change your board paper texture and film filter from Theme (Settings on mobile), and tap the bottom-left mantra to make it yours.',
    selectors: () => ['#btn-open-theme-picker', '#btn-mobile-settings', '.board-mantra-bar'],
  },
  {
    id: 'goal',
    icon: Target,
    titleTr: 'Fotoğrafın Arkasına Hedefini Yaz',
    titleEn: 'Write Your Goal Behind Any Photo',
    bodyTr:
      'Herhangi bir fotoğrafa çift dokun — kart döner. Arkasına hedefini ve hedef ayını yaz; yazdığın her hedef Aylık Plan’ına otomatik işlenir.',
    bodyEn:
      'Double-tap any photo to flip it. Write your goal and target month on the back — it automatically syncs to your Monthly Plan.',
    doneNoteTr: 'Harika! Kartın arkasındaki hedef ve ay bilgisi Aylık Plan’ına otomatik bağlanır.',
    doneNoteEn: 'Great! Goals written on the back flow straight into your Monthly Plan.',
    preferTop: true,
    selectors: () => ['.board-item'],
  },
  {
    id: 'tabs',
    icon: Compass,
    titleTr: 'Aylık Plan, Astroloji & Geleceğe Mektup',
    titleEn: 'Monthly Plan, Astrology & Future Letter',
    bodyTr:
      'Panon sadece bir kolaj değil: hedeflerin Aylık Plan’da 12 aylık adımlara dönüşür, Astroloji’den günlük odak alabilir ve Mektup’ta 2028’e şifreli mektup mühürleyebilirsin.',
    bodyEn:
      'Your board goes beyond a collage: goals become a 12-month roadmap, Astrology offers daily focus, and Letter seals an encrypted time capsule.',
    doneNoteTr: 'Sekmeleri inceledin — hazır olunca son adıma geçelim.',
    doneNoteEn: 'You explored the spaces — ready for the final step!',
    selectors: () => [
      '#nav-plan',
      '#nav-astrology',
      '#nav-capsule',
      '#mobile-nav-plan',
      '#mobile-nav-astrology',
      '#mobile-nav-capsule',
    ],
  },
  {
    id: 'export',
    icon: Download,
    titleTr: 'Kaydet, Video Üret & İstersen Kendini Ekle',
    titleEn: 'Save, Export Video & Optional Self-Cutout',
    bodyTr:
      'Panonu bitirdiğinde Dışa Aktar’dan telefon duvar kâğıdı, 2× yüksek çözünürlüklü görsel veya 9:16 yapım videosu indir. İstersen Kendini Ekle ile kendi fotoğrafını da yerleştirebilirsin!',
    bodyEn:
      'Export as a phone wallpaper, 2× high-res board, or 9:16 creation video anytime. You can also add your own cutout portrait with Add Yourself!',
    selectors: () => ['#btn-export-open', '#dock-self-finale-btn'],
  },
];

export const StudioNextStepsBar: React.FC<StudioNextStepsBarProps> = ({
  lang,
  mode,
  activeTab,
  hasSelectedItem,
  hasFlippedItem,
  flags,
  onStartTour,
  onDismiss,
  onCompleteTour,
  onSelectFirstPhoto,
  onDeselectItem,
  onEnsureStudioTab,
  onTriggerShuffle,
  onFlipFirstPhoto,
  onOpenSelfFinale,
  onOpenExport,
}) => {
  const isTr = lang === 'tr';
  const [stepIdx, setStepIdx] = useState(0);

  const currentStep = TOUR_STEPS[stepIdx] || TOUR_STEPS[0];

  const isStepDone = (id: TourStepDef['id']): boolean => {
    if (id === 'edit') return flags.selectedPhoto;
    if (id === 'arrange') return flags.arranged;
    if (id === 'goal') return flags.flippedGoal;
    if (id === 'tabs') return flags.visitedTabs;
    if (id === 'export') return flags.exported;
    return false;
  };

  // Apply live spotlight halo to the real DOM targets of the active step
  useEffect(() => {
    if (mode !== 'tour') return;
    const selectors = currentStep.selectors(hasSelectedItem);
    const highlighted: Element[] = [];
    for (const sel of selectors) {
      if (sel === '.board-item') {
        const first = document.querySelector('.board-item');
        if (first) {
          first.classList.add('tour-spotlight-target');
          highlighted.push(first);
        }
      } else {
        document.querySelectorAll(sel).forEach((el) => {
          el.classList.add('tour-spotlight-target');
          highlighted.push(el);
        });
      }
    }
    return () => {
      for (const el of highlighted) {
        el.classList.remove('tour-spotlight-target');
      }
    };
  }, [mode, stepIdx, currentStep, hasSelectedItem, activeTab]);

  // Escape exits tour cleanly
  useEffect(() => {
    if (mode !== 'tour') return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !hasFlippedItem) {
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, hasFlippedItem, onDismiss]);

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
            <span>{isTr ? 'Evet, Göster (7 Adım)' : 'Yes, Show Me (7 Steps)'}</span>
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
  const pinToTop = Boolean(currentStep.preferTop || hasSelectedItem || hasFlippedItem);

  const goStep = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, nextIdx));
    const targetStep = TOUR_STEPS[clamped];
    // Return to Studio automatically for canvas-specific steps
    if (targetStep.id !== 'tabs' && activeTab !== 'studio') {
      onEnsureStudioTab();
    }
    // Step 2 highlights bottom dock — deselect item so mobile bottom dock is visible
    if (targetStep.id === 'add' && hasSelectedItem) {
      onDeselectItem();
    }
    setStepIdx(clamped);
  };

  return (
    <div
      id="studio-tour-card"
      className={`studio-tour-card ${pinToTop ? 'is-top' : 'is-bottom'}`}
      role="region"
      aria-label={isTr ? `Adım ${stepIdx + 1} / ${TOUR_STEPS.length}` : `Step ${stepIdx + 1} of ${TOUR_STEPS.length}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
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
            {doneNow ? <Check size={11} strokeWidth={2.6} /> : <StepIcon size={11} strokeWidth={2.2} />}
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
          onClick={onDismiss}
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
          {currentStep.id === 'edit' && !hasSelectedItem && (
            <button
              id="btn-tour-try-edit"
              type="button"
              className="studio-tour-try-btn"
              onClick={onSelectFirstPhoto}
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
          {currentStep.id === 'goal' && !hasFlippedItem && (
            <button
              id="btn-tour-try-flip"
              type="button"
              className="studio-tour-try-btn"
              onClick={onFlipFirstPhoto}
            >
              <Target size={12} />
              <span>{isTr ? 'Örnek Fotoğrafı Çevir' : 'Flip a Photo'}</span>
            </button>
          )}
          {currentStep.id === 'export' && (
            <>
              <button
                id="btn-tour-open-export"
                type="button"
                className="studio-tour-try-btn"
                onClick={() => {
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
                  onCompleteTour();
                  onOpenSelfFinale();
                }}
              >
                <UserPlus size={12} />
                <span>{isTr ? 'Kendini Ekle' : 'Add Yourself'}</span>
              </button>
            </>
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
              onClick={onCompleteTour}
            >
              <Check size={13} />
              <span>{isTr ? 'Turu Bitir' : 'Finish Tour'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
