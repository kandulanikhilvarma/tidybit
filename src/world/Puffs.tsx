import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { Object3D, type InstancedMesh } from 'three';

const COUNT = 28;
const LIFE = 0.45;

const puffs = Array.from({ length: COUNT }, () => ({ x: 0, z: 0, dx: 0, dz: 0, size: 0, age: LIFE }));
let next = 0;

/** Kicks up a little dust from a foot. */
export function puff(x: number, z: number, size: number, amount: number): void {
  for (let i = 0; i < amount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const p = puffs[next++ % COUNT]!;
    Object.assign(p, { x, z, dx: Math.cos(angle), dz: Math.sin(angle), size: size * (0.7 + Math.random() * 0.6), age: 0 });
  }
}

const placer = new Object3D();

export function Puffs() {
  const mesh = useRef<InstancedMesh>(null);

  useFrame((_, delta) => {
    if (!mesh.current) return;
    puffs.forEach((p, i) => {
      p.age = Math.min(p.age + delta, LIFE);
      const t = p.age / LIFE;
      const spread = 0.05 + (1 - (1 - t) ** 3) * 0.16;
      placer.position.set(p.x + p.dx * spread, 0.02 + t * 0.07, p.z + p.dz * spread);
      placer.scale.setScalar(p.size * Math.sin(Math.PI * Math.min(t + 0.15, 1)));
      placer.updateMatrix();
      mesh.current!.setMatrixAt(i, placer.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, COUNT]} frustumCulled={false}>
      <icosahedronGeometry args={[1, 2]} />
      <meshStandardMaterial color="#EFE6D4" roughness={1} />
    </instancedMesh>
  );
}
