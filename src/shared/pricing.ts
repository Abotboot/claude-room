/**
 * Token prices per model, in US dollars per million tokens (MTok).
 *
 * These are ESTIMATES based on Anthropic's public list prices for the first-party API
 * (cache write = 5-minute cache write). Real bills differ: subscriptions, discounts,
 * batch/priority tiers, long-context surcharges and cloud-provider pricing are not modelled.
 * All prices live in this one file; edit RULES to change them.
 */
import type { TokenCounts } from './transcript';

export interface Prices {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

export const PRICE_NOTE = 'Estimated cost at public list prices (not a bill)';

const p = (input: number, output: number, cacheRead: number): Prices => ({
  input,
  output,
  cacheRead,
  cacheWrite: input * 1.25,
});

/** First match wins, so newer and more specific ids come before family catch-alls. */
const RULES: ReadonlyArray<{ readonly match: RegExp; readonly prices: Prices }> = [
  { match: /opus-5-5/, prices: p(4, 20, 0.2) },
  { match: /opus-(?:5|4-[5-9])(?!\d)/, prices: p(5, 25, 0.5) },
  { match: /opus/, prices: p(15, 75, 1.5) },
  { match: /sonnet-5-5/, prices: p(2, 10, 0.1) },
  { match: /sonnet-5(?!\d)/, prices: p(2, 10, 0.2) },
  { match: /sonnet/, prices: p(3, 15, 0.3) },
  { match: /haiku-5-5/, prices: p(0.1, 0.5, 0.01) },
  { match: /haiku-4/, prices: p(1, 5, 0.1) },
  { match: /haiku/, prices: p(0.8, 4, 0.08) },
  { match: /(?:fable|mythos)-5-2/, prices: p(8, 40, 0.2) },
  { match: /fable|mythos/, prices: p(10, 50, 1) },
];

const MTOK = 1_000_000;

export function pricesFor(model: string | null): Prices | null {
  if (!model) return null;
  const id = model.toLowerCase().replace(/\[\w+\]$/, '');
  return RULES.find((r) => r.match.test(id))?.prices ?? null;
}

/** Estimated cost in USD, or null when usage or the model's price is unknown. */
export function costUsd(usage: TokenCounts | null, model: string | null): number | null {
  const prices = pricesFor(model);
  if (!usage || !prices) return null;
  return (
    (usage.input * prices.input +
      usage.output * prices.output +
      usage.cacheRead * prices.cacheRead +
      usage.cacheWrite * prices.cacheWrite) /
    MTOK
  );
}

const USD = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatUsd = (n: number): string => USD.format(Number.isFinite(n) && n > 0 ? n : 0);
