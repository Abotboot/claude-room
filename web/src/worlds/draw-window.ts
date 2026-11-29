/** The window and what is outside it, per time of day. Pure (writes a pixel buffer). */
import type { Theme } from '../scene/office-look';
import { bevel, dot, gradient, highlight, mix, rect, shade, type Pixels } from './pixels';
import { art, PLACES } from './places';
import type { Rgb, World } from './recipe';
import type { Rect } from '../scene/layout';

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

const dark = (t: Theme) => t === 'night' || t === 'evening';

function skyline(p: Pixels, box: Rect, t: Theme, sky: Rgb, neon: readonly Rgb[]): void {
  const rnd = seeded(7);
  const body = shade(sky, dark(t) ? 0.55 : 0.35);
  let x = box.x;
  while (x < box.x + box.w) {
    const bw = 6 + Math.floor(rnd() * 9);
    const bh = 10 + Math.floor(rnd() * (box.h * 0.6));
    const top = box.y + box.h - bh;
    rect(p, x, top, bw, bh, body);
    rect(p, x, top, bw, 1, highlight(body, 0.12));
    const lit = dark(t) ? 0xffd27a : shade(sky, 0.15);
    for (let wy = top + 2; wy < box.y + box.h - 1; wy += 3)
      for (let wx = x + 1; wx < x + bw - 1; wx += 2)
        if (rnd() < (dark(t) ? 0.35 : 0.5)) dot(p, wx, wy, lit);
    if (neon.length > 0 && rnd() < 0.5)
      rect(p, x + 1, top + 3, bw - 2, 2, neon[Math.floor(rnd() * neon.length)] ?? lit);
    x += bw + 1;
  }
}

function stars(p: Pixels, box: Rect, t: Theme): void {
  const rnd = seeded(11);
  for (let i = 0; i < box.w * 0.9; i++) {
    const c = rnd() < 0.2 ? 0xfff2c0 : 0xdfe8ff;
    dot(
      p,
      box.x + Math.floor(rnd() * box.w),
      box.y + Math.floor(rnd() * box.h),
      t === 'day' ? mix(c, 0x6080c0, 0.4) : c,
    );
  }
  // A ringed planet low on the left, a small moon on the right.
  const cx = box.x + Math.floor(box.w * 0.3);
  const cy = box.y + Math.floor(box.h * 0.62);
  const r = Math.floor(box.h * 0.26);
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const d = x * x + y * y;
      if (d > r * r) continue;
      const band = Math.floor((y + r) / 3) % 2 ? 0xd98a5a : 0xe8a86a;
      dot(p, cx + x, cy + y, x + y > r * 0.6 ? shade(band, 0.35) : band);
    }
  rect(p, cx - r - 6, cy, r * 2 + 12, 1, 0xf0d7a0);
  rect(p, cx - r - 3, cy + 1, r * 2 + 6, 1, shade(0xf0d7a0, 0.25));
  rect(p, box.x + box.w - 14, box.y + 6, 4, 4, 0xc9d1e0);
  dot(p, box.x + box.w - 13, box.y + 7, 0xffffff);
}

function forest(p: Pixels, box: Rect, t: Theme): void {
  const rnd = seeded(5);
  const snow = dark(t) ? 0xb8c4e0 : 0xf4f8ff;
  const ground = box.y + box.h - 8;
  rect(p, box.x, ground, box.w, 8, snow);
  for (let i = 0; i < 9; i++) {
    const cx = box.x + Math.floor(rnd() * box.w);
    const h = 14 + Math.floor(rnd() * 16);
    const pine = dark(t) ? 0x1d3a34 : 0x2f6b4f;
    for (let y = 0; y < h; y++) {
      const half = Math.floor((y % 7) * 0.6 + y * 0.2);
      rect(p, cx - half, ground - h + y, half * 2 + 1, 1, y % 6 === 0 ? snow : pine);
    }
    rect(p, cx - 1, ground, 2, 2, 0x5a3a2a);
  }
  for (let i = 0; i < box.w; i++)
    dot(p, box.x + Math.floor(rnd() * box.w), box.y + Math.floor(rnd() * (box.h - 8)), snow);
}

function rainNeon(p: Pixels, box: Rect, t: Theme): void {
  skyline(
    p,
    box,
    t === 'day' ? 'evening' : t,
    mix(0x241a3a, 0x10101a, 0.3),
    [0xff4fa3, 0x3fe0ff, 0xb46bff],
  );
  const rnd = seeded(13);
  for (let i = 0; i < box.w * 0.5; i++) {
    const x = box.x + Math.floor(rnd() * box.w);
    const y = box.y + Math.floor(rnd() * (box.h - 4));
    rect(p, x, y, 1, 3, 0x7fa6d6);
  }
}

function outside(p: Pixels, w: World, t: Theme, box: Rect): void {
  const [top, bottom] = w.window.sky[t];
  gradient(p, box.x, box.y, box.w, box.h, top, bottom);
  if (w.window.outside === 'city') skyline(p, box, t, bottom, []);
  else if (w.window.outside === 'stars-planet') stars(p, box, t);
  else if (w.window.outside === 'forest-snow') forest(p, box, t);
  else rainNeon(p, box, t);
}

export function drawWindow(p: Pixels, w: World, t: Theme): void {
  const win = art(PLACES.window);
  const frame = w.window.frame;
  bevel(p, win.x + 2, win.y + 2, win.w - 4, win.h - 6, frame, shade(frame, 0.55));
  const glass = glassBox();
  outside(p, w, t, glass);
  // Frame bars between and around the panes, then a sill.
  const panes = PLACES.panes.map(art);
  const [left, right] = panes;
  if (left && right) rect(p, left.x + left.w, glass.y, right.x - left.x - left.w, glass.h, frame);
  rect(p, glass.x, glass.y + Math.floor(glass.h / 2), glass.w, 1, shade(frame, 0.15));
  rect(p, win.x, win.y + win.h - 5, win.w, 3, highlight(frame, 0.1));
  rect(p, win.x, win.y + win.h - 2, win.w, 1, shade(frame, 0.45));
  // A glint in the top corner of each pane.
  for (const pane of panes) {
    rect(p, pane.x + 2, pane.y + 2, 4, 1, highlight(w.window.sky[t][0], 0.5));
    rect(p, pane.x + 2, pane.y + 3, 1, 3, highlight(w.window.sky[t][0], 0.5));
  }
}

/** The rectangle of glass in art pixels (lighting leaves it alone). */
export function glassBox(): Rect {
  const win = art(PLACES.window);
  return { x: win.x + 6, y: win.y + 6, w: win.w - 12, h: win.h - 14 };
}
