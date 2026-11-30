/**
 * The arcade cabinet and its little score board, drawn by code with plain rectangles on
 * 2-pixel steps like the kit. They stand on the open floor at the lower left, clear of the
 * lamp, the plants and the desks. World pixels (1080×810).
 */
import type { Graphics } from 'pixi.js';
import type { Rect } from '../scene/layout';
import { GLYPH_H, textCells } from './arcade/pixel-font';

type G = Graphics;
const INK = 0x2b2233;
const CREAM = 0xfff3d6;
const SCALE = 2;

const px = (g: G, x: number, y: number, w: number, h: number, color: number): G =>
  g.rect(x, y, w, h).fill(color);

const box = (g: G, x: number, y: number, w: number, h: number, color: number): G =>
  px(px(g, x, y, w, h, INK), x + 2, y + 2, w - 4, h - 4, color);

export const CABINET: Rect = { x: 114, y: 590, w: 52, h: 100 };
export const BOARD: Rect = { x: 172, y: 584, w: 56, h: 60 };
/** Where both meet the floor. */
export const ARCADE_FOOT = CABINET.y + CABINET.h;
/** The click area: the cabinet and the board beside it. */
export const ARCADE_RECT: Rect = { x: 110, y: 580, w: 122, h: 112 };

/** One colour per game on the board, in the arcade's order (Merge, Dash, Squash). */
export const GAME_MARKS = [0xe0644a, 0x5b9be0, 0x62b86f] as const;

export function drawCabinet(g: G): void {
  const { x, y, w } = CABINET;
  // Marquee with stripes, then the purple body.
  box(g, x - 2, y, w + 4, 18, 0xf2c232);
  for (let sx = x + 4; sx < x + w - 2; sx += 12) px(g, sx, y + 6, 6, 6, 0xe0644a);
  box(g, x, y + 16, w, 82, 0x5a3d7a);
  px(g, x + 4, y + 20, 4, 74, 0x7a58a0);
  // The screen, with a few coloured code lines on it.
  box(g, x + 8, y + 22, w - 16, 30, 0x1d1826);
  px(g, x + 14, y + 28, 10, 4, 0xe0644a);
  px(g, x + 26, y + 28, 8, 4, 0xf2c232);
  px(g, x + 14, y + 36, 16, 4, 0x62b86f);
  px(g, x + 14, y + 44, 6, 4, 0x5b9be0);
  px(g, x + 22, y + 44, 12, 4, 0x5b9be0);
  // Control panel: a joystick and two buttons.
  box(g, x - 2, y + 54, w + 4, 14, 0x3a2f49);
  px(g, x + 10, y + 50, 2, 8, INK);
  px(g, x + 8, y + 48, 6, 4, 0xe0644a);
  px(g, x + 28, y + 58, 6, 4, 0xf2c232);
  px(g, x + 38, y + 58, 6, 4, 0x5b9be0);
  // Coin door and feet.
  box(g, x + 18, y + 74, 16, 16, 0x3a2f49);
  px(g, x + 24, y + 78, 4, 6, 0xf2c232);
  px(g, x, y + 96, w, 4, INK);
}

function drawText(g: G, text: string, x: number, y: number, color = CREAM): void {
  for (const [cx, cy] of textCells(text))
    px(g, x + cx * SCALE, y + cy * SCALE, SCALE, SCALE, color);
}

/** The score board on its post: each game's colour and best score (0 until played). */
export function drawBoard(g: G, bests: readonly string[]): void {
  const { x, y, w, h } = BOARD;
  px(g, x + w / 2 - 2, y + h, 4, ARCADE_FOOT - (y + h), INK);
  px(g, x + w / 2 - 8, ARCADE_FOOT - 4, 16, 4, INK);
  box(g, x, y, w, h, 0x1d1826);
  drawText(g, 'HI', x + 6, y + 4, 0xf2c232);
  bests.forEach((text, i) => {
    const ry = y + 18 + i * (GLYPH_H * SCALE + 4);
    px(g, x + 6, ry + 2, 6, 6, GAME_MARKS[i] ?? CREAM);
    drawText(g, text, x + 16, ry);
  });
}
