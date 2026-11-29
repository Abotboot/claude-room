import { describe, expect, it } from 'vitest';
import {
  FLICKER_ONE_IN,
  KONAMI,
  flickerOnArrival,
  konamiStep,
  pizzaDue,
} from '../web/src/scene/rare';

describe('flickerOnArrival', () => {
  it('happens for roughly 1 in 100 arrivals, always the same for one arrival', () => {
    const ids = Array.from({ length: 20_000 }, (_, i) => `session-${i}`);
    const share = ids.filter((id) => flickerOnArrival(id)).length / ids.length;
    expect(share).toBeGreaterThan(0.5 / FLICKER_ONE_IN);
    expect(share).toBeLessThan(2 / FLICKER_ONE_IN);
    expect(flickerOnArrival('abc')).toBe(flickerOnArrival('abc'));
  });
});

describe('pizzaDue', () => {
  const at = (h: number, m = 0) => new Date(2026, 10, 28, h, m).getTime();
  const longSession = [{ createdAt: at(17, 30), status: 'working' as const }];

  it('arrives after 9 pm for someone working 3 hours or more, once a day', () => {
    expect(pizzaDue(longSession, at(21, 5), null)).toBe(true);
    expect(pizzaDue(longSession, at(21, 5), '2026-11-28')).toBe(false);
    expect(pizzaDue(longSession, at(21, 5), '2026-11-27')).toBe(true);
  });

  it('not before 9 pm, not for short sessions, not for idle agents', () => {
    expect(pizzaDue(longSession, at(20, 59), null)).toBe(false);
    expect(pizzaDue([{ createdAt: at(19), status: 'working' }], at(21, 30), null)).toBe(false);
    expect(pizzaDue([{ createdAt: at(17), status: 'idle' }], at(21, 30), null)).toBe(false);
  });
});

describe('konamiStep', () => {
  it('fires on the full code and resets on a wrong key', () => {
    let pos = 0;
    let fired = false;
    for (const key of KONAMI) {
      const r = konamiStep(pos, key);
      pos = r.pos;
      fired = r.done;
    }
    expect(fired).toBe(true);
    expect(konamiStep(3, 'x')).toEqual({ pos: 0, done: false });
    expect(konamiStep(1, 'ArrowUp')).toEqual({ pos: 2, done: false });
    expect(konamiStep(2, 'ArrowUp')).toEqual({ pos: 2, done: false }); // ↑↑↑ still counts
  });
});
