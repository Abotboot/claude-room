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
