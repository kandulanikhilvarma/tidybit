import type { Box } from './motion';

export interface Spot {
  x: number;
  z: number;
}

const CELL = 0.15;
/** Half the width of the square the search covers. No room is bigger. */
const REACH = 7.5;
const SIDE = Math.round((REACH * 2) / CELL);
const SLACK = 0.03;
const NEAR = 0.14;
const ARRIVED = 0.04;
const EASE_IN = 0.45;

const cellOf = (v: number) => Math.min(SIDE - 1, Math.max(0, Math.floor((v + REACH) / CELL)));
const middle = (cell: number) => (cell + 0.5) * CELL - REACH;

function free(x: number, z: number, radius: number, boxes: readonly Box[]): boolean {
  return boxes.every((box) => {
    const overX = Math.max(Math.abs(x - box.x) - box.halfX, 0);
    const overZ = Math.max(Math.abs(z - box.z) - box.halfZ, 0);
    return Math.hypot(overX, overZ) >= radius - SLACK;
  });
}

function clearLine(a: Spot, b: Spot, radius: number, boxes: readonly Box[]): boolean {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.05);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!free(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, radius, boxes)) return false;
  }
  return true;
}

/** Corners to walk through, ending at `to` or at the closest spot a body of this radius can stand. */
export function findRoute(from: Spot, to: Spot, radius: number, boxes: readonly Box[]): Spot[] {
  if (clearLine(from, to, radius, boxes)) return [{ x: to.x, z: to.z }];

  const cameFrom = new Int32Array(SIDE * SIDE).fill(-1);
  const start = cellOf(from.z) * SIDE + cellOf(from.x);
  cameFrom[start] = start;
  const queue = [start];
  let best = start;
  let bestGap = Infinity;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head]!;
    const cx = cell % SIDE;
    const cz = Math.floor(cell / SIDE);
    const gap = Math.hypot(middle(cx) - to.x, middle(cz) - to.z);
    if (gap < bestGap) {
      bestGap = gap;
      best = cell;
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= SIDE || nz >= SIDE) continue;
      const next = nz * SIDE + nx;
      if (cameFrom[next] !== -1 || !free(middle(nx), middle(nz), radius, boxes)) continue;
      cameFrom[next] = cell;
      queue.push(next);
    }
  }

  const cells: Spot[] = [];
  for (let cell = best; cell !== start; cell = cameFrom[cell]!) {
    cells.unshift({ x: middle(cell % SIDE), z: middle(Math.floor(cell / SIDE)) });
  }
  if (free(to.x, to.z, radius, boxes) && bestGap < CELL) cells.push({ x: to.x, z: to.z });

  // Pull the string tight: skip every corner that can be passed in a straight line.
  const route: Spot[] = [];
  let at: Spot = from;
  for (let i = 0; i < cells.length; ) {
    let far = i;
    for (let j = cells.length - 1; j > i; j--) {
      if (clearLine(at, cells[j]!, radius, boxes)) {
        far = j;
        break;
      }
    }
    at = cells[far]!;
    route.push(at);
    i = far + 1;
  }
  return route;
}

/** Which way to push to follow a route, slowing at the end. Drops corners once passed; null when there. */
export function follow(route: Spot[], at: Spot): Spot | null {
  while (route.length) {
    const { x, z } = route[0]!;
    const gap = Math.hypot(x - at.x, z - at.z);
    const last = route.length === 1;
    if (gap < (last ? ARRIVED : NEAR)) {
      route.shift();
      continue;
    }
    const push = last ? Math.min(1, gap / EASE_IN + 0.08) : 1;
    return { x: ((x - at.x) / gap) * push, z: ((z - at.z) / gap) * push };
  }
  return null;
}
