import { describe, expect, it } from 'vitest';
import {
  angleDelta,
  createMotion,
  JOG_SPEED,
  pushOut,
  stepMotion,
  WALK_SPEED,
  type MoveInput,
} from '../src/robot/motion';

const FRAME = 1 / 60;
const still: MoveInput = { x: 0, z: 0, jog: false, hop: false };
const forward: MoveInput = { ...still, z: 1 };

function run(input: MoveInput, seconds: number, m = createMotion()) {
  for (let t = 0; t < seconds - 1e-9; t += FRAME) stepMotion(m, input, FRAME);
  return m;
}

const speedOf = (m: { vx: number; vz: number }) => Math.hypot(m.vx, m.vz);

describe('walking', () => {
  it('settles at walk and jog speed', () => {
    expect(WALK_SPEED).toBe(1.5);
    expect(JOG_SPEED).toBe(3);
    expect(speedOf(run(forward, 2))).toBeCloseTo(1.5, 2);
    expect(speedOf(run({ ...forward, jog: true }, 2))).toBeCloseTo(3, 2);
  });

  it('responds quickly: 90% of walk speed inside a quarter second', () => {
    expect(speedOf(run(forward, 0.25))).toBeGreaterThan(1.5 * 0.9);
  });

  it('comes to a full stop from a jog inside 0.4 s', () => {
    const m = run({ ...forward, jog: true }, 2);
    expect(speedOf(run(still, 0.4, m))).toBe(0);
  });

  it('is no faster on the diagonal', () => {
    expect(speedOf(run({ ...still, x: 1, z: 1 }, 2))).toBeCloseTo(1.5, 2);
  });

  it('keeps a half-pushed stick at half speed', () => {
    expect(speedOf(run({ ...still, z: 0.5 }, 2))).toBeCloseTo(0.75, 2);
  });

  it('never leaps after a stalled frame', () => {
    const m = run({ ...forward, jog: true }, 2);
    const before = m.z;
    stepMotion(m, { ...forward, jog: true }, 0.5);
    expect(m.z - before).toBeLessThanOrEqual(3 * 0.1 + 1e-6);
  });
});

describe('turning', () => {
  it('takes the short way across the back', () => {
    const deg = Math.PI / 180;
    expect(angleDelta(179 * deg, -179 * deg)).toBeCloseTo(2 * deg, 6);
    expect(angleDelta(-179 * deg, 179 * deg)).toBeCloseTo(-2 * deg, 6);
  });

  it('eases into a turn instead of snapping round, and does not swing past', () => {
    const m = createMotion();
    stepMotion(m, { ...still, x: 1 }, FRAME);
    expect(m.yaw).toBeLessThan(0.08);
    let furthest = 0;
    for (let i = 0; i < 60; i++) {
      stepMotion(m, { ...still, x: 1 }, FRAME);
      furthest = Math.max(furthest, m.yaw);
    }
    expect(furthest).toBeLessThan(Math.PI / 2 + 0.03);
  });

  it('faces where it is going', () => {
    expect(Math.abs(angleDelta(run({ ...still, x: 1 }, 1).yaw, Math.PI / 2))).toBeLessThan(0.02);
  });
});

describe('hopping', () => {
  it('leaves the floor once while the key is held, then lands', () => {
    const m = createMotion();
    let takeoffs = 0;
    let wasGrounded = true;
    for (let i = 0; i < 180; i++) {
      stepMotion(m, { ...still, hop: true }, FRAME);
      if (wasGrounded && !m.grounded) takeoffs++;
      wasGrounded = m.grounded;
    }
    expect(takeoffs).toBe(1);
    expect(m.grounded).toBe(true);
    expect(m.y).toBe(0);
  });
});

describe('obstacles', () => {
  const box = { x: 0, z: 2, halfX: 0.5, halfZ: 0.5 };

  it('stops at a box instead of walking through it', () => {
    const m = createMotion();
    for (let i = 0; i < 240; i++) {
      stepMotion(m, { ...forward, jog: true }, i === 30 ? 0.5 : FRAME);
      pushOut(m, 0.3, [box]);
    }
    expect(m.z).toBeCloseTo(1.2, 3);
  });

  it('slides along a box when pushed at an angle', () => {
    const m = createMotion();
    m.z = 1.2;
    for (let i = 0; i < 60; i++) {
      stepMotion(m, { ...still, x: 1, z: 1 }, FRAME);
      pushOut(m, 0.3, [box]);
    }
    expect(m.x).toBeGreaterThan(0.6);
  });

  it('escapes when it starts inside a box', () => {
    const m = createMotion();
    m.z = 1.9;
    pushOut(m, 0.3, [box]);
    expect(m.z).toBeCloseTo(1.2, 6);
  });
});
