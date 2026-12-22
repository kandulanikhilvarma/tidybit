import { describe, expect, it } from 'vitest';
import { drawFace, FACE_H, FACE_W, MOODS, type Mood } from '../src/robot/face';

function face(mood: Mood, blink = 0, lookX = 0, lookY = 0) {
  const out = new Uint8Array(FACE_W * FACE_H);
  drawFace(mood, blink, lookX, lookY, out);
  return out;
}

const litRows = (px: Uint8Array) =>
  new Set([...px].flatMap((v, i) => (v ? [Math.floor(i / FACE_W)] : []))).size;

const meanX = (px: Uint8Array) => {
  const lit = [...px].flatMap((v, i) => (v ? [i % FACE_W] : []));
  return lit.reduce((a, b) => a + b, 0) / lit.length;
};

describe('drawFace', () => {
  it('uses a 24 x 10 grid', () => {
    expect([FACE_W, FACE_H]).toEqual([24, 10]);
  });

  it('gives each of the eight moods its own picture', () => {
    expect(MOODS).toHaveLength(8);
    expect(new Set(MOODS.map((m) => face(m).join())).size).toBe(8);
  });

  it('squeezes the eyes shut on a blink but never goes blank', () => {
    const open = litRows(face('curious'));
    const shut = litRows(face('curious', 1));
    expect(shut).toBeLessThan(open);
    expect(shut).toBeGreaterThan(0);
  });

  it('follows the look direction', () => {
    expect(meanX(face('curious', 0, 1))).toBeGreaterThan(meanX(face('curious')));
    expect(meanX(face('curious', 0, -1))).toBeLessThan(meanX(face('curious')));
  });

  it('clears the previous picture', () => {
    const out = new Uint8Array(FACE_W * FACE_H).fill(255);
    drawFace('sleepy', 0, 0, 0, out);
    expect(out).toEqual(face('sleepy'));
  });

  it('stays inside the grid at extreme looks', () => {
    for (const mood of MOODS) {
      const centred = face(mood).filter(Boolean).length;
      for (const [x, y] of [[9, 9], [-9, -9]] as const) {
        expect(face(mood, 0, x, y).filter(Boolean).length).toBe(centred);
      }
    }
  });
});
