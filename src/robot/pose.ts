import type { Mood } from './face';
import { JOG_SPEED, WALK_SPEED } from './motion';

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
  /** Head tipped forward. */
  nod: number;
  /** Head turned away from the player, who it normally watches. */
  glance: number;
  /** 0 open hand, 1 fist. */
  curl: number;
  left: Point;
  right: Point;
}

const REST: Point = [0.42, 0, 0.08];
const flip = ([x, y, z]: Point): Point => [-x, y, z];

const stance = (left: Point, rest: Partial<Stance> = {}): Stance => ({
  handle: 0.1, pitch: 0, roll: 0, twist: 0, sink: 0.015, nod: 0, glance: 0, curl: 0.35, left, right: flip(left), ...rest,
});

const MOOD_STANCES: Record<Mood, Stance> = {
  curious: stance(REST, { handle: 0.05, roll: -0.03, pitch: 0.02 }),
  focused: stance([0.35, 0.2, 0.3], { handle: 0.5, pitch: 0.08, nod: 0.1, curl: 0.8 }),
  proud: stance([0.31, 0.07, 0.1], { handle: -0.25, pitch: -0.08, nod: -0.14, curl: 0.9 }),
  startled: stance([0.54, 0.86, 0.18], { handle: -0.6, pitch: -0.12, nod: -0.12, curl: 0 }),
  sleepy: stance([0.4, -0.01, 0.12], { handle: 0.7, pitch: 0.08, sink: 0.05, nod: 0.24, curl: 0.2 }),
  embarrassed: stance([0.13, 0.6, 0.29], { handle: 0.4, pitch: 0.06, roll: 0.04, nod: 0.2, curl: 0.3 }),
  delighted: stance([0.47, 1.02, 0.08], { handle: -0.35, pitch: -0.05, nod: -0.1, curl: 0.1 }),
  lowBattery: stance([0.36, -0.02, 0.22], { handle: 0.85, pitch: 0.18, sink: 0.1, nod: 0.3, curl: 0.1 }),
};

export const moodStance = (mood: Mood): Stance => MOOD_STANCES[mood];

/** Arms swing against the legs: each hand follows the opposite foot. */
export function walkStance(speed: number, leftFootZ: number, rightFootZ: number): Stance {
  const jog = Math.min(Math.max((speed - WALK_SPEED) / (JOG_SPEED - WALK_SPEED), 0), 1);
  const y = 0.01 + 0.24 * jog;
  const z = 0.06 + 0.14 * jog;
  return {
    handle: -0.06 * speed,
    pitch: 0.03 * speed + 0.07 * jog,
    roll: 0,
    twist: (rightFootZ - leftFootZ) * 0.28,
    sink: 0.008 + 0.012 * speed,
    nod: 0,
    glance: 0,
    curl: 0.4 + 0.5 * jog,
    left: [0.4, y + Math.abs(rightFootZ) * 0.2, z + rightFootZ * 0.72],
    right: [-0.4, y + Math.abs(leftFootZ) * 0.2, z + leftFootZ * 0.72],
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
    return { stance: { ...MOOD_STANCES.sleepy, sink: 0.07 + breath, pitch: 0.12, nod: 0.34 }, mood: 'sleepy' };
  }
  const turn = seconds % (WAIT + ACT);
  if (turn < WAIT) return null;
  return ACTS[Math.floor(seconds / (WAIT + ACT)) % ACTS.length]!(turn - WAIT);
}

function lookAround(t: number): IdleAct {
  const side = Math.sin((t / ACT) * Math.PI * 2);
  return { stance: { ...MOOD_STANCES.curious, glance: side * 0.9, twist: side * 0.22, roll: -side * 0.03, handle: -0.1 } };
}

function polishHandle(t: number): IdleAct {
  const rub = Math.sin(t * 13) * 0.07;
  return {
    mood: 'focused',
    stance: { ...stance(REST, { handle: 0.06, roll: 0.05, curl: 0.7 }), left: [0.1 + rub, 1.0, -0.02] },
  };
}

function dance(t: number): IdleAct {
  const beat = t * Math.PI * 2 * 1.9;
  const sway = Math.sin(beat / 2);
  return {
    mood: 'delighted',
    stance: {
      ...MOOD_STANCES.proud,
      roll: sway * 0.09,
      twist: sway * 0.2,
      sink: 0.055 + Math.cos(beat) * 0.035,
      handle: sway * 0.35,
      left: [0.44, 0.45 + sway * 0.32, 0.24],
      right: [-0.44, 0.45 - sway * 0.32, 0.24],
    },
  };
}
