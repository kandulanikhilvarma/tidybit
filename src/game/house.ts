import type { Box } from '../robot/motion';
import type { Spot } from '../robot/route';
import { PLACES, type Place } from './places';

/** Half the size of each room's floor, in metres. The same numbers are in art/blender. */
export const HOUSE: Readonly<Record<Place, { halfWidth: number; halfDepth: number }>> = {
  kitchen: { halfWidth: 3, halfDepth: 2.3 },
  living: { halfWidth: 3, halfDepth: 2.3 },
  bathroom: { halfWidth: 2.2, halfDepth: 2.3 },
  laundry: { halfWidth: 3, halfDepth: 2.3 },
  bedroom: { halfWidth: 3, halfDepth: 2.3 },
};

/** Where every day starts and ends. */
export const HOME_PLACE: Place = 'kitchen';

/** Every opening is this stretch of a side wall, so Bit comes out where it went in. DOORS in art/blender agrees. */
export const GAP = { from: 0.1, to: 1.1 };
/** The wall itself, between two rooms. */
export const WALL = 0.1;
/** How far the opening goes on behind the wall, for Bit to step into. */
export const BEYOND = 1;

/** Each door joins the left wall of the first room to the right wall of the second. */
const DOORS: readonly (readonly [Place, Place])[] = [['kitchen', 'living'], ['living', 'bathroom']];

/** A door as it is from inside one room. */
export interface Door extends Spot {
  to: Place;
  /** -1 in the left wall, 1 in the right. */
  side: -1 | 1;
}

const MIDDLE = (GAP.from + GAP.to) / 2;
const doorIn = (place: Place, to: Place, side: -1 | 1): Door => ({ to, side, x: side * HOUSE[place].halfWidth, z: MIDDLE });

const ALL_DOORS = Object.fromEntries(PLACES.map((place) => [
  place,
  DOORS.flatMap(([right, left]) => (right === place ? [doorIn(place, left, -1)] : left === place ? [doorIn(place, right, 1)] : [])),
])) as unknown as Readonly<Record<Place, readonly Door[]>>;

export const doorsOf = (place: Place) => ALL_DOORS[place];

export const gapTo = (door: Door, at: Spot) => Math.hypot(door.x - at.x, door.z - at.z);

export function nearestDoor(place: Place, at: Spot): Door | null {
  return doorsOf(place).reduce<Door | null>((best, door) => (!best || gapTo(door, at) < gapTo(best, at) ? door : best), null);
}

/** The rooms to walk through, the goal last. Null when no door leads there. */
export function wayTo(from: Place, to: Place): Place[] | null {
  const ways: Place[][] = [[from]];
  const seen = new Set([from]);
  for (const way of ways) {
    const at = way[way.length - 1]!;
    if (at === to) return way.slice(1);
    for (const next of doorsOf(at)) {
      if (seen.has(next.to)) continue;
      seen.add(next.to);
      ways.push([...way, next.to]);
    }
  }
  return null;
}

/** Where Bit waits for a door to open. */
export const doorStep = (door: Door): Spot => ({ x: door.x - door.side * 0.5, z: door.z });
/** Where Bit walks to when it goes through. */
export const throughDoor = (door: Door): Spot => ({ x: door.x + door.side * 0.6, z: door.z });

/** Past the wall, this far, Bit is on its way to the next room. */
const LEFT = 0.05;
export const hasLeft = (door: Door, at: Spot) => (at.x - door.x) * door.side > LEFT && at.z > GAP.from && at.z < GAP.to;

/** Where Bit is in the next room once it is through `door`: just inside, and as far along the wall as before. */
export function placedIn(from: Place, door: Door, at: Spot): Spot {
  const { x, side } = doorsOf(door.to).find(({ to }) => to === from)!;
  return { x: x - side * 0.2, z: at.z };
}

/** How far each room lies from the kitchen, from middle to middle. Sounds in one room are heard from another by this. */
export const EAST: Readonly<Partial<Record<Place, number>>> = DOORS.reduce<Partial<Record<Place, number>>>((east, [right, left]) => ({
  ...east, [left]: east[right]! - HOUSE[right].halfWidth - WALL - HOUSE[left].halfWidth,
}), { [HOME_PLACE]: 0 });

/** The rooms worth keeping in memory while Bit is in `place`. */
export function keptFrom(place: Place): Place[] {
  return PLACES.filter((other) => other === HOME_PLACE || other === place || doorsOf(place).some(({ to }) => to === other));
}

/** What Bit cannot walk through: furniture, the four walls, and every door that does not open yet. */
export function boxesOf(place: Place, furniture: readonly Box[], open: (to: Place) => boolean): Box[] {
  const { halfWidth, halfDepth } = HOUSE[place];
  const boxes: Box[] = [
    ...furniture,
    { x: 0, z: halfDepth + 1, halfX: halfWidth + 2, halfZ: 1 },
    { x: 0, z: -halfDepth - 1, halfX: halfWidth + 2, halfZ: 1 },
  ];
  for (const side of [-1, 1] as const) {
    const door = doorsOf(place).find((door) => door.side === side);
    const wall = (from: number, to: number, start = 0) =>
      boxes.push({ x: side * (halfWidth + start + 1), z: (from + to) / 2, halfX: 1, halfZ: (to - from) / 2 });
    if (!door || !open(door.to)) wall(-halfDepth - 2, halfDepth + 2);
    else {
      wall(-halfDepth - 2, GAP.from);
      wall(GAP.to, halfDepth + 2);
      wall(GAP.from, GAP.to, BEYOND);
    }
  }
  return boxes;
}
