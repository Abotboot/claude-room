/** The end-of-day "office report" card: pure content, drawn by reportImage.ts. */
import { formatWait, type DayStats } from '../../../src/shared/day-stats';
import { formatUsd } from '../../../src/shared/pricing';

export interface ReportCard {
  readonly title: string;
  readonly date: string;
  readonly tiles: readonly { readonly value: string; readonly label: string }[];
  readonly busiest: string;
  /** Tool calls per hour, scaled 0..1 to the busiest hour. */
  readonly bars: readonly number[];
}

const DATE = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** `privacy` hides the busiest agent's name (it is a project folder name). */
export function reportCard(
  s: DayStats,
  cost: number | null,
  day: Date,
  privacy = false,
): ReportCard {
  const ran = s.tests.pass + s.tests.fail;
  const peak = Math.max(0, ...s.hourly);
  return {
    title: 'Office report',
    date: DATE.format(day),
    tiles: [
      { value: String(s.filesChanged), label: 'files changed' },
      { value: ran === 0 ? '–' : `${s.tests.pass}/${ran}`, label: 'tests passed' },
      { value: String(s.commits), label: 'commits' },
      { value: cost === null ? '–' : formatUsd(cost), label: 'est. cost' },
      { value: String(s.boss.visits), label: 'boss visits' },
      { value: formatWait(s.boss.avgWaitMs), label: 'avg wait' },
    ],
    busiest: s.busiest
      ? `Busiest: ${privacy ? 'an agent' : s.busiest.name} · ${s.busiest.tools} tool calls`
      : 'A quiet day in the office.',
    bars: s.hourly.map((n) => (peak === 0 ? 0 : n / peak)),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

export const reportFileName = (d: Date): string =>
  `claude-room-report-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.png`;
