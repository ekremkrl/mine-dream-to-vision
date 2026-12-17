import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Pause, Play, Plus, SlidersHorizontal, Volume2, VolumeX, X } from 'lucide-react';
import type { Language, MonthlyActionStep } from '../types/board';
import { createMixer } from '../utils/focusAudio';
import { loadMix, labels, settingsKey, type Mix, type Favorite } from '../utils/atmospheres';
import {
  MAX_FOCUS_MINUTES,
  createOpenClock,
  createTimedClock,
  elapsedTime,
  extendClock,
  focusTimeLabel,
  formatFocusStartLabel,
  isValidMinutes,
  remainingTime,
  toggleFocus,
  type FocusClock,
} from '../utils/focusClock';
import { loadFocusPref, saveFocusPref, type FocusChoice } from '../utils/focusPrefs';
import { trackFunnelEvent } from '../utils/telemetry';
import AtmosphereMixer from './AtmosphereMixer';
import { DurationPicker } from './DurationPicker';
import '../styles/focus.css';

import { Context, useMoment, type Feedback, type OpenRequest, type Request, type TimedRequest } from './useMoment';

type RunBase = {
  sessionId: string;
  boardId: string;
  year: number;
  startedAt: number;
  audio: ReturnType<typeof createMixer>;
  settings: ReturnType<typeof loadMix>;
};

type TimedRun = RunBase & TimedRequest & { mode: 'timed'; minutes: number };
type OpenRun = RunBase & OpenRequest & { mode: 'open' };
type Run = TimedRun | OpenRun;

let nextSessionSeq = 1;

function localDate(now: Date = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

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

  const setCompletedFeedback = useCallback(
    (value: Feedback | null) => setFeedback({ boardId, value }),
    [boardId],
  );

  const openTimer = useCallback(() => {
    setMini(false);
  }, []);

  function launch(req: Request) {
    setMini(false);
    if (current) return;

    const isOpen = req.mode === 'open';
    if (isOpen) {
      if (req.kind !== 'free') return;
    } else {
      if (!isValidMinutes(req.minutes)) return;
    }

    const audio = createMixer();
    const settings = loadMix();
    const now = Date.now();
    const ms = isOpen ? null : req.minutes * 60000;
    // Start in the initiating click, including when resuming a saved mix on mobile.
    audio.update(settings.mix, ms);
    const sessionId = `mine-focus-${now}-${nextSessionSeq++}`;

    if (isOpen) {
      setRun({
        ...req,
        mode: 'open',
        sessionId,
        boardId,
        year,
        startedAt: now,
        audio,
        settings,
      });
    } else {
      setRun({
        ...req,
        mode: 'timed',
        minutes: req.minutes,
        sessionId,
        boardId,
        year,
        startedAt: now,
        audio,
        settings,
      });
    }
    trackFunnelEvent('focus_started');
  }

  function confirm(): { saved: boolean; reason?: 'day_changed' | 'already_done' } {
    if (!current) return { saved: false };
    if (current.mode === 'open' || current.kind === 'free') return { saved: false };
    if (boardId !== current.boardId || year !== current.year) {
      return { saved: false };
    }
    if (current.stepId && !steps.some((s) => s.id === current.stepId && !s.completed)) {
      return { saved: false, reason: 'already_done' };
    }
    if (current.kind === 'plan' && current.stepId) {
      if (current.partialNote) return { saved: false };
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
      if (current.onComplete?.(lang) === false) return { saved: false, reason: 'already_done' };
      return { saved: true };
    }
    return { saved: false };
  }

  const canConfirm = Boolean(
    current &&
      current.mode === 'timed' &&
      current.kind !== 'free' &&
      !(current.kind === 'plan' && current.partialNote) &&
      (!current.stepId || steps.some((s) => s.id === current.stepId && !s.completed)) &&
      !steps.some((s) => s.id === current.dailyId && s.completed),
  );

  return (
    <Context.Provider
      value={{
        launch,
        running: !!current,
        openTimer,
        completedFeedback: feedback?.boardId === boardId ? feedback.value : null,
        setCompletedFeedback,
      }}
    >
      {children}
      {current &&
        createPortal(
          <Session
            key={current.sessionId}
            run={current}
            lang={lang}
            mini={mini}
            minimize={setMini}
            canConfirm={canConfirm}
            dismiss={() => setRun(null)}
            onComplete={confirm}
          />,
          document.body,
        )}
    </Context.Provider>
  );
}

export function FocusMoment(
  props: Omit<TimedRequest, 'minutes' | 'mode'> & {
    lang: Language;
    minutes?: number;
    onMinutes?: (n: number) => void;
    onLaunch?: () => void;
  },
) {
  const { launch, running, openTimer } = useMoment();
  const free = props.kind === 'free';
  const [choice, setChoice] = useState<FocusChoice>(() =>
    free
      ? loadFocusPref('free')
      : { mode: 'timed', minutes: isValidMinutes(props.minutes) ? props.minutes : 10 },
  );
  const tr = props.lang === 'tr';

  const activeChoice: FocusChoice = free
    ? choice
    : { mode: 'timed', minutes: isValidMinutes(props.minutes) ? props.minutes : 10 };

  function handleChoiceChange(next: FocusChoice) {
    if (free) {
      setChoice(next);
      saveFocusPref('free', next);
    } else if (next.mode === 'timed') {
      if (props.onMinutes) props.onMinutes(next.minutes);
      else setChoice(next);
    }
  }

  function handleStart() {
    if (running) {
      openTimer();
      props.onLaunch?.();
      return;
    }
    if (free && activeChoice.mode === 'open') {
      launch({
        kind: 'free',
        mode: 'open',
        title: props.title,
        image: props.image,
      });
    } else {
      const mins = activeChoice.mode === 'timed' ? activeChoice.minutes : 10;
      if (!isValidMinutes(mins)) return;
      launch({
        kind: props.kind,
        mode: 'timed',
        minutes: mins,
        title: props.title,
        image: props.image,
        itemId: props.itemId,
        stepId: props.stepId,
        actionId: props.actionId,
        stepMode: props.stepMode,
        contentStamp: props.contentStamp,
        partialNote: props.partialNote,
        fullStepTitle: props.fullStepTitle,
        onComplete: props.onComplete,
        onReturnToPlan: props.onReturnToPlan,
        dateIso: props.dateIso,
        dailyId: props.dailyId,
      });
    }
    props.onLaunch?.();
  }

  const startLabel = running
    ? tr
      ? 'Sayaca dön'
      : 'Back to timer'
    : activeChoice.mode === 'open'
      ? tr
        ? 'Süresiz başlat'
        : 'Start without a time limit'
      : formatFocusStartLabel(activeChoice.minutes, props.lang);

  return (
    <div className={'mine-focus-entry' + (free ? ' free-session' : '')}>
      {free && <strong>{tr ? 'Kendine Bir An' : 'A Moment for You'}</strong>}
      {(!props.minutes || props.onMinutes || free) && !running && (
        <DurationPicker
          entry={free ? 'free' : 'astro'}
          value={activeChoice}
          onChange={handleChoiceChange}
          lang={props.lang}
        />
      )}
      <button
        id={free ? 'btn-free-focus' : 'btn-start-focus'}
        type="button"
        className="mine-focus-start-btn"
        onClick={handleStart}
      >
        <Play size={14} fill="currentColor" />
        {startLabel}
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
  const { title, image, settings } = run;
  const isOpen = run.mode === 'open';
  const tr = lang === 'tr';

  const audioRef = useRef<ReturnType<typeof createMixer>>(run.audio);
  const [audioRev, setAudioRev] = useState(0);

  const clock = useRef<FocusClock>(
    isOpen ? createOpenClock(run.startedAt) : createTimedClock(run.minutes, run.startedAt),
  );
  const [displayMs, setDisplayMs] = useState(() =>
    isOpen ? 0 : run.minutes * 60000,
  );
  const [totalMs, setTotalMs] = useState(() => (isOpen ? 0 : run.minutes * 60000));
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

  // Close active mixer only when the Session unmounts (never mid-session on ticks).
  useEffect(() => {
    return () => {
      audioRef.current.close();
    };
  }, []);

  const done = !isOpen && displayMs === 0;
  const dayChanged = Boolean(run.kind === 'astro' && run.dateIso && run.dateIso !== todayIso);
  const linked = canConfirm && !dayChanged;

  useEffect(() => {
    const activeAudio = audioRef.current;
    activeAudio.onError((key) =>
      setError(
        (key ? labels[key][tr ? 0 : 1] + ' · ' : '') +
          (tr ? 'Ses açılamadı. Sayaç devam ediyor.' : 'Audio unavailable. Timer still running.'),
      ),
    );
    activeAudio.onBlocked((blocked) => setAudioBlocked(blocked));
  }, [audioRev, tr]);

  useEffect(() => {
    const el = dialog.current!;
    if (!mini && !el.open) el.showModal();
    return () => {
      if (el.open) el.close();
    };
  }, [mini]);

  const sync = useCallback(() => {
    const now = Date.now();
    const nowDate = localDate(new Date(now));
    setTodayIso((prev) => (prev === nowDate ? prev : nowDate));

    if (clock.current.mode === 'open') {
      const elapsed = elapsedTime(clock.current, now);
      setDisplayMs(elapsed);
      return null;
    }
    const ms = remainingTime(clock.current, now);
    setDisplayMs(ms);
    if (ms === 0 && !finished.current) {
      finished.current = true;
      setAudioBlocked(false);
      audioRef.current.close(true);
      setSheet(false);
      trackFunnelEvent('focus_completed');
    }
    return ms;
  }, []);

  const handleForegroundReturn = useCallback(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const ms = sync();
    if (pausedRef.current || finished.current) return;
    if (ms !== null && ms <= 0) return;
    const curMix = mixRef.current;
    const hasAudio = !curMix.muted && curMix.volume > 0 && Object.keys(curMix.layers).length > 0;
    if (!hasAudio) return;
    void audioRef.current.resume(ms).then((ok) => {
      if (!ok && !finished.current && !pausedRef.current) setAudioBlocked(true);
    });
  }, [sync]);

  useEffect(() => {
    document.addEventListener('visibilitychange', handleForegroundReturn);
    window.addEventListener('pageshow', handleForegroundReturn);
    if (paused || done) {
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
    const ms = sync();
    audioRef.current.update(value, paused ? 0 : ms);
    persist(value, favorites);
  }

  function resumeAudioNow() {
    const ms = sync();
    if (paused || finished.current) return;
    if (ms !== null && ms <= 0) return;
    setError('');
    audioRef.current.update(mix, ms);
    void audioRef.current.resume(ms).then((ok) => {
      setAudioBlocked(!ok);
    });
  }

  function pauseOrResume() {
    const now = Date.now();
    if (clock.current.mode === 'timed') {
      const rem = remainingTime(clock.current, now);
      if (rem <= 0) {
        sync();
        return;
      }
      clock.current = toggleFocus(clock.current, now);
      const stopped = clock.current.until == null;
      setPaused(stopped);
      if (stopped) setAudioBlocked(false);
      audioRef.current.update(mix, stopped ? 0 : clock.current.remaining);
      setDisplayMs(clock.current.remaining);
    } else {
      clock.current = toggleFocus(clock.current, now);
      const stopped = clock.current.startedAt == null;
      setPaused(stopped);
      if (stopped) setAudioBlocked(false);
      audioRef.current.update(mix, stopped ? 0 : null);
      setDisplayMs(elapsedTime(clock.current, now));
    }
  }

  function extendSession(extraMinutes: number, fromFinished = false) {
    if (clock.current.mode !== 'timed') return;
    const now = Date.now();
    const next = extendClock(clock.current, extraMinutes, now, fromFinished);
    if (!next) return;
    clock.current = next;
    setTotalMs(next.totalMs);
    setDisplayMs(next.remaining);

    if (fromFinished) {
      // Previous mixer was closed after chime; create a fresh mixer inside this explicit user gesture.
      finished.current = false;
      setPaused(false);
      setError('');
      setAudioBlocked(false);
      const freshAudio = createMixer();
      audioRef.current = freshAudio;
      setAudioRev((r) => r + 1);
      freshAudio.update(mix, next.remaining);
    } else if (!paused) {
      // Seamlessly move end fade without re-fetching or interrupting active voices.
      audioRef.current.setDuration(next.remaining);
    }
  }

  function leave() {
    if (clock.current.mode === 'timed') {
      const ms = sync();
      if (ms !== null && ms > 0) trackFunnelEvent('focus_abandoned');
    }
    audioRef.current.close();
    dismiss();
  }

  const label = tr ? 'Kendine Bir An' : 'A Moment for You';
  const pauseLabel = paused ? (tr ? 'Devam et' : 'Resume') : tr ? 'Duraklat' : 'Pause';
  const count = Object.keys(mix.layers).length;
  const showResumeAudio = audioBlocked && !paused && !done && !mix.muted && mix.volume > 0 && count > 0;
  const canAdd5 = !isOpen && totalMs + 5 * 60000 <= MAX_FOCUS_MINUTES * 60000;
  const canAdd10 = !isOpen && totalMs + 10 * 60000 <= MAX_FOCUS_MINUTES * 60000;
  const ringProgress =
    !isOpen && totalMs > 0 ? Math.max(0, Math.min(1, (totalMs - displayMs) / totalMs)) : 0;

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
              focusTimeLabel(displayMs, isOpen ? 'open' : 'timed')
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
            {isOpen ? (
              <div className={'moment-open-clock' + (paused ? ' motion-off' : '')}>
                <span className="moment-open-label">
                  {tr ? 'Geçen süre' : 'Elapsed time'}
                </span>
                <span className="moment-open-digits" role="timer" aria-live="off">
                  {focusTimeLabel(displayMs, 'open')}
                </span>
                <span className="moment-open-status">
                  {paused
                    ? tr
                      ? 'Duraklatıldı'
                      : 'Paused'
                    : tr
                      ? 'Süresiz oturum'
                      : 'Open-ended session'}
                </span>
              </div>
            ) : (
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
                    strokeDashoffset={ringProgress}
                    transform="rotate(-90 120 120)"
                  />
                </svg>
                {done ? (
                  <Check size={64} strokeWidth={1.2} />
                ) : (
                  <span role="timer" aria-live="off">
                    {focusTimeLabel(displayMs, 'timed')}
                  </span>
                )}
              </div>
            )}

            <h2>
              {done
                ? linked
                  ? tr
                    ? 'Süre doldu. Bu adımı tamamladın mı?'
                    : 'Time’s up. Did you finish this step?'
                  : tr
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

            {run.partialNote && (
              <p className="moment-partial-notice" role="status">
                {tr
                  ? 'Bu çalışma ana adımı tamamlamaz.'
                  : 'This session leaves the larger step open.'}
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
                  {tr ? 'Bu adımı tamamladım' : 'Mark step done'}
                </button>
              )}
              {run.kind === 'plan' && run.partialNote && run.onReturnToPlan && (
                <button
                  type="button"
                  className="moment-primary"
                  onClick={() => {
                    dismiss();
                    run.onReturnToPlan?.();
                  }}
                >
                  {tr ? 'Aylık Plan’a dön' : 'Return to Monthly Plan'}
                </button>
              )}
              {canAdd5 && (
                <button
                  type="button"
                  id="btn-moment-add-5-done"
                  className="moment-extend-done"
                  onClick={() => extendSession(5, true)}
                >
                  <Plus size={15} />
                  {tr ? '5 dk daha' : '5 more minutes'}
                </button>
              )}
              <button
                type="button"
                className={linked || (run.kind === 'plan' && run.partialNote) ? '' : 'moment-primary'}
                onClick={dismiss}
              >
                {linked || (run.kind === 'plan' && run.partialNote)
                  ? tr
                    ? 'Şimdilik kapat'
                    : 'Close for now'
                  : tr
                    ? 'Bitir'
                    : 'Finish'}
              </button>
            </footer>
          ) : (
            <footer>
              {!isOpen && (
                <div className="moment-extend-row" role="group" aria-label={tr ? 'Süre uzat' : 'Extend time'}>
                  <button
                    type="button"
                    id="btn-moment-add-5"
                    disabled={!canAdd5}
                    onClick={() => extendSession(5, false)}
                  >
                    +5 {tr ? 'dk' : 'min'}
                  </button>
                  <button
                    type="button"
                    id="btn-moment-add-10"
                    disabled={!canAdd10}
                    onClick={() => extendSession(10, false)}
                  >
                    +10 {tr ? 'dk' : 'min'}
                  </button>
                </div>
              )}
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
              {count === 0 && (
                <small className="moment-sound-off-hint">
                  {tr ? 'Ses kapalı · İstersen atmosfer seç' : 'Sound off · Choose an atmosphere if you’d like'}
                </small>
              )}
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
              <small className="moment-bg-hint">
                {tr
                  ? 'Arka planda veya ekran kilitliyken işletim sistemi sesi durdurabilir.'
                  : 'Your device may pause audio in the background or while locked.'}
              </small>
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
