import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pkg from '../package.json';
import {
  askAutostart,
  autostartDecided,
  autostartOn,
  autostartWorksHere,
  ensureApp,
  removeApp,
  setAutostart,
} from '../src/cli/autostart-cmd';
import { refreshApp, uninstall, type Flags } from '../src/cli/commands';
import { loginItemOn } from '../src/cli/login-item';
import type { HealthInfo } from '../src/cli/probe';
import { expectMode } from './helpers/mode';

let home = '';
let from = '';
let logs: string[] = [];
const env = { home: process.env.CLAUDE_ROOM_HOME, config: process.env.CLAUDE_CONFIG_DIR };
const room = () => join(home, '.claude-room');
const file = () => join(room(), 'autostart.json');
const app = () => join(room(), 'app');
const flags = (patch: Partial<Flags> = {}): Flags => ({
  yes: true,
  project: false,
  open: false,
  port: 1,
  lan: false,
  approve: null,
  messages: null,
  github: null,
  autostart: null,
  startAtLogin: null,
  ...patch,
});

/** A stand-in for dist/: the five things the app copy needs. */
function fakeDist(): string {
  const dir = mkdtempSync(join(tmpdir(), 'claude-room-dist-'));
  for (const name of ['office.mjs', 'emit.mjs', 'permission.mjs', 'message.mjs'])
    writeFileSync(join(dir, name), `// ${name}\n`);
  mkdirSync(join(dir, 'web'));
  writeFileSync(join(dir, 'web', 'index.html'), '<!doctype html>');
  return dir;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'claude-room-auto-'));
  from = fakeDist();
  process.env.CLAUDE_ROOM_HOME = room();
  process.env.CLAUDE_CONFIG_DIR = join(home, '.claude');
  logs = [];
  vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void logs.push(a.join(' ')));
});
afterEach(() => {
  if (env.home === undefined) delete process.env.CLAUDE_ROOM_HOME;
  else process.env.CLAUDE_ROOM_HOME = env.home;
  if (env.config === undefined) delete process.env.CLAUDE_CONFIG_DIR;
  else process.env.CLAUDE_CONFIG_DIR = env.config;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('the autostart setting', () => {
  it('autostart is off when the file is missing, broken or has enabled:false', () => {
    expect(autostartOn()).toBe(false);
    expect(autostartDecided()).toBe(false);
    mkdirSync(room(), { recursive: true });
    writeFileSync(file(), 'not json');
    expect(autostartOn()).toBe(false);
    expect(autostartDecided()).toBe(false);
    writeFileSync(file(), '{"enabled": true}');
    expect(autostartOn()).toBe(false);
    writeFileSync(file(), '{"version":1,"enabled":false}');
    expect(autostartOn()).toBe(false);
    expect(autostartDecided()).toBe(true);
  });

  it('setAutostart(true) saves {"version":1,"enabled":true} with 0600 and makes the app copy', async () => {
    expect(await setAutostart({ yes: true, port: 1, from }, true)).toBe(true);
    expect(JSON.parse(readFileSync(file(), 'utf8'))).toEqual({ version: 1, enabled: true });
    expectMode(file(), 0o600);
    expect(autostartOn()).toBe(true);
    expect(readFileSync(join(app(), 'version.txt'), 'utf8')).toBe(pkg.version);
    expect(existsSync(join(app(), 'office.mjs'))).toBe(true);
    expect(existsSync(join(app(), 'web', 'index.html'))).toBe(true);
    expect(logs.join('\n')).toContain('Start the office by itself');
  });

  it('setAutostart(false) saves enabled:false and keeps the app copy only if start at login is on', async () => {
    await setAutostart({ yes: true, port: 1, from }, true);
    expect(await setAutostart({ yes: true, port: 1, loginItemOn: () => true }, false)).toBe(true);
    expect(JSON.parse(readFileSync(file(), 'utf8'))).toEqual({ version: 1, enabled: false });
    expect(existsSync(app())).toBe(true);
    await setAutostart({ yes: true, port: 1, from }, true);
    expect(await setAutostart({ yes: true, port: 1, loginItemOn: () => false }, false)).toBe(true);
    expect(autostartOn()).toBe(false);
    expect(existsSync(app())).toBe(false);
  });

  it('asks first and stays off without consent', async () => {
    // Tests have no terminal: confirm() answers no unless --yes.
    expect(await setAutostart({ yes: false, port: 1, from }, true)).toBe(false);
    expect(autostartOn()).toBe(false);
    expect(existsSync(app())).toBe(false);
  });
});

describe('the app copy', () => {
  it('copies into a temp dir and swaps atomically', () => {
    mkdirSync(join(room(), 'app.tmp'), { recursive: true });
    writeFileSync(join(room(), 'app.tmp', 'half.txt'), 'left over');
    mkdirSync(app(), { recursive: true });
    writeFileSync(join(app(), 'version.txt'), '0.0.1');
    expect(ensureApp('9.9.9', from)).toBe(app());
    expect(readFileSync(join(app(), 'version.txt'), 'utf8')).toBe('9.9.9');
    expect(existsSync(join(app(), 'half.txt'))).toBe(false);
    expect(existsSync(join(room(), 'app.tmp'))).toBe(false);
    for (const name of ['office.mjs', 'emit.mjs', 'permission.mjs', 'message.mjs', 'web'])
      expect(existsSync(join(app(), name)), name).toBe(true);
  });

  it('skips the copy when version.txt matches', () => {
    ensureApp('9.9.9', from);
    const before = statSync(join(app(), 'office.mjs')).mtimeMs;
    writeFileSync(join(from, 'office.mjs'), '// newer\n');
    ensureApp('9.9.9', from);
    expect(statSync(join(app(), 'office.mjs')).mtimeMs).toBe(before);
    expect(readFileSync(join(app(), 'office.mjs'), 'utf8')).toBe('// office.mjs\n');
    ensureApp('9.9.10', from);
    expect(readFileSync(join(app(), 'office.mjs'), 'utf8')).toBe('// newer\n');
  });

  it('copies again when the copy is half there', () => {
    ensureApp('9.9.9', from);
    removeApp();
    mkdirSync(app(), { recursive: true });
    writeFileSync(join(app(), 'version.txt'), '9.9.9');
    ensureApp('9.9.9', from);
    expect(existsSync(join(app(), 'office.mjs'))).toBe(true);
  });

  it('says what is missing when the bundle is not built', () => {
    expect(() => ensureApp('9.9.9', join(home, 'nowhere'))).toThrow(/pnpm build/);
  });
});

describe('install and uninstall', () => {
  it('install never turns it on by itself: no terminal or --yes leaves it undecided', async () => {
    // No TTY and no --yes: nothing is decided, so the next install asks again.
    await askAutostart({ yes: false, port: 1, autostart: null, from });
    expect(autostartDecided()).toBe(false);
    // --yes skips questions; it must not turn on a background feature nobody chose.
    await askAutostart({ yes: true, port: 1, autostart: null, from });
    expect(autostartDecided()).toBe(false);
    expect(existsSync(app())).toBe(false);
    expect(logs.join('\n')).toContain('npx claude-room install --autostart');
    // Once answered, install does not ask again.
    await askAutostart({ yes: false, port: 1, autostart: true, from });
    logs = [];
    await askAutostart({ yes: false, port: 1, autostart: null, from });
    expect(logs.join('\n')).not.toContain('Start the office by itself');
    expect(autostartOn()).toBe(true);
  });

  it('--no-autostart and --autostart set it without asking twice', async () => {
    await askAutostart({ yes: false, port: 1, autostart: false, from });
    expect(autostartDecided()).toBe(true);
    expect(autostartOn()).toBe(false);
    await askAutostart({ yes: false, port: 1, autostart: true, from });
    expect(autostartOn()).toBe(true);
  });

  it('--autostart turns it on without --yes and without a terminal', async () => {
    // HOME is the temp home, so the room and Claude folders count as the default ones.
    vi.stubEnv('HOME', home);
    vi.stubEnv('USERPROFILE', home); // os.homedir() reads this on Windows
    // Tests have no TTY, so confirm() would answer no: the flag must not ask at all.
    await askAutostart({ yes: false, port: 1, autostart: true, from });
    expect(autostartOn()).toBe(true);
    expect(existsSync(join(app(), 'office.mjs'))).toBe(true);
    const out = logs.join('\n');
    expect(out).toContain('Start the office by itself');
    expect(out).toContain('The office starts by itself with your Claude Code sessions.');
    expect(out).not.toContain('Skipped');
  });

  it('--no-autostart without loginItemOn removes the app copy', async () => {
    await askAutostart({ yes: false, port: 1, autostart: true, from });
    await askAutostart({ yes: false, port: 1, autostart: false, from });
    expect(existsSync(app())).toBe(false);
  });

  it('--no-autostart keeps app/ while the start-at-login plist exists', async () => {
    const agents = join(home, 'LaunchAgents');
    mkdirSync(agents);
    writeFileSync(join(agents, 'com.claude-room.office.plist'), '<plist/>');
    await askAutostart({ yes: false, port: 1, autostart: true, from });
    await askAutostart({
      port: 1,
      yes: false,
      autostart: false,
      from,
      loginItemOn: () => loginItemOn(agents),
    });
    expect(autostartOn()).toBe(false);
    expect(existsSync(join(app(), 'office.mjs'))).toBe(true);
  });

  it('uninstall never touches the real login item from a throwaway office', async () => {
    // No removeLoginItem given: the real one runs, and refuses while CLAUDE_ROOM_HOME is a temp dir.
    await setAutostart({ yes: true, port: 1, from }, true);
    await uninstall(flags());
    expect(existsSync(app())).toBe(false);
  });

  it('uninstall removes app/, autostart.json and the login item', async () => {
    await setAutostart({ yes: true, port: 1, from }, true);
    const removeLoginItem = vi.fn();
    await uninstall(flags(), { removeLoginItem });
    expect(existsSync(app())).toBe(false);
    expect(existsSync(file())).toBe(false);
    expect(removeLoginItem).toHaveBeenCalledOnce();
  });

  it('uninstall --project leaves the office setting alone', async () => {
    await setAutostart({ yes: true, port: 1, from }, true);
    const removeLoginItem = vi.fn();
    await uninstall(flags({ project: true }), { removeLoginItem });
    expect(autostartOn()).toBe(true);
    expect(removeLoginItem).not.toHaveBeenCalled();
  });
});

describe('autostart outside the default folders', () => {
  it('does not claim it is on while CLAUDE_ROOM_HOME or CLAUDE_CONFIG_DIR is set', async () => {
    expect(autostartWorksHere()).toBe(false);
    expect(await setAutostart({ yes: true, port: 1, from }, true)).toBe(true);
    const out = logs.join('\n');
    expect(out).toContain(
      'Autostart stays off while CLAUDE_ROOM_HOME or CLAUDE_CONFIG_DIR is set.',
    );
    expect(out).not.toContain('The office starts by itself with your');
    logs = [];
    await setAutostart({ yes: true, port: 1, from }, true);
    expect(logs.join('\n')).not.toContain('already starts by itself');
  });

  it('says it is on when the folders are the default ones', async () => {
    vi.stubEnv('HOME', home);
    vi.stubEnv('USERPROFILE', home); // os.homedir() reads this on Windows
    expect(autostartWorksHere()).toBe(true);
    await setAutostart({ yes: true, port: 1, from }, true);
    expect(logs.join('\n')).toContain('The office starts by itself with your');
  });
});

describe('turning it off while a background office runs from the copy', () => {
  const background = async (): Promise<HealthInfo | null> => ({ version: '1', background: true });

  it('stops the background office before deleting app/', async () => {
    await setAutostart({ yes: true, port: 1, from }, true);
    const order: string[] = [];
    const stopOffice = vi.fn(async () => {
      order.push(existsSync(app()) ? 'stop-with-copy' : 'stop-without-copy');
      return true;
    });
    await setAutostart({ yes: true, port: 7, ask: background, stopOffice }, false);
    expect(stopOffice).toHaveBeenCalledWith(7);
    expect(order).toEqual(['stop-with-copy']);
    expect(existsSync(app())).toBe(false);
  });

  it('says how to stop it when it cannot be stopped', async () => {
    await setAutostart({ yes: true, port: 1, from }, true);
    const stopOffice = vi.fn(async () => false);
    await setAutostart({ yes: true, port: 1, ask: background, stopOffice }, false);
    expect(logs.join('\n')).toContain(
      'A background office is still running. Stop it with: npx claude-room stop',
    );
  });

  it('leaves a terminal office alone (it does not run from app/)', async () => {
    await setAutostart({ yes: true, port: 1, from }, true);
    const stopOffice = vi.fn(async () => true);
    const terminal = async (): Promise<HealthInfo | null> => ({ version: '1', background: false });
    await setAutostart({ yes: true, port: 1, ask: terminal, stopOffice }, false);
    expect(stopOffice).not.toHaveBeenCalled();
  });

  it('uninstall stops the background office too', async () => {
    await setAutostart({ yes: true, port: 1, from }, true);
    const stopOffice = vi.fn(async () => true);
    await uninstall(flags({ port: 9 }), { removeLoginItem: vi.fn(), ask: background, stopOffice });
    expect(stopOffice).toHaveBeenCalledWith(9);
    expect(existsSync(app())).toBe(false);
  });

  it('clears a failed-start stamp when turned on again', async () => {
    mkdirSync(room(), { recursive: true });
    writeFileSync(join(room(), 'autostart.failed'), 'x');
    await setAutostart({ yes: true, port: 1, from }, true);
    expect(existsSync(join(room(), 'autostart.failed'))).toBe(false);
  });
});

describe('starting from a terminal while a background office runs', () => {
  it('leaves the copy of an older background office alone and says how to update it', async () => {
    ensureApp('0.0.1', from);
    const older = async (): Promise<HealthInfo | null> => ({ version: '0.0.1', background: true });
    await refreshApp(1, '9.9.9', older);
    expect(readFileSync(join(app(), 'version.txt'), 'utf8')).toBe('0.0.1');
    const out = logs.join('\n');
    expect(out).toContain('older copy (0.0.1)');
    expect(out).toContain('npx claude-room stop, then npx claude-room');
  });
});
