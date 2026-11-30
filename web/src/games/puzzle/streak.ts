/**
 * The daily puzzle streak: right answers on days in a row, kept in this browser only. The
 * rules are pure; reading and writing localStorage never throws (private windows, blocked
 * storage just mean no streak).
 */

export interface Streak {
  /** Right answers on days in a row, up to `last`. */
  readonly count: number;
  readonly best: number;
  /** Local day number of the last answer counted (-1 before any). */
  readonly last: number;
}

export const STREAK_KEY = 'claude-room:puzzle-streak';

export const emptyStreak = (): Streak => ({ count: 0, best: 0, last: -1 });

/**
 * One day's answer. Right on the day after the last one adds to the streak, right after a gap
 * starts again at 1, wrong ends it. The same day twice changes nothing (every tab can call it).
 */
export function recordAnswer(s: Streak, day: number, correct: boolean): Streak {
  if (day <= s.last) return s;
  const count = correct ? (s.last === day - 1 ? s.count + 1 : 1) : 0;
  return { count, best: Math.max(s.best, count), last: day };
}

/** The streak as it stands today: a day missed (yesterday not answered) ends it. */
export const currentStreak = (s: Streak, today: number): number =>
  s.last >= today - 1 ? s.count : 0;

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

/** A saved streak, or an empty one when there is none or it is not readable. */
export function parseStreak(raw: string | null): Streak {
  if (!raw) return emptyStreak();
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof Streak, unknown>>;
    if (!isCount(v.count) || !isCount(v.best) || !Number.isInteger(v.last)) return emptyStreak();
    return { count: v.count, best: Math.max(v.best, v.count), last: v.last as number };
  } catch {
    return emptyStreak();
  }
}

export function loadStreak(): Streak {
  try {
    return parseStreak(localStorage.getItem(STREAK_KEY));
  } catch {
    return emptyStreak();
  }
}

export function saveStreak(s: Streak): void {
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify(s));
  } catch {
    // Storage is off: the streak lasts only as long as this page.
  }
}
