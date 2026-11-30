import { describe, expect, it } from 'vitest';
import type { DayStats } from '../src/shared/day-stats';
import { reportCard, reportFileName } from '../web/src/stats/report';

const stats: DayStats = {
  events: 120,
  toolCalls: 88,
  filesChanged: 14,
  tests: { pass: 6, fail: 1 },
  commits: 3,
  pushes: 1,
  boss: { visits: 4, answered: 4, avgWaitMs: 42_000, longestWaitMs: 95_000 },
  busiest: { name: 'shop-api', project: 'shop-api', tools: 51 },
  hourly: Array.from({ length: 24 }, (_, h) => (h === 10 ? 30 : h === 14 ? 15 : 0)),
  workflows: { runs: 0, helpers: 0 },
};

describe('reportCard', () => {
  it('turns the day into the tiles shown on the shared image', () => {
    const card = reportCard(stats, 1.234, new Date(2026, 10, 28, 18, 0));
    expect(card.title).toBe('Office report');
    expect(card.date).toContain('28');
    expect(card.tiles).toEqual([
      { value: '14', label: 'files changed' },
      { value: '6/7', label: 'tests passed' },
      { value: '3', label: 'commits' },
      { value: '$1.23', label: 'est. cost' },
      { value: '4', label: 'boss visits' },
      { value: '42s', label: 'avg wait' },
    ]);
    expect(card.busiest).toBe('Busiest: shop-api · 51 tool calls');
  });

  it('scales the hourly bars to the busiest hour', () => {
    const card = reportCard(stats, null, new Date(2026, 10, 28));
    expect(card.bars).toHaveLength(24);
    expect(card.bars[10]).toBe(1);
    expect(card.bars[14]).toBe(0.5);
    expect(card.bars[0]).toBe(0);
  });

  it('handles a quiet day', () => {
    const quiet: DayStats = {
      ...stats,
      filesChanged: 0,
      tests: { pass: 0, fail: 0 },
      busiest: null,
      hourly: Array.from({ length: 24 }, () => 0),
    };
    const card = reportCard(quiet, null, new Date(2026, 10, 28));
    expect(card.tiles[1]).toEqual({ value: '–', label: 'tests passed' });
    expect(card.tiles[3]).toEqual({ value: '–', label: 'est. cost' });
    expect(card.busiest).toBe('A quiet day in the office.');
    expect(card.bars.every((b) => b === 0)).toBe(true);
  });
});

describe('reportFileName', () => {
  it('names the image after the day', () => {
    expect(reportFileName(new Date(2026, 10, 28, 18, 0))).toBe('claude-room-report-2026-11-28.png');
  });
});
