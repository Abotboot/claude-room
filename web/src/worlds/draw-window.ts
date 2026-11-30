/** The window and its frame; draw-outside.ts draws the view. Pure (writes a pixel buffer). */
export { seeded } from './draw-outside';
import type { Theme } from '../scene/office-look';
import { forest, rainNeon, skyline, stars } from './draw-outside';
import { bevel, gradient, highlight, rect, shade, type Pixels } from './pixels';
import { art, PLACES } from './places';
import type { World } from './recipe';
import type { Rect } from '../scene/layout';

function outside(p: Pixels, w: World, t: Theme, box: Rect): void {
  const [top, bottom] = w.window.sky[t];
  gradient(p, box.x, box.y, box.w, box.h, top, bottom);
  if (w.window.outside === 'city') skyline(p, box, t, bottom, []);
  else if (w.window.outside === 'stars-planet') stars(p, box, t);
  else if (w.window.outside === 'forest-snow') forest(p, box, t);
  else rainNeon(p, box, t);
}

export function drawWindow(p: Pixels, w: World, t: Theme): void {
  const win = art(PLACES.window);
  const frame = w.window.frame;
  bevel(p, win.x + 2, win.y + 2, win.w - 4, win.h - 6, frame, shade(frame, 0.55));
  const glass = glassBox();
  outside(p, w, t, glass);
  // Frame bars between and around the panes, then a sill.
  const panes = PLACES.panes.map(art);
  const [left, right] = panes;
  if (left && right) rect(p, left.x + left.w, glass.y, right.x - left.x - left.w, glass.h, frame);
  rect(p, glass.x, glass.y + Math.floor(glass.h / 2), glass.w, 1, shade(frame, 0.15));
  rect(p, win.x, win.y + win.h - 5, win.w, 3, highlight(frame, 0.1));
  rect(p, win.x, win.y + win.h - 2, win.w, 1, shade(frame, 0.45));
  // A glint in the top corner of each pane.
  for (const pane of panes) {
    rect(p, pane.x + 2, pane.y + 2, 4, 1, highlight(w.window.sky[t][0], 0.5));
    rect(p, pane.x + 2, pane.y + 3, 1, 3, highlight(w.window.sky[t][0], 0.5));
  }
}

/** The rectangle of glass in art pixels (lighting leaves it alone). */
export function glassBox(): Rect {
  const win = art(PLACES.window);
  return { x: win.x + 6, y: win.y + 6, w: win.w - 12, h: win.h - 14 };
}
