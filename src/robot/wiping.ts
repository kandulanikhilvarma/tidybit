import type { Side } from './gait';
import { angleDelta, type Motion } from './motion';

/** How far from the wall Bit stands to work at the counter. */
export const COUNTER_STAND = -1.3;
/** The worktops run along the back wall, so Bit works with its back to the room. */
const FACING = Math.PI;
const MOST_TURN = 0.4;

/**
 * How far to the side of Bit the cloth should be. Never straight ahead, because the player looks
 * over Bit's shoulder and its back would hide the job.
 */
const NEAREST = 0.38;
const FURTHEST = 0.64;
/** Left of here the fridge leaves no room to stand on the left of the job. */
const FRIDGE_END = -1.5;
/** Share of walking speed. Quicker than this and the feet would have to cross. */
const SHUFFLE = 0.5;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Which hand to wipe with. Close to the changeover it stays in the hand that is `holding` the cloth. */
export function handFor(targetX: number, holding: Side | null): Side {
  const slack = holding === null ? 0 : holding === 'right' ? -0.08 : 0.08;
  return targetX < FRIDGE_END + slack ? 'left' : 'right';
}

const sign = (side: Side) => (side === 'right' ? 1 : -1);

/** A good place to stand to wipe a spot. */
export const standFor = (targetX: number, side: Side) => ({
  x: targetX - (sign(side) * (NEAREST + FURTHEST)) / 2,
  z: COUNTER_STAND,
});

/** Side steps that keep the cloth within easy reach, and the way to face meanwhile. */
export function shuffle(m: Pick<Motion, 'x' | 'z'>, target: { x: number; z: number }, side: Side) {
  const off = target.x - m.x;
  const aside = off * sign(side);
  const turn = angleDelta(FACING, Math.atan2(off, target.z - m.z));
  return {
    x: clamp((aside - clamp(aside, NEAREST, FURTHEST)) * sign(side) * 5, -SHUFFLE, SHUFFLE),
    z: clamp((COUNTER_STAND - m.z) * 5, -SHUFFLE, SHUFFLE),
    face: FACING + clamp(turn, -MOST_TURN, MOST_TURN),
  };
}

/** Side steps to a place at the counter, for jobs that say themselves where to stand. */
export const sidle = (m: Pick<Motion, 'x' | 'z'>, x: number, turn: number) => ({
  x: clamp((x - m.x) * 5, -SHUFFLE, SHUFFLE),
  z: clamp((COUNTER_STAND - m.z) * 5, -SHUFFLE, SHUFFLE),
  face: FACING + clamp(turn, -MOST_TURN, MOST_TURN),
});

/**
 * Where the cloth should go for a pointer on the worktop. It moves only when the pointer does, so a
 * camera that leans in cannot drag the cloth along. Any gap this leaves closes during the next strokes.
 */
export function createDrag() {
  let lastX = NaN;
  let lastY = NaN;
  let gapX = 0;
  let gapZ = 0;
  return {
    /** `screen` is where the pointer is on the page and `under` the spot on the worktop behind it. */
    follow(screen: { x: number; y: number }, under: { x: number; z: number }, cloth: { x: number; z: number }) {
      const moved = Math.hypot(screen.x - lastX, screen.y - lastY);
      lastX = screen.x;
      lastY = screen.y;
      if (!(moved > 0)) {
        gapX = cloth.x - under.x;
        gapZ = cloth.z - under.z;
        return;
      }
      const close = Math.exp(-moved * 4);
      gapX *= close;
      gapZ *= close;
      cloth.x = under.x + gapX;
      cloth.z = under.z + gapZ;
    },
    release() {
      lastX = lastY = NaN;
    },
  };
}
