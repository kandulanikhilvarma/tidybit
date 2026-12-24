import { describe, expect, it } from 'vitest';
import { BUILT } from '../src/chores/kit';
import { KITS } from '../src/chores/kits';
import { CARDS, CHORE_IDS, HANDS } from '../src/game/chores';
import { PLACES } from '../src/game/places';

const cards = CHORE_IDS.map((id) => CARDS[id]);

describe('the list of chores', () => {
  it('has 26, spread over the five rooms', () => {
    expect(cards).toHaveLength(26);
    expect(PLACES.map((place) => cards.filter((card) => card.place === place).length)).toEqual([7, 5, 5, 5, 4]);
  });

  it('gives every hand action at least two chores to practise on', () => {
    for (const hand of HANDS) expect(cards.filter((card) => card.hands.includes(hand)).length, hand).toBeGreaterThan(1);
  });

  it('opens all of them within 18 days, three on the first', () => {
    expect(cards.filter((card) => card.opens === 1)).toHaveLength(3);
    for (const { name, opens } of cards) expect(opens >= 1 && opens <= 18, name).toBe(true);
  });

  it('never uses a name twice', () => {
    expect(new Set(cards.map((card) => card.name)).size).toBe(26);
  });

  it('says which are built, and each of those has a kit that goes by the same name', () => {
    expect(BUILT).toEqual(['counters', 'dishes', 'breakfast']);
    expect(KITS.map((kit) => kit.id)).toEqual(BUILT);
    for (const { id, rules } of KITS) expect(rules.name).toBe(CARDS[id].name);
  });
});
