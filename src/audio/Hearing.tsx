import { useFrame } from '@react-three/fiber';
import { usePanel, type Stage } from '../app/stage';
import { EAST } from '../game/house';
import { PARTS } from './score';

/** Tells the sound where Bit is and how many chores are done. Draws nothing. */
export function Hearing({ stage }: { stage: Stage }) {
  useFrame(() => {
    const { sounds, motion, runs } = stage;
    const done = Object.values(runs).filter((run) => run.over).length;
    const { awake, place, time } = usePanel.getState();
    sounds.hear({ x: motion.x + EAST[place]!, z: motion.z });
    // The piano plays alone in the morning, and the whole band in the evening. The title screen has no music.
    const evening = time !== 'day' && time !== 'dawn';
    sounds.band(!awake ? 0 : evening ? PARTS.length : 1 + done);
  });
  return null;
}
