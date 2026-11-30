import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLASSIC, classicWindow, pickWorld, worldById } from '../web/src/worlds/index';
import { BLINK_MS, FALL_MS, falling, fxKey, fxSteps, SCAN_MS } from '../web/src/worlds/fx-key';
import { checkRecipe } from '../web/src/worlds/validate';
import {
  clearWorldCanvasCache,
  keptWorldCanvases,
  worldPixels,
} from '../web/src/worlds/world-canvas';
import { bindWorldPicker, startWorld } from '../web/src/worlds/world-picker';
import type { World } from '../web/src/worlds/recipe';

const world = (id: string): World => {
  const w = worldById(id).world;
  if (!w) throw new Error(`no world ${id}`);
  return w;
};
const station = world('space-station');
const cabin = world('cozy-cabin');
const loft = world('cyberpunk-loft');

describe('the extras redraw key', () => {
  it('only steps for rain or snow where something falls', () => {
    expect(falling(station, 'night')).toBeNull();
    expect(falling(cabin, 'day')).toBeNull();
    expect(falling(cabin, 'night')).toBe('snow');
    expect(falling(loft, 'day')).toBe('rain');
    expect(fxSteps(station, 'night', false)).not.toContain(FALL_MS);
    expect(fxSteps(cabin, 'day', false)).not.toContain(FALL_MS);
    expect(fxSteps(cabin, 'night', false)).toContain(FALL_MS);
    expect(fxSteps(loft, 'day', false)).toContain(FALL_MS);
  });

  it('a space station does not redraw on every rain step', () => {
    // Two times one rain step apart, inside one scan step: nothing on screen changed.
    const t = SCAN_MS * 10 + 1;
    expect(fxKey(station, 'day', t, false)).toBe(fxKey(station, 'day', t + FALL_MS - 2, false));
    expect(fxKey(station, 'day', t, false)).not.toBe(fxKey(station, 'day', t + SCAN_MS, false));
  });

  it('steps only for the parts a world has', () => {
    expect(fxSteps(cabin, 'day', false)).toEqual([BLINK_MS, expect.any(Number)]);
    const bare = checkRecipe({ id: 'bare', name: 'Bare' }).world;
    expect(fxSteps(bare, 'day', false)).toEqual([]);
  });

  it('focus mode holds the rain still and redraws once when it changes', () => {
    expect(fxSteps(loft, 'day', true)).not.toContain(FALL_MS);
    expect(fxKey(loft, 'day', 0, true)).not.toBe(fxKey(loft, 'day', 0, false));
  });

  it('follows the time of day (snow starts at night)', () => {
    expect(fxKey(cabin, 'day', 0, false)).not.toBe(fxKey(cabin, 'night', 0, false));
  });
});

describe('world canvas cache', () => {
  afterEach(() => clearWorldCanvasCache());

  it('keeps a drawn room until it is cleared', () => {
    clearWorldCanvasCache();
    const first = worldPixels(station, 'day');
    expect(worldPixels(station, 'day')).toBe(first);
    expect(keptWorldCanvases()).toBe(1);
    clearWorldCanvasCache();
    expect(keptWorldCanvases()).toBe(0);
    expect(worldPixels(station, 'day')).not.toBe(first);
  });

  it('keeps four rooms at most', () => {
    clearWorldCanvasCache();
    for (const t of ['morning', 'day', 'evening', 'night'] as const) worldPixels(cabin, t);
    worldPixels(station, 'day');
    expect(keptWorldCanvases()).toBe(4);
  });
});

describe('Classic window effects', () => {
  it('belong in Classic and in a city view, not in a world with its own view', () => {
    expect(classicWindow(null)).toBe(true);
    expect(classicWindow(checkRecipe({ id: 'c', name: 'City' }).world)).toBe(true);
    expect(classicWindow(station)).toBe(false);
    expect(classicWindow(cabin)).toBe(false);
    expect(classicWindow(loft)).toBe(false);
  });
});

describe('picking the world to open on', () => {
  it('a saved id that is no world means Classic', () => {
    expect(pickWorld('', 'nope').id).toBe(CLASSIC);
    expect(pickWorld('', '').id).toBe(CLASSIC);
  });

  it('an unknown or empty ?world= falls back to the saved world', () => {
    expect(pickWorld('?world=bad', 'space-station').id).toBe('space-station');
    expect(pickWorld('?world=', 'cozy-cabin').id).toBe('cozy-cabin');
    expect(pickWorld('?world=bad', 'nope').id).toBe(CLASSIC);
  });

  it('opens without browser storage (private window, or no DOM at all)', () => {
    expect(startWorld('?world=cozy-cabin').id).toBe('cozy-cabin');
    expect(startWorld('').id).toBe(CLASSIC);
  });

  it('the picker is left alone where there is no settings select (phone, overlay)', () => {
    vi.stubGlobal('document', { getElementById: () => null });
    vi.stubGlobal('HTMLSelectElement', class {});
    try {
      expect(() => bindWorldPicker(worldById(CLASSIC), false, () => undefined)).not.toThrow();
      expect(() => bindWorldPicker(worldById(CLASSIC), true, () => undefined)).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('checkRecipe and inherited names', () => {
  it('notes keys named like Object.prototype members as unknown', () => {
    const { problems } = checkRecipe({
      id: 'x',
      name: 'X',
      toString: 1,
      constructor: 2,
      wall: { constructor: 1, hasOwnProperty: 2 },
    });
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringContaining('toString'),
        expect.stringContaining('constructor: not a part'),
        expect.stringContaining('wall.constructor'),
        expect.stringContaining('wall.hasOwnProperty'),
      ]),
    );
  });
});
