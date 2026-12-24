import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keep, load } from '../src/app/keep';
import { KITS } from '../src/chores/kits';
import { createRun } from '../src/game/chore';
import { NEW_SAVE, parseSave, withChore, withNextDay, type Save } from '../src/game/save';
import { FIRST_DAY } from '../src/game/skills';

const MINE: Save = {
  version: 1,
  turn: 41,
  day: 9,
  done: { counters: 3, mop: 1 },
  bolts: 145,
  uses: { ...NEW_SAVE.uses, wipe: 6, carry: 2 },
  owned: ['apron', 'teal'],
  worn: { paint: 'teal' },
};

describe('a save', () => {
  it('comes back as it was written', () => {
    expect(parseSave(JSON.stringify(MINE))).toEqual({ save: MINE, trouble: 'none' });
  });

  it('starts as new when there is none', () => {
    expect(parseSave(null)).toEqual({ save: NEW_SAVE, trouble: 'none' });
  });

  it('fills in what is missing', () => {
    expect(parseSave('{"version":1,"turn":3,"bolts":20,"uses":{"wipe":2}}')).toEqual({
      save: { ...NEW_SAVE, turn: 3, bolts: 20, uses: { ...NEW_SAVE.uses, wipe: 2 } },
      trouble: 'none',
    });
  });

  it('keeps the good parts and drops the odd ones', () => {
    const odd = { version: 1, turn: 3, day: 0, bolts: -5, done: { counters: 9, dishes: 2, laundromat: 3 }, uses: { wipe: 'lots', aim: 4 }, owned: ['teal', 7], worn: [] };
    expect(parseSave(JSON.stringify(odd)).save).toEqual({
      ...NEW_SAVE, turn: 3, done: { dishes: 2 }, uses: { ...NEW_SAVE.uses, aim: 4 }, owned: ['teal'],
    });
  });

  it('is damaged when it was cut short or is not a save at all', () => {
    const text = JSON.stringify(MINE);
    for (const broken of [text.slice(0, -9), '', '7', 'null', '[]', '{}', '{"version":"1"}']) {
      expect(parseSave(broken), broken).toEqual({ save: NEW_SAVE, trouble: 'damaged' });
    }
  });

  it('is newer when a later version of the game wrote it', () => {
    expect(parseSave(JSON.stringify({ ...MINE, version: 2 }))).toEqual({ save: NEW_SAVE, trouble: 'newer' });
  });

  it('takes in a finished chore, and never loses a star over it', () => {
    const once = withChore(NEW_SAVE, 'counters', 3);
    expect(once).toMatchObject({ turn: 1, day: 1, done: { counters: 3 } });
    expect(withChore(once, 'counters', 1)).toMatchObject({ turn: 2, day: 1, done: { counters: 3 } });
    expect(NEW_SAVE.done).toEqual({});
  });

  it('goes to the next day with a clean list and everything else kept', () => {
    expect(withNextDay(MINE)).toEqual({ ...MINE, turn: 42, day: 10, done: {} });
  });
});

describe("the browser's storage", () => {
  let stored: Map<string, string>;
  beforeEach(() => {
    stored = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, text: string) => stored.set(key, text),
      removeItem: (key: string) => stored.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('gives back what was kept', () => {
    expect(load()).toEqual({ save: NEW_SAVE, trouble: 'none' });
    expect(keep(MINE)).toBe('kept');
    expect(load()).toEqual({ save: MINE, trouble: 'none' });
  });

  it('puts a save it cannot read aside, and goes on from a new one', () => {
    for (const [text, trouble] of [['{"version":1,"tu', 'damaged'], [JSON.stringify({ ...MINE, version: 2 }), 'newer']] as const) {
      stored.clear();
      stored.set('tidybit.save', text);
      expect(load()).toEqual({ save: NEW_SAVE, trouble });
      expect(stored.get('tidybit.save.old')).toBe(text);
      expect(keep({ ...NEW_SAVE, turn: 1 })).toBe('kept');
      expect(stored.get('tidybit.save.old')).toBe(text);
    }
  });

  it('goes on from the save put aside once the game can read it', () => {
    stored.set('tidybit.save.old', JSON.stringify(MINE));
    expect(load()).toEqual({ save: MINE, trouble: 'none' });
    stored.set('tidybit.save.old', '{"version":1,"tu');
    expect(load()).toEqual({ save: NEW_SAVE, trouble: 'none' });
  });

  it('refuses to write over progress from another tab', () => {
    // Both tabs opened at turn 41, and the other one finished something first.
    const theirs = JSON.stringify(withChore(MINE, 'dishes', 2));
    stored.set('tidybit.save', theirs);
    expect(keep(withChore(MINE, 'breakfast', 3))).toBe('older');
    expect(keep(MINE)).toBe('older');
    expect(stored.get('tidybit.save')).toBe(theirs);
    expect(keep(withChore(withChore(MINE, 'dishes', 2), 'breakfast', 3))).toBe('kept');
  });

  it('refuses to write over a save from a newer game in another tab', () => {
    const theirs = JSON.stringify({ ...MINE, version: 2, turn: 1 });
    stored.set('tidybit.save', theirs);
    expect(keep(MINE)).toBe('older');
    expect(stored.get('tidybit.save')).toBe(theirs);
  });

  it('says so when the browser will not store anything', () => {
    const refuse = () => { throw new Error('denied'); };
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse, removeItem: refuse });
    expect(load()).toEqual({ save: NEW_SAVE, trouble: 'blocked' });
    expect(keep(MINE)).toBe('blocked');
  });
});

describe('a chore finished before the page closed', () => {
  it.each(KITS.map((kit) => [kit.id, kit] as const))('%s has nothing left to do, and can start again', (_, kit) => {
    const run = createRun<unknown>(kit.rules);
    const things = kit.lay(() => run.work as never, FIRST_DAY);
    const left = () => ('heaps' in things ? things.heaps().length : things.next);
    run.resume(2);
    kit.finish(things);
    expect([run.over, run.stars, run.check()]).toEqual([true, 2, []]);
    expect(left()).toBeFalsy();
    things.reset();
    run.restart();
    expect([run.over, run.stars]).toEqual([false, 0]);
    expect(left()).toBeTruthy();
  });

  it('is told once, with all its stars', () => {
    const told: number[] = [];
    const run = createRun({ ...KITS[0]!.rules, start: () => ({ clean: 0, wipes: 0, press: null }) } as never, (stars) => told.push(stars));
    run.check();
    Object.assign(run.work as object, { clean: 1 });
    run.check();
    run.check();
    expect(told).toEqual([3]);
  });
});
