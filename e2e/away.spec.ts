import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * "While you were away": a page opened after a break of 20 minutes or more shows what
 * happened meanwhile, each line opens what it is about, privacy shows counts only, and the
 * palette opens it again.
 */

const CWD = '/work/e2e-away';
const SEEN_KEY = 'claude-room.last-seen';
const BREAK_MS = 45 * 60_000;

async function work(request: APIRequestContext, session: string) {
  const base = { session_id: session, cwd: CWD, transcript_path: `/x/${session}.jsonl` };
  const post = (data: object) => request.post('/event', { data: { ...base, ...data } });
  await post({ hook_event_name: 'SessionStart' });
  for (let i = 0; i < 2; i++)
    await post({
      hook_event_name: 'PostToolUseFailure',
      tool_name: 'Bash',
      tool_input: { command: 'pnpm test' },
    });
  await post({ hook_event_name: 'Stop' });
  // Everyone leaves again: later specs need an empty office.
  return async () => {
    await post({ hook_event_name: 'SessionEnd' });
    await expect
      .poll(
        async () => {
          const state = (await (await request.get('/api/state')).json()) as {
            agents: Record<string, { sessionId: string }>;
          };
          return Object.values(state.agents).some((a) => a.sessionId === session);
        },
        { timeout: 20_000 },
      )
      .toBe(false);
  };
}

/** Opens the office as if you last looked `agoMs` ago. */
async function openAfter(page: Page, agoMs: number, privacy = false) {
  await page.addInitScript(
    ([key, at, priv]) => {
      try {
        if (!sessionStorage.getItem('away-set')) {
          sessionStorage.setItem('away-set', '1');
          localStorage.setItem(key, JSON.stringify({ at, day: 'old', cost: null, prs: null }));
          localStorage.setItem('claude-room.privacy', priv ? '1' : '0');
        }
      } catch {
        // no storage: the card never shows and the spec fails loudly
      }
    },
    [SEEN_KEY, Date.now() - agoMs, privacy] as const,
  );
  await page.goto('/?test&focus');
}

const card = (page: Page) => page.getByRole('region', { name: 'While you were away' });

test('after a break the card says what happened and each line opens it', async ({
  page,
  request,
}) => {
  const session = `e2e-away-${Date.now()}`;
  const leave = await work(request, session);
  try {
    await openAfter(page, BREAK_MS);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toContainText('Since');
    await expect(card(page)).toContainText(/\d+ steps? failed/);
    await expect(card(page)).toContainText('e2e-away finished at');
    await expect(card(page)).toContainText('pnpm test');

    // A line opens that agent's monitor and the card goes away.
    await card(page)
      .getByRole('button', { name: /e2e-away finished at/ })
      .click();
    await expect(page.getByRole('button', { name: 'Close monitor' })).toBeVisible();
    await expect(card(page)).toBeHidden();
    await page.keyboard.press('Escape');

    // The palette opens it again; Esc dismisses it.
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('combobox', { name: 'Command palette' }).fill('while I was away');
    await page.keyboard.press('Enter');
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByRole('button', { name: /Dismiss/ })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card(page)).toBeHidden();

    // Looking again right away: no card.
    await page.reload();
    await expect(page.locator('#status')).toHaveText('live');
    await page.waitForTimeout(2_500);
    await expect(card(page)).toBeHidden();
  } finally {
    await leave();
  }
});

test('privacy mode shows counts only', async ({ page, request }) => {
  const session = `e2e-away-private-${Date.now()}`;
  const leave = await work(request, session);
  try {
    await openAfter(page, BREAK_MS, true);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toContainText(/\d+ agents? finished/);
    await expect(card(page)).not.toContainText('e2e-away');
    await expect(card(page)).not.toContainText('pnpm');
    // Turning privacy off shows the details in place.
    await page.locator('#privacy-toggle').click();
    await expect(card(page)).toContainText('e2e-away');
    await card(page)
      .getByRole('button', { name: /Dismiss/ })
      .click();
    await expect(card(page)).toBeHidden();
  } finally {
    await leave();
  }
});

test.describe('on a first visit', () => {
  // A brand-new browser: the welcome tour was never finished.
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the away card waits until the welcome tour is closed', async ({ page, request }) => {
    const session = `e2e-away-welcome-${Date.now()}`;
    const leave = await work(request, session);
    try {
      await openAfter(page, BREAK_MS);
      const welcome = page.locator('.welcome');
      await expect(welcome).toBeVisible();
      await expect(page.locator('#status')).toHaveText('live');
      // Well past the moment the card would show (start-up settle time) on its own.
      await page.waitForTimeout(3_000);
      await expect(card(page)).toBeHidden();

      await welcome.getByRole('button', { name: 'Skip' }).click();
      await expect(welcome).toHaveCount(0);
      await expect(card(page)).toBeVisible();
      await expect(card(page)).toContainText('e2e-away finished at');
    } finally {
      await leave();
    }
  });
});
