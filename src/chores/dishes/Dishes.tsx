import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Euler, Group, InstancedMesh, Matrix4, Mesh, Object3D, Plane, Quaternion, Raycaster, Vector3 } from 'three';
import { createGrip, FLAT_CURL, usePanel, type Stage } from '../../app/stage';
import { READ_TIME, showProgress, useProgress } from '../../ui/progress';
import { RACK } from '../../world/worktop';
import { RADIUS, type Shape } from './meals';
import { DISH_COUNT } from './rules';
import {
  BASIN,
  createBathFoam,
  createDishPaint,
  createDishShape,
  createRackShape,
  createSpongeShape,
  createSudsShape,
  heightAt,
  SPONGE_THICK,
  WATER,
} from './shapes';
import { HOLD, SUDS, type Dish, type Pose } from './washing';

/** The end of the tap, from art/blender/kitchen.py. */
const SPOUT = new Vector3(-1, 1.06, -2.055);
const TAP_FOOT = new Vector3(-1, 0.92, -2.2);
const TAP_TOP = new Vector3(-1, 1.19, -2.14);
const TAP_NEAR = 0.085;
const SPONGE_HOME = new Vector3(-0.72, 0.907, -2.195);
const DROPS = 16;
/** Bit stands this far to the right of what it holds. */
const ASIDE = 0.42;
const STAND = { least: -0.92, most: -0.56 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function place(thing: Object3D, { x, y, z, tilt, turn }: Pose) {
  thing.position.set(x, y, z);
  thing.rotation.set(tilt, turn, 0, 'YXZ');
}

const scratch = {
  matrix: new Matrix4(),
  spin: new Quaternion(),
  euler: new Euler(),
  spot: new Vector3(),
  up: new Vector3(),
  plane: new Plane(),
  hit: new Vector3(),
  dummy: new Object3D(),
};
const AHEAD = new Vector3(0, 0, 1);

function createModels(stage: Stage) {
  const shapes = Object.fromEntries((Object.keys(RADIUS) as Shape[]).map((name) => [name, createDishShape(name)]));
  return {
    dishes: stage.things.dishes.dishes.map(({ meal, dirt }) => ({
      shape: shapes[meal.shape]!,
      paint: createDishPaint(dirt, meal.shape, meal.band),
      shown: -1,
      glow: 0,
    })),
    rack: createRackShape(),
    foam: createBathFoam(),
    suds: createSudsShape(1),
    sponge: createSpongeShape(),
  };
}

/** Draws the washing up, and tells Bit's hands where to be. The steps themselves are in washing.ts. */
export function Dishes({ stage }: { stage: Stage }) {
  const models = useMemo(() => createModels(stage), [stage]);
  const plates = useRef<(Mesh | null)[]>([]);
  const suds = useRef<InstancedMesh>(null);
  const drops = useRef<InstancedMesh>(null);
  const water = useRef<Mesh>(null);
  const sponge = useRef<Group>(null);
  const foam = useRef<Mesh>(null);
  const s = useMemo(() => ({
    presses: 0,
    tap: false,
    sponge: SPONGE_HOME.clone(),
    spongeUp: new Vector3(0, 1, 0),
    flow: 0,
    ray: new Raycaster(),
    idle: { left: createGrip(), right: createGrip() },
    speed: 0,
    finished: 99,
    lastX: 0,
    lastZ: 0,
  }), []);

  // Before Bit moves, so its hands and the dish belong to the same moment.
  useFrame((frame, delta) => {
    const dt = clamp(delta, 0.001, 0.1);
    const { motion, errand, bench, pointer, sounds } = stage;
    const washing = stage.things.dishes;
    const mine = errand?.job === 'dishes';
    const now = frame.clock.elapsedTime;
    const { matrix, spin, euler, spot, up, plane, hit, dummy } = scratch;

    // --- what the player does ---
    const atSink = mine && errand.route.length === 0 && Math.abs(motion.x - bench.stand) < 0.35;
    s.ray.setFromCamera(frame.pointer, frame.camera);
    const { ray } = s.ray;
    let aim: { x: number; z: number } | null = null;
    const held = washing.dish;
    if (held && washing.phase === 'scrub') {
      const { pose } = held;
      up.set(0, 1, 0).applyEuler(euler.set(pose.tilt, pose.turn, 0, 'YXZ'));
      plane.setFromNormalAndCoplanarPoint(up, spot.set(pose.x, pose.y, pose.z));
      if (ray.intersectPlane(plane, hit)) {
        hit.sub(spot).applyQuaternion(spin.setFromEuler(euler).invert());
        aim = { x: hit.x, z: hit.z };
      }
    }
    plane.set(AHEAD, -HOLD.z);
    const pull = ray.intersectPlane(plane, hit)?.x ?? HOLD.x;
    const events = washing.step({ ready: atSink, held: pointer.held, presses: s.presses, tap: s.tap, aim, pull }, dt);
    events.forEach(sounds.dish);
    const { phase, time } = washing;
    const dish = washing.dish;

    // --- where Bit stands and what the hands do ---
    if (dish && mine) {
      bench.hand = 'left';
      const goal = dish.place === 'hand' ? dish.pose.x : HOLD.x;
      bench.stand = clamp(goal + ASIDE, STAND.least, STAND.most);
      // The camera turns to the rack while the water still runs, so that it stands still once the player drags.
      bench.close = phase === 'rack' || (phase === 'rinse' && time > 0.7) ? 'carry' : 'hold';
      bench.x = bench.close === 'carry' ? RACK.x : HOLD.x;
    }
    // The hands belong to whichever job Bit is on.
    const { left, right } = mine ? stage.grips : s.idle;
    left.curl = right.curl = FLAT_CURL;
    left.on = dish !== null;
    left.tight = dish?.place === 'hand';
    if (dish) {
      const { pose, radius } = dish;
      spin.setFromEuler(euler.set(pose.tilt, pose.turn, 0, 'YXZ'));
      // From under the dish, where the rack would be in the way, round to the side that faces Bit.
      const round = mix(1.2, 0.1, clamp((HOLD.x - pose.x) / (HOLD.x - dish.slot.x), 0, 1));
      const outX = Math.cos(round);
      const outZ = Math.sin(round);
      left.at.set(outX * radius * 0.6, -0.014, outZ * radius * 0.6).applyQuaternion(spin);
      left.at.x += pose.x;
      left.at.y += pose.y;
      left.at.z += pose.z;
      left.back.set(0, -1, 0).applyQuaternion(spin);
      left.fingers.set(-outX, 0, -outZ).applyQuaternion(spin);
    }

    const scrubbing = phase === 'scrub' && dish !== null;
    right.on = right.tight = phase === 'scrub' || phase === 'soapy' || phase === 'rinse';
    if (phase === 'lift' && dish && !dish.rinsed) right.on = true;
    const wanted = spot;
    if (scrubbing) {
      const { pose, meal } = dish;
      const { sponge: at } = washing;
      // Between strokes the sponge waits beside the dish, so the player can see what is left.
      if (pointer.held) wanted.set(at.x, heightAt(meal.shape, Math.hypot(at.x, at.z)) + (at.down ? 0 : 0.035), at.z);
      else wanted.set(dish.radius + 0.05, 0.05, 0.02);
      wanted.applyQuaternion(spin);
      wanted.x += pose.x;
      wanted.y += pose.y;
      wanted.z += pose.z;
      up.set(0, 1, 0).applyQuaternion(spin);
    } else if (right.on && phase !== 'lift') {
      wanted.set(-0.72, 1.09 + Math.sin(now * 2) * 0.004, -1.68);
      up.set(0, 1, 0.35).normalize();
    } else {
      wanted.copy(SPONGE_HOME);
      up.set(0, 1, 0);
    }
    const down = scrubbing && washing.sponge.down;
    s.sponge.lerp(wanted, down ? 1 : 1 - Math.exp(-13 * dt));
    s.spongeUp.lerp(up, 1 - Math.exp(-13 * dt)).normalize();
    right.back.copy(s.spongeUp);
    right.fingers.set(-1, 0, -0.35).addScaledVector(right.back, right.back.x + right.back.z * 0.35).normalize();
    // The fingertips hold it, so most of the sponge shows.
    right.at.copy(s.sponge).addScaledVector(s.spongeUp, SPONGE_THICK).addScaledVector(right.fingers, -0.045);

    // --- sounds that go on ---
    const pace = down ? Math.hypot(washing.sponge.x - s.lastX, washing.sponge.z - s.lastZ) / dt : 0;
    s.lastX = washing.sponge.x;
    s.lastZ = washing.sponge.z;
    s.speed += (pace - s.speed) * (1 - Math.exp(-18 * dt));
    sounds.scrub(s.speed, dish?.dirt.cleanFraction() ?? 0);
    sounds.water(washing.running ? 1 : 0);

    // --- draw ---
    washing.dishes.forEach((each, i) => {
      const mesh = plates.current[i];
      if (mesh) place(mesh, each.pose);
      const model = models.dishes[i]!;
      const { paint } = model;
      if (model.shown !== each.dirt.version) {
        model.shown = each.dirt.version;
        paint.left.needsUpdate = true;
      }
      const clean = each.dirt.cleanFraction();
      const glow = each === dish && phase === 'scrub' && clean > 0.7 ? 1 : 0;
      model.glow += (glow - model.glow) * (1 - Math.exp(-4 * dt));
      paint.uniforms.foodGlow.value = model.glow * (0.25 + 0.18 * Math.sin(now * 5));
      paint.uniforms.gleamAt.value = each.rinsed && clean === 1 && each.gleam < 1.2 ? -0.2 + each.gleam * 0.42 : -9;
    });

    const soapy = dish ?? washing.next;
    if (suds.current) drawSuds(suds.current, soapy, now);

    s.flow += ((washing.running ? 1 : 0) - s.flow) * (1 - Math.exp(-16 * dt));
    if (water.current && drops.current) {
      water.current.visible = drops.current.visible = s.flow > 0.03;
      const end = dish ? dish.pose.y + 0.004 : 0.95;
      const wide = s.flow * (1 + Math.sin(now * 31) * 0.07);
      water.current.position.set(SPOUT.x, (SPOUT.y + end) / 2, SPOUT.z);
      water.current.scale.set(wide, SPOUT.y - end, wide);
      for (let i = 0; i < DROPS; i++) {
        const t = (now * 2.6 + i * 0.618) % 1;
        const angle = i * 2.4;
        dummy.position.set(
          SPOUT.x + Math.cos(angle) * t * 0.13,
          end + 0.012 + t * 0.09 - t * t * 0.2,
          SPOUT.z + 0.02 + (Math.sin(angle) * 0.6 + 0.4) * t * 0.12,
        );
        dummy.scale.setScalar(s.flow * 0.0075 * (1 - t * 0.6));
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        drops.current.setMatrixAt(i, dummy.matrix);
      }
      drops.current.instanceMatrix.needsUpdate = true;
    }
    if (sponge.current) {
      sponge.current.position.copy(s.sponge);
      const wide = stage.ease('scrub');
      sponge.current.scale.set(wide, 1, wide);
      matrix.lookAt(up.set(0, 0, 0), right.fingers, s.spongeUp);
      sponge.current.quaternion.setFromRotationMatrix(matrix).multiply(spin.setFromAxisAngle(up.set(0, 1, 0), Math.PI / 2));
    }
    if (foam.current) foam.current.position.y = Math.sin(now * 1.3) * 0.0015 - washing.dishes.filter((d) => d.place !== 'sink').length * 0.002;

    // --- stars ---
    const { dishes } = stage.runs;
    const earned = dishes.check();
    if (events.some((event) => event === 'racked' || event === 'chip')) {
      if (events.includes('chip')) stage.react = 'startled';
      if (dishes.over) {
        stage.errand = null;
        s.finished = 0;
        // A button still held down must not start the next job.
        pointer.held = false;
        stage.react = 'delighted';
        left.on = right.on = false;
      }
    }
    if (earned.length > 0 && usePanel.getState().stars) sounds.stars(dishes.stars - earned.length, dishes.stars, 0.55);
    s.finished += dt;
    const { work } = stage.view;
    const reading = dishes.over && s.finished < READ_TIME && useProgress.getState().job === 'dishes';
    showProgress('dishes', dishes, mine ? Boolean(work?.close) : reading, dishes.over ? 'All washed' : `${dishes.work.racked} of ${DISH_COUNT} washed`);
  }, -1);

  const press = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return;
    const working = stage.errand?.job === 'dishes';
    if (!working && !stage.things.dishes.next) return;
    event.stopPropagation();
    stage.pointer.held = true;
    if (!working) {
      stage.begin('dishes');
      return;
    }
    s.presses++;
    s.tap = event.ray.distanceSqToSegment(TAP_FOOT, TAP_TOP) < TAP_NEAR ** 2;
  };
  const pressWork = (event: ThreeEvent<PointerEvent>) => {
    const onRack = event.point.x < BASIN.x0;
    if (stage.errand?.job === 'dishes' && (!onRack || stage.things.dishes.phase === 'rack')) press(event);
  };

  return (
    <>
      {models.dishes.map(({ shape, paint }, i) => (
        <mesh
          key={i}
          ref={(mesh) => { plates.current[i] = mesh; }}
          geometry={shape}
          material={paint.material}
          castShadow
          receiveShadow
        />
      ))}
      <mesh geometry={models.rack.wires} castShadow receiveShadow>
        <meshStandardMaterial color="#C9973F" metalness={0.9} roughness={0.32} />
      </mesh>
      <mesh geometry={models.rack.tray} receiveShadow>
        <meshStandardMaterial color="#EDE6D6" roughness={0.45} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[(BASIN.x0 + BASIN.x1) / 2, WATER, (BASIN.z0 + BASIN.z1) / 2]} receiveShadow>
        <planeGeometry args={[BASIN.x1 - BASIN.x0, BASIN.z1 - BASIN.z0]} />
        <meshStandardMaterial color="#BFD6DC" roughness={0.12} />
      </mesh>
      <mesh ref={foam} geometry={models.foam} receiveShadow>
        <meshStandardMaterial color="#FFFFFF" roughness={0.35} />
      </mesh>
      <instancedMesh ref={suds} args={[models.suds, undefined, SUDS.length]} frustumCulled={false}>
        <meshStandardMaterial color="#FFFFFF" roughness={0.3} />
      </instancedMesh>
      <mesh ref={water} visible={false}>
        <cylinderGeometry args={[0.0085, 0.007, 1, 12, 1, true]} />
        <meshStandardMaterial color="#CFE6F2" roughness={0.05} transparent opacity={0.72} />
      </mesh>
      <instancedMesh ref={drops} args={[undefined, undefined, DROPS]} visible={false} frustumCulled={false}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#DDF0F8" roughness={0.05} />
      </instancedMesh>
      <group ref={sponge}>
        <mesh geometry={models.sponge} castShadow>
          <meshStandardMaterial vertexColors roughness={0.95} />
        </mesh>
      </group>

      {/* Unseen boxes catch the pointer: one over the sink, and one round the work in Bit's hands. */}
      <mesh position={[-1, 0.9, -1.98]} visible={false} onPointerDown={press}>
        <boxGeometry args={[0.74, 0.2, 0.38]} />
      </mesh>
      <mesh position={[-1.3, 1.12, -1.89]} visible={false} onPointerDown={pressWork}>
        <boxGeometry args={[1.12, 0.42, 0.62]} />
      </mesh>
    </>
  );
}

function drawSuds(mesh: InstancedMesh, dish: Dish | null, now: number) {
  const { matrix, spin, euler, spot, dummy } = scratch;
  if (dish) matrix.compose(spot.set(dish.pose.x, dish.pose.y, dish.pose.z), spin.setFromEuler(euler.set(dish.pose.tilt, dish.pose.turn, 0, 'YXZ')), dummy.scale.setScalar(1));
  SUDS.forEach(({ x, z }, i) => {
    const size = dish ? dish.suds[i]! : 0;
    if (dish && size > 0.02) {
      const px = x * dish.radius;
      const pz = z * dish.radius;
      dummy.position.set(px, heightAt(dish.meal.shape, Math.hypot(px, pz)), pz);
      dummy.rotation.set(0, i * 1.9, 0);
      dummy.scale.setScalar(size * (0.016 + (i % 5) * 0.0035) * (1 + Math.sin(now * 3 + i) * 0.04));
      dummy.updateMatrix();
      dummy.matrix.premultiply(matrix);
    } else dummy.matrix.makeScale(0, 0, 0);
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}
