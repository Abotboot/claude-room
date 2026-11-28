import { describe, expect, it } from 'vitest';
import {
  CONTEXT_WINDOWS,
  contextLeft,
  contextWindowFor,
  energyLevel,
  hatFor,
  modelFamily,
  modelShortName,
} from '../src/shared/models';
import type { AgentUsage } from '../src/shared/transcript-meta';

const usage = (contextTokens: number): AgentUsage => ({
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  contextTokens,
});

describe('modelFamily', () => {
  it('reads the family from current and older ids', () => {
    expect(modelFamily('claude-opus-4-6')).toBe('opus');
    expect(modelFamily('claude-sonnet-4-5-20250929')).toBe('sonnet');
    expect(modelFamily('claude-3-5-haiku-20241022')).toBe('haiku');
    expect(modelFamily('Claude-OPUS-5-5[1m]')).toBe('opus');
  });

  it('is null for unknown or missing models', () => {
    expect(modelFamily('gpt-x')).toBeNull();
    expect(modelFamily('claude-fable-5-2')).toBeNull();
    expect(modelFamily(null)).toBeNull();
  });
});

describe('hatFor', () => {
  it('opus wears a crown, sonnet a cap, haiku a headband', () => {
    expect(hatFor('claude-opus-4-6')).toBe('crown');
    expect(hatFor('claude-sonnet-4-6')).toBe('cap');
    expect(hatFor('claude-haiku-4-5')).toBe('headband');
  });

  it('unknown models wear no hat', () => {
    expect(hatFor('mystery')).toBeNull();
    expect(hatFor(null)).toBeNull();
  });
});

describe('modelShortName', () => {
  it('turns ids into a short readable name', () => {
    expect(modelShortName('claude-opus-4-6')).toBe('Opus 4.6');
    expect(modelShortName('claude-sonnet-4-20250514')).toBe('Sonnet 4');
    expect(modelShortName('claude-sonnet-4-5-20250929')).toBe('Sonnet 4.5');
    expect(modelShortName('claude-3-5-haiku-20241022')).toBe('Haiku 3.5');
    expect(modelShortName('claude-3-opus-20240229')).toBe('Opus 3');
    expect(modelShortName('claude-fable-5-2')).toBe('Fable 5.2');
  });

  it('marks 1M-context ids', () => {
    expect(modelShortName('claude-opus-4-6[1m]')).toBe('Opus 4.6 1M');
  });

  it('falls back to a shortened raw id, or null when unknown', () => {
    expect(modelShortName('some-local-model')).toBe('some-local-model');
    expect(modelShortName('x'.repeat(60))?.length).toBeLessThanOrEqual(24);
    expect(modelShortName(null)).toBeNull();
  });
});

describe('contextWindowFor', () => {
  it('assumes the standard window', () => {
    expect(contextWindowFor('claude-opus-4-6')).toBe(CONTEXT_WINDOWS.standard);
    expect(contextWindowFor(null)).toBe(200_000);
  });

  it('uses the long window for [1m] ids', () => {
    expect(contextWindowFor('claude-sonnet-4-5[1m]')).toBe(CONTEXT_WINDOWS.long);
    expect(contextWindowFor('claude-sonnet-4-5[1M]')).toBe(1_000_000);
  });

  it('uses the long window when the context is already past the standard one', () => {
    expect(contextWindowFor('claude-opus-4-6', 250_000)).toBe(1_000_000);
  });
});

describe('contextLeft', () => {
  it('is the share of the window still free', () => {
    expect(contextLeft('claude-opus-4-6', usage(50_000))).toBeCloseTo(0.75);
    expect(contextLeft('claude-opus-4-6[1m]', usage(500_000))).toBeCloseTo(0.5);
  });

  it('is null without usage and clamped to 0..1', () => {
    expect(contextLeft('claude-opus-4-6', null)).toBeNull();
    expect(contextLeft(null, usage(0))).toBe(1);
    expect(contextLeft(null, usage(5_000_000))).toBe(0);
  });
});

describe('energyLevel', () => {
  it('is ok above 50%, warn from 20% to 50%, low below 20%', () => {
    expect(energyLevel(0.9)).toBe('ok');
    expect(energyLevel(0.51)).toBe('ok');
    expect(energyLevel(0.5)).toBe('warn');
    expect(energyLevel(0.2)).toBe('warn');
    expect(energyLevel(0.19)).toBe('low');
    expect(energyLevel(0)).toBe('low');
  });
});
