import { useFrame } from '@react-three/fiber';
import { usePanel, type Stage } from '../app/stage';
import { PARTS } from './score';

/** Tells the sound where Bit is and how many chores are done. Draws nothing. */
export function Hearing({ stage }: { stage: Stage }) {
  useFrame(() => {
    const { sounds, motion, runs } = stage;
    sounds.hear(motion);
    const done = Object.values(runs).filter((run) => run.over).length;
    const { awake, time } = usePanel.getState();
    // The piano plays alone in the morning, and the whole band in the evening. The title screen has no music.
    const evening = time !== 'day' && time !== 'dawn';
    sounds.band(!awake ? 0 : evening ? PARTS.length : 1 + done);
  });
  return null;
}
