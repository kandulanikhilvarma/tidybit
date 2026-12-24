import { addAfterEffect } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Vector3 } from 'three';
import { usePanel, type Stage } from '../../app/stage';
import { RACK } from '../../world/worktop';
import { ROUND } from './rules';
import { HOLD } from './washing';

export const SINK_SPOT = new Vector3(-1.2, 0.98, -1.98);
const DISH_SPOT = new Vector3(HOLD.x, HOLD.y + 0.12, HOLD.z - 0.1);
const TAP_SPOT = new Vector3(-1, 1.19, -2.14);
const RACK_SPOT = new Vector3(RACK.x, 1.08, RACK.z);
/** Seconds after the start, when the camera has left the title. */
const SETTLED = 1.2;
/** Once the player has done a dish, a step is only explained after this many seconds of waiting. */
const STUCK = 4;
const MARGIN = 8;

type Tag = readonly [string, Vector3];

/** What the player can do next with the dishes, and where to write it. */
function nextStep({ errand, runs, things, view }: Stage, waited: number): Tag | null {
  const { dishes } = runs;
  if (errand?.job !== 'dishes') return !dishes.over && !view.work && !errand ? ['Wash up', SINK_SPOT] : null;
  if (dishes.work.racked > 0 && waited < STUCK) return null;
  const { phase, dish } = things.dishes;
  if (phase === 'scrub' && dish!.rounds.turned < ROUND) return ['Scrub in circles', DISH_SPOT];
  if (phase === 'soapy') return ['Press the tap', TAP_SPOT];
  if (phase === 'rack') return ['Drag it to the rack', RACK_SPOT];
  return null;
}

/** A paper tag at the sink that says how to wash up, one step at a time. */
export function DishHint({ stage }: { stage: Stage }) {
  const tag = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const point = new Vector3();
    let ready = 0;
    let busy = 0;
    const washing = stage.things.dishes;
    let phase = washing.phase;

    return addAfterEffect((now) => {
      const { camera, pointer } = stage;
      if (!tag.current || !camera) return;
      if (!usePanel.getState().awake) ready = now + SETTLED * 1000;
      if (pointer.held || washing.phase !== phase) busy = now;
      phase = washing.phase;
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

  return <p ref={tag} className="tag" data-job="dishes" data-shown="false" />;
}
