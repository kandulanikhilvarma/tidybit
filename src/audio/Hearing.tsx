import { useFrame } from '@react-three/fiber';
import { usePanel, type Stage } from '../app/stage';

/** Tells the sound where Bit is and how many chores are done. Draws nothing. */
export function Hearing({ stage }: { stage: Stage }) {
  useFrame(() => {
    const { sounds, motion, counters, dishes, breakfast } = stage;
    sounds.hear(motion);
    const done = [counters, dishes, breakfast].filter((run) => run.over).length;
    // The piano plays alone at first. The title screen has no music.
    sounds.band(usePanel.getState().awake ? 1 + done : 0);
  });
  return null;
}
