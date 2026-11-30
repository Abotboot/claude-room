import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Stuck detector: the same command failing three times puts a red "!" over the agent, the
 * palette offers "Why is … stuck?", its monitor says why, and it all clears once the command
 * passes again.
 */

const CWD = '/work/e2e-stuck';

function poster(request: APIRequestContext, session: string) {
  const base = { session_id: session, cwd: CWD, transcript_path: `/x/${session}.jsonl` };
  return (data: object) => request.post('/event', { data: { ...base, ...data } });
}

async function leave(request: APIRequestContext, session: string) {
  await poster(request, session)({ hook_event_name: 'SessionEnd' });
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
}

type Hook = { chars: () => { id: string; stuck: boolean }[] };

/** Whether the red "!" is up over this agent (null until the office has drawn it). */
const markUp = (page: Page, id: string) =>
  page.evaluate(
    (who) =>
      (window as unknown as { __claudeRoom?: Hook }).__claudeRoom?.chars().find((c) => c.id === who)
        ?.stuck ?? null,
    id,
  );

test('a failing command flags the agent, says why, and clears when it passes', async ({
  page,
  request,
}) => {
  const session = `e2e-stuck-${Date.now()}`;
  const post = poster(request, session);
  const bash = { tool_name: 'Bash', tool_input: { command: 'npm test' } };
  try {
    await post({ hook_event_name: 'SessionStart' });
    await post({ hook_event_name: 'UserPromptSubmit', prompt: 'fix it' });
    for (let i = 0; i < 3; i++) {
      await post({ hook_event_name: 'PreToolUse', ...bash });
      await post({ hook_event_name: 'PostToolUseFailure', ...bash, error: 'exit 1' });
    }
    await page.goto('/?test&focus');
    await expect.poll(() => markUp(page, session), { timeout: 15_000 }).toBe(true);

    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('stuck');
    const why = page.getByRole('option', { name: /Why is e2e-stuck stuck\?/ });
    await expect(why).toContainText('npm test failed 3 times');
    await why.click();
    const line = page.locator('.monitor-stuck');
    await expect(line).toHaveText(/^Looks stuck: npm test failed 3 times in \d+ minutes?$/);

    // The same command passing is progress: the line and the mark go away by themselves.
    await post({ hook_event_name: 'PreToolUse', ...bash });
    await post({
      hook_event_name: 'PostToolUse',
      ...bash,
      tool_response: { stdout: 'ok', stderr: '', interrupted: false },
    });
    await expect(line).toBeHidden();
    await expect.poll(() => markUp(page, session), { timeout: 15_000 }).toBe(false);
    await page.keyboard.press('Escape');
  } finally {
    await leave(request, session);
  }
});

test('privacy mode keeps the reason but never the command', async ({ page, request }) => {
  const session = `e2e-stuck-private-${Date.now()}`;
  const post = poster(request, session);
  const bash = { tool_name: 'Bash', tool_input: { command: 'npm run secret-task' } };
  try {
    await post({ hook_event_name: 'SessionStart' });
    for (let i = 0; i < 3; i++)
      await post({ hook_event_name: 'PostToolUseFailure', ...bash, error: 'exit 1' });
    await page.addInitScript(() => {
      try {
        localStorage.setItem('claude-room.privacy', '1');
      } catch {
        // no storage: the spec fails loudly below
      }
    });
    await page.goto('/?test&focus');
    await expect.poll(() => markUp(page, session), { timeout: 15_000 }).toBe(true);
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('stuck');
    await page.getByRole('option', { name: /Why is e2e-stuck stuck\?/ }).click();
    const line = page.locator('.monitor-stuck');
    await expect(line).toHaveText(/^Looks stuck: The same step failed 3 times/);
    await expect(page.locator('.monitor')).not.toContainText('secret-task');
    await page.keyboard.press('Escape');
  } finally {
    await leave(request, session);
  }
});
