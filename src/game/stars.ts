export const STARS = ['done', 'neat', 'flourish'] as const;
export type Star = (typeof STARS)[number];

export interface Goal<Work> {
  /** What it takes, in the player's words. */
  readonly says: string;
  met(work: Work): boolean;
  /** How it is going, for goals that count something. */
  now?(work: Work): string;
}

export type Goals<Work> = Readonly<Record<Star, Goal<Work>>>;

/**
 * How many stars the work is worth. They come in order, so a quick but sloppy job gets no flourish.
 * Flourish waits until the chore is `over`, because style can still slip before then.
 */
export function judge<Work>(goals: Goals<Work>, work: Work, over: boolean): number {
  if (!goals.done.met(work)) return 0;
  if (!goals.neat.met(work)) return 1;
  return over && goals.flourish.met(work) ? 3 : 2;
}
