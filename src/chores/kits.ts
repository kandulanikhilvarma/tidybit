import { breakfast } from './breakfast/kit';
import { counters } from './counters/kit';
import { dishes } from './dishes/kit';
import type { Kit } from './kit';

/** The chores that can be played, in the order of June's note. */
export const KITS: readonly Kit[] = [counters, dishes, breakfast];
