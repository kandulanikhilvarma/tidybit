import {
  BufferAttribute,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  LatheGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BOWL, BUTTER, EGG_BOX, PLATE, TOOLS, WORKTOP_HEIGHT } from '../../world/worktop';
import { createDishShape } from '../dishes/shapes';

type Outline = readonly (readonly [number, number])[];

function paint(shape: BufferGeometry, colour: string): BufferGeometry {
  const { count } = shape.getAttribute('position');
  const shade = new Color(colour).toArray();
  shape.setAttribute('color', new BufferAttribute(new Float32Array(count * 3).map((_, i) => shade[i % 3]!), 3));
  shape.deleteAttribute('uv');
  return shape.index ? shape.toNonIndexed() : shape;
}

const lathe = (outline: Outline, sides: number) => new LatheGeometry(outline.map(([r, y]) => new Vector2(r, y)), sides);
const tube = (points: readonly (readonly [number, number, number])[], thick: number, steps: number, sides = 6, closed = false) =>
  new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p)), closed), steps, thick, sides, closed);

/** The inside of the mixing bowl, from the middle up to the rim, measured from the worktop. */
const BOWL_INSIDE: Outline = [[0, 0.012], [0.04, 0.013], [0.066, 0.024], [0.088, 0.048], [0.1, 0.078], [0.106, 0.1]];
const BOWL_OUTSIDE: Outline = [[0, 0.004], [0.046, 0.004], [0.048, 0], [0.054, 0], [0.057, 0.008], [0.078, 0.022], [0.098, 0.048], [0.109, 0.08], [0.112, 0.1], [0.113, 0.106]];
export const BOWL_RIM = WORKTOP_HEIGHT + 0.106;

/** How wide the bowl is inside at a height above the worktop. */
export function bowlWidth(height: number): number {
  for (let i = 1; i < BOWL_INSIDE.length; i++) {
    const [r0, y0] = BOWL_INSIDE[i - 1]!;
    const [r1, y1] = BOWL_INSIDE[i]!;
    if (height <= y1) return r0 + ((r1 - r0) * Math.max(height - y0, 0)) / (y1 - y0);
  }
  return BOWL_INSIDE.at(-1)![0];
}

/** The two places in the egg box, from its middle. */
export const EGG_SEATS = [-0.036, 0.036] as const;
export const EGG = { wide: 0.028, high: 0.037 };
/** The dinner plate from the dishes, a little smaller. */
const PLATE_SIZE = 0.84;
export const PLATE_TOP = WORKTOP_HEIGHT + 0.0137 * PLATE_SIZE;
export const BUTTER_SEAT = new Vector3(BUTTER.x + 0.026, WORKTOP_HEIGHT + 0.011, BUTTER.z + 0.008);

/** Everything that never moves: the bowl, the plate, the egg box and the butter, as one mesh. */
export function createStillShape(): BufferGeometry {
  const at = (shape: BufferGeometry, { x, z }: { x: number; z: number }, y = 0) => shape.translate(x, WORKTOP_HEIGHT + y, z);
  const cup: Outline = [[0.004, 0.008], [0.02, 0.012], [0.0295, 0.026], [0.032, 0.028], [0.034, 0.026], [0.034, 0.003]];
  return mergeGeometries([
    at(paint(lathe(BOWL_OUTSIDE, 28), '#6E93A0'), BOWL),
    at(paint(lathe([[0.113, 0.106], ...[...BOWL_INSIDE].reverse()], 28), '#F4EDDF'), BOWL),
    at(paint(createDishShape('plate').scale(PLATE_SIZE, PLATE_SIZE, PLATE_SIZE), '#F6F1E6'), PLATE, 0.0137 * PLATE_SIZE),
    at(paint(new RoundedBoxGeometry(0.12, 0.006, 0.245, 1, 0.003), '#C9775A'), TOOLS, 0.003),
    at(paint(new RoundedBoxGeometry(0.152, 0.02, 0.082, 2, 0.006), '#A99F8E'), EGG_BOX, 0.01),
    ...EGG_SEATS.map((x) => at(paint(lathe(cup, 12), '#B5AB99'), { x: EGG_BOX.x + x, z: EGG_BOX.z }, 0.004)),
    at(paint(new RoundedBoxGeometry(0.108, 0.01, 0.076, 2, 0.004), '#F6F1E6'), BUTTER, 0.005),
    at(paint(new RoundedBoxGeometry(0.046, 0.032, 0.044, 2, 0.005), '#F5D878'), { x: BUTTER.x - 0.022, z: BUTTER.z }, 0.026),
  ]);
}

/** The way the handle of the pan points: past Bit's right side. */
export const HANDLE_TURN = -0.69;
/** From the middle of the pan to where the hand holds it. */
export const HANDLE_HOLD = 0.245;
export const HANDLE_RISE = 0.05;
export const PAN_FLOOR = 0.0075;

/** A black iron pan with a wooden handle. It stands on height 0. */
export function createPanShape(): BufferGeometry {
  const iron: Outline = [
    [0, 0], [0.106, 0], [0.113, 0.004], [0.133, 0.036], [0.1365, 0.039], [0.133, 0.041], [0.129, 0.037], [0.1105, PAN_FLOOR + 0.002], [0.105, PAN_FLOOR], [0, PAN_FLOOR],
  ];
  return mergeGeometries([
    paint(lathe(iron, 32), '#33363B'),
    paint(tube([[0, 0.03, 0.128], [0, 0.041, 0.155], [0, HANDLE_RISE - 0.002, 0.185]], 0.0062, 5), '#4A4E55'),
    paint(new RoundedBoxGeometry(0.023, 0.017, 0.135, 3, 0.008).rotateX(-0.03).translate(0, HANDLE_RISE, 0.245), '#A5693B'),
  ]).rotateY(HANDLE_TURN);
}

/** A whisk standing on its wires, handle up. */
export function createWhiskShape(): BufferGeometry {
  const wires = Array.from({ length: 4 }, (_, i) => paint(
    tube([[0.006, 0.12, 0], [0.026, 0.06, 0], [0.022, 0.017, 0], [0, 0.002, 0], [-0.022, 0.017, 0], [-0.026, 0.06, 0], [-0.006, 0.12, 0]], 0.0013, 12, 3)
      .rotateY((i * Math.PI) / 4), '#C9CDD2',
  ));
  const handle: Outline = [[0, 0.108], [0.008, 0.11], [0.0085, 0.13], [0.0065, 0.14], [0.0095, 0.19], [0.0095, 0.225], [0.005, 0.236], [0, 0.237]];
  return mergeGeometries([...wires, paint(lathe(handle, 8), '#C88B4F')]).scale(1.25, 1.25, 1.25);
}

export const WHISK_HOLD = 0.225;
export const LADLE_HOLD = 0.2;
/** How wide the cup of the ladle is, and how far its floor is under the middle of its rim. */
export const LADLE = { wide: 0.034, deep: 0.026 };

/** A ladle. Height 0 is the rim of its cup, and the handle goes up from the side. */
export function createLadleShape(): BufferGeometry {
  const { wide, deep } = LADLE;
  const cup: Outline = [
    [0, -deep], [wide * 0.6, -deep * 0.82], [wide * 0.92, -deep * 0.4], [wide, 0], [wide - 0.002, 0.0006], [wide * 0.86, -deep * 0.36], [wide * 0.55, -deep * 0.72], [0, -deep * 0.9],
  ];
  return mergeGeometries([
    paint(lathe(cup, 20), '#C9CDD2'),
    paint(tube([[wide - 0.002, -0.004, 0], [wide + 0.003, 0.02, 0], [wide - 0.004, 0.07, 0], [0.006, 0.14, 0]], 0.0034, 10), '#C9CDD2'),
    paint(lathe([[0, 0.13], [0.006, 0.132], [0.0085, 0.17], [0.0095, 0.22], [0.005, 0.236], [0, 0.237]], 10), '#C88B4F'),
  ]);
}

/** Half an eggshell, a cup with its round end up. The inside is white. */
export function createShellShape(): BufferGeometry {
  const dome = (size: number, turned: boolean): Outline => {
    const points = Array.from({ length: 6 }, (_, i) => {
      const angle = (i / 5) * (Math.PI / 2);
      return [Math.max(Math.cos(angle) * EGG.wide * size, 0), Math.sin(angle) * EGG.high * size] as const;
    });
    return turned ? points.reverse() : points;
  };
  return mergeGeometries([paint(lathe(dome(1, false), 12), '#E8C39C'), paint(lathe(dome(0.93, true), 12), '#FFFDF6')]);
}

/** A pancake one unit in radius. Its height is in metres. */
export function createPancakeShape(): BufferGeometry {
  const edge: Outline = [
    [0, -0.5], [0.9, -0.5], [0.97, -0.34], [1, 0], [0.97, 0.34], [0.9, 0.5], [0, 0.5],
  ];
  const shape = lathe(edge, 32);
  shape.deleteAttribute('uv');
  return shape;
}

/** Gas flames in a ring, one unit high. */
export function createFlameShape(): BufferGeometry {
  return mergeGeometries(Array.from({ length: 16 }, (_, i) => {
    const flame = new ConeGeometry(0.0075, 1, 5, 1, true).translate(0, 0.5, 0);
    flame.deleteAttribute('uv');
    return flame.translate(0.1, 0, 0).rotateY((i / 16) * Math.PI * 2);
  }));
}
