import { describe, expect, it } from 'vitest';
import { boxesOf, doorsOf, doorStep, HOUSE, keptFrom, nearestDoor, placedIn, wayTo, type Door } from '../src/game/house';
import type { Place } from '../src/game/places';
import { BODY_RADIUS, createMotion, pushOut } from '../src/robot/motion';
import { findRoute } from '../src/robot/route';
import bathroom from '../src/world/bathroom-boxes.json';
import kitchen from '../src/world/kitchen-boxes.json';
import living from '../src/world/living-boxes.json';

const furniture = { kitchen, living, bathroom };
const ROOMS = Object.keys(furniture) as (keyof typeof furniture)[];
const open = () => true;
const shut = () => false;
const solid = (place: keyof typeof furniture, passable: (to: Place) => boolean) =>
  boxesOf(place, furniture[place].filter((box) => box.solid), passable);
const last = <T>(list: T[]) => list[list.length - 1]!;

describe('the way through the house', () => {
  it('names each room to walk through, the goal last', () => {
    expect(wayTo('bathroom', 'kitchen')).toEqual(['living', 'kitchen']);
    expect(wayTo('kitchen', 'living')).toEqual(['living']);
    expect(wayTo('kitchen', 'kitchen')).toEqual([]);
  });

  it('says so when no door leads there yet', () => {
    expect(wayTo('kitchen', 'bedroom')).toBeNull();
  });

  it('has a door back for every door, in the wall across', () => {
    for (const place of ROOMS) {
      for (const door of doorsOf(place)) {
        const back = doorsOf(door.to).find(({ to }) => to === place)!;
        expect(back.side).toBe(-door.side);
      }
    }
  });
});

describe('a door', () => {
  const each = ROOMS.flatMap((place) => doorsOf(place).map((door) => [place, door.to, door] as [keyof typeof furniture, Place, Door]));

  it.each(each)('stops Bit in the %s while the %s is not there yet', (place, _, door) => {
    const beyond = { x: door.x + door.side * 0.6, z: door.z };
    const m = Object.assign(createMotion(), { x: door.x - door.side * 0.1, z: door.z });
    pushOut(m, BODY_RADIUS, solid(place, shut));
    expect(Math.abs(m.x)).toBeLessThanOrEqual(HOUSE[place].halfWidth - BODY_RADIUS + 0.001);
    const end = last(findRoute({ x: 0, z: 0.6 }, beyond, BODY_RADIUS, solid(place, shut)));
    expect(Math.abs(end.x)).toBeLessThan(HOUSE[place].halfWidth);
  });

  it.each(each)('lets Bit out of the %s once the %s is there', (place, _, door) => {
    const beyond = { x: door.x + door.side * 0.6, z: door.z };
    expect(last(findRoute({ x: 0, z: 0.6 }, beyond, BODY_RADIUS, solid(place, open)))).toEqual(beyond);
  });

  it.each(each)('has nothing in front of it in the %s', (place, _, door) => {
    expect(last(findRoute({ x: 0, z: 0.6 }, doorStep(door), BODY_RADIUS, solid(place, shut)))).toEqual(doorStep(door));
  });

  it('is the closest one to Bit', () => {
    expect(nearestDoor('living', { x: 2, z: 0 })?.to).toBe('kitchen');
    expect(nearestDoor('living', { x: -2, z: 0 })?.to).toBe('bathroom');
  });

  it('puts Bit down inside the next room, the same way along the wall and walking on', () => {
    const [door] = doorsOf('kitchen');
    const spot = placedIn('kitchen', door!, { x: door!.x - 0.3, z: door!.z + 0.12 });
    expect(spot.z).toBeCloseTo(door!.z + 0.12);
    expect(spot.x).toBeGreaterThan(0);
    expect(spot.x).toBeLessThan(HOUSE.living.halfWidth);
  });
});

describe('the rooms that stay loaded', () => {
  it('are the one Bit is in, the ones next to it, and the kitchen, where every day starts', () => {
    expect(keptFrom('kitchen')).toEqual(['kitchen', 'living']);
    expect(keptFrom('living')).toEqual(['kitchen', 'living', 'bathroom']);
    expect(keptFrom('bathroom')).toEqual(['kitchen', 'living', 'bathroom']);
  });
});

describe('the living room', () => {
  // The places the coming chores need, in the axes of the game.
  it.each([
    ['the left window', { x: -1.41, z: -1.8 }],
    ['the right window', { x: 1.41, z: -1.8 }],
    ['the bookcase', { x: -2.1, z: -1.58 }],
    ['the toy box', { x: -2, z: -0.81 }],
    ['the sofa', { x: 0, z: -1 }],
    ['the trumpet', { x: 2.1, z: -1.5 }],
  ])('lets Bit stand at %s', (_, spot) => {
    expect(last(findRoute({ x: 2.4, z: 0.6 }, spot, BODY_RADIUS, solid('living', shut)))).toEqual(spot);
  });
});
