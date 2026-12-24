import { angleDelta, JOG_SPEED, WALK_SPEED } from './motion';

/** Sideways distance from the middle of the body to each foot. */
export const FOOT_SPREAD = 0.115;

const CREEP = 0.2;
const SETTLE_DISTANCE = 0.02;
const SETTLE_TURN = 0.3;
/** A foot this far from its hip has been left behind, whatever the direction of travel. */
const ASTRAY = 0.4;
/** No stride leaves a foot this far behind. Bit was put somewhere else, and its feet go with it. */
const MOVED = 0.75;
/** A foot lands at least this far to its own side of the standing one, so side steps never cross. */
const APART = 0.1;

export interface BodyPose {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  grounded: boolean;
}

export type Side = 'left' | 'right';

export interface Foot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Positive points the toe down. */
  pitch: number;
  planted: boolean;
}

interface Swing {
  t: number;
  duration: number;
  fromX: number;
  fromZ: number;
  fromYaw: number;
  fromPitch: number;
}

export interface Gait {
  left: Foot;
  right: Foot;
  /** Feet that touched down during the last step, for sound and dust. */
  landed: Side[];
  swing: Record<Side, Swing>;
  next: Side;
  airborne: boolean;
}

const SIDES: readonly Side[] = ['left', 'right'];
const other = (side: Side): Side => (side === 'left' ? 'right' : 'left');
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function createGait(): Gait {
  const foot = (sign: number): Foot => ({
    x: FOOT_SPREAD * sign, y: 0, z: 0, yaw: 0, pitch: 0, planted: true,
  });
  const swing = (): Swing => ({ t: 1, duration: 1, fromX: 0, fromZ: 0, fromYaw: 0, fromPitch: 0 });
  return {
    left: foot(1),
    right: foot(-1),
    landed: [],
    swing: { left: swing(), right: swing() },
    next: 'left',
    airborne: false,
  };
}

function home(body: BodyPose, side: Side) {
  const sign = side === 'left' ? FOOT_SPREAD : -FOOT_SPREAD;
  return { x: body.x + Math.cos(body.yaw) * sign, z: body.z - Math.sin(body.yaw) * sign };
}

function swingTime(speed: number): number {
  return speed <= WALK_SPEED
    ? mix(0.4, 0.35, speed / WALK_SPEED)
    : mix(0.35, 0.26, Math.min((speed - WALK_SPEED) / (JOG_SPEED - WALK_SPEED), 1));
}

export function stepGait(g: Gait, body: BodyPose, dt: number): void {
  g.landed = [];
  if (Math.hypot(g.left.x - body.x, g.left.z - body.z) > MOVED) {
    for (const side of SIDES) Object.assign(g[side], home(body, side), { y: 0, yaw: body.yaw, pitch: 0, planted: true });
  }
  if (!body.grounded) return dangle(g, body, dt);
  if (g.airborne) return touchDown(g);

  const speed = Math.hypot(body.vx, body.vz);
  for (const side of SIDES) {
    if (g[side].planted) roll(g[side], body, speed, dt);
    else carry(g, side, body, speed, dt);
  }

  const side = speed > CREEP ? strideFoot(g, body, speed) : settleFoot(g, body);
  if (side) lift(g, side, speed);
}

function dangle(g: Gait, body: BodyPose, dt: number): void {
  g.airborne = true;
  const ease = 1 - Math.exp(-20 * dt);
  for (const side of SIDES) {
    const foot = g[side];
    const under = home(body, side);
    foot.planted = false;
    foot.x = mix(foot.x, under.x, ease);
    foot.z = mix(foot.z, under.z, ease);
    foot.y = body.y;
    foot.yaw += angleDelta(foot.yaw, body.yaw) * ease;
    foot.pitch = mix(foot.pitch, 0.35, ease);
  }
}

function touchDown(g: Gait): void {
  g.airborne = false;
  for (const side of SIDES) plant(g, side);
}

function plant(g: Gait, side: Side): void {
  const foot = g[side];
  foot.y = 0;
  foot.planted = true;
  g.landed.push(side);
}

/** How far the body has moved past a foot, along the way it is going. */
function behindBy(foot: Foot, body: BodyPose, speed: number): number {
  if (speed < CREEP) return 0;
  return ((body.x - foot.x) * body.vx + (body.z - foot.z) * body.vz) / speed;
}

/** A planted foot comes down flat, then peels off the floor heel first as the body moves past it. */
function roll(foot: Foot, body: BodyPose, speed: number, dt: number): void {
  const heel = Math.min(Math.max((behindBy(foot, body, speed) - 0.06) / 0.3, 0), 1) * 0.65;
  foot.pitch = mix(foot.pitch, heel, 1 - Math.exp(-20 * dt));
}

function carry(g: Gait, side: Side, body: BodyPose, speed: number, dt: number): void {
  const foot = g[side];
  const swing = g.swing[side];
  const mate = g[other(side)];
  // When Bit sets off, the standing foot is left behind faster than a normal step can answer.
  const late = mate.planted ? behindBy(mate, body, speed) - speed * swingTime(speed) / 2 : 0;
  const hurry = 1 + Math.min(Math.max(late * 12, 0), 1.5);
  swing.t = Math.min(swing.t + (dt * hurry) / swing.duration, 1);

  // Aim half a stance ahead of where the hip will be, so the foot passes under the body mid-stance.
  const lead = (1 - swing.t) * swing.duration + swingTime(speed) / 2;
  const goal = home(body, side);
  goal.x += body.vx * lead;
  goal.z += body.vz * lead;
  const sideX = Math.cos(body.yaw) * (side === 'left' ? 1 : -1);
  const sideZ = -Math.sin(body.yaw) * (side === 'left' ? 1 : -1);
  const apart = (goal.x - mate.x) * sideX + (goal.z - mate.z) * sideZ;
  const push = mate.planted ? Math.max(APART - apart, 0) : 0;
  const ease = swing.t * swing.t * (3 - 2 * swing.t);
  foot.x = mix(swing.fromX, goal.x + sideX * push, ease);
  foot.z = mix(swing.fromZ, goal.z + sideZ * push, ease);
  foot.yaw = swing.fromYaw + angleDelta(swing.fromYaw, body.yaw) * ease;

  const effort = Math.min(speed / WALK_SPEED, 1.6);
  foot.y = Math.sin(Math.PI * swing.t) * (0.045 + 0.04 * effort);
  foot.pitch = mix(swing.fromPitch, -0.24 * effort, ease);
  if (swing.t === 1) plant(g, side);
}

function strideFoot(g: Gait, body: BodyPose, speed: number): Side | null {
  const side = g.next;
  const mate = other(side);
  if (!g[side].planted) return null;
  const mateNearlyDown = speed > WALK_SPEED * 1.3 && g.swing[mate].t > 0.8;
  if (!g[mate].planted && !mateNearlyDown) return null;

  const under = home(body, side);
  const behind = ((under.x - g[side].x) * body.vx + (under.z - g[side].z) * body.vz) / speed;
  const astray = Math.hypot(under.x - g[side].x, under.z - g[side].z) > ASTRAY;
  return behind > speed * swingTime(speed) * 0.3 || astray ? side : null;
}

function settleFoot(g: Gait, body: BodyPose): Side | null {
  if (!g.left.planted || !g.right.planted) return null;
  const offBy = (side: Side) => {
    const under = home(body, side);
    return Math.hypot(under.x - g[side].x, under.z - g[side].z);
  };
  const side = offBy('left') >= offBy('right') ? 'left' : 'right';
  const twisted = Math.abs(angleDelta(g[side].yaw, body.yaw)) > SETTLE_TURN;
  return offBy(side) > SETTLE_DISTANCE || twisted ? side : null;
}

function lift(g: Gait, side: Side, speed: number): void {
  const foot = g[side];
  foot.planted = false;
  g.swing[side] = {
    t: 0,
    duration: swingTime(speed),
    fromX: foot.x,
    fromZ: foot.z,
    fromYaw: foot.yaw,
    fromPitch: foot.pitch,
  };
  g.next = other(side);
}
