import type { Event as CookEvent } from '../chores/breakfast/cooking';
import type { Event as DishEvent } from '../chores/dishes/washing';
import { note, type Kit } from './kit';

/** The short sounds of dishes, eggs and pancakes, and the bells for stars. `now` is the audio clock. */
export const createThings = ({ tone, noise }: Kit) => ({
  dish(event: DishEvent, now: number) {
    const china = (pitch: number, peak: number, at = now) => {
      tone('sine', pitch, pitch * 0.995, 0.42, peak, at);
      tone('sine', pitch * 2.42, pitch * 2.41, 0.2, peak * 0.4, at);
    };
    if (event === 'lift') {
      noise('lowpass', 900, 0.22, 0.2);
      china(1250, 0.04);
    }
    if (event === 'scrubbed') tone('sine', note(4), note(7), 0.2, 0.12);
    if (event === 'water') noise('bandpass', 1900, 0.05, 0.12);
    if (event === 'rinsed') [5, 7, 9].forEach((degree, i) => tone('sine', note(degree), note(degree), 0.5, 0.07, now + i * 0.06));
    if (event === 'racked') {
      noise('bandpass', 2400, 0.03, 0.2);
      china(1480 + Math.random() * 120, 0.1, now + 0.01);
    }
    if (event === 'chip') {
      noise('highpass', 3200, 0.07, 0.35);
      china(2300, 0.2);
      china(1910, 0.12, now + 0.05);
    }
  },
  cook(event: CookEvent, now: number) {
    const iron = (peak: number, at = now) => {
      tone('triangle', 410, 402, 0.3, peak, at);
      tone('sine', 1130, 1120, 0.16, peak * 0.45, at);
    };
    if (event === 'egg') noise('lowpass', 800, 0.08, 0.1);
    if (event === 'knock') {
      noise('bandpass', 2900, 0.035, 0.42);
      tone('sine', 980, 900, 0.14, 0.12);
    }
    if (event === 'open') [0, 0.04, 0.09].forEach((at) => noise('highpass', 3000 + Math.random() * 1500, 0.025, 0.22, now + at));
    if (event === 'plop') {
      tone('sine', 420, 150, 0.12, 0.3);
      noise('lowpass', 500, 0.08, 0.16);
    }
    if (event === 'whisked') tone('sine', note(4), note(7), 0.2, 0.12);
    if (event === 'scoop') tone('sine', 300, 190, 0.16, 0.14);
    if (event === 'poured') noise('highpass', 4200, 0.35, 0.1);
    if (event === 'golden') [5, 7].forEach((degree, i) => tone('sine', note(degree), note(degree), 0.45, 0.08, now + i * 0.09));
    if (event === 'soon') [0, 0.12].forEach((at) => tone('triangle', note(2), note(1), 0.09, 0.12, now + at));
    if (event === 'toss') {
      noise('bandpass', 1300, 0.2, 0.2);
      iron(0.05);
    }
    if (event === 'land') {
      tone('sine', 170, 80, 0.12, 0.4);
      noise('highpass', 3400, 0.4, 0.13);
    }
    if (event === 'serve') iron(0.07);
    if (event === 'served') {
      tone('sine', 150, 84, 0.1, 0.3);
      tone('sine', 1420, 1412, 0.35, 0.05);
    }
    if (event === 'butter') tone('sine', note(6), note(8), 0.16, 0.12);
  },
  /** One bell for each star after `from` up to `to`, each higher than the last. */
  stars(from: number, to: number, start: number) {
    for (let star = from; star < to; star++) {
      const at = start + (star - from) * 0.24;
      const pitch = note(3 + star * 2);
      tone('sine', pitch, pitch, 1.1, 0.2, at);
      tone('sine', pitch * 2.76, pitch * 2.76, 0.35, 0.05, at);
    }
  },
});
