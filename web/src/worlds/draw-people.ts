/**
 * Draws a world's people. Each person is the painted Classic sheet re-drawn: the same frames in
 * the same layout (so every animation, hat and pose still lines up), with the skin, hair and
 * trousers re-coloured from the person's look, and the world's hair cuts, gear and shirt print
 * added frame by frame. The shirt colour itself stays the live tint of the mask sheet, so the
 * project colours and the character editor keep working. Pure.
 */
import { frameGeometry, PAINT } from './figure-geometry';
import { hairCut, helmet, neon, shirtPrint, winter, type FrameCtx } from './draw-gear';
import type { PersonLook } from './people-look';
import { mix } from './pixels';
import type { Rgb } from './recipe';
import { copySheet, FRAME_W, put, rgbAt, type Sheet } from './sheet';

export interface DrawnPerson {
  readonly body: Sheet;
  /** The shirt mask (tinted live); null for helpers, whose shirt is painted in. */
  readonly mask: Sheet | null;
}

/**
 * `c` changed the way the painter's `from` became `to` (channel by channel), so a shade or a
 * highlight keeps the painted contrast, and the painted colours map to themselves.
 */
function alike(c: Rgb, from: Rgb, to: Rgb): Rgb {
  const ch = (s: number) => {
    const f = Math.max(1, (from >> s) & 0xff);
    return Math.min(255, Math.round((((c >> s) & 0xff) * ((to >> s) & 0xff)) / f)) << s;
  };
  return (ch(16) | ch(8) | ch(0)) >>> 0;
}

/** Painted colour → this person's colour. */
function colourMap(look: PersonLook): ReadonlyMap<Rgb, Rgb> {
  const buzz = look.hairStyle === 'buzz';
  const hair = buzz ? mix(look.hair, look.skin, 0.45) : look.hair;
  const map = new Map<Rgb, Rgb>([
    [PAINT.skin, look.skin],
    [PAINT.skinShade, alike(look.skin, PAINT.skin, PAINT.skinShade)],
    [PAINT.blush, alike(look.skin, PAINT.skin, PAINT.blush)],
    [PAINT.hair, hair],
    [PAINT.hairLight, buzz ? hair : alike(hair, PAINT.hair, PAINT.hairLight)],
    [PAINT.pants, look.bottom],
    [PAINT.pantsShade, alike(look.bottom, PAINT.pants, PAINT.pantsShade)],
  ]);
  if (look.kind === 'helper') {
    const top = look.helperTop;
    map.set(PAINT.helperShirt, top);
    map.set(PAINT.helperShade, alike(top, PAINT.helperShirt, PAINT.helperShade));
    map.set(PAINT.helperLight, alike(top, PAINT.helperShirt, PAINT.helperLight));
  }
  return map;
}

function recolour(base: Sheet, look: PersonLook): Sheet {
  const out = copySheet(base);
  const map = colourMap(look);
  for (let y = 0; y < base.h; y++)
    for (let x = 0; x < base.w; x++) {
      const to = map.get(rgbAt(base, x, y) as Rgb);
      if (to !== undefined) put(out, x, y, to);
    }
  return out;
}

function dress(c: FrameCtx): void {
  hairCut(c);
  shirtPrint(c);
  if (c.look.gear === 'helmet') helmet(c);
  if (c.look.gear === 'winter') winter(c);
  if (c.look.gear === 'neon') neon(c);
}

/**
 * One person's sheets. `base` is a painted sheet (agent or helper) cut into 32-wide frames of
 * `frameH` rows; `mask` is the agent's shirt mask (null for helpers). The result has exactly
 * the same size and frame layout.
 */
export function drawPerson(
  base: Sheet,
  mask: Sheet | null,
  frameH: number,
  look: PersonLook,
): DrawnPerson {
  const body = recolour(base, look);
  const outMask = mask ? copySheet(mask) : null;
  for (let oy = 0; oy + frameH <= base.h; oy += frameH)
    for (let ox = 0; ox + FRAME_W <= base.w; ox += FRAME_W) {
      const geo = frameGeometry(base, mask, ox, oy, FRAME_W, frameH);
      if (!geo.hair && !geo.shirt) continue;
      dress({ base, baseMask: mask, body, mask: outMask, geo, look });
    }
  return { body, mask: outMask };
}
