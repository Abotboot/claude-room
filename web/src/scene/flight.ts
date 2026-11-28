import type { Point } from './layout';

const MIN_MS = 600;
const MAX_MS = 2_000;
const MS_PER_PX = 1.6;
const MAX_ARC = 70;

export interface FlightPoint extends Point {
  /** Heading in radians, so the plane's nose follows the arc. */
  readonly angle: number;
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Height of the arc above the straight line at progress t (0 at both ends). */
const arcAt = (from: Point, to: Point, t: number) =>
  Math.min(MAX_ARC, Math.hypot(to.x - from.x, to.y - from.y) * 0.25) * 4 * t * (1 - t);

const rawAt = (from: Point, to: Point, t: number): Point => ({
  x: from.x + (to.x - from.x) * t,
  y: from.y + (to.y - from.y) * t - arcAt(from, to, t),
});

/** Where a paper plane is at progress t (0..1): an arc snapped to whole pixels. */
export function flightPoint(from: Point, to: Point, progress: number): FlightPoint {
  const t = clamp01(progress);
  const here = rawAt(from, to, t);
  const ahead = rawAt(from, to, Math.min(1, t + 0.02));
  const behind = rawAt(from, to, Math.max(0, t - 0.02));
  const angle = Math.atan2(ahead.y - behind.y, ahead.x - behind.x);
  return { x: Math.round(here.x), y: Math.round(here.y), angle };
}

/** Flight time grows with distance but stays short enough to read as a quick note. */
export function flightMs(from: Point, to: Point): number {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  return Math.round(Math.min(MAX_MS, Math.max(MIN_MS, dist * MS_PER_PX)));
}
