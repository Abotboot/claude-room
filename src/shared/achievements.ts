/**
 * Achievements: gentle goals computed from room events. Progress is cumulative and kept by
 * the browser, so it outlives the 30-day event store. Pure and table driven.
 */
import { z } from 'zod';
import type { RoomEvent } from './events';

export interface Totals {
  readonly tools: number;
  readonly testsPassed: number;
  readonly testsFailed: number;
  readonly commits: number;
  readonly pushes: number;
  readonly subagents: number;
  /** Tool calls between midnight and 5 am, and between 5 and 8 am (local time). */
  readonly night: number;
  readonly early: number;
}

export interface Day {
  readonly key: string;
  readonly tools: number;
  readonly boss: number;
  readonly testsPassed: number;
  readonly testsFailed: number;
}

export interface Progress {
  /** Time of the last event counted; later checks only add newer events. */
  readonly until: number;
  readonly totals: Totals;
  readonly today: Day;
  /** Best single day so far. */
  readonly best: {
    readonly greenDay: boolean;
    readonly quietDay: boolean;
    readonly dayTools: number;
  };
  readonly earned: readonly string[];
  /** Days with any activity (not necessarily in a row): the gentle streak. */
  readonly days: number;
}

const ZERO: Totals = {
  tools: 0,
  testsPassed: 0,
  testsFailed: 0,
  commits: 0,
  pushes: 0,
  subagents: 0,
  night: 0,
  early: 0,
};
const noDay = (key: string): Day => ({ key, tools: 0, boss: 0, testsPassed: 0, testsFailed: 0 });

export const emptyProgress = (): Progress => ({
  until: 0,
  totals: ZERO,
  today: noDay(''),
  best: { greenDay: false, quietDay: false, dayTools: 0 },
  earned: [],
  days: 0,
});

const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

const isGreen = (d: Day) => d.testsPassed >= 5 && d.testsFailed === 0;
const isQuiet = (d: Day) => d.tools >= 50 && d.boss === 0;

function bestWith(best: Progress['best'], d: Day): Progress['best'] {
  return {
    greenDay: best.greenDay || isGreen(d),
    quietDay: best.quietDay || isQuiet(d),
    dayTools: Math.max(best.dayTools, d.tools),
  };
}

function step(p: Progress, e: RoomEvent): Progress {
  const key = dayKey(e.at);
  const rolled =
    p.today.key === key
      ? p
      : { ...p, best: bestWith(p.best, p.today), today: noDay(key), days: p.days + 1 };
  const t = rolled.totals;
  const d = rolled.today;
  const tool = e.kind === 'tool_start' ? 1 : 0;
  const hour = new Date(e.at).getHours();
  const pass = e.effect?.kind === 'tests_pass' ? 1 : 0;
  const fail = e.effect?.kind === 'tests_fail' ? 1 : 0;
  return {
    ...rolled,
    until: Math.max(rolled.until, e.at),
    totals: {
      tools: t.tools + tool,
      testsPassed: t.testsPassed + pass,
      testsFailed: t.testsFailed + fail,
      commits: t.commits + (e.effect?.kind === 'commit' ? 1 : 0),
      pushes: t.pushes + (e.effect?.kind === 'push' ? 1 : 0),
      subagents: t.subagents + (e.kind === 'subagent_start' ? 1 : 0),
      night: t.night + (tool && hour < 5 ? 1 : 0),
      early: t.early + (tool && hour >= 5 && hour < 8 ? 1 : 0),
    },
    today: {
      key,
      tools: d.tools + tool,
      boss: d.boss + (e.kind === 'needs_boss' ? 1 : 0),
      testsPassed: d.testsPassed + pass,
      testsFailed: d.testsFailed + fail,
    },
  };
}

/** Adds events newer than the last check (events must be sorted by time). */
export function advanceProgress(p: Progress, events: readonly RoomEvent[]): Progress {
  return events.filter((e) => e.at > p.until).reduce(step, p);
}

export type UnlockKind = 'rug' | 'plant' | 'desk';

export interface Achievement {
  readonly id: string;
  readonly title: string;
  readonly hint: string;
  readonly unlock: {
    readonly kind: UnlockKind;
    readonly item: string;
    readonly label: string;
  } | null;
  /** Progress toward it, 0..1 (1 means earned). */
  readonly progress: (p: Progress) => number;
}

const ratio = (n: number, of: number) => Math.min(1, n / of);
const day = (p: Progress) => bestWith(p.best, p.today);

export const ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: 'open',
    title: 'Open for business',
    hint: 'Your first tool call',
    unlock: null,
    progress: (p) => ratio(p.totals.tools, 1),
  },
  {
    id: 'test-machine',
    title: 'Test machine',
    hint: '100 passing test runs',
    unlock: { kind: 'plant', item: 'monstera', label: 'Monstera plant' },
    progress: (p) => ratio(p.totals.testsPassed, 100),
  },
  {
    id: 'ship-it',
    title: 'Ship it',
    hint: '50 commits',
    unlock: { kind: 'plant', item: 'cactus', label: 'Cactus' },
    progress: (p) => ratio(p.totals.commits, 50),
  },
  {
    id: 'rocket',
    title: 'Rocket scientist',
    hint: '10 pushes',
    unlock: { kind: 'desk', item: 'figurine', label: 'Desk figurine' },
    progress: (p) => ratio(p.totals.pushes, 10),
  },
  {
    id: 'night-owl',
    title: 'Night owl',
    hint: 'Work between midnight and 5 am',
    unlock: { kind: 'rug', item: 'navy', label: 'Navy rug' },
    progress: (p) => ratio(p.totals.night, 1),
  },
  {
    id: 'early-bird',
    title: 'Early bird',
    hint: 'Work between 5 and 8 am',
    unlock: { kind: 'rug', item: 'terracotta', label: 'Terracotta rug' },
    progress: (p) => ratio(p.totals.early, 1),
  },
  {
    id: 'green-day',
    title: 'Green day',
    hint: '5 passing test runs and none failing in a day',
    unlock: { kind: 'rug', item: 'sage', label: 'Sage rug' },
    progress: (p) =>
      day(p).greenDay ? 1 : p.today.testsFailed > 0 ? 0 : Math.min(0.99, p.today.testsPassed / 5),
  },
  {
    id: 'trusted-team',
    title: 'Trusted team',
    hint: 'A day with 50 tool calls and no boss visits',
    unlock: { kind: 'plant', item: 'fern', label: 'Fern' },
    progress: (p) => (day(p).quietDay ? 1 : 0),
  },
  {
    id: 'team-lead',
    title: 'Team lead',
    hint: '10 subagents',
    unlock: { kind: 'desk', item: 'photo', label: 'Desk photo' },
    progress: (p) => ratio(p.totals.subagents, 10),
  },
  {
    id: 'marathon',
    title: 'Marathon',
    hint: '500 tool calls in one day',
    unlock: null,
    progress: (p) => ratio(day(p).dayTools, 500),
  },
];

/** Achievements met now that were not earned before (each is reported once). */
export function newlyEarned(prev: Progress, next: Progress): Achievement[] {
  const had = new Set([...prev.earned, ...next.earned]);
  return ACHIEVEMENTS.filter((a) => !had.has(a.id) && a.progress(next) >= 1);
}

/** Office items anyone can pick; everything else comes from an achievement. */
const FREE: Readonly<Record<UnlockKind, readonly string[]>> = {
  rug: ['plum'],
  plant: ['default'],
  desk: ['default', 'mug', 'plant'],
};

export function isUnlocked(kind: UnlockKind, item: string, earned: readonly string[]): boolean {
  if (FREE[kind].includes(item)) return true;
  return ACHIEVEMENTS.some(
    (a) => a.unlock?.kind === kind && a.unlock.item === item && earned.includes(a.id),
  );
}

/** The achievement that unlocks an item (for "unlock with …" hints), if any. */
export const unlockFor = (kind: UnlockKind, item: string): Achievement | undefined =>
  ACHIEVEMENTS.find((a) => a.unlock?.kind === kind && a.unlock.item === item);

const n = z.number().int().nonnegative().catch(0);
const ProgressSchema = z.object({
  until: n,
  totals: z.object({
    tools: n,
    testsPassed: n,
    testsFailed: n,
    commits: n,
    pushes: n,
    subagents: n,
    night: n,
    early: n,
  }),
  today: z.object({
    key: z.string().max(20),
    tools: n,
    boss: n,
    testsPassed: n,
    testsFailed: n,
  }),
  best: z.object({ greenDay: z.boolean(), quietDay: z.boolean(), dayTools: n }),
  earned: z.array(z.string().max(40)).max(100),
  days: n,
});

/** Progress saved in the browser; anything unreadable starts over (never throws). */
export function parseProgress(raw: string | null): Progress {
  if (raw === null) return emptyProgress();
  try {
    const parsed = ProgressSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : emptyProgress();
  } catch {
    return emptyProgress();
  }
}
