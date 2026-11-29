/**
 * The boss's corner of a drawn world: a high-backed chair, and on the desk a screen in the
 * world's style (a holo panel, a laptop or a monitor), a desk lamp and one of the world's desk
 * props. Pure (writes a pixel buffer).
 */
import { bevel, dot, highlight, mix, outline, rect, shade, type Pixels } from './pixels';
import { deskProp } from './draw-props';
import { art, PLACES } from './places';
import type { World } from './recipe';

const INK = 0x1c1715;

/** Where the boss desk's top sits (art pixels). */
export function bossTop(): { x: number; y: number; w: number; h: number } {
  const b = art(PLACES.bossDesk);
  return { x: b.x + 2, y: b.y + 34, w: b.w - 4, h: 20 };
}

/** The desk lamp's shade (art pixels): its light falls on the desk top under it. */
export function bossLamp(): { x: number; y: number } {
  const t = bossTop();
  return { x: t.x + t.w - 14, y: t.y - 9 };
}

/** A high-backed chair: a rounded headrest, a buttoned cushion and a lit top edge. */
export function bossChair(p: Pixels, w: World, cx: number, top: number): void {
  const width = 30;
  const height = 28;
  const x = cx - Math.floor(width / 2);
  const frame = w.chairs.frame;
  const pad = mix(w.chairs.seat, frame, 0.25);
  rect(p, x + 3, top - 1, width - 6, 1, INK);
  rect(p, x - 1, top + 3, 1, height - 3, INK);
  rect(p, x + width, top + 3, 1, height - 3, INK);
  rect(p, x + 1, top, 2, 3, INK);
  rect(p, x + width - 3, top, 2, 3, INK);
  rect(p, x + 3, top, width - 6, height, frame);
  rect(p, x, top + 3, width, height - 3, frame);
  rect(p, x + 3, top, width - 6, 1, highlight(frame, 0.45));
  rect(p, x, top + 3, 1, height - 6, highlight(frame, 0.25));
  rect(p, x + 4, top + 3, width - 8, height - 6, pad);
  rect(p, x + 4, top + 3, width - 8, 2, highlight(pad, 0.3));
  rect(p, x + 4, top + 3, 1, height - 6, highlight(pad, 0.15));
  for (const bx of [x + 10, x + 15, x + 20])
    for (const by of [top + 9, top + 16]) dot(p, bx, by, shade(pad, 0.4));
  rect(p, x + 4, top + height - 4, width - 8, 1, shade(pad, 0.35));
  if (w.chairs.edge !== null) {
    rect(p, x + 3, top, width - 6, 1, w.chairs.edge);
    rect(p, x, top + 3, 1, height - 6, mix(w.chairs.edge, frame, 0.4));
    rect(p, x + width - 1, top + 3, 1, height - 6, mix(w.chairs.edge, frame, 0.4));
  }
}

/** See-through panel in the machine light colour, hovering over the desk. */
function holoPanel(p: Pixels, w: World, x: number, y: number): void {
  const light = w.machines.light;
  for (let yy = 0; yy < 15; yy++)
    for (let xx = 0; xx < 26; xx++)
      if (yy % 3 !== 2 || (xx + yy) % 2 === 0)
        dot(p, x + xx, y + yy, mix(light, INK, yy % 3 === 0 ? 0.45 : 0.7));
  outline(p, x, y, 26, 15, highlight(light, 0.3));
  for (let i = 0; i < 3; i++) rect(p, x + 3, y + 3 + i * 3, 14 - i * 4, 1, highlight(light, 0.5));
  rect(p, x + 8, y + 17, 10, 1, mix(light, INK, 0.3));
}

/** An open laptop: a lid with a dim screen and the keyboard half in front. */
function laptop(p: Pixels, w: World, x: number, y: number): void {
  const f = mix(w.monitors.frame, 0x8a8a8a, 0.35);
  bevel(p, x + 2, y + 3, 22, 13, f, INK);
  rect(p, x + 4, y + 5, 18, 9, w.monitors.standby ?? 0x1e2a30);
  rect(p, x + 5, y + 6, 6, 1, mix(w.machines.light, INK, 0.3));
  bevel(p, x, y + 16, 26, 3, highlight(f, 0.15), INK);
}

/** A desk monitor with a dim standby screen and a lit bezel edge. */
function screenMonitor(p: Pixels, w: World, x: number, y: number): void {
  const f = w.monitors.frame;
  bevel(p, x, y, 26, 16, f, INK);
  if (w.monitors.edge !== null) outline(p, x, y, 26, 16, w.monitors.edge);
  rect(p, x + 2, y + 2, 22, 12, w.monitors.standby ?? 0x181e26);
  rect(p, x + 3, y + 3, 5, 1, mix(w.machines.light, INK, 0.35));
  rect(p, x + 11, y + 16, 4, 2, shade(f, 0.2));
  rect(p, x + 7, y + 18, 12, 1, f);
}

/** A small desk lamp: a weighted base, a jointed arm and a shade that tips toward the desk. */
function deskLamp(p: Pixels, w: World): void {
  const l = bossLamp();
  const t = bossTop();
  rect(p, l.x - 3, t.y + 3, 8, 2, w.lamps.pole);
  rect(p, l.x - 3, t.y + 3, 8, 1, highlight(w.lamps.pole, 0.3));
  for (let i = 0; i < 8; i++) dot(p, l.x + 1 + Math.floor(i / 3), t.y + 3 - i, w.lamps.pole);
  for (let i = 0; i < 5; i++) dot(p, l.x + 3 - i, l.y + 4 - Math.floor(i / 2), w.lamps.pole);
  rect(p, l.x - 4, l.y, 7, 4, INK);
  rect(p, l.x - 3, l.y, 5, 3, w.lamps.shade);
  rect(p, l.x - 3, l.y, 5, 1, highlight(w.lamps.shade, 0.35));
  rect(p, l.x - 3, l.y + 3, 5, 1, highlight(w.lamps.glow, 0.4));
}

/** The screen, lamp and prop on the boss desk. */
export function bossDeskItems(p: Pixels, w: World): void {
  const t = bossTop();
  const sx = t.x + 10;
  const sy = t.y - 13;
  if (w.desks.style === 'hover') holoPanel(p, w, sx, sy - 2);
  else if (w.machines.rack === 'wood') laptop(p, w, sx, sy);
  else screenMonitor(p, w, sx, sy);
  deskLamp(p, w);
  const prop = w.desks.props[0];
  if (prop) deskProp(p, w, prop, t.x + t.w - 30, t.y + 7);
}
