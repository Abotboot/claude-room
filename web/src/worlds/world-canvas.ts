/**
 * A drawn world's room as a canvas, for the scene. The pixels are drawn once per world and time
 * of day and kept (a few at most); each call gets a fresh canvas, which its texture owns.
 */
import type { Theme } from '../scene/office-look';
import { drawRoom } from './draw-room';
import { toRgba } from './pixels';
import type { World } from './recipe';

/** The four times of day of one world. */
const KEEP = 4;
const cache = new Map<string, { w: number; h: number; rgba: Uint8ClampedArray }>();

function pixelsFor(world: World, theme: Theme): { w: number; h: number; rgba: Uint8ClampedArray } {
  const key = `${world.id}|${theme}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const p = drawRoom(world, theme);
  const entry = { w: p.w, h: p.h, rgba: toRgba(p) };
  cache.set(key, entry);
  while (cache.size > KEEP) cache.delete(cache.keys().next().value as string);
  return entry;
}

/** The room drawn on a new canvas, or null where the browser cannot make one. */
export function worldCanvas(world: World, theme: Theme): HTMLCanvasElement | null {
  const { w, h, rgba } = pixelsFor(world, theme);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  return canvas;
}
