/**
 * What code adds on top of a painted person, one frame at a time: hair cuts, a world's gear
 * (helmet and visor, beanie and scarf, neon visor and jacket trim) and the shirt print. Every
 * piece is placed from the frame's own geometry, so it follows the person through each pose.
 * Pure: writes only into the copies it is given.
 */
import {
  isHair,
  isShirtPaint,
  isSkin,
  PAINT,
  type Box,
  type FrameGeometry,
} from './figure-geometry';
import type { PersonLook } from './people-look';
import { highlight, mix, shade } from './pixels';
import type { Rgb } from './recipe';
import { alphaAt, erase, put, putBehind, rgbAt, type Sheet } from './sheet';

export interface FrameCtx {
  /** The painted sheets, read only: they say what each pixel is. */
  readonly base: Sheet;
  readonly baseMask: Sheet | null;
  /** The copies being drawn. */
  readonly body: Sheet;
  readonly mask: Sheet | null;
  readonly geo: FrameGeometry;
  readonly look: PersonLook;
}

const GLASS = 0xd8eef6;
const GLASS_EDGE = 0x8aa8bc;
/** How dark the shirt print is: the mask is tinted by the shirt colour, so grey means darker. */
const PRINT = 0xc0c0c0;

const isTop = (c: FrameCtx, x: number, y: number): boolean =>
  c.baseMask ? alphaAt(c.baseMask, x, y) > 0 : isShirtPaint(rgbAt(c.base, x, y));

/** Paint over the shirt: the live shirt tint (the mask) must not cover it. */
function paintTop(c: FrameCtx, x: number, y: number, colour: Rgb): void {
  put(c.body, x, y, colour);
  if (c.mask) erase(c.mask, x, y);
}

const centre = (b: Box): number => Math.round((b.x0 + b.x1) / 2);

/** A filled box with an outline drawn only where nothing is painted (it sits behind the head). */
function blobBehind(c: FrameCtx, x0: number, y0: number, w: number, h: number, fill: Rgb): void {
  for (let y = y0 - 1; y <= y0 + h; y++)
    for (let x = x0 - 1; x <= x0 + w; x++) {
      const edge = y < y0 || y >= y0 + h || x < x0 || x >= x0 + w;
      putBehind(c.body, x, y, edge ? PAINT.outline : fill);
    }
}

function bun(c: FrameCtx, hair: Box): void {
  blobBehind(c, centre(hair) - 2, hair.y0 - 3, 4, 2, c.look.hair);
}

/** Strands down both sides of the head, over outline and shirt but never over the face. */
function longHair(c: FrameCtx, hair: Box): void {
  const top = hair.y1 + 1;
  const strands: readonly (readonly [number, number])[] = [
    [hair.x0 - 1, hair.x0 - 2],
    [hair.x0, hair.x0 - 2],
    [hair.x1, hair.x1 + 2],
    [hair.x1 + 1, hair.x1 + 2],
  ];
  for (const [x, edge] of strands)
    for (let y = top; y <= top + 5; y++) {
      const here = rgbAt(c.base, x, y);
      const free = alphaAt(c.base, x, y) === 0 || here === PAINT.outline || isTop(c, x, y);
      if (!free || isSkin(here)) continue;
      paintTop(c, x, y, c.look.hair);
      putBehind(c.body, edge, y, PAINT.outline);
      if (y === top + 5) putBehind(c.body, x, y + 1, PAINT.outline);
    }
}

export function hairCut(c: FrameCtx): void {
  const hair = c.geo.hair;
  if (!hair) return;
  if (c.look.hairStyle === 'bun') bun(c, hair);
  if (c.look.hairStyle === 'long') longHair(c, hair);
}

/** The face pixels of one row, from the first skin pixel to the last. */
function faceSpan(c: FrameCtx, y: number, hair: Box): readonly [number, number] | null {
  let from = -1;
  let to = -1;
  for (let x = hair.x0; x <= hair.x1; x++)
    if (isSkin(rgbAt(c.base, x, y))) {
      if (from < 0) from = x;
      to = x;
    }
  return from < 0 ? null : [from, to];
}

/** A band over the eyes: see-through (`solid` false, a space visor) or a solid neon strip. */
export function visor(c: FrameCtx, colour: Rgb, solid: boolean): void {
  const { hair, eyeY } = c.geo;
  if (!hair || eyeY === null) return;
  for (let y = eyeY - 1; y <= eyeY + (solid ? 0 : 1); y++) {
    const span = faceSpan(c, y, hair);
    if (!span) continue;
    for (let x = span[0]; x <= span[1]; x++) {
      const was = rgbAt(c.body, x, y);
      if (was < 0) continue;
      const top = y === eyeY - 1;
      put(c.body, x, y, solid ? (top ? highlight(colour, 0.4) : colour) : mix(was, colour, 0.45));
    }
  }
}

/** Is (x, y) on the rim of a rounded box (two pixels cut off each corner, so it reads as a dome)? */
function onDome(x: number, y: number, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = Math.min(x - x0, x1 - x);
  const dy = Math.min(y - y0, y1 - y);
  if (dx < 0 || dy < 0) return false;
  if (dx + dy < 2) return false; // the cut corners
  return dx === 0 || dy === 0 || dx + dy === 2;
}

/** A glass dome round the head (drawn behind it) with a glint top left, a visor and a collar. */
export function helmet(c: FrameCtx): void {
  const { hair, shirt } = c.geo;
  if (!hair) return;
  const x0 = hair.x0 - 2;
  const x1 = hair.x1 + 2;
  const y0 = hair.y0 - 3;
  const y1 = hair.y0 + 15;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      if (!onDome(x, y, x0, y0, x1, y1)) continue;
      const lit = y - y0 + (x - x0) < 6 || y === y0;
      putBehind(c.body, x, y, lit ? GLASS : GLASS_EDGE);
    }
  // A white glint arc just inside the top-left of the glass.
  for (const [dx, dy] of [
    [3, 1],
    [4, 1],
    [2, 2],
    [1, 3],
    [1, 4],
  ] as const)
    putBehind(c.body, x0 + dx, y0 + dy, 0xffffff);
  visor(c, c.look.accent, false);
  if (!shirt) return;
  for (let x = shirt.x0; x <= shirt.x1; x++)
    if (isTop(c, x, shirt.y0)) paintTop(c, x, shirt.y0, GLASS_EDGE);
}

/** A beanie with a turned-up cuff and a bobble, and a knitted scarf with a hanging end. */
export function winter(c: FrameCtx): void {
  const { hair, shirt } = c.geo;
  const wool = c.look.accent;
  if (hair) {
    for (let y = hair.y0; y <= hair.y0 + 3; y++)
      for (let x = hair.x0; x <= hair.x1; x++)
        if (isHair(rgbAt(c.base, x, y)))
          // A dark cuff row keeps the hat apart from the face and hair under it.
          put(c.body, x, y, y === hair.y0 + 3 ? shade(wool, 0.45) : wool);
    blobBehind(c, centre(hair) - 1, hair.y0 - 3, 3, 2, highlight(wool, 0.55));
  }
  if (!shirt) return;
  for (let y = shirt.y0; y <= shirt.y0 + 1; y++)
    for (let x = shirt.x0; x <= shirt.x1; x++)
      if (isTop(c, x, y) || isSkin(rgbAt(c.base, x, y)))
        paintTop(c, x, y, y === shirt.y0 ? wool : shade(wool, 0.2));
  const tail = centre(shirt) + 3;
  for (let y = shirt.y0 + 2; y <= shirt.y0 + 6; y++)
    for (const x of [tail, tail + 1])
      if (isTop(c, x, y)) paintTop(c, x, y, y === shirt.y0 + 6 ? highlight(wool, 0.3) : wool);
}

/** A glowing strip round the edge of the jacket, and a solid neon visor. */
export function neon(c: FrameCtx): void {
  const { shirt } = c.geo;
  if (shirt)
    for (let y = shirt.y0; y <= shirt.y1; y++)
      for (let x = shirt.x0; x <= shirt.x1; x++) {
        if (!isTop(c, x, y)) continue;
        const near = [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ].some(([nx, ny]) => {
          const n = rgbAt(c.base, nx as number, ny as number);
          return n === -1 || n === PAINT.outline;
        });
        if (near) paintTop(c, x, y, c.look.accent);
      }
  visor(c, c.look.accent, true);
}

function printed(c: FrameCtx, shirt: Box, x: number, y: number): boolean {
  const lx = x - shirt.x0;
  const ly = y - shirt.y0;
  if (c.look.pattern === 'stripes') return ly > 0 && ly % 3 === 2;
  if (c.look.pattern === 'check') return ((lx >> 1) + (ly >> 1)) % 2 === 1;
  if (c.look.pattern === 'zip') return x === centre(shirt) && ly > 1;
  return false;
}

/** The shirt print: into the mask for grown-ups (so it takes the live shirt colour), else the body. */
export function shirtPrint(c: FrameCtx): void {
  const { shirt } = c.geo;
  if (!shirt || c.look.pattern === 'plain') return;
  for (let y = shirt.y0; y <= shirt.y1; y++)
    for (let x = shirt.x0; x <= shirt.x1; x++) {
      if (!isTop(c, x, y) || !printed(c, shirt, x, y)) continue;
      if (c.mask) {
        if (alphaAt(c.mask, x, y) > 0) put(c.mask, x, y, PRINT);
      } else put(c.body, x, y, shade(c.look.helperTop, 0.2));
    }
}
