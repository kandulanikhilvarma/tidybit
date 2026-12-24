import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  BufferAttribute,
  Color,
  DataTexture,
  LinearFilter,
  RedFormat,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  type Material,
  type Mesh,
} from 'three';
import { usePanel, type Stage } from '../../app/stage';
import { READ_TIME, showProgress, useProgress } from '../../ui/progress';
import { countWipe, MOSTLY } from './rules';
import { CELL, VISIBLE, type Dirt } from '../dirt';
import { WORKTOP_HEIGHT } from '../../world/worktop';

/** The cloth is round, so what it covers is what it cleans. A practised hand spreads it wider. */
export const CLOTH_RADIUS = 0.08;
/** Further than this in one frame means the cloth changed hands, not that it slid. */
const LONGEST_SLIDE = 0.4;

/**
 * Lets a worktop paint show grime. It is mixed into the wood's own colour instead of lying on top as a
 * second surface, so it takes the same light and shadow, stops at the basin, and costs no extra drawing.
 */
function createGrimePaint(dirt: Dirt) {
  const stains = new DataTexture(dirt.stains, dirt.columns, dirt.rows);
  stains.colorSpace = SRGBColorSpace;
  const left = new DataTexture(dirt.left, dirt.columns, dirt.rows, RedFormat);
  left.unpackAlignment = 1;
  for (const texture of [stains, left]) {
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
  }
  const uniforms = {
    grimeStains: { value: stains },
    grimeLeft: { value: left },
    grimeFrom: { value: new Vector2(dirt.x0, dirt.z0) },
    grimeSize: { value: new Vector2(dirt.columns * CELL, dirt.rows * CELL) },
    /** Makes the last scraps glow, so nobody has to hunt for them. */
    grimeGlow: { value: 0 },
    /** Where the band of light is that runs along a finished worktop. */
    gleamAt: { value: -99 },
  };

  function show(material: Material) {
    const before = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vSpot;
          uniform sampler2D grimeStains;
          uniform sampler2D grimeLeft;
          uniform vec2 grimeFrom;
          uniform vec2 grimeSize;
          uniform float grimeGlow;
          uniform float gleamAt;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          if (abs(vSpot.y - ${WORKTOP_HEIGHT.toFixed(3)}) < 0.0015) {
            vec2 spot = (vSpot.xz - grimeFrom) / grimeSize;
            if (spot.x > 0.0 && spot.x < 1.0 && spot.y > 0.0 && spot.y < 1.0) {
              vec4 stain = texture2D(grimeStains, spot);
              float cover = smoothstep(${VISIBLE.toFixed(2)}, ${(VISIBLE + 0.2).toFixed(2)}, texture2D(grimeLeft, spot).r);
              diffuseColor.rgb = mix(diffuseColor.rgb, stain.rgb, stain.a * cover);
              totalEmissiveRadiance += vec3(1.0, 0.72, 0.25) * grimeGlow * cover;
            }
            float band = (vSpot.x + vSpot.z * 0.5 - gleamAt) / 0.16;
            totalEmissiveRadiance += vec3(1.0, 0.95, 0.85) * 0.75 * exp(-band * band);
          }`);
    };
  }
  return { uniforms, left, show };
}

const paints = new WeakMap<Dirt, ReturnType<typeof createGrimePaint>>();

/** The kitchen shows this paint on its worktops and the chore changes it, so both ask for the same one. */
export function grimePaintOf(dirt: Dirt) {
  const paint = paints.get(dirt) ?? createGrimePaint(dirt);
  paints.set(dirt, paint);
  return paint;
}

/** A bunched tea towel: flat underneath, creased on top, with the kitchen's blue stripes. */
function createClothShape(): SphereGeometry {
  const shape = new SphereGeometry(1, 40, 14);
  const spots = shape.getAttribute('position');
  const colours = new Float32Array(spots.count * 3);
  const linen = new Color('#F4EFE2');
  const blue = new Color('#1769E0');
  for (let i = 0; i < spots.count; i++) {
    const x = spots.getX(i);
    const y = spots.getY(i);
    const z = spots.getZ(i);
    const angle = Math.atan2(z, x);
    const rim = 1 + 0.07 * Math.sin(angle * 5 + 1) + 0.05 * Math.sin(angle * 9);
    const crease = 1 + 0.28 * Math.sin(x * 7 + z * 4) * Math.sin(z * 6 - x * 2);
    spots.setXYZ(i, x * rim * CLOTH_RADIUS, (y > 0 ? y * crease * 0.026 : y * 0.006), z * rim * CLOTH_RADIUS);
    const striped = Math.abs(Math.abs(x) - 0.62) < 0.1;
    (striped ? blue : linen).toArray(colours, i * 3);
  }
  shape.setAttribute('color', new BufferAttribute(colours, 3));
  shape.computeVertexNormals();
  return shape;
}

/** Rubs the grime off wherever the cloth in Bit's hand goes, and draws the cloth. */
export function Grime({ stage }: { stage: Stage }) {
  const mesh = useRef<Mesh>(null);
  const shape = useMemo(createClothShape, []);
  const s = useMemo(() => ({ x: 0, z: 0, down: false, size: 0, turn: 0, speed: 0, shown: -1, finished: 99, glow: 0 }), []);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.1);
    const { cloth, sounds } = stage;
    const { counters } = stage.runs;
    const dirt = stage.things.counters;
    const paint = grimePaintOf(dirt);
    const { uniforms } = paint;
    const spread = stage.ease('wipe');

    const slide = Math.hypot(cloth.x - s.x, cloth.z - s.z);
    const rubbing = cloth.down && s.down && slide < LONGEST_SLIDE;
    if (rubbing) {
      const cleaned = dirt.wipe(s.x, s.z, cloth.x, cloth.z, CLOTH_RADIUS * spread);
      if (cleaned > 0 && stage.errand) countWipe(counters.work, stage.errand);
      const drift = Math.sin(Math.atan2(cloth.x - s.x, cloth.z - s.z) - s.turn);
      s.turn += drift * Math.min(slide * 5, 0.4);
    }
    s.speed += ((rubbing ? slide / Math.max(dt, 0.001) : 0) - s.speed) * (1 - Math.exp(-18 * dt));
    Object.assign(s, { x: cloth.x, z: cloth.z, down: cloth.down });

    const clean = dirt.cleanFraction();
    counters.work.clean = clean;
    const earned = counters.check();
    if (counters.over && clean < 1) {
      dirt.clear();
      s.finished = 0;
      stage.errand = null;
      // A button still held down must not start the next job.
      stage.pointer.held = false;
      stage.react = 'delighted';
    }
    // Bit cheers first when the job is finished, then the stars ring.
    if (earned.length > 0 && usePanel.getState().stars) sounds.stars(counters.stars - earned.length, counters.stars, counters.over ? 0.55 : 0);
    sounds.wipe(s.speed, clean);
    if (s.shown !== dirt.version) {
      s.shown = dirt.version;
      paint.left.needsUpdate = true;
    }
    s.finished += dt;
    const { work } = stage.view;
    const reading = counters.over && s.finished < READ_TIME && useProgress.getState().job === 'counters';
    // Never says 100 while something is still there.
    const says = counters.over ? 'All clean' : `${Math.floor(dirt.cleanFraction() * 100)}% clean`;
    showProgress('counters', counters, work ? !work.close : reading, says);

    uniforms.gleamAt.value = s.finished < 2 ? -4 + s.finished * 4.5 : -99;
    const wanted = clean > MOSTLY && clean < 1 ? 1 : 0;
    s.glow += (wanted - s.glow) * (1 - Math.exp(-3 * dt));
    uniforms.grimeGlow.value = s.glow * (0.22 + 0.16 * Math.sin(clock.elapsedTime * 4));

    s.size += ((cloth.held ? 1 : 0) - s.size) * (1 - Math.exp(-20 * dt));
    if (!mesh.current) return;
    mesh.current.visible = s.size > 0.02;
    mesh.current.position.set(cloth.x, cloth.y, cloth.z);
    mesh.current.rotation.y = s.turn;
    const squash = Math.min(s.speed * 0.06, 0.12);
    mesh.current.scale.set(s.size * spread * (1 - squash * 0.5), s.size, s.size * spread * (1 + squash * 0.5));
  });

  return (
    <mesh ref={mesh} name="cloth" geometry={shape} castShadow receiveShadow visible={false}>
      <meshStandardMaterial vertexColors roughness={0.95} />
    </mesh>
  );
}
