import { describe, expect, it } from 'vitest';
import { resolveTheme } from '../web/src/ui/theme';

const noon = new Date(2026, 10, 28, 12, 0);
const late = new Date(2026, 10, 28, 23, 0);

describe('resolveTheme', () => {
  it('Auto follows the clock while people are in', () => {
    expect(resolveTheme('auto', false, noon)).toBe('evening');
    expect(resolveTheme('auto', false, late)).toBe('night');
  });

  it('Auto shows an empty office at night', () => {
    expect(resolveTheme('auto', true, noon)).toBe('night');
  });

  it('a picked theme always wins', () => {
    expect(resolveTheme('evening', true, late)).toBe('evening');
    expect(resolveTheme('night', false, noon)).toBe('night');
  });
});
