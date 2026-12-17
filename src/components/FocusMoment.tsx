import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Pause, Play, SlidersHorizontal, Volume2, VolumeX, X } from 'lucide-react';
import type { Language, MonthlyActionStep } from '../types/board';
import { createMixer } from '../utils/focusAudio';
import { loadMix, labels, settingsKey, type Mix, type Favorite } from '../utils/atmospheres';
import { type FocusClock, focusTimeLabel, remainingTime, toggleFocus } from '../utils/focusClock';
import { trackFunnelEvent } from '../utils/telemetry';
import AtmosphereMixer from './AtmosphereMixer';
import '../styles/focus.css';

import { Context, useMoment, type Feedback, type Request } from './useMoment';
type Run = Request & {
  boardId: string;
  year: number;
  audio: ReturnType<typeof createMixer>;
  settings: ReturnType<typeof loadMix>;
  until: number;
};
export function FocusHost({
  children,
  boardId,
  year,
  lang,
  steps,
  onPlanDone,
}: {
  children: ReactNode;
  boardId: string;
  year: number;
  lang: Language;
  steps: MonthlyActionStep[];
  onPlanDone: (id: string) => void;
}) {
  const [run, setRun] = useState<Run | null>(null);
  const [mini, setMini] = useState(false);
  const [feedback, setFeedback] = useState<{ boardId: string; value: Feedback | null } | null>(null);
  const current =
    run && (run.kind === 'free' || (boardId === run.boardId && year === run.year)) ? run : null;
  if (run && !current) setRun(null);
  useEffect(() => () => run?.audio.close(), [run]);
  const setCompletedFeedback = useCallback(
    (value: Feedback | null) => setFeedback({ boardId, value }),
    [boardId],
  );
  function launch(req: Request) {
    setMini(false);
    if (current) return;
    const audio = createMixer(),
      settings = loadMix();
    const ms = req.minutes * 60000;
    // Start in the initiating click, including when resuming a saved mix on mobile.
    audio.update(settings.mix, ms);
    setRun({ ...req, boardId, year, audio, settings, until: Date.now() + ms });
    trackFunnelEvent('focus_started');
  }
  function confirm() {
    if (!current) return;
    if (current.stepId && !steps.some((s) => s.id === current.stepId && !s.completed)) return;
    if (current.kind === 'plan' && current.stepId) onPlanDone(current.stepId);
    if (
      current.kind === 'astro' &&
      current.dateIso === localDate() &&
      !steps.some((s) => s.id === current.dailyId && s.completed)
    )
      current.onComplete?.();
  }
  return (
    <Context.Provider
      value={{
        launch,
        running: !!current,
        completedFeedback: feedback?.boardId === boardId ? feedback.value : null,
        setCompletedFeedback,
      }}
    >
      {children}
      {current &&
        createPortal(
          <Session
            run={current}
            lang={lang}
            mini={mini}
            minimize={setMini}
            canConfirm={
              current.kind !== 'free' &&
              (!current.stepId || steps.some((s) => s.id === current.stepId && !s.completed)) &&
              !steps.some((s) => s.id === current.dailyId && s.completed)
            }
            dismiss={() => setRun(null)}
            onComplete={confirm}
          />,
          document.body,
        )}
    </Context.Provider>
  );
}

function localDate() {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function FocusMoment(
  props: Omit<Request, 'minutes'> & { lang: Language; minutes?: number; onLaunch?: () => void },
) {
  const { launch, running } = useMoment();
  const [duration, setDuration] = useState(10);
  const tr = props.lang === 'tr',
    free = props.kind === 'free';
  const minutes = props.minutes ?? duration;
  return (
    <div className={'mine-focus-entry' + (free ? ' free-session' : '')}>
      {free && <strong>{tr ? 'Kendine Bir An' : 'A Moment for You'}</strong>}
      {!props.minutes && !running && (
        <div role="group" aria-label={tr ? 'Odak süresi' : 'Focus duration'}>
          {(free ? [5, 10, 15, 20, 25, 30, 45, 60] : [5, 10, 15]).map((n) => (
            <button type="button" key={n} onClick={() => setDuration(n)} aria-pressed={n === minutes}>
              {n} {tr ? 'dk' : 'min'}
            </button>
          ))}
        </div>
      )}
      <button
        id={free ? 'btn-free-focus' : 'btn-start-focus'}
        type="button"
        onClick={() => {
          launch({ ...props, minutes });
          props.onLaunch?.();
        }}
      >
        <Play size={14} fill="currentColor" />
        {running
          ? tr
            ? 'Sayaca dön'
            : 'Return to timer'
          : tr
            ? minutes + ' dakika odaklan'
            : 'Focus for ' + minutes + ' minutes'}
      </button>
    </div>
  );
}

function Session({
  run,
  lang,
  mini,
  minimize,
  canConfirm,
  dismiss,
  onComplete,
}: {
  run: Run;
  lang: Language;
  mini: boolean;
  minimize: (v: boolean) => void;
  canConfirm: boolean;
  dismiss: () => void;
  onComplete: () => void;
}) {
  const { title, image, minutes, audio, settings } = run;
  const tr = lang === 'tr';
  const total = minutes * 60000;
  const clock = useRef<FocusClock>({ until: run.until, remaining: total });
  const [left, setLeft] = useState(total);
  const [paused, setPaused] = useState(false);
  const [mix, setMix] = useState(settings.mix);
  const [favorites, setFavorites] = useState(settings.favorites);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const finished = useRef(false);
  const done = left === 0;
  const linked = canConfirm && (!run.dateIso || run.dateIso === localDate());
  useEffect(() => {
    audio.onError((key) =>
      setError(
        (key ? labels[key][tr ? 0 : 1] + ' · ' : '') +
          (tr ? 'Ses açılamadı. Sayaç devam ediyor.' : 'Audio unavailable. Timer still running.'),
      ),
    );
  }, [audio, tr]);
  useEffect(() => {
    const el = dialog.current!;
    if (!mini) el.showModal();
    return () => el.close();
  }, [mini]);
  const sync = useCallback(() => {
    const ms = remainingTime(clock.current, Date.now());
    setLeft(ms);
    if (ms === 0 && !finished.current) {
      finished.current = true;
      audio.close(true);
      setSheet(false);
      trackFunnelEvent('focus_completed');
    }
    return ms;
  }, [audio]);
  useEffect(() => {
    if (paused || done) return;
    const id = window.setInterval(sync, 250);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, [paused, done, sync]);
  function persist(value: Mix, list: Favorite[]) {
    try {
      localStorage.setItem(settingsKey, JSON.stringify({ mix: value, favorites: list }));
    } catch {
      setError(tr ? 'Ayarlar bu cihaza kaydedilemedi.' : 'Could not save settings on this device.');
    }
  }
  function change(value: Mix) {
    setError('');
    setMix(value);
    audio.update(value, paused ? 0 : sync());
    persist(value, favorites);
  }
  function pauseOrResume() {
    if (!sync()) return;
    clock.current = toggleFocus(clock.current, Date.now());
    const stopped = clock.current.until == null;
    setPaused(stopped);
    audio.update(mix, stopped ? 0 : clock.current.remaining);
  }
  function leave() {
    if (sync() > 0) trackFunnelEvent('focus_abandoned');
    dismiss();
  }
  const label = tr ? 'Kendine Bir An' : 'A Moment for You';
  const pauseLabel = paused ? (tr ? 'Devam et' : 'Resume') : tr ? 'Duraklat' : 'Pause';
  const count = Object.keys(mix.layers).length;
  return (
    <>
      {mini && (
        <aside className="moment-mini" aria-label={label}>
          {!done && (
            <button aria-label={pauseLabel} onClick={pauseOrResume}>
              {paused ? <Play size={16} /> : <Pause size={16} />}
            </button>
          )}
          <button aria-label={tr ? 'Sayacı aç' : 'Open timer'} onClick={() => minimize(false)}>
            {done ? (
              <>
                <Check size={15} />
                {tr ? 'Süre doldu' : 'Time’s up'}
              </>
            ) : (
              focusTimeLabel(left)
            )}
          </button>
        </aside>
      )}
      <dialog
        className="mine-moment"
        ref={dialog}
        aria-label={label}
        onCancel={(e) => {
          e.preventDefault();
          if (sheet) setSheet(false);
          else leave();
        }}
      >
        {image && <img className="moment-image" alt="" src={image} />}
        <div className="moment-content">
          <header>
            <span>MINE</span>
            <div>
              <button type="button" onClick={() => minimize(true)} aria-label={tr ? 'Küçült' : 'Minimize'}>
                <ChevronDown size={21} />
              </button>
              <button type="button" onClick={leave} aria-label={tr ? 'Kapat' : 'Close'}>
                <X size={20} />
              </button>
            </div>
          </header>
          <div className="moment-main">
            <div className="moment-eyebrow">✦　{label}　✦</div>
            <div className={'moment-ring' + (paused || done ? ' motion-off' : '')}>
              <svg viewBox="0 0 240 240" aria-hidden="true">
                <circle cx="120" cy="120" r="117" fill="none" stroke="#f9e6bd38" />
                <circle
                  cx="120"
                  cy="120"
                  r="117"
                  fill="none"
                  stroke="#f9e6bd"
                  strokeWidth="2"
                  pathLength="1"
                  strokeDasharray="1"
                  strokeDashoffset={1 - left / total}
                  transform="rotate(-90 120 120)"
                />
              </svg>
              {done ? (
                <Check size={64} strokeWidth={1.2} />
              ) : (
                <span role="timer">{focusTimeLabel(left)}</span>
              )}
            </div>
            <h2 aria-live="polite">
              {done
                ? tr
                  ? 'Bugün hayaline biraz daha yaklaştın.'
                  : 'A little closer to your dream.'
                : paused
                  ? tr
                    ? 'Mola verdin.'
                    : 'On pause.'
                  : title}
            </h2>
            {done && (
              <p>
                {tr
                  ? 'Kendine ayırdığın bu zaman çok değerli.'
                  : 'This time you made for yourself matters.'}
              </p>
            )}
          </div>

          {done ? (
            <footer>
              {linked && (
                <button
                  type="button"
                  className="moment-primary"
                  onClick={() => {
                    onComplete();
                    dismiss();
                  }}
                >
                  <Check size={17} />
                  {tr ? 'Bu Adımı Tamamladım' : 'Mark Step Done'}
                </button>
              )}
              <button type="button" className={linked ? '' : 'moment-primary'} onClick={dismiss}>
                {linked ? (tr ? 'Şimdilik kapat' : 'Close for now') : tr ? 'Bitir' : 'Finish'}
              </button>
            </footer>
          ) : (
            <footer>
              <div className="moment-sounds">
                <button id="moment-mixer" onClick={() => setSheet(true)}>
                  <SlidersHorizontal size={17} />
                  {tr ? 'Atmosferini seç' : 'Choose your atmosphere'}
                  {count > 0 ? ' · ' + count : ''}
                </button>
                {count > 0 && (
                  <button
                    aria-label={tr ? 'Sessiz' : 'Mute'}
                    aria-pressed={mix.muted}
                    onClick={() => change({ ...mix, muted: !mix.muted })}
                  >
                    {mix.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                  </button>
                )}
              </div>
              {error && <p role="status">{error}</p>}
              <button type="button" className="moment-primary" onClick={pauseOrResume}>
                {paused ? <Play size={17} /> : <Pause size={17} />}
                {pauseLabel}
              </button>
              <button type="button" onClick={leave}>
                {tr ? 'Odağı bitir' : 'End session'}
              </button>
            </footer>
          )}
        </div>
        {sheet && (
          <AtmosphereMixer
            tr={tr}
            mix={mix}
            change={change}
            paused={paused}
            error={error}
            dismiss={() => setSheet(false)}
            favorites={favorites}
            save={(list) => {
              setFavorites(list);
              persist(mix, list);
            }}
          />
        )}
      </dialog>
    </>
  );
}
