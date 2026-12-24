import { CARDS, CHORE_IDS, type Card, type ChoreId } from './chores';

export type Cards = Readonly<Record<ChoreId, Card>>;

export interface DayPlan {
  readonly day: number;
  readonly chapter: 1 | 2 | 3;
  /** What June's note lists. */
  readonly chores: readonly ChoreId[];
  /** Those the day cannot end without. */
  readonly must: readonly ChoreId[];
  readonly note: string;
}

const CHAPTER_DAYS = 6;
const LISTED = 5;
/** So many finished chores make a day, and no note has fewer. */
const ENOUGH = 3;
/** From this day a chore gets a rest after two days in a row. Before it there are too few to choose from. */
const RESTS_FROM = 7;

const LAST_DAYS: Readonly<Record<number, readonly ChoreId[]>> = {
  6: ['tidy', 'bread', 'dinner'],
  12: ['mop', 'drain', 'line'],
  18: ['counters', 'windows', 'tub', 'iron', 'bed'],
};

/** From day 1. June is not seen until phase 3, so her notes are all there is of her. */
const NOTES = [
  'Welcome! Any order you like.',
  'The shopping is on the counter. Crumb has been in the toy box again.',
  'You can have the vacuum today. Crumb will hide, as always.',
  'Bins go out this morning. The shelves could do with a dust, too.',
  'Friends are coming to dinner tomorrow, so bread today, please.',
  'Dinner party tonight! Tidy room, fresh bread, something hot. Then I can do the talking.',
  'Rain all week, they say. A good time to start on the bathroom and the laundry.',
  'I could not find myself in the mirror this morning. Can you?',
  'Mind the paw prints. Crumb went out in the rain, and came straight back in.',
  'Nothing will dry outside, so I put a line up in the laundry.',
  'The bath will not empty and my good shirt is a mess. I am sorry about both.',
  'There is a storm tonight. Clear the drain, dry the floor and get the washing up before it comes.',
  'The rain is gone. Come up the stairs today, and mind the third one.',
  'My clothes have been on that chair since spring. Not this one.',
  'An old friend is taking me to lunch tomorrow. Pick me something to wear?',
  'Lunch is not until one, so I am staying in bed. Is there breakfast up here?',
  'A quiet day. Tomorrow we do the whole house, so go easy.',
  'The big spring clean! One job in every room, and then we sit down.',
];
/** Until every chore that has opened by then is built, because the day's own note may talk about any of them. */
const PLAIN_NOTE = 'Any order you like.';

/** What the day holds. It follows from the day alone, so a save needs no more than the number. */
export function planDay(day: number, cards: Cards = CARDS): DayPlan {
  const built = CHORE_IDS.filter((id) => cards[id].built);
  const mustOn = (day: number) => (LAST_DAYS[day] ?? []).filter((id) => cards[id].built);
  const notes: ChoreId[][] = [];
  for (let each = 1; each <= day; each++) notes.push(listFor(each));

  function listFor(each: number): ChoreId[] {
    const times = (id: ChoreId) => notes.filter((note) => note.includes(id)).length;
    const lastSeen = (id: ChoreId) => notes.findLastIndex((note) => note.includes(id));
    const worn = (id: ChoreId) => each >= RESTS_FROM && notes.slice(-2).every((note) => note.includes(id));
    const saved = mustOn(each + 1);

    const open = built.filter((id) => cards[id].opens <= each);
    const list = [...new Set([...mustOn(each), ...open.filter((id) => cards[id].opens === each)])];
    // The ones that have come up least go first, and of those the ones not seen for longest.
    const others = open.filter((id) => !list.includes(id)).sort((a, b) => times(a) - times(b) || lastSeen(a) - lastSeen(b));
    const fresh = others.filter((id) => !worn(id) && !saved.includes(id));
    list.push(...fresh.slice(0, Math.max(LISTED - list.length, 0)));
    const spare = others.filter((id) => !list.includes(id));
    list.push(...spare.slice(0, Math.max(ENOUGH - list.length, 0)));
    return CHORE_IDS.filter((id) => list.includes(id));
  }

  const whole = CHORE_IDS.every((id) => cards[id].built || cards[id].opens > day);
  return {
    day,
    chapter: Math.min(Math.ceil(day / CHAPTER_DAYS), 3) as DayPlan['chapter'],
    chores: notes.at(-1) ?? [],
    must: mustOn(day),
    note: (whole && NOTES[day - 1]) || PLAIN_NOTE,
  };
}

/** `done` holds the stars of each chore finished today. */
export function mayEnd({ chores, must }: DayPlan, done: Readonly<Partial<Record<ChoreId, number>>>): boolean {
  const finished = (id: ChoreId) => (done[id] ?? 0) > 0;
  return chores.filter(finished).length >= ENOUGH && must.every(finished);
}

const MORNING = 8 * 60 + 12;
const EVENING = 21 * 60;
const PER_CHORE = 112;

/** The time in the house. Only finished chores move it on. */
export function clockAt(finished: number): string {
  const minutes = Math.min(MORNING + finished * PER_CHORE, EVENING);
  return [Math.floor(minutes / 60), minutes % 60].map((part) => String(part).padStart(2, '0')).join(':');
}
