import { Environment, Lightformer, useGLTF, useTexture } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  Color,
  DataTexture,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  NearestFilter,
  ShaderChunk,
  SRGBColorSpace,
  type BufferGeometry,
  type DirectionalLight,
  type Mesh,
  type Texture,
} from 'three';
import { usePanel, type Stage } from '../app/stage';
import type { Dirt } from '../chores/dirt';
import { grimePaintOf } from '../chores/counters/Grime';
import { usePointing } from '../input/pointing';
import type { Box } from '../robot/motion';
import { createDaylight, daylightAt } from './daylight';
import furniture from './kitchen-boxes.json';
import palette from './kitchen-palette.json';
import { Puffs } from './Puffs';

const MODEL = '/assets/kitchen.glb';
const ROOM_LIGHT = '/assets/kitchen-room-light.webp';
const FURNITURE_LIGHT = '/assets/kitchen-furniture-light.webp';
useGLTF.preload(MODEL);
useTexture.preload([ROOM_LIGHT, FURNITURE_LIGHT]);

export const HALF_WIDTH = 3;
export const HALF_DEPTH = 2.3;

/** What Bit cannot walk through: furniture, and the four sides of the room. */
export const KITCHEN_BOXES: readonly Box[] = [
  ...furniture.filter((box) => box.solid),
  { x: HALF_WIDTH + 1, z: 0, halfX: 1, halfZ: HALF_DEPTH + 2 },
  { x: -HALF_WIDTH - 1, z: 0, halfX: 1, halfZ: HALF_DEPTH + 2 },
  { x: 0, z: HALF_DEPTH + 1, halfX: HALF_WIDTH + 2, halfZ: 1 },
  { x: 0, z: -HALF_DEPTH - 1, halfX: HALF_WIDTH + 2, halfZ: 1 },
];

/** Same direction as SUN in art/blender/kitchen.py, so live and baked light agree. */
const SUN = [-3.3, 6.6, 4.5] as const;
/** LIGHT_RANGE in kitchen.py, times pi because the bake stores light already spread over a matte surface. */
const LIGHT_SCALE = 1.6 * Math.PI;

function strip(pixel: (paint: (typeof palette)[number]) => number[]): DataTexture {
  const data = new Uint8Array(palette.flatMap((paint) => [...pixel(paint), 1].map((v) => Math.round(v * 255))));
  const texture = new DataTexture(data, palette.length, 1);
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The baked images already hold all the soft light, so the live soft light is switched off for the room. */
const BAKED_ONLY = `irradiance = vec3(0.0);\n${ShaderChunk.lights_fragment_maps.replace(
  'irradiance += getIBLIrradiance( geometryNormal );',
  '',
).replace('irradiance += lightMapIrradiance;', 'irradiance += lightMapIrradiance * bakedTint;')}`;

/** Seconds the light takes to get most of the way to a new time of day. */
const LIGHT_TURNS = 2.5;

function createRoomPaints(roomLight: Texture, furnitureLight: Texture, dirt: Dirt, bakedTint: Color) {
  const colour = strip((paint) => new Color(paint.colour).convertLinearToSRGB().toArray());
  colour.colorSpace = SRGBColorSpace;
  const surface = strip((paint) => [0, paint.roughness, paint.metalness]);

  const lit = <T extends MeshLambertMaterial | MeshStandardMaterial>(material: T, light: Texture): T => {
    light.flipY = false;
    light.channel = 1;
    light.colorSpace = SRGBColorSpace;
    light.needsUpdate = true;
    material.map = colour;
    material.lightMap = light;
    material.lightMapIntensity = LIGHT_SCALE;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.bakedTint = { value: bakedTint };
      shader.fragmentShader = `uniform vec3 bakedTint;\n${shader.fragmentShader.replace('#include <lights_fragment_maps>', BAKED_ONLY)}`;
    };
    return material;
  };
  // Matte paints fill most of the screen and take the cheap material. Only metal and gloss pay for reflections.
  const shiny = new MeshStandardMaterial({ roughnessMap: surface, metalnessMap: surface, roughness: 1, metalness: 1 });
  const matte = lit(new MeshLambertMaterial(), furnitureLight);
  grimePaintOf(dirt).show(matte);
  return {
    room: lit(new MeshLambertMaterial(), roomLight),
    furniture: [matte, lit(shiny, furnitureLight)],
    outside: new MeshBasicMaterial({ map: colour }),
  };
}

const isShiny = palette.map((paint) => paint.metalness > 0 || paint.roughness < 0.4);

/** Sorts the triangles so the matte ones draw with the first material and the shiny ones with the second. */
function splitByShine(geometry: BufferGeometry): BufferGeometry {
  if (geometry.groups.length) return geometry;
  const paintAt = geometry.getAttribute('uv');
  const corners = geometry.getIndex()!.array;
  const matte: number[] = [];
  const shiny: number[] = [];
  for (let i = 0; i < corners.length; i += 3) {
    const paint = Math.floor(paintAt.getX(corners[i]!) * palette.length);
    (isShiny[paint] ? shiny : matte).push(corners[i]!, corners[i + 1]!, corners[i + 2]!);
  }
  geometry.setIndex([...matte, ...shiny]);
  geometry.addGroup(0, matte.length, 0);
  geometry.addGroup(matte.length, shiny.length, 1);
  return geometry;
}

export function Kitchen({ stage }: { stage: Stage }) {
  const { nodes } = useGLTF(MODEL);
  const light = useTexture({ room: ROOM_LIGHT, furniture: FURNITURE_LIGHT });
  const dirt = stage.things.counters;
  const daylight = useMemo(createDaylight, []);
  const paints = useMemo(
    () => createRoomPaints(light.room, light.furniture, dirt, daylight.baked),
    [light.room, light.furniture, dirt, daylight],
  );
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
    paints.outside.color.copy(daylight.outside);
    (scene.background as Color).copy(daylight.around);
    scene.environmentIntensity = daylight.gloss;
  });
  const { floor, thing } = usePointing(stage);
  const shape = (name: string) => (nodes[name] as Mesh).geometry;
  const pieces = useMemo(() => splitByShine((nodes.furniture as Mesh).geometry), [nodes]);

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

      <mesh geometry={pieces} material={paints.furniture} castShadow receiveShadow />
      <mesh geometry={shape('floor')} material={paints.room} receiveShadow />
      <mesh geometry={shape('walls')} material={paints.room} receiveShadow />
      <mesh geometry={shape('outside')} material={paints.outside} />

      {/* Unseen simple shapes catch the pointer, which is far cheaper than testing every cup and tile. */}
      <mesh rotation-x={-Math.PI / 2} visible={false} {...floor}>
        <planeGeometry args={[HALF_WIDTH * 2, HALF_DEPTH * 2]} />
      </mesh>
      <group {...thing}>
        {/* June's notes on the fridge. Bit walks up to them as to anything else. */}
        <mesh position={[-2.64, 0.95, -1.54]} visible={false} onPointerDown={() => usePanel.setState({ noting: usePanel.getState().awake })}>
          <boxGeometry args={[0.38, 0.34, 0.06]} />
        </mesh>
        {furniture.map(({ x, z, halfX, halfZ, low, high }) => (
          <mesh key={`${x},${z},${low}`} position={[x, (low + high) / 2, z]} visible={false}>
            <boxGeometry args={[halfX * 2, high - low, halfZ * 2]} />
          </mesh>
        ))}
      </group>
      <Puffs />
    </>
  );
}
