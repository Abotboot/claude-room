/**
 * The drawn people of one world as textures: each look is drawn once from the painted Classic
 * sheets (see draw-people.ts) and kept until the world changes. Visitors and the courier are
 * not drawn per world: they keep their painted Classic sprites in every world.
 */
import { Texture, type TextureSource } from 'pixi.js';
import { slice, type PeopleSource, type Skin, type SpriteSet } from '../scene/sprites';
import { drawPerson } from './draw-people';
import { lookKey, personLook } from './people-look';
import type { Figures } from './recipe';
import type { Sheet } from './sheet';

interface Bases {
  readonly agent: Sheet;
  readonly mask: Sheet;
  readonly junior: Sheet;
}

/** A painted sheet's pixels, read through a canvas (same-origin images only). */
function readSheet(source: TextureSource): Sheet | null {
  const image = source.resource as CanvasImageSource | undefined;
  const w = source.pixelWidth;
  const h = source.pixelHeight;
  if (!image || w === 0 || h === 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0);
  return { w, h, rgba: ctx.getImageData(0, 0, w, h).data };
}

function toTexture(sheet: Sheet): Texture | null {
  const canvas = document.createElement('canvas');
  canvas.width = sheet.w;
  canvas.height = sheet.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(sheet.rgba), sheet.w, sheet.h), 0, 0);
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';
  return tex;
}

export class WorldPeople implements PeopleSource {
  private readonly skins = new Map<string, Skin>();
  private readonly owned: Texture[] = [];
  private bases: Bases | null | undefined;

  constructor(
    private readonly sprites: SpriteSet,
    private readonly figures: Figures,
  ) {}

  /** This agent's drawn frames, or null where they cannot be drawn (the painted ones are used). */
  skinFor(agentId: string, helper: boolean): Skin | null {
    const look = personLook(agentId, this.figures, helper ? 'helper' : 'agent');
    const key = lookKey(look);
    const hit = this.skins.get(key);
    if (hit) return hit;
    const bases = this.readBases();
    if (!bases) return null;
    const s = this.sprites;
    const drawn = helper
      ? drawPerson(bases.junior, null, s.juniorH, look)
      : drawPerson(bases.agent, bases.mask, s.frameH, look);
    const body = toTexture(drawn.body);
    const mask = drawn.mask ? toTexture(drawn.mask) : null;
    if (!body || (drawn.mask && !mask)) return null;
    this.owned.push(...(mask ? [body, mask] : [body]));
    const h = helper ? s.juniorH : s.frameH;
    const skin: Skin = {
      frames: slice(body.source, s.frameW, h),
      mask: mask ? slice(mask.source, s.frameW, h) : null,
    };
    this.skins.set(key, skin);
    return skin;
  }

  /** Frees every drawn sheet; call once nobody shows them any more. */
  destroy(): void {
    for (const tex of this.owned) tex.destroy(true);
    this.owned.length = 0;
    this.skins.clear();
  }

  private readBases(): Bases | null {
    if (this.bases !== undefined) return this.bases;
    try {
      const s = this.sprites;
      const agent = readSheet((s.agent.idle[0] as Texture).source);
      const mask = readSheet((s.agentMask.idle[0] as Texture).source);
      const junior = readSheet((s.junior.idle[0] as Texture).source);
      this.bases = agent && mask && junior ? { agent, mask, junior } : null;
    } catch {
      // A browser that will not hand back the painted pixels keeps the painted people.
      this.bases = null;
    }
    return this.bases;
  }
}
