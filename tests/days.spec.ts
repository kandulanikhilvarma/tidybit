import { expect, test, type Page } from '@playwright/test';

let problems: string[];

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto('/');
});

test.afterEach(() => expect(problems).toEqual([]));

const title = (page: Page, name: string) => page.getByRole('main').getByRole('button', { name });
const note = (page: Page) => page.getByRole('complementary', { name: "June's note" });
const endDay = (page: Page) => note(page).getByRole('button', { name: 'End the day' });
const evening = (page: Page) => page.getByRole('dialog', { name: 'The end of the day' });
const photo = (page: Page) => page.getByRole('figure', { name: 'This morning' });
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('tidybit.save') ?? 'null'));

/** Opens the game with these chores already finished today. */
async function play(page: Page, save: object) {
  await page.evaluate((save) => localStorage.setItem('tidybit.save', JSON.stringify(save)), { version: 1, turn: 5, ...save });
  await page.reload();
  await title(page, 'Continue').click();
}

const cleanWorktops = (page: Page) => page.evaluate(() => {
  for (let z = -2.2; z < -1.6; z += 0.04) window.stage.things.counters.wipe(-3, z, 3, z, 0.05, 99);
});

const lens = (page: Page) => page.evaluate(() => window.stage.camera!.position.toArray());

test('plays a day through to the evening, and is on the next day after a reload', async ({ page }) => {
  test.slow();
  await expect(title(page, 'New game')).toBeVisible({ timeout: 20_000 });
  await play(page, { bolts: 30, done: { dishes: 2, breakfast: 2 } });
  await expect(note(page)).toContainText('Day 1, 11:56');
  await expect(note(page)).toContainText('30 bolts');
  await expect(endDay(page)).toBeHidden();
  // Put away, the note comes back by itself when the day can end.
  await page.keyboard.press('KeyN');
  await cleanWorktops(page);
  await expect(endDay(page)).toBeVisible({ timeout: 15_000 });
  await expect(note(page)).toContainText('Day 1, 13:48');
  await expect(note(page)).toContainText('50 bolts');

  await endDay(page).click();
  await expect(photo(page)).toBeInViewport({ timeout: 10_000 });
  // The picture shows the mess, and behind it the room is as Bit left it.
  expect(await page.evaluate(() => window.stage.things.counters.cleanFraction())).toBe(1);
  const from = await lens(page);
  await expect(evening(page)).toBeVisible({ timeout: 10_000 });
  const to = await lens(page);
  expect(Math.hypot(...to.map((v, i) => v - from[i]!))).toBeGreaterThan(0.5);
  await expect(photo(page)).toBeHidden();
  await expect(evening(page).getByRole('listitem')).toHaveCount(3);
  await expect(evening(page).getByRole('img', { name: '2 of 3 stars' })).toHaveCount(2);
  await expect(evening(page)).toContainText('50 bolts today');
  expect(await saved(page)).toMatchObject({ day: 2, done: {}, bolts: 50 });

  await page.reload();
  await expect(page.getByRole('main')).toContainText('Day 2, 08:12');
  await title(page, 'Continue').click();
  await expect(note(page).getByRole('button', { name: 'Wipe the worktops' })).toBeEnabled();
  expect(await page.evaluate(() => window.stage.things.counters.cleanFraction())).toBe(0);
});

test('skips the evening tour with any key, and starts the next morning', async ({ page }) => {
  test.slow();
  await play(page, { bolts: 60, done: { counters: 3, dishes: 3, breakfast: 3 } });
  await endDay(page).click();
  await expect(photo(page)).toBeInViewport({ timeout: 10_000 });
  // Bit stays where it is: this key only skips.
  await page.keyboard.press('KeyW', { delay: 200 });
  await expect(evening(page)).toBeVisible({ timeout: 1500 });
  await evening(page).getByRole('button', { name: 'Good night' }).click();
  await expect(page.getByRole('status')).toContainText('Day 2');
  await expect(note(page)).toBeVisible({ timeout: 10_000 });
  await expect(note(page)).toContainText('Day 2, 08:12');
  await expect(note(page).getByRole('button', { name: 'Make breakfast' })).toBeEnabled();
  expect(await page.evaluate(() => window.stage.things.counters.cleanFraction())).toBe(0);
  // Driving works again.
  const z = () => page.evaluate(() => window.stage.motion.z);
  const before = await z();
  await page.keyboard.press('KeyW', { delay: 500 });
  expect(await z()).toBeLessThan(before - 0.2);
});

test('shows two still pictures when less motion is asked for', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await play(page, { done: { counters: 1, dishes: 1, breakfast: 1 } });
  await endDay(page).click();
  await expect(photo(page)).toBeVisible({ timeout: 10_000 });
  const from = await lens(page);
  const at = await photo(page).boundingBox();
  await page.waitForTimeout(700);
  expect(await photo(page).boundingBox()).toEqual(at);
  await expect(photo(page)).toBeHidden();
  await expect(evening(page)).toBeHidden();
  expect(await lens(page)).toEqual(from);
  await expect(evening(page)).toBeVisible({ timeout: 6000 });
});

test('does not end a day that another tab has already ended', async ({ page }) => {
  await play(page, { done: { counters: 1, dishes: 1, breakfast: 1 } });
  const theirs = { version: 1, turn: 9, day: 2 };
  await page.evaluate((save) => localStorage.setItem('tidybit.save', JSON.stringify(save)), theirs);
  await endDay(page).click();
  await expect(page.getByRole('alert')).toContainText('open somewhere else');
  await expect(evening(page)).toBeHidden();
  expect(await saved(page)).toEqual(theirs);
});

test('gets dark outside as chores are finished', async ({ page }) => {
  await play(page, { done: { counters: 1 } });
  const sun = () => page.evaluate(() => {
    let blue = 0;
    window.stage.scene!.traverse((thing) => { if ('isDirectionalLight' in thing) blue = (thing as unknown as { color: { b: number } }).color.b; });
    return blue;
  });
  const morning = await sun();
  await page.evaluate(() => { window.stage.minutes = 21 * 60; });
  await expect.poll(sun).toBeLessThan(morning * 0.8);
});
