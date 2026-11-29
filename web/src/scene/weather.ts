/** Rain on the office window: when it rains and how drops move. Pure. */

export interface Drop {
  readonly x: number;
  readonly y: number;
}
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The two glass panes of the office window (measured on the background art). */
export const WINDOW_PANES: readonly Box[] = [
  { x: 670, y: 18, w: 102, h: 88 },
  { x: 784, y: 18, w: 98, h: 88 },
];

/** Roughly this share of hours are rainy. */
export const RAIN_SHARE = 0.25;
const FALL_PX_PER_S = 140;
const DRIFT_PX_PER_S = -28;

/** FNV-1a: a stable per-hour coin flip that every tab agrees on. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export function isRaining(d: Date): boolean {
  const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${d.getHours()}`;
  return hash(key) % 1000 < RAIN_SHARE * 1000;
}

const wrap = (v: number, start: number, size: number) =>
  start + ((((v - start) % size) + size) % size);

export function stepDrops(drops: readonly Drop[], box: Box, dtMs: number): Drop[] {
  const s = dtMs / 1000;
  return drops.map((d) => ({
    x: wrap(d.x + DRIFT_PX_PER_S * s, box.x, box.w),
    y: wrap(d.y + FALL_PX_PER_S * s, box.y, box.h),
  }));
}
