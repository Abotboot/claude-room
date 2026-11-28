import { describe, expect, it } from 'vitest';
import { buntingFlags, plateLabel, tintToward } from '../web/src/scene/decor-geometry';

describe('buntingFlags', () => {
  it('hangs evenly spaced flags along the line, alternating shade', () => {
    const flags = buntingFlags(100, 300, 14, 40);
    expect(flags.length).toBe(6);
    expect(flags[0]?.x).toBe(100);
    expect(flags.every((f) => f.y === 14)).toBe(true);
    expect(flags.map((f) => f.dark)).toEqual([false, true, false, true, false, true]);
    expect(flags.at(-1)?.x).toBe(300);
  });

  it('is empty for a too-short line', () => {
    expect(buntingFlags(100, 110, 14, 40)).toEqual([]);
  });
});

describe('tintToward', () => {
  it('mixes a colour toward white for a soft multiply tint', () => {
    expect(tintToward(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    expect(tintToward(0xd97757, 0xffffff, 0)).toBe(0xd97757);
    expect(tintToward(0xd97757, 0xffffff, 1)).toBe(0xffffff);
  });
});

describe('plateLabel', () => {
  it('keeps short names and trims long ones to fit the wall plate', () => {
    expect(plateLabel('shop-api')).toBe('shop-api');
    expect(plateLabel('a-really-long-project-name')).toBe('a-really-lo…');
  });
});
