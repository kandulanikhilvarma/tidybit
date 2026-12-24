import { hiss } from './texture';

/** Bit's five notes, from C. All of them are in the music too. */
const SCALE = [0, 2, 4, 7, 9];
export const note = (degree: number) => 523.25 * 2 ** (Math.floor(degree / 5) + SCALE[((degree % 5) + 5) % 5]! / 12);

/** The two building blocks of every short sound. */
export interface Kit {
  tone(type: OscillatorType, from: number, to: number, seconds: number, peak: number, at?: number): void;
  noise(type: BiquadFilterType, frequency: number, seconds: number, peak: number, at?: number): void;
}

export function bufferOf(ctx: BaseAudioContext, texture: (rate: number) => Float32Array<ArrayBuffer>): AudioBuffer {
  const samples = texture(ctx.sampleRate);
  const buffer = new AudioBuffer({ length: samples.length, sampleRate: ctx.sampleRate });
  buffer.copyToChannel(samples, 0);
  return buffer;
}

export function createKit(ctx: BaseAudioContext, out: AudioNode): Kit {
  const grains = bufferOf(ctx, hiss);

  function envelope(peak: number, seconds: number, at: number): GainNode {
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    gain.connect(out);
    return gain;
  }

  return {
    tone(type, from, to, seconds, peak, at = ctx.currentTime) {
      const osc = new OscillatorNode(ctx, { type, frequency: from });
      osc.frequency.setValueAtTime(from, at);
      osc.frequency.exponentialRampToValueAtTime(to, at + seconds);
      osc.connect(envelope(peak, seconds, at));
      osc.start(at);
      osc.stop(at + seconds);
    },
    noise(type, frequency, seconds, peak, at = ctx.currentTime) {
      const source = new AudioBufferSourceNode(ctx, { buffer: grains });
      const filter = new BiquadFilterNode(ctx, { type, frequency, Q: 1.4 });
      source.connect(filter).connect(envelope(peak, seconds, at));
      source.start(at, Math.random() * 1.2, seconds);
    },
  };
}
