import { pushOut, type Box } from '../robot/motion';

export const WORKTOP_HEIGHT = 0.9;

/** The part of the worktops a cloth can reach, as rectangles seen from above. */
export interface Stretch {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

const BACK = -2.14;
const FRONT = -1.655;
/** One each side of the stove. Sizes follow build_cabinets in art/blender/kitchen.py. */
export const STRETCHES: readonly Stretch[] = [
  { x0: -2.2, x1: 0.94, z0: BACK, z1: FRONT },
  { x0: 1.66, x1: 2.97, z0: BACK, z1: FRONT },
];

/** The dish rack. It is made in code, not in Blender, so its place is only written here. */
export const RACK: Box = { x: -1.62, z: -1.975, halfX: 0.17, halfZ: 0.13 };

/** Breakfast things. They are made in code as well. The pan stands on the free burner at the front of the stove. */
export const PLATE: Box = { x: 1.83, z: -1.8, halfX: 0.115, halfZ: 0.115 };
export const BOWL: Box = { x: 2.14, z: -1.8, halfX: 0.112, halfZ: 0.112 };
export const EGG_BOX: Box = { x: 2.14, z: -2.05, halfX: 0.08, halfZ: 0.05 };
export const BUTTER: Box = { x: 1.965, z: -2.06, halfX: 0.055, halfZ: 0.04 };
/** A folded cloth for the whisk and the ladle. */
export const TOOLS: Box = { x: 2.32, z: -1.79, halfX: 0.062, halfZ: 0.125 };
export const BURNER = { x: 1.465, z: -1.83, y: 0.932 };

/** What stands on the worktops, plus the basin. Places follow build_worktop_things in kitchen.py. */
export const THINGS: readonly Box[] = [
  { x: -1, z: -1.98, halfX: 0.37, halfZ: 0.19 },
  RACK,
  { x: -1.46, z: -1.71, halfX: 0.062, halfZ: 0.08 },
  { x: 0.52, z: -2.06, halfX: 0.14, halfZ: 0.085 },
  { x: -1.885, z: -2.08, halfX: 0.055, halfZ: 0.05 },
  { x: -2.04, z: -1.94, halfX: 0.04, halfZ: 0.04 },
  { x: 1.8, z: -2.13, halfX: 0.05, halfZ: 0.05 },
  { x: 2.62, z: -2.0, halfX: 0.11, halfZ: 0.11 },
  PLATE,
  BOWL,
  EGG_BOX,
  BUTTER,
  TOOLS,
];

export function isCovered(x: number, z: number): boolean {
  return THINGS.some((thing) => Math.abs(x - thing.x) < thing.halfX && Math.abs(z - thing.z) < thing.halfZ);
}

/** The bare stretch of worktop at a point, if there is one. */
export function stretchAt(x: number, y: number, z: number): Stretch | null {
  if (Math.abs(y - WORKTOP_HEIGHT) > 0.02 || isCovered(x, z)) return null;
  return STRETCHES.find((s) => x >= s.x0 && x <= s.x1 && z <= s.z1 + 0.02) ?? null;
}

/** The closest place to a point where a round cloth lies flat, clear of everything standing there. */
export function keepOnWorktop(point: { x: number; z: number }, stretch: Stretch, radius: number): void {
  const spot = { x: point.x, z: point.z, vx: 0, vz: 0 };
  const clamp = () => {
    spot.x = Math.min(stretch.x1, Math.max(stretch.x0, spot.x));
    spot.z = Math.min(stretch.z1, Math.max(stretch.z0, spot.z));
  };
  clamp();
  pushOut(spot, radius, THINGS);
  clamp();
  point.x = spot.x;
  point.z = spot.z;
}
