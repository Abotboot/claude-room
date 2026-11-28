import {
  advanceProgress,
  newlyEarned,
  parseProgress,
  type Progress,
} from '../../../src/shared/achievements';
import { loadHistory } from '../replay/history';

const KEY = 'claude-room.progress';
const CHECK_MS = 5 * 60_000;
/** How far back the very first check looks (later checks only add newer events). */
const FIRST_LOOK_MS = 14 * 24 * 60 * 60_000;
/** The first check waits a little, so it never competes with the page starting up. */
const FIRST_CHECK_DELAY_MS = 10_000;

const read = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const write = (p: Progress): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Not remembered in a private window; progress restarts next visit.
  }
};

/**
 * Keeps achievement progress in this browser, adding new stored events every few minutes.
 * Earned achievements are announced once and never taken away.
 */
export class AchievementTracker {
  private state: Progress = parseProgress(read());
  private readonly listeners: ((p: Progress) => void)[] = [];
  private busy = false;

  constructor(private readonly announce: (text: string) => void) {
    setTimeout(() => void this.check(), FIRST_CHECK_DELAY_MS);
    setInterval(() => void this.check(), CHECK_MS);
  }

  get progress(): Progress {
    return this.state;
  }

  onChange(f: (p: Progress) => void): void {
    this.listeners.push(f);
    f(this.state);
  }

  async check(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = Date.now();
      const from = Math.max(this.state.until, now - FIRST_LOOK_MS);
      const next = advanceProgress(this.state, await loadHistory(from, now));
      const fresh = newlyEarned(this.state, next);
      this.state = { ...next, earned: [...next.earned, ...fresh.map((a) => a.id)] };
      write(this.state);
      for (const a of fresh)
        this.announce(
          `Achievement: ${a.title}${a.unlock ? ` · unlocked the ${a.unlock.label.toLowerCase()}` : ''}`,
        );
      this.listeners.forEach((f) => f(this.state));
    } catch {
      // No history (demo, phone or history off): achievements just wait.
    } finally {
      this.busy = false;
    }
  }
}
