import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * "This week": opens from today's stats and from the palette, counts the real events posted
 * here, and privacy mode hides command text and project names.
 */

const CWD = '/work/e2e-week';

async function work(request: APIRequestContext, session: string) {
  const base = { session_id: session, cwd: CWD, transcript_path: `/x/${session}.jsonl` };
  const post = (data: object) => request.post('/event', { data: { ...base, ...data } });
  await post({ hook_event_name: 'SessionStart' });
  await post({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' } });
  await post({
    hook_event_name: 'PostToolUseFailure',
    tool_name: 'Bash',
    tool_input: { command: 'pnpm e2e-week-check' },
  });
  await post({ hook_event_name: 'SessionEnd' });
}

const week = (page: Page) => page.getByRole('dialog', { name: 'THIS WEEK' });

async function open(page: Page, privacy: boolean) {
  await page.addInitScript((priv) => {
    try {
      localStorage.setItem('claude-room.privacy', priv ? '1' : '0');
    } catch {
      // no storage: privacy stays off and the privacy check fails loudly
    }
  }, privacy);
  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
}

test('this week opens from the stats wall and counts real events', async ({ page, request }) => {
  await work(request, `e2e-week-${Date.now()}`);
  await open(page, false);
  await page.locator('#stats-toggle').click();
  await page.getByRole('button', { name: 'This week' }).click();
  await expect(week(page)).toBeVisible();
  await expect(week(page)).toContainText('ACTIVE HOURS PER DAY');
  await expect(week(page).getByText('sessions', { exact: true })).toBeVisible();
  await expect(week(page)).toContainText('$ pnpm e2e-week-check');
  // One bar per day, named for screen readers.
  await expect(week(page).locator('.week-day')).toHaveCount(7);
  await expect(week(page).getByRole('img')).toHaveAttribute('aria-label', /active/);
  // Esc closes it and nothing else is left open.
  await page.keyboard.press('Escape');
  await expect(week(page)).toBeHidden();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the palette opens this week, and privacy hides command text', async ({ page }) => {
  await open(page, true);
  await page.locator('#items-toggle').focus();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Command palette' }).fill('this week');
  await page.keyboard.press('Enter');
  await expect(week(page)).toBeVisible();
  await expect(week(page)).toContainText('Hidden in privacy mode.');
  await expect(week(page)).not.toContainText('e2e-week-check');
  await week(page).getByRole('button', { name: 'Close this week' }).click();
  await expect(week(page)).toBeHidden();
});

test('pressing P while this week is open hides commands and projects at once', async ({
  page,
  request,
}) => {
  await work(request, `e2e-week-p-${Date.now()}`);
  await open(page, false);
  await page.locator('#stats-toggle').click();
  await page.getByRole('button', { name: 'This week' }).click();
  await expect(week(page)).toContainText('$ pnpm e2e-week-check');
  await page.keyboard.press('p');
  await expect(page.locator('#privacy-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(week(page).getByText('Hidden in privacy mode.')).toHaveCount(2);
  await expect(week(page)).not.toContainText('e2e-week-check');
  await page.keyboard.press('p');
  await expect(week(page)).toContainText('$ pnpm e2e-week-check');
});

test('another site can never read the weekly numbers', async ({ request }) => {
  const res = await request.get('/api/insights?days=7', {
    headers: { origin: 'http://evil.example' },
  });
  expect(res.status()).toBe(403);
});
