/**
 * Games add-on art, drawn by code with plain rectangles on 2-pixel steps like the kit: the
 * shop counter and every upgrade the shop sells. World pixels (1080×810).
 */
import type { Graphics } from 'pixi.js';
import type { ShopItem } from '../../../src/shared/shop-catalog';
import { LAYOUT, type Rect } from '../scene/layout';

type G = Graphics;
const INK = 0x2b2233;
const CREAM = 0xfff3d6;

const px = (g: G, x: number, y: number, w: number, h: number, color: number): G =>
  g.rect(x, y, w, h).fill(color);

/** A box with a 2px ink outline. */
const box = (g: G, x: number, y: number, w: number, h: number, color: number): G =>
  px(px(g, x, y, w, h, INK), x + 2, y + 2, w - 4, h - 4, color);

/** The shop counter by the left wall, and where its click area is. */
export const COUNTER: Rect = { x: 100, y: 404, w: 108, h: 112 };
export const COUNTER_FOOT = COUNTER.y + COUNTER.h;

export function drawCounter(g: G): void {
  const { x, y, w } = COUNTER;
  // Two posts holding a striped awning.
  px(g, x + 6, y + 14, 4, 54, INK);
  px(g, x + w - 10, y + 14, 4, 54, INK);
  box(g, x - 4, y, w + 8, 18, CREAM);
  for (let sx = x - 2; sx < x + w + 2; sx += 16) px(g, sx, y + 2, 8, 14, 0xd9573b);
  for (let sx = x - 2; sx < x + w + 2; sx += 8) px(g, sx, y + 16, 4, 4, INK);
  // The counter, its dark top and a big coin on the front.
  px(g, x - 2, y + 60, w + 4, 8, INK);
  box(g, x, y + 66, w, 46, 0x9a6a3e);
  px(g, x + 4, y + 70, w - 8, 4, 0xb8854f);
  box(g, x + 42, y + 76, 24, 24, 0xf2c232);
  px(g, x + 48, y + 82, 12, 4, 0xb38b12);
  px(g, x + 48, y + 90, 12, 4, 0xb38b12);
  px(g, x + 48, y + 82, 4, 12, 0xb38b12);
}

/** Where small things stand on the counter top (left, middle, right). */
const TOP = { y: COUNTER.y + 60, left: COUNTER.x + 8, mid: COUNTER.x + 42, right: COUNTER.x + 78 };

function drawLamp(g: G, it: ShopItem): void {
  const x = TOP.left;
  const bottom = TOP.y;
  px(g, x + 8, bottom - 18, 4, 18, INK);
  px(g, x + 2, bottom - 4, 16, 4, INK);
  if (it.id === 'lamp-lava') {
    box(g, x + 2, bottom - 34, 16, 20, it.accent);
    px(g, x + 6, bottom - 28, 4, 4, it.color);
    px(g, x + 10, bottom - 22, 4, 4, it.color);
    return;
  }
  box(g, x - 4, bottom - 30, 28, 14, it.color);
  for (const dx of [2, 12]) px(g, x + dx, bottom - 26, 4, 4, it.accent);
}

function drawTrophy(g: G, it: ShopItem): void {
  const x = TOP.right;
  const bottom = TOP.y;
  box(g, x, bottom - 6, 22, 6, INK);
  px(g, x + 8, bottom - 12, 6, 6, it.accent);
  box(g, x + 2, bottom - 30, 18, 18, it.color);
  px(g, x - 2, bottom - 26, 4, 8, it.color);
  px(g, x + 20, bottom - 26, 4, 8, it.color);
  px(g, x + 6, bottom - 26, 4, 6, CREAM);
}

function drawPet(g: G, it: ShopItem): void {
  if (it.id === 'pet-fish') {
    const x = TOP.mid;
    box(g, x, TOP.y - 24, 26, 24, it.accent);
    px(g, x + 8, TOP.y - 14, 8, 6, it.color);
    px(g, x + 16, TOP.y - 12, 4, 2, it.color);
    px(g, x + 2, TOP.y - 24, 22, 4, CREAM);
    return;
  }
  const x = COUNTER.x + 44;
  const y = COUNTER_FOOT + 6;
  if (it.id === 'pet-turtle') {
    box(g, x, y + 6, 30, 16, it.color);
    px(g, x + 6, y + 10, 18, 4, it.accent);
    box(g, x + 26, y + 10, 10, 10, 0x7fb35a);
    px(g, x + 30, y + 12, 2, 2, INK);
    return;
  }
  // A cat sitting in front of the counter, tail curled round.
  box(g, x, y, 22, 24, it.color);
  box(g, x + 2, y - 12, 18, 14, it.color);
  px(g, x + 2, y - 16, 4, 6, it.color);
  px(g, x + 16, y - 16, 4, 6, it.color);
  px(g, x + 6, y - 6, 2, 2, 0xf2c232);
  px(g, x + 14, y - 6, 2, 2, 0xf2c232);
  px(g, x + 6, y + 8, 10, 12, it.accent);
  px(g, x + 20, y + 18, 10, 4, it.color);
}

function drawPlant(g: G, it: ShopItem): void {
  const x = COUNTER.x - 28;
  const y = COUNTER_FOOT - 44;
  box(g, x + 2, y + 26, 22, 18, 0xc06a4a);
  if (it.id === 'plant-sunflower') {
    px(g, x + 12, y + 4, 2, 22, it.accent);
    box(g, x + 4, y - 8, 18, 16, it.color);
    px(g, x + 10, y - 2, 6, 4, 0x6b4a2f);
    return;
  }
  if (it.id === 'plant-bonsai') {
    px(g, x + 10, y + 14, 6, 12, it.accent);
    box(g, x - 2, y + 2, 30, 14, it.color);
    return;
  }
  px(g, x + 12, y + 8, 4, 18, it.accent);
  for (const [dx, dy] of [
    [-2, 4],
    [14, 2],
    [4, -4],
  ] as const)
    box(g, x + dx, y + dy, 16, 8, it.color);
}

/** A runner along the walkway between the two rows of desks. */
export const RUNNER: Rect = { x: 236, y: 522, w: 600, h: 36 };

function drawRug(g: G, it: ShopItem): void {
  const { x, y, w, h } = RUNNER;
  box(g, x, y, w, h, it.color);
  const step = it.id === 'rug-checks' ? 12 : 24;
  for (let sx = x + 6; sx < x + w - 10; sx += step * 2)
    px(
      g,
      sx,
      y + (it.id === 'rug-checks' ? 6 : 14),
      step,
      it.id === 'rug-checks' ? 12 : 8,
      it.accent,
    );
  for (let sx = x; sx < x + w; sx += 8) {
    px(g, sx, y - 4, 2, 4, it.accent);
    px(g, sx, y + h, 2, 4, it.accent);
  }
}

/** A stripe along the bottom of every desk front. */
export function drawDeskTrim(g: G, it: ShopItem, desk: number): void {
  const front = LAYOUT.desks[desk]?.front;
  if (!front) return;
  const y = front.y + front.h - 22;
  px(g, front.x + 6, y, front.w - 12, 6, it.color);
  if (it.id !== 'desk-arcade') return;
  for (let sx = front.x + 6; sx < front.x + front.w - 12; sx += 16) px(g, sx, y, 8, 6, it.accent);
}

/** A seat back over every desk chair (the person sitting there is drawn in front). */
export function drawChair(g: G, it: ShopItem, desk: number): void {
  const chair = LAYOUT.desks[desk]?.chair;
  if (!chair) return;
  const x = chair.x - 20;
  const y = chair.y - 36;
  box(g, x, y, 40, 26, it.color);
  px(g, x + 4, y + 4, 32, 4, it.accent);
  if (it.id === 'chair-throne') for (const dx of [2, 18, 34]) px(g, x + dx, y - 6, 4, 6, it.accent);
}

/** The two panes of the Classic office window: the view replaces the town at the bottom. */
const PANES: readonly Rect[] = [
  { x: 668, y: 60, w: 104, h: 50 },
  { x: 778, y: 60, w: 104, h: 50 },
];

function drawView(g: G, it: ShopItem, p: Rect): void {
  const bottom = p.y + p.h;
  if (it.id === 'window-sea') {
    px(g, p.x, bottom - 26, p.w, 26, it.color);
    px(g, p.x, bottom - 26, p.w, 2, CREAM);
    px(g, p.x, bottom - 8, p.w, 8, it.accent);
    for (let sx = p.x + 6; sx < p.x + p.w - 8; sx += 22) px(g, sx, bottom - 18, 10, 2, CREAM);
    return;
  }
  // Hills or peaks: steps that rise and fall across the pane.
  const peaks = it.id === 'window-peaks';
  for (let sx = 0; sx < p.w; sx += 4) {
    const t = (sx / p.w) * Math.PI * (peaks ? 3 : 2);
    const hgt = Math.round((peaks ? 30 : 18) + Math.sin(t) * (peaks ? 16 : 8));
    px(g, p.x + sx, bottom - hgt, 4, hgt, it.color);
    if (peaks && hgt > 38) px(g, p.x + sx, bottom - hgt, 4, 6, it.accent);
    if (!peaks) px(g, p.x + sx, bottom - 6, 4, 6, it.accent);
  }
}

export function drawWindowView(g: G, it: ShopItem): void {
  for (const p of PANES) drawView(g, it, p);
}

/** Pieces that stand in one place (desks and chairs are drawn once per desk). */
export const DRAW_ONE: Readonly<
  Partial<Record<ShopItem['category'], (g: G, it: ShopItem) => void>>
> = {
  lamp: drawLamp,
  trophy: drawTrophy,
  pet: drawPet,
  plant: drawPlant,
  rug: drawRug,
  window: drawWindowView,
};

/** Where each one-place piece meets the floor (people in front of it are drawn over it). */
export function footOf(it: ShopItem): number {
  if (it.category === 'rug' || it.category === 'window') return 1;
  if (it.category === 'pet' && it.id !== 'pet-fish') return COUNTER_FOOT + 30;
  return COUNTER_FOOT + 0.5;
}
