import { Vector3, type Camera, type Scene, type WebGLRenderer } from 'three';
import { create } from 'zustand';
import { CHANNELS, type Channel } from '../audio/mixer';
import { createSounds, type LiveSounds } from '../audio/sounds';
import { HOME_YAW, type Close, type View } from '../camera/FollowCamera';
import type { Built, BuiltId, Kit } from '../chores/kit';
import { createRun, type Run } from '../game/chore';
import { NEW_SAVE, withChore, type Save } from '../game/save';
import { easeOf, levelOf, type Ease } from '../game/skills';
import { keep, load } from './keep';
import { loadSettings, saveSettings, START_SETTINGS, type Settings } from './settings';
import { createKeyboard, type Keyboard } from '../input/keyboard';
import { MOODS, type Mood } from '../robot/face';
import type { Side } from '../robot/gait';
import { BODY_RADIUS, createMotion, type Box, type Motion } from '../robot/motion';
import { findRoute, type Spot } from '../robot/route';
import { COUNTER_STAND, handFor, standFor } from '../robot/wiping';
import type { Stretch } from '../world/worktop';

/** What can go wrong with the save, for the player to know about. */
export type Problem = 'damaged' | 'newer' | 'blocked' | 'older';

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
  /** Something about the save that the player has not closed yet. */
  problem: Problem | null;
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
  problem: null,
}));

export interface Errand {
  route: Spot[];
  /** The thing to touch once there. */
  touch: Vector3 | null;
  /** Set when the job is to wipe, to the piece of worktop the cloth stays on. */
  wipe: Stretch | null;
  /** A job that says itself where Bit stands and what its hands do. It lasts until Bit is sent away. */
  job?: BuiltId;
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
  /** How far each chore is. */
  readonly runs: { readonly [Id in BuiltId]: Run<Built[Id]['work']> };
  /** What each chore moves about, such as the dishes or the grime on the worktops. */
  readonly things: { readonly [Id in BuiltId]: Built[Id]['things'] };
  /** How much easier practice has made each hand action. */
  readonly ease: Ease;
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
  /** Sends Bit to a chore. */
  begin(id: BuiltId): void;
  /** Has Bit stand at the counter and keep at a job there. `stand` is how far along the counter. */
  workAt(job: BuiltId, stand: number): void;
  /** The way round the furniture from where Bit is. */
  routeTo(to: Spot): Spot[];
  newMess(): void;
  /** Forgets everything the player has done. The settings stay. */
  startOver(): void;
  closeNotice(): void;
  setMood(mood: Mood): void;
  toggleDrawer(): void;
  toggleMute(): void;
  toggleNote(): void;
  toggleSettings(): void;
  setVolume(channel: Channel, volume: number): void;
  toggleStars(): void;
}

/** Close enough to touch something without taking a step. */
const ARM_REACH = 0.95;

export function createStage(boxes: readonly Box[], kits: readonly Kit[]): Stage {
  const sounds = createSounds();
  const loaded = load();
  let { save } = loaded;
  const runs = Object.fromEntries(
    kits.map(({ id, rules }) => [id, createRun(rules, (stars) => write(withChore(save, id, stars)))]),
  ) as Stage['runs'];
  const ease: Ease = (hand) => easeOf(levelOf(save.uses[hand]));
  const things = Object.fromEntries(kits.map(({ id, lay }) => [id, lay(() => runs[id].work, ease)])) as Stage['things'];

  const stage: Stage = {
    motion: createMotion(),
    view: { yaw: HOME_YAW, pitch: 0.2, work: null },
    boxes,
    keyboard: createKeyboard(press),
    sounds,
    pointer: { target: new Vector3(0, 1.4, 6), held: false },
    errand: null,
    runs,
    things,
    ease,
    grips: { left: createGrip(), right: createGrip() },
    // At the sink, until a job says otherwise.
    bench: { stand: -0.58, x: -1, close: 'hold', hand: 'left' },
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
    begin(id) {
      if (!asleep()) kits.find((kit) => kit.id === id)?.begin(stage);
    },
    workAt(job, stand) {
      const { motion } = stage;
      const near = Math.abs(motion.z - COUNTER_STAND) < 0.3 && Math.abs(motion.x - stand) < 0.9;
      const route = near ? [] : routeTo({ x: stand, z: COUNTER_STAND });
      stage.bench.stand = stand;
      stage.errand = { route, touch: null, wipe: null, job };
    },
    routeTo,
    newMess() {
      for (const { id } of kits) {
        things[id].reset();
        runs[id].restart();
      }
    },
    startOver() {
      // The turn goes on counting, so that a tab left open cannot bring the old game back.
      if (!write({ ...NEW_SAVE, turn: save.turn + 1 })) return;
      stage.errand = null;
      stage.newMess();
      usePanel.setState({ settling: false, noting: true });
    },
    closeNotice() {
      usePanel.setState({ problem: null });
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

  if (loaded.trouble !== 'none') usePanel.setState({ problem: loaded.trouble });
  let toldBlocked = loaded.trouble === 'blocked';
  for (const kit of kits) {
    const stars = save.done[kit.id];
    if (!stars) continue;
    runs[kit.id].resume(stars);
    kit.finish(things[kit.id]);
  }

  /** The only place that saves. Says whether the game goes on from the new save. */
  function write(next: Save): boolean {
    const result = keep(next);
    if (result === 'older') {
      usePanel.setState({ problem: 'older' });
      return false;
    }
    save = next;
    if (result === 'blocked' && !toldBlocked) {
      toldBlocked = true;
      usePanel.setState({ problem: 'blocked' });
    }
    return true;
  }

  function routeTo(to: Spot) {
    return findRoute(stage.motion, to, BODY_RADIUS, boxes);
  }

  /** On the title, touching the room wakes Bit and does no more than that. */
  function asleep() {
    if (usePanel.getState().awake) return false;
    stage.wake();
    return true;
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
