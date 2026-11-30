/**
 * Words for the "This week" view: checks the server's answer and turns numbers into short,
 * plain lines. Pure; the dialog in web/src/stats/InsightsPanel.ts only lays them out.
 */
import { z } from 'zod';
import type { Insights, WeekTotals } from './insights';
import { formatUsd } from './pricing';

const Count = z.number().int().nonnegative();
const Num = z.number().finite().nonnegative();
const Text = z.string().max(500);

const TotalsSchema = z.object({
  events: Count,
  activeHours: Num,
  sessions: Count,
  agents: Count,
  tasksDone: Count,
  failures: Count,
  prsMerged: Count.nullable(),
  costUsd: Num.nullable(),
});

const InsightsSchema = z.object({
  days: z.number().int().min(1).max(31),
  from: Num,
  to: Num,
  daily: z.array(z.object({ day: Text, start: Num, hours: Num })).max(31),
  week: TotalsSchema,
  before: TotalsSchema.nullable(),
  costByProject: z.array(z.object({ project: Text, usd: Num })).max(20),
  failing: z.array(z.object({ text: Text, count: Count })).max(20),
  busiestHour: z.object({ hour: z.number().int().min(0).max(23), calls: Count }).nullable(),
  github: z.boolean(),
  partial: z.boolean(),
});

/** The server's answer, or null when it does not look right. */
export function parseInsights(raw: unknown): Insights | null {
  const r = InsightsSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export interface InsightTile {
  readonly value: string;
  readonly label: string;
  /** "+3 on last week", or null when there is nothing to compare with. */
  readonly change: string | null;
  /** Whether more is good news (failures are the other way round). */
  readonly upIsGood: boolean;
  readonly delta: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Short hours: 0, 0.5 h, 12 h. */
export const hoursText = (h: number): string => (h <= 0 ? '0' : `${round1(h)} h`);

/** "+3 on last week" / "−2 on last week" / "same as last week". */
export function changeText(now: number, before: number, unit = ''): string {
  const d = round1(now - before);
  if (d === 0) return 'same as last week';
  const sign = d > 0 ? '+' : '−';
  return `${sign}${Math.abs(d)}${unit} on last week`;
}

/** "3pm" style label for an hour of the day, with the next hour: "3–4pm". */
export function hourText(hour: number): string {
  const name = (h: number) => {
    const n = h % 12 === 0 ? 12 : h % 12;
    return { n, half: h < 12 || h === 24 ? 'am' : 'pm' };
  };
  const a = name(hour);
  const b = name(hour + 1);
  return a.half === b.half ? `${a.n}–${b.n}${b.half}` : `${a.n}${a.half}–${b.n}${b.half}`;
}

function tile(
  value: string,
  label: string,
  now: number,
  before: number | null,
  upIsGood = true,
  unit = '',
): InsightTile {
  return {
    value,
    label,
    change: before === null ? null : changeText(now, before, unit),
    upIsGood,
    delta: before === null ? 0 : round1(now - before),
  };
}

/** The tiles at the top, each with its change on the days before. */
export function insightTiles(ins: Insights): InsightTile[] {
  const w = ins.week;
  const b: WeekTotals | null = ins.before;
  const tiles = [
    tile(
      hoursText(w.activeHours),
      'active hours',
      w.activeHours,
      b?.activeHours ?? null,
      true,
      ' h',
    ),
    tile(String(w.sessions), 'sessions', w.sessions, b?.sessions ?? null),
    tile(String(w.agents), 'agents and helpers', w.agents, b?.agents ?? null),
    tile(String(w.tasksDone), 'tasks done', w.tasksDone, b?.tasksDone ?? null),
    tile(String(w.failures), 'failed steps', w.failures, b?.failures ?? null, false),
  ];
  const cost =
    w.costUsd === null
      ? []
      : [
          {
            ...tile(formatUsd(w.costUsd), 'est. cost', w.costUsd, b ? (b.costUsd ?? 0) : null),
            change: b ? `was ${formatUsd(b.costUsd ?? 0)}` : null,
            upIsGood: false,
          },
        ];
  const prs =
    w.prsMerged === null
      ? []
      : [tile(String(w.prsMerged), 'PRs merged', w.prsMerged, b?.prsMerged ?? null)];
  return [...tiles, ...cost, ...prs];
}

/** A friendly note for an empty or short history, or null when there is enough to show. */
export function insightsNote(ins: Insights): string | null {
  const span = ins.days === 7 ? 'this week' : `the last ${ins.days} days`;
  if (ins.week.events === 0) return `Nothing yet ${span}. Work with Claude Code and check back.`;
  if (ins.before === null)
    return 'This is your first week here, so there is nothing to compare yet.';
  return null;
}

/** "Busiest hour: 3–4pm (42 tool calls)". */
export function busiestText(ins: Insights): string | null {
  const b = ins.busiestHour;
  if (!b) return null;
  return `Busiest hour: ${hourText(b.hour)} (${b.calls} tool call${b.calls === 1 ? '' : 's'})`;
}

/** Bar height as a share of the busiest day, 0 to 1 (a day with any work shows a sliver). */
export function barShare(hours: number, max: number): number {
  if (hours <= 0 || max <= 0) return 0;
  return Math.max(0.06, Math.min(1, hours / max));
}
