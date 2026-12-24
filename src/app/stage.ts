import { Vector3, type Camera, type Scene, type WebGLRenderer } from 'three';
import { create } from 'zustand';
import { CHANNELS, type Channel } from '../audio/mixer';
import { createSounds, type LiveSounds } from '../audio/sounds';
import { HOME_YAW, type Close, type View } from '../camera/FollowCamera';
import { createBreakfast } from '../chores/counters/breakfast';
import { BREAKFAST, type BreakfastWork } from '../chores/breakfast/rules';
import { createCooking, type Cooking } from '../chores/breakfast/cooking';
import { COOK_STANDS } from '../chores/breakfast/moves';
import { COUNTERS, type CounterWork } from '../chores/counters/rules';
import { DISHES, type DishWork } from '../chores/dishes/rules';
import { createWashing, type Washing } from '../chores/dishes/washing';
import { createRun, type Run } from '../game/chore';
import { loadSettings, saveSettings, START_SETTINGS, type Settings } from './settings';
import { createKeyboard, type Keyboard } from '../input/keyboard';
import { MOODS, type Mood } from '../robot/face';
import type { Side } from '../robot/gait';
import { BODY_RADIUS, createMotion, type Box, type Motion } from '../robot/motion';
import { findRoute, type Spot } from '../robot/route';
import { COUNTER_STAND, handFor, standFor } from '../robot/wiping';
import type { Dirt } from '../chores/dirt';
import type { Stretch } from '../world/worktop';

interface Panel extends Settings {
  /** The room has been drawn and Bit can be woken. */
  ready: boolean;
  /** The room could not be loaded or drawn. */
  failed: boolean;
  awake: boolean;
  mood: Mood;
  drawerOpen: boolean;
  /** June's note is up. */
  noting: boolean;
  /** The settings are showing. */
  settling: boolean;
}

/** The few things the page shows. Everything that changes per frame lives on the stage instead. */
export const usePanel = create<Panel>(() => ({
  ...START_SETTINGS,
  ready: false,
  failed: false,
  awake: false,
  mood: 'curious',
  drawerOpen: false,
  noting: false,
  settling: false,
}));

export interface Errand {
  route: Spot[];
  /** The thing to touch once there. */
  touch: Vector3 | null;
  /** Set when the job is to wipe, to the piece of worktop the cloth stays on. */
  wipe: Stretch | null;
  /** A job that says itself where Bit stands and what its hands do. It lasts until Bit is sent away. */
  job?: 'dishes' | 'breakfast';
  /** How fast to go, as a share of the usual walk. */
  pace?: number;
}

/** Something for a hand to do. A chore fills it in and Bit's arm follows. */
export interface Grip {
  on: boolean;
  /** The hand has got hold of it and must not slip, however fast it moves. */
  tight: boolean;
  /** Where the middle of the palm goes. */
  at: Vector3;
  /** The way the back of the hand faces. */
  back: Vector3;
  fingers: Vector3;
  /** How far the fingers close, in radians. */
  curl: number;
}

export const FLAT_CURL = 0.32;

export const createGrip = (): Grip => ({ curl: FLAT_CURL, on: false, tight: false, at: new Vector3(), back: new Vector3(0, 1, 0), fingers: new Vector3(0, 0, -1) });

export interface Stage {
  readonly motion: Motion;
  readonly view: View;
  readonly boxes: readonly Box[];
  readonly keyboard: Keyboard;
  readonly sounds: LiveSounds;
  /** Where the player points in the room. */
  readonly pointer: { target: Vector3; held: boolean };
  /** Somewhere the player sent Bit. Driving with the keys cancels it. */
  errand: Errand | null;
  readonly dirt: Dirt;
  readonly counters: Run<CounterWork>;
  readonly dishes: Run<DishWork>;
  readonly washing: Washing;
  readonly breakfast: Run<BreakfastWork>;
  readonly cooking: Cooking;
  readonly grips: Readonly<Record<Side, Grip>>;
  /** Where along the counter a job wants Bit to stand, what it is working on, and which hand is on the open side. */
  readonly bench: { stand: number; x: number; close: Close; hand: Side };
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
  /** Goes to the worst of the mess on the worktops. */
  tidy(): void;
  wash(): void;
  cook(): void;
  newMess(): void;
  setMood(mood: Mood): void;
  toggleDrawer(): void;
  toggleMute(): void;
  toggleNote(): void;
  toggleSettings(): void;
  setVolume(channel: Channel, volume: number): void;
  toggleStars(): void;
}

/** Right of the sink, so the player can look past Bit at the dish. */
export const WASH_STAND = -0.58;
/** Close enough to touch something without taking a step. */
const ARM_REACH = 0.95;

export function createStage(boxes: readonly Box[]): Stage {
  const sounds = createSounds();
  const dishes = createRun(DISHES);
  const breakfast = createRun(BREAKFAST);

  const stage: Stage = {
    motion: createMotion(),
    view: { yaw: HOME_YAW, pitch: 0.2, work: null },
    boxes,
    keyboard: createKeyboard(press),
    sounds,
    pointer: { target: new Vector3(0, 1.4, 6), held: false },
    errand: null,
    dirt: createBreakfast(),
    counters: createRun(COUNTERS),
    dishes,
    washing: createWashing(() => dishes.work),
    breakfast,
    cooking: createCooking(() => breakfast.work),
    grips: { left: createGrip(), right: createGrip() },
    bench: { stand: WASH_STAND, x: -1, close: 'hold', hand: 'left' },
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
      const { awake, ready } = usePanel.getState();
      if (awake || !ready) return;
      stage.errand = null;
      usePanel.setState({ awake: true, noting: true });
      void sounds.wake().then(() => sounds.say('curious'));
    },
    send(to, touch) {
      if (asleep()) return;
      const near = Math.hypot(to.x - stage.motion.x, to.z - stage.motion.z) < ARM_REACH;
      stage.errand = {
        route: touch && near ? [] : routeTo(to),
        touch: touch ? to.clone() : null,
        wipe: null,
      };
    },
    wipe(at, stretch) {
      if (asleep()) return;
      const { motion } = stage;
      const stand = standFor(at.x, handFor(at.x, null));
      const near = Math.abs(motion.z - COUNTER_STAND) < 0.3 && Math.abs(motion.x - stand.x) < 0.9;
      stage.errand = {
        route: near ? [] : routeTo(stand),
        touch: at.clone(),
        wipe: stretch,
      };
    },
    tidy() {
      const [worst] = stage.dirt.heaps();
      if (worst && !asleep()) stage.errand = { route: routeTo(standFor(worst.x, handFor(worst.x, null))), touch: null, wipe: null };
    },
    wash() {
      if (asleep()) return;
      if (stage.errand?.job !== 'dishes' && stage.washing.next) start('dishes', WASH_STAND);
    },
    cook() {
      if (asleep()) return;
      const { next } = stage.cooking;
      if (stage.errand?.job !== 'breakfast' && next) start('breakfast', COOK_STANDS[next]);
    },
    newMess() {
      stage.dirt.reset();
      stage.counters.restart();
      stage.washing.reset();
      stage.dishes.restart();
      stage.cooking.reset();
      stage.breakfast.restart();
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
      const muted = !usePanel.getState().muted;
      usePanel.setState({ muted });
      sounds.mute(muted);
      saveSettings(usePanel.getState());
    },
    toggleNote() {
      usePanel.setState(({ noting }) => ({ noting: !noting }));
    },
    toggleSettings() {
      usePanel.setState(({ settling }) => ({ settling: !settling }));
    },
    setVolume(channel, volume) {
      usePanel.setState(({ volumes }) => ({ volumes: { ...volumes, [channel]: volume } }));
      sounds.setVolume(channel, volume);
      saveSettings(usePanel.getState());
    },
    toggleStars() {
      usePanel.setState(({ stars }) => ({ stars: !stars }));
      saveSettings(usePanel.getState());
    },
  };

  const settings = loadSettings();
  usePanel.setState(settings);
  sounds.mute(settings.muted);
  for (const channel of CHANNELS) sounds.setVolume(channel, settings.volumes[channel]);

  const routeTo = (to: Spot) => findRoute(stage.motion, to, BODY_RADIUS, boxes);

  /** On the title, touching the room wakes Bit and does no more than that. */
  function asleep() {
    if (usePanel.getState().awake) return false;
    stage.wake();
    return true;
  }

  function start(job: NonNullable<Errand['job']>, x: number) {
    const { motion } = stage;
    const near = Math.abs(motion.z - COUNTER_STAND) < 0.3 && Math.abs(motion.x - x) < 0.9;
    const route = near ? [] : routeTo({ x, z: COUNTER_STAND });
    stage.bench.stand = x;
    stage.errand = { route, touch: null, wipe: null, job };
  }

  function press(code: string) {
    if (code === 'Tab') return;
    if (code === 'Escape') return stage.toggleSettings();
    if (code === 'KeyM') return stage.toggleMute();
    if (!usePanel.getState().awake) return stage.wake();
    if (code === 'KeyE') stage.toggleDrawer();
    if (code === 'KeyR') stage.newMess();
    if (code === 'KeyT') stage.toggleStars();
    if (code === 'KeyN') stage.toggleNote();
    const mood = code.startsWith('Digit') ? MOODS[Number(code.slice(5)) - 1] : undefined;
    if (mood) stage.setMood(mood);
  }

  return stage;
}
