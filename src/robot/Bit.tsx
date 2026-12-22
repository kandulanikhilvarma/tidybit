import { useGLTF, useTexture } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import { Euler, Group, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import type { Stage } from '../app/stage';
import { puff } from '../world/Puffs';
import { drawFace, FACE_H, FACE_W, type Mood } from './face';
import { createGait, stepGait, type Side } from './gait';
import { solveLimb } from './limbs';
import { angleDelta, pushOut, stepMotion } from './motion';
import { createFaceMaterial, createPaint } from './paint';
import { idleAct, moodStance, walkStance, type Point, type Stance } from './pose';
import { spring, stepSpring, type Spring } from './spring';

const MODEL = '/assets/bit.glb';
const SHADE = '/assets/bit-ao.webp';
useGLTF.preload(MODEL);
useTexture.preload(SHADE);

const WAIST = 0.36;
const RADIUS = 0.34;
const ARM_STRETCH = 1.7;
const LEG_STRETCH = 1.7;
const PALM = 0.11;
const DRAWER_OUT = 0.17;

const SIDES: readonly Side[] = ['left', 'right'];
const FINGERS = ['finger1', 'finger2', 'finger3'] as const;
const DOWN = new Vector3(0, -1, 0);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface Sizes {
  upperArm: number;
  foreArm: number;
  thigh: number;
  shin: number;
  ankle: number;
}

type HandSprings = readonly [Spring, Spring, Spring];

function assemble(scene: Object3D, shade: Parameters<typeof createPaint>[0]) {
  const rig = new Group();
  const parts = new Map<string, Object3D>();
  const paint = createPaint(shade);
  const dots = new Uint8Array(FACE_W * FACE_H);
  const faceMaterial = createFaceMaterial(dots);

  scene.traverse((part) => {
    parts.set(part.name, part);
    if (!(part instanceof Mesh)) return;
    part.material = part.name === 'face' ? faceMaterial : paint;
    part.castShadow = part.receiveShadow = part.name !== 'face';
    part.frustumCulled = false;
  });
  const get = (name: string): Object3D => {
    const part = parts.get(name);
    if (!part) throw new Error(`bit.glb has no part named ${name}`);
    return part;
  };

  const limbs = (letter: 'L' | 'R') => ({
    shoulder: get('shoulder' + letter),
    upperArm: get('upperArm' + letter),
    upperTube: get('upperTube' + letter),
    foreArm: get('foreArm' + letter),
    foreTube: get('foreTube' + letter),
    hand: get('hand' + letter),
    fingers: FINGERS.map((name) => {
      const part = get(name + letter);
      return { part, rest: part.quaternion.clone() };
    }),
    hip: get('hip' + letter),
    thigh: get('thigh' + letter),
    shin: get('shin' + letter),
    boot: get('boot' + letter),
  });
  const built = {
    body: get('body'),
    handle: get('handle'),
    drawer: get('drawer'),
    left: limbs('L'),
    right: limbs('R'),
  };
  rig.add(scene);
  return {
    ...built,
    rig,
    dots,
    grid: faceMaterial.uniforms.grid!.value as { needsUpdate: boolean },
    sizes: built.body.userData as Sizes,
    drawerHome: built.drawer.position.z,
  };
}

const hand = (x: number): HandSprings => [spring(x), spring(0.04), spring(0.05)];

function createState() {
  return {
    gait: createGait(),
    bob: spring(),
    lean: spring(),
    roll: spring(),
    twist: spring(),
    sink: spring(),
    handle: spring(),
    curl: spring(0.35),
    drawer: spring(),
    hands: { left: hand(0.41), right: hand(-0.41) },
    idle: 0,
    blinkIn: 2,
    blink: 0,
    flash: null as { mood: Mood; left: number } | null,
    lastFace: '',
    squeakIn: 0,
  };
}

const scratch = {
  turn: new Quaternion(),
  euler: new Euler(),
  down: new Vector3(),
  dir: new Vector3(),
  root: new Vector3(),
  target: new Vector3(),
  pole: new Vector3(),
  local: new Vector3(),
  curl: new Quaternion(),
  axis: new Vector3(0, 0, 1),
};

/** Points a limb part from one joint to the next without letting it roll round its own length. */
function aim(part: Object3D, from: { x: number; y: number; z: number }, to: typeof from, body: Quaternion) {
  const { dir, down, turn } = scratch;
  dir.set(to.x - from.x, to.y - from.y, to.z - from.z);
  const length = dir.length();
  down.copy(DOWN).applyQuaternion(body);
  part.position.set(from.x, from.y, from.z);
  part.quaternion.copy(turn.setFromUnitVectors(down, dir.divideScalar(length || 1))).multiply(body);
  return length;
}

export function Bit({ stage }: { stage: Stage }) {
  const { scene } = useGLTF(MODEL);
  const shade = useTexture(SHADE);
  const bit = useMemo(() => assemble(scene, shade), [scene, shade]);
  const s = useMemo(createState, []);

  useFrame((frame, delta) => {
    const dt = Math.min(delta, 0.1);
    const { motion: m, view, sounds, pointer } = stage;

    // --- walk ---
    const keys = stage.keyboard.read();
    const aheadX = Math.sin(view.yaw);
    const aheadZ = Math.cos(view.yaw);
    const input = {
      x: aheadX * keys.forward - aheadZ * keys.right,
      z: aheadZ * keys.forward + aheadX * keys.right,
      jog: keys.jog,
      hop: keys.hop,
    };
    const wasGrounded = m.grounded;
    stepMotion(m, input, dt);
    const speedBefore = Math.hypot(m.vx, m.vz);
    pushOut(m, RADIUS, stage.boxes);
    const speed = Math.hypot(m.vx, m.vz);
    const busy = keys.forward !== 0 || keys.right !== 0 || !m.grounded || pointer.reaching;

    if (wasGrounded && !m.grounded) sounds.hop();
    if (speedBefore - speed > 2) {
      s.flash = { mood: 'startled', left: 0.8 };
      sounds.thump();
      sounds.say('startled');
      s.lean.v -= 5;
    }
    s.squeakIn -= dt;
    if (m.skidding && s.squeakIn <= 0) {
      s.squeakIn = 0.4;
      sounds.squeak();
      puff(m.x, m.z, 0.05, 4);
    }

    // --- reach ---
    const point = scratch.local.copy(pointer.target);
    if (pointer.reaching && speed < 0.3) {
      const off = angleDelta(m.yaw, Math.atan2(point.x - m.x, point.z - m.z));
      if (Math.abs(off) > 0.35) m.yaw = angleDelta(0, m.yaw + off * (1 - Math.exp(-6 * dt)));
    }

    // --- feet ---
    stepGait(s.gait, m, dt);
    for (const side of s.gait.landed) {
      const foot = s.gait[side];
      const landing = !wasGrounded && m.grounded;
      if (!landing) sounds.step(clamp(speed / 3.4, 0.15, 1));
      if (landing || speed > 2.4) puff(foot.x, foot.z, landing ? 0.05 : 0.032, landing ? 5 : 2);
    }
    if (!wasGrounded && m.grounded) {
      sounds.thump();
      s.bob.v -= 1.5;
    }
    sounds.hum(speed);

    // --- choose a stance ---
    s.idle = busy || speed > 0.05 ? 0 : s.idle + dt;
    if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
    const act = stage.mood === 'curious' && !s.flash ? idleAct(s.idle) : null;
    const mood = s.flash?.mood ?? act?.mood ?? stage.mood;

    const cos = Math.cos(m.yaw);
    const sin = Math.sin(m.yaw);
    const footZ = (side: Side) => (s.gait[side].x - m.x) * sin + (s.gait[side].z - m.z) * cos;
    const stance: Stance = s.flash
      ? moodStance(s.flash.mood)
      : speed > 0.25
        ? walkStance(speed, footZ('left'), footZ('right'))
        : (act?.stance ?? moodStance(stage.mood));

    // --- body ---
    const stride = SIDES.reduce((lift, side) => {
      const swing = s.gait.swing[side];
      return s.gait[side].planted || !m.grounded ? lift : lift + Math.sin(Math.PI * swing.t) - 0.5;
    }, 0);
    const low = pointer.reaching ? clamp(0.5 - point.y, 0, 0.5) : 0;
    stepSpring(s.bob, stride * 0.02 * Math.min(speed, 2.2), 30, 0.5, dt);
    stepSpring(s.sink, stance.sink + low * 0.14, 16, 0.75, dt);
    stepSpring(s.lean, stance.pitch + low * 0.5, 15, 0.5, dt);
    stepSpring(s.roll, stance.roll + clamp(-m.yawRate * speed * 0.013, -0.24, 0.24), 13, 0.5, dt);
    stepSpring(s.twist, stance.twist, 18, 0.6, dt);
    const breath = Math.sin(frame.clock.elapsedTime * 2.1) * 0.004;

    const { body } = bit;
    body.position.set(m.x, WAIST + m.y + clamp(s.bob.x, -0.09, 0.07) - s.sink.x + breath, m.z);
    body.quaternion.setFromEuler(scratch.euler.set(s.lean.x, m.yaw + s.twist.x, s.roll.x, 'YXZ'));

    bit.handle.rotation.x = clamp(stepSpring(s.handle, stance.handle - m.vy * 0.12, 17, 0.32, dt), -1.1, 1.1);
    const rattle = speed > 2 ? Math.abs(Math.sin(frame.clock.elapsedTime * 26)) * 0.012 : 0;
    stepSpring(s.drawer, stage.drawerOpen ? DRAWER_OUT : rattle, stage.drawerOpen ? 17 : 24, 0.55, dt);
    bit.drawer.position.z = bit.drawerHome + clamp(s.drawer.x, 0, 0.2);
    body.updateMatrixWorld(true);

    // --- arms ---
    body.worldToLocal(point);
    const reacher: Side | null = pointer.reaching ? (point.x >= 0 ? 'left' : 'right') : null;
    stepSpring(s.curl, stance.curl, 18, 0.8, dt);
    const { sizes } = bit;
    for (const side of SIDES) {
      const arm = bit[side];
      const sign = side === 'left' ? 1 : -1;
      const reaching = side === reacher;
      let goal: Point = stance[side];
      if (!m.grounded) goal = [goal[0] + sign * 0.08, goal[1] + 0.3, goal[2]];
      if (reaching) {
        const from = arm.shoulder.position;
        const gap = Math.max(point.distanceTo(from), 0.001);
        const keep = Math.max(gap - PALM, 0.12) / gap;
        goal = [
          from.x + (point.x - from.x) * keep,
          from.y + (point.y - from.y) * keep,
          from.z + (point.z - from.z) * keep,
        ];
      }
      const springs = s.hands[side];
      const quick = reaching ? 24 : 19;
      const firm = reaching ? 0.85 : 0.58;
      const target = scratch.target.set(
        stepSpring(springs[0], goal[0], quick, firm, dt),
        stepSpring(springs[1], goal[1], quick, firm, dt),
        stepSpring(springs[2], goal[2], quick, firm, dt),
      );
      body.localToWorld(target);
      const root = arm.shoulder.getWorldPosition(scratch.root);
      const pole = scratch.pole.set(sign * 0.6, -0.5, -0.8).applyQuaternion(body.quaternion);
      const limb = solveLimb(root, target, pole, sizes.upperArm, sizes.foreArm, ARM_STRETCH);
      aim(arm.upperArm, root, limb.joint, body.quaternion);
      arm.upperTube.scale.y = aim(arm.upperTube, root, limb.joint, body.quaternion);
      aim(arm.foreArm, limb.joint, limb.end, body.quaternion);
      arm.foreTube.scale.y = aim(arm.foreTube, limb.joint, limb.end, body.quaternion);
      arm.hand.position.set(limb.end.x, limb.end.y, limb.end.z);
      arm.hand.quaternion.copy(arm.foreArm.quaternion);

      const curl = -sign * (reaching ? 0.15 : s.curl.x);
      for (const { part, rest } of arm.fingers) {
        part.quaternion.copy(scratch.curl.setFromAxisAngle(scratch.axis, curl)).multiply(rest);
      }
    }

    // --- legs ---
    for (const side of SIDES) {
      const leg = bit[side];
      const foot = s.gait[side];
      const { boot } = leg;
      const toeRoom = Math.max(Math.sin(foot.pitch), 0) * 0.13 + Math.max(-Math.sin(foot.pitch), 0) * 0.08;
      boot.position.set(foot.x, foot.y + toeRoom, foot.z);
      boot.rotation.set(foot.pitch, foot.yaw + (side === 'left' ? 0.1 : -0.1), 0, 'YXZ');
      boot.updateMatrix();
      const ankle = scratch.target.set(0, sizes.ankle, 0).applyMatrix4(boot.matrix);
      const root = leg.hip.getWorldPosition(scratch.root);
      const pole = scratch.pole.set(0, 0, 1).applyQuaternion(body.quaternion);
      const limb = solveLimb(root, ankle, pole, sizes.thigh, sizes.shin, LEG_STRETCH);
      leg.thigh.scale.y = aim(leg.thigh, root, limb.joint, body.quaternion) / sizes.thigh;
      leg.shin.scale.y = aim(leg.shin, limb.joint, limb.end, body.quaternion) / sizes.shin;
    }

    // --- face ---
    s.blinkIn -= dt;
    if (s.blinkIn < 0) s.blinkIn = Math.random() < 0.2 ? 0.25 : 1.8 + Math.random() * 3;
    s.blink = s.blinkIn < 0.13 ? 1 : 0;
    const lookX = clamp(point.x * 0.8, -1, 1);
    const lookY = clamp((0.45 - point.y) * 1.2, -1, 1);
    const face = [mood, s.blink, Math.round(lookX * 2), Math.round(lookY)].join();
    if (face !== s.lastFace) {
      s.lastFace = face;
      drawFace(mood, s.blink, lookX, lookY, bit.dots);
      bit.grid.needsUpdate = true;
    }
  });

  return <primitive object={bit.rig} />;
}
