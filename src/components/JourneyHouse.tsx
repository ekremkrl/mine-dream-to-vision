import type { CSSProperties, RefObject } from 'react';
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
import {
  HOUSE_FRONT_DOOR,
  HOUSE_IMAGE,
  HOUSE_WINDOWS,
  boxStyle,
  closedShutterScale,
  plaqueDate,
  spriteBackground,
  windowHitBox,
  type HouseWindowGeo,
} from '../data/journeyHouseGeometry';
import houseBaseUrl from '../assets/journey/house-base.webp';
import houseAtlasUrl from '../assets/journey/house-atlas.webp';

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
          {/* Static photographic layer: facade, roof, garden and lanterns (shutters & door removed) */}
          <img
            className="jh-house-art"
            src={houseBaseUrl}
            width={HOUSE_IMAGE.width}
            height={HOUSE_IMAGE.height}
            alt=""
            aria-hidden="true"
            decoding="async"
            draggable={false}
          />
          <span className="jh-house-ambient" aria-hidden="true" />

          {/* 7 interactive doors layered on the artwork */}
          {DOOR_COPY.slice(0, def.doorCount).map((copy, i) => {
            const n = i + 1;
            const status = getDoorStatus(def, progress, n, now);
            const common = {
              n,
              lang,
              title: t(copy.title, lang),
              prompt: t(copy.prompt, lang),
              date: tr ? copy.dateTr : copy.dateEn,
              plaqueDate: plaqueDate(tr ? copy.dateTr : copy.dateEn, tr),
              status,
              swinging: swingingDoor === n,
              registerEl: (el: HTMLButtonElement | null) => registerDoorEl(n, el),
              onClick: (el: HTMLButtonElement) => onSelectDoor(n, el),
            };
            const geo = HOUSE_WINDOWS[i];
            return geo ? (
              <HouseWindow key={copy.type} geo={geo} {...common} />
            ) : (
              <HouseFrontDoor key={copy.type} {...common} />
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
  plaqueDate: string;
  status: DoorStatus;
  swinging: boolean;
  registerEl: (el: HTMLButtonElement | null) => void;
  onClick: (el: HTMLButtonElement) => void;
}

function doorAria(n: number, lang: Language, date: string, title: string, status: DoorStatus) {
  return `${lang === 'tr' ? `${n}. kapı` : `Door ${n}`}, ${date}, ${title}, ${t(STATUS_LABEL[status], lang)}`;
}

function doorClass(kind: string, n: number, status: DoorStatus, swinging: boolean) {
  return ['jh-door', kind, `jh-door-${n}`, `is-${status}`, swinging ? 'is-swinging' : ''].filter(Boolean).join(' ');
}

function MiniCard({ title, prompt }: { title: string; prompt: string }) {
  return (
    <span className="jh-mini-card">
      <span className="jh-mini-head">{title}</span>
      <span className="jh-mini-prompt">{prompt}</span>
      <span className="jh-mini-pills">
        <span />
        <span />
        <span />
      </span>
    </span>
  );
}

function DoneStar() {
  return (
    <span className="jh-done-star" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d={FOUR_POINT_STAR} />
      </svg>
    </span>
  );
}

function HouseWindow({
  geo,
  n,
  lang,
  title,
  prompt,
  date,
  plaqueDate: plaque,
  status,
  swinging,
  registerEl,
  onClick,
}: HouseDoorProps & { geo: HouseWindowGeo }) {
  const locked = status === 'locked';
  const box = windowHitBox(geo);
  const numStyle = {
    left: `${((geo.numberCenter.x - box.x) / box.w) * 100}%`,
    top: `${((geo.numberCenter.y - box.y) / box.h) * 100}%`,
  };
  const shutter = (side: 'left' | 'right') => {
    const s = geo[side];
    // Closed position: mirrored across the hinge so the pair covers the opening.
    const closedX = side === 'left' ? s.x + s.w : s.x - s.w;
    return (
      <span
        className={`jh-shutter is-${side}`}
        style={
          {
            ...boxStyle({ x: closedX, y: s.y, w: s.w, h: s.h }, box),
            '--jh-close-scale': closedShutterScale(geo, side),
          } as CSSProperties
        }
      >
        <span className="jh-shutter-face is-front" style={{ ...spriteBackground(s), backgroundImage: `url(${houseAtlasUrl})` }} />
        <span className="jh-shutter-face is-back" style={{ ...spriteBackground(s), backgroundImage: `url(${houseAtlasUrl})` }} />
      </span>
    );
  };

  return (
    <button
      ref={registerEl}
      type="button"
      className={doorClass('jh-win', n, status, swinging)}
      style={boxStyle(box)}
      aria-disabled={locked}
      aria-label={doorAria(n, lang, date, title, status)}
      onClick={(e) => {
        if (locked) return;
        onClick(e.currentTarget);
      }}
    >
      <span className="jh-halo" aria-hidden="true" style={boxStyle(geo.glass, box)} />
      <span className="jh-interior" aria-hidden="true" style={boxStyle(geo.glass, box)}>
        <span className="jh-glow" />
        <MiniCard title={title} prompt={prompt} />
        {status === 'completed' && <DoneStar />}
      </span>
      <span className="jh-shutters" aria-hidden="true">
        {shutter('left')}
        {shutter('right')}
      </span>
      <span className="jh-num" aria-hidden="true" style={numStyle}>
        {n}
      </span>
      <span className="jh-plaque" aria-hidden="true" style={boxStyle(geo.plaque, box)}>
        <span>{plaque}</span>
      </span>
    </button>
  );
}

function HouseFrontDoor({
  n,
  lang,
  title,
  prompt,
  date,
  plaqueDate: plaque,
  status,
  swinging,
  registerEl,
  onClick,
}: HouseDoorProps) {
  const locked = status === 'locked';
  const d = HOUSE_FRONT_DOOR;
  const leaf = d.leaf;
  return (
    <button
      ref={registerEl}
      type="button"
      className={doorClass('jh-arch', n, status, swinging)}
      style={boxStyle(leaf)}
      aria-disabled={locked}
      aria-label={doorAria(n, lang, date, title, status)}
      onClick={(e) => {
        if (locked) return;
        onClick(e.currentTarget);
      }}
    >
      <span className="jh-halo is-arch-halo" aria-hidden="true" />
      <span className="jh-interior is-arch-interior" aria-hidden="true">
        <span className="jh-glow is-finale-glow" />
        <MiniCard title={title} prompt={prompt} />
        {status === 'completed' && <DoneStar />}
      </span>
      <span
        className="jh-arch-leaf"
        aria-hidden="true"
        style={{ ...spriteBackground(leaf), backgroundImage: `url(${houseAtlasUrl})` }}
      >
        <span
          className="jh-num is-arch-num"
          style={{
            left: `${((d.numberCenter.x - leaf.x) / leaf.w) * 100}%`,
            top: `${((d.numberCenter.y - leaf.y) / leaf.h) * 100}%`,
          }}
        >
          {n}
        </span>
        <span
          className="jh-wax-seal"
          style={{ ...boxStyle(d.seal, leaf), ...spriteBackground(d.seal), backgroundImage: `url(${houseAtlasUrl})` }}
        />
        <span className="jh-plaque is-on-door" style={boxStyle(d.plaque, leaf)}>
          <span>{plaque}</span>
        </span>
      </span>
    </button>
  );
}
