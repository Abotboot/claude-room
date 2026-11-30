import { Container, Graphics, Text } from 'pixi.js';
import type { BubbleBox } from './bubbleLayout';
import { C } from './palette';
import { pixelText } from './glyphs';
import { DESTROY_DEEP } from './dispose';

export type BubbleStyle = 'normal' | 'ask' | 'error' | 'done';
/**
 * What the ask bubble offers: Review (jump to the queue card, where the full request and
 * Allow are) or Deny. Never Allow: a one-line preview is not enough to approve from.
 */
export type BubbleChoice = 'review' | 'deny';
export type BubbleAction = (choice: BubbleChoice) => void;

const FONT = "'Pixelify Sans', 'JetBrains Mono', monospace";
const EDGE = 6;
const BUTTON_W = 52;
const BUTTONS_W = BUTTON_W * 2 + 8;
const BUTTON_ROW = 26;
const DETAIL_ROW = 16;
/** Thoughts wrap at this width so the bubble stays readable. */
const WRAP_WIDTH = 260;

const ACCENT: Record<BubbleStyle, number> = {
  normal: C.ink,
  ask: C.ask,
  error: C.error,
  done: C.ok,
};

/**
 * Speech bubble in the design's style: cream card, dark 2px border, hard shadow, name + text.
 * The card slides sideways to stay inside the room while the tail keeps pointing at the head.
 */
export class Bubble extends Container {
  private readonly card = new Container();
  private readonly bg = new Graphics();
  private readonly tail = new Graphics();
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
  /** What is being approved; the full text is on the queue card. */
  private readonly detailText = new Text({
    text: '',
    resolution: 3,
    style: { fontFamily: FONT, fontSize: 11, fill: C.inkSoft },
  });
  private readonly badge = new Container();
  private readonly buttons = new Container();
  private action: BubbleAction | null = null;
  private preview = '';
  /** A coffee-talk line said out loud; it replaces the activity text while it lasts. */
  private speech: string | null = null;
  private last: [string, string | null, BubbleStyle] = ['', null, 'normal'];
  private key = '';
  private cardW = 0;
  /** Card top (local) and height, including the "?" badge of an ask. */
  private top = 0;
  private cardH = 0;
  private t = 0;

  constructor() {
    super();
    const mark = new Text({
      text: '?',
      resolution: 3,
      style: { fontFamily: FONT, fontSize: 20, fill: C.cream },
    });
    mark.anchor.set(0.5);
    mark.position.set(-1, -1);
    const box = new Graphics()
      .rect(-13, -13, 30, 30)
      .fill({ color: C.ink, alpha: 0.35 })
      .rect(-16, -16, 30, 30)
      .fill(C.ink)
      .rect(-14, -14, 26, 26)
      .fill(C.ask);
    this.badge.addChild(box, mark);
    this.card.addChild(this.bg, this.nameText, this.bodyText, this.detailText, this.buttons);
    this.addChild(this.card, this.tail, this.badge);
  }

  /**
   * Show Review / Deny buttons (approve from the screen) with what is asked, or hide them
   * with null. Without a preview of the command there are no buttons.
   */
  setAction(action: BubbleAction | null, preview = ''): void {
    const next = preview ? action : null;
    if (next === this.action && preview === this.preview) return;
    this.action = next;
    this.preview = next ? preview : '';
    this.show(...this.last);
  }

  /** Say a short line (coffee talk) over whatever the bubble shows; null goes back to normal. */
  setSpeech(text: string | null): void {
    if (text === this.speech) return;
    this.speech = text;
    this.show(...this.last);
  }

  /** The coffee-talk line on show, if any (for the end-to-end tests). */
  get saying(): string | null {
    return this.speech;
  }

  /** `wrap`: long text (a thought) wraps onto several lines instead of one wide line. */
  show(name: string, rawText: string | null, rawStyle: BubbleStyle, wrap = false): void {
    this.last = [name, rawText, rawStyle];
    // An agent asking the boss never chats, so speech only ever replaces a calm bubble.
    const speaking = this.speech !== null && rawStyle !== 'ask';
    const text = speaking ? `“${this.speech}”` : rawText;
    const style = speaking ? 'normal' : rawStyle;
    const withButtons = style === 'ask' && this.action !== null && this.preview !== '';
    const key = `${name}|${text ?? ''}|${style}|${withButtons}|${this.preview}|${wrap}`;
    if (key === this.key) return;
    this.key = key;
    this.bodyText.style.wordWrap = wrap;
    this.bodyText.style.wordWrapWidth = WRAP_WIDTH;
    this.badge.visible = style === 'ask';
    this.nameText.text = pixelText(style === 'ask' ? `${name} asks` : name);
    this.bodyText.text = pixelText(text ?? '');
    this.bodyText.visible = !!text;
    const padX = 8;
    this.detailText.text = withButtons ? this.preview : '';
    this.detailText.visible = withButtons;
    const textW = Math.max(this.nameText.width, text ? this.bodyText.width : 0);
    const extraW = withButtons ? Math.max(BUTTONS_W, this.detailText.width) : 0;
    const w = Math.ceil(Math.max(textW, extraW)) + padX * 2;
    const extraH = withButtons ? BUTTON_ROW + DETAIL_ROW : 0;
    // One line of text is 16px; wrapped thoughts grow the card to fit every line.
    const bodyH = text ? Math.max(16, Math.ceil(this.bodyText.height)) : 0;
    const h = (text ? 22 + bodyH : 22) + extraH;
    const top = -h - 12;
    this.cardW = w;
    this.nameText.position.set(padX, top + 4);
    this.bodyText.position.set(padX, top + 18);
    this.detailText.position.set(padX, top + h - BUTTON_ROW - DETAIL_ROW + 2);
    const border = style === 'normal' ? C.ink : ACCENT[style];
    this.bg
      .clear()
      .rect(3, top + 3, w, h)
      .fill({ color: C.ink, alpha: 0.35 })
      .rect(-2, top - 2, w + 4, h + 4)
      .fill(border)
      .rect(0, top, w, h)
      .fill(C.cream);
    this.tail
      .clear()
      .rect(-5, top + h, 10, 4)
      .fill(border)
      .rect(-3, top + h, 6, 2)
      .fill(C.cream)
      .rect(-2, top + h + 4, 4, 4)
      .fill(border);
    this.drawButtons(withButtons, padX, top + h - BUTTON_ROW + 2);
    this.card.x = -Math.round(w / 2);
    if (style === 'ask') this.badge.position.set(0, top - 26);
    this.top = style === 'ask' ? top - 42 : top - 2;
    this.cardH = top + h + 2 - this.top;
  }

  /** The card's rectangle in world space before any lift. */
  box(): BubbleBox {
    return {
      x: this.x + this.card.x - 2,
      y: this.y + this.top,
      w: this.cardW + 5,
      h: this.cardH,
    };
  }

  /** Raise the whole bubble so it doesn't cover a neighbour's (see bubbleLayout.ts). */
  lift(dy: number): void {
    this.pivot.y = Math.round(dy);
  }

  private drawButtons(visible: boolean, x: number, y: number): void {
    this.buttons.removeChildren().forEach((c) => c.destroy(DESTROY_DEEP));
    this.buttons.visible = visible;
    if (!visible) return;
    const make = (label: string, fill: number, choice: BubbleChoice, bx: number) => {
      const btn = new Container();
      const t = new Text({
        text: label,
        resolution: 3,
        style: { fontFamily: FONT, fontSize: 12, fill: C.ink },
      });
      t.position.set(6, 2);
      const bw = BUTTON_W;
      btn.addChild(
        new Graphics()
          .rect(2, 2, bw, 18)
          .fill({ color: C.ink, alpha: 0.35 })
          .rect(-1, -1, bw + 2, 20)
          .fill(C.ink)
          .rect(0, 0, bw, 18)
          .fill(fill),
        t,
      );
      t.x = Math.round((bw - t.width) / 2);
      btn.position.set(bx, y);
      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      // An explicit click is the only way a decision is ever made.
      btn.on('pointertap', (e) => {
        e.stopPropagation();
        this.action?.(choice);
      });
      return btn;
    };
    this.buttons.addChild(
      make('Review', C.ask, 'review', x),
      make('Deny', C.cream, 'deny', x + BUTTON_W + 8),
    );
  }

  /** Place the bubble over a head at worldX, keeping the card inside [0, roomWidth]. */
  placeAt(worldX: number, worldY: number, roomWidth: number): void {
    this.position.set(Math.round(worldX), Math.round(worldY));
    const half = Math.round(this.cardW / 2);
    const min = EDGE - worldX;
    const max = roomWidth - EDGE - worldX - this.cardW;
    this.card.x = Math.round(Math.min(Math.max(-half, min), max));
  }

  tick(dtMs: number): void {
    this.t += dtMs;
    if (!this.badge.visible) return;
    const s = Math.sin(((this.t % 1200) / 1200) * Math.PI);
    this.badge.scale.set(1 + 0.12 * s);
    this.badge.pivot.y = 4 * s;
  }
}
