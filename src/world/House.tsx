import { Environment, Lightformer } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Color, DirectionalLight, Object3D } from 'three';
import { usePanel, type Stage } from '../app/stage';
import { HOME_PLACE } from '../game/house';
import { PLACES } from '../game/places';
import { createDaylight, daylightAt, type Daylight } from './daylight';
import { Doorman } from './Doorman';
import { Kitchen } from './Kitchen';
import { Puffs } from './Puffs';
import { Room } from './Room';
import { loadedRoom, useRooms } from './rooms';

/** Same direction as SUN in art/blender/kitchen.py, so live and baked light agree. */
const SUN = [-3.3, 6.6, 4.5] as const;
/** Seconds the light takes to get most of the way to a new time of day. */
const LIGHT_TURNS = 2.5;

/** The light all rooms share. There is one sun, because a second one would make every paint set itself up again. */
function Light({ stage, daylight }: { stage: Stage; daylight: Daylight }) {
  const sun = useRef<DirectionalLight>(null!);
  const shown = useRef<number | null>(null);
  useFrame(({ scene }, delta) => {
    // Behind the curtain, and when the page opens, the light is there at once.
    const { time } = usePanel.getState();
    const slowly = shown.current !== null && time !== 'dusk' && time !== 'dawn';
    const now = shown.current ?? stage.minutes;
    shown.current = slowly ? now + (stage.minutes - now) * (1 - Math.exp(-Math.min(delta, 0.1) / LIGHT_TURNS)) : stage.minutes;
    daylightAt(shown.current, daylight);
    sun.current.color.copy(daylight.sun);
    sun.current.intensity = daylight.sunlight;
    (scene.background as Color).copy(daylight.around);
    scene.environmentIntensity = daylight.gloss;
  });

  return (
    <>
      <color attach="background" args={['#EFE4CF']} />
      <hemisphereLight args={['#FFF8EE', '#D8C3A2', 0.45]} />
      <directionalLight
        ref={sun}
        position={SUN}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.014}
        shadow-radius={4}
        shadow-camera-left={-3.9}
        shadow-camera-right={3.9}
        shadow-camera-top={3.6}
        shadow-camera-bottom={-3.1}
        shadow-camera-near={2}
        shadow-camera-far={13}
      />
      <Environment resolution={128} frames={1}>
        <color attach="background" args={['#C9BCA6']} />
        <Lightformer form="rect" intensity={3.2} color="#FFF4E2" position={[-3, 4, 4]} scale={[4, 3, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#DCE8FF" position={[4, 2, 2]} scale={[2, 4, 1]} />
        <Lightformer form="rect" intensity={1.6} color="#FFFFFF" position={[0, 6, 0]} scale={[5, 5, 1]} />
      </Environment>
    </>
  );
}

/** Three.js also finds things that are not drawn, so what belongs to a room Bit is not in is left out here. */
function isAway(thing: Object3D | null): boolean {
  if (!thing) return false;
  const { place } = thing.userData;
  return place ? place !== usePanel.getState().place : isAway(thing.parent);
}

/** All rooms that are loaded, one of them showing. */
export function House({ stage }: { stage: Stage }) {
  const daylight = useMemo(createDaylight, []);
  const rooms = useRooms();
  const setEvents = useThree((three) => three.setEvents);
  useEffect(() => setEvents({ filter: (hits) => hits.filter(({ object }) => !isAway(object)) }), [setEvents]);

  return (
    <>
      <Light stage={stage} daylight={daylight} />
      <Kitchen stage={stage} daylight={daylight} />
      {PLACES.filter((place) => place !== HOME_PLACE && rooms[place] === 'ready').map((place) => (
        <Room key={place} stage={stage} place={place} model={loadedRoom(place)} daylight={daylight} />
      ))}
      <Doorman stage={stage} />
      <Puffs />
    </>
  );
}
