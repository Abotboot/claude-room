import { describe, expect, it } from 'vitest';
import {
  loadLastSeen,
  parseLastSeen,
  saveLastSeen,
  spentSince,
  type LastSeen,
} from '../web/src/ui/away-seen';

const seen: LastSeen = { at: 1_000, day: '2026-11-30', cost: 1.25, prs: null };

describe('parseLastSeen', () => {
  it('reads back what was saved, with its pull requests checked', () => {
    const prs = { 'me/shop#1': { title: 'Fix', checks: 'success' as const } };
    expect(parseLastSeen(JSON.stringify({ ...seen, prs }))).toEqual({ ...seen, prs });
    expect(parseLastSeen(JSON.stringify({ ...seen, prs: { x: 'bad' } }))).toEqual(seen);
  });

  it('treats anything odd as never seen', () => {
    expect(parseLastSeen(null)).toBeNull();
    expect(parseLastSeen('{not json')).toBeNull();
    expect(parseLastSeen(JSON.stringify({ ...seen, at: -1 }))).toBeNull();
    expect(parseLastSeen(JSON.stringify({ ...seen, cost: 'lots' }))).toBeNull();
  });
});

describe('browser storage', () => {
  it('never throws where storage is missing', () => {
    expect(loadLastSeen()).toBeNull();
    expect(() => saveLastSeen(seen)).not.toThrow();
  });
});

describe('spentSince', () => {
  it('is what today grew by since you left', () => {
    expect(spentSince(seen, '2026-11-30', 3)).toBe(1.75);
    expect(spentSince(seen, '2026-11-30', 1)).toBe(0);
  });

  it("is today's total after a day change, and unknown without a cost", () => {
    expect(spentSince(seen, '2026-12-01', 0.5)).toBe(0.5);
    expect(spentSince(seen, '2026-11-30', null)).toBeNull();
    expect(spentSince({ ...seen, cost: null }, '2026-11-30', 2)).toBeNull();
    expect(spentSince({ ...seen, cost: null }, '2026-12-01', 2)).toBe(2);
  });
});
