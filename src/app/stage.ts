import { Vector3, type WebGLRenderer } from 'three';
import { create } from 'zustand';
import { createBitSounds, type BitSounds } from '../audio/bitSounds';
import type { View } from '../camera/FollowCamera';
import { createKeyboard, type Keyboard } from '../input/keyboard';
import { MOODS, type Mood } from '../robot/face';
import { createMotion, type Box, type Motion } from '../robot/motion';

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

export interface Stage {
  readonly motion: Motion;
  readonly view: View;
  readonly boxes: readonly Box[];
  readonly keyboard: Keyboard;
  readonly sounds: BitSounds;
  /** Where the player points in the room, and whether Bit should reach for it. */
  readonly pointer: { target: Vector3; reaching: boolean };
  readonly mood: Mood;
  readonly drawerOpen: boolean;
  renderer: WebGLRenderer | null;
  wake(): void;
  setMood(mood: Mood): void;
  toggleDrawer(): void;
  toggleMute(): void;
}

export function createStage(boxes: readonly Box[]): Stage {
  const sounds = createBitSounds();

  const stage: Stage = {
    motion: createMotion(),
    view: { yaw: Math.PI + 0.5, pitch: 0.24 },
    boxes,
    keyboard: createKeyboard(press),
    sounds,
    pointer: { target: new Vector3(0, 0.6, 3), reaching: false },
    get mood() {
      const { awake, mood } = usePanel.getState();
      return awake ? mood : 'sleepy';
    },
    get drawerOpen() {
      return usePanel.getState().drawerOpen;
    },
    renderer: null,
    wake() {
      if (usePanel.getState().awake) return;
      usePanel.setState({ awake: true });
      void sounds.wake().then(() => sounds.say('curious'));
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
    const mood = code.startsWith('Digit') ? MOODS[Number(code.slice(5)) - 1] : undefined;
    if (mood) stage.setMood(mood);
  }

  return stage;
}
