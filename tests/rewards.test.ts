import { describe, expect, it } from 'vitest';
import { createCooking } from '../src/chores/breakfast/cooking';
import { BREAKFAST, HIGH_FLICK } from '../src/chores/breakfast/rules';
import type { Meal } from '../src/chores/dishes/meals';
import { createWashing, HOLD, type Phase } from '../src/chores/dishes/washing';
import { DISHES } from '../src/chores/dishes/rules';
import { payFor } from '../src/game/bolts';
import { createRun } from '../src/game/chore';
import { NEW_SAVE, withChore } from '../src/game/save';
import { easeOf, levelOf } from '../src/game/skills';

const DT = 1 / 60;

describe('bolts', () => {
  it('pays 10 for done and 5 more for each star after it', () => {
    expect([payFor(0, 1), payFor(0, 2), payFor(0, 3)]).toEqual([10, 15, 20]);
  });

  it('pays only for the stars that are new', () => {
    expect([payFor(1, 3), payFor(2, 3), payFor(3, 3), payFor(3, 1), payFor(0, 0)]).toEqual([10, 5, 0, 0, 0]);
  });

  it('pays the same however many goes the stars took', () => {
    const once = withChore(NEW_SAVE, 'counters', 3);
    const twice = withChore(withChore(NEW_SAVE, 'counters', 1), 'counters', 3);
    expect(once.bolts).toBe(20);
    expect(twice.bolts).toBe(20);
    expect(withChore(once, 'counters', 3).bolts).toBe(20);
    expect(withChore(once, 'counters', 1).bolts).toBe(20);
    expect(withChore(once, 'dishes', 2).bolts).toBe(35);
  });
});

describe('skills', () => {
  it('go up after 2, 5, 9 and 14 finished chores', () => {
    const levels = Array.from({ length: 17 }, (_, uses) => levelOf(uses));
    expect(levels).toEqual([1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 4, 5, 5, 5]);
  });

  it('make each level easier than the last', () => {
    expect([1, 2, 3, 4, 5].map(easeOf)).toEqual([1, 1.06, 1.12, 1.18, 1.25]);
  });

  it('grow in the hands a chore uses, and in no others', () => {
    const once = withChore(NEW_SAVE, 'dishes', 1);
    expect(once.uses).toEqual({ ...NEW_SAVE.uses, scrub: 1, carry: 1 });
    expect(withChore(once, 'breakfast', 3).uses).toEqual({ ...once.uses, pour: 1, aim: 1 });
    expect(NEW_SAVE.uses.scrub).toBe(0);
  });

  it('grow with practice, also when a chore is done again the same day', () => {
    const again = withChore(withChore(NEW_SAVE, 'counters', 3), 'counters', 3);
    expect(levelOf(again.uses.wipe)).toBe(2);
  });
});

/** Washes one dish, going round it at this many radians a second, and says how long the scrubbing took. */
function scrubADish(ease?: number, speed = 6, shape: Meal['shape'] = 'saucer') {
  const run = createRun(DISHES);
  const washing = ease ? createWashing(() => run.work, (hand) => (hand === 'scrub' ? ease : 1)) : createWashing(() => run.work);
  const input = { ready: true, held: false, presses: 0, tap: false, aim: { x: 0, z: 0 }, pull: HOLD.x };
  for (const dish of washing.dishes) if (dish.meal.shape !== shape) dish.place = 'rack';
  const until = (phase: Phase, each = () => {}) => {
    let seconds = 0;
    for (; washing.phase !== phase; seconds += DT) {
      if (seconds > 60) throw new Error(`still in ${washing.phase}`);
      each();
      washing.step(input, DT);
    }
    return seconds;
  };
  until('scrub');
  Object.assign(input, { held: true, presses: 1 });
  let t = 0;
  const seconds = until('soapy', () => {
    const away = washing.dish!.radius * (0.45 + 0.4 * Math.cos(t * 0.9));
    input.aim = { x: Math.cos(t * speed) * away, z: Math.sin(t * speed) * away };
    t += DT;
  });
  // Water, then the rack, and a click for each.
  Object.assign(input, { held: false, presses: 2 });
  until('rack');
  input.presses++;
  until('idle');
  return { seconds, work: run.work };
}

/** One pancake, turned over by moving the pan up at this many metres a second. */
function flipAt(speed: number, ease?: number) {
  const run = createRun(BREAKFAST);
  const cooking = ease ? createCooking(() => run.work, (hand) => (hand === 'aim' ? ease : 1)) : createCooking(() => run.work);
  const input = { ready: true, held: false, presses: 0, plate: false, aim: { x: 0, z: 0 }, pull: { x: 0, y: 0 } };
  let t = 0;
  const until = (done: () => boolean, each = () => {}) => {
    for (const start = t; !done(); t += DT) {
      if (t - start > 40) throw new Error(`still in ${cooking.phase}`);
      each();
      cooking.step(input, DT);
    }
  };
  const press = () => { Object.assign(input, { held: true, presses: input.presses + 1 }); };
  // Taps through the eggs, stirs, then fills the pan.
  until(() => cooking.phase === 'whisk', () => { if (cooking.phase === 'crack') press(); });
  press();
  until(() => cooking.phase === 'pour', () => { input.aim = { x: Math.cos(t * 9) * 0.05, z: Math.sin(t * 9) * 0.05 }; });
  press();
  until(() => cooking.phase === 'cook');
  input.held = false;
  until(() => cooking.cake!.sides[0] >= 1);
  press();
  cooking.step(input, DT);
  until(() => cooking.phase === 'toss', () => { input.pull.y += speed * DT; });
  return cooking.tossed;
}

describe('a practised hand', () => {
  it('plays exactly as before at the first level', () => {
    expect(scrubADish(1).seconds).toBe(scrubADish().seconds);
    for (const speed of [HIGH_FLICK * 0.9, HIGH_FLICK * 1.3]) expect(flipAt(speed, 1)).toBe(flipAt(speed));
  });

  it('gets the dishes clean sooner', () => {
    // One hand speed alone says little: some circles happen to fit a dish.
    const goes = (['plate', 'bowl', 'saucer'] as const).flatMap((shape) => [2, 3, 4.5, 6, 8].map((speed) => [speed, shape] as const));
    const times = [1, 2, 3, 4, 5].map((level) => goes.reduce((sum, go) => sum + scrubADish(easeOf(level), ...go).seconds, 0));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(times[4]).toBeLessThan(times[0]! * 0.8);
  });

  it('never misses a star that a first try would have earned', () => {
    // Saucers are clean soonest, so they leave the least time to go round.
    let earned = 0;
    for (let speed = 1; speed <= 4; speed += 0.125) {
      if (!scrubADish(1, speed).work.circled) continue;
      earned++;
      for (const level of [2, 3, 4, 5]) expect(scrubADish(easeOf(level), speed).work.circled, `level ${level} at ${speed}`).toBe(1);
    }
    expect(earned).toBeGreaterThan(5);
  });

  it('sends a pancake high with a gentler flick', () => {
    const gentle = HIGH_FLICK * 0.9;
    expect([flipAt(gentle, easeOf(1)), flipAt(gentle, easeOf(5))]).toEqual([false, true]);
    // A slow lift stays a slow lift.
    expect(flipAt(HIGH_FLICK * 0.5, easeOf(5))).toBe(false);
  });
});
