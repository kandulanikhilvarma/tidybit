export const FACE_W = 24;
export const FACE_H = 10;

export const MOODS = [
  'curious',
  'focused',
  'proud',
  'startled',
  'sleepy',
  'embarrassed',
  'delighted',
  'lowBattery',
] as const;

export type Mood = (typeof MOODS)[number];

interface Picture {
  /** Eye on the viewer's left; the other eye is its mirror image. */
  eye?: readonly string[];
  eyeRow?: number;
  /** Marks that stay put when the eyes move: x, y, rows. */
  marks?: readonly (readonly [number, number, readonly string[]])[];
}

const LEFT_EYE_X = 6;
const RIGHT_EYE_X = 17;

const PICTURES: Record<Mood, Picture> = {
  curious: { eye: ['.###.', '#####', '#####', '#####', '#####', '#####', '.###.'] },
  focused: { eye: ['##...', '####.', '#####', '#####', '.###.'] },
  proud: { eye: ['#...#', '##.##', '.###.'], marks: [[10, 8, ['####']]] },
  startled: { eye: ['.####.', '##..##', '#....#', '#.##.#', '#.##.#', '#....#', '##..##', '.####.'] },
  sleepy: { eye: ['#####', '.###.'], eyeRow: 6 },
  embarrassed: {
    eye: ['##...', '..##.', '....#', '..##.', '##...'],
    eyeRow: 4,
    marks: [[2, 9, ['+++']], [19, 9, ['+++']]],
  },
  delighted: {
    eye: ['.###.', '##.##', '#...#', '#...#'],
    eyeRow: 3,
    marks: [[10, 7, ['#..#', '.##.']]],
  },
  lowBattery: {
    marks: [[4, 2, [
      '##############..',
      '#............#..',
      '#.##.........###',
      '#.##.........###',
      '#............#..',
      '##############..',
    ]]],
  },
};

const LEVEL: Record<string, number> = { '#': 255, '+': 110 };
const clamp = (v: number, limit: number) => Math.min(limit, Math.max(-limit, v));

function stamp(rows: readonly string[], x: number, y: number, flip: boolean, out: Uint8Array): void {
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      const level = LEVEL[row[flip ? row.length - 1 - c : c]!];
      if (level) out[(y + r) * FACE_W + x + c] = level;
    }
  });
}

/** Paints one mood. `blink` runs 0 (open) to 1 (shut); look runs -1 to 1, right and down positive. */
export function drawFace(
  mood: Mood,
  blink: number,
  lookX: number,
  lookY: number,
  out: Uint8Array,
): void {
  out.fill(0);
  const { eye, eyeRow = 5, marks = [] } = PICTURES[mood];
  for (const [x, y, rows] of marks) stamp(rows, x, y, false, out);
  if (!eye) return;

  const height = Math.max(1, Math.round(eye.length * (1 - blink)));
  const rows = Array.from(
    { length: height },
    (_, r) => eye[Math.floor(((r + 0.5) / height) * eye.length)]!,
  );
  const half = Math.floor(eye[0]!.length / 2);
  const dx = Math.round(clamp(lookX, 1) * 2);
  const y = eyeRow - Math.floor(height / 2) + Math.round(clamp(lookY, 1));
  stamp(rows, LEFT_EYE_X - half + dx, y, false, out);
  stamp(rows, RIGHT_EYE_X - half + dx + (eye[0]!.length % 2 ? 0 : 1), y, true, out);
}
