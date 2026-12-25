import { PerformanceMonitor } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Suspense, useState } from 'react';
import { NeutralToneMapping, PCFShadowMap } from 'three';
import { FollowCamera } from '../camera/FollowCamera';
import { KITS } from '../chores/kits';
import { SmoothEdges } from '../camera/SmoothEdges';
import { Tour } from '../camera/Tour';
import { CARDS } from '../game/chores';
import { whenIs } from '../game/day';
import { Hearing } from '../audio/Hearing';
import { Bit } from '../robot/Bit';
import { ChoreNote } from '../ui/ChoreNote';
import { DayNote } from '../ui/DayNote';
import { DoorTag } from '../ui/DoorTag';
import { Evening } from '../ui/Evening';
import { Morning } from '../ui/Morning';
import { Notice } from '../ui/Notice';
import { SettingsPanel } from '../ui/SettingsPanel';
import { Title } from '../ui/Title';
import { House } from '../world/House';
import { InPlace } from '../world/Room';
import { Catch, Opening } from './Opening';
import { usePanel, type Stage } from './stage';

export function App({ stage }: { stage: Stage }) {
  const { awake, ready, place, crossing, time, save, drawerOpen, noting, settling } = usePanel();
  const [sharpness, setSharpness] = useState(() => Math.min(window.devicePixelRatio, 1.5));

  return (
    <div className="page" data-awake={awake} data-ready={ready} data-time={time}>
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
            <House stage={stage} />
            {KITS.map(({ id, Scene }) => <InPlace key={id} place={CARDS[id].place}><Scene stage={stage} /></InPlace>)}
            <Bit stage={stage} />
            <Hearing stage={stage} />
            {time === 'day' ? <FollowCamera motion={stage.motion} view={stage.view} title={!awake} /> : <Tour stage={stage} />}
            <SmoothEdges />
            <Opening stage={stage} />
          </Suspense>
        </Canvas>
      </Catch>
      <div className="cover" data-shut={crossing} />

      <header className="bar" inert={time !== 'day'}>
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
            <p className="keys">{whenIs(save)}</p>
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
        <Notice stage={stage} />
      </header>

      <Title stage={stage} />

      {KITS.filter(({ id }) => CARDS[id].place === place).map(({ id, Hint }) => <Hint key={id} stage={stage} />)}
      <DoorTag stage={stage} />
      <DayNote stage={stage} />
      <ChoreNote stage={stage} />
      <Evening stage={stage} />
      <Morning />
    </div>
  );
}
