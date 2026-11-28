import { describe, expect, it } from 'vitest';
import { cameraFor, deskAt, deskRect, stepCamera, MAX_ZOOM } from '../web/src/scene/camera';
import { LAYOUT } from '../web/src/scene/layout';

describe('deskRect / deskAt', () => {
  it('covers each desk: the seated agent, the monitor and the desk front', () => {
    LAYOUT.desks.forEach((desk, i) => {
      const r = deskRect(i);
      const inside = (x: number, y: number) =>
        x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
      expect(inside(desk.chair.x, desk.chair.y - 40)).toBe(true);
      expect(inside(desk.screen.x + 1, desk.screen.y + 1)).toBe(true);
      expect(inside(desk.front.x + desk.front.w - 1, desk.front.y + desk.front.h - 1)).toBe(true);
      expect(deskAt({ x: desk.screen.x + 5, y: desk.screen.y + 5 })).toBe(i);
    });
  });

  it('desks do not overlap, and the floor between them is not a desk', () => {
    expect(deskAt({ x: 20, y: 300 })).toBeNull();
    expect(deskAt({ x: 540, y: 330 })).toBeNull(); // the boss queue spots
    const rects = LAYOUT.desks.map((_, i) => deskRect(i));
    for (let a = 0; a < rects.length; a++)
      for (let b = a + 1; b < rects.length; b++) {
        const A = rects[a]!;
        const B = rects[b]!;
        const apart = A.x + A.w <= B.x || B.x + B.w <= A.x || A.y + A.h <= B.y || B.y + B.h <= A.y;
        expect(apart).toBe(true);
      }
  });
});

describe('cameraFor', () => {
  const view = { w: 1100, h: 810 };

  it('without focus fits the whole office with crisp half-step scaling', () => {
    expect(cameraFor(view, null, 0)).toEqual({ scale: 1, x: 10, y: 0 });
    expect(cameraFor({ w: 2200, h: 1700 }, null, 0).scale).toBe(2);
  });

  it('zooms a desk into the space left of the card, centred and capped', () => {
    const r = deskRect(0);
    const cam = cameraFor(view, r, 380);
    expect(cam.scale).toBeGreaterThan(1.5);
    expect(cam.scale).toBeLessThanOrEqual(MAX_ZOOM);
    const left = cam.x + r.x * cam.scale;
    const right = cam.x + (r.x + r.w) * cam.scale;
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(view.w - 380);
    expect(Math.abs(left - (view.w - 380 - right))).toBeLessThanOrEqual(1);
  });
});

describe('stepCamera', () => {
  it('glides toward the target and lands exactly on it', () => {
    const from = { scale: 1, x: 0, y: 0 };
    const to = { scale: 3, x: -600, y: -900 };
    const mid = stepCamera(from, to, 100);
    expect(mid.scale).toBeGreaterThan(1);
    expect(mid.scale).toBeLessThan(3);
    let cam = from;
    for (let i = 0; i < 200; i++) cam = stepCamera(cam, to, 16);
    expect(cam).toEqual(to);
  });
});
