import { describe, expect, it } from 'vitest';
import { VISITOR_RULES, isScheduled, visitorPresent } from '../web/src/scene/visitor-schedule';

const share = (
  kind: keyof typeof VISITOR_RULES,
  theme: 'day' | 'night',
  minutes = 60 * 24 * 14,
) => {
  const t0 = new Date(2026, 0, 5, 0, 0).getTime();
  let on = 0;
  for (let m = 0; m < minutes; m++) if (visitorPresent(kind, t0 + m * 60_000, theme)) on++;
  return on / minutes;
};

describe('visitorPresent', () => {
  it('the cat is around about a third of the time', () => {
    const s = share('cat', 'night');
    expect(s).toBeGreaterThan(0.22);
    expect(s).toBeLessThan(0.45);
  });

  it('the pigeon drops by now and then, briefly', () => {
    const s = share('pigeon', 'day');
    expect(s).toBeGreaterThan(0.03);
    expect(s).toBeLessThan(0.15);
  });

  it('the window cleaner only works in daylight, rarely', () => {
    expect(share('cleaner', 'night')).toBe(0);
    const s = share('cleaner', 'day');
    expect(s).toBeGreaterThan(0.001);
    expect(s).toBeLessThan(0.03);
  });

  it('the mail carrier comes by in daylight, a few times a day at most', () => {
    expect(share('mail', 'night')).toBe(0);
    const s = share('mail', 'day');
    expect(s).toBeGreaterThan(0.002);
    expect(s).toBeLessThan(0.03);
  });

  it('the plumber and the client only come when called', () => {
    expect(isScheduled('plumber')).toBe(false);
    expect(isScheduled('client')).toBe(false);
    expect(isScheduled('mail')).toBe(true);
  });

  it('is the same for every tab at the same moment', () => {
    const t = new Date(2026, 3, 1, 10, 7).getTime();
    expect(visitorPresent('cat', t, 'day')).toBe(visitorPresent('cat', t, 'day'));
  });
});
