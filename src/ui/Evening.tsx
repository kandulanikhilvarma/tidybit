import { usePanel, type Stage } from '../app/stage';
import { payFor } from '../game/bolts';
import { CARDS } from '../game/chores';
import { planDay, thanksFor } from '../game/day';
import { Stars } from './StarShape';

/** The end of a day: the room as it was in the morning and as it is now, then what the day brought. */
export function Evening({ stage }: { stage: Stage }) {
  const { time, ended, save, stars } = usePanel();
  if (!ended || time === 'dawn') return null;

  if (time !== 'evening') {
    return (
      <div className="tour" data-shown={time === 'tour'} onPointerDown={stage.skipTour}>
        <p className="caption">This evening</p>
        <figure aria-label="This morning">
          <canvas ref={(canvas) => { stage.photo = canvas; }} />
          <figcaption className="caption">This morning</figcaption>
        </figure>
        <p className="caption skip"><span className="keys">Any key skips this</span><span className="touch">Tap to skip</span></p>
      </div>
    );
  }

  const finished = planDay(ended.day).chores.filter((id) => ended.done[id]);
  const earned = finished.reduce((sum, id) => sum + payFor(0, ended.done[id]!), 0);
  return (
    <div className="tour" data-shown>
      <section className="summary" role="dialog" aria-label="The end of the day">
        <h2>Day {ended.day} is done</h2>
        <ul>
          {finished.map((id) => (
            <li key={id}>
              <b>{CARDS[id].name}</b>
              {stars && <Stars earned={ended.done[id]!} />}
            </li>
          ))}
        </ul>
        <p className="count"><span>{earned} bolts today</span> <span>{save.bolts} in all</span></p>
        <p className="thanks">{thanksFor(ended.day)}<b>June</b></p>
        <button type="button" className="start" autoFocus onClick={stage.nextMorning}>Good night</button>
      </section>
    </div>
  );
}
