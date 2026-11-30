import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * The games add-on: off by default (no game file is fetched and the game routes answer 404),
 * turned on from the command palette, coins from real events, buying at the shop counter, and
 * the Settings switch taking it all back out.
 */

const GAMES_FILE = /\/assets\/games-[^/]+\.js$/;

async function setGames(request: APIRequestContext, on: boolean): Promise<void> {
  const config = (await (await request.get('/api/config')).json()) as Record<string, unknown>;
  const { games: _old, ...rest } = config;
  await request.put('/api/config', { data: on ? { ...rest, games: true } : rest });
}

async function palette(page: Page, text: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Command palette' }).fill(text);
  await page.keyboard.press('Enter');
}

test.afterEach(async ({ request }) => {
  await setGames(request, false);
});

test('games stay out until turned on, then the shop sells for coins from real work', async ({
  page,
  request,
}) => {
  const fetched: string[] = [];
  page.on('request', (r) => {
    if (GAMES_FILE.test(new URL(r.url()).pathname)) fetched.push(r.url());
  });
  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  await expect(page.locator('#level-toggle')).toBeVisible();
  expect(fetched).toEqual([]);
  await expect(page.locator('#coins-toggle')).toHaveCount(0);
  expect((await request.get('/api/games/coins')).status()).toBe(404);

  await palette(page, 'turn on games');
  const badge = page.locator('#coins-toggle');
  await expect(badge).toBeVisible();
  await expect(page.locator('#settings-games')).toHaveAttribute('aria-pressed', 'true');
  expect(fetched).toHaveLength(1);

  // Five finished sessions: real events, paid up to the daily cap.
  for (let i = 0; i < 5; i++)
    await request.post('/event', {
      data: {
        session_id: `e2e-coins-${Date.now()}-${i}`,
        cwd: '/work/e2e-coins',
        hook_event_name: 'SessionEnd',
      },
    });
  const coins = (await (await request.get('/api/games/coins')).json()) as { balance: number };
  expect(coins.balance).toBeGreaterThanOrEqual(25);

  await badge.click();
  const card = page.getByRole('dialog', { name: 'Shop' });
  await expect(card).toContainText('Coins come only from real work');
  await card.getByRole('button', { name: 'Little palm' }).click();
  await expect(page.locator('#toasts')).toContainText('Bought Little palm');
  await expect(card).toContainText('In the office');
  const again = await request.post('/api/games/buy', { data: { item: 'plant-palm' } });
  expect(again.status()).toBe(409);
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(badge).toBeFocused();

  // The counter is an office item too.
  await page.locator('#items-toggle').click();
  await page.getByRole('button', { name: 'Shop counter' }).click();
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');

  // Off again from Settings: everything leaves the office and the routes close.
  await page.locator('#settings-toggle').click();
  await page.locator('#settings-games').click();
  await expect(page.locator('#settings-games')).toHaveAttribute('aria-pressed', 'false');
  await expect(badge).toHaveCount(0);
  expect((await request.get('/api/games/coins')).status()).toBe(404);
  await page.locator('#settings-close').click();
  await page.locator('#items-toggle').click();
  await expect(page.getByRole('button', { name: 'Shop counter' })).toHaveCount(0);
});

test('the demo can open the shop but has no coins', async ({ page }) => {
  await page.goto('/?demo&test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  await palette(page, 'turn on games');
  await expect(page.locator('#settings-games')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#settings-games-status')).toContainText('On.');
  await expect(page.locator('#coins-toggle')).toHaveCount(0);
  await palette(page, 'open the shop');
  await expect(page.getByRole('dialog', { name: 'Shop' })).toContainText('The demo has no coins');
});
