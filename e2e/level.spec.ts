import { expect, test } from '@playwright/test';

/**
 * The office grows: the level badge and card from the live office, worlds locked until their
 * level, and "Everything unlocked" opening them. The level itself comes from the server.
 */

test('the level badge opens the card and everything unlocked opens the worlds', async ({
  page,
  request,
}) => {
  const res = await request.get('/api/level');
  expect(res.status()).toBe(200);
  const level = (await res.json()) as { level: number; name: string };
  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  const badge = page.locator('#level-toggle');
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText(`Lv ${level.level}`);
  await expect(badge).toHaveAttribute('aria-label', new RegExp(`Office level ${level.level}`));

  await badge.click();
  const card = page.getByRole('dialog', { name: 'Office level' });
  await expect(card).toContainText(`Level ${level.level} · ${level.name}`);
  await expect(card).toContainText('Level 6 · Studio');
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(badge).toBeFocused();

  // Worlds above the office's level are greyed out until everything is unlocked.
  const cyberpunk = page.locator('#look-world option[value="cyberpunk-loft"]');
  if (level.level < 5) await expect(cyberpunk).toBeDisabled();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Command palette' }).fill('everything unlocked');
  await page.keyboard.press('Enter');
  await expect(page.locator('#settings-unlock-all')).toHaveAttribute('aria-pressed', 'true');
  await expect(cyberpunk).toBeEnabled();
  await expect(cyberpunk).toHaveText('Cyberpunk loft');

  // The palette opens the card too.
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Command palette' }).fill('office level');
  await page.keyboard.press('Enter');
  await expect(card).toBeVisible();
});

test('the demo shows the full office and no level badge', async ({ page }) => {
  await page.goto('/?demo&test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  await expect(page.locator('#level-seg')).toBeHidden();
  await expect(page.locator('#look-world option[value="cyberpunk-loft"]')).toBeEnabled();
});

test('a world once picked stays open after switching away', async ({ page, request }) => {
  const level = ((await (await request.get('/api/level')).json()) as { level: number }).level;
  test.skip(level >= 4, 'Space station is open at this level anyway');
  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  await expect(page.locator('#level-toggle')).toBeVisible();
  const unlock = page.locator('#settings-unlock-all');
  const world = page.locator('#look-world');
  const station = page.locator('#look-world option[value="space-station"]');
  await page.locator('#settings-toggle').click();
  await unlock.click();
  await expect(unlock).toHaveAttribute('aria-pressed', 'true');
  await world.selectOption('space-station');
  await unlock.click();
  await expect(unlock).toHaveAttribute('aria-pressed', 'false');
  await world.selectOption('classic');
  // Flipping the switch runs the lock check now (as every few seconds): the pick survives it.
  await unlock.click();
  await unlock.click();
  await expect(unlock).toHaveAttribute('aria-pressed', 'false');
  await expect(station).toBeEnabled();
  await expect(station).toHaveText('Space station');
  await world.selectOption('space-station');
  await expect(page.locator('html')).toHaveAttribute('data-world', 'space-station');
});

test.describe('a browser from before levels', () => {
  // A world picked and the welcome closed, but no sign of the levels yet.
  test.use({
    storageState: {
      cookies: [],
      origins: ['http://localhost:4799', 'http://127.0.0.1:4799'].map((origin) => ({
        origin,
        localStorage: [
          { name: 'claude-room.welcomed', value: '1' },
          { name: 'claude-room.world', value: 'cozy-cabin' },
        ],
      })),
    },
  });

  test('keeps every world and desk it had', async ({ page }) => {
    await page.goto('/?test&focus');
    await expect(page.locator('#status')).toHaveText('live');
    await expect(page.locator('#settings-unlock-all')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Everything you had stays open')).toBeVisible();
    // Even with Everything unlocked turned off, every world stays its own.
    await page.locator('#settings-toggle').click();
    await page.locator('#settings-unlock-all').click();
    await expect(page.locator('#settings-unlock-all')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#look-world option[value="cyberpunk-loft"]')).toBeEnabled();
    // Only once: the next visit says nothing.
    await page.reload();
    await expect(page.locator('#status')).toHaveText('live');
    await expect(page.locator('#settings-unlock-all')).toHaveAttribute('aria-pressed', 'false');
  });
});
