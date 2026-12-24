import { describe, expect, it } from 'vitest';
import { createBreakfast } from '../src/chores/counters/breakfast';
import { CELL, createDirt, type DirtMap } from '../src/chores/dirt';
import { isCovered, keepOnWorktop, STRETCHES, stretchAt, THINGS } from '../src/world/worktop';

const RADIUS = 0.08;
const map: DirtMap = { x0: 0, z0: 0, columns: 200, rows: 100 };
const coat = (thickness: number) => createDirt(map, (_, amount) => amount.fill(thickness));
const at = (dirt: { left: Uint8Array }, x: number, z: number) =>
  dirt.left[Math.floor(z / CELL) * map.columns + Math.floor(x / CELL)]!;

describe('wiping', () => {
  it('starts fully dirty and only cleans under the cloth', () => {
    const dirt = coat(0.45);
    expect(dirt.cleanFraction()).toBe(0);
    dirt.wipe(0.3, 0.25, 0.7, 0.25, RADIUS);
    expect(at(dirt, 0.5, 0.25)).toBe(0);
    for (let row = 0; row < map.rows; row++) {
      for (let column = 0; column < map.columns; column++) {
        const x = (column + 0.5) * CELL;
        const z = (row + 0.5) * CELL;
        const off = Math.hypot(Math.max(0.3 - x, 0, x - 0.7), z - 0.25);
        if (off > RADIUS) expect(dirt.left[row * map.columns + column]).toBe(115);
      }
    }
  });

  it('points to the dirtiest place first and forgets the clean ones', () => {
    const dirt = createDirt(map, (_, amount, stains) => { amount.fill(0.45); stains.fill(255); });
    expect(dirt.heaps()).toHaveLength(5);
    for (let z = 0; z <= 0.3; z += 0.05) dirt.wipe(-0.1, z, 0.5, z, RADIUS);
    const [worst] = dirt.heaps();
    expect(worst!.x).toBeGreaterThan(0.6);
    expect(worst!.z).toBeCloseTo(0.25);
    expect(dirt.heaps().at(-1)!.z).toBeGreaterThan(0.38);
    dirt.clear();
    expect(dirt.heaps()).toEqual([]);
  });

  it('does nothing while the cloth is still', () => {
    const dirt = coat(0.45);
    const before = dirt.version;
    expect(dirt.wipe(0.5, 0.25, 0.5, 0.25, RADIUS)).toBe(0);
    expect(dirt.version).toBe(before);
    expect(dirt.cleanFraction()).toBe(0);
  });

  it('cleans the same in one long frame as in sixty short ones', () => {
    const slow = coat(1);
    const quick = coat(1);
    slow.wipe(0.2, 0.2, 0.8, 0.3, RADIUS);
    for (let i = 0; i < 60; i++) {
      quick.wipe(0.2 + i * 0.01, 0.2 + i / 600, 0.21 + i * 0.01, 0.2 + (i + 1) / 600, RADIUS);
    }
    const worst = slow.left.reduce((most, v, i) => Math.max(most, Math.abs(v - quick.left[i]!)), 0);
    expect(worst).toBeLessThanOrEqual(1);
  });

  it('takes more rubbing for thick grime than for thin', () => {
    const thin = coat(0.45);
    const thick = coat(1);
    const pass = (dirt: typeof thin) => dirt.wipe(0.3, 0.25, 0.7, 0.25, RADIUS);
    expect(pass(thin)).toBeGreaterThan(pass(thick) * 1.2);
    expect(pass(thick)).toBeGreaterThan(0);
  });

  it('copes with a cloth that goes over the edge', () => {
    const dirt = coat(0.45);
    dirt.wipe(-0.5, -0.05, 1.5, 0.02, RADIUS);
    expect(dirt.cleanFraction()).toBeGreaterThan(0.05);
    dirt.wipe(3, 3, 4, 4, RADIUS);
    expect(dirt.cleanFraction()).toBeLessThan(0.3);
  });

  it('clears and comes back', () => {
    const dirt = coat(0.45);
    dirt.clear();
    expect(dirt.cleanFraction()).toBe(1);
    dirt.reset();
    expect(dirt.cleanFraction()).toBe(0);
    expect(at(dirt, 0.5, 0.25)).toBe(115);
  });
});

describe('the breakfast mess', () => {
  it('is the same every time and never lies under the things on the worktop', () => {
    const one = createBreakfast();
    expect(createBreakfast().left).toEqual(one.left);
    let dirty = 0;
    one.left.forEach((v, i) => {
      if (!v) return;
      dirty++;
      const x = one.x0 + ((i % one.columns) + 0.5) * CELL;
      const z = one.z0 + (Math.floor(i / one.columns) + 0.5) * CELL;
      expect(isCovered(x, z) || (x > 0.95 && x < 1.65)).toBe(false);
    });
    expect(dirty / one.left.length).toBeGreaterThan(0.12);
  });

  it('can be wiped away with the cloth kept clear of everything', () => {
    const dirt = createBreakfast();
    for (const stretch of STRETCHES) {
      for (let round = 0; round < 3; round++) {
        for (let z = stretch.z0; z <= stretch.z1 + 0.001; z += 0.04) {
          let from = { x: stretch.x0, z };
          keepOnWorktop(from, stretch, 0.065);
          for (let x = stretch.x0; x <= stretch.x1; x += 0.02) {
            const to = { x, z };
            keepOnWorktop(to, stretch, 0.065);
            if (Math.hypot(to.x - from.x, to.z - from.z) < 0.1) dirt.wipe(from.x, from.z, to.x, to.z, RADIUS);
            from = to;
          }
        }
      }
    }
    expect(dirt.cleanFraction()).toBeGreaterThan(0.99);
  });
});

describe('the worktop', () => {
  it('knows bare wood from the basin, the stove and the floor', () => {
    expect(stretchAt(-0.3, 0.9, -1.8)).toBe(STRETCHES[0]);
    expect(stretchAt(2.5, 0.9, -1.8)).toBe(STRETCHES[1]);
    expect(stretchAt(-1, 0.9, -1.98)).toBeNull();
    expect(stretchAt(1.3, 0.9, -1.9)).toBeNull();
    expect(stretchAt(-0.3, 0.5, -1.65)).toBeNull();
  });

  it('keeps the cloth off the toaster and on the stretch it started on', () => {
    const spot = { x: 0.5, z: -2.05 };
    keepOnWorktop(spot, STRETCHES[0]!, 0.065);
    const toaster = THINGS[2]!;
    const gap = Math.hypot(
      Math.max(Math.abs(spot.x - toaster.x) - toaster.halfX, 0),
      Math.max(Math.abs(spot.z - toaster.z) - toaster.halfZ, 0),
    );
    expect(gap).toBeGreaterThan(0.06);
    const far = { x: 2.5, z: 1 };
    keepOnWorktop(far, STRETCHES[0]!, 0.065);
    expect(far).toEqual({ x: STRETCHES[0]!.x1, z: STRETCHES[0]!.z1 });
  });
});
