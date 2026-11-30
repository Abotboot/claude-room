/**
 * Weekly insights: the last N days next to the N days before, counted from stored room
 * events. Pure. The server feeds events in chunks (a day at a time) so a busy week never
 * has to sit in memory at once; see server/insights-api.ts.
 */
import { MERGE_PR } from './celebrations';
import type { RoomEvent } from './events';
import { truncate } from './labels';
import { applyTodoChange, newlyDone, type Todo } from './todos';

/** Activity is counted in quarter hours: one event in a slot makes it an active slot. */
export const SLOT_MS = 15 * 60_000;
/** How many projects and failing commands the view lists. */
export const INSIGHTS_TOP = 5;
const COMMAND_MAX = 80;
const HOURS = 24;

export interface DayWindow {
  /** Local day, e.g. "2026-11-28". */
  readonly key: string;
  readonly start: number;
  /** Last millisecond of the day (inclusive). */
  readonly end: number;
}

/** The working state of one window (the week, or the week before). */
export interface WindowAcc {
  readonly events: number;
  readonly slots: ReadonlySet<number>;
  readonly sessions: ReadonlySet<string>;
  readonly agents: ReadonlySet<string>;
  readonly hourly: readonly number[];
  readonly failures: number;
  readonly failing: ReadonlyMap<string, number>;
  readonly merges: number;
  readonly tasksDone: number;
  /** Each agent's todo list so far, to tell when a task moves into Done. */
  readonly lists: ReadonlyMap<string, readonly Todo[]>;
}

export interface WeekTotals {
  readonly events: number;
  readonly activeHours: number;
  readonly sessions: number;
  readonly agents: number;
  readonly tasksDone: number;
  readonly failures: number;
  /** Pull requests merged with `gh pr merge` (null while GitHub is off). */
  readonly prsMerged: number | null;
  /** Estimated spend in USD (null when nothing was priced). */
  readonly costUsd: number | null;
}

export interface Insights {
  readonly days: number;
  readonly from: number;
  readonly to: number;
  /** Active hours per day, oldest first. */
  readonly daily: readonly {
    readonly day: string;
    readonly start: number;
    readonly hours: number;
  }[];
  readonly week: WeekTotals;
  /** The days before, or null when there is nothing to compare with yet. */
  readonly before: WeekTotals | null;
  readonly costByProject: readonly { readonly project: string; readonly usd: number }[];
  readonly failing: readonly { readonly text: string; readonly count: number }[];
  /** Local hour (0-23) with the most tool calls, or null. */
  readonly busiestHour: { readonly hour: number; readonly calls: number } | null;
  readonly github: boolean;
  /** Some day had more events than one read allows: counts are a floor. */
  readonly partial: boolean;
}

const DAY_MS = 24 * 60 * 60_000;
const pad = (n: number) => String(n).padStart(2, '0');

function localDay(ms: number): DayWindow {
  const d = new Date(ms);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return { key, start, end: next - 1 };
}

/**
 * The local days of both windows, oldest first: `before` is the `days` days ending the day
 * before `week` starts; `week` ends with today.
 */
export function insightWindows(
  now: number,
  days: number,
): { readonly before: DayWindow[]; readonly week: DayWindow[] } {
  const all: DayWindow[] = [];
  let day = localDay(now);
  for (let i = 0; i < days * 2; i++) {
    all.unshift(day);
    // Half a day back lands safely in the previous day, even across a clock change.
    day = localDay(day.start - DAY_MS / 2);
  }
  return { before: all.slice(0, days), week: all.slice(days) };
}

export const emptyWindow = (
  lists: ReadonlyMap<string, readonly Todo[]> = new Map(),
): WindowAcc => ({
  events: 0,
  slots: new Set(),
  sessions: new Set(),
  agents: new Set(),
  hourly: Array.from({ length: HOURS }, () => 0),
  failures: 0,
  failing: new Map(),
  merges: 0,
  tasksDone: 0,
  lists,
});

const agentKey = (e: RoomEvent): string =>
  e.agentId ? `${e.sessionId}:${e.agentId}` : e.sessionId;

/** A failed shell command as the view shows it: one short line, secrets hidden. */
export function commandText(e: RoomEvent): string | null {
  if (e.kind !== 'tool_fail' || e.activity?.kind !== 'terminal') return null;
  const first = e.activity.label.split(/\r?\n/).find((l) => l.trim() !== '');
  return first ? truncate(first.trim(), COMMAND_MAX) : null;
}

const isPrMerge = (e: RoomEvent): boolean =>
  e.effect?.kind === 'party' && e.effect.label === MERGE_PR;

/** Folds one chunk of events (sorted by time) into a window. Returns a new window. */
export function foldWindow(acc: WindowAcc, events: readonly RoomEvent[]): WindowAcc {
  const slots = new Set(acc.slots);
  const sessions = new Set(acc.sessions);
  const agents = new Set(acc.agents);
  const hourly = [...acc.hourly];
  const failing = new Map(acc.failing);
  const lists = new Map(acc.lists);
  let { failures, merges, tasksDone } = acc;
  for (const e of events) {
    slots.add(Math.floor(e.at / SLOT_MS));
    sessions.add(e.sessionId);
    agents.add(agentKey(e));
    if (e.kind === 'tool_start') {
      const h = new Date(e.at).getHours();
      hourly[h] = (hourly[h] ?? 0) + 1;
    }
    if (e.kind === 'tool_fail') failures++;
    const cmd = commandText(e);
    if (cmd) failing.set(cmd, (failing.get(cmd) ?? 0) + 1);
    if (isPrMerge(e)) merges++;
    if (e.todos) {
      const prev = lists.get(agentKey(e)) ?? [];
      const next = applyTodoChange(prev, e.todos);
      lists.set(agentKey(e), next);
      tasksDone += newlyDone(prev, next);
    }
  }
  const total = acc.events + events.length;
  return {
    events: total,
    slots,
    sessions,
    agents,
    hourly,
    failures,
    failing,
    merges,
    tasksDone,
    lists,
  };
}

const hoursOf = (slots: number): number => Math.round((slots * SLOT_MS * 10) / 3_600_000) / 10;

function activeHoursOn(acc: WindowAcc, day: DayWindow): number {
  let n = 0;
  for (const s of acc.slots) {
    const at = s * SLOT_MS;
    if (at + SLOT_MS > day.start && at <= day.end) n++;
  }
  return hoursOf(n);
}

const sum = (rec: Readonly<Record<string, number>> | null): number | null => {
  if (!rec) return null;
  const total = Object.values(rec).reduce((a, b) => a + b, 0);
  return total > 0 ? total : null;
};

function totals(
  acc: WindowAcc,
  cost: Readonly<Record<string, number>> | null,
  github: boolean,
): WeekTotals {
  return {
    events: acc.events,
    activeHours: hoursOf(acc.slots.size),
    sessions: acc.sessions.size,
    agents: acc.agents.size,
    tasksDone: acc.tasksDone,
    failures: acc.failures,
    prsMerged: github ? acc.merges : null,
    costUsd: sum(cost),
  };
}

function busiest(hourly: readonly number[]): Insights['busiestHour'] {
  const calls = Math.max(0, ...hourly);
  return calls > 0 ? { hour: hourly.indexOf(calls), calls } : null;
}

const top = <T>(list: readonly T[], by: (t: T) => number): T[] =>
  [...list].sort((a, b) => by(b) - by(a)).slice(0, INSIGHTS_TOP);

export interface InsightsInput {
  readonly days: number;
  readonly windows: { readonly before: readonly DayWindow[]; readonly week: readonly DayWindow[] };
  readonly week: WindowAcc;
  readonly before: WindowAcc;
  readonly costWeek: Readonly<Record<string, number>> | null;
  readonly costBefore: Readonly<Record<string, number>> | null;
  readonly github: boolean;
  readonly partial: boolean;
}

/** The finished view of both windows. */
export function buildInsights(input: InsightsInput): Insights {
  const { week, before, windows } = input;
  const first = windows.week[0];
  const last = windows.week[windows.week.length - 1];
  const costs = Object.entries(input.costWeek ?? {})
    .filter(([, usd]) => usd > 0)
    .map(([project, usd]) => ({ project, usd }));
  const failing = [...week.failing].map(([text, count]) => ({ text, count }));
  const hadBefore = before.events > 0 || sum(input.costBefore) !== null;
  return {
    days: input.days,
    from: first?.start ?? 0,
    to: last?.end ?? 0,
    daily: windows.week.map((d) => ({ day: d.key, start: d.start, hours: activeHoursOn(week, d) })),
    week: totals(week, input.costWeek, input.github),
    before: hadBefore ? totals(before, input.costBefore, input.github) : null,
    costByProject: top(costs, (c) => c.usd),
    failing: top(failing, (f) => f.count),
    busiestHour: busiest(week.hourly),
    github: input.github,
    partial: input.partial,
  };
}
