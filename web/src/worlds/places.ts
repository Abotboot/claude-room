/**
 * Where a drawn world puts each part: the same places the painted Classic office uses, read
 * from the existing geometry (floor plan, item boxes, board, window panes, GitHub spots), so
 * people, monitors, bubbles, item cards and GitHub props line up in every world. Pure.
 */
import { BOARD } from '../scene/board';
import { RACK } from '../scene/github-spots';
import { BASE_ITEMS, PLANT_FALLBACK } from '../scene/hotspots';
import { FIXTURES, LAYOUT, type Rect } from '../scene/layout';
import { PORTRAIT_SLOT } from '../scene/office-look';
import { WINDOW_PANES } from '../scene/weather';

/** Each art pixel is this many world pixels. */
export const ART_SCALE = 2;

const item = (id: string): Rect => {
  const found = BASE_ITEMS.find((i) => i.id === id);
  if (!found) throw new Error(`The office has no "${id}" item`);
  return found.rect;
};

/** World-pixel boxes for every drawn part. */
export const PLACES = {
  room: { x: 0, y: 0, w: LAYOUT.width, h: LAYOUT.height } as Rect,
  wall: FIXTURES.wall,
  door: item('door'),
  bookshelf: item('bookshelf'),
  board: item('whiteboard'),
  /** The surface the notes are drawn on (by the whiteboard, over the world). */
  boardSurface: BOARD,
  clock: item('clock'),
  window: item('window'),
  panes: WINDOW_PANES,
  coffee: item('coffee'),
  bossDesk: item('boss-desk'),
  bossLabel: LAYOUT.bossLabel,
  couch: item('couch'),
  serverRack: FIXTURES.serverRack,
  terminalDesk: FIXTURES.terminalDesk,
  globe: FIXTURES.globe,
  sideTable: FIXTURES.sideTable,
  lamps: FIXTURES.lamps,
  plants: [PLANT_FALLBACK['left-upper'], PLANT_FALLBACK['left-lower'], PLANT_FALLBACK.right],
  desks: LAYOUT.desks,
  /** Where the GitHub rack stands: the floor there stays clear. */
  githubRack: RACK,
  /** Free wall between the whiteboard and the clock (Classic hangs a portrait here). */
  wallGap: {
    x: BOARD.x + BOARD.w + 16,
    y: PORTRAIT_SLOT.y,
    w: item('clock').x - (BOARD.x + BOARD.w) - 32,
    h: 96,
  } as Rect,
  /** The rug under the boss's queue; it ends above the first row's chair backs. */
  rug: {
    x: LAYOUT.queue.reduce((m, p) => Math.min(m, p.x), Infinity) - 90,
    y: 300,
    w: 380,
    h: 72,
  } as Rect,
} as const;

const WALL_H = FIXTURES.wall.h;
const CLOCK = item('clock');
const WINDOW = item('window');

/** Where the code-drawn extras go (world pixels). */
export const EXTRA_PLACES = {
  /** A fireplace standing on the floor line, in the wall gap. */
  fireplace: { x: PLACES.wallGap.x, y: WALL_H - 72, w: PLACES.wallGap.w, h: 70 } as Rect,
  /** A status panel of lights on the free wall (a space station's fireplace). */
  statusPanel: { x: PLACES.wallGap.x + 6, y: 24, w: PLACES.wallGap.w - 12, h: 84 } as Rect,
  /** Two floating screens on the wall between the clock and the window. */
  screens: {
    x: CLOCK.x + CLOCK.w + 10,
    y: 26,
    w: WINDOW.x - CLOCK.x - CLOCK.w - 20,
    h: 64,
  } as Rect,
  /** A radiator under the window sill: the steam rises from it. */
  radiator: { x: WINDOW.x + 40, y: WINDOW.y + WINDOW.h + 4, w: WINDOW.w - 80, h: 22 } as Rect,
  /** The string of lights runs along the top of the wall between these x. */
  lights: {
    x: PLACES.bookshelf.x,
    y: 4,
    w: FIXTURES.serverRack.x - PLACES.bookshelf.x,
    h: 12,
  } as Rect,
} as const;

/** A world-pixel box in art pixels (whole numbers). */
export const art = (r: Rect): Rect => ({
  x: Math.floor(r.x / ART_SCALE),
  y: Math.floor(r.y / ART_SCALE),
  w: Math.ceil(r.w / ART_SCALE),
  h: Math.ceil(r.h / ART_SCALE),
});
