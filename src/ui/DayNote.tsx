import { usePanel, type Stage } from '../app/stage';
import { STARS } from '../game/stars';
import { JOBS, useProgress, type Job } from './progress';
import { StarShape } from './StarShape';

/** June's note: everything there is to do, how far along it is, and a way to send Bit to it. */
export function DayNote({ stage }: { stage: Stage }) {
  const { awake, noting, stars } = usePanel();
  const { open: working, chores } = useProgress();
  const shown = awake && noting && !working;
  const left = JOBS.filter((job) => !chores[job].over).length;

  const begin: Record<Job, () => void> = { counters: stage.tidy, dishes: stage.wash, breakfast: stage.cook };

  return (
    <aside id="today" className="note today" data-open={shown} aria-label="June's note" inert={!shown}>
      <p className="job">
        <b>{left ? 'Good morning, Bit' : 'Thank you, Bit'}</b>
        <button type="button" aria-label="Put the note away" onClick={stage.toggleNote}>Close</button>
      </p>
      <ul>
        {JOBS.map((job) => {
          const { says, stars: earned, over } = chores[job];
          return (
            <li key={job} data-over={over}>
              <button type="button" disabled={over} onClick={begin[job]}>
                <b>{stage[job].chore.name}</b>
                <span>{says}</span>
                {stars && (
                  <span className="earned" role="img" aria-label={`${earned} of 3 stars`}>
                    {STARS.map((star, i) => <StarShape key={star} earned={i < earned} />)}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="signed">{left ? 'Any order you like. June' : 'The kitchen looks lovely. June'}</p>
    </aside>
  );
}
