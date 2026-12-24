import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import type { PerspectiveCamera } from 'three';
import { usePanel, type Stage, type Time } from '../app/stage';
import { HOME_YAW, lookFrom } from './FollowCamera';

/** Seconds until the curtain is shut. The style sheet has the same number. */
const SHUT = 0.45;
/** Seconds behind the curtain for Bit to let its arms down and for the mess to be laid out. */
const SETTLE = 1;
/** Seconds for the finished room to be drawn before the curtain opens. */
const REDRAW = 0.25;
const GLIDE = 4;
/** Seconds for each of the two pictures when less motion is asked for. */
const STILL = 2;
const NIGHT = 1.5;

/** The kitchen, from a little to one side to a little to the other, coming closer. */
const FROM = { yaw: HOME_YAW + 0.2, pitch: 0.36, distance: 4.7 };
const TO = { yaw: HOME_YAW - 0.3, pitch: 0.27, distance: 4.4 };
const AIM = { x: 0, y: 0.95, z: -1 };
/** A narrow screen sees less to each side, so the camera stands further back and looks at Bit and the sink. */
const PORTRAIT = { x: -1.1, y: 0.6, back: 1.4 };

const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Has the camera from the end of one day to the start of the next, and says when each part is over. */
export function Tour({ stage }: { stage: Stage }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const now = useRef({ time: 'day' as Time, since: 0, glided: 0, step: 'shutting' as 'shutting' | 'morning' | 'evening', pictured: 0 });

  useFrame(({ size }, delta) => {
    const s = now.current;
    const { time } = usePanel.getState();
    if (s.time !== time) Object.assign(s, { time, since: 0, step: 'shutting' });
    const dt = Math.min(delta, 0.1);
    s.since += dt;

    if (time === 'dawn') {
      if (s.step === 'shutting' && s.since >= SHUT) {
        s.step = 'morning';
        stage.showMorning();
      }
      if (s.since >= SHUT + NIGHT) stage.startDay();
      return;
    }
    if (time === 'dusk') {
      if (s.step === 'shutting') {
        if (s.since < SHUT) return;
        s.step = 'morning';
        stage.showMorning();
        camera.clearViewOffset();
      }
      if (s.step === 'evening' && s.since >= s.pictured + REDRAW) usePanel.setState({ time: 'tour' });
    }

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (time !== 'dusk' && !still) s.glided += dt;
    if (time === 'tour' && s.since >= (still ? 2 * STILL : GLIDE)) stage.skipTour();
    const t = smooth(Math.min(s.glided / GLIDE, 1));
    const narrow = size.width < size.height;
    const back = narrow ? PORTRAIT.back : 1;
    lookFrom(camera, narrow ? { ...AIM, ...PORTRAIT } : AIM, mix(FROM.yaw, TO.yaw, t), mix(FROM.pitch, TO.pitch, t), mix(FROM.distance, TO.distance, t) * back);
  });

  // After the room is drawn: the browser forgets the picture at the end of the frame.
  useFrame(({ gl }) => {
    const s = now.current;
    if (s.time !== 'dusk' || s.step !== 'morning' || s.since < SHUT + SETTLE) return;
    const { photo } = stage;
    if (photo) {
      photo.width = gl.domElement.width;
      photo.height = gl.domElement.height;
      photo.getContext('2d')!.drawImage(gl.domElement, 0, 0);
    }
    stage.showEvening();
    s.step = 'evening';
    s.pictured = s.since;
  }, 2);

  return null;
}
