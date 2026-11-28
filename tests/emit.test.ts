import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type RoomServer } from '../src/server/server';
import { hooks } from './fixtures/hooks';

const EMIT = 'dist/emit.mjs';
let server: RoomServer | null = null;

beforeAll(() => {
  if (!existsSync(EMIT)) execFileSync('pnpm', ['exec', 'tsup'], { stdio: 'ignore' });
}, 60_000);
afterEach(async () => {
  await server?.close();
  server = null;
});

const runEmit = (input: string, port: number) =>
  spawnSync('node', [EMIT], {
    input,
    env: { ...process.env, CLAUDE_ROOM_PORT: String(port) },
    encoding: 'utf8',
    timeout: 5_000,
  });

describe('emit.mjs (the hook Claude Code runs)', () => {
  it('delivers the event to the server', async () => {
    server = await startServer({ port: 0 });
    const port = server.port;
    const done = new Promise<void>((resolve) => {
      const child = spawn('node', [EMIT], {
        env: { ...process.env, CLAUDE_ROOM_PORT: String(port) },
      });
      child.stdin.end(
        JSON.stringify({ ...hooks.editStart, tool_response: { big: 'x'.repeat(10) } }),
      );
      child.on('exit', () => resolve());
    });
    await done;
    expect(server.getState().agents['sess-1']?.activity?.label).toBe('Editing auth.service.ts');
  });

  it('exits 0 quickly and silently when the server is down', () => {
    const start = Date.now();
    const res = runEmit(JSON.stringify(hooks.stop), 1);
    expect(res.status).toBe(0);
    expect(res.stdout).toBe('');
    expect(Date.now() - start).toBeLessThan(2_500);
  });

  it('exits 0 silently on garbage and empty input', () => {
    for (const input of ['not json', '']) {
      const res = runEmit(input, 1);
      expect(res.status).toBe(0);
      expect(res.stdout).toBe('');
    }
  });
});
