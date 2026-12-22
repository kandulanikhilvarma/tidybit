export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LimbPose {
  /** Elbow or knee. */
  joint: Vec3;
  /** Wrist or ankle. */
  end: Vec3;
  /** 1 at rest, up to the limb's limit when the tubes slide out. */
  stretch: number;
}

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const along = (from: Vec3, dir: Vec3, d: number): Vec3 => ({
  x: from.x + dir.x * d,
  y: from.y + dir.y * d,
  z: from.z + dir.z * d,
});

function unit(v: Vec3, fallback: Vec3): Vec3 {
  const length = Math.sqrt(dot(v, v));
  return length < 1e-6 ? fallback : { x: v.x / length, y: v.y / length, z: v.z / length };
}

const DOWN: Vec3 = { x: 0, y: -1, z: 0 };
const SIDE: Vec3 = { x: 1, y: 0, z: 0 };
const AHEAD: Vec3 = { x: 0, y: 0, z: 1 };

/** The part of `v` at right angles to `dir`. */
const across = (v: Vec3, dir: Vec3) => along(v, dir, -dot(v, dir));

/** Two-part limb whose tubes telescope once the target is past its natural length. */
export function solveLimb(
  root: Vec3,
  target: Vec3,
  pole: Vec3,
  upper: number,
  lower: number,
  maxStretch: number,
): LimbPose {
  const toTarget = along(target, root, -1);
  const wanted = Math.sqrt(dot(toTarget, toTarget));
  const dir = unit(toTarget, DOWN);

  const stretch = Math.min(Math.max(wanted / (upper + lower), 1), maxStretch);
  const a = upper * stretch;
  const b = lower * stretch;
  const d = Math.min(Math.max(wanted, Math.abs(a - b) + 1e-4), a + b);

  const spare = Math.abs(dir.x) < 0.9 ? SIDE : AHEAD;
  const bend = unit(across(pole, dir), unit(across(spare, dir), AHEAD));
  const reach = (a * a + d * d - b * b) / (2 * d);
  const rise = Math.sqrt(Math.max(a * a - reach * reach, 0));

  return { joint: along(along(root, dir, reach), bend, rise), end: along(root, dir, d), stretch };
}
