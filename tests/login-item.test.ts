import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOGIN_LABEL, loginItemOn, plistText, setStartAtLogin } from '../src/cli/login-item';

let home = '';
let agents = '';
let from = '';
let logs: string[] = [];
const saved = { home: process.env.CLAUDE_ROOM_HOME, config: process.env.CLAUDE_CONFIG_DIR };
const plist = () => join(agents, `${LOGIN_LABEL}.plist`);
const app = () => join(home, '.claude-room', 'app');
const uid = process.getuid?.() ?? 0;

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
      '/Users/a/.claude-room/app/office.mjs',
      4777,
      '/l/office.log',
    );
    expect(text).toContain('<string>com.claude-room.office</string>');
    expect(text).toMatch(
      /<key>ProgramArguments<\/key>\s*<array>\s*<string>\/usr\/local\/bin\/node<\/string>\s*<string>\/Users\/a\/.claude-room\/app\/office.mjs<\/string>\s*<string>--port<\/string>\s*<string>4777<\/string>\s*<\/array>/,
    );
    expect(text).toMatch(/<key>RunAtLoad<\/key>\s*<true\/>/);
    expect(text).toMatch(/<key>KeepAlive<\/key>\s*<false\/>/);
    expect(text).toMatch(/<key>StandardOutPath<\/key>\s*<string>\/l\/office.log<\/string>/);
    expect(text).toMatch(/<key>StandardErrorPath<\/key>\s*<string>\/l\/office.log<\/string>/);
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
      from,
      port: 4999,
    };
    expect(await setStartAtLogin(opts, true)).toBe(true);
    expect(loginItemOn(agents)).toBe(true);
    expect(readFileSync(plist(), 'utf8')).toContain('<string>4999</string>');
    expect(readFileSync(plist(), 'utf8')).toContain(join(app(), 'office.mjs'));
    expect(existsSync(join(app(), 'office.mjs'))).toBe(true);
    expect(run).toHaveBeenCalledWith('launchctl', ['bootstrap', `gui/${uid}`, plist()]);
  });

  it('removes the plist after unloading it', async () => {
    const run = vi.fn();
    const opts = { yes: true, platform: 'darwin' as const, agentsDir: agents, run, from };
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
    const opts = { yes: true, platform: 'darwin' as const, agentsDir: agents, run };
    expect(await setStartAtLogin(opts, false)).toBe(true);
    expect(logs.join('\n')).toContain('already off');
  });

  it('says so and keeps the plist away when launchctl fails', async () => {
    const run = vi.fn(() => {
      throw new Error('boom');
    });
    const opts = { yes: true, platform: 'darwin' as const, agentsDir: agents, run, from };
    expect(await setStartAtLogin(opts, true)).toBe(false);
    expect(existsSync(plist())).toBe(false);
    expect(logs.join('\n')).toContain('boom');
  });

  it('returns false with the message on linux', async () => {
    const run = vi.fn();
    const opts = { yes: true, platform: 'linux' as const, agentsDir: agents, run, from };
    expect(await setStartAtLogin(opts, true)).toBe(false);
    expect(logs.join('\n')).toContain(
      'Start at login is only on macOS for now. The office still starts with your Claude Code sessions.',
    );
    expect(run).not.toHaveBeenCalled();
    expect(existsSync(plist())).toBe(false);
  });

  it('asks first and does nothing without consent', async () => {
    const run = vi.fn();
    const opts = { yes: false, platform: 'darwin' as const, agentsDir: agents, run, from };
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
