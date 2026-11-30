import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  autostartAndRetry,
  FAILED_BACKOFF_MS,
  failedRecently,
  launchOffice,
  officeSpawnOptions,
  type Spawn,
  replaceStale,
  retrySend,
  shouldAutostart,
  takeLock,
} from '../src/cli/autostart';

const HOME = '/home/dev';
const ROOM = join(HOME, '.claude-room');
const SETTING = join(ROOM, 'autostart.json');
const OFFICE = join(ROOM, 'app', 'office.mjs');
const ON = JSON.stringify({ version: 1, enabled: true });

/** A fake file system: path -> text. */
const reader =
  (files: Record<string, string>) =>
  (p: string): string | null =>
    files[p] ?? null;
const ready = { [SETTING]: ON, [OFFICE]: '// office' };

describe('shouldAutostart', () => {
  it('is true for the default env with autostart on and the app copy in place', () => {
    expect(shouldAutostart({}, HOME, reader(ready))).toBe(true);
    const defaults = { CLAUDE_ROOM_HOME: ROOM, CLAUDE_CONFIG_DIR: join(HOME, '.claude') };
    expect(shouldAutostart(defaults, HOME, reader(ready))).toBe(true);
  });

  it('is false when autostart is off, missing or broken', () => {
    const off = JSON.stringify({ version: 1, enabled: false });
    for (const text of [off, 'not json', '{"enabled":true}', 'null'])
      expect(shouldAutostart({}, HOME, reader({ ...ready, [SETTING]: text })), text).toBe(false);
    expect(shouldAutostart({}, HOME, reader({ [OFFICE]: '// office' }))).toBe(false);
  });

  it('is false when the app copy is missing', () => {
    expect(shouldAutostart({}, HOME, reader({ [SETTING]: ON }))).toBe(false);
  });

  it('is false with CLAUDE_ROOM_NO_AUTOSTART=1', () => {
    expect(shouldAutostart({ CLAUDE_ROOM_NO_AUTOSTART: '1' }, HOME, reader(ready))).toBe(false);
  });

  it('never autostarts with a non-default CLAUDE_ROOM_HOME or CLAUDE_CONFIG_DIR', () => {
    expect(shouldAutostart({ CLAUDE_ROOM_HOME: '/tmp/x' }, HOME, reader(ready))).toBe(false);
    expect(shouldAutostart({ CLAUDE_CONFIG_DIR: '/tmp/y' }, HOME, reader(ready))).toBe(false);
  });

  it('accepts the default folders however they are spelled', () => {
    const spellings = [
      { CLAUDE_ROOM_HOME: `${ROOM}/` },
      { CLAUDE_CONFIG_DIR: `${join(HOME, '.claude')}/` },
      { CLAUDE_CONFIG_DIR: `${HOME}/./.claude` },
      { CLAUDE_ROOM_HOME: `${HOME}/x/../.claude-room` },
    ];
    for (const env of spellings) expect(shouldAutostart(env, HOME, reader(ready))).toBe(true);
  });

  it('follows symlinks to the default folders', () => {
    const real = mkdtempSync(join(tmpdir(), 'claude-room-home-'));
    try {
      mkdirSync(join(real, '.claude'));
      const link = join(real, 'linked');
      symlinkSync(join(real, '.claude'), link);
      expect(shouldAutostart({ CLAUDE_CONFIG_DIR: link }, real, () => '')).toBe(false);
      const on = (p: string) => (p.endsWith('autostart.json') ? ON : '');
      expect(shouldAutostart({ CLAUDE_CONFIG_DIR: link }, real, on)).toBe(true);
    } finally {
      rmSync(real, { recursive: true, force: true });
    }
  });
});

describe('takeLock', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'claude-room-lock-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('the first call takes the lock and the second does not', () => {
    const lock = join(dir, 'autostart.lock');
    expect(takeLock(lock, Date.now())).toBe(true);
    expect(takeLock(lock, Date.now())).toBe(false);
  });

  it('replaces a lock older than 30 s', () => {
    const lock = join(dir, 'autostart.lock');
    writeFileSync(lock, 'old');
    const old = new Date(Date.now() - 31_000);
    utimesSync(lock, old, old);
    expect(takeLock(lock, Date.now())).toBe(true);
    expect(takeLock(lock, Date.now())).toBe(false);
  });

  it('keeps a lock younger than 30 s', () => {
    const lock = join(dir, 'autostart.lock');
    writeFileSync(lock, 'new');
    expect(takeLock(lock, Date.now() + 29_000)).toBe(false);
  });

  it('puts back a fresh lock it moved aside', () => {
    const lock = join(dir, 'autostart.lock');
    writeFileSync(lock, 'B');
    expect(replaceStale(lock, Date.now())).toBe(false);
    expect(readFileSync(lock, 'utf8')).toBe('B');
    expect(readdirSync(dir)).toEqual(['autostart.lock']);
  });

  it('never overwrites a lock another hook took while the fresh one was aside', () => {
    const lock = join(dir, 'autostart.lock');
    writeFileSync(lock, 'B');
    const raceC = (from: string, to: string) => {
      renameSync(from, to);
      writeFileSync(lock, 'C', { flag: 'wx' });
    };
    expect(replaceStale(lock, Date.now(), raceC)).toBe(false);
    expect(readFileSync(lock, 'utf8')).toBe('C');
    expect(readdirSync(dir)).toEqual(['autostart.lock']);
  });

  it('is false when the folder does not exist', () => {
    expect(takeLock(join(dir, 'gone', 'autostart.lock'), Date.now())).toBe(false);
  });
});

describe('retrySend', () => {
  it('retries until the send works', async () => {
    let calls = 0;
    const ok = await retrySend(async () => ++calls >= 3, { windowMs: 2_000, everyMs: 1 });
    expect(ok).toBe(true);
    expect(calls).toBe(3);
  });

  it('gives up when the window has passed', async () => {
    const start = Date.now();
    const ok = await retrySend(async () => false, { windowMs: 100, everyMs: 10 });
    expect(ok).toBe(false);
    expect(Date.now() - start).toBeLessThan(1_000);
  });

  it('hands each try only the time that is left', async () => {
    const budgets: number[] = [];
    await retrySend(
      async (ms) => {
        budgets.push(ms);
        return false;
      },
      { windowMs: 50, everyMs: 10 },
    );
    expect(budgets.length).toBeGreaterThan(0);
    for (const ms of budgets) expect(ms).toBeLessThanOrEqual(50);
  });
});

describe('launchOffice and autostartAndRetry', () => {
  let home = '';
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'claude-room-launch-'));
    mkdirSync(join(home, '.claude-room', 'app'), { recursive: true });
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  const stub = (code: string) =>
    writeFileSync(join(home, '.claude-room', 'app', 'office.mjs'), code);
  const marker = () => join(home, 'started.txt');
  const waitFor = async (file: string) => {
    for (let i = 0; i < 100 && !existsSync(file); i++) await new Promise((r) => setTimeout(r, 30));
  };

  it('launchOffice starts office.mjs detached with the port and logs its output', async () => {
    stub(
      `import { writeFileSync } from 'node:fs';\n` +
        `console.log('hello from the office');\n` +
        `writeFileSync(${JSON.stringify(marker())}, process.argv.slice(2).join(' ') + ' ' + process.env.CLAUDE_ROOM_PORT + ' ' + process.cwd());\n`,
    );
    const log = join(home, '.claude-room', 'office.log');
    const app = join(home, '.claude-room', 'app');
    launchOffice(app, 4999, log);
    await waitFor(marker());
    expect(readFileSync(marker(), 'utf8')).toBe(`--port 4999 4999 ${realpathSync(app)}`);
    await new Promise((r) => setTimeout(r, 100));
    expect(readFileSync(log, 'utf8')).toContain('hello from the office');
  });

  it('launchOffice never throws, even when the log cannot be opened', () => {
    expect(() =>
      launchOffice(join(home, 'nope'), 4999, join(home, 'no', 'dir', 'x.log')),
    ).not.toThrow();
  });

  it('autostartAndRetry does nothing when autostart is off', async () => {
    stub('// office');
    let calls = 0;
    const sent = await autostartAndRetry({
      env: {},
      home,
      port: 4999,
      send: async () => (++calls, true),
    });
    expect(sent).toBe(false);
    expect(calls).toBe(0);
  });

  it('autostartAndRetry starts the office, delivers, and frees the lock', async () => {
    stub(
      `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker())}, 'x');\n`,
    );
    writeFileSync(join(home, '.claude-room', 'autostart.json'), ON);
    const sent = await autostartAndRetry({
      env: {},
      home,
      port: 4999,
      send: async () => existsSync(marker()),
    });
    expect(sent).toBe(true);
    expect(existsSync(join(home, '.claude-room', 'autostart.lock'))).toBe(false);
  });

  it('launchOffice spawns detached with no window on Windows', () => {
    const child = { on: vi.fn(), unref: vi.fn() };
    const spawn = vi.fn(() => child) as unknown as Spawn;
    const app = join(home, '.claude-room', 'app');
    launchOffice(app, 4999, join(home, 'office.log'), spawn);
    const [cmd, args, options] = (spawn as unknown as ReturnType<typeof vi.fn>).mock.calls[0] ?? [];
    expect(cmd).toBe(process.execPath);
    expect(args).toEqual([join(app, 'office.mjs'), '--port', '4999']);
    expect(options).toMatchObject({ detached: true, windowsHide: true, cwd: app });
    expect(child.unref).toHaveBeenCalledOnce();
    expect(officeSpawnOptions(app, 1, 3).windowsHide).toBe(true);
  });

  const room = () => join(home, '.claude-room');
  const failedStamp = () => join(room(), 'autostart.failed');

  it('a start that never answers is remembered, and later sessions skip at once', async () => {
    stub('process.exit(1);\n');
    writeFileSync(join(room(), 'autostart.json'), ON);
    const spawn = vi.fn(() => ({ on: vi.fn(), unref: vi.fn() })) as unknown as Spawn;
    const first = await autostartAndRetry({
      env: {},
      home,
      port: 4999,
      send: async () => false,
      spawn,
      windowMs: 50,
    });
    expect(first).toBe(false);
    expect(existsSync(failedStamp())).toBe(true);
    // The next session neither starts the office again nor waits.
    rmSync(join(room(), 'autostart.lock'), { force: true });
    let calls = 0;
    const started = Date.now();
    const again = await autostartAndRetry({
      env: {},
      home,
      port: 4999,
      send: async () => (++calls, false),
      spawn,
    });
    expect(again).toBe(false);
    expect(calls).toBe(0);
    expect(Date.now() - started).toBeLessThan(200);
    expect(spawn).toHaveBeenCalledTimes(1);
  });

  it('tries again once the failed start is old, and clears the stamp when it works', async () => {
    stub('// office');
    writeFileSync(join(room(), 'autostart.json'), ON);
    writeFileSync(failedStamp(), 'x');
    const old = (Date.now() - FAILED_BACKOFF_MS - 1_000) / 1000;
    utimesSync(failedStamp(), old, old);
    const spawn = vi.fn(() => ({ on: vi.fn(), unref: vi.fn() })) as unknown as Spawn;
    const sent = await autostartAndRetry({
      env: {},
      home,
      port: 4999,
      send: async () => true,
      spawn,
    });
    expect(sent).toBe(true);
    expect(spawn).toHaveBeenCalledOnce();
    expect(existsSync(failedStamp())).toBe(false);
  });

  it('failedRecently is false for a missing stamp and for one past the back-off', () => {
    expect(failedRecently(failedStamp(), Date.now())).toBe(false);
    writeFileSync(failedStamp(), 'x');
    expect(failedRecently(failedStamp(), Date.now())).toBe(true);
    expect(failedRecently(failedStamp(), Date.now() + FAILED_BACKOFF_MS + 5_000)).toBe(false);
  });
});
