import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Hand,
  Shuffle,
  Sparkles,
  Target,
  UserPlus,
  X,
} from 'lucide-react';
import type { Language } from '../types/board';

export interface StudioOnboardingSteps {
  edited: boolean;
  arranged: boolean;
  goalFlipped: boolean;
  exported: boolean;
  selfAdded: boolean;
}

interface StudioNextStepsBarProps {
  lang: Language;
  steps: StudioOnboardingSteps;
  /** Starts expanded right after Guided Builder completes on desktop */
  defaultExpanded?: boolean;
  onTriggerTryEdit: () => void;
  onTriggerArrange: () => void;
  onTriggerGoal: () => void;
  onTriggerSelf: () => void;
  onTriggerExport: () => void;
  onDismiss: () => void;
}

export const StudioNextStepsBar: React.FC<StudioNextStepsBarProps> = ({
  lang,
  steps,
  defaultExpanded = false,
  onTriggerTryEdit,
  onTriggerArrange,
  onTriggerGoal,
  onTriggerSelf,
  onTriggerExport,
  onDismiss,
}) => {
  const isTr = lang === 'tr';
  const [expanded, setExpanded] = useState<boolean>(() => {
    if (!defaultExpanded) return false;
    if (typeof window !== 'undefined' && window.innerWidth < 768) return false;
    return true;
  });
  const [showEditGuide, setShowEditGuide] = useState<boolean>(false);

  // Collapse expanded tray when tapping anywhere outside (capture phase)
  useEffect(() => {
    if (!expanded && !showEditGuide) return;
    const onOutside = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target || target.closest('#studio-next-steps-bar')) return;
      setExpanded(false);
      setShowEditGuide(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setExpanded(false);
        setShowEditGuide(false);
        ev.stopPropagation();
      }
    };
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [expanded, showEditGuide]);

  const items = [
    {
      id: 'edit' as const,
      done: steps.edited,
      icon: Hand,
      label: isTr ? 'Nasıl Düzenlenir?' : 'How to Edit',
      cta: isTr ? 'Nasıl düzenleyeceğini görmek ister misin?' : 'Want a quick tip on editing?',
      onClick: () => {
        setExpanded(true);
        setShowEditGuide((v) => !v);
      },
    },
    {
      id: 'arrange' as const,
      done: steps.arranged,
      icon: Shuffle,
      label: isTr ? 'Düzeni Dene' : 'Try Layouts',
      cta: isTr ? 'Sırada: Farklı bir yerleşim dene' : 'Next: Try another layout',
      onClick: () => {
        setShowEditGuide(false);
        onTriggerArrange();
      },
    },
    {
      id: 'goal' as const,
      done: steps.goalFlipped,
      icon: Target,
      label: isTr ? 'Hedefini Yaz' : 'Write a Goal',
      cta: isTr ? 'Sırada: Bir fotoğrafa hedefini yaz' : 'Next: Write a goal on a photo',
      onClick: () => {
        setExpanded(false);
        setShowEditGuide(false);
        onTriggerGoal();
      },
    },
    {
      id: 'export' as const,
      done: steps.exported,
      icon: Download,
      label: isTr ? 'İndir & Kaydet' : 'Save & Export',
      cta: isTr ? 'Hazır olunca: Duvar Kâğıdı / Video İndir' : 'When ready: Save Wallpaper / Video',
      onClick: () => {
        setExpanded(false);
        setShowEditGuide(false);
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
      aria-label={isTr ? 'Panonu düzenleme rehberi' : 'Board editing guide'}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {expanded && (
        <div className="studio-next-steps-panel" id="studio-next-steps-panel">
          {showEditGuide && (
            <div className="studio-mini-edit-guide" id="studio-mini-edit-guide">
              <div className="studio-mini-edit-head">
                <strong>
                  {isTr ? '15 Saniyede Pano Düzenleme' : 'Edit Your Board in 15 Seconds'}
                </strong>
                <button
                  type="button"
                  className="studio-next-steps-icon-btn"
                  aria-label={isTr ? 'Kapat' : 'Close'}
                  onClick={() => setShowEditGuide(false)}
                >
                  <X size={13} />
                </button>
              </div>
              <ul className="studio-mini-edit-list">
                <li>
                  <strong>{isTr ? 'Taşı & Boyutlandır:' : 'Move & Resize:'}</strong>{' '}
                  {isTr
                    ? 'Herhangi bir fotoğrafı sürükle, köşesinden büyüt veya döndür.'
                    : 'Drag any photo, resize from its corners, or rotate freely.'}
                </li>
                <li>
                  <strong>{isTr ? 'Şekil, Çerçeve & Bant:' : 'Shape, Frame & Tape:'}</strong>{' '}
                  {isTr
                    ? 'Fotoğrafa 1 kez dokun — alttaki çubuktan Biçimlendir, Çerçeve veya Değiştir seç.'
                    : 'Tap a photo once to open Shape, Frame, Tape, or Replace below.'}
                </li>
                <li>
                  <strong>{isTr ? 'Hedef & Aylık Plan:' : 'Goals & Monthly Plan:'}</strong>{' '}
                  {isTr
                    ? 'Fotoğrafa çift dokun — arkasına hedefini ve ayını yaz, planın otomatik oluşsun.'
                    : 'Double-tap any photo to flip it and add a goal & target month.'}
                </li>
              </ul>
              <button
                id="btn-mini-guide-try-edit"
                type="button"
                className="btn-primary studio-mini-edit-try-btn"
                onClick={() => {
                  setExpanded(false);
                  setShowEditGuide(false);
                  onTriggerTryEdit();
                }}
              >
                <Hand size={13} />
                <span>
                  {isTr ? 'İlk Fotoğrafı Seç & Dene' : 'Select First Photo & Try'}
                </span>
              </button>
            </div>
          )}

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

          <div className="studio-next-steps-footer-row">
            <span className="studio-next-steps-hint" id="studio-touch-micro-hint">
              {isTr
                ? 'Dokun: düzenle · Çift dokun: hedef yaz'
                : 'Tap: edit · Double-tap: write goal'}
            </span>
            {!steps.selfAdded && (
              <button
                id="btn-next-step-self-optional"
                type="button"
                className="studio-next-steps-optional-link"
                onClick={() => {
                  setExpanded(false);
                  setShowEditGuide(false);
                  onTriggerSelf();
                }}
              >
                <UserPlus size={12} />
                <span>{isTr ? 'İstersen kendini de ekle' : 'Optional: add yourself'}</span>
              </button>
            )}
          </div>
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
          onClick={() => {
            setExpanded((v) => {
              const next = !v;
              if (!next) setShowEditGuide(false);
              return next;
            });
          }}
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
