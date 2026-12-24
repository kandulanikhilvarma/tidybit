import { describe, expect, it } from 'vitest';
import { FRIDGE, nearness } from '../src/audio/ambience';
import { note } from '../src/audio/kit';
import { rubOf } from '../src/audio/loops';
import { gainOf } from '../src/audio/mixer';
import { echoOf, KITCHEN } from '../src/audio/room';
import { BEATS, notesOf, PARTS, TUNE } from '../src/audio/score';
import { cloth, fat, hiss, sponge, stream, wires } from '../src/audio/texture';

const RATE = 24_000;
const energy = (samples: Float32Array, from: number, to: number) =>
  samples.slice(from * samples.length, to * samples.length).reduce((sum, s) => sum + s * s, 0);
const bars = (band: number) => Array.from({ length: TUNE * 3 }, (_, bar) => notesOf(bar, band));

describe('music', () => {
  it('adds one player for each finished chore', () => {
    for (let band = 0; band <= PARTS.length; band++) {
      expect(new Set(bars(band).flat().map((n) => n.part))).toEqual(new Set(PARTS.slice(0, band)));
    }
  });

  it('stays on the white keys, where Bit speaks', () => {
    const white = [0, 2, 4, 5, 7, 9, 11];
    const pitched = bars(4).flat().filter((n) => n.part !== 'brushes');
    for (const { pitch } of pitched) expect(white).toContain(pitch % 12);
    for (let degree = -2; degree < 10; degree++) {
      const pitch = Math.round(69 + 12 * Math.log2(note(degree) / 440));
      expect(white).toContain(pitch % 12);
    }
  });

  it('starts every note inside its bar', () => {
    for (const { at, beats, loud } of bars(4).flat()) {
      expect(at).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThan(BEATS);
      expect(beats).toBeGreaterThan(0);
      expect(loud).toBeLessThanOrEqual(1);
    }
  });

  it('never gives the trumpet or the bass two notes at once', () => {
    for (const part of ['trumpet', 'bass'] as const) {
      const line = bars(4).flatMap((notes, bar) => notes.filter((n) => n.part === part).map((n) => ({ from: bar * BEATS + n.at, to: bar * BEATS + n.at + n.beats })));
      line.sort((a, b) => a.from - b.from);
      for (let i = 1; i < line.length; i++) expect(line[i]!.from).toBeGreaterThanOrEqual(line[i - 1]!.to - 0.11);
    }
  });

  it('lets the trumpet in within the first bar, then gives it a rest', () => {
    const trumpet = (bar: number) => notesOf(bar, 4).some((n) => n.part === 'trumpet');
    expect(trumpet(0)).toBe(true);
    expect(Array.from({ length: TUNE }, (_, i) => trumpet(TUNE * 2 + i))).not.toContain(true);
  });

  it('plays a bar the same way every time', () => {
    expect(notesOf(21, 4)).toEqual(notesOf(21, 4));
  });
});

describe('sounds that follow the hand', () => {
  it('are silent when the hand rests', () => {
    expect(rubOf(0, 1.6).loud).toBe(0);
    expect(rubOf(0.01, 1.6).loud).toBe(0);
  });

  it('get louder and quicker with speed, up to a limit', () => {
    const slow = rubOf(0.2, 1.6);
    const quick = rubOf(1, 1.6);
    expect(quick.loud).toBeGreaterThan(slow.loud);
    expect(quick.rate).toBeGreaterThan(slow.rate);
    expect(rubOf(50, 1.6)).toEqual(rubOf(1.6, 1.6));
  });

  it.each(Object.entries({ hiss, cloth, sponge, wires, fat, stream }))('%s loops without a click and never clips', (_, texture) => {
    const samples = texture(RATE);
    let peak = 0;
    let jump = 0;
    for (let i = 1; i < samples.length; i++) {
      peak = Math.max(peak, Math.abs(samples[i]!));
      jump = Math.max(jump, Math.abs(samples[i]! - samples[i - 1]!));
    }
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThanOrEqual(1);
    expect(Math.abs(samples[0]! - samples.at(-1)!)).toBeLessThanOrEqual(jump);
  });
});

describe('room', () => {
  it('dies away', () => {
    for (const ear of echoOf(KITCHEN, RATE)) {
      expect(energy(ear, 0, 0.25)).toBeGreaterThan(energy(ear, 0.25, 0.5) * 4);
      expect(energy(ear, 0.75, 1)).toBeLessThan(energy(ear, 0, 0.25) / 1000);
    }
  });

  it('answers only after the sound has had time to reach a wall', () => {
    const [left] = echoOf(KITCHEN, RATE);
    expect(left.slice(0, Math.floor((KITCHEN.height / 343) * RATE)).every((s) => s === 0)).toBe(true);
  });

  it('sounds different in each ear', () => {
    const [left, right] = echoOf(KITCHEN, RATE);
    expect(left).not.toEqual(right);
  });

  it('hums louder beside the fridge', () => {
    const beside = nearness({ x: -2.4, z: -1.2 }, FRIDGE, 1.4);
    const across = nearness({ x: 2.4, z: 1.5 }, FRIDGE, 1.4);
    expect(beside).toBeGreaterThan(across * 5);
    expect(across).toBeGreaterThan(0);
  });
});

describe('volume', () => {
  it('goes from silent to full and stays inside', () => {
    expect(gainOf(0)).toBe(0);
    expect(gainOf(0.5)).toBe(0.25);
    expect(gainOf(1)).toBe(1);
    expect(gainOf(3)).toBe(1);
    expect(gainOf(-1)).toBe(0);
  });
});
