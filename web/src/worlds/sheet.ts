/**
 * A character sheet as plain RGBA bytes (no DOM): the painted sheets are read into one of these,
 * re-drawn for a world, and handed back to the browser as a canvas. Pure.
 */
import type { Rgb } from './recipe';

export interface Sheet {
  readonly w: number;
  readonly h: number;
  /** Four bytes per pixel, row by row (ImageData order). */
  readonly rgba: Uint8ClampedArray;
}

/** The art grid of every character sheet: 32-pixel-wide frames, six to a row. */
export const FRAME_W = 32;
export const SHEET_COLS = 6;

export const copySheet = (s: Sheet): Sheet => ({
  w: s.w,
  h: s.h,
  rgba: new Uint8ClampedArray(s.rgba),
});

export const inside = (s: Sheet, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < s.w && y < s.h;

export function alphaAt(s: Sheet, x: number, y: number): number {
  return inside(s, x, y) ? (s.rgba[(y * s.w + x) * 4 + 3] ?? 0) : 0;
}

/** The colour at a pixel, or -1 where it is off the sheet or not fully drawn. */
export function rgbAt(s: Sheet, x: number, y: number): Rgb | -1 {
  if (alphaAt(s, x, y) !== 255) return -1;
  const i = (y * s.w + x) * 4;
  return ((s.rgba[i] ?? 0) << 16) | ((s.rgba[i + 1] ?? 0) << 8) | (s.rgba[i + 2] ?? 0);
}

export function put(s: Sheet, x: number, y: number, c: Rgb): void {
  if (!inside(s, x, y)) return;
  const i = (y * s.w + x) * 4;
  s.rgba[i] = (c >> 16) & 0xff;
  s.rgba[i + 1] = (c >> 8) & 0xff;
  s.rgba[i + 2] = c & 0xff;
  s.rgba[i + 3] = 255;
}

export function erase(s: Sheet, x: number, y: number): void {
  if (inside(s, x, y)) s.rgba[(y * s.w + x) * 4 + 3] = 0;
}

/** Paints only where nothing is drawn yet (gear that sits behind or around the body). */
export function putBehind(s: Sheet, x: number, y: number, c: Rgb): void {
  if (inside(s, x, y) && alphaAt(s, x, y) === 0) put(s, x, y, c);
}
