import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const ready = async (page: Page) => {
  await page.goto('/?demo&test');
  await page.waitForFunction(
    () =>
      ((window as unknown as { __claudeRoom?: { chars(): unknown[] } }).__claudeRoom?.chars()
        .length ?? 0) > 0,
  );
};

test('records the office as a GIF and saves a real GIF file', async ({ page }) => {
  await ready(page);
  const format = page.locator('#record-format');
  const record = page.locator('#record-toggle');
  if ((await format.textContent())?.trim() !== 'GIF') await format.click();
  await expect(format).toHaveText('GIF');

  await record.click();
  await expect(record).toHaveText(/Rec \d+s/);
  await expect(format).toBeDisabled();
  await page.waitForTimeout(1_500);
  const download = page.waitForEvent('download');
  await record.click();
  const file = await download;

  expect(file.suggestedFilename()).toMatch(/^claude-room-.*\.gif$/);
  const bytes = readFileSync(await file.path());
  expect(bytes.subarray(0, 6).toString('latin1')).toBe('GIF89a');
  expect(bytes.length).toBeGreaterThan(1_000); // real frames, not an empty shell
  await expect(record).toHaveText('Record 10s');
  await expect(format).toBeEnabled();
});

test('the record button follows replay mode', async ({ page }) => {
  await ready(page);
  await expect(page.locator('#record-toggle')).toHaveText('Record 10s');
  await page.locator('#replay-toggle').click();
  await expect(page.locator('#record-toggle')).toHaveText('Record replay');
  await page.locator('#replay-toggle').click();
  await expect(page.locator('#record-toggle')).toHaveText('Record 10s');
});

test('the stats wall saves the day as an office report PNG', async ({ page }) => {
  await ready(page);
  await page.locator('#stats-toggle').click();
  const save = page.locator('.stats-save');
  await expect(save).toBeVisible();
  const download = page.waitForEvent('download');
  await save.click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^claude-room-report-\d{4}-\d{2}-\d{2}\.png$/);
  const bytes = readFileSync(await file.path());
  expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
});
