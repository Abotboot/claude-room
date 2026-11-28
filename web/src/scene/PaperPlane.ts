import { Container, Graphics } from 'pixi.js';
import { flightMs, flightPoint } from './flight';
import type { Point } from './layout';
import { C } from './palette';

const PX = 2;
const FADE_MS = 220;
/** Headings snap to 8 directions so the pixel art doesn't smear. */
const STEP = Math.PI / 4;

/** Nose points right. o = ink outline, c = paper, a = fold shadow. */
const SHAPE = ['oo......', 'occoo...', 'oaacccoo', 'occoo...', 'oo......'];
const FILL: Record<string, number> = { o: C.ink, c: C.cream, a: 0xe6d3b3 };

function drawPlane(g: Graphics): Graphics {
  const w = (SHAPE[0]?.length ?? 0) * PX;
  const h = SHAPE.length * PX;
  SHAPE.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const color = FILL[ch];
      if (color !== undefined) g.rect(x * PX - w / 2, y * PX - h / 2, PX, PX).fill(color);
    });
  });
  return g;
}

/** A pixel paper plane carrying a note from one agent to another (or out the door). */
export class PaperPlane extends Container {
  private elapsed = 0;
  private readonly duration: number;

  constructor(
    private readonly from: Point,
    private readonly to: () => Point,
  ) {
    super();
    this.addChild(drawPlane(new Graphics()));
    this.duration = flightMs(from, to());
    this.place();
  }

  /** Returns false when the flight is over and the plane can be removed. */
  update(dtMs: number): boolean {
    this.elapsed += dtMs;
    this.place();
    const left = this.duration + FADE_MS - this.elapsed;
    this.alpha = Math.min(1, Math.max(0, left / FADE_MS), this.elapsed / 120);
    return left > 0;
  }

  private place(): void {
    // The recipient may walk while the plane is in the air, so the target is read every frame.
    const p = flightPoint(this.from, this.to(), this.elapsed / this.duration);
    this.position.set(p.x, p.y);
    this.rotation = Math.round(p.angle / STEP) * STEP;
  }
}
