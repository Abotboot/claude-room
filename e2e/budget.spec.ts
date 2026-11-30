import { expect, test, type Page } from '@playwright/test';

/**
 * Cost guard: the daily budget is set from the palette, kept by the office (so every tab
 * agrees) and, once passed, dims the lights and puts signs on the coffee machine and boss desk.
 */

type Hook = { budget(): { dim: boolean; spend: string | null; sign: string | null } };
async function budget(page: Page) {
  await page.waitForFunction(() => '__claudeRoom' in window);
  return page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.budget());
}

async function setFromPalette(page: Page, amount: string) {
  await page.locator('#items-toggle').focus();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Command palette' }).fill('daily budget');
  await page.keyboard.press('Enter');
  const field = page.locator('#settings-budget');
  await expect(field).toBeFocused();
  await field.fill(amount);
  await field.press('Enter');
  await field.blur();
}

test('over the budget the office dims and says so, and agents keep working', async ({ page }) => {
  await page.goto('/?demo&test&focus');
  await expect.poll(async () => (await budget(page)).dim).toBe(false);
  await setFromPalette(page, '0.01');
  await expect.poll(async () => (await budget(page)).sign).toBe("Over today's budget");
  const now = await budget(page);
  expect(now.dim).toBe(true);
  expect(now.spend).toMatch(/^\$\d+\.\d\d$/);
  await expect(page.locator('#chip-cost')).toHaveClass(/over/);
  await expect(page.locator('#settings-budget-status')).toContainText('used today');
  await expect(page.locator('#toasts')).toContainText('Agents keep working.');
  await expect(page.locator('#settings')).toContainText('never stops or blocks your agents');

  // Clearing the field turns the guard off again.
  await page.locator('#settings-budget').fill('');
  await page.locator('#settings-budget').press('Enter');
  await expect.poll(async () => (await budget(page)).dim).toBe(false);
  expect((await budget(page)).sign).toBeNull();
  await expect(page.locator('#settings-budget-status')).toHaveText('Off.');
});

test('the budget is kept by the office, so every tab agrees', async ({ page, context }) => {
  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  const other = await context.newPage();
  await other.goto('/?test&focus');
  await expect(other.locator('#status')).toHaveText('live');
  try {
    await setFromPalette(page, '$12.5');
    await expect(page.locator('#settings-budget')).toHaveValue('12.50');
    await expect(other.locator('#settings-budget')).toHaveValue('12.50');
    const saved = await (await page.request.get('/api/config')).json();
    expect(saved.dailyBudgetUsd).toBe(12.5);
    // A bad amount is refused with a plain note and nothing changes.
    await page.locator('#settings-budget').fill('lots');
    await page.locator('#settings-budget').press('Enter');
    await expect(page.locator('#settings-budget-status')).toContainText('not an amount');
    expect((await (await page.request.get('/api/config')).json()).dailyBudgetUsd).toBe(12.5);
  } finally {
    await page.locator('#settings-budget').fill('');
    await page.locator('#settings-budget').press('Enter');
    await expect(other.locator('#settings-budget')).toHaveValue('');
  }
});
