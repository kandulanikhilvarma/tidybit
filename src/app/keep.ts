import { NEW_SAVE, parseSave, type Save, type Trouble } from '../game/save';

const KEY = 'tidybit.save';
/** Where a save goes that this game cannot read. */
const ASIDE = 'tidybit.save.old';

/** Browsers can refuse storage altogether, for example in private windows. */
export function load(): { save: Save; trouble: Trouble | 'blocked' } {
  try {
    const text = localStorage.getItem(KEY);
    if (text === null) {
      // An older copy of the game may have put a newer save aside, and this one can read it.
      const aside = parseSave(localStorage.getItem(ASIDE));
      return aside.trouble === 'none' ? aside : { save: NEW_SAVE, trouble: 'none' };
    }
    const loaded = parseSave(text);
    if (loaded.trouble !== 'none') {
      localStorage.setItem(ASIDE, text);
      localStorage.removeItem(KEY);
    }
    return loaded;
  } catch {
    return { save: NEW_SAVE, trouble: 'blocked' };
  }
}

/**
 * Writes the save, unless another tab has got as far or further since. Two tabs that opened together
 * both write the same turn next, so the second of them is refused too.
 */
export function keep(save: Save): 'kept' | 'older' | 'blocked' {
  try {
    const { save: stored, trouble } = parseSave(localStorage.getItem(KEY));
    if (trouble === 'newer' || stored.turn >= save.turn) return 'older';
    localStorage.setItem(KEY, JSON.stringify(save));
    return 'kept';
  } catch {
    return 'blocked';
  }
}
