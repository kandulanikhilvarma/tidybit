import { describe, expect, it } from 'vitest';
import { COUNTERS, countWipe, FEW_WIPES, type CounterWork } from '../src/chores/counters/rules';
import { createRun, type Chore, type Run } from '../src/game/chore';

interface Plates { washed: number; chipped: number; splashes: number }

const PLATES: Chore<Plates> = {
  name: 'Wash three plates',
  goals: {
    done: { says: 'All washed', met: ({ washed }) => washed === 3 },
    neat: { says: 'Nothing chipped', met: ({ chipped }) => chipped === 0 },
    flourish: { says: 'No splashes', met: ({ splashes }) => splashes === 0 },
  },
  start: () => ({ washed: 0, chipped: 0, splashes: 0 }),
  over: ({ washed }) => washed === 3,
};

describe('any chore', () => {
  it('gives nothing for a goal that is only met because nothing has happened yet', () => {
    const run = createRun(PLATES);
    expect(run.check()).toEqual([]);
    expect(run.stars).toBe(0);
  });

  it('always gives the first star for finishing, however badly it went', () => {
    const run = createRun(PLATES);
    Object.assign(run.work, { washed: 3, chipped: 3, splashes: 40 });
    expect(run.check()).toEqual(['done']);
    expect(run.over).toBe(true);
  });

  it('gives no flourish to a job that was not neat', () => {
    const run = createRun(PLATES);
    Object.assign(run.work, { washed: 3, chipped: 1 });
    expect(run.check()).toEqual(['done']);
  });

  it('hands out each star once', () => {
    const run = createRun(PLATES);
    run.work.washed = 3;
    expect(run.check()).toEqual(['done', 'neat', 'flourish']);
    expect(run.check()).toEqual([]);
    expect(run.stars).toBe(3);
  });

  it('starts fresh on a new go', () => {
    const run = createRun(PLATES);
    run.work.washed = 3;
    run.check();
    run.restart();
    expect(run.work).toEqual({ washed: 0, chipped: 0, splashes: 0 });
    expect([run.stars, run.over]).toEqual([0, false]);
    Object.assign(run.work, { washed: 3, chipped: 1 });
    run.check();
    expect(run.stars).toBe(1);
  });
});

describe('wiping the worktops', () => {
  const wipe = (run: Run<CounterWork>, times: number) => {
    for (let i = 0; i < times; i++) countWipe(run.work, {});
  };

  it('is done at 75 percent, and can go on to neat', () => {
    const run = createRun(COUNTERS);
    wipe(run, FEW_WIPES + 1);
    run.work.clean = 0.749;
    expect(run.check()).toEqual([]);
    run.work.clean = 0.75;
    expect(run.check()).toEqual(['done']);
    expect(run.over).toBe(false);
    run.work.clean = 0.949;
    expect(run.check()).toEqual([]);
    run.work.clean = 0.95;
    expect(run.check()).toEqual(['neat']);
    expect(run.over).toBe(true);
  });

  it('gives flourish for ten wipes and not for eleven', () => {
    for (const [wipes, stars] of [[FEW_WIPES, 3], [FEW_WIPES + 1, 2]] as const) {
      const run = createRun(COUNTERS);
      wipe(run, wipes);
      run.work.clean = 0.95;
      run.check();
      expect(run.stars).toBe(stars);
    }
  });

  it('counts one press as one wipe', () => {
    const { work } = createRun(COUNTERS);
    const press = {};
    for (let frame = 0; frame < 60; frame++) countWipe(work, press);
    expect(work.wipes).toBe(1);
    countWipe(work, {});
    expect(work.wipes).toBe(2);
  });
});
