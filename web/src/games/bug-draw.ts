/**
 * Bug Hunt art, drawn by code on 2-pixel steps like the office kit: a small beetle (red, or
 * gold once its step was fixed), its legs in two frames, and the flat splat after a squash.
 * Drawn around (0, 0) where the bug touches the floor, facing right.
 */
import type { Graphics } from 'pixi.js';

type G = Graphics;
const INK = 0x2b2233;

interface Shell {
  readonly body: number;
  readonly dark: number;
  readonly shine: number;
}
const RED: Shell = { body: 0xc8483a, dark: 0x8e2c25, shine: 0xf08a6e };
const GOLD: Shell = { body: 0xf2c232, dark: 0xb38b12, shine: 0xfff3b0 };

const px = (g: G, x: number, y: number, w: number, h: number, color: number): G =>
  g.rect(x, y, w, h).fill(color);

/** Six legs, three a side; `frame` 0 or 1 swaps which ones reach forward. */
function legs(g: G, frame: number, s: number): void {
  for (const [i, x] of [-6, -1, 4].entries()) {
    const dx = (i + frame) % 2 === 0 ? -1 : 1;
    px(g, (x + dx) * s, -14 * s, 2 * s, 2 * s, INK);
    px(g, (x - dx) * s, 2 * s, 2 * s, 2 * s, INK);
  }
}

/** The beetle, `scale` times the kit's 2-pixel steps. */
export function drawBug(g: G, golden: boolean, frame: number, scale = 1): void {
  const c = golden ? GOLD : RED;
  const s = scale;
  g.clear();
  legs(g, frame, s);
  // Shell with an ink outline, split down the middle.
  px(g, -8 * s, -10 * s, 14 * s, 10 * s, INK);
  px(g, -6 * s, -12 * s, 10 * s, 14 * s, INK);
  px(g, -6 * s, -8 * s, 10 * s, 6 * s, c.body);
  px(g, -4 * s, -10 * s, 6 * s, 10 * s, c.body);
  px(g, -6 * s, -6 * s, 12 * s, 2 * s, c.dark);
  px(g, -2 * s, -8 * s, 2 * s, 2 * s, c.shine);
  // Head and two feelers.
  px(g, 6 * s, -8 * s, 4 * s, 6 * s, INK);
  px(g, 10 * s, -10 * s, 2 * s, 2 * s, INK);
  px(g, 10 * s, -2 * s, 2 * s, 2 * s, INK);
  px(g, 12 * s, -12 * s, 2 * s, 2 * s, INK);
  px(g, 12 * s, 0, 2 * s, 2 * s, INK);
  if (golden) px(g, -4 * s, -12 * s, 2 * s, 2 * s, 0xffffff);
}

/** The squashed bug: a flat splat with a few drops around it. */
export function drawSplat(g: G, golden: boolean, s = 1): void {
  const c = golden ? GOLD : RED;
  g.clear();
  px(g, -10 * s, -4 * s, 20 * s, 4 * s, INK);
  px(g, -8 * s, -6 * s, 16 * s, 2 * s, INK);
  px(g, -8 * s, -4 * s, 16 * s, 2 * s, c.body);
  px(g, -14 * s, -6 * s, 2 * s, 2 * s, c.dark);
  px(g, 12 * s, -8 * s, 2 * s, 2 * s, c.dark);
  px(g, -4 * s, -10 * s, 2 * s, 2 * s, c.dark);
  px(g, 6 * s, 0, 2 * s, 2 * s, c.dark);
}
