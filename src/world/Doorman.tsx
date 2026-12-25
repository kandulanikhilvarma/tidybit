import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { usePanel, type Stage } from '../app/stage';
import { doorsOf, gapTo, hasLeft, keptFrom, throughDoor, wayTo, type Door } from '../game/house';
import { PLACES } from '../game/places';
import { leaveRoom, loadRoom, useRooms } from './rooms';

/** Metres from a door at which the room behind it is fetched. */
const NEAR = 2.2;
/** Seconds until the screen is covered. The style sheet has the same number. */
const COVERED = 0.15;
/** Frames of the new room behind the cover. The first is slow, because the room goes to the graphics card then. */
const FRAMES = 3;
/** Closer than this, a door draws Bit to its middle, so that nobody has to aim. */
const DRAWN = 0.7;

/** Fetches the next room in time, takes Bit through the door, and lets go of rooms that are far away. Draws nothing. */
export function Doorman({ stage }: { stage: Stage }) {
  const now = useRef({ door: null as Door | null, since: 0, frames: 0 });

  useFrame((_, delta) => {
    const s = now.current;
    const { awake, time, place } = usePanel.getState();
    const { motion, errand } = stage;
    if (!awake || time !== 'day') {
      if (s.door) usePanel.setState({ crossing: false });
      s.door = null;
      return;
    }

    if (s.door) {
      s.since += delta;
      if (s.frames) {
        if (++s.frames <= FRAMES) return;
        s.door = null;
        usePanel.setState({ crossing: false });
      } else if (s.since >= COVERED) {
        stage.enter(s.door);
        s.frames = 1;
      }
      return;
    }

    const rooms = useRooms.getState();
    const kept = keptFrom(place);
    for (const other of PLACES) if (rooms[other] === 'ready' && !kept.includes(other)) leaveRoom(other);

    const next = errand?.heading && wayTo(place, errand.heading.to)?.[0];
    for (const door of doorsOf(place)) {
      const gap = gapTo(door, motion);
      const wanted = gap < NEAR || next === door.to;
      if (wanted && rooms[door.to] === 'away') void loadRoom(door.to);
      // Walking up to it again is another try.
      if (!wanted && rooms[door.to] === 'failed') leaveRoom(door.to);
      if (rooms[door.to] !== 'ready') continue;

      if (next === door.to && !errand!.heading!.through) {
        errand!.heading!.through = true;
        errand!.route = stage.routeTo(throughDoor(door));
      }
      if (gap < DRAWN && motion.vx * door.side > 0.3) motion.z += (door.z - motion.z) * (1 - Math.exp(-7 * Math.min(delta, 0.1)));
      if (hasLeft(door, motion)) {
        Object.assign(s, { door, since: 0, frames: 0 });
        usePanel.setState({ crossing: true });
      }
    }
  });
  return null;
}
