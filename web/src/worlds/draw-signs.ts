/**
 * The still parts of three extras: a status panel of lights (a space station's wall), neon signs
 * (a big one on the free wall, a thin one beside the bookshelf) and cables hanging along the top
 * of the wall. The animation lights and blinks them. Pure.
 */
import type { Point, Rect } from '../scene/layout';
import { bevel, dot, highlight, mix, outline, rect, shade, type Pixels } from './pixels';
import { art, EXTRA_PLACES, PLACES } from './places';
import type { World } from './recipe';

const INK = 0x1c1715;

/** The status panel's lights, in world pixels (the animation blinks them). */
export function statusLeds(): Point[] {
  const s = EXTRA_PLACES.statusPanel;
  const out: Point[] = [];
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 6; col++) out.push({ x: s.x + 12 + col * 12, y: s.y + 44 + row * 10 });
  return out;
}

export function statusPanel(p: Pixels, w: World): void {
  const s = art(EXTRA_PLACES.statusPanel);
  const body = w.machines.body;
  bevel(p, s.x, s.y, s.w, s.h, body, INK);
  // A little screen with a wave on it, then the rows of lights.
  rect(p, s.x + 4, s.y + 4, s.w - 8, 14, 0x0e1a2a);
  for (let x = 0; x < s.w - 10; x++)
    dot(p, s.x + 5 + x, s.y + 11 + Math.round(Math.sin(x / 3) * 3), w.machines.light);
  for (const led of statusLeds().map((l) => ({ x: l.x / 2, y: l.y / 2 }))) {
    rect(p, led.x - 1, led.y - 1, 4, 4, shade(body, 0.45));
    rect(p, led.x, led.y, 2, 2, mix(w.machines.light, INK, 0.55));
  }
  // Rivets in the corners.
  for (const [dx, dy] of [
    [2, 2],
    [s.w - 3, 2],
    [2, s.h - 3],
    [s.w - 3, s.h - 3],
  ] as const)
    dot(p, s.x + dx, s.y + dy, highlight(body, 0.4));
}

/** A lightning bolt in the big sign, as runs of tube (art pixels from the sign's top left). */
const BOLT: readonly (readonly [number, number, number])[] = [
  [14, 6, 6],
  [12, 8, 6],
  [10, 10, 6],
  [8, 12, 14],
  [14, 14, 6],
  [12, 16, 6],
  [10, 18, 6],
];

/** The two signs, in world pixels: the big one on the free wall, the thin one by the shelf. */
export function signBoxes(): readonly [Rect, Rect] {
  const g = PLACES.wallGap;
  const shelf = PLACES.bookshelf;
  return [
    { x: g.x + 8, y: g.y + 4, w: g.w - 16, h: 64 },
    { x: shelf.x + shelf.w + 4, y: 26, w: 14, h: 84 },
  ];
}

/** Tubes are drawn lit: the lighting pass adds their glow, the animation a flicker. */
export function neonSigns(p: Pixels, w: World): void {
  const [big, thin] = signBoxes().map(art) as [Rect, Rect];
  const main = w.signs.main;
  const second = w.signs.second;
  rect(p, big.x, big.y, big.w, big.h, mix(0x0c0a12, w.wall.base, 0.25));
  outline(p, big.x + 1, big.y + 1, big.w - 2, big.h - 2, second);
  outline(p, big.x + 2, big.y + 2, big.w - 4, big.h - 4, shade(second, 0.5));
  const ox = big.x + Math.floor((big.w - 28) / 2);
  for (const [x, y, len] of BOLT) rect(p, ox + x, big.y + y, len, 2, main);
  // Two little bars under the bolt, like a word too small to read.
  rect(p, big.x + 6, big.y + big.h - 7, big.w - 12, 1, second);
  rect(p, big.x + 9, big.y + big.h - 5, big.w - 18, 1, second);
  rect(p, thin.x, thin.y, thin.w, thin.h, mix(0x0c0a12, w.wall.base, 0.25));
  outline(p, thin.x, thin.y, thin.w, thin.h, shade(main, 0.4));
  for (let y = thin.y + 3; y < thin.y + thin.h - 4; y += 7) {
    rect(p, thin.x + 2, y, thin.w - 4, 1, main);
    rect(p, thin.x + 3, y + 2, 1, 3, main);
    rect(p, thin.x + thin.w - 4, y + 2, 1, 2, main);
  }
}

/** Cables sag along the top of the wall to the rack (none across the floor). */
export function cables(p: Pixels, w: World): void {
  const rack = art(PLACES.serverRack);
  const win = art(PLACES.window);
  const colours = [0x14121a, mix(w.signs.main, INK, 0.5), mix(w.signs.second, INK, 0.5)];
  colours.forEach((c, i) => {
    const x0 = win.x + 6 + i * 8;
    const x1 = rack.x;
    const sag = 3 + i * 2;
    for (let x = x0; x < x1; x++) {
      const t = (x - x0) / (x1 - x0);
      dot(p, x, 2 + i + Math.round(Math.sin(t * Math.PI) * sag), c);
    }
  });
}

const HAZARD = 0xf0c030;
const HAZARD_INK = 0x1a1a1e;
const STATUS = [0xe04848, 0x58d068, 0xf0a040] as const;

/** Yellow and black warning stripes (diagonal, 4 art pixels each) over a box. */
function stripes(p: Pixels, x: number, y: number, w: number, h: number): void {
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++)
      dot(p, xx, yy, Math.floor((xx + yy) / 4) % 2 === 0 ? HAZARD : HAZARD_INK);
}

/**
 * Warning-stripe trim: along the skirting board and round the door, plus small coloured status
 * lights on the wall panels (things in front of the wall cover the ones behind them).
 */
export function hazardTrim(p: Pixels, w: World): void {
  const wall = art(PLACES.wall);
  stripes(p, wall.x, wall.h - 5, wall.w, 3);
  const d = art(PLACES.door);
  stripes(p, d.x - 3, d.y - 3, d.w + 6, 3);
  stripes(p, d.x - 3, d.y, 3, d.h);
  stripes(p, d.x + d.w, d.y, 3, d.h);
  for (let x = 14, i = 0; x < wall.w - 8; x += 56, i++) {
    const c = STATUS[i % STATUS.length] ?? HAZARD;
    rect(p, x - 1, 9, 6, 4, shade(w.wall.accent, 0.4));
    rect(p, x, 10, 2, 2, c);
    rect(p, x + 3, 10, 1, 2, i % 2 ? STATUS[1] : shade(c, 0.5));
  }
}
