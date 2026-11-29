/** Desks, chairs, monitors, the boss desk and the bookshelf. Pure (writes a pixel buffer). */
import type { Desk } from '../scene/layout';
import { bevel, highlight, mix, outline, rect, recolour, shade, type Pixels } from './pixels';
import { art, ART_SCALE, PLACES } from './places';
import type { World } from './recipe';

const INK = 0x1c1715;
/** Art pixels of desk legs under each desk's front panel. */
const LEGS = 8;

/** A soft dithered shadow on the floor under furniture. */
export function floorShadow(p: Pixels, x: number, y: number, w: number, h: number): void {
  recolour(p, x, y, w, h, (c, xx, yy) =>
    (xx + yy) % 2 === 0 || yy === y ? shade(c, 0.28) : shade(c, 0.12),
  );
}

/** A chair seen from behind: a padded back in a frame, on a short post. */
function chair(p: Pixels, w: World, cx: number, top: number, width = 18, height = 20): void {
  const x = cx - Math.floor(width / 2);
  bevel(p, x, top, width, height, w.chairs.frame, INK);
  bevel(p, x + 2, top + 2, width - 4, height - 5, w.chairs.seat);
  rect(p, x + 4, top + 4, width - 8, 1, highlight(w.chairs.seat, 0.3));
  rect(p, x + 4, top + height - 6, width - 8, 1, shade(w.chairs.seat, 0.2));
  rect(p, cx - 1, top + height, 2, 3, w.chairs.frame);
}

/** Under the panel: legs, or (a hovering console) a light strip and a glow on the floor. */
function deskBase(p: Pixels, w: World, front: { x: number; y: number; w: number }, panelH: number) {
  if (w.desks.style === 'hover') {
    rect(p, front.x + 4, front.y + panelH - 3, front.w - 8, 1, w.desks.glow);
    const y = front.y + panelH + 3;
    recolour(p, front.x + 6, y, front.w - 12, 3, (c, x, yy) =>
      (x + yy) % 2 === 0 || yy === y + 1 ? mix(c, w.desks.glow, 0.45) : mix(c, w.desks.glow, 0.2),
    );
    return;
  }
  for (const lx of [front.x + 2, front.x + front.w - 5]) {
    rect(p, lx, front.y + panelH, 3, LEGS - 2, shade(w.desks.front, 0.3));
    rect(p, lx, front.y + panelH, 1, LEGS - 2, INK);
  }
}

function monitor(p: Pixels, w: World, desk: Desk): void {
  const s = art(desk.screen);
  const f = w.monitors.frame;
  bevel(p, s.x - 2, s.y - 2, s.w + 4, s.h + 4, f, INK);
  rect(p, s.x, s.y, s.w, s.h, 0x181e26); // the code draws the live screen here
  const mid = s.x + Math.floor(s.w / 2);
  rect(p, mid - 2, s.y + s.h + 2, 4, 3, shade(f, 0.2));
  rect(p, mid - 6, s.y + s.h + 5, 12, 1, f);
}

function desk(p: Pixels, w: World, d: Desk): void {
  const front = art(d.front);
  const topH = Math.round((d.front.y - d.screen.y - d.screen.h + 14) / ART_SCALE);
  const top = { x: front.x, y: front.y - topH, w: front.w, h: topH };
  const chairAt = { x: Math.round(d.chair.x / ART_SCALE), y: Math.round(d.chair.y / ART_SCALE) };
  chair(p, w, chairAt.x, chairAt.y - 20);
  if (w.desks.style === 'legs') floorShadow(p, front.x + 2, front.y + front.h - 3, front.w, 3);
  bevel(p, top.x, top.y, top.w, top.h, w.desks.top, INK);
  // The desk front is cut out and drawn over seated people: an opaque panel, then legs.
  const panelH = front.h - LEGS;
  rect(p, front.x, front.y, front.w, panelH, w.desks.front);
  rect(p, front.x, front.y, front.w, 2, shade(w.desks.top, 0.25));
  outline(p, front.x, front.y, front.w, panelH, INK);
  for (const dx of [6, front.w - 26]) {
    outline(p, front.x + dx, front.y + 5, 20, panelH - 9, shade(w.desks.front, 0.3));
    rect(p, front.x + dx + 8, front.y + 8, 4, 1, highlight(w.desks.front, 0.35));
  }
  deskBase(p, w, front, panelH);
  monitor(p, w, d);
  // Keyboard in front of the chair, a mug at the far end.
  rect(p, chairAt.x - 8, top.y + 4, 16, 4, shade(w.monitors.frame, 0.1));
  for (let k = 0; k < 7; k++)
    rect(p, chairAt.x - 7 + k * 2, top.y + 5, 1, 1, highlight(w.monitors.frame, 0.4));
  mug(p, w, top.x + top.w - 11, top.y + 2);
}

/** A mug at the far end of the desk, with a handle. */
function mug(p: Pixels, w: World, x: number, y: number): void {
  const c = mix(w.plants.pot, 0xfbf3e2, 0.35);
  rect(p, x, y, 4, 5, c);
  rect(p, x, y, 4, 1, shade(c, 0.4));
  rect(p, x + 4, y + 1, 1, 3, shade(c, 0.2));
  rect(p, x, y + 4, 4, 1, shade(c, 0.25));
}

function bossDesk(p: Pixels, w: World): void {
  const b = art(PLACES.bossDesk);
  const cx = b.x + Math.floor(b.w / 2);
  chair(p, w, cx, b.y + 8, 28, 28);
  rect(p, cx - 10, b.y + 6, 20, 3, highlight(w.chairs.seat, 0.3));
  const topY = b.y + 34;
  floorShadow(p, b.x + 6, b.y + b.h - 1, b.w - 8, 3);
  bevel(p, b.x + 2, topY, b.w - 4, 20, w.desks.top, INK);
  const frontY = topY + 20;
  rect(p, b.x + 2, frontY, b.w - 4, b.y + b.h - frontY - 2, w.desks.front);
  outline(p, b.x + 2, frontY, b.w - 4, b.y + b.h - frontY - 2, INK);
  rect(p, b.x + 2, frontY, b.w - 4, 2, shade(w.desks.top, 0.25));
  // A name plate where the "BOSS" label sits.
  const label = {
    x: Math.round(PLACES.bossLabel.x / ART_SCALE),
    y: Math.round(PLACES.bossLabel.y / ART_SCALE),
  };
  rect(p, label.x - 18, label.y - 6, 36, 11, shade(w.desks.front, 0.35));
  outline(p, label.x - 18, label.y - 6, 36, 11, mix(w.door.handle, INK, 0.3));
}

function bookshelf(p: Pixels, w: World): void {
  const s = art(PLACES.bookshelf);
  const wood = w.shelves.wood;
  bevel(p, s.x + 1, s.y, s.w - 2, s.h - 1, wood, INK);
  const rows = 4;
  const rowH = Math.floor((s.h - 6) / rows);
  for (let r = 0; r < rows; r++) {
    const y = s.y + 3 + r * rowH;
    rect(p, s.x + 4, y, s.w - 8, rowH - 3, shade(wood, 0.45));
    let x = s.x + 5;
    let i = r * 3;
    while (x < s.x + s.w - 7) {
      const bw = 2 + (i % 3);
      const bh = rowH - 5 - ((i * 7) % 4);
      const c = w.shelves.books[i % w.shelves.books.length] ?? wood;
      rect(p, x, y + rowH - 3 - bh, bw, bh, c);
      rect(p, x, y + rowH - 3 - bh, bw, 1, highlight(c, 0.3));
      x += bw + (i % 5 === 0 ? 2 : 0);
      i++;
    }
    rect(p, s.x + 3, y + rowH - 3, s.w - 6, 2, highlight(wood, 0.15));
  }
}

export function drawFurniture(p: Pixels, w: World): void {
  bookshelf(p, w);
  bossDesk(p, w);
  PLACES.desks.forEach((d) => desk(p, w, d));
}
