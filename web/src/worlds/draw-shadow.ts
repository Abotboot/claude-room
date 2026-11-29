/**
 * The shadow pass for evening and night: the room darkens and cools away from its lights, and
 * each lamp, desk, fire and glowing sign keeps a pool of light round it with a dithered edge
 * (the way the painted office does at night). The view through the glass keeps its own colours.
 * Pure (writes a pixel buffer).
 */
import { bayer, mix, multiply, recolour, type Pixels } from './pixels';
import { bossTop } from './draw-boss';
import { deskTop } from './draw-furniture';
import { signBoxes } from './draw-signs';
import { hearth, screens } from './extras';
import { art, PLACES } from './places';
import type { Lighting, World } from './recipe';

/** A pool of light: an ellipse `r` wide and `r * squash` tall round (x, y), in art pixels. */
export interface Pool {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly squash: number;
}

const centre = (r: { x: number; y: number; w: number; h: number }) => ({
  x: Math.floor(r.x + r.w / 2),
  y: Math.floor(r.y + r.h / 2),
});

/** Where a floor lamp's light falls: round its pole, from the shade down to the base. */
export function lampPool(box: { x: number; y: number; w: number; h: number }): Pool {
  const b = art(box);
  return { x: b.x + Math.floor(b.w / 2), y: b.y + Math.floor(b.h * 0.6), r: 34, squash: 0.85 };
}

function deskPools(): Pool[] {
  const desks = PLACES.desks.map((d) => {
    const t = deskTop(d);
    const f = art(d.front);
    return { x: t.x + Math.floor(t.w / 2), y: t.y + 4, r: Math.floor(f.w / 2) + 12, squash: 0.62 };
  });
  const b = bossTop();
  return [
    ...desks,
    { x: b.x + Math.floor(b.w / 2), y: b.y, r: Math.floor(b.w / 2) + 8, squash: 0.6 },
  ];
}

function extraPools(w: World): Pool[] {
  const has = (e: World['extras'][number]) => w.extras.includes(e);
  const out: Pool[] = [];
  if (has('fireplace-glow')) {
    const h = centre(art(hearth()));
    out.push({ x: h.x, y: h.y + 10, r: 46, squash: 0.7 });
  }
  if (has('neon-signs'))
    for (const s of signBoxes().map(art)) out.push({ ...centre(s), r: 26, squash: 0.9 });
  if (has('floating-screens'))
    for (const s of screens().map(art)) out.push({ ...centre(s), r: 18, squash: 0.8 });
  const t = art(PLACES.terminalDesk);
  out.push({ x: t.x + Math.floor(t.w / 2), y: t.y + 14, r: 24, squash: 0.8 });
  return out;
}

/** Every pool of light in the room. */
export function lightPools(w: World): readonly Pool[] {
  return [...PLACES.lamps.map(lampPool), ...deskPools(), ...extraPools(w)];
}

/** Which pixels are lit: solid inside each pool, then an ordered dither toward its edge. */
function lightMap(p: Pixels, pools: readonly Pool[]): Uint8Array {
  const lit = new Uint8Array(p.w * p.h);
  for (const pool of pools) {
    const ry = Math.ceil(pool.r * pool.squash);
    for (let y = Math.max(0, pool.y - ry); y < Math.min(p.h, pool.y + ry); y++)
      for (let x = Math.max(0, pool.x - pool.r); x < Math.min(p.w, pool.x + pool.r); x++) {
        const d = Math.hypot(x - pool.x + 0.5, (y - pool.y + 0.5) / pool.squash) / pool.r;
        // Fully lit to 55% of the way out, then fewer and fewer lit pixels in four steps.
        const f = d < 0.55 ? 1 : Math.ceil(((1 - d) / 0.45) * 4) / 4;
        if (f >= 1 || (f > 0 && bayer(x, y) < f)) lit[y * p.w + x] = 1;
      }
  }
  return lit;
}

const inside = (x: number, y: number, r: { x: number; y: number; w: number; h: number }) =>
  x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

/** Darkens and cools everything outside the pools by `l.shadow`. */
export function shadowPass(p: Pixels, w: World, l: Lighting): void {
  if (l.shadow <= 0) return;
  const lit = lightMap(p, lightPools(w));
  const panes = PLACES.panes.map(art);
  // Toward a dim copy of the ambient colour: cool blue at night, dusky orange in the evening.
  // The filter keeps about a third of the light, so `shadow` is close to how much darker it gets.
  const filter = mix(mix(0x000000, l.ambient, 0.55), 0xffffff, 0.25);
  recolour(p, 0, 0, p.w, p.h, (c, x, y) => {
    if (lit[y * p.w + x] === 1 || panes.some((r) => inside(x, y, r))) return c;
    return mix(c, multiply(c, filter), l.shadow * 1.5);
  });
}
