/**
 * Where the head, eyes and shirt are in one frame of a painted character sheet, found from the
 * painted colours, so code-drawn gear lands on every pose (walking, sitting, sleeping…). Pure.
 */
import type { Rgb } from './recipe';
import { alphaAt, rgbAt, type Sheet } from './sheet';

/** The painted colours of the Classic people (see web/public/assets/sprites/). */
export const PAINT = {
  outline: 0x2a1d1a,
  hair: 0x7a4a2e,
  hairLight: 0x9a6440,
  skin: 0xf2c49b,
  skinShade: 0xd9a07a,
  blush: 0xf2a27e,
  shirt: 0xa5a5a5,
  shirtShade: 0x737373,
  collar: 0xdcdcdc,
  pants: 0x3e3a4a,
  pantsShade: 0x2e2b38,
  helperShirt: 0x4f8a8b,
  helperShade: 0x37686a,
  helperLight: 0x76a8a6,
} as const;

const HAIR = new Set<Rgb>([PAINT.hair, PAINT.hairLight]);
const SKIN = new Set<Rgb>([PAINT.skin, PAINT.skinShade, PAINT.blush]);
const SHIRT = new Set<Rgb>([
  PAINT.shirt,
  PAINT.shirtShade,
  PAINT.collar,
  PAINT.helperShirt,
  PAINT.helperShade,
  PAINT.helperLight,
]);

export const isHair = (c: Rgb | -1): boolean => HAIR.has(c as Rgb);
export const isSkin = (c: Rgb | -1): boolean => SKIN.has(c as Rgb);
export const isShirtPaint = (c: Rgb | -1): boolean => SHIRT.has(c as Rgb);

export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface FrameGeometry {
  /** Frame origin on the sheet. */
  readonly ox: number;
  readonly oy: number;
  readonly w: number;
  readonly h: number;
  /** The painted hair (sheet coordinates, inclusive); null when the frame has none. */
  readonly hair: Box | null;
  /** The row the eyes are on (null when the face is turned away). */
  readonly eyeY: number | null;
  /** The shirt (sheet coordinates, inclusive); null when none shows. */
  readonly shirt: Box | null;
}

type Test = (x: number, y: number) => boolean;

function boxOf(ox: number, oy: number, w: number, h: number, test: Test): Box | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let y = oy; y < oy + h; y++)
    for (let x = ox; x < ox + w; x++) {
      if (!test(x, y)) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** An eye is an outline pixel with face on both sides, under the hair line. */
function eyeRow(s: Sheet, hair: Box, ox: number, w: number): number | null {
  for (let y = hair.y0 + 2; y <= hair.y1 + 2; y++)
    for (let x = ox + 1; x < ox + w - 1; x++)
      if (
        rgbAt(s, x, y) === PAINT.outline &&
        isSkin(rgbAt(s, x - 1, y)) &&
        isSkin(rgbAt(s, x + 1, y))
      )
        return y;
  return null;
}

/**
 * One frame's geometry. The shirt comes from the mask sheet when there is one (grown-ups), or
 * from the painted shirt colours (helpers).
 */
export function frameGeometry(
  body: Sheet,
  mask: Sheet | null,
  ox: number,
  oy: number,
  w: number,
  h: number,
): FrameGeometry {
  const hair = boxOf(ox, oy, w, h, (x, y) => isHair(rgbAt(body, x, y)));
  const shirtTest: Test = mask
    ? (x, y) => alphaAt(mask, x, y) > 0
    : (x, y) => isShirtPaint(rgbAt(body, x, y));
  return {
    ox,
    oy,
    w,
    h,
    hair,
    eyeY: hair ? eyeRow(body, hair, ox, w) : null,
    shirt: boxOf(ox, oy, w, h, shirtTest),
  };
}
