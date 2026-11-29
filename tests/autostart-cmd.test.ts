import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pkg from '../package.json';
import {
  askAutostart,
  autostartDecided,
  autostartOn,
  ensureApp,
  removeApp,
  setAutostart,
} from '../src/cli/autostart-cmd';
import { uninstall, type Flags } from '../src/cli/commands';
import { loginItemOn } from '../src/cli/login-item';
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
    expect(await setAutostart({ yes: true, from }, true)).toBe(true);
    expect(JSON.parse(readFileSync(file(), 'utf8'))).toEqual({ version: 1, enabled: true });
    expectMode(file(), 0o600);
    expect(autostartOn()).toBe(true);
    expect(readFileSync(join(app(), 'version.txt'), 'utf8')).toBe(pkg.version);
    expect(existsSync(join(app(), 'office.mjs'))).toBe(true);
    expect(existsSync(join(app(), 'web', 'index.html'))).toBe(true);
    expect(logs.join('\n')).toContain('Start the office by itself');
  });

  it('setAutostart(false) saves enabled:false and keeps the app copy only if start at login is on', async () => {
    await setAutostart({ yes: true, from }, true);
    expect(await setAutostart({ yes: true, loginItemOn: () => true }, false)).toBe(true);
    expect(JSON.parse(readFileSync(file(), 'utf8'))).toEqual({ version: 1, enabled: false });
    expect(existsSync(app())).toBe(true);
    await setAutostart({ yes: true, from }, true);
    expect(await setAutostart({ yes: true, loginItemOn: () => false }, false)).toBe(true);
    expect(autostartOn()).toBe(false);
    expect(existsSync(app())).toBe(false);
  });

  it('asks first and stays off without consent', async () => {
    // Tests have no terminal: confirm() answers no unless --yes.
    expect(await setAutostart({ yes: false, from }, true)).toBe(false);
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
  it('install asks once', async () => {
    // No TTY and no --yes: nothing is decided, so the next install asks again.
    await askAutostart({ yes: false, autostart: null, from });
    expect(autostartDecided()).toBe(false);
    await askAutostart({ yes: true, autostart: null, from });
    expect(autostartOn()).toBe(true);
    logs = [];
    await askAutostart({ yes: false, autostart: null, from });
    expect(logs.join('\n')).not.toContain('Start the office by itself');
    expect(autostartOn()).toBe(true);
  });

  it('--no-autostart and --autostart set it without asking twice', async () => {
    await askAutostart({ yes: false, autostart: false, from });
    expect(autostartDecided()).toBe(true);
    expect(autostartOn()).toBe(false);
    await askAutostart({ yes: false, autostart: true, from });
    expect(autostartOn()).toBe(true);
  });

  it('--autostart turns it on without --yes and without a terminal', async () => {
    // Tests have no TTY, so confirm() would answer no: the flag must not ask at all.
    await askAutostart({ yes: false, autostart: true, from });
    expect(autostartOn()).toBe(true);
    expect(existsSync(join(app(), 'office.mjs'))).toBe(true);
    const out = logs.join('\n');
    expect(out).toContain('Start the office by itself');
    expect(out).toContain('The office starts by itself with your Claude Code sessions.');
    expect(out).not.toContain('Skipped');
  });

  it('--no-autostart without loginItemOn removes the app copy', async () => {
    await askAutostart({ yes: false, autostart: true, from });
    await askAutostart({ yes: false, autostart: false, from });
    expect(existsSync(app())).toBe(false);
  });

  it('--no-autostart keeps app/ while the start-at-login plist exists', async () => {
    const agents = join(home, 'LaunchAgents');
    mkdirSync(agents);
    writeFileSync(join(agents, 'com.claude-room.office.plist'), '<plist/>');
    await askAutostart({ yes: false, autostart: true, from });
    await askAutostart({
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
    await setAutostart({ yes: true, from }, true);
    await uninstall(flags());
    expect(existsSync(app())).toBe(false);
  });

  it('uninstall removes app/, autostart.json and the login item', async () => {
    await setAutostart({ yes: true, from }, true);
    const removeLoginItem = vi.fn();
    await uninstall(flags(), { removeLoginItem });
    expect(existsSync(app())).toBe(false);
    expect(existsSync(file())).toBe(false);
    expect(removeLoginItem).toHaveBeenCalledOnce();
  });

  it('uninstall --project leaves the office setting alone', async () => {
    await setAutostart({ yes: true, from }, true);
    const removeLoginItem = vi.fn();
    await uninstall(flags({ project: true }), { removeLoginItem });
    expect(autostartOn()).toBe(true);
    expect(removeLoginItem).not.toHaveBeenCalled();
  });
});
