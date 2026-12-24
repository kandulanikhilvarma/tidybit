import { judge, STARS, type Goals, type Star } from './stars';

export interface Chore<Work> {
  readonly name: string;
  readonly goals: Goals<Work>;
  /** The state of things before anyone has started. */
  start(): Work;
  /** Nothing is left to do. */
  over(work: Work): boolean;
}

/** One go at a chore. There is no way to fail: stars are only ever added, and nothing runs out. */
export interface Run<Work> {
  readonly chore: Chore<Work>;
  /** What has been done so far. The chore's own code writes to it. */
  readonly work: Work;
  readonly stars: number;
  readonly over: boolean;
  /** Looks at the work and hands back the stars earned since the last look. */
  check(): readonly Star[];
  /** Takes up a go that was finished earlier, before the page closed. */
  resume(stars: number): void;
  restart(): void;
}

const NONE: readonly Star[] = [];

/** `onOver` is told the stars when the chore is finished. */
export function createRun<Work>(chore: Chore<Work>, onOver?: (stars: number) => void): Run<Work> {
  let work = chore.start();
  let stars = 0;
  let over = false;

  return {
    chore,
    get work() {
      return work;
    },
    get stars() {
      return stars;
    },
    get over() {
      return over;
    },
    check() {
      if (over) return NONE;
      over = chore.over(work);
      const before = stars;
      stars = Math.max(stars, judge(chore.goals, work, over));
      if (over) onOver?.(stars);
      return stars > before ? STARS.slice(before, stars) : NONE;
    },
    resume(earned) {
      stars = earned;
      over = true;
    },
    restart() {
      work = chore.start();
      stars = 0;
      over = false;
    },
  };
}
