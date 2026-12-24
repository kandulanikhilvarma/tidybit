import { FIRST_DAY, type Ease } from '../../game/skills';
import { RACK } from '../../world/worktop';
import type { Dirt } from '../dirt';
import { dirtyDish, MEALS, RADIUS, type Meal } from './meals';
import { CHIP_SPEED, createRounds, HASTY, ROUND, SCRUBBED, type DishWork } from './rules';

/** Where a dish is. At tilt 0 it lies face up, at a quarter turn it stands facing the room. Turn goes round the upright. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  tilt: number;
  turn: number;
}

/** Fetching a dish, scrubbing it, waiting for the tap, water running, waiting for the rack. */
export type Phase = 'idle' | 'lift' | 'scrub' | 'soapy' | 'rinse' | 'rack';
export type Event = 'lift' | 'scrubbed' | 'water' | 'rinsed' | 'racked' | 'chip';

export interface Dish {
  readonly meal: Meal;
  readonly radius: number;
  readonly dirt: Dirt;
  readonly rounds: ReturnType<typeof createRounds>;
  readonly home: Pose;
  readonly slot: Pose;
  readonly pose: Pose;
  place: 'sink' | 'hand' | 'rack';
  rinsed: boolean;
  chipped: boolean;
  /** How big each blob of suds in SUDS is on this dish, 0 to 1. */
  readonly suds: Float32Array;
  /** Seconds since it was rinsed clean, for the gleam. */
  gleam: number;
}

/** What the player and Bit are doing this frame. */
export interface Input {
  /** Bit stands at the sink with nothing else to do. */
  ready: boolean;
  held: boolean;
  /** Goes up with every press that belongs to the dishes. */
  presses: number;
  /** The last press was on the tap. */
  tap: boolean;
  /** The pointer on the held dish, in the dish's own flat map. */
  aim: { x: number; z: number } | null;
  /** The pointer's place along the worktop, in metres. */
  pull: number;
}

export const HOLD: Pose = { x: -1, y: 1.08, z: -1.76, tilt: 0.8, turn: 0 };
const UNDER_TAP: Pose = { x: -1, y: 0.985, z: -2, tilt: 0.5, turn: 0 };
/** Half the width a sponge cleans. A practised hand reaches wider with it. */
export const SPONGE = 0.05;
/** Food on a dish has dried on, so it takes more rubbing than a worktop. */
const RUB = 4;

const LIFT_TIME = 0.9;
/** The hand gets to the dish before the dish comes up. */
const LIFT_FROM = 0.4;
const RINSE_TIME = 1.5;
const GLIDE = 1.15;
const SNAP = 0.88;

/** Blobs of suds, spread evenly over a dish one metre in radius. */
export const SUDS = Array.from({ length: 46 }, (_, i) => {
  const angle = i * 2.39996;
  const away = Math.sqrt((i + 0.5) / 46) * 0.93;
  return { x: Math.cos(angle) * away, z: Math.sin(angle) * away };
});

/** Leaning in a row in the suds, the big plates at the back. */
const SINK_ROW: readonly Pose[] = [
  { x: -1.17, y: 0.875, z: -1.945, tilt: 1.12, turn: 0.12 },
  { x: -1.21, y: 0.875, z: -1.895, tilt: 1.05, turn: -0.1 },
  { x: -1.1, y: 0.845, z: -1.87, tilt: 0.75, turn: 0.3 },
  { x: -1.15, y: 0.885, z: -2.0, tilt: 1.18, turn: -0.08 },
  { x: -1.21, y: 0.87, z: -2.06, tilt: 1.22, turn: 0.05 },
];

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const AXES = ['x', 'y', 'z', 'tilt', 'turn'] as const;

function blend(out: Pose, a: Pose, b: Pose, t: number) {
  for (const axis of AXES) out[axis] = a[axis] + (b[axis] - a[axis]) * t;
}

/** The rack fills from the far end, so a hand never has to reach over a clean dish. */
function slotFor(index: number, radius: number): Pose {
  return { x: RACK.x - 0.118 + index * 0.062, y: 0.922 + radius, z: RACK.z, tilt: 1.44, turn: -1.3 };
}

export function createWashing(work: () => DishWork, skill: Ease = FIRST_DAY) {
  const events: Event[] = [];
  const dishes: Dish[] = MEALS.map((meal, i) => ({
    meal,
    radius: RADIUS[meal.shape],
    dirt: dirtyDish(meal, 31 + i),
    rounds: createRounds(),
    home: SINK_ROW[i]!,
    slot: slotFor(i, RADIUS[meal.shape]),
    pose: { ...SINK_ROW[i]! },
    place: 'sink',
    rinsed: false,
    chipped: false,
    suds: new Float32Array(SUDS.length),
    gleam: 0,
  }));
  const sponge = { x: 0, z: 0, down: false };
  let phase: Phase = 'idle';
  let time = 0;
  let presses = 0;
  let from: Pose = HOLD;
  /** How far along the way to the rack, and where the drag there began. */
  const way = { at: 0, began: 0, pull: 0, target: 0, pressed: false, fastest: 0 };

  const inHand = () => dishes.find((dish) => dish.place === 'hand') ?? null;

  function enter(next: Phase) {
    phase = next;
    time = 0;
    sponge.down = false;
    const dish = inHand();
    if (dish) from = { ...dish.pose };
    dish?.rounds.lift();
  }

  function putBack() {
    const dish = inHand();
    if (dish) dish.place = 'sink';
    enter('idle');
  }

  function scrub(dish: Dish, input: Input, dt: number) {
    const { aim, held } = input;
    if (!held || !aim) {
      sponge.down = false;
      dish.rounds.lift();
      return;
    }
    const far = Math.hypot(aim.x, aim.z);
    const keep = Math.min(1, (dish.radius * 0.88) / Math.max(far, 1e-6));
    const { x, z } = sponge;
    const quick = 1 - Math.exp(-28 * dt);
    sponge.x += (aim.x * keep - x) * quick;
    sponge.z += (aim.z * keep - z) * quick;
    // The sponge first goes to where the player points, and only then comes down.
    if (!sponge.down) {
      sponge.down = Math.hypot(sponge.x - aim.x * keep, sponge.z - aim.z * keep) < 0.012;
      return;
    }
    const moved = Math.hypot(sponge.x - x, sponge.z - z);
    const reach = SPONGE * skill('scrub');
    dish.dirt.wipe(x, z, sponge.x, sponge.z, reach, RUB);
    dish.rounds.follow(sponge.x, sponge.z);
    SUDS.forEach((spot, i) => {
      const away = Math.hypot(spot.x * dish.radius - sponge.x, spot.z * dish.radius - sponge.z);
      if (away < reach * 1.15) dish.suds[i] = Math.min(1, dish.suds[i]! + moved * 9);
    });
    if (dish.dirt.cleanFraction() < SCRUBBED) return;
    dish.dirt.clear();
    events.push('scrubbed');
    enter('soapy');
  }

  function rinse(dish: Dish, dt: number) {
    const there = ease(clamp(time / 0.35, 0, 1));
    const back = ease(clamp((time - RINSE_TIME + 0.35) / 0.35, 0, 1));
    blend(dish.pose, from, UNDER_TAP, there);
    if (back > 0) blend(dish.pose, UNDER_TAP, HOLD, back);
    if (time > 0.3) dish.suds.forEach((size, i) => { dish.suds[i] = Math.max(0, size - dt * (1.1 + (i % 7) * 0.25)); });
    if (time < RINSE_TIME) return;
    dish.suds.fill(0);
    dish.rinsed = true;
    events.push('rinsed');
    enter('rack');
    Object.assign(way, { at: 0, target: 0, pressed: false, fastest: 0 });
  }

  function carry(dish: Dish, input: Input, pressed: boolean, dt: number) {
    const long = HOLD.x - dish.slot.x;
    const glide = Math.min(1, way.at + (GLIDE / long) * 0.05);
    if (pressed) {
      way.pressed = true;
      way.pull = input.pull;
      way.began = way.at;
    }
    if (input.held && way.pressed) way.target = clamp(way.began + (way.pull - input.pull) / long, 0, 1);
    else if (way.pressed) way.target = glide;
    // Close to the rack, the rack takes over.
    if (Math.min(way.at, way.target) > SNAP) way.target = Math.max(way.target, glide);
    const before = way.at;
    way.at += (way.target - way.at) * (1 - Math.exp(-20 * dt));
    if (way.at > 0.985) way.at = 1;
    const middle = (before + way.at) / 2;
    if (middle > 0.4 && middle < 0.9) way.fastest = Math.max(way.fastest, ((way.at - before) * long) / dt);

    const across = ease(clamp(way.at / 0.86, 0, 1));
    const lower = ease(clamp((way.at - 0.72) / 0.28, 0, 1));
    blend(dish.pose, HOLD, dish.slot, across);
    dish.pose.y = HOLD.y + 0.1 * Math.sin(Math.min(across, 0.5) * Math.PI) + (dish.slot.y - HOLD.y - 0.1) * lower;
    if (way.at < 1) return;

    dish.chipped = way.fastest > CHIP_SPEED;
    dish.place = 'rack';
    const done = work();
    done.racked++;
    if (dish.chipped) done.chipped++;
    if (dish.dirt.cleanFraction() < 1) done.spotty++;
    // A wider sponge is done in fewer turns, and that must not cost the star.
    if (dish.rounds.turned >= ROUND / skill('scrub')) done.circled++;
    events.push(dish.chipped ? 'chip' : 'racked');
    enter('idle');
  }

  return {
    dishes,
    sponge,
    get phase() {
      return phase;
    },
    /** Seconds spent in this phase. */
    get time() {
      return time;
    },
    /** The dish in Bit's hand, or the one Bit reaches for. */
    get dish() {
      return inHand() ?? (phase === 'lift' ? this.next : null);
    },
    get next() {
      return dishes.find((dish) => dish.place === 'sink') ?? null;
    },
    /** Water comes out of the tap. */
    get running() {
      return phase === 'rinse' && time > 0.2 && time < RINSE_TIME - 0.25;
    },
    /** The tap already works, though spots would stay behind. */
    get rinsable() {
      return phase === 'soapy' || (phase === 'scrub' && inHand()!.dirt.cleanFraction() >= HASTY);
    },
    step(input: Input, dt: number): readonly Event[] {
      events.length = 0;
      const pressed = input.presses > presses;
      presses = input.presses;
      for (const dish of dishes) {
        if (dish.place !== 'hand') blend(dish.pose, dish.pose, dish.place === 'sink' ? dish.home : dish.slot, 1 - Math.exp(-11 * dt));
        if (dish.rinsed) dish.gleam += dt;
      }
      if (!input.ready) {
        if (phase !== 'idle') putBack();
        return events;
      }
      time += dt;
      if (phase === 'idle' && this.next) enter('lift');
      if (phase === 'lift') {
        const dish = this.next ?? inHand()!;
        if (time > LIFT_FROM && !inHand()) {
          dish.place = 'hand';
          from = { ...dish.pose };
          events.push('lift');
        }
        const held = inHand();
        if (!held) return events;
        const t = ease(clamp((time - LIFT_FROM) / (LIFT_TIME - LIFT_FROM), 0, 1));
        blend(held.pose, from, HOLD, t);
        held.pose.y += Math.sin(t * Math.PI) * 0.05;
        if (time < LIFT_TIME) return events;
        sponge.x = 0.03;
        sponge.z = 0;
        enter(held.rinsed ? 'rack' : held.dirt.cleanFraction() === 1 ? 'soapy' : 'scrub');
        Object.assign(way, { at: 0, target: 0, pressed: false, fastest: 0 });
        return events;
      }
      const dish = inHand();
      if (!dish) return events;
      if (pressed && this.rinsable && (phase === 'soapy' || input.tap)) {
        events.push('water');
        enter('rinse');
      }
      if (phase === 'scrub') scrub(dish, input, dt);
      else if (phase === 'rinse') rinse(dish, dt);
      else if (phase === 'rack') carry(dish, input, pressed, dt);
      return events;
    },
    /** Every dish clean and in the rack. */
    finish() {
      for (const dish of dishes) {
        Object.assign(dish.pose, dish.slot);
        Object.assign(dish, { place: 'rack', rinsed: true, chipped: false, gleam: Infinity });
        dish.dirt.clear();
        dish.suds.fill(0);
      }
      enter('idle');
    },
    /** Everything back in the sink, as dirty as it was. */
    reset() {
      for (const dish of dishes) {
        Object.assign(dish.pose, dish.home);
        Object.assign(dish, { place: 'sink', rinsed: false, chipped: false, gleam: 0 });
        dish.dirt.reset();
        dish.rounds.reset();
        dish.suds.fill(0);
      }
      enter('idle');
    },
  };
}

export type Washing = ReturnType<typeof createWashing>;
