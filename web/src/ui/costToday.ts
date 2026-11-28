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

/**
 * Tracks this browser's estimate of today's spend from live room states.
 * Kept in localStorage so a reload doesn't reset the day's total.
 */
export class CostToday {
  private ledger: CostLedger;

  constructor(private readonly now: () => number = Date.now) {
    this.ledger = load(dayKey(now()));
  }

  /** Record a live state and return today's total in USD. */
  update(state: RoomState): number {
    const next = recordCosts(this.ledger, dayKey(this.now()), costsOf(state));
    if (next !== this.ledger) {
      this.ledger = next;
      save(next);
    }
    return todayTotal(next);
  }
}
