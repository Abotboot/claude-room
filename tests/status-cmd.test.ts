import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startServer, type RoomServer } from '../src/server/server';
import { plistText } from '../src/cli/login-plist';
import { printStatus, status, stop } from '../src/cli/status-cmd';
import { privateBuild } from './helpers/private-build';

/**
 * The office is built from source into a private folder, the way tsup builds dist/office.mjs,
 * so this file never runs a stale bundle or one another test is rewriting.
 */
let OUT = '';
const office = () => join(OUT, 'office.mjs');
const saved = { home: process.env.CLAUDE_ROOM_HOME, config: process.env.CLAUDE_CONFIG_DIR };
let home = '';
let agents = '';
let logs: string[] = [];
let server: RoomServer | null = null;
let child: ChildProcess | null = null;

beforeAll(async () => {
  OUT = await privateBuild('office', 'src/cli/office.ts');
}, 60_000);
afterAll(() => rmSync(OUT, { recursive: true, force: true }));

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'claude-room-status-'));
  agents = join(home, 'LaunchAgents');
  process.env.CLAUDE_ROOM_HOME = join(home, '.claude-room');
  process.env.CLAUDE_CONFIG_DIR = join(home, '.claude');
  logs = [];
  vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void logs.push(a.join(' ')));
});
afterEach(async () => {
  await server?.close();
  server = null;
  if (child && child.exitCode === null && child.signalCode === null) {
    const proc = child;
    await new Promise<void>((resolve) => {
      proc.once('exit', () => resolve());
      proc.kill();
    });
  }
  child = null;
  if (saved.home === undefined) delete process.env.CLAUDE_ROOM_HOME;
  else process.env.CLAUDE_ROOM_HOME = saved.home;
  if (saved.config === undefined) delete process.env.CLAUDE_CONFIG_DIR;
  else process.env.CLAUDE_CONFIG_DIR = saved.config;
  rmSync(home, { recursive: true, force: true });
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
}, 15_000);

/** A port nothing listens on right now: ask the OS for one, then let it go. */
const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });

async function waitForHealth(port: number, ms: number): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no /health on ${port} within ${ms} ms`);
}

describe('status', () => {
  it('reports "not running" for a closed port', async () => {
    const port = await freePort();
    const s = await status(port, { agentsDir: agents, platform: 'darwin' });
    expect(s.running).toBe(false);
    const text = s.lines.join('\n');
    expect(text).toContain('not running');
    expect(text).toContain(`Port: ${port}`);
    expect(text).toContain('npx claude-room install --autostart');
    expect(text).toContain('npx claude-room install --start-at-login');
  });

  it('says autostart does nothing while CLAUDE_ROOM_HOME or CLAUDE_CONFIG_DIR is set', async () => {
    mkdirSync(join(home, '.claude-room'), { recursive: true });
    writeFileSync(join(home, '.claude-room', 'autostart.json'), '{"version":1,"enabled":true}');
    const s = await status(await freePort(), { agentsDir: agents, platform: 'linux' });
    expect(s.lines.join('\n')).toContain(
      'Starts with Claude Code: off. Autostart stays off while CLAUDE_ROOM_HOME or CLAUDE_CONFIG_DIR is set.',
    );
  });

  it('says when the last start failed', async () => {
    vi.stubEnv('HOME', home);
    vi.stubEnv('USERPROFILE', home); // os.homedir() reads this on Windows
    mkdirSync(join(home, '.claude-room'), { recursive: true });
    writeFileSync(join(home, '.claude-room', 'autostart.json'), '{"version":1,"enabled":true}');
    writeFileSync(join(home, '.claude-room', 'autostart.failed'), 'x');
    const s = await status(await freePort(), { agentsDir: agents, platform: 'linux' });
    expect(s.lines.join('\n')).toContain('The last start failed');
  });

  it('reports "running, in the background" against a background office', async () => {
    server = await startServer({ port: 0, background: true });
    mkdirSync(join(home, '.claude-room'), { recursive: true });
    writeFileSync(join(home, '.claude-room', 'autostart.json'), '{"version":1,"enabled":true}');
    writeFileSync(
      join(home, '.claude-room', 'server.json'),
      JSON.stringify({ secret: 'a'.repeat(64), port: server.port, pid: process.pid }),
    );
    mkdirSync(agents);
    writeFileSync(
      join(agents, 'com.claude-room.office.plist'),
      plistText(process.execPath, '/o.mjs', server.port, '/log'),
    );
    // HOME is the temp home, so the room and Claude folders count as the default ones.
    vi.stubEnv('HOME', home);
    vi.stubEnv('USERPROFILE', home); // os.homedir() reads this on Windows
    const s = await status(server.port, { agentsDir: agents, platform: 'darwin' });
    expect(s.running).toBe(true);
    const text = s.lines.join('\n');
    expect(text).toContain('running, in the background');
    expect(text).toContain('Since:');
    expect(text).toContain('npx claude-room install --no-autostart');
    expect(text).toContain('npx claude-room install --no-start-at-login');
  });

  it('says when it was started from a terminal, and prints the lines', async () => {
    server = await startServer({ port: 0 });
    await printStatus(server.port, { agentsDir: agents });
    expect(logs.join('\n')).toContain('running, started from a terminal');
  });
});

describe('status and the login item', () => {
  it('says when the Node.js the login item runs is gone, and how to fix it', async () => {
    mkdirSync(agents);
    writeFileSync(
      join(agents, 'com.claude-room.office.plist'),
      plistText(join(home, 'gone', 'node'), '/o.mjs', 4777, '/log'),
    );
    const s = await status(await freePort(), { agentsDir: agents, platform: 'darwin' });
    const text = s.lines.join('\n');
    expect(text).toContain('the Node.js it runs is gone');
    expect(text).toContain('npx claude-room install --start-at-login');
  });

  it('leaves the start at login line out on Linux', async () => {
    const s = await status(await freePort(), { agentsDir: agents, platform: 'linux' });
    expect(s.lines.join('\n')).not.toContain('Starts at login');
  });

  it('never shows the real login item for a throwaway office', async () => {
    // No agentsDir and CLAUDE_ROOM_HOME is a temp dir: the real LaunchAgents folder is not read.
    const s = await status(await freePort(), { platform: 'darwin' });
    expect(s.lines.join('\n')).toContain('Starts at login (macOS): off');
  });
});

describe('stop', () => {
  it('stops a spawned office and returns true', async () => {
    const port = await freePort();
    child = spawn(process.execPath, [office(), '--port', String(port)], {
      cwd: OUT,
      env: { ...process.env, CLAUDE_ROOM_PORT: '1' },
      stdio: 'ignore',
    });
    await waitForHealth(port, 10_000);
    // server.json is written right after the office listens.
    await new Promise((r) => setTimeout(r, 200));
    const exited = new Promise<void>((resolve) => child?.once('exit', () => resolve()));
    expect(await stop(port)).toBe(true);
    await exited;
    expect(logs.join('\n')).toContain('Claude Room stopped.');
  }, 20_000);

  it('returns false and says so when nothing is running', async () => {
    expect(await stop(await freePort())).toBe(false);
    expect(logs.join('\n')).toContain('Claude Room is not running.');
  });

  it('never signals a pid left behind by a crash', async () => {
    server = await startServer({ port: 0, background: true });
    const kill = vi.spyOn(process, 'kill');
    mkdirSync(join(home, '.claude-room'), { recursive: true });
    // server.json from an office that crashed: same port, but another pid than the live one.
    writeFileSync(
      join(home, '.claude-room', 'server.json'),
      JSON.stringify({ secret: 'a'.repeat(64), port: server.port, pid: process.pid + 1 }),
    );
    expect(await stop(server.port)).toBe(false);
    expect(kill).not.toHaveBeenCalled();
    expect(logs.join('\n')).toContain('not from this setup');
  });

  it('does not stop an office it cannot find in server.json', async () => {
    server = await startServer({ port: 0 });
    expect(await stop(server.port)).toBe(false);
    expect(logs.join('\n')).toContain('Ctrl+C');
  });
});
