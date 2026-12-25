import type { ThreeEvent } from '@react-three/fiber';
import { useEffect } from 'react';
import type { Vector3 } from 'three';
import { usePanel, type Stage } from '../app/stage';
import { stretchAt } from '../world/worktop';

const DRAG = 0.12;

/**
 * Click the floor and Bit walks there. Click a thing and Bit goes up to it and puts a hand on it.
 * Press on a worktop and Bit takes a cloth to it. From then on Bit.tsx follows the pointer until it is let go.
 */
export function usePointing(stage: Stage) {
  useEffect(() => {
    const listeners = new AbortController();
    const { signal } = listeners;
    const letGo = () => { stage.pointer.held = false; };
    window.addEventListener('pointerup', letGo, { signal });
    window.addEventListener('pointercancel', letGo, { signal });
    window.addEventListener('blur', letGo, { signal });
    return () => listeners.abort();
  }, [stage]);

  let sent: Vector3 | null = null;
  const handlers = (touch: boolean) => {
    const send = (event: ThreeEvent<PointerEvent>) => {
      sent = event.point.clone();
      stage.send(event.point, touch);
    };
    return {
      onPointerMove(event: ThreeEvent<PointerEvent>) {
        event.stopPropagation();
        stage.pointer.target.copy(event.point);
        if (stage.pointer.held && !stage.errand?.wipe && !stage.errand?.job && (!sent || sent.distanceTo(event.point) > DRAG)) send(event);
      },
      onPointerDown(event: ThreeEvent<PointerEvent>) {
        event.stopPropagation();
        if (event.button !== 0) return;
        stage.pointer.target.copy(event.point);
        stage.pointer.held = true;
        const { x, y, z } = event.point;
        const stretch = touch && usePanel.getState().place === 'kitchen' ? stretchAt(x, y, z) : null;
        if (stretch) stage.wipe(event.point, stretch);
        else send(event);
      },
    };
  };
  return { floor: handlers(false), thing: handlers(true) };
}
