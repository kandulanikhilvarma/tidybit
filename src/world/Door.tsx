import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  BackSide,
  BoxGeometry,
  Color,
  Float32BufferAttribute,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  type BufferGeometry,
  type Group,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { usePanel, type Stage } from '../app/stage';
import { BEYOND, GAP, gapTo, WALL, type Door as Doorway } from '../game/house';
import type { Place } from '../game/places';
import type { Daylight } from './daylight';
import { useRooms } from './rooms';

/** DOOR_H in art/blender/kitchen.py. */
const HEIGHT = 2.05;
const WIDTH = GAP.to - GAP.from - 0.03;
const THICK = 0.042;
/** Metres from Bit at which a door swings open. */
const OPENS = 1.35;
const WIDE = 1.5;
/** Each door has the colour of the room it leads to. */
const COLOURS: Record<Place, string> = { kitchen: '#E3B65C', living: '#8C9C84', bathroom: '#4E86D8', laundry: '#C99B80', bedroom: '#A3B09A' };

function painted<T extends BufferGeometry>(shape: T, colour: string, x: number, y: number, z: number): BufferGeometry {
  const { count } = shape.getAttribute('position');
  const { r, g, b } = new Color(colour);
  shape.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
  const plain = shape.index ? shape.toNonIndexed() : shape;
  return plain.translate(x, y, z);
}

const leaves = new Map<Place, BufferGeometry>();
/** Two sunk panels in a frame and a brass knob on either side, hung on the edge at z = 0. */
function leafTo(place: Place): BufferGeometry {
  const made = leaves.get(place);
  if (made) return made;
  const colour = COLOURS[place];
  const sunk = `#${new Color(colour).multiplyScalar(0.8).getHexString()}`;
  const stile = 0.13;
  const bar = (y0: number, y1: number, z0: number, z1: number) =>
    painted(new RoundedBoxGeometry(THICK, y1 - y0, z1 - z0, 1, 0.005), colour, 0, (y0 + y1) / 2, (z0 + z1) / 2);
  const top = HEIGHT - 0.018;
  const leaf = mergeGeometries([
    bar(0.012, top, 0, stile), bar(0.012, top, WIDTH - stile, WIDTH),
    bar(0.012, 0.24, stile, WIDTH - stile), bar(0.86, 1.0, stile, WIDTH - stile), bar(top - 0.14, top, stile, WIDTH - stile),
    painted(new BoxGeometry(THICK * 0.4, top - 0.1, WIDTH - stile), sunk, 0, top / 2, WIDTH / 2),
    ...[-1, 1].map((side) => painted(new SphereGeometry(0.03, 10, 8), '#D9A441', side * (THICK / 2 + 0.03), 0.95, WIDTH - stile / 2)),
    painted(new BoxGeometry(THICK + 0.05, 0.016, 0.016), '#D9A441', 0, 0.95, WIDTH - stile / 2),
  ])!;
  leaves.set(place, leaf);
  return leaf;
}
const leafPaint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });

/** The bit of the next room that shows through the opening: floor, and light on the walls. Seen from inside only. */
const hall = (() => {
  const shape = new BoxGeometry(BEYOND, HEIGHT, GAP.to - GAP.from);
  const [ends, top, floor, sides] = ['#FFF6E4', '#D9C7A6', '#C99A62', '#EADABB'].map((colour) => new Color(colour).toArray());
  const faces = [ends, ends, top, floor, sides, sides] as [number, number, number][];
  shape.setAttribute('color', new Float32BufferAttribute(faces.flatMap((face) => [face, face, face, face].flat()), 3));
  shape.clearGroups();
  return shape;
})();
const hallPaint = new MeshBasicMaterial({ vertexColors: true, side: BackSide });
/**
 * The camera can look past the front end of a wall. From there the hall is wrapped in the colour that is all round the
 * house, so it cannot be seen. The face towards the room is left out: faces 0 and 1 of a box are its ends.
 */
const wraps = Object.fromEntries([-1, 1].map((side) => {
  const shape = new BoxGeometry(BEYOND + 0.02, HEIGHT + 0.02, GAP.to - GAP.from + 0.04);
  const corners = [...shape.index!.array];
  corners.splice(side < 0 ? 0 : 6, 6);
  shape.setIndex(corners);
  shape.clearGroups();
  return [side, shape];
}));
const wrapPaint = new MeshBasicMaterial({ toneMapped: false });

interface Props {
  stage: Stage;
  place: Place;
  door: Doorway;
  daylight: Daylight;
}

/** A door that opens as Bit comes near, once the room behind it is there, and shuts behind Bit. */
export function Door({ stage, place, door, daylight }: Props) {
  const leaf = useRef<Group>(null!);
  const behind = useRef<Group>(null!);
  const now = useRef({ angle: 0, open: false, here: false });
  const shape = useMemo(() => leafTo(door.to), [door]);
  hallPaint.color = daylight.baked;
  wrapPaint.color = daylight.around;

  useFrame((_, delta) => {
    const s = now.current;
    const here = usePanel.getState().place === place;
    const open = here && useRooms.getState()[door.to] === 'ready' && gapTo(door, stage.motion) < OPENS;
    // Bit has just come through it, or has gone.
    if (here !== s.here) s.angle = open ? WIDE : 0;
    else if (open !== s.open) stage.sounds.door(open);
    s.angle += ((open ? WIDE : 0) - s.angle) * (1 - Math.exp(-9 * Math.min(delta, 0.1)));
    Object.assign(s, { here, open });
    leaf.current.rotation.y = door.side * s.angle;
    behind.current.visible = s.angle > 0.01;
  });

  return (
    <>
      <group ref={leaf} position={[door.x + door.side * (WALL / 2), 0, GAP.from + 0.015]}>
        <mesh geometry={shape} material={leafPaint} receiveShadow />
      </group>
      <group ref={behind} position={[door.x + door.side * (WALL + BEYOND / 2), HEIGHT / 2, door.z]}>
        <mesh geometry={hall} material={hallPaint} />
        <mesh geometry={wraps[door.side]} material={wrapPaint} />
      </group>
      <mesh
        position={[door.x, HEIGHT / 2, door.z]}
        visible={false}
        onPointerMove={(event) => {
          event.stopPropagation();
          stage.pointer.target.copy(event.point);
        }}
        onPointerDown={(event) => {
          event.stopPropagation();
          if (event.button === 0) stage.goTo(door.to);
        }}
      >
        <boxGeometry args={[0.12, HEIGHT, GAP.to - GAP.from]} />
      </mesh>
    </>
  );
}
