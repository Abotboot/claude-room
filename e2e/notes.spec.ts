import { expect, test, type Page } from '@playwright/test';

type Hook = { chars(): { id: string; walking: boolean }[]; planes(): number };
const room = (page: Page) =>
  page.evaluate(() => {
    const h = (window as unknown as { __claudeRoom: Hook }).__claudeRoom;
    return { chars: h.chars(), planes: h.planes() };
  });

test('a note between teammates flies as a paper plane', async ({ page, request }) => {
  await page.goto('/?test');
  await expect(page.locator('#status')).toHaveText('live');
  const start = (id: string, cwd: string) =>
    request.post('/event', { data: { session_id: id, cwd, hook_event_name: 'SessionStart' } });
  await start('n1', '/work/alpha');
  await start('n2', '/work/beta');
  // Other specs share the server and may have agents in the room too: count only ours.
  const ours = async () =>
    (await room(page)).chars.filter((c) => c.id === 'n1' || c.id === 'n2').length;
  await expect.poll(ours).toBe(2);

  const planes: number[] = [];
  const watching = page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const seen: number[] = [];
        const h = (window as unknown as { __claudeRoom: Hook }).__claudeRoom;
        const id = setInterval(() => seen.push(h.planes()), 30);
        setTimeout(() => (clearInterval(id), resolve(seen)), 2_500);
      }),
  );
  await request.post('/event', {
    data: {
      session_id: 'n1',
      cwd: '/work/alpha',
      hook_event_name: 'PreToolUse',
      tool_name: 'SendMessage',
      tool_input: { recipient: 'beta', message: 'ready for review' },
    },
  });
  planes.push(...(await watching));
  expect(Math.max(...planes)).toBe(1); // took off
  expect(planes.at(-1)).toBe(0); // and landed
});
