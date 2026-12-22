import { Environment, Grid, Lightformer, RoundedBox } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { DirectionalLight } from 'three';
import type { Stage } from '../app/stage';
import type { Box } from '../robot/motion';
import { Puffs } from './Puffs';

const HALF = 7;

const BLOCKS = [
  { x: 2.3, z: 1.5, w: 0.9, h: 0.45, d: 0.9, colour: '#C98F55' },
  { x: 2.45, z: 0.4, w: 0.6, h: 0.9, d: 0.6, colour: '#7F8F78' },
  { x: -2.4, z: 1.9, w: 1.7, h: 0.75, d: 0.6, colour: '#F4F1E8' },
  { x: -2.7, z: -1.6, w: 0.7, h: 1.5, d: 0.7, colour: '#1769E0' },
  { x: 1.6, z: -2.6, w: 1.3, h: 0.3, d: 0.8, colour: '#FF5A1F' },
] as const;

const WALLS: readonly Box[] = [
  { x: HALF + 1, z: 0, halfX: 1, halfZ: HALF + 2 },
  { x: -HALF - 1, z: 0, halfX: 1, halfZ: HALF + 2 },
  { x: 0, z: HALF + 1, halfX: HALF + 2, halfZ: 1 },
  { x: 0, z: -HALF - 1, halfX: HALF + 2, halfZ: 1 },
];

export const BENCH_BOXES: readonly Box[] = [
  ...BLOCKS.map(({ x, z, w, d }) => ({ x, z, halfX: w / 2, halfZ: d / 2 })),
  ...WALLS,
];

const SUN = [-2.2, 4.4, 3] as const;

/** A plain floor with things to walk round and reach for, used to judge how Bit moves. */
export function Workbench({ stage }: { stage: Stage }) {
  const sun = useRef<DirectionalLight>(null);

  useEffect(() => {
    const listeners = new AbortController();
    const drop = () => { stage.pointer.reaching = false; };
    window.addEventListener('pointerup', drop, { signal: listeners.signal });
    window.addEventListener('pointercancel', drop, { signal: listeners.signal });
    window.addEventListener('blur', drop, { signal: listeners.signal });
    return () => listeners.abort();
  }, [stage]);

  // The shadow area is small and follows Bit, which keeps its edge sharp.
  useFrame(() => {
    const light = sun.current;
    if (!light) return;
    const { x, z } = stage.motion;
    light.position.set(x + SUN[0], SUN[1], z + SUN[2]);
    light.target.position.set(x, 0, z);
    light.target.updateMatrixWorld();
  });

  const point = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    stage.pointer.target.copy(event.point);
  };
  const press = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return;
    point(event);
    stage.pointer.reaching = true;
  };

  return (
    <>
      <color attach="background" args={['#EFE4CF']} />
      <fog attach="fog" args={['#EFE4CF', 7, 16]} />
      <hemisphereLight args={['#FFF8EE', '#D8C3A2', 0.45]} />
      <directionalLight
        ref={sun}
        position={SUN}
        intensity={2.5}
        color="#FFF1DF"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.012}
        shadow-radius={5}
        shadow-camera-left={-3.6}
        shadow-camera-right={3.6}
        shadow-camera-top={3.6}
        shadow-camera-bottom={-3.6}
        shadow-camera-near={0.5}
        shadow-camera-far={11}
      />
      <Environment resolution={128} frames={1} environmentIntensity={0.62}>
        <color attach="background" args={['#C9BCA6']} />
        <Lightformer form="rect" intensity={3.2} color="#FFF4E2" position={[-3, 4, 4]} scale={[4, 3, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#DCE8FF" position={[4, 2, 2]} scale={[2, 4, 1]} />
        <Lightformer form="rect" intensity={1.6} color="#FFFFFF" position={[0, 6, 0]} scale={[5, 5, 1]} />
      </Environment>

      <group onPointerMove={point} onPointerDown={press}>
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial color="#E4D6BC" roughness={0.85} />
        </mesh>
        {BLOCKS.map(({ x, z, w, h, d, colour }) => (
          <RoundedBox
            key={`${x},${z}`}
            args={[w, h, d]}
            radius={0.05}
            smoothness={4}
            position={[x, h / 2 - 0.03, z]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={colour} roughness={0.55} />
          </RoundedBox>
        ))}
      </group>
      <Grid
        position-y={0.002}
        args={[HALF * 2, HALF * 2]}
        cellSize={0.5}
        cellThickness={0}
        sectionSize={1}
        sectionThickness={0.8}
        sectionColor="#C2AE8B"
        fadeDistance={16}
        raycast={() => null}
      />
      <Puffs />
    </>
  );
}
