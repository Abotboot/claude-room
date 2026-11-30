/**
 * The morning paper: when work starts again after a quiet night, a short paper about the last
 * working day lands on the boss desk. Written from the real event history. Pure.
 */
import { MERGE_PR } from './celebrations';
import { dayStats, startOfDay } from './day-stats';
import type { RoomEvent } from './events';
import type { Paper } from './newspaper';

const DAY_MS = 24 * 60 * 60_000;

/** Which days the morning paper covers. */
export interface MorningEdition {
  /** Local day of the morning, YYYY-MM-DD: one paper per day. */
  readonly day: string;
  /** Start of the last working day (local midnight). */
  readonly from: number;
  /** Today's local midnight: the paper covers up to here. */
  readonly to: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (t: number): string => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * The edition for a morning at `at`, after a quiet spell that began at `lastBefore`. Work that
 * ran past midnight still counts as the day before.
 */
export function morningEdition(at: number, lastBefore: number): MorningEdition {
  const to = startOfDay(at);
  return { day: keyOf(at), from: startOfDay(Math.min(lastBefore, to - 1)), to };
}

/** True when the edition covers exactly the calendar day before the morning. */
export const coversYesterday = (e: MorningEdition): boolean =>
  startOfDay(e.to - DAY_MS / 2) === e.from;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const prsMerged = (events: readonly RoomEvent[]): number =>
  events.filter((e) => e.effect?.kind === 'party' && e.effect.label === MERGE_PR).length;

function dateline(e: MorningEdition): string {
  if (coversYesterday(e)) return 'Yesterday';
  const since = new Date(e.from).toLocaleDateString(undefined, { weekday: 'long' });
  return `Since ${since}`;
}

/** `hideNames`: privacy mode, so no agent names in print. */
export function morningPaper(
  events: readonly RoomEvent[],
  edition: MorningEdition,
  hideNames = false,
): Paper {
  const inside = events.filter((e) => e.at >= edition.from && e.at < edition.to);
  const title = 'The Morning Paper';
  const when = dateline(edition);
  if (inside.length === 0)
    return { title, dateline: when, headline: 'Good morning', stories: ['Nothing happened.'] };
  const s = dayStats(inside);
  const merged = prsMerged(inside);
  const headline =
    merged > 0
      ? `${plural(merged, 'pull request')} merged`
      : s.commits >= 5
        ? `${s.commits} commits shipped`
        : s.tests.pass > 0 && s.tests.fail === 0
          ? 'All tests green'
          : 'Good morning';
  const stories = [
    s.busiest
      ? `Hardest worker: ${hideNames ? 'a busy worker' : s.busiest.name}, with ${plural(s.busiest.tools, 'tool call')}.`
      : null,
    `${plural(s.commits, 'commit')} and ${plural(s.filesChanged, 'file')} changed.`,
    s.tests.pass + s.tests.fail > 0
      ? `${plural(s.tests.pass, 'passing test run')} and ${plural(s.tests.fail, 'failing one')}.`
      : null,
    s.workflows.runs > 0 ? `${plural(s.workflows.runs, 'big helper run')}.` : null,
    s.boss.visits > 0 ? `${plural(s.boss.visits, 'visit')} to the boss desk.` : null,
  ].filter((x): x is string => x !== null);
  return { title, dateline: when, headline, stories };
}
