import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import pkg from '../package.json';

const DIST = 'dist';
const OFFICE = join(DIST, 'office.mjs');
const COPIED = ['office.mjs', 'web', 'emit.mjs', 'permission.mjs', 'message.mjs'];

let child: ChildProcess | null = null;
const dirs: string[] = [];

beforeAll(() => {
  if (!existsSync(OFFICE)) execFileSync('pnpm', ['exec', 'tsup'], { stdio: 'ignore' });
}, 60_000);

afterEach(() => {
  child?.kill();
  child = null;
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const tempDir = (name: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `claude-room-${name}-`));
  dirs.push(dir);
  return dir;
};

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

async function waitForHealth(port: number, ms: number): Promise<Record<string, unknown>> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return (await res.json()) as Record<string, unknown>;
    } catch {
      // Not listening yet.
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no /health on ${port} within ${ms} ms`);
}

describe('dist/office.mjs (the office copy that runs in the background)', () => {
  it('has no bare imports', () => {
    expect(readFileSync(OFFICE, 'utf8')).not.toMatch(/from ["'](ws|zod)["']/);
  });

  it('runs from a folder with no node_modules', async () => {
    const app = tempDir('app');
    for (const name of COPIED) cpSync(join(DIST, name), join(app, name), { recursive: true });
    const port = await freePort();
    child = spawn(process.execPath, [join(app, 'office.mjs'), '--port', String(port)], {
      cwd: app,
      env: {
        ...process.env,
        CLAUDE_ROOM_HOME: tempDir('home'),
        CLAUDE_CONFIG_DIR: tempDir('claude'),
        CLAUDE_ROOM_PORT: '1',
      },
      stdio: 'ignore',
    });
    const body = await waitForHealth(port, 10_000);
    expect(body.background).toBe(true);
    expect(body.version).toBe(pkg.version);
  }, 20_000);
});
