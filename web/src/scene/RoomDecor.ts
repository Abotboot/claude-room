import { Container, Graphics, Text } from 'pixi.js';
import { pixelText } from './glyphs';
import { C } from './palette';
import { buntingFlags, plateLabel, tintToward } from './decor-geometry';

/** Where the decor goes on the 1080×810 office (measured on the background art). */
const BUNTING = { x0: 236, x1: 984, y: 13, spacing: 26, flagW: 14, flagH: 13 };
const PLATE = { cx: 607, y: 44, h: 18, pad: 6 };
/** The lounge rug parts not covered by the sofa and side table. */
const RUG_PARTS: readonly (readonly [number, number, number, number])[] = [
  [786, 690, 20, 108],
  [806, 766, 252, 32],
  [1050, 690, 8, 76],
];

/**
 * A project's room gets its own look: bunting along the top of the wall, a name plate and
 * the lounge rug in the project's colour. The All view shows none of it.
 */
export class RoomDecor extends Container {
  private readonly bunting = new Graphics();
  private readonly rug = new Graphics();
  private readonly plate = new Graphics();
  private readonly plateText = new Text({
    text: '',
    resolution: 4,
    style: { fontFamily: "'Pixelify Sans', monospace", fontSize: 10, fill: C.ink },
  });
  private key = '';

  constructor() {
    super();
    this.rug.blendMode = 'multiply';
    this.plateText.anchor.set(0.5, 0.5);
    this.addChild(this.rug, this.bunting, this.plate, this.plateText);
    this.visible = false;
  }

  /** `project` null means the All view. */
  show(project: string | null, color: number): void {
    const key = project === null ? '' : `${project}:${color}`;
    if (key === this.key) return;
    this.key = key;
    this.visible = project !== null;
    if (project === null) return;
    this.drawRug(color);
    this.drawBunting(color);
    this.drawPlate(project, color);
  }

  private drawRug(color: number): void {
    const g = this.rug.clear();
    const tint = tintToward(color, 0xffffff, 0.1);
    for (const [x, y, w, h] of RUG_PARTS) g.rect(x, y, w, h).fill(tint);
  }

  private drawBunting(color: number): void {
    const { x0, x1, y, spacing, flagW, flagH } = BUNTING;
    const g = this.bunting.clear();
    g.moveTo(x0 - 6, y)
      .lineTo(x1 + 6, y)
      .stroke({ color: C.ink, width: 2 });
    const dark = tintToward(color, 0x000000, 0.25);
    const light = tintToward(color, 0xffffff, 0.25);
    for (const f of buntingFlags(x0, x1, y, spacing)) {
      g.poly([f.x - flagW / 2, f.y, f.x + flagW / 2, f.y, f.x, f.y + flagH])
        .fill(f.dark ? dark : light)
        .stroke({ color: C.ink, width: 1 });
    }
  }

  private drawPlate(project: string, color: number): void {
    this.plateText.text = pixelText(plateLabel(project));
    const w = Math.ceil(this.plateText.width) + PLATE.pad * 2;
    const { cx, y, h } = PLATE;
    this.plate
      .clear()
      .rect(cx - w / 2 - 2, y - 2, w + 4, h + 4)
      .fill(C.ink)
      .rect(cx - w / 2, y, w, h)
      .fill(tintToward(color, 0xffffff, 0.55));
    this.plateText.position.set(cx, y + h / 2);
  }
}
