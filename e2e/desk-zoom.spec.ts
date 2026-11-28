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
type Hook = { camera(): Cam; chars(): CharView[] };
const camera = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.camera());
const chars = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.chars());

/** Clicks a point given in office (world) coordinates. */
async function clickWorld(page: Page, x: number, y: number) {
  const cam = await camera(page);
  const box = await page.locator('#canvas canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.click(box.x + cam.x + x * cam.scale, box.y + cam.y + y * cam.scale);
}

// The ?demo office runs in the page, so this spec never touches the shared e2e server.
test('clicking a desk zooms in and shows that desk; Esc zooms out', async ({ page }) => {
  await page.goto('/?demo&test');
  await page.waitForFunction(
    () => 'camera' in ((window as { __claudeRoom?: object }).__claudeRoom ?? {}),
  );
  await expect.poll(async () => (await chars(page)).some((c) => c.seated && !c.walking)).toBe(true);
  const seated = (await chars(page)).find((c) => c.seated && !c.walking) as CharView;
  const before = await camera(page);
  const view = page.locator('.desk-view');

  // The floor by the door is not a desk.
  await clickWorld(page, 40, 300);
  await expect(view).toBeHidden();

  // The monitor sits left of the chair: click it, not the person (that opens the monitor).
  await clickWorld(page, seated.x - 70, seated.y + 4);
  await expect(view).toBeVisible();
  await expect(view).toContainText(/Desk \d/);
  await expect(view).not.toContainText('Free desk');
  await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(before.scale * 1.5);

  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();
  await expect.poll(async () => (await camera(page)).scale).toBe(before.scale);
});
