import { sounds, type Mix, type Sound } from './atmospheres';

const recordings = new Set<Sound>(['piano', 'night', 'cafe', 'stream', 'forest', 'birds', 'fire']);

function synth(ctx: AudioContext, key: Sound) {
  const rate = 24000,
    seconds = key === 'thunder' ? 32 : key === 'ambient' ? 20 : 12;
  const buffer = ctx.createBuffer(1, seconds * rate, rate);
  const data = buffer.getChannelData(0);
  let bass = 0,
    low = 0,
    air = 0;
  const tau = Math.PI * 2;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate,
      white = Math.random() * 2 - 1;
    bass = bass * 0.993 + white * 0.023;
    low = low * 0.975 + bass * 0.025;
    air = air * 0.36 + white * 0.18;
    if (key === 'ambient') {
      const phase = t * tau;
      data[i] =
        0.07 * Math.sin(phase * 110) +
        0.068 * Math.sin(phase * 164.8) +
        0.048 * Math.sin(phase * 220.15) +
        0.047 * Math.sin(phase * 329.65) * Math.cos(phase * 0.1) +
        0.037 * Math.sin(phase * 293.65) * Math.sin(phase * 0.15);
    } else if (key === 'sea') {
      const wave = 0.54 + 0.31 * Math.sin((t * tau) / 6) + 0.13 * Math.sin((t * tau) / 4);
      data[i] = wave * (bass * 1.65 + air * 0.58);
    } else if (key === 'rain') data[i] = air * 0.82 + bass * 0.56;
    else if (key === 'thunder') {
      const u = t - 1;
      data[i] =
        u > 0
          ? low * 2.3 * (1 - Math.exp(-u * 6)) * Math.exp(-u * 0.49) * (0.84 + 0.16 * Math.sin(u * 6))
          : 0;
    } else data[i] = bass * 1.15;
  }
  if (key === 'rain') {
    for (let k = 0; k < 440; k++) {
      const start = Math.floor(Math.random() * (data.length - 1200)),
        hz = 650 + Math.random() * 2300;
      for (let j = 0; j < 1200; j++)
        data[start + j] += 0.085 * Math.sin((tau * hz * j) / rate) * Math.exp((-135 * j) / rate);
    }
  }
  // Blend the seam for non-periodic noise.
  if (key !== 'ambient')
    for (let i = 0; i < 240; i++) {
      data[i] *= i / 240;
      data[data.length - 1 - i] *= i / 240;
    }
  return buffer;
}

type Voice = { gain: GainNode; loader: AbortController; node?: AudioBufferSourceNode };

// One context per session. Removed layers can't start after a late network response.
export function createMixer() {
  let ctx: AudioContext | undefined,
    master: GainNode | undefined,
    closed = false;
  const voices = new Map<Sound, Voice>();
  let report: (key: Sound | null) => void = () => {};
  function drop(key: Sound) {
    const voice = voices.get(key);
    if (!voice || !ctx) return;
    voices.delete(key);
    voice.loader.abort();
    const now = ctx.currentTime;
    voice.gain.gain.setTargetAtTime(0, now, 0.045);
    voice.node?.stop(now + 0.25);
  }
  async function add(key: Sound, voice: Voice, context: AudioContext, end: number) {
    try {
      let buffer: AudioBuffer;
      if (recordings.has(key)) {
        const response = await fetch(import.meta.env.BASE_URL + 'sounds/' + key + '.mp3', {
          signal: voice.loader.signal,
        });
        if (!response.ok) throw Error('sound');
        buffer = await context.decodeAudioData(await response.arrayBuffer());
      } else buffer = synth(context, key);
      if (voices.get(key) !== voice || closed || context.currentTime >= end) return;
      const node = context.createBufferSource();
      voice.node = node;
      node.buffer = buffer;
      node.loop = true;
      const fade = context.createGain();
      const now = context.currentTime;
      fade.gain.setValueAtTime(0, now);
      fade.gain.linearRampToValueAtTime(1, Math.min(now + 0.5, end));
      fade.gain.linearRampToValueAtTime(1, Math.max(Math.min(now + 0.5, end), end - 0.7));
      fade.gain.linearRampToValueAtTime(0, end);
      node.connect(fade).connect(voice.gain);
      node.onended = () => {
        node.disconnect();
        fade.disconnect();
        voice.gain.disconnect();
      };
      node.start(now);
      node.stop(end);
    } catch {
      if (voices.get(key) === voice) {
        drop(key);
        report(key);
      }
    }
  }
  const update = (mix: Mix, ms: number) => {
    if (closed) return;
    const audible = ms > 0 && !mix.muted && mix.volume > 0;
    const wanted = sounds.filter((key) => audible && (mix.layers[key] ?? 0) > 0);
    for (const key of voices.keys()) if (!wanted.includes(key)) drop(key);
    if (!wanted.length) return;
    try {
      if (!ctx || !master) {
        ctx = new AudioContext();
        master = ctx.createGain();
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -12;
        limiter.ratio.value = 12;
        limiter.knee.value = 8;
        limiter.attack.value = 0.003;
        master.connect(limiter).connect(ctx.destination);
      }
      if (ctx.state !== 'running')
        void ctx.resume().catch(() => {
          if (!closed) report(null);
        });
      const now = ctx.currentTime;
      master.gain.setTargetAtTime((mix.volume / 100) * 0.82, now, 0.06);
      for (const key of wanted) {
        let voice = voices.get(key);
        if (!voice) {
          const gain = ctx.createGain();
          gain.gain.value = 0;
          gain.connect(master);
          voice = { gain, loader: new AbortController() };
          voices.set(key, voice);
          void add(key, voice, ctx, now + ms / 1000);
        }
        voice.gain.gain.setTargetAtTime((mix.layers[key] ?? 0) / 100, now, 0.04);
      }
    } catch {
      report(null);
    }
  };
  function close(chime = false) {
    if (closed) return;
    closed = true;
    const context = ctx;
    if (!context) return;
    const ring = chime && voices.size > 0 && master;
    for (const key of voices.keys()) drop(key);
    if (ring)
      for (const hz of [523.25, 784]) {
        const bell = context.createOscillator(),
          gain = context.createGain(),
          at = context.currentTime;
        bell.frequency.value = hz;
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(0.046, at + 0.035);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
        bell.connect(gain).connect(ring);
        bell.start(at);
        bell.stop(at + 1.5);
      }
    window.setTimeout(() => void context.close().catch(() => {}), ring ? 1550 : 300);
  }
  return {
    update,
    close,
    onError(fn: typeof report) {
      report = fn;
    },
  };
}
