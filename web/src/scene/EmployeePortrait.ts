import { Container, Sprite, type Texture } from 'pixi.js';
import type { Look } from '../../../src/shared/config';
import { PORTRAIT_SLOT, type Theme } from './office-look';

/** The portrait sits on top of the painted office: dim it like the room around it. */
const LIGHT: Readonly<Record<Theme, number>> = {
  morning: 0xffffff,
  day: 0xffffff,
  evening: 0xd8c4b8,
  night: 0x8a8aa8,
};
import type { SpriteSet } from './sprites';

/**
 * The face in the employee-of-the-month frame: the month's busiest project, drawn as one of
 * its own workers (shirt colour and hat) in the frame's 32×48 slot. Hidden while the frame is
 * not on the wall or nobody earned it yet.
 */
export class EmployeePortrait extends Container {
  private readonly body: Sprite;
  private readonly shirt: Sprite;
  private readonly hat = new Sprite();
  private framed = false;
  private look: Look | null = null;

  constructor(private readonly sprites: SpriteSet) {
    super();
    this.body = new Sprite(sprites.agent.idle[0] as Texture);
    this.shirt = new Sprite(sprites.agentMask.idle[0] as Texture);
    for (const s of [this.body, this.shirt, this.hat]) s.roundPixels = true;
    this.addChild(this.body, this.shirt, this.hat);
    this.position.set(PORTRAIT_SLOT.x, PORTRAIT_SLOT.y);
    this.visible = false;
  }

  setTheme(theme: Theme): void {
    this.tint = LIGHT[theme];
  }

  /** Whether the office currently hangs the frame. */
  setFramed(on: boolean): void {
    this.framed = on;
    this.refresh();
  }

  /** The winner's look, or null when nobody worked this month. */
  setLook(look: Look | null): void {
    this.look = look;
    if (look) {
      this.shirt.tint = look.shirt;
      const hat = look.hat ? this.sprites.hats[look.hat] : null;
      this.hat.visible = hat !== null;
      if (hat) this.hat.texture = hat.idle[0] as Texture;
    }
    this.refresh();
  }

  private refresh(): void {
    this.visible = this.framed && this.look !== null;
  }
}
