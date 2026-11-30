import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import {
  buildInsights,
  commandText,
  emptyWindow,
  foldWindow,
  INSIGHTS_TOP,
  insightWindows,
  SLOT_MS,
  type InsightsInput,
} from '../src/shared/insights';

const ev = (at: number, payload: Record<string, unknown>): RoomEvent => {
  const e = toRoomEvent(payload, at);
  if (!e) throw new Error('bad fixture');
  return e;
};

const shop = { session_id: 'shop-1', cwd: '/home/dev/shop' };
const blog = { session_id: 'blog-1', cwd: '/home/dev/blog' };
const hook = (who: object, name: string, extra: object = {}) => ({
  ...who,
  hook_event_name: name,
  ...extra,
});
const bash = (who: object, name: string, command: string, description?: string) =>
  hook(who, name, { tool_name: 'Bash', tool_input: { command, description } });

// Noon on a Wednesday, local time.
const NOW = new Date(2026, 10, 25, 12, 0).getTime();
const at = (daysAgo: number, hour: number, minute = 0) =>
  new Date(2026, 10, 25 - daysAgo, hour, minute).getTime();

function input(week: RoomEvent[], before: RoomEvent[] = [], extra: Partial<InsightsInput> = {}) {
  const windows = insightWindows(NOW, 7);
  const b = foldWindow(emptyWindow(), before);
  return buildInsights({
    days: 7,
    windows,
    week: foldWindow(emptyWindow(b.lists), week),
    before: b,
    costWeek: null,
    costBefore: null,
    github: false,
    partial: false,
    ...extra,
  });
}

describe('insightWindows', () => {
  it('splits 14 local days: the 7 before, then the 7 ending today', () => {
    const w = insightWindows(NOW, 7);
    expect(w.week).toHaveLength(7);
    expect(w.before).toHaveLength(7);
    expect(w.week[6]?.key).toBe('2026-11-25');
    expect(w.week[0]?.key).toBe('2026-11-19');
    expect(w.before[6]?.key).toBe('2026-11-18');
    expect(w.before[0]?.key).toBe('2026-11-12');
    const today = w.week[6];
    expect(today?.start).toBe(new Date(2026, 10, 25).getTime());
    expect(today?.end).toBe(new Date(2026, 10, 26).getTime() - 1);
    // Days follow each other with no gaps.
    const all = [...w.before, ...w.week];
    for (let i = 1; i < all.length; i++) expect(all[i]?.start).toBe((all[i - 1]?.end ?? 0) + 1);
  });
});

describe('foldWindow and buildInsights', () => {
  it('counts active hours per day in quarter hours', () => {
    const week = [
      ev(at(0, 9, 0), hook(shop, 'UserPromptSubmit')),
      ev(at(0, 9, 5), bash(shop, 'PreToolUse', 'ls')),
      ev(at(0, 9, 20), bash(shop, 'PreToolUse', 'ls')),
      ev(at(0, 10, 40), bash(shop, 'PreToolUse', 'ls')),
      ev(at(0, 11, 0), bash(shop, 'PreToolUse', 'ls')),
      ev(at(2, 14, 0), bash(blog, 'PreToolUse', 'ls')),
    ];
    const s = input(week);
    expect(s.daily).toHaveLength(7);
    // Today: slots 9:00, 9:15, 10:30, 11:00 = 4 quarter hours.
    expect(s.daily[6]).toMatchObject({ day: '2026-11-25', hours: 1 });
    expect(s.daily[4]?.hours).toBe(0.3);
    expect(s.daily[0]?.hours).toBe(0);
    expect(s.week.activeHours).toBe(1.3);
    expect(s.week.events).toBe(6);
    expect(s.from).toBe(new Date(2026, 10, 19).getTime());
  });

  it('counts sessions, agents (helpers too) and the busiest hour', () => {
    const helper = { ...shop, agent_id: 'h1', agent_type: 'Explore' };
    const week = [
      ev(at(1, 9), bash(shop, 'PreToolUse', 'ls')),
      ev(at(1, 9, 1), bash(helper, 'PreToolUse', 'ls')),
      ev(at(1, 15), bash(blog, 'PreToolUse', 'ls')),
      ev(at(1, 15, 5), bash(blog, 'PreToolUse', 'ls')),
      ev(at(1, 15, 9), bash(blog, 'PreToolUse', 'ls')),
    ];
    const s = input(week);
    expect(s.week.sessions).toBe(2);
    expect(s.week.agents).toBe(3);
    expect(s.busiestHour).toEqual({ hour: 15, calls: 3 });
  });

  it('lists the most failing commands, redacted and short', () => {
    const secret = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789';
    const fails = [
      ...Array.from({ length: 3 }, (_, i) =>
        ev(at(1, 9, i), bash(shop, 'PostToolUseFailure', 'pnpm test')),
      ),
      ev(at(1, 10), bash(shop, 'PostToolUseFailure', `curl -H "token ${secret}" x`)),
      ev(at(1, 11), bash(shop, 'PostToolUseFailure', 'x', 'Deploy the site')),
      ev(at(1, 12), hook(shop, 'PostToolUseFailure', { tool_name: 'Read', tool_input: {} })),
      ...['a', 'b', 'c', 'd'].map((c, i) => ev(at(1, 13, i), bash(shop, 'PostToolUseFailure', c))),
    ];
    const s = input(fails);
    expect(s.week.failures).toBe(fails.length);
    expect(s.failing).toHaveLength(INSIGHTS_TOP);
    expect(s.failing[0]).toEqual({ text: '$ pnpm test', count: 3 });
    expect(JSON.stringify(s.failing)).not.toContain(secret);
    expect(s.failing.map((f) => f.text)).toContain('Deploy the site');
  });

  it('counts pull requests merged with gh only while GitHub is on', () => {
    const week = [
      ev(at(1, 9), bash(shop, 'PostToolUse', 'gh pr merge 4 --squash')),
      ev(at(1, 10), bash(shop, 'PostToolUse', 'git merge main')),
      ev(at(1, 11), bash(shop, 'PostToolUse', 'gh pr merge 5')),
    ];
    expect(input(week).week.prsMerged).toBeNull();
    expect(input(week, [], { github: true }).week.prsMerged).toBe(2);
  });

  it('counts tasks done, with lists carried over from the week before', () => {
    const todo = (a: string, b: string) =>
      hook(shop, 'PreToolUse', {
        tool_name: 'TodoWrite',
        tool_input: {
          todos: [
            { content: 'one', status: a, activeForm: 'one' },
            { content: 'two', status: b, activeForm: 'two' },
          ],
        },
      });
    const before = [ev(at(9, 9), todo('completed', 'pending'))];
    const week = [ev(at(1, 9), todo('completed', 'completed'))];
    const s = input(week, before);
    expect(s.week.tasksDone).toBe(1);
    // A task first seen already done was not finished in view: it does not count.
    expect(s.before?.tasksDone).toBe(0);
  });

  it('compares with the week before, or says there is nothing to compare', () => {
    const one = [ev(at(1, 9), hook(shop, 'SessionStart'))];
    expect(input(one).before).toBeNull();
    const s = input(one, [ev(at(8, 9), hook(blog, 'SessionStart'))]);
    expect(s.before).toMatchObject({ sessions: 1, events: 1 });
  });

  it('lists the top projects by cost and totals both windows', () => {
    const costWeek = { a: 1, b: 5, c: 0.5, d: 2, e: 3, f: 4, zero: 0 };
    const s = input([], [], { costWeek, costBefore: { a: 2 } });
    expect(s.costByProject.map((c) => c.project)).toEqual(['b', 'f', 'e', 'd', 'a']);
    expect(s.week.costUsd).toBe(15.5);
    expect(s.before?.costUsd).toBe(2);
    expect(input([]).week.costUsd).toBeNull();
    expect(input([], [], { costWeek: { a: 0 } }).week.costUsd).toBeNull();
  });

  it('is empty and calm with no history', () => {
    const s = input([]);
    expect(s.week).toMatchObject({ events: 0, activeHours: 0, sessions: 0, failures: 0 });
    expect(s.busiestHour).toBeNull();
    expect(s.failing).toEqual([]);
    expect(s.daily.every((d) => d.hours === 0)).toBe(true);
  });

  it('never changes the window it folds into', () => {
    const start = emptyWindow();
    foldWindow(start, [ev(at(1, 9), bash(shop, 'PreToolUse', 'ls'))]);
    expect(start.events).toBe(0);
    expect(start.slots.size).toBe(0);
  });
});

describe('commandText', () => {
  it('only for failed shell steps, first line only', () => {
    expect(commandText(ev(1, bash(shop, 'PostToolUse', 'ls')))).toBeNull();
    expect(commandText(ev(1, bash(shop, 'PostToolUseFailure', 'ls\nrm x')))).toBe('$ ls rm x');
    expect(SLOT_MS).toBe(15 * 60_000);
  });
});
