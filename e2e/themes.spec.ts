import { expect, test, type Page } from '@playwright/test';

type Hook = { mood(): { mood: string; matrix: number[] | null } };
const mood = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.mood());
const token = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

async function openSettings(page: Page) {
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings')).toBeVisible();
}

// The ?demo office runs in the page, so this spec never touches the shared e2e server.
test.beforeEach(async ({ page }) => {
  await page.goto('/?demo&test');
  await page.waitForFunction(
    () => 'mood' in ((window as { __claudeRoom?: object }).__claudeRoom ?? {}),
  );
});

test('the page starts Cream and a theme switch changes the page tokens', async ({ page }) => {
  await expect(page.locator('html')).toHaveAttribute('data-page-theme', 'cream');
  expect(await token(page, '--card')).toBe('#fbf3e2');
  await openSettings(page);
  await page.locator('#look-page').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-page-theme', 'dark');
  expect(await token(page, '--card')).toBe('#262019');
  // The settings card itself repaints.
  await expect(page.locator('#settings')).toHaveCSS('background-color', 'rgb(38, 32, 25)');
  await page.locator('#look-page').selectOption('contrast');
  await expect(page.locator('.sidebar')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-page-theme', 'contrast');
  await expect(page.locator('#look-page')).toHaveValue('contrast');
});

test('an office colour mood is applied to the scene and remembered', async ({ page }) => {
  expect(await mood(page)).toEqual({ mood: 'natural', matrix: null });
  await openSettings(page);
  await page.locator('#look-mood').selectOption('sepia');
  const sepia = await mood(page);
  expect(sepia.mood).toBe('sepia');
  expect(sepia.matrix).toHaveLength(20);
  await page.reload();
  await page.waitForFunction(
    () => 'mood' in ((window as { __claudeRoom?: object }).__claudeRoom ?? {}),
  );
  expect((await mood(page)).mood).toBe('sepia');
  await expect(page.locator('#look-mood')).toHaveValue('sepia');
  // The time-of-day buttons still work with a mood on.
  await page.locator('.controls [data-theme="night"]').click();
  await expect(page.locator('.controls [data-theme="night"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect((await mood(page)).mood).toBe('sepia');
  if (await page.locator('#settings').isHidden()) await openSettings(page);
  await page.locator('#look-mood').selectOption('natural');
  expect((await mood(page)).matrix).toBeNull();
});

test('High contrast is the default when the system asks for more contrast', async ({ browser }) => {
  const context = await browser.newContext({ contrast: 'more' });
  const page = await context.newPage();
  await page.goto('/?demo&test');
  await expect(page.locator('html')).toHaveAttribute('data-page-theme', 'contrast');
  await context.close();
});
