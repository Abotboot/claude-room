import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { notifyOncePerDay, runDetached, todayStamp } from '../src/cli/notify-once';

let dir = '';
let file = '';
let calls: Array<[string, string[]]> = [];
const run = (cmd: string, args: string[]) => void calls.push([cmd, args]);
const opts = (today: string, platform: NodeJS.Platform = 'darwin') => ({
  file,
  today,
  port: 4790,
  platform,
  run,
});

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'claude-room-notify-'));
  file = join(dir, 'notified');
  calls = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('notifyOncePerDay', () => {
  it('notifies once, then not again the same day, then again the next day', () => {
    expect(notifyOncePerDay(opts('2026-11-30'))).toBe(true);
    expect(calls).toEqual([
      [
        'osascript',
        [
          '-e',
          'display notification "Claude Room is running at http://localhost:4790" with title "Claude Room"',
        ],
      ],
    ]);
    expect(readFileSync(file, 'utf8')).toBe('2026-11-30');
    expect(notifyOncePerDay(opts('2026-11-30'))).toBe(false);
    expect(calls).toHaveLength(1);
    expect(notifyOncePerDay(opts('2026-12-01'))).toBe(true);
    expect(calls).toHaveLength(2);
    expect(readFileSync(file, 'utf8')).toBe('2026-12-01');
  });

  it('does nothing on linux', () => {
    expect(notifyOncePerDay(opts('2026-11-30', 'linux'))).toBe(false);
    expect(calls).toEqual([]);
  });

  it('returns false when the notification cannot be shown, and tries again later', () => {
    const throwing = () => {
      throw new Error('no osascript');
    };
    expect(notifyOncePerDay({ ...opts('2026-11-30'), run: throwing })).toBe(false);
    expect(notifyOncePerDay(opts('2026-11-30'))).toBe(true);
  });

  it('returns false when the day cannot be saved', () => {
    writeFileSync(file, '2026-11-29');
    const blocked = { ...opts('2026-11-30'), file: join(file, 'inside-a-file') };
    expect(notifyOncePerDay(blocked)).toBe(false);
  });

  it('stamps the local day as YYYY-MM-DD', () => {
    expect(todayStamp(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('runDetached', () => {
  it('returns at once, so a slow osascript never blocks the office', async () => {
    const mark = join(dir, 'done');
    const script = `setTimeout(() => require('fs').writeFileSync(${JSON.stringify(mark)}, 'x'), 300)`;
    const began = Date.now();
    runDetached(process.execPath, ['-e', script]);
    expect(Date.now() - began).toBeLessThan(250);
    expect(existsSync(mark)).toBe(false);
    // It still runs to the end on its own.
    const until = Date.now() + 5_000;
    while (!existsSync(mark) && Date.now() < until) await new Promise((r) => setTimeout(r, 25));
    expect(existsSync(mark)).toBe(true);
  });

  it('ignores a command that does not exist instead of throwing', async () => {
    expect(() => runDetached(join(dir, 'no-such-command'), [])).not.toThrow();
    // The spawn error arrives later; it must not become an uncaught error.
    await new Promise((r) => setTimeout(r, 50));
  });

  it('is what the background office uses for the daily notice', () => {
    const office = readFileSync(join(__dirname, '../src/cli/office.ts'), 'utf8');
    expect(office).toMatch(/run: runDetached/);
    expect(office).not.toMatch(/execFileSync|spawnSync/);
  });
});
