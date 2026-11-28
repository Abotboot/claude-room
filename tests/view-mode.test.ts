import { describe, expect, it } from 'vitest';
import { isPrivacyKey, parseViewMode } from '../web/src/ui/viewMode';

describe('parseViewMode', () => {
  it('defaults to the normal view', () => {
    expect(parseViewMode('')).toEqual({ kiosk: false, overlay: false });
    expect(parseViewMode('?demo')).toEqual({ kiosk: false, overlay: false });
  });

  it.each(['?kiosk=1', '?kiosk', '?kiosk=true', '?demo&kiosk=yes'])('kiosk: %s', (q) => {
    expect(parseViewMode(q)).toEqual({ kiosk: true, overlay: false });
  });

  it.each(['?overlay=1', '?overlay', '?demo&overlay=on'])('overlay: %s', (q) => {
    expect(parseViewMode(q)).toEqual({ kiosk: false, overlay: true });
  });

  it.each(['?kiosk=0', '?kiosk=false', '?overlay=no', '?overlay=off'])('off: %s', (q) => {
    expect(parseViewMode(q)).toEqual({ kiosk: false, overlay: false });
  });

  it('allows both at once', () => {
    expect(parseViewMode('?kiosk=1&overlay=1')).toEqual({ kiosk: true, overlay: true });
  });
});

describe('isPrivacyKey', () => {
  const key = (k: string, extra: Partial<Parameters<typeof isPrivacyKey>[0]> = {}) => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    typing: false,
    ...extra,
  });

  it('matches p and P', () => {
    expect(isPrivacyKey(key('p'))).toBe(true);
    expect(isPrivacyKey(key('P'))).toBe(true);
  });

  it('ignores other keys, modifiers, repeats and typing in fields', () => {
    expect(isPrivacyKey(key('o'))).toBe(false);
    expect(isPrivacyKey(key('p', { metaKey: true }))).toBe(false);
    expect(isPrivacyKey(key('p', { ctrlKey: true }))).toBe(false);
    expect(isPrivacyKey(key('p', { altKey: true }))).toBe(false);
    expect(isPrivacyKey(key('p', { repeat: true }))).toBe(false);
    expect(isPrivacyKey(key('p', { typing: true }))).toBe(false);
  });
});
