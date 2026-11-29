import { Container, Graphics, Rectangle, Text } from 'pixi.js';
import { hitOrder, type Hotspot } from './hotspots';
import { C } from './palette';

const FONT = "'Pixelify Sans', monospace";
/** Labels sit above the item, or below it when the item touches the top of the room. */
const LABEL_GAP = 4;
const TOP_ROOM = 22;
/** The page's accent orange. */
const ACCENT = 0xd97757;

/**
 * Click areas for the office items: a pointer cursor, a dashed outline and the item's name on
 * hover, and a tap opens its card. Sits above the room and below the people, so clicking a
 * character still opens the monitor and desks keep their own zoom click.
 */
export class HotspotLayer extends Container {
  private readonly outline = new Graphics();
  private readonly nameTag: Text;
  private readonly tag = new Graphics();
  private readonly hits = new Container();
  private key = '';

  /** Called with the hotspot when someone clicks an item. */
  onOpen: (spot: Hotspot) => void = () => {};

  constructor() {
    super();
    this.nameTag = new Text({
      text: '',
      resolution: 4,
      style: { fontFamily: FONT, fontSize: 12, fill: C.cream },
    });
    this.nameTag.anchor.set(0.5, 1);
    this.addChild(this.hits, this.outline, this.tag, this.nameTag);
    for (const g of [this.outline, this.tag, this.nameTag]) g.eventMode = 'none';
    this.hover(null);
  }

  setSpots(spots: readonly Hotspot[]): void {
    const key = JSON.stringify(spots);
    if (key === this.key) return;
    this.key = key;
    this.hover(null);
    for (const old of this.hits.removeChildren()) old.destroy();
    for (const spot of hitOrder(spots)) {
      const hit = new Container();
      const { x, y, w, h } = spot.rect;
      hit.eventMode = 'static';
      hit.cursor = 'pointer';
      hit.hitArea = new Rectangle(x, y, w, h);
      hit.label = spot.id;
      hit.on('pointerover', () => this.hover(spot));
      hit.on('pointerout', () => this.hover(null));
      hit.on('pointertap', () => this.onOpen(spot));
      this.hits.addChild(hit);
    }
  }

  private hover(spot: Hotspot | null): void {
    const g = this.outline.clear();
    this.tag.clear();
    this.nameTag.visible = spot !== null;
    if (!spot) return;
    const { x, y, w, h } = spot.rect;
    // A dark shadow under accent dashes: readable on the cream wall and the wooden floor.
    dashed(g, x - 1, y - 1, w + 4, h + 4, C.ink);
    dashed(g, x - 2, y - 2, w + 4, h + 4, ACCENT);
    this.nameTag.text = spot.name;
    const below = y < TOP_ROOM + this.nameTag.height;
    const lx = Math.round(x + w / 2);
    const ly = below ? y + h + LABEL_GAP + this.nameTag.height : y - LABEL_GAP;
    this.nameTag.position.set(lx, Math.round(ly));
    const pad = 4;
    const tw = Math.ceil(this.nameTag.width) + pad * 2;
    const th = Math.ceil(this.nameTag.height) + 2;
    this.tag
      .rect(lx - tw / 2 + 2, ly - th + 2, tw, th)
      .fill({ color: C.ink, alpha: 0.5 })
      .rect(lx - tw / 2, ly - th, tw, th)
      .fill({ color: C.ink, alpha: 0.92 });
  }
}

/** A 2 px dashed box, in the room's pixel grid. */
function dashed(g: Graphics, x: number, y: number, w: number, h: number, color: number): void {
  const dash = 6;
  const step = 10;
  for (let i = 0; i < w; i += step) {
    const len = Math.min(dash, w - i);
    g.rect(x + i, y, len, 2).rect(x + i, y + h - 2, len, 2);
  }
  for (let i = 0; i < h; i += step) {
    const len = Math.min(dash, h - i);
    g.rect(x, y + i, 2, len).rect(x + w - 2, y + i, 2, len);
  }
  g.fill(color);
}
