import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type APIRequestContext } from '@playwright/test';

const CWD = '/work/e2e-approve';
/** The e2e server's room dir (never the real home), where it wrote server.json. */
const ROOM = join(process.env.CLAUDE_ROOM_E2E_HOME ?? '', '.claude-room');
const AUDIT = join(ROOM, 'approvals.log');
/**
 * The opt-in PermissionRequest hook, installed into the room dir as `install
 * --approve-from-screen` does and run exactly as Claude Code would run it: it finds
 * server.json (secret, port, pid) next to itself, with no environment variables.
 */
const HOOK = join(ROOM, 'permission.mjs');

interface HookRun {
  code: number | null;
  stdout: string;
}

const runHook = (payload: Record<string, unknown>): Promise<HookRun> =>
  new Promise((resolve) => {
    if (!existsSync(HOOK)) copyFileSync('dist/permission.mjs', HOOK);
    const child = spawn('node', [HOOK]);
    let stdout = '';
    child.stdout.on('data', (c) => (stdout += c));
    child.on('exit', (code) => resolve({ code, stdout }));
    child.stdin.end(JSON.stringify(payload));
  });

const permission = (session: string, command: string) => ({
  session_id: session,
  cwd: CWD,
  hook_event_name: 'PermissionRequest',
  tool_name: 'Bash',
  tool_input: { command },
});

const startSession = (request: APIRequestContext, session: string) =>
  request.post('/event', {
    data: { session_id: session, cwd: CWD, hook_event_name: 'SessionStart' },
  });

/** Leave the office, so later specs find the boss queue empty. */
const endSession = (request: APIRequestContext, session: string) =>
  request.post('/event', {
    data: { session_id: session, cwd: CWD, hook_event_name: 'SessionEnd' },
  });

const auditOutcomes = (session: string): string[] =>
  existsSync(AUDIT)
    ? readFileSync(AUDIT, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { agent: string; outcome: string })
        .filter((l) => l.agent === session)
        .map((l) => l.outcome)
    : [];

test('the boss clicks Allow on the queue card and Claude gets the allow decision', async ({
  page,
  request,
}) => {
  await page.goto('/?test');
  await expect(page.locator('#status')).toHaveText('live');
  const session = `e2e-allow-${Date.now()}`;
  await startSession(request, session);

  try {
    const hook = runHook(permission(session, 'npm install e2e-allow'));
    await expect(page.locator('#queue-detail')).toContainText('npm install e2e-allow');
    // The bubble offers Review and Deny only; Allow lives on the card, armed after a short pause.
    await expect(page.locator('#queue-allow')).toBeEnabled();
    await page.locator('#queue-allow').click();

    const res = await hook;
    expect(res.code).toBe(0);
    expect(JSON.parse(res.stdout)).toEqual({
      hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } },
    });
    // The agent leaves the queue and gets back to work.
    await expect(page.locator('#queue-box')).toBeHidden();
    expect(auditOutcomes(session)).toEqual(['allow']);
  } finally {
    // Always leave, so a failure here doesn't leave this agent at the front of the queue.
    await endSession(request, session);
  }
});

test('with no click the hook gives up quietly and Claude asks in the terminal', async ({
  page,
  request,
}) => {
  await page.goto('/?test');
  await expect(page.locator('#status')).toHaveText('live');
  const session = `e2e-timeout-${Date.now()}`;
  await startSession(request, session);

  try {
    const started = Date.now();
    const hook = runHook(permission(session, 'npm install e2e-timeout'));
    await expect(page.locator('#queue-detail')).toContainText('npm install e2e-timeout');

    // The e2e server waits 4s (15s on CI; CLAUDE_ROOM_APPROVAL_WAIT_MS) instead of 55s.
    const res = await hook;
    expect(res).toEqual({ code: 0, stdout: '' });
    expect(Date.now() - started).toBeGreaterThanOrEqual(3_500);
    // The buttons go away: nothing on the screen can answer that request any more.
    await expect(page.locator('#queue-approve')).toBeHidden();
    expect(auditOutcomes(session)).toEqual(['timeout']);
    // Claude now asks in the terminal; answering there sends the agent back to work.
    await endSession(request, session);
    await expect(page.locator('#queue-box')).toBeHidden();
  } finally {
    await endSession(request, session); // a second SessionEnd is harmless
  }
});
