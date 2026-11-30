import { describe, expect, it } from 'vitest';
import type { Insights, WeekTotals } from '../src/shared/insights';
import {
  barShare,
  busiestText,
  changeText,
  hourText,
  hoursText,
  insightsNote,
  insightTiles,
  parseInsights,
} from '../src/shared/insights-lines';

const totals = (over: Partial<WeekTotals> = {}): WeekTotals => ({
  events: 10,
  activeHours: 4.5,
  sessions: 3,
  agents: 5,
  tasksDone: 2,
  failures: 4,
  prsMerged: null,
  costUsd: null,
  ...over,
});

const base: Insights = {
  days: 7,
  from: 0,
  to: 1,
  daily: [{ day: '2026-11-25', start: 0, hours: 4.5 }],
  week: totals(),
  before: totals({ activeHours: 3, sessions: 3, failures: 6 }),
  costByProject: [{ project: 'shop', usd: 2 }],
  failing: [{ text: '$ pnpm test', count: 3 }],
  busiestHour: { hour: 15, calls: 42 },
  github: false,
  partial: false,
};

describe('parseInsights', () => {
  it('takes a good answer and refuses a bad one', () => {
    expect(parseInsights(JSON.parse(JSON.stringify(base)))).toEqual(base);
    expect(parseInsights({ ...base, days: 0 })).toBeNull();
    expect(parseInsights({ ...base, busiestHour: { hour: 30, calls: 1 } })).toBeNull();
    expect(parseInsights('nope')).toBeNull();
  });
});

describe('wording', () => {
  it('says changes plainly', () => {
    expect(changeText(5, 3)).toBe('+2 on last week');
    expect(changeText(1, 4, ' h')).toBe('−3 h on last week');
    expect(changeText(2, 2)).toBe('same as last week');
  });

  it('names hours of the day', () => {
    expect(hourText(0)).toBe('12–1am');
    expect(hourText(11)).toBe('11am–12pm');
    expect(hourText(15)).toBe('3–4pm');
    expect(hourText(23)).toBe('11pm–12am');
    expect(hoursText(0)).toBe('0');
    expect(hoursText(2.25)).toBe('2.3 h');
  });

  it('says the busiest hour', () => {
    expect(busiestText(base)).toBe('Busiest hour: 3–4pm (42 tool calls)');
    expect(busiestText({ ...base, busiestHour: { hour: 9, calls: 1 } })).toContain('1 tool call)');
    expect(busiestText({ ...base, busiestHour: null })).toBeNull();
  });

  it('has a friendly note for an empty or short history', () => {
    expect(insightsNote(base)).toBeNull();
    expect(insightsNote({ ...base, week: totals({ events: 0 }) })).toMatch(/Nothing yet this week/);
    expect(insightsNote({ ...base, days: 3, week: totals({ events: 0 }) })).toMatch(
      /the last 3 days/,
    );
    expect(insightsNote({ ...base, before: null })).toMatch(/nothing to compare/);
  });

  it('sizes bars against the busiest day', () => {
    expect(barShare(0, 5)).toBe(0);
    expect(barShare(5, 5)).toBe(1);
    expect(barShare(0.01, 5)).toBe(0.06);
    expect(barShare(1, 0)).toBe(0);
  });
});

describe('insightTiles', () => {
  it('compares each number with the week before, failures the other way round', () => {
    const tiles = insightTiles(base);
    expect(tiles.map((t) => t.label)).toEqual([
      'active hours',
      'sessions',
      'agents and helpers',
      'tasks done',
      'failed steps',
    ]);
    expect(tiles[0]).toMatchObject({ value: '4.5 h', change: '+1.5 h on last week', delta: 1.5 });
    expect(tiles[1]?.change).toBe('same as last week');
    expect(tiles[4]).toMatchObject({ upIsGood: false, delta: -2 });
  });

  it('adds cost and PRs merged only when known', () => {
    const tiles = insightTiles({
      ...base,
      week: totals({ costUsd: 3, prsMerged: 2 }),
      before: totals({ costUsd: null, prsMerged: 1 }),
    });
    expect(tiles.find((t) => t.label === 'est. cost')).toMatchObject({
      change: 'was $0.00',
      upIsGood: false,
    });
    expect(tiles.find((t) => t.label === 'PRs merged')?.change).toBe('+1 on last week');
    const first = insightTiles({ ...base, week: totals({ costUsd: 1 }), before: null });
    expect(first.every((t) => t.change === null)).toBe(true);
  });
});
