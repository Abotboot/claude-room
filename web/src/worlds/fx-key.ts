/**
 * When the extras' animation must be drawn again: one step counter per moving part that the
 * world actually has, so a world without rain or snow does not redraw every rain step. Pure.
 */
import type { Theme } from '../scene/office-look';
import type { World } from './recipe';

export const BLINK_MS = 700;
export const FLAME_MS = 140;
export const STEAM_MS = 2400;
export const SCAN_MS = 120;
/** Rain and snow in the window move in small steps. */
export const FALL_MS = 60;

/** Snow falls past the panes at night (cabin); rain always streaks a rainy city. */
export function falling(w: World, theme: Theme | null): 'snow' | 'rain' | null {
  if (w.window.outside === 'forest-snow' && theme === 'night') return 'snow';
  return w.window.outside === 'rain-neon' ? 'rain' : null;
}

/** The step lengths this world's moving parts need (`still`: focus mode, nothing falls). */
export function fxSteps(w: World, theme: Theme | null, still: boolean): readonly number[] {
  const has = (e: World['extras'][number]) => w.extras.includes(e);
  return [
    ...(has('blinking-lights') || has('status-lights') ? [BLINK_MS] : []),
    ...(has('fireplace-glow') || has('neon-signs') ? [FLAME_MS] : []),
    ...(has('steam') ? [STEAM_MS / 6] : []),
    ...(has('floating-screens') ? [SCAN_MS] : []),
    ...(!still && falling(w, theme) ? [FALL_MS] : []),
  ];
}

/** Changes exactly when something on screen would change. */
export function fxKey(w: World, theme: Theme | null, t: number, still: boolean): string {
  const steps = fxSteps(w, theme, still).map((ms) => Math.floor(t / ms));
  return `${steps.join(':')}|${theme ?? ''}|${still ? 'still' : 'live'}`;
}
