import { expect, test, type Page } from '@playwright/test';

// The ?demo office runs in the page, so this spec never touches the shared e2e server.
test.beforeEach(async ({ page }) => {
  await page.goto('/?demo&test');
});

/** Gap between the pinned section tabs and a section heading (>= 0: the heading is in sight). */
async function gapBelowTabs(page: Page, sectionId: string): Promise<number> {
  const heading = await page.locator(`#${sectionId}`).boundingBox();
  const tabs = await page.locator('.settings-nav').boundingBox();
  return heading && tabs ? heading.y - (tabs.y + tabs.height) : -1;
}

test('a menu bar across the top of the office holds Settings and its sections', async ({
  page,
}) => {
  const bar = page.locator('#menubar');
  await expect(bar).toBeVisible();
  expect((await bar.boundingBox())?.y ?? Infinity).toBeLessThan(10);
  await expect(bar.locator('#settings-toggle')).toBeVisible();
  for (const name of ['Look', 'Sound', 'Privacy', 'Office', 'Opt-ins', 'Characters'])
    await expect(bar.getByRole('button', { name, exact: true })).toBeVisible();

  // Nothing else holds the Settings button any more.
  await expect(page.locator('.controls #settings-toggle, .sidebar #settings-toggle')).toHaveCount(
    0,
  );

  // The office is drawn below the bar, not under it.
  const barBox = await bar.boundingBox();
  const canvas = await page.locator('#canvas').boundingBox();
  expect(canvas?.y ?? 0).toBeGreaterThanOrEqual((barBox?.y ?? 0) + (barBox?.height ?? 0) - 2);
});

test('a menu item opens Settings right at its section', async ({ page }) => {
  await page.locator('#menubar').getByRole('button', { name: 'Privacy', exact: true }).click();
  await expect(page.locator('#settings')).toBeVisible();
  await expect(page.locator('#settings-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => gapBelowTabs(page, 'settings-sec-privacy')).toBeGreaterThanOrEqual(0);

  // With the panel open, another item just moves to its section.
  await page.locator('#menubar').getByRole('button', { name: 'Characters', exact: true }).click();
  await expect.poll(() => gapBelowTabs(page, 'settings-sec-characters')).toBeGreaterThanOrEqual(0);
});

test('in a narrow window, where the sidebar drops below, the menu bar stays at the top', async ({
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
  await expect.poll(() => gapBelowTabs(page, 'settings-sec-privacy')).toBeGreaterThanOrEqual(0);
});

test('kiosk view has no menu bar', async ({ page }) => {
  await page.goto('/?demo&test&kiosk=1');
  await expect(page.locator('#menubar')).toBeHidden();
});
