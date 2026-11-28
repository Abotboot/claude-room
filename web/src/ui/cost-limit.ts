/** Daily cost limit: pure parts (parsing the input, deciding when to warn). */

/** A positive dollar amount, or null for "no limit". */
export function parseLimit(raw: string | null): number | null {
  if (raw === null) return null;
  const n = Number(raw.trim().replace(/^\$/, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** `over` colours the cost chip; `warn` shows the one toast for that day. */
export function costAlert(
  cost: number | null,
  limit: number | null,
  warnedDay: string | null,
  today: string,
): { over: boolean; warn: boolean } {
  const over = cost !== null && limit !== null && cost > limit;
  return { over, warn: over && warnedDay !== today };
}
