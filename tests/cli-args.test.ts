import { describe, expect, it } from 'vitest';
import { officeFlags, officePort, parseArgs, parsePort } from '../src/cli/args';
import { DEFAULT_PORT } from '../src/server/server';

describe('parsePort', () => {
  it('uses the default with no flag and no env', () => {
    expect(parsePort([], {})).toBe(DEFAULT_PORT);
  });

  it('reads CLAUDE_ROOM_PORT', () => {
    expect(parsePort([], { CLAUDE_ROOM_PORT: '4800' })).toBe(4800);
  });

  it('prefers --port over CLAUDE_ROOM_PORT', () => {
    expect(parsePort(['--port', '4801'], { CLAUDE_ROOM_PORT: '4800' })).toBe(4801);
  });

  it('falls back to the default for a non-number or zero env port, like the hooks', () => {
    expect(parsePort([], { CLAUDE_ROOM_PORT: 'abc' })).toBe(DEFAULT_PORT);
    expect(parsePort([], { CLAUDE_ROOM_PORT: '0' })).toBe(DEFAULT_PORT);
    expect(parsePort([], { CLAUDE_ROOM_PORT: '' })).toBe(DEFAULT_PORT);
  });

  it('throws on a port out of range or not a whole number', () => {
    expect(() => parsePort([], { CLAUDE_ROOM_PORT: '99999' })).toThrow('--port must be 1-65535');
    expect(() => parsePort(['--port', '0'], {})).toThrow('--port must be 1-65535');
    expect(() => parsePort(['--port', 'x'], {})).toThrow('--port must be 1-65535');
    expect(() => parsePort(['--port'], {})).toThrow('--port must be 1-65535');
    expect(() => parsePort(['--port', '47.5'], {})).toThrow('--port must be 1-65535');
  });
});

describe('officePort (status, stop, doctor)', () => {
  it('prefers --port, then the port this home recorded, then CLAUDE_ROOM_PORT, then the default', () => {
    const env = { CLAUDE_ROOM_PORT: '4800' };
    expect(officePort(['status', '--port', '4801'], env, 4807)).toBe(4801);
    expect(officePort(['status'], env, 4807)).toBe(4807);
    expect(officePort(['status'], env, null)).toBe(4800);
    expect(officePort(['status'], {}, null)).toBe(DEFAULT_PORT);
  });

  it('still throws on a bad --port', () => {
    expect(() => officePort(['--port', 'x'], {}, 4807)).toThrow('--port must be 1-65535');
  });
});

describe('parseArgs', () => {
  it('defaults to start with everything off or untouched', () => {
    expect(parseArgs([], {})).toEqual({
      command: 'start',
      flags: {
        yes: false,
        project: false,
        open: true,
        port: DEFAULT_PORT,
        lan: false,
        approve: null,
        messages: null,
        github: null,
        autostart: null,
        startAtLogin: null,
      },
    });
  });

  it('reads the command and every flag', () => {
    const { command, flags } = parseArgs(
      ['install', '-y', '--project', '--no-open', '--port', '4802', '--lan', '--github'],
      {},
    );
    expect(command).toBe('install');
    expect(flags).toMatchObject({ yes: true, project: true, open: false, port: 4802, lan: true });
    expect(flags.github).toBe(true);
  });

  it('does not take the --port value as the command', () => {
    expect(parseArgs(['--port', '4803'], {}).command).toBe('start');
  });

  it('reads on and off toggles, with off winning', () => {
    const on = parseArgs(['--approve-from-screen', '--messages-from-screen'], {}).flags;
    expect([on.approve, on.messages]).toEqual([true, true]);
    const off = parseArgs(
      ['--no-approve-from-screen', '--no-messages-from-screen', '--no-github', '--github'],
      {},
    ).flags;
    expect([off.approve, off.messages, off.github]).toEqual([false, false, false]);
  });
});

describe('officeFlags', () => {
  it('never asks and never opens a browser, and keeps the CLI defaults', () => {
    expect(officeFlags([], {})).toEqual({
      ...parseArgs([], {}).flags,
      yes: true,
      open: false,
    });
  });

  it('reads only --port from its arguments', () => {
    const flags = officeFlags(['--port', '4804', '--lan', '--github'], {});
    expect(flags.port).toBe(4804);
    expect(flags.lan).toBe(false);
    expect(flags.github).toBeNull();
  });

  it('reads CLAUDE_ROOM_PORT like the CLI', () => {
    expect(officeFlags([], { CLAUDE_ROOM_PORT: '4805' }).port).toBe(4805);
  });

  it('throws on a bad port', () => {
    expect(() => officeFlags(['--port', '70000'], {})).toThrow('--port must be 1-65535');
  });
});
