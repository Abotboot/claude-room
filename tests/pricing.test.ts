import { describe, expect, it } from 'vitest';
import { PRICE_NOTE, costUsd, formatUsd, pricesFor } from '../src/shared/pricing';
import type { TokenCounts } from '../src/shared/transcript';

const M = 1_000_000;
const tokens = (t: Partial<TokenCounts>): TokenCounts => ({
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  ...t,
});

describe('pricesFor', () => {
  it('has prices for every family', () => {
    for (const id of ['claude-opus-4-6', 'claude-sonnet-4-5', 'claude-haiku-4-5'])
      expect(pricesFor(id), id).not.toBeNull();
  });

  it('tells current and older generations apart', () => {
    expect(pricesFor('claude-opus-4-6')?.input).toBe(5);
    expect(pricesFor('claude-opus-4-1-20250805')?.input).toBe(15);
    expect(pricesFor('claude-3-opus-20240229')?.input).toBe(15);
    expect(pricesFor('claude-opus-5-5')?.input).toBe(4);
    expect(pricesFor('claude-sonnet-4-5')?.output).toBe(15);
    expect(pricesFor('claude-sonnet-5-5')?.output).toBe(10);
    expect(pricesFor('claude-haiku-4-5')?.input).toBe(1);
    expect(pricesFor('claude-3-5-haiku-20241022')?.input).toBe(0.8);
  });

  it('ignores case and a [1m] suffix', () => {
    expect(pricesFor('Claude-Sonnet-4-5[1m]')).toEqual(pricesFor('claude-sonnet-4-5'));
  });

  it('is null for unknown models', () => {
    expect(pricesFor('mystery')).toBeNull();
    expect(pricesFor(null)).toBeNull();
  });
});

describe('costUsd', () => {
  it('prices each token kind per million', () => {
    expect(costUsd(tokens({ input: M }), 'claude-sonnet-4-5')).toBeCloseTo(3);
    expect(costUsd(tokens({ output: M }), 'claude-sonnet-4-5')).toBeCloseTo(15);
    expect(costUsd(tokens({ cacheRead: M }), 'claude-sonnet-4-5')).toBeCloseTo(0.3);
    expect(costUsd(tokens({ cacheWrite: M }), 'claude-sonnet-4-5')).toBeCloseTo(3.75);
  });

  it('adds the kinds up', () => {
    const t = tokens({ input: 10_000, output: 2_000, cacheRead: 100_000, cacheWrite: 20_000 });
    // 10k*5 + 2k*25 + 100k*0.5 + 20k*6.25 per M = 0.05 + 0.05 + 0.05 + 0.125
    expect(costUsd(t, 'claude-opus-4-6')).toBeCloseTo(0.275);
  });

  it('is null without usage or a known price', () => {
    expect(costUsd(null, 'claude-opus-4-6')).toBeNull();
    expect(costUsd(tokens({ input: 5 }), 'mystery')).toBeNull();
  });
});

describe('formatUsd', () => {
  it('shows dollars and cents', () => {
    expect(formatUsd(0)).toBe('$0.00');
    expect(formatUsd(1.234)).toBe('$1.23');
    expect(formatUsd(1234.5)).toBe('$1,234.50');
  });

  it('never shows nonsense', () => {
    expect(formatUsd(-1)).toBe('$0.00');
    expect(formatUsd(Number.NaN)).toBe('$0.00');
  });

  it('says the prices are estimates', () => {
    expect(PRICE_NOTE).toMatch(/estimate/i);
  });
});
