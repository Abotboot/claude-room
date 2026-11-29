import { expect, test } from '@playwright/test';
import { ownOffice } from './helpers/own-office';

/**
 * A busy office: 30+ agents with helpers in two rooms, someone waiting at the boss desk. Nothing
 * crashes, and nobody stands on anybody else (they used to pile up on the door).
 */
const office = ownOffice(4797, '/work/shop');
const SLOW = process.env.CI ? 3 : 1;

interface CharView {
  id: string;
  x: number;
  y: number;
  walking: boolean;
}

test.beforeAll(() => office.start());
test.afterAll(() => office.close());

test('30+ agents in two rooms spread out without errors', async ({ page }) => {
  test.setTimeout(90_000 * SLOW);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${office.base}/?test`);
  await expect(page.locator('#status')).toHaveText('live');
  for (const [project, count] of [
    ['shop', 14],
    ['api', 10],
  ] as const) {
    for (let i = 0; i < count; i++) {
      const base = { session_id: `${project}-${i}`, cwd: `/work/${project}` };
      await office.post({ ...base, hook_event_name: 'SessionStart' });
      await office.post({ ...base, hook_event_name: 'UserPromptSubmit', prompt: 'go' });
      await office.post({
        ...base,
        hook_event_name: 'PreToolUse',
        tool_name: i % 2 ? 'Read' : 'Bash',
        tool_input: i % 2 ? { file_path: '/w/a.ts' } : { command: 'pnpm test' },
      });
      if (i % 3 === 0) {
        const helper = { ...base, agent_id: `h${i}`, agent_type: 'Explore' };
        await office.post({ ...helper, hook_event_name: 'SubagentStart' });
        await office.post({
          ...helper,
          hook_event_name: 'PreToolUse',
          tool_name: 'Grep',
          tool_input: { pattern: 'x' },
        });
      }
    }
  }
  await office.post({
    session_id: 'shop-2',
    cwd: '/work/shop',
    hook_event_name: 'Notification',
    notification_type: 'permission_prompt',
    message: 'Claude needs your permission to use Bash',
  });
  await expect(page.locator('#queue-box')).toBeVisible();
  const chars = () =>
    page.evaluate(() =>
      (window as unknown as { __claudeRoom: { chars(): CharView[] } }).__claudeRoom.chars(),
    );
  await expect.poll(async () => (await chars()).length).toBeGreaterThanOrEqual(30);
  // Once everyone has walked in, no two people share a spot.
  await expect
    .poll(
      async () => {
        const c = await chars();
        if (c.some((x) => x.walking)) return -1;
        return new Set(c.map((x) => `${x.x},${x.y}`)).size - c.length;
      },
      { timeout: 45_000 * SLOW },
    )
    .toBe(0);
  await page.locator('#room-tabs button', { hasText: 'shop' }).first().click();
  await expect.poll(async () => (await chars()).length).toBeLessThan(30);
  expect(errors).toEqual([]);
});
