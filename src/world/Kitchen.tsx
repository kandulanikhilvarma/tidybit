import { useGLTF, useTexture } from '@react-three/drei';
import { useMemo } from 'react';
import { usePanel, type Stage } from '../app/stage';
import type { Daylight } from './daylight';
import { Room } from './Room';
import { modelOf, roomFiles } from './rooms';

const FILES = roomFiles('kitchen');
useGLTF.preload(FILES.model);
useTexture.preload(Object.values(FILES.light));

/** The room the game opens with. The title waits for it, and it stays loaded. */
export function Kitchen({ stage, daylight }: { stage: Stage; daylight: Daylight }) {
  const { nodes } = useGLTF(FILES.model);
  const { room, furniture } = useTexture(FILES.light);
  const model = useMemo(() => modelOf((name) => nodes[name], { room, furniture }), [nodes, room, furniture]);

  return (
    <Room stage={stage} place="kitchen" model={model} daylight={daylight} dirt={stage.things.counters}>
      {/* June's notes on the fridge. Bit walks up to them as to anything else. */}
      <mesh position={[-2.64, 0.95, -1.54]} visible={false} onPointerDown={() => usePanel.setState({ noting: usePanel.getState().awake })}>
        <boxGeometry args={[0.38, 0.34, 0.06]} />
      </mesh>
    </Room>
  );
}
