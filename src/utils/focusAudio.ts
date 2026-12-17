import { sounds, type Mix, type Sound } from './atmospheres.ts';

const recordings = new Set<Sound>(['piano', 'night', 'cafe', 'stream', 'forest', 'birds', 'fire']);
const MAX_RAW_CACHE_ENTRIES = 7;
const MAX_DECODED_CACHE_ENTRIES = 12;

// Bounded cross-session cache of fetched MP3 bytes (~1.45 MB max across all 7 recordings)
// so re-opening a session or going offline after first load never requires re-fetching.
const rawRecordingCache = new Map<Sound, ArrayBuffer>();

function rememberRawRecording(key: Sound, bytes: ArrayBuffer) {
  if (rawRecordingCache.has(key)) rawRecordingCache.delete(key);
  rawRecordingCache.set(key, bytes);
  while (rawRecordingCache.size > MAX_RAW_CACHE_ENTRIES) {
    const oldest = rawRecordingCache.keys().next().value;
    if (oldest !== undefined) rawRecordingCache.delete(oldest);
    else break;
  }
}

export function clearAudioBufferCacheForTests() {
  rawRecordingCache.clear();
}

export function getRawAudioCacheSizeForTests() {
  return rawRecordingCache.size;
}

export function synthSoundBuffer(ctx: Pick<AudioContext, 'createBuffer'>, key: Sound): AudioBuffer {
  const rate = 24000;
  const seconds = key === 'thunder' ? 32 : key === 'ambient' ? 20 : 12;
  const continuousNoise = key === 'sea' || key === 'rain' || key === 'brown';
  const xfade = continuousNoise ? Math.round(rate * 0.45) : 0; // 450 ms equal-power overlap-add
  const totalSamples = seconds * rate;
  const raw = new Float32Array(totalSamples + xfade);

  let bass = 0;
  let low = 0;
  let air = 0;
  const tau = Math.PI * 2;

  for (let i = 0; i < raw.length; i++) {
    const t = i / rate;
    const white = Math.random() * 2 - 1;
    bass = bass * 0.993 + white * 0.023;
    low = low * 0.975 + bass * 0.025;
    air = air * 0.36 + white * 0.18;
    if (key === 'ambient') {
      const phase = t * tau;
      raw[i] =
        0.07 * Math.sin(phase * 110) +
        0.068 * Math.sin(phase * 164.8) +
        0.048 * Math.sin(phase * 220.15) +
        0.047 * Math.sin(phase * 329.65) * Math.cos(phase * 0.1) +
        0.037 * Math.sin(phase * 293.65) * Math.sin(phase * 0.15);
    } else if (key === 'sea') {
      const wave = 0.54 + 0.31 * Math.sin((t * tau) / 6) + 0.13 * Math.sin((t * tau) / 4);
      raw[i] = wave * (bass * 1.65 + air * 0.58);
    } else if (key === 'rain') {
      raw[i] = air * 0.82 + bass * 0.56;
    } else if (key === 'thunder') {
      const u = t - 1;
      raw[i] =
        u > 0
          ? low * 2.3 * (1 - Math.exp(-u * 6)) * Math.exp(-u * 0.49) * (0.84 + 0.16 * Math.sin(u * 6))
          : 0;
    } else {
      raw[i] = bass * 1.15;
    }
  }

  if (key === 'rain') {
    for (let k = 0; k < 440; k++) {
      const start = Math.floor(Math.random() * (raw.length - 1200));
      const hz = 650 + Math.random() * 2300;
      for (let j = 0; j < 1200; j++) {
        raw[start + j] += 0.085 * Math.sin((tau * hz * j) / rate) * Math.exp((-135 * j) / rate);
      }
    }
  }

  const buffer = ctx.createBuffer(1, totalSamples, rate);
  const data = buffer.getChannelData(0);

  if (continuousNoise && xfade > 0) {
    // True equal-power overlap-add crossfade at the loop seam — zero silence dip!
    data.set(raw.subarray(0, totalSamples));
    for (let i = 0; i < xfade; i++) {
      const p = i / xfade;
      const fadeIn = Math.sin(p * (Math.PI / 2));
      const fadeOut = Math.cos(p * (Math.PI / 2));
      data[i] = raw[totalSamples + i] * fadeOut + raw[i] * fadeIn;
    }
  } else {
    data.set(raw.subarray(0, totalSamples));
    if (key === 'thunder') {
      for (let i = 0; i < 240; i++) {
        data[totalSamples - 1 - i] *= i / 240;
      }
    }
  }

  return buffer;
}

/**
 * Computes trimmed loop bounds for MP3 recordings to skip encoder priming/padding silence
 * (common when Web Audio decodeAudioData decodes CBR MP3 files without LAME gapless tags).
 */
export function computeTrimmedLoopBounds(buffer: AudioBuffer): { loopStart: number; loopEnd: number } {
  const duration = buffer.duration;
  if (!Number.isFinite(duration) || duration < 2.5 || buffer.numberOfChannels < 1) {
    return { loopStart: 0, loopEnd: duration || 0 };
  }
  const ch = buffer.getChannelData(0);
  const rate = buffer.sampleRate || 32000;
  const maxTrimSamples = Math.min(Math.floor(rate * 0.09), Math.floor(ch.length * 0.05));
  const threshold = 0.0018;

  let startIdx = 0;
  while (startIdx < maxTrimSamples && Math.abs(ch[startIdx]) < threshold) {
    startIdx++;
  }
  let endIdx = ch.length - 1;
  const minEndIdx = ch.length - 1 - maxTrimSamples;
  while (endIdx > minEndIdx && Math.abs(ch[endIdx]) < threshold) {
    endIdx--;
  }

  const loopStart = startIdx / rate;
  const loopEnd = Math.max(loopStart + 2, (endIdx + 1) / rate);
  return {
    loopStart: loopStart < duration - 2 ? loopStart : 0,
    loopEnd: loopEnd <= duration ? loopEnd : duration,
  };
}

type Voice = { gain: GainNode; loader: AbortController; node?: AudioBufferSourceNode };

type AudioSessionLike = { type: string };

export type MixerOptions = {
  fetchFn?: typeof fetch;
  AudioContextCtor?: typeof AudioContext;
  baseUrl?: string;
  audioSession?: AudioSessionLike | null;
  enableLegacyWebKitUnlock?: boolean;
};

// Minimal valid 44-byte silent PCM WAV (1 sample, 8kHz mono) used only as a one-shot
// gesture unlock on legacy WebKit builds that lack navigator.audioSession.
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function isLegacyIOSWebKit(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS =
    /iP(hone|ad|od)/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1);
  return isIOS;
}

// One context per session. Removed layers can't start after a late network response.
export function createMixer(opts: MixerOptions = {}) {
  const fetchFn = opts.fetchFn ?? fetch;
  const globalAudioCtor =
    typeof AudioContext !== 'undefined'
      ? AudioContext
      : (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const AudioCtor = opts.AudioContextCtor ?? globalAudioCtor;
  const baseUrl =
    opts.baseUrl ?? (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/');
  const audioSession: AudioSessionLike | null =
    opts.audioSession !== undefined
      ? opts.audioSession
      : typeof navigator !== 'undefined' && 'audioSession' in navigator
        ? ((navigator as unknown as { audioSession?: AudioSessionLike }).audioSession ?? null)
        : null;
  const allowLegacyUnlock = opts.enableLegacyWebKitUnlock ?? (!audioSession && isLegacyIOSWebKit());

  let ctx: AudioContext | undefined;
  let master: GainNode | undefined;
  let endGain: GainNode | undefined;
  let closed = false;
  let deadlineAt: number | null = null;
  let generation = 0;
  let previousAudioSessionType: string | null = null;
  let didConfigureAudioSession = false;
  let legacyUnlockAudio: HTMLAudioElement | null = null;
  let didLegacyUnlock = false;
  let lastAudible = false;
  const voices = new Map<Sound, Voice>();
  const decodedCache = new Map<Sound, AudioBuffer>();
  let report: (key: Sound | null) => void = () => {};
  let reportBlocked: (blocked: boolean) => void = () => {};

  function activatePlaybackSession() {
    if (audioSession && !didConfigureAudioSession) {
      try {
        previousAudioSessionType = audioSession.type;
        audioSession.type = 'playback';
        didConfigureAudioSession = true;
      } catch {
        // Ignore read-only or unsupported audioSession implementations
      }
    }
    if (allowLegacyUnlock && !didLegacyUnlock && typeof Audio !== 'undefined') {
      didLegacyUnlock = true;
      try {
        const el = new Audio(SILENT_WAV_DATA_URI);
        el.setAttribute('playsinline', 'true');
        el.loop = false;
        el.volume = 0.001;
        legacyUnlockAudio = el;
        const cleanupEl = () => {
          if (legacyUnlockAudio === el) {
            el.onended = null;
            el.onerror = null;
            el.src = '';
            legacyUnlockAudio = null;
          }
        };
        el.onended = cleanupEl;
        el.onerror = cleanupEl;
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(cleanupEl);
        }
      } catch {
        // Ignore legacy unlock errors
      }
    }
  }

  function restorePlaybackSession() {
    if (legacyUnlockAudio) {
      try {
        legacyUnlockAudio.pause();
        legacyUnlockAudio.onended = null;
        legacyUnlockAudio.onerror = null;
        legacyUnlockAudio.src = '';
      } catch {
        // Ignore cleanup errors
      }
      legacyUnlockAudio = null;
    }
    if (audioSession && didConfigureAudioSession) {
      try {
        audioSession.type = previousAudioSessionType || 'auto';
      } catch {
        // Ignore restore errors
      }
      didConfigureAudioSession = false;
      previousAudioSessionType = null;
    }
  }

  function primeWebAudioGesture(context: AudioContext) {
    try {
      const tiny = context.createBuffer(1, 1, 22050);
      const src = context.createBufferSource();
      src.buffer = tiny;
      src.connect(context.destination);
      src.start(0);
    } catch {
      // Ignore if context cannot prime synchronously
    }
  }

  function rememberDecoded(key: Sound, buf: AudioBuffer) {
    if (decodedCache.has(key)) decodedCache.delete(key);
    decodedCache.set(key, buf);
    while (decodedCache.size > MAX_DECODED_CACHE_ENTRIES) {
      const oldest = decodedCache.keys().next().value;
      if (oldest !== undefined) decodedCache.delete(oldest);
      else break;
    }
  }

  function applyDeadline(ms: number | null) {
    if (!ctx || !endGain || closed) return;
    const now = ctx.currentTime;
    try {
      endGain.gain.cancelScheduledValues(now);
      if (ms === null) {
        deadlineAt = null;
        endGain.gain.setValueAtTime(1, now);
      } else if (ms > 0) {
        const end = now + ms / 1000;
        deadlineAt = end;
        const fadeStart = Math.max(now, end - 0.7);
        endGain.gain.setValueAtTime(1, now);
        if (fadeStart > now) {
          endGain.gain.setValueAtTime(1, fadeStart);
        }
        endGain.gain.linearRampToValueAtTime(0, end);
      } else {
        deadlineAt = now;
        endGain.gain.setValueAtTime(0, now);
      }
    } catch {
      // Ignore scheduling errors on interrupted/closed contexts
    }
  }

  function drop(key: Sound) {
    const voice = voices.get(key);
    if (!voice) return;
    voices.delete(key);
    voice.loader.abort();
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      voice.gain.gain.setTargetAtTime(0, now, 0.045);
      voice.node?.stop(now + 0.25);
    } catch {
      // Ignore already-stopped AudioBufferSourceNode
    }
  }

  async function loadBuffer(key: Sound, voice: Voice, context: AudioContext, gen: number): Promise<AudioBuffer> {
    const cached = decodedCache.get(key);
    if (cached) return cached;

    let buffer: AudioBuffer;
    if (recordings.has(key)) {
      let rawBytes = rawRecordingCache.get(key);
      if (!rawBytes) {
        const response = await fetchFn(baseUrl + 'sounds/' + key + '.mp3', {
          signal: voice.loader.signal,
        });
        if (!response.ok) throw Error('sound');
        rawBytes = await response.arrayBuffer();
        rememberRawRecording(key, rawBytes);
      }
      if (voices.get(key) !== voice || closed || gen !== generation) throw Error('aborted');
      buffer = await context.decodeAudioData(rawBytes.slice(0));
    } else {
      buffer = synthSoundBuffer(context, key);
    }
    rememberDecoded(key, buffer);
    return buffer;
  }

  async function add(key: Sound, voice: Voice, context: AudioContext, gen: number) {
    try {
      const buffer = await loadBuffer(key, voice, context, gen);
      if (
        voices.get(key) !== voice ||
        closed ||
        gen !== generation ||
        (deadlineAt !== null && context.currentTime >= deadlineAt)
      ) {
        return;
      }
      const node = context.createBufferSource();
      voice.node = node;
      node.buffer = buffer;
      node.loop = true;
      if (recordings.has(key)) {
        const { loopStart, loopEnd } = computeTrimmedLoopBounds(buffer);
        if (loopEnd > loopStart + 1) {
          node.loopStart = loopStart;
          node.loopEnd = loopEnd;
        }
      }
      const fade = context.createGain();
      const now = context.currentTime;
      const rampEnd = deadlineAt !== null ? Math.min(now + 0.45, deadlineAt) : now + 0.45;
      fade.gain.setValueAtTime(0, now);
      fade.gain.linearRampToValueAtTime(1, Math.max(now, rampEnd));
      node.connect(fade).connect(voice.gain);
      node.onended = () => {
        try {
          node.disconnect();
          fade.disconnect();
          voice.gain.disconnect();
        } catch {
          // Ignore disconnect errors on closed context
        }
      };
      // Voices loop continuously; session end fade is controlled by endGain and closed explicitly.
      node.start(now, node.loopStart || 0);
    } catch {
      if (voices.get(key) === voice && !closed && gen === generation) {
        drop(key);
        report(key);
      }
    }
  }

  const update = (mix: Mix, ms: number | null) => {
    if (closed) return;
    // ms === null => open-ended active session; ms > 0 => timed active session; ms <= 0 => paused/stopped.
    const running = ms === null || ms > 0;
    if (!running) {
      generation++;
      deadlineAt = null;
      for (const key of Array.from(voices.keys())) drop(key);
      return;
    }
    const activeLayers = sounds.filter((key) => (mix.layers[key] ?? 0) > 0);
    for (const key of Array.from(voices.keys())) {
      if (!activeLayers.includes(key)) drop(key);
    }
    if (!activeLayers.length) return;

    const audible = !mix.muted && mix.volume > 0;
    lastAudible = audible;
    // If muted/0-volume and no AudioContext has been spun up yet, wait until unmuted to create one.
    if (!ctx && !audible) return;

    try {
      if (audible) {
        activatePlaybackSession();
      }
      if (!ctx || !master || !endGain) {
        if (!AudioCtor) throw Error('audio');
        ctx = new AudioCtor();
        endGain = ctx.createGain();
        endGain.gain.value = 1;
        master = ctx.createGain();
        master.gain.value = audible ? (mix.volume / 100) * 0.82 : 0;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -12;
        limiter.ratio.value = 12;
        limiter.knee.value = 8;
        limiter.attack.value = 0.003;
        endGain.connect(master);
        master.connect(limiter).connect(ctx.destination);
        const boundCtx = ctx;
        boundCtx.onstatechange = () => {
          if (closed || ctx !== boundCtx) return;
          const st = boundCtx.state as string;
          if (st === 'running') {
            reportBlocked(false);
          } else if ((st === 'suspended' || st === 'interrupted') && lastAudible && voices.size > 0) {
            reportBlocked(true);
          }
        };
      }
      if (audible && (ctx.state as string) !== 'running') {
        primeWebAudioGesture(ctx);
        void ctx
          .resume()
          .then(() => {
            if (!closed && ctx) reportBlocked((ctx.state as string) !== 'running');
          })
          .catch(() => {
            if (!closed) reportBlocked(true);
          });
      }
      applyDeadline(ms);
      const now = ctx.currentTime;
      const targetMaster = audible ? (mix.volume / 100) * 0.82 : 0;
      master.gain.setTargetAtTime(targetMaster, now, 0.05);
      const curGen = generation;
      for (const key of activeLayers) {
        let voice = voices.get(key);
        if (!voice) {
          const gain = ctx.createGain();
          gain.gain.value = 0;
          gain.connect(endGain);
          voice = { gain, loader: new AbortController() };
          voices.set(key, voice);
          void add(key, voice, ctx, curGen);
        }
        voice.gain.gain.setTargetAtTime((mix.layers[key] ?? 0) / 100, now, 0.04);
      }
    } catch {
      report(null);
    }
  };

  function setDuration(ms: number | null) {
    if (closed) return;
    applyDeadline(ms);
  }

  async function resume(ms: number | null): Promise<boolean> {
    if (closed || (ms !== null && ms <= 0)) return false;
    if (!ctx || voices.size === 0) return true;
    applyDeadline(ms);
    if (lastAudible) {
      activatePlaybackSession();
    }
    if ((ctx.state as string) === 'running') {
      reportBlocked(false);
      return true;
    }
    try {
      primeWebAudioGesture(ctx);
      await ctx.resume();
      const ok = !closed && (ctx.state as string) === 'running';
      reportBlocked(!ok);
      return ok;
    } catch {
      if (!closed) reportBlocked(true);
      return false;
    }
  }

  function close(chime = false) {
    if (closed) return;
    closed = true;
    generation++;
    deadlineAt = null;
    lastAudible = false;
    reportBlocked(false);
    const context = ctx;
    const hadVoices = voices.size > 0;
    for (const key of Array.from(voices.keys())) drop(key);
    decodedCache.clear();
    if (!context) {
      restorePlaybackSession();
      return;
    }
    context.onstatechange = null;
    const ring = chime && hadVoices && master;
    if (ring) {
      try {
        for (const hz of [523.25, 784]) {
          const bell = context.createOscillator();
          const gain = context.createGain();
          const at = context.currentTime;
          bell.frequency.value = hz;
          gain.gain.setValueAtTime(0, at);
          gain.gain.linearRampToValueAtTime(0.046, at + 0.035);
          gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
          bell.connect(gain).connect(ring);
          bell.start(at);
          bell.stop(at + 1.5);
        }
      } catch {
        // Ignore chime errors on interrupted context
      }
    }
    const timerFn = typeof window !== 'undefined' ? window.setTimeout : setTimeout;
    timerFn(() => {
      restorePlaybackSession();
      void context.close().catch(() => {});
    }, ring ? 1550 : 300);
  }

  return {
    update,
    setDuration,
    resume,
    close,
    isClosed: () => closed,
    onError(fn: typeof report) {
      report = fn;
    },
    onBlocked(fn: typeof reportBlocked) {
      reportBlocked = fn;
    },
  };
}

