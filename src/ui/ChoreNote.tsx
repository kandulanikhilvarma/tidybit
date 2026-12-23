import { usePanel, type Stage } from '../app/stage';
import { STARS, type Star } from '../game/stars';
import { useProgress } from './progress';

const STAR_NAMES: Record<Star, string> = { done: 'Done', neat: 'Neat', flourish: 'Flourish' };

/** A paper note that slides up while Bit works. Without stars it only says how far along the job is. */
export function ChoreNote({ stage }: { stage: Stage }) {
  const { open, job, says, nows, stars } = useProgress();
  const showStars = usePanel((panel) => panel.stars);
  const { chore } = stage[job];
  const counts = nows.split('|');

  return (
    <aside className="note" data-job={job} data-open={open} aria-label="Chore" aria-hidden={!open}>
      <p className="job">
        <b>{chore.name}</b> <span>{says}</span>
      </p>
      {showStars && (
        <ul>
          {STARS.map((star, i) => {
            const goal = chore.goals[star];
            const earned = i < stars;
            return (
              <li key={star} data-earned={earned}>
                <svg viewBox="0 0 24 24" role="img" aria-label={earned ? 'Earned' : 'Not yet'}>
                  <path d="M12 2.8 14.8 8.7 21.2 9.5 16.5 13.9 17.7 20.3 12 17.2 6.3 20.3 7.5 13.9 2.8 9.5 9.2 8.7Z" />
                </svg>
                <b>{STAR_NAMES[star]}</b>
                <span>{goal.says}{counts[i] && <i>{counts[i]}</i>}</span>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
