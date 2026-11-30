import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Coffee talk: two agents resting after their tasks swap a line built from what they really
 * did. With privacy on they only make small talk.
 */

const CWD = '/work/e2e-coffee';

function poster(request: APIRequestContext, session: string) {
  const base = { session_id: session, cwd: `${CWD}-${session}` };
  return (data: object) => request.post('/event', { data: { ...base, ...data } });
}

async function finishWork(request: APIRequestContext, session: string, fixTests: boolean) {
  const post = poster(request, session);
  await post({ hook_event_name: 'SessionStart' });
  await post({ hook_event_name: 'UserPromptSubmit', prompt: 'go' });
  if (fixTests) {
    const test = { tool_name: 'Bash', tool_input: { command: 'pnpm test' } };
    await post({ hook_event_name: 'PreToolUse', ...test });
    await post({ hook_event_name: 'PostToolUseFailure', ...test });
    await post({ hook_event_name: 'PreToolUse', ...test });
    await post({ hook_event_name: 'PostToolUse', ...test, tool_response: { exit_code: 0 } });
  }
  await post({ hook_event_name: 'Stop' });
}

type Hook = { talk: () => { id: string; text: string } | null };
const talk = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom?: Hook }).__claudeRoom?.talk() ?? null);

async function heard(page: Page): Promise<string[]> {
  const lines = new Set<string>();
  await expect
    .poll(
      async () => {
        const now = await talk(page);
        if (now) lines.add(now.text);
        return lines.size;
      },
      { timeout: 30_000, intervals: [250] },
    )
    .toBeGreaterThanOrEqual(2);
  return [...lines];
}

async function leave(request: APIRequestContext, sessions: string[]) {
  for (const s of sessions) await poster(request, s)({ hook_event_name: 'SessionEnd' });
  // Later specs want an empty office.
  await expect
    .poll(
      async () => {
        const state = (await (await request.get('/api/state')).json()) as {
          agents: Record<string, { sessionId: string }>;
        };
        return Object.values(state.agents).some((a) => sessions.includes(a.sessionId));
      },
      { timeout: 20_000 },
    )
    .toBe(false);
}

test('agents on a break talk about their real work', async ({ page, request }) => {
  await page.goto('/?test');
  await expect(page.locator('#status')).toHaveText('live');
  await finishWork(request, 'cof-a', false);
  await finishWork(request, 'cof-b', true);
  const lines = await heard(page);
  expect(lines.some((l) => /tests|green|tries|task/i.test(l))).toBe(true);
  await leave(request, ['cof-a', 'cof-b']);
});

test('privacy mode turns coffee talk into small talk', async ({ page, request }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('claude-room.privacy', '1');
    } catch {
      // Ignored in a locked-down browser.
    }
  });
  await page.goto('/?test');
  await expect(page.locator('#status')).toHaveText('live');
  await finishWork(request, 'cof-c', true);
  await finishWork(request, 'cof-d', true);
  const lines = await heard(page);
  for (const l of lines) expect(l).not.toMatch(/tests|tries|task|files/i);
  await leave(request, ['cof-c', 'cof-d']);
});
