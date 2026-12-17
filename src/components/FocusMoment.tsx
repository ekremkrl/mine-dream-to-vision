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
  useEffect(() => {
    if (run && !current) {
      run.audio.close();
      queueMicrotask(() => {
        setRun((prev) => (prev === run ? null : prev));
        setMini(false);
      });
    }
  }, [run, current]);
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
  function confirm(): { saved: boolean; reason?: 'day_changed' | 'already_done' } {
    if (!current) return { saved: false };
    if (current.kind !== 'free' && (boardId !== current.boardId || year !== current.year)) {
      return { saved: false };
    }
    if (current.stepId && !steps.some((s) => s.id === current.stepId && !s.completed)) {
      return { saved: false, reason: 'already_done' };
    }
    if (current.kind === 'plan' && current.stepId) {
      onPlanDone(current.stepId);
      return { saved: true };
    }
    if (current.kind === 'astro') {
      if (current.dateIso && current.dateIso !== localDate()) {
        return { saved: false, reason: 'day_changed' };
      }
      if (steps.some((s) => s.id === current.dailyId && s.completed)) {
        return { saved: false, reason: 'already_done' };
      }
      if (current.onComplete?.(lang) === false) return {saved:false,reason:'already_done'};
      return { saved: true };
    }
    return { saved: false };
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

function localDate(now: Date = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

export function FocusMoment(
  props: Omit<Request, 'minutes'> & { lang: Language; minutes?: number; onMinutes?: (n:number)=>void; onLaunch?: () => void },
) {
  const { launch, running } = useMoment();
  const [duration, setDuration] = useState(10);
  const tr = props.lang === 'tr',
    free = props.kind === 'free';
  const minutes = props.minutes ?? duration;
  return (
    <div className={'mine-focus-entry' + (free ? ' free-session' : '')}>
      {free && <strong>{tr ? 'Kendine Bir An' : 'A Moment for You'}</strong>}
      {(!props.minutes || props.onMinutes) && !running && (
        <div role="group" aria-label={tr ? 'Odak süresi' : 'Focus duration'}>
          {(free ? [5, 10, 15, 20, 25, 30, 45, 60] : [5, 10, 15]).map((n) => (
            <button type="button" key={n} onClick={() => props.onMinutes ? props.onMinutes(n) : setDuration(n)} aria-pressed={n === minutes}>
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
  onComplete: () => { saved: boolean; reason?: 'day_changed' | 'already_done' };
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
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [todayIso, setTodayIso] = useState(() => localDate());
  const [sheet, setSheet] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const finished = useRef(false);
  const mixRef = useRef(mix);
  const pausedRef = useRef(paused);
  useEffect(() => {
    mixRef.current = mix;
  }, [mix]);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const done = left === 0;
  const dayChanged = Boolean(run.kind === 'astro' && run.dateIso && run.dateIso !== todayIso);
  const linked = canConfirm && !dayChanged;

  useEffect(() => {
    audio.onError((key) =>
      setError(
        (key ? labels[key][tr ? 0 : 1] + ' · ' : '') +
          (tr ? 'Ses açılamadı. Sayaç devam ediyor.' : 'Audio unavailable. Timer still running.'),
      ),
    );
    audio.onBlocked((blocked) => setAudioBlocked(blocked));
  }, [audio, tr]);
  useEffect(() => {
    const el = dialog.current!;
    if (!mini && !el.open) el.showModal();
    return () => {
      if (el.open) el.close();
    };
  }, [mini]);
  const sync = useCallback(() => {
    const ms = remainingTime(clock.current, Date.now());
    setLeft(ms);
    const nowDate = localDate();
    setTodayIso((prev) => (prev === nowDate ? prev : nowDate));
    if (ms === 0 && !finished.current) {
      finished.current = true;
      setAudioBlocked(false);
      audio.close(true);
      setSheet(false);
      trackFunnelEvent('focus_completed');
    }
    return ms;
  }, [audio]);

  const handleForegroundReturn = useCallback(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const ms = sync();
    if (pausedRef.current || finished.current || ms <= 0) return;
    const curMix = mixRef.current;
    const hasAudio = !curMix.muted && curMix.volume > 0 && Object.keys(curMix.layers).length > 0;
    if (!hasAudio) return;
    void audio.resume(ms).then((ok) => {
      if (!ok && !finished.current && !pausedRef.current) setAudioBlocked(true);
    });
  }, [audio, sync]);

  useEffect(() => {
    document.addEventListener('visibilitychange', handleForegroundReturn);
    window.addEventListener('pageshow', handleForegroundReturn);
    if (paused || done) {
      // Even when done or paused, periodically check if calendar day rolled over past midnight
      const dayCheckId = window.setInterval(() => {
        const nowDate = localDate();
        setTodayIso((prev) => (prev === nowDate ? prev : nowDate));
      }, 30000);
      return () => {
        clearInterval(dayCheckId);
        document.removeEventListener('visibilitychange', handleForegroundReturn);
        window.removeEventListener('pageshow', handleForegroundReturn);
      };
    }
    const id = window.setInterval(sync, 250);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', handleForegroundReturn);
      window.removeEventListener('pageshow', handleForegroundReturn);
    };
  }, [paused, done, sync, handleForegroundReturn]);

  function persist(value: Mix, list: Favorite[]) {
    try {
      localStorage.setItem(settingsKey, JSON.stringify({ mix: value, favorites: list }));
    } catch {
      setError(tr ? 'Ayarlar bu cihaza kaydedilemedi.' : 'Could not save settings on this device.');
    }
  }
  function change(value: Mix) {
    setError('');
    setAudioBlocked(false);
    setMix(value);
    audio.update(value, paused ? 0 : sync());
    persist(value, favorites);
  }
  function resumeAudioNow() {
    const ms = sync();
    if (paused || finished.current || ms <= 0) return;
    setError('');
    audio.update(mix, ms);
    void audio.resume(ms).then((ok) => {
      setAudioBlocked(!ok);
    });
  }
  function pauseOrResume() {
    if (!sync()) return;
    clock.current = toggleFocus(clock.current, Date.now());
    const stopped = clock.current.until == null;
    setPaused(stopped);
    if (stopped) setAudioBlocked(false);
    audio.update(mix, stopped ? 0 : clock.current.remaining);
  }
  function leave() {
    if (sync() > 0) trackFunnelEvent('focus_abandoned');
    dismiss();
  }
  const label = tr ? 'Kendine Bir An' : 'A Moment for You';
  const pauseLabel = paused ? (tr ? 'Devam et' : 'Resume') : tr ? 'Duraklat' : 'Pause';
  const count = Object.keys(mix.layers).length;
  const showResumeAudio = audioBlocked && !paused && !done && !mix.muted && mix.volume > 0 && count > 0;
  return (
    <>
      {mini && (
        <aside className="moment-mini" aria-label={label}>
          {!done && (
            <button type="button" aria-label={pauseLabel} onClick={pauseOrResume}>
              {paused ? <Play size={16} /> : <Pause size={16} />}
            </button>
          )}
          {showResumeAudio && (
            <button
              type="button"
              className="moment-mini-audio"
              onClick={resumeAudioNow}
              aria-label={tr ? 'Sesi sürdür' : 'Resume audio'}
            >
              <Volume2 size={15} />
              <span>{tr ? 'Sesi sürdür' : 'Resume audio'}</span>
            </button>
          )}
          <button type="button" aria-label={tr ? 'Sayacı aç' : 'Open timer'} onClick={() => minimize(false)}>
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
            {done && dayChanged && canConfirm && (
              <p className="moment-day-notice" role="status">
                {tr
                  ? 'Gün değiştiği için bu astroloji adımı bugünün planına eklenemedi. Yeni günün adımını Astroloji sekmesinde görebilirsin.'
                  : 'The day rolled over, so this astrology step was not added to today’s plan. Check Astrology for today’s step.'}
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
                    const result = onComplete();
                    if (result.reason === 'day_changed') {
                      setTodayIso(localDate());
                      return;
                    }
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
                <button type="button" id="moment-mixer" onClick={() => setSheet(true)}>
                  <SlidersHorizontal size={17} />
                  {tr ? 'Atmosferini seç' : 'Choose your atmosphere'}
                  {count > 0 ? ' · ' + count : ''}
                </button>
                {count > 0 && (
                  <button
                    type="button"
                    aria-label={tr ? 'Sessiz' : 'Mute'}
                    aria-pressed={mix.muted}
                    onClick={() => change({ ...mix, muted: !mix.muted })}
                  >
                    {mix.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                  </button>
                )}
              </div>
              {showResumeAudio && (
                <button
                  id="btn-resume-audio"
                  type="button"
                  className="moment-resume-audio"
                  onClick={resumeAudioNow}
                >
                  <Volume2 size={15} />
                  {tr ? 'Sesi sürdür' : 'Resume audio'}
                </button>
              )}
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
