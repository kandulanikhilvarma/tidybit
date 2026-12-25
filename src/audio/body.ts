import type { Mood } from '../robot/face';
import { note, type Kit } from './kit';

/** [scale degree, seconds, bend in semitones] */
type Phrase = readonly (readonly [number, number, number])[];

const PHRASES: Record<Mood, Phrase> = {
  curious: [[1, 0.09, 0], [3, 0.17, 3]],
  focused: [[0, 0.07, 0], [0, 0.07, 0]],
  proud: [[0, 0.09, 0], [2, 0.09, 0], [4, 0.24, 0]],
  startled: [[7, 0.06, 6], [9, 0.12, 4]],
  sleepy: [[2, 0.28, -2], [0, 0.42, -4]],
  embarrassed: [[3, 0.08, -1], [2, 0.08, -1], [1, 0.2, -3]],
  delighted: [[2, 0.07, 0], [4, 0.07, 0], [5, 0.07, 0], [7, 0.2, 2]],
  lowBattery: [[0, 0.3, -3], [-2, 0.5, -7]],
};

/** Speaks from `start` and returns how many seconds it takes. */
export function speak(kit: Kit, mood: Mood, start: number): number {
  let at = start;
  for (const [degree, seconds, bend] of PHRASES[mood]) {
    const from = note(degree);
    kit.tone('triangle', from, from * 2 ** (bend / 12), seconds * 1.35, 0.32, at);
    kit.tone('sine', from * 2, from * 2 * 2 ** (bend / 12), seconds, 0.07, at);
    at += seconds;
  }
  return at - start;
}

/** The sounds Bit makes by moving. */
export const createBody = ({ tone, noise }: Kit) => ({
  step(strength: number) {
    const pitch = 0.92 + Math.random() * 0.16;
    tone('sine', 150 * pitch, 62, 0.09, 0.2 + 0.25 * strength);
    noise('bandpass', 1100 * pitch, 0.045, 0.08 + 0.12 * strength);
  },
  squeak() {
    tone('sawtooth', 900 + Math.random() * 200, 1500, 0.12, 0.05);
  },
  hop() {
    tone('sine', 240, 620, 0.16, 0.2);
  },
  thump() {
    tone('sine', 130, 44, 0.2, 0.7);
    noise('lowpass', 700, 0.1, 0.3);
  },
  /** A latch and a breath of air, or a soft thud and the latch. */
  door(open: boolean, now: number) {
    tone('square', open ? 900 : 620, open ? 700 : 480, 0.025, 0.05, open ? now : now + 0.2);
    noise('lowpass', open ? 520 : 380, open ? 0.32 : 0.14, open ? 0.12 : 0.26, open ? now + 0.03 : now + 0.18);
  },
  drawer(open: boolean, now: number) {
    noise('bandpass', open ? 700 : 520, 0.16, 0.22);
    tone('square', open ? 420 : 260, open ? 300 : 180, 0.03, 0.12, now + 0.14);
  },
});
