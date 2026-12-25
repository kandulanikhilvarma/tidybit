import { Vector3, type Camera, type Scene, type WebGLRenderer } from 'three';
import { create } from 'zustand';
import { CHANNELS, type Channel } from '../audio/mixer';
import { createSounds, type LiveSounds } from '../audio/sounds';
import { HOME_YAW, type Close, type View } from '../camera/FollowCamera';
import type { Built, BuiltId, Kit } from '../chores/kit';
import { createRun, type Run } from '../game/chore';
import { EVENING, mayEnd, minutesAt, MORNING, planDay } from '../game/day';
import { doorsOf, doorStep, HOME_PLACE, placedIn, wayTo, type Door } from '../game/house';
import { CARDS } from '../game/chores';
import type { Place } from '../game/places';
import { NEW_SAVE, withChore, withNextDay, type Save } from '../game/save';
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

/**
 * How a day ends: `dusk` closes a curtain, behind which the camera goes to its place and the morning's picture is
 * taken. `tour` shows the room, `evening` what the day brought, and `dawn` hides how the next mess is laid out.
 */
export type Time = 'day' | 'dusk' | 'tour' | 'evening' | 'dawn';

interface Panel extends Settings {
  /** The room has been drawn and Bit can be woken. */
  ready: boolean;
  /** The room could not be loaded or drawn. */
  failed: boolean;
  awake: boolean;
  /** The room Bit is in. */
  place: Place;
  /** Bit is in a doorway, and the page is covered while the rooms change places. */
  crossing: boolean;
  time: Time;
  /** What the browser keeps. It is on the next day as soon as a day ends. */
  save: Save;
  /** The day that just ended, for the evening to look back on. */
  ended: Save | null;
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
  place: HOME_PLACE,
  crossing: false,
  time: 'day',
  save: NEW_SAVE,
  ended: null,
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
  /** Set on the way to another room. Bit waits at the door until that opens, and then goes through. */
  heading?: { to: Place; job?: BuiltId; through: boolean };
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
  /** What Bit cannot walk through, in the room it is in. */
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
  /** The time in the house, which the light follows. */
  minutes: number;
  /** Where the picture of the morning goes. */
  photo: HTMLCanvasElement | null;
  readonly mood: Mood;
  readonly drawerOpen: boolean;
  renderer: WebGLRenderer | null;
  scene: Scene | null;
  camera: Camera | null;
  wake(): void;
  send(to: Vector3, touch: boolean): void;
  wipe(at: Vector3, stretch: Stretch): void;
  /** Sends Bit to another room, and to a chore there. */
  goTo(to: Place, job?: BuiltId): void;
  /** Puts Bit down in the room behind a door, and has it go on with what it was sent for. */
  enter(door: Door): void;
  /** Sends Bit to a chore, in whichever room that is. */
  begin(id: BuiltId): void;
  /** Has Bit stand at the counter and keep at a job there. `stand` is how far along the counter. */
  workAt(job: BuiltId, stand: number): void;
  /** The way round the furniture from where Bit is. */
  routeTo(to: Spot): Spot[];
  newMess(): void;
  /** Ends the day, once enough is done. From here on the game is on the next one. */
  endDay(): void;
  /** Lays the room out as it was in the morning. */
  showMorning(): void;
  /** Leaves the room as Bit left it at the end of the day. */
  showEvening(): void;
  skipTour(): void;
  nextMorning(): void;
  /** Wakes Bit up on the new day. */
  startDay(): void;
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
/** Where a day starts: on the open floor, facing the player. */
const HOME = { x: 0.55, z: 0.1, yaw: 0.2 };
/** Where Bit waits for the evening's pictures: beside the worktops and not in front of them. */
const ASIDE = { x: -1.45, z: -0.8, yaw: 0.6 };
const HANDS_OFF = { right: 0, forward: 0, jog: false, hop: false };
const FACES: Readonly<Partial<Record<Time, Mood>>> = { dusk: 'sleepy', tour: 'proud', evening: 'proud', dawn: 'sleepy' };

/** `solidIn` says what Bit cannot walk through in a room. */
export function createStage(solidIn: (place: Place) => readonly Box[], kits: readonly Kit[]): Stage {
  const sounds = createSounds();
  const loaded = load();
  let { save } = loaded;
  const runs = Object.fromEntries(
    kits.map(({ id, rules }) => [id, createRun(rules, (stars) => finished(id, stars))]),
  ) as Stage['runs'];
  const keyboard = createKeyboard(press);
  const ease: Ease = (hand) => easeOf(levelOf(save.uses[hand]));
  const things = Object.fromEntries(kits.map(({ id, lay }) => [id, lay(() => runs[id].work, ease)])) as Stage['things'];

  const stage: Stage = {
    motion: createMotion(),
    view: { yaw: HOME_YAW, pitch: 0.2, work: null },
    get boxes() {
      return solidIn(usePanel.getState().place);
    },
    // Bit stands still while the day ends.
    keyboard: { ...keyboard, read: () => (usePanel.getState().time === 'day' ? keyboard.read() : HANDS_OFF) },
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
    minutes: MORNING,
    photo: null,
    get mood() {
      const { awake, mood, time } = usePanel.getState();
      return awake ? FACES[time] ?? mood : 'sleepy';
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
      if (asleep()) return;
      const { place } = CARDS[id];
      if (place === usePanel.getState().place) kits.find((kit) => kit.id === id)?.begin(stage);
      else stage.goTo(place, id);
    },
    goTo(to, job) {
      if (asleep()) return;
      const { place } = usePanel.getState();
      const next = wayTo(place, to)?.[0];
      const door = doorsOf(place).find((door) => door.to === next);
      if (door) stage.errand = { route: routeTo(doorStep(door)), touch: null, wipe: null, heading: { to, job, through: false } };
    },
    enter(door) {
      const { place } = usePanel.getState();
      const heading = stage.errand?.heading;
      Object.assign(stage.motion, placedIn(place, door, stage.motion));
      stage.view.work = null;
      stage.errand = null;
      usePanel.setState({ place: door.to });
      if (!heading) return;
      if (heading.to !== door.to) stage.goTo(heading.to, heading.job);
      else if (heading.job) stage.begin(heading.job);
      else stage.errand = { route: [doorStep(doorsOf(door.to).find(({ to }) => to === place)!)], touch: null, wipe: null };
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
    endDay() {
      const { awake, time } = usePanel.getState();
      const today = save;
      if (!awake || time !== 'day' || !mayEnd(planDay(today.day), today.done)) return;
      if (!write(withNextDay(today))) return;
      stage.errand = null;
      stage.pointer.held = false;
      usePanel.setState({ time: 'dusk', ended: today, settling: false });
    },
    showMorning() {
      stage.newMess();
      stage.errand = null;
      usePanel.setState({ place: HOME_PLACE });
      Object.assign(stage.motion, createMotion(), usePanel.getState().time === 'dusk' ? ASIDE : HOME);
      Object.assign(stage.view, { yaw: HOME_YAW, pitch: 0.2, work: null });
      stage.minutes = MORNING;
    },
    showEvening() {
      tidy(usePanel.getState().ended ?? save);
      stage.minutes = EVENING;
    },
    skipTour() {
      if (usePanel.getState().time === 'tour') usePanel.setState({ time: 'evening' });
    },
    nextMorning() {
      if (usePanel.getState().time === 'evening') usePanel.setState({ time: 'dawn' });
    },
    startDay() {
      if (usePanel.getState().time !== 'dawn') return;
      usePanel.setState({ time: 'day', ended: null, noting: true, mood: 'curious' });
      sounds.say('curious');
    },
    startOver() {
      // The turn goes on counting, so that a tab left open cannot bring the old game back.
      if (!write({ ...NEW_SAVE, turn: save.turn + 1 })) return;
      stage.errand = null;
      stage.newMess();
      stage.minutes = MORNING;
      if (usePanel.getState().place !== HOME_PLACE) Object.assign(stage.motion, createMotion(), HOME);
      usePanel.setState({ place: HOME_PLACE, crossing: false, settling: false, noting: true });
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
  usePanel.setState({ save });
  tidy(save);
  stage.minutes = minutesAt(Object.keys(save.done).length);

  /** Finishes the chores that were done that day, without playing them. */
  function tidy({ done }: Save) {
    for (const kit of kits) {
      const stars = done[kit.id];
      if (!stars) continue;
      runs[kit.id].resume(stars);
      kit.finish(things[kit.id]);
    }
  }

  function finished(id: BuiltId, stars: number) {
    const plan = planDay(save.day);
    const could = mayEnd(plan, save.done);
    write(withChore(save, id, stars));
    stage.minutes = minutesAt(Object.keys(save.done).length);
    // The note holds the way to end the day, so it comes back even if it was put away.
    if (!could && mayEnd(plan, save.done)) usePanel.setState({ noting: true });
  }

  /** The only place that saves. Says whether the game goes on from the new save. */
  function write(next: Save): boolean {
    const result = keep(next);
    if (result === 'older') {
      usePanel.setState({ problem: 'older' });
      return false;
    }
    save = next;
    usePanel.setState({ save });
    if (result === 'blocked' && !toldBlocked) {
      toldBlocked = true;
      usePanel.setState({ problem: 'blocked' });
    }
    return true;
  }

  function routeTo(to: Spot) {
    return findRoute(stage.motion, to, BODY_RADIUS, stage.boxes);
  }

  /** On the title, touching the room wakes Bit and does no more than that. While the day ends it does nothing. */
  function asleep() {
    const { awake, time } = usePanel.getState();
    if (awake) return time !== 'day';
    stage.wake();
    return true;
  }

  function press(code: string) {
    if (code === 'Tab') return;
    const { time } = usePanel.getState();
    if (time === 'tour') return stage.skipTour();
    if (time !== 'day' && code !== 'KeyM') return;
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
