import { describe, expect, it } from 'vitest';
import { createGait, stepGait, type Side } from '../src/robot/gait';
import { angleDelta, createMotion, stepMotion } from '../src/robot/motion';
import { COUNTER_STAND, createDrag, handFor, shuffle, standFor } from '../src/robot/wiping';

function work(from: number, targetX: number, hand: Side = 'right', seconds = 4) {
  const m = Object.assign(createMotion(), { x: from, z: COUNTER_STAND, yaw: Math.PI });
  const gait = createGait();
  for (const side of ['left', 'right'] as const) {
    Object.assign(gait[side], { x: from + (side === 'left' ? -0.115 : 0.115), z: COUNTER_STAND, yaw: Math.PI });
  }
  let mostTurn = 0;
  let closest = Infinity;
  for (let i = 0; i < seconds * 60; i++) {
    stepMotion(m, { ...shuffle(m, { x: targetX, z: -1.85 }, hand), jog: false, hop: false }, 1 / 60);
    stepGait(gait, m, 1 / 60);
    mostTurn = Math.max(mostTurn, Math.abs(angleDelta(Math.PI, m.yaw)));
    // Facing the wall, Bit's left foot is the one further towards -x.
    const apart = (gait.right.x - gait.left.x) * -Math.cos(m.yaw) + (gait.right.z - gait.left.z) * Math.sin(m.yaw);
    closest = Math.min(closest, apart);
  }
  return { m, mostTurn, closest };
}

describe('standing at the counter', () => {
  it('always ends up on the left of its work, facing the counter', () => {
    for (const from of [-1, -0.3, 0, 0.2, 1]) {
      const { m, mostTurn } = work(from, 0);
      expect(-m.x, `from ${from}`).toBeGreaterThan(0.36);
      expect(-m.x, `from ${from}`).toBeLessThan(0.66);
      expect(Math.abs(m.vx)).toBeLessThan(0.05);
      expect(mostTurn).toBeLessThan(0.55);
    }
  });

  it('works left-handed from the other side beside the fridge', () => {
    expect(handFor(-2, null)).toBe('left');
    const { m } = work(-1.9, -2, 'left');
    expect(m.x + 2).toBeGreaterThan(0.36);
    expect(m.x + 2).toBeLessThan(0.66);
  });

  it('does not swap hands back and forth at the changeover', () => {
    expect(handFor(-1.55, 'right')).toBe('right');
    expect(handFor(-1.45, 'left')).toBe('left');
    expect(handFor(-1.7, 'right')).toBe('left');
    expect(handFor(-1.3, 'left')).toBe('right');
  });

  it('never crosses its feet while it shuffles along', () => {
    expect(work(-1.5, 0.8).closest).toBeGreaterThan(0);
    expect(work(0.9, -1).closest).toBeGreaterThan(0);
  });

  it('sends Bit to a spot from which no more steps are needed', () => {
    for (const hand of ['left', 'right'] as const) {
      const step = shuffle(standFor(0.3, hand), { x: 0.3, z: -1.8 }, hand);
      expect(step.x).toBeCloseTo(0);
      expect(step.z).toBeCloseTo(0);
    }
  });
});

describe('dragging the cloth', () => {
  it('stays put while the camera moves under a still pointer', () => {
    const drag = createDrag();
    const cloth = { x: 0, z: -1.8 };
    for (let i = 0; i < 30; i++) drag.follow({ x: 0.2, y: 0.1 }, { x: i * 0.02, z: -1.8 - i * 0.01 }, cloth);
    expect(cloth).toEqual({ x: 0, z: -1.8 });
  });

  it('starts without a jump and ends up under the pointer', () => {
    const drag = createDrag();
    const cloth = { x: 0, z: -1.8 };
    drag.follow({ x: 0, y: 0 }, { x: 0.4, z: -1.8 }, cloth);
    drag.follow({ x: 0.01, y: 0 }, { x: 0.41, z: -1.8 }, cloth);
    expect(Math.abs(cloth.x)).toBeLessThan(0.04);
    for (let i = 2; i < 120; i++) {
      const x = Math.sin(i / 10) * 0.3;
      drag.follow({ x, y: 0 }, { x: 0.4 + x, z: -1.8 }, cloth);
    }
    expect(cloth.x).toBeCloseTo(0.4 + Math.sin(11.9) * 0.3, 1);
  });
});
