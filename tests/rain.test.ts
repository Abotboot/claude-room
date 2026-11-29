import { describe, expect, it } from 'vitest';
import { RAIN_SHARE, isRaining, stepDrops, type Drop } from '../web/src/scene/weather';

const box = { x: 0, y: 0, w: 100, h: 50 };

describe('isRaining', () => {
  it('is the same for the whole hour and differs between hours', () => {
    const at = (h: number, m = 0) => new Date(2026, 10, 28, h, m);
    expect(isRaining(at(9, 1))).toBe(isRaining(at(9, 59)));
    const hours = Array.from({ length: 24 * 30 }, (_, i) => isRaining(new Date(2026, 0, 1, i)));
    const share = hours.filter(Boolean).length / hours.length;
    expect(share).toBeGreaterThan(RAIN_SHARE - 0.1);
    expect(share).toBeLessThan(RAIN_SHARE + 0.1);
  });
});

describe('stepDrops', () => {
  it('moves drops down and slightly left, wrapping back to the top inside the box', () => {
    const drops: Drop[] = [
      { x: 50, y: 10 },
      { x: 5, y: 49 },
    ];
    const next = stepDrops(drops, box, 100);
    expect(next[0]?.y).toBeGreaterThan(10);
    expect(next[0]?.x).toBeLessThan(50);
    for (const d of next) {
      expect(d.y).toBeGreaterThanOrEqual(box.y);
      expect(d.y).toBeLessThan(box.y + box.h);
      expect(d.x).toBeGreaterThanOrEqual(box.x);
      expect(d.x).toBeLessThan(box.x + box.w);
    }
    expect(drops[0]).toEqual({ x: 50, y: 10 }); // input untouched
  });
});
