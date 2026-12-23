import { describe, expect, it } from 'vitest';
import { createMotion, pushOut, stepMotion, type Box } from '../src/robot/motion';
import { findRoute, follow, type Spot } from '../src/robot/route';

const RADIUS = 0.3;
const table: Box = { x: 0, z: 0, halfX: 1, halfZ: 0.5 };

function walk(from: Spot, to: Spot, boxes: Box[]) {
  const m = Object.assign(createMotion(), from);
  const route = findRoute(from, to, RADIUS, boxes);
  let bumps = 0;
  for (let i = 0; i < 600; i++) {
    const push = follow(route, m);
    if (!push) break;
    stepMotion(m, { ...push, jog: false, hop: false }, 1 / 60);
    const before = m.x + m.z;
    pushOut(m, RADIUS, boxes);
    if (Math.abs(m.x + m.z - before) > 0.02) bumps++;
  }
  return { m, bumps, done: route.length === 0 };
}

describe('walking to a spot', () => {
  it('goes straight there when nothing is in the way', () => {
    expect(findRoute({ x: -2, z: 2 }, { x: 2, z: 2 }, RADIUS, [table])).toEqual([{ x: 2, z: 2 }]);
  });

  it('walks round a table without pushing into it', () => {
    const { m, bumps, done } = walk({ x: 0, z: -1.2 }, { x: 0.1, z: 1.4 }, [table]);
    expect(done).toBe(true);
    expect(Math.hypot(m.x - 0.1, m.z - 1.4)).toBeLessThan(0.06);
    expect(bumps).toBe(0);
  });

  it('stops beside something it cannot stand on', () => {
    const { m, done } = walk({ x: 0, z: -2 }, { x: 0, z: -0.3 }, [table]);
    expect(done).toBe(true);
    expect(m.z).toBeLessThan(-0.5 - RADIUS + 0.05);
    expect(m.z).toBeGreaterThan(-0.5 - RADIUS - 0.25);
  });

  it('gives up quietly when boxed in', () => {
    const cage: Box[] = [
      { x: 1, z: 0, halfX: 0.2, halfZ: 1.2 }, { x: -1, z: 0, halfX: 0.2, halfZ: 1.2 },
      { x: 0, z: 1, halfX: 1.2, halfZ: 0.2 }, { x: 0, z: -1, halfX: 1.2, halfZ: 0.2 },
    ];
    const { m, done } = walk({ x: 0, z: 0 }, { x: 4, z: 0 }, cage);
    expect(done).toBe(true);
    expect(Math.abs(m.x)).toBeLessThan(0.55);
  });
});
