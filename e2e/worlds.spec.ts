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
  await page.goto('/?demo&test&world=space-station');
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('data-world', 'space-station');
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#look-world')).toHaveValue('space-station');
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
  await page.locator('#look-world').selectOption('cozy-cabin');
  await expect(page.locator('html')).toHaveAttribute('data-world', 'cozy-cabin');
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false);
  await page.reload();
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('data-world', 'cozy-cabin');
  await expect(page.locator('#look-world')).toHaveValue('cozy-cabin');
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
  await page.keyboard.type('office world cyberpunk');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-world', 'cyberpunk-loft');
});

test('people are re-drawn for each world as it switches, without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?demo&test&world=cyberpunk-loft');
  await ready(page);
  await page.locator('#settings-toggle').click();
  // The demo walks its agents in; switch with them in the room (each world draws its people).
  await page.waitForTimeout(3_000);
  for (const world of ['space-station', 'cozy-cabin', 'classic', 'cyberpunk-loft']) {
    await page.locator('#look-world').selectOption(world);
    await expect(page.locator('html')).toHaveAttribute('data-world', world);
    await page.waitForTimeout(400);
  }
  expect(errors).toEqual([]);
});

test('every world: picked in settings, changes the room, opens item cards, survives a reload', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?demo&test&focus');
  await ready(page);
  const canvas = page.locator('#canvas canvas');
  const ids = await page
    .locator('#look-world option')
    .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  expect(ids).toEqual(['classic', 'space-station', 'cozy-cabin', 'cyberpunk-loft']);
  for (const id of ids.slice(1)) {
    const before = await canvas.screenshot();
    await page.locator('#settings-toggle').click();
    await page.locator('#look-world').selectOption(id);
    await expect(page.locator('html')).toHaveAttribute('data-world', id);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false);
    // Item cards still open over a drawn world.
    await page.locator('#items-toggle').click();
    await page.locator('#items-menu').getByRole('button', { name: 'Door' }).click();
    await expect(page.locator('.item-view .desk-title')).toHaveText('Door');
    await page.keyboard.press('Escape');
    await page.reload();
    await ready(page);
    await expect(page.locator('html')).toHaveAttribute('data-world', id);
  }
  await page.locator('#settings-toggle').click();
  await page.locator('#look-world').selectOption('classic');
  await expect(page.locator('html')).toHaveAttribute('data-world', 'classic');
  await page.reload();
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('data-world', 'classic');
  expect(errors).toEqual([]);
});

type Weather = { motion(): { rain: boolean }; visitors(): string[] };
const weather = (page: Page) =>
  page.evaluate(() => {
    const h = (window as unknown as { __claudeRoom: Weather }).__claudeRoom;
    return { rain: h.motion().rain, visitors: h.visitors() };
  });

test('a world with its own view gets no Classic rain or window visitors', async ({ page }) => {
  await page.goto('/?demo&test&rain&visitors&world=space-station');
  await ready(page);
  // Give the rain and visitors a few frames to make up their minds.
  await page.waitForTimeout(800);
  const inSpace = await weather(page);
  expect(inSpace.rain).toBe(false);
  expect(inSpace.visitors).not.toContain('pigeon');
  expect(inSpace.visitors).not.toContain('cleaner');
  // Back in Classic the rain and the window visitors come again.
  await page.locator('#settings-toggle').click();
  await page.locator('#look-world').selectOption('classic');
  await expect.poll(async () => (await weather(page)).rain).toBe(true);
  await expect.poll(async () => (await weather(page)).visitors).toContain('pigeon');
});

for (const [view, url] of [
  ['stream overlay', '/?demo&test&overlay&world=cozy-cabin'],
  ['kiosk', '/?demo&test&kiosk&world=space-station'],
  ['phone', '/?demo&test&phone=1&world=cyberpunk-loft'],
] as const) {
  test(`a world opens in the ${view} view without errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(url);
    await ready(page);
    const id = new URL(url, 'http://x').searchParams.get('world');
    await expect(page.locator('html')).toHaveAttribute('data-world', id ?? '');
    await page.waitForTimeout(1_500);
    expect(errors).toEqual([]);
  });
}

test('privacy mode and replay keep working in a world', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?demo&test&world=cyberpunk-loft');
  await ready(page);
  await page.locator('#privacy-toggle').click();
  await expect(page.locator('#privacy-toggle')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#replay-toggle').click();
  await page.waitForTimeout(800);
  await page.locator('#replay-toggle').click();
  await page.locator('#privacy-toggle').click();
  await expect(page.locator('#privacy-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('html')).toHaveAttribute('data-world', 'cyberpunk-loft');
  expect(errors).toEqual([]);
});

test('an unknown saved world opens Classic; an unknown ?world= keeps the saved one', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('claude-room.world', 'nope');
      sessionStorage.setItem('seeded', '1');
    }
  });
  await page.goto('/?demo&test');
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('data-world', 'classic');
  await page.evaluate(() => localStorage.setItem('claude-room.world', 'cozy-cabin'));
  await page.goto('/?demo&test&world=bad');
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('data-world', 'cozy-cabin');
});
