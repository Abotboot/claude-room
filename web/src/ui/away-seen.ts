/**
 * When you last looked at the office, per browser: the time, what was spent today by then and
 * the pull requests on the GitHub card. Kept in localStorage when the browser allows it.
 */
import { z } from 'zod';
import { parsePrSnapshot, type PrSnapshot } from '../../../src/shared/away-github';

const SEEN_KEY = 'claude-room.last-seen';

export interface LastSeen {
  readonly at: number;
  /** The local day `cost` belongs to (YYYY-MM-DD). */
  readonly day: string;
  /** What was spent today when you last looked (null when not known). */
  readonly cost: number | null;
  readonly prs: PrSnapshot | null;
}

const SeenSchema = z.object({
  at: z.number().int().nonnegative(),
  day: z.string().max(20),
  cost: z.number().nonnegative().finite().nullable(),
  prs: z.unknown(),
});

/** Parses a stored record; anything odd counts as never seen. */
export function parseLastSeen(raw: string | null): LastSeen | null {
  if (raw === null) return null;
  try {
    const r = SeenSchema.safeParse(JSON.parse(raw));
    if (!r.success) return null;
    return { ...r.data, prs: parsePrSnapshot(r.data.prs) };
  } catch {
    return null;
  }
}

export function loadLastSeen(): LastSeen | null {
  try {
    return parseLastSeen(localStorage.getItem(SEEN_KEY));
  } catch {
    return null;
  }
}

export function saveLastSeen(seen: LastSeen): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Not remembered in a private window: the card just will not show next time.
  }
}

/**
 * What was spent while away: today's total minus what it was when you left, or today's
 * total when you left on an earlier day.
 */
export function spentSince(seen: LastSeen, day: string, costToday: number | null): number | null {
  if (costToday === null) return null;
  if (seen.day !== day || seen.cost === null) return seen.day === day ? null : costToday;
  return Math.max(0, costToday - seen.cost);
}
