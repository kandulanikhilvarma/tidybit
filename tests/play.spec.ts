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
