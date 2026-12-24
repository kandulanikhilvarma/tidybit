import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadedPart, MODEL_BYTES } from '../src/app/loading';
import { parseSettings, START_SETTINGS } from '../src/app/settings';

describe('settings', () => {
  it('start as new when nothing is saved or the text is broken', () => {
    for (const text of [null, '', '{', 'null', '7', '"no"', '[]']) expect(parseSettings(text)).toEqual(START_SETTINGS);
  });

  it('come back as they were saved', () => {
    const mine = { volumes: { music: 0, effects: 0.5, voice: 1, ambience: 0.25 }, muted: true, stars: false };
    expect(parseSettings(JSON.stringify(mine))).toEqual(mine);
  });

  it('keep the good parts and drop the odd ones', () => {
    const { volumes, muted, stars } = parseSettings('{"volumes":{"music":0.3,"effects":9,"voice":"loud"},"muted":"yes","stars":false}');
    expect(volumes).toEqual({ ...START_SETTINGS.volumes, music: 0.3 });
    expect(muted).toBe(false);
    expect(stars).toBe(false);
  });
});

describe('loading', () => {
  it('knows the size of each model', () => {
    for (const [url, bytes] of Object.entries(MODEL_BYTES)) expect(statSync(`public${url}`).size).toBe(bytes);
  });

  it('goes from nothing to all, and never past it', () => {
    expect(loadedPart({})).toBe(0);
    expect(loadedPart(MODEL_BYTES)).toBe(1);
    expect(loadedPart({ '/assets/bit.glb': 1e9 })).toBeLessThan(0.5);
  });
});
