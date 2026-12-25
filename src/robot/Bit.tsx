import { useGLTF, useTexture } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import { Euler, Group, Matrix4, Mesh, Plane, Quaternion, Vector3, type Object3D } from 'three';
import type { Stage } from '../app/stage';
import { puff } from '../world/Puffs';
import { keepOnWorktop, WORKTOP_HEIGHT } from '../world/worktop';
import { drawFace, FACE_H, FACE_W, type Mood } from './face';
import { createGait, stepGait, type Side } from './gait';
import { solveLimb } from './limbs';
import { angleDelta, BODY_RADIUS, JOG_SPEED, pushOut, stepMotion } from './motion';
import { createFaceMaterial, createPaint } from './paint';
import { idleAct, moodStance, walkStance, type Point, type Stance } from './pose';
import { follow } from './route';
import { spring, stepSpring, type Spring } from './spring';
import { createDrag, handFor, shuffle, sidle } from './wiping';

const MODEL = '/assets/bit.glb';
const SHADE = '/assets/bit-ao.webp';
useGLTF.preload(MODEL);
useTexture.preload(SHADE);

const WAIST = 0.94;
const ARM_STRETCH = 1.6;
const LEG_STRETCH = 1.08;
const PALM = 0.125;
const DRAWER_OUT = 0.15;
/** How far the head turns, a little further than a person's. */
const HEAD_TURN = 2.3;
/** A tap makes Bit touch a thing for this long; holding keeps the hand there. */
const TOUCH_TIME = 0.8;

/** With the palm flat on the cloth the wrist is this high, and the middle of the cloth this far ahead of it. */
const WRIST_HEIGHT = WORKTOP_HEIGHT + 0.058;
const CLOTH_AHEAD = 0.075;
/** From the wrist to the skin of the palm when a hand holds something. */
const PALM_DEEP = 0.045;
/** How close the middle of the cloth comes to things on the worktop. Its edge tucks in against them. */
const CLOTH_KEEP = 0.065;
const WORKTOP = new Plane(new Vector3(0, 1, 0), -WORKTOP_HEIGHT);
const UP = new Vector3(0, 1, 0);
/** The view stays at the counter this long after the last stroke. */
const LINGER = 3;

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
    head: get('head'),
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

const hand = (x: number): HandSprings => [spring(x), spring(0), spring(0.08)];

function createState() {
  return {
    gait: createGait(),
    bob: spring(),
    lean: spring(),
    roll: spring(),
    twist: spring(),
    sink: spring(),
    sway: spring(),
    headYaw: spring(),
    nod: spring(),
    headSide: 1,
    touching: 0,
    stuck: 0,
    handle: spring(),
    curl: spring(0.35),
    drawer: spring(),
    hands: { left: hand(0.42), right: hand(-0.42) },
    /** 1 with the palm flat on the worktop. */
    flat: { left: spring(), right: spring() },
    /** 1 with a tight grip on something. */
    hold: { left: 0, right: 0 },
    drag: createDrag(),
    wipeHand: null as Side | null,
    /** Seconds since the cloth was last in use. */
    rested: 0,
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
  ahead: new Vector3(),
  side: new Vector3(),
  under: new Vector3(),
  level: new Matrix4(),
  palm: new Quaternion(),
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
    const driven = keys.forward !== 0 || keys.right !== 0;
    if (driven) stage.errand = null;
    const { errand } = stage;
    const way = errand && follow(errand.route, m);
    const pace = errand?.pace ?? 1;
    const wiping = errand && !way ? errand.wipe : null;
    const working = Boolean(errand?.job && !way);
    if (wiping) {
      const spot = errand!.touch!;
      if (pointer.held) {
        frame.raycaster.setFromCamera(frame.pointer, frame.camera);
        const under = frame.raycaster.ray.intersectPlane(WORKTOP, scratch.under);
        if (under) s.drag.follow(frame.pointer, under, spot);
      } else {
        s.drag.release();
      }
      keepOnWorktop(spot, wiping, CLOTH_KEEP);
      s.wipeHand = handFor(spot.x, s.wipeHand);
      view.work = { x: spot.x, hand: s.wipeHand };
      s.rested = 0;
    } else if (working) {
      s.drag.release();
      s.wipeHand = null;
      view.work = { x: stage.bench.x, hand: stage.bench.hand, close: stage.bench.close };
      s.rested = 0;
    } else {
      s.drag.release();
      s.wipeHand = null;
      s.rested += dt;
      if (driven || (errand && !errand.wipe && !errand.job) || s.rested > LINGER) view.work = null;
    }
    const steps = wiping
      ? shuffle(m, errand!.touch!, s.wipeHand!)
      : working ? sidle(m, stage.bench.stand, (m.x - stage.bench.x) * 0.45) : null;
    const input = steps ? { ...steps, jog: false, hop: keys.hop } : {
      x: way ? way.x * pace : aheadX * keys.forward - aheadZ * keys.right,
      z: way ? way.z * pace : aheadZ * keys.forward + aheadX * keys.right,
      jog: keys.jog,
      hop: keys.hop,
    };
    const wasGrounded = m.grounded;
    stepMotion(m, input, dt);
    const speedBefore = Math.hypot(m.vx, m.vz);
    pushOut(m, BODY_RADIUS, stage.boxes);
    const speed = Math.hypot(m.vx, m.vz);

    s.stuck = way && speed < 0.1 ? s.stuck + dt : 0;
    if (s.stuck > 0.7) errand!.route.length = 0;
    if (errand && !way) {
      s.touching += dt;
      const waits = errand.heading && !errand.heading.through;
      if ((!errand.touch && !working && !waits) || (errand.touch && s.touching > TOUCH_TIME && !pointer.held)) stage.errand = null;
    } else {
      s.touching = 0;
    }
    const reaching = Boolean(errand?.touch && !way && stage.errand);
    const busy = driven || !m.grounded || errand !== null;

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
    if (reaching) point.copy(errand!.touch!);
    if (reaching && wiping && !pointer.held) {
      // A tap gets a little round scrub, so one click on a stain already does something.
      point.x += Math.cos(s.touching * 13) * 0.05;
      point.z += Math.sin(s.touching * 13) * 0.05;
    }
    if (reaching && !wiping && speed < 0.3) {
      const off = angleDelta(m.yaw, Math.atan2(point.x - m.x, point.z - m.z));
      if (Math.abs(off) > 0.35) m.yaw = angleDelta(0, m.yaw + off * (1 - Math.exp(-6 * dt)));
    }
    const pointAt = angleDelta(m.yaw, Math.atan2(point.x - m.x, point.z - m.z));

    // --- feet ---
    stepGait(s.gait, m, dt);
    for (const side of s.gait.landed) {
      const foot = s.gait[side];
      const landing = !wasGrounded && m.grounded;
      if (!landing) sounds.step(clamp(speed / JOG_SPEED, 0.15, 1));
      if (landing || speed > 2.2) puff(foot.x, foot.z, landing ? 0.05 : 0.032, landing ? 5 : 2);
    }
    if (!wasGrounded && m.grounded) {
      sounds.thump();
      s.bob.v -= 1.5;
    }
    sounds.hum(speed);

    // --- choose a stance ---
    if (stage.react) {
      s.flash = { mood: stage.react, left: 1.8 };
      sounds.say(stage.react);
      stage.react = null;
    }
    s.idle = busy || speed > 0.05 ? 0 : s.idle + dt;
    if (s.flash && (s.flash.left -= dt) <= 0) s.flash = null;
    const act = stage.mood === 'curious' && !s.flash ? idleAct(s.idle) : null;
    const mood = s.flash?.mood ?? act?.mood ?? ((wiping || working) && stage.mood === 'curious' ? 'focused' : stage.mood);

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
    const low = reaching ? clamp(0.85 - point.y, 0, 0.85) : 0;
    const now = frame.clock.elapsedTime;
    // Weight goes over the standing foot: from side to side in a walk, slowly to and fro at rest.
    const standing = Number(s.gait.left.planted) - Number(s.gait.right.planted);
    const shift = speed > 0.25 ? standing * 0.022 : Math.sin(now * 0.7) * 0.018;
    stepSpring(s.sway, shift, 9, 0.9, dt);
    stepSpring(s.bob, stride * 0.022 * Math.min(speed, 2.2), 22, 0.75, dt);
    stepSpring(s.sink, stance.sink + low * 0.42, 11, 0.85, dt);
    const stretching = working ? 0.13 : wiping ? clamp(Math.hypot(point.x - m.x, point.z - m.z) - 0.45, 0, 0.5) * 0.5 : 0;
    stepSpring(s.lean, stance.pitch + low * 0.75 + stretching, 10, 0.75, dt);
    stepSpring(s.roll, stance.roll + clamp(-m.yawRate * speed * 0.012, -0.16, 0.16) - s.sway.x * 0.9, 10, 0.8, dt);
    // The shoulders go along with the scrubbing hand.
    const scrub = wiping ? clamp(s.hands[s.wipeHand!][0].v * 0.07, -0.22, 0.22) : 0;
    stepSpring(s.twist, stance.twist + scrub, 13, 0.8, dt);
    const breath = Math.sin(now * 2.1) * 0.004;

    const { body } = bit;
    body.position.set(
      m.x + cos * s.sway.x,
      WAIST + m.y + clamp(s.bob.x, -0.12, 0.07) - s.sink.x + breath,
      m.z - sin * s.sway.x,
    );
    body.quaternion.setFromEuler(scratch.euler.set(s.lean.x, m.yaw + s.twist.x, s.roll.x, 'YXZ'));

    // --- head ---
    // The face is how Bit talks, so the head keeps turning to the player. A new job gets a short look first.
    const { camera } = frame;
    const viewer = angleDelta(m.yaw + s.twist.x, Math.atan2(camera.position.x - m.x, camera.position.z - m.z));
    if (Math.abs(viewer) < 2.5) s.headSide = Math.sign(viewer) || 1;
    const watch = Math.abs(viewer) < 2.5 ? clamp(viewer, -HEAD_TURN, HEAD_TURN) : s.headSide * HEAD_TURN;
    stepSpring(s.headYaw, reaching && s.touching < TOUCH_TIME ? clamp(pointAt, -0.8, 0.8) * 0.6 + watch * 0.4 : watch + stance.glance, 8, 0.9, dt);
    stepSpring(s.nod, stance.nod + low * 0.35 - s.lean.x * Math.cos(s.headYaw.x) * 0.8 - 0.06, 11, 0.7, dt);
    bit.head.quaternion.setFromEuler(scratch.euler.set(s.nod.x, s.headYaw.x, -s.roll.x * 0.6, 'YXZ'));

    bit.handle.rotation.x = clamp(stepSpring(s.handle, stance.handle - m.vy * 0.1, 15, 0.4, dt), -1.1, 0.9);
    const rattle = speed > 2 ? Math.abs(Math.sin(now * 26)) * 0.012 : 0;
    stepSpring(s.drawer, stage.drawerOpen ? DRAWER_OUT : rattle, stage.drawerOpen ? 17 : 24, 0.55, dt);
    bit.drawer.position.z = bit.drawerHome + clamp(s.drawer.x, 0, 0.2);
    body.updateMatrixWorld(true);

    // --- arms ---
    const workX = point.x;
    const workZ = point.z;
    body.worldToLocal(point);
    const reacher: Side | null = reaching ? (s.wipeHand ?? (point.x >= 0 ? 'left' : 'right')) : null;
    stage.cloth.held = stage.cloth.down = false;
    stepSpring(s.curl, stance.curl, 18, 0.8, dt);
    const { sizes } = bit;
    for (const side of SIDES) {
      const arm = bit[side];
      const sign = side === 'left' ? 1 : -1;
      const busyArm = side === reacher;
      let goal: Point = stance[side];
      if (!m.grounded) goal = [goal[0] + sign * 0.1, goal[1] + 0.4, goal[2]];
      const root = arm.shoulder.getWorldPosition(scratch.root);
      const { ahead } = scratch;
      const flatten = busyArm && wiping !== null;
      const grip = working && stage.grips[side].on ? stage.grips[side] : null;
      if (flatten) {
        ahead.set(workX - root.x, 0, workZ - root.z);
        const longest = (sizes.upperArm + sizes.foreArm) * ARM_STRETCH * 0.98;
        const far = Math.sqrt(Math.max(longest ** 2 - (root.y - WRIST_HEIGHT) ** 2, 0.01));
        const away = clamp(ahead.length() - CLOTH_AHEAD, 0.1, far);
        ahead.normalize();
        const wrist = scratch.target.set(root.x + ahead.x * away, WRIST_HEIGHT, root.z + ahead.z * away);
        body.worldToLocal(wrist);
        goal = [wrist.x, wrist.y, wrist.z];
      } else if (grip) {
        const wrist = scratch.target.copy(grip.at).addScaledVector(grip.fingers, -CLOTH_AHEAD).addScaledVector(grip.back, PALM_DEEP);
        body.worldToLocal(wrist);
        goal = [wrist.x, wrist.y, wrist.z];
      } else if (busyArm) {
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
      const quick = flatten ? 24 : grip ? 16 : busyArm ? 13 : 12;
      const firm = busyArm || grip ? 0.95 : 0.72;
      s.hold[side] = grip?.tight ? Math.min(1, s.hold[side] + dt * 6) : 0;
      springs.forEach((axis, i) => {
        const slack = 1 - s.hold[side] ** 2;
        axis.x = goal[i]! + (axis.x - goal[i]!) * slack;
        axis.v *= slack;
      });
      const target = scratch.target.set(
        stepSpring(springs[0], goal[0], quick, firm, dt),
        stepSpring(springs[1], goal[1], quick, firm, dt),
        stepSpring(springs[2], goal[2], quick, firm, dt),
      );
      body.localToWorld(target);
      // Bobbing and breathing must not lift the cloth or push the hand through the wood.
      const pressed = flatten && target.y < WRIST_HEIGHT + 0.03;
      if (pressed) target.y = WRIST_HEIGHT;
      const pole = scratch.pole.set(sign * 0.6, -0.5, -0.8).applyQuaternion(body.quaternion);
      const limb = solveLimb(root, target, pole, sizes.upperArm, sizes.foreArm, ARM_STRETCH);
      aim(arm.upperArm, root, limb.joint, body.quaternion);
      arm.upperTube.scale.y = aim(arm.upperTube, root, limb.joint, body.quaternion);
      aim(arm.foreArm, limb.joint, limb.end, body.quaternion);
      arm.foreTube.scale.y = aim(arm.foreTube, limb.joint, limb.end, body.quaternion);
      arm.hand.position.set(limb.end.x, limb.end.y, limb.end.z);
      arm.hand.quaternion.copy(arm.foreArm.quaternion);
      const flat = stepSpring(s.flat[side], flatten || grip ? 1 : 0, 16, 1, dt);
      if (flat > 0.01) {
        // Without a grip: fingers away from Bit, palm down.
        if (grip) ahead.copy(grip.fingers);
        else if (!flatten) ahead.set(Math.sin(m.yaw), 0, Math.cos(m.yaw));
        const { level } = scratch;
        const palmUp = scratch.dir.copy(grip?.back ?? UP).multiplyScalar(sign);
        const wristward = scratch.down.copy(ahead).negate();
        level.makeBasis(palmUp, wristward, scratch.side.crossVectors(palmUp, wristward));
        arm.hand.quaternion.slerp(scratch.palm.setFromRotationMatrix(level), Math.min(flat, 1));
      }
      if (flatten) {
        const { cloth } = stage;
        cloth.x = limb.end.x + ahead.x * CLOTH_AHEAD;
        cloth.y = limb.end.y - WRIST_HEIGHT + WORKTOP_HEIGHT + 0.007;
        cloth.z = limb.end.z + ahead.z * CLOTH_AHEAD;
        cloth.held = limb.end.y < WRIST_HEIGHT + 0.3;
        cloth.down = pressed;
      }

      const curl = -sign * (grip ? grip.curl : busyArm ? 0.15 : s.curl.x);
      for (const { part, rest } of arm.fingers) {
        part.quaternion.copy(scratch.curl.setFromAxisAngle(scratch.axis, curl)).multiply(rest);
      }
    }

    // --- legs ---
    for (const side of SIDES) {
      const leg = bit[side];
      const foot = s.gait[side];
      const { boot } = leg;
      const toeRoom = Math.max(Math.sin(foot.pitch), 0) * 0.15 + Math.max(-Math.sin(foot.pitch), 0) * 0.09;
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
    const lookX = clamp((pointAt - s.headYaw.x) * 0.9, -1, 1);
    const lookY = clamp((0.6 - point.y) * 0.8, -1, 1);
    const face = [mood, s.blink, Math.round(lookX * 2), Math.round(lookY)].join();
    if (face !== s.lastFace) {
      s.lastFace = face;
      drawFace(mood, s.blink, lookX, lookY, bit.dots);
      bit.grid.needsUpdate = true;
    }
  });

  return <primitive object={bit.rig} />;
}
