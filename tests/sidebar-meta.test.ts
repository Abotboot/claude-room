import { describe, expect, it } from 'vitest';
import { metaText } from '../web/src/ui/sidebar-meta';

const usage = { input: 0, output: 1_000_000, cacheRead: 0, cacheWrite: 0, contextTokens: 0 };

describe('metaText', () => {
  it('shows the model short name and the estimated cost', () => {
    expect(metaText({ model: 'claude-sonnet-4-5', usage })).toBe('Sonnet 4.5 · $15.00');
  });

  it('shows what is known', () => {
    expect(metaText({ model: 'claude-opus-4-6', usage: null })).toBe('Opus 4.6');
    expect(metaText({ model: 'mystery', usage })).toBe('mystery');
    expect(metaText({ model: null, usage: null })).toBe('');
  });
});
