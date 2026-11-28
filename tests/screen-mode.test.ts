import { describe, expect, it } from 'vitest';
import { screenMode } from '../web/src/scene/screen-mode';

describe('screenMode', () => {
  it('shows code only while the owner sits there typing', () => {
    expect(screenMode(true, true, true)).toBe('code');
    expect(screenMode(true, true, false)).toBe('idle');
  });

  it('shows a screensaver while the owner is away, and nothing without an owner', () => {
    expect(screenMode(true, false, true)).toBe('away');
    expect(screenMode(true, false, false)).toBe('away');
    expect(screenMode(false, false, false)).toBe('off');
  });
});
