import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Grip } from '../../app/stage';
import { BOWL, BURNER, EGG_BOX, PLATE, TOOLS, WORKTOP_HEIGHT } from '../../world/worktop';
import { BIGGEST, ON_PLATE, PLOP, TIMES, type Cooking, type Phase } from './cooking';
import {
  BOWL_RIM, BUTTER_SEAT, EGG, EGG_SEATS, HANDLE_HOLD, HANDLE_RISE, HANDLE_TURN, LADLE, LADLE_HOLD, PAN_FLOOR, PLATE_TOP, WHISK_HOLD,
} from './shapes';

/** Where a thing is and how it is turned. */
export interface Pose {
  at: Vector3;
  turn: Quaternion;
}
export const createPose = (): Pose => ({ at: new Vector3(), turn: new Quaternion() });

/** Where Bit stands for each step, on the left of the work so that the player can see it. */
export const COOK_STANDS: Readonly<Record<Phase, number>> = {
  idle: 1.75, egg: 1.75, crack: 1.75, open: 1.75, shells: 1.75, whisk: 1.75,
  scoop: 1.5, pour: 1.15, cook: 1.045, toss: 1.045, serve: 1.2, butter: 1.4,
};
/** What the camera looks at: the bowl, or the pan and the plate together. */
export const LOOK = { bowl: BOWL.x, pan: 1.7 };

export const PAN = new Vector3(BURNER.x, BURNER.y, BURNER.z);
export const THICK = 0.0125;
const BESIDE_PLATE = new Vector3(PLATE.x - 0.17, 1.02, PLATE.z + 0.01);
const HELD_EGG = new Vector3(BOWL.x - 0.02, 1.085, BOWL.z + 0.03);
const FLOUR_LEVEL = 0.036;
const UP = new Vector3(0, 1, 0);
const OUT = new Vector3(0.62, 0, 0.78).normalize();

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Goes from 0 to 1 between two moments, softly. */
export const ramp = (t: number, from: number, to: number) => {
  const k = clamp((t - from) / (to - from), 0, 1);
  return k * k * (3 - 2 * k);
};

const v = {
  x: new Vector3(),
  z: new Vector3(),
  a: new Vector3(),
  spot: new Vector3(),
  thumb: new Vector3(),
  aside: new Vector3(1, 0, 0),
  under: new Vector3(0, -1, 0),
  ahead: new Vector3(0, 0, 1),
  level: new Quaternion(),
  flip: new Quaternion(),
  basis: new Matrix4(),
  euler: new Euler(),
};

/** Stands a tool along `up`, with its own x side towards `side`. */
function stand(out: Pose, x: number, y: number, z: number, up: Vector3, side: Vector3) {
  out.at.set(x, y, z);
  v.a.copy(up).normalize();
  v.x.copy(side).addScaledVector(v.a, -side.dot(v.a)).normalize();
  v.z.crossVectors(v.x, v.a);
  out.turn.setFromRotationMatrix(v.basis.makeBasis(v.x, v.a, v.z));
}

/** Closes a hand round a stick. The thumb points along it, and the back of the hand faces `back`. */
export function grab(grip: Grip, at: Vector3, thumb: Vector3, back: Vector3, curl = 1.05) {
  const { a } = v;
  a.copy(thumb).normalize();
  grip.back.copy(back).addScaledVector(a, -back.dot(a)).normalize();
  grip.fingers.crossVectors(a, grip.back);
  grip.at.copy(at).addScaledVector(grip.back, 0.008);
  grip.curl = curl;
}

/** Puts the palm on something small, with the fingers over it. */
function pinch(grip: Grip, at: Vector3, back: Vector3, fingers: Vector3, curl: number) {
  grip.back.copy(back).normalize();
  grip.fingers.copy(fingers).addScaledVector(grip.back, -fingers.dot(grip.back)).normalize();
  grip.at.copy(at);
  grip.curl = curl;
}

// --- the pan ---

export function placePan({ phase, time, pan, tossed, stack, lasts }: Cooking, now: number, out: Pose) {
  out.at.copy(PAN);
  let pitch = 0;
  let roll = 0;
  if (phase === 'serve') {
    const there = ramp(time, 0, 0.45) - ramp(time, ON_PLATE + 0.1, TIMES.serve - 0.05);
    out.at.lerp(BESIDE_PLATE, there);
    out.at.y += there * stack.length * THICK * 0.6;
    roll = -0.62 * (ramp(time, 0.4, 0.68) - ramp(time, ON_PLATE, ON_PLATE + 0.22));
  } else if (phase === 'toss') {
    const flick = Math.sin(Math.PI * clamp(time / 0.24, 0, 1));
    const caught = Math.sin(Math.PI * clamp((time - lasts + 0.1) / 0.1, 0, 1));
    out.at.y += flick * (tossed ? 0.085 : 0.05) + caught * 0.012;
    out.at.z += Math.sin(Math.PI * clamp(time / lasts, 0, 1)) * 0.06;
    pitch = flick * 0.38;
  } else {
    out.at.x += pan.x + Math.sin(now * 42) * pan.shake * 0.013;
    out.at.y += pan.y;
    pitch = pan.y * 3;
  }
  out.turn.setFromEuler(v.euler.set(pitch, 0, roll));
}

/** Turns over about the line across the pan, so the far edge comes up towards Bit. */
export function placeCake({ phase, time, tossed, stack, lasts, cake }: Cooking, pan: Pose, out: Pose) {
  if (!cake) return;
  const thick = THICK / 2;
  let slid = 0;
  let turned = cake.down === 0 ? 0 : Math.PI;
  if (phase === 'serve') slid = ramp(time, 0.55, 0.8) * 0.055;
  out.at.set(slid, PAN_FLOOR + thick, 0).applyQuaternion(pan.turn).add(pan.at);
  if (phase === 'serve' && time > 0.72) {
    const t = clamp((time - 0.72) / (ON_PLATE - 0.72), 0, 1);
    onStack(stack.length, v.a);
    out.at.lerp(v.a, t);
    out.at.y += Math.sin(Math.PI * t) * 0.025;
    out.turn.copy(pan.turn).slerp(v.level.identity(), t);
  } else out.turn.copy(pan.turn);
  if (phase === 'toss') {
    const t = clamp(time / lasts, 0, 1);
    const high = tossed ? 0.5 : 0.17;
    const from = PAN.y + PAN_FLOOR + thick;
    out.at.y = Math.max(out.at.y, from + high * 4 * t * (1 - t));
    out.turn.identity();
    turned += t * Math.PI * (tossed ? 3 : 1);
  }
  out.turn.multiply(v.flip.setFromAxisAngle(v.aside, turned));
}

/** Where a pancake lies on the plate. Nobody stacks them perfectly. */
export function onStack(index: number, out: Vector3) {
  return out.set(PLATE.x + [0, 0.007, -0.005][index]!, PLATE_TOP + THICK * (index + 0.5) + 0.001, PLATE.z + [0, -0.005, 0.006][index]!);
}

// --- eggs ---

/** Both halves of an egg: how far they are from the box, and which way they open. */
export function placeEgg(index: number, cooking: Cooking, round: Pose, flat: Pose) {
  const { phase, time, cracked, knocked } = cooking;
  const seatX = EGG_BOX.x + EGG_SEATS[index]!;
  const seatY = WORKTOP_HEIGHT + 0.004 + EGG.high;
  const opening = phase === 'open' || phase === 'shells';
  const now = index === (opening ? cracked - 1 : cracked) && (opening || phase === 'egg' || phase === 'crack');
  const set = (pose: Pose, x: number, y: number, z: number, lean: number) => {
    pose.at.set(x, y, z);
    pose.turn.setFromAxisAngle(v.ahead, lean);
  };
  if (!now) {
    const empty = index < cracked;
    // Empty shells go back in the box, one inside the other.
    set(round, seatX, seatY + (empty ? 0.007 : 0), EGG_BOX.z, empty ? Math.PI : 0);
    set(flat, seatX, seatY, EGG_BOX.z, Math.PI);
    return;
  }
  const held = phase === 'egg' ? ramp(time, TIMES.egg * 0.45, TIMES.egg) : phase === 'shells' ? 1 - ramp(time, 0.05, 0.5) : 1;
  const x = seatX + (HELD_EGG.x - seatX) * held;
  const y = seatY + (HELD_EGG.y - seatY) * held + Math.sin(Math.PI * held) * 0.03;
  const z = EGG_BOX.z + (HELD_EGG.z - EGG_BOX.z) * held;
  if (opening) {
    const open = phase === 'open' ? ramp(time, 0, 0.26) : 1;
    const nest = phase === 'shells' ? ramp(time, 0, 0.3) : 0;
    const apart = 0.036 * open * (1 - nest);
    // Tipped so that the egg falls out, then upright again on the way to the box.
    set(round, x + apart, y + 0.007 * nest, z, -Math.PI / 2 + 0.75 * open + (Math.PI * 1.5 - 0.75) * nest);
    set(flat, x - apart, y, z, Math.PI / 2 - 0.75 * open + (Math.PI / 2 + 0.75) * nest);
    return;
  }
  // A knock on the rim of the bowl, and back.
  const knock = phase === 'crack' && knocked ? Math.sin(Math.PI * clamp(time / 0.3, 0, 1)) : 0;
  const lean = -Math.PI / 2 * held;
  set(round, x - 0.055 * knock, y - (HELD_EGG.y - BOWL_RIM - EGG.wide) * knock, z, lean);
  round.at.y += phase === 'crack' ? Math.sin(time * 2.4) * 0.003 : 0;
  set(flat, round.at.x, round.at.y, z, lean + Math.PI);
}

/** How deep the bowl is filled, from the worktop. */
export function batterLevel({ cracked, stack, cake, phase, time }: Cooking) {
  const ladled = stack.length + Number(cake !== null || phase === 'pour' || (phase === 'scoop' && time > 0.55));
  return FLOUR_LEVEL + (cracked - Number(phase === 'open' && time < PLOP.to)) * 0.0065 - ladled * 0.0075;
}

/** The yolk of an egg, falling and then floating until the whisk breaks it. False when it is not to be seen. */
export function placeYolk(index: number, cooking: Cooking, out: Vector3): boolean {
  const { phase, time, cracked, mixed } = cooking;
  if (index >= cracked || mixed > 0.3) return false;
  const falling = phase === 'open' && index === cracked - 1 ? clamp((time - 0.12) / (PLOP.to - 0.12), 0, 1) : 1;
  const level = WORKTOP_HEIGHT + batterLevel(cooking) + 0.002;
  out.set(BOWL.x + (index ? 0.02 : -0.022), HELD_EGG.y + (level - HELD_EGG.y) * falling ** 2, BOWL.z + (index ? 0.012 : -0.008));
  return true;
}

// --- tools ---

export function placeWhisk({ phase, time, whisk }: Cooking, out: Pose) {
  if (phase === 'whisk' && time > 0.35) {
    const deep = time < TIMES.whisk ? 0.05 : 0.016;
    stand(out, BOWL.x + whisk.x, WORKTOP_HEIGHT + deep, BOWL.z + whisk.z, v.a.set(-0.16, 1, 0.3), OUT);
  } else stand(out, TOOLS.x + 0.03, WORKTOP_HEIGHT + 0.033, TOOLS.z - 0.1, v.a.set(0.05, -0.07, 1), v.aside);
}

/** How far the ladle is tipped, from 0 to 1. */
export const tipped = ({ phase, pouring }: Cooking) => Number(phase === 'pour' && pouring);

export function placeLadle(cooking: Cooking, out: Pose) {
  const { phase, time, stack, cake } = cooking;
  const level = WORKTOP_HEIGHT + batterLevel(cooking);
  if (phase === 'scoop' && time > 0.32) {
    const lift = time < 0.62 ? 0.006 : 0.16;
    if (time < 0.8) stand(out, BOWL.x - 0.01, level + lift, BOWL.z, UP, OUT);
    else stand(out, PAN.x + OUT.x * 0.034, PAN.y + 0.15, PAN.z + OUT.z * 0.034, UP, OUT);
  } else if (phase === 'pour') {
    const tip = tipped(cooking) * 0.95;
    v.a.copy(UP).multiplyScalar(Math.cos(tip)).addScaledVector(OUT, -Math.sin(tip));
    stand(out, PAN.x + OUT.x * 0.034, PAN.y + 0.13, PAN.z + OUT.z * 0.034, v.a, OUT);
  } else if (cake || stack.length > 0) {
    // Once it is full of batter it stays in the bowl, leaning on the rim.
    stand(out, BOWL.x + 0.004, WORKTOP_HEIGHT + 0.042, BOWL.z - 0.012, v.a.set(-0.34, 0.6, 0.72), OUT);
  } else stand(out, TOOLS.x - 0.026, WORKTOP_HEIGHT + 0.041, TOOLS.z - 0.085, v.a.set(-0.03, -0.09, 1), v.under);
}

/** The lip that batter runs over. */
export const ladleLip = (ladle: Pose, out: Vector3) => out.set(-LADLE.wide, 0, 0).applyQuaternion(ladle.turn).add(ladle.at);

export function placeButter({ phase, time, buttered }: Cooking, out: Pose) {
  onStack(2, v.a).y += THICK / 2 + 0.004;
  if (buttered) out.at.copy(v.a);
  else if (phase === 'butter') {
    out.at.copy(BUTTER_SEAT).lerp(v.x.copy(v.a).setY(v.a.y + 0.07), ramp(time, 0.3, 0.7));
    out.at.y += Math.sin(Math.PI * ramp(time, 0.3, 0.7)) * 0.05;
    const fall = clamp((time - 0.74) / 0.1, 0, 1);
    out.at.y += (v.a.y - out.at.y) * fall ** 2;
  } else out.at.copy(BUTTER_SEAT);
  out.turn.setFromAxisAngle(UP, buttered || phase === 'butter' ? 0.5 * ramp(phase === 'butter' ? time : 9, 0.3, 0.7) : 0);
}

// --- hands ---

export interface Things {
  pan: Pose;
  whisk: Pose;
  ladle: Pose;
  /** The two halves of the egg that is in the hand. */
  round: Pose;
  flat: Pose;
  butter: Pose;
}

const BACK = { tool: new Vector3(0.8, 0, 0.6), pan: new Vector3(0.45, 0.8, 0.4), egg: new Vector3(0.25, 0.9, 0.3), rim: new Vector3(-0.9, 0.35, 0.2) };
const TO_EGG = new Vector3(0.55, -0.5, -0.55).normalize();
const AHEAD = new Vector3(-0.25, -0.5, -1);

export function placeHands(cooking: Cooking, { pan, whisk, ladle, round, flat, butter }: Things, left: Grip, right: Grip) {
  const { phase, time } = cooking;
  const { spot, thumb } = v;
  left.on = right.on = phase !== 'idle';
  left.tight = right.tight = false;

  const hold = (tool: Pose, along: number) => {
    thumb.copy(UP).applyQuaternion(tool.turn);
    grab(right, spot.copy(tool.at).addScaledVector(thumb, along), thumb, BACK.tool);
  };
  const egging = phase === 'egg' || phase === 'crack' || phase === 'open' || phase === 'shells';
  if (egging) {
    // Held in the fingertips, so that the player sees it.
    pinch(right, spot.copy(round.at).addScaledVector(TO_EGG, -0.082).setY(round.at.y + 0.062), BACK.egg, TO_EGG, 0.55);
    right.tight = phase === 'crack' || (phase === 'egg' && time > TIMES.egg * 0.45);
  } else if (phase === 'whisk') {
    hold(whisk, WHISK_HOLD);
    right.tight = time > 0.35;
  } else if (phase === 'scoop' || phase === 'pour' || (phase === 'cook' && cooking.cake?.flips === 0 && time < 0.4)) {
    hold(ladle, LADLE_HOLD);
    right.tight = phase !== 'cook' && (phase === 'pour' || time > 0.32);
  } else if (phase === 'butter') {
    pinch(right, spot.copy(time < 0.76 ? butter.at : BUTTER_SEAT).setY(time < 0.76 ? butter.at.y + 0.014 : 1.15), BACK.egg, AHEAD, 0.8);
  } else {
    thumb.set(-Math.sin(HANDLE_TURN), 0, -Math.cos(HANDLE_TURN)).applyQuaternion(pan.turn);
    spot.set(0, HANDLE_RISE, HANDLE_HOLD).applyAxisAngle(UP, HANDLE_TURN).applyQuaternion(pan.turn).add(pan.at);
    grab(right, spot, thumb, BACK.pan);
    right.tight = phase !== 'cook' || time > TIMES.grab * 0.95;
  }

  if (phase === 'open' && time > 0.02) {
    pinch(left, spot.copy(flat.at).add(v.a.set(-0.055, 0.02, 0.05)), v.x.set(-0.6, 0.75, 0.1), v.z.set(0.6, 0.1, -0.7), 0.5);
  } else if (egging || phase === 'whisk') {
    // The other hand keeps the bowl still.
    pinch(left, spot.set(BOWL.x - 0.108, WORKTOP_HEIGHT + 0.07, BOWL.z + 0.035), BACK.rim, v.z.set(0.25, 0, -1), 0.45);
  } else left.on = false;
}

/** How wide the pancake is by now. It grows while batter runs in. */
export const cakeSize = ({ cake, batter }: Cooking) => cake?.size ?? BIGGEST * Math.sqrt(batter);
