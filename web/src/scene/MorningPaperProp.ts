import { Container, Graphics, Rectangle } from 'pixi.js';
import { C } from './palette';

/** Where the morning paper lies: left of the weekly paper on the boss desk (room pixels). */
export const MORNING_AT = { x: 480, y: 220 };

/**
 * The morning paper: a rolled-up paper with a band, on the boss desk for the day once work
 * starts after a quiet night. A red dot until it is read. Drawing only, no animation.
 */
export class MorningPaperProp extends Container {
  private readonly dot = new Graphics();

  constructor(onOpen: () => void) {
    super();
    const roll = new Graphics();
    roll
      .rect(0, 2, 26, 12)
      .fill(C.ink)
      .rect(2, 4, 22, 8)
      .fill(0xf1ead8)
      .rect(2, 4, 22, 2)
      .fill(0xfaf6ea)
      .rect(11, 2, 4, 12)
      .fill(0xd9534f)
      .rect(24, 4, 2, 8)
      .fill(0xc9bfa8);
    this.dot.rect(22, -4, 6, 6).fill(0xe5534b);
    this.addChild(roll, this.dot);
    this.position.set(MORNING_AT.x, MORNING_AT.y);
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = new Rectangle(-4, -6, 34, 24);
    this.on('pointertap', onOpen);
    this.visible = false;
  }

  /** On the desk (or not), and whether it is still unread. */
  show(on: boolean, unread: boolean): void {
    this.visible = on;
    this.dot.visible = on && unread;
  }
}
