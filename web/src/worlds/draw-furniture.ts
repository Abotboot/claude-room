/** Desks, chairs, monitors, the boss desk and the bookshelf. Pure (writes a pixel buffer). */
import type { Desk } from '../scene/layout';
import { bevel, highlight, mix, outline, rect, recolour, shade, type Pixels } from './pixels';
import { bossChair, bossDeskItems, bossTop } from './draw-boss';
import { deskProp } from './draw-props';
import { art, ART_SCALE, PLACES } from './places';
import type { World } from './recipe';

const INK = 0x1c1715;
/** Art pixels of desk legs under each desk's front panel. */
export const LEGS = 8;
/**
 * How far (art pixels) the desk top runs down into the desk front box. That box is drawn over
 * seated people, so the keyboard and the desk prop there sit in front of the worker's hands,
 * as they do in Classic.
 */
export const DESK_LIP = 6;

type Box = { x: number; y: number; w: number; h: number };

/** A soft dithered shadow on the floor under furniture. */
export function floorShadow(p: Pixels, x: number, y: number, w: number, h: number): void {
  recolour(p, x, y, w, h, (c, xx, yy) =>
    (xx + yy) % 2 === 0 || yy === y ? shade(c, 0.28) : shade(c, 0.12),
  );
}

/** A chair back behind the worker: a dark rounded frame with a padded cushion in the seat colour. */
function chair(p: Pixels, w: World, cx: number, top: number, width = 18, height = 20): void {
  const x = cx - Math.floor(width / 2);
  const frame = w.chairs.frame;
  const pad = mix(w.chairs.seat, frame, 0.4);
  rect(p, x + 1, top - 1, width - 2, 1, INK);
  rect(p, x - 1, top + 1, 1, height - 1, INK);
  rect(p, x + width, top + 1, 1, height - 1, INK);
  rect(p, x + 1, top, width - 2, height, frame);
  rect(p, x, top + 1, width, height - 1, frame);
  rect(p, x + 1, top, width - 2, 1, highlight(frame, 0.25));
  rect(p, x + 3, top + 3, width - 6, height - 7, pad);
  rect(p, x + 3, top + 3, width - 6, 1, highlight(pad, 0.25));
  rect(p, x + 3, top + height - 5, width - 6, 1, shade(pad, 0.3));
  rect(p, cx - 1, top + height, 2, 3, frame);
  if (w.chairs.edge === null) return;
  rect(p, x + 1, top, width - 2, 1, w.chairs.edge);
  rect(p, x, top + 1, 1, height - 2, mix(w.chairs.edge, frame, 0.4));
  rect(p, x + width - 1, top + 1, 1, height - 2, mix(w.chairs.edge, frame, 0.4));
}

/** Under the panel: legs, or (a hovering console) a light strip and a glow right under it. */
function deskBase(p: Pixels, w: World, panel: Box): void {
  const bottom = panel.y + panel.h;
  if (w.desks.style === 'hover') {
    rect(p, panel.x + 4, bottom - 2, panel.w - 8, 1, w.desks.glow);
    // Floor light right under the desk body: two rows, the lower one dithered.
    recolour(p, panel.x + 6, bottom, panel.w - 12, 1, (c) => mix(c, w.desks.glow, 0.4));
    recolour(p, panel.x + 12, bottom + 1, panel.w - 24, 1, (c, x) =>
      x % 2 === 0 ? mix(c, w.desks.glow, 0.3) : mix(c, w.desks.glow, 0.12),
    );
    return;
  }
  for (const lx of [panel.x + 2, panel.x + panel.w - 5]) {
    rect(p, lx, bottom, 3, LEGS - 2, shade(w.desks.front, 0.3));
    rect(p, lx, bottom, 1, LEGS - 2, INK);
  }
}

function monitor(p: Pixels, w: World, desk: Desk): void {
  const s = art(desk.screen);
  const f = w.monitors.frame;
  bevel(p, s.x - 2, s.y - 2, s.w + 4, s.h + 4, f, INK);
  if (w.monitors.edge !== null) outline(p, s.x - 2, s.y - 2, s.w + 4, s.h + 4, w.monitors.edge);
  // The code draws the live screen here (in the standby colour while nobody works).
  rect(p, s.x, s.y, s.w, s.h, w.monitors.standby ?? 0x181e26);
  const mid = s.x + Math.floor(s.w / 2);
  rect(p, mid - 2, s.y + s.h + 2, 4, 3, shade(f, 0.2));
  rect(p, mid - 6, s.y + s.h + 5, 12, 1, f);
}

/** The desk top box (art pixels): from behind the monitor down into the front box by the lip. */
export function deskTop(d: Desk): Box {
  const front = art(d.front);
  const topH = Math.round((d.front.y - d.screen.y - d.screen.h + 14) / ART_SCALE);
  return { x: front.x, y: front.y - topH, w: front.w, h: topH + DESK_LIP };
}

function desk(p: Pixels, w: World, d: Desk, index: number): void {
  const front = art(d.front);
  const top = deskTop(d);
  const chairAt = { x: Math.round(d.chair.x / ART_SCALE), y: Math.round(d.chair.y / ART_SCALE) };
  chair(p, w, chairAt.x, chairAt.y - 20);
  if (w.desks.style === 'legs') floorShadow(p, front.x + 2, front.y + front.h - 3, front.w, 3);
  bevel(p, top.x, top.y, top.w, top.h, w.desks.top, INK);
  // The desk front is cut out and drawn over seated people: an opaque panel, then legs.
  const panel = { x: front.x, y: front.y + DESK_LIP, w: front.w, h: front.h - LEGS - DESK_LIP };
  rect(p, panel.x, panel.y, panel.w, panel.h, w.desks.front);
  rect(p, panel.x, panel.y, panel.w, 1, shade(w.desks.top, 0.35));
  outline(p, panel.x, panel.y - 1, panel.w, panel.h + 1, INK);
  for (const dx of [6, panel.w - 26]) {
    outline(p, panel.x + dx, panel.y + 3, 20, panel.h - 6, shade(w.desks.front, 0.3));
    rect(p, panel.x + dx + 8, panel.y + 5, 4, 1, highlight(w.desks.front, 0.35));
  }
  deskBase(p, w, panel);
  monitor(p, w, d);
  keyboard(p, w, chairAt.x, front.y + 1);
  const prop = w.desks.props[index % w.desks.props.length];
  if (prop) deskProp(p, w, prop, chairAt.x + 12, front.y + 4);
}

/** The keyboard in front of the worker's hands, on the desk lip. */
function keyboard(p: Pixels, w: World, cx: number, y: number): void {
  const body = mix(w.monitors.frame, 0xe8e4dc, 0.7);
  outline(p, cx - 10, y - 1, 20, 6, mix(w.monitors.frame, INK, 0.4));
  rect(p, cx - 9, y, 18, 4, body);
  rect(p, cx - 9, y + 3, 18, 1, shade(body, 0.3));
  for (let k = 0; k < 8; k++) rect(p, cx - 8 + k * 2, y + 1, 1, 1, shade(body, 0.25));
  rect(p, cx - 4, y + 2, 8, 1, shade(body, 0.2));
}

function bossDesk(p: Pixels, w: World): void {
  const b = art(PLACES.bossDesk);
  const cx = b.x + Math.floor(b.w / 2);
  bossChair(p, w, cx, b.y + 6);
  const top = bossTop();
  floorShadow(p, b.x + 6, b.y + b.h - 1, b.w - 8, 3);
  bevel(p, top.x, top.y, top.w, top.h, w.desks.top, INK);
  const frontY = top.y + top.h;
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
  bossDeskItems(p, w);
}

/** A thin light along each desk top's front edge, drawn after the lighting so it stays lit. */
export function deskRims(p: Pixels, w: World): void {
  const rim = w.desks.rim;
  if (rim === null) return;
  for (const top of [...PLACES.desks.map(deskTop), bossTop()]) {
    rect(p, top.x, top.y + top.h - 1, top.w, 1, rim);
    rect(p, top.x + 1, top.y, top.w - 2, 1, mix(rim, w.desks.top, 0.6));
  }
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
  PLACES.desks.forEach((d, i) => desk(p, w, d, i));
}
