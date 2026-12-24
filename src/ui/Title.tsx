import { useLoading } from '../app/loading';
import { usePanel, type Stage } from '../app/stage';
import { whenIs } from '../game/day';
import { Wordmark } from './Wordmark';

export function Title({ stage }: { stage: Stage }) {
  const { awake, ready, failed, save } = usePanel();
  const part = useLoading((loading) => loading.part);

  const begun = save.day > 1 || Object.keys(save.done).length > 0;

  return (
    <main className="title" inert={awake}>
      <h1><Wordmark /></h1>
      <div className="pitch">
        {failed ? (
          <>
            <p role="alert">The kitchen did not open. Check your connection. An old browser may not be able to draw it.</p>
            <button type="button" className="start" onClick={() => location.reload()}>Try again</button>
          </>
        ) : (
          <>
            <p>{begun ? 'June has left a note on the fridge.' : 'Bit is a house robot. June has left a note with three chores.'}</p>
            {begun && <p className="when">{whenIs(save)}</p>}
            <button type="button" className="start" disabled={!ready} style={{ backgroundSize: `${ready ? 100 : part * 100}% 100%` }} onClick={stage.wake}>
              {!ready ? 'Opening the kitchen' : begun ? 'Continue' : 'New game'}
            </button>
            {!ready && <progress className="unseen" aria-label="Loading" value={part} />}
          </>
        )}
      </div>
    </main>
  );
}
