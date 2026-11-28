/**
 * Pure, immutable "spent today" ledger. Agent usage is a running session total, so the
 * ledger remembers each agent's total at the start of the day (base) and the latest
 * total (last); today's spend is the difference. Agents that leave keep their spend.
 */
import { z } from 'zod';
import { costUsd } from './pricing';
import type { RoomState } from './state';

export const MAX_LEDGER_AGENTS = 500;

export interface LedgerEntry {
  /** Session cost already counted before today (or before a restart from zero). */
  readonly base: number;
  readonly last: number;
  /** Spend from earlier runs of this id today (a session whose cost started over). */
  readonly carried: number;
}

export interface CostLedger {
  readonly day: string;
  /** Today's spend of agents dropped to keep the ledger small. */
  readonly retired: number;
  readonly agents: Readonly<Record<string, LedgerEntry>>;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar day, e.g. "2026-11-28". */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const emptyLedger = (day: string): CostLedger => ({ day, retired: 0, agents: {} });

const spent = (e: LedgerEntry): number => e.carried + Math.max(0, e.last - e.base);

function rollOver(ledger: CostLedger, day: string): CostLedger {
  const agents = Object.fromEntries(
    Object.entries(ledger.agents).map(([id, e]) => [
      id,
      { base: e.last, last: e.last, carried: 0 },
    ]),
  );
  return { day, retired: 0, agents };
}

function nextEntry(prev: LedgerEntry | undefined, cost: number): LedgerEntry {
  if (!prev) return { base: 0, last: cost, carried: 0 };
  if (cost < prev.last) return { base: 0, last: cost, carried: spent(prev) };
  return { ...prev, last: cost };
}

function prune(ledger: CostLedger): CostLedger {
  const entries = Object.entries(ledger.agents);
  const extra = entries.length - MAX_LEDGER_AGENTS;
  if (extra <= 0) return ledger;
  const dropped = entries.slice(0, extra).reduce((sum, [, e]) => sum + spent(e), 0);
  return {
    ...ledger,
    retired: ledger.retired + dropped,
    agents: Object.fromEntries(entries.slice(extra)),
  };
}

const validCost = (n: number) => Number.isFinite(n) && n >= 0;

export function recordCosts(
  ledger: CostLedger,
  day: string,
  costs: Readonly<Record<string, number>>,
): CostLedger {
  const base = ledger.day === day ? ledger : rollOver(ledger, day);
  const updates = Object.entries(costs)
    .filter(([, c]) => validCost(c))
    .map(([id, c]) => [id, nextEntry(base.agents[id], c)] as const);
  if (updates.length === 0) return base;
  return prune({ ...base, agents: { ...base.agents, ...Object.fromEntries(updates) } });
}

export const todayTotal = (ledger: CostLedger): number =>
  Object.values(ledger.agents).reduce((sum, e) => sum + spent(e), ledger.retired);

/** Estimated session cost of every agent whose usage and model price are known. */
export function costsOf(state: RoomState): Record<string, number> {
  return Object.fromEntries(
    Object.values(state.agents).flatMap((a) => {
      const cost = costUsd(a.usage, a.model);
      return cost === null ? [] : [[a.id, cost]];
    }),
  );
}

const money = z.number().finite().min(0);
const LedgerSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  retired: money,
  agents: z.record(z.string().max(500), z.object({ base: money, last: money, carried: money })),
});

/** Validate a stored ledger (browser storage is untrusted); null when it doesn't fit. */
export function parseLedger(raw: unknown): CostLedger | null {
  const parsed = LedgerSchema.safeParse(raw);
  if (!parsed.success) return null;
  return Object.keys(parsed.data.agents).length > MAX_LEDGER_AGENTS ? null : parsed.data;
}
