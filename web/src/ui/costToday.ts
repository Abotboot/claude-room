import {
  costsOf,
  dayKey,
  emptyLedger,
  parseLedger,
  recordCosts,
  todayTotal,
  type CostLedger,
} from '../../../src/shared/cost-ledger';
import type { RoomState } from '../../../src/shared/state';

const KEY = 'claude-room.cost-today';

function load(day: string): CostLedger {
  try {
    const raw = localStorage.getItem(KEY);
    return (raw ? parseLedger(JSON.parse(raw)) : null) ?? emptyLedger(day);
  } catch {
    return emptyLedger(day);
  }
}

function save(ledger: CostLedger): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ledger));
  } catch {
    // Keeping the total across reloads is a convenience; the page works without it.
  }
}

const SAVE_EVERY_MS = 5_000;

/**
 * Tracks this browser's estimate of today's spend from live room states.
 * Kept in localStorage so a reload doesn't reset the day's total.
 */
export class CostToday {
  private ledger: CostLedger;

  constructor(private readonly now: () => number = Date.now) {
    this.ledger = load(dayKey(now()));
  }

  private saveTimer = 0;

  /** Busy rooms change costs on every event: write to storage at most every few seconds. */
  private saveSoon(): void {
    if (this.saveTimer) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = 0;
      save(this.ledger);
    }, SAVE_EVERY_MS);
  }

  /** Write now (the page is going away). */
  flush(): void {
    if (!this.saveTimer) return;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    save(this.ledger);
  }

  /** Record a live state and return today's total in USD. */
  update(state: RoomState): number {
    const next = recordCosts(this.ledger, dayKey(this.now()), costsOf(state));
    if (next !== this.ledger) {
      this.ledger = next;
      this.saveSoon();
    }
    return todayTotal(next);
  }
}
