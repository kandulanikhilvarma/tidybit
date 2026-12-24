import type { Kit } from '../kit';
import { DishHint } from './DishHint';
import { Dishes } from './Dishes';
import { DISHES } from './rules';
import { createWashing } from './washing';

/** Right of the sink, so the player can look past Bit at the dish. */
const WASH_STAND = -0.58;

export const dishes: Kit<'dishes'> = {
  id: 'dishes',
  rules: DISHES,
  lay: createWashing,
  finish: (washing) => washing.finish(),
  begin(stage) {
    if (stage.errand?.job !== 'dishes' && stage.things.dishes.next) stage.workAt('dishes', WASH_STAND);
  },
  Scene: Dishes,
  Hint: DishHint,
};
