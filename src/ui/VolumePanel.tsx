import type { CSSProperties } from 'react';
import { usePanel, type Stage } from '../app/stage';
import { CHANNELS, type Channel } from '../audio/mixer';

const NAMES: Record<Channel, string> = { music: 'Music', effects: 'Effects', voice: "Bit's voice", ambience: 'Room' };

export function VolumePanel({ stage }: { stage: Stage }) {
  const { mixing, volumes } = usePanel();

  /** Music and the room can be heard already. The other two need something to judge them by. */
  const sample = (channel: Channel) => {
    if (channel === 'voice') stage.sounds.say('curious');
    if (channel === 'effects') stage.sounds.dish('racked');
  };

  return (
    <section id="volumes" className="volumes" aria-label="Volume" hidden={!mixing}>
      {CHANNELS.map((channel) => {
        const percent = Math.round(volumes[channel] * 100);
        return (
          <label key={channel}>
            {NAMES[channel]}
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={percent}
              style={{ '--full': `${percent}%` } as CSSProperties}
              onChange={(event) => stage.setVolume(channel, event.target.valueAsNumber / 100)}
              onKeyUp={(event) => event.code.startsWith('Arrow') && sample(channel)}
              onPointerUp={(event) => {
                sample(channel);
                // The arrow keys go back to moving Bit.
                event.currentTarget.blur();
              }}
            />
            <output>{percent}</output>
          </label>
        );
      })}
    </section>
  );
}
