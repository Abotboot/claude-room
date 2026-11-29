/**
 * The drawn people of one world as textures: each look is drawn once from the painted Classic
 * sheets (see draw-people.ts) and kept while someone in the room wears it. Visitors and the courier are
 * not drawn per world: they keep their painted Classic sprites in every world.
 */
import { Texture, type TextureSource } from 'pixi.js';
import { slice, type PeopleSource, type Skin, type SpriteSet } from '../scene/sprites';
import { drawPerson } from './draw-people';
import { lookKey, personLook, type PersonLook } from './people-look';
import { SkinCache } from './skin-cache';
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

/** Both drawn sheets of one look, freed together. */
interface Drawn {
  readonly skin: Skin;
  readonly textures: readonly Texture[];
}

const freeDrawn = (d: Drawn): void => {
  for (const tex of d.textures) tex.destroy(true);
};

export class WorldPeople implements PeopleSource {
  /** Each look drawn once and freed when the last person wearing it leaves the room. */
  private readonly cache = new SkinCache<Drawn>(freeDrawn);
  private bases: Bases | null | undefined;

  constructor(
    private readonly sprites: SpriteSet,
    private readonly figures: Figures,
  ) {}

  /** This agent's drawn frames, or null where they cannot be drawn (the painted ones are used). */
  skinFor(agentId: string, helper: boolean): Skin | null {
    const look = personLook(agentId, this.figures, helper ? 'helper' : 'agent');
    const drawn = this.cache.get(agentId, lookKey(look), () => this.draw(look, helper));
    return drawn?.skin ?? null;
  }

  /** Everyone not in `live` has left the room: looks nobody wears any more are freed. */
  keep(live: ReadonlySet<string>): void {
    this.cache.keep(live);
  }

  /** Frees every drawn sheet; call once nobody shows them any more. */
  destroy(): void {
    this.cache.clear();
  }

  private draw(look: PersonLook, helper: boolean): Drawn | null {
    const bases = this.readBases();
    if (!bases) return null;
    const s = this.sprites;
    const drawn = helper
      ? drawPerson(bases.junior, null, s.juniorH, look)
      : drawPerson(bases.agent, bases.mask, s.frameH, look);
    const body = toTexture(drawn.body);
    const mask = drawn.mask ? toTexture(drawn.mask) : null;
    if (!body || (drawn.mask && !mask)) {
      // Half drawn: free what was made, or it would leak for every new wearer.
      body?.destroy(true);
      return null;
    }
    const h = helper ? s.juniorH : s.frameH;
    const skin: Skin = {
      frames: slice(body.source, s.frameW, h),
      mask: mask ? slice(mask.source, s.frameW, h) : null,
    };
    return { skin, textures: mask ? [body, mask] : [body] };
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
