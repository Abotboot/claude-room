import { describe, expect, it } from 'vitest';
import { githubOff, type GithubPr, type GithubView } from '../src/shared/github';
import type { WorkflowBoard } from '../src/shared/workflows';
import { CUE_GAP_MS } from '../web/src/audio/cues';
import { dayKey } from '../web/src/scene/rare';
import {
  BUSY_WEEK_HOURS,
  LONG_RUN_MS,
  QUIET_NIGHT_MS,
  SURPRISES,
  SURPRISE_GAP_MS,
  fired,
  fridayAfternoon,
  fridayPizzaDue,
  isPrMerge,
  longRunsDone,
  mayFire,
  morningIn,
  pizzaStep,
  turnedRed,
} from '../web/src/scene/surprises';
import { paletteCommands, type PaletteInput } from '../web/src/ui/palette-commands';

const MIN = 60_000;
const HOUR = 60 * MIN;
/** Local time in November 2026 (Friday 27th, Monday 30th). */
const at = (day: number, h: number, m = 0) => new Date(2026, 10, day, h, m).getTime();

describe('surprise rate limits', () => {
  it('lets each surprise happen once per gap, independently', () => {
    let clock = {};
    expect(mayFire(clock, 'bell', 0)).toBe(true);
    clock = fired(clock, 'bell', 0);
    expect(mayFire(clock, 'bell', SURPRISE_GAP_MS.bell - 1)).toBe(false);
    expect(mayFire(clock, 'bell', SURPRISE_GAP_MS.bell)).toBe(true);
    // Another kind is not held back by the bell.
    expect(mayFire(clock, 'trophy', 1)).toBe(true);
  });

  it('never mutates the clock', () => {
    const clock = Object.freeze({});
    expect(fired(clock, 'pizza', 5)).toEqual({ pizza: 5 });
    expect(clock).toEqual({});
  });

  it('has a gap for every surprise', () => {
    for (const k of SURPRISES) expect(SURPRISE_GAP_MS[k]).toBeGreaterThan(0);
    // The new sounds are rate-limited like the others.
    expect(CUE_GAP_MS.deskbell).toBeGreaterThan(0);
    expect(CUE_GAP_MS.cheer).toBeGreaterThan(0);
  });
});

describe('desk bell trigger', () => {
  it('rings for a pull request merge only', () => {
    expect(isPrMerge({ kind: 'party', label: 'pr' })).toBe(true);
    expect(isPrMerge({ kind: 'party', label: 'git' })).toBe(false);
    expect(isPrMerge({ kind: 'party', label: null })).toBe(false);
    expect(isPrMerge({ kind: 'commit', label: 'pr' })).toBe(false);
  });
});

const pr = (over: Partial<GithubPr> = {}): GithubPr => ({
  repo: 'octo/app',
  number: 7,
  title: 'Add cart',
  branch: 'feat/cart',
  url: 'https://github.com/octo/app/pull/7',
  draft: false,
  mine: true,
  checks: 'pending',
  ...over,
});
const view = (prs: GithubPr[], state: GithubView['state'] = 'ready'): GithubView => ({
  ...githubOff(),
  state,
  updatedAt: 1,
  prs,
});

describe('plumber trigger (red checks)', () => {
  it('fires when one of your pull requests turns red', () => {
    expect(turnedRed(view([pr()]), view([pr({ checks: 'failure' })]))).toEqual(['octo/app#7']);
    expect(turnedRed(view([pr({ checks: 'success' })]), view([pr({ checks: 'failure' })]))).toEqual(
      ['octo/app#7'],
    );
  });

  it('stays quiet for checks that were already red, or the first feed', () => {
    const red = view([pr({ checks: 'failure' })]);
    expect(turnedRed(red, red)).toEqual([]);
    expect(turnedRed(null, red)).toEqual([]);
    expect(turnedRed(view([], 'loading'), red)).toEqual([]);
    expect(turnedRed(view([pr()]), null)).toEqual([]);
    // A pull request seen for the first time already failing is old news.
    expect(turnedRed(view([]), red)).toEqual([]);
  });

  it("ignores other people's pull requests", () => {
    const before = view([pr({ mine: false })]);
    expect(turnedRed(before, view([pr({ mine: false, checks: 'failure' })]))).toEqual([]);
  });
});

describe('morning paper trigger', () => {
  it('is the first event after six quiet hours, today', () => {
    const times = [at(29, 22), at(29, 23), at(30, 8, 30), at(30, 8, 31)];
    expect(morningIn(times, at(30, 9))).toEqual({ at: at(30, 8, 30), lastBefore: at(29, 23) });
  });

  it('needs a real night: a shorter break is not one', () => {
    const times = [at(30, 1), at(30, 1) + QUIET_NIGHT_MS - 1];
    expect(morningIn(times, at(30, 12))).toBeNull();
  });

  it("is only today's news", () => {
    const times = [at(28, 18), at(29, 9)];
    expect(morningIn(times, at(30, 9))).toBeNull();
  });

  it('takes the latest night and needs an event before it', () => {
    expect(morningIn([at(30, 9)], at(30, 10))).toBeNull();
    expect(morningIn([], at(30, 10))).toBeNull();
    const times = [at(29, 0), at(29, 9), at(29, 22), at(30, 7)];
    expect(morningIn(times, at(30, 8))).toEqual({ at: at(30, 7), lastBefore: at(29, 22) });
  });
});

const board = (over: Partial<WorkflowBoard> = {}): WorkflowBoard => ({
  id: 'run-1',
  sessionId: 's',
  project: 'app',
  startedAt: 0,
  endedAt: null,
  done: 2,
  running: 1,
  failed: 0,
  total: 3,
  recent: [],
  ...over,
});

describe('trophy trigger (long helper run done)', () => {
  it('pops when a long run that was running is done', () => {
    const done = board({ endedAt: LONG_RUN_MS, running: 0, done: 3 });
    expect(longRunsDone([board()], [done]).map((b) => b.id)).toEqual(['run-1']);
  });

  it('not for a short run, a run first seen done, or one still running', () => {
    const short = board({ endedAt: LONG_RUN_MS - 1 });
    expect(longRunsDone([board()], [short])).toEqual([]);
    expect(longRunsDone([], [board({ endedAt: LONG_RUN_MS })])).toEqual([]);
    expect(longRunsDone([board()], [board()])).toEqual([]);
    // Already done before: it was celebrated then.
    const done = board({ endedAt: LONG_RUN_MS });
    expect(longRunsDone([done], [done])).toEqual([]);
  });
});

describe('Friday pizza check', () => {
  const base = {
    enabled: true,
    live: true,
    now: at(27, 14),
    lastPizzaDay: null,
    working: true,
    memo: null,
    ttlMs: 30 * 60_000,
  };

  it('asks the office only on a live Friday afternoon with the switch on', () => {
    expect(pizzaStep(base)).toBe('ask');
    expect(pizzaStep({ ...base, enabled: false })).toBe('skip');
    expect(pizzaStep({ ...base, live: false })).toBe('skip');
    expect(pizzaStep({ ...base, working: false })).toBe('skip');
    expect(pizzaStep({ ...base, now: at(26, 14) })).toBe('skip');
    expect(pizzaStep({ ...base, lastPizzaDay: dayKey(at(27, 14)) })).toBe('skip');
  });

  it('reuses a recent answer, and a recent failure, instead of asking again', () => {
    const memo = { value: null, at: at(27, 13, 50) };
    expect(pizzaStep({ ...base, memo })).toBe('memo');
    expect(pizzaStep({ ...base, memo: { value: 30, at: at(27, 13, 50) } })).toBe('memo');
    expect(pizzaStep({ ...base, memo: { value: null, at: at(27, 13, 20) } })).toBe('ask');
  });
});

describe('Friday pizza trigger', () => {
  it('is Friday from noon to 6 pm', () => {
    expect(fridayAfternoon(at(27, 12))).toBe(true);
    expect(fridayAfternoon(at(27, 17, 59))).toBe(true);
    expect(fridayAfternoon(at(27, 11, 59))).toBe(false);
    expect(fridayAfternoon(at(27, 18))).toBe(false);
    expect(fridayAfternoon(at(26, 14))).toBe(false); // Thursday
  });

  it('comes after a busy week, once a day', () => {
    const now = at(27, 15);
    expect(fridayPizzaDue(now, BUSY_WEEK_HOURS, null)).toBe(true);
    expect(fridayPizzaDue(now, BUSY_WEEK_HOURS - 1, null)).toBe(false);
    expect(fridayPizzaDue(now, null, null)).toBe(false);
    expect(fridayPizzaDue(now, 40, dayKey(now))).toBe(false);
    expect(fridayPizzaDue(now, 40, dayKey(now - 7 * 24 * HOUR))).toBe(true);
    expect(fridayPizzaDue(at(30, 15), 40, null)).toBe(false); // Monday
  });
});

describe('surprises in the command palette', () => {
  const base: PaletteInput = {
    agents: [],
    conversations: false,
    items: [],
    lighting: [],
    pageThemes: [],
    moods: [],
    worlds: [],
    privacy: null,
    replay: null,
    stats: false,
    settings: false,
  };
  it('switches surprises where the switch exists', () => {
    const find = (on: boolean | null) =>
      paletteCommands({ ...base, surprises: on }).find((c) => c.key === 'surprises');
    expect(find(true)?.label).toBe('Turn surprises off');
    expect(find(false)?.label).toBe('Turn surprises on');
    expect(find(null)).toBeUndefined();
  });

  it('offers the morning paper only while one is on the desk', () => {
    const has = (morning: boolean) =>
      paletteCommands({ ...base, morning }).some((c) => c.action.kind === 'morning');
    expect(has(true)).toBe(true);
    expect(has(false)).toBe(false);
  });
});
