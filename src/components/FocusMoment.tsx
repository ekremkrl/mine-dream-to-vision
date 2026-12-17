import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CloudRain, Pause, Play, VolumeX, Waves, X } from 'lucide-react';
import type { Language } from '../types/board';
import { createAmbience, type Ambience } from '../utils/focusAudio';
import { type FocusClock, focusTimeLabel, remainingTime, toggleFocus } from '../utils/focusClock';
import { trackFunnelEvent } from '../utils/telemetry';
import '../styles/focus.css';

interface Props {
  lang: Language;
  minutes?: 5 | 10 | 15;
  image?: string;
  title: string;
  onComplete: () => void;
}

const sounds = [
  ['quiet', VolumeX, 'Sessiz', 'Quiet'],
  ['sea', Waves, 'Dalga', 'Waves'],
  ['rain', CloudRain, 'Yağmur', 'Rain'],
] as const;

export function FocusMoment(props: Props) {
  const [duration, setDuration] = useState(props.minutes ?? 10);
  const [open, setOpen] = useState(false);
  const tr = props.lang === 'tr';
  const minutes = props.minutes ?? duration;
  return <div className="mine-focus-entry">
    {!props.minutes && <div role="group" aria-label={tr ? 'Odak süresi' : 'Focus duration'}>
      {([5,10,15] as const).map(n =>
        <button type="button" key={n} onClick={() => setDuration(n)} aria-pressed={n === minutes}>
          {n} {tr ? 'dk' : 'min'}
        </button>
      )}
    </div>}
    <button id="btn-start-focus" type="button" onClick={() => {
      trackFunnelEvent('focus_started');
      setOpen(true);
    }}>
      <Play size={14} fill="currentColor"/>
      {tr ? `${minutes} dakika odaklan` : `Focus for ${minutes} minutes`}
    </button>
    {open && createPortal(<Session {...props} minutes={minutes} dismiss={() => setOpen(false)} />, document.body)}
  </div>;
}

function Session({lang, title, image, minutes, dismiss, onComplete}: Props & {
  minutes: number;
  dismiss: () => void;
}) {
  const tr = lang === 'tr';
  const total = minutes * 60000;
  const [initial] = useState<FocusClock>(() => ({until: Date.now() + total, remaining:total}));
  const clock = useRef(initial);
  const [left, setLeft] = useState(total);
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useState<Ambience>('quiet');
  const [unavailable, setUnavailable] = useState(false);
  const stop = useRef<ReturnType<typeof createAmbience> | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const finished = useRef(false);
  const done = left === 0;

  function sync() {
    const ms = remainingTime(clock.current,Date.now());
    setLeft(ms);
    if (ms === 0 && !finished.current) {
      finished.current = true;
      stop.current?.(true);
      stop.current = null;
      trackFunnelEvent('focus_completed');
    }
    return ms;
  }

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      el.close();
      stop.current?.();
      stop.current = null;
    };
  }, []);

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
  }, [paused, done]);

  function play(mode: Ambience) {
    stop.current?.();
    stop.current = null;
    const ms = remainingTime(clock.current, Date.now());
    if (mode === 'quiet' || !ms || clock.current.until == null) return;
    function fallback() {
      setUnavailable(true);
      setSound('quiet');
    }
    try {
      setUnavailable(false);
      stop.current = createAmbience(mode, ms, fallback);
    } catch { fallback(); }
  }

  function pauseOrResume() {
    if (!sync()) return;
    clock.current = toggleFocus(clock.current,Date.now());
    setPaused(clock.current.until == null);
    play(sound);
  }

  function leave() {
    if (sync() > 0) trackFunnelEvent('focus_abandoned');
    dismiss();
  }

  const label = tr ? 'Kendine Bir An' : 'A Moment for You';
  return <dialog className="mine-moment" ref={dialog} aria-label={label}
    onCancel={e => {e.preventDefault(); leave();}}>
    {image && <img className="moment-image" alt="" src={image}/>}
    <div className="moment-content">
      <header><span>MINE</span><button type="button" onClick={leave} aria-label={tr ? 'Kapat' : 'Close'}><X size={20}/></button></header>
      <div className="moment-main">
        <div className="moment-eyebrow">✦　{label}　✦</div>
        <div className={'moment-ring' + (paused || done ? ' motion-off' : '')}>
          <svg viewBox="0 0 240 240" aria-hidden="true">
            <circle cx="120" cy="120" r="117" fill="none" stroke="#f9e6bd38" />
            <circle cx="120" cy="120" r="117" fill="none" stroke="#f9e6bd" strokeWidth="2"
              pathLength="1" strokeDasharray="1" strokeDashoffset={1-left/total} transform="rotate(-90 120 120)" />
          </svg>
          {done ? <Check size={64} strokeWidth={1.2}/> :
            <span role="timer">{focusTimeLabel(left)}</span>}
        </div>
        <h2 aria-live="polite">{done ? (tr ? 'Bugün hayaline biraz daha yaklaştın.' : 'A little closer to your dream.') :
          paused ? (tr ? 'Mola verdin.' : 'On pause.') : title}</h2>
        {done && <p>{tr ? 'Kendine ayırdığın bu zaman çok değerli.' : 'This time you made for yourself matters.'}</p>}
      </div>
      {done ? <footer>
        <button type="button" className="moment-primary" onClick={() => {dismiss(); onComplete();}}>
          <Check size={17}/>{tr ? 'Bu Adımı Tamamladım' : 'Mark Step Done'}
        </button>
        <button type="button" onClick={dismiss}>{tr ? 'Şimdilik kapat' : 'Close for now'}</button>
      </footer> : <footer>
        <div className="moment-sounds" role="group" aria-label={tr ? 'Ortam sesi' : 'Ambient sound'}>
          {sounds.map(([mode,Icon,turkish,english]) => <button type="button" key={mode} aria-pressed={sound===mode}
            onClick={() => { if (sound===mode) return; setSound(mode); play(mode); }}>
            <Icon size={17}/>{tr ? turkish : english}
          </button>)}
        </div>
        {unavailable && <p role="status">{tr ? 'Ses açılamadı. Sayaç devam ediyor.' : 'Audio unavailable. Your timer still works.'}</p>}
        <button type="button" className="moment-primary" onClick={pauseOrResume}>
          {paused ? <Play size={17}/> : <Pause size={17}/>}
          {paused ? (tr ? 'Devam et' : 'Resume') : (tr ? 'Duraklat' : 'Pause')}
        </button>
        <button type="button" onClick={leave}>{tr ? 'Odağı bitir' : 'End session'}</button>
      </footer>}
    </div>
  </dialog>;
}
