import { expect, test, type Page } from '@playwright/test';

interface CharView {
  id: string;
  x: number;
  y: number;
  walking: boolean;
  pose: string;
  seated: boolean;
}
const chars = (page: Page): Promise<CharView[]> =>
  page.evaluate(() =>
    (window as unknown as { __claudeRoom: { chars(): CharView[] } }).__claudeRoom.chars(),
  );

/** Polls the scene until `pred` holds for some frame, recording poses seen meanwhile. */
/** CI renders without a GPU at a few frames a second, so walks there take a few times longer. */
const SLOW = process.env.CI ? 3 : 1;

async function waitFor(page: Page, pred: (c: CharView[]) => boolean, ms = 12_000 * SLOW) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const c = await chars(page);
    if (pred(c)) return c;
    await page.waitForTimeout(80);
  }
  throw new Error('condition not reached');
}

test('a junior fetches its brief from the senior and brings the report back', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000 * SLOW);
  const post = (data: Record<string, unknown>) =>
    request.post('/event', { data: { session_id: 'h1', cwd: '/work/shop', ...data } });
  await page.goto('/?test');
  await expect(page.locator('#status')).toHaveText('live');
  // Earlier specs' agents leave a few seconds after their sessions end. Desks are given out by
  // the server, so wait until it has nobody left (people may still be walking out on screen).
  await expect
    .poll(
      async () =>
        Object.keys(((await (await request.get('/api/state')).json()) as { agents: object }).agents)
          .length,
      { timeout: 30_000 },
    )
    .toBe(0);
  await post({ hook_event_name: 'SessionStart' });
  await post({ hook_event_name: 'UserPromptSubmit', prompt: 'go' });
  // Seated at its desk, not just standing at the door where it appears.
  const seated = await waitFor(page, (c) => c.some((x) => x.id === 'h1' && x.seated && !x.walking));
  const senior = seated.find((x) => x.id === 'h1') as CharView;

  await post({ hook_event_name: 'SubagentStart', agent_id: 'jr1', agent_type: 'explorer' });
  const brief = await waitFor(page, (c) =>
    c.some((x) => x.id.includes('jr1') && x.pose === 'handoff' && !x.walking),
  );
  const jr = brief.find((x) => x.id.includes('jr1')) as CharView;
  expect(Math.hypot(jr.x - senior.x, jr.y - senior.y)).toBeLessThan(60);

  // It goes off to work, then hands the report back on SubagentStop.
  await waitFor(page, (c) => c.some((x) => x.id.includes('jr1') && x.pose !== 'handoff'));
  await post({ hook_event_name: 'SubagentStop', agent_id: 'jr1' });
  const back = await waitFor(page, (c) =>
    c.some((x) => x.id.includes('jr1') && x.pose === 'handoff' && !x.walking),
  );
  const jr2 = back.find((x) => x.id.includes('jr1')) as CharView;
  expect(Math.hypot(jr2.x - senior.x, jr2.y - senior.y)).toBeLessThan(60);

  // Then it leaves and is gone.
  await waitFor(page, (c) => !c.some((x) => x.id.includes('jr1')), 20_000 * SLOW);
  await post({ hook_event_name: 'SessionEnd' });
});
