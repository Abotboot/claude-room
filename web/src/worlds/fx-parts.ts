/**
 * More of the extras' animation: snow or rain in the window, the neon signs' flicker and the
 * status panel's blinking lights. Each draws one step into a Graphics; WorldFx picks the step.
 */
import type { Graphics } from 'pixi.js';
import type { Theme } from '../scene/office-look';
import { WINDOW_PANES } from '../scene/weather';
import { signBoxes, statusLeds } from './draw-signs';
import type { World } from './recipe';

/** A stable pseudo-random number for (a, b), 0..1. */
const hash = (a: number, b: number): number =>
  ((Math.imul(a * 374761393 + b * 668265263, 2654435761) >>> 0) % 10007) / 10007;

const FLAKES = 14;
const DROPS = 22;

/** Snow falls past the panes at night (cabin); rain always streaks a rainy city. */
export function precipitation(g: Graphics, w: World, theme: Theme | null, t: number): void {
  const snow = w.window.outside === 'forest-snow' && theme === 'night';
  const rain = w.window.outside === 'rain-neon';
  if (!snow && !rain) return;
  for (const pane of WINDOW_PANES) {
    const n = snow ? FLAKES : DROPS;
    for (let i = 0; i < n; i++) {
      const speed = snow ? 0.012 : 0.22;
      const fall = (hash(i, pane.x) * pane.h + t * speed * (0.7 + hash(pane.x, i) * 0.6)) % pane.h;
      const drift = snow ? Math.round(Math.sin(t / 900 + i) * 3) : 0;
      const x = pane.x + 2 + Math.floor(hash(i + 31, pane.y) * (pane.w - 6)) + drift;
      const y = pane.y + Math.floor(fall);
      if (snow) g.rect(x & ~1, y & ~1, 2, 2).fill({ color: 0xf4f8ff, alpha: 0.9 });
      else
        g.rect(x & ~1, y & ~1, 2, Math.min(6, pane.y + pane.h - y)).fill({
          color: 0x9fc0ea,
          alpha: 0.55,
        });
    }
  }
}

/** Now and then a neon tube stutters off for a moment. */
export function neonFlicker(g: Graphics, step: number): void {
  const [big, thin] = signBoxes();
  if (hash(step, 7) < 0.1)
    g.rect(thin.x + 2, thin.y + 2, thin.w - 4, thin.h - 4).fill({ color: 0x0c0a12, alpha: 0.55 });
  // The bolt in the big sign stutters more rarely.
  if (hash(step, 11) < 0.04)
    g.rect(big.x + 14, big.y + 8, big.w - 28, big.h - 24).fill({ color: 0x0c0a12, alpha: 0.4 });
}

/** The status panel's lights take turns on and off. */
export function statusBlink(g: Graphics, w: World, step: number): void {
  statusLeds().forEach((led, i) => {
    if (hash(i, step) < 0.4) return;
    const c = i % 5 === 0 ? 0xf0a040 : i % 7 === 0 ? 0xff5a5a : w.machines.light;
    g.rect(led.x, led.y, 4, 4).fill(c);
  });
}
