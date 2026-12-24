import { beforeEach, describe, expect, it } from 'vitest';
import { createCooking, type Cooking, type Event, type Input } from '../src/chores/breakfast/cooking';
import { BREAKFAST, lookOf, PANCAKES, type BreakfastWork } from '../src/chores/breakfast/rules';
import { createRun, type Run } from '../src/game/chore';

const DT = 1 / 60;

describe('how a pancake looks', () => {
  it('is golden only when both sides are', () => {
    expect(lookOf([1, 1.2])).toBe('golden');
    expect(lookOf([1, 0.5])).toBe('pale');
    expect(lookOf([2.4, 1])).toBe('burnt');
    expect(lookOf([2.4, 0.5])).toBe('burnt');
  });
});

describe('making pancakes', () => {
  let run: Run<BreakfastWork>;
  let cooking: Cooking;
  let input: Input;
  let seen: Event[];

  beforeEach(() => {
    run = createRun(BREAKFAST);
    cooking = createCooking(() => run.work);
    input = { ready: true, held: false, presses: 0, plate: false, aim: null, pull: { x: 0, y: 0 } };
    seen = [];
  });

  const step = (seconds: number, each?: (t: number) => void, dt = DT) => {
    for (let t = 0; t < seconds - dt / 2; t += dt) {
      each?.(t);
      seen.push(...cooking.step(input, dt));
    }
  };
  const until = (done: () => boolean, most = 30) => {
    for (let t = 0; t < most; t += DT) {
      if (done()) return;
      step(DT);
    }
    throw new Error(`still in ${cooking.phase} after ${most} s`);
  };
  const press = (plate = false) => Object.assign(input, { held: true, presses: input.presses + 1, plate });
  const letGo = () => { input.held = false; };
  const tap = (plate = false) => { press(plate); step(0.05); letGo(); step(0.05); };
  /** Drags the pan by so much in so many seconds, from where the pointer is. */
  const drag = (x: number, y: number, seconds: number) => {
    input.pull = { x: 0, y: 0 };
    press();
    step(0.05);
    step(seconds, (t) => { input.pull = { x: x * Math.min(1, (t + DT) / seconds), y: y * Math.min(1, (t + DT) / seconds) }; });
    letGo();
    step(0.05);
  };

  function crackBoth() {
    for (let egg = 0; egg < 2; egg++) {
      until(() => cooking.phase === 'crack');
      tap();
      tap();
    }
    until(() => cooking.phase === 'whisk');
  }
  function whisk() {
    step(1);
    press();
    let t = 0;
    until(() => {
      t += DT;
      input.aim = { x: Math.cos(t * 9) * 0.05, z: Math.sin(t * 9) * 0.05 };
      return cooking.phase !== 'whisk';
    });
    letGo();
  }
  function pour(seconds = 1.2) {
    until(() => cooking.phase === 'pour');
    press();
    step(seconds);
    letGo();
    step(DT * 2);
  }
  const flick = () => drag(0, 0.2, 0.1);
  const lift = () => drag(0, 0.12, 0.6);
  const brown = (side: number) => until(() => cooking.cake!.sides[cooking.cake!.down] >= side);

  function pancake({ first = 1, second = 1, turn = flick } = {}) {
    pour();
    brown(first);
    turn();
    until(() => cooking.phase === 'cook');
    brown(second);
    drag(0.2, 0, 0.3);
    until(() => cooking.cake === null);
  }

  it('makes three golden pancakes for three stars', () => {
    crackBoth();
    whisk();
    for (let i = 0; i < PANCAKES; i++) pancake();
    until(() => cooking.buttered);
    expect(run.work).toEqual({ served: 3, pale: 0, burnt: 0, high: 3 });
    expect(cooking.next).toBeNull();
    run.check();
    expect(run.stars).toBe(3);
    expect(run.over).toBe(true);
    for (const event of ['knock', 'open', 'plop', 'whisked', 'poured', 'golden', 'toss', 'land', 'served', 'butter'] as const) expect(seen).toContain(event);
  });

  it('takes a knock and a second tap to open an egg', () => {
    until(() => cooking.phase === 'crack');
    step(3);
    expect(cooking.cracked).toBe(0);
    tap();
    expect(cooking.knocked).toBe(true);
    expect(cooking.cracked).toBe(0);
    tap();
    expect(cooking.cracked).toBe(1);
  });

  it('whisks by moving, not by holding still', () => {
    crackBoth();
    step(1);
    press();
    input.aim = { x: 0.04, z: 0 };
    step(4);
    expect(cooking.mixed).toBeLessThan(0.1);
  });

  it('whisks just as well at a low frame rate', () => {
    crackBoth();
    step(1);
    press();
    step(4, (t) => { input.aim = { x: Math.cos(t * 9) * 0.05, z: Math.sin(t * 9) * 0.05 }; }, 1 / 20);
    expect(cooking.phase).not.toBe('whisk');
  });

  it('pours as long as the player holds, and wants more than a drip', () => {
    crackBoth();
    whisk();
    pour(0.2);
    expect(cooking.phase).toBe('pour');
    pour(0.5);
    const small = cooking.cake!.size;
    expect(small).toBeGreaterThan(0.045);
    expect(small).toBeLessThan(0.075);
    cooking.reset();
    crackBoth();
    whisk();
    pour(5);
    expect(cooking.cake!.size).toBeGreaterThan(small * 1.3);
  });

  it('will not turn over a runny pancake', () => {
    crackBoth();
    whisk();
    pour();
    step(1);
    flick();
    expect(seen).toContain('soon');
    expect(seen).not.toContain('toss');
    expect(cooking.cake!.flips).toBe(0);
  });

  it('turns over on a tap or a slow lift, but not high', () => {
    crackBoth();
    whisk();
    pancake({ turn: tap });
    pancake({ turn: lift });
    expect(run.work).toMatchObject({ served: 2, high: 0 });
  });

  it('will not serve a pancake that is raw on one side', () => {
    crackBoth();
    whisk();
    pour();
    brown(1);
    drag(0.2, 0, 0.3);
    expect(cooking.phase).toBe('cook');
    expect(cooking.cake!.flips).toBe(0);
  });

  it('serves on a tap on the plate', () => {
    crackBoth();
    whisk();
    pour();
    brown(1);
    flick();
    until(() => cooking.phase === 'cook');
    brown(1);
    tap(true);
    until(() => cooking.stack.length === 1);
    expect(run.work.served).toBe(1);
  });

  it('counts pale and burnt pancakes once each', () => {
    crackBoth();
    whisk();
    pancake({ first: 0.5, second: 0.5 });
    pancake({ first: 2.1, second: 2.1 });
    pancake();
    run.check();
    expect(run.work).toMatchObject({ served: 3, pale: 1, burnt: 1 });
    expect(BREAKFAST.goals.neat.now!(run.work)).toBe('1 pale, 1 burnt');
    expect(run.stars).toBe(1);
  });

  it('keeps everything when Bit is called away, and cooks nothing meanwhile', () => {
    crackBoth();
    whisk();
    pour();
    brown(0.6);
    const side = cooking.cake!.sides[0];
    input.ready = false;
    step(20);
    expect(cooking.phase).toBe('idle');
    expect(cooking.cake!.sides[0]).toBe(side);
    input.ready = true;
    step(0.1);
    expect(cooking.phase).toBe('cook');
    brown(1);
    flick();
    input.ready = false;
    step(DT);
    expect(cooking.cake!.flips).toBe(1);
    expect(cooking.mixed).toBe(1);
  });

  it('never loses a pancake that was on its way to the plate', () => {
    crackBoth();
    whisk();
    for (let i = 0; i < 2; i++) pancake();
    pour();
    brown(1);
    flick();
    until(() => cooking.phase === 'cook');
    brown(1);
    drag(0.2, 0, 0.3);
    expect(cooking.phase).toBe('serve');
    input.ready = false;
    step(DT);
    expect(run.work.served).toBe(3);
    expect(cooking.next).toBeNull();
  });

  it('starts over', () => {
    crackBoth();
    whisk();
    pancake();
    cooking.reset();
    expect(cooking).toMatchObject({ phase: 'idle', cracked: 0, mixed: 0, buttered: false });
    expect(cooking.stack).toHaveLength(0);
    expect(cooking.next).toBe('egg');
  });
});
