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
