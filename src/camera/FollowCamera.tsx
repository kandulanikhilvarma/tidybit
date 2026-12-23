import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { PerspectiveCamera } from 'three';
import type { Side } from '../robot/gait';
import { angleDelta, type Motion } from '../robot/motion';

/** Which way the camera looks. 0 looks along +z. */
export interface View {
  yaw: number;
  pitch: number;
  /** Set while Bit works at the counter: how far along it the camera leans in. */
  work: { x: number; hand: Side } | null;
}

/** The open side of the room, a little to the right of the middle. */
export const HOME_YAW = Math.PI + 0.26;
const SWING = 0.75;
const HEIGHT = 0.98;
/** How far from the middle of the room the camera goes along with Bit. It stops short to keep the room in frame. */
const LEASH = { x: 1.1, z: 0.8 };
const LEASH_PORTRAIT = { x: 2.4, z: 0.8 };
/** Leaning in over the worktop, from the side of the working hand so that Bit is not in the way. */
const WORK = { pitch: 0.6, side: 0.62, y: 1.06, z: -1.68, distance: 3, distancePortrait: 3.9 };
/** How far to each side the camera can go: up to the wall, and not behind the fridge. */
const ROOM_RIGHT = 2.85;
const ROOM_LEFT = -2.3;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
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
  const now = useRef({ x: 0, y: HEIGHT, z: 0, lean: 0, side: WORK.side, placed: false });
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
    const { work } = view;
    const at = now.current;
    const ease = at.placed ? 1 - Math.exp(-5 * dt) : 1;
    at.placed = true;
    at.lean += (Number(work !== null) - at.lean) * (1 - Math.exp(-4 * dt));
    // The camera goes along with Bit but never turns by itself, so left on the keys stays left on screen.
    at.x += ((work ? work.x : within(motion.x, leash.x)) - at.x) * ease;
    at.y += ((work ? WORK.y : HEIGHT) - at.y) * ease;
    at.z += ((work ? WORK.z : within(motion.z, leash.z)) - at.z) * ease;

    const reach = Math.cos(WORK.pitch) * (portrait ? WORK.distancePortrait : WORK.distance);
    const turn = (space: number) => Math.min(Math.asin(Math.min(Math.max(space / reach, 0), 1)), WORK.side);
    if (work) {
      const side = work.hand === 'right' ? turn(ROOM_RIGHT - work.x) : -turn(work.x - ROOM_LEFT);
      at.side += (side - at.side) * ease;
    }
    const yaw = mix(view.yaw, Math.PI + at.side, at.lean);
    const pitch = mix(view.pitch, WORK.pitch, at.lean);
    const distance = mix(portrait ? 7.4 : 5.3, portrait ? WORK.distancePortrait : WORK.distance, at.lean);
    const flat = Math.cos(pitch) * distance;
    camera.position.set(at.x - Math.sin(yaw) * flat, at.y + Math.sin(pitch) * distance, at.z - Math.cos(yaw) * flat);
    camera.lookAt(at.x, at.y, at.z);
  });
  return null;
}
