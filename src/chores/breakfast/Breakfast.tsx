import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { InstancedMesh, Matrix4, Mesh, Object3D, Plane, Raycaster, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createGrip, usePanel, type Stage } from '../../app/stage';
import { READ_TIME, showProgress, useProgress } from '../../ui/progress';
import { BOWL, EGG_BOX, PLATE, WORKTOP_HEIGHT } from '../../world/worktop';
import {
  batterLevel, cakeSize, COOK_STANDS, createPose, ladleLip, LOOK, onStack, PAN, placeButter, placeCake, placeEgg, placeHands,
  placeLadle, placePan, placeWhisk, placeYolk, THICK, type Pose,
} from './moves';
import { createBatterPaint, createPancakePaint, createSteam } from './paints';
import { BURNT, EGGS, PANCAKES } from './rules';
import {
  bowlWidth, createFlameShape, createLadleShape, createPancakeShape, createPanShape, createShellShape, createStillShape, createWhiskShape, PAN_FLOOR,
} from './shapes';

/** How far Bit may still be from its place when it starts. It walks the rest while its hands are busy. */
const NEAR = 0.85;
/** The pointer this close to the middle of the plate means the plate. */
const ON_PLATE = 0.15;
const BATTER = '#F2DDA2';

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));
const scratch = { plane: new Plane(), up: new Vector3(0, 1, 0), ahead: new Vector3(0, 0, 1), hit: new Vector3(), lip: new Vector3(), dummy: new Object3D(), none: new Matrix4().makeScale(0, 0, 0) };

const createModels = () => ({
  still: createStillShape(),
  pan: createPanShape(),
  whisk: createWhiskShape(),
  ladle: createLadleShape(),
  shell: createShellShape(),
  pancake: createPancakeShape(),
  flame: createFlameShape(),
  butter: new RoundedBoxGeometry(0.03, 0.009, 0.028, 2, 0.004),
  batter: createBatterPaint(),
  steam: createSteam(),
  cakes: Array.from({ length: PANCAKES }, (_, i) => createPancakePaint(i + 1)),
});

function show(mesh: Mesh | null, { at, turn }: Pose) {
  mesh?.position.copy(at);
  mesh?.quaternion.copy(turn);
}

/** Draws breakfast, and tells Bit's hands where to be. The steps are in cooking.ts and the moves in moves.ts. */
export function Breakfast({ stage }: { stage: Stage }) {
  const models = useMemo(createModels, []);
  const pan = useRef<Mesh>(null);
  const whisk = useRef<Mesh>(null);
  const ladle = useRef<Mesh>(null);
  const full = useRef<Mesh>(null);
  const stream = useRef<Mesh>(null);
  const batter = useRef<Mesh>(null);
  const butter = useRef<Mesh>(null);
  const flame = useRef<Mesh>(null);
  const shells = useRef<InstancedMesh>(null);
  const yolks = useRef<InstancedMesh>(null);
  const cakes = useRef<(Mesh | null)[]>([]);
  const s = useMemo(() => ({
    presses: 0,
    plate: false,
    ray: new Raycaster(),
    idle: { left: createGrip(), right: createGrip() },
    wanted: createPose(),
    pan: createPose(),
    whisk: createPose(),
    ladle: createPose(),
    butter: createPose(),
    cake: createPose(),
    round: createPose(),
    flat: createPose(),
    held: { round: createPose(), flat: createPose() },
    level: 0,
    heat: 0,
    steam: 0,
    smoke: 0,
    flow: 0,
    stir: 0,
    finished: 99,
    settled: false,
  }), []);

  // Before Bit moves, so its hands and the pan belong to the same moment.
  useFrame((frame, delta) => {
    const dt = clamp(delta, 0.001, 0.1);
    const now = frame.clock.elapsedTime;
    const { motion, errand, bench, pointer, sounds } = stage;
    const { breakfast } = stage.runs;
    const cooking = stage.things.breakfast;
    const { plane, up, ahead, hit, lip, dummy, none } = scratch;
    const mine = errand?.job === 'breakfast';

    // --- what the player does ---
    const ready = mine && errand.route.length === 0 && Math.abs(motion.x - bench.stand) < NEAR;
    s.ray.setFromCamera(frame.pointer, frame.camera);
    const { ray } = s.ray;
    plane.set(up, -(WORKTOP_HEIGHT + 0.05));
    const aim = ray.intersectPlane(plane, hit) ? { x: hit.x - BOWL.x, z: hit.z - BOWL.z } : null;
    plane.set(ahead, -PAN.z);
    const pull = ray.intersectPlane(plane, hit) ? { x: hit.x, y: hit.y } : { x: PAN.x, y: PAN.y };
    const events = cooking.step({ ready, held: pointer.held, presses: s.presses, plate: s.plate, aim, pull }, dt);
    events.forEach(sounds.cook);
    const { phase, cake, stack } = cooking;

    // --- where things are ---
    if (mine) {
      const step = phase === 'idle' ? cooking.next ?? 'idle' : phase;
      const early = phase === 'cook' && cake!.flips === 0 && cooking.time < 0.4;
      bench.stand = early ? COOK_STANDS.scoop : COOK_STANDS[step];
      const small = step === 'egg' || step === 'crack' || step === 'open' || step === 'shells' || step === 'whisk';
      bench.close = small ? 'hold' : 'stove';
      bench.x = small ? LOOK.bowl : LOOK.pan;
      bench.hand = 'right';
    }
    // Tools glide to where they should be, so nothing jumps when a step ends early.
    const glide = (pose: Pose, rate: number) => {
      const k = s.settled ? 1 - Math.exp(-rate * dt) : 1;
      pose.at.lerp(s.wanted.at, k);
      pose.turn.slerp(s.wanted.turn, k);
    };
    placePan(cooking, now, s.wanted);
    glide(s.pan, 40);
    placeWhisk(cooking, s.wanted);
    glide(s.whisk, phase === 'whisk' && cooking.whisk.down ? 45 : 13);
    placeLadle(cooking, s.wanted);
    glide(s.ladle, 13);
    placeButter(cooking, s.wanted);
    glide(s.butter, 30);
    s.settled = true;

    const inHand = clamp(phase === 'open' || phase === 'shells' ? cooking.cracked - 1 : cooking.cracked, 0, EGGS - 1);
    for (let i = 0; i < EGGS; i++) {
      placeEgg(i, cooking, s.round, s.flat);
      if (i === inHand) {
        s.held.round.at.copy(s.round.at);
        s.held.flat.at.copy(s.flat.at);
      }
      [s.round, s.flat].forEach(({ at, turn }, half) => {
        dummy.position.copy(at);
        dummy.quaternion.copy(turn);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        shells.current?.setMatrixAt(i * 2 + half, dummy.matrix);
      });
      const seen = placeYolk(i, cooking, dummy.position);
      dummy.quaternion.identity();
      const left = 1 - cooking.mixed / 0.3;
      dummy.scale.set(0.0155 * left, 0.0095 * left, 0.0155 * left);
      dummy.updateMatrix();
      yolks.current?.setMatrixAt(i, seen ? dummy.matrix : none);
    }
    if (shells.current) shells.current.instanceMatrix.needsUpdate = true;
    if (yolks.current) yolks.current.instanceMatrix.needsUpdate = true;

    // The hands belong to whichever job Bit is on.
    const { left, right } = mine ? stage.grips : s.idle;
    placeHands(cooking, { pan: s.pan, whisk: s.whisk, ladle: s.ladle, butter: s.butter, ...s.held }, left, right);

    // --- draw ---
    show(pan.current, s.pan);
    show(whisk.current, s.whisk);
    show(ladle.current, s.ladle);
    show(butter.current, s.butter);

    s.level += (batterLevel(cooking) - s.level) * (1 - Math.exp(-9 * dt));
    if (batter.current) {
      const wide = bowlWidth(s.level) - 0.001;
      batter.current.position.set(BOWL.x, WORKTOP_HEIGHT + s.level, BOWL.z);
      batter.current.scale.set(wide, 1, wide);
    }
    const { uniforms } = models.batter;
    uniforms.mixed.value = cooking.mixed;
    uniforms.swirl.value = cooking.swirl;
    uniforms.eggs.value = cooking.cracked / EGGS;

    models.cakes.forEach((paint, i) => {
      const mesh = cakes.current[i];
      if (!mesh) return;
      const one = stack[i] ?? (i === stack.length ? cake : null);
      const growing = i === stack.length && phase === 'pour' && cooking.batter > 0;
      mesh.visible = one !== null || growing;
      if (!mesh.visible) return;
      const size = one?.size ?? cakeSize(cooking);
      const [under, over] = one?.sides ?? [0, 0];
      // It rises as it cooks.
      const rise = THICK * (0.62 + 0.38 * Math.min(1, Math.max(under, over) * 1.2));
      mesh.scale.set(size, rise, size);
      paint.uniforms.done.value.set(under, over);
      paint.uniforms.bubbles.value = Math.min(1, under);
      const golden = one === cake && phase === 'cook' && one !== null && one.sides[one.down] >= 0.95 && one.sides[one.down] < 1.7;
      paint.uniforms.ready.value += ((golden ? 0.14 + 0.1 * Math.sin(now * 6) : 0) - paint.uniforms.ready.value) * (1 - Math.exp(-7 * dt));
      if (stack[i]) {
        // Wherever it was, it settles on the stack.
        mesh.position.lerp(onStack(i, hit), 1 - Math.exp(-16 * dt));
        mesh.quaternion.slerp(dummy.quaternion.setFromAxisAngle(hit.set(1, 0, 0), stack[i]!.down === 0 ? 0 : Math.PI), 1 - Math.exp(-16 * dt));
      } else if (cake) {
        placeCake(cooking, s.pan, s.cake);
        show(mesh, s.cake);
      } else {
        mesh.position.set(PAN.x, PAN.y + PAN_FLOOR + rise / 2, PAN.z);
        mesh.quaternion.identity();
      }
    });

    s.flow += (Number(cooking.pouring) - s.flow) * (1 - Math.exp(-14 * dt));
    ladleLip(s.ladle, lip);
    if (stream.current) {
      const floor = PAN.y + PAN_FLOOR;
      stream.current.visible = s.flow > 0.05;
      stream.current.position.set(lip.x, (lip.y + floor) / 2, lip.z);
      stream.current.scale.set(s.flow, lip.y - floor, s.flow);
    }
    if (full.current) {
      const left = phase === 'scoop' && cooking.time > 0.55 ? 1 : phase === 'pour' ? 1 - cooking.batter : 0;
      full.current.visible = left > 0.04;
      full.current.position.copy(s.ladle.at).y -= 0.004 + (1 - left) * 0.015;
      full.current.scale.setScalar(0.55 + 0.42 * left);
    }

    // The gas burns from the first ladle until Bit walks off or breakfast is ready.
    const lit = ready && (phase === 'scoop' || phase === 'pour' || phase === 'cook' || phase === 'toss' || (phase === 'serve' && stack.length < PANCAKES));
    s.heat += (Number(lit) - s.heat) * (1 - Math.exp(-8 * dt));
    if (flame.current) {
      flame.current.visible = s.heat > 0.03;
      flame.current.scale.y = s.heat * (0.02 + 0.003 * Math.sin(now * 23) + 0.002 * Math.sin(now * 37));
      flame.current.rotation.y = Math.sin(now * 5) * 0.03;
    }
    const heat = cake ? cake.sides[cake.down] : 0;
    const steaming = cake && phase === 'cook' ? 0.35 + 0.5 * Math.min(heat, 1) : 0;
    const smoking = cake && phase === 'cook' ? clamp((heat - 1.45) / (BURNT - 1.45), 0, 1) : 0;
    s.steam += (steaming - s.steam) * (1 - Math.exp(-3 * dt));
    s.smoke += (smoking - s.smoke) * (1 - Math.exp(-5 * dt));
    const steam = models.steam.uniforms;
    steam.time.value = now;
    steam.amount.value = s.steam;
    steam.smoke.value = s.smoke;
    steam.high.value = frame.size.height * frame.viewport.dpr;
    steam.from.value.copy(s.pan.at);

    // --- sounds that go on ---
    s.stir += ((phase === 'whisk' && cooking.whisk.down ? cooking.whisk.speed : 0) - s.stir) * (1 - Math.exp(-16 * dt));
    sounds.whisk(s.stir, cooking.mixed);
    sounds.sizzle(cake && phase === 'cook' ? 0.5 + 0.5 * Math.min(heat, 1) : cooking.pouring ? 0.6 : 0, s.smoke);

    // --- stars ---
    const earned = breakfast.check();
    if (events.includes('land') && cooking.tossed) stage.react = 'delighted';
    if (mine && cooking.buttered) {
      stage.errand = null;
      s.finished = 0;
      // A button still held down must not start the next job.
      pointer.held = false;
      stage.react = 'delighted';
      left.on = right.on = false;
    }
    if (earned.length > 0 && usePanel.getState().stars) sounds.stars(breakfast.stars - earned.length, breakfast.stars, 0.55);
    s.finished += dt;
    const { work } = stage.view;
    const reading = breakfast.over && s.finished < READ_TIME && useProgress.getState().job === 'breakfast';
    showProgress('breakfast', breakfast, mine ? Boolean(work?.close) : reading, saysOf(stage));
  }, -1);

  const press = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return;
    const working = stage.errand?.job === 'breakfast';
    if (!working && !stage.things.breakfast.next) return;
    event.stopPropagation();
    stage.pointer.held = true;
    if (!working) {
      stage.begin('breakfast');
      return;
    }
    s.presses++;
    s.plate = event.ray.distanceSqToPoint(scratch.hit.set(PLATE.x, WORKTOP_HEIGHT + 0.03, PLATE.z)) < ON_PLATE ** 2;
  };
  const pressWork = (event: ThreeEvent<PointerEvent>) => {
    if (stage.errand?.job === 'breakfast') press(event);
  };

  return (
    <>
      <mesh geometry={models.still} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.38} />
      </mesh>
      <mesh ref={pan} geometry={models.pan} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.42} metalness={0.15} />
      </mesh>
      <mesh ref={whisk} geometry={models.whisk} castShadow>
        <meshStandardMaterial vertexColors roughness={0.32} metalness={0.35} />
      </mesh>
      <mesh ref={ladle} geometry={models.ladle} castShadow>
        <meshStandardMaterial vertexColors roughness={0.32} metalness={0.35} />
      </mesh>
      <mesh ref={full} visible={false} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.031, 18]} />
        <meshStandardMaterial color={BATTER} roughness={0.25} />
      </mesh>
      <mesh ref={stream} visible={false}>
        <cylinderGeometry args={[0.007, 0.0045, 1, 8, 1, true]} />
        <meshStandardMaterial color={BATTER} roughness={0.25} />
      </mesh>
      <mesh ref={batter} material={models.batter.material} receiveShadow>
        <cylinderGeometry args={[1, 1, 0.0001, 32]} />
      </mesh>
      <instancedMesh ref={shells} args={[models.shell, undefined, EGGS * 2]} castShadow receiveShadow frustumCulled={false}>
        <meshStandardMaterial vertexColors roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={yolks} args={[undefined, undefined, EGGS]} frustumCulled={false}>
        <sphereGeometry args={[1, 14, 8]} />
        <meshStandardMaterial color="#F5A21B" roughness={0.18} />
      </instancedMesh>
      {models.cakes.map(({ material }, i) => (
        <mesh key={i} ref={(mesh) => { cakes.current[i] = mesh; }} geometry={models.pancake} material={material} visible={false} castShadow receiveShadow />
      ))}
      <mesh ref={butter} geometry={models.butter} castShadow>
        <meshStandardMaterial color="#F7DE86" roughness={0.35} />
      </mesh>
      <mesh ref={flame} geometry={models.flame} visible={false} position={[PAN.x, PAN.y - 0.012, PAN.z]}>
        <meshBasicMaterial color="#5B9BFF" transparent opacity={0.75} toneMapped={false} />
      </mesh>
      <points geometry={models.steam.shape} material={models.steam.material} frustumCulled={false} />

      {/* Unseen boxes catch the pointer: one over each place to start, and one round all the work. */}
      <mesh position={[PAN.x, 0.985, PAN.z + 0.04]} visible={false} onPointerDown={press}>
        <boxGeometry args={[0.32, 0.12, 0.36]} />
      </mesh>
      <mesh position={[(PLATE.x + BOWL.x) / 2 + 0.01, 0.955, PLATE.z]} visible={false} onPointerDown={press}>
        <boxGeometry args={[0.55, 0.12, 0.25]} />
      </mesh>
      <mesh position={[EGG_BOX.x, 0.94, EGG_BOX.z]} visible={false} onPointerDown={press}>
        <boxGeometry args={[0.17, 0.09, 0.11]} />
      </mesh>
      <mesh position={[1.78, 1.1, -1.87]} visible={false} onPointerDown={pressWork}>
        <boxGeometry args={[1.06, 0.42, 0.56]} />
      </mesh>
    </>
  );
}

function saysOf({ runs, things }: Stage): string {
  const { breakfast } = runs;
  const cooking = things.breakfast;
  if (breakfast.over) return 'Breakfast is ready';
  if (cooking.cracked < EGGS) return `${cooking.cracked} of ${EGGS} eggs cracked`;
  if (cooking.mixed < 1) return `${Math.round(cooking.mixed * 100)}% whisked`;
  return `${breakfast.work.served} of ${PANCAKES} pancakes made`;
}
