import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, ShieldCheck, Square, Trash2 } from 'lucide-react';
import type { Language } from '../types/board';
import {
  deleteVoiceMantraFromDB,
  loadVoiceMantraFromDB,
  saveVoiceMantraToDB,
  type StoredVoiceMantra,
} from '../utils/storage';
import {
  formatVoiceClock,
  isVoiceRecordingSupported,
  MAX_VOICE_MANTRA_BYTES,
  MAX_VOICE_MANTRA_SECONDS,
  pickSupportedAudioMime,
} from '../utils/voiceMantra';
import { trackFunnelEvent } from '../utils/telemetry';

interface VoiceMantraRecorderProps {
  boardId: string;
  lang: Language;
  mantraText?: string;
  compact?: boolean;
  onChanged?: (record: StoredVoiceMantra | null) => void;
  onToast?: (msg: string) => void;
}

export const VoiceMantraRecorder: React.FC<VoiceMantraRecorderProps> = ({
  boardId,
  lang,
  mantraText,
  compact = false,
  onChanged,
  onToast,
}) => {
  const isTr = lang === 'tr';
  const supported = isVoiceRecordingSupported();

  const [record, setRecord] = useState<StoredVoiceMantra | null>(null);
  const [audioUrl, setAudioUrl] = useState<string>('');
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string>('');
  const [level, setLevel] = useState<number>(0);

  const mountedRef = useRef(true);
  const onChangedRef = useRef(onChanged);
  const onToastRef = useRef(onToast);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const startingRef = useRef<boolean>(false);

  useEffect(() => {
    onChangedRef.current = onChanged;
    onToastRef.current = onToast;
  }, [onChanged, onToast]);

  const stopMeter = useCallback(() => {
    if (meterRafRef.current !== null) {
      window.cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (meterCtxRef.current) {
      meterCtxRef.current.close().catch(() => {});
      meterCtxRef.current = null;
    }
    setLevel(0);
  }, []);

  const stopHardware = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopMeter();
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, [stopMeter]);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;

    loadVoiceMantraFromDB(boardId).then((saved) => {
      if (cancelled || !mountedRef.current) return;
      setRecord(saved);
      if (saved) {
        const createdUrl = URL.createObjectURL(saved.blob);
        setAudioUrl(createdUrl);
      } else {
        setAudioUrl('');
      }
    });

    return () => {
      cancelled = true;
      mountedRef.current = false;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopHardware();
    };
  }, [boardId, stopHardware]);

  // Revoke previous object URL on update and active URL on unmount
  const prevUrlRef = useRef<string>('');
  useEffect(() => {
    const prev = prevUrlRef.current;
    prevUrlRef.current = audioUrl;
    if (prev && prev !== audioUrl) {
      URL.revokeObjectURL(prev);
    }
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      if (prevUrlRef.current) {
        URL.revokeObjectURL(prevUrlRef.current);
        prevUrlRef.current = '';
      }
    };
  }, []);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    stopHardware();
    if (mountedRef.current) {
      setRecording(false);
    }
  }, [stopHardware]);

  const startRecording = async () => {
    if (startingRef.current || recording) return;
    if (!supported) {
      setError(
        isTr
          ? 'Bu tarayıcı cihaz içi ses kaydını desteklemiyor.'
          : 'This browser does not support on-device audio recording.'
      );
      return;
    }

    startingRef.current = true;
    setError('');
    if (audioElRef.current) {
      audioElRef.current.pause();
      setPlaying(false);
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;

      // Subtle live audio level bar (falls back gracefully if AudioContext unavailable)
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        meterCtxRef.current = ctx;
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!mountedRef.current || !meterCtxRef.current) return;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          setLevel(Math.min(1, rms * 3.8));
          meterRafRef.current = window.requestAnimationFrame(tick);
        };
        meterRafRef.current = window.requestAnimationFrame(tick);
      } catch {
        // Ignore visualizer failure; recording still proceeds cleanly
      }

      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64_000 })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const finalDuration = Math.max(
          1,
          Math.min(MAX_VOICE_MANTRA_SECONDS, Math.round((Date.now() - startedAtRef.current) / 1000))
        );
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];

        if (!mountedRef.current) return;
        if (blob.size < 400) {
          setError(
            isTr
              ? 'Kayıt çok kısa kaldı — lütfen birkaç saniye konuşup tekrar dene.'
              : 'Recording was too short — please speak for a few seconds and try again.'
          );
          return;
        }
        if (blob.size > MAX_VOICE_MANTRA_BYTES) {
          setError(
            isTr
              ? 'Ses kaydı cihaz depolama sınırını aştı.'
              : 'Recording exceeded local storage limit.'
          );
          return;
        }

        const nextRecord: StoredVoiceMantra = {
          blob,
          mimeType: finalMime,
          durationSec: finalDuration,
          updatedAt: new Date().toISOString(),
        };
        const saved = await saveVoiceMantraToDB(boardId, nextRecord);
        if (!mountedRef.current) return;
        if (!saved) {
          setError(
            isTr
              ? 'Ses kaydı cihazına yazılamadı (depolama dolu olabilir).'
              : 'Could not save voice recording locally (storage may be full).'
          );
          return;
        }
        const nextUrl = URL.createObjectURL(blob);
        setRecord(nextRecord);
        setAudioUrl(nextUrl);
        onChangedRef.current?.(nextRecord);
        trackFunnelEvent('voice_mantra_recorded', { durationSec: finalDuration });
        onToastRef.current?.(
          isTr
            ? `Sesli olumlaman kaydedildi (${finalDuration}sn) — Mind Movie’de senin sesinle çalacak!`
            : `Voice affirmation saved (${finalDuration}s) — it will play inside Mind Movie!`
        );
      };

      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        const sec = Math.floor((Date.now() - startedAtRef.current) / 1000);
        if (mountedRef.current) setElapsedSec(sec);
        if (sec >= MAX_VOICE_MANTRA_SECONDS) {
          stopRecording();
        }
      }, 250);
    } catch {
      stopHardware();
      if (mountedRef.current) {
        setRecording(false);
        setError(
          isTr
            ? 'Mikrofon izni verilmedi. Tarayıcı ayarlarından mikrofona izin verip tekrar deneyebilirsin.'
            : 'Microphone access was denied. Enable mic permission in your browser to record.'
        );
      }
    } finally {
      startingRef.current = false;
    }
  };

  const handleTogglePlay = () => {
    const el = audioElRef.current;
    if (!el || !audioUrl) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.currentTime = 0;
      el.play()
        .then(() => {
          if (mountedRef.current) setPlaying(true);
        })
        .catch(() => {});
    }
  };

  const handleDelete = async () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      setPlaying(false);
    }
    await deleteVoiceMantraFromDB(boardId);
    if (!mountedRef.current) return;
    setRecord(null);
    setAudioUrl('');
    onChangedRef.current?.(null);
    onToastRef.current?.(isTr ? 'Sesli olumlama silindi.' : 'Voice affirmation deleted.');
  };

  return (
    <div
      className={`voice-mantra-card ${compact ? 'compact' : ''}`}
      id="voice-mantra-recorder"
    >
      <div className="voice-mantra-head">
        <div className="voice-mantra-title-row">
          <Mic size={15} strokeWidth={2} />
          <strong>
            {isTr ? 'Kendi Sesinle 30sn Olumlama' : '30s Voice Affirmation (Your Own Voice)'}
          </strong>
        </div>
        <span className="voice-privacy-pill">
          <ShieldCheck size={11} />
          <span>{isTr ? 'Sadece cihazında' : 'Device-only'}</span>
        </span>
      </div>

      {!compact && (
        <p className="voice-mantra-desc">
          {mantraText
            ? isTr
              ? `İpucu: “${mantraText}” cümleni sakin bir sesle oku — Mind Movie izlerken kendi sesin çalsın.`
              : `Prompt: Read “${mantraText}” in a calm voice — it plays gently during your Mind Movie.`
            : isTr
            ? '20–30 saniye boyunca bu yılki vizyonunu kendi sesinle kaydet. Mind Movie ve Günlük Ritüel’de dinle.'
            : 'Record a 20–30s affirmation in your own voice. Listen during Mind Movie and your Daily Ritual.'}
        </p>
      )}

      {audioUrl && (
        <audio
          ref={audioElRef}
          src={audioUrl}
          onEnded={() => setPlaying(false)}
          onPause={() => setPlaying(false)}
        />
      )}

      <div className="voice-mantra-controls">
        {!recording ? (
          <button
            id="btn-voice-record"
            type="button"
            className="btn-primary voice-rec-btn"
            disabled={!supported}
            onClick={() => void startRecording()}
          >
            <Mic size={14} />
            <span>
              {record
                ? isTr
                  ? 'Yeniden Kaydet'
                  : 'Re-record'
                : isTr
                ? 'Sesimi Kaydet (Max 30sn)'
                : 'Record My Voice (Max 30s)'}
            </span>
          </button>
        ) : (
          <button
            id="btn-voice-stop"
            type="button"
            className="btn-danger voice-rec-btn"
            onClick={stopRecording}
          >
            <Square size={13} />
            <span>
              {isTr ? 'Kaydı Bitir' : 'Stop'} ({formatVoiceClock(elapsedSec)} / 0:30)
            </span>
          </button>
        )}

        {record && !recording && (
          <>
            <button
              id="btn-voice-play"
              type="button"
              className="btn-secondary"
              onClick={handleTogglePlay}
            >
              {playing ? <Pause size={14} /> : <Play size={14} />}
              <span>
                {playing
                  ? isTr
                    ? 'Duraklat'
                    : 'Pause'
                  : `${isTr ? 'Dinle' : 'Play'} (${record.durationSec}s)`}
              </span>
            </button>
            <button
              id="btn-voice-delete"
              type="button"
              className="icon-btn danger-icon"
              onClick={() => void handleDelete()}
              title={isTr ? 'Ses kaydını sil' : 'Delete recording'}
              aria-label={isTr ? 'Ses kaydını sil' : 'Delete recording'}
            >
              <Trash2 size={14} />
            </button>
          </>
        )}
      </div>

      {recording && (
        <div className="voice-level-meter" aria-hidden="true">
          <div
            className="voice-level-fill"
            style={{ width: `${Math.max(8, Math.round(level * 100))}%` }}
          />
        </div>
      )}

      {error && <p className="voice-mantra-error">{error}</p>}
    </div>
  );
};
