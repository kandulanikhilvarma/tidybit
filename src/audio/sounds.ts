import type { Event as CookEvent } from '../chores/breakfast/cooking';
import type { Event as DishEvent } from '../chores/dishes/washing';
import type { Mood } from '../robot/face';
import { createAmbience } from './ambience';
import { createBand } from './band';
import { createBody, speak } from './body';
import { createKit } from './kit';
import { createLoops, type Loops } from './loops';
import { createMixer, type Channel } from './mixer';
import { createThings } from './things';

/** Everything that can be heard. Nothing else in the game touches the audio clock. */
export interface Sounds extends Loops {
  step(strength: number): void;
  squeak(): void;
  hop(): void;
  thump(): void;
  drawer(open: boolean): void;
  door(open: boolean): void;
  say(mood: Mood): void;
  /** The small sounds of picking up, rinsing and racking a dish. */
  dish(event: DishEvent): void;
  /** The small sounds of eggs, pancakes and butter. */
  cook(event: CookEvent): void;
  /** One bell for each star after `from` up to `to`, each higher than the last. */
  stars(from: number, to: number, delay: number): void;
  /** Where Bit is, so the fridge hums louder beside it. */
  hear(ear: { x: number; z: number }): void;
  /** How many of the band are playing, 0 to 4. */
  band(size: number): void;
  setVolume(channel: Channel, volume: number): void;
  mute(on: boolean): void;
  /** Keeps the music and the clock going. Has to be called at least twice a second. */
  tick(): void;
  readonly out: AudioNode;
}

/** Works on any audio clock, so a tool can play the game into a file and measure it. */
export function buildSounds(ctx: BaseAudioContext, awake: () => boolean): Sounds {
  const mixer = createMixer(ctx);
  const kit = createKit(ctx, mixer.into.effects);
  const voice = createKit(ctx, mixer.into.voice);
  const body = createBody(kit);
  const things = createThings(kit);
  const ambience = createAmbience(ctx, mixer.into.ambience);
  const band = createBand(ctx, mixer.into.music);

  /** Until the browser lets sound play its clock stands still, and everything would pile up on the first moment. */
  const heard = <Settings extends unknown[]>(sound: (...settings: Settings) => void) => (...settings: Settings) => {
    if (awake()) sound(...settings);
  };

  return {
    ...createLoops(ctx, mixer.into.effects, kit),
    step: heard(body.step),
    squeak: heard(body.squeak),
    hop: heard(body.hop),
    thump: heard(body.thump),
    drawer: heard((open) => body.drawer(open, ctx.currentTime)),
    door: heard((open) => body.door(open, ctx.currentTime)),
    say: heard((mood) => mixer.duck(speak(voice, mood, ctx.currentTime + 0.01))),
    dish: heard((event) => things.dish(event, ctx.currentTime)),
    cook: heard((event) => things.cook(event, ctx.currentTime)),
    stars: heard((from, to, delay) => things.stars(from, to, ctx.currentTime + delay)),
    hear: ambience.hear,
    band(size) {
      band.size = size;
    },
    setVolume: mixer.set,
    mute: mixer.mute,
    tick: heard(() => {
      ambience.tick();
      band.tick();
    }),
    out: mixer.out,
  };
}

export interface LiveSounds extends Sounds {
  /** Resolves once the browser lets sound play. Needs a click or key press. */
  wake(): Promise<void>;
  dispose(): void;
}

export function createSounds(): LiveSounds {
  const ctx = new AudioContext();
  const sounds = buildSounds(ctx, () => ctx.state === 'running');
  // Not on every frame, because music must go on when frames are slow.
  const clock = setInterval(sounds.tick, 100);

  // Browsers keep sound off until the player does something.
  const listeners = new AbortController();
  const { signal } = listeners;
  const wake = () => ctx.resume();
  window.addEventListener('pointerdown', wake, { signal });
  window.addEventListener('keydown', wake, { signal });
  // A hidden tab draws no frames, so nothing would tell the motor hum to stop.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void ctx.suspend();
    else void ctx.resume();
  }, { signal });

  return {
    ...sounds,
    wake,
    dispose() {
      clearInterval(clock);
      listeners.abort();
      void ctx.close();
    },
  };
}
