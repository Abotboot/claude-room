/** Plants, lamps, the rug and the still parts of the extras. Pure (writes a pixel buffer). */
import type { Rect } from '../scene/layout';
import { bevel, dot, highlight, mix, outline, pattern, rect, shade, type Pixels } from './pixels';
import { floorShadow } from './draw-furniture';
import { cables, hazardTrim, neonSigns, statusPanel } from './draw-signs';
import { bulbs, hearth, screens } from './extras';
import { art, EXTRA_PLACES, PLACES } from './places';
import type { World } from './recipe';

const INK = 0x1c1715;

function plant(p: Pixels, w: World, box: Rect): void {
  const b = art(box);
  const cx = b.x + Math.floor(b.w / 2);
  const potTop = b.y + b.h - 12;
  floorShadow(p, cx - 9, b.y + b.h - 1, 18, 2);
  bevel(p, cx - 7, potTop, 14, 11, w.plants.pot, INK);
  rect(p, cx - 8, potTop, 16, 2, highlight(w.plants.pot, 0.2));
  if (w.plants.kind === 'alien') return alienPlant(p, w, cx, potTop);
  const leaf = w.plants.leaf;
  // Leaves: a few dithered blobs fanning out from the pot.
  const blobs = [
    [0, -14, 7],
    [-6, -9, 6],
    [6, -9, 6],
    [-3, -20, 5],
    [4, -19, 5],
  ] as const;
  for (const [dx, dy, r] of blobs)
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        if (x * x + y * y > r * r) continue;
        const c = y < -r / 3 ? highlight(leaf, 0.18) : (x + y) % 3 === 0 ? shade(leaf, 0.25) : leaf;
        dot(p, cx + dx + x, potTop + dy + y + 2, c);
      }
}

/** Where an alien plant's bulbs sit, from the middle of the pot's rim (art pixels). */
export const ALIEN_BULBS: readonly (readonly [number, number])[] = [
  [-6, -17],
  [5, -21],
  [0, -26],
  [8, -12],
];

/** Curling stems from the pot, each ending in a bulb (lit by the lighting pass after dark). */
function alienPlant(p: Pixels, w: World, cx: number, potTop: number): void {
  const stem = w.plants.leaf;
  for (const [bx, by] of ALIEN_BULBS) {
    const steps = -by;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = cx + Math.round(bx * t + Math.sin(t * Math.PI * 1.5) * 2);
      dot(p, x, potTop - i, i % 4 === 0 ? highlight(stem, 0.2) : stem);
      if (i % 6 === 3) dot(p, x + (bx < 0 ? -1 : 1), potTop - i, shade(stem, 0.2));
    }
    const x = cx + bx;
    const y = potTop + by;
    bevel(p, x - 2, y - 2, 4, 4, w.plants.glow);
    dot(p, x - 1, y - 1, highlight(w.plants.glow, 0.6));
  }
}

/**
 * A floor lamp's pole and base. The lighting pass draws them again over its glow, so the lamp
 * still reads as a standing lamp when it is lit.
 */
export function lampStand(p: Pixels, w: World, box: Rect): void {
  const b = art(box);
  const cx = b.x + Math.floor(b.w / 2);
  rect(p, cx - 6, b.y + b.h - 3, 12, 2, w.lamps.pole);
  rect(p, cx - 6, b.y + b.h - 3, 12, 1, highlight(w.lamps.pole, 0.25));
  rect(p, cx - 1, b.y + 13, 2, b.h - 15, w.lamps.pole);
  rect(p, cx - 1, b.y + 13, 1, b.h - 15, highlight(w.lamps.pole, 0.2));
}

function lamp(p: Pixels, w: World, box: Rect): void {
  const b = art(box);
  const cx = b.x + Math.floor(b.w / 2);
  floorShadow(p, cx - 7, b.y + b.h - 1, 14, 2);
  lampStand(p, w, box);
  bevel(p, cx - 9, b.y + 2, 18, 11, w.lamps.shade, INK);
  rect(p, cx - 7, b.y + 12, 14, 1, highlight(w.lamps.glow, 0.4));
}

/** Riveted deck plates in two tones of the base, inside a muted hazard-striped edge. */
function deckPlate(base: number, accent: number, w: number, h: number) {
  const seam = shade(base, 0.4);
  return (x: number, y: number): number => {
    if (x < 3 || y < 3 || x >= w - 3 || y >= h - 3)
      return Math.floor((x + y) / 3) % 2 === 0 ? accent : shade(accent, 0.6);
    const px = (x - 3) % 22;
    const py = (y - 3) % 14;
    if (px === 0 || py === 0) return seam;
    if (py === 1) return highlight(base, 0.12);
    if ((px === 3 || px === 19) && (py === 3 || py === 11)) return highlight(base, 0.4);
    const odd = (Math.floor((x - 3) / 22) + Math.floor((y - 3) / 14)) % 2 === 1;
    return odd ? mix(base, seam, 0.25) : base;
  };
}

function rugPaint(w: World, rw: number, rh: number): (x: number, y: number) => number {
  const { base, accent } = w.rug;
  if (w.rug.pattern === 'deck') return deckPlate(base, accent, rw, rh);
  return (x, y) => {
    if (x < 2 || y < 2 || x >= rw - 2 || y >= rh - 2) return accent;
    if (w.rug.pattern === 'stripes') return Math.floor(y / 4) % 3 === 0 ? accent : base;
    if (w.rug.pattern === 'diamonds')
      return Math.abs((x % 16) - 8) + Math.abs((y % 16) - 8) === 6 ? accent : base;
    return base;
  };
}

export function drawRug(p: Pixels, w: World): void {
  const r = art(PLACES.rug);
  const { base, accent } = w.rug;
  pattern(p, r.x, r.y, r.w, r.h, rugPaint(w, r.w, r.h));
  outline(p, r.x - 1, r.y - 1, r.w + 2, r.h + 2, shade(base, 0.4));
  if (w.rug.pattern === 'deck') return; // a steel deck has no fringe
  for (let x = r.x; x < r.x + r.w; x += 3) {
    dot(p, x, r.y - 2, highlight(accent, 0.3));
    dot(p, x, r.y + r.h + 1, highlight(accent, 0.3));
  }
}

function lights(p: Pixels, w: World): void {
  const pts = bulbs().map((b) => ({ x: b.x / 2, y: b.y / 2 }));
  pts.forEach((b, i) => {
    const next = pts[i + 1];
    if (next)
      for (let x = b.x; x < next.x; x++)
        dot(p, x, Math.round(b.y + ((next.y - b.y) * (x - b.x)) / (next.x - b.x)) - 1, INK);
    rect(p, b.x - 1, b.y, 2, 2, mix(w.lamps.glow, INK, 0.45)); // unlit: the animation lights them
  });
}

function fireplace(p: Pixels, w: World): void {
  const f = art(EXTRA_PLACES.fireplace);
  const h = art(hearth());
  bevel(p, f.x, f.y + 4, f.w, f.h - 4, shade(w.wall.accent, 0.15), INK);
  pattern(p, f.x + 2, f.y + 6, f.w - 4, f.h - 8, (x, y) =>
    y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 3) % 6 === 5
      ? shade(w.wall.accent, 0.4)
      : shade(w.wall.accent, 0.1),
  );
  bevel(p, f.x - 2, f.y, f.w + 4, 5, w.shelves.wood, INK);
  rect(p, h.x, h.y, h.w, h.h, 0x1a1210);
  rect(p, h.x + 3, h.y + h.h - 3, h.w - 6, 2, 0x5a3a2a);
  rect(p, h.x + Math.floor(h.w / 2) - 5, h.y + h.h - 8, 10, 5, 0xe8743a);
  rect(p, h.x + Math.floor(h.w / 2) - 3, h.y + h.h - 11, 6, 3, 0xf2b84a);
}

/** See-through screens in the world's machine light colour (cyan by default). */
function floatingScreens(p: Pixels, w: World): void {
  const light = w.machines.light;
  for (const s of screens().map(art)) {
    pattern(p, s.x, s.y, s.w, s.h, (x, y) =>
      y % 3 === 0 ? mix(light, INK, 0.55) : (x + y) % 7 === 0 ? light : mix(light, INK, 0.7),
    );
    outline(p, s.x, s.y, s.w, s.h, highlight(light, 0.3));
    for (let i = 0; i < 3; i++)
      rect(p, s.x + 3, s.y + 4 + i * 4, s.w - 10 - i * 5, 1, highlight(light, 0.55));
  }
}

function radiator(p: Pixels, w: World): void {
  const r = art(EXTRA_PLACES.radiator);
  bevel(p, r.x, r.y, r.w, r.h, w.machines.body, INK);
  for (let x = r.x + 3; x < r.x + r.w - 2; x += 4)
    rect(p, x, r.y + 2, 1, r.h - 4, shade(w.machines.body, 0.35));
}

export function drawDecor(p: Pixels, w: World): void {
  PLACES.plants.forEach((b) => plant(p, w, b));
  PLACES.lamps.forEach((b) => lamp(p, w, b));
}

/** The still parts of the extras (the animation adds the light and motion). */
export function drawExtras(p: Pixels, w: World): void {
  if (w.extras.includes('fireplace-glow')) fireplace(p, w);
  if (w.extras.includes('status-lights')) statusPanel(p, w);
  if (w.extras.includes('neon-signs')) neonSigns(p, w);
  if (w.extras.includes('cables')) cables(p, w);
  if (w.extras.includes('hazard-trim')) hazardTrim(p, w);
  if (w.extras.includes('floating-screens')) floatingScreens(p, w);
  if (w.extras.includes('steam')) radiator(p, w);
  if (w.extras.includes('blinking-lights')) lights(p, w);
}
