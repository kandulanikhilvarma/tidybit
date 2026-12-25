import { TextureLoader, type Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { create } from 'zustand';
import { boxesOf } from '../game/house';
import type { Place } from '../game/places';
import type { Box } from '../robot/motion';
import bathroom from './bathroom-boxes.json';
import kitchen from './kitchen-boxes.json';
import living from './living-boxes.json';
import { splitByShine, type BakedLight } from './paints';

/** A piece of furniture as a box. Only the solid ones stop Bit, and all of them can be pointed at. */
export interface Piece extends Box {
  low: number;
  high: number;
  solid: boolean;
}

/** What stands in each room that has been built. */
export const FURNITURE: Readonly<Partial<Record<Place, readonly Piece[]>>> = { kitchen, living, bathroom };

const SHAPES = ['floor', 'walls', 'outside', 'furniture'] as const;
export interface RoomModel {
  shapes: Record<(typeof SHAPES)[number], Mesh['geometry']>;
  light: BakedLight;
}

export const roomFiles = (place: Place) => ({
  model: `/assets/${place}.glb`,
  light: { room: `/assets/${place}-room-light.webp`, furniture: `/assets/${place}-furniture-light.webp` },
});

export function modelOf(nodes: (name: string) => unknown, light: BakedLight): RoomModel {
  const shapes = Object.fromEntries(SHAPES.map((name) => [name, (nodes(name) as Mesh).geometry])) as RoomModel['shapes'];
  splitByShine(shapes.furniture);
  return { shapes, light };
}

export type RoomState = 'away' | 'loading' | 'ready' | 'failed';

/** How far each room is. The kitchen comes with the game, so by the time anything asks it is there. */
export const useRooms = create<Record<Place, RoomState>>(() => ({
  kitchen: 'ready', living: 'away', bathroom: 'away', laundry: 'away', bedroom: 'away',
}));

const models = new Map<Place, RoomModel>();
export const loadedRoom = (place: Place) => models.get(place)!;

/** Fetches a room. If that goes wrong it can be asked for again. */
export async function loadRoom(place: Place): Promise<void> {
  const state = useRooms.getState()[place];
  if (state === 'ready' || state === 'loading') return;
  useRooms.setState({ [place]: 'loading' });
  const files = roomFiles(place);
  const images = new TextureLoader();
  try {
    const [{ scene }, room, furniture] = await Promise.all([
      new GLTFLoader().loadAsync(files.model),
      images.loadAsync(files.light.room),
      images.loadAsync(files.light.furniture),
    ]);
    models.set(place, modelOf((name) => scene.getObjectByName(name), { room, furniture }));
    useRooms.setState({ [place]: 'ready' });
  } catch {
    useRooms.setState({ [place]: 'failed' });
  }
}

/** Takes a room out of memory, or forgets that it did not load. */
export function leaveRoom(place: Place): void {
  const model = models.get(place);
  models.delete(place);
  useRooms.setState({ [place]: 'away' });
  if (!model) return;
  for (const shape of Object.values(model.shapes)) shape.dispose();
  model.light.room.dispose();
  model.light.furniture.dispose();
}

let boxes: Partial<Record<Place, readonly Box[]>> = {};
useRooms.subscribe(() => { boxes = {}; });

/** What Bit cannot walk through right now. A door is a wall until the room behind it is there. */
export const solidIn = (place: Place): readonly Box[] =>
  (boxes[place] ??= boxesOf(place, (FURNITURE[place] ?? []).filter(({ solid }) => solid), (to) => useRooms.getState()[to] === 'ready'));
