import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { githubOn, setGithub } from '../src/cli/github-cmd';
import { doctor } from '../src/cli/commands';
import { expectMode } from './helpers/mode';

let home = '';
let logs: string[] = [];
const env = { home: process.env.CLAUDE_ROOM_HOME, config: process.env.CLAUDE_CONFIG_DIR };
const file = () => join(home, '.claude-room', 'github.json');

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'claude-room-gh-'));
  process.env.CLAUDE_ROOM_HOME = join(home, '.claude-room');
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

describe('install --github', () => {
  it('is off by default, and a broken file means off', () => {
    expect(githubOn()).toBe(false);
    mkdirSync(join(home, '.claude-room'), { recursive: true });
    writeFileSync(file(), '{"enabled": true}');
    expect(githubOn()).toBe(false);
    writeFileSync(file(), 'not json');
    expect(githubOn()).toBe(false);
  });

  it('asks first and stays off without consent', async () => {
    // Tests have no terminal: confirm() answers no unless --yes.
    expect(await setGithub({ yes: false }, true)).toBe(false);
    expect(githubOn()).toBe(false);
    expect(logs.join('\n')).toContain('api.github.com');
  });

  it('turns on after consent and off again', async () => {
    expect(await setGithub({ yes: true }, true)).toBe(true);
    expect(githubOn()).toBe(true);
    expect(JSON.parse(readFileSync(file(), 'utf8'))).toEqual({ version: 1, enabled: true });
    expectMode(file(), 0o600);
    expect(await setGithub({ yes: true }, true)).toBe(true);
    expect(logs.join('\n')).toContain('already on');
    expect(await setGithub({ yes: true }, false)).toBe(true);
    expect(githubOn()).toBe(false);
    expect(await setGithub({ yes: true }, false)).toBe(true);
    expect(logs.join('\n')).toContain('already off');
  });

  it('doctor shows whether it is on', async () => {
    const flags = {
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
    };
    await doctor(flags);
    expect(logs.join('\n')).toMatch(/GitHub in the office: off/);
    await setGithub({ yes: true }, true);
    logs = [];
    await doctor(flags);
    expect(logs.join('\n')).toMatch(/GitHub in the office: on/);
  });
});
