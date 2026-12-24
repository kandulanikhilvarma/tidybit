import { bufferOf } from './kit';
import { BAR_SECONDS, BEATS, notesOf, PARTS, SWEEP, type Note, type Part } from './score';
import { hiss } from './texture';

/** Bars are handed to the browser this many seconds ahead, so a slow frame never makes the band stumble. */
const AHEAD = 0.6;
const BEAT = BAR_SECONDS / BEATS;
/** Set by measuring each player alone, so that nobody drowns the others. */
const LOUD: Readonly<Record<Part, number>> = { piano: 0.18, bass: 0.34, brushes: 0.45, trumpet: 0.6 };

const hertz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

export interface Band {
  /** How many of the players are in the room, 0 to 4. A new one comes in on the next bar. */
  size: number;
  /** Has to be called at least twice a second. */
  tick(): void;
}

export function createBand(ctx: BaseAudioContext, out: AudioNode): Band {
  const grains = bufferOf(ctx, hiss);
  const part = (name: Part, pan: number) => {
    const gain = new GainNode(ctx, { gain: LOUD[name] });
    gain.connect(new StereoPannerNode(ctx, { pan })).connect(out);
    return gain;
  };
  const desk = { piano: part('piano', -0.2), bass: part('bass', 0), brushes: part('brushes', 0.3), trumpet: part('trumpet', 0.15) };

  /** Up in `attack`, fading to `held` of the peak by the end of the note, then let go. */
  function shape(peak: number, attack: number, held: number, seconds: number, release: number, at: number): GainNode {
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(Math.max(peak * held, 0.0001), at + Math.max(seconds, attack + 0.01));
    gain.gain.setTargetAtTime(0, at + seconds, release / 4);
    return gain;
  }

  function play(osc: AudioScheduledSourceNode, at: number, seconds: number) {
    osc.start(at);
    osc.stop(at + seconds);
  }

  const players: Record<Part, (note: Note, at: number, seconds: number) => void> = {
    // An electric piano: one sine bends another, and the bend dies faster than the note.
    piano({ pitch, loud }, at, seconds) {
      const f = hertz(pitch);
      const string = new OscillatorNode(ctx, { frequency: f });
      const tine = new OscillatorNode(ctx, { frequency: f * 7 });
      const hammer = new OscillatorNode(ctx, { frequency: f });
      const bend = new GainNode(ctx, { gain: 0 });
      bend.gain.setValueAtTime(f * 1.5 * loud, at);
      bend.gain.exponentialRampToValueAtTime(f * 0.12, at + 0.9);
      hammer.connect(bend).connect(string.frequency);
      const body = shape(loud, 0.005, 0.32, seconds, 0.4, at);
      string.connect(body).connect(desk.piano);
      tine.connect(shape(loud * 0.09, 0.002, 0.01, 0.13, 0.02, at)).connect(desk.piano);
      play(string, at, seconds + 0.5);
      play(hammer, at, seconds + 0.5);
      play(tine, at, 0.2);
    },
    bass({ pitch, loud }, at, seconds) {
      const f = hertz(pitch);
      const body = new OscillatorNode(ctx, { type: 'triangle' });
      // The finger pulls the string a little flat before it lets go.
      body.frequency.setValueAtTime(f * 0.965, at);
      body.frequency.exponentialRampToValueAtTime(f, at + 0.045);
      const over = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f });
      const wood = new BiquadFilterNode(ctx, { type: 'lowpass', Q: 1 });
      wood.frequency.setValueAtTime(1100, at);
      wood.frequency.exponentialRampToValueAtTime(260, at + 0.35);
      const gain = shape(loud, 0.012, 0.22, seconds, 0.12, at);
      body.connect(wood);
      over.connect(new GainNode(ctx, { gain: 0.35 })).connect(wood);
      wood.connect(gain).connect(desk.bass);
      play(body, at, seconds + 0.15);
      play(over, at, seconds + 0.15);
    },
    brushes({ pitch, loud }, at, seconds) {
      const sweep = pitch === SWEEP;
      const brush = new AudioBufferSourceNode(ctx, { buffer: grains, loop: true });
      const skin = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: sweep ? 3400 : 2100, Q: sweep ? 0.5 : 0.8 });
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(0, at);
      if (sweep) {
        gain.gain.linearRampToValueAtTime(loud * 0.5, at + seconds * 0.45);
        gain.gain.linearRampToValueAtTime(0, at + seconds);
      } else {
        gain.gain.linearRampToValueAtTime(loud * 1.6, at + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
      }
      brush.connect(skin).connect(gain).connect(desk.brushes);
      brush.start(at, Math.random());
      brush.stop(at + Math.max(seconds, 0.14));
    },
    // A trumpet with a mute in it: a bright tone squeezed through two narrow holes.
    trumpet({ pitch, loud }, at, seconds) {
      const f = hertz(pitch);
      const lips = new OscillatorNode(ctx, { type: 'sawtooth' });
      lips.frequency.setValueAtTime(f * 0.985, at);
      lips.frequency.exponentialRampToValueAtTime(f, at + 0.07);
      const wobble = new OscillatorNode(ctx, { frequency: 5.1 });
      const width = new GainNode(ctx, { gain: 0 });
      width.gain.setValueAtTime(0, at + 0.22);
      width.gain.linearRampToValueAtTime(f * 0.007, at + 0.6);
      wobble.connect(width).connect(lips.frequency);
      const gain = shape(loud, 0.045, 0.7, seconds, 0.14, at);
      const warm = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 700, Q: 0.5 });
      lips.connect(warm).connect(new GainNode(ctx, { gain: 0.5 })).connect(gain);
      for (const [frequency, Q, amount] of [[1350, 3, 0.55], [2700, 4, 0.22]] as const) {
        lips.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency, Q })).connect(new GainNode(ctx, { gain: amount })).connect(gain);
      }
      gain.connect(desk.trumpet);
      play(lips, at, seconds + 0.2);
      play(wobble, at, seconds + 0.2);
    },
  };

  let bar = 0;
  let next = 0;
  let playing = 0;

  const band: Band = {
    size: 0,
    tick() {
      const now = ctx.currentTime;
      if (next > now + AHEAD) return;
      // After a long stop the band picks up from here instead of rushing through what it missed.
      if (next < now) next = now + 0.05;
      const size = Math.min(band.size, PARTS.length);
      // A new player starts the tune again, so the trumpet is heard at once and not half a minute later.
      if (size !== playing) bar = 0;
      playing = size;
      if (size === 0) return;
      for (const note of notesOf(bar, size)) players[note.part](note, next + note.at * BEAT, note.beats * BEAT);
      bar++;
      next += BAR_SECONDS;
    },
  };
  return band;
}
