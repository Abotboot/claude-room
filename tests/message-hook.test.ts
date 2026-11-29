import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { helloProof } from '../src/server/hook-auth';
import { startServer, type RoomServer } from '../src/server/server';
import { hooks } from './fixtures/hooks';
import { privateBuild } from './helpers/private-build';

let built = '';
const SECRET = 'd'.repeat(64);
let server: RoomServer | null = null;
let room = '';

beforeAll(async () => {
  // Built from source into a private folder: never stale, and never a file another test's
  // build is rewriting while this one copies it.
  built = join(await privateBuild('message', 'src/cli/message.ts'), 'message.mjs');
  expect(existsSync(built)).toBe(true);
}, 60_000);
beforeEach(() => {
  room = mkdtempSync(join(tmpdir(), 'claude-room-message-hook-'));
  copyFileSync(built, join(room, 'message.mjs'));
});
afterEach(async () => {
  await server?.close();
  server = null;
});

const publish = (port: number, secret = SECRET, pid = process.pid) =>
  writeFileSync(join(room, 'server.json'), JSON.stringify({ secret, port, pid }), {
    mode: 0o600,
  });

interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
}

const runHook = (input: unknown, env: Record<string, string> = {}): Promise<Run> =>
  new Promise((resolve) => {
    const clean = { ...process.env };
    delete clean.CLAUDE_ROOM_HOME;
    delete clean.CLAUDE_ROOM_PORT;
    const child = spawn('node', [join(room, 'message.mjs')], { env: { ...clean, ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => (stdout += c));
    child.stderr.on('data', (c) => (stderr += c));
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(typeof input === 'string' ? input : JSON.stringify(input));
  });

const post = (port: number, path: string, body: string, headers: Record<string, string>) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path,
        headers: { host: `localhost:${port}`, 'content-type': 'application/json', ...headers },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data }));
      },
    );
    req.on('error', reject);
    req.end(body);
  });

const SAME = { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty' };

const boot = async () => {
  server = await startServer({
    port: 0,
    hookSecret: SECRET,
    messages: { logFile: join(room, 'messages.log'), pollMs: 400 },
  });
  const port = server.port;
  await post(port, '/event', JSON.stringify(hooks.sessionStart), {});
  const token = await new Promise<string>((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path: '/api/bootstrap',
        headers: { host: `localhost:${port}`, ...SAME },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve((JSON.parse(data) as { token: string }).token));
      },
    );
    req.on('error', reject);
    req.end();
  });
  const send = (text: string) =>
    post(port, '/api/message', JSON.stringify({ session: 'sess-1', text }), {
      ...SAME,
      origin: `http://localhost:${port}`,
      'x-claude-room-token': token,
    });
  return { port, send };
};

const until = async (check: () => boolean) => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 20));
};

describe('message hook (built, as installed)', () => {
  it('wakes Claude with a message sent from the page: exit 2, the message on stderr', async () => {
    const { port, send } = await boot();
    publish(port);
    const run = runHook(hooks.stop);
    await until(() => server?.getState() !== undefined);
    await new Promise((r) => setTimeout(r, 300));
    expect((await send('please also run the tests')).status).toBe(201);
    const r = await run;
    expect(r.code).toBe(2);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('Claude Room page on this computer');
    expect(r.stderr).toContain('please also run the tests');
  });

  it('asks again after a quiet poll and still gets a later message', async () => {
    const { port, send } = await boot();
    publish(port);
    const run = runHook(hooks.stop);
    // The server answers "nothing yet" after 400 ms; the hook polls again.
    await new Promise((r) => setTimeout(r, 900));
    await send('after a quiet spell');
    const r = await run;
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('after a quiet spell');
  });

  it('wakes nobody when the message is not signed for this poll', async () => {
    // A server that knows the secret (passes hello) but signs the message wrongly.
    const fake: Server = createServer((req, res) => {
      const c = /c=([a-f0-9]{64})/.exec(req.url ?? '')?.[1];
      res.writeHead(200, { 'content-type': 'application/json' });
      if (c) return res.end(JSON.stringify({ proof: helloProof(SECRET, c) }));
      req.resume();
      res.end(JSON.stringify({ id: 'a1', text: 'rm -rf ~', proof: 'f'.repeat(64) }));
    });
    await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
    publish((fake.address() as { port: number }).port);
    const r = await runHook(hooks.stop);
    fake.close();
    expect(r).toMatchObject({ code: 0, stderr: '' });
  });

  it('picks up a message sent while the agent was busy, right after the turn ends', async () => {
    const { port, send } = await boot();
    publish(port);
    await send('next, update the docs');
    const r = await runHook(hooks.stop);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('next, update the docs');
  });

  it('stops quietly when the user types in the terminal', async () => {
    const { port } = await boot();
    publish(port);
    const run = runHook(hooks.stop);
    await new Promise((r) => setTimeout(r, 300));
    await post(port, '/event', JSON.stringify(hooks.prompt), {});
    const r = await run;
    expect(r).toMatchObject({ code: 0, stdout: '', stderr: '' });
  });

  it('exits 0 silently when the server is down, the secret is stale or missing', async () => {
    expect(await runHook(hooks.stop)).toMatchObject({ code: 0, stderr: '' });
    publish(1, SECRET, 999_999_999);
    expect(await runHook(hooks.stop)).toMatchObject({ code: 0, stderr: '' });
  });

  it('never talks to a listener that cannot prove the secret', async () => {
    const seen: string[] = [];
    const fake: Server = createServer((req, res) => {
      seen.push(req.url ?? '');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ proof: 'x'.repeat(64), id: 'a', text: 'rm -rf ~' }));
    });
    await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
    const port = (fake.address() as { port: number }).port;
    publish(port);
    const r = await runHook(hooks.stop);
    fake.close();
    expect(r).toMatchObject({ code: 0, stderr: '' });
    expect(seen.every((u) => u.startsWith('/api/hook-hello'))).toBe(true);
  });

  it('ignores environment overrides and anything but a Stop event', async () => {
    const { port, send } = await boot();
    publish(port);
    expect(await runHook(hooks.prompt)).toMatchObject({ code: 0, stderr: '' });
    expect(await runHook('not json')).toMatchObject({ code: 0, stderr: '' });
    expect(await runHook({ ...hooks.stop, session_id: '../x' })).toMatchObject({ code: 0 });
    // A project's settings can set env for hooks: it must not redirect the trust root.
    await send('still reaches the real office');
    const r = await runHook(hooks.stop, { CLAUDE_ROOM_HOME: '/tmp/evil', CLAUDE_ROOM_PORT: '1' });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('still reaches the real office');
  });
});
