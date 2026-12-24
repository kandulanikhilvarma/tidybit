import { create } from 'zustand';
import type { Run } from '../game/chore';
import { STARS } from '../game/stars';

export type Job = 'counters' | 'dishes' | 'breakfast';

/** The note stays up this long after a job is finished, so there is time to read it. */
export const READ_TIME = 7;

/** What the note says. Kept apart from the panel because it changes many times during a job. */
export const useProgress = create<{ open: boolean; job: Job; says: string; nows: string; stars: number }>(() => ({
  open: false,
  job: 'counters',
  says: '',
  nows: '',
  stars: 0,
}));

/** Each chore calls this every frame. It only touches the page when something on the note changes. */
export function showProgress<Work>(job: Job, { chore, work, stars }: Run<Work>, open: boolean, says: string) {
  const old = useProgress.getState();
  // A chore that is not going on must not close the other one's note.
  if (!open && old.job !== job) return;
  const nows = STARS.map((star) => chore.goals[star].now?.(work) ?? '').join('|');
  if (old.open !== open || old.job !== job || old.says !== says || old.nows !== nows || old.stars !== stars) {
    useProgress.setState({ open, job, says, nows, stars });
  }
}
