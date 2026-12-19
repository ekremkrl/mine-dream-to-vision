import type { RefObject } from 'react';
import { X } from 'lucide-react';
import type { BoardState, Language } from '../types/board';
import {
  campaignDayNumber,
  countDoors,
  getCampaignPhase,
  getDoorStatus,
  msUntilStart,
  splitCountdown,
  type CampaignDef,
  type DoorStatus,
} from '../utils/journey/engine';
import { getProgress } from '../utils/journey/boardOps';
import { DOOR_COPY, JOURNEY_NAME, STATUS_LABEL, UI, t } from '../data/journeyCatalog';

export interface JourneyHouseProps {
  lang: Language;
  def: CampaignDef;
  board: BoardState | null;
  now: Date;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** Door currently swinging open or closing in the 5-frame choreography */
  swingingDoor: number | null;
  /** True while the full experience card is on screen (softens the house behind it) */
  dimmed: boolean;
  /** Registers each door button DOM node so FLIP can measure its exact rect */
  registerDoorEl: (door: number, el: HTMLButtonElement | null) => void;
  onSelectDoor: (door: number, el: HTMLButtonElement) => void;
  onCreateBoard: () => void;
  onClose: () => void;
}

const FOUR_POINT_STAR = 'M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6Z';

export function JourneyHouse({
  lang,
  def,
  board,
  now,
  headingRef,
  swingingDoor,
  dimmed,
  registerDoorEl,
  onSelectDoor,
  onCreateBoard,
  onClose,
}: JourneyHouseProps) {
  const tr = lang === 'tr';
  const progress = board ? getProgress(board, def) : undefined;
  const phase = getCampaignPhase(def, now);
  const dayNum = campaignDayNumber(def, now);
  const completed = countDoors(progress, 'completed');
  const countdown = splitCountdown(msUntilStart(def, now));

  let subtitle: string;
  if (phase === 'hidden' || phase === 'intro') {
    subtitle = tr
      ? `İLK KAPI ${countdown.days}G ${countdown.hours}S ${countdown.minutes}DK SONRA`
      : `DOOR 1 OPENS IN ${countdown.days}D ${countdown.hours}H ${countdown.minutes}M`;
  } else if (phase === 'active') {
    const idx = Math.max(0, Math.min(DOOR_COPY.length - 1, dayNum - 1));
    const dateLabel = (tr ? DOOR_COPY[idx].dateTr : DOOR_COPY[idx].dateEn).toLocaleUpperCase(
      tr ? 'tr-TR' : 'en-US'
    );
    subtitle = tr ? `${dayNum}. KAPI · ${dateLabel}` : `DOOR ${dayNum} · ${dateLabel}`;
  } else {
    subtitle = tr
      ? `TÜM KAPILAR AÇIK · ${completed}/${def.doorCount}`
      : `ALL DOORS OPEN · ${completed}/${def.doorCount}`;
  }

  return (
    <div className={`jh-scene ${dimmed ? 'is-dimmed' : ''}`}>
      <button
        type="button"
        className="jh-close-btn"
        onClick={onClose}
        aria-label={t(UI.close, lang)}
      >
        <X size={20} />
      </button>

      <header className="jh-header">
        <div className="jh-brand" aria-hidden="true">
          <span className="jh-brand-mark">
            <svg width="24" height="24" viewBox="0 0 28 28" fill="none">
              <rect width="28" height="28" rx="7" fill="currentColor" />
              <rect
                x="6"
                y="8"
                width="10"
                height="12"
                rx="1.5"
                transform="rotate(-8 6 8)"
                fill="var(--jh-bg)"
              />
              <rect
                x="12"
                y="9"
                width="10"
                height="12"
                rx="1.5"
                transform="rotate(7 12 9)"
                fill="var(--jh-bg)"
                opacity="0.92"
              />
              <path d="M16.5 12.2v4.6M14.2 14.5h4.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </span>
          <span className="jh-brand-words">
            <strong>MINE</strong>
            <small>DREAM TO VISION</small>
          </span>
        </div>

        <h2 id="journey-heading" ref={headingRef} tabIndex={-1} className="jh-title">
          {t(JOURNEY_NAME, lang)}
        </h2>
        <p className="jh-subtitle" aria-live="polite">
          {subtitle}
        </p>

        {!board && (
          <div className="jh-board-banner" role="note">
            <span>
              {tr
                ? 'Adımları kaydetmek için 2027 panosu oluşturabilirsin.'
                : 'Create a 2027 board to save your steps.'}
            </span>
            <button type="button" className="jh-board-banner-btn" onClick={onCreateBoard}>
              {tr ? '2027 panomu oluştur' : 'Create 2027 board'}
            </button>
          </div>
        )}
      </header>

      <div className="jh-house-wrap">
        <div className="jh-house-stage" role="group" aria-label={t(JOURNEY_NAME, lang)}>
          {/* Responsive editorial SVG house architecture */}
          <svg
            className="jh-house-svg"
            viewBox="0 0 420 430"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <filter id="jh-facade-shadow" x="-10%" y="-6%" width="120%" height="118%">
                <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="#181410" floodOpacity="0.09" />
              </filter>
            </defs>

            {/* Chimney */}
            <rect x="294" y="24" width="32" height="74" className="jh-svg-roof" />
            <rect x="288" y="18" width="44" height="10" rx="1" className="jh-svg-roof" />

            {/* House Facade */}
            <rect
              x="44"
              y="142"
              width="332"
              height="270"
              className="jh-svg-facade"
              filter="url(#jh-facade-shadow)"
            />

            {/* Pitched Roof */}
            <polygon points="210,12 18,142 402,142" className="jh-svg-roof" />

            {/* Subtle 4-point sparkles on roof */}
            <path d="M126 84l1.4 3.6 3.6 1.4-3.6 1.4-1.4 3.6-1.4-3.6-3.6-1.4 3.6-1.4z" className="jh-svg-sparkle" />
            <path d="M276 62l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z" className="jh-svg-sparkle" />
            <path d="M156 120l1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1z" className="jh-svg-sparkle" opacity="0.85" />
            <path d="M254 114l0.9 2.1 2.1 0.9-2.1 0.9-0.9 2.1-0.9-2.1-2.1-0.9 2.1-0.9z" className="jh-svg-sparkle" opacity="0.75" />

            {/* Ground Hairline */}
            <line x1="12" y1="412" x2="408" y2="412" className="jh-svg-ground" strokeWidth="1.2" />
          </svg>

          {/* 7 Interactive HTML/React Doors mapped cleanly onto the architecture */}
          {DOOR_COPY.slice(0, def.doorCount).map((copy, i) => {
            const n = i + 1;
            const status = getDoorStatus(def, progress, n, now);
            const isSwinging = swingingDoor === n;
            return (
              <HouseDoor
                key={copy.type}
                n={n}
                lang={lang}
                title={t(copy.title, lang)}
                prompt={t(copy.prompt, lang)}
                date={tr ? copy.dateTr : copy.dateEn}
                status={status}
                swinging={isSwinging}
                registerEl={(el) => registerDoorEl(n, el)}
                onClick={(el) => onSelectDoor(n, el)}
              />
            );
          })}
        </div>
      </div>

      <footer className="jh-footer">
        <span className="jh-domain">visionbymine.com</span>
        {phase !== 'hidden' && phase !== 'intro' && (
          <span className="jh-progress-note">
            {completed}/{def.doorCount} {tr ? 'kapı tamamlandı' : 'doors completed'}
          </span>
        )}
      </footer>
    </div>
  );
}

interface HouseDoorProps {
  n: number;
  lang: Language;
  title: string;
  prompt: string;
  date: string;
  status: DoorStatus;
  swinging: boolean;
  registerEl: (el: HTMLButtonElement | null) => void;
  onClick: (el: HTMLButtonElement) => void;
}

function HouseDoor({
  n,
  lang,
  title,
  prompt,
  date,
  status,
  swinging,
  registerEl,
  onClick,
}: HouseDoorProps) {
  const locked = status === 'locked';
  const isAttic = n === 1;
  const isArch = n === 7;
  const tape = n === 4 ? 'sage' : n === 6 ? 'blush' : null;
  const ariaLabel = `${lang === 'tr' ? `${n}. kapı` : `Door ${n}`}, ${date}, ${title}, ${t(
    STATUS_LABEL[status],
    lang
  )}`;

  const cls = [
    'jh-door',
    `jh-door-${n}`,
    isAttic ? 'is-attic' : isArch ? 'is-arch' : 'is-polaroid',
    `is-${status}`,
    swinging ? 'is-swinging' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      ref={registerEl}
      type="button"
      className={cls}
      aria-disabled={locked}
      aria-label={ariaLabel}
      onClick={(e) => {
        if (locked) return;
        onClick(e.currentTarget);
      }}
    >
      {tape && <span className={`jh-tape is-${tape}`} aria-hidden="true" />}

      <span className="jh-frame" aria-hidden="true">
        <span className="jh-aperture">
          <span className={`jh-glow ${isArch ? 'is-finale-glow' : ''}`} />
          {/* Frame 3: miniature live card preview visible behind opened shutters */}
          <span className="jh-mini-card">
            <span className="jh-mini-head">{title}</span>
            <span className="jh-mini-prompt">{prompt}</span>
            <span className="jh-mini-pills">
              <span />
              <span />
              <span />
            </span>
            <span className="jh-mini-box" />
          </span>

          {status === 'completed' && (
            <span className="jh-done-star" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
                <path d={FOUR_POINT_STAR} />
              </svg>
            </span>
          )}

          {isArch ? (
            <span className="jh-arch-leaf">
              <span className="jh-arch-num">7</span>
              <span className="jh-wax-seal">
                <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor">
                  <path d={FOUR_POINT_STAR} />
                </svg>
              </span>
              <span className="jh-arch-knob" />
              <span className="jh-arch-date">{date}</span>
            </span>
          ) : (
            <>
              <span className="jh-leaf jh-leaf-left">
                <span className="jh-leaf-num">{n}</span>
                {!isAttic && <span className="jh-knob" />}
              </span>
              <span className="jh-leaf jh-leaf-right">
                <span className="jh-leaf-num">{n}</span>
                {!isAttic && <span className="jh-knob" />}
              </span>
            </>
          )}
        </span>

        {!isArch && !isAttic && <span className="jh-polaroid-date">{date}</span>}
      </span>

      {isAttic && <span className="jh-attic-date">{date}</span>}
    </button>
  );
}
