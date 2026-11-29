import { describe, expect, it } from 'vitest';
import {
  WELCOME_STEPS,
  escapeClosesWelcome,
  shouldWelcome,
  stepAfter,
} from '../web/src/ui/welcome-steps';

const full = { overlay: false, kiosk: false, phone: false, demo: false, seen: null };

describe('first-visit welcome', () => {
  it('shows once, on the full office only', () => {
    expect(shouldWelcome(full)).toBe(true);
    expect(shouldWelcome({ ...full, seen: '1' })).toBe(false);
    expect(shouldWelcome({ ...full, overlay: true })).toBe(false);
    expect(shouldWelcome({ ...full, kiosk: true })).toBe(false);
    expect(shouldWelcome({ ...full, phone: true })).toBe(false);
    expect(shouldWelcome({ ...full, demo: true })).toBe(false);
  });

  it('is short: three or four steps, ending on privacy mode', () => {
    expect(WELCOME_STEPS.length).toBeGreaterThanOrEqual(3);
    expect(WELCOME_STEPS.length).toBeLessThanOrEqual(4);
    expect(WELCOME_STEPS.at(-1)?.title).toMatch(/Privacy/);
    expect(WELCOME_STEPS.some((s) => s.highlight === 'settings-toggle')).toBe(true);
  });

  it('steps forward and back, and ends after the last step', () => {
    expect(stepAfter(0, 1, 4)).toBe(1);
    expect(stepAfter(0, -1, 4)).toBe(0);
    expect(stepAfter(2, -1, 4)).toBe(1);
    expect(stepAfter(3, 1, 4)).toBeNull();
  });

  it('closes on Esc only when the Esc is aimed at the welcome', () => {
    const esc = { key: 'Escape', inCard: false, onPage: false, otherDialogOpen: false };
    expect(escapeClosesWelcome({ ...esc, inCard: true })).toBe(true);
    expect(escapeClosesWelcome({ ...esc, inCard: true, otherDialogOpen: true })).toBe(true);
    expect(escapeClosesWelcome({ ...esc, onPage: true })).toBe(true);
    // Esc that closes settings, an item card or the monitor leaves the welcome alone.
    expect(escapeClosesWelcome({ ...esc, onPage: true, otherDialogOpen: true })).toBe(false);
    expect(escapeClosesWelcome(esc)).toBe(false);
    expect(escapeClosesWelcome({ ...esc, key: 'Enter', inCard: true })).toBe(false);
  });
});
