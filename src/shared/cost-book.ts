/**
 * Cost book: estimated spend per project per local day, kept on this computer so weekly
 * insights can say what each project cost. Agent usage is a running session total, so the
 * book remembers each agent's last total and adds only what grew since. Pure and immutable.
 */
import { z } from 'zod';

/** How many agents the book remembers at once (the oldest are dropped first). */
export const MAX_BOOK_AGENTS = 2_000;
/** How many days of spend the book keeps. */
export const MAX_BOOK_DAYS = 31;
const MAX_PROJECTS_PER_DAY = 200;

export interface BookAgent {
  readonly project: string;
  /** The agent's session total last time it was seen (USD). */
  readonly last: number;
  /** Local day it was last seen, e.g. "2026-11-28". */
  readonly day: string;
}

export interface CostBook {
  readonly agents: Readonly<Record<string, BookAgent>>;
  /** USD per project, per local day. */
  readonly days: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

export interface AgentCost {
  readonly id: string;
  readonly project: string;
  readonly usd: number;
}

export const emptyBook = (): CostBook => ({ agents: {}, days: {} });

const Usd = z.number().finite().nonnegative();
const DayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const BookSchema = z.object({
  agents: z.record(
    z.string().max(500),
    z.object({ project: z.string().max(500), last: Usd, day: DayKey }),
  ),
  days: z.record(DayKey, z.record(z.string().max(500), Usd)),
});

/** Validates a book read back from disk; anything odd starts a fresh one. */
export function parseBook(raw: unknown): CostBook {
  const r = BookSchema.safeParse(raw);
  return r.success ? r.data : emptyBook();
}

/** What an agent spent since last seen. A total that went down means a fresh session. */
function grew(prev: BookAgent | undefined, usd: number): number {
  if (!prev) return usd;
  return usd < prev.last ? usd : usd - prev.last;
}

function keepNewest<T>(rec: Readonly<Record<string, T>>, max: number): Record<string, T> {
  const entries = Object.entries(rec);
  return Object.fromEntries(entries.slice(Math.max(0, entries.length - max)));
}

/** Adds what each agent spent since last seen to `day`. Returns the same book when nothing grew. */
export function recordSpend(book: CostBook, day: string, costs: readonly AgentCost[]): CostBook {
  const valid = costs.filter((c) => Number.isFinite(c.usd) && c.usd >= 0 && c.project);
  const changed = valid.filter((c) => book.agents[c.id]?.last !== c.usd);
  if (changed.length === 0) return book;
  const spentToday = { ...(book.days[day] ?? {}) };
  for (const c of changed) {
    const add = grew(book.agents[c.id], c.usd);
    if (add > 0) spentToday[c.project] = (spentToday[c.project] ?? 0) + add;
  }
  const others = Object.fromEntries(
    Object.entries(book.agents).filter(([id]) => !changed.some((c) => c.id === id)),
  );
  const fresh = Object.fromEntries(
    changed.map((c) => [c.id, { project: c.project, last: c.usd, day }]),
  );
  return {
    agents: keepNewest({ ...others, ...fresh }, MAX_BOOK_AGENTS),
    days: { ...book.days, [day]: keepNewest(spentToday, MAX_PROJECTS_PER_DAY) },
  };
}

/** Drops days (and agents last seen) before `oldestDay`. Day keys sort as text. */
export function pruneBook(book: CostBook, oldestDay: string): CostBook {
  const days = Object.fromEntries(
    Object.entries(book.days)
      .filter(([d]) => d >= oldestDay)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  const agents = Object.fromEntries(
    Object.entries(book.agents).filter(([, a]) => a.day >= oldestDay),
  );
  return { agents, days: keepNewest(days, MAX_BOOK_DAYS) };
}

/** USD per project over the given days. */
export function spendOn(book: CostBook, days: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of days)
    for (const [project, usd] of Object.entries(book.days[d] ?? {}))
      out[project] = (out[project] ?? 0) + usd;
  return out;
}

/** Whether the book has any spend on the given days. */
export const hasSpend = (book: CostBook, days: readonly string[]): boolean =>
  days.some((d) => book.days[d] !== undefined);
