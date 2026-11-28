import { z } from 'zod';
import { DEFAULT_RANGE_LIMIT } from './store/types';

/** Widest window one request may ask for (the store keeps 30 days). */
export const MAX_SPAN_MS = 31 * 24 * 60 * 60_000;
export const MAX_LIMIT = 20_000;
const DAY_MS = 24 * 60 * 60_000;

const Millis = z
  .string()
  .max(16)
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER));

const QuerySchema = z.object({
  from: Millis.optional(),
  to: Millis.optional(),
  limit: z
    .string()
    .max(16)
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().positive())
    .optional(),
});

export type RangeQuery =
  { ok: true; from: number; to: number; limit: number } | { ok: false; error: string };

/** Validates ?from=&to=&limit= (epoch ms). Defaults to the last 24 hours. */
export function parseRangeQuery(params: URLSearchParams, now: number): RangeQuery {
  const parsed = QuerySchema.safeParse({
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
    limit: params.get('limit') ?? undefined,
  });
  if (!parsed.success) return { ok: false, error: 'from, to and limit must be whole numbers' };
  const to = parsed.data.to ?? now;
  const from = parsed.data.from ?? Math.max(0, to - DAY_MS);
  if (from > to) return { ok: false, error: 'from must not be after to' };
  if (to - from > MAX_SPAN_MS) return { ok: false, error: 'range is too wide' };
  const limit = Math.min(parsed.data.limit ?? DEFAULT_RANGE_LIMIT, MAX_LIMIT);
  return { ok: true, from, to, limit };
}
