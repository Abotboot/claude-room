/**
 * Fixtures on the wall and around the room: door, whiteboard frame, clock, coffee counter,
 * server rack, terminal desk, globe, sofa and side table. Pure (writes a pixel buffer).
 */
import { C } from '../scene/palette';
import { bevel, dot, highlight, mix, outline, rect, shade, type Pixels } from './pixels';
import { floorShadow } from './draw-furniture';
import type { Rect } from '../scene/layout';
import { art, PLACES } from './places';
import type { World } from './recipe';

const INK = 0x1c1715;

function door(p: Pixels, w: World): void {
  const d = art(PLACES.door);
  bevel(p, d.x, d.y, d.w, d.h, shade(w.door.wood, 0.35), INK);
  bevel(p, d.x + 3, d.y + 3, d.w - 6, d.h - 3, w.door.wood);
  for (const py of [d.y + 8, d.y + 38])
    outline(p, d.x + 8, py, d.w - 16, 24, shade(w.door.wood, 0.25));
  rect(p, d.x + d.w - 10, d.y + 36, 3, 3, w.door.handle);
  dot(p, d.x + d.w - 10, d.y + 36, highlight(w.door.handle, 0.5));
}

function board(p: Pixels, w: World): void {
  const b = art(PLACES.board);
  const s = art(PLACES.boardSurface);
  bevel(p, b.x, b.y, b.w, b.h, w.board.frame, INK);
  // The whiteboard draws the notes over this, on the same surface colour.
  rect(p, s.x, s.y, s.w, s.h, w.board.surface);
  rect(p, s.x, s.y, s.w, 1, shade(w.board.surface, 0.15));
  rect(p, b.x + 8, b.y + b.h - 2, b.w - 16, 2, shade(w.board.frame, 0.3));
  for (const [i, c] of [C.notes.todo, C.notes.doing, C.notes.done].entries())
    rect(p, b.x + 12 + i * 5, b.y + b.h - 3, 3, 1, c);
}

function clock(p: Pixels, w: World): void {
  const c = art(PLACES.clock);
  const cx = c.x + Math.floor(c.w / 2);
  const cy = c.y + Math.floor(c.h / 2);
  const r = Math.floor(Math.min(c.w, c.h) / 2);
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y);
      if (d <= r)
        dot(
          p,
          cx + x,
          cy + y,
          d > r - 1.5 ? w.clock.rim : x + y < -r ? highlight(w.clock.face, 0.2) : w.clock.face,
        );
    }
  rect(p, cx, cy - r + 3, 1, r - 3, w.clock.rim);
  rect(p, cx, cy, r - 3, 1, w.clock.rim);
  for (const [dx, dy] of [
    [0, -r + 2],
    [r - 2, 0],
    [0, r - 2],
    [-r + 2, 0],
  ] as const)
    dot(p, cx + dx, cy + dy, shade(w.clock.face, 0.4));
}

function coffee(p: Pixels, w: World): void {
  const c = art(PLACES.coffee);
  const body = w.machines.body;
  const counterY = c.y + 26;
  floorShadow(p, c.x + 2, c.y + c.h, c.w - 2, 2);
  bevel(p, c.x, counterY, c.w, c.h - 26, mix(w.desks.front, body, 0.3), INK);
  rect(p, c.x, counterY, c.w, 3, w.desks.top);
  outline(p, c.x + 4, counterY + 6, c.w - 8, c.h - 34, shade(w.desks.front, 0.3));
  // The machine: its spout sits under where the code draws the steam.
  bevel(p, c.x + 17, c.y + 8, 18, 18, body, INK);
  rect(p, c.x + 20, c.y + 11, 12, 4, shade(body, 0.4));
  dot(p, c.x + 21, c.y + 12, w.machines.light);
  rect(p, c.x + 24, c.y + 18, 4, 4, 0xfbf3e2);
  rect(p, c.x + 5, counterY - 4, 4, 4, w.plants.pot);
  rect(p, c.x + 10, counterY - 3, 3, 3, 0xfbf3e2);
}

function rack(p: Pixels, w: World): void {
  const r = art(PLACES.serverRack);
  if (w.machines.rack === 'wood') return cabinet(p, w, r);
  const body = w.machines.body;
  bevel(p, r.x + 2, r.y + 1, r.w - 4, r.h - 3, shade(body, 0.3), INK);
  for (let y = r.y + 5; y < r.y + r.h - 6; y += 6) {
    rect(p, r.x + 5, y, r.w - 10, 4, body);
    rect(p, r.x + 5, y, r.w - 10, 1, highlight(body, 0.2));
    for (let x = r.x + 7; x < r.x + r.w - 14; x += 3) dot(p, x, y + 2, shade(body, 0.45));
  }
  floorShadow(p, r.x + 2, r.y + r.h - 2, r.w - 2, 2);
}

/**
 * The rack as a tall wooden wardrobe standing on the floor against the wall: a moulded top, two
 * doors side by side with knobs in the middle, a drawer, short feet and a shadow on the floor.
 */
function cabinet(p: Pixels, w: World, r: Rect): void {
  const wood = w.shelves.wood;
  const feet = 4;
  const bodyH = r.h - feet - 1;
  floorShadow(p, r.x + 1, r.y + r.h - 3, r.w - 1, 3);
  for (const fx of [r.x + 4, r.x + r.w - 8]) {
    rect(p, fx - 1, r.y + bodyH, 5, feet, INK);
    rect(p, fx, r.y + bodyH, 3, feet - 1, shade(wood, 0.35));
  }
  bevel(p, r.x + 3, r.y + 3, r.w - 6, bodyH - 3, wood, INK);
  bevel(p, r.x + 1, r.y, r.w - 2, 4, highlight(wood, 0.1), INK);
  const doorTop = r.y + 7;
  const doorH = bodyH - 22;
  const half = Math.floor((r.w - 12) / 2);
  for (const dx of [r.x + 6, r.x + 7 + half]) {
    outline(p, dx, doorTop, half - 1, doorH, shade(wood, 0.35));
    outline(p, dx + 2, doorTop + 3, half - 5, doorH - 6, highlight(wood, 0.12));
  }
  const mid = r.x + Math.floor(r.w / 2);
  rect(p, mid - 3, doorTop + Math.floor(doorH / 2), 2, 3, w.door.handle);
  rect(p, mid + 1, doorTop + Math.floor(doorH / 2), 2, 3, w.door.handle);
  const drawerY = doorTop + doorH + 3;
  outline(p, r.x + 6, drawerY, r.w - 12, bodyH - drawerY + r.y - 4, shade(wood, 0.35));
  rect(p, mid - 3, drawerY + 4, 6, 1, w.door.handle);
}

function terminal(p: Pixels, w: World): void {
  const t = art(PLACES.terminalDesk);
  bevel(p, t.x + 2, t.y + 22, t.w - 4, 6, w.desks.top, INK);
  rect(p, t.x + 4, t.y + 28, t.w - 8, t.h - 30, w.desks.front);
  outline(p, t.x + 4, t.y + 28, t.w - 8, t.h - 30, INK);
  // A big terminal screen: its light is drawn by the code near the bottom left.
  bevel(p, t.x + 3, t.y + 1, t.w - 6, 22, w.monitors.frame, INK);
  rect(p, t.x + 5, t.y + 3, t.w - 10, 17, 0x181e26);
  for (let i = 0; i < 3; i++)
    rect(p, t.x + 8, t.y + 5 + i * 3, 6 + ((i * 5) % 9), 1, w.machines.light);
  floorShadow(p, t.x + 3, t.y + t.h, t.w - 4, 2);
}

/** The middle of the globe (art pixels). */
function globeCentre(): { cx: number; cy: number } {
  const g = art(PLACES.globe);
  return { cx: g.x + Math.floor(g.w / 2), cy: g.y + 9 };
}

/** True on the globe or its stand: the window's light falls round it, not over it. */
export function onGlobe(x: number, y: number): boolean {
  const { cx, cy } = globeCentre();
  const dx = x - cx;
  const dy = y - cy;
  if (dx * dx + dy * dy <= 64) return true;
  if (dx >= -1 && dx < 1 && dy >= 9 && dy < 21) return true;
  return dx >= -6 && dx < 6 && dy >= 21 && dy < 23;
}

function globe(p: Pixels, w: World): void {
  const { cx, cy } = globeCentre();
  for (let y = -8; y <= 8; y++)
    for (let x = -8; x <= 8; x++) {
      if (x * x + y * y > 64) continue;
      const land = (x * 3 + y * 5 + 40) % 11 < 4;
      dot(
        p,
        cx + x,
        cy + y,
        x + y > 5 ? shade(land ? 0x6ba368 : 0x4f7cac, 0.3) : land ? 0x6ba368 : 0x4f7cac,
      );
    }
  rect(p, cx - 1, cy + 9, 2, 12, w.lamps.pole);
  rect(p, cx - 6, cy + 21, 12, 2, w.lamps.pole);
  floorShadow(p, cx - 7, cy + 23, 14, 2);
}

function sofa(p: Pixels, w: World): void {
  const s = art(PLACES.couch);
  const t = art(PLACES.sideTable);
  floorShadow(p, s.x + 2, s.y + s.h - 2, s.w, 3);
  bevel(p, s.x, s.y + 6, s.w, 14, w.sofa.base, INK);
  bevel(p, s.x, s.y + 20, s.w, s.h - 24, shade(w.sofa.base, 0.12), INK);
  const n = 3;
  const cw = Math.floor((s.w - 12) / n);
  for (let i = 0; i < n; i++) bevel(p, s.x + 6 + i * cw, s.y + 22, cw - 2, 10, w.sofa.cushion);
  bevel(p, s.x - 2, s.y + 14, 7, s.h - 18, w.sofa.base, INK);
  bevel(p, s.x + s.w - 5, s.y + 14, 7, s.h - 18, w.sofa.base, INK);
  bevel(p, t.x + 2, t.y + 8, t.w - 4, 6, w.desks.top, INK);
  rect(p, t.x + 4, t.y + 14, 2, t.h - 18, w.desks.front);
  rect(p, t.x + t.w - 6, t.y + 14, 2, t.h - 18, w.desks.front);
  rect(p, t.x + 8, t.y + 3, 6, 5, w.plants.pot);
  rect(p, t.x + 7, t.y, 8, 3, w.plants.leaf);
}

export function drawFixtures(p: Pixels, w: World): void {
  door(p, w);
  board(p, w);
  clock(p, w);
  coffee(p, w);
  rack(p, w);
  terminal(p, w);
  globe(p, w);
  sofa(p, w);
}
