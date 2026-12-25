import { useEffect, useState } from 'react';
import { Gift, X } from 'lucide-react';
import type { BoardState, Language } from '../types/board';
import { getEntrySummary, isPromoVisible, resolveJourneyBoard, type CampaignDef } from '../utils/journey/engine';
import { getProgress } from '../utils/journey/boardOps';
import { JOURNEY_NAME, t } from '../data/journeyCatalog';
import '../styles/journey.css';

export interface JourneyEntryCardProps {
  lang: Language;
  def: CampaignDef;
  boards: readonly BoardState[];
  activeBoardId: string;
  /** Clock source (preview-only date override aware); polled so the countdown and day switch stay live */
  getNow: () => Date;
  onOpen: () => void;
  onDismiss: () => void;
}

/** Compact bottom card: countdown until door 1, then today's door and unopened doors. */
export function JourneyEntryCard({ lang, def, boards, activeBoardId, getNow, onOpen, onDismiss }: JourneyEntryCardProps) {
  const [now, setNow] = useState(() => getNow());
  useEffect(() => {
    const id = window.setInterval(() => setNow(getNow()), 15_000);
    return () => window.clearInterval(id);
  }, [getNow]);

  const visible = isPromoVisible(def, now);
  // Lets the empty studio leave room so this card never covers the empty-board card
  useEffect(() => {
    if (!visible) return;
    document.body.classList.add('has-journey-entry');
    return () => document.body.classList.remove('has-journey-entry');
  }, [visible]);

  if (!visible) return null;
  const tr = lang === 'tr';
  const res = resolveJourneyBoard(def, boards, activeBoardId);
  const board = res.kind === 'none' ? undefined : boards.find((b) => b.id === res.boardId);
  const s = getEntrySummary(def, board ? getProgress(board, def) : undefined, now);

  let eyebrow: string;
  let line: string;
  if (s.phase === 'intro') {
    const { days, hours, minutes } = s.countdown;
    eyebrow = tr ? 'İlk kapıya kalan' : 'Door 1 opens in';
    line = tr ? `${days}g ${hours}s ${minutes}dk` : `${days}d ${hours}h ${minutes}m`;
  } else if (s.phase === 'active') {
    const doneToday = s.todayStatus === 'completed';
    eyebrow = tr ? `Bugün ${s.todayDoor}. kapı` : `Today · Door ${s.todayDoor}`;
    if (s.unopened > 0) {
      line = tr ? `${s.unopened} açılmamış kapı seni bekliyor` : `${s.unopened} unopened door${s.unopened > 1 ? 's' : ''} waiting`;
    } else {
      line = doneToday
        ? tr
          ? `Bugünün kapısı tamam · ${s.completed}/${def.doorCount}`
          : `Today’s door done · ${s.completed}/${def.doorCount}`
        : tr
        ? `Kapın açık · ${s.completed}/${def.doorCount}`
        : `Your door is open · ${s.completed}/${def.doorCount}`;
    }
  } else {
    eyebrow = tr ? 'Tüm kapılar açık' : 'All doors open';
    line = `${s.completed}/${def.doorCount} ${tr ? 'tamamlandı' : 'completed'}`;
  }

  return (
    <aside className={`journey-entry is-${s.phase}`} aria-label={t(JOURNEY_NAME, lang)}>
      <button type="button" className="journey-entry-main" onClick={onOpen}>
        <span className="journey-icon-badge" aria-hidden="true">
          <Gift size={17} />
        </span>
        <span className="journey-entry-text">
          <strong>{t(JOURNEY_NAME, lang)}</strong>
          <span>
            <em>{eyebrow}</em> {line}
          </span>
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
