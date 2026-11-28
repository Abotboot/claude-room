import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

interface CharView {
  id: string;
  x: number;
  y: number;
  walking: boolean;
  pose: string;
  seated: boolean;
}

const CWD = '/work/e2e-shop';
const hook = (request: APIRequestContext, session: string, body: Record<string, unknown>) =>
  request.post('/event', { data: { session_id: session, cwd: CWD, ...body } });

const chars = (page: Page): Promise<CharView[]> =>
  page.evaluate(() =>
    (window as unknown as { __claudeRoom: { chars(): CharView[] } }).__claudeRoom.chars(),
  );

const charOf = async (page: Page, id: string) => (await chars(page)).find((c) => c.id === id);

test('an agent walks to the boss when it needs permission, then back to its desk', async ({
  page,
  request,
}) => {
  await page.goto('/?test');
  await expect(page.locator('#status')).toHaveText('live');
  await expect(page.locator('#empty')).toBeVisible();

  const id = `e2e-${Date.now()}`;
  await hook(request, id, { hook_event_name: 'SessionStart' });
  await hook(request, id, {
    hook_event_name: 'PreToolUse',
    tool_name: 'Edit',
    tool_input: { file_path: `${CWD}/src/cart.ts` },
  });

  // Walks in from the door and sits at a desk.
  await expect.poll(async () => (await charOf(page, id))?.seated, { timeout: 15_000 }).toBe(true);
  await expect.poll(async () => (await charOf(page, id))?.walking, { timeout: 15_000 }).toBe(false);
  await expect(page.locator('#room')).toContainText('e2e-shop');
  const desk = await charOf(page, id);

  // Needs permission → walks to the first boss queue spot (536, 332).
  await hook(request, id, {
    hook_event_name: 'PermissionRequest',
    tool_name: 'Bash',
    tool_input: { command: 'npm install stripe' },
  });
  await expect(page.locator('#queue-box')).toBeVisible();
  await expect(page.locator('#queue-question')).toHaveText('Can I run: $ npm install stripe?');
  await expect(page).toHaveTitle('(1) Claude Room');
  await expect
    .poll(
      async () => {
        const c = await charOf(page, id);
        return c && !c.walking ? `${c.x},${c.y},${c.pose}` : 'walking';
      },
      { timeout: 15_000 },
    )
    .toBe('536,332,ask');

  // The boss answers → leaves the queue and walks back to the same desk.
  await hook(request, id, { hook_event_name: 'PostToolUse', tool_name: 'Bash' });
  await expect(page.locator('#queue-box')).toBeHidden();
  await expect(page).toHaveTitle('Claude Room');
  await expect
    .poll(
      async () => {
        const c = await charOf(page, id);
        return c && !c.walking ? `${c.x},${c.y}` : 'walking';
      },
      { timeout: 15_000 },
    )
    .toBe(`${desk?.x},${desk?.y}`);

  await hook(request, id, { hook_event_name: 'SessionEnd' });
  await expect.poll(async () => await charOf(page, id), { timeout: 15_000 }).toBeUndefined();
});

test('stays smooth with 20 agents in the room', async ({ page, request }) => {
  // Focus mode: no rain, visitors or random effects, so the number is the same every run.
  await page.goto('/?test&focus');
  await expect(page.locator('#status')).toHaveText('live');
  const tools = [
    { tool_name: 'Edit', tool_input: { file_path: '/x/a.ts' } },
    { tool_name: 'Read', tool_input: { file_path: '/x/b.ts' } },
    { tool_name: 'Bash', tool_input: { command: 'npm test' } },
    { tool_name: 'WebSearch', tool_input: { query: 'pixi' } },
  ];
  const ids = Array.from({ length: 20 }, (_, i) => `perf-${Date.now()}-${i}`);
  try {
    for (const [i, id] of ids.entries()) {
      await hook(request, id, { hook_event_name: 'SessionStart', cwd: `/work/p${i % 5}` });
      await hook(request, id, {
        hook_event_name: 'PreToolUse',
        cwd: `/work/p${i % 5}`,
        ...tools[i % tools.length],
      });
    }
    await expect
      .poll(async () => (await chars(page)).length, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(20);

    const fps = await page.evaluate(async () => {
      const room = (window as unknown as { __claudeRoom: { frames(): number } }).__claudeRoom;
      const start = room.frames();
      await new Promise((r) => setTimeout(r, 2000));
      return (room.frames() - start) / 2;
    });
    test.info().annotations.push({ type: 'fps', description: String(fps) });
    // CI runners have no GPU (software rendering on a shared machine), so there this only
    // checks that the office keeps animating. On a real machine 20 agents must stay smooth.
    expect(fps).toBeGreaterThan(process.env.CI ? 3 : 45);
  } finally {
    // Always send them home, so later specs find free desks even if this one failed.
    for (const id of ids) await hook(request, id, { hook_event_name: 'SessionEnd' });
  }
});

test('agents already in the office appear in place after a reload', async ({ page, request }) => {
  const id = `reload-${Date.now()}`;
  await hook(request, id, { hook_event_name: 'SessionStart' });
  await hook(request, id, {
    hook_event_name: 'PreToolUse',
    tool_name: 'Edit',
    tool_input: { file_path: `${CWD}/src/a.ts` },
  });
  await page.goto('/?test');
  await expect(page.locator('#status')).toHaveText('live');
  await expect.poll(async () => (await charOf(page, id)) !== undefined).toBe(true);
  const first = await charOf(page, id);
  // Not walking in from the door (56,160): it is already standing or sitting at its spot.
  expect(first?.walking).toBe(false);
  expect(`${first?.x},${first?.y}`).not.toBe('56,160');
  await hook(request, id, { hook_event_name: 'SessionEnd' });
});
