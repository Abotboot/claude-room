/** Employee of the month: the project that got the most work done in the last 30 days. Pure. */
export const MONTH_MS = 30 * 24 * 60 * 60_000;

/** Tool calls per project. */
export type ToolCounts = Readonly<Record<string, number>>;

/** The project with the most tool calls; a tie goes to the name first in order (stable). */
export function topProject(counts: ToolCounts): string | null {
  let best: [string, number] | null = null;
  for (const [project, n] of Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)))
    if (n > 0 && (!best || n > best[1])) best = [project, n];
  return best?.[0] ?? null;
}
