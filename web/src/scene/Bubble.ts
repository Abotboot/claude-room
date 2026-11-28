import { Container, Graphics, Text } from 'pixi.js';
import { C } from './palette';

export type BubbleStyle = 'normal' | 'ask' | 'error' | 'done';

const FONT = "'Pixelify Sans', 'JetBrains Mono', monospace";
const ACCENT: Record<BubbleStyle, number> = {
  normal: C.ink,
  ask: C.ask,
  error: C.error,
  done: C.ok,
};

/** Speech bubble in the design's style: cream card, dark 2px border, hard shadow, name + text. */
export class Bubble extends Container {
  private readonly bg = new Graphics();
  private readonly nameText = new Text({
    text: '',
    resolution: 3,
    style: { fontFamily: FONT, fontSize: 11, fill: C.inkSoft },
  });
  private readonly bodyText = new Text({
    text: '',
    resolution: 3,
    style: { fontFamily: FONT, fontSize: 14, fill: C.ink },
  });
  private readonly badge = new Container();
  private key = '';
  private t = 0;

  constructor() {
    super();
    const mark = new Text({
      text: '?',
      resolution: 3,
      style: { fontFamily: FONT, fontSize: 20, fill: C.cream },
    });
    mark.anchor.set(0.5);
    const box = new Graphics()
      .rect(-13, -13, 30, 30)
      .fill({ color: C.ink, alpha: 0.35 })
      .rect(-16, -16, 30, 30)
      .fill(C.ink)
      .rect(-14, -14, 26, 26)
      .fill(C.ask);
    mark.position.set(-1, -1);
    this.badge.addChild(box, mark);
    this.addChild(this.bg, this.nameText, this.bodyText, this.badge);
  }

  show(name: string, text: string | null, style: BubbleStyle): void {
    const key = `${name}|${text ?? ''}|${style}`;
    if (key === this.key) return;
    this.key = key;
    this.badge.visible = style === 'ask';
    const caption = style === 'ask' ? `${name} asks` : name;
    this.nameText.text = caption;
    this.bodyText.text = text ?? '';
    this.bodyText.visible = !!text;
    const padX = 8;
    const w = Math.ceil(Math.max(this.nameText.width, text ? this.bodyText.width : 0)) + padX * 2;
    const h = text ? 38 : 22;
    const top = -h - 12;
    const left = -Math.round(w / 2);
    this.nameText.position.set(left + padX, top + 4);
    this.bodyText.position.set(left + padX, top + 18);
    const border = ACCENT[style];
    this.bg
      .clear()
      .rect(left + 3, top + 3, w, h)
      .fill({ color: C.ink, alpha: 0.35 })
      .rect(left - 2, top - 2, w + 4, h + 4)
      .fill(style === 'normal' ? C.ink : border)
      .rect(left, top, w, h)
      .fill(C.cream)
      // pixel tail
      .rect(-5, top + h, 10, 4)
      .fill(style === 'normal' ? C.ink : border)
      .rect(-3, top + h, 6, 2)
      .fill(C.cream)
      .rect(-2, top + h + 4, 4, 4)
      .fill(style === 'normal' ? C.ink : border);
    if (style === 'ask') this.badge.position.set(0, top - 26);
  }

  tick(dtMs: number): void {
    this.t += dtMs;
    if (!this.badge.visible) return;
    const phase = (this.t % 1200) / 1200;
    const s = Math.sin(phase * Math.PI);
    this.badge.scale.set(1 + 0.12 * s);
    this.badge.pivot.y = 4 * s;
  }
}
