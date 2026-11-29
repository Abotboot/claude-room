import { describe, expect, it } from 'vitest';
import { metaText } from '../web/src/ui/sidebar-meta';
import { contextLabel } from '../src/shared/models';

const usage = { input: 0, output: 1_000_000, cacheRead: 0, cacheWrite: 0, contextTokens: 0 };

describe('metaText', () => {
  it('shows the model short name and the estimated cost', () => {
    expect(metaText({ model: 'claude-sonnet-4-5', usage })).toBe(
      'Sonnet 4.5 · $15.00 · 100% context left',
    );
  });

  it('shows what is known', () => {
    expect(metaText({ model: 'claude-opus-4-6', usage: null })).toBe('Opus 4.6');
    expect(metaText({ model: 'mystery', usage })).toBe('mystery · 100% context left');
    expect(metaText({ model: null, usage: null })).toBe('');
  });
});

describe('contextLabel', () => {
  it('says how much context is left, in whole percent', () => {
    expect(contextLabel(0.624)).toBe('62% context left');
    expect(contextLabel(1)).toBe('100% context left');
    expect(contextLabel(0)).toBe('0% context left');
    expect(contextLabel(null)).toBeNull();
  });

  it('flags a nearly full window so the coffee break makes sense', () => {
    expect(contextLabel(0.12)).toBe('12% context left, compacting soon');
  });
});
