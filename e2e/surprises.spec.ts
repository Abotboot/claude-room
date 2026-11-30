import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { GithubData } from '../src/server/github/collect';
import type { GithubSource } from '../src/server/github/source';
import { startServer, type RoomServer } from '../src/server/server';

/**
 * Surprises tied to real events: a `gh pr merge` rings the desk bell, checks turning red send
 * the plumber to the GitHub rack, and the switch (Settings or the command palette) turns them off.
 */

type Hook = {
  surprises(): Record<string, number | string | null>;
  visitors(): string[];
};
const surprises = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.surprises());
const visitors = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.visitors());

async function boot(page: Page, url: string) {
  await page.goto(url);
  await page.waitForFunction(
    () => 'surprises' in ((window as { __claudeRoom?: object }).__claudeRoom ?? {}),
  );
}

test('a merged pull request rings the desk bell; the switch turns surprises off', async ({
  page,
  request,
}) => {
  const session = `e2e-bell-${Date.now()}`;
  const base = { session_id: session, cwd: '/work/e2e-bell', transcript_path: '/x/b.jsonl' };
  const post = (data: object) => request.post('/event', { data: { ...base, ...data } });
  const merge = (n: number) =>
    post({
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_input: { command: `gh pr merge ${n} --squash` },
    });
  try {
    await post({ hook_event_name: 'SessionStart', source: 'startup' });
    await boot(page, '/?test');
    await expect.poll(async () => (await surprises(page)).bell).toBe(0);

    // Switched off (from the command palette): a merge rings nothing.
    const toggle = async (label: RegExp) => {
      await page.keyboard.press('ControlOrMeta+k');
      await page.keyboard.type('surprises');
      await page.getByRole('option', { name: label }).click();
    };
    await toggle(/Turn surprises off/);
    await expect(page.locator('#settings-surprises')).toHaveAttribute('aria-pressed', 'false');
    await merge(5);
    await expect(page.locator('#log')).toContainText('Merged! Office party');
    await page.waitForTimeout(500);
    expect((await surprises(page)).bell).toBe(0);

    // Back on: the next merge rings the bell. A plain git merge never does.
    await toggle(/Turn surprises on/);
    await post({
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'git merge main' },
    });
    await page.waitForTimeout(500);
    expect((await surprises(page)).bell).toBe(0);
    await merge(6);
    await expect.poll(async () => (await surprises(page)).bell, { timeout: 10_000 }).toBe(1);
  } finally {
    await post({ hook_event_name: 'SessionEnd' });
  }
});

const CWD = mkdtempSync(join(tmpdir(), 'claude-room-surprise-e2e-'));
const pr = (checks: 'pending' | 'failure'): GithubData => ({
  prs: [
    {
      repo: 'octo/app',
      number: 7,
      title: 'Add cart',
      branch: 'feat/cart',
      url: 'https://github.com/octo/app/pull/7',
      draft: false,
      mine: true,
      checks,
    },
  ],
  reviews: [],
  notifications: { count: 0, more: false, latest: [] },
  desks: [],
});

test.describe('red checks (fake GitHub source)', () => {
  let server: RoomServer | null = null;
  let checks: 'pending' | 'failure' = 'pending';
  test.beforeAll(async () => {
    const source: GithubSource = { load: () => Promise.resolve(pr(checks)) };
    server = await startServer({
      port: 0,
      webDir: resolve('dist/web'),
      github: { source, intervalMs: 500 },
    });
  });
  test.afterAll(async () => {
    await server?.close();
  });

  test('send the plumber to the GitHub rack', async ({ page, request }) => {
    const base = `http://localhost:${server?.port}`;
    await request.post(`${base}/event`, {
      data: { session_id: 'ci-1', cwd: CWD, hook_event_name: 'SessionStart', source: 'startup' },
    });
    await boot(page, `${base}/?test`);
    await page.waitForTimeout(1_500);
    expect((await surprises(page)).plumber).toBe(0);
    checks = 'failure';
    await expect.poll(async () => (await surprises(page)).plumber, { timeout: 10_000 }).toBe(1);
    await expect.poll(() => visitors(page), { timeout: 10_000 }).toContain('plumber');
  });
});
