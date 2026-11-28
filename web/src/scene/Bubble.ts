import { Container, Graphics, Text } from 'pixi.js';
import { C } from './palette';

export type BubbleStyle = 'normal' | 'ask' | 'error' | 'done';

const BORDER: Record<BubbleStyle, number> = {
  normal: C.bubbleLine,
  ask: C.ask,
  error: C.error,
  done: 0x27ae60,
};

/** Speech bubble that only re-renders when its text or style changes. */
export class Bubble extends Container {
  private readonly bg = new Graphics();
  private readonly textNode = new Text({
    text: '',
    resolution: 4,
    style: { fontFamily: 'Menlo, Consolas, monospace', fontSize: 9, fill: C.text },
  });
  private current = '';

  constructor() {
    super();
    this.addChild(this.bg, this.textNode);
  }

  show(text: string | null, style: BubbleStyle): void {
    const key = `${style}|${text ?? ''}`;
    if (key === this.current) return;
    this.current = key;
    this.visible = !!text;
    if (!text) return;
    const prefix = style === 'ask' ? '? ' : style === 'error' ? '! ' : '';
    this.textNode.text = prefix + text;
    const w = Math.ceil(this.textNode.width) + 10;
    const h = 15;
    this.textNode.position.set(-w / 2 + 5, -h - 4 + 2);
    this.bg
      .clear()
      .roundRect(-w / 2, -h - 5, w, h, 4)
      .fill(C.bubble)
      .stroke({ color: BORDER[style], width: style === 'ask' ? 2 : 1 })
      .poly([-4, -5, 4, -5, 0, 0])
      .fill(C.bubble);
  }
}
