import { expect, test, type Page } from '@playwright/test';

type Hook = { spots(): string[] };
const spots = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.spots());
const ready = (page: Page) =>
  page.waitForFunction(() => 'spots' in ((window as { __claudeRoom?: object }).__claudeRoom ?? {}));
/** Items painted into every room (the Classic-only kit layers add more). */
const BASE =
  /^(door|bookshelf|whiteboard|clock|window|coffee|boss-desk|couch|github-rack|mail-tray|plant-.+)$/;

// The ?demo office runs in the page, so this spec never touches the shared e2e server.
test('?world= opens a drawn world for this page only, without saving it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?demo&test&world=station');
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('data-world', 'station');
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#look-world')).toHaveValue('station');
  expect(await page.evaluate(() => localStorage.getItem('claude-room.world'))).toBeNull();
  // Click areas follow the drawn parts: only the items every room has.
  await expect.poll(async () => (await spots(page)).length).toBeGreaterThan(5);
  expect((await spots(page)).every((id) => BASE.test(id))).toBe(true);
  expect(errors).toEqual([]);
});

test('the world picker switches live and is remembered', async ({ page }) => {
  await page.goto('/?demo&test&focus');
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('data-world', 'classic');
  const canvas = page.locator('#canvas canvas');
  const before = await canvas.screenshot();
  await page.locator('#settings-toggle').click();
  await page.locator('#look-world').selectOption('cabin');
  await expect(page.locator('html')).toHaveAttribute('data-world', 'cabin');
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false);
  await page.reload();
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('data-world', 'cabin');
  await expect(page.locator('#look-world')).toHaveValue('cabin');
  // And back to the painted office.
  await page.locator('#settings-toggle').click();
  await page.locator('#look-world').selectOption('classic');
  await expect(page.locator('html')).toHaveAttribute('data-world', 'classic');
  expect(await page.evaluate(() => localStorage.getItem('claude-room.world'))).toBe('classic');
});

test('the command palette can pick a world', async ({ page }) => {
  await page.goto('/?demo&test&focus');
  await ready(page);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('office world neon');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-world', 'neon');
});

test('people are re-drawn for each world as it switches, without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?demo&test&world=neon');
  await ready(page);
  await page.locator('#settings-toggle').click();
  // The demo walks its agents in; switch with them in the room (each world draws its people).
  await page.waitForTimeout(3_000);
  for (const world of ['station', 'cabin', 'classic', 'neon']) {
    await page.locator('#look-world').selectOption(world);
    await expect(page.locator('html')).toHaveAttribute('data-world', world);
    await page.waitForTimeout(400);
  }
  expect(errors).toEqual([]);
});
