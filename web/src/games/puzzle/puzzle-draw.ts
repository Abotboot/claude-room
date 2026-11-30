/**
 * The daily puzzle's sticky note: a yellow note pinned on the back wall, just right of the
 * whiteboard, with a big question mark. Plain rectangles on 2-pixel steps like the kit.
 * World pixels (1080×810).
 */
import type { Graphics } from 'pixi.js';
import type { Rect } from '../../scene/layout';

const INK = 0x2b2233;
const PAPER = 0xf7d35c;
const FOLD = 0xd9b13c;
const PIN = 0xe0644a;

export const NOTE: Rect = { x: 408, y: 34, w: 24, h: 26 };
/** The click area: the note and a little around it, clear of the whiteboard. */
export const NOTE_RECT: Rect = { x: 404, y: 26, w: 32, h: 38 };
/** On the wall: anyone standing in the room is drawn in front of it. */
export const NOTE_FOOT = NOTE.y + NOTE.h;

const px = (g: Graphics, x: number, y: number, w: number, h: number, color: number): Graphics =>
  g.rect(x, y, w, h).fill(color);

/** The question mark, in 2×2 cells from the note's top left. */
const MARK: readonly (readonly [number, number])[] = [
  [1, 0],
  [2, 0],
  [3, 0],
  [0, 1],
  [4, 1],
  [4, 2],
  [3, 3],
  [2, 4],
  [2, 6],
];

export function drawNote(g: Graphics): void {
  const { x, y, w, h } = NOTE;
  g.rect(x + 2, y + 2, w, h).fill({ color: 0x000000, alpha: 0.25 });
  px(g, x, y, w, h, INK);
  px(g, x + 2, y + 2, w - 4, h - 4, PAPER);
  // The folded corner and the pin.
  px(g, x + w - 8, y + h - 8, 6, 6, FOLD);
  px(g, x + w / 2 - 2, y - 2, 4, 4, PIN);
  for (const [cx, cy] of MARK) px(g, x + 6 + cx * 2, y + 6 + cy * 2, 2, 2, INK);
}
