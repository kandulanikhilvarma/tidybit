import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { PerspectiveCamera } from 'three';
import { angleDelta, type Motion } from '../robot/motion';

/** Which way the camera looks. 0 looks along +z. */
export interface View {
  yaw: number;
  pitch: number;
}

const HEIGHT = 0.62;
const DRIFT = 0.9;

interface Props {
  motion: Motion;
  view: View;
  /** Moves Bit out of the way of the big wordmark. */
  title: boolean;
}

export function FollowCamera({ motion, view, title }: Props) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const aside = useRef(title ? 1 : 0);
  const canvas = useThree((s) => s.gl.domElement);

  useEffect(() => {
    const listeners = new AbortController();
    const { signal } = listeners;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    canvas.addEventListener('pointermove', (e) => {
      if (!(e.buttons & 2)) return;
      view.yaw = angleDelta(0, view.yaw - e.movementX * 0.005);
      view.pitch = Math.min(1.1, Math.max(0.02, view.pitch + e.movementY * 0.004));
    }, { signal });
    return () => listeners.abort();
  }, [canvas, view]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const speed = Math.hypot(motion.vx, motion.vz);
    if (speed > 0.3) {
      // Swing round behind Bit, but not while Bit runs straight at the camera.
      const off = angleDelta(view.yaw, Math.atan2(motion.vx, motion.vz));
      view.yaw = angleDelta(0, view.yaw + Math.sin(off) * DRIFT * Math.min(speed / 1.6, 1.4) * dt);
    }

    const { width, height } = state.size;
    const portrait = width < height;
    aside.current += ((title ? 1 : 0) - aside.current) * (1 - Math.exp(-5 * dt));
    const shift = aside.current < 0.001 ? 0 : aside.current;
    camera.setViewOffset(
      width,
      height,
      portrait ? 0 : -0.16 * width * shift,
      (portrait ? 0.14 : 0.03) * height * shift,
      width,
      height,
    );
    const distance = (portrait ? 5.6 : 3.9) + speed * 0.16;
    const flat = Math.cos(view.pitch) * distance;
    const wantX = motion.x - Math.sin(view.yaw) * flat;
    const wantY = HEIGHT + Math.sin(view.pitch) * distance;
    const wantZ = motion.z - Math.cos(view.yaw) * flat;
    const first = camera.userData.placed !== true;
    const ease = first ? 1 : 1 - Math.exp(-9 * dt);
    camera.userData.placed = true;
    camera.position.x += (wantX - camera.position.x) * ease;
    camera.position.y += (wantY - camera.position.y) * ease;
    camera.position.z += (wantZ - camera.position.z) * ease;
    camera.lookAt(
      camera.position.x + Math.sin(view.yaw) * flat,
      camera.position.y - Math.sin(view.pitch) * distance,
      camera.position.z + Math.cos(view.yaw) * flat,
    );
  });
  return null;
}
