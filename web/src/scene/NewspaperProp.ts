import { Container, Graphics, Rectangle } from 'pixi.js';
import { C } from './palette';

/** Where the paper lies on the boss desk (2x room coordinates). */
const AT = { x: 512, y: 216 };

/** A folded newspaper on the boss desk; a red dot while this week's edition is unread. */
export class NewspaperProp extends Container {
  private readonly dot = new Graphics();

  constructor(onOpen: () => void) {
    super();
    const paper = new Graphics();
    paper
      .rect(0, 0, 26, 16)
      .fill(C.ink)
      .rect(2, 2, 22, 12)
      .fill(0xf1ead8)
      .rect(4, 4, 18, 3)
      .fill(C.ink);
    for (let i = 0; i < 2; i++) paper.rect(4, 9 + i * 3, 8, 1).rect(14, 9 + i * 3, 8, 1);
    paper.fill(0x8a7a66);
    this.dot.rect(22, -4, 6, 6).fill(0xe5534b);
    this.addChild(paper, this.dot);
    this.position.set(AT.x, AT.y);
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = new Rectangle(-4, -6, 36, 26);
    this.on('pointertap', onOpen);
  }

  setUnread(on: boolean): void {
    this.dot.visible = on;
  }
}
