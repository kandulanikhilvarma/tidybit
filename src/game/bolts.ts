/** What a chore is worth with no, one, two and three stars. */
const WORTH = [0, 10, 15, 20] as const;

/** Bolts for a chore that had `before` stars today and has `after` now. A star is paid once a day. */
export function payFor(before: number, after: number): number {
  return Math.max(0, WORTH[after]! - WORTH[before]!);
}
