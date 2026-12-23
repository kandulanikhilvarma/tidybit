import { CELL, VISIBLE, type DirtMap } from './dirt';
import { isCovered, STRETCHES } from '../../world/worktop';

type Colour = readonly [number, number, number];

interface Stain {
  colour: Colour;
  /** How well it hides the wood, 0 to 1. */
  hides: number;
  /** How much rubbing it takes, 0 to 1. */
  thick: number;
}

const FILM: Stain = { colour: [112, 98, 82], hides: 0.42, thick: 0.45 };
const FLOUR: Stain = { colour: [250, 245, 233], hides: 0.9, thick: 0.5 };
const COFFEE: Stain = { colour: [82, 45, 24], hides: 0.78, thick: 0.75 };
const JAM: Stain = { colour: [176, 32, 44], hides: 0.94, thick: 1 };
const JUICE: Stain = { colour: [240, 146, 32], hides: 0.8, thick: 0.6 };
const CRUMB: Stain = { colour: [116, 68, 30], hides: 1, thick: 0.55 };

/** The same numbers every time, so everyone wipes the same mess. */
function createDice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** Smooth bumps between 0 and 1. */
function bumps(x: number, z: number): number {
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

/** What a rushed breakfast leaves behind on both worktops. */
export function paintBreakfast(map: DirtMap, amount: Float32Array, stains: Uint8Array): void {
  const dice = createDice(11);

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
        const onTop = !isCovered(px, pz) && STRETCHES.some((s) => px >= s.x0 && px <= s.x1);
        if (depth > 0 && onTop) amount[i] = Math.min(stain.thick, VISIBLE + depth * 45);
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

  const ring = (x: number, z: number, radius: number) =>
    paint(x, z, radius * 1.4, COFFEE, (dx, dz) => {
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

  // Patches of dull film first, with everything spilled later on top.
  const smear = (x: number, z: number, wide: number, deep: number) =>
    paint(x, z, Math.max(wide, deep), FILM, (dx, dz) => {
      const from = Math.hypot(dx / wide, dz / deep);
      return (1.15 - from - bumps(dx * 11 + x * 7, dz * 26 + 5) * 0.75) * 0.05;
    });
  smear(-1.85, -1.82, 0.36, 0.2);
  smear(-0.25, -1.86, 0.5, 0.26);
  smear(0.55, -1.82, 0.42, 0.18);
  smear(2.05, -1.9, 0.42, 0.26);
  smear(2.65, -1.78, 0.36, 0.15);

  ring(-1.78, -1.84, 0.043);
  ring(-1.71, -1.8, 0.043);
  splat(-1.92, -1.79, 0.028, COFFEE, 5);

  // A dusting of flour in front of the boards.
  paint(0.02, -1.93, 0.34, FLOUR, (dx, dz) => {
    const from = Math.hypot(dx / 0.26, dz / 0.15);
    return (1.1 - from - bumps(dx * 60, dz * 60) * 0.5 - bumps(dx * 14 + 3, dz * 14) * 0.4) * 0.05;
  });
  for (let i = 0; i < 26; i++) blob(0.02 + (dice() - 0.5) * 0.75, -1.92 + (dice() - 0.5) * 0.4, 0.004 + dice() * 0.007, FLOUR);

  crumbs(0.55, -1.87, 0.13, 38);
  splat(0.36, -1.76, 0.038, JAM, 7);
  splat(0.75, -1.83, 0.022, JAM, 4);
  splat(-0.36, -1.76, 0.05, COFFEE, 6);

  splat(2.3, -1.82, 0.066, JUICE, 8);
  splat(1.8, -1.79, 0.034, JAM, 6);
  crumbs(2.62, -1.78, 0.09, 22);
  ring(2.05, -1.95, 0.045);
  splat(2.86, -1.88, 0.03, JUICE, 4);
}
