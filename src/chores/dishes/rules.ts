import type { Chore } from '../../game/chore';

export const DISH_COUNT = 5;
/** From here on the last scraps go by themselves and the dish is ready to rinse. */
export const SCRUBBED = 0.95;
/** Clean enough for a hasty player to turn on the tap. What is still stuck on stays as spots. */
export const HASTY = 0.6;
/** Metres a second. A dish that lands in the rack quicker than this chips. */
export const CHIP_SPEED = 2.5;
/** Once round the dish, all in one direction. Scrubbing to and fro adds up to nothing. */
export const ROUND = Math.PI * 2;

export interface DishWork {
  racked: number;
  spotty: number;
  chipped: number;
  /** Dishes scrubbed in circles. */
  circled: number;
}

export const DISHES: Chore<DishWork> = {
  name: 'Wash the dishes',
  goals: {
    done: { says: `All ${DISH_COUNT} in the rack`, met: ({ racked }) => racked === DISH_COUNT },
    neat: {
      says: 'No spots, nothing chipped',
      met: ({ spotty, chipped }) => spotty + chipped === 0,
      now: ({ spotty, chipped }) => [spotty && `${spotty} spotty`, chipped && `${chipped} chipped`].filter(Boolean).join(', '),
    },
    flourish: {
      says: 'All scrubbed in circles',
      met: ({ circled }) => circled === DISH_COUNT,
      now: ({ circled }) => `${circled} so far`,
    },
  },
  start: () => ({ racked: 0, spotty: 0, chipped: 0, circled: 0 }),
  over: ({ racked }) => racked === DISH_COUNT,
};

/** Shorter moves than this are the hand shaking. */
const STROKE = 0.006;
/** A sharper turn than this is a change of mind, and it says nothing about which way round. */
const CORNER = 2.3;

/** Adds up how far the strokes of a sponge have turned. */
export function createRounds() {
  let fromX = NaN;
  let fromZ = NaN;
  let heading = NaN;
  let turned = 0;
  return {
    /** Radians, whichever way round. */
    get turned() {
      return Math.abs(turned);
    },
    follow(x: number, z: number) {
      const dx = x - fromX;
      const dz = z - fromZ;
      const length = Math.hypot(dx, dz);
      if (length < STROKE) return;
      fromX = x;
      fromZ = z;
      if (Number.isNaN(length)) return;
      const now = Math.atan2(dz, dx);
      const turn = Math.atan2(Math.sin(now - heading), Math.cos(now - heading));
      if (Math.abs(turn) < CORNER) turned += turn;
      heading = now;
    },
    /** The sponge came off, so the next stroke has nothing to turn from. */
    lift() {
      fromX = fromZ = heading = NaN;
    },
    reset() {
      this.lift();
      turned = 0;
    },
  };
}
