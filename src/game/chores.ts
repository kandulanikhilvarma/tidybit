import type { Place } from './places';

/** The hand actions a player gets better at. */
export const HANDS = ['wipe', 'scrub', 'carry', 'sort', 'pour', 'cut', 'aim', 'steer'] as const;
export type Hand = (typeof HANDS)[number];

export interface Card {
  readonly name: string;
  readonly place: Place;
  /** The day it first turns up on June's note. */
  readonly opens: number;
  readonly hands: readonly Hand[];
  /** It can be played. The others are planned, and the game leaves them out until then. */
  readonly built: boolean;
}

const card = (name: string, place: Place, opens: number, ...hands: Hand[]): Card => ({ name, place, opens, hands, built: false });
const built = (planned: Card): Card => ({ ...planned, built: true });

/** Every chore in the house. June's note lists them in this order. */
export const CARDS = {
  counters: built(card('Wipe the worktops', 'kitchen', 1, 'wipe')),
  dishes: built(card('Wash the dishes', 'kitchen', 1, 'scrub', 'carry')),
  breakfast: built(card('Make breakfast', 'kitchen', 1, 'pour', 'aim')),
  groceries: card('Put groceries away', 'kitchen', 2, 'sort', 'carry'),
  rubbish: card('Take out rubbish', 'kitchen', 4, 'sort', 'steer'),
  bread: card('Bake bread', 'kitchen', 5, 'scrub', 'cut'),
  dinner: card('Cook dinner', 'kitchen', 6, 'cut', 'pour'),

  tidy: card('Tidy toys and books', 'living', 2, 'aim', 'sort'),
  vacuum: card('Vacuum', 'living', 3, 'steer'),
  dust: card('Dust shelves', 'living', 4, 'wipe'),
  cushions: card('Plump cushions', 'living', 5, 'carry'),
  windows: card('Clean windows', 'living', 5, 'wipe'),

  tub: card('Scrub the tub', 'bathroom', 7, 'scrub', 'pour'),
  mirror: card('Mirror', 'bathroom', 8, 'wipe', 'aim'),
  mop: card('Mop the floor', 'bathroom', 9, 'steer'),
  towels: card('Restock towels', 'bathroom', 10, 'carry', 'sort'),
  drain: card('Unclog the drain', 'bathroom', 11, 'scrub'),

  wash: card('Sort the wash', 'laundry', 7, 'sort', 'aim'),
  machine: card('Run the machine', 'laundry', 8, 'pour', 'sort'),
  socks: card('Pair socks', 'laundry', 9, 'sort'),
  line: card('Hang out washing', 'laundry', 10, 'carry', 'aim'),
  iron: card('Iron', 'laundry', 11, 'steer'),

  bed: card('Make the bed', 'bedroom', 13, 'carry'),
  clothes: card('Put clothes away', 'bedroom', 14, 'sort', 'carry'),
  outfit: card("Lay out tomorrow's outfit", 'bedroom', 15, 'sort'),
  tray: card('Breakfast in bed', 'bedroom', 16, 'carry', 'steer'),
} satisfies Record<string, Card>;

export type ChoreId = keyof typeof CARDS;
export const CHORE_IDS = Object.keys(CARDS) as ChoreId[];
