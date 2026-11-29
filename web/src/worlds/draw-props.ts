/**
 * The small thing on each desk beside the worker (a mug, a candle, an energy can…), drawn in
 * the world's own colours. Each is a few art pixels standing on `base` (its bottom row) from
 * `x` (its left edge). Pure (writes a pixel buffer).
 */
import { dot, highlight, mix, rect, shade, type Pixels } from './pixels';
import type { DeskProp, Rgb, World } from './recipe';

const INK = 0x1c1715;
const CREAM = 0xfbf3e2;
const STEEL = 0xb8c0cc;

type Draw = (p: Pixels, w: World, x: number, base: number) => void;

/** An upright box with a dark outline, a lit left edge and a shaded right edge. */
function can(p: Pixels, x: number, y: number, w: number, h: number, c: Rgb): void {
  rect(p, x - 1, y - 1, w + 2, h + 2, INK);
  rect(p, x, y, w, h, c);
  rect(p, x, y, 1, h, highlight(c, 0.3));
  rect(p, x + w - 1, y, 1, h, shade(c, 0.3));
}

const mug: Draw = (p, w, x, base) => {
  const c = mix(w.plants.pot, CREAM, 0.35);
  can(p, x, base - 5, 4, 5, c);
  rect(p, x, base - 5, 4, 1, shade(c, 0.45));
  rect(p, x + 5, base - 4, 1, 3, shade(c, 0.2));
  dot(p, x + 4, base - 4, shade(c, 0.2));
};

const candle: Draw = (p, w, x, base) => {
  rect(p, x - 1, base - 1, 6, 1, w.lamps.pole);
  can(p, x, base - 6, 4, 5, CREAM);
  dot(p, x + 2, base - 7, INK);
  rect(p, x + 1, base - 9, 2, 2, 0xf2b84a);
  dot(p, x + 1, base - 9, 0xfff1c0);
};

const pinecone: Draw = (p, _w, x, base) => {
  const brown = 0x7a4a2a;
  rect(p, x, base - 6, 5, 6, INK);
  rect(p, x + 1, base - 7, 3, 1, INK);
  for (let y = base - 6; y < base; y++)
    for (let xx = x + 1; xx < x + 4; xx++)
      dot(p, xx, y, (xx + y) % 2 === 0 ? brown : highlight(brown, 0.3));
  dot(p, x + 2, base - 8, 0x3f7a4f);
};

const book: Draw = (p, w, x, base) => {
  const [a, b] = [w.shelves.books[0] ?? 0xa83a2e, w.shelves.books[1] ?? 0x2f6a46];
  rect(p, x - 1, base - 6, 9, 7, INK);
  rect(p, x, base - 2, 7, 2, a);
  rect(p, x, base - 2, 7, 1, highlight(a, 0.25));
  rect(p, x + 1, base - 5, 6, 2, b);
  rect(p, x + 1, base - 3, 6, 1, CREAM);
};

const energyCan: Draw = (p, w, x, base) => {
  can(p, x, base - 6, 3, 6, w.signs.main);
  rect(p, x, base - 6, 3, 1, STEEL);
  rect(p, x, base - 3, 3, 1, w.signs.second);
};

const figurine: Draw = (p, w, x, base) => {
  const c = w.signs.second;
  rect(p, x - 1, base - 1, 6, 1, INK);
  rect(p, x + 1, base - 8, 2, 2, highlight(c, 0.4));
  rect(p, x, base - 6, 4, 3, c);
  rect(p, x, base - 3, 1, 2, c);
  rect(p, x + 3, base - 3, 1, 2, c);
  dot(p, x + 1, base - 5, w.signs.main);
};

const coil: Draw = (p, w, x, base) => {
  const c = mix(w.signs.second, INK, 0.35);
  for (const [dx, dy] of [
    [1, -4],
    [2, -4],
    [3, -4],
    [4, -4],
    [0, -3],
    [5, -3],
    [0, -2],
    [5, -2],
    [1, -1],
    [2, -1],
    [3, -1],
    [4, -1],
  ] as const)
    dot(p, x + dx, base + dy, c);
  rect(p, x + 2, base - 3, 2, 2, shade(c, 0.4));
  rect(p, x + 6, base - 1, 2, 1, c);
};

const ration: Draw = (p, w, x, base) => {
  can(p, x, base - 4, 6, 4, STEEL);
  rect(p, x + 1, base - 3, 4, 2, w.machines.light);
  rect(p, x, base - 4, 6, 1, highlight(STEEL, 0.4));
};

const pod: Draw = (p, w, x, base) => {
  can(p, x, base - 3, 5, 3, w.plants.pot);
  rect(p, x + 2, base - 6, 1, 3, w.plants.leaf);
  rect(p, x + 1, base - 8, 3, 2, w.plants.glow);
  dot(p, x + 1, base - 8, highlight(w.plants.glow, 0.5));
};

const tool: Draw = (p, _w, x, base) => {
  rect(p, x - 1, base - 3, 9, 3, INK);
  rect(p, x, base - 2, 6, 1, STEEL);
  rect(p, x + 5, base - 3, 2, 1, STEEL);
  rect(p, x + 5, base - 1, 2, 1, STEEL);
  rect(p, x, base - 2, 2, 1, 0xf0a040);
};

const PROPS: Readonly<Record<DeskProp, Draw>> = {
  mug,
  candle,
  pinecone,
  book,
  can: energyCan,
  figurine,
  coil,
  ration,
  pod,
  tool,
};

export function deskProp(p: Pixels, w: World, prop: DeskProp, x: number, base: number): void {
  PROPS[prop](p, w, x, base);
}
