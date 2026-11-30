import { describe, expect, it } from 'vitest';
import { toRoomEvent, type RoomEvent } from '../src/shared/events';
import {
  emptyAcc,
  emptyTally,
  foldLevel,
  LEVEL_SLOT_MS,
  LEVELS,
  levelForPoints,
  levelInfo,
  levelView,
  LISTS_MAX,
  localDayNumber,
  MAX_LEVEL,
  parseLevelView,
  parseTally,
  pointsOf,
  XP,
} from '../src/shared/levels';
import { lastWeek, levelStory, newspaper } from '../src/shared/newspaper';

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
const bash = (who: object, command: string) =>
  hook(who, 'PostToolUse', { tool_name: 'Bash', tool_input: { command } });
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
const day = (d: number, hour: number, minute = 0) => new Date(2026, 10, d, hour, minute).getTime();

describe('levels table', () => {
  it('has six levels that need more points each time', () => {
    expect(LEVELS).toHaveLength(6);
    expect(MAX_LEVEL).toBe(6);
    for (let i = 1; i < LEVELS.length; i++)
      expect(LEVELS[i]?.xp).toBeGreaterThan(LEVELS[i - 1]?.xp ?? 0);
    expect(LEVELS[0]).toMatchObject({ level: 1, name: 'Garage', xp: 0 });
  });

  it('picks the level the points earn and clamps level numbers', () => {
    expect(levelForPoints(0).level).toBe(1);
    expect(levelForPoints(249).level).toBe(1);
    expect(levelForPoints(250).level).toBe(2);
    expect(levelForPoints(1e9).level).toBe(6);
    expect(levelInfo(0).level).toBe(1);
    expect(levelInfo(99).level).toBe(6);
  });

  it('adds points from every milestone', () => {
    const t = { ...emptyTally(), slots: 8, tasksDone: 2, sessions: 3, bestStreak: 1, prsMerged: 1 };
    expect(pointsOf(t)).toBe(2 * XP.hour + 2 * XP.task + 3 * XP.session + XP.streakDay + XP.pr);
  });
});

describe('foldLevel', () => {
  it('counts active quarter hours once each', () => {
    const t0 = day(23, 9);
    const acc = foldLevel(
      emptyAcc(),
      [
        ev(t0, hook(shop, 'SessionStart')),
        ev(t0 + 60_000, bash(shop, 'ls')),
        ev(t0 + LEVEL_SLOT_MS, bash(shop, 'ls')),
      ],
      false,
    );
    expect(acc.tally.slots).toBe(2);
    expect(acc.tally.until).toBe(t0 + LEVEL_SLOT_MS);
  });

  it('counts each session once a day, and again on another day', () => {
    const acc = foldLevel(
      emptyAcc(),
      [
        ev(day(23, 9), hook(shop, 'SessionStart')),
        ev(day(23, 10), hook(shop, 'UserPromptSubmit', { prompt: 'hi' })),
        ev(day(23, 11), hook(blog, 'SessionStart')),
        ev(day(24, 9), hook(shop, 'UserPromptSubmit', { prompt: 'again' })),
      ],
      false,
    );
    expect(acc.tally.sessions).toBe(3);
    expect(acc.tally.activeDays).toBe(2);
  });

  it('keeps the longest streak of active days in a row', () => {
    const days = [20, 21, 22, 24, 25];
    const acc = foldLevel(
      emptyAcc(),
      days.map((d) => ev(day(d, 9), hook(shop, 'SessionStart'))),
      false,
    );
    expect(acc.tally.streak).toBe(2);
    expect(acc.tally.bestStreak).toBe(3);
  });

  it('counts tasks that move to done, and forgets a list when its session ends', () => {
    let acc = foldLevel(
      emptyAcc(),
      [
        ev(day(23, 9), todo('completed', 'pending')),
        ev(day(23, 10), todo('completed', 'completed')),
      ],
      false,
    );
    expect(acc.tally.tasksDone).toBe(1);
    acc = foldLevel(acc, [ev(day(23, 11), hook(shop, 'SessionEnd'))], false);
    expect(acc.lists.size).toBe(0);
  });

  it("forgets helpers' lists when they stop or their session ends", () => {
    const helperTodo = (agent: string) => ({ ...todo('pending', 'pending'), agent_id: agent });
    let acc = foldLevel(
      emptyAcc(),
      [
        ev(day(23, 9), todo('pending', 'pending')),
        ev(day(23, 9, 1), helperTodo('h1')),
        ev(day(23, 9, 2), helperTodo('h2')),
      ],
      false,
    );
    expect([...acc.lists.keys()].sort()).toEqual(['shop-1', 'shop-1:h1', 'shop-1:h2']);
    acc = foldLevel(acc, [ev(day(23, 10), hook(shop, 'SubagentStop', { agent_id: 'h1' }))], false);
    expect([...acc.lists.keys()].sort()).toEqual(['shop-1', 'shop-1:h2']);
    acc = foldLevel(acc, [ev(day(23, 11), hook(shop, 'SessionEnd'))], false);
    expect(acc.lists.size).toBe(0);
  });

  it('keeps at most LISTS_MAX todo lists, dropping the oldest', () => {
    const many = Array.from({ length: LISTS_MAX + 5 }, (_, i) =>
      ev(day(23, 9) + i, { ...todo('pending', 'pending'), session_id: `s-${i}` }),
    );
    const acc = foldLevel(emptyAcc(), many, false);
    expect(acc.lists.size).toBe(LISTS_MAX);
    expect(acc.lists.has('s-0')).toBe(false);
    expect(acc.lists.has(`s-${LISTS_MAX + 4}`)).toBe(true);
  });

  it('counts merged pull requests only while GitHub is on', () => {
    const merges = [
      ev(day(23, 9), bash(shop, 'gh pr merge 4')),
      ev(day(23, 10), bash(shop, 'git merge main')),
    ];
    expect(foldLevel(emptyAcc(), merges, false).tally.prsMerged).toBe(0);
    expect(foldLevel(emptyAcc(), merges, true).tally.prsMerged).toBe(1);
  });

  it('notes every level reached, never goes down, and never changes its input', () => {
    const start = emptyAcc();
    // 30 quarter hours on one day: 75 points + session + streak day, then enough to pass 250.
    const events = Array.from({ length: 100 }, (_, i) =>
      ev(day(23, 0) + i * LEVEL_SLOT_MS, bash(shop, 'ls')),
    );
    const acc = foldLevel(start, events, false);
    expect(start.tally).toEqual(emptyTally());
    expect(acc.tally.level).toBe(2);
    expect(acc.tally.levelUps).toEqual([{ level: 2, at: expect.any(Number) as number }]);
    const view = levelView(acc.tally, false);
    expect(view).toMatchObject({
      level: 2,
      name: 'Spare room',
      nextName: 'Small office',
      prs: null,
    });
    expect(view.progress).toBeGreaterThanOrEqual(0);
    expect(view.progress).toBeLessThan(1);
    // A saved level stays even if the points were read lower.
    expect(levelView({ ...emptyTally(), level: 3 }, true)).toMatchObject({ level: 3, prs: 0 });
  });

  it('shows the top level as full', () => {
    const v = levelView({ ...emptyTally(), prsMerged: 10_000 }, true);
    expect(v).toMatchObject({ level: 6, next: null, nextName: null, progress: 1 });
  });

  it('uses local days for streaks', () => {
    expect(localDayNumber(day(24, 0, 1)) - localDayNumber(day(23, 23, 59))).toBe(1);
  });
});

describe('parsing', () => {
  it('reads back a saved tally and refuses junk', () => {
    const t = foldLevel(emptyAcc(), [ev(day(23, 9), hook(shop, 'SessionStart'))], false).tally;
    expect(parseTally(JSON.parse(JSON.stringify(t)))).toEqual(t);
    expect(parseTally({ ...t, level: 9 })).toBeNull();
    expect(parseTally('nope')).toBeNull();
  });

  it('checks the view the page gets', () => {
    const v = levelView(emptyTally(), false);
    expect(parseLevelView(JSON.parse(JSON.stringify(v)))).toEqual(v);
    expect(parseLevelView({ ...v, progress: 2 })).toBeNull();
    expect(parseLevelView(null)).toBeNull();
  });
});

describe('newspaper line', () => {
  const week = lastWeek(day(30, 12));
  it('prints the highest level reached that week', () => {
    const ups = [
      { level: 2, at: week.from + 1000 },
      { level: 3, at: week.from + 2000 },
      { level: 4, at: week.to + 1 },
    ];
    expect(levelStory(ups, week)).toBe('The office grew to level 3: Small office.');
    expect(levelStory([], week)).toBeNull();
    const p = newspaper([ev(week.from + 5000, bash(shop, 'ls'))], week, 0, { levelUps: ups });
    expect(p.stories[0]).toBe('The office grew to level 3: Small office.');
  });
});
