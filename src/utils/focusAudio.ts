export type Ambience = 'quiet' | 'sea' | 'rain';

// Synthesized in-device only after an explicit sound selection. No recordings or network calls.
export function createAmbience(mode: Exclude<Ambience,'quiet'>, remainingMs: number, failed: () => void) {
  const ctx = new AudioContext();
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    void ctx.close().catch(() => {});
  };
  try {
    const sea = mode === 'sea';
    const rate = ctx.sampleRate;
    const noise = ctx.createBuffer(2, rate * 6, rate);
    for (let channel = 0; channel < 2; channel++) {
      const data = noise.getChannelData(channel);
      let bass = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        bass = bass * 0.988 + white * 0.045;
        data[i] = sea ? bass + 0.13 * white : 0.22 * white + bass * 0.35;
      }
      if (!sea) {
        for (let k = 0; k < 270; k++) {
          const start = Math.floor(Math.random() * (data.length - rate * 0.04));
          const pitch = 600 + Math.random() * 2000;
          for (let j = 0; j < rate * 0.035; j++) {
            const t = j / rate;
            data[start+j] += Math.sin(2*Math.PI*pitch*t) * Math.exp(-140*t) * 0.09;
          }
        }
      }
    }
    const loop = ctx.createBufferSource();
    loop.buffer = noise;
    loop.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = sea ? 1300 : 4400;
    const swell = ctx.createGain();
    swell.gain.value = sea ? 0.25 : 0.35;
    if (sea) {
      const wave = ctx.createOscillator();
      wave.frequency.value = 0.105;
      const depth = ctx.createGain();
      depth.gain.value = 0.17;
      wave.connect(depth).connect(swell.gain);
      wave.start();
    }
    const output = ctx.createGain();
    const now = ctx.currentTime;
    output.gain.setValueAtTime(0, now);
    output.gain.linearRampToValueAtTime(0.62, now + 0.55);
    loop.connect(filter).connect(swell).connect(output).connect(ctx.destination);
    loop.start();
    loop.stop(now + remainingMs/1000);
    void ctx.resume().catch(() => { if (!closed) { close(); failed(); } });
    return (chime = false) => {
      if (closed) return;
      const at = ctx.currentTime;
      output.gain.cancelScheduledValues(at);
      output.gain.setTargetAtTime(0, at, 0.025);
      if (chime) {
        for (const hz of [523.25, 784]) {
          const bell = ctx.createOscillator(), gain = ctx.createGain();
          bell.frequency.value = hz;
          gain.gain.setValueAtTime(0, at);
          gain.gain.linearRampToValueAtTime(0.036, at+0.035);
          gain.gain.exponentialRampToValueAtTime(0.0001, at+1.45);
          bell.connect(gain).connect(ctx.destination);
          bell.start(at);
          bell.stop(at+1.5);
        }
      }
      window.setTimeout(close, chime ? 1550 : 135);
    };
  } catch (error) {
    close();
    throw error;
  }
}
