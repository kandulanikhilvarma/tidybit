import { Color } from 'three';
import { EVENING, MORNING } from '../game/day';

export interface Daylight {
  /** Multiplies the light baked into the room. */
  baked: Color;
  sun: Color;
  /** How strong the sun is. */
  sunlight: number;
  /** Multiplies what the window shows. */
  outside: Color;
  /** Around the room, where there is no wall. */
  around: Color;
  /** How strongly things mirror the room. */
  gloss: number;
}

const moment = (at: number, baked: string, sun: string, sunlight: number, outside: string, around: string, gloss: number) => ({
  at, baked: new Color(baked), sun: new Color(sun), sunlight, outside: new Color(outside), around: new Color(around), gloss,
});

/**
 * The room was baked at ten in the morning, and at ten it is drawn as it was baked. The sun never moves, because
 * its bounces are in the bake. At night the same light, dim and yellow, stands for the ceiling lamp.
 */
const MOMENTS = [
  moment(MORNING, '#FFF4E4', '#FFE3BE', 2.2, '#FFF1DE', '#F0DFC6', 0.58),
  moment(10 * 60, '#FFFFFF', '#FFF1DF', 2.5, '#FFFFFF', '#EFE4CF', 0.62),
  moment(14 * 60, '#FFFCF6', '#FFEED6', 2.5, '#FFFFFF', '#EFE4CF', 0.62),
  moment(18 * 60, '#FFE9CE', '#FFCB94', 2.1, '#FFCFA8', '#EBD6B8', 0.52),
  moment(EVENING, '#CDB29A', '#FFD9AE', 1.1, '#3B4468', '#A8947F', 0.36),
];

export const createDaylight = (): Daylight => ({
  baked: new Color(), sun: new Color(), sunlight: 0, outside: new Color(), around: new Color(), gloss: 0,
});

/** The light at a time of day, given in minutes since midnight. */
export function daylightAt(minutes: number, light = createDaylight()): Daylight {
  const later = MOMENTS.findIndex(({ at }) => at >= minutes);
  const next = later < 0 ? MOMENTS.length - 1 : Math.max(later, 1);
  const [a, b] = [MOMENTS[next - 1]!, MOMENTS[next]!];
  const t = Math.min(Math.max((minutes - a.at) / (b.at - a.at), 0), 1);
  for (const part of ['baked', 'sun', 'outside', 'around'] as const) light[part].lerpColors(a[part], b[part], t);
  light.sunlight = a.sunlight + (b.sunlight - a.sunlight) * t;
  light.gloss = a.gloss + (b.gloss - a.gloss) * t;
  return light;
}
