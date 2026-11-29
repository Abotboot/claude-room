/** Employee of the month: the project that got the most work done in the last 30 days. Pure. */
import type { RoomEvent } from './events';

export const MONTH_MS = 30 * 24 * 60 * 60_000;

export function employeeOfTheMonth(events: readonly RoomEvent[], now: number): string | null {
  const counts = new Map<string, number>();
  for (const e of events) {
    if (e.kind !== 'tool_start' || e.at < now - MONTH_MS || e.at > now) continue;
    counts.set(e.project, (counts.get(e.project) ?? 0) + 1);
  }
  let best: [string, number] | null = null;
  for (const [project, n] of [...counts].sort(([a], [b]) => a.localeCompare(b)))
    if (!best || n > best[1]) best = [project, n];
  return best?.[0] ?? null;
}
