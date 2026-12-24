import { bufferOf, createKit, note } from './kit';
import { hiss } from './texture';

interface Spot {
  readonly x: number;
  readonly z: number;
}

// Places follow art/blender/kitchen.py.
export const FRIDGE: Spot = { x: -2.6, z: -1.95 };
export const CLOCK: Spot = { x: -2.02, z: -2.3 };
export const WINDOW: Spot = { x: -1, z: -2.3 };

/** 1 beside something, half as loud `half` metres away, and never quite gone in a room this small. */
export function nearness(ear: Spot, thing: Spot, half: number): number {
  return 1 / (1 + (Math.hypot(ear.x - thing.x, ear.z - thing.z) / half) ** 2);
}

export interface Ambience {
  /** Where Bit is. The player hears the room from there. */
  hear(ear: Spot): void;
  /** Has to be called at least twice a second. */
  tick(): void;
}

export function createAmbience(ctx: BaseAudioContext, out: AudioNode): Ambience {
  const at = (pan: number) => {
    const gain = new GainNode(ctx, { gain: 0 });
    gain.connect(new StereoPannerNode(ctx, { pan })).connect(out);
    return gain;
  };
  const fridge = at(-0.5);
  const clock = at(-0.4);
  const garden = at(-0.15);

  // The hum of a compressor and the buzz of its loose back panel.
  for (const [frequency, amount] of [[100, 0.5], [200, 0.3], [301, 0.14], [402, 0.06]] as const) {
    const osc = new OscillatorNode(ctx, { frequency });
    osc.connect(new GainNode(ctx, { gain: amount })).connect(fridge);
    osc.start();
  }

  // Far-off street, no more than a breath.
  const street = new AudioBufferSourceNode(ctx, { buffer: bufferOf(ctx, hiss), loop: true, playbackRate: 0.5 });
  street.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 340 })).connect(new GainNode(ctx, { gain: 0.5 })).connect(garden);
  street.start();

  const hands = createKit(ctx, clock);
  const birds = createKit(ctx, garden);
  let second = 0;
  let song = 0;

  function sing(from: number) {
    const start = 8 + Math.floor(Math.random() * 5);
    const chirps = 2 + Math.floor(Math.random() * 4);
    const loud = 0.12 + Math.random() * 0.16;
    for (let i = 0; i < chirps; i++) {
      const pitch = note(start + (i % 2) * 2);
      birds.tone('sine', pitch, pitch * (i % 2 ? 0.86 : 1.18), 0.09, loud, from + i * 0.14);
    }
  }

  return {
    hear(ear) {
      const now = ctx.currentTime;
      fridge.gain.setTargetAtTime(0.11 * nearness(ear, FRIDGE, 1.4), now, 0.2);
      clock.gain.setTargetAtTime(0.08 + 0.5 * nearness(ear, CLOCK, 1.2), now, 0.2);
      garden.gain.setTargetAtTime(0.22 + 0.5 * nearness(ear, WINDOW, 1.6), now, 0.2);
    },
    tick() {
      const now = ctx.currentTime;
      if (second < now) second = Math.ceil(now);
      while (second < now + 0.6) {
        hands.noise('bandpass', second % 2 ? 2300 : 2900, 0.02, 0.5, second);
        hands.tone('sine', second % 2 ? 900 : 1150, 700, 0.03, 0.16, second);
        second++;
      }
      if (song === 0) song = now + 3;
      if (now > song) {
        sing(now + 0.05);
        song = now + 5 + Math.random() * 10;
      }
    },
  };
}
