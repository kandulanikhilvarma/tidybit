import { FIRST_DAY, type Ease } from '../../game/skills';
import { EGGS, HIGH_FLICK, lookOf, PANCAKES, SET, WHISKED, type BreakfastWork } from './rules';

/**
 * Fetching an egg, waiting to crack it, letting it fall, putting the shells back, whisking, filling
 * the ladle, waiting to pour, a pancake in the pan, one in the air, one on its way to the plate, butter on top.
 */
export type Phase = 'idle' | 'egg' | 'crack' | 'open' | 'shells' | 'whisk' | 'scoop' | 'pour' | 'cook' | 'toss' | 'serve' | 'butter';
export type Event = 'egg' | 'knock' | 'open' | 'plop' | 'whisked' | 'scoop' | 'poured' | 'golden' | 'soon' | 'toss' | 'land' | 'serve' | 'served' | 'butter';

export interface Pancake {
  /** Radius in metres. */
  size: number;
  /** How well done each side is. */
  readonly sides: [number, number];
  /** The side on the pan. */
  down: 0 | 1;
  flips: number;
  high: boolean;
}

/** What the player and Bit are doing this frame. */
export interface Input {
  /** Bit stands at the stove with nothing else to do. */
  ready: boolean;
  held: boolean;
  /** Goes up with every press that belongs to breakfast. */
  presses: number;
  /** The last press was on the plate. */
  plate: boolean;
  /** The pointer over the bowl, in metres from its middle. */
  aim: { x: number; z: number } | null;
  /** The pointer on an upright sheet through the pan, in metres. */
  pull: { x: number; y: number };
}

/** Seconds each thing takes that Bit does alone. */
export const TIMES = {
  egg: 0.95,
  open: 0.85,
  shells: 0.6,
  /** The hand gets hold of the whisk. */
  whisk: 0.7,
  scoop: 1.3,
  /** The ladle goes back in the bowl and the hand takes the pan. */
  grab: 0.8,
  low: 0.55,
  high: 0.95,
  serve: 1.7,
  butter: 1.1,
};
/** The egg leaves the shell, and lands in the bowl. */
export const PLOP = { from: 0.28, to: 0.52 };
/** Seconds into a serving that the pancake lands on the stack. */
export const ON_PLATE = 1.05;

/** How far the whisk gets from the middle of the bowl. */
export const WHISK_ROOM = 0.052;
/** A full ladle makes the biggest pancake. */
export const BIGGEST = 0.098;
const LEAST_BATTER = 0.3;
/** Ladles a second. */
const POUR_SPEED = 0.62;
/** Seconds until a side is golden. The pan is hotter by the time the second one goes down. */
const GOLDEN_IN = [4.5, 3] as const;
/** The pointer goes this far up to flip and this far along to serve. */
const FLICK = 0.075;
const SLIDE = 0.12;
/** A hand that rests before the flick is never quite still. */
const STILL = 0.008;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function createCooking(work: () => BreakfastWork, skill: Ease = FIRST_DAY) {
  const events: Event[] = [];
  const whisk = { x: 0, z: 0, down: false, speed: 0 };
  /** Where the hand has pulled the pan to, and where the drag began and was lowest. */
  const pan = { x: 0, y: 0, shake: 0 };
  const drag = { on: false, x: 0, y: 0, since: 0, moved: 0 };
  let stack: Pancake[] = [];
  let cake: Pancake | null = null;
  let phase: Phase = 'idle';
  let time = 0;
  let presses = 0;
  let cracked = 0;
  let knocked = false;
  let stirred = 0;
  let swirl = 0;
  let batter = 0;
  let buttered = false;
  let tossed = false;

  function enter(next: Phase) {
    phase = next;
    time = 0;
    whisk.down = false;
    whisk.speed = 0;
    drag.on = false;
  }

  /** What there is left to do, wherever Bit stopped. */
  function next(): Phase | null {
    if (cake) return 'cook';
    if (cracked < EGGS) return 'egg';
    if (stirred < WHISKED) return 'whisk';
    if (stack.length < PANCAKES) return 'scoop';
    return buttered ? null : 'butter';
  }

  function land() {
    if (!cake) return;
    cake.down = cake.down ? 0 : 1;
    cake.flips++;
    events.push('land');
  }

  function plate() {
    if (!cake) return;
    const done = work();
    const look = lookOf(cake.sides);
    done.served++;
    if (look !== 'golden') done[look]++;
    if (cake.high) done.high++;
    stack.push(cake);
    cake = null;
    events.push('served');
  }

  /** Bit is called away. Nothing the player did is lost. */
  function leave() {
    if (phase === 'toss') land();
    if (phase === 'serve') plate();
    if (phase === 'pour' && batter >= LEAST_BATTER) poured();
    if (stack.length === PANCAKES) buttered = true;
    batter = 0;
    knocked = false;
    pan.x = pan.y = 0;
    enter('idle');
  }

  function poured() {
    cake = { size: BIGGEST * Math.sqrt(batter), sides: [0, 0], down: 0, flips: 0, high: false };
    batter = 0;
    events.push('poured');
  }

  function crack(pressed: boolean) {
    if (!pressed) return;
    if (!knocked) {
      knocked = true;
      time = 0;
      events.push('knock');
      return;
    }
    knocked = false;
    cracked++;
    events.push('open');
    enter('open');
  }

  function stir({ held, aim }: Input, dt: number) {
    if (time < TIMES.whisk) return;
    whisk.speed *= Math.exp(-12 * dt);
    if (!held || !aim) {
      whisk.down = false;
      return;
    }
    const far = Math.hypot(aim.x, aim.z);
    const keep = Math.min(1, WHISK_ROOM / Math.max(far, 1e-6));
    const { x, z } = whisk;
    const quick = 1 - Math.exp(-26 * dt);
    whisk.x += (aim.x * keep - x) * quick;
    whisk.z += (aim.z * keep - z) * quick;
    // The first move only brings the whisk to the pointer.
    if (!whisk.down) {
      whisk.down = true;
      return;
    }
    const moved = Math.hypot(whisk.x - x, whisk.z - z);
    whisk.speed = Math.max(whisk.speed, moved / dt);
    stirred += moved;
    swirl += (x * whisk.z - z * whisk.x) / (WHISK_ROOM * WHISK_ROOM);
    if (stirred < WHISKED) return;
    events.push('whisked');
    enter('scoop');
  }

  function pour(held: boolean, dt: number) {
    if (held && drag.on) batter = Math.min(1, batter + POUR_SPEED * dt);
    if (batter < 1 && (held || batter < LEAST_BATTER)) return;
    poured();
    enter('cook');
  }

  function toss(high: boolean) {
    if (!cake) return;
    if (cake.sides[cake.down] < SET) {
      pan.shake = 1;
      events.push('soon');
      drag.on = false;
      return;
    }
    if (high) cake.high = true;
    events.push('toss');
    enter('toss');
    tossed = high;
  }

  function cook({ held, pull, plate: toPlate }: Input, pressed: boolean) {
    if (!cake || time < TIMES.grab) return;
    const servable = cake.flips > 0 && cake.sides[cake.down] >= SET;
    if (pressed) {
      Object.assign(drag, { on: true, x: pull.x, y: pull.y, since: time, moved: 0 });
      if (toPlate) {
        if (servable) serve();
        else toss(false);
        return;
      }
    }
    if (!drag.on) return;
    if (!held) {
      drag.on = false;
      // A plain tap turns it over as well, only not as high.
      if (drag.moved < 0.03) toss(false);
      return;
    }
    if (pull.y < drag.y + STILL) Object.assign(drag, { y: Math.min(pull.y, drag.y), since: time });
    const up = pull.y - drag.y;
    const along = pull.x - drag.x;
    drag.moved = Math.max(drag.moved, up, Math.abs(along));
    if (up > FLICK && up > Math.abs(along)) toss(up / Math.max(time - drag.since, 1e-3) > HIGH_FLICK / skill('aim'));
    else if (along > SLIDE && servable) serve();
  }

  function serve() {
    events.push('serve');
    enter('serve');
  }

  return {
    whisk,
    pan,
    get phase() {
      return phase;
    },
    /** Seconds spent in this phase. */
    get time() {
      return time;
    },
    get next() {
      return next();
    },
    /** The pancake in the pan or in the air. */
    get cake() {
      return cake;
    },
    get stack(): readonly Pancake[] {
      return stack;
    },
    /** Eggs out of their shells. */
    get cracked() {
      return cracked;
    },
    /** The egg in the hand already has a crack in it. */
    get knocked() {
      return knocked;
    },
    /** 0 is eggs, flour and milk, 1 is smooth batter. */
    get mixed() {
      return clamp(stirred / WHISKED, 0, 1);
    },
    /** How far round the batter was stirred, in radians. */
    get swirl() {
      return swirl;
    },
    /** How much of the ladle is in the pan. */
    get batter() {
      return batter;
    },
    get pouring() {
      return phase === 'pour' && drag.on && batter < 1;
    },
    /** The flight now is a high one. */
    get tossed() {
      return tossed;
    },
    get buttered() {
      return buttered;
    },
    /** Seconds this phase lasts when nobody has to do anything. */
    get lasts() {
      if (phase === 'toss') return tossed ? TIMES.high : TIMES.low;
      return phase === 'scoop' || phase === 'egg' || phase === 'open' || phase === 'shells' || phase === 'serve' || phase === 'butter' ? TIMES[phase] : Infinity;
    },
    step(input: Input, dt: number): readonly Event[] {
      events.length = 0;
      const pressed = input.presses > presses;
      presses = input.presses;
      pan.shake *= Math.exp(-7 * dt);
      if (!input.ready) {
        if (phase !== 'idle') leave();
        return events;
      }
      const before = time;
      time += dt;
      if (phase === 'idle') {
        const now = next();
        if (now) enter(now);
        return events;
      }
      if (cake && phase === 'cook') {
        const was = cake.sides[cake.down];
        cake.sides[cake.down] += dt / GOLDEN_IN[cake.flips ? 1 : 0];
        if (was < 1 && cake.sides[cake.down] >= 1) events.push('golden');
      }

      // The pan gives a little under the hand.
      const give = phase === 'cook' && drag.on;
      const quick = 1 - Math.exp(-18 * dt);
      pan.x += ((give ? clamp((input.pull.x - drag.x) * 0.35, -0.03, 0.05) : 0) - pan.x) * quick;
      pan.y += ((give ? clamp((input.pull.y - drag.y) * 0.4, 0, 0.04) : 0) - pan.y) * quick;

      const passed = (at: number) => before < at && time >= at;
      if (phase === 'crack') crack(pressed);
      else if (phase === 'whisk') stir(input, dt);
      else if (phase === 'pour') {
        if (pressed) drag.on = true;
        if (!input.held) drag.on = false;
        pour(input.held, dt);
      } else if (phase === 'cook') cook(input, pressed);
      else if (phase === 'egg' && passed(TIMES.egg * 0.45)) events.push('egg');
      else if (phase === 'open' && passed(PLOP.to)) events.push('plop');
      else if (phase === 'scoop' && passed(TIMES.scoop * 0.42)) events.push('scoop');
      else if (phase === 'serve' && passed(ON_PLATE)) plate();
      else if (phase === 'butter' && passed(TIMES.butter * 0.7)) events.push('butter');

      if (time < this.lasts) return events;
      if (phase === 'egg') enter('crack');
      else if (phase === 'open') enter('shells');
      else if (phase === 'scoop') enter('pour');
      else if (phase === 'toss') {
        land();
        enter('cook');
        time = TIMES.grab;
      } else if (phase === 'butter') {
        buttered = true;
        enter('idle');
      } else if (phase === 'shells' || phase === 'serve') enter(next()!);
      return events;
    },
    /** Three golden pancakes on the plate, with butter. */
    finish() {
      this.reset();
      cracked = EGGS;
      stirred = WHISKED;
      stack = Array.from({ length: PANCAKES }, () => ({ size: BIGGEST, sides: [1, 1], down: 1, flips: 1, high: false }));
      buttered = true;
    },
    /** Everything back in its place, and nothing made. */
    reset() {
      stack = [];
      cake = null;
      cracked = stirred = swirl = batter = 0;
      knocked = buttered = false;
      Object.assign(whisk, { x: 0, z: 0 });
      Object.assign(pan, { x: 0, y: 0, shake: 0 });
      enter('idle');
    },
  };
}

export type Cooking = ReturnType<typeof createCooking>;
