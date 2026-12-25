import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { PerspectiveCamera } from 'three';
import { HOUSE } from '../game/house';
import type { Place } from '../game/places';
import type { Side } from '../robot/gait';
import { usePanel } from '../app/stage';
import { angleDelta, type Motion } from '../robot/motion';

/** Small jobs in the hands: something held in one place, or carried from there to the rack. */
export type Close = 'hold' | 'carry' | 'stove';

/** Which way the camera looks. 0 looks along +z. */
export interface View {
  yaw: number;
  pitch: number;
  /** Set while Bit works at the counter: where along it the job is, which hand is on the open side, and if it is small. */
  work: { x: number; hand: Side; close?: Close } | null;
}

/** The open side of the room, a little to the right of the middle. */
export const HOME_YAW = Math.PI + 0.26;
const SWING = 0.75;
const HEIGHT = 0.98;
/**
 * The camera goes along with Bit up to this far from the side walls, to keep the room in frame, and this far to the
 * front and the back.
 */
const LEASH = { short: 1.9, z: 0.8 };
const LEASH_PORTRAIT = { short: 0.6, z: 0.8 };
/** The camera itself stays this far inside the side walls, and turns towards Bit instead. A narrow screen needs the angle to show a door. */
const INSIDE = 0.2;
const INSIDE_PORTRAIT = 1.2;
/** On the title it nearly stands still, so Bit can wander behind the letters. */
const LEASH_TITLE = { x: 0.3, z: 0.2 };
/** Leaning in over the worktop, from the side of the working hand so that Bit is not in the way. */
const WORK = { pitch: 0.6, side: 0.62, z: -1.68 };
/**
 * The camera aims this far from the cloth towards Bit, and moves only when the cloth leaves that range. A narrow
 * screen has no room to spare, so it aims between the two of them and follows more closely.
 */
const WORK_WIDE = { distance: 3, y: 1.16, least: -0.1, most: 0.45 };
const WORK_NARROW = { distance: 4.5, y: 1.06, least: 0.34, most: 0.44 };
/** The dishes are small and held up, so the camera comes closer for them. */
const CLOSE_WIDE = {
  hold: { distance: 2.35, y: 1.2, least: 0.02, most: 0.25 },
  carry: { distance: 2.45, y: 1.2, least: 0.05, most: 0.2 },
  stove: { distance: 2.45, y: 1.26, least: 0.12, most: 0.26 },
};
const CLOSE_NARROW = {
  hold: { distance: 3.3, y: 1.14, least: 0.2, most: 0.3 },
  carry: { distance: 3.9, y: 1.14, least: 0.26, most: 0.32 },
  stove: { distance: 4.6, y: 1.12, least: 0.38, most: 0.42 },
};
/** How far to each side the camera can go: up to the wall, and not behind the fridge. */
const ROOM_RIGHT = 2.85;
const ROOM_LEFT = -2.3;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const within = (v: number, limit: number) => Math.min(limit, Math.max(-limit, v));

/** Turns the camera to a spot from this far away. */
export function lookFrom(camera: PerspectiveCamera, at: { x: number; y: number; z: number }, yaw: number, pitch: number, distance: number) {
  const flat = Math.cos(pitch) * distance;
  camera.position.set(at.x - Math.sin(yaw) * flat, at.y + Math.sin(pitch) * distance, at.z - Math.cos(yaw) * flat);
  camera.lookAt(at.x, at.y, at.z);
}

interface Props {
  motion: Motion;
  view: View;
  /** Moves Bit out of the way of the big wordmark. */
  title: boolean;
}

export function FollowCamera({ motion, view, title }: Props) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const aside = useRef(title ? 1 : 0);
  const now = useRef({ x: 0, y: HEIGHT, z: 0, lean: 0, side: WORK.side, aim: null as number | null, placed: null as Place | null, lens: WORK_WIDE, distance: WORK_WIDE.distance });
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
    const { place } = usePanel.getState();
    const { short, z } = portrait ? LEASH_PORTRAIT : LEASH;
    const leash = title && !portrait ? LEASH_TITLE : { x: HOUSE[place].halfWidth - short, z };
    const { work } = view;
    const at = now.current;
    if (work) at.lens = work.close ? (portrait ? CLOSE_NARROW : CLOSE_WIDE)[work.close] : portrait ? WORK_NARROW : WORK_WIDE;
    const lean = at.lens;
    if (work) {
      const toBit = work.hand === 'right' ? -1 : 1;
      const past = ((at.aim ?? work.x) - work.x) * toBit;
      at.aim = work.x + toBit * Math.min(lean.most, Math.max(lean.least, past));
    } else at.aim = null;
    // It glides along with Bit, but in another room it is there at once.
    const ease = at.placed === place ? 1 - Math.exp(-5 * dt) : 1;
    at.placed = place;
    at.lean += (Number(work !== null) - at.lean) * (1 - Math.exp(-4 * dt));
    // The camera goes along with Bit but never turns by itself, so left on the keys stays left on screen.
    at.x += ((at.aim ?? within(motion.x, leash.x)) - at.x) * ease;
    at.y += ((work ? lean.y : HEIGHT) - at.y) * ease;
    at.z += ((work ? WORK.z : within(motion.z, leash.z)) - at.z) * ease;

    at.distance += (lean.distance - at.distance) * ease;

    const reach = Math.cos(WORK.pitch) * lean.distance;
    const turn = (space: number) => Math.min(Math.asin(Math.min(Math.max(space / reach, 0), 1)), WORK.side);
    if (work && at.aim !== null) {
      const side = work.hand === 'right' ? turn(ROOM_RIGHT - at.aim) : -turn(at.aim - ROOM_LEFT);
      at.side += (side - at.side) * ease;
    }
    const back = portrait ? 7.4 : 5.3;
    const across = Math.cos(view.pitch) * back;
    const wall = (HOUSE[place].halfWidth - (portrait ? INSIDE_PORTRAIT : INSIDE)) / across;
    const from = at.x / across;
    // The camera looks along -z, so its place along the wall is the sine of how far it is turned.
    const turned = Math.asin(Math.min(Math.max(Math.sin(view.yaw - Math.PI), -wall - from), wall - from));
    const yaw = mix(Math.PI + turned, Math.PI + at.side, at.lean);
    const pitch = mix(view.pitch, WORK.pitch, at.lean);
    const distance = mix(back, at.distance, at.lean);
    lookFrom(camera, at, yaw, pitch, distance);
  });
  return null;
}
