import { createRandom } from './random';

/** The order the band turns up in. The piano is there from the start and each finished chore brings one more. */
export const PARTS = ['piano', 'bass', 'brushes', 'trumpet'] as const;
export type Part = (typeof PARTS)[number];

export interface Note {
  readonly part: Part;
  /** Beats from the start of the bar. */
  readonly at: number;
  /** MIDI number: 60 is middle C. Brushes use SWEEP and TAP instead. */
  readonly pitch: number;
  readonly beats: number;
  /** 0 to 1. */
  readonly loud: number;
}

export const SWEEP = 0;
export const TAP = 1;

export const BEATS = 4;
export const TEMPO = 84;
export const BAR_SECONDS = (BEATS * 60) / TEMPO;
/** The tune comes round after this many bars. */
export const TUNE = 16;

/** Where the second half of a beat falls. Later than halfway, so it swings. */
const OFF = 0.64;

interface Chord {
  readonly root: number;
  readonly fifth: number;
  readonly piano: readonly number[];
}

// Only the white keys. Bit's voice uses five of them, so whatever it says fits.
const C: Chord = { root: 36, fifth: 43, piano: [52, 55, 59, 62] };
const AM: Chord = { root: 45, fifth: 40, piano: [52, 55, 60, 64] };
const DM: Chord = { root: 38, fifth: 45, piano: [53, 57, 60, 64] };
const EM: Chord = { root: 40, fifth: 47, piano: [50, 55, 59, 62] };
const F: Chord = { root: 41, fifth: 36, piano: [52, 57, 60, 64] };
const G: Chord = { root: 43, fifth: 38, piano: [53, 57, 59, 64] };

const CHORDS: readonly Chord[] = [C, AM, DM, G, C, EM, F, G, F, EM, DM, C, F, EM, DM, G];

/** Left hand and right hand together: beat, length, loudness. */
const COMPS = [
  [[0, 1.7, 0.75], [2 + OFF, 1.2, 0.55]],
  [[0, 3.4, 0.7]],
  [[0, 0.7, 0.7], [1 + OFF, 2, 0.6]],
  [[OFF, 1.2, 0.55], [2, 1.8, 0.65]],
] as const;

/** Bar of the tune, beat, pitch, length. It answers itself and leaves every other pair of bars to the rest of the band. */
type Phrase = readonly (readonly [number, number, number, number])[];
const TUNES: readonly Phrase[] = [
  [
    [0, 1, 67, 0.6], [0, 1 + OFF, 69, 0.36], [0, 2, 72, 1.6], [1, 0, 71, 0.6], [1, OFF, 69, 0.36], [1, 1, 67, 2],
    [4, 1, 67, 0.6], [4, 1 + OFF, 69, 0.36], [4, 2, 74, 1.2], [5, 0, 72, 0.6], [5, OFF, 71, 0.36], [5, 1, 67, 0.9], [5, 2, 64, 1.6],
    [8, 0, 69, 1.4], [8, 2, 72, 0.6], [8, 2 + OFF, 74, 0.36], [8, 3, 76, 0.9], [9, 0, 74, 0.6], [9, OFF, 71, 0.36], [9, 1, 67, 2.2],
    [12, 0, 69, 0.9], [12, 1, 72, 0.9], [12, 2, 69, 1.4], [13, 0, 67, 0.9], [13, 1, 64, 1.8], [14, 0, 65, 0.6], [14, OFF, 64, 0.36], [14, 1, 62, 2.4],
  ],
  [
    [2, 0, 65, 0.6], [2, OFF, 69, 0.36], [2, 1, 72, 1.8], [3, 0, 71, 0.9], [3, 1, 69, 0.6], [3, 1 + OFF, 67, 1.8],
    [6, 0, 69, 0.6], [6, OFF, 72, 0.36], [6, 1, 76, 1.6], [7, 0, 74, 2.6],
    [10, 1, 72, 0.6], [10, 1 + OFF, 69, 0.36], [10, 2, 65, 1.4], [11, 0, 67, 2.8],
    [14, 0, 69, 0.6], [14, OFF, 67, 0.36], [14, 1, 65, 0.9], [14, 2, 62, 1.4], [15, 0, 64, 0.6], [15, OFF, 62, 2],
  ],
];
/** High notes the piano drops in while there is no trumpet. */
const SPARKLE = [72, 74, 76, 79, 81] as const;

/** Every note of one bar. The same bar with the same band is always the same. */
export function notesOf(bar: number, band: number): Note[] {
  const random = createRandom(bar * 7919 + 13);
  const pick = <T,>(from: readonly T[]) => from[Math.floor(random() * from.length)]!;
  const inTune = bar % TUNE;
  const chord = CHORDS[inTune]!;
  const next = CHORDS[(inTune + 1) % TUNE]!;
  // The trumpet plays the tune, then its answer, then lets the piano have one round.
  const tune = band > 3 ? TUNES[Math.floor(bar / TUNE) % 3] : undefined;
  const notes: Note[] = [];

  if (band > 0) {
    for (const [at, beats, loud] of pick(COMPS)) {
      // Fingers never land quite together.
      chord.piano.forEach((pitch, i) => notes.push({ part: 'piano', at: at + i * 0.012, pitch, beats, loud: loud * (0.9 + random() * 0.2) }));
    }
    if (!tune && random() < 0.6) {
      const first = Math.floor(random() * 3);
      const at = pick([1, 2, 1 + OFF]);
      notes.push({ part: 'piano', at, pitch: SPARKLE[first]!, beats: 0.9, loud: 0.5 });
      if (random() < 0.6) notes.push({ part: 'piano', at: at + 1, pitch: SPARKLE[first + 1 + Math.floor(random() * 2)]!, beats: 0.9, loud: 0.42 });
    }
  }
  if (band > 1) {
    notes.push({ part: 'bass', at: 0, pitch: chord.root, beats: 1.7, loud: 0.9 });
    // One white key short of the next root, so the ear is led there. Or a skip on the old one.
    const step = [0, 5].includes(next.root % 12) ? -1 : -2;
    const skip = random() < 0.35;
    notes.push({ part: 'bass', at: 2, pitch: chord.fifth, beats: skip ? 0.6 : 0.95, loud: 0.75 });
    notes.push(skip
      ? { part: 'bass', at: 2 + OFF, pitch: chord.root, beats: 1.1, loud: 0.6 }
      : { part: 'bass', at: 3, pitch: next.root + step, beats: 0.9, loud: 0.7 });
  }
  if (band > 2) {
    for (let beat = 0; beat < BEATS; beat++) notes.push({ part: 'brushes', at: beat, pitch: SWEEP, beats: 0.9, loud: beat % 2 ? 0.75 : 0.5 });
    notes.push({ part: 'brushes', at: 1, pitch: TAP, beats: 0.1, loud: 0.7 }, { part: 'brushes', at: 3, pitch: TAP, beats: 0.1, loud: 0.8 });
    if (random() < 0.5) notes.push({ part: 'brushes', at: 3 + OFF, pitch: TAP, beats: 0.1, loud: 0.35 });
  }
  for (const [at, beat, pitch, beats] of tune ?? []) {
    if (at === inTune) notes.push({ part: 'trumpet', at: beat, pitch, beats, loud: 0.8 });
  }
  return notes;
}
