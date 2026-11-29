import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOGIN_LABEL,
  loginItemOn,
  loginItemState,
  plistText,
  removeLoginItem,
  setStartAtLogin,
} from '../src/cli/login-item';
import { plistNode } from '../src/cli/login-plist';
import type { HealthInfo } from '../src/cli/probe';

let home = '';
let agents = '';
let from = '';
let logs: string[] = [];
const saved = { home: process.env.CLAUDE_ROOM_HOME, config: process.env.CLAUDE_CONFIG_DIR };
const plist = () => join(agents, `${LOGIN_LABEL}.plist`);
const app = () => join(home, '.claude-room', 'app');
const uid = process.getuid?.() ?? 0;
/** No office answers: the tests never ask a real port. */
const ask = async (): Promise<HealthInfo | null> => null;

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
  home = mkdtempSync(join(tmpdir(), 'claude-room-login-'));
  agents = join(home, 'LaunchAgents');
  from = fakeDist();
  process.env.CLAUDE_ROOM_HOME = join(home, '.claude-room');
  process.env.CLAUDE_CONFIG_DIR = join(home, '.claude');
  logs = [];
  vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void logs.push(a.join(' ')));
});
afterEach(() => {
  if (saved.home === undefined) delete process.env.CLAUDE_ROOM_HOME;
  else process.env.CLAUDE_ROOM_HOME = saved.home;
  if (saved.config === undefined) delete process.env.CLAUDE_CONFIG_DIR;
  else process.env.CLAUDE_CONFIG_DIR = saved.config;
  rmSync(home, { recursive: true, force: true });
  rmSync(from, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('plistText', () => {
  it('has the label, the program, RunAtLoad true, KeepAlive false and the log', () => {
    const text = plistText(
      '/usr/local/bin/node',
      '/h/.claude-room/app/office.mjs',
      4777,
      '/l/office.log',
    );
    expect(text).toContain('<string>com.claude-room.office</string>');
    expect(text).toMatch(
      /<key>ProgramArguments<\/key>\s*<array>\s*<string>\/usr\/local\/bin\/node<\/string>\s*<string>\/h\/.claude-room\/app\/office.mjs<\/string>\s*<string>--port<\/string>\s*<string>4777<\/string>\s*<\/array>/,
    );
    expect(text).toMatch(/<key>RunAtLoad<\/key>\s*<true\/>/);
    expect(text).toMatch(/<key>KeepAlive<\/key>\s*<false\/>/);
    expect(text).toMatch(/<key>StandardOutPath<\/key>\s*<string>\/l\/office.log<\/string>/);
    expect(text).toMatch(/<key>StandardErrorPath<\/key>\s*<string>\/l\/office.log<\/string>/);
  });

  it('passes PATH on, so an office started at login finds gh like a terminal does', () => {
    const text = plistText('/n', '/o.mjs', 1, '/l', '/opt/homebrew/bin:/usr/bin&x');
    expect(text).toMatch(
      /<key>EnvironmentVariables<\/key>\s*<dict>\s*<key>PATH<\/key>\s*<string>\/opt\/homebrew\/bin:\/usr\/bin&amp;x<\/string>\s*<\/dict>/,
    );
    expect(plistText('/n', '/o.mjs', 1, '/l')).not.toContain('EnvironmentVariables');
  });

  it('escapes & and < in paths', () => {
    const text = plistText('/a&b/node', '/c<d/office.mjs', 1, '/e>"f\'/log');
    expect(text).toContain('<string>/a&amp;b/node</string>');
    expect(text).toContain('<string>/c&lt;d/office.mjs</string>');
    expect(text).toContain('<string>/e&gt;&quot;f&apos;/log</string>');
    expect(text).not.toContain('a&b');
  });
});

describe('setStartAtLogin', () => {
  it('writes the plist, makes the app copy and loads it with launchctl', async () => {
    const run = vi.fn();
    const opts = {
      yes: true,
      platform: 'darwin' as const,
      agentsDir: agents,
      run,
      ask,
      from,
      port: 4999,
    };
    expect(await setStartAtLogin(opts, true)).toBe(true);
    expect(loginItemOn(agents)).toBe(true);
    expect(readFileSync(plist(), 'utf8')).toContain('<string>4999</string>');
    expect(readFileSync(plist(), 'utf8')).toContain(join(app(), 'office.mjs'));
    expect(existsSync(join(app(), 'office.mjs'))).toBe(true);
    expect(run).toHaveBeenCalledWith('launchctl', ['bootstrap', `gui/${uid}`, plist()]);
    if (process.env.PATH) expect(readFileSync(plist(), 'utf8')).toContain('<key>PATH</key>');
  });

  it('removes the plist after unloading it', async () => {
    const run = vi.fn();
    const opts = { yes: true, platform: 'darwin' as const, agentsDir: agents, run, ask, from };
    await setStartAtLogin(opts, true);
    run.mockClear();
    expect(await setStartAtLogin(opts, false)).toBe(true);
    expect(run).toHaveBeenCalledWith('launchctl', ['bootout', `gui/${uid}/${LOGIN_LABEL}`]);
    expect(existsSync(plist())).toBe(false);
    expect(loginItemOn(agents)).toBe(false);
    // Autostart is off, so nothing uses the app copy any more.
    expect(existsSync(app())).toBe(false);
  });

  it('turning it off when it is already off is fine', async () => {
    const run = vi.fn(() => {
      throw new Error('not loaded');
    });
    const opts = { yes: true, platform: 'darwin' as const, agentsDir: agents, run, ask };
    expect(await setStartAtLogin(opts, false)).toBe(true);
    expect(logs.join('\n')).toContain('already off');
  });

  it('says so and keeps the plist away when launchctl fails', async () => {
    const run = vi.fn(() => {
      throw new Error('boom');
    });
    const opts = { yes: true, platform: 'darwin' as const, agentsDir: agents, run, ask, from };
    expect(await setStartAtLogin(opts, true)).toBe(false);
    expect(existsSync(plist())).toBe(false);
    expect(logs.join('\n')).toContain('boom');
  });

  it('returns false with the message on linux', async () => {
    const run = vi.fn();
    const opts = { yes: true, platform: 'linux' as const, agentsDir: agents, run, ask, from };
    expect(await setStartAtLogin(opts, true)).toBe(false);
    expect(logs.join('\n')).toContain(
      'Start at login is only on macOS for now. The office still starts with your Claude Code sessions.',
    );
    expect(run).not.toHaveBeenCalled();
    expect(existsSync(plist())).toBe(false);
  });

  it('asks first and does nothing without consent', async () => {
    const run = vi.fn();
    const opts = { yes: false, platform: 'darwin' as const, agentsDir: agents, run, ask, from };
    expect(await setStartAtLogin(opts, true)).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(existsSync(plist())).toBe(false);
  });

  it('never adds the real login item for a throwaway office', async () => {
    const run = vi.fn();
    // No agentsDir: the real ~/Library/LaunchAgents, refused while CLAUDE_ROOM_HOME is a temp dir.
    expect(await setStartAtLogin({ yes: true, platform: 'darwin', run, from }, true)).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(logs.join('\n')).toContain('CLAUDE_ROOM_HOME');
  });
});

describe('start at login and a running office', () => {
  const bootout = ['bootout', `gui/${uid}/${LOGIN_LABEL}`];

  /** A background office that launchd stops as soon as the login item is unloaded. */
  function launchdOffice() {
    let alive = true;
    const run = vi.fn((_cmd: string, args: string[]) => {
      if (args[0] === 'bootout') alive = false;
    });
    const askOffice = async (): Promise<HealthInfo | null> =>
      alive ? { version: '1', background: true } : null;
    return { run, askOffice };
  }

  it('always unloads before loading, even when the plist was deleted by hand', async () => {
    const run = vi.fn();
    const opts = { yes: true, platform: 'darwin' as const, agentsDir: agents, run, ask, from };
    expect(await setStartAtLogin(opts, true)).toBe(true);
    expect(run.mock.calls.map((c) => c[1][0])).toEqual(['bootout', 'bootstrap']);
    expect(run).toHaveBeenCalledWith('launchctl', bootout);
  });

  it('says so when turning it off stops the office it started', async () => {
    const { run, askOffice } = launchdOffice();
    const opts = { yes: true, platform: 'darwin' as const, agentsDir: agents, run, from };
    expect(await setStartAtLogin({ ...opts, ask: askOffice }, false)).toBe(true);
    expect(logs.join('\n')).toContain('The office it had started was stopped too.');
    expect(logs.join('\n')).toContain('npx claude-room');
  });

  it('says nothing about stopping when the office was not started by launchd', async () => {
    const run = vi.fn();
    // A terminal office: unloading the login item leaves it running.
    const terminal = async (): Promise<HealthInfo | null> => ({ version: '1', background: false });
    const opts = { yes: true, platform: 'darwin' as const, agentsDir: agents, run, from };
    expect(await setStartAtLogin({ ...opts, ask: terminal }, false)).toBe(true);
    expect(logs.join('\n')).not.toContain('stopped too');
  });

  it('says the office was restarted when turning it on again', async () => {
    const { run, askOffice } = launchdOffice();
    const opts = { yes: true, platform: 'darwin' as const, agentsDir: agents, run, from };
    expect(await setStartAtLogin({ ...opts, ask: askOffice }, true)).toBe(true);
    expect(logs.join('\n')).toContain('restarted with the new setting');
    expect(logs.join('\n')).toContain(process.execPath);
  });

  it('says the office was stopped when loading fails after unloading', async () => {
    let alive = true;
    const run = vi.fn((_cmd: string, args: string[]) => {
      if (args[0] === 'bootout') alive = false;
      else throw new Error('boom');
    });
    const askOffice = async (): Promise<HealthInfo | null> =>
      alive ? { version: '1', background: true } : null;
    const opts = { yes: true, platform: 'darwin' as const, agentsDir: agents, run, from };
    expect(await setStartAtLogin({ ...opts, ask: askOffice }, true)).toBe(false);
    expect(logs.join('\n')).toContain('was stopped. Start it with: npx claude-room');
  });
});

describe('login item state', () => {
  const write = (node: string) => {
    mkdirSync(agents, { recursive: true });
    writeFileSync(plist(), plistText(node, '/a/office.mjs', 4777, '/a/log'));
  };

  it('is off without a plist, on when its Node.js exists', () => {
    expect(loginItemState(agents)).toBe('off');
    write(process.execPath);
    expect(loginItemState(agents)).toBe('on');
  });

  it('notices when the Node.js it runs is gone (nvm uninstall, brew cleanup)', () => {
    write(join(home, 'gone', 'v26.13.1', 'bin', 'node'));
    expect(loginItemState(agents)).toBe('node-missing');
    expect(loginItemOn(agents)).toBe(true);
  });

  it('counts a plist without a program as broken', () => {
    mkdirSync(agents, { recursive: true });
    writeFileSync(plist(), '<plist/>');
    expect(loginItemState(agents)).toBe('node-missing');
  });

  it('never reads the real LaunchAgents folder for a throwaway office', () => {
    // CLAUDE_ROOM_HOME is a temp dir here, so the real login item does not count.
    expect(loginItemOn()).toBe(false);
    expect(loginItemState()).toBe('off');
  });

  it('reads the Node.js path back, escapes and all', () => {
    expect(plistNode(plistText('/a&b/<node>', '/o.mjs', 1, '/l'))).toBe('/a&b/<node>');
    expect(plistNode('<plist/>')).toBeNull();
  });
});

describe('removeLoginItem', () => {
  it('unloads, removes the plist and says an office it started has stopped', () => {
    mkdirSync(agents, { recursive: true });
    writeFileSync(plist(), plistText(process.execPath, '/o.mjs', 1, '/l'));
    const run = vi.fn();
    removeLoginItem(agents, run);
    expect(run).toHaveBeenCalledWith('launchctl', ['bootout', `gui/${uid}/${LOGIN_LABEL}`]);
    expect(existsSync(plist())).toBe(false);
    expect(logs.join('\n')).toContain('it has stopped too');
  });

  it('does nothing without a plist', () => {
    const run = vi.fn();
    removeLoginItem(agents, run);
    expect(run).not.toHaveBeenCalled();
  });
});
