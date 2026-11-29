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

/** Whether `a`, with its top moved to `top`, overlaps `b` (no copy: runs every frame). */
const overlapsAt = (a: BubbleBox, top: number, b: BubbleBox): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && top < b.y + b.h && b.y < top + a.h;

/** Same rectangles in the same order: the last lifts still hold. */
export function sameBoxes(a: readonly BubbleBox[], b: readonly BubbleBox[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((p, i) => {
    const q = b[i];
    return q !== undefined && p.x === q.x && p.y === q.y && p.w === q.w && p.h === q.h;
  });
}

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
      const hit = placed.find((p) => overlapsAt(b, top, p));
      if (!hit) break;
      top = hit.y - gap - b.h;
    }
    const lift = Math.min(MAX_LIFT, Math.max(0, b.y - top));
    lifts[i] = lift;
    placed.push({ ...b, y: b.y - lift });
  }
  return lifts;
}
