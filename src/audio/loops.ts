import { bufferOf, type Kit } from './kit';
import { cloth, fat, hiss, sponge, stream, wires } from './texture';

/** Sounds that last as long as the hand moves, and are fed its speed in metres a second on every frame. */
export interface Loops {
  /** Motor hum follows ground speed. */
  hum(speed: number): void;
  /** Cloth on wood. It gets squeakier as the worktop gets cleaner. */
  wipe(speed: number, clean: number): void;
  /** A wet sponge on a plate. The cleaner the plate, the higher and squeakier. */
  scrub(speed: number, clean: number): void;
  /** Running water, 0 or 1. */
  water(flow: number): void;
  /** Wires going round in a bowl. Batter sounds thicker the more it is mixed. */
  whisk(speed: number, mixed: number): void;
  /** Something frying, from 0 to 1. It crackles harder when it burns. */
  sizzle(level: number, smoke: number): void;
}

/** Slower than this the hand is only trembling. */
const STILL = 0.02;

/** How a rub at some speed sounds: how loud, and how fast its grains go by. `brisk` is a hand going at full pace. */
export function rubOf(speed: number, brisk: number): { loud: number; rate: number } {
  if (speed < STILL) return { loud: 0, rate: 0.5 };
  const pace = Math.min(speed / brisk, 1);
  return { loud: pace ** 0.7, rate: 0.5 + pace * 1.1 };
}

export function createLoops(ctx: BaseAudioContext, out: AudioNode, kit: Kit): Loops {
  /** Returns a function that says how loud, how fast and how bright the loop is from now on. */
  function loop(texture: (rate: number) => Float32Array<ArrayBuffer>, type: BiquadFilterType, Q: number) {
    const source = new AudioBufferSourceNode(ctx, { buffer: bufferOf(ctx, texture), loop: true });
    const tone = new BiquadFilterNode(ctx, { type, frequency: 900, Q });
    const gain = new GainNode(ctx, { gain: 0 });
    source.connect(tone).connect(gain).connect(out);
    source.start();
    return follow((loud, rate, bright) => {
      const now = ctx.currentTime;
      gain.gain.setTargetAtTime(loud, now, 0.025);
      source.playbackRate.setTargetAtTime(rate, now, 0.04);
      tone.frequency.setTargetAtTime(bright, now, 0.04);
    });
  }

  function whistle(type: OscillatorType) {
    const osc = new OscillatorNode(ctx, { type, frequency: 1300 });
    const gain = new GainNode(ctx, { gain: 0 });
    osc.connect(gain).connect(out);
    osc.start();
    return follow((loud, pitch) => {
      const now = ctx.currentTime;
      gain.gain.setTargetAtTime(loud, now, 0.03);
      osc.frequency.setTargetAtTime(pitch, now, 0.025);
    });
  }

  const motor = new OscillatorNode(ctx, { type: 'triangle', frequency: 70 });
  const motorGain = new GainNode(ctx, { gain: 0 });
  motor.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 420 })).connect(motorGain).connect(out);
  motor.start();
  const motorTo = follow((loud, pitch) => {
    motorGain.gain.setTargetAtTime(loud, ctx.currentTime, 0.05);
    motor.frequency.setTargetAtTime(pitch, ctx.currentTime, 0.06);
  });

  const clothTo = loop(cloth, 'bandpass', 0.7);
  const clothSqueak = whistle('triangle');
  const spongeTo = loop(sponge, 'bandpass', 0.8);
  const plateSqueak = whistle('sine');
  const wiresTo = loop(wires, 'bandpass', 0.9);
  const fatTo = loop(fat, 'highpass', 0.7);
  const waterTo = loop(stream, 'highpass', 0.7);
  const rushTo = loop(hiss, 'bandpass', 0.5);

  const clothDown = starts(() => kit.noise('lowpass', 520, 0.07, 0.16));
  const spongeDown = starts(() => kit.noise('lowpass', 900, 0.09, 0.14));

  return {
    hum(speed) {
      motorTo(speed < STILL ? 0 : Math.min(speed / 3.4, 1) * 0.06, 70 + speed * 34);
    },
    wipe(speed, clean) {
      const { loud, rate } = rubOf(speed, 1.6);
      clothDown(loud > 0);
      clothTo(loud * 0.34, rate, 700 + rate * 500 + clean * 500);
      clothSqueak(loud ** 3 * clean ** 2 * 0.07, 850 + rate * 480 + Math.sin(ctx.currentTime * 31) * 60);
    },
    scrub(speed, clean) {
      const { loud, rate } = rubOf(speed, 0.9);
      spongeDown(loud > 0);
      spongeTo(loud * 0.5, rate, 420 + rate * 380 + clean * 350);
      plateSqueak(loud ** 3 * clean ** 3 * 0.07, 1300 + rate * 700 + Math.sin(ctx.currentTime * 37) * 110);
    },
    water(flow) {
      waterTo(flow * 0.16, 1, 500);
      rushTo(flow * 0.07, 1, 2600);
    },
    whisk(speed, mixed) {
      const { loud, rate } = rubOf(speed, 0.7);
      wiresTo(loud * 0.42, rate, 2900 - mixed * 1500);
    },
    sizzle(level, smoke) {
      fatTo(level * (0.22 + smoke * 0.2), 0.9 + level * 0.2 - smoke * 0.25, 2400 - smoke * 1100);
    },
  };
}

/** Passes settings on, but leaves a loop alone while it stays silent. */
function follow<Settings extends [loud: number, ...rest: number[]]>(set: (...settings: Settings) => void) {
  let silent = true;
  return (...settings: Settings) => {
    const quiet = settings[0] === 0;
    if (quiet && silent) return;
    silent = quiet;
    set(...settings);
  };
}

/** Calls `sound` each time something goes from off to on. */
function starts(sound: () => void) {
  let was = false;
  return (on: boolean) => {
    if (on && !was) sound();
    was = on;
  };
}
