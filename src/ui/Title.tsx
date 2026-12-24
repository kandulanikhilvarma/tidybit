import { useLoading } from '../app/loading';
import { usePanel, type Stage } from '../app/stage';
import { Wordmark } from './Wordmark';

export function Title({ stage }: { stage: Stage }) {
  const { awake, ready, failed } = usePanel();
  const part = useLoading((loading) => loading.part);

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
            <p>Bit is a house robot. June has left a note with three chores.</p>
            <button type="button" className="start" disabled={!ready} style={{ backgroundSize: `${ready ? 100 : part * 100}% 100%` }} onClick={stage.wake}>
              {ready ? 'Wake Bit' : 'Opening the kitchen'}
            </button>
            {!ready && <progress className="unseen" aria-label="Loading" value={part} />}
          </>
        )}
      </div>
    </main>
  );
}
