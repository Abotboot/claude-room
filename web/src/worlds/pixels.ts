/**
 * A tiny pixel toolkit over a plain colour buffer (no DOM), so drawn worlds look like pixel
 * art: filled boxes, outlines, dithered gradients, pattern fills, shade and highlight, and a
 * 2x upscale at the end. Coordinates are whole art pixels; anything off the buffer is clipped.
 *
 * A buffer is a canvas: the draw functions write into the one they are given (built fresh by
 * drawRoom for each picture), and nothing else holds on to it.
 */
import type { Rgb } from './recipe';

export interface Pixels {
  readonly w: number;
  readonly h: number;
  /** One 0xrrggbb colour per pixel, row by row. */
  readonly data: Uint32Array;
}

/** 4×4 ordered-dither thresholds (0..15). */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

export const bayer = (x: number, y: number): number => (BAYER[(y & 3) * 4 + (x & 3)] ?? 0) / 16;

export function createPixels(w: number, h: number, fill: Rgb = 0): Pixels {
  return { w, h, data: new Uint32Array(w * h).fill(fill) };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Linear mix of two colours; t = 0 gives a, t = 1 gives b. */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp(t, 0, 1);
  const ch = (s: number) => {
    const x = (a >> s) & 0xff;
    const y = (b >> s) & 0xff;
    return Math.round(x + (y - x) * k) << s;
  };
  return (ch(16) | ch(8) | ch(0)) >>> 0;
}

/** Darker by `amount` (0..1). */
export const shade = (c: Rgb, amount = 0.2): Rgb => mix(c, 0x000000, amount);
/** Lighter by `amount` (0..1). */
export const highlight = (c: Rgb, amount = 0.2): Rgb => mix(c, 0xffffff, amount);

/** Each channel multiplied (a colour filter). */
export function multiply(a: Rgb, b: Rgb): Rgb {
  const ch = (s: number) => Math.round((((a >> s) & 0xff) * ((b >> s) & 0xff)) / 255) << s;
  return (ch(16) | ch(8) | ch(0)) >>> 0;
}

/** Light added like a projector (never darker than either colour). */
export function screen(a: Rgb, b: Rgb): Rgb {
  const ch = (s: number) =>
    (255 - Math.round(((255 - ((a >> s) & 0xff)) * (255 - ((b >> s) & 0xff))) / 255)) << s;
  return (ch(16) | ch(8) | ch(0)) >>> 0;
}

export function get(p: Pixels, x: number, y: number): Rgb {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h) return 0;
  return p.data[y * p.w + x] ?? 0;
}

export function dot(p: Pixels, x: number, y: number, c: Rgb): void {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h) return;
  p.data[y * p.w + x] = c;
}

/** Calls fn for each pixel of the box that is on the buffer. */
function each(
  p: Pixels,
  x: number,
  y: number,
  w: number,
  h: number,
  fn: (x: number, y: number) => void,
): void {
  const x0 = clamp(Math.round(x), 0, p.w);
  const y0 = clamp(Math.round(y), 0, p.h);
  const x1 = clamp(Math.round(x + w), 0, p.w);
  const y1 = clamp(Math.round(y + h), 0, p.h);
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) fn(xx, yy);
}

export function rect(p: Pixels, x: number, y: number, w: number, h: number, c: Rgb): void {
  each(p, x, y, w, h, (xx, yy) => (p.data[yy * p.w + xx] = c));
}

/** A one-pixel border just inside the box. */
export function outline(p: Pixels, x: number, y: number, w: number, h: number, c: Rgb): void {
  rect(p, x, y, w, 1, c);
  rect(p, x, y + h - 1, w, 1, c);
  rect(p, x, y, 1, h, c);
  rect(p, x + w - 1, y, 1, h, c);
}

/** A box with a lit top-left edge and a shaded bottom-right edge, outlined in `ink`. */
export function bevel(
  p: Pixels,
  x: number,
  y: number,
  w: number,
  h: number,
  c: Rgb,
  ink?: Rgb,
): void {
  rect(p, x, y, w, h, c);
  rect(p, x, y, w, 1, highlight(c, 0.25));
  rect(p, x, y, 1, h, highlight(c, 0.15));
  rect(p, x, y + h - 1, w, 1, shade(c, 0.3));
  rect(p, x + w - 1, y, 1, h, shade(c, 0.2));
  if (ink !== undefined) outline(p, x - 1, y - 1, w + 2, h + 2, ink);
}

/** Every pixel coloured by fn(x, y) in box-local coordinates. */
export function pattern(
  p: Pixels,
  x: number,
  y: number,
  w: number,
  h: number,
  fn: (lx: number, ly: number) => Rgb,
): void {
  const ox = Math.round(x);
  const oy = Math.round(y);
  each(p, x, y, w, h, (xx, yy) => (p.data[yy * p.w + xx] = fn(xx - ox, yy - oy)));
}

/** From `from` to `to` in a few flat bands, dithered between them (top to bottom, or left to right). */
export function gradient(
  p: Pixels,
  x: number,
  y: number,
  w: number,
  h: number,
  from: Rgb,
  to: Rgb,
  across = false,
  bands = 6,
): void {
  const len = Math.max(1, across ? w : h);
  pattern(p, x, y, w, h, (lx, ly) => {
    const t = ((across ? lx : ly) / len) * bands;
    const band = Math.floor(t) + (t - Math.floor(t) > bayer(lx, ly) ? 1 : 0);
    return mix(from, to, band / bands);
  });
}

/** Each pixel of the box re-coloured by fn(old colour, x, y). */
export function recolour(
  p: Pixels,
  x: number,
  y: number,
  w: number,
  h: number,
  fn: (c: Rgb, x: number, y: number) => Rgb,
): void {
  each(p, x, y, w, h, (xx, yy) => {
    const i = yy * p.w + xx;
    p.data[i] = fn(p.data[i] ?? 0, xx, yy);
  });
}

/** A soft, dithered pool of light: brightest at the centre, fading out by `radius`. */
export function glow(
  p: Pixels,
  cx: number,
  cy: number,
  radius: number,
  colour: Rgb,
  strength: number,
  squash = 1,
): void {
  if (strength <= 0 || radius <= 0) return;
  recolour(p, cx - radius, cy - radius * squash, radius * 2, radius * 2 * squash, (c, x, y) => {
    const d = Math.hypot(x - cx, (y - cy) / squash) / radius;
    if (d >= 1) return c;
    const k = Math.round((1 - d) * 3) / 3; // three steps, pixel-art style
    if (k <= 0 || (k < 0.5 && bayer(x, y) > 0.5)) return c;
    return mix(c, screen(c, colour), strength * k);
  });
}

/**
 * A round pool of light in stepped rings: solid in the middle, then a fainter solid ring, then
 * a 2x2 checker, then a sparse 4x4 ordered dither at the edge (pixel-art falloff).
 */
export function halo(
  p: Pixels,
  cx: number,
  cy: number,
  radius: number,
  colour: Rgb,
  strength: number,
  squash = 1,
): void {
  if (strength <= 0 || radius <= 0) return;
  recolour(p, cx - radius, cy - radius * squash, radius * 2, radius * 2 * squash, (c, x, y) => {
    const d = Math.hypot(x - cx + 0.5, (y - cy + 0.5) / squash) / radius;
    const k = ringStrength(d, x, y);
    return k > 0 ? mix(c, screen(c, colour), strength * k) : c;
  });
}

/** How much light each ring of a halo gets at distance d (0 centre, 1 edge). */
function ringStrength(d: number, x: number, y: number): number {
  if (d >= 1) return 0;
  if (d < 0.35) return 1;
  if (d < 0.6) return 0.6;
  if (d < 0.8) return (x + y) % 2 === 0 ? 0.45 : 0;
  return bayer(x, y) < 0.25 ? 0.35 : 0;
}

/**
 * Light spilling forward from a screen: a wedge `rows` tall that widens one pixel a side per
 * row and fades in three ordered-dither steps.
 */
export function wedge(
  p: Pixels,
  cx: number,
  y: number,
  halfWidth: number,
  rows: number,
  colour: Rgb,
  strength: number,
): void {
  if (strength <= 0 || rows <= 0) return;
  for (let i = 0; i < rows; i++) {
    const half = halfWidth + i;
    const fade = 1 - i / rows;
    recolour(p, cx - half, y + i, half * 2, 1, (c, x, yy) => {
      const edge = Math.abs(x - cx + 0.5) / half;
      const k = fade * (edge > 0.8 ? 0.5 : 1);
      if (k < 0.34 && bayer(x, yy) > 0.25) return c;
      if (k < 0.67 && (x + yy) % 2 === 1) return c;
      return mix(c, screen(c, colour), strength * Math.max(0.34, k));
    });
  }
}

/** Twice the size, each pixel a 2×2 block (crisp, no smoothing). */
export function upscale2(p: Pixels): Pixels {
  const out = createPixels(p.w * 2, p.h * 2);
  for (let y = 0; y < out.h; y++) {
    const row = (y >> 1) * p.w;
    for (let x = 0; x < out.w; x++) out.data[y * out.w + x] = p.data[row + (x >> 1)] ?? 0;
  }
  return out;
}

/** FNV-1a over every pixel: the same picture always gives the same number. */
export function pixelHash(p: Pixels): string {
  let h = 2166136261;
  for (const c of p.data) {
    h = Math.imul(h ^ (c & 0xff), 16777619);
    h = Math.imul(h ^ ((c >> 8) & 0xff), 16777619);
    h = Math.imul(h ^ ((c >> 16) & 0xff), 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** RGBA bytes for ImageData (fully opaque). */
export function toRgba(p: Pixels): Uint8ClampedArray {
  const out = new Uint8ClampedArray(p.w * p.h * 4);
  p.data.forEach((c, i) => {
    out[i * 4] = (c >> 16) & 0xff;
    out[i * 4 + 1] = (c >> 8) & 0xff;
    out[i * 4 + 2] = c & 0xff;
    out[i * 4 + 3] = 255;
  });
  return out;
}
