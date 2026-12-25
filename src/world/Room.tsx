import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, type ReactNode } from 'react';
import { usePanel, type Stage } from '../app/stage';
import type { Dirt } from '../chores/dirt';
import { grimePaintOf } from '../chores/counters/Grime';
import { doorsOf, HOUSE } from '../game/house';
import type { Place } from '../game/places';
import { usePointing } from '../input/pointing';
import type { Daylight } from './daylight';
import { Door } from './Door';
import { createRoomPaints } from './paints';
import { FURNITURE, type RoomModel } from './rooms';

/** Things that are only there while Bit is in `place`. House.tsx keeps the pointer off the rest. */
export function InPlace({ place, children }: { place: Place; children: ReactNode }) {
  const here = usePanel((panel) => panel.place === place);
  return <group visible={here} userData={{ place }}>{children}</group>;
}

interface Props {
  stage: Stage;
  place: Place;
  model: RoomModel;
  daylight: Daylight;
  /** What makes the furniture dirty, in a room with something to wipe. */
  dirt?: Dirt;
  /** More that can be pointed at. */
  children?: ReactNode;
}

/** One room: what the bake made of it, its doors, and what catches the pointer. */
export function Room({ stage, place, model, daylight, dirt, children }: Props) {
  const { shapes, light } = model;
  const gl = useThree((three) => three.gl);
  const paints = useMemo(() => {
    const paints = createRoomPaints(light, daylight);
    if (dirt) grimePaintOf(dirt).show(paints.matte);
    return paints;
  }, [light, daylight, dirt]);
  useEffect(() => {
    // Sent to the graphics card while Bit is still next door.
    gl.initTexture(light.room);
    gl.initTexture(light.furniture);
    return () => Object.values(paints).forEach((paint) => paint.dispose());
  }, [gl, light, paints]);
  const { floor, thing } = usePointing(stage);
  const { halfWidth, halfDepth } = HOUSE[place];

  return (
    <InPlace place={place}>
      <mesh geometry={shapes.furniture} material={[paints.matte, paints.shiny]} castShadow receiveShadow />
      <mesh geometry={shapes.floor} material={paints.room} receiveShadow />
      <mesh geometry={shapes.walls} material={paints.room} receiveShadow />
      <mesh geometry={shapes.outside} material={paints.outside} />
      {doorsOf(place).map((door) => <Door key={door.to} stage={stage} place={place} door={door} daylight={daylight} />)}

      {/* Unseen simple shapes catch the pointer, which is far cheaper than testing every cup and tile. */}
      <mesh rotation-x={-Math.PI / 2} visible={false} {...floor}>
        <planeGeometry args={[halfWidth * 2, halfDepth * 2]} />
      </mesh>
      <group {...thing}>
        {children}
        {FURNITURE[place]!.map(({ x, z, halfX, halfZ, low, high }) => (
          <mesh key={`${x},${z},${low}`} position={[x, (low + high) / 2, z]} visible={false}>
            <boxGeometry args={[halfX * 2, high - low, halfZ * 2]} />
          </mesh>
        ))}
      </group>
    </InPlace>
  );
}
