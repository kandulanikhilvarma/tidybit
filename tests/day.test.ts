import { describe, expect, it } from 'vitest';
import { CARDS, CHORE_IDS, type ChoreId } from '../src/game/chores';
import { clockAt, mayEnd, planDay, thanksFor, type Cards } from '../src/game/day';

const withBuilt = (isBuilt: (id: ChoreId) => boolean) =>
  Object.fromEntries(CHORE_IDS.map((id) => [id, { ...CARDS[id], built: isBuilt(id) }])) as Cards;

const DAYS = Array.from({ length: 18 }, (_, i) => i + 1);
const everything = withBuilt(() => true);
const plans = DAYS.map((day) => planDay(day, everything));
const on = (day: number) => plans[day - 1]!.chores;
const opening = (day: number) => CHORE_IDS.filter((id) => CARDS[id].opens === day);

describe("June's note, once the whole house is built", () => {
  it('is the same whenever it is asked for', () => {
    expect(DAYS.map((day) => planDay(day, everything))).toEqual(plans);
  });

  it('lists three chores on day 1 and five on every later day, none of them twice', () => {
    expect(plans.map(({ chores }) => chores.length)).toEqual([3, ...Array(17).fill(5)]);
    for (const { chores } of plans) expect(new Set(chores).size).toBe(chores.length);
  });

  it('never lists a chore before it opens, and always on the day it does', () => {
    for (const day of DAYS) {
      for (const id of on(day)) expect(CARDS[id].opens, `${id} on day ${day}`).toBeLessThanOrEqual(day);
      expect(on(day)).toEqual(expect.arrayContaining(opening(day)));
    }
  });

  it('brings up all 26', () => {
    expect(new Set(plans.flatMap(({ chores }) => chores)).size).toBe(26);
  });

  it('gives every chore a rest after two days in a row, from day 7', () => {
    for (const day of DAYS.slice(6)) {
      const worn = on(day).filter((id) => on(day - 1).includes(id) && on(day - 2).includes(id));
      expect(worn, `day ${day}`).toEqual([]);
    }
  });

  it('ends each chapter with its own chores, kept off the note the day before unless they open then', () => {
    const last: Record<number, ChoreId[]> = {
      6: ['tidy', 'bread', 'dinner'],
      12: ['mop', 'drain', 'line'],
      18: ['counters', 'windows', 'tub', 'iron', 'bed'],
    };
    for (const { day, must, chores } of plans) {
      expect(must).toEqual(last[day] ?? []);
      expect(chores).toEqual(expect.arrayContaining([...must]));
      const early = must.filter((id) => on(day - 1).includes(id));
      expect(early).toEqual(must.filter((id) => CARDS[id].opens === day - 1));
    }
  });

  it('has three chapters of six days', () => {
    expect(plans.map(({ chapter }) => chapter)).toEqual(DAYS.map((day) => Math.ceil(day / 6)));
  });

  it('says something different every day', () => {
    expect(new Set(plans.map(({ note }) => note)).size).toBe(18);
  });
});

describe('while rooms are missing', () => {
  const stages: [string, Cards][] = [
    ['three chores', CARDS],
    ['the kitchen', withBuilt((id) => CARDS[id].place === 'kitchen')],
    ['two rooms', withBuilt((id) => ['kitchen', 'living'].includes(CARDS[id].place))],
  ];

  it.each(stages)('with %s built, lists only those, and never fewer than three', (_, cards) => {
    for (const day of DAYS) {
      const { chores, must } = planDay(day, cards);
      expect(chores.length).toBeGreaterThanOrEqual(3);
      expect(chores.length).toBeLessThanOrEqual(5);
      expect(new Set(chores).size).toBe(chores.length);
      for (const id of [...chores, ...must]) expect(cards[id].built && cards[id].opens <= day, `${id} on day ${day}`).toBe(true);
      expect(chores).toEqual(expect.arrayContaining([...must]));
    }
  });

  it('keeps quiet about chores that are not there', () => {
    const firstThree = withBuilt((id) => ['counters', 'dishes', 'breakfast'].includes(id));
    expect(planDay(1, firstThree).note).toBe(plans[0]!.note);
    for (const day of DAYS.slice(1)) expect(planDay(day, firstThree).note, `day ${day}`).toBe('Any order you like.');
  });
});

describe('the end of a day', () => {
  const finish = (ids: readonly ChoreId[]) => Object.fromEntries(ids.map((id) => [id, 1]));

  it('may come after any three chores', () => {
    const plan = planDay(8, everything);
    expect(mayEnd(plan, finish(plan.chores.slice(0, 2)))).toBe(false);
    expect(mayEnd(plan, finish(plan.chores.slice(0, 3)))).toBe(true);
    expect(mayEnd(plan, finish(plan.chores.slice(2)))).toBe(true);
  });

  it('counts only finished chores that are on the note', () => {
    const plan = planDay(8, everything);
    const [first, second, third] = plan.chores;
    const other = CHORE_IDS.find((id) => !plan.chores.includes(id))!;
    expect(mayEnd(plan, finish([first!, second!, other]))).toBe(false);
    expect(mayEnd(plan, { ...finish([first!, second!]), [third!]: 0 })).toBe(false);
  });

  it('waits for the chores a chapter ends with', () => {
    for (const day of [6, 12, 18]) {
      const plan = planDay(day, everything);
      for (const id of plan.must) expect(mayEnd(plan, finish(plan.chores.filter((each) => each !== id)))).toBe(false);
      expect(mayEnd(plan, finish(plan.must))).toBe(true);
    }
  });
});

describe('the clock', () => {
  it('starts at 08:12 and moves on with each finished chore', () => {
    const times = [0, 1, 2, 3, 4, 5].map(clockAt);
    expect(times[0]).toBe('08:12');
    expect([...new Set(times)].sort()).toEqual(times);
  });

  it('never runs past the evening, however much is done', () => {
    for (const finished of [7, 12, 26]) expect(clockAt(finished)).toBe('21:00');
  });
});

describe("June's thank-you", () => {
  it('has something to say every evening, and not the same as the evening before', () => {
    for (let day = 1; day <= 40; day++) {
      expect(thanksFor(day)).toMatch(/\.$/);
      expect(thanksFor(day + 1)).not.toBe(thanksFor(day));
    }
  });
});
