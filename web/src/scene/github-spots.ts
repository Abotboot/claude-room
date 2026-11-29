/**
 * Where GitHub in the office stands: the rack against the right wall (between the plant and
 * the sofa, a corner nobody walks through) and the mail tray on the boss desk. Pure.
 */
import type { Rect } from './layout';

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

/** The rack's drawing origin and size (room pixels). */
export const RACK = r(1016, 572, 44, 84);
/** The tray's drawing origin and size, between the newspaper and the mug on the boss desk. */
export const TRAY = r(554, 212, 28, 16);

/** Click areas, a little bigger than the art so they are easy to hit. */
export const RACK_HOTSPOT = r(1010, 560, 54, 102);
export const TRAY_HOTSPOT = r(548, 200, 40, 32);

/** Floor under the rack: people walk around it. */
export const RACK_FOOTPRINT = r(1008, 600, 60, 60);
