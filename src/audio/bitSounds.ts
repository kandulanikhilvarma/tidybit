import type { Mood } from '../robot/face';

// Five-note scale from C, so Bit is always in key with the music.
const SCALE = [0, 2, 4, 7, 9];
const note = (degree: number) =>
  523.25 * 2 ** (Math.floor(degree / 5) + SCALE[((degree % 5) + 5) % 5]! / 12);

/** [scale degree, seconds, bend in semitones] */
type Phrase = readonly (readonly [number, number, number])[];

const PHRASES: Record<Mood, Phrase> = {
  curious: [[1, 0.09, 0], [3, 0.17, 3]],
  focused: [[0, 0.07, 0], [0, 0.07, 0]],
  proud: [[0, 0.09, 0], [2, 0.09, 0], [4, 0.24, 0]],
  startled: [[7, 0.06, 6], [9, 0.12, 4]],
  sleepy: [[2, 0.28, -2], [0, 0.42, -4]],
  embarrassed: [[3, 0.08, -1], [2, 0.08, -1], [1, 0.2, -3]],
  delighted: [[2, 0.07, 0], [4, 0.07, 0], [5, 0.07, 0], [7, 0.2, 2]],
  lowBattery: [[0, 0.3, -3], [-2, 0.5, -7]],
};

export interface BitSounds {
  step(strength: number): void;
  squeak(): void;
  hop(): void;
  thump(): void;
  drawer(open: boolean): void;
  say(mood: Mood): void;
  /** Motor hum follows ground speed. */
  hum(speed: number): void;
  /** Cloth on wood follows hand speed, and gets squeakier as the worktop gets cleaner. */
  wipe(speed: number, clean: number): void;
  /** One bell for each star after `from` up to `to`, each higher than the last. */
  stars(from: number, to: number, delay: number): void;
  toggleMute(): boolean;
  /** Resolves once the browser lets sound play. Needs a click or key press. */
  wake(): Promise<void>;
  dispose(): void;
}

export function createBitSounds(): BitSounds {
  const ctx = new AudioContext();
  const master = new GainNode(ctx, { gain: 0.6 });
  master.connect(new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 4 })).connect(ctx.destination);

  const room = new ConvolverNode(ctx, { buffer: roomEcho(ctx) });
  const send = new GainNode(ctx, { gain: 0.22 });
  send.connect(room).connect(master);

  const hiss = new AudioBuffer({ length: ctx.sampleRate, sampleRate: ctx.sampleRate });
  const grains = hiss.getChannelData(0);
  for (let i = 0; i < grains.length; i++) grains[i] = Math.random() * 2 - 1;

  const motor = new OscillatorNode(ctx, { type: 'triangle', frequency: 70 });
  const motorGain = new GainNode(ctx, { gain: 0 });
  motor.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 420 })).connect(motorGain).connect(master);
  motor.start();

  const cloth = new AudioBufferSourceNode(ctx, { buffer: hiss, loop: true });
  const clothTone = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 900, Q: 0.9 });
  const clothGain = new GainNode(ctx, { gain: 0 });
  cloth.connect(clothTone).connect(clothGain).connect(master);
  cloth.start();
  const squeak = new OscillatorNode(ctx, { type: 'triangle', frequency: 1300 });
  const squeakGain = new GainNode(ctx, { gain: 0 });
  squeak.connect(squeakGain).connect(send);
  squeak.start();

  // Browsers keep sound off until the player does something.
  const listeners = new AbortController();
  const { signal } = listeners;
  const wake = () => ctx.resume();
  window.addEventListener('pointerdown', wake, { signal });
  window.addEventListener('keydown', wake, { signal });
  // A hidden tab draws no frames, so nothing would tell the motor hum to stop.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void ctx.suspend();
    else void ctx.resume();
  }, { signal });

  let muted = false;

  function envelope(peak: number, seconds: number, at: number): GainNode {
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    gain.connect(master);
    gain.connect(send);
    return gain;
  }

  function tone(type: OscillatorType, from: number, to: number, seconds: number, peak: number, at = ctx.currentTime) {
    const osc = new OscillatorNode(ctx, { type, frequency: from });
    osc.frequency.exponentialRampToValueAtTime(to, at + seconds);
    osc.connect(envelope(peak, seconds, at));
    osc.start(at);
    osc.stop(at + seconds);
  }

  function noise(type: BiquadFilterType, frequency: number, seconds: number, peak: number, at = ctx.currentTime) {
    const source = new AudioBufferSourceNode(ctx, { buffer: hiss });
    const filter = new BiquadFilterNode(ctx, { type, frequency, Q: 1.4 });
    source.connect(filter).connect(envelope(peak, seconds, at));
    source.start(at, Math.random() * 0.5, seconds);
  }

  const awake = () => ctx.state === 'running';

  return {
    step(strength) {
      if (!awake()) return;
      const pitch = 0.92 + Math.random() * 0.16;
      tone('sine', 150 * pitch, 62, 0.09, 0.2 + 0.25 * strength);
      noise('bandpass', 1100 * pitch, 0.045, 0.08 + 0.12 * strength);
    },
    squeak() {
      if (awake()) tone('sawtooth', 900 + Math.random() * 200, 1500, 0.12, 0.05);
    },
    hop() {
      if (awake()) tone('sine', 240, 620, 0.16, 0.2);
    },
    thump() {
      if (!awake()) return;
      tone('sine', 130, 44, 0.2, 0.7);
      noise('lowpass', 700, 0.1, 0.3);
    },
    drawer(open) {
      if (!awake()) return;
      noise('bandpass', open ? 700 : 520, 0.16, 0.22);
      tone('square', open ? 420 : 260, open ? 300 : 180, 0.03, 0.12, ctx.currentTime + 0.14);
    },
    say(mood) {
      if (!awake()) return;
      let at = ctx.currentTime + 0.01;
      for (const [degree, seconds, bend] of PHRASES[mood]) {
        const from = note(degree);
        tone('triangle', from, from * 2 ** (bend / 12), seconds * 1.35, 0.26, at);
        tone('sine', from * 2, from * 2 * 2 ** (bend / 12), seconds, 0.07, at);
        at += seconds;
      }
    },
    hum(speed) {
      motorGain.gain.setTargetAtTime(Math.min(speed / 3.4, 1) * 0.05, ctx.currentTime, 0.05);
      motor.frequency.setTargetAtTime(70 + speed * 34, ctx.currentTime, 0.06);
    },
    wipe(speed, clean) {
      const rub = Math.min(speed / 1.6, 1);
      const now = ctx.currentTime;
      clothGain.gain.setTargetAtTime(rub * 0.3, now, 0.03);
      clothTone.frequency.setTargetAtTime(700 + rub * 900 + clean * 500, now, 0.04);
      squeakGain.gain.setTargetAtTime(rub * rub * clean * clean * 0.1, now, 0.03);
      squeak.frequency.setTargetAtTime(1050 + rub * 700 + Math.sin(now * 31) * 60, now, 0.03);
    },
    stars(from, to, delay) {
      if (!awake()) return;
      for (let star = from; star < to; star++) {
        const at = ctx.currentTime + delay + (star - from) * 0.24;
        const pitch = note(3 + star * 2);
        tone('sine', pitch, pitch, 1.1, 0.2, at);
        tone('sine', pitch * 2.76, pitch * 2.76, 0.35, 0.05, at);
      }
    },
    toggleMute() {
      muted = !muted;
      master.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.02);
      return muted;
    },
    wake,
    dispose() {
      listeners.abort();
      void ctx.close();
    },
  };
}

function roomEcho(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 0.45);
  const echo = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: ctx.sampleRate });
  for (let channel = 0; channel < 2; channel++) {
    const samples = echo.getChannelData(channel);
    for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.2;
  }
  return echo;
}
