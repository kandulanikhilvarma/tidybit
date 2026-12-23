import { Vector3, type Camera, type Scene, type WebGLRenderer } from 'three';
import { create } from 'zustand';
import { createBitSounds, type BitSounds } from '../audio/bitSounds';
import { HOME_YAW, type View } from '../camera/FollowCamera';
import { createKeyboard, type Keyboard } from '../input/keyboard';
import { MOODS, type Mood } from '../robot/face';
import { BODY_RADIUS, createMotion, type Box, type Motion } from '../robot/motion';
import { findRoute, type Spot } from '../robot/route';
import { COUNTER_STAND, handFor, standFor } from '../robot/wiping';
import { createDirt, type Dirt } from '../world/dirt';
import type { Stretch } from '../world/worktop';

interface Panel {
  awake: boolean;
  mood: Mood;
  drawerOpen: boolean;
  muted: boolean;
}

/** The few things the page shows. Everything that changes per frame lives on the stage instead. */
export const usePanel = create<Panel>(() => ({
  awake: false,
  mood: 'curious',
  drawerOpen: false,
  muted: false,
}));

/** Kept apart from the panel because it changes many times a second during a wipe. */
export const useProgress = create<{ clean: number }>(() => ({ clean: 0 }));

export interface Errand {
  route: Spot[];
  /** The thing to touch once there. */
  touch: Vector3 | null;
  /** Set when the job is to wipe, to the piece of worktop the cloth stays on. */
  wipe: Stretch | null;
}

export interface Stage {
  readonly motion: Motion;
  readonly view: View;
  readonly boxes: readonly Box[];
  readonly keyboard: Keyboard;
  readonly sounds: BitSounds;
  /** Where the player points in the room. */
  readonly pointer: { target: Vector3; held: boolean };
  /** Somewhere the player sent Bit. Driving with the keys cancels it. */
  errand: Errand | null;
  readonly dirt: Dirt;
  /** Where the cloth is. Bit's hand moves it. */
  readonly cloth: { x: number; y: number; z: number; held: boolean; down: boolean };
  /** Something just happened that Bit should show on its face. Bit clears it. */
  react: Mood | null;
  readonly mood: Mood;
  readonly drawerOpen: boolean;
  renderer: WebGLRenderer | null;
  scene: Scene | null;
  camera: Camera | null;
  wake(): void;
  send(to: Vector3, touch: boolean): void;
  wipe(at: Vector3, stretch: Stretch): void;
  newMess(): void;
  setMood(mood: Mood): void;
  toggleDrawer(): void;
  toggleMute(): void;
}

/** Close enough to touch something without taking a step. */
const ARM_REACH = 0.95;

export function createStage(boxes: readonly Box[]): Stage {
  const sounds = createBitSounds();

  const stage: Stage = {
    motion: createMotion(),
    view: { yaw: HOME_YAW, pitch: 0.2, work: null },
    boxes,
    keyboard: createKeyboard(press),
    sounds,
    pointer: { target: new Vector3(0, 1.4, 6), held: false },
    errand: null,
    dirt: createDirt(),
    cloth: { x: 0, y: 0, z: 0, held: false, down: false },
    react: null,
    get mood() {
      const { awake, mood } = usePanel.getState();
      return awake ? mood : 'sleepy';
    },
    get drawerOpen() {
      return usePanel.getState().drawerOpen;
    },
    renderer: null,
    scene: null,
    camera: null,
    wake() {
      if (usePanel.getState().awake) return;
      usePanel.setState({ awake: true });
      void sounds.wake().then(() => sounds.say('curious'));
    },
    send(to, touch) {
      const near = Math.hypot(to.x - stage.motion.x, to.z - stage.motion.z) < ARM_REACH;
      stage.errand = {
        route: touch && near ? [] : findRoute(stage.motion, to, BODY_RADIUS, boxes),
        touch: touch ? to.clone() : null,
        wipe: null,
      };
    },
    wipe(at, stretch) {
      const { motion } = stage;
      const stand = standFor(at.x, handFor(at.x, null));
      const near = Math.abs(motion.z - COUNTER_STAND) < 0.3 && Math.abs(motion.x - stand.x) < 0.9;
      stage.errand = {
        route: near ? [] : findRoute(motion, stand, BODY_RADIUS, boxes),
        touch: at.clone(),
        wipe: stretch,
      };
    },
    newMess() {
      stage.dirt.reset();
    },
    setMood(mood) {
      usePanel.setState({ mood });
      sounds.say(mood);
    },
    toggleDrawer() {
      const drawerOpen = !usePanel.getState().drawerOpen;
      usePanel.setState({ drawerOpen });
      sounds.drawer(drawerOpen);
    },
    toggleMute() {
      usePanel.setState({ muted: sounds.toggleMute() });
    },
  };

  function press(code: string) {
    if (code === 'Tab') return;
    stage.wake();
    if (code === 'KeyE') stage.toggleDrawer();
    if (code === 'KeyM') stage.toggleMute();
    if (code === 'KeyR') stage.newMess();
    const mood = code.startsWith('Digit') ? MOODS[Number(code.slice(5)) - 1] : undefined;
    if (mood) stage.setMood(mood);
  }

  return stage;
}
