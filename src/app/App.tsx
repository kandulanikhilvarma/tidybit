import { Canvas } from '@react-three/fiber';
import { Suspense } from 'react';
import { NeutralToneMapping, PCFShadowMap } from 'three';
import { FollowCamera } from '../camera/FollowCamera';
import { Bit } from '../robot/Bit';
import { MOODS, type Mood } from '../robot/face';
import { Wordmark } from '../ui/Wordmark';
import { Workbench } from '../world/Workbench';
import { usePanel, type Stage } from './stage';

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

export function App({ stage }: { stage: Stage }) {
  const { awake, mood, drawerOpen, muted } = usePanel();

  return (
    <div className="page" data-awake={awake}>
      <Canvas
        shadows={{ type: PCFShadowMap }}
        dpr={[1, 1.5]}
        camera={{ fov: 35, near: 0.1, far: 40 }}
        onCreated={({ gl }) => {
          gl.toneMapping = NeutralToneMapping;
          gl.toneMappingExposure = 0.92;
          stage.renderer = gl;
        }}
      >
        <Suspense fallback={null}>
          <Workbench stage={stage} />
          <Bit stage={stage} />
          <FollowCamera motion={stage.motion} view={stage.view} title={!awake} />
        </Suspense>
      </Canvas>

      <header className="bar">
        <p><b>Walk</b> <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows</p>
        <p><b>Jog</b> <kbd>Shift</kbd> <b>Hop</b> <kbd>Space</kbd></p>
        <p><b>Reach</b> hold click <b>Look</b> right drag</p>
        <p className="switches">
          <button type="button" aria-pressed={drawerOpen} onClick={stage.toggleDrawer}>
            Drawer <kbd>E</kbd>
          </button>
          <button type="button" aria-pressed={!muted} onClick={stage.toggleMute}>
            {muted ? 'Sound off' : 'Sound on'} <kbd>M</kbd>
          </button>
        </p>
      </header>

      <main className="title" inert={awake}>
        <h1><Wordmark /></h1>
        <div className="pitch">
          <p>Bit is a small house robot. Take the first walk.</p>
          <button type="button" className="start" onClick={stage.wake}>Wake Bit</button>
        </div>
      </main>

      <nav className="moods" aria-label="Bit's mood" inert={!awake}>
        {MOODS.map((name, i) => (
          <button key={name} type="button" aria-pressed={name === mood} onClick={() => stage.setMood(name)}>
            <kbd>{i + 1}</kbd> {MOOD_NAMES[name]}
          </button>
        ))}
      </nav>
    </div>
  );
}
