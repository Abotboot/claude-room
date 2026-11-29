/**
 * The lighting pass for a time of day: the whole room leans toward the ambient colour, the
 * window throws light on the floor and lamps glow. The view through the glass keeps its own
 * colours. Pure (writes a pixel buffer).
 */
import type { Theme } from '../scene/office-look';
import { bayer, glow, mix, multiply, recolour, screen, type Pixels } from './pixels';
import { ALIEN_BULBS } from './draw-decor';
import { signBoxes, statusLeds } from './draw-signs';
import { hearth, screens } from './extras';
import { art, EXTRA_PLACES, PLACES } from './places';
import type { Lighting, World } from './recipe';

/** The lighting table entry for this time of day. */
export const lightingFor = (w: World, t: Theme): Lighting => w.lighting[t];

const inside = (x: number, y: number, r: { x: number; y: number; w: number; h: number }) =>
  x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

function ambient(p: Pixels, l: Lighting): void {
  if (l.ambientStrength <= 0) return;
  const filter = mix(0xffffff, l.ambient, l.ambientStrength);
  const panes = PLACES.panes.map(art);
  recolour(p, 0, 0, p.w, p.h, (c, x, y) =>
    panes.some((r) => inside(x, y, r)) ? c : multiply(c, filter),
  );
}

/** A dithered slab of light falling from the window onto the floor. */
function windowLight(p: Pixels, w: World, t: Theme, l: Lighting): void {
  if (l.windowLight <= 0) return;
  const win = art(PLACES.window);
  const wallH = art(PLACES.wall).h;
  const light = w.window.sky[t][1];
  const depth = 60;
  recolour(p, win.x - 10, wallH, win.w + 40, depth, (c, x, y) => {
    const d = (y - wallH) / depth;
    const left = win.x + Math.round(d * 30);
    if (x < left || x >= left + win.w) return c;
    const k = l.windowLight * (1 - d);
    return k > bayer(x, y) * 0.5 ? mix(c, screen(c, light), Math.min(1, k)) : c;
  });
}

function lamps(p: Pixels, w: World, l: Lighting): void {
  if (l.lampGlow <= 0) return;
  for (const box of PLACES.lamps) {
    const b = art(box);
    const cx = b.x + Math.floor(b.w / 2);
    glow(p, cx, b.y + 8, 22, w.lamps.glow, l.lampGlow);
    glow(p, cx, b.y + b.h, 26, w.lamps.glow, l.lampGlow * 0.6, 0.45);
  }
  if (w.extras.includes('fireplace-glow')) {
    const h = art(hearth());
    const f = art(EXTRA_PLACES.fireplace);
    glow(
      p,
      h.x + Math.floor(h.w / 2),
      f.y + f.h + 4,
      34,
      0xff8a3a,
      Math.max(0.2, l.lampGlow * 0.7),
      0.45,
    );
  }
  // Monitors light their desks a little after dark.
  for (const d of PLACES.desks) {
    const s = art(d.screen);
    glow(p, s.x + Math.floor(s.w / 2), s.y + s.h + 4, 14, 0x6fa8ff, l.lampGlow * 0.35, 0.5);
  }
}

const centre = (r: { x: number; y: number; w: number; h: number }) => ({
  x: Math.floor(r.x + r.w / 2),
  y: Math.floor(r.y + r.h / 2),
});

/** Things that give their own light: brighter as the room gets darker, a little even by day. */
function glowingExtras(p: Pixels, w: World, l: Lighting): void {
  const k = Math.max(0.15, l.lampGlow);
  const has = (e: World['extras'][number]) => w.extras.includes(e);
  if (has('neon-signs')) {
    const [big, thin] = signBoxes().map(art);
    if (big) glow(p, centre(big).x, centre(big).y, 30, w.signs.main, k * 0.35, 0.8);
    if (thin) glow(p, centre(thin).x, centre(thin).y, 14, w.signs.main, k * 0.35, 2.5);
  }
  if (has('floating-screens'))
    for (const s of screens().map(art))
      glow(p, centre(s).x, centre(s).y, 24, w.machines.light, k * 0.5);
  if (has('status-lights'))
    for (const led of statusLeds()) glow(p, led.x / 2 + 1, led.y / 2 + 1, 3, w.machines.light, k);
  if (w.plants.kind === 'alien')
    for (const box of PLACES.plants) {
      const b = art(box);
      const cx = b.x + Math.floor(b.w / 2);
      const potTop = b.y + b.h - 12;
      for (const [bx, by] of ALIEN_BULBS) glow(p, cx + bx, potTop + by, 8, w.plants.glow, k * 0.8);
    }
  if (w.desks.style === 'hover')
    for (const d of PLACES.desks) {
      const f = art(d.front);
      glow(
        p,
        f.x + Math.floor(f.w / 2),
        f.y + f.h,
        Math.floor(f.w / 2),
        w.desks.glow,
        k * 0.5,
        0.2,
      );
    }
}

export function applyLighting(p: Pixels, w: World, t: Theme): void {
  const l = lightingFor(w, t);
  ambient(p, l);
  windowLight(p, w, t, l);
  lamps(p, w, l);
  glowingExtras(p, w, l);
}
