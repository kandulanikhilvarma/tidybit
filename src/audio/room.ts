import { createRandom } from './random';

export interface Room {
  /** Metres. */
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  /** Seconds until the echo has died away. */
  readonly seconds: number;
  /** How much brighter sounds last, from 0 for carpets and curtains to 1 for bare tiles. */
  readonly hard: number;
}

/** Hard floor and wall tiles, softened by wooden cupboards. */
export const KITCHEN: Room = { width: 6, depth: 4.6, height: 2.7, seconds: 0.55, hard: 0.55 };

const SOUND_SPEED = 343;

/** What a hand clap sounds like in the room, for the left and the right ear: first the walls one by one, then a wash. */
export function echoOf(room: Room, sampleRate: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const length = Math.ceil(room.seconds * sampleRate);
  const walls = [
    { trip: room.height, left: 0.7, right: 0.7 },
    { trip: room.width * 0.9, left: 0.8, right: 0.3 },
    { trip: room.width * 1.1, left: 0.3, right: 0.8 },
    { trip: room.depth, left: 0.6, right: 0.55 },
    { trip: room.depth + room.height, left: 0.35, right: 0.4 },
  ];
  // The wash starts once sound has crossed the room.
  const start = Math.floor((room.depth / SOUND_SPEED) * sampleRate);

  const ear = (side: 'left' | 'right', seed: number) => {
    const random = createRandom(seed);
    const samples = new Float32Array(length);
    let dull = 0;
    for (let i = start; i < length; i++) {
      const t = (i - start) / (length - start);
      // Air and cloth swallow bright sounds first, so the tail gets duller as it fades.
      const open = 0.08 + room.hard * 0.8 * (1 - t) ** 2;
      dull += (random() * 2 - 1 - dull) * open;
      samples[i] = dull * 10 ** (-3 * t) * (1 - t) * 0.6;
    }
    for (const wall of walls) {
      const at = Math.floor((wall.trip / SOUND_SPEED) * sampleRate);
      samples[at] = samples[at]! + wall[side] * (0.4 + room.hard * 0.6);
    }
    return samples;
  };
  return [ear('left', 11), ear('right', 23)];
}
