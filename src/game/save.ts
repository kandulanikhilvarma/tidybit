import { payFor } from './bolts';
import { CARDS, CHORE_IDS, HANDS, type ChoreId, type Hand } from './chores';

/** Everything the game remembers about a player. */
export interface Save {
  version: 1;
  /** Goes up by one with each write, so two open tabs can tell which one is further along. */
  turn: number;
  day: number;
  /** Today's finished chores, with the stars each one earned. */
  done: Partial<Record<ChoreId, number>>;
  bolts: number;
  /** Finished chores that used each hand action. */
  uses: Record<Hand, number>;
  owned: string[];
  worn: Record<string, string>;
}

export const NEW_SAVE: Save = {
  version: 1,
  turn: 0,
  day: 1,
  done: {},
  bolts: 0,
  uses: Object.fromEntries(HANDS.map((hand) => [hand, 0])) as Save['uses'],
  owned: [],
  worn: {},
};

export type Trouble = 'none' | 'damaged' | 'newer';

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value);
const loose = (value: unknown): Loose => (isObject(value) ? value : {});
const isText = (value: unknown): value is string => typeof value === 'string';
const isCount = (value: unknown, from: number, to = Infinity): value is number =>
  Number.isSafeInteger(value) && (value as number) >= from && (value as number) <= to;

/** Takes what it can from saved text. Anything missing or odd starts as new. */
export function parseSave(text: string | null): { save: Save; trouble: Trouble } {
  if (text === null) return { save: NEW_SAVE, trouble: 'none' };
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch {
    return { save: NEW_SAVE, trouble: 'damaged' };
  }
  if (!isObject(saved) || !isCount(saved.version, 1)) return { save: NEW_SAVE, trouble: 'damaged' };
  if (saved.version > NEW_SAVE.version) return { save: NEW_SAVE, trouble: 'newer' };

  const { turn, day, bolts, owned } = saved;
  const done = loose(saved.done);
  const uses = loose(saved.uses);
  return {
    save: {
      version: 1,
      turn: isCount(turn, 0) ? turn : NEW_SAVE.turn,
      day: isCount(day, 1) ? day : NEW_SAVE.day,
      done: Object.fromEntries(CHORE_IDS.filter((id) => isCount(done[id], 1, 3)).map((id) => [id, done[id]])),
      bolts: isCount(bolts, 0) ? bolts : NEW_SAVE.bolts,
      uses: Object.fromEntries(HANDS.map((hand) => [hand, isCount(uses[hand], 0) ? uses[hand] : 0])) as Save['uses'],
      owned: Array.isArray(owned) ? owned.filter(isText) : [],
      worn: Object.fromEntries(Object.entries(loose(saved.worn)).filter(([, item]) => isText(item))) as Save['worn'],
    },
    trouble: 'none',
  };
}

/**
 * The save after a chore. Doing it again the same day can add stars and never takes one away. It pays for
 * new stars only, but it is always practice.
 */
export function withChore(save: Save, id: ChoreId, stars: number): Save {
  const before = save.done[id] ?? 0;
  const uses = { ...save.uses };
  for (const hand of CARDS[id].hands) uses[hand]++;
  return {
    ...save,
    turn: save.turn + 1,
    done: { ...save.done, [id]: Math.max(stars, before) },
    bolts: save.bolts + payFor(before, stars),
    uses,
  };
}

/** The save on the next morning. What was finished today is counted already, in the bolts and the practice. */
export function withNextDay(save: Save): Save {
  return { ...save, turn: save.turn + 1, day: save.day + 1, done: {} };
}
