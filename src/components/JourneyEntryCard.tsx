import { Gift, X } from 'lucide-react';
import type { BoardState, Language } from '../types/board';
import {
  campaignDayNumber,
  countDoors,
  getCampaignPhase,
  getDoorStatus,
  isPromoVisible,
  msUntilStart,
  resolveJourneyBoard,
  splitCountdown,
  type CampaignDef,
} from '../utils/journey/engine';
import { getProgress } from '../utils/journey/boardOps';
import { JOURNEY_NAME, t } from '../data/journeyCatalog';
import '../styles/journey.css';

export interface JourneyEntryCardProps {
  lang: Language;
  def: CampaignDef;
  boards: readonly BoardState[];
  activeBoardId: string;
  now: Date;
  onOpen: () => void;
  onDismiss: () => void;
}

export function JourneyEntryCard({
  lang,
  def,
  boards,
  activeBoardId,
  now,
  onOpen,
  onDismiss,
}: JourneyEntryCardProps) {
  if (!isPromoVisible(def, now)) return null;
  const tr = lang === 'tr';
  const phase = getCampaignPhase(def, now);
  const res = resolveJourneyBoard(def, boards, activeBoardId);
  const board = res.kind === 'none' ? undefined : boards.find((b) => b.id === res.boardId);
  const progress = board ? getProgress(board, def) : undefined;
  const completed = countDoors(progress, 'completed');

  let subtitle: string;
  if (phase === 'intro') {
    const cd = splitCountdown(msUntilStart(def, now));
    subtitle = tr
      ? `İlk kapı ${cd.days}g ${cd.hours}s ${cd.minutes}dk sonra`
      : `Door 1 opens in ${cd.days}d ${cd.hours}h ${cd.minutes}m`;
  } else if (phase === 'active') {
    const day = campaignDayNumber(def, now);
    const todayStatus = getDoorStatus(def, progress, day, now);
    subtitle =
      todayStatus === 'completed'
        ? tr
          ? `Bugünün kapısı tamam · ${completed}/${def.doorCount}`
          : `Today’s door done · ${completed}/${def.doorCount}`
        : tr
        ? `Bugünün kapısı açık · ${completed}/${def.doorCount}`
        : `Today’s door is open · ${completed}/${def.doorCount}`;
  } else {
    subtitle = tr
      ? `Tüm kapılar açık · ${completed}/${def.doorCount}`
      : `All doors open · ${completed}/${def.doorCount}`;
  }

  return (
    <aside className="journey-entry" aria-label={t(JOURNEY_NAME, lang)}>
      <button type="button" className="journey-entry-main" onClick={onOpen}>
        <span className="journey-icon-badge" aria-hidden="true">
          <Gift size={18} />
        </span>
        <span className="journey-entry-text">
          <strong>{t(JOURNEY_NAME, lang)}</strong>
          <span>{subtitle}</span>
        </span>
      </button>
      <button
        type="button"
        className="journey-entry-close"
        onClick={onDismiss}
        aria-label={tr ? 'Kartı gizle' : 'Hide card'}
      >
        <X size={16} />
      </button>
    </aside>
  );
}
