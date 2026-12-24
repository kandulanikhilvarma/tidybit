import { PerformanceMonitor } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Suspense, useState } from 'react';
import { NeutralToneMapping, PCFShadowMap } from 'three';
import { FollowCamera } from '../camera/FollowCamera';
import { Breakfast } from '../chores/breakfast/Breakfast';
import { CookHint } from '../chores/breakfast/CookHint';
import { DishHint } from '../chores/dishes/DishHint';
import { Dishes } from '../chores/dishes/Dishes';
import { WipeHint } from '../chores/counters/WipeHint';
import { SmoothEdges } from '../camera/SmoothEdges';
import { Hearing } from '../audio/Hearing';
import { Bit } from '../robot/Bit';
import { MOODS, type Mood } from '../robot/face';
import { ChoreNote } from '../ui/ChoreNote';
import { DayNote } from '../ui/DayNote';
import { SettingsPanel } from '../ui/SettingsPanel';
import { Title } from '../ui/Title';
import { Kitchen } from '../world/Kitchen';
import { Catch, Opening } from './Opening';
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
  const { awake, ready, mood, drawerOpen, noting, settling } = usePanel();
  const [sharpness, setSharpness] = useState(() => Math.min(window.devicePixelRatio, 1.5));

  return (
    <div className="page" data-awake={awake} data-ready={ready}>
      <Catch>
        <Canvas
          shadows={{ type: PCFShadowMap }}
          dpr={sharpness}
          gl={{ antialias: false }}
          camera={{ fov: 35, near: 0.1, far: 40 }}
          onCreated={({ gl, scene, camera }) => {
            gl.toneMapping = NeutralToneMapping;
            gl.toneMappingExposure = 0.92;
            Object.assign(stage, { renderer: gl, scene, camera });
          }}
        >
          {/* A slow computer gets a slightly softer picture instead of a jerky one. */}
          <PerformanceMonitor bounds={() => [50, 60]} onDecline={() => setSharpness((now) => Math.max(0.75, now - 0.125))} />
          <Suspense fallback={null}>
            <Kitchen stage={stage} />
            <Bit stage={stage} />
            <Dishes stage={stage} />
            <Breakfast stage={stage} />
            <Hearing stage={stage} />
            <FollowCamera motion={stage.motion} view={stage.view} title={!awake} />
            <SmoothEdges />
            <Opening stage={stage} />
          </Suspense>
        </Canvas>
      </Catch>

      <header className="bar">
        {awake ? (
          <>
            <p className="touch"><b>Walk</b> tap the floor <b>Wipe</b> hold and drag</p>
            <p className="keys"><b>Walk</b> <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows</p>
            <p className="keys"><b>Jog</b> <kbd>Shift</kbd> <b>Hop</b> <kbd>Space</kbd></p>
            <p className="keys"><b>Go</b> click <b>Wipe</b> hold and drag <b>Look</b> right drag</p>
          </>
        ) : (
          <>
            <p><b>June's house</b></p>
            <p className="keys">Ten past ten</p>
            <p className="keys">A game about chores</p>
          </>
        )}
        <p className="switches">
          {awake && (
            <>
              <button type="button" onClick={stage.newMess}>New mess <kbd>R</kbd></button>
              <button type="button" aria-pressed={drawerOpen} onClick={stage.toggleDrawer}>
                Drawer <kbd>E</kbd>
              </button>
              <button type="button" aria-pressed={noting} aria-controls="today" onClick={stage.toggleNote}>
                Note <kbd>N</kbd>
              </button>
            </>
          )}
          <button type="button" aria-pressed={settling} aria-expanded={settling} aria-controls="settings" onClick={stage.toggleSettings}>
            Settings <kbd>Esc</kbd>
          </button>
        </p>
        <SettingsPanel stage={stage} />
      </header>

      <Title stage={stage} />

      <WipeHint stage={stage} />
      <DishHint stage={stage} />
      <CookHint stage={stage} />
      <DayNote stage={stage} />
      <ChoreNote stage={stage} />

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
