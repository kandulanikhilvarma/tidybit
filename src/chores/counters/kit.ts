import { handFor, standFor } from '../../robot/wiping';
import type { Kit } from '../kit';
import { createBreakfast } from './breakfast';
import { Grime } from './Grime';
import { COUNTERS } from './rules';
import { WipeHint } from './WipeHint';

export const counters: Kit<'counters'> = {
  id: 'counters',
  rules: COUNTERS,
  lay: createBreakfast,
  finish: (dirt) => dirt.clear(),
  /** Goes to the worst of the mess. The player does the rest. */
  begin(stage) {
    const [worst] = stage.things.counters.heaps();
    if (worst) stage.errand = { route: stage.routeTo(standFor(worst.x, handFor(worst.x, null))), touch: null, wipe: null };
  },
  Scene: Grime,
  Hint: WipeHint,
};
