import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Shuffle,
  Sparkles,
  Target,
  UserPlus,
  X,
} from 'lucide-react';
import type { Language } from '../types/board';

export interface StudioOnboardingSteps {
  arranged: boolean;
  selfAdded: boolean;
  goalFlipped: boolean;
  exported: boolean;
}

interface StudioNextStepsBarProps {
  lang: Language;
  steps: StudioOnboardingSteps;
  /** Starts expanded right after Guided Builder completes on desktop */
  defaultExpanded?: boolean;
  /** Show 1-time touch/double-tap micro-hint until user selects a photo for the first time */
  showTouchHint: boolean;
  onTriggerArrange: () => void;
  onTriggerSelf: () => void;
  onTriggerGoal: () => void;
  onTriggerExport: () => void;
  onDismiss: () => void;
}

export const StudioNextStepsBar: React.FC<StudioNextStepsBarProps> = ({
  lang,
  steps,
  defaultExpanded = false,
  showTouchHint,
  onTriggerArrange,
  onTriggerSelf,
  onTriggerGoal,
  onTriggerExport,
  onDismiss,
}) => {
  const isTr = lang === 'tr';
  const [expanded, setExpanded] = useState<boolean>(() => {
    if (!defaultExpanded) return false;
    if (typeof window !== 'undefined' && window.innerWidth < 768) return false;
    return true;
  });

  // Collapse expanded tray when tapping anywhere outside (capture phase)
  useEffect(() => {
    if (!expanded) return;
    const onOutside = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target || target.closest('#studio-next-steps-bar')) return;
      setExpanded(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setExpanded(false);
        ev.stopPropagation();
      }
    };
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [expanded]);

  const items = [
    {
      id: 'arrange' as const,
      done: steps.arranged,
      icon: Shuffle,
      label: isTr ? 'Düzeni Karıştır' : 'Try Layouts',
      cta: isTr ? 'Sırada: Düzeni Karıştır' : 'Next: Shuffle Layout',
      onClick: () => {
        onTriggerArrange();
      },
    },
    {
      id: 'self' as const,
      done: steps.selfAdded,
      icon: UserPlus,
      label: isTr ? 'Kendini Ekle' : 'Add Yourself',
      cta: isTr ? 'Sırada: Kendini Panoya Ekle' : 'Next: Add Yourself',
      onClick: () => {
        setExpanded(false);
        onTriggerSelf();
      },
    },
    {
      id: 'goal' as const,
      done: steps.goalFlipped,
      icon: Target,
      label: isTr ? 'Hedefini Yaz' : 'Write a Goal',
      cta: isTr ? 'Sırada: Bir Fotoğrafa Hedef Yaz' : 'Next: Write a Goal',
      onClick: () => {
        setExpanded(false);
        onTriggerGoal();
      },
    },
    {
      id: 'export' as const,
      done: steps.exported,
      icon: Download,
      label: isTr ? 'İndir & Kaydet' : 'Save & Export',
      cta: isTr ? 'Son Adım: Duvar Kâğıdı / Video İndir' : 'Final Step: Save Wallpaper / Video',
      onClick: () => {
        setExpanded(false);
        onTriggerExport();
      },
    },
  ];

  const doneCount = items.filter((it) => it.done).length;
  const nextStep = items.find((it) => !it.done) || items[items.length - 1];

  return (
    <div
      id="studio-next-steps-bar"
      className={`studio-next-steps-bar ${expanded ? 'is-expanded' : ''}`}
      role="region"
      aria-label={isTr ? 'Panonu tamamla adımları' : 'Complete your board steps'}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {expanded && (
        <div className="studio-next-steps-panel" id="studio-next-steps-panel">
          <div className="studio-next-steps-grid">
            {items.map((step) => {
              const Icon = step.done ? Check : step.icon;
              const isNext = !step.done && nextStep.id === step.id;
              return (
                <button
                  key={step.id}
                  id={`btn-next-step-${step.id}`}
                  type="button"
                  className={`studio-next-step-chip ${step.done ? 'is-done' : ''} ${
                    isNext ? 'is-next' : ''
                  }`}
                  onClick={step.onClick}
                >
                  <Icon size={13} strokeWidth={step.done ? 2.5 : 1.9} />
                  <span>{step.label}</span>
                </button>
              );
            })}
          </div>
          {showTouchHint && (
            <p className="studio-next-steps-hint" id="studio-touch-micro-hint">
              {isTr
                ? 'İpucu: Fotoğrafa dokunup düzenle · Hedef yazmak için çift dokun'
                : 'Tip: Tap any photo to edit · Double-tap to write a goal'}
            </p>
          )}
        </div>
      )}

      <div className="studio-next-steps-pill">
        <button
          id="btn-next-step-primary"
          type="button"
          className="studio-next-steps-cta"
          onClick={nextStep.onClick}
        >
          <span className="studio-next-steps-badge">
            <Sparkles size={11} strokeWidth={2.2} />
            {doneCount}/4
          </span>
          <span className="studio-next-steps-label">{nextStep.cta} →</span>
        </button>

        <button
          id="btn-next-steps-toggle"
          type="button"
          className="studio-next-steps-icon-btn"
          aria-expanded={expanded}
          aria-label={
            expanded
              ? isTr
                ? 'Adımları gizle'
                : 'Collapse steps'
              : isTr
                ? 'Tüm adımları gör'
                : 'Show all steps'
          }
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>

        <button
          id="btn-next-steps-dismiss"
          type="button"
          className="studio-next-steps-icon-btn"
          aria-label={isTr ? 'Rehberi kapat' : 'Dismiss guide'}
          onClick={onDismiss}
        >
          <X size={13} />
        </button>
      </div>
    </div>
  );
};
