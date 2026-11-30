import { expect, test } from '@playwright/test';

// The ?demo office runs in the page, so this spec never touches the shared e2e server.
test.beforeEach(async ({ page }) => {
  await page.goto('/?demo&test');
});

test('Settings sits at the top of the sidebar, not in the bottom bar', async ({ page }) => {
  const gear = page.locator('#settings-toggle');
  await expect(gear).toBeVisible();
  await expect(page.locator('.sidebar header #settings-toggle')).toHaveCount(1);
  await expect(page.locator('.controls #settings-toggle')).toHaveCount(0);

  const box = await gear.boundingBox();
  expect(box?.y ?? Infinity).toBeLessThan(100);
});

test('in a narrow window, where the sidebar drops below, Settings stays at the top', async ({
  page,
}) => {
  await page.setViewportSize({ width: 860, height: 700 });
  const gear = page.locator('#settings-toggle');
  await expect(gear).toBeInViewport();
  expect((await gear.boundingBox())?.y ?? Infinity).toBeLessThan(60);

  await gear.click();
  await expect(page.locator('#settings')).toBeVisible();
});

test('the section tabs stay in sight and a jump lands below them', async ({ page }) => {
  await page.locator('#settings-toggle').click();
  const panel = page.locator('#settings');
  const tabs = page.locator('.settings-nav');
  await expect(panel).toBeVisible();

  await panel.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(tabs).toBeInViewport();

  await tabs.getByRole('button', { name: 'Privacy' }).click();
  await expect
    .poll(async () => {
      const heading = await page.locator('#settings-sec-privacy').boundingBox();
      const nav = await tabs.boundingBox();
      return heading && nav ? heading.y - (nav.y + nav.height) : -1;
    })
    .toBeGreaterThanOrEqual(0);
});
