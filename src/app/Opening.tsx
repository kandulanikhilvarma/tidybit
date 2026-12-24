import { useFrame } from '@react-three/fiber';
import { Component, useRef, type ReactNode } from 'react';
import { findRoute, type Spot } from '../robot/route';
import { BODY_RADIUS } from '../robot/motion';
import { usePanel, type Stage } from './stage';

/** Shows nothing where the room would be and lets the title say that something went wrong. */
export class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    usePanel.setState({ failed: true });
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Frames before the room counts as ready. The first one is slow, because it sets up all the paints. */
const FIRST_FRAMES = 3;
/** Places to wander past: the sink, behind the letters, the open floor and the stove. */
const HAUNTS: readonly Spot[] = [{ x: -0.6, z: -1.2 }, { x: -1.5, z: 0.3 }, { x: 0.5, z: 0.5 }, { x: 1.1, z: -1.15 }];
/** Seconds Bit stands before it sleepwalks on. */
const DOZE = 4;
const SLEEPY_PACE = 0.45;

/** Says when the room can be seen. Until the player wakes Bit, it also sends Bit sleepwalking about the kitchen. */
export function Opening({ stage }: { stage: Stage }) {
  const now = useRef({ frames: 0, dozed: 0, haunt: 0 });

  useFrame((_, delta) => {
    const s = now.current;
    if (++s.frames === FIRST_FRAMES) usePanel.setState({ ready: true });
    if (usePanel.getState().awake || stage.errand) {
      s.dozed = 0;
      return;
    }
    s.dozed += Math.min(delta, 0.1);
    if (s.dozed < DOZE || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = HAUNTS[s.haunt++ % HAUNTS.length]!;
    stage.errand = { route: findRoute(stage.motion, to, BODY_RADIUS, stage.boxes), touch: null, wipe: null, pace: SLEEPY_PACE };
  });
  return null;
}
