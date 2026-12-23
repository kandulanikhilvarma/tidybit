import {
  BoxGeometry,
  BufferAttribute,
  CatmullRomCurve3,
  Color,
  DataTexture,
  IcosahedronGeometry,
  LatheGeometry,
  LinearFilter,
  MeshStandardMaterial,
  RedFormat,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RACK } from '../../world/worktop';
import { CELL, VISIBLE, type Dirt } from '../dirt';
import { RADIUS, type Shape } from './meals';

type Outline = readonly (readonly [number, number])[];

/** Half a cut through each dish, from the middle of the foot out to the rim and back in. Food lies at height 0 in the middle. */
const OUTLINES: Readonly<Record<Shape, Outline>> = {
  plate: [
    [0, -0.0091], [0.073, -0.0091], [0.0752, -0.0137], [0.0821, -0.0137], [0.0855, -0.008], [0.1049, 0.], [0.1334, 0.0103],
    [0.1368, 0.0131], [0.1351, 0.0165], [0.13, 0.0165], [0.1026, 0.0074], [0.0923, 0.004], [0.0844, 0.0009], [0.0752, 0], [0, 0],
  ],
  saucer: [
    [0, -0.008], [0.0524, -0.008], [0.0547, -0.0125], [0.0604, -0.0125], [0.0638, -0.0068], [0.0798, 0.], [0.1015, 0.0097],
    [0.1049, 0.0125], [0.1026, 0.0154], [0.098, 0.0148], [0.0787, 0.0068], [0.0684, 0.0028], [0.0593, 0], [0, 0],
  ],
  bowl: [
    [0, -0.008], [0.0365, -0.008], [0.0388, -0.0137], [0.0445, -0.0137], [0.0479, -0.0057], [0.0684, 0.0068], [0.0844, 0.0262], [0.0946, 0.0513],
    [0.0969, 0.0541], [0.0935, 0.0559], [0.0901, 0.0513], [0.0798, 0.0296], [0.0638, 0.0125], [0.0433, 0.0023], [0.0228, 0], [0, 0],
  ],
};

/** The height of the eating side at a distance from the middle. */
export function heightAt(shape: Shape, away: number): number {
  const outline = OUTLINES[shape];
  for (let i = outline.length - 1; i > 0; i--) {
    const [r0, y0] = outline[i]!;
    const [r1, y1] = outline[i - 1]!;
    if (r1 <= r0 && i < outline.length - 1) break;
    if (away <= r1) return y0 + ((y1 - y0) * (away - r0)) / (r1 - r0 || 1);
  }
  return Math.max(...outline.map(([, y]) => y));
}

export function createDishShape(shape: Shape): BufferGeometry {
  const lathe = new LatheGeometry(OUTLINES[shape].map(([r, y]) => new Vector2(r, y)), 56);
  lathe.deleteAttribute('uv');
  return lathe;
}

/** A glazed paint that shows what is stuck to the dish, a coloured band, and a gleam when it comes out clean. */
export function createDishPaint(dirt: Dirt, shape: Shape, band: string) {
  const stains = new DataTexture(dirt.stains, dirt.columns, dirt.rows);
  stains.colorSpace = SRGBColorSpace;
  const left = new DataTexture(dirt.left, dirt.columns, dirt.rows, RedFormat);
  left.unpackAlignment = 1;
  for (const texture of [stains, left]) {
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
  }
  const uniforms = {
    foodStains: { value: stains },
    foodLeft: { value: left },
    foodFrom: { value: dirt.x0 },
    foodSize: { value: dirt.columns * CELL },
    foodGlow: { value: 0 },
    bandColour: { value: new Color(band) },
    rim: { value: RADIUS[shape] },
    gleamAt: { value: -9 },
  };
  const material = new MeshStandardMaterial({ color: '#F6F1E6', roughness: 0.2 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFlat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlat = vec3(position.xz, normal.y);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFlat;
        uniform sampler2D foodStains;
        uniform sampler2D foodLeft;
        uniform float foodFrom;
        uniform float foodSize;
        uniform float foodGlow;
        uniform vec3 bandColour;
        uniform float rim;
        uniform float gleamAt;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float cover = 0.0;
        if (vFlat.z > 0.05) {
          float away = length(vFlat.xy) / rim;
          float blur = fwidth(away);
          float ring = smoothstep(0.885 - blur, 0.885, away) - smoothstep(0.95, 0.95 + blur, away);
          diffuseColor.rgb = mix(diffuseColor.rgb, bandColour, ring);
          vec2 spot = (vFlat.xy - foodFrom) / foodSize;
          vec4 stain = texture2D(foodStains, spot);
          cover = smoothstep(${VISIBLE.toFixed(2)}, ${(VISIBLE + 0.2).toFixed(2)}, texture2D(foodLeft, spot).r);
          diffuseColor.rgb = mix(diffuseColor.rgb, stain.rgb, stain.a * cover);
          totalEmissiveRadiance += vec3(1.0, 0.6, 0.15) * foodGlow * cover;
          float light = (vFlat.x + vFlat.y * 0.5 - gleamAt) / 0.022;
          totalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * 0.8 * exp(-light * light);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.75, cover);');
  };
  return { material, uniforms, left };
}

/** A few bubbles in a heap, about one unit wide. Heaps of these make all the foam. */
export function createSudsShape(detail = 1): BufferGeometry {
  const bubbles = [
    [0, 0.1, 0, 0.42], [0.38, 0.02, 0.1, 0.3], [-0.3, 0.04, 0.26, 0.32], [0.04, 0.02, -0.34, 0.31],
  ] as const;
  return mergeGeometries(bubbles.map(([x, y, z, r]) => new IcosahedronGeometry(r, detail).translate(x, y, z)));
}

export const WATER = 0.842;
/** The inside of the basin, from art/blender/kitchen.py. */
export const BASIN = { x0: -1.352, x1: -0.648, z0: -2.152, z1: -1.808 };

/** Foam on the dishwater: thick round the dishes, thinner under the tap. */
export function createBathFoam(): BufferGeometry {
  const heaps: BufferGeometry[] = [];
  const suds = createSudsShape(1);
  for (let i = 0; i < 62; i++) {
    const across = ((i * 0.618034) % 1) ** 1.35;
    const deep = (i * 0.754878) % 1;
    const size = 0.034 + 0.034 * ((i * 0.569840) % 1) * (1.2 - across);
    const margin = size * 0.55;
    heaps.push(suds.clone().rotateY(i * 1.7).scale(size, size * 0.7, size).translate(
      BASIN.x0 + margin + across * (BASIN.x1 - BASIN.x0 - margin * 2),
      WATER,
      BASIN.z0 + margin + deep * (BASIN.z1 - BASIN.z0 - margin * 2),
    ));
  }
  return mergeGeometries(heaps);
}

/** A brass wire rack on a drip tray, with a gap between two hoops for every dish. */
export function createRackShape(): { wires: BufferGeometry; tray: BufferGeometry } {
  const { x, z, halfX, halfZ } = RACK;
  const wire = (points: [number, number, number][], closed: boolean, thick: number, steps: number) =>
    new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p)), closed, 'catmullrom', 0.3), steps, thick, 6, closed);
  const loop = (y: number, inset: number) => {
    const a = halfX - inset;
    const b = halfZ - inset;
    const c = 0.02;
    return wire([
      [-a + c, y, -b], [a - c, y, -b], [a, y, -b + c], [a, y, b - c], [a - c, y, b], [-a + c, y, b], [-a, y, b - c], [-a, y, -b + c],
    ], true, 0.0032, 64);
  };
  const parts = [loop(0.026, 0.012), loop(0.062, 0.006)];
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) parts.push(wire([[end * (halfX - 0.02), 0.01, side * (halfZ - 0.012)], [end * (halfX - 0.02), 0.062, side * (halfZ - 0.006)]], false, 0.0032, 2));
  }
  for (let i = 0; i <= 5; i++) {
    const at = -0.149 + i * 0.062;
    parts.push(wire([
      [at, 0.026, -halfZ + 0.012], [at, 0.024, -0.075], [at, 0.07, -0.066], [at, 0.105, -0.035], [at, 0.112, 0],
      [at, 0.105, 0.035], [at, 0.07, 0.066], [at, 0.024, 0.075], [at, 0.026, halfZ - 0.012],
    ], false, 0.0026, 36));
  }
  const wires = mergeGeometries(parts).translate(x, 0.9, z);
  const tray = new RoundedBoxGeometry(halfX * 2, 0.012, halfZ * 2, 3, 0.005).translate(x, 0.906, z);
  return { wires, tray };
}

export const SPONGE_THICK = 0.032;

/** Yellow with a green scouring side. It lies flat, with the scouring side down. */
export function createSpongeShape(): BufferGeometry {
  const paint = (shape: BufferGeometry, colour: string) => {
    const { count } = shape.getAttribute('position');
    const shade = new Color(colour).toArray();
    shape.setAttribute('color', new BufferAttribute(new Float32Array(count * 3).map((_, i) => shade[i % 3]!), 3));
    shape.deleteAttribute('uv');
    return shape.index ? shape.toNonIndexed() : shape;
  };
  return mergeGeometries([
    paint(new RoundedBoxGeometry(0.112, 0.024, 0.076, 3, 0.007).translate(0, 0.02, 0), '#F0C46A'),
    paint(new BoxGeometry(0.108, 0.009, 0.072).translate(0, 0.0045, 0), '#4F7A55'),
  ]);
}
