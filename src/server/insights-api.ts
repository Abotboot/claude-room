/**
 * GET /api/insights?days=7: the "This week" view, counted from the event store a day at a
 * time and cached for a minute. For the page on this computer only (never phones).
 */
import { z } from 'zod';
import type { ServerResponse } from 'node:http';
import { spendOn, type CostBook } from '../shared/cost-book';
import {
  buildInsights,
  emptyWindow,
  foldWindow,
  insightWindows,
  type DayWindow,
  type Insights,
  type WindowAcc,
} from '../shared/insights';
import { send } from './http';
import { readSpans, type EventRange, type EventStore } from './store/types';

export const DEFAULT_DAYS = 7;
/** Both windows must fit in the 30 days the store keeps. */
export const MAX_DAYS = 14;
/** Most events read for one day; a busier day marks the result partial. */
export const DAY_LIMIT = 50_000;
export const CACHE_MS = 60_000;

const QuerySchema = z.object({
  days: z
    .string()
    .max(3)
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(MAX_DAYS))
    .optional(),
});

export type InsightsQuery = { ok: true; days: number } | { ok: false; error: string };

/** Validates ?days= (1 to 14, default 7). */
export function parseInsightsQuery(params: URLSearchParams): InsightsQuery {
  const parsed = QuerySchema.safeParse({ days: params.get('days') ?? undefined });
  if (!parsed.success)
    return { ok: false, error: `days must be a whole number from 1 to ${MAX_DAYS}` };
  return { ok: true, days: parsed.data.days ?? DEFAULT_DAYS };
}

interface Folded {
  readonly acc: WindowAcc;
  readonly partial: boolean;
}

function foldDays(days: readonly EventRange[], start: WindowAcc): Folded {
  return days.reduce<Folded>(
    (w, d) => ({ acc: foldWindow(w.acc, d.events), partial: w.partial || d.truncated }),
    { acc: start, partial: false },
  );
}

export interface InsightsSource {
  readonly store: EventStore;
  readonly book: () => CostBook | null;
  readonly github: boolean;
}

/** Counts both windows from the store and the cost book. */
export function computeInsights(src: InsightsSource, now: number, days: number): Insights {
  const windows = insightWindows(now, days);
  // One read for every day of both windows (the JSONL store then scans its file once).
  const all = [...windows.before, ...windows.week].map((d) => ({ from: d.start, to: d.end }));
  const read = readSpans(src.store, all, DAY_LIMIT);
  const before = foldDays(read.slice(0, windows.before.length), emptyWindow());
  // Todo lists carry over, so a task finished this week counts even if it was made before.
  const week = foldDays(read.slice(windows.before.length), emptyWindow(before.acc.lists));
  const book = src.book();
  const keys = (w: readonly DayWindow[]) => w.map((d) => d.key);
  return buildInsights({
    days,
    windows,
    week: week.acc,
    before: before.acc,
    costWeek: book ? spendOn(book, keys(windows.week)) : null,
    costBefore: book ? spendOn(book, keys(windows.before)) : null,
    github: src.github,
    partial: before.partial || week.partial,
  });
}

/** The route, with one cached answer per `days` for up to a minute. */
export function createInsightsHandler(
  src: InsightsSource | null,
  now: () => number,
): (url: URL, res: ServerResponse) => void {
  const cache = new Map<number, { at: number; body: Insights }>();
  return (url, res) => {
    if (!src) return send(res, 503, { error: 'event store disabled' });
    const q = parseInsightsQuery(url.searchParams);
    if (!q.ok) return send(res, 400, { error: q.error });
    const t = now();
    const hit = cache.get(q.days);
    if (hit && t - hit.at < CACHE_MS && t >= hit.at) return send(res, 200, hit.body);
    const body = computeInsights(src, t, q.days);
    cache.set(q.days, { at: t, body });
    send(res, 200, body);
  };
}
