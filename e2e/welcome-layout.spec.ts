import { expect, test, type Locator, type Page } from '@playwright/test';
import { ownOffice } from './helpers/own-office';

/**
 * The first visit on a smaller screen: the welcome, the empty-office note and the settings
 * panel never cover each other, and Esc aimed at another card leaves the welcome open. Its own
 * empty office, since the shared one has agents by the time this runs.
 */
const office = ownOffice(4796, '/work/first');

test.beforeAll(() => office.start());
test.afterAll(() => office.close());
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 640 } });

const open = async (page: Page) => {
  await page.goto(`${office.base}/?test`);
  await expect(page.locator('#status')).toHaveText('live');
  await expect(page.locator('.welcome')).toBeVisible();
};

const box = async (l: Locator) => {
  const b = await l.boundingBox();
  if (!b) throw new Error('not on screen');
  return b;
};

const intersects = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('the welcome and the empty-office note never overlap', async ({ page }) => {
  await open(page);
  const empty = page.locator('#empty');
  // The welcome stands in for the note while it shows...
  if (await empty.isVisible())
    expect(intersects(await box(page.locator('.welcome')), await box(empty))).toBe(false);
  await expect(empty).toBeHidden();
  // ...and the note comes back once it closes.
  await page.locator('.welcome-skip').click();
  await expect(page.locator('.welcome')).toHaveCount(0);
  await expect(empty).toBeVisible();
  await expect(empty.locator('h2')).toHaveText('Your office is empty');
});

test('settings opened on the welcome step 3 is not covered by the welcome', async ({ page }) => {
  await open(page);
  const next = page.locator('.welcome-next');
  await next.click();
  await next.click();
  await expect(page.locator('.welcome-title')).toHaveText('Settings');
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings')).toBeVisible();
  const covered = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll<HTMLElement>('.settings-nav button, .settings .lighting button'),
    )
      .filter((b) => {
        const r = b.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return hit?.closest('.welcome') !== null;
      })
      .map((b) => b.textContent),
  );
  expect(covered).toEqual([]);
});

test('Esc that closes settings leaves the welcome open', async ({ page }) => {
  await open(page);
  await page.locator('#settings-toggle').click();
  await expect(page.locator('#settings')).toBeVisible();
  await page.locator('#settings-close').focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('#settings')).toBeHidden();
  await expect(page.locator('.welcome')).toBeVisible();
  await page.reload();
  await expect(page.locator('.welcome')).toBeVisible();
  // Esc aimed at the welcome itself still closes it for good.
  await page.locator('.welcome-next').focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('.welcome')).toHaveCount(0);
});
