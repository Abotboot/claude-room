import { describe, expect, it } from 'vitest';
import { needsToday, TODAY_TTL_MS, todayStale } from '../web/src/ui/OfficeItems';

describe('office items: today history', () => {
  it('is needed by the clock, door and coffee cards only', () => {
    expect(['clock', 'door', 'coffee'].every((k) => needsToday(k as 'clock'))).toBe(true);
    expect(needsToday('whiteboard')).toBe(false);
    expect(needsToday('employee')).toBe(false);
  });
  it('is fetched again once it is a minute old, so an open card keeps up', () => {
    const now = 1_000_000;
    expect(todayStale(null, now)).toBe(true);
    expect(todayStale(now - 1_000, now)).toBe(false);
    expect(todayStale(now - TODAY_TTL_MS, now)).toBe(false);
    expect(todayStale(now - TODAY_TTL_MS - 1, now)).toBe(true);
  });
});
