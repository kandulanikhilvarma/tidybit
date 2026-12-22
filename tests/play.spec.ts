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
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(900);
  const walk = await bit(page);
  await page.keyboard.down('ShiftLeft');
  await page.waitForTimeout(700);
  const jog = await bit(page);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');
  expect(Math.hypot(walk.x, walk.z)).toBeGreaterThan(0.7);
  expect(jog.speed).toBeGreaterThan(walk.speed * 1.4);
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

test('stays on the floor when run into the wall', async ({ page }) => {
  await page.evaluate(() => { window.stage.motion.z = -5.5; });
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  const { x, z } = await bit(page);
  expect(Math.abs(x)).toBeLessThanOrEqual(7);
  expect(Math.abs(z)).toBeLessThanOrEqual(7);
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
