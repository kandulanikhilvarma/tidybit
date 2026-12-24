import { CHANNELS, START_VOLUMES, type Volumes } from '../audio/mixer';

/** What the player has chosen. It is kept in the browser and goes nowhere else. */
export interface Settings {
  volumes: Volumes;
  muted: boolean;
  stars: boolean;
}

const KEY = 'tidybit.settings';
export const START_SETTINGS: Settings = { volumes: START_VOLUMES, muted: false, stars: true };

/** Takes what it can from saved text. Anything missing or odd goes back to how the game starts. */
export function parseSettings(text: string | null): Settings {
  let saved: Partial<Settings> | null = null;
  try {
    saved = JSON.parse(text ?? 'null');
  } catch {
    // Not ours, or cut short. The game starts as new.
  }
  const volumes = { ...START_VOLUMES };
  for (const channel of CHANNELS) {
    const volume = saved?.volumes?.[channel];
    if (typeof volume === 'number' && volume >= 0 && volume <= 1) volumes[channel] = volume;
  }
  return {
    volumes,
    muted: typeof saved?.muted === 'boolean' ? saved.muted : START_SETTINGS.muted,
    stars: typeof saved?.stars === 'boolean' ? saved.stars : START_SETTINGS.stars,
  };
}

/** Browsers can refuse storage altogether, for example in private windows. The game plays on without it. */
export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return START_SETTINGS;
  }
}

export function saveSettings({ volumes, muted, stars }: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ volumes, muted, stars }));
  } catch {
    // Nothing to do: the choice holds until the page closes.
  }
}
