/** The rooms of June's house, in the order they open. */
export const PLACES = ['kitchen', 'living', 'bathroom', 'laundry', 'bedroom'] as const;
export type Place = (typeof PLACES)[number];
