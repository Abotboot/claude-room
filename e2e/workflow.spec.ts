import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Workflow board: one session starting three helpers puts a flip chart in the room; its card
 * (from the chart or the command palette) shows the progress and each finished helper's result,
 * and privacy mode hides the results.
 */

const CWD = '/work/e2e-flow';

function poster(request: APIRequestContext, session: string) {
  const base = { session_id: session, cwd: CWD, transcript_path: `/x/${session}.jsonl` };
  return (data: object) => request.post('/event', { data: { ...base, ...data } });
}

type Hook = { workflow(): string | null; spots(): string[] };
const hook = (page: Page) =>
  page.evaluate(() => {
    const h = (window as unknown as { __claudeRoom?: Hook }).__claudeRoom;
    return h ? { chart: h.workflow(), spots: h.spots() } : null;
  });

test('a fan-out of helpers puts up a board with progress and results', async ({
  page,
  request,
}) => {
  const session = `e2e-flow-${Date.now()}`;
  const post = poster(request, session);
  try {
    await post({ hook_event_name: 'SessionStart' });
    for (const id of ['a', 'b', 'c'])
      await post({ hook_event_name: 'SubagentStart', agent_id: id, agent_type: 'reviewer' });
    await page.goto('/?test&focus');
    await expect.poll(async () => (await hook(page))?.chart, { timeout: 15_000 }).toBe('0/3');
    await expect.poll(async () => (await hook(page))?.spots).toContain('workflow');

    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('workflow');
    await page.getByRole('option', { name: /Open the workflow board/ }).click();
    const card = page.locator('.item-view');
    await expect(card).toContainText('e2e-flow · 3 helpers');
    await expect(card).toContainText('0 done · 3 running · 0 failed');
    await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');

    await post({
      hook_event_name: 'SubagentStop',
      agent_id: 'a',
      last_assistant_message: '## Review\nNo problems in the login flow',
    });
    await expect(card).toContainText('No problems in the login flow');
    await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    await expect.poll(async () => (await hook(page))?.chart).toBe('1/3');

    // Privacy mode: the result is agent text, so it goes.
    await page.locator('#privacy-toggle').click();
    await expect(card).not.toContainText('login flow');
    await expect(card).toContainText('Finished');
    await page.locator('#privacy-toggle').click();
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
  } finally {
    await post({ hook_event_name: 'SessionEnd' });
  }
});
