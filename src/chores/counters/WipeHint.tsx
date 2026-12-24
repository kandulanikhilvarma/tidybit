import { addAfterEffect } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Vector3 } from 'three';
import { usePanel, type Stage } from '../../app/stage';
import { SINK_SPOT } from '../dishes/DishHint';
import { WORKTOP_HEIGHT } from '../../world/worktop';

/** Once the player has wiped, the hint waits until Bit is this close to the worktops. */
const NEAR = -0.5;
/** Seconds between looking for a better spot, long enough for the last one to fade. */
const LOOK_AGAIN = 0.3;
/** Seconds after the start, when the camera has left the title. */
const SETTLED = 1.2;
/** Bit's body in metres. On a phone there is no room to keep clear of the arms too. */
const BIT_HALF_WIDTH = 0.32;
const MARGIN = 8;

/** Half the width of the tag at the sink, with room to spare. */
const SINK_TAG = 64;

/** A paper tag on the worst of the mess that says how to clean it. It keeps clear of Bit's body. */
export function WipeHint({ stage }: { stage: Stage }) {
  const tag = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const spot = new Vector3();
    const point = new Vector3();
    const right = new Vector3();
    let shown = false;
    let lookAt = 0;

    // Runs once the frame is drawn, so the tag and the picture agree on where the camera is.
    return addAfterEffect((now) => {
      const { camera, errand, motion, runs, things, view } = stage;
      const { counters } = runs;
      if (!tag.current || !camera) return;
      const { innerWidth: width, innerHeight: height } = window;
      const across = () => ((point.project(camera).x + 1) / 2) * width;
      const half = tag.current.offsetWidth / 2;

      point.set(motion.x, WORKTOP_HEIGHT, motion.z);
      const bit = across();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      point.set(motion.x, WORKTOP_HEIGHT, motion.z).addScaledVector(right, BIT_HALF_WIDTH);
      const bitHalf = across() - bit;
      point.copy(SINK_SPOT);
      const sink = things.dishes.next ? across() : -Infinity;
      const fits = () => {
        point.copy(spot);
        const x = across();
        return x > half + MARGIN && x < width - half - MARGIN && Math.abs(x - bit) > half + bitHalf
          && Math.abs(x - sink) > half + SINK_TAG;
      };

      const { awake } = usePanel.getState();
      if (!awake) lookAt = now + SETTLED * 1000;
      const useful = awake && !counters.over && !view.work && !errand?.wipe && !errand?.job
        && (counters.work.wipes === 0 || motion.z < NEAR);
      if (shown) {
        shown = useful && fits();
        if (!shown) lookAt = now + LOOK_AGAIN * 1000;
      } else if (useful && now >= lookAt) {
        lookAt = now + LOOK_AGAIN * 1000;
        shown = things.counters.heaps().some(({ x, z }) => {
          spot.set(x, WORKTOP_HEIGHT, z);
          return fits();
        });
      }
      tag.current.dataset.shown = String(shown);
      if (!shown) return;
      point.copy(spot).project(camera);
      tag.current.style.left = `${((point.x + 1) / 2) * width}px`;
      tag.current.style.top = `${((1 - point.y) / 2) * height}px`;
    });
  }, [stage]);

  return <p ref={tag} className="hint" data-shown="false">Hold and drag to wipe</p>;
}
