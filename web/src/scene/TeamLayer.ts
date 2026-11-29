import { Container, Graphics } from 'pixi.js';
import type { Point } from './layout';
import { dottedSegments } from './links';
import { C } from './palette';
import { PaperPlane } from './PaperPlane';
import { DESTROY_DEEP } from './dispose';

/** Keeps the room calm: extra notes beyond this are simply not drawn. */
const MAX_PLANES = 6;

/** Team overlay: paper planes between agents and dotted links to subagents on hover. */
export class TeamLayer extends Container {
  private readonly links = new Graphics();
  private planes: PaperPlane[] = [];

  constructor() {
    super();
    this.addChild(this.links);
  }

  get planeCount(): number {
    return this.planes.length;
  }

  send(from: Point, to: () => Point): void {
    if (this.planes.length >= MAX_PLANES) return;
    const plane = new PaperPlane(from, to);
    this.planes = [...this.planes, plane];
    this.addChild(plane);
  }

  /** Thin dotted lines from one agent to each of its subagents; empty `to` clears them. */
  drawLinks(from: Point | null, to: readonly Point[]): void {
    const g = this.links.clear();
    if (!from) return;
    for (const target of to)
      for (const [a, b] of dottedSegments(from, target, 4, 4))
        g.moveTo(Math.round(a.x), Math.round(a.y)).lineTo(Math.round(b.x), Math.round(b.y));
    g.stroke({ color: C.cream, width: 2, alpha: 0.75 });
  }

  update(dtMs: number): void {
    const done = this.planes.filter((p) => !p.update(dtMs));
    if (done.length === 0) return;
    for (const p of done) p.destroy(DESTROY_DEEP);
    this.planes = this.planes.filter((p) => !done.includes(p));
  }
}
