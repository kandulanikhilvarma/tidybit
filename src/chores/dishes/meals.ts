import { CELL, createDirt, type Dirt, type DirtMap } from '../dirt';
import { bumps, CRUMB, COFFEE, createBrushes, FILM, JAM, type Stain } from '../stains';

const YOLK: Stain = { colour: [244, 168, 28], hides: 0.95, thick: 0.9 };
const BUTTER: Stain = { colour: [236, 208, 128], hides: 0.6, thick: 0.4 };
const PORRIDGE: Stain = { colour: [206, 182, 140], hides: 0.95, thick: 0.75 };

export type Shape = 'plate' | 'saucer' | 'bowl';

/** Half as wide as the whole dish, in metres. */
export const RADIUS: Readonly<Record<Shape, number>> = { plate: 0.137, saucer: 0.105, bowl: 0.097 };

type Brushes = ReturnType<typeof createBrushes>;

export interface Meal {
  shape: Shape;
  /** The colour of the glaze round the rim. */
  band: string;
  spill(brush: Brushes): void;
}

const film = ({ paint }: Brushes, reach: number, stain: Stain, seed: number) =>
  paint(0, 0, reach, stain, (dx, dz) => {
    const from = Math.hypot(dx, dz) / reach;
    return (1.2 - from - bumps(dx * 34 + seed, dz * 34 + seed) * 0.7) * 0.05;
  });

/** In the order they come out of the sink. */
export const MEALS: readonly Meal[] = [
  {
    shape: 'plate',
    band: '#1769E0',
    spill(brush) {
      film(brush, 0.114, BUTTER, 3);
      brush.splat(-0.0228, 0.0137, 0.0342, YOLK, 5);
      brush.blob(0.057, -0.0342, 0.0194, YOLK);
      brush.crumbs(0.0342, 0.057, 0.0342, 12);
    },
  },
  {
    shape: 'saucer',
    band: '#F0C46A',
    spill(brush) {
      film(brush, 0.0798, FILM, 8);
      brush.splat(0.0137, -0.0091, 0.0274, JAM, 5);
      brush.crumbs(-0.0228, 0.0251, 0.0274, 14);
    },
  },
  {
    shape: 'bowl',
    band: '#7F8F78',
    spill(brush) {
      film(brush, 0.0889, PORRIDGE, 14);
      brush.splat(0.0114, 0.0137, 0.0296, PORRIDGE, 5);
    },
  },
  {
    shape: 'plate',
    band: '#1769E0',
    spill(brush) {
      film(brush, 0.1083, FILM, 21);
      brush.splat(0.0342, 0.0228, 0.0308, JAM, 6);
      brush.splat(-0.0513, -0.0228, 0.0228, YOLK, 3);
      brush.crumbs(-0.0114, 0.057, 0.0342, 16);
    },
  },
  {
    shape: 'saucer',
    band: '#F0C46A',
    spill(brush) {
      film(brush, 0.09, FILM, 27);
      brush.ring(0, 0, 0.0456, COFFEE);
      brush.splat(0.0388, 0.0342, 0.0171, COFFEE, 4);
      brush.crumbs(-0.0285, -0.0114, 0.0342, 10);
      brush.blob(-0.0342, 0.0285, 0.0137, CRUMB);
    },
  },
];

/** Food sticks to the part of the dish a sponge reaches, short of the rolled rim. */
const GRIME = 0.94;

/** The leftovers on one dish, in the dish's own flat map with its middle at 0, 0. */
export function dirtyDish({ shape, spill }: Meal, seed: number): Dirt {
  const radius = RADIUS[shape];
  const cells = Math.ceil((radius * 2) / CELL) + 2;
  const map: DirtMap = { x0: (-cells * CELL) / 2, z0: (-cells * CELL) / 2, columns: cells, rows: cells };
  return createDirt(map, (_, amount, stains) =>
    spill(createBrushes(map, amount, stains, seed, (x, z) => Math.hypot(x, z) < radius * GRIME)));
}
