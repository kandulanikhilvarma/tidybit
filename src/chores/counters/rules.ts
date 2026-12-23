import type { Chore } from '../../game/chore';

/** Most of it. From here on the grime that is left starts to glow. */
export const MOSTLY = 0.75;
/** Enough to call it spotless. The last scraps go by themselves. */
export const SPOTLESS = 0.95;
/** A scripted careful player needed 2 and a hasty one 12, so this rewards care without asking for perfection. */
export const FEW_WIPES = 8;

export interface CounterWork {
  /** 0 to 1. */
  clean: number;
  /** Times the cloth went down and took something off. */
  wipes: number;
  /** The press the last wipe belongs to. */
  press: object | null;
}

export const COUNTERS: Chore<CounterWork> = {
  name: 'Wipe the worktops',
  goals: {
    done: { says: 'Most of it gone', met: ({ clean }) => clean >= MOSTLY },
    neat: { says: '95% clean', met: ({ clean }) => clean >= SPOTLESS },
    flourish: {
      says: `Within ${FEW_WIPES} wipes`,
      met: ({ wipes }) => wipes <= FEW_WIPES,
      now: ({ wipes }) => `${wipes} used`,
    },
  },
  start: () => ({ clean: 0, wipes: 0, press: null }),
  over: ({ clean }) => clean >= SPOTLESS,
};

/** Call when grime comes off. However long the player keeps holding, one press is one wipe. */
export function countWipe(work: CounterWork, press: object) {
  if (work.press === press) return;
  work.press = press;
  work.wipes++;
}
