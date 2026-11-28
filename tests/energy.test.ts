import { describe, expect, it } from 'vitest';
import { ENERGY_BAR, TIRED, barFill, energyColor, tiredAnim } from '../web/src/scene/energy';
import { C } from '../web/src/scene/palette';

describe('energy bar', () => {
  it('matches the design: 40x6 track inside a 2px dark frame', () => {
    expect(ENERGY_BAR).toMatchObject({ w: 40, h: 6, pad: 2, frame: C.ink });
  });

  it('fills in proportion to what is left, never fully empty while above 0', () => {
    expect(barFill(1)).toBe(40);
    expect(barFill(0.5)).toBe(20);
    expect(barFill(0.001)).toBe(1);
    expect(barFill(0)).toBe(0);
    expect(barFill(2)).toBe(40);
  });

  it('is green, yellow or red by what is left', () => {
    expect(energyColor(0.8)).toBe(C.ok);
    expect(energyColor(0.3)).toBe(C.warn);
    expect(energyColor(0.1)).toBe(C.error);
  });
});

describe('tiredAnim', () => {
  const nap = 0;
  const awake = TIRED.napMs + 1;

  it('does nothing while there is energy left', () => {
    expect(tiredAnim(0.5, 'rest', false, nap)).toBeNull();
    expect(tiredAnim(null, 'rest', false, nap)).toBeNull();
  });

  it('only now and then, not all the time', () => {
    expect(tiredAnim(0.1, 'rest', false, awake)).toBeNull();
    expect(tiredAnim(0.1, 'rest', false, TIRED.cycleMs + 10)).toBe('sleeping');
  });

  it('dozes off when sitting or resting, taps a foot when standing', () => {
    expect(tiredAnim(0.1, 'sit-type', true, nap)).toBe('sleeping');
    expect(tiredAnim(0.1, 'rest', false, nap)).toBe('sleeping');
    expect(tiredAnim(0.1, 'coffee', false, nap)).toBe('sleeping');
    expect(tiredAnim(0.1, 'read', false, nap)).toBe('foot_tap');
  });

  it('leaves asking, error and leaving poses alone', () => {
    expect(tiredAnim(0.1, 'ask', false, nap)).toBeNull();
    expect(tiredAnim(0.1, 'error', false, nap)).toBeNull();
    expect(tiredAnim(0.1, 'leave', false, nap)).toBeNull();
  });
});
