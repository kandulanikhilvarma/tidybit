import { createRandom } from './random';

// Each texture is two seconds of something being rubbed, stirred or fried at an ordinary pace. A loop plays it slower
// or faster with the hand, so the grains in it come at the rate the hand really meets them.

const SECONDS = 2;

type Samples = Float32Array<ArrayBuffer>;

function blank(rate: number): Samples {
  return new Float32Array(Math.floor(SECONDS * rate));
}

function level(samples: Samples, peak: number): Samples {
  let most = 0;
  for (const s of samples) most = Math.max(most, Math.abs(s));
  for (let i = 0; i < samples.length; i++) samples[i] = (samples[i]! / most) * peak;
  return samples;
}

/** Adds a small sound that dies away. It carries on at the front when it runs over the end, so the loop has no seam. */
function drop(samples: Samples, at: number, seconds: number, rate: number, wave: (t: number, i: number) => number) {
  const start = Math.floor(at * samples.length);
  const length = Math.floor(seconds * rate);
  for (let i = 0; i < length; i++) {
    const j = (start + i) % samples.length;
    samples[j] = samples[j]! + wave(i / rate, i) * (1 - i / length) ** 3;
  }
}

/** Plain hiss. */
export function hiss(rate: number): Samples {
  const random = createRandom(1);
  return blank(rate).map(() => random() * 2 - 1);
}

/** Woven cotton on wood: hiss that swells each time a row of threads goes by. */
export function cloth(rate: number): Samples {
  const random = createRandom(2);
  const samples = blank(rate);
  const threads = 84;
  const thick = Array.from({ length: threads }, () => 0.35 + random() * 0.65);
  for (let i = 0; i < samples.length; i++) {
    const thread = (i / samples.length) * threads;
    const bump = Math.sin((thread % 1) * Math.PI) ** 2;
    samples[i] = (random() * 2 - 1) * (0.25 + 0.75 * bump * thick[Math.floor(thread)]!);
  }
  return level(samples, 0.9);
}

/** Wet foam on china: a soft rub full of little bubbles. */
export function sponge(rate: number): Samples {
  const random = createRandom(3);
  const samples = blank(rate).map(() => (random() * 2 - 1) * 0.3);
  for (let n = 0; n < 150; n++) {
    const pitch = 500 + random() ** 2 * 1900;
    const loud = 0.2 + random() * 0.6;
    drop(samples, random(), 0.012 + random() * 0.02, rate, (t) => Math.sin(2 * Math.PI * pitch * (1 + t * 14) * t) * loud);
  }
  return level(samples, 0.9);
}

/** A whisk going round once every half second: its wires tick against the bowl and drag through the batter. */
export function wires(rate: number): Samples {
  const random = createRandom(4);
  const samples = blank(rate);
  for (let i = 0; i < samples.length; i++) {
    const round = ((i / samples.length) * 4) % 1;
    samples[i] = (random() * 2 - 1) * (0.1 + 0.14 * Math.sin(round * Math.PI * 2) ** 2);
  }
  for (let n = 0; n < 40; n++) {
    const pitch = 2100 + random() * 1700;
    const loud = 0.3 + random() * 0.5;
    drop(samples, (n + random() * 0.5) / 40, 0.03, rate, (t) => Math.sin(2 * Math.PI * pitch * t) * loud);
  }
  return level(samples, 0.9);
}

/** Batter in hot butter: a fine fizz with louder spits. */
export function fat(rate: number): Samples {
  const random = createRandom(5);
  const samples = blank(rate).map(() => (random() * 2 - 1) * 0.12);
  for (let n = 0; n < 420; n++) {
    const loud = 0.12 + random() ** 6 * 0.9;
    drop(samples, random(), 0.002 + random() * 0.006, rate, () => (random() * 2 - 1) * loud);
  }
  return level(samples, 0.9);
}

/** A kitchen tap: a rush with bubbles in it. */
export function stream(rate: number): Samples {
  const random = createRandom(6);
  const samples = blank(rate).map(() => (random() * 2 - 1) * 0.5);
  for (let n = 0; n < 220; n++) {
    const pitch = 380 + random() * 900;
    const loud = 0.1 + random() * 0.3;
    drop(samples, random(), 0.02 + random() * 0.03, rate, (t) => Math.sin(2 * Math.PI * pitch * (1 + t * 8) * t) * loud);
  }
  return level(samples, 0.9);
}
