import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type RoomServer } from '../src/server/server';
import { hooks } from './fixtures/hooks';

/**
 * The hook is built from source into a private folder, the same way tsup builds
 * dist/emit.mjs, so this file never runs a stale bundle or one another test is rewriting.
 */
const OUT = mkdtempSync(join(tmpdir(), 'claude-room-emit-build-'));
const EMIT = join(OUT, 'emit.js');
let server: RoomServer | null = null;

beforeAll(() => {
  execFileSync(
    'pnpm',
    [
      'exec',
      'tsup',
      'src/cli/emit.ts',
      '--no-config',
      '--format',
      'esm',
      '--platform',
      'node',
      '--target',
      'node18',
      '--out-dir',
      OUT,
    ],
    { stdio: 'ignore', shell: process.platform === 'win32' }, // pnpm is pnpm.cmd on Windows
  );
}, 60_000);
afterAll(() => rmSync(OUT, { recursive: true, force: true }));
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

describe('emit.mjs starts the office on SessionStart', () => {
  const homes: string[] = [];
  afterEach(async () => {
    for (const home of homes.splice(0)) {
      killStubs(home);
      await new Promise((r) => setTimeout(r, 50));
      rmSync(home, { recursive: true, force: true });
    }
  });

  /** A temp HOME holding autostart.json and a stub office that records starts and POSTs. */
  const setup = async (opts: { listen?: boolean; app?: boolean } = {}) => {
    const home = mkdtempSync(join(tmpdir(), 'claude-room-emit-home-'));
    homes.push(home);
    const room = join(home, '.claude-room');
    mkdirSync(join(room, 'app'), { recursive: true });
    writeFileSync(join(room, 'autostart.json'), JSON.stringify({ version: 1, enabled: true }));
    if (opts.app !== false)
      writeFileSync(join(room, 'app', 'office.mjs'), stubOffice(home, opts.listen !== false));
    return { home, port: await freePort() };
  };

  it('starts the office on SessionStart and delivers that event', async () => {
    const { home, port } = await setup();
    const res = await emitAsync(JSON.stringify(hooks.sessionStart), port, home);
    expect(res.code).toBe(0);
    expect(res.stdout).toBe('');
    expect(lines(home, 'starts.log')).toHaveLength(1);
    expect(lines(home, 'posts.log').join('')).toContain('SessionStart');
  });

  it('does not start anything for other events', async () => {
    const { home, port } = await setup();
    const res = await emitAsync(JSON.stringify(hooks.stop), port, home);
    expect(res.code).toBe(0);
    expect(lines(home, 'starts.log')).toHaveLength(0);
  });

  it('starts one office when two hooks race', async () => {
    const { home, port } = await setup();
    const body = JSON.stringify(hooks.sessionStart);
    const both = await Promise.all([emitAsync(body, port, home), emitAsync(body, port, home)]);
    expect(both.map((r) => r.code)).toEqual([0, 0]);
    expect(lines(home, 'starts.log')).toHaveLength(1);
    expect(lines(home, 'posts.log')).toHaveLength(2);
  });

  it('does nothing when the app copy is missing', async () => {
    const { home, port } = await setup({ app: false });
    const start = Date.now();
    const res = await emitAsync(JSON.stringify(hooks.sessionStart), port, home);
    expect(res.code).toBe(0);
    expect(Date.now() - start).toBeLessThan(1_500);
    expect(lines(home, 'starts.log')).toHaveLength(0);
  });

  it('gives up after 2 s when nothing answers', async () => {
    const { home, port } = await setup({ listen: false });
    const start = Date.now();
    const res = await emitAsync(JSON.stringify(hooks.sessionStart), port, home);
    expect(res.code).toBe(0);
    expect(res.stdout).toBe('');
    expect(Date.now() - start).toBeLessThan(3_500);
    expect(lines(home, 'starts.log')).toHaveLength(1);
  });

  it('never autostarts with a non-default CLAUDE_ROOM_HOME', async () => {
    const { home, port } = await setup();
    const other = join(home, 'elsewhere');
    const res = await emitAsync(JSON.stringify(hooks.sessionStart), port, home, {
      CLAUDE_ROOM_HOME: other,
    });
    expect(res.code).toBe(0);
    expect(lines(home, 'starts.log')).toHaveLength(0);
  });
});

/** Env for a hook run under a temp HOME, without the test runner's own room settings. */
function hookEnv(home: string, port: number, extra: Record<string, string>): NodeJS.ProcessEnv {
  const {
    CLAUDE_ROOM_HOME: _h,
    CLAUDE_CONFIG_DIR: _c,
    CLAUDE_ROOM_NO_AUTOSTART: _n,
    ...rest
  } = process.env;
  // USERPROFILE too: os.homedir() reads it on Windows.
  return { ...rest, HOME: home, USERPROFILE: home, CLAUDE_ROOM_PORT: String(port), ...extra };
}

function emitAsync(
  input: string,
  port: number,
  home: string,
  extra: Record<string, string> = {},
): Promise<{ code: number | null; stdout: string }> {
  return new Promise((resolve) => {
    const child = spawn('node', [EMIT], { env: hookEnv(home, port, extra) });
    let stdout = '';
    child.stdout.on('data', (c) => (stdout += String(c)));
    child.on('exit', (code) => resolve({ code, stdout }));
    child.stdin.end(input);
  });
}

/** Starts after 300 ms like a real office would, records its pid and every POST body. */
function stubOffice(home: string, listen: boolean): string {
  const at = (name: string) => JSON.stringify(join(home, name));
  return [
    `import { appendFileSync } from 'node:fs';`,
    `import { createServer } from 'node:http';`,
    `appendFileSync(${at('starts.log')}, process.pid + '\\n');`,
    `setTimeout(() => process.exit(0), 10000);`,
    listen
      ? `setTimeout(() => createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c));` +
        ` req.on('end', () => { appendFileSync(${at('posts.log')}, b.replace(/\\n/g, ' ') + '\\n'); res.end('{}'); });` +
        ` }).listen(Number(process.env.CLAUDE_ROOM_PORT), '127.0.0.1'), 300);`
      : '',
  ].join('\n');
}

function lines(home: string, name: string): string[] {
  const file = join(home, name);
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
}

function killStubs(home: string): void {
  for (const pid of lines(home, 'starts.log')) {
    try {
      process.kill(Number(pid));
    } catch {
      // Already gone.
    }
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createNetServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}
