import type { ComponentType } from 'react';
import type { Stage } from '../app/stage';
import type { Chore } from '../game/chore';
import { CARDS, CHORE_IDS, type ChoreId } from '../game/chores';
import type { Ease } from '../game/skills';
import type { Cooking } from './breakfast/cooking';
import type { BreakfastWork } from './breakfast/rules';
import type { CounterWork } from './counters/rules';
import type { Dirt } from './dirt';
import type { DishWork } from './dishes/rules';
import type { Washing } from './dishes/washing';

/** What each chore keeps: how far the work is, and the things it moves about. A new chore adds its line. */
export interface Built {
  counters: { work: CounterWork; things: Dirt };
  dishes: { work: DishWork; things: Washing };
  breakfast: { work: BreakfastWork; things: Cooking };
}

export type BuiltId = keyof Built & ChoreId;
export const BUILT = CHORE_IDS.filter((id): id is BuiltId => CARDS[id].built);

/** All that a chore's own folder hands to the game. Nothing else in the game knows how the chore works. */
export interface Kit<Id extends BuiltId = BuiltId> {
  readonly id: Id;
  readonly rules: Chore<Built[Id]['work']>;
  /**
   * Lays out the mess. `work` hands over the go in hand, which changes when the chore starts again, and
   * `ease` says how practised a hand is.
   */
  lay(work: () => Built[Id]['work'], ease: Ease): Built[Id]['things'];
  /** Leaves everything the way it is once the chore is done. */
  finish(things: Built[Id]['things']): void;
  /** Sends Bit to it. */
  begin(stage: Stage): void;
  /** What there is to see in the room. */
  readonly Scene: ComponentType<{ stage: Stage }>;
  /** The paper tag that says what to do next. */
  readonly Hint: ComponentType<{ stage: Stage }>;
}
