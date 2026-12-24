import type { Hand } from './chores';

export type Level = 1 | 2 | 3 | 4 | 5;

/** Finished chores it takes to reach levels 2 to 5. */
const REACHED_AT = [2, 5, 9, 14] as const;
const EASE = [1, 1.06, 1.12, 1.18, 1.25] as const;

export function levelOf(uses: number): Level {
  return (1 + REACHED_AT.filter((needed) => uses >= needed).length) as Level;
}

/** How much wider, quicker or steadier a hand is than on the first day. */
export function easeOf(level: number): number {
  return EASE[level - 1]!;
}

/** How easy the player's own hands make things. Chores ask for it each time, because it grows during play. */
export type Ease = (hand: Hand) => number;

export const FIRST_DAY: Ease = () => 1;
