import { echoOf, KITCHEN } from './room';

export const CHANNELS = ['music', 'effects', 'voice', 'ambience'] as const;
export type Channel = (typeof CHANNELS)[number];
export type Volumes = Readonly<Record<Channel, number>>;

export const START_VOLUMES: Volumes = { music: 0.6, effects: 0.8, voice: 0.8, ambience: 0.6 };

/** How much of each channel goes into the room echo. */
const ECHO: Volumes = { music: 0.1, effects: 0.24, voice: 0.3, ambience: 0.12 };
/** Music steps back this far while Bit speaks. */
const DUCKED = 0.55;

/** Ears hear loudness as steps, not amounts, so halfway on a slider has to be a quarter of the signal. */
export const gainOf = (volume: number) => Math.min(Math.max(volume, 0), 1) ** 2;

export interface Mixer {
  /** Where the sounds of a channel go in. */
  readonly into: Readonly<Record<Channel, AudioNode>>;
  /** Everything there is to hear, for measuring. */
  readonly out: AudioNode;
  set(channel: Channel, volume: number): void;
  mute(on: boolean): void;
  /** Bit is about to speak for this many seconds. */
  duck(seconds: number): void;
}

export function createMixer(ctx: BaseAudioContext): Mixer {
  const master = new GainNode(ctx, { gain: 0.8 });
  // Catches the moments when a splash, a star and a trumpet all land together.
  const out = new DynamicsCompressorNode(ctx, { threshold: -12, knee: 10, ratio: 5, attack: 0.004, release: 0.18 });
  master.connect(out).connect(ctx.destination);

  const [left, right] = echoOf(KITCHEN, ctx.sampleRate);
  const clap = new AudioBuffer({ length: left.length, numberOfChannels: 2, sampleRate: ctx.sampleRate });
  clap.copyToChannel(left, 0);
  clap.copyToChannel(right, 1);
  const room = new ConvolverNode(ctx, { buffer: clap });
  room.connect(master);

  const channel = (name: Channel) => {
    const gain = new GainNode(ctx, { gain: gainOf(START_VOLUMES[name]) });
    gain.connect(master);
    gain.connect(new GainNode(ctx, { gain: ECHO[name] })).connect(room);
    return gain;
  };
  const into = { music: channel('music'), effects: channel('effects'), voice: channel('voice'), ambience: channel('ambience') };
  const ducker = new GainNode(ctx);
  ducker.connect(into.music);

  return {
    into: { ...into, music: ducker },
    out,
    set(name, volume) {
      into[name].gain.setTargetAtTime(gainOf(volume), ctx.currentTime, 0.03);
    },
    mute(on) {
      master.gain.setTargetAtTime(on ? 0 : 0.8, ctx.currentTime, 0.02);
    },
    duck(seconds) {
      const now = ctx.currentTime;
      ducker.gain.cancelScheduledValues(now);
      ducker.gain.setTargetAtTime(DUCKED, now, 0.04);
      ducker.gain.setTargetAtTime(1, now + seconds, 0.25);
    },
  };
}
