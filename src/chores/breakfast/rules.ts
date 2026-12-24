import type { Chore } from '../../game/chore';

export const PANCAKES = 3;
export const EGGS = 2;
/** How well done a side is: 1 is golden. Under this it is still pale. */
export const PALE = 0.85;
export const BURNT = 2;
/** Firm enough to turn over in one piece. */
export const SET = 0.4;
/** Metres a second. A flick upwards quicker than this sends the pancake high. Practice makes a gentler one do. */
export const HIGH_FLICK = 1.1;
/** Metres the whisk goes through the batter before it is smooth. */
export const WHISKED = 1.6;

export interface BreakfastWork {
  served: number;
  pale: number;
  burnt: number;
  /** Pancakes that went up high at least once. */
  high: number;
}

export const BREAKFAST: Chore<BreakfastWork> = {
  name: 'Make breakfast',
  goals: {
    done: { says: `${PANCAKES} pancakes on the plate`, met: ({ served }) => served === PANCAKES },
    neat: {
      says: 'All golden, none burnt',
      met: ({ pale, burnt }) => pale + burnt === 0,
      now: ({ pale, burnt }) => [pale && `${pale} pale`, burnt && `${burnt} burnt`].filter(Boolean).join(', '),
    },
    flourish: {
      says: 'All tossed up high',
      met: ({ high }) => high === PANCAKES,
      now: ({ high }) => `${high} so far`,
    },
  },
  start: () => ({ served: 0, pale: 0, burnt: 0, high: 0 }),
  over: ({ served }) => served === PANCAKES,
};

export type Look = 'pale' | 'golden' | 'burnt';

/** What the plate shows. A burnt side is worse than a pale one. */
export function lookOf(sides: readonly number[]): Look {
  if (sides.some((side) => side >= BURNT)) return 'burnt';
  return sides.some((side) => side < PALE) ? 'pale' : 'golden';
}
