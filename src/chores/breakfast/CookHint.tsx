import { addAfterEffect } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Vector3 } from 'three';
import { usePanel, type Stage } from '../../app/stage';
import { BOWL, PLATE } from '../../world/worktop';
import { PAN } from './moves';
import { SET } from './rules';

export const STOVE_SPOT = new Vector3(PAN.x, 1.02, PAN.z);
const BOWL_SPOT = new Vector3(BOWL.x, 1.16, BOWL.z);
const PAN_SPOT = new Vector3(PAN.x, 1.14, PAN.z);
const PLATE_SPOT = new Vector3(PLATE.x, 1.0, PLATE.z);
/** Seconds after the start, when the camera has left the title. */
const SETTLED = 1.2;
/** Once a pancake is on the plate, a step is only explained after this many seconds of waiting. */
const STUCK = 4;
const MARGIN = 8;

type Tag = readonly [string, Vector3];

/** What the player can do next about breakfast, and where to write it. */
function nextStep({ errand, runs, things, view }: Stage, waited: number): Tag | null {
  const { breakfast } = runs;
  const cooking = things.breakfast;
  if (errand?.job !== 'breakfast') return cooking.next && !breakfast.over && !view.work && !errand ? ['Make breakfast', STOVE_SPOT] : null;
  const { phase, cake, stack } = cooking;
  if (stack.length > 0 && waited < STUCK) return null;
  if (phase === 'crack' && !cooking.knocked) return ['Tap to crack', BOWL_SPOT];
  if (phase === 'whisk') return ['Hold and whisk', BOWL_SPOT];
  if (phase === 'pour' && cooking.batter < 0.1) return ['Hold to pour', PAN_SPOT];
  if (phase === 'cook' && cake) {
    const done = cake.sides[cake.down];
    if (cake.flips === 0) return done >= 0.95 ? ['Flick up to flip', PAN_SPOT] : done > 0.1 ? ['Wait for bubbles', PAN_SPOT] : null;
    return done >= Math.max(SET, 0.95) ? ['Tap the plate', PLATE_SPOT] : null;
  }
  return null;
}

/** A paper tag at the stove that says how to make pancakes, one step at a time. */
export function CookHint({ stage }: { stage: Stage }) {
  const tag = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const point = new Vector3();
    let ready = 0;
    let busy = 0;
    const cooking = stage.things.breakfast;
    let phase = cooking.phase;

    return addAfterEffect((now) => {
      const { camera, pointer } = stage;
      if (!tag.current || !camera) return;
      if (!usePanel.getState().awake) ready = now + SETTLED * 1000;
      if (pointer.held || cooking.phase !== phase) busy = now;
      phase = cooking.phase;
      const step = now > ready ? nextStep(stage, (now - busy) / 1000) : null;
      let shown = step !== null;
      if (step) {
        const { innerWidth: width, innerHeight: height } = window;
        point.copy(step[1]).project(camera);
        const x = ((point.x + 1) / 2) * width;
        const half = tag.current.offsetWidth / 2;
        shown = x > half + MARGIN && x < width - half - MARGIN;
        if (tag.current.textContent !== step[0]) tag.current.textContent = step[0];
        tag.current.style.left = `${x}px`;
        tag.current.style.top = `${((1 - point.y) / 2) * height}px`;
      }
      tag.current.dataset.shown = String(shown);
    });
  }, [stage]);

  return <p ref={tag} className="tag" data-job="breakfast" data-shown="false" />;
}
