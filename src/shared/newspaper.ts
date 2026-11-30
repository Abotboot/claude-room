/**
 * "The Claude Room Times": a weekly paper about last week, written from the real event
 * history. A new edition every Monday. Pure.
 */
import { dayStats } from './day-stats';
import type { RoomEvent } from './events';
import { levelInfo, type LevelUp } from './levels';

export interface Week {
  readonly from: number;
  readonly to: number;
  /** The Monday the week starts, YYYY-MM-DD: one edition per week. */
  readonly edition: string;
}

export interface Paper {
  readonly title: string;
  readonly dateline: string;
  readonly headline: string;
  readonly stories: readonly string[];
}

const DAY_MS = 24 * 60 * 60_000;
const pad = (n: number) => String(n).padStart(2, '0');
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function mondayOf(t: number): Date {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  const back = (d.getDay() + 6) % 7; // days since Monday
  d.setDate(d.getDate() - back);
  return d;
}

/** The full week (Monday to Monday) before the current one. */
export function lastWeek(now: number): Week {
  const thisMonday = mondayOf(now);
  const start = new Date(thisMonday);
  start.setDate(start.getDate() - 7);
  return {
    from: start.getTime(),
    to: thisMonday.getTime(),
    edition: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`,
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function busiestDay(events: readonly RoomEvent[]): string | null {
  const counts = new Map<number, number>();
  for (const e of events) {
    if (e.kind !== 'tool_start') continue;
    const day = new Date(e.at).getDay();
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  let best: [number, number] | null = null;
  for (const [day, n] of counts) if (!best || n > best[1]) best = [day, n];
  return best ? (WEEKDAYS[best[0]] ?? null) : null;
}

export interface PaperOptions {
  /** Privacy mode: no project or agent names in print. */
  readonly hideNames?: boolean;
  /** When the office reached each level (from the office's own counts). */
  readonly levelUps?: readonly LevelUp[];
}

/** "The office grew to level 3: Small office." for the highest level reached that week. */
export function levelStory(levelUps: readonly LevelUp[], week: Week): string | null {
  const inWeek = levelUps.filter((u) => u.at >= week.from && u.at < week.to);
  if (inWeek.length === 0) return null;
  const top = inWeek.reduce((a, b) => (b.level > a.level ? b : a));
  return `The office grew to level ${top.level}: ${levelInfo(top.level).name}.`;
}

/** `catNapHours`: how long the office cat was around for a nap that week. */
export function newspaper(
  events: readonly RoomEvent[],
  week: Week,
  catNapHours: number,
  opts: PaperOptions = {},
): Paper {
  const inWeek = events.filter((e) => e.at >= week.from && e.at < week.to);
  const s = dayStats(inWeek);
  const dateline = `Week of ${new Date(week.from).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
  })}`;
  const title = 'The Claude Room Times';
  if (inWeek.length === 0)
    return {
      title,
      dateline,
      headline: 'A quiet week at the office',
      stories: [
        `Nobody came in last week. The office cat napped for ${plural(catNapHours, 'hour')} anyway.`,
      ],
    };
  const { pass, fail } = s.tests;
  const headline =
    s.commits >= 10
      ? `${s.commits} commits: a shipping week`
      : fail >= 3 && fail > pass
        ? 'A tough week for the tests'
        : pass >= 20 && fail === 0
          ? 'Not a single red test all week'
          : s.boss.visits >= 20
            ? 'The boss was popular this week'
            : `${plural(s.toolCalls, 'tool call')} and counting`;
  const day = busiestDay(inWeek);
  const stories = [
    levelStory(opts.levelUps ?? [], week),
    s.busiest
      ? `Employee of the week: ${opts.hideNames ? 'a busy worker' : s.busiest.name}, with ${plural(s.busiest.tools, 'tool call')}.`
      : null,
    `${plural(s.commits, 'commit')}, ${plural(s.pushes, 'push', 'pushes')} and ${plural(
      s.filesChanged,
      'file',
    )} changed.`,
    `${plural(pass, 'passing test run')} and ${plural(fail, 'failing one')}.`,
    `${plural(s.boss.visits, 'visit')} to the boss desk.`,
    s.workflows.runs > 0
      ? `${plural(s.workflows.runs, 'big helper run')}, with ${plural(s.workflows.helpers, 'helper')} in all.`
      : null,
    day ? `The busiest day was ${day}.` : null,
    `The office cat napped for ${plural(catNapHours, 'hour')}.`,
  ].filter((x): x is string => x !== null);
  return { title, dateline, headline, stories };
}

export const WEEK_MS = 7 * DAY_MS;
