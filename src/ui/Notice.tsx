import { usePanel, type Problem, type Stage } from '../app/stage';

const SAYS: Record<Problem, string> = {
  damaged: 'Your saved game could not be read, so this is a new one. The old save is kept in this browser.',
  newer: 'Your saved game is from a newer version of tidybit, so this is a new one. The old save is kept. Reload to get the newest version.',
  blocked: 'This browser does not let tidybit save. You can play, but it is all forgotten when the page closes.',
  older: 'tidybit is open somewhere else, and is further along there. What you finish here is not kept.',
};

const RELOADS: Partial<Record<Problem, string>> = { newer: 'Reload', older: 'Load that progress' };

/** Says what went wrong with the save. The game goes on behind it. */
export function Notice({ stage }: { stage: Stage }) {
  const problem = usePanel((panel) => panel.problem);
  if (!problem) return null;
  const reload = RELOADS[problem];
  return (
    <div className="notice" role="alert">
      <p>{SAYS[problem]}</p>
      <div className="answers">
        {reload && <button type="button" onClick={() => location.reload()}>{reload}</button>}
        <button type="button" onClick={stage.closeNotice}>Close</button>
      </div>
    </div>
  );
}
