/**
 * The lighting pass for a time of day: the whole room leans toward the ambient colour, the
 * window throws light on the floor and lamps glow. The view through the glass keeps its own
 * colours. Pure (writes a pixel buffer).
 */
import type { Theme } from '../scene/office-look';
import { bayer, glow, halo, mix, multiply, recolour, screen, wedge, type Pixels } from './pixels';
import { DESK_LIP, LEGS } from './draw-furniture';
import { ALIEN_BULBS } from './draw-decor';
import { signBoxes, statusLeds } from './draw-signs';
import { hearth, screens } from './extras';
import { art, EXTRA_PLACES, PLACES } from './places';
import type { Lighting, World } from './recipe';

/** The lighting table entry for this time of day. */
export const lightingFor = (w: World, t: Theme): Lighting => w.lighting[t];

/** The colour monitor light takes on the desk (the screens' code on dark blue). */
const SCREEN_LIGHT = 0x9ec4f0;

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

/** Three steps of light, each sparser than the last: solid, 2x2 checker, sparse 4x4 dither. */
function stepLit(level: number, x: number, y: number): boolean {
  if (level >= 3) return true;
  if (level === 2) return (x + y) % 2 === 0;
  return level === 1 && bayer(x, y) < 0.25;
}

/** A slab of sunlight from the window onto the floor, fading in three dithered steps. */
function sunbeam(p: Pixels, w: World, t: Theme, l: Lighting): void {
  const win = art(PLACES.window);
  const wallH = art(PLACES.wall).h;
  const light = w.window.beam ?? w.window.sky[t][1];
  const depth = 60;
  recolour(p, win.x - 10, wallH, win.w + 40, depth, (c, x, y) => {
    const d = (y - wallH) / depth;
    const left = win.x + Math.round(d * 30);
    if (x < left || x >= left + win.w) return c;
    const level = Math.ceil((1 - d) * 3);
    return stepLit(level, x, y) ? mix(c, screen(c, light), Math.min(1, l.windowLight)) : c;
  });
}

/** Thin pink and cyan bands of neon from the signs outside, slanting across the floor. */
function neonSpill(p: Pixels, w: World, l: Lighting): void {
  const k = Math.max(l.windowLight, l.lampGlow * 0.45);
  if (k <= 0) return;
  const win = art(PLACES.window);
  const wallH = art(PLACES.wall).h;
  const depth = 44;
  const bands = [
    { x: win.x + 30, colour: w.signs.main },
    { x: win.x + 48, colour: w.signs.second },
    { x: win.x + win.w - 70, colour: w.signs.main },
    { x: win.x + win.w - 52, colour: w.signs.second },
  ];
  for (const b of bands)
    recolour(p, b.x - 2, wallH, 40, depth, (c, x, y) => {
      const d = (y - wallH) / depth;
      const left = b.x + Math.round(d * 24);
      if (x < left || x >= left + 3) return c;
      return stepLit(Math.ceil((1 - d) * 3), x, y) ? mix(c, screen(c, b.colour), k) : c;
    });
}

function windowLight(p: Pixels, w: World, t: Theme, l: Lighting): void {
  if (w.window.light === 'neon') return neonSpill(p, w, l);
  if (l.windowLight > 0) sunbeam(p, w, t, l);
}

function lamps(p: Pixels, w: World, l: Lighting): void {
  if (l.lampGlow <= 0) return;
  for (const box of PLACES.lamps) {
    const b = art(box);
    const cx = b.x + Math.floor(b.w / 2);
    halo(p, cx, b.y + 8, 22, w.lamps.glow, l.lampGlow);
    halo(p, cx, b.y + b.h, 26, w.lamps.glow, l.lampGlow * 0.6, 0.45);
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
  // Monitors light the desk top in front of them after dark.
  for (const d of PLACES.desks) {
    const s = art(d.screen);
    const f = art(d.front);
    const from = s.y + s.h + 3;
    wedge(
      p,
      s.x + Math.floor(s.w / 2),
      from,
      Math.floor(s.w / 2),
      f.y + DESK_LIP - from,
      SCREEN_LIGHT,
      l.lampGlow * 0.4,
    );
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
      // Right under the desk body, where its light strip shines down.
      glow(
        p,
        f.x + Math.floor(f.w / 2),
        f.y + f.h - LEGS + 1,
        Math.floor(f.w / 2),
        w.desks.glow,
        k * 0.5,
        0.15,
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
