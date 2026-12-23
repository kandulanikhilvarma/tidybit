import { paintBreakfast } from './breakfast';

/** Side of one square of grime. The camera shows about 3 mm to the pixel. */
export const CELL = 0.005;
/** Thinner than this and grime no longer shows. */
export const VISIBLE = 0.2;
/** Grime rubbed off per metre the cloth travels over it. Thin film goes in one pass, jam takes two. */
const RUB = 7.5;
/** Columns to a heap: 20 cm of worktop. */
const HEAP = 40;

export interface DirtMap {
  readonly x0: number;
  readonly z0: number;
  readonly columns: number;
  readonly rows: number;
}

export interface Dirt extends DirtMap {
  /** What the grime looks like in each square: red, green, blue, and how well it hides the wood. */
  readonly stains: Uint8Array;
  /** How much is left in each square, 0 to 255, ready to hand to the graphics card. */
  readonly left: Uint8Array;
  /** Goes up whenever `left` changes. */
  readonly version: number;
  /** Rubs along a straight line and says how many squares came clean. */
  wipe(x0: number, z0: number, x1: number, z1: number, radius: number): number;
  /** The middle of the grime in each 20 cm of worktop, worst looking first. */
  heaps(): { x: number; z: number }[];
  /** 0 when nothing has been wiped, 1 when no grime shows. */
  cleanFraction(): number;
  clear(): void;
  /** Puts all of the mess back. */
  reset(): void;
}

export function createDirt(
  map: DirtMap = { x0: -2.2, z0: -2.14, columns: 1036, rows: 98 },
  paint: (map: DirtMap, amount: Float32Array, stains: Uint8Array) => void = paintBreakfast,
): Dirt {
  const { x0: left0, z0: back0, columns, rows } = map;
  const mess = new Float32Array(columns * rows);
  const stains = new Uint8Array(columns * rows * 4);
  paint(map, mess, stains);
  const total = mess.reduce((sum, v) => sum + Number(v > VISIBLE), 0);

  const amount = new Float32Array(mess);
  const left = new Uint8Array(columns * rows);
  let showing = total;
  let version = 0;

  function refill(source: Float32Array | null) {
    if (source) amount.set(source);
    else amount.fill(0);
    for (let i = 0; i < left.length; i++) left[i] = Math.round(amount[i]! * 255);
    showing = source ? total : 0;
    version++;
  }
  refill(mess);

  return {
    ...map,
    stains,
    left,
    get version() {
      return version;
    },
    wipe(x0, z0, x1, z1, radius) {
      const length = Math.hypot(x1 - x0, z1 - z0);
      if (length === 0) return 0;
      const dirX = (x1 - x0) / length;
      const dirZ = (z1 - z0) / length;
      const first = (low: number, from: number) => Math.max(0, Math.floor((low - radius - from) / CELL));
      const last = (high: number, from: number, count: number) =>
        Math.min(count - 1, Math.ceil((high + radius - from) / CELL));
      const c0 = first(Math.min(x0, x1), left0);
      const c1 = last(Math.max(x0, x1), left0, columns);
      const r0 = first(Math.min(z0, z1), back0);
      const r1 = last(Math.max(z0, z1), back0, rows);

      let cleaned = 0;
      let touched = false;
      for (let row = r0; row <= r1; row++) {
        const toZ = back0 + (row + 0.5) * CELL - z0;
        for (let column = c0; column <= c1; column++) {
          const i = row * columns + column;
          const before = amount[i]!;
          if (before === 0) continue;
          const toX = left0 + (column + 0.5) * CELL - x0;
          const along = toX * dirX + toZ * dirZ;
          const half = radius * radius - (toX * toX + toZ * toZ - along * along);
          if (half <= 0) continue;
          // The exact distance the round cloth slides over this square, so frame rate changes nothing.
          const chord = Math.sqrt(half);
          const rubbed = Math.min(length, along + chord) - Math.max(0, along - chord);
          if (rubbed <= 0) continue;
          const after = Math.max(0, before - rubbed * RUB);
          amount[i] = after;
          left[i] = Math.round(after * 255);
          touched = true;
          if (before > VISIBLE && after <= VISIBLE) cleaned++;
        }
      }
      showing -= cleaned;
      if (touched) version++;
      return cleaned;
    },
    heaps() {
      const found = Array.from({ length: Math.ceil(columns / HEAP) }, () => ({ weight: 0, column: 0, row: 0 }));
      for (let i = 0; i < amount.length; i++) {
        if (amount[i]! <= VISIBLE) continue;
        const column = i % columns;
        const heap = found[Math.floor(column / HEAP)]!;
        // Thick jam should draw the eye before a thin film does.
        const weight = amount[i]! * stains[i * 4 + 3]!;
        heap.weight += weight;
        heap.column += weight * column;
        heap.row += weight * Math.floor(i / columns);
      }
      return found
        .filter((heap) => heap.weight > 0)
        .sort((a, b) => b.weight - a.weight)
        .map(({ weight, column, row }) => ({
          x: left0 + (column / weight + 0.5) * CELL,
          z: back0 + (row / weight + 0.5) * CELL,
        }));
    },
    cleanFraction: () => (total === 0 ? 1 : 1 - showing / total),
    clear: () => refill(null),
    reset: () => refill(mess),
  };
}
