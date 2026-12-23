import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { PerspectiveCamera } from 'three';
import { angleDelta, type Motion } from '../robot/motion';

/** Which way the camera looks. 0 looks along +z. */
export interface View {
  yaw: number;
  pitch: number;
}

/** The open side of the room, a little to the right of the middle. */
export const HOME_YAW = Math.PI + 0.26;
const SWING = 0.75;
const HEIGHT = 0.98;
/** How far from the middle of the room the camera goes along with Bit. It stops short to keep the room in frame. */
const LEASH = { x: 1.1, z: 0.8 };
const LEASH_PORTRAIT = { x: 2.4, z: 0.8 };
const within = (v: number, limit: number) => Math.min(limit, Math.max(-limit, v));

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
      const turned = angleDelta(HOME_YAW, view.yaw - e.movementX * 0.004);
      view.yaw = HOME_YAW + within(turned, SWING);
      view.pitch = Math.min(0.9, Math.max(0.05, view.pitch + e.movementY * 0.003));
    }, { signal });
    return () => listeners.abort();
  }, [canvas, view]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const { width, height } = state.size;
    const portrait = width < height;
    aside.current += ((title ? 1 : 0) - aside.current) * (1 - Math.exp(-5 * dt));
    const shift = aside.current < 0.001 ? 0 : aside.current;
    camera.setViewOffset(
      width,
      height,
      portrait ? 0 : -0.2 * width * shift,
      (portrait ? 0.14 : 0.03) * height * shift,
      width,
      height,
    );
    const leash = portrait ? LEASH_PORTRAIT : LEASH;
    const distance = portrait ? 7.4 : 5.3;
    const flat = Math.cos(view.pitch) * distance;
    // The camera goes along with Bit but never turns by itself, so left on the keys stays left on screen.
    const wantX = within(motion.x, leash.x) - Math.sin(view.yaw) * flat;
    const wantY = HEIGHT + Math.sin(view.pitch) * distance;
    const wantZ = within(motion.z, leash.z) - Math.cos(view.yaw) * flat;
    const first = camera.userData.placed !== true;
    const ease = first ? 1 : 1 - Math.exp(-5 * dt);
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
