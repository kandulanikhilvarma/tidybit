import { BufferAttribute, BufferGeometry, Color, MeshStandardMaterial, NormalBlending, ShaderMaterial, Vector2, Vector3 } from 'three';

const NOISE = `
  float grain(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float cloud(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), f.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + vec2(1.0, 1.0)), f.x), f.y);
  }`;

/** Browns a pancake, side by side, and blows bubbles in the raw side. */
export function createPancakePaint(seed: number) {
  const uniforms = {
    /** How well done the under side and the upper side are, 1 is golden. */
    done: { value: new Vector2() },
    bubbles: { value: 0 },
    /** Lights up a little when it is time to turn it over. */
    ready: { value: 0 },
    seed: { value: seed * 17.3 },
  };
  const material = new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.62 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCake;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCake = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCake;
        uniform vec2 done;
        uniform float bubbles;
        uniform float ready;
        uniform float seed;
        ${NOISE}
        vec3 browned(float heat) {
          vec3 raw = vec3(0.90, 0.72, 0.36);
          vec3 pale = vec3(0.86, 0.58, 0.22);
          vec3 golden = vec3(0.62, 0.27, 0.055);
          vec3 burnt = vec3(0.045, 0.02, 0.012);
          vec3 colour = mix(raw, pale, smoothstep(0.1, 0.6, heat));
          colour = mix(colour, golden, smoothstep(0.55, 1.05, heat));
          return mix(colour, burnt, smoothstep(1.45, 2.15, heat));
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float away = length(vCake.xz);
        float mottled = cloud(vCake.xz * 5.0 + seed) * 0.6 + cloud(vCake.xz * 13.0 - seed) * 0.4;
        float upper = step(0.0, vCake.y);
        float side = smoothstep(0.88, 0.99, away);
        float heat = mix(done.x, done.y, upper);
        // The rim stays light, and shows how far the under side has got.
        float face = heat * (0.72 + 0.5 * mottled) * (1.0 - 0.3 * smoothstep(0.72, 0.9, away));
        float edge = mix(done.x, done.y, smoothstep(-0.12, 0.12, vCake.y)) * (0.3 + abs(vCake.y) * 1.1);
        diffuseColor.rgb = browned(mix(face, edge, side));
        // Bubbles come up through the raw side, from the rim inwards, and leave little holes.
        vec2 cell = vCake.xz * 8.5 + seed;
        vec2 home = floor(cell);
        float born = grain(home + 3.7);
        vec2 middle = home + 0.3 + 0.4 * vec2(grain(home), grain(home + 9.1));
        float hole = 1.0 - smoothstep(0.1 + born * 0.12, 0.17 + born * 0.14, length(cell - middle));
        hole *= upper * (1.0 - side) * smoothstep(born * 0.85, born * 0.85 + 0.15, bubbles * (0.75 + away * 0.4));
        diffuseColor.rgb *= 1.0 - hole * 0.34;
        float wet = upper * (1.0 - smoothstep(0.3, 0.95, bubbles)) * (1.0 - smoothstep(0.0, 0.3, done.y));
        totalEmissiveRadiance += vec3(1.0, 0.55, 0.12) * ready * (0.25 + side * 0.5);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, wet);');
  };
  return { material, uniforms };
}

/** Eggs, flour and milk that turn into batter as the whisk goes round. */
export function createBatterPaint() {
  const uniforms = { mixed: { value: 0 }, swirl: { value: 0 }, eggs: { value: 0 } };
  const material = new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.28 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBatter;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBatter = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vBatter;
        uniform float mixed;
        uniform float swirl;
        uniform float eggs;
        ${NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float away = length(vBatter);
        // The middle has gone round further than the edge, and that winds the streaks up.
        float turn = swirl * (0.75 - 0.6 * away) * 0.45;
        vec2 wound = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * vBatter;
        float streak = smoothstep(0.35, 0.7, cloud(wound * vec2(3.0, 5.0) + 4.0) * 0.7 + cloud(wound * 11.0) * 0.3);
        vec3 milk = vec3(0.93, 0.90, 0.80);
        vec3 egg = vec3(0.90, 0.55, 0.10);
        vec3 batter = vec3(0.90, 0.72, 0.36);
        vec3 streaky = mix(milk, egg, streak * smoothstep(0.02, 0.25, mixed) * 0.75 * eggs);
        diffuseColor.rgb = mix(streaky, batter, smoothstep(0.35, 1.0, mixed));
        // Ripples stay behind the whisk.
        float ripple = sin(away * 34.0 - turn * 6.0 + cloud(wound * 4.0) * 5.0);
        diffuseColor.rgb *= 1.0 + ripple * 0.035 * smoothstep(0.1, 0.5, mixed);`);
  };
  return { material, uniforms };
}

const PUFFS = 14;

/** Steam that turns to smoke. All of it is one set of points, moved on the graphics card. */
export function createSteam() {
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(PUFFS * 3).map((_, i) => (i % 3 ? (i % 3 === 1 ? 0 : ((i * 0.7549) % 1)) : Math.floor(i / 3) / PUFFS)), 3));
  const uniforms = {
    time: { value: 0 },
    amount: { value: 0 },
    smoke: { value: 0 },
    from: { value: new Vector3() },
    high: { value: 900 },
    steamColour: { value: new Color('#FFFFFF') },
    smokeColour: { value: new Color('#5B5652') },
  };
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    vertexShader: `
      uniform float time; uniform vec3 from; uniform float high;
      varying float vLife;
      void main() {
        float life = fract(time * (0.32 + position.z * 0.16) + position.x);
        vLife = life;
        float angle = position.x * 40.0;
        vec3 at = from + vec3(cos(angle) * 0.055, 0.0, sin(angle) * 0.055);
        at += vec3(sin(time * 1.3 + angle) * 0.03 * life, life * (0.2 + position.z * 0.12), cos(time + angle) * 0.02 * life);
        vec4 seen = viewMatrix * vec4(at, 1.0);
        gl_Position = projectionMatrix * seen;
        gl_PointSize = high * (0.03 + life * 0.07) * projectionMatrix[1][1] / -seen.z * 0.5;
      }`,
    fragmentShader: `
      uniform float amount; uniform float smoke; uniform vec3 steamColour; uniform vec3 smokeColour;
      varying float vLife;
      void main() {
        float soft = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
        float fade = smoothstep(0.0, 0.2, vLife) * (1.0 - vLife);
        gl_FragColor = vec4(mix(steamColour, smokeColour, smoke), soft * fade * amount * (0.16 + smoke * 0.34));
        #include <colorspace_fragment>
      }`,
  });
  return { shape, material, uniforms };
}
