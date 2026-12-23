import { beforeEach, describe, expect, it } from 'vitest';
import { MEALS } from '../src/chores/dishes/meals';
import { createRounds, DISH_COUNT, DISHES, ROUND } from '../src/chores/dishes/rules';
import { createWashing, HOLD, type Event, type Input, type Washing } from '../src/chores/dishes/washing';
import { createRun, type Run } from '../src/game/chore';
import type { DishWork } from '../src/chores/dishes/rules';

const DT = 1 / 60;

describe('scrubbing in circles', () => {
  const circle = (turns: number, way = 1) => {
    const rounds = createRounds();
    for (let a = 0; a <= turns * Math.PI * 2; a += 0.2) rounds.follow(Math.cos(a * way) * 0.06, Math.sin(a * way) * 0.06);
    return rounds.turned;
  };

  it('counts turns either way round', () => {
    expect(circle(2)).toBeGreaterThan(ROUND);
    expect(circle(2, -1)).toBeGreaterThan(ROUND);
    expect(circle(0.8)).toBeLessThan(ROUND);
  });

  it('gives nothing for scrubbing to and fro', () => {
    const rounds = createRounds();
    for (let i = 0; i < 600; i++) rounds.follow(Math.sin(i * 0.3) * 0.08, (i % 200) * 0.0008 - 0.08);
    expect(rounds.turned).toBeLessThan(ROUND / 2);
  });

  it('ignores a shaking hand', () => {
    const rounds = createRounds();
    for (let a = 0; a < 200; a += 0.7) rounds.follow(Math.cos(a) * 0.002, Math.sin(a) * 0.002);
    expect(rounds.turned).toBe(0);
  });
});

describe('washing up', () => {
  let run: Run<DishWork>;
  let washing: Washing;
  let input: Input;
  let seen: Event[];

  beforeEach(() => {
    run = createRun(DISHES);
    washing = createWashing(() => run.work);
    input = { ready: true, held: false, presses: 0, tap: false, aim: null, pull: HOLD.x };
    seen = [];
  });

  const step = (seconds: number, each?: (t: number) => void, dt = DT) => {
    for (let t = 0; t < seconds; t += dt) {
      each?.(t);
      seen.push(...washing.step(input, dt));
    }
  };
  const press = (tap = false) => Object.assign(input, { held: true, presses: input.presses + 1, tap });
  const letGo = () => { input.held = false; };

  /** Rings from the rim inwards and out again, until the dish is ready or clean enough. */
  function scrub(until = 1, zigzag = false) {
    const { radius, dirt } = washing.dish!;
    press();
    step(25, (t) => {
      if (washing.phase !== 'scrub' || dirt.cleanFraction() >= until) return letGo();
      const away = radius * (0.45 + 0.4 * Math.cos(t * 0.9));
      input.aim = zigzag
        ? { x: Math.sin(t * 9) * radius, z: (((t * 0.35) % 2) - 1) * radius * 0.9 }
        : { x: Math.cos(t * 6) * away, z: Math.sin(t * 6) * away };
    });
    letGo();
  }
  function rack(seconds: number) {
    press();
    input.pull = HOLD.x;
    step(seconds, (t) => { input.pull = HOLD.x - (t / seconds) * 0.9; });
    step(0.5);
    letGo();
    step(1);
  }
  function wash({ until = 1, zigzag = false, seconds = 0.8 } = {}) {
    step(1.2);
    scrub(until, zigzag);
    press(true);
    step(0.1);
    letGo();
    step(1.8);
    rack(seconds);
  }

  it('starts with every dish dirty and in the sink', () => {
    expect(washing.dishes).toHaveLength(DISH_COUNT);
    expect(MEALS).toHaveLength(DISH_COUNT);
    for (const { dirt, place } of washing.dishes) {
      expect(place).toBe('sink');
      expect(dirt.cleanFraction()).toBe(0);
    }
  });

  it('goes from the sink to the rack one step at a time', () => {
    step(1.2);
    expect(washing.phase).toBe('scrub');
    scrub();
    expect(washing.phase).toBe('soapy');
    press();
    step(0.1);
    letGo();
    expect(washing.phase).toBe('rinse');
    step(1.8);
    expect(washing.phase).toBe('rack');
    rack(0.8);
    expect(seen).toEqual(['lift', 'scrubbed', 'water', 'rinsed', 'racked', 'lift']);
    expect(run.work).toEqual({ racked: 1, spotty: 0, chipped: 0, circled: 1 });
  });

  it('gives all three stars for five dishes done with care', () => {
    for (let i = 0; i < DISH_COUNT; i++) wash();
    expect(run.check()).toEqual(['done', 'neat', 'flourish']);
    expect(washing.phase).toBe('idle');
    expect(washing.next).toBeNull();
  });

  it('gives two for clean dishes that were scrubbed to and fro', () => {
    for (let i = 0; i < DISH_COUNT; i++) wash({ zigzag: true });
    expect(run.work.spotty).toBe(0);
    expect(run.check()).toEqual(['done', 'neat']);
  });

  it('leaves spots when the tap comes too soon, and still gives the first star', () => {
    wash({ until: 0.7 });
    expect(run.work).toMatchObject({ racked: 1, spotty: 1 });
    for (let i = 1; i < DISH_COUNT; i++) wash();
    expect(run.check()).toEqual(['done']);
  });

  it('does not open the tap over a dish that is still filthy', () => {
    step(1.2);
    press(true);
    step(0.3);
    expect(washing.phase).toBe('scrub');
  });

  it('chips a dish that is flung into the rack', () => {
    wash({ seconds: 0.12 });
    expect(seen).toContain('chip');
    expect(run.work.chipped).toBe(1);
  });

  it.each([30, 60, 144])('judges a brisk drag the same at %i frames a second', (rate) => {
    step(1.2);
    scrub();
    press();
    step(0.1);
    letGo();
    step(1.8);
    press();
    step(0.5, (t) => { input.pull = HOLD.x - (t / 0.5) * 0.7; }, 1 / rate);
    step(0.5);
    expect(run.work).toMatchObject({ racked: 1, chipped: 0 });
  });

  it('takes a dish to the rack by itself after a click', () => {
    step(1.2);
    scrub();
    press();
    step(0.1);
    letGo();
    step(1.8);
    press();
    step(DT);
    letGo();
    step(2);
    expect(run.work).toMatchObject({ racked: 1, chipped: 0 });
  });

  it('puts the dish back when Bit walks away, and keeps what was done', () => {
    step(1.2);
    scrub(0.5);
    const { dirt } = washing.dish!;
    const before = dirt.cleanFraction();
    input.ready = false;
    step(1);
    expect(washing.dish).toBeNull();
    expect(washing.dishes[0]!.pose.y).toBeCloseTo(washing.dishes[0]!.home.y, 2);
    input.ready = true;
    step(1.2);
    expect(washing.dish!.dirt).toBe(dirt);
    expect(dirt.cleanFraction()).toBe(before);
  });

  it('makes everything dirty again', () => {
    wash();
    washing.reset();
    expect(washing.dishes.every((d) => d.place === 'sink' && d.dirt.cleanFraction() === 0 && !d.rinsed)).toBe(true);
  });
});
