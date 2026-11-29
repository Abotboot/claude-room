import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * A throwaway office of the spec's own (own port, own temp home), for specs that stop and start
 * it or fill it up without touching the shared e2e server. Never the real ~/.claude.
 */
export interface OwnOffice {
  readonly base: string;
  start(): Promise<void>;
  stop(): Promise<void>;
  post(data: Record<string, unknown>): Promise<Response>;
  /** Stops it and deletes its home. */
  close(): Promise<void>;
}

export function ownOffice(port: number, cwd: string): OwnOffice {
  const base = `http://127.0.0.1:${port}`;
  // Made on the first start, not on import (Playwright imports specs just to list them).
  let home = '';
  let child: ChildProcess | null = null;

  const up = async () => {
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(`${base}/health`)).ok) return;
      } catch {
        // not up yet
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`office on ${port} did not start`);
  };

  const stop = async () => {
    const c = child;
    child = null;
    if (!c || c.exitCode !== null) return;
    await new Promise<void>((done) => {
      c.once('exit', () => done());
      c.kill('SIGTERM');
    });
  };

  return {
    base,
    async start() {
      home ||= mkdtempSync(join(tmpdir(), 'claude-room-own-'));
      child = spawn(
        process.execPath,
        ['dist/cli.js', 'start', '--no-open', '--yes', '--port', String(port)],
        {
          env: {
            ...process.env,
            CLAUDE_ROOM_HOME: join(home, 'room'),
            CLAUDE_CONFIG_DIR: join(home, 'claude'),
            CLAUDE_ROOM_PORT: String(port),
            NO_COLOR: '1',
          },
          stdio: 'ignore',
        },
      );
      await up();
    },
    stop,
    post: (data) =>
      fetch(`${base}/event`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cwd, ...data }),
      }),
    async close() {
      await stop();
      if (home) rmSync(home, { recursive: true, force: true });
    },
  };
}
