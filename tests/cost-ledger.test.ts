import { describe, expect, it } from 'vitest';
import {
  MAX_LEDGER_AGENTS,
  costsOf,
  dayKey,
  emptyLedger,
  parseLedger,
  recordCosts,
  todayTotal,
} from '../src/shared/cost-ledger';
import type { Agent, RoomState } from '../src/shared/state';
import { freshWatch } from '../src/shared/stuck';

const D1 = '2026-11-28';
const D2 = '2026-11-29';

describe('dayKey', () => {
  it('is the local calendar day', () => {
    expect(dayKey(new Date(2026, 10, 28, 23, 59).getTime())).toBe('2026-11-28');
    expect(dayKey(new Date(2026, 0, 2, 0, 1).getTime())).toBe('2026-01-02');
  });
});

describe('recordCosts', () => {
  it('sums the cost of every agent seen today', () => {
    const l = recordCosts(emptyLedger(D1), D1, { a: 1, b: 2 });
    expect(todayTotal(recordCosts(l, D1, { a: 1.5 }))).toBeCloseTo(3.5);
  });

  it('keeps agents that left the room', () => {
    const l = recordCosts(recordCosts(emptyLedger(D1), D1, { a: 1 }), D1, {});
    expect(todayTotal(l)).toBeCloseTo(1);
  });

  it('does not change the input ledger', () => {
    const l = emptyLedger(D1);
    recordCosts(l, D1, { a: 1 });
    expect(todayTotal(l)).toBe(0);
  });

  it('counts only what was spent after midnight', () => {
    const before = recordCosts(emptyLedger(D1), D1, { a: 4, b: 1 });
    const after = recordCosts(before, D2, { a: 5 });
    expect(after.day).toBe(D2);
    expect(todayTotal(after)).toBeCloseTo(1);
  });

  it('keeps earlier spend when a session cost restarts from zero', () => {
    const l = recordCosts(recordCosts(emptyLedger(D1), D1, { a: 3 }), D1, { a: 0.5 });
    expect(todayTotal(l)).toBeCloseTo(3.5);
  });

  it('caps how many agents it tracks without losing their spend', () => {
    const many = Object.fromEntries(
      Array.from({ length: MAX_LEDGER_AGENTS + 10 }, (_, i) => [`a${i}`, 1]),
    );
    const l = recordCosts(emptyLedger(D1), D1, many);
    expect(Object.keys(l.agents).length).toBeLessThanOrEqual(MAX_LEDGER_AGENTS);
    expect(todayTotal(l)).toBeCloseTo(MAX_LEDGER_AGENTS + 10);
  });

  it('ignores bad numbers', () => {
    const l = recordCosts(emptyLedger(D1), D1, { a: Number.NaN, b: -2, c: 1 });
    expect(todayTotal(l)).toBeCloseTo(1);
  });
});

describe('parseLedger', () => {
  it('reads back a stored ledger', () => {
    const l = recordCosts(emptyLedger(D1), D1, { a: 2 });
    expect(parseLedger(JSON.parse(JSON.stringify(l)))).toEqual(l);
  });

  it('rejects anything else', () => {
    expect(parseLedger(null)).toBeNull();
    expect(parseLedger({ day: 'tomorrow', retired: 0, agents: {} })).toBeNull();
    expect(parseLedger({ day: D1, retired: -1, agents: {} })).toBeNull();
    expect(parseLedger({ day: D1, retired: 0, agents: { a: { base: 'x' } } })).toBeNull();
  });
});

const agent = (id: string, model: string | null, output: number | null): Agent => ({
  id,
  sessionId: id,
  parentId: null,
  name: id,
  project: 'p',
  cwd: '/p',
  status: 'working',
  activity: null,
  question: null,
  deskIndex: 0,
  createdAt: 0,
  updatedAt: 0,
  waitingSince: null,
  toolCount: 0,
  detail: null,
  model,
  usage:
    output === null ? null : { input: 0, output, cacheRead: 0, cacheWrite: 0, contextTokens: 0 },
  todos: [],
  effect: null,
  watch: freshWatch(0),
  stuck: null,
  thought: null,
});

describe('costsOf', () => {
  it('prices every agent with usage and a known model', () => {
    const state: RoomState = {
      agents: {
        a: agent('a', 'claude-sonnet-4-5', 1_000_000),
        b: agent('b', null, 5),
        c: agent('c', 'claude-opus-4-6', null),
      },
      bossQueue: [],
      deskCount: 6,
    };
    const costs = costsOf(state);
    expect(Object.keys(costs)).toEqual(['a']);
    expect(costs.a).toBeCloseTo(15);
  });
});
