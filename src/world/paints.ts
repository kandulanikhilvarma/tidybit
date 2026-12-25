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
  type Texture,
} from 'three';
import type { Daylight } from './daylight';
import palette from './kitchen-palette.json';

/** LIGHT_RANGE in kitchen.py, times pi because the bake stores light already spread over a matte surface. */
const LIGHT_SCALE = 1.6 * Math.PI;

function strip(pixel: (paint: (typeof palette)[number]) => number[]): DataTexture {
  const data = new Uint8Array(palette.flatMap((paint) => [...pixel(paint), 1].map((v) => Math.round(v * 255))));
  const texture = new DataTexture(data, palette.length, 1);
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

const colour = strip((paint) => new Color(paint.colour).convertLinearToSRGB().toArray());
colour.colorSpace = SRGBColorSpace;
const surface = strip((paint) => [0, paint.roughness, paint.metalness]);

/** The baked images already hold all the soft light, so the live soft light is switched off for the room. */
const BAKED_ONLY = `irradiance = vec3(0.0);\n${ShaderChunk.lights_fragment_maps.replace(
  'irradiance += getIBLIrradiance( geometryNormal );',
  '',
).replace('irradiance += lightMapIrradiance;', 'irradiance += lightMapIrradiance * bakedTint;')}`;

/** The light baked into a room, for its walls and floor and for what stands in it. */
export interface BakedLight {
  room: Texture;
  furniture: Texture;
}

/** The paints of one room. All rooms share the colours, and the time of day reaches each through `daylight`. */
export function createRoomPaints(light: BakedLight, daylight: Daylight) {
  const lit = <T extends MeshLambertMaterial | MeshStandardMaterial>(material: T, light: Texture): T => {
    light.flipY = false;
    light.channel = 1;
    light.colorSpace = SRGBColorSpace;
    light.needsUpdate = true;
    material.map = colour;
    material.lightMap = light;
    material.lightMapIntensity = LIGHT_SCALE;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.bakedTint = { value: daylight.baked };
      shader.fragmentShader = `uniform vec3 bakedTint;\n${shader.fragmentShader.replace('#include <lights_fragment_maps>', BAKED_ONLY)}`;
    };
    return material;
  };
  const outside = new MeshBasicMaterial({ map: colour });
  outside.color = daylight.outside;
  return {
    room: lit(new MeshLambertMaterial(), light.room),
    // Matte paints fill most of the screen and take the cheap material. Only metal and gloss pay for reflections.
    matte: lit(new MeshLambertMaterial(), light.furniture),
    shiny: lit(new MeshStandardMaterial({ roughnessMap: surface, metalnessMap: surface, roughness: 1, metalness: 1 }), light.furniture),
    outside,
  };
}

export type RoomPaints = ReturnType<typeof createRoomPaints>;

const isShiny = palette.map((paint) => paint.metalness > 0 || paint.roughness < 0.4);

/** Sorts the triangles so the matte ones draw with the first material and the shiny ones with the second. */
export function splitByShine(geometry: BufferGeometry): BufferGeometry {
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
