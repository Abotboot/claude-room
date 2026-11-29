import { expect, test, type Page } from '@playwright/test';

interface Cam {
  scale: number;
  x: number;
  y: number;
}
interface CharView {
  id: string;
  x: number;
  y: number;
  seated: boolean;
  walking: boolean;
}
type Hook = {
  camera(): Cam;
  chars(): CharView[];
  layers(): string[];
  item(): string | null;
  selected(): string | null;
  wall(): string | null;
};
const camera = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.camera());
const chars = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.chars());
const layers = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.layers());
const openItem = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.item());
const selected = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.selected());
const wall = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.wall());

/** Opens an item's card from the Office items menu. */
async function openFromMenu(page: Page, name: string) {
  await page.locator('#items-toggle').click();
  await page.locator('#items-menu').getByRole('button', { name }).click();
  await expect(page.locator('.item-view .desk-title')).toHaveText(name);
}

/** Clicks a point given in office (world) coordinates. */
async function clickWorld(page: Page, x: number, y: number) {
  const cam = await camera(page);
  const box = await page.locator('#canvas canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.click(box.x + cam.x + x * cam.scale, box.y + cam.y + y * cam.scale);
}

// The ?demo office runs in the page, so this spec never touches the shared e2e server.
test.beforeEach(async ({ page }) => {
  await page.goto('/?demo&test');
  await page.waitForFunction(
    () => 'item' in ((window as { __claudeRoom?: object }).__claudeRoom ?? {}),
  );
  // The posters are up by default: wait until the room is drawn with them.
  await expect
    .poll(async () => (await layers(page)).some((l) => l.endsWith('/poster-1.png')))
    .toBe(true);
});

test('office items open their cards: clock, whiteboard and a poster', async ({ page }) => {
  const card = page.locator('.item-view');

  // The clock on the back wall.
  await clickWorld(page, 539, 40);
  await expect(card).toBeVisible();
  await expect(card.locator('.desk-title')).toHaveText('Clock');
  await expect(card).toContainText(/It is \d\d:\d\d\./);
  await expect(card).toContainText('The light in the room');
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();

  // The whiteboard: once a list is pinned up, clicking it picks its owner (as it always did)
  // and the card with every agent's tasks opens from the Office items menu.
  await expect.poll(() => wall(page), { timeout: 20_000 }).not.toBeNull();
  const owner = await wall(page);
  await clickWorld(page, 300, 60);
  await expect.poll(() => selected(page)).toBe(owner);
  expect(await openItem(page)).toBeNull();
  await openFromMenu(page, 'Whiteboard');
  await expect(card).toContainText('To do');
  await expect(card).toContainText('Put a list on the wall');
  await card.locator('.desk-close').click();
  await expect(card).toBeHidden();

  // A poster: its card takes the posters down and puts them back up.
  await clickWorld(page, 585, 60);
  await expect(card.locator('.desk-title')).toHaveText('Posters');
  await card.locator('select').selectOption('off');
  await expect
    .poll(async () => (await layers(page)).some((l) => l.includes('/poster-')))
    .toBe(false);
  await expect(card).toBeVisible();
  await card.locator('select').selectOption('on');
  await expect
    .poll(async () => (await layers(page)).some((l) => l.endsWith('/poster-1.png')))
    .toBe(true);
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
});

test('the Office items menu opens the same cards from the keyboard', async ({ page }) => {
  const toggle = page.locator('#items-toggle');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const entry = page.locator('#items-menu').getByRole('button', { name: 'Clock' });
  await expect(entry).toBeVisible();
  await entry.press('Enter');
  await expect(page.locator('.item-view .desk-title')).toHaveText('Clock');
  expect(await openItem(page)).toBe('clock');
  await page.keyboard.press('Escape');
  await expect(page.locator('.item-view')).toBeHidden();
  await expect(toggle).toBeFocused();
});

test('characters still open the monitor and desks still zoom', async ({ page }) => {
  await expect.poll(async () => (await chars(page)).some((c) => c.seated && !c.walking)).toBe(true);
  const seated = (await chars(page)).find((c) => c.seated && !c.walking) as CharView;

  await clickWorld(page, seated.x, seated.y - 14);
  await expect(page.locator('.monitor')).toBeVisible();
  expect(await openItem(page)).toBeNull();
  await page.keyboard.press('Escape');
  await expect(page.locator('.monitor')).toBeHidden();

  // An item card first, then a desk: the desk zooms in and the item card makes way.
  await clickWorld(page, 539, 40);
  await expect(page.locator('.item-view')).toBeVisible();
  const before = await camera(page);
  await clickWorld(page, seated.x - 70, seated.y + 4);
  const desk = page.locator('.desk-view');
  await expect(desk).toBeVisible();
  await expect(desk).toContainText(/Desk \d/);
  await expect(page.locator('.item-view')).toBeHidden();
  await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(before.scale * 1.5);
});

test('a dialog opened from a card closes alone on Esc, and focus stays in the card', async ({
  page,
}) => {
  const card = page.locator('.item-view');
  await openFromMenu(page, 'Boss desk');
  // A demo agent waits at the desk: its "waiting Ns" note rebuilds the card every second.
  await expect(card).toContainText(/waiting( ·)? \d+s/, { timeout: 60_000 });
  const before = await card.locator('.item-note').allTextContents();
  await card.getByRole('button', { name: 'Read the newspaper' }).focus();
  await expect
    .poll(() => card.locator('.item-note').allTextContents(), { timeout: 15_000 })
    .not.toEqual(before);
  await expect(card.getByRole('button', { name: 'Read the newspaper' })).toBeFocused();

  await card.getByRole('button', { name: 'Read the newspaper' }).click();
  const paper = page.getByRole('dialog', { name: 'The Claude Room Times' });
  await expect(paper).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(paper).toBeHidden();
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
});
