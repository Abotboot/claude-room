import { Graphics, type Container } from 'pixi.js';
import { coveredDesks, decorAt, type LevelDecor as Piece } from '../../../src/shared/level-unlocks';
import { DESTROY_DEEP } from './dispose';
import { drawDecor, drawSheet, sheetBottom } from './draw-level';
import type { Theme } from './office-look';

/** The pieces take the room's light: a little warmer in the evening, dim at night. */
const LIGHT: Readonly<Record<Theme, number>> = {
  morning: 0xfff2e2,
  day: 0xffffff,
  evening: 0xf2d6b8,
  night: 0x7c84a8,
};

/** Where each piece stands on the floor: people in front of it are drawn over it. */
const FOOT: Readonly<Record<Piece, number>> = {
  boxes: 676,
  plants: 272,
  pet: 786,
  'coffee-bar': 668,
  'plant-wall': 326,
  jukebox: 380,
};

export interface LevelScene {
  /** The level to draw (the top level when everything is unlocked or none is known). */
  readonly level: number;
  /** Desks someone sits at now (their sheet comes off). */
  readonly occupied: ReadonlySet<number>;
  readonly theme: Theme | null;
  /** Shown in the painted Classic office only. */
  readonly classic: boolean;
}

/**
 * What the office level adds to the Classic room. Each piece stands among the people (sorted
 * by where it touches the floor), so someone walking in front of the coffee bar hides it and a
 * dust sheet covers its desk front. Pieces are drawn once and only added or removed on a change.
 */
export class LevelDecor {
  private readonly pieces = new Map<string, Graphics>();

  constructor(private readonly actors: Container) {}

  show(s: LevelScene): void {
    const wanted = new Map<string, () => Graphics>();
    for (const d of decorAt(s.level))
      wanted.set(d, () => this.make(FOOT[d], (g) => drawDecor(g, d)));
    for (const desk of coveredDesks(s.level, s.occupied))
      wanted.set(`sheet-${desk}`, () =>
        this.make(sheetBottom(desk) + 0.5, (g) => drawSheet(g, desk)),
      );
    for (const [key, g] of this.pieces)
      if (!wanted.has(key)) {
        this.pieces.delete(key);
        g.destroy(DESTROY_DEEP);
      }
    for (const [key, make] of wanted) if (!this.pieces.has(key)) this.pieces.set(key, make());
    const tint = LIGHT[s.theme ?? 'day'];
    for (const g of this.pieces.values()) {
      g.visible = s.classic;
      g.tint = tint;
    }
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
