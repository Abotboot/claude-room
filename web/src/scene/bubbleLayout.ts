/**
 * Keeps speech bubbles from covering each other (e.g. three agents side by side in the boss
 * queue). Pure: takes card rectangles in world space, returns how far to lift each one.
 */

export interface BubbleBox {
  readonly x: number;
  /** Top edge. */
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A bubble never floats further than this above its head. */
export const MAX_LIFT = 120;

const overlaps = (a: BubbleBox, b: BubbleBox): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Lift per bubble (same order as the input). The lowest bubble keeps its place (ties: the
 * right-most, which is the front of the boss queue); each next one climbs just above any
 * already placed bubble it would cover.
 */
export function liftToAvoid(boxes: readonly BubbleBox[], gap = 4): number[] {
  const order = boxes
    .map((b, i) => ({ b, i }))
    .sort((p, q) => q.b.y + q.b.h - (p.b.y + p.b.h) || q.b.x - p.b.x || p.i - q.i);
  const placed: BubbleBox[] = [];
  const lifts = boxes.map(() => 0);
  for (const { b, i } of order) {
    let top = b.y;
    for (let tries = 0; tries <= placed.length; tries++) {
      const hit = placed.find((p) => overlaps({ ...b, y: top }, p));
      if (!hit) break;
      top = hit.y - gap - b.h;
    }
    const lift = Math.min(MAX_LIFT, Math.max(0, b.y - top));
    lifts[i] = lift;
    placed.push({ ...b, y: b.y - lift });
  }
  return lifts;
}
