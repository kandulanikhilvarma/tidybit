export interface Spring {
  x: number;
  v: number;
}

export const spring = (x = 0): Spring => ({ x, v: 0 });

/** `speed` is how quickly it swings; `damping` below 1 overshoots, 1 does not. */
export function stepSpring(s: Spring, target: number, speed: number, damping: number, dt: number): number {
  let left = Math.min(dt, 0.1);
  while (left > 1e-9) {
    const h = Math.min(left, 1 / 120);
    s.v += (speed * speed * (target - s.x) - 2 * damping * speed * s.v) * h;
    s.x += s.v * h;
    left -= h;
  }
  return s.x;
}
