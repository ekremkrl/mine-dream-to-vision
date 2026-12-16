import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Mic,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getBoardPeriodLabel, type BoardState, type Language } from '../types/board';
import { CATEGORY_LABELS, MONTHS_EN, MONTHS_TR, t } from '../i18n/translations';
import { resolveItemCssFilter } from '../utils/colorDna';
import { renderBoardToBlob } from '../utils/geometry';
import { loadVoiceMantraFromDB, type StoredVoiceMantra } from '../utils/storage';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { VoiceMantraRecorder } from './VoiceMantraRecorder';

interface MindMovieModalProps {
  state: BoardState;
  lang: Language;
  onClose: () => void;
}

interface CinemaSlide {
  id: string;
  src: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  isFinale?: boolean;
  cssFilter?: string;
}

/**
 * 60-Second "Watch Your Vision" Mind Movie Mode:
 * Cinematic Ken Burns slideshow of the user's goals + personal mantra +
 * 100% Web Audio zero-cost ambient meditation pad synth + optional 30s personal Voice Affirmation.
 */
export const MindMovieModal: React.FC<MindMovieModalProps> = ({ state, lang, onClose }) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);
  const periodLabel = getBoardPeriodLabel(state);
  const modalTitle =
    lang === 'tr' ? `MINE Sinema · ${periodLabel}` : `MINE Cinema · ${periodLabel}`;

  const [boardSnap, setBoardSnap] = useState<string>('');
  const [snapFailed, setSnapFailed] = useState<boolean>(false);
  const snapLoading = state.items.length > 0 && !boardSnap && !snapFailed;
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [ambientOn, setAmbientOn] = useState(false);

  // Personal 30s Voice Affirmation state (100% on-device IndexedDB)
  const [voiceRecord, setVoiceRecord] = useState<StoredVoiceMantra | null>(null);
  const [voiceUrl, setVoiceUrl] = useState<string>('');
  const [voiceOn, setVoiceOn] = useState(false);
  const [showVoiceDrawer, setShowVoiceDrawer] = useState(false);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadVoiceMantraFromDB(state.id).then((saved) => {
      if (cancelled) return;
      setVoiceRecord(saved);
      if (saved) {
        setVoiceUrl(URL.createObjectURL(saved.blob));
      } else {
        setVoiceUrl('');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [state.id]);

  const prevVoiceUrlRef = useRef('');
  useEffect(() => {
    const prev = prevVoiceUrlRef.current;
    prevVoiceUrlRef.current = voiceUrl;
    if (prev && prev !== voiceUrl) {
      URL.revokeObjectURL(prev);
    }
  }, [voiceUrl]);

  useEffect(() => {
    return () => {
      if (prevVoiceUrlRef.current) {
        URL.revokeObjectURL(prevVoiceUrlRef.current);
        prevVoiceUrlRef.current = '';
      }
    };
  }, []);

  const handleVoiceChanged = useCallback((nextRec: StoredVoiceMantra | null) => {
    setVoiceRecord(nextRec);
    if (nextRec) {
      setVoiceUrl(URL.createObjectURL(nextRec.blob));
      setShowVoiceDrawer(false);
    } else {
      if (voiceAudioRef.current) {
        voiceAudioRef.current.pause();
      }
      setVoiceUrl('');
      setVoiceOn(false);
    }
  }, []);

  // Render full board snapshot for the grand finale slide (skip when board is empty!)
  useEffect(() => {
    if (state.items.length === 0) return;
    let cancelled = false;
    let objUrl = '';
    renderBoardToBlob(state, lang, { scale: 1.5, includeSignature: true })
      .then((blob) => {
        if (cancelled) return;
        objUrl = URL.createObjectURL(blob);
        setBoardSnap(objUrl);
      })
      .catch(() => {
        if (!cancelled) setSnapFailed(true);
      });
    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [state, lang]);

  const months = lang === 'tr' ? MONTHS_TR : MONTHS_EN;

  const slides = useMemo<CinemaSlide[]>(() => {
    if (state.items.length === 0) return [];
    const imgItems = state.items
      .filter((i) => i.type === 'image' && i.src && !i.isSticker)
      .sort((a, b) => (a.isSelfPortrait ? 1 : b.isSelfPortrait ? -1 : a.zIndex - b.zIndex));

    const list: CinemaSlide[] = imgItems.map((item) => {
      const catInfo = item.goalCategory ? CATEGORY_LABELS[item.goalCategory] : null;
      const cat = catInfo ? catInfo[lang] : periodLabel;
      const monthStr = item.targetMonth ? months[(item.targetMonth - 1) % 12] : '';
      return {
        id: item.id,
        src: item.src || '',
        eyebrow: item.isSelfPortrait
          ? t(lang, 'selfBadge')
          : `${cat}${monthStr ? ` · ${monthStr} ${periodLabel}` : ''}`,
        title:
          item.goalTitle ||
          item.caption ||
          (item.isSelfPortrait
            ? lang === 'tr'
              ? `${periodLabel} · Benim Portrem`
              : `${periodLabel} · My Portrait`
            : state.title),
        subtitle: item.goalWhy,
        cssFilter: resolveItemCssFilter(state.boardFilter, item.warmHarmony, item.isSticker),
      };
    });

    if (boardSnap && state.items.length > 0) {
      list.push({
        id: 'finale-full-board',
        src: boardSnap,
        eyebrow: `MINE · ${periodLabel}`,
        title:
          state.personalMantra ||
          (lang === 'tr'
            ? 'Hayallerine yaklaştıkça her küçük adım daha doğal gelir.'
            : 'The closer you feel to your dreams, the lighter every step becomes.'),
        subtitle: lang === 'tr' ? 'Kısa bir mola ver, panona bak ve bugün için küçük bir adım seç.' : 'Pause for a moment, look at your board, and choose one small step for today.',
        isFinale: true,
      });
    }

    return list;
  }, [state, lang, months, boardSnap, periodLabel]);

  // Auto-advance every 5.2 seconds while playing (paused automatically while voice drawer is open)
  useEffect(() => {
    if (!playing || showVoiceDrawer || slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [playing, showVoiceDrawer, slides.length]);

  // Gentle Web Audio Dmaj9 Ambient Pad Synth (zero external MP3 files!) with click-free ramp-down
  const stopAmbientOnly = () => {
    const ctx = audioCtxRef.current;
    const gain = masterGainRef.current;
    audioCtxRef.current = null;
    masterGainRef.current = null;
    if (ctx) {
      try {
        if (gain && ctx.state === 'running') {
          gain.gain.cancelScheduledValues(ctx.currentTime);
          gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
          window.setTimeout(() => {
            ctx.close().catch(() => {});
          }, 130);
        } else {
          ctx.close().catch(() => {});
        }
      } catch {
        // ignore
      }
    }
  };

  const stopAudio = () => {
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      setVoiceOn(false);
    }
    stopAmbientOnly();
  };

  // Dismiss voice drawer on outside tap/click
  useEffect(() => {
    if (!showVoiceDrawer) return;
    const onOutsidePointerDown = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest('#mind-movie-voice-drawer') ||
        target.closest('#btn-movie-voice') ||
        target.closest('#btn-movie-voice-manage')
      ) {
        return;
      }
      setShowVoiceDrawer(false);
    };
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    return () => document.removeEventListener('pointerdown', onOutsidePointerDown, true);
  }, [showVoiceDrawer]);

  // Escape & Arrow keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showVoiceDrawer) {
          setShowVoiceDrawer(false);
          return;
        }
        stopAudio();
        onClose();
      }
      if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
      if (e.key === 'ArrowRight' && slides.length > 0) {
        setIndex((i) => (i + 1) % slides.length);
      }
      if (e.key === 'ArrowLeft' && slides.length > 0) {
        setIndex((i) => (i - 1 + slides.length) % slides.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, slides.length, showVoiceDrawer]);

  useEffect(() => {
    return () => stopAudio();
  }, []);

  const toggleVoice = () => {
    if (!voiceRecord || !voiceUrl) {
      setShowVoiceDrawer((v) => !v);
      return;
    }
    const el = voiceAudioRef.current;
    if (!el) return;
    if (voiceOn) {
      el.pause();
      setVoiceOn(false);
    } else {
      el.loop = true;
      el.currentTime = 0;
      el.play()
        .then(() => setVoiceOn(true))
        .catch(() => {});
    }
  };

  const toggleAmbient = () => {
    if (ambientOn) {
      stopAmbientOnly();
      setAmbientOn(false);
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.001, ctx.currentTime);
      master.gain.exponentialRampToValueAtTime(0.075, ctx.currentTime + 1.8);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.connect(master);
      master.connect(ctx.destination);

      // Warm calming Dmaj9 drone chord (D3, A3, F#4, C#4, E4)
      const freqs = [146.83, 220.0, 277.18, 329.63, 369.99];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f;
        osc.detune.value = (idx - 2) * 3.5;

        const g = ctx.createGain();
        g.gain.value = 1 / freqs.length;
        osc.connect(g);
        g.connect(filter);
        osc.start();
      });

      audioCtxRef.current = ctx;
      masterGainRef.current = master;
      setAmbientOn(true);
    } catch {
      setAmbientOn(false);
    }
  };

  const current = slides[index] || slides[0];

  return (
    <div
      ref={dialogRef}
      className="mind-movie-backdrop"
      id="mind-movie-modal"
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
    >
      {voiceUrl && (
        <audio
          ref={voiceAudioRef}
          src={voiceUrl}
          onEnded={() => setVoiceOn(false)}
        />
      )}

      <div className="mind-movie-topbar">
        <div className="mind-movie-brand-row">
          <div className="mind-movie-brand">
            <Sparkles size={15} />
            <span>{modalTitle}</span>
          </div>

          <button
            id="btn-movie-close"
            type="button"
            className="movie-glass-btn movie-close-btn"
            onClick={() => {
              stopAudio();
              onClose();
            }}
            aria-label={lang === 'tr' ? 'Kapat' : 'Close'}
          >
            <X size={16} />
          </button>
        </div>

        <div className="mind-movie-top-actions">
          <button
            id="btn-movie-voice"
            type="button"
            className={`movie-glass-btn ${voiceOn || (!voiceRecord && showVoiceDrawer) ? 'active' : ''}`}
            onClick={toggleVoice}
          >
            <Mic size={15} />
            <span>
              {voiceRecord
                ? voiceOn
                  ? lang === 'tr'
                    ? 'Sesim Açık'
                    : 'My Voice On'
                  : lang === 'tr'
                  ? `Sesimi Çal (${voiceRecord.durationSec}s)`
                  : `Play Voice (${voiceRecord.durationSec}s)`
                : lang === 'tr'
                ? 'Sesini Kaydet'
                : 'Record Voice'}
            </span>
          </button>

          {voiceRecord && (
            <button
              id="btn-movie-voice-manage"
              type="button"
              className={`movie-glass-btn movie-icon-only-btn ${showVoiceDrawer ? 'active' : ''}`}
              onClick={() => {
                if (voiceAudioRef.current && voiceOn) {
                  voiceAudioRef.current.pause();
                  setVoiceOn(false);
                }
                setShowVoiceDrawer((v) => !v);
              }}
              title={lang === 'tr' ? 'Ses kaydını düzenle veya sil' : 'Re-record or delete voice'}
              aria-label={lang === 'tr' ? 'Ses kaydını düzenle veya sil' : 'Re-record or delete voice'}
            >
              <SlidersHorizontal size={14} />
            </button>
          )}

          <button
            id="btn-movie-audio"
            type="button"
            className={`movie-glass-btn ${ambientOn ? 'active' : ''}`}
            onClick={toggleAmbient}
          >
            {ambientOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span>{ambientOn ? t(lang, 'mindMovieSoundOn') : t(lang, 'mindMovieSoundOff')}</span>
          </button>
        </div>
      </div>

      {showVoiceDrawer && (
        <div className="mind-movie-voice-drawer" id="mind-movie-voice-drawer">
          <VoiceMantraRecorder
            boardId={state.id}
            lang={lang}
            mantraText={state.personalMantra}
            compact
            onChanged={handleVoiceChanged}
          />
        </div>
      )}

      {/* Progress Dots Bar */}
      <div className="mind-movie-progress">
        {slides.map((s, idx) => (
          <button
            key={s.id}
            type="button"
            className={`mind-movie-seg ${idx === index ? 'active' : idx < index ? 'done' : ''}`}
            onClick={() => setIndex(idx)}
            aria-label={lang === 'tr' ? `Slayt ${idx + 1}` : `Slide ${idx + 1}`}
          />
        ))}
      </div>

      {/* Cinema Stage */}
      <div className="mind-movie-stage">
        {!current ? (
          <div className="mind-movie-empty">
            <p>
              {snapLoading
                ? lang === 'tr'
                  ? 'Sinema sahnesi hazırlanıyor…'
                  : 'Preparing your cinema scene…'
                : t(lang, 'mindMovieEmpty')}
            </p>
          </div>
        ) : (
          <div key={current.id} className="mind-movie-slide">
            <div className={`mind-movie-frame ${current.isFinale ? 'finale' : ''}`}>
              <img
                src={current.src}
                alt={current.title}
                crossOrigin={/^https?:\/\//i.test(current.src) ? 'anonymous' : undefined}
                className={playing ? 'ken-burns-active' : ''}
                style={current.cssFilter ? { filter: current.cssFilter } : undefined}
              />
            </div>

            <div className="mind-movie-caption">
              <span className="mind-movie-eyebrow">{current.eyebrow}</span>
              <h2 className="mind-movie-headline">{current.title}</h2>
              {current.subtitle && <p className="mind-movie-sub">“{current.subtitle}”</p>}
            </div>
          </div>
        )}
      </div>

      {/* Playback Controls */}
      <div className="mind-movie-controls">
        <button
          id="btn-movie-prev"
          type="button"
          className="movie-glass-btn"
          onClick={() => slides.length > 0 && setIndex((i) => (i - 1 + slides.length) % slides.length)}
          aria-label={lang === 'tr' ? 'Önceki' : 'Previous'}
        >
          <ChevronLeft size={18} />
        </button>

        <button
          id="btn-movie-playpause"
          type="button"
          className="movie-glass-btn primary"
          onClick={() => setPlaying((p) => !p)}
        >
          {playing ? <Pause size={16} /> : <Play size={16} />}
          <span>{playing ? t(lang, 'mindMoviePause') : t(lang, 'mindMoviePlay')}</span>
        </button>

        <button
          id="btn-movie-next"
          type="button"
          className="movie-glass-btn"
          onClick={() => slides.length > 0 && setIndex((i) => (i + 1) % slides.length)}
          aria-label={lang === 'tr' ? 'Sonraki' : 'Next'}
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
};
