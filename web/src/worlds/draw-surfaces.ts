/** The big surfaces of a drawn world: wall and floor patterns. Pure (writes a pixel buffer). */
import { bayer, highlight, mix, pattern, rect, recolour, shade, type Pixels } from './pixels';
import { art, PLACES } from './places';
import type { FloorPattern, Rgb, WallPattern, World } from './recipe';

type Paint = (x: number, y: number) => Rgb;

type PaintFor = (base: Rgb, accent: Rgb) => Paint;

function panels(base: Rgb, accent: Rgb): Paint {
  return (x, y) => {
    const px = x % 28;
    if (px === 0) return shade(accent, 0.25);
    if (px === 1 || y % 50 === 8) return highlight(base, 0.12);
    // Rivets in each panel's corners: a lit dot over a shadow dot.
    if ((px === 6 || px === 21) && (y % 50 === 14 || y % 50 === 43)) return highlight(base, 0.35);
    if ((px === 7 || px === 22) && (y % 50 === 15 || y % 50 === 44)) return shade(accent, 0.3);
    if (px >= 4 && px <= 23 && y % 50 > 12 && y % 50 < 46)
      return px === 4 || px === 23 ? accent : base;
    return mix(base, accent, 0.5);
  };
}

function planks(base: Rgb, accent: Rgb): Paint {
  return (x, y) =>
    x % 9 === 0
      ? shade(accent, 0.3)
      : (x * 7 + Math.floor(y / 23) * 5) % 31 === 0
        ? accent
        : x % 18 < 9
          ? base
          : mix(base, accent, 0.35);
}

function logs(base: Rgb, accent: Rgb): Paint {
  return (x, y) => {
    const ly = y % 10;
    const row = Math.floor(y / 10);
    const c = row % 2 ? base : mix(base, accent, 0.3);
    if (ly === 0) return shade(accent, 0.45);
    if ((x * 5 + row * 41) % 97 < 2 && ly > 3 && ly < 7) return shade(c, 0.35); // a knot
    if (ly <= 2) return highlight(c, 0.15);
    return ly >= 8 ? shade(c, 0.22) : (x + row * 3) % 13 === 0 ? mix(c, accent, 0.5) : c;
  };
}

function brick(base: Rgb, accent: Rgb): Paint {
  return (x, y) => {
    const row = Math.floor(y / 5);
    const bx = (x + (row % 2) * 6) % 12;
    if (y % 5 === 4 || bx === 11) return accent;
    return (row * 13 + Math.floor((x + (row % 2) * 6) / 12) * 7) % 5 === 0
      ? shade(base, 0.12)
      : bx === 0
        ? highlight(base, 0.08)
        : base;
  };
}

function neonGrid(base: Rgb, accent: Rgb): Paint {
  return (x, y) =>
    x % 16 === 0 || y % 16 === 0
      ? accent
      : (x % 16 === 1 || y % 16 === 1) && bayer(x, y) > 0.5
        ? mix(base, accent, 0.3)
        : base;
}

const plain: PaintFor = (base) => (x, y) =>
  y < 12 && bayer(x, y) * 12 > y ? shade(base, 0.08) : base;

/** Each wall pattern's painter. */
const WALL_PAINT: Readonly<Record<WallPattern, PaintFor>> = {
  panels,
  planks,
  logs,
  brick,
  'neon-grid': neonGrid,
  plain,
};

const wallPaint = (kind: WallPattern, base: Rgb, accent: Rgb): Paint =>
  WALL_PAINT[kind](base, accent);

function floorPaint(kind: FloorPattern, base: Rgb, accent: Rgb): Paint {
  switch (kind) {
    case 'tiles':
      return (x, y) =>
        x % 16 === 0 || y % 16 === 0
          ? accent
          : (Math.floor(x / 16) + Math.floor(y / 16)) % 2
            ? mix(base, accent, 0.18)
            : base;
    case 'wood':
      return (x, y) => {
        const row = Math.floor(y / 7);
        const seam = (x + row * 37) % 64 === 0;
        if (y % 7 === 0 || seam) return shade(accent, 0.2);
        const c =
          row % 3 === 1 ? mix(base, accent, 0.45) : row % 3 === 2 ? highlight(base, 0.05) : base;
        return (x * 3 + row * 11) % 23 === 0 ? accent : c;
      };
    case 'carpet':
      return (x, y) => ((x * 5 + y * 3) % 7 === 0 || bayer(x + y, y) > 0.9 ? accent : base);
    case 'grid':
      return (x, y) =>
        x % 20 === 0 || y % 20 === 0
          ? accent
          : x % 20 === 10 && y % 20 === 10
            ? mix(base, accent, 0.5)
            : base;
    case 'metal':
      return (x, y) => {
        const lx = x % 24;
        const ly = y % 16;
        if (lx === 0 || ly === 0) return shade(base, 0.35);
        if ((lx === 2 || lx === 22) && (ly === 2 || ly === 14)) return highlight(accent, 0.3);
        return (x * 7 + y * 13) % 41 === 0
          ? mix(base, accent, 0.3)
          : ly === 1
            ? highlight(base, 0.06)
            : base;
      };
  }
}

export function drawFloor(p: Pixels, w: World): void {
  const room = art(PLACES.room);
  pattern(p, 0, 0, room.w, room.h, floorPaint(w.floor.pattern, w.floor.base, w.floor.accent));
  // Side walls: a darker strip on the left, right and bottom edges, like the painted office.
  const edge = shade(w.wall.trim, 0.2);
  rect(p, 0, 0, 7, room.h, edge);
  rect(p, room.w - 6, 0, 6, room.h, edge);
  rect(p, 0, room.h - 5, room.w, 5, edge);
}

export function drawWall(p: Pixels, w: World): void {
  const wall = art(PLACES.wall);
  pattern(
    p,
    wall.x,
    wall.y,
    wall.w,
    wall.h - 6,
    wallPaint(w.wall.pattern, w.wall.base, w.wall.accent),
  );
  // Skirting board, then a soft shadow line where the wall meets the floor.
  rect(p, wall.x, wall.h - 6, wall.w, 5, w.wall.trim);
  rect(p, wall.x, wall.h - 6, wall.w, 1, highlight(w.wall.trim, 0.25));
  rect(p, wall.x, wall.h - 1, wall.w, 1, shade(w.wall.trim, 0.4));
  recolour(p, wall.x, wall.h, wall.w, 4, (c, x, y) =>
    bayer(x, y) * 4 > y - wall.h ? shade(c, 0.22) : c,
  );
}
