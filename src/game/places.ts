/** The rooms of June's house, in the order they open. */
export const PLACES = ['kitchen', 'living', 'bathroom', 'laundry', 'bedroom'] as const;
export type Place = (typeof PLACES)[number];

export const PLACE_NAMES: Readonly<Record<Place, string>> = {
  kitchen: 'kitchen', living: 'living room', bathroom: 'bathroom', laundry: 'laundry', bedroom: 'bedroom',
};
