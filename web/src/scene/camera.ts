/** Camera for the office: fit the whole room, or glide into one desk. Pure. */
import { LAYOUT, type Point } from './layout';

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export interface Camera {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

export const MAX_ZOOM = 4;
const PAD = 24;
const MARGIN = 12;
/** Seated agents' heads reach this far above the chair point. */
const HEAD_ABOVE_CHAIR = 50;
const GLIDE_MS = 140;

/** The area of desk i: the seated agent's head, the monitor and the desk front. */
export function deskRect(i: number): Rect {
  const desk = LAYOUT.desks[i];
  if (!desk) return { x: 0, y: 0, w: 0, h: 0 };
  const top = Math.min(desk.screen.y - 24, desk.chair.y - HEAD_ABOVE_CHAIR);
  const bottom = desk.front.y + desk.front.h + 8;
  return {
    x: desk.front.x - MARGIN,
    y: top,
    w: desk.front.w + MARGIN * 2,
    h: bottom - top,
  };
}

export function deskAt(p: Point): number | null {
  const i = LAYOUT.desks.findIndex((_, j) => {
    const r = deskRect(j);
    return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  });
  return i === -1 ? null : i;
}

/**
 * Where the world should sit. No focus: fit the whole office (whole or half scale steps keep
 * the pixel art crisp). Focus: zoom that rect into the area left of `reserveRight` px.
 */
export function cameraFor(
  view: { w: number; h: number },
  focus: Rect | null,
  reserveRight: number,
): Camera {
  if (!focus) {
    const raw = Math.min(view.w / LAYOUT.width, view.h / LAYOUT.height);
    const scale = raw >= 1 ? Math.floor(raw * 2) / 2 : raw;
    return {
      scale,
      x: Math.round((view.w - LAYOUT.width * scale) / 2),
      y: Math.round((view.h - LAYOUT.height * scale) / 2),
    };
  }
  const areaW = Math.max(1, view.w - reserveRight);
  const scale = Math.min((areaW - PAD * 2) / focus.w, (view.h - PAD * 2) / focus.h, MAX_ZOOM);
  return {
    scale,
    x: Math.round((areaW - focus.w * scale) / 2 - focus.x * scale),
    y: Math.round((view.h - focus.h * scale) / 2 - focus.y * scale),
  };
}

/** One frame of a smooth glide; lands exactly on the target once close. */
export function stepCamera(cur: Camera, target: Camera, dtMs: number): Camera {
  const k = 1 - Math.exp(-dtMs / GLIDE_MS);
  const next = {
    scale: cur.scale + (target.scale - cur.scale) * k,
    x: cur.x + (target.x - cur.x) * k,
    y: cur.y + (target.y - cur.y) * k,
  };
  const close =
    Math.abs(next.scale - target.scale) < 0.002 &&
    Math.abs(next.x - target.x) < 0.5 &&
    Math.abs(next.y - target.y) < 0.5;
  return close ? target : next;
}
