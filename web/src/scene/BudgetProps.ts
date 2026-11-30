import { Container, Graphics, Text } from 'pixi.js';
import { BASE_ITEMS } from './hotspots';
import { C } from './palette';

const FONT = "'Pixelify Sans', monospace";
const RED = 0xe5534b;
const PAD = 4;

const rectOf = (id: string) => BASE_ITEMS.find((i) => i.id === id)?.rect ?? null;

/** A small dark tag with one line of text, centred on (x, y). */
class Tag extends Container {
  private readonly back = new Graphics();
  private readonly line: Text;

  constructor(size: number, colour: number) {
    super();
    this.line = new Text({
      text: '',
      resolution: 3,
      style: { fontFamily: FONT, fontSize: size, fill: colour, letterSpacing: 1 },
    });
    this.line.anchor.set(0.5);
    this.addChild(this.back, this.line);
    this.visible = false;
  }

  /** The words on show, or null while hidden. */
  get text(): string | null {
    return this.visible ? this.line.text : null;
  }

  show(text: string | null): void {
    this.visible = text !== null;
    if (text === null || text === this.line.text) return;
    this.line.text = text;
    const w = Math.ceil(this.line.width) + PAD * 2;
    const h = Math.ceil(this.line.height) + PAD;
    this.back
      .clear()
      .rect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2)
      .fill(RED)
      .rect(-w / 2, -h / 2, w, h)
      .fill(C.ink);
  }
}

/**
 * Over the daily budget: the coffee machine shows today's spend and the boss desk says so.
 * Static (no animation), so it suits reduced motion; it never touches the agents.
 */
export class BudgetProps extends Container {
  private readonly spend = new Tag(11, 0xffd7d2);
  private readonly sign = new Tag(12, 0xffd7d2);

  constructor() {
    super();
    const coffee = rectOf('coffee');
    const desk = rectOf('boss-desk');
    if (coffee) this.spend.position.set(coffee.x + coffee.w / 2, coffee.y + 66);
    if (desk) this.sign.position.set(desk.x + desk.w / 2, desk.y + desk.h - 10);
    this.addChild(this.spend, this.sign);
    this.eventMode = 'none';
  }

  /** `spent` is the formatted amount while over budget, or null to hide both. */
  set(spent: string | null): void {
    this.spend.show(spent);
    this.sign.show(spent === null ? null : "Over today's budget");
  }

  /** What shows now (for the e2e hook). */
  get shown(): { readonly spend: string | null; readonly sign: string | null } {
    return { spend: this.spend.text, sign: this.sign.text };
  }
}
