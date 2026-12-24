import { describe, expect, it } from 'vitest';
import { EVENING, MORNING } from '../src/game/day';
import { daylightAt } from '../src/world/daylight';

const brightness = ({ r, g, b }: { r: number; g: number; b: number }) => 0.21 * r + 0.72 * g + 0.07 * b;

describe('daylight', () => {
  it('leaves the light as it was baked at ten in the morning', () => {
    const { baked, sun, sunlight } = daylightAt(10 * 60);
    expect(baked.toArray()).toEqual([1, 1, 1]);
    expect(sun.getHexString()).toBe('fff1df');
    expect(sunlight).toBe(2.5);
  });

  it('is dark outside in the evening, and still light enough inside to see the room', () => {
    const [day, night] = [daylightAt(12 * 60), daylightAt(EVENING)];
    expect(brightness(night.outside)).toBeLessThan(brightness(day.outside) * 0.25);
    expect(brightness(night.baked)).toBeLessThan(brightness(day.baked) * 0.8);
    expect(brightness(night.baked)).toBeGreaterThan(brightness(day.baked) * 0.35);
  });

  it('changes little by little, and stands still before and after the day', () => {
    for (let minutes = MORNING; minutes < EVENING; minutes++) {
      const step = Math.abs(daylightAt(minutes + 1).sunlight - daylightAt(minutes).sunlight);
      expect(step).toBeLessThan(0.05);
    }
    expect(daylightAt(0).sunlight).toBe(daylightAt(MORNING).sunlight);
    expect(daylightAt(24 * 60).sunlight).toBe(daylightAt(EVENING).sunlight);
  });
});
