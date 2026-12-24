import { usePanel } from '../app/stage';

/** A curtain between the days. The room is laid out behind it. */
export function Morning() {
  const { time, ended, save } = usePanel();
  const night = ended !== null && time !== 'dawn';
  return (
    <div className="curtain" data-shut={time === 'dusk' || time === 'dawn'} data-night={night}>
      <p role="status">{night ? 'Evening' : `Day ${save.day}`}</p>
    </div>
  );
}
