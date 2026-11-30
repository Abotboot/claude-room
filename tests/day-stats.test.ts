import { describe, expect, it } from 'vitest';
import {
  changedFileKey,
  dayStats,
  formatWait,
  heatLevel,
  startOfDay,
} from '../src/shared/day-stats';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import { hooks } from './fixtures/hooks';

const ev = (at: number, payload: unknown): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

const base = { session_id: 'sess-1', cwd: '/home/dev/shop' };
const tool = (hook: string, name: string, input: unknown, extra: object = {}) => ({
  ...base,
  ...extra,
  hook_event_name: hook,
  tool_name: name,
  tool_input: input,
});
const editEnd = (file: string, extra: object = {}) =>
  tool('PostToolUse', 'Edit', { file_path: file }, extra);
const writeEnd = (file: string) => tool('PostToolUse', 'Write', { file_path: file });
const bashEnd = (command: string) => tool('PostToolUse', 'Bash', { command });
const bashFail = (command: string) => tool('PostToolUseFailure', 'Bash', { command });

const at = (h: number, m = 0, s = 0) => new Date(2026, 10, 28, h, m, s).getTime();

describe('startOfDay', () => {
  it('is local midnight of the same day', () => {
    expect(startOfDay(at(15, 30))).toBe(at(0));
    expect(startOfDay(at(0))).toBe(at(0));
  });
});

describe('changedFileKey', () => {
  it('keys successful Edit/Write/MultiEdit/NotebookEdit calls by project folder and file', () => {
    expect(changedFileKey(ev(1, editEnd('/home/dev/shop/src/a.ts')))).toBe(
      '/home/dev/shop\u0000a.ts',
    );
    expect(changedFileKey(ev(1, writeEnd('/x/b.md')))).toBe('/home/dev/shop\u0000b.md');
    expect(changedFileKey(ev(1, tool('PostToolUse', 'MultiEdit', { file_path: '/x/c.ts' })))).toBe(
      '/home/dev/shop\u0000c.ts',
    );
    expect(
      changedFileKey(ev(1, tool('PostToolUse', 'NotebookEdit', { notebook_path: '/x/n.ipynb' }))),
    ).toBe('/home/dev/shop\u0000n.ipynb');
  });

  it('ignores starts, failures, reads and edits without a path', () => {
    expect(changedFileKey(ev(1, hooks.editStart))).toBeNull();
    expect(changedFileKey(ev(1, tool('PostToolUseFailure', 'Edit', { file_path: '/a' })))).toBe(
      null,
    );
    expect(changedFileKey(ev(1, tool('PostToolUse', 'Read', { file_path: '/a' })))).toBeNull();
    expect(changedFileKey(ev(1, tool('PostToolUse', 'Edit', {})))).toBeNull();
  });
});

describe('dayStats', () => {
  it('is all zeros for no events', () => {
    const s = dayStats([]);
    expect(s).toEqual({
      events: 0,
      toolCalls: 0,
      filesChanged: 0,
      tests: { pass: 0, fail: 0 },
      commits: 0,
      pushes: 0,
      boss: { visits: 0, answered: 0, avgWaitMs: null, longestWaitMs: null },
      busiest: null,
      hourly: Array.from({ length: 24 }, () => 0),
      workflows: { runs: 0, helpers: 0 },
    });
  });

  it('counts distinct changed files across Edit and Write', () => {
    const s = dayStats([
      ev(1, editEnd('/home/dev/shop/src/a.ts')),
      ev(2, editEnd('/home/dev/shop/src/a.ts')),
      ev(3, writeEnd('/home/dev/shop/src/b.ts')),
      ev(4, editEnd('/home/dev/blog/a.ts', { cwd: '/home/dev/blog' })),
      ev(5, hooks.editStart),
    ]);
    expect(s.filesChanged).toBe(3);
  });

  it('counts test runs, commits and pushes from the celebration matchers', () => {
    const s = dayStats([
      ev(1, bashEnd('pnpm test')),
      ev(2, bashFail('npx vitest run')),
      ev(3, bashEnd('pytest -q')),
      ev(4, bashEnd('git commit -m "x"')),
      ev(5, bashEnd('git push')),
      ev(6, bashEnd('git push --dry-run')),
      ev(7, bashEnd('ls')),
    ]);
    expect(s.tests).toEqual({ pass: 2, fail: 1 });
    expect(s.commits).toBe(1);
    expect(s.pushes).toBe(1);
  });

  it('counts boss visits and averages the answered waits', () => {
    const s = dayStats([
      ev(at(9), hooks.prompt),
      ev(at(9, 0, 10), hooks.permission),
      ev(at(9, 0, 15), hooks.notifyPermission), // same visit, still waiting
      ev(at(9, 0, 40), hooks.bashStart), // answered after 30s
      ev(at(10), hooks.permission),
      ev(at(10, 1, 30), hooks.prompt), // answered after 90s
      ev(at(11), hooks.permission), // still waiting
    ]);
    expect(s.boss).toEqual({ visits: 3, answered: 2, avgWaitMs: 60_000, longestWaitMs: 90_000 });
  });

  it('counts a wait ended by the session leaving', () => {
    const s = dayStats([ev(at(9), hooks.permission), ev(at(9, 0, 20), hooks.sessionEnd)]);
    expect(s.boss).toEqual({ visits: 1, answered: 1, avgWaitMs: 20_000, longestWaitMs: 20_000 });
  });

  it('does not count a wait whose agent vanished after hours of silence', () => {
    const s = dayStats([
      ev(at(1), hooks.permission),
      ev(at(9), { ...hooks.prompt, session_id: 'other' }),
    ]);
    expect(s.boss).toEqual({ visits: 1, answered: 0, avgWaitMs: null, longestWaitMs: null });
  });

  it('names the busiest agent by tool calls', () => {
    const other = { session_id: 'sess-2', cwd: '/home/dev/blog' };
    const s = dayStats([
      ev(1, hooks.editStart),
      ev(2, { ...hooks.bashStart, ...other }),
      ev(3, { ...hooks.editStart, ...other }),
      ev(4, { ...hooks.editStart, ...other, agent_id: 'a1', agent_type: 'Explore' }),
    ]);
    expect(s.toolCalls).toBe(4);
    expect(s.busiest).toEqual({ name: 'blog', project: 'blog', tools: 2 });
  });

  it('buckets tool calls by local hour', () => {
    const s = dayStats([
      ev(at(0, 5), hooks.editStart),
      ev(at(9, 1), hooks.editStart),
      ev(at(9, 59), hooks.bashStart),
      ev(at(23, 59), hooks.editStart),
      ev(at(10), hooks.prompt),
    ]);
    expect(s.hourly[0]).toBe(1);
    expect(s.hourly[9]).toBe(2);
    expect(s.hourly[10]).toBe(0);
    expect(s.hourly[23]).toBe(1);
    expect(s.hourly).toHaveLength(24);
    expect(s.events).toBe(5);
  });
});

describe('heatLevel', () => {
  it('maps a count to 0..4 relative to the busiest hour', () => {
    expect(heatLevel(0, 0)).toBe(0);
    expect(heatLevel(0, 10)).toBe(0);
    expect(heatLevel(1, 10)).toBe(1);
    expect(heatLevel(5, 10)).toBe(2);
    expect(heatLevel(7, 10)).toBe(3);
    expect(heatLevel(10, 10)).toBe(4);
    expect(heatLevel(50, 10)).toBe(4);
  });
});

describe('formatWait', () => {
  it('formats a duration for a stat tile', () => {
    expect(formatWait(null)).toBe('–');
    expect(formatWait(0)).toBe('0s');
    expect(formatWait(42_400)).toBe('42s');
    expect(formatWait(65_000)).toBe('1m 05s');
    expect(formatWait(3_725_000)).toBe('1h 02m');
  });
});
