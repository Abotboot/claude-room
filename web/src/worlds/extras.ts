/** Where the code-drawn extras sit, in world pixels, for both the picture and the animation. Pure. */
import type { Point, Rect } from '../scene/layout';
import { EXTRA_PLACES } from './places';

const BULB_GAP = 28;

/** The bulbs on the string of lights: a gently sagging line along the top of the wall. */
export function bulbs(): Point[] {
  const { x, y, w, h } = EXTRA_PLACES.lights;
  const n = Math.floor(w / BULB_GAP);
  return Array.from({ length: n }, (_, i) => {
    const bx = x + 14 + i * BULB_GAP;
    const sag = Math.round(Math.sin(((bx - x) / 140) * Math.PI) * (h / 2)) * 2;
    return { x: bx - (bx % 2), y: y + 4 + Math.abs(sag) };
  });
}

/** The two floating screens. */
export function screens(): Rect[] {
  const s = EXTRA_PLACES.screens;
  const half = Math.floor(s.w / 2) - 4;
  return [
    { x: s.x, y: s.y, w: half - (half % 2), h: 34 },
    { x: s.x + half + 8, y: s.y + 22, w: half - (half % 2), h: 30 },
  ];
}

/** The fire's opening in the fireplace. */
export function hearth(): Rect {
  const f = EXTRA_PLACES.fireplace;
  return { x: f.x + 18, y: f.y + 30, w: f.w - 36, h: f.h - 34 };
}

/** Where steam leaves the radiator. */
export function steamVents(): Point[] {
  const r = EXTRA_PLACES.radiator;
  return [0.25, 0.5, 0.75].map((t) => ({ x: Math.round(r.x + r.w * t) & ~1, y: r.y - 2 }));
}
