import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * The arcade (games add-on): the cabinet opens a full-screen arcade with three games. Each one
 * starts, pauses with Esc or P and quits back to the list; a finished run lands on the high
 * scores; and the arcade pauses itself when an agent needs you.
 */

const ARCADE_FILE = /\/assets\/games-[^/]+\.js$/;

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

const GAMES = ['Merge Conflict', 'Deploy Dash', 'Bug Squash'] as const;

test.afterEach(async ({ request }) => {
  await setGames(request, false);
});

test('the cabinet opens the arcade; every game starts, pauses and quits', async ({
  page,
  request,
}) => {
  const fetched: string[] = [];
  page.on('request', (r) => {
    if (ARCADE_FILE.test(new URL(r.url()).pathname)) fetched.push(r.url());
  });
  await setGames(request, true);
  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  await expect(page.locator('#settings-games-status')).toContainText('On.');
  const loaded = fetched.length;

  // The cabinet is an office item; the arcade's own file comes only when it opens.
  await page.locator('#items-toggle').click();
  await page.getByRole('button', { name: 'Arcade cabinet' }).click();
  const arcade = page.getByRole('dialog', { name: 'Arcade' });
  await expect(arcade).toBeVisible();
  expect(fetched.length).toBeGreaterThan(loaded);
  await expect(arcade.getByRole('button', { name: 'Play Merge Conflict' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(arcade).toBeHidden();

  await palette(page, 'play arcade');
  await expect(arcade).toBeVisible();
  for (const name of GAMES) {
    await arcade.getByRole('button', { name: `Play ${name}` }).click();
    await expect(arcade.locator('.arcade-hud')).toContainText('Score');
    await expect(arcade.locator('canvas')).toBeVisible();
    await page.keyboard.press('Escape');
    const paused = arcade.getByRole('group', { name: 'Paused' });
    await expect(paused).toBeVisible();
    await page.keyboard.press('p');
    await expect(paused).toBeHidden();
    await page.keyboard.press('p');
    await expect(paused).toBeVisible();
    await paused.getByRole('button', { name: 'Quit to games' }).click();
    await expect(arcade.getByRole('button', { name: `Play ${name}` })).toBeVisible();
  }
  await arcade.getByRole('button', { name: 'Close' }).click();
  await expect(arcade).toBeHidden();
});

/** Presses Tab until the named button in the arcade has focus. */
async function tabTo(page: Page, name: string): Promise<void> {
  const target = page.getByRole('dialog', { name: 'Arcade' }).getByRole('button', { name });
  for (let i = 0; i < 12; i += 1) {
    if (await target.evaluate((e) => e === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test('Enter on the bar buttons presses them while a game runs', async ({ page, request }) => {
  await setGames(request, true);
  await page.goto('/?test&focus');
  await expect(page.locator('#settings-games-status')).toContainText('On.');
  await palette(page, 'play arcade');
  const arcade = page.getByRole('dialog', { name: 'Arcade' });
  await arcade.getByRole('button', { name: 'Play Deploy Dash' }).click();
  await expect(arcade.locator('canvas')).toBeVisible();

  await tabTo(page, 'Pause');
  await page.keyboard.press('Enter');
  const paused = arcade.getByRole('group', { name: 'Paused' });
  await expect(paused).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(paused).toBeHidden();

  await tabTo(page, 'Quit');
  await page.keyboard.press('Enter');
  await expect(arcade.getByRole('button', { name: 'Play Deploy Dash' })).toBeVisible();
  await expect(arcade.locator('canvas')).toHaveCount(0);
});

test('a finished run lands on the high scores', async ({ page, request }) => {
  await setGames(request, true);
  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  // The palette offers the arcade once the games file has loaded.
  await expect(page.locator('#settings-games-status')).toContainText('On.');
  await palette(page, 'play arcade');
  const arcade = page.getByRole('dialog', { name: 'Arcade' });
  // Calm speed on, then a Deploy Dash run with no jumps: the first bug or cable ends it.
  await arcade.getByRole('button', { name: 'Calm speed' }).click();
  await expect(arcade.getByRole('button', { name: 'Calm speed' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await arcade.getByRole('button', { name: 'Play Deploy Dash' }).click();
  const over = arcade.getByRole('group', { name: 'Game over' });
  await expect(over).toBeVisible({ timeout: 40_000 });
  await expect(over).toContainText('A new best score!');
  await over.getByRole('button', { name: 'Back to games' }).click();
  await expect(arcade.locator('.arcade-game-dash .arcade-best')).toContainText('Best:');
});

test('the arcade pauses and says so when an agent needs you', async ({ page, request }) => {
  await setGames(request, true);
  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  // The palette offers the arcade once the games file has loaded.
  await expect(page.locator('#settings-games-status')).toContainText('On.');
  await palette(page, 'play arcade');
  const arcade = page.getByRole('dialog', { name: 'Arcade' });
  await arcade.getByRole('button', { name: 'Play Bug Squash' }).click();
  await expect(arcade.locator('.arcade-hud')).toContainText('Score');

  const session = `e2e-arcade-${Date.now()}`;
  const hook = (body: Record<string, unknown>) =>
    request.post('/event', { data: { session_id: session, cwd: '/work/e2e-arcade', ...body } });
  await hook({ hook_event_name: 'SessionStart' });
  await hook({
    hook_event_name: 'PermissionRequest',
    tool_name: 'Bash',
    tool_input: { command: 'npm test' },
  });
  try {
    const banner = arcade.locator('.arcade-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('needs you.');
    await expect(arcade.getByRole('group', { name: 'Paused' })).toBeVisible();
    await banner.getByRole('button', { name: /^Go to / }).click();
    await expect(arcade).toBeHidden();
  } finally {
    await hook({ hook_event_name: 'SessionEnd' });
  }
  await expect(page.locator('#queue-box')).toBeHidden();

  // Games off: the cabinet and the arcade leave the page.
  await setGames(request, false);
  await expect(page.locator('#settings-games')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#arcade')).toHaveCount(0);
});

test('a second question pauses again and names the newest agent', async ({ page, request }) => {
  await setGames(request, true);
  const stamp = Date.now();
  const agentHook = (name: string) => (body: Record<string, unknown>) =>
    request.post('/event', {
      data: { session_id: `e2e-${name}-${stamp}`, cwd: `/work/${name}`, ...body },
    });
  const first = agentHook('e2e-docs-wait');
  const second = agentHook('e2e-api-ask');
  const ask = {
    hook_event_name: 'PermissionRequest',
    tool_name: 'Bash',
    tool_input: { command: 'ls' },
  };
  await first({ hook_event_name: 'SessionStart' });
  await second({ hook_event_name: 'SessionStart' });
  await first(ask);
  try {
    await page.goto('/?test&focus');
    await expect(page.locator('#status')).toHaveText('live');
    await expect(page.locator('#settings-games-status')).toContainText('On.');
    await palette(page, 'play arcade');
    const arcade = page.getByRole('dialog', { name: 'Arcade' });
    const banner = arcade.locator('.arcade-banner');
    await expect(banner).toContainText('e2e-docs-wait needs you.');
    await arcade.getByRole('button', { name: 'Play Deploy Dash' }).click();
    const paused = arcade.getByRole('group', { name: 'Paused' });
    await expect(arcade.locator('canvas')).toBeVisible();
    await expect(paused).toBeHidden();

    await second(ask);
    await expect(paused).toBeVisible();
    await expect(banner).toContainText('e2e-api-ask needs you. +1 more');
    await expect(banner.getByRole('button', { name: 'Go to e2e-api-ask' })).toBeVisible();
  } finally {
    await first({ hook_event_name: 'SessionEnd' });
    await second({ hook_event_name: 'SessionEnd' });
  }
});
