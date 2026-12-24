import { usePanel, type Stage } from '../app/stage';
import { STARS, type Star } from '../game/stars';
import { useProgress } from './progress';
import { StarShape } from './StarShape';

const STAR_NAMES: Record<Star, string> = { done: 'Done', neat: 'Neat', flourish: 'Flourish' };

/** A paper note that slides up while Bit works. Without stars it only says how far along the job is. */
export function ChoreNote({ stage }: { stage: Stage }) {
  const { open, job, says, nows, stars } = useProgress();
  const showStars = usePanel((panel) => panel.stars);
  const { chore } = stage.runs[job];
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
              <li key={star}>
                <StarShape earned={earned} label={earned ? 'Earned' : 'Not yet'} />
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
