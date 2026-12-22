import { describe, expect, it } from 'vitest';
import { solveLimb, type Vec3 } from '../src/robot/limbs';

const shoulder: Vec3 = { x: 0.3, y: 0.7, z: 0 };
const pole: Vec3 = { x: 0, y: -1, z: -0.5 };
const UPPER = 0.2;
const LOWER = 0.18;
const STRETCH = 1.6;

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const solve = (target: Vec3) => solveLimb(shoulder, target, pole, UPPER, LOWER, STRETCH);

describe('solveLimb', () => {
  it('puts the hand on a target within reach, without stretching', () => {
    const target = { x: 0.35, y: 0.6, z: 0.25 };
    const limb = solve(target);
    expect(dist(limb.end, target)).toBeLessThan(1e-6);
    expect(limb.stretch).toBe(1);
    expect(dist(shoulder, limb.joint)).toBeCloseTo(UPPER, 6);
    expect(dist(limb.joint, limb.end)).toBeCloseTo(LOWER, 6);
  });

  it('telescopes to reach a little further', () => {
    const target = { x: 0.3, y: 1.2, z: 0 };
    const limb = solve(target);
    expect(dist(limb.end, target)).toBeLessThan(1e-6);
    expect(limb.stretch).toBeGreaterThan(1);
    expect(limb.stretch).toBeLessThanOrEqual(STRETCH);
  });

  it('stops at full stretch and stays attached when the target is too far', () => {
    const limb = solve({ x: 0.3, y: 5, z: 0 });
    expect(limb.stretch).toBe(STRETCH);
    expect(dist(shoulder, limb.end)).toBeCloseTo((UPPER + LOWER) * STRETCH, 6);
    expect(dist(shoulder, limb.joint)).toBeCloseTo(UPPER * STRETCH, 6);
  });

  it('bends the elbow toward the pole', () => {
    const limb = solve({ x: 0.3, y: 0.7, z: 0.25 });
    expect(limb.joint.y).toBeLessThan(shoulder.y);
  });

  it.each([
    ['on the shoulder', shoulder],
    ['along the pole', { x: 0.3, y: 0.5, z: -0.1 }],
  ])('returns finite numbers when the target is %s', (_name, target) => {
    const limb = solve(target);
    for (const point of [limb.joint, limb.end]) {
      expect(Number.isFinite(point.x + point.y + point.z)).toBe(true);
    }
  });
});
