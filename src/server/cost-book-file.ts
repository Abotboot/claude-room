/**
 * Keeps the cost book (see shared/cost-book.ts) up to date from the live office and saves it
 * to a private file now and then, so weekly insights can show what each project cost.
 */
import { readFileSync } from 'node:fs';
import { dayKey } from '../shared/cost-ledger';
import {
  emptyBook,
  parseBook,
  pruneBook,
  recordSpend,
  type AgentCost,
  type CostBook,
} from '../shared/cost-book';
import { costUsd } from '../shared/pricing';
import type { RoomState } from '../shared/state';
import { replacePrivateFile } from './audit';

/** Saves at most this often while spend keeps growing. */
export const BOOK_SAVE_MS = 30_000;
const KEEP_DAYS = 31;
const DAY_MS = 24 * 60 * 60_000;

export interface CostRecorder {
  /** Notes what every agent in the office has spent so far. */
  record(state: RoomState): void;
  book(): CostBook;
  /** Saves pending changes once a while has passed since the last save (the server's tick). */
  tick(): void;
  /** Writes pending changes now (on close). */
  flush(): void;
}

function loadBook(file: string | null): CostBook {
  if (!file) return emptyBook();
  try {
    return parseBook(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return emptyBook();
  }
}

/** Each agent's estimated session total, where usage and price are known. */
export function agentCosts(state: RoomState): AgentCost[] {
  return Object.values(state.agents).flatMap((a) => {
    const usd = costUsd(a.usage, a.model);
    return usd === null ? [] : [{ id: a.id, project: a.project, usd }];
  });
}

export function createCostRecorder(opts: {
  readonly file: string | null;
  readonly now: () => number;
}): CostRecorder {
  const now = opts.now;
  let book = pruneBook(loadBook(opts.file), dayKey(now() - KEEP_DAYS * DAY_MS));
  let dirty = false;
  let savedAt = 0;
  let warned = false;

  const save = () => {
    if (!opts.file || !dirty) return;
    try {
      replacePrivateFile(opts.file, JSON.stringify(book));
      dirty = false;
      savedAt = now();
    } catch (err) {
      // Insights lose a little spend; the live office keeps going. Warn once.
      if (!warned) process.emitWarning(`claude-room: cost book write failed: ${String(err)}`);
      warned = true;
    }
  };

  const saveSoon = () => {
    const t = now();
    if (!dirty || t - savedAt < BOOK_SAVE_MS) return;
    book = pruneBook(book, dayKey(t - KEEP_DAYS * DAY_MS));
    save();
  };

  return {
    record(state) {
      const t = now();
      const next = recordSpend(book, dayKey(t), agentCosts(state));
      if (next === book) return;
      book = next;
      dirty = true;
      saveSoon();
    },
    tick: saveSoon,
    book: () => book,
    flush: save,
  };
}
