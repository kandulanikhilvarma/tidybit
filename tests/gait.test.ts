import { describe, expect, it } from 'vitest';
import { createGait, FOOT_SPREAD, stepGait, type BodyPose } from '../src/robot/gait';
import { createMotion, stepMotion, type MoveInput } from '../src/robot/motion';

const FRAME = 1 / 60;
const still: MoveInput = { x: 0, z: 0, jog: false, hop: false };

function simulate(input: (t: number) => MoveInput, seconds: number) {
  const m = createMotion();
  const g = createGait();
  const frames: { m: BodyPose; left: typeof g.left; right: typeof g.right; landed: number }[] = [];
  for (let t = 0; t < seconds; t += FRAME) {
    stepMotion(m, input(t), FRAME);
    stepGait(g, m, FRAME);
    frames.push({ m: { ...m }, left: { ...g.left }, right: { ...g.right }, landed: g.landed.length });
  }
  return frames;
}

const standsUnder = (f: ReturnType<typeof simulate>[number]) => {
  for (const [foot, side] of [[f.left, 1], [f.right, -1]] as const) {
    const homeX = f.m.x + Math.cos(f.m.yaw) * FOOT_SPREAD * side;
    const homeZ = f.m.z - Math.sin(f.m.yaw) * FOOT_SPREAD * side;
    expect(Math.hypot(foot.x - homeX, foot.z - homeZ)).toBeLessThan(0.03);
    expect(foot.planted).toBe(true);
  }
};

describe('walking feet', () => {
  const walk = simulate(() => ({ ...still, z: 1 }), 4);

  it('never slides a planted foot', () => {
    for (let i = 1; i < walk.length; i++) {
      for (const side of ['left', 'right'] as const) {
        const a = walk[i - 1]![side];
        const b = walk[i]![side];
        if (a.planted && b.planted) {
          expect(b.x).toBe(a.x);
          expect(b.z).toBe(a.z);
        }
      }
    }
  });

  it('always keeps one foot on the floor at a walk', () => {
    for (const f of walk) expect(f.left.planted || f.right.planted).toBe(true);
  });

  it('takes regular steps and reports each landing once', () => {
    const steps = walk.reduce((n, f) => n + f.landed, 0);
    expect(steps).toBeGreaterThan(8);
    expect(steps).toBeLessThan(14);
  });

  it('keeps both feet within reach of the hips, walking or jogging', () => {
    const jog = simulate(() => ({ ...still, z: 1, jog: true }), 3);
    for (const [frames, reach] of [[walk, 0.34], [jog, 0.5]] as const) {
      for (const f of frames.slice(30)) {
        expect(Math.abs(f.left.z - f.m.z)).toBeLessThan(reach);
        expect(Math.abs(f.right.z - f.m.z)).toBeLessThan(reach);
      }
    }
  });
});

describe('stopping and turning', () => {
  it('brings both feet back under the body after a stop', () => {
    const frames = simulate((t) => (t < 1.5 ? { ...still, z: 1, jog: true } : still), 3);
    standsUnder(frames.at(-1)!);
  });

  it('stands square again after reversing direction', () => {
    const frames = simulate((t) => ({ ...still, z: t < 1 ? 1 : t < 2 ? -1 : 0 }), 3.5);
    standsUnder(frames.at(-1)!);
  });
});

describe('put somewhere else', () => {
  it('has its feet under it at once, without a step being heard', () => {
    const g = createGait();
    const body = { ...createMotion(), x: -2, z: 1.5, yaw: 0 };
    stepGait(g, body, FRAME);
    standsUnder({ m: body, left: g.left, right: g.right, landed: 0 });
    expect(g.landed).toEqual([]);
  });
});

describe('hopping feet', () => {
  it('lifts both feet with the body and lands both', () => {
    const frames = simulate((t) => ({ ...still, hop: t < 0.05 }), 1);
    const peak = frames.reduce((a, b) => (b.m.y > a.m.y ? b : a));
    expect(peak.left.y).toBeGreaterThan(0.1);
    expect(peak.right.y).toBeGreaterThan(0.1);
    expect(frames.some((f) => f.landed === 2)).toBe(true);
    expect(frames.at(-1)!.left.y).toBe(0);
  });
});
