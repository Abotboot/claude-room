import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Bug Hunt (games add-on): a real failed step becomes a bug on the floor, the keyboard squashes
 * it (Tab to it, Enter), the card says what failed and links the agent's monitor, privacy mode
 * hides the text, and the switch takes every bug back out.
 */

const CWD = '/work/e2e-bugs';

async function config(request: APIRequestContext, games: boolean, bugHunt = true): Promise<void> {
  const now = (await (await request.get('/api/config')).json()) as Record<string, unknown>;
  const { games: _g, bugHunt: _b, ...rest } = now;
  await request.put('/api/config', {
    data: { ...rest, ...(games ? { games: true } : {}), ...(bugHunt ? {} : { bugHunt: false }) },
  });
}

async function palette(page: Page, text: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Command palette' }).fill(text);
  await page.keyboard.press('Enter');
}

/** The spec's agent goes home after it, so later specs start with an empty office. */
let session = '';

test.afterEach(async ({ request }) => {
  await config(request, false);
  if (session)
    await request.post('/event', {
      data: { session_id: session, cwd: CWD, hook_event_name: 'SessionEnd' },
    });
});

test('a real failure crawls out as a bug, and the keyboard squashes it for a coin', async ({
  page,
  request,
}) => {
  session = `e2e-bugs-${Date.now()}`;
  const post = (data: object) =>
    request.post('/event', { data: { session_id: session, cwd: CWD, ...data } });
  await post({ hook_event_name: 'SessionStart' });
  await config(request, true);
  for (const command of ['npm run e2e-one', 'npm run e2e-two'])
    await post({
      hook_event_name: 'PostToolUseFailure',
      tool_name: 'Bash',
      tool_input: { command },
    });
  // The first step works later: its bug turns golden.
  await post({
    hook_event_name: 'PostToolUse',
    tool_name: 'Bash',
    tool_input: { command: 'npm run e2e-one' },
  });

  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  const golden = page.getByRole('button', { name: /^Golden bug.*by e2e-bugs/ });
  const plain = page.getByRole('button', { name: /^Bug, from a failed step by e2e-bugs/ });
  await expect(golden).toHaveCount(1);
  await expect(plain).toHaveCount(1);

  const before = Number(await page.locator('#coins-toggle .coins-num').textContent());
  await golden.focus();
  await page.keyboard.press('Enter');
  const card = page.getByRole('dialog', { name: 'Golden bug' });
  await expect(card).toContainText('Squashed! +3 coins.');
  await expect(card).toContainText('npm run e2e-one');
  await expect(page.locator('#coins-toggle .coins-num')).toHaveText(String(before + 3));
  // Privacy mode turned on while the card is open hides what failed at once.
  await page.locator('#privacy-toggle').click();
  await expect(card).toContainText('Hidden in privacy mode.');
  await expect(card).not.toContainText('npm run e2e-one');
  await page.locator('#privacy-toggle').click();
  await expect(card).toContainText('npm run e2e-one');
  await card.getByRole('button', { name: "Open e2e-bugs's monitor" }).click();
  await expect(card).toBeHidden();
  await page.keyboard.press('Escape');

  // Privacy mode hides what failed.
  await page.locator('#privacy-toggle').click();
  await plain.focus();
  await page.keyboard.press('Enter');
  const second = page.getByRole('dialog', { name: 'Bug' });
  await expect(second).toContainText('Hidden in privacy mode.');
  await expect(second).not.toContainText('e2e-two');
  await page.keyboard.press('Escape');
  await page.locator('#privacy-toggle').click();

  // Off from the command palette: no bugs, and the routes close.
  await post({
    hook_event_name: 'PostToolUseFailure',
    tool_name: 'Bash',
    tool_input: { command: 'x' },
  });
  await expect(page.locator('.bug-button')).not.toHaveCount(0);
  await palette(page, 'turn bug hunt off');
  await expect(page.locator('#settings-bug-hunt')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.bug-button')).toHaveCount(0);
  expect((await request.get('/api/games/bugs')).status()).toBe(404);
});
