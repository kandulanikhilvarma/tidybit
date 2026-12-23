import { CELL, VISIBLE, type DirtMap } from './dirt';

type Colour = readonly [number, number, number];

export interface Stain {
  colour: Colour;
  /** How well it hides the wood, 0 to 1. */
  hides: number;
  /** How much rubbing it takes, 0 to 1. */
  thick: number;
}

export const FILM: Stain = { colour: [112, 98, 82], hides: 0.42, thick: 0.45 };
export const FLOUR: Stain = { colour: [250, 245, 233], hides: 0.9, thick: 0.5 };
export const COFFEE: Stain = { colour: [82, 45, 24], hides: 0.78, thick: 0.75 };
export const JAM: Stain = { colour: [176, 32, 44], hides: 0.94, thick: 1 };
export const JUICE: Stain = { colour: [240, 146, 32], hides: 0.8, thick: 0.6 };
export const CRUMB: Stain = { colour: [116, 68, 30], hides: 1, thick: 0.55 };

/** The same numbers every time, so everyone wipes the same mess. */
export function createDice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** Smooth bumps between 0 and 1. */
export function bumps(x: number, z: number): number {
  const corner = (cx: number, cz: number) => {
    const n = Math.sin(cx * 127.1 + cz * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const tx = ease(x - cx);
  const tz = ease(z - cz);
  const near = corner(cx, cz) * (1 - tx) + corner(cx + 1, cz) * tx;
  const far = corner(cx, cz + 1) * (1 - tx) + corner(cx + 1, cz + 1) * tx;
  return near * (1 - tz) + far * tz;
}

/** Brushes for spilling food on a dirt map. `canHold` says where there is something for it to land on. */
export function createBrushes(
  map: DirtMap,
  amount: Float32Array,
  stains: Uint8Array,
  seed: number,
  canHold: (x: number, z: number) => boolean,
) {
  const dice = createDice(seed);

  /** `edge` is 0 at the rim of a stain and grows inwards; below 0 is outside it. */
  function paint(x: number, z: number, reach: number, stain: Stain, edge: (dx: number, dz: number) => number) {
    const column = (at: number) => Math.floor((at - map.x0) / CELL);
    const row = (at: number) => Math.floor((at - map.z0) / CELL);
    for (let r = Math.max(0, row(z - reach)); r <= Math.min(map.rows - 1, row(z + reach)); r++) {
      for (let c = Math.max(0, column(x - reach)); c <= Math.min(map.columns - 1, column(x + reach)); c++) {
        const px = map.x0 + (c + 0.5) * CELL;
        const pz = map.z0 + (r + 0.5) * CELL;
        const depth = edge(px - x, pz - z);
        const i = r * map.columns + c;
        // Colour goes a little past the rim, so blending between squares never shows the wrong one.
        if (depth < -0.012 || (depth < 0 && amount[i]! > VISIBLE)) continue;
        stains.set([...stain.colour, stain.hides * 255], i * 4);
        if (depth > 0 && canHold(px, pz)) amount[i] = Math.min(stain.thick, VISIBLE + depth * 45);
      }
    }
  }

  function blob(x: number, z: number, radius: number, stain: Stain, ragged = 0.35) {
    const shift = dice() * 50;
    paint(x, z, radius * 1.6, stain, (dx, dz) => {
      const angle = Math.atan2(dz, dx);
      const wobble = bumps(shift + Math.cos(angle) * 1.7, shift + Math.sin(angle) * 1.7) - 0.5;
      return radius * (1 + wobble * ragged * 2) - Math.hypot(dx, dz);
    });
  }

  function splat(x: number, z: number, radius: number, stain: Stain, drops: number) {
    blob(x, z, radius, stain, 0.5);
    for (let i = 0; i < drops; i++) {
      const angle = dice() * Math.PI * 2;
      const away = radius * (1.4 + dice() * 1.5);
      blob(x + Math.cos(angle) * away, z + Math.sin(angle) * away, radius * (0.1 + dice() * 0.2), stain, 0.2);
    }
  }

  const ring = (x: number, z: number, radius: number, stain: Stain) =>
    paint(x, z, radius * 1.4, stain, (dx, dz) => {
      const gap = bumps(dx * 40 + 9, dz * 40 + 9);
      return 0.0035 + gap * 0.005 - Math.abs(Math.hypot(dx, dz) - radius);
    });

  function crumbs(x: number, z: number, spread: number, count: number) {
    for (let i = 0; i < count; i++) {
      const angle = dice() * Math.PI * 2;
      const away = Math.sqrt(dice()) * spread;
      blob(x + Math.cos(angle) * away * 1.5, z + Math.sin(angle) * away, 0.005 + dice() * 0.006, CRUMB, 0.3);
    }
  }

  return { dice, paint, blob, splat, ring, crumbs };
}
