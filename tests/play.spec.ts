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

const clean = (page: Page) => page.evaluate(() => window.stage.dirt.cleanFraction());

let problems: string[];

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto('/');
  await page.waitForFunction(() => (window.stage.renderer?.info.render.triangles ?? 0) > 20_000);
  await page.getByRole('button', { name: 'Wake Bit' }).click();
  await expect(page.getByRole('navigation', { name: "Bit's mood" })).toBeVisible();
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
  await page.waitForTimeout(500);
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
    const before = stage.dirt.left.slice();
    const wipe = stage.dirt.wipe;
    stage.dirt.wipe = (x0, z0, x1, z1, radius) => {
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
    const { left, columns, x0, z0 } = window.stage.dirt;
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
    const { dirt } = window.stage;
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
  expect(await page.evaluate(() => window.stage.counters.over)).toBe(false);
});

test('counts a press as one wipe, and only when grime comes off', async ({ page }) => {
  const wipes = () => page.evaluate(() => window.stage.counters.work.wipes);
  await page.mouse.move(...await onScreen(page, -0.3, -1.85));
  await page.mouse.down();
  await page.waitForTimeout(1500);
  for (let i = 0; i <= 20; i++) await page.mouse.move(...await onScreen(page, -0.3 + i * 0.02, -1.85));
  expect(await wipes()).toBe(1);
  await page.mouse.up();
  // A second press on a patch with nothing left on it.
  await page.evaluate(() => {
    for (let z = -2.1; z < -1.65; z += 0.03) for (let pass = 0; pass < 3; pass++) window.stage.dirt.wipe(-0.5, z, 0.4, z, 0.08);
  });
  await page.mouse.down();
  for (let i = 15; i >= 8; i--) await page.mouse.move(...await onScreen(page, -0.3 + i * 0.02, -1.85));
  await page.mouse.up();
  expect(await wipes()).toBe(1);
});

test('hides stars and goals when they are switched off', async ({ page }) => {
  await page.keyboard.press('KeyT');
  await expect(page.getByRole('button', { name: 'Stars off' })).toBeVisible();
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
  expect(await page.evaluate(() => window.stage.dirt.left.every((v) => v === 0))).toBe(true);
  await page.keyboard.press('KeyR');
  expect(await clean(page)).toBe(0);
  expect(await page.evaluate(() => [window.stage.counters.stars, window.stage.counters.over])).toEqual([0, false]);
});

test('shows every mood and opens the drawer', async ({ page }) => {
  for (const name of ['Focused', 'Proud', 'Startled', 'Sleepy', 'Embarrassed', 'Delighted', 'Low battery', 'Curious']) {
    const button = page.getByRole('button', { name });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
  await page.keyboard.press('KeyE');
  await expect(page.getByRole('button', { name: 'Drawer' })).toHaveAttribute('aria-pressed', 'true');
});

test('keeps inside the drawing budget', async ({ page }) => {
  const { calls, triangles } = await page.evaluate(() => window.stage.renderer!.info.render);
  expect(calls).toBeLessThanOrEqual(150);
  expect(triangles).toBeLessThanOrEqual(250_000);
});
