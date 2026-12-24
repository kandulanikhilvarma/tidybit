import { create } from 'zustand';
import type { Run } from '../game/chore';
import { STARS } from '../game/stars';

export const JOBS = ['counters', 'dishes', 'breakfast'] as const;
export type Job = (typeof JOBS)[number];

/** The note stays up this long after a job is finished, so there is time to read it. */
export const READ_TIME = 7;

interface Progress {
  /** The note about the chore in hand is up. */
  open: boolean;
  job: Job;
  says: string;
  nows: string;
  stars: number;
  /** All chores, for the note that lists them. */
  chores: Readonly<Record<Job, { says: string; stars: number; over: boolean }>>;
}

const UNTOUCHED = { says: '', stars: 0, over: false };

/** What the notes say. Kept apart from the panel because it changes many times during a job. */
export const useProgress = create<Progress>(() => ({
  open: false,
  job: 'counters',
  says: '',
  nows: '',
  stars: 0,
  chores: { counters: UNTOUCHED, dishes: UNTOUCHED, breakfast: UNTOUCHED },
}));

/** Each chore calls this every frame. It only touches the page when something on the note changes. */
export function showProgress<Work>(job: Job, { chore, work, stars, over }: Run<Work>, open: boolean, says: string) {
  const old = useProgress.getState();
  const listed = old.chores[job];
  if (listed.says !== says || listed.stars !== stars || listed.over !== over) {
    useProgress.setState({ chores: { ...old.chores, [job]: { says, stars, over } } });
  }
  // A chore that is not going on must not close the other one's note.
  if (!open && old.job !== job) return;
  const nows = STARS.map((star) => chore.goals[star].now?.(work) ?? '').join('|');
  if (old.open !== open || old.job !== job || old.says !== says || old.nows !== nows || old.stars !== stars) {
    useProgress.setState({ open, job, says, nows, stars });
  }
}
