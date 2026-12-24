import { useState, type CSSProperties } from 'react';
import { usePanel, type Stage } from '../app/stage';
import { CHANNELS, type Channel } from '../audio/mixer';
import { MOODS, type Mood } from '../robot/face';

const NAMES: Record<Channel, string> = { music: 'Music', effects: 'Effects', voice: "Bit's voice", ambience: 'Room' };

const MOOD_NAMES: Record<Mood, string> = {
  curious: 'Curious',
  focused: 'Focused',
  proud: 'Proud',
  startled: 'Startled',
  sleepy: 'Sleepy',
  embarrassed: 'Embarrassed',
  delighted: 'Delighted',
  lowBattery: 'Low battery',
};

/** Everything the player can set. It is remembered in the browser. */
export function SettingsPanel({ stage }: { stage: Stage }) {
  const { awake, settling, volumes, muted, stars, mood } = usePanel();

  /** Music and the room can be heard already. The other two need something to judge them by. */
  const sample = (channel: Channel) => {
    if (channel === 'voice') stage.sounds.say('curious');
    if (channel === 'effects') stage.sounds.dish('racked');
  };

  return (
    <section id="settings" className="settings" aria-label="Settings" hidden={!settling}>
      <button type="button" role="switch" aria-checked={stars} onClick={stage.toggleStars}>
        <span>Stars and goals</span> <kbd>T</kbd>
      </button>
      <button type="button" role="switch" aria-checked={!muted} onClick={stage.toggleMute}>
        <span>Sound</span> <kbd>M</kbd>
      </button>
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
      {awake && (
        <div className="moods" role="group" aria-label="Bit's mood">
          {MOODS.map((name, i) => (
            <button key={name} type="button" aria-pressed={name === mood} onClick={() => stage.setMood(name)}>
              <kbd>{i + 1}</kbd> {MOOD_NAMES[name]}
            </button>
          ))}
        </div>
      )}
      {/* Mounted afresh each time, so the question is never left open behind a closed panel. */}
      {settling && <StartOver onYes={stage.startOver} />}
    </section>
  );
}

function StartOver({ onYes }: { onYes: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className="over" onClick={() => setAsking(true)}>Start over</button>;
  return (
    <div className="over" role="group" aria-label="Start over">
      <p>Everything Bit has done will be forgotten. This cannot be undone.</p>
      <div className="answers">
        <button type="button" onClick={onYes}>Start over</button>
        <button type="button" autoFocus onClick={() => setAsking(false)}>Keep playing</button>
      </div>
    </div>
  );
}
