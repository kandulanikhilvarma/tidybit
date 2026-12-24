import { expect, test, type Page } from '@playwright/test';
import type { Stage } from '../src/app/stage';

declare global {
  interface Window {
    stage: Stage;
  }
}

const bit = (page: Page) =>
  page.evaluate(() => {
    const { x, y, z, vx, vz } = window.stage.motion;
    return { x, y, z, speed: Math.hypot(vx, vz) };
  });

/** Where a spot on the worktop shows on the page right now. */
const onScreen = (page: Page, x: number, z: number) =>
  page.evaluate(([x, z]) => {
    const { pointer, camera } = window.stage;
    const at = pointer.target.clone().set(x!, 0.9, z!).project(camera!);
    return [((at.x + 1) / 2) * innerWidth, ((1 - at.y) / 2) * innerHeight] as const;
  }, [x, z]);

const clean = (page: Page) => page.evaluate(() => window.stage.things.counters.cleanFraction());

let problems: string[];

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto('/');
  await page.waitForFunction(() => (window.stage.renderer?.info.render.triangles ?? 0) > 20_000);
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByRole('complementary', { name: "June's note" })).toBeVisible();
});

test.afterEach(() => expect(problems).toEqual([]));

test('walks, jogs faster, and stops when the key is let go', async ({ page }) => {
  // From the counter towards the open side, the only straight run long enough to reach full speed.
  await page.evaluate(() => { Object.assign(window.stage.motion, { x: 0, z: -1.2 }); });
  const from = await bit(page);
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(900);
  const walk = await bit(page);
  await page.keyboard.down('ShiftLeft');
  // Watched all the way, because the far wall stops Bit about a second into the jog.
  await expect.poll(async () => (await bit(page)).speed, { intervals: [50] }).toBeGreaterThan(walk.speed * 1.4);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyS');
  expect(Math.hypot(walk.x - from.x, walk.z - from.z)).toBeGreaterThan(0.7);
  await expect.poll(async () => (await bit(page)).speed).toBeLessThan(0.05);
});

test('walks straight across the screen while D is held', async ({ page }) => {
  const view = await page.evaluate(() => window.stage.view.yaw);
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await bit(page)).speed).toBeGreaterThan(0.5);
  // Bit turns while setting off, and takes longer over it on a slow computer.
  await page.waitForFunction(() => Math.abs(window.stage.motion.yawRate) < 0.02);
  const heading = await page.evaluate(() => window.stage.motion.yaw);
  await page.waitForTimeout(700);
  const later = await page.evaluate(() => ({ heading: window.stage.motion.yaw, view: window.stage.view.yaw }));
  expect(later.heading).toBeCloseTo(heading, 1);
  expect(later.view).toBe(view);
});

test('keeps its face turned to the player, whichever way it walks', async ({ page }) => {
  for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
    await page.keyboard.down(key);
    await page.waitForTimeout(1200);
    const away = await page.evaluate(() => {
      const { scene, camera } = window.stage;
      const head = scene!.getObjectByName('head')!.matrixWorld.elements;
      const toX = camera!.position.x - head[12]!;
      const toZ = camera!.position.z - head[14]!;
      const facing = (head[8]! * toX + head[10]! * toZ) / (Math.hypot(head[8]!, head[10]!) * Math.hypot(toX, toZ));
      return Math.acos(Math.min(1, facing));
    });
    await page.keyboard.up(key);
    expect(away, key).toBeLessThan(1.1);
  }
});

test('walks to a clicked spot and stands there', async ({ page }) => {
  await page.mouse.click(420, 560);
  const goal = await page.evaluate(() => ({ ...window.stage.errand!.route.at(-1)! }));
  expect(Math.hypot(goal.x, goal.z)).toBeGreaterThan(0.5);
  await expect.poll(async () => {
    const { x, z } = await bit(page);
    return Math.hypot(x - goal.x, z - goal.z);
  }).toBeLessThan(0.08);
  await expect.poll(async () => (await bit(page)).speed).toBeLessThan(0.05);
});

test('hops and lands', async ({ page }) => {
  await page.keyboard.down('Space');
  await expect.poll(async () => (await bit(page)).y, { intervals: [30] }).toBeGreaterThan(0.1);
  await page.keyboard.up('Space');
  await expect.poll(async () => (await bit(page)).y).toBe(0);
});

test('hops on Space after a click on a button, and presses a button reached with Tab', async ({ page }) => {
  const drawer = page.getByRole('button', { name: 'Drawer' });
  await drawer.click();
  await page.keyboard.down('Space');
  await expect.poll(async () => (await bit(page)).y).toBeGreaterThan(0.03);
  await page.keyboard.up('Space');
  await expect(drawer).toHaveAttribute('aria-pressed', 'true');
  await drawer.focus();
  await page.keyboard.press('Space');
  await expect(drawer).toHaveAttribute('aria-pressed', 'false');
});

test('stops when the window loses focus with a key held', async ({ page }) => {
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect.poll(async () => (await bit(page)).speed).toBeLessThan(0.05);
});

test('never walks through walls or furniture', async ({ page }) => {
  await page.keyboard.down('ShiftLeft');
  for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyW']) {
    await page.keyboard.down(key);
    await page.waitForTimeout(1100);
    await page.keyboard.up(key);
    const { x, z } = await bit(page);
    expect(Math.abs(x), key).toBeLessThan(2.7);
    expect(z, key).toBeLessThan(2);
    expect(z, key).toBeGreaterThan(-1.35);
    const gap = await page.evaluate(() => Math.min(...window.stage.boxes.map((box) => Math.hypot(
      Math.max(Math.abs(window.stage.motion.x - box.x) - box.halfX, 0),
      Math.max(Math.abs(window.stage.motion.z - box.z) - box.halfZ, 0),
    ))));
    expect(gap, key).toBeGreaterThan(0.3);
  }
});

test('walks up to the sink and puts a hand on it when clicked', async ({ page }) => {
  await page.evaluate(() => {
    const { pointer } = window.stage;
    pointer.held = false;
    window.stage.send(pointer.target.clone().set(-1, 0.92, -1.75), true);
  });
  await expect.poll(async () => page.evaluate(() => {
    const { scene, motion } = window.stage;
    const near = ['handL', 'handR'].map((name) => {
      const at = scene!.getObjectByName(name)!.matrixWorld.elements;
      return Math.hypot(at[12]! + 1, at[13]! - 0.92, at[14]! + 1.75);
    });
    return motion.z < -1 && Math.min(...near) < 0.22;
  })).toBe(true);
});

test('wipes away only the grime the cloth goes over', async ({ page }) => {
  await page.evaluate(() => {
    const { stage } = window;
    const path: [number, number, number, number][] = [];
    const before = stage.things.counters.left.slice();
    const wipe = stage.things.counters.wipe;
    stage.things.counters.wipe = (x0, z0, x1, z1, radius) => {
      path.push([x0, z0, x1, z1]);
      return wipe(x0, z0, x1, z1, radius);
    };
    Object.assign(window, { path, before });
  });
  await page.mouse.move(...await onScreen(page, -0.3, -1.85));
  await page.mouse.down();
  await expect.poll(async () => page.evaluate(() => window.stage.cloth.down)).toBe(true);
  // Lets the camera finish leaning in.
  await page.waitForTimeout(1200);
  for (let i = 0; i <= 30; i++) {
    await page.mouse.move(...await onScreen(page, -0.3 + i * 0.015, -1.85 + 0.1 * Math.sin(i / 3)));
  }
  await page.mouse.up();
  const seen = await page.evaluate(() => {
    const { path, before } = window as unknown as { path: [number, number, number, number][]; before: Uint8Array };
    const { left, columns, x0, z0 } = window.stage.things.counters;
    const toLine = (x: number, z: number, [ax, az, bx, bz]: [number, number, number, number]) => {
      const long = (bx - ax) ** 2 + (bz - az) ** 2;
      const t = long === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / long));
      return Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
    };
    let furthest = 0;
    let wiped = 0;
    left.forEach((now, i) => {
      if (now === before[i]) return;
      wiped++;
      const x = x0 + ((i % columns) + 0.5) * 0.005;
      const z = z0 + (Math.floor(i / columns) + 0.5) * 0.005;
      furthest = Math.max(furthest, Math.min(...path.map((line) => toLine(x, z, line))));
    });
    return { furthest, wiped };
  });
  expect(seen.wiped).toBeGreaterThan(1500);
  // The cloth is 8 cm from middle to edge, and a square of grime is half a centimetre wide.
  expect(seen.furthest).toBeLessThan(0.085);
  expect(await clean(page)).toBeGreaterThan(0.05);
});

test('scrubs a stain on one click', async ({ page }) => {
  await page.mouse.click(...await onScreen(page, -0.36, -1.76));
  await expect.poll(() => clean(page)).toBeGreaterThan(0.01);
  await expect.poll(async () => page.evaluate(() => window.stage.errand)).toBeNull();
});

/** Cleans row by row until at least this much is gone, without Bit. */
const cleanTo = (page: Page, enough: number) =>
  page.evaluate((enough) => {
    const dirt = window.stage.things.counters;
    for (let i = 0; dirt.cleanFraction() < enough; i++) {
      const x = -2.2 + (i % 26) * 0.2;
      const z = -2.12 + (Math.floor(i / 26) % 9) * 0.06;
      dirt.wipe(x, z, x + 0.2, z, 0.08);
    }
  }, enough);

test("keeps Bit's whole head on a phone screen while it wipes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.mouse.move(...await onScreen(page, -0.3, -1.8));
  await page.mouse.down();
  await page.waitForTimeout(2500);
  const edges = await page.evaluate(() => {
    const { scene, camera, pointer } = window.stage;
    const middle = scene!.getObjectByName('head')!.getWorldPosition(pointer.target.clone());
    const right = pointer.target.clone().setFromMatrixColumn(camera!.matrixWorld, 0);
    return [-0.24, 0.24].map((side) => middle.clone().addScaledVector(right, side).project(camera!).x);
  });
  await page.mouse.up();
  expect(await page.evaluate(() => window.stage.view.work)).not.toBeNull();
  expect(edges[0]).toBeGreaterThan(-1);
  expect(edges[1]).toBeLessThan(1);
});

test('points at the mess until Bit starts wiping', async ({ page }) => {
  const hint = page.locator('.hint');
  await expect(hint).toHaveAttribute('data-shown', 'true');
  await expect(hint).toBeInViewport({ ratio: 1 });
  await page.mouse.click(...await onScreen(page, -0.36, -1.76));
  await expect(hint).toHaveAttribute('data-shown', 'false');
  await expect(page.getByRole('complementary', { name: 'Chore' })).toBeVisible();
});

test('gives the first star at 75 percent and lets the player go on', async ({ page }) => {
  await cleanTo(page, 0.75);
  await page.mouse.click(...await onScreen(page, -0.36, -1.76));
  const note = page.getByRole('complementary', { name: 'Chore' });
  await expect(note).toBeVisible();
  await expect(note.getByRole('img', { name: 'Earned' })).toHaveCount(1);
  expect(await page.evaluate(() => window.stage.runs.counters.over)).toBe(false);
});

test('counts a press as one wipe, and only when grime comes off', async ({ page }) => {
  const wipes = () => page.evaluate(() => window.stage.runs.counters.work.wipes);
  await page.mouse.move(...await onScreen(page, -0.3, -1.85));
  await page.mouse.down();
  await page.waitForTimeout(1500);
  for (let i = 0; i <= 20; i++) await page.mouse.move(...await onScreen(page, -0.3 + i * 0.02, -1.85));
  expect(await wipes()).toBe(1);
  await page.mouse.up();
  // A second press on a patch with nothing left on it.
  await page.evaluate(() => {
    for (let z = -2.1; z < -1.65; z += 0.03) for (let pass = 0; pass < 3; pass++) window.stage.things.counters.wipe(-0.5, z, 0.4, z, 0.08);
  });
  await page.mouse.down();
  for (let i = 15; i >= 8; i--) await page.mouse.move(...await onScreen(page, -0.3 + i * 0.02, -1.85));
  await page.mouse.up();
  expect(await wipes()).toBe(1);
});

test('hides stars and goals when they are switched off', async ({ page }) => {
  await page.keyboard.press('KeyT');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('switch', { name: 'Stars and goals' })).not.toBeChecked();
  await page.keyboard.press('Escape');
  await cleanTo(page, 0.95);
  const note = page.getByRole('complementary', { name: 'Chore' });
  await expect(note.getByText('All clean')).toBeVisible();
  await expect(note.getByRole('img')).toHaveCount(0);
});

test('finishes at 95 percent and gets dirty again on request', async ({ page }) => {
  await cleanTo(page, 0.95);
  const note = page.getByRole('complementary', { name: 'Chore' });
  await expect(note.getByText('All clean')).toBeVisible();
  await expect(note.getByRole('img', { name: 'Earned' })).toHaveCount(3);
  expect(await page.evaluate(() => window.stage.things.counters.left.every((v) => v === 0))).toBe(true);
  await page.keyboard.press('KeyR');
  expect(await clean(page)).toBe(0);
  expect(await page.evaluate(() => [window.stage.runs.counters.stars, window.stage.runs.counters.over])).toEqual([0, false]);
});

/** The loudest the game got over the next second and a half, from 0 to 1. */
const loudness = (page: Page) =>
  page.evaluate(async () => {
    const { out } = window.stage.sounds;
    const ear = out.context.createAnalyser();
    out.connect(ear);
    const wave = new Float32Array(ear.fftSize);
    let peak = 0;
    for (let i = 0; i < 50; i++) {
      ear.getFloatTimeDomainData(wave);
      peak = Math.max(peak, ...wave.map(Math.abs));
      await new Promise((done) => setTimeout(done, 30));
    }
    out.disconnect(ear);
    return peak;
  });

test('plays music, and each volume slider turns its own sounds down', async ({ page }) => {
  await page.waitForTimeout(1200);
  expect(await loudness(page)).toBeGreaterThan(0.02);
  await page.keyboard.press('Escape');
  const panel = page.getByRole('region', { name: 'Settings' });
  await expect(panel).toBeVisible();
  await panel.getByRole('slider', { name: 'Music' }).fill('0');
  await panel.getByRole('slider', { name: 'Room' }).fill('0');
  // The last notes have to ring out of the room echo.
  await page.waitForTimeout(1200);
  expect(await loudness(page)).toBeLessThan(0.001);
  const [voice] = await Promise.all([loudness(page), page.evaluate(() => window.stage.setMood('proud'))]);
  expect(voice).toBeGreaterThan(0.05);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('moves a slider with the arrow keys and not Bit', async ({ page }) => {
  await page.keyboard.press('Escape');
  const slider = page.getByRole('slider', { name: 'Music' });
  const [from, before] = [await bit(page), Number(await slider.inputValue())];
  await slider.focus();
  await page.keyboard.press('ArrowRight', { delay: 300 });
  expect(Number(await slider.inputValue())).toBeGreaterThan(before);
  const now = await bit(page);
  expect(Math.hypot(now.x - from.x, now.z - from.z)).toBeLessThan(0.01);
});

test('brings one more player into the band for each finished chore', async ({ page }) => {
  await page.evaluate(() => {
    const { sounds, things } = window.stage;
    const play = sounds.band;
    Object.assign(sounds, { band: (size: number) => { document.body.dataset.band = String(size); play(size); } });
    Object.assign(window, { scrub: () => { for (let z = -2.2; z < -1.6; z += 0.04) things.counters.wipe(-3, z, 3, z, 0.05, 99); } });
  });
  const band = page.locator('body');
  await expect(band).toHaveAttribute('data-band', '1');
  await page.evaluate(() => (window as unknown as { scrub(): void }).scrub());
  await expect(band).toHaveAttribute('data-band', '2');
  await page.keyboard.press('KeyR');
  await expect(band).toHaveAttribute('data-band', '1');
});

test("sends Bit to a chore from June's note and ticks it off", async ({ page }) => {
  const note = page.getByRole('complementary', { name: "June's note" });
  await expect(note).toBeVisible();
  await expect(note.getByRole('listitem')).toHaveCount(3);
  await note.getByRole('button', { name: 'Wash the dishes' }).click();
  await expect(page.getByRole('complementary', { name: 'Chore' })).toContainText('Wash the dishes', { timeout: 15_000 });
  await expect(note).toBeHidden();

  await page.evaluate(() => {
    window.stage.errand = null;
    for (let z = -2.2; z < -1.6; z += 0.04) window.stage.things.counters.wipe(-3, z, 3, z, 0.05, 99);
  });
  await expect(note).toBeVisible({ timeout: 15_000 });
  await expect(note.getByRole('button', { name: 'Wipe the worktops' })).toBeDisabled();
  await expect(note).toContainText('All clean');
  await page.keyboard.press('KeyN');
  await expect(note).toBeHidden();
});

test('goes to the worst of the mess, clear of it', async ({ page }) => {
  const [worst] = await page.evaluate(() => window.stage.things.counters.heaps());
  await page.getByRole('button', { name: 'Wipe the worktops' }).click();
  await expect.poll(async () => (await bit(page)).z, { timeout: 15_000 }).toBeLessThan(-1.2);
  await expect.poll(async () => (await bit(page)).speed).toBeLessThan(0.05);
  expect(Math.abs((await bit(page)).x - worst!.x)).toBeLessThan(0.9);
  await expect(page.getByText('Hold and drag to wipe')).toHaveAttribute('data-shown', 'true');
});

test('remembers the settings after a reload', async ({ page }) => {
  await page.keyboard.press('Escape');
  await page.getByRole('slider', { name: 'Music' }).fill('25');
  await page.getByRole('switch', { name: 'Stars and goals' }).click();
  await page.keyboard.press('KeyM');
  await page.reload();
  // The settings open on the title too, and do not wake Bit.
  await page.getByRole('button', { name: 'New game' }).waitFor();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('slider', { name: 'Music' })).toHaveValue('25');
  await expect(page.getByRole('switch', { name: 'Stars and goals' })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Sound' })).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
});

test('shows every mood and opens the drawer', async ({ page }) => {
  await page.keyboard.press('Escape');
  for (const name of ['Focused', 'Proud', 'Startled', 'Sleepy', 'Embarrassed', 'Delighted', 'Low battery', 'Curious']) {
    const button = page.getByRole('button', { name });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
  await page.keyboard.press('Digit3');
  await expect(page.getByRole('button', { name: 'Proud' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('KeyE');
  await expect(page.getByRole('button', { name: 'Drawer' })).toHaveAttribute('aria-pressed', 'true');
});

test('cannot be scrolled out of place', async ({ page }) => {
  // The browser scrolls a page by itself to show a button, even one that is still sliding in.
  const moved = await page.evaluate(() => {
    document.querySelector('.title')!.scrollIntoView();
    document.querySelector('.note')!.scrollIntoView();
    window.scrollTo(0, 500);
    return [window.scrollY, document.querySelector('canvas')!.getBoundingClientRect().top];
  });
  expect(moved).toEqual([0, 0]);
});

test('keeps inside the drawing budget', async ({ page }) => {
  const { calls, triangles } = await page.evaluate(() => window.stage.renderer!.info.render);
  expect(calls).toBeLessThanOrEqual(150);
  expect(triangles).toBeLessThanOrEqual(250_000);
});

/** Where a point in the room shows on the page. */
const spotAt = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(([x, y, z]) => {
    const { pointer, camera } = window.stage;
    const at = pointer.target.clone().set(x!, y!, z!).project(camera!);
    return [((at.x + 1) / 2) * innerWidth, ((1 - at.y) / 2) * innerHeight] as const;
  }, [x, y, z]);

test.describe('dishes', () => {
  /** Where a point on the dish in Bit's hand shows on the page. */
  const onDish = async (page: Page, x: number, z: number) => {
    const pose = await page.evaluate(() => ({ ...window.stage.things.dishes.dish!.pose }));
    return spotAt(page, pose.x + x, pose.y - Math.sin(pose.tilt) * z, pose.z + Math.cos(pose.tilt) * z);
  };
  const reach = (page: Page, phase: string) =>
    page.waitForFunction((phase) => window.stage.things.dishes.phase === phase, phase);
  const start = async (page: Page) => {
    await page.mouse.click(...await spotAt(page, -1.2, 0.95, -1.95));
    await reach(page, 'scrub');
    await page.waitForTimeout(900);
  };
  /** Rings from the rim inwards and out again. The camera stands still by now, so one look is enough to plan them. */
  const scrub = async (page: Page) => {
    const path = await page.evaluate(() => {
      const { pointer, camera, things } = window.stage;
      const { x, y, z, tilt } = things.dishes.dish!.pose;
      return Array.from({ length: 200 }, (_, i) => {
        const a = i * 0.45;
        const away = 0.066 + 0.052 * Math.cos(a * 0.17);
        const down = Math.sin(a) * away;
        const at = pointer.target.clone()
          .set(x + Math.cos(a) * away, y - Math.sin(tilt) * down, z + Math.cos(tilt) * down).project(camera!);
        return [((at.x + 1) / 2) * innerWidth, ((1 - at.y) / 2) * innerHeight] as const;
      });
    });
    await page.mouse.move(...path[0]!);
    await page.mouse.down();
    for (const [i, [x, y]] of path.entries()) {
      await page.mouse.move(x, y);
      if (i % 10 === 9 && await page.evaluate(() => window.stage.things.dishes.phase !== 'scrub')) break;
    }
    await page.mouse.up();
  };

  test('washes a dish by hand from the sink to the rack', async ({ page }) => {
    test.slow();
    const tag = page.locator('.tag[data-job=dishes]');
    await expect(tag).toHaveText('Wash up');
    await start(page);
    await expect(tag).toHaveText('Scrub in circles');
    await scrub(page);
    await expect(tag).toHaveText('Press the tap');
    await expect(tag).toHaveAttribute('data-shown', 'true');
    await page.mouse.click(...await spotAt(page, -1, 1.12, -2.1));
    await reach(page, 'rack');
    await expect(tag).toHaveText('Drag it to the rack');
    await page.waitForTimeout(500);
    const [x, y] = await onDish(page, 0, 0);
    const [toX, toY] = await spotAt(page, -1.75, 1.05, -1.85);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(toX, toY, { steps: 25 });
    await page.mouse.up();
    await expect(page.getByRole('complementary', { name: 'Chore' }).getByText('1 of 5 washed')).toBeVisible();
    expect(await page.evaluate(() => window.stage.runs.dishes.work)).toEqual({ racked: 1, spotty: 0, chipped: 0, circled: 1 });
  });

  test('keeps both hands on the job', async ({ page }) => {
    await start(page);
    await page.mouse.move(...await onDish(page, 0.05, 0));
    await page.mouse.down();
    await page.waitForTimeout(500);
    const gaps = await page.evaluate(() => (['left', 'right'] as const).map((side) => {
      const { grips, scene, pointer } = window.stage;
      const wrist = scene!.getObjectByName(side === 'left' ? 'handL' : 'handR');
      return wrist!.getWorldPosition(pointer.target.clone()).distanceTo(grips[side].at);
    }));
    await page.mouse.up();
    for (const gap of gaps) expect(gap).toBeLessThan(0.13);
  });

  test('puts the dish back when Bit is sent away, and keeps it as clean as it was', async ({ page }) => {
    await start(page);
    await page.mouse.move(...await onDish(page, 0.05, 0));
    await page.mouse.down();
    for (let a = 0; a < 8; a += 0.45) await page.mouse.move(...await onDish(page, Math.cos(a) * 0.05, Math.sin(a) * 0.05));
    await page.mouse.up();
    const before = await page.evaluate(() => window.stage.things.dishes.dishes[0]!.dirt.cleanFraction());
    expect(before).toBeGreaterThan(0.1);
    await page.keyboard.press('KeyS', { delay: 500 });
    expect(await page.evaluate(() => [window.stage.things.dishes.phase, window.stage.things.dishes.dishes[0]!.place])).toEqual(['idle', 'sink']);
    expect(await page.evaluate(() => window.stage.things.dishes.dishes[0]!.dirt.cleanFraction())).toBe(before);
  });
});

test.describe('breakfast', () => {
  const PAN = [1.465, 0.96, -1.83] as const;
  const BOWL = [2.14, 0.98, -1.8] as const;
  const reach = (page: Page, phase: string) =>
    page.waitForFunction((phase) => window.stage.things.breakfast.phase === phase, phase);
  const start = async (page: Page) => {
    await page.mouse.click(...await spotAt(page, 1.465, 0.98, -1.8));
    await reach(page, 'crack');
    await page.waitForTimeout(900);
  };
  const crack = async (page: Page) => {
    for (let egg = 1; egg <= 2; egg++) {
      await reach(page, 'crack');
      await page.mouse.click(...await spotAt(page, ...BOWL));
      await page.waitForFunction(() => window.stage.things.breakfast.knocked);
      await page.waitForTimeout(400);
      await page.mouse.click(...await spotAt(page, ...BOWL));
      await page.waitForFunction((egg) => window.stage.things.breakfast.cracked === egg, egg);
    }
  };
  const whisk = async (page: Page) => {
    await reach(page, 'whisk');
    await page.waitForTimeout(900);
    const round = await page.evaluate(() => {
      const { pointer, camera } = window.stage;
      return Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        const at = pointer.target.clone().set(2.14 + Math.cos(a) * 0.045, 0.95, -1.8 + Math.sin(a) * 0.045).project(camera!);
        return [((at.x + 1) / 2) * innerWidth, ((1 - at.y) / 2) * innerHeight] as const;
      });
    });
    await page.mouse.move(...round[0]!);
    await page.mouse.down();
    for (let i = 0; i < 400 && await page.evaluate(() => window.stage.things.breakfast.phase === 'whisk'); i++) {
      await page.mouse.move(...round[i % 10]!);
    }
    await page.mouse.up();
  };
  const pour = async (page: Page) => {
    await reach(page, 'pour');
    await page.mouse.move(...await spotAt(page, ...PAN));
    await page.mouse.down();
    await reach(page, 'cook');
    await page.mouse.up();
  };
  const golden = (page: Page) => page.waitForFunction(() => {
    const { cake, phase } = window.stage.things.breakfast;
    return phase === 'cook' && cake !== null && cake.sides[cake.down] >= 1;
  });

  test('makes a golden pancake from two eggs', async ({ page }) => {
    test.slow();
    const tag = page.locator('.tag[data-job=breakfast]');
    await expect(tag).toHaveAttribute('data-shown', 'true');
    await start(page);
    await expect(page.getByRole('complementary', { name: 'Chore' })).toContainText('0 of 2 eggs cracked');
    await crack(page);
    await whisk(page);
    await pour(page);
    await golden(page);
    const [x, y] = await spotAt(page, ...PAN);
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let k = 1; k <= 3; k++) await page.mouse.move(x, y - k * 45);
    await page.mouse.up();
    await page.waitForFunction(() => window.stage.things.breakfast.cake?.flips === 1);
    await golden(page);
    await page.mouse.click(...await spotAt(page, 1.83, 0.93, -1.8));
    await page.waitForFunction(() => window.stage.runs.breakfast.work.served === 1);
    expect(await page.evaluate(() => window.stage.runs.breakfast.work)).toMatchObject({ served: 1, pale: 0, burnt: 0 });
    await expect(page.getByRole('complementary', { name: 'Chore' })).toContainText('1 of 3 pancakes made');
    const { calls, triangles } = await page.evaluate(() => window.stage.renderer!.info.render);
    expect(calls).toBeLessThanOrEqual(150);
    expect(triangles).toBeLessThanOrEqual(250_000);
  });

  test('keeps the eggs in the bowl when Bit is sent away', async ({ page }) => {
    test.slow();
    await start(page);
    await crack(page);
    await reach(page, 'whisk');
    await page.keyboard.press('KeyS', { delay: 500 });
    expect(await page.evaluate(() => [window.stage.things.breakfast.phase, window.stage.things.breakfast.cracked, window.stage.errand])).toEqual(['idle', 2, null]);
    await page.getByRole('button', { name: 'New mess' }).click();
    expect(await page.evaluate(() => window.stage.things.breakfast.cracked)).toBe(0);
  });

  test("keeps Bit's face and the plate on a phone screen", async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.stage.begin('breakfast'));
    await reach(page, 'crack');
    await page.waitForTimeout(900);
    await crack(page);
    await whisk(page);
    await pour(page);
    await page.waitForTimeout(2000);
    const [head, plate] = await page.evaluate(() => {
      const { scene, camera, pointer } = window.stage;
      const across = (at: typeof pointer.target) => ((at.project(camera!).x + 1) / 2) * innerWidth;
      return [across(scene!.getObjectByName('head')!.getWorldPosition(pointer.target.clone())), across(pointer.target.clone().set(1.93, 0.92, -1.8))];
    });
    expect(head).toBeGreaterThan(40);
    expect(plate).toBeLessThan(390);
  });
});

test.describe('the save', () => {
  const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('tidybit.save') ?? 'null'));
  const cleanWorktops = (page: Page) => page.evaluate(() => {
    for (let z = -2.2; z < -1.6; z += 0.04) window.stage.things.counters.wipe(-3, z, 3, z, 0.05, 99);
  });
  const comeBack = async (page: Page) => {
    await page.reload();
    await page.getByRole('button', { name: 'Continue' }).click();
  };
  const listed = (page: Page, name: string) => page.getByRole('complementary', { name: "June's note" }).getByRole('button', { name });
  const notice = (page: Page) => page.getByRole('alert');

  test('keeps a finished chore, and only starts the one in hand again', async ({ page }) => {
    test.slow();
    await cleanWorktops(page);
    await expect(listed(page, 'Wipe the worktops')).toBeDisabled();
    const after = await saved(page);
    expect(after).toMatchObject({ turn: 1, day: 1, done: { counters: 3 }, bolts: 20, uses: { wipe: 1, scrub: 0 } });
    // An egg cracked into the bowl is work in hand. It writes nothing.
    await page.evaluate(() => window.stage.begin('breakfast'));
    await page.waitForFunction(() => window.stage.things.breakfast.phase === 'crack', null, { timeout: 15_000 });
    await page.mouse.move(700, 480);
    for (let i = 0; i < 2; i++) await page.mouse.click(700, 480, { delay: 80 });
    await page.waitForFunction(() => window.stage.things.breakfast.cracked === 1);
    expect(await saved(page)).toEqual(after);

    await comeBack(page);
    await expect(listed(page, 'Wipe the worktops')).toBeDisabled();
    await expect(listed(page, 'Wipe the worktops').getByRole('img', { name: '3 of 3 stars' })).toBeVisible();
    await expect(listed(page, 'Make breakfast')).toBeEnabled();
    expect(await clean(page)).toBe(1);
    expect(await page.evaluate(() => window.stage.things.breakfast.cracked)).toBe(0);
    await expect(notice(page)).toBeHidden();
    // Coming back is not progress, and neither is a new mess.
    await page.keyboard.press('KeyR');
    await expect(listed(page, 'Wipe the worktops')).toBeEnabled();
    expect(await saved(page)).toEqual(after);
    // The same chore again on the same day is practice. It pays nothing more.
    await cleanWorktops(page);
    await expect(listed(page, 'Wipe the worktops')).toBeDisabled();
    expect(await saved(page)).toMatchObject({ turn: 2, bolts: 20, uses: { wipe: 2 } });
  });

  test('wipes with a wider cloth after much practice', async ({ page }) => {
    /** How wide the cloth rubs, and how wide it is drawn. */
    const cloth = async () => {
      await page.evaluate(() => {
        const { counters } = window.stage.things;
        const { wipe } = counters;
        counters.wipe = (x0, z0, x1, z1, radius) => {
          Object.assign(window, { rubbed: radius });
          return wipe(x0, z0, x1, z1, radius);
        };
      });
      await page.mouse.move(...await onScreen(page, -0.3, -1.85));
      await page.mouse.down();
      await expect.poll(async () => page.evaluate(() => window.stage.cloth.down)).toBe(true);
      // Lets the camera finish leaning in, and the cloth finish unfolding.
      await page.waitForTimeout(1200);
      for (let i = 0; i <= 12; i++) await page.mouse.move(...await onScreen(page, -0.3 + i * 0.015, -1.85));
      await page.waitForFunction(() => 'rubbed' in window);
      await page.waitForTimeout(600);
      const seen = await page.evaluate(() => ({
        rubbed: (window as unknown as { rubbed: number }).rubbed,
        drawn: window.stage.scene!.getObjectByName('cloth')!.scale.x,
      }));
      await page.mouse.up();
      return seen;
    };
    const first = await cloth();
    expect(first.rubbed).toBeCloseTo(0.08, 5);
    expect(first.drawn).toBeCloseTo(1, 1);
    await page.evaluate(() => localStorage.setItem('tidybit.save', JSON.stringify({ version: 1, turn: 30, day: 2, uses: { wipe: 14 } })));
    await comeBack(page);
    const later = await cloth();
    expect(later.rubbed).toBeCloseTo(0.1, 5);
    expect(later.drawn).toBeCloseTo(1.25, 1);
  });

  test('does not write over another tab that is further along', async ({ page }) => {
    // What the other tab leaves behind when it finishes the dishes first.
    const theirs = { version: 1, turn: 1, done: { dishes: 2 } };
    await page.evaluate((save) => localStorage.setItem('tidybit.save', JSON.stringify(save)), theirs);
    await cleanWorktops(page);
    await expect(notice(page)).toContainText('open somewhere else');
    expect(await saved(page)).toEqual(theirs);
    await notice(page).getByRole('button', { name: 'Load that progress' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(listed(page, 'Wash the dishes')).toBeDisabled();
    await expect(listed(page, 'Wipe the worktops')).toBeEnabled();
    await expect(notice(page)).toBeHidden();
  });

  test('plays on when the browser stores nothing, and says so once', async ({ page }) => {
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
    await cleanWorktops(page);
    await expect(listed(page, 'Wipe the worktops')).toBeDisabled();
    await expect(notice(page)).toContainText('does not let tidybit save');
    await notice(page).getByRole('button', { name: 'Close' }).click();
    await page.keyboard.press('KeyR');
    await expect(listed(page, 'Wipe the worktops')).toBeEnabled();
    await cleanWorktops(page);
    await expect(listed(page, 'Wipe the worktops')).toBeDisabled();
    await expect(notice(page)).toBeHidden();
  });

  test('says so when the save is damaged, and keeps the old text', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('tidybit.save', '{"version":1,"turn":12,"do'));
    await page.reload();
    await expect(notice(page)).toContainText('could not be read');
    await page.getByRole('button', { name: 'New game' }).click();
    await expect(listed(page, 'Wipe the worktops')).toBeEnabled();
    expect(await page.evaluate(() => localStorage.getItem('tidybit.save.old'))).toBe('{"version":1,"turn":12,"do');
  });

  test('starts over from the settings, and asks first', async ({ page }) => {
    await cleanWorktops(page);
    await expect(listed(page, 'Wipe the worktops')).toBeDisabled();
    const settings = page.getByRole('region', { name: 'Settings' });
    await page.keyboard.press('Escape');
    await settings.getByRole('button', { name: 'Start over' }).click();
    await expect(settings).toContainText('cannot be undone');
    await settings.getByRole('button', { name: 'Keep playing' }).click();
    expect(await saved(page)).toMatchObject({ turn: 1, done: { counters: 3 } });
    await settings.getByRole('button', { name: 'Start over' }).click();
    await settings.getByRole('button', { name: 'Start over' }).click();
    await expect(settings).toBeHidden();
    await expect(listed(page, 'Wipe the worktops')).toBeEnabled();
    expect(await clean(page)).toBe(0);
    expect(await saved(page)).toMatchObject({ turn: 2, done: {} });
  });

  test('does not start over when another tab is further along, and says so on a phone too', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const theirs = { version: 1, turn: 5, done: { dishes: 2 } };
    await page.evaluate((save) => localStorage.setItem('tidybit.save', JSON.stringify(save)), theirs);
    await page.keyboard.press('Escape');
    const settings = page.getByRole('region', { name: 'Settings' });
    await settings.getByRole('button', { name: 'Start over' }).click();
    await settings.getByRole('button', { name: 'Start over' }).click();
    expect(await saved(page)).toEqual(theirs);
    // The settings are still open, and must not cover it.
    await notice(page).getByRole('button', { name: 'Close' }).click();
    await expect(notice(page)).toBeHidden();
  });
});

/** These start before Bit is woken, so they load the page themselves. */
test.describe('title', () => {
  test('shows how far the kitchen has loaded, and only then lets Bit wake', async ({ page }) => {
    let open = () => {};
    const gate = new Promise<void>((resolve) => { open = resolve; });
    await page.route('**/kitchen.glb', async (route) => { await gate; await route.continue(); });
    await page.reload();
    const loading = page.getByRole('button', { name: 'Opening the kitchen' });
    await expect(loading).toBeDisabled();
    // The robot is in and the room is not.
    await expect.poll(() => page.getByRole('progressbar').evaluate((bar: HTMLProgressElement) => bar.value)).toBeCloseTo(0.396, 2);
    await page.keyboard.press('KeyW');
    await expect(loading).toBeVisible();
    open();
    await expect(page.getByRole('button', { name: 'New game' })).toBeEnabled();
  });

  test('says so when the kitchen cannot be loaded', async ({ page }) => {
    await page.route('**/kitchen.glb', (route) => route.abort());
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('The kitchen did not open');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    // The failed request and the error it causes are the point of this test.
    problems = [];
  });

  test('says so when the code of the game does not arrive', async ({ page }) => {
    await page.route('**/assets/index-*.js', (route) => route.abort());
    await page.reload();
    await expect(page.getByText('tidybit did not load.')).toBeVisible();
    await page.unroute('**/assets/index-*.js');
    await page.getByRole('link', { name: 'Try again' }).click();
    await expect(page.getByRole('button', { name: 'New game' })).toBeEnabled({ timeout: 15_000 });
    // The browser reports the request that was stopped on purpose.
    problems = [];
  });

  test('lets Bit sleepwalk, and a click on the room only wakes it', async ({ page }) => {
    await page.reload();
    await page.getByRole('button', { name: 'New game' }).waitFor();
    await expect.poll(async () => { const { x, z } = await bit(page); return Math.hypot(x, z); }, { timeout: 15_000 }).toBeGreaterThan(0.5);
    await page.mouse.click(700, 500);
    await expect(page.getByRole('complementary', { name: "June's note" })).toBeVisible();
    expect(await page.evaluate(() => window.stage.errand)).toBeNull();
  });
});
