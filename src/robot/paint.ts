import {
  Color,
  DataTexture,
  MeshPhysicalMaterial,
  NearestFilter,
  RedFormat,
  ShaderMaterial,
  SRGBColorSpace,
  type Texture,
} from 'three';
import { FACE_H, FACE_W } from './face';
import palette from './palette.json';

/** One pixel per paint. The model's first UV set points each face at its paint. */
function strip(pixel: (paint: (typeof palette)[number]) => [number, number, number]): DataTexture {
  const data = new Uint8Array(palette.flatMap((paint) => [...pixel(paint), 1].map((v) => Math.round(v * 255))));
  const texture = new DataTexture(data, palette.length, 1);
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** A single material for the whole robot, so each part costs one draw call. */
export function createPaint(shade: Texture): MeshPhysicalMaterial {
  const colour = strip(({ colour }) => {
    const { r, g, b } = new Color(colour).convertLinearToSRGB();
    return [r, g, b];
  });
  colour.colorSpace = SRGBColorSpace;
  const surface = strip((p) => [0, p.roughness, p.metalness]);
  shade.flipY = false;
  shade.channel = 1;

  return new MeshPhysicalMaterial({
    map: colour,
    roughnessMap: surface,
    metalnessMap: surface,
    roughness: 1,
    metalness: 1,
    clearcoat: 1,
    clearcoatMap: strip((p) => [p.coat, 0, 0]),
    clearcoatRoughness: 0.14,
    aoMap: shade,
    aoMapIntensity: 1.1,
  });
}

export function createFaceMaterial(dots: Uint8Array<ArrayBuffer>): ShaderMaterial {
  const grid = new DataTexture(dots, FACE_W, FACE_H, RedFormat);
  grid.unpackAlignment = 1;
  grid.magFilter = grid.minFilter = NearestFilter;
  grid.needsUpdate = true;
  return new ShaderMaterial({
    uniforms: { grid: { value: grid }, glow: { value: new Color('#FFE9C4') } },
    vertexShader: /* glsl */ `
      varying vec2 at;
      void main() {
        at = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D grid;
      uniform vec3 glow;
      varying vec2 at;
      void main() {
        vec2 cell = at * vec2(${FACE_W}.0, ${FACE_H}.0);
        float level = texture2D(grid, (floor(cell) + 0.5) / vec2(${FACE_W}.0, ${FACE_H}.0)).r;
        float d = length(fract(cell) - 0.5);
        float edge = max(fwidth(cell.x), 0.02);
        float dot = 1.0 - smoothstep(0.45 - edge, 0.45 + edge, d);
        gl_FragColor = vec4(glow, dot * (0.045 + level));
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
}
