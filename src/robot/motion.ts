export const WALK_SPEED = 1.5;
export const JOG_SPEED = 3;
/** How close the middle of Bit gets to a wall. */
export const BODY_RADIUS = 0.32;

const SPEED_UP = 10;
const SLOW_DOWN = 12;
const STANDSTILL = 0.05;
/** Turning is a spring with no overshoot, so a turn eases in as well as out. */
const TURN_PULL = 15;
const MAX_TURN = 8;
const HOP_SPEED = 2.7;
const GRAVITY = 10;
const LONGEST_FRAME = 0.1;
const SUBSTEP = 1 / 120;

/** Direction is in world space: +z is forward when the camera has not turned. */
export interface MoveInput {
  x: number;
  z: number;
  jog: boolean;
  hop: boolean;
  /** Heading to hold while stepping sideways or back. Left out, Bit turns the way it walks. */
  face?: number;
}

export interface Motion {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** 0 faces +z, a quarter turn faces +x. */
  yaw: number;
  yawRate: number;
  grounded: boolean;
  /** Pushing hard against the current direction of travel. */
  skidding: boolean;
  hopHeld: boolean;
}

export interface Box {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}

export function createMotion(): Motion {
  return {
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    yaw: 0, yawRate: 0,
    grounded: true, skidding: false, hopHeld: false,
  };
}

/** Signed shortest turn from one heading to another. */
export function angleDelta(from: number, to: number): number {
  const turn = (to - from) % (Math.PI * 2);
  if (turn > Math.PI) return turn - Math.PI * 2;
  if (turn < -Math.PI) return turn + Math.PI * 2;
  return turn;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function stepMotion(m: Motion, input: MoveInput, dt: number): void {
  if (input.hop && !m.hopHeld && m.grounded) {
    m.vy = HOP_SPEED;
    m.grounded = false;
  }
  m.hopHeld = input.hop;

  // Small fixed slices keep the feel identical at 30 and 144 frames a second.
  let left = Math.min(dt, LONGEST_FRAME);
  while (left > 1e-9) {
    const h = Math.min(left, SUBSTEP);
    slice(m, input, h);
    left -= h;
  }
}

function slice(m: Motion, input: MoveInput, h: number): void {
  const push = Math.hypot(input.x, input.z);
  const moving = push > 0.01;
  const scale = moving ? (input.jog ? JOG_SPEED : WALK_SPEED) / Math.max(push, 1) : 0;
  const wantX = input.x * scale;
  const wantZ = input.z * scale;

  const ease = 1 - Math.exp(-(moving ? SPEED_UP : SLOW_DOWN) * h);
  m.skidding = moving && m.grounded && m.vx * wantX + m.vz * wantZ < -1;
  m.vx += (wantX - m.vx) * ease;
  m.vz += (wantZ - m.vz) * ease;
  if (!moving && Math.hypot(m.vx, m.vz) < STANDSTILL) {
    m.vx = 0;
    m.vz = 0;
  }
  m.x += m.vx * h;
  m.z += m.vz * h;

  const heading = input.face ?? (moving ? Math.atan2(wantX, wantZ) : m.yaw);
  const turn = angleDelta(m.yaw, heading);
  m.yawRate += (TURN_PULL * TURN_PULL * turn - 2 * TURN_PULL * m.yawRate) * h;
  m.yawRate = clamp(m.yawRate, -MAX_TURN, MAX_TURN);
  m.yaw = angleDelta(0, m.yaw + m.yawRate * h);

  if (!m.grounded) {
    m.vy -= GRAVITY * h;
    m.y += m.vy * h;
    if (m.y <= 0) {
      m.y = 0;
      m.vy = 0;
      m.grounded = true;
    }
  }
}

/** Moves a round body out of any box it overlaps and cancels speed into the surface. */
export function pushOut(m: Pick<Motion, 'x' | 'z' | 'vx' | 'vz'>, radius: number, boxes: readonly Box[]): void {
  for (const box of boxes) {
    const dx = m.x - box.x;
    const dz = m.z - box.z;
    const overX = dx - clamp(dx, -box.halfX, box.halfX);
    const overZ = dz - clamp(dz, -box.halfZ, box.halfZ);
    const gap = Math.hypot(overX, overZ);
    if (gap >= radius) continue;

    let nx: number;
    let nz: number;
    let depth: number;
    if (gap > 0) {
      nx = overX / gap;
      nz = overZ / gap;
      depth = radius - gap;
    } else {
      const toSideX = box.halfX - Math.abs(dx);
      const toSideZ = box.halfZ - Math.abs(dz);
      const alongX = toSideX < toSideZ;
      nx = alongX ? Math.sign(dx) || 1 : 0;
      nz = alongX ? 0 : Math.sign(dz) || 1;
      depth = radius + Math.min(toSideX, toSideZ);
    }
    m.x += nx * depth;
    m.z += nz * depth;
    const into = m.vx * nx + m.vz * nz;
    if (into < 0) {
      m.vx -= into * nx;
      m.vz -= into * nz;
    }
  }
}
