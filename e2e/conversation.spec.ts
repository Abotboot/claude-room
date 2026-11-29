import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const HOME = process.env.CLAUDE_ROOM_E2E_HOME ?? '';
const CWD = '/work/e2e-conversation';

interface Cam {
  scale: number;
  x: number;
  y: number;
}
interface CharView {
  id: string;
  x: number;
  y: number;
  seated: boolean;
  walking: boolean;
}
type Hook = { camera(): Cam; chars(): CharView[] };
const camera = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.camera());
const chars = (page: Page) =>
  page.evaluate(() => (window as unknown as { __claudeRoom: Hook }).__claudeRoom.chars());

const line = (o: object) => `${JSON.stringify(o)}\n`;
const at = (s: number) => new Date(Date.now() - 60_000 + s * 1000).toISOString();

test('the drawer formats replies, folds long ones, shows why a step failed, and searches', async ({
  page,
  request,
}) => {
  const session = `e2e-conv-${Date.now()}`;
  const dir = join(HOME, '.claude', 'projects', '-work-e2e-conversation');
  mkdirSync(dir, { recursive: true });
  const transcript = join(dir, `${session}.jsonl`);
  const long = Array.from({ length: 40 }, (_, i) => `- step ${i + 1} of the plan`).join('\n');
  writeFileSync(
    transcript,
    line({ type: 'user', timestamp: at(1), message: { role: 'user', content: 'ship the fix' } }) +
      line({
        type: 'assistant',
        timestamp: at(2),
        message: {
          role: 'assistant',
          content: [
            { type: 'text', text: '## Plan\nRun **the tests** with `pnpm test`.\n\n' + long },
            { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'pnpm build' } },
          ],
        },
      }) +
      line({
        type: 'user',
        timestamp: at(3),
        message: {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: 't1',
              is_error: true,
              content: 'Exit code 1\nnpm ERR! missing script: build',
            },
          ],
        },
      }),
  );
  const base = { session_id: session, cwd: CWD, transcript_path: transcript };

  await page.goto('/?test');
  await expect(page.locator('#status')).toHaveText('live');
  await request.post('/event', { data: { ...base, hook_event_name: 'SessionStart' } });
  await request.post('/event', {
    data: { ...base, hook_event_name: 'UserPromptSubmit', prompt: 'ship the fix' },
  });
  try {
    // Seated or not (the desks may be full): standing still at the same spot twice is enough.
    let me: CharView | undefined;
    await expect
      .poll(
        async () => {
          const first = (await chars(page)).find((c) => c.id === session && !c.walking);
          await page.waitForTimeout(400);
          const again = (await chars(page)).find((c) => c.id === session && !c.walking);
          me = first && again && first.x === again.x && first.y === again.y ? again : undefined;
          return !!me;
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    if (!me) throw new Error('agent never stood still');
    const cam = await camera(page);
    const box = await page.locator('#canvas canvas').boundingBox();
    if (!box) throw new Error('no canvas');
    await page.mouse.click(
      box.x + cam.x + me.x * cam.scale,
      box.y + cam.y + (me.y - 14) * cam.scale,
    );
    await page.locator('.monitor-talk').click();
    const drawer = page.locator('.conv');
    await expect(drawer).toBeVisible();

    // Formatting: a heading, bold, inline code and a list, never raw ** or `.
    const reply = drawer.locator('.conv-claude').first();
    await expect(reply.locator('.md-h')).toHaveText('Plan');
    await expect(reply.locator('strong')).toHaveText('the tests');
    await expect(reply.locator('.md-icode')).toHaveText('pnpm test');
    await expect(reply.locator('.md-list li')).toHaveCount(40);
    await expect(reply).not.toContainText('**');

    // Folding: the long reply opens with Show all and closes again.
    await expect(reply.locator('.conv-folded')).toHaveCount(1);
    await reply.locator('.conv-more').click();
    await expect(reply.locator('.conv-folded')).toHaveCount(0);
    await expect(reply.locator('.conv-more')).toHaveText('Show less');

    // Why the step failed.
    await expect(drawer.locator('.conv-fail .conv-error')).toHaveText(
      'Exit code 1 · npm ERR! missing script: build',
    );

    // Search filters and highlights; Escape clears it first, then closes.
    await page.locator('.conv-search').fill('missing script');
    await expect(drawer.locator('.conv-found')).toHaveText('1 match');
    await expect(drawer.locator('.conv-mark')).toHaveText('missing script');
    await expect(drawer.locator('.conv-claude')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.conv-search')).toHaveValue('');
    await expect(drawer.locator('.conv-claude')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  } finally {
    await request.post('/event', { data: { ...base, hook_event_name: 'SessionEnd' } });
  }
});
