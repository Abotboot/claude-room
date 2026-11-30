/** The office level's per-browser bits: "Everything unlocked" and the last level celebrated. */

const UNLOCK_KEY = 'claude-room.unlock-all';
const SEEN_KEY = 'claude-room.level-seen';

export function loadUnlockAll(): boolean {
  try {
    return localStorage.getItem(UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveUnlockAll(on: boolean): void {
  try {
    localStorage.setItem(UNLOCK_KEY, on ? '1' : '0');
  } catch {
    // Not remembered in a private window.
  }
}

/** The level this browser last saw, or null the first time. */
export function loadSeenLevel(): number | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const n = raw === null ? NaN : Number(raw);
    return Number.isInteger(n) && n >= 1 ? n : null;
  } catch {
    return null;
  }
}

export function saveSeenLevel(level: number): void {
  try {
    localStorage.setItem(SEEN_KEY, String(level));
  } catch {
    // Not remembered: the next level up still shows, just without the memory of this one.
  }
}

/** Written once the levels exist in this browser, so the step below runs only once. */
const SINCE_KEY = 'claude-room.levels-since';
/** Keys only a browser that used the office before levels can have. */
const OLD_KEYS = ['claude-room.world', 'claude-room.welcomed'] as const;

/**
 * Whether this browser used the office before levels: no level seen and no marker yet, but a
 * world picked or the welcome closed. Pure over `get` (localStorage.getItem).
 */
export function predatesLevels(get: (key: string) => string | null): boolean {
  if (get(SINCE_KEY) !== null || get(SEEN_KEY) !== null) return false;
  return OLD_KEYS.some((k) => get(k) !== null);
}

/**
 * Runs once per browser, before anything is written: true for a browser that used the office
 * before levels, so it keeps every desk and world it had. New browsers start in the garage.
 */
export function migrateToLevels(): boolean {
  try {
    const old = predatesLevels((k) => localStorage.getItem(k));
    localStorage.setItem(SINCE_KEY, '1');
    return old;
  } catch {
    return false;
  }
}
