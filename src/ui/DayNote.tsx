import { useMemo } from 'react';
import { usePanel, type Stage } from '../app/stage';
import type { BuiltId } from '../chores/kit';
import { mayEnd, planDay, whenIs } from '../game/day';
import { useProgress } from './progress';
import { Stars } from './StarShape';

/** June's note: what there is to do today, how far along it is, and a way to send Bit to it. */
export function DayNote({ stage }: { stage: Stage }) {
  const { awake, noting, stars, save, time } = usePanel();
  const { open: working, chores } = useProgress();
  const plan = useMemo(() => planDay(save.day), [save.day]);
  // A day lists nothing that is not built.
  const listed = plan.chores as readonly BuiltId[];
  const shown = awake && noting && !working && time === 'day';
  const left = listed.filter((job) => !chores[job].over).length;

  return (
    <aside id="today" className="note today" data-open={shown} aria-label="June's note" inert={!shown}>
      <p className="job">
        <b>{left ? 'Good morning, Bit' : 'Thank you, Bit'}</b>
        <button type="button" aria-label="Put the note away" onClick={stage.toggleNote}>Close</button>
      </p>
      <p className="count"><span>{whenIs(save)}</span> <span>{save.bolts} bolts</span></p>
      <ul>
        {listed.map((job) => {
          const { says, stars: earned, over } = chores[job];
          return (
            <li key={job} data-over={over}>
              <button type="button" disabled={over} onClick={() => stage.begin(job)}>
                <b>{stage.runs[job].chore.name}</b>
                <span>{says}</span>
                {stars && <Stars earned={earned} />}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="signed">{left ? plan.note : 'The kitchen looks lovely.'} June</p>
      {mayEnd(plan, save.done) && <button type="button" className="end" onClick={stage.endDay}>End the day</button>}
    </aside>
  );
}
