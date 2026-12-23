import { isCovered, STRETCHES } from '../../world/worktop';
import { createDirt, type DirtMap } from '../dirt';
import { bumps, COFFEE, createBrushes, FILM, FLOUR, JAM, JUICE } from '../stains';

const WORKTOPS: DirtMap = { x0: -2.2, z0: -2.14, columns: 1036, rows: 98 };

/** What a rushed breakfast leaves behind on both worktops. */
export const createBreakfast = () => createDirt(WORKTOPS, paintBreakfast);

function paintBreakfast(map: DirtMap, amount: Float32Array, stains: Uint8Array): void {
  const { dice, paint, blob, splat, ring, crumbs } = createBrushes(
    map, amount, stains, 11,
    (x, z) => !isCovered(x, z) && STRETCHES.some((s) => x >= s.x0 && x <= s.x1),
  );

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

  ring(-1.78, -1.84, 0.043, COFFEE);
  ring(-1.71, -1.8, 0.043, COFFEE);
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
  ring(2.05, -1.95, 0.045, COFFEE);
  splat(2.86, -1.88, 0.03, JUICE, 4);
}
