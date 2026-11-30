import { Graphics, type Container } from 'pixi.js';
import { shopItem, type ShopCategory, type ShopItem } from '../../../src/shared/shop-catalog';
import { DESTROY_DEEP } from '../scene/dispose';
import { LAYOUT } from '../scene/layout';
import type { Theme } from '../scene/office-look';
import { COUNTER_FOOT, DRAW_ONE, drawChair, drawCounter, drawDeskTrim, footOf } from './shop-draw';

/** The pieces take the room's light, like the level decor. */
export const LIGHT: Readonly<Record<Theme, number>> = {
  morning: 0xfff2e2,
  day: 0xffffff,
  evening: 0xf2d6b8,
  night: 0x7c84a8,
};

export interface DecorScene {
  readonly using: Readonly<Partial<Record<ShopCategory, string>>>;
  readonly theme: Theme | null;
  readonly classic: boolean;
}

/** Desk trims and chair backs: one piece per desk, at its own depth. */
function perDesk(it: ShopItem): [string, number, (g: Graphics) => void][] {
  return LAYOUT.desks.map((d, i) =>
    it.category === 'desk'
      ? [`${it.id}-${i}`, d.front.y + d.front.h + 0.4, (g) => drawDeskTrim(g, it, i)]
      : [`${it.id}-${i}`, d.chair.y + LAYOUT.sitDrop - 1, (g) => drawChair(g, it, i)],
  );
}

/**
 * The shop counter and the upgrades in use, standing among the people (sorted by where they
 * touch the floor). Drawn once; only added or removed on a change. Items that fit only the
 * Classic office (its window) hide in the drawn worlds.
 */
export class ShopDecor {
  private readonly pieces = new Map<string, { g: Graphics; it: ShopItem | null }>();

  constructor(private readonly actors: Container) {}

  show(s: DecorScene): void {
    const wanted = new Map<
      string,
      { foot: number; it: ShopItem | null; draw: (g: Graphics) => void }
    >();
    wanted.set('counter', { foot: COUNTER_FOOT, it: null, draw: drawCounter });
    for (const id of Object.values(s.using)) {
      const it = id ? shopItem(id) : undefined;
      if (!it) continue;
      const one = DRAW_ONE[it.category];
      if (one) wanted.set(it.id, { foot: footOf(it), it, draw: (g) => one(g, it) });
      else for (const [key, foot, draw] of perDesk(it)) wanted.set(key, { foot, it, draw });
    }
    for (const [key, p] of this.pieces)
      if (!wanted.has(key)) {
        this.pieces.delete(key);
        p.g.destroy(DESTROY_DEEP);
      }
    for (const [key, w] of wanted)
      if (!this.pieces.has(key)) this.pieces.set(key, { g: this.make(w.foot, w.draw), it: w.it });
    const tint = LIGHT[s.theme ?? 'day'];
    for (const p of this.pieces.values()) {
      p.g.visible = p.it?.fits !== 'classic' || s.classic;
      p.g.tint = tint;
    }
  }

  /** Ids of what is drawn now (for tests and the e2e hook). */
  get shown(): readonly string[] {
    return [...this.pieces.entries()].filter(([, p]) => p.g.visible).map(([k]) => k);
  }

  destroy(): void {
    for (const p of this.pieces.values()) p.g.destroy(DESTROY_DEEP);
    this.pieces.clear();
  }

  private make(foot: number, draw: (g: Graphics) => void): Graphics {
    const g = new Graphics();
    g.roundPixels = true;
    g.eventMode = 'none';
    g.zIndex = foot;
    draw(g);
    this.actors.addChild(g);
    return g;
  }
}
