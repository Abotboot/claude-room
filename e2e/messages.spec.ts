import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const HOME = process.env.CLAUDE_ROOM_E2E_HOME ?? '';
const ROOM = join(HOME, '.claude-room');
/** Installed by the e2e server at start (messages are on in its temp settings). */
const HOOK = join(ROOM, 'message.mjs');
const CWD = '/work/e2e-messages';

interface Run {
  code: number | null;
  stderr: string;
}

/** Runs the message hook exactly as Claude Code would after a turn ends. */
const runHook = (session: string): Promise<Run> =>
  new Promise((resolve) => {
    const child = spawn('node', [HOOK]);
    let stderr = '';
    child.stderr.on('data', (c) => (stderr += c));
    child.on('exit', (code) => resolve({ code, stderr }));
    child.stdin.end(JSON.stringify({ session_id: session, cwd: CWD, hook_event_name: 'Stop' }));
  });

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

async function clickWorld(page: Page, x: number, y: number) {
  const cam = await camera(page);
  const box = await page.locator('#canvas canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.click(box.x + cam.x + x * cam.scale, box.y + cam.y + y * cam.scale);
}

test('write to an agent from its conversation; the message hook wakes it with the text', async ({
  page,
  request,
}) => {
  const session = `e2e-msg-${Date.now()}`;
  const dir = join(HOME, '.claude', 'projects', '-work-e2e-messages');
  mkdirSync(dir, { recursive: true });
  const transcript = join(dir, `${session}.jsonl`);
  const line = {
    type: 'user',
    timestamp: new Date().toISOString(),
    message: { role: 'user', content: 'fix the flaky login test' },
  };
  writeFileSync(transcript, `${JSON.stringify(line)}\n`);
  const base = { session_id: session, cwd: CWD, transcript_path: transcript };

  await page.goto('/?test');
  await expect(page.locator('#status')).toHaveText('live');
  await request.post('/event', { data: { ...base, hook_event_name: 'SessionStart' } });
  await request.post('/event', {
    data: { ...base, hook_event_name: 'UserPromptSubmit', prompt: 'fix the flaky login test' },
  });

  try {
    // Walking in from the door to a desk takes a few seconds.
    await expect
      .poll(
        async () => (await chars(page)).some((c) => c.id === session && c.seated && !c.walking),
        {
          timeout: 30_000,
        },
      )
      .toBe(true);
    const me = (await chars(page)).find((c) => c.id === session && c.seated && !c.walking);
    if (!me) throw new Error('nobody seated');
    // Clicking the person opens the monitor; its Conversation button opens the drawer.
    await clickWorld(page, me.x, me.y - 14);
    await page.locator('.monitor-talk').click();
    const drawer = page.locator('.conv');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('fix the flaky login test');

    await page.locator('.conv-input').fill('also run the e2e tests, please');
    await page.locator('.conv-send').click();
    await expect(page.locator('.conv-sent')).toContainText('waiting');
    await expect(page.locator('.conv-send')).toBeDisabled();

    // The turn ends: the hook picks the message up and wakes Claude with it.
    const r = await runHook(session);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('also run the e2e tests, please');
    await expect(page.locator('.conv-sent')).toContainText('delivered');

    const log = readFileSync(join(ROOM, 'messages.log'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { session: string; outcome: string })
      .filter((l) => l.session === session)
      .map((l) => l.outcome);
    expect(log).toEqual(['sent', 'delivered']);
  } finally {
    await request.post('/event', { data: { ...base, hook_event_name: 'SessionEnd' } });
  }
});
