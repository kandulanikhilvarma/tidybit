import type { Kit } from '../kit';
import { Breakfast } from './Breakfast';
import { CookHint } from './CookHint';
import { createCooking } from './cooking';
import { COOK_STANDS } from './moves';
import { BREAKFAST } from './rules';

export const breakfast: Kit<'breakfast'> = {
  id: 'breakfast',
  rules: BREAKFAST,
  lay: createCooking,
  finish: (cooking) => cooking.finish(),
  begin(stage) {
    const { next } = stage.things.breakfast;
    if (stage.errand?.job !== 'breakfast' && next) stage.workAt('breakfast', COOK_STANDS[next]);
  },
  Scene: Breakfast,
  Hint: CookHint,
};
