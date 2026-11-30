/**
 * Worlds this browser has already picked. Once picked, a world stays open whatever the office
 * level, so switching away never locks it again. Remembered per browser.
 */
const KEY = 'claude-room.worlds-kept';
/** More than every world there will ever be: a bad entry can never grow without limit. */
const MAX_KEPT = 64;
const ID = /^[a-z0-9-]{1,40}$/;

/** The kept ids in a stored value; anything malformed is dropped. Pure. */
export function parseKept(raw: string | null): string[] {
  if (raw === null) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const ids = value.filter((v): v is string => typeof v === 'string' && ID.test(v));
    return [...new Set(ids)].slice(0, MAX_KEPT);
  } catch {
    return [];
  }
}

/** The kept worlds plus these ids, in order, without repeats or blanks. Pure. */
export const withKept = (kept: readonly string[], ids: readonly (string | null)[]): string[] =>
  [...new Set([...kept, ...ids.filter((id): id is string => id !== null && ID.test(id))])].slice(
    0,
    MAX_KEPT,
  );

export function loadKept(): ReadonlySet<string> {
  try {
    return new Set(parseKept(localStorage.getItem(KEY)));
  } catch {
    return new Set();
  }
}

/** Keeps these worlds open from now on. */
export function keepWorlds(ids: readonly (string | null)[]): void {
  try {
    const next = withKept(parseKept(localStorage.getItem(KEY)), ids);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private window: the world still stays open while it is the one on screen.
  }
}
