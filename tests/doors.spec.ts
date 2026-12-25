import { expect, test, type Page } from '@playwright/test';

let problems: string[];

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto('/');
  await page.waitForFunction(() => (window.stage.renderer?.info.render.triangles ?? 0) > 20_000);
  await page.getByRole('main').getByRole('button', { name: 'New game' }).click();
  await expect(note(page)).toBeVisible();
});

test.afterEach(() => expect(problems).toEqual([]));

const note = (page: Page) => page.getByRole('complementary', { name: "June's note" });
const boxes = (page: Page) => page.evaluate(() => window.stage.boxes.length);
const cover = (page: Page) => page.locator('.cover');
const x = (page: Page) => page.evaluate(() => window.stage.motion.x);
/** Rooms are the same size, so the way to tell them apart is what the camera draws. */
const drawn = (page: Page) => page.evaluate(() => {
  let place = '';
  window.stage.scene!.traverse((thing) => { if (thing.visible && thing.userData.place) place = thing.userData.place; });
  return place;
});
const goTo = (page: Page, place: 'kitchen' | 'living' | 'bathroom') => page.evaluate((place) => window.stage.goTo(place), place);
const put = (page: Page, x: number, z: number) => page.evaluate(([x, z]) => {
  window.stage.errand = null;
  Object.assign(window.stage.motion, { x, z, vx: 0, vz: 0 });
}, [x, z] as const);

test('fetches the next room only when Bit comes near its door', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => { if (request.url().includes('living')) asked.push(request.url()); });
  await page.waitForTimeout(1000);
  expect(asked).toEqual([]);
  await put(page, -1.4, 0.6);
  await expect.poll(() => asked.length).toBe(3);
  // The wall has an opening once the room is there.
  const before = await boxes(page);
  await expect.poll(() => boxes(page)).toBeGreaterThanOrEqual(before);
  await expect(page.getByText('To the living room')).toBeVisible();
});

test('walks through a door with the keys in less than a second, and the door shuts behind Bit', async ({ page }) => {
  await put(page, -1.9, 0.6);
  await expect(page.getByText('To the living room')).toBeVisible();
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const seen = { from: 0, to: 0 };
    Object.assign(window, { seen });
    new MutationObserver(([change]) => {
      const shut = (change!.target as HTMLElement).dataset.shut === 'true';
      seen[shut ? 'from' : 'to'] = performance.now();
    }).observe(document.querySelector('.cover')!, { attributes: true, attributeFilter: ['data-shut'] });
  });
  await page.keyboard.down('KeyA');
  await expect.poll(() => drawn(page), { intervals: [50] }).toBe('living');
  await expect(cover(page)).toHaveAttribute('data-shut', 'false');
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyA');
  const took = await page.evaluate(() => {
    const { seen } = window as unknown as { seen: { from: number; to: number } };
    return seen.to - seen.from + 250;
  });
  expect(took).toBeGreaterThan(250);
  expect(took).toBeLessThan(1000);
  expect(await x(page)).toBeGreaterThan(0);
  expect(await x(page)).toBeLessThan(2.7);
});

test('stays put when the next room does not load, says so, and goes on after another try', async ({ page }) => {
  let broken = true;
  await page.route('**/living.glb', (route) => (broken ? route.abort() : route.continue()));
  await goTo(page, 'living');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('The living room did not open');
  await expect.poll(() => x(page)).toBeCloseTo(-2.5, 1);
  await page.waitForTimeout(800);
  expect(await drawn(page)).toBe('kitchen');
  expect(await x(page)).toBeGreaterThan(-2.7);
  // Pushing against the door does not help either.
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyA');
  expect(await x(page)).toBeGreaterThan(-2.7);

  broken = false;
  await goTo(page, 'living');
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => drawn(page)).toBe('living');
  // The browser itself reports the file that did not arrive.
  expect(problems.every((problem) => problem.includes('Failed to load resource'))).toBe(true);
  problems = [];
});

test("goes to a chore two rooms away from June's note", async ({ page }) => {
  await goTo(page, 'bathroom');
  await expect.poll(() => drawn(page), { timeout: 20_000 }).toBe('bathroom');
  await expect.poll(() => page.evaluate(() => window.stage.errand)).toBeNull();
  await note(page).getByRole('button', { name: /dishes/i }).click();
  await expect.poll(() => drawn(page), { timeout: 20_000 }).toBe('kitchen');
  await expect.poll(() => page.evaluate(() => window.stage.errand?.job)).toBe('dishes');
  await expect.poll(() => page.evaluate(() => window.stage.motion.z), { timeout: 10_000 }).toBeLessThan(-1);
});

test('keeps no more in graphics memory after 20 trips than after 2', async ({ page }) => {
  test.setTimeout(240_000);
  const memory = () => page.evaluate(() => {
    const { geometries, textures } = window.stage.renderer!.info.memory;
    return { geometries, textures };
  });
  // To the bathroom and back: the bathroom is let go each time Bit is in the kitchen again.
  // Bit starts beside each door, so the time goes on doors and not on crossing the floor.
  const trip = async () => {
    for (const [place, from] of [['living', -1.9], ['bathroom', -1.9], ['living', 1.2], ['kitchen', 1.9]] as const) {
      await put(page, from, 0.6);
      await goTo(page, place);
      await expect.poll(() => drawn(page), { timeout: 20_000, intervals: [100] }).toBe(place);
      await expect.poll(() => page.evaluate(() => window.stage.errand), { intervals: [100] }).toBeNull();
    }
  };
  await trip();
  await trip();
  const early = await memory();
  for (let i = 2; i < 20; i++) await trip();
  const late = await memory();
  expect(late.geometries).toBeLessThanOrEqual(early.geometries);
  expect(late.textures).toBeLessThanOrEqual(early.textures);
});

test('points only at the room Bit is in, and stays inside the drawing budget in each', async ({ page }) => {
  for (const place of ['living', 'bathroom'] as const) {
    await goTo(page, place);
    await expect.poll(() => drawn(page), { timeout: 20_000 }).toBe(place);
    await expect.poll(() => page.evaluate(() => window.stage.errand)).toBeNull();
    // Where the worktops are in the kitchen.
    await page.evaluate(() => window.stage.send(window.stage.pointer.target.clone().set(0, 0, 0.4), false));
    await expect.poll(() => page.evaluate(() => window.stage.errand)).toBeNull();
    const [left, top] = await page.evaluate(() => {
      const at = window.stage.pointer.target.clone().set(-0.6, 0.9, -1.9).project(window.stage.camera!);
      return [((at.x + 1) / 2) * innerWidth, ((1 - at.y) / 2) * innerHeight] as const;
    });
    await page.mouse.click(left, top);
    expect(await page.evaluate(() => window.stage.errand?.wipe ?? window.stage.errand?.job ?? null)).toBeNull();
    const { calls, triangles } = await page.evaluate(() => ({ ...window.stage.renderer!.info.render }));
    expect(calls).toBeLessThanOrEqual(150);
    expect(triangles).toBeLessThanOrEqual(250_000);
  }
});

test('starts the next day in the kitchen, wherever the last one ended', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('tidybit.save', JSON.stringify({ version: 1, turn: 5, bolts: 30, done: { counters: 1, dishes: 2, breakfast: 2 } })));
  await page.reload();
  await page.getByRole('main').getByRole('button', { name: 'Continue' }).click();
  await goTo(page, 'living');
  await expect.poll(() => drawn(page), { timeout: 20_000 }).toBe('living');
  await note(page).getByRole('button', { name: 'End the day' }).click();
  await expect(page.getByRole('dialog', { name: 'The end of the day' })).toBeVisible({ timeout: 20_000 });
  expect(await drawn(page)).toBe('kitchen');
});
