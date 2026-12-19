import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Download, FileText, Gift, Image as ImageIcon, Link2, Lock, Share2, Sparkles, X } from 'lucide-react';
import type { BoardItem, BoardState, Language } from '../types/board';
import { BOARD_RATIOS } from '../types/board';
import {
  campaignDayNumber,
  countDoors,
  getCampaignPhase,
  getDoorStatus,
  markOnce,
  msUntilStart,
  resolveJourneyBoard,
  splitCountdown,
  buildCampaignShareUrl,
  type CampaignDef,
  type DoorStatus,
} from '../utils/journey/engine';
import {
  addDoorPhoto,
  addDoorPlanStep,
  getProgress,
  saveDoorMantra,
  updateDoor,
  upsertDoorNote,
} from '../utils/journey/boardOps';
import { emptyBoardSuggestion, listDreams, suggestForDream } from '../utils/journey/suggest';
import { buildShareCardSpec, renderShareCard } from '../utils/journey/shareCard';
import {
  PRINTABLES_COLLECTION_FILE,
  PRINTABLES_COLLECTION_ID,
  downloadOrOpenPrintable,
  getDoorPrintables,
  isCollectionUnlocked,
  resolvePrintableUrl,
  type PrintableDownloadFormat,
} from '../utils/journey/printables';
import { DOOR_COPY, IMAGINE_THEMES, JOURNEY_NAME, JOURNEY_TAGLINE, STATUS_LABEL, UI, t } from '../data/journeyCatalog';
import { computeDailySky } from '../utils/astronomy';
import { ZODIAC_META } from '../i18n/translations';
import { arrangeBoardImages } from '../utils/autoLayout';
import { fileToOptimizedDataUrl, shareOrDownloadBlob, triggerBlobDownload } from '../utils/storage';
import { loadFocusPref, saveFocusPref, type FocusChoice } from '../utils/focusPrefs';
import { trackFunnelEvent, type FunnelEventName } from '../utils/telemetry';
import { useMoment } from './useMoment';
import { DurationPicker } from './DurationPicker';
import '../styles/journey.css';

const TRACK_KEY = 'mine_journey_tracked_v1';

export interface JourneyModalProps {
  lang: Language;
  def: CampaignDef;
  boards: readonly BoardState[];
  activeBoardId: string;
  getNow: () => Date;
  initialDoor?: number | null;
  onClose: () => void;
  onApply: (boardId: string, updater: (b: BoardState) => BoardState, recordHistory?: boolean) => void;
  onCreateBoard: () => string;
  onOpenGallery: () => void;
  onOpenTab: (tab: 'plan' | 'astrology' | 'capsule') => void;
  onOpenRituals: () => void;
  onOpenExport: (boardId: string) => void;
  onReviewBoard: (boardId: string) => void;
}

function track(event: FunnelEventName, props: Record<string, string | number>, onceKey?: string) {
  if (onceKey) {
    let store: Storage | null = null;
    try {
      store = window.localStorage;
    } catch {
      store = null;
    }
    if (!markOnce(store, TRACK_KEY, onceKey)) return;
  }
  trackFunnelEvent(event, props);
}

function newId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function JourneyModal(props: JourneyModalProps) {
  const { lang, def, boards, activeBoardId, getNow, onApply } = props;
  const tr = lang === 'tr';
  const { launch } = useMoment();
  const [now, setNow] = useState(() => getNow());
  const [door, setDoor] = useState<number | null>(props.initialDoor ?? null);
  const [sharing, setSharing] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(getNow()), 20_000);
    return () => window.clearInterval(id);
  }, [getNow]);

  const resolution = resolveJourneyBoard(def, boards, activeBoardId);
  const boardId = resolution.kind === 'none' ? null : resolution.boardId;
  const board = boardId ? boards.find((b) => b.id === boardId) ?? null : null;
  const progress = board ? getProgress(board, def) : undefined;
  const phase = getCampaignPhase(def, now);
  const dayNum = campaignDayNumber(def, now);
  const completed = countDoors(progress, 'completed');

  useEffect(() => {
    let store: Storage | null = null;
    try {
      store = window.sessionStorage;
    } catch {
      store = null;
    }
    if (markOnce(store, TRACK_KEY, `viewed:${def.id}`)) {
      trackFunnelEvent('journey_viewed', { campaign_id: def.id, phase });
    }
    // Tracked once per session on mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
  }, [door, sharing]);

  const close = props.onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (sharing) setSharing(false);
      else if (door !== null) setDoor(null);
      else close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [door, sharing, close]);

  const write = useCallback(
    (fn: (b: BoardState) => BoardState, recordHistory = false) => {
      if (!boardId) return false;
      onApply(boardId, fn, recordHistory);
      return true;
    },
    [boardId, onApply]
  );

  const base = (n: number) => ({
    campaign_id: def.id,
    door: n,
    door_type: def.doors[n - 1] ?? 'unknown',
    late_join: progress?.lateJoin || dayNum > n ? 1 : 0,
  });

  const openDoor = (n: number) => {
    const status = getDoorStatus(def, progress, n, getNow());
    if (status === 'locked') return;
    if (board) {
      if (!progress) track('journey_started', { campaign_id: def.id, late_join: dayNum > 1 ? 1 : 0 }, `started:${def.id}`);
      write((b) => updateDoor(b, def, n, 'open', getNow()));
      track('journey_door_opened', base(n), `opened:${def.id}:${n}`);
    }
    setSharing(false);
    setDoor(n);
  };

  const completeDoor = (n: number, fn?: (b: BoardState) => BoardState) => {
    const at = getNow();
    write((b) => (fn ? fn(b) : updateDoor(b, def, n, 'complete', at)));
    track('journey_door_completed', base(n), `completed:${def.id}:${n}`);
  };

  const skipDoor = (n: number) => {
    write((b) => updateDoor(b, def, n, 'skip', getNow()));
    track('journey_door_skipped', base(n), `skipped:${def.id}:${n}`);
    setDoor(null);
  };

  const createBoard = () => {
    props.onCreateBoard();
  };

  const countdown = splitCountdown(msUntilStart(def, now));

  return (
    <div className="journey-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={dialogRef}
        className="journey-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="journey-heading"
      >
        <header className="journey-head">
          {door !== null ? (
            <button type="button" className="journey-icon-btn" onClick={() => (sharing ? setSharing(false) : setDoor(null))} aria-label={t(UI.back, lang)}>
              <ArrowLeft size={18} />
            </button>
          ) : (
            <span className="journey-icon-badge" aria-hidden="true">
              <Gift size={18} />
            </span>
          )}
          <div className="journey-head-text">
            <h2 id="journey-heading" ref={headingRef} tabIndex={-1}>
              {door !== null ? t(DOOR_COPY[door - 1].title, lang) : t(JOURNEY_NAME, lang)}
            </h2>
            <p className="journey-sub">
              {door !== null
                ? `${tr ? `${door}. Kapı` : `Door ${door}`} · ${tr ? DOOR_COPY[door - 1].dateTr : DOOR_COPY[door - 1].dateEn}`
                : `${completed}/${def.doorCount} ${tr ? 'kapı tamamlandı' : 'doors completed'}`}
            </p>
          </div>
          <button type="button" className="journey-icon-btn" onClick={close} aria-label={t(UI.close, lang)}>
            <X size={18} />
          </button>
        </header>

        <div className="journey-body">
          {!board && (
            <div className="journey-board-note" role="note">
              <p>
                {tr
                  ? 'Kapılardaki adımlar 2027 panona kaydedilir. Henüz bir 2027 panon yok.'
                  : 'Door steps are saved to your 2027 board. You don’t have a 2027 board yet.'}
              </p>
              <button type="button" className="journey-btn primary" onClick={createBoard}>
                {tr ? '2027 panomu oluştur' : 'Create my 2027 board'}
              </button>
            </div>
          )}
          {board && door === null && (
            <p className="journey-board-line">
              {tr ? 'Kaydedildiği pano: ' : 'Saving to: '}
              <strong>{board.title}</strong>
            </p>
          )}

          {door === null && (
            <>
              {phase === 'hidden' || phase === 'intro' ? (
                <div className="journey-countdown" aria-live="polite">
                  <p className="journey-tagline">{t(JOURNEY_TAGLINE, lang)}</p>
                  <p className="journey-count">
                    {tr
                      ? `İlk kapı ${countdown.days} gün ${countdown.hours} saat ${countdown.minutes} dk sonra açılıyor`
                      : `Door 1 opens in ${countdown.days}d ${countdown.hours}h ${countdown.minutes}m`}
                  </p>
                </div>
              ) : (
                <p className="journey-tagline">{t(JOURNEY_TAGLINE, lang)}</p>
              )}
              <ol className="journey-grid">
                {DOOR_COPY.slice(0, def.doorCount).map((c, i) => {
                  const n = i + 1;
                  const status = getDoorStatus(def, progress, n, now);
                  return (
                    <li key={c.type}>
                      <DoorTile
                        n={n}
                        lang={lang}
                        title={t(c.title, lang)}
                        date={tr ? c.dateTr : c.dateEn}
                        status={status}
                        onOpen={() => openDoor(n)}
                      />
                    </li>
                  );
                })}
              </ol>
              {phase !== 'hidden' && phase !== 'intro' && (
                <p className="journey-fineprint">
                  {tr
                    ? 'Kaçırdığın kapılar açık kalır. Hepsini tamamlamak zorunda değilsin.'
                    : 'Missed doors stay open. You don’t have to finish them all.'}
                </p>
              )}
            </>
          )}

          {door !== null && sharing && (
            <SharePanel
              lang={lang}
              def={def}
              door={door}
              completedDoors={Object.entries(progress?.doors || {})
                .filter(([, r]) => r.state === 'completed')
                .map(([k]) => Number(k))}
              mantra={door === def.doorCount ? board?.personalMantra : undefined}
            />
          )}

          {door !== null && !sharing && (
            <DoorView
              key={door}
              n={door}
              lang={lang}
              def={def}
              board={board}
              now={now}
              getNow={getNow}
              write={write}
              status={getDoorStatus(def, progress, door, now)}
              onComplete={completeDoor}
              onCreateBoard={createBoard}
              onLaunchMoment={(choice) => {
                write((b) => updateDoor(b, def, door, 'progress', getNow()));
                saveFocusPref('free', choice);
                const n = door;
                const req = {
                  kind: 'free' as const,
                  title: t(DOOR_COPY[n - 1].title, lang),
                  onComplete: () => {
                    completeDoor(n);
                    return true;
                  },
                };
                if (choice.mode === 'open') launch({ ...req, mode: 'open' });
                else launch({ ...req, minutes: choice.minutes });
                close();
              }}
              onGallery={() => {
                write((b) => updateDoor(b, def, door, 'progress', getNow()));
                props.onOpenGallery();
              }}
              onTab={(tab) => {
                if (tab === 'capsule') write((b) => updateDoor(b, def, door, 'progress', getNow()));
                props.onOpenTab(tab);
              }}
              onRituals={props.onOpenRituals}
              onExport={() => {
                if (!boardId) return;
                track('journey_board_exported', { campaign_id: def.id, door: door }, `exported:${def.id}`);
                props.onOpenExport(boardId);
              }}
              onReview={() => boardId && props.onReviewBoard(boardId)}
              onFinaleViewed={() =>
                track('journey_finale_viewed', { campaign_id: def.id }, `finale:${def.id}`)
              }
            />
          )}
        </div>

        {door !== null && !sharing && (
          <footer className="journey-foot">
            {getDoorStatus(def, progress, door, now) !== 'completed' && board && (
              <button type="button" className="journey-btn ghost" onClick={() => skipDoor(door)}>
                {t(UI.skip, lang)}
              </button>
            )}
            <button type="button" className="journey-btn ghost" onClick={() => setSharing(true)}>
              <Share2 size={16} /> {t(UI.share, lang)}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}

function DoorTile(p: {
  n: number;
  lang: Language;
  title: string;
  date: string;
  status: DoorStatus;
  onOpen: () => void;
}) {
  const locked = p.status === 'locked';
  const label = `${p.lang === 'tr' ? `${p.n}. gün` : `Day ${p.n}`}, ${p.title}, ${t(STATUS_LABEL[p.status], p.lang)}`;
  return (
    <button
      type="button"
      className={`journey-door is-${p.status}`}
      onClick={p.onOpen}
      aria-disabled={locked}
      aria-label={label}
    >
      <span className="journey-door-num" aria-hidden="true">
        {p.status === 'completed' ? <Check size={18} /> : locked ? <Lock size={16} /> : p.n}
      </span>
      <span className="journey-door-title">{p.title}</span>
      <span className="journey-door-meta">
        {p.date} · {t(STATUS_LABEL[p.status], p.lang)}
      </span>
    </button>
  );
}

interface DoorViewProps {
  n: number;
  lang: Language;
  def: CampaignDef;
  board: BoardState | null;
  status: DoorStatus;
  now: Date;
  getNow: () => Date;
  write: (fn: (b: BoardState) => BoardState, recordHistory?: boolean) => boolean;
  onComplete: (n: number, fn?: (b: BoardState) => BoardState) => void;
  onCreateBoard: () => void;
  onLaunchMoment: (choice: FocusChoice) => void;
  onGallery: () => void;
  onTab: (tab: 'plan' | 'astrology' | 'capsule') => void;
  onRituals: () => void;
  onExport: () => void;
  onReview: () => void;
  onFinaleViewed: () => void;
}

function DoorView(p: DoorViewProps) {
  const { n, lang, def, board } = p;
  const tr = lang === 'tr';
  const copy = DOOR_COPY[n - 1];
  const rec = board ? getProgress(board, def)?.doors[String(n)] : undefined;
  const [text, setText] = useState(rec?.response ?? '');
  const [addToBoard, setAddToBoard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const done = p.status === 'completed';
  const type = def.doors[n - 1];

  const finish = (fn?: (b: BoardState) => BoardState) => {
    p.onComplete(n, fn);
    setSaved(true);
  };

  const saveBlock = !board ? (
    <div className="journey-board-note">
      <p>{tr ? 'Kaydetmek için bir 2027 panosu gerekiyor.' : 'A 2027 board is needed to save.'}</p>
      <button type="button" className="journey-btn primary" onClick={p.onCreateBoard}>
        {tr ? '2027 panomu oluştur' : 'Create my 2027 board'}
      </button>
    </div>
  ) : null;

  const noteField = (
    <label className="journey-field">
      <span className="sr-only">{t(copy.prompt, lang)}</span>
      <textarea
        value={text}
        maxLength={280}
        rows={3}
        placeholder={tr ? 'Kısa bir not…' : 'A short note…'}
        onChange={(e) => setText(e.target.value)}
      />
      <span className="journey-counter">{text.length}/280</span>
    </label>
  );

  const savedLine = (saved || done) && (
    <p className="journey-saved" role="status">
      <Check size={14} /> {tr ? 'Bu kapı tamamlandı.' : 'This door is complete.'}
    </p>
  );

  return (
    <div className="journey-door-view">
      <p className="journey-prompt">{t(copy.prompt, lang)}</p>

      {type === 'carry' && (
        <>
          {noteField}
          <label className="journey-check">
            <input type="checkbox" checked={addToBoard} onChange={(e) => setAddToBoard(e.target.checked)} />
            {t(UI.addToBoard, lang)}
          </label>
          {saveBlock ?? (
            <div className="journey-actions">
              <button
                type="button"
                className="journey-btn primary"
                disabled={busy || (!text.trim() && !done)}
                onClick={() => {
                  const at = p.getNow();
                  const id = newId('journey-note');
                  finish((b) =>
                    addToBoard && text.trim()
                      ? upsertDoorNote(b, def, n, id, text, at)
                      : updateDoor(b, def, n, 'complete', at, { response: text })
                  );
                }}
              >
                {t(UI.complete, lang)}
              </button>
              <label className={`journey-btn ghost file ${busy ? 'is-busy' : ''}`}>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={busy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return; // picker cancelled → nothing changes
                    setBusy(true);
                    try {
                      const optimized = await fileToOptimizedDataUrl(file);
                      const aspect = (optimized.width || 1) / Math.max(1, optimized.height || 1);
                      const id = newId('journey-photo');
                      const at = p.getNow();
                      finish((b) => addDoorPhoto(b, def, n, id, optimized.dataUrl, aspect, at));
                    } catch {
                      // Unreadable image: keep door open, nothing written
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
                {tr ? 'Fotoğrafı panoma ekle' : 'Add a photo to my board'}
              </label>
            </div>
          )}
        </>
      )}

      {type === 'imagine' && (
        <ImagineDoor {...p} text={text} setText={setText} noteField={noteField} saveBlock={saveBlock} finish={finish} addToBoard={addToBoard} setAddToBoard={setAddToBoard} />
      )}

      {type === 'moment' && (
        <MomentDoor {...p} noteField={noteField} saveBlock={saveBlock} finish={finish} text={text} />
      )}

      {type === 'sky' && <SkyDoor {...p} noteField={noteField} saveBlock={saveBlock} finish={finish} text={text} />}

      {type === 'beginning' && <BeginningDoor {...p} saveBlock={saveBlock} finish={finish} />}

      {type === 'future' && <FutureDoor {...p} saveBlock={saveBlock} finish={finish} />}

      {type === 'finale' && <FinaleDoor {...p} saveBlock={saveBlock} finish={finish} />}

      {savedLine}

      <DoorPrintables def={def} door={n} lang={lang} now={p.now} />
    </div>
  );
}

type Extra = {
  saveBlock: React.ReactNode;
  finish: (fn?: (b: BoardState) => BoardState) => void;
};

function ImagineDoor(
  p: DoorViewProps &
    Extra & {
      text: string;
      setText: (s: string) => void;
      noteField: React.ReactNode;
      addToBoard: boolean;
      setAddToBoard: (v: boolean) => void;
    }
) {
  const { lang, def, n, board } = p;
  const rec = board ? getProgress(board, def)?.doors[String(n)] : undefined;
  const [theme, setTheme] = useState<string>(rec?.theme ?? '');
  const tr = lang === 'tr';
  return (
    <>
      <div className="journey-chips" role="radiogroup" aria-label={tr ? 'Tema' : 'Theme'}>
        {IMAGINE_THEMES.map((th) => (
          <button
            key={th.key}
            type="button"
            role="radio"
            aria-checked={theme === th.key}
            className={`journey-chip ${theme === th.key ? 'is-on' : ''}`}
            onClick={() => setTheme(th.key)}
          >
            {tr ? th.tr : th.en}
          </button>
        ))}
      </div>
      {p.noteField}
      <label className="journey-check">
        <input type="checkbox" checked={p.addToBoard} onChange={(e) => p.setAddToBoard(e.target.checked)} />
        {t(UI.addToBoard, lang)}
      </label>
      {p.saveBlock ?? (
        <div className="journey-actions">
          <button
            type="button"
            className="journey-btn primary"
            disabled={!theme && !p.text.trim()}
            onClick={() => {
              const at = p.getNow();
              const id = newId('journey-note');
              const themeLabel = IMAGINE_THEMES.find((x) => x.key === theme);
              const noteText = p.text.trim() || (themeLabel ? (tr ? themeLabel.tr : themeLabel.en) : '');
              p.finish((b) => {
                const withTheme = updateDoor(b, def, n, 'progress', at, { theme, response: p.text });
                return p.addToBoard && noteText
                  ? upsertDoorNote(withTheme, def, n, id, noteText, at)
                  : updateDoor(withTheme, def, n, 'complete', at);
              });
            }}
          >
            {t(UI.complete, lang)}
          </button>
          <button type="button" className="journey-btn ghost" onClick={p.onGallery}>
            <Sparkles size={16} /> {tr ? 'İlham galerisini aç' : 'Open the inspiration gallery'}
          </button>
        </div>
      )}
    </>
  );
}

function MomentDoor(p: DoorViewProps & Extra & { noteField: React.ReactNode; text: string }) {
  const { lang, def, n } = p;
  const tr = lang === 'tr';
  const [choice, setChoice] = useState<FocusChoice>(() => loadFocusPref('free'));
  return (
    <>
      <div className="journey-moment">
        <DurationPicker entry="free" value={choice} onChange={setChoice} lang={lang} compact />
        <button type="button" className="journey-btn primary" onClick={() => p.onLaunchMoment(choice)}>
          {tr ? 'Sesleri seç ve başla' : 'Pick sounds & begin'}
        </button>
      </div>
      <p className="journey-fineprint">
        {tr
          ? 'Yarıda kapatırsan kapı açık kalır; istediğin zaman dönebilirsin.'
          : 'If you stop midway, the door stays open — come back anytime.'}
      </p>
      {p.noteField}
      {p.saveBlock ?? (
        <div className="journey-actions">
          <button
            type="button"
            className="journey-btn ghost"
            onClick={() => {
              const at = p.getNow();
              p.finish((b) => updateDoor(b, def, n, 'complete', at, { response: p.text }));
            }}
          >
            {tr ? 'Meditasyonsuz tamamla' : 'Complete without meditation'}
          </button>
        </div>
      )}
    </>
  );
}

function SkyDoor(p: DoorViewProps & Extra & { noteField: React.ReactNode; text: string }) {
  const { lang, def, n, board } = p;
  const tr = lang === 'tr';
  const sky = useMemo(() => {
    try {
      return computeDailySky(p.getNow());
    } catch {
      return null;
    }
    // Sky snapshot for the moment the door was opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hasProfile = Boolean(board?.astro?.birthDate);
  const sign = (id?: string) => (id && id in ZODIAC_META ? ZODIAC_META[id as keyof typeof ZODIAC_META] : null);
  return (
    <>
      {sky ? (
        <div className="journey-sky">
          <section aria-label={tr ? 'Astronomik bilgi' : 'Astronomy'}>
            <h3>{tr ? 'Gökyüzünde bugün' : 'In the sky today'}</h3>
            <ul>
              <li>
                {tr ? sky.moonPhaseNameTr : sky.moonPhaseNameEn} · %{sky.moonIlluminationPct}
              </li>
              <li>
                {tr ? 'Ay' : 'Moon'}: {sign(sky.moon.sign)?.symbol} {tr ? sign(sky.moon.sign)?.tr : sign(sky.moon.sign)?.en}
              </li>
              <li>
                {tr ? 'Güneş' : 'Sun'}: {sign(sky.sun.sign)?.symbol} {tr ? sign(sky.sun.sign)?.tr : sign(sky.sun.sign)?.en}
              </li>
            </ul>
          </section>
          <section aria-label={tr ? 'Sembolik yorum' : 'Symbolic reading'}>
            <h3>{tr ? 'Sembolik yorum' : 'Symbolic reading'}</h3>
            <p>{tr ? sky.moonEnergyTr : sky.moonEnergyEn}</p>
            <p className="journey-fineprint">
              {hasProfile && board
                ? tr
                  ? `${sign(board.astro.zodiacSign)?.tr} burcu için genel bir tema; tahmin değil, ilham.`
                  : `A general theme for ${sign(board.astro.zodiacSign)?.en}; inspiration, not prediction.`
                : tr
                ? 'Doğum bilgisi gerekmez. Bu genel bir tema; tahmin değil, ilham.'
                : 'No birth details needed. This is a general theme — inspiration, not prediction.'}
            </p>
          </section>
        </div>
      ) : (
        <p className="journey-fineprint">{tr ? 'Gökyüzü bilgisi şu an hesaplanamadı.' : 'Sky data is unavailable right now.'}</p>
      )}
      {p.noteField}
      {p.saveBlock ?? (
        <div className="journey-actions">
          <button
            type="button"
            className="journey-btn primary"
            onClick={() => {
              const at = p.getNow();
              p.finish((b) => updateDoor(b, def, n, 'complete', at, { response: p.text }));
            }}
          >
            {t(UI.complete, lang)}
          </button>
          <button type="button" className="journey-btn ghost" onClick={() => p.onTab('astrology')}>
            {tr ? 'Gökyüzü sekmesini aç' : 'Open the Sky tab'}
          </button>
        </div>
      )}
    </>
  );
}

function BeginningDoor(p: DoorViewProps & Extra) {
  const { lang, def, n, board } = p;
  const tr = lang === 'tr';
  const dreams = useMemo(() => (board ? listDreams(board.items) : []), [board]);
  const [dreamId, setDreamId] = useState<string>(dreams[0]?.id ?? '');
  const dream = dreams.find((d) => d.id === dreamId);
  const suggestion = dream ? suggestForDream(dream, lang) : emptyBoardSuggestion(lang);
  const [title, setTitle] = useState<string | null>(null);
  const rec = board ? getProgress(board, def)?.doors[String(n)] : undefined;
  const existing = rec?.createdStepId ? board?.monthlySteps.find((s) => s.id === rec.createdStepId) : undefined;
  const stepTitle = title ?? suggestion.stepTitle;
  return (
    <>
      {dreams.length > 0 && (
        <div className="journey-chips" role="radiogroup" aria-label={tr ? 'Hayalin' : 'Your dream'}>
          {dreams.map((d) => (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={d.id === dreamId}
              className={`journey-chip ${d.id === dreamId ? 'is-on' : ''}`}
              onClick={() => {
                setDreamId(d.id);
                setTitle(null);
              }}
            >
              {d.goalTitle}
            </button>
          ))}
        </div>
      )}
      <p className="journey-detail">{suggestion.detail}</p>
      {existing ? (
        <p className="journey-saved" role="status">
          <Check size={14} /> {tr ? 'Ocak planında: ' : 'In your January plan: '}
          <strong>{existing.title}</strong>
        </p>
      ) : (
        <label className="journey-field">
          <span className="journey-label">{tr ? 'Ocak 2027 için küçük adım' : 'Small step for January 2027'}</span>
          <input type="text" value={stepTitle} maxLength={140} onChange={(e) => setTitle(e.target.value)} />
        </label>
      )}
      {p.saveBlock ?? (
        <div className="journey-actions">
          {!existing && (
            <button
              type="button"
              className="journey-btn primary"
              disabled={!stepTitle.trim()}
              onClick={() => {
                const at = p.getNow();
                const id = newId('journey-step');
                p.finish((b) => addDoorPlanStep(b, def, n, id, stepTitle, suggestion.category, at, suggestion.itemId));
              }}
            >
              {tr ? 'Ocak planıma ekle' : 'Add to my January plan'}
            </button>
          )}
          {!existing && (
            <button type="button" className="journey-btn ghost" onClick={() => p.finish()}>
              {tr ? 'Plana eklemeden tamamla' : 'Complete without adding'}
            </button>
          )}
          <button type="button" className="journey-btn ghost" onClick={() => p.onTab('plan')}>
            {tr ? 'Aylık Plan' : 'Monthly Plan'}
          </button>
        </div>
      )}
    </>
  );
}

function FutureDoor(p: DoorViewProps & Extra) {
  const { lang, board } = p;
  const tr = lang === 'tr';
  const cap = board?.timeCapsule;
  const sealed = Boolean(cap?.sealedAt && !cap?.openedAt);
  return (
    <>
      {sealed ? (
        <p className="journey-detail">
          {tr
            ? `Mühürlü bir mektubun var (${cap?.unlockDate}). Ona dokunmuyoruz; içeriği burada görünmez.`
            : `You have a sealed letter (${cap?.unlockDate}). We leave it untouched; its content never appears here.`}
        </p>
      ) : (
        <p className="journey-detail">
          {tr
            ? 'Zaman Kapsülü açılır; açılış tarihi 31 Aralık 2027 olarak önerilir, istersen değiştirebilirsin.'
            : 'The Time Capsule opens with 31 Dec 2027 suggested as the unlock date — change it if you like.'}
        </p>
      )}
      {p.saveBlock ?? (
        <div className="journey-actions">
          {!sealed && (
            <button type="button" className="journey-btn primary" onClick={() => p.onTab('capsule')}>
              {tr ? 'Mektubumu yaz' : 'Write my letter'}
            </button>
          )}
          <button type="button" className={`journey-btn ${sealed ? 'primary' : 'ghost'}`} onClick={() => p.finish()}>
            {t(UI.complete, lang)}
          </button>
        </div>
      )}
    </>
  );
}

function FinaleDoor(p: DoorViewProps & Extra) {
  const { lang, def, n, board } = p;
  const tr = lang === 'tr';
  const [mantra, setMantra] = useState(board?.personalMantra ?? '');
  const [preview, setPreview] = useState<BoardItem[] | null>(null);
  const [undoItems, setUndoItems] = useState<BoardItem[] | null>(null);
  const viewed = useRef(false);
  const onFinaleViewed = p.onFinaleViewed;
  useEffect(() => {
    if (!viewed.current) {
      viewed.current = true;
      onFinaleViewed();
    }
  }, [onFinaleViewed]);
  const dims = board ? BOARD_RATIOS[board.ratioId] : null;
  const photoCount = board ? board.items.filter((i) => i.type === 'image' && !i.isSticker && !i.locked).length : 0;
  return (
    <>
      <label className="journey-field">
        <span className="journey-label">{tr ? 'Yılın cümlesi' : 'Your sentence for the year'}</span>
        <input type="text" value={mantra} maxLength={200} onChange={(e) => setMantra(e.target.value)} />
      </label>
      {p.saveBlock ?? (
        <>
          <div className="journey-actions">
            <button
              type="button"
              className="journey-btn primary"
              disabled={!mantra.trim()}
              onClick={() => {
                const at = p.getNow();
                p.finish((b) => saveDoorMantra(b, def, n, mantra, at));
              }}
            >
              {tr ? 'Cümlemi kaydet' : 'Save my sentence'}
            </button>
            <button type="button" className="journey-btn ghost" onClick={p.onExport}>
              <Download size={16} /> {tr ? 'Telefon duvar kâğıdı' : 'Phone wallpaper'}
            </button>
            <button type="button" className="journey-btn ghost" onClick={p.onReview}>
              {tr ? 'Panomu gözden geçir' : 'Review my board'}
            </button>
          </div>
          <div className="journey-links">
            <button type="button" className="journey-link" onClick={() => p.onTab('plan')}>
              {tr ? 'Aylık Plan' : 'Monthly Plan'}
            </button>
            <button type="button" className="journey-link" onClick={p.onRituals}>
              {tr ? 'Ritüeller' : 'Rituals'}
            </button>
          </div>
          {board && dims && photoCount >= 2 && (
            <details className="journey-collage">
              <summary>{tr ? 'İsteğe bağlı: fotoğrafları kolaj olarak düzenle' : 'Optional: arrange photos as a collage'}</summary>
              {!preview && !undoItems && (
                <button
                  type="button"
                  className="journey-btn ghost"
                  onClick={() =>
                    setPreview(
                      arrangeBoardImages(board.items, dims.width, dims.height, board.ratioId, 'editorial', {
                        showClockSafeZone: board.showClockSafeZone,
                      })
                    )
                  }
                >
                  {tr ? 'Önizle' : 'Preview'}
                </button>
              )}
              {preview && (
                <>
                  <svg
                    className="journey-collage-preview"
                    viewBox={`0 0 ${dims.width} ${dims.height}`}
                    role="img"
                    aria-label={tr ? 'Kolaj önizlemesi' : 'Collage preview'}
                  >
                    <rect width={dims.width} height={dims.height} fill="#f4efe7" />
                    {preview
                      .filter((i) => i.type === 'image')
                      .map((i) => (
                        <rect
                          key={i.id}
                          x={i.x}
                          y={i.y}
                          width={i.width}
                          height={i.height}
                          fill="#cdbfae"
                          stroke="#8a7763"
                          strokeWidth={3}
                          transform={`rotate(${i.rotation} ${i.x + i.width / 2} ${i.y + i.height / 2})`}
                        />
                      ))}
                  </svg>
                  <div className="journey-actions">
                    <button
                      type="button"
                      className="journey-btn primary"
                      onClick={() => {
                        const before = board.items;
                        const arranged = preview;
                        const ids = new Map(arranged.map((i) => [i.id, i]));
                        p.write((b) => ({ ...b, items: b.items.map((i) => ids.get(i.id) ?? i) }), true);
                        setUndoItems(before);
                        setPreview(null);
                      }}
                    >
                      {tr ? 'Uygula' : 'Apply'}
                    </button>
                    <button type="button" className="journey-btn ghost" onClick={() => setPreview(null)}>
                      {tr ? 'Vazgeç' : 'Cancel'}
                    </button>
                  </div>
                </>
              )}
              {undoItems && (
                <div className="journey-actions">
                  <button
                    type="button"
                    className="journey-btn ghost"
                    onClick={() => {
                      const byId = new Map(undoItems.map((i) => [i.id, i]));
                      p.write((b) => ({ ...b, items: b.items.map((i) => byId.get(i.id) ?? i) }), true);
                      setUndoItems(null);
                    }}
                  >
                    {tr ? 'Geri al' : 'Undo'}
                  </button>
                </div>
              )}
            </details>
          )}
        </>
      )}
    </>
  );
}

function SharePanel(p: {
  lang: Language;
  def: CampaignDef;
  door: number;
  completedDoors: number[];
  mantra?: string;
}) {
  const { lang, def, door } = p;
  const tr = lang === 'tr';
  const [includeMantra, setIncludeMantra] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [msg, setMsg] = useState('');
  const link = buildCampaignShareUrl(window.location.origin, def.id);
  const completedKey = p.completedDoors.join(',');

  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    const spec = buildShareCardSpec({
      lang,
      campaignName: t(JOURNEY_NAME, lang),
      door,
      doorCount: def.doorCount,
      doorTitle: t(DOOR_COPY[door - 1].title, lang),
      completedDoors: completedKey ? completedKey.split(',').map(Number) : [],
      consentedLine: p.mantra,
      includeConsentedLine: includeMantra,
    });
    void renderShareCard(spec).then((b) => {
      if (cancelled || !b) return;
      made = URL.createObjectURL(b);
      setBlob(b);
      setUrl(made);
      trackFunnelEvent('journey_share_card_created', { campaign_id: def.id, door, with_text: includeMantra ? 1 : 0 });
    });
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [lang, def, door, completedKey, includeMantra, p.mantra]);

  const filename = `mine-7-kapi-${door}.png`;
  return (
    <div className="journey-share">
      <p className="journey-fineprint">
        {tr
          ? 'Kartta cevapların, fotoğrafların, doğum bilgin veya mektubun yer almaz.'
          : 'The card never includes your answers, photos, birth details or letter.'}
      </p>
      <div className="journey-share-preview">
        {url ? <img src={url} alt={tr ? 'Paylaşım kartı önizlemesi' : 'Share card preview'} /> : <span>…</span>}
      </div>
      {p.mantra && (
        <label className="journey-check">
          <input type="checkbox" checked={includeMantra} onChange={(e) => setIncludeMantra(e.target.checked)} />
          {tr ? 'Yılın cümlemi karta ekle' : 'Add my sentence for the year'}
        </label>
      )}
      <div className="journey-actions">
        <button
          type="button"
          className="journey-btn primary"
          disabled={!blob}
          onClick={async () => {
            if (!blob) return;
            trackFunnelEvent('journey_share_initiated', { campaign_id: def.id, door, method: 'native_or_download' });
            const res = await shareOrDownloadBlob(blob, filename, t(JOURNEY_NAME, lang));
            setMsg(res === 'downloaded' ? (tr ? 'Kart indirildi.' : 'Card downloaded.') : '');
          }}
        >
          <Share2 size={16} /> {tr ? 'Paylaş' : 'Share'}
        </button>
        <button
          type="button"
          className="journey-btn ghost"
          disabled={!blob}
          onClick={() => {
            if (!blob) return;
            trackFunnelEvent('journey_share_initiated', { campaign_id: def.id, door, method: 'download' });
            triggerBlobDownload(blob, filename);
          }}
        >
          <Download size={16} /> {tr ? 'İndir' : 'Download'}
        </button>
        <button
          type="button"
          className="journey-btn ghost"
          onClick={async () => {
            trackFunnelEvent('journey_share_initiated', { campaign_id: def.id, door, method: 'copy_link' });
            try {
              await navigator.clipboard.writeText(link);
              setMsg(tr ? 'Link kopyalandı.' : 'Link copied.');
            } catch {
              setMsg(link);
            }
          }}
        >
          <Link2 size={16} /> {tr ? 'Linki kopyala' : 'Copy link'}
        </button>
      </div>
      {msg && (
        <p className="journey-saved" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}

function DoorPrintables(p: { def: CampaignDef; door: number; lang: Language; now: Date }) {
  const { def, door, lang, now } = p;
  const tr = lang === 'tr';
  const assets = useMemo(() => getDoorPrintables(def, door, now), [def, door, now]);
  const showCollection = door === def.doorCount && isCollectionUnlocked(def, now);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const baseUrl = import.meta.env.BASE_URL || '/';

  if (assets.length === 0) return null;

  const startDownload = async (
    printableId: string,
    format: PrintableDownloadFormat,
    filename: string,
    title: string,
    mimeType: string
  ) => {
    const key = `${printableId}:${format}`;
    if (busyKey === key) return;
    setBusyKey(key);
    setNotice('');
    trackFunnelEvent('journey_printable_download_initiated', {
      campaignId: def.id,
      door,
      printableId,
      format,
    });
    try {
      const url = resolvePrintableUrl(filename, baseUrl);
      const outcome = await downloadOrOpenPrintable(url, filename, title, mimeType);
      if (outcome === 'opened') {
        setNotice(tr ? 'Yeni sekmede açıldı.' : 'Opened in a new tab.');
      } else if (outcome === 'downloaded') {
        setNotice(tr ? 'İndirme başlatıldı.' : 'Download started.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section
      className="journey-printables"
      aria-labelledby={`journey-printables-heading-${door}`}
    >
      <div className="journey-printables-head">
        <h3 id={`journey-printables-heading-${door}`}>
          {tr ? 'Bugünün MINE hediyeleri' : 'Today’s MINE printables'}
        </h3>
        {!tr && (
          <p className="journey-printables-lang-note">
            Turkish (TR) · These printable PDFs &amp; images are in Turkish.
          </p>
        )}
      </div>

      <div className={`journey-printables-grid ${assets.length >= 3 ? 'is-three' : ''}`}>
        {assets.map((asset) => {
          const previewUrl = resolvePrintableUrl(asset.preview, baseUrl);
          const pdfBusy = busyKey === `${asset.id}:pdf`;
          const jpgBusy = busyKey === `${asset.id}:jpg`;
          return (
            <article key={asset.id} className="journey-printable-card">
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="journey-printable-thumb"
                aria-label={`${asset.title} (${tr ? 'önizleme' : 'preview'})`}
              >
                <img
                  src={previewUrl}
                  alt={asset.title}
                  loading="lazy"
                  decoding="async"
                />
                {asset.bonus && (
                  <span className="journey-printable-badge">Bonus</span>
                )}
              </a>
              <div className="journey-printable-meta">
                <h4 className="journey-printable-title">{asset.title}</h4>
                <div className="journey-printable-actions">
                  <button
                    type="button"
                    className="journey-btn primary journey-printable-btn"
                    disabled={pdfBusy}
                    onClick={() =>
                      void startDownload(asset.id, 'pdf', asset.pdf, asset.title, 'application/pdf')
                    }
                  >
                    <FileText size={14} /> {tr ? 'PDF indir' : 'PDF (TR)'}
                  </button>
                  <button
                    type="button"
                    className="journey-btn ghost journey-printable-btn"
                    disabled={jpgBusy}
                    onClick={() =>
                      void startDownload(asset.id, 'jpg', asset.preview, asset.title, 'image/jpeg')
                    }
                  >
                    <ImageIcon size={14} /> {tr ? 'Görseli kaydet' : 'Save image'}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {showCollection && (
        <div className="journey-collection-bar">
          <button
            type="button"
            className="journey-btn primary journey-collection-btn"
            disabled={busyKey === `${PRINTABLES_COLLECTION_ID}:collection_pdf`}
            onClick={() =>
              void startDownload(
                PRINTABLES_COLLECTION_ID,
                'collection_pdf',
                PRINTABLES_COLLECTION_FILE,
                tr ? 'MINE 2027 Printables Koleksiyonu' : 'MINE 2027 Printables Collection (TR)',
                'application/pdf'
              )
            }
          >
            <Download size={16} />
            {tr
              ? 'Tüm koleksiyonu indir (15 tasarım · PDF)'
              : 'Download full collection (15 designs · Turkish PDF)'}
          </button>
        </div>
      )}

      {notice && (
        <p className="journey-fineprint" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}

