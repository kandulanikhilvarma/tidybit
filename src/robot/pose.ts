import type { Mood } from './face';

export type Point = readonly [number, number, number];

/**
 * What the upper body is trying to do. Hands are in body space: origin at the waist, +x to Bit's
 * left, +z ahead. Springs in Bit.tsx chase these numbers, so any jump here still looks smooth.
 */
export interface Stance {
  /** Carry handle, worn like an eyebrow. Positive tips forward into a frown. */
  handle: number;
  pitch: number;
  roll: number;
  twist: number;
  sink: number;
  /** 0 open hand, 1 fist. */
  curl: number;
  left: Point;
  right: Point;
}

const REST: Point = [0.41, 0.04, 0.05];
const flip = ([x, y, z]: Point): Point => [-x, y, z];

const stance = (left: Point, rest: Partial<Stance> = {}): Stance => ({
  handle: 0.1, pitch: 0, roll: 0, twist: 0, sink: 0, curl: 0.35, left, right: flip(left), ...rest,
});

const MOOD_STANCES: Record<Mood, Stance> = {
  curious: stance(REST, { handle: 0.05, roll: -0.06, pitch: 0.03 }),
  focused: stance([0.37, 0.16, 0.2], { handle: 0.5, pitch: 0.08, curl: 0.8 }),
  proud: stance([0.36, 0.08, 0.1], { handle: -0.25, pitch: -0.09, curl: 0.9 }),
  startled: stance([0.5, 0.62, 0.12], { handle: -0.6, pitch: -0.14, curl: 0 }),
  sleepy: stance([0.4, 0.03, 0.08], { handle: 0.7, pitch: 0.12, sink: 0.03, curl: 0.2 }),
  embarrassed: stance([0.19, 0.3, 0.31], { handle: 0.4, pitch: 0.08, roll: 0.05, curl: 0.3 }),
  delighted: stance([0.44, 0.76, 0.05], { handle: -0.35, pitch: -0.06, curl: 0.1 }),
  lowBattery: stance([0.38, 0.03, 0.14], { handle: 0.85, pitch: 0.2, sink: 0.05, curl: 0.1 }),
};

export const moodStance = (mood: Mood): Stance => MOOD_STANCES[mood];

/** Arms swing against the legs: each hand follows the opposite foot. */
export function walkStance(speed: number, leftFootZ: number, rightFootZ: number): Stance {
  const jog = Math.min(Math.max((speed - 1.6) / 1.8, 0), 1);
  const y = 0.05 + 0.16 * jog;
  const z = 0.05 + 0.13 * jog;
  return {
    handle: -0.06 * speed,
    pitch: 0.035 * speed + 0.05 * jog,
    roll: 0,
    twist: (rightFootZ - leftFootZ) * 0.35,
    sink: 0.012 * speed,
    curl: 0.4 + 0.5 * jog,
    left: [0.41, y + Math.abs(rightFootZ) * 0.25, z + rightFootZ * 0.95],
    right: [-0.41, y + Math.abs(leftFootZ) * 0.25, z + leftFootZ * 0.95],
  };
}

const WAIT = 5;
const ACT = 5;
const ACTS = [lookAround, polishHandle, dance] as const;
const NAP_AFTER = (WAIT + ACT) * ACTS.length * 2;

export interface IdleAct {
  stance: Stance;
  mood?: Mood;
}

/** Small habits when the player leaves Bit alone, ending in a nap. */
export function idleAct(seconds: number): IdleAct | null {
  if (seconds > NAP_AFTER) {
    const breath = Math.sin(seconds * 1.6) * 0.012;
    return { stance: { ...MOOD_STANCES.sleepy, sink: 0.05 + breath, pitch: 0.17 }, mood: 'sleepy' };
  }
  const turn = seconds % (WAIT + ACT);
  if (turn < WAIT) return null;
  return ACTS[Math.floor(seconds / (WAIT + ACT)) % ACTS.length]!(turn - WAIT);
}

function lookAround(t: number): IdleAct {
  const side = Math.sin((t / ACT) * Math.PI * 2);
  return { stance: { ...MOOD_STANCES.curious, twist: side * 0.5, roll: -side * 0.08, handle: -0.1 } };
}

function polishHandle(t: number): IdleAct {
  const rub = Math.sin(t * 13) * 0.07;
  return {
    mood: 'focused',
    stance: { ...stance(REST, { handle: 0.06, roll: 0.05, curl: 0.7 }), left: [0.12 + rub, 0.8, 0.06] },
  };
}

function dance(t: number): IdleAct {
  const beat = t * Math.PI * 2 * 1.9;
  const sway = Math.sin(beat / 2);
  return {
    mood: 'delighted',
    stance: {
      ...MOOD_STANCES.proud,
      roll: sway * 0.13,
      twist: sway * 0.2,
      sink: 0.03 + Math.cos(beat) * 0.03,
      handle: sway * 0.35,
      left: [0.42, 0.34 + sway * 0.24, 0.16],
      right: [-0.42, 0.34 - sway * 0.24, 0.16],
    },
  };
}
