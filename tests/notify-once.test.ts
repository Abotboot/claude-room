import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { notifyOncePerDay, todayStamp } from '../src/cli/notify-once';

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
