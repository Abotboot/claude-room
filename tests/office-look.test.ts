import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOOK,
  THEMES,
  autoTheme,
  isWinter,
  layerFiles,
  parseLook,
  wantWinter,
} from '../web/src/scene/office-look';

const at = (m: number, d: number, h = 12) => new Date(2026, m, d, h);

describe('autoTheme', () => {
  it('follows the clock through the four times of day', () => {
    expect(THEMES).toEqual(['morning', 'day', 'evening', 'night']);
    expect(autoTheme(at(5, 1, 6))).toBe('morning');
    expect(autoTheme(at(5, 1, 9))).toBe('morning');
    expect(autoTheme(at(5, 1, 10))).toBe('day');
    expect(autoTheme(at(5, 1, 16))).toBe('day');
    expect(autoTheme(at(5, 1, 17))).toBe('evening');
    expect(autoTheme(at(5, 1, 19))).toBe('evening');
    expect(autoTheme(at(5, 1, 20))).toBe('night');
    expect(autoTheme(at(5, 1, 3))).toBe('night');
  });
});

describe('isWinter / wantWinter', () => {
  it('is winter from 1 December to 6 January', () => {
    expect(isWinter(at(10, 30))).toBe(false);
    expect(isWinter(at(11, 1))).toBe(true);
    expect(isWinter(at(0, 6))).toBe(true);
    expect(isWinter(at(0, 7))).toBe(false);
  });

  it('auto follows the date, on and off override it', () => {
    expect(wantWinter('auto', at(11, 20))).toBe(true);
    expect(wantWinter('auto', at(6, 1))).toBe(false);
    expect(wantWinter('on', at(6, 1))).toBe(true);
    expect(wantWinter('off', at(11, 20))).toBe(false);
  });
});

describe('layerFiles', () => {
  it('needs no layers for the default office outside winter', () => {
    expect(layerFiles('evening', DEFAULT_LOOK, false)).toEqual([]);
  });

  it('stacks patches first, then seasonal overlays, all from the same time of day', () => {
    const look = {
      ...DEFAULT_LOOK,
      rug: 'sage' as const,
      plants: { ...DEFAULT_LOOK.plants, right: 'cactus' as const },
      desks: ['mug', 'default', 'default', 'default', 'default', 'photo'] as const,
    };
    expect(layerFiles('night', look, true)).toEqual([
      'kit/custom/night/rug-sage.png',
      'kit/custom/night/plant-right-cactus.png',
      'kit/custom/night/desk1-mug.png',
      'kit/custom/night/desk6-photo.png',
      'kit/seasonal/night/winter-pine.png',
      'kit/seasonal/night/string-lights.png',
      'kit/seasonal/night/door-wreath.png',
      'kit/seasonal/night/window-snow.png',
    ]);
  });
});

describe('parseLook', () => {
  it('reads a saved look and fills gaps with defaults', () => {
    expect(parseLook(JSON.stringify({ rug: 'navy' }))).toEqual({ ...DEFAULT_LOOK, rug: 'navy' });
  });

  it('ignores junk, unknown values and the wrong number of desks', () => {
    expect(parseLook('not json')).toEqual(DEFAULT_LOOK);
    expect(parseLook(null)).toEqual(DEFAULT_LOOK);
    expect(parseLook(JSON.stringify({ rug: 'gold', desks: ['mug'] }))).toEqual(DEFAULT_LOOK);
  });
});
