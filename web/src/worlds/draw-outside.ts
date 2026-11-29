/**
 * What is outside the window, per time of day: a city, space with a planet, a snowy pine forest
 * or a rainy neon city. Each changes with the time: the sun rises and sets, the planet turns,
 * snow falls at night and the city lights up after dark. Pure (writes a pixel buffer).
 */
import type { Rect } from '../scene/layout';
import type { Theme } from '../scene/office-look';
import { dot, glow, highlight, mix, rect, shade, type Pixels } from './pixels';
import type { Rgb } from './recipe';

/** A small seeded random source: the same seed always draws the same scene. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const dark = (t: Theme): boolean => t === 'night' || t === 'evening';

/** A filled disc. */
function disc(p: Pixels, cx: number, cy: number, r: number, c: (x: number, y: number) => Rgb) {
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r) dot(p, cx + x, cy + y, c(x, y));
}

export function skyline(p: Pixels, box: Rect, t: Theme, sky: Rgb, neon: readonly Rgb[]): void {
  const rnd = seeded(7);
  const body = shade(sky, dark(t) ? 0.55 : 0.35);
  const lit = dark(t) ? 0xffd27a : shade(sky, 0.15);
  let x = box.x;
  while (x < box.x + box.w) {
    const bw = 6 + Math.floor(rnd() * 9);
    const top = box.y + box.h - (10 + Math.floor(rnd() * (box.h * 0.6)));
    rect(p, x, top, bw, box.y + box.h - top, body);
    rect(p, x, top, bw, 1, highlight(body, 0.12));
    for (let wy = top + 2; wy < box.y + box.h - 1; wy += 3)
      for (let wx = x + 1; wx < x + bw - 1; wx += 2)
        if (rnd() < (dark(t) ? 0.35 : 0.5)) dot(p, wx, wy, lit);
    const sign = neon[Math.floor(rnd() * neon.length)];
    if (sign !== undefined && rnd() < (dark(t) ? 0.7 : 0.35))
      rect(p, x + 1, top + 3, bw - 2, 2, t === 'day' ? mix(sign, body, 0.45) : sign);
    x += bw + 1;
  }
}

interface PlanetLook {
  /** Planet centre as a share of the glass box, and its radius as a share of the height. */
  readonly at: readonly [number, number, number];
  /** Where the light comes from (x, y, toward the viewer). */
  readonly light: readonly [number, number, number];
  readonly bands: readonly [Rgb, Rgb];
  /** The sun, as a share of the glass box (null: behind the planet or set). */
  readonly sun: readonly [number, number] | null;
}

/** The planet turns through the day: sunrise on its edge, full light, a red dusk, a dark crescent. */
const PLANET: Readonly<Record<Theme, PlanetLook>> = {
  morning: {
    at: [0.28, 0.6, 0.3],
    light: [1, -0.2, 0.25],
    bands: [0xe8a86a, 0xd98a5a],
    sun: [0.9, 0.25],
  },
  day: {
    at: [0.3, 0.55, 0.3],
    light: [0.5, -0.5, 0.8],
    bands: [0xf0b878, 0xdc965e],
    sun: [0.86, 0.18],
  },
  evening: {
    at: [0.34, 0.66, 0.36],
    light: [-1, -0.1, 0.15],
    bands: [0xe07858, 0xb85a48],
    sun: null,
  },
  night: { at: [0.3, 0.62, 0.3], light: [1, 0, -0.35], bands: [0xc9b0a0, 0xa89080], sun: null },
};

function planet(p: Pixels, box: Rect, t: Theme): void {
  const look = PLANET[t];
  const [ax, ay, ar] = look.at;
  const cx = box.x + Math.floor(box.w * ax);
  const cy = box.y + Math.floor(box.h * ay);
  const r = Math.floor(box.h * ar);
  const [lx, ly, lz] = look.light;
  const len = Math.hypot(lx, ly, lz);
  const night = 0x141626;
  disc(p, cx, cy, r, (x, y) => {
    const nx = x / r;
    const ny = y / r;
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const k = (nx * lx + ny * ly + nz * lz) / len;
    const band = Math.floor((y + r) / 3) % 2 ? look.bands[1] : look.bands[0];
    if (k <= 0) return (x * 7 + y * 13) % 29 === 0 && t === 'night' ? 0xffd27a : night;
    return k < 0.25 ? mix(band, night, 0.6) : k < 0.6 ? shade(band, 0.18) : band;
  });
  // The ring in front, lit to match.
  const ring = t === 'night' ? 0x6a6070 : t === 'evening' ? 0xe0a080 : 0xf0d7a0;
  rect(p, cx - r - 6, cy, r * 2 + 12, 1, ring);
  rect(p, cx - r - 3, cy + 1, r * 2 + 6, 1, shade(ring, 0.25));
  if (look.sun) {
    const [sx, sy] = look.sun;
    const x = box.x + Math.floor(box.w * sx);
    const y = box.y + Math.floor(box.h * sy);
    glow(p, x, y, 9, 0xfff2c0, 0.6);
    disc(p, x, y, 3, () => 0xfffbe8);
  }
}

export function stars(p: Pixels, box: Rect, t: Theme): void {
  const rnd = seeded(11);
  const count = box.w * (t === 'night' ? 1.2 : 0.8);
  for (let i = 0; i < count; i++) {
    const c = rnd() < 0.2 ? 0xfff2c0 : 0xdfe8ff;
    const x = box.x + Math.floor(rnd() * box.w);
    const y = box.y + Math.floor(rnd() * box.h);
    dot(p, x, y, t === 'day' ? mix(c, 0x6080c0, 0.45) : c);
  }
  if (t === 'night' || t === 'evening') {
    // A faint nebula across the top of the right pane.
    for (let i = 0; i < 40; i++) {
      const x = box.x + Math.floor(box.w * (0.55 + rnd() * 0.45));
      const y = box.y + 3 + Math.floor(rnd() * 10 + (x - box.x) * 0.06);
      dot(p, x, y, t === 'night' ? 0x5a3a8a : 0x7a4a7a);
    }
  }
  planet(p, box, t);
  rect(p, box.x + box.w - 14, box.y + box.h - 12, 4, 4, 0xc9d1e0);
  dot(p, box.x + box.w - 13, box.y + box.h - 11, 0xffffff);
}

/** The low sun (morning, evening) or the moon (night) over the trees. */
function forestLight(p: Pixels, box: Rect, t: Theme, ground: number): void {
  if (t === 'morning') {
    const x = box.x + Math.floor(box.w * 0.78);
    glow(p, x, ground - 2, 18, 0xffd0a0, 0.7);
    disc(p, x, ground - 1, 6, () => 0xfff0c8);
  } else if (t === 'evening') {
    const x = box.x + Math.floor(box.w * 0.2);
    glow(p, x, ground - 4, 16, 0xff9a60, 0.6);
    disc(p, x, ground - 3, 5, () => 0xffc890);
  } else if (t === 'night') {
    const x = box.x + Math.floor(box.w * 0.8);
    const y = box.y + 9;
    glow(p, x, y, 10, 0xc8d8ff, 0.4);
    disc(p, x, y, 4, (dx, dy) => (dx + dy > 2 ? 0xc8d0e0 : 0xf4f6ff));
  } else {
    const rnd = seeded(23);
    for (let i = 0; i < 3; i++) {
      const cx = box.x + Math.floor(rnd() * (box.w - 16));
      const cy = box.y + 4 + Math.floor(rnd() * 10);
      rect(p, cx, cy, 14, 3, 0xffffff);
      rect(p, cx + 3, cy - 2, 7, 2, 0xffffff);
    }
  }
}

const SNOW: Readonly<Record<Theme, Rgb>> = {
  morning: 0xffe4d8,
  day: 0xf4f8ff,
  evening: 0xf0c8b0,
  night: 0xa8b4d8,
};

export function forest(p: Pixels, box: Rect, t: Theme): void {
  const rnd = seeded(5);
  const snow = SNOW[t];
  const ground = box.y + box.h - 8;
  forestLight(p, box, t, ground);
  rect(p, box.x, ground, box.w, 8, snow);
  const pine = t === 'night' ? 0x16302c : t === 'day' ? 0x2f6b4f : 0x24483e;
  for (let i = 0; i < 10; i++) {
    const cx = box.x + Math.floor(rnd() * box.w);
    const h = 14 + Math.floor(rnd() * 16);
    for (let y = 0; y < h; y++) {
      const half = Math.floor((y % 7) * 0.6 + y * 0.2);
      rect(p, cx - half, ground - h + y, half * 2 + 1, 1, y % 6 === 0 ? snow : pine);
    }
    rect(p, cx - 1, ground, 2, 2, 0x5a3a2a);
  }
  if (t !== 'night') return;
  // Snow falls at night (the animation adds moving flakes on top).
  for (let i = 0; i < box.w * 0.8; i++)
    dot(p, box.x + Math.floor(rnd() * box.w), box.y + Math.floor(rnd() * (box.h - 8)), 0xf4f8ff);
}

const NEON: readonly Rgb[] = [0xff4fa3, 0x3fe0ff, 0xb46bff];

export function rainNeon(p: Pixels, box: Rect, t: Theme): void {
  const sky = t === 'day' ? 0x5a5a72 : t === 'morning' ? 0x4a3a62 : 0x241a3a;
  skyline(p, { ...box, h: box.h - 5 }, t === 'day' ? 'day' : 'night', sky, NEON);
  // The wet street: neon smeared in the puddles.
  const street = box.y + box.h - 5;
  rect(p, box.x, street, box.w, 5, t === 'day' ? 0x3a3a4a : 0x14101e);
  const rnd = seeded(13);
  for (let x = box.x; x < box.x + box.w; x += 3)
    if (rnd() < 0.5) rect(p, x, street + 1 + Math.floor(rnd() * 3), 2, 1, NEON[x % 3] ?? 0xff4fa3);
  const drop = t === 'day' ? 0x9ab0d0 : 0x7fa6d6;
  for (let i = 0; i < box.w * 0.6; i++) {
    const x = box.x + Math.floor(rnd() * box.w);
    const y = box.y + Math.floor(rnd() * (box.h - 8));
    rect(p, x, y, 1, 3, drop);
  }
}
