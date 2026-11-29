import { expect, test, type Page } from '@playwright/test';

/** Waits for the scene, so the welcome (shown at the end of start-up) had its chance. */
const ready = (page: Page) =>
  page.waitForFunction(() => 'chars' in ((window as { __claudeRoom?: object }).__claudeRoom ?? {}));

test.describe('first visit', () => {
  // A brand-new browser: nothing remembered yet (the other specs start with it seen).
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a short welcome shows once, steps through and is skipped for good', async ({ page }) => {
    await page.goto('/?test');
    const card = page.locator('.welcome');
    await expect(card).toBeVisible();
    await expect(card.locator('.welcome-count')).toHaveText('1 of 4');
    await expect(card.locator('.welcome-next')).toBeFocused();
    await expect(card.locator('.welcome-back')).toBeHidden();

    await card.locator('.welcome-next').click();
    await card.locator('.welcome-next').click();
    await expect(card.locator('.welcome-title')).toHaveText('Settings');
    // The step points at the gear in the bottom bar.
    await expect(page.locator('#settings-toggle')).toHaveClass(/welcome-glow/);
    await card.locator('.welcome-back').click();
    await expect(page.locator('#settings-toggle')).not.toHaveClass(/welcome-glow/);
    await expect(card.locator('.welcome-count')).toHaveText('2 of 4');

    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    await page.reload();
    await ready(page);
    await expect(page.locator('.welcome')).toHaveCount(0);
  });

  test('Done on the last step closes it too', async ({ page }) => {
    await page.goto('/?test');
    const next = page.locator('.welcome-next');
    for (let i = 0; i < 3; i++) await next.click();
    await expect(page.locator('.welcome-title')).toHaveText('Privacy mode');
    await expect(next).toHaveText('Done');
    await next.click();
    await expect(page.locator('.welcome')).toHaveCount(0);
  });

  for (const query of ['?demo&test', '?kiosk=1&test', '?overlay=1&test', '?phone=1&test']) {
    test(`never in ${query.split('&')[0]}`, async ({ page }) => {
      await page.goto(`/${query}`);
      await ready(page);
      await expect(page.locator('.welcome')).toHaveCount(0);
    });
  }
});

test('one settings panel holds the rarely used switches and shows the opt-ins', async ({
  page,
}) => {
  await page.goto('/?test');
  await ready(page);
  // The bottom bar keeps the everyday buttons; lighting, meters and effects moved.
  const bar = page.locator('.controls');
  for (const id of ['#sound-toggle', '#privacy-toggle', '#replay-toggle', '#items-toggle'])
    await expect(bar.locator(id)).toBeVisible();
  await expect(bar.locator('[data-theme]')).toHaveCount(0);
  await expect(bar.locator('#meters-toggle, #fx-toggle, #lofi-toggle')).toHaveCount(0);

  await page.locator('#settings-toggle').click();
  const panel = page.locator('#settings');
  await expect(panel.locator('[data-theme="auto"]')).toBeVisible();
  // The e2e office runs with messages on, and approve, GitHub and autostart off.
  const state = (key: string) => panel.locator(`[data-optin="${key}"] .optin-state`);
  await expect(state('messages')).toHaveText('On');
  await expect(state('approve')).toHaveText('Off');
  await expect(state('github')).toHaveText('Off');
  await expect(state('autostart')).toHaveText('Off');
  // Started from a terminal, not in the background.
  await expect(panel.locator('.optins-background')).toHaveCount(0);
  await expect(panel.locator('[data-optin="github"] .optin-cmd')).toHaveText(
    'npx claude-room install --github',
  );

  // A moved switch still works and is remembered.
  const meters = panel.locator('#meters-toggle');
  await expect(meters).toHaveAttribute('aria-pressed', 'true');
  await meters.click();
  await expect(meters).toHaveText('Off');
  await page.reload();
  await ready(page);
  await expect(page.locator('#meters-toggle')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#settings-toggle').click();
  await page.locator('#meters-toggle').click();
  await expect(page.locator('#meters-toggle')).toHaveAttribute('aria-pressed', 'true');
});

test('an office started in the background says so in the settings panel', async ({ page }) => {
  // The e2e office runs from a terminal, so answer /api/opt-ins as a background office would.
  await page.route('**/api/opt-ins', (route) =>
    route.fulfill({
      json: { approve: false, messages: true, github: false, autostart: true, background: true },
    }),
  );
  await page.goto('/?test');
  await ready(page);
  await page.locator('#settings-toggle').click();
  const panel = page.locator('#settings');
  await expect(panel.locator('.optins-background')).toHaveText('Running in the background.');
  await expect(panel.locator('[data-optin="autostart"] .optin-state')).toHaveText('On');
});
