/**
 * Draws a whole world's room for a time of day as crisp 2x pixel art (1080×810), at the same
 * places the painted Classic office uses. Pure and deterministic: the same world and time of
 * day always give the same pixels (see tests/worlds.test.ts).
 */
import type { Theme } from '../scene/office-look';
import { drawDecor, drawExtras, drawRug } from './draw-decor';
import { drawFixtures } from './draw-fixtures';
import { neonSigns } from './draw-signs';
import { deskRims, drawFurniture } from './draw-furniture';
import { applyLighting } from './draw-light';
import { drawFloor, drawWall } from './draw-surfaces';
import { drawWindow } from './draw-window';
import { createPixels, upscale2, type Pixels } from './pixels';
import { art, PLACES } from './places';
import type { World } from './recipe';

/** The room in art pixels (half size), before the 2x upscale. */
export function drawRoomArt(world: World, theme: Theme): Pixels {
  const room = art(PLACES.room);
  const p = createPixels(room.w, room.h, world.floor.base);
  drawFloor(p, world);
  drawWall(p, world);
  drawWindow(p, world, theme);
  drawExtras(p, world);
  drawRug(p, world);
  drawFixtures(p, world);
  drawFurniture(p, world);
  drawDecor(p, world);
  applyLighting(p, world, theme);
  // Neon gives its own light: its tubes and the desk rims stay bright whatever the time of day.
  if (world.extras.includes('neon-signs')) neonSigns(p, world);
  deskRims(p, world);
  return p;
}

/** The room at full size (1080×810), each art pixel a 2×2 block. */
export const drawRoom = (world: World, theme: Theme): Pixels => upscale2(drawRoomArt(world, theme));
