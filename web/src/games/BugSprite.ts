import { Circle, Graphics, type Container } from 'pixi.js';
import type { BugView } from '../../../src/shared/bug-hunt';
import type { Point } from '../scene/layout';
import { drawBug, drawSplat } from './bug-draw';
import { BUG_SPEED, crawl, GOLDEN_SPEED, STILL_MS } from './bug-rules';

/** Legs swap this often while crawling. */
const LEG_MS = 140;
/** Fading in or out (reduced motion, squash). */
const FADE_MS = 400;
/** How long the splat stays before it fades away. */
const SPLAT_MS = 700;
/** Drawn at twice the kit's pixel size, so a bug is easy to spot on the floor. */
const SCALE = 2;
/** How far from a bug a click still hits it; golden bugs are easier. */
const HIT = 20;
const GOLDEN_HIT = 30;

type Phase = 'in' | 'move' | 'still' | 'out' | 'splat' | 'done';

/**
 * One bug on the floor: crawls from its agent's desk to random places on the floor, or (with
 * reduced motion) fades in, stays put, and fades to the next place. Squashed, it goes flat.
 */
export class BugSprite {
  readonly g = new Graphics();
  private at: Point;
  private target: Point;
  private phase: Phase = 'in';
  private clock = 0;
  private legClock = 0;
  private frame = 0;
  golden: boolean;

  constructor(
    readonly bug: BugView,
    layer: Container,
    spawn: Point,
    private readonly next: () => Point,
    private readonly still: boolean,
    onHit: () => void,
  ) {
    this.golden = bug.fixed;
    this.at = still ? next() : spawn;
    this.target = still ? this.at : next();
    this.g.roundPixels = true;
    this.g.eventMode = 'static';
    this.g.cursor = 'pointer';
    this.g.alpha = 0;
    this.g.on('pointertap', onHit);
    this.draw();
    this.place();
    layer.addChild(this.g);
  }

  get done(): boolean {
    return this.phase === 'done';
  }

  get squashed(): boolean {
    return this.phase === 'splat' || this.phase === 'done';
  }

  /** Where the bug is now, in world pixels. */
  get where(): Point {
    return this.at;
  }

  turnGolden(): void {
    if (this.golden) return;
    this.golden = true;
    this.draw();
  }

  squash(): void {
    if (this.squashed) return;
    this.phase = 'splat';
    this.clock = 0;
    this.g.eventMode = 'none';
    this.g.scale.set(1, 1);
    if (!this.still) drawSplat(this.g, this.golden, SCALE);
  }

  /** Walks the bug on by `dt` milliseconds. */
  tick(dt: number): void {
    this.clock += dt;
    const fade = Math.min(1, this.clock / FADE_MS);
    if (this.phase === 'in') {
      this.g.alpha = fade;
      if (fade >= 1) this.setPhase(this.still ? 'still' : 'move');
    } else if (this.phase === 'move') this.move(dt);
    else if (this.phase === 'still' && this.clock >= STILL_MS) this.setPhase('out');
    else if (this.phase === 'out') {
      this.g.alpha = 1 - fade;
      if (fade >= 1) this.hop();
    } else if (this.phase === 'splat') {
      const left = this.still ? this.clock / FADE_MS : (this.clock - SPLAT_MS) / FADE_MS;
      this.g.alpha = Math.max(0, Math.min(1, 1 - left));
      if (left >= 1) this.setPhase('done');
    }
  }

  destroy(): void {
    this.g.destroy();
  }

  private setPhase(p: Phase): void {
    this.phase = p;
    this.clock = 0;
  }

  /** Reduced motion: to the next place while unseen, then fade in again. */
  private hop(): void {
    this.at = this.next();
    this.place();
    this.setPhase('in');
  }

  private move(dt: number): void {
    const speed = this.golden ? GOLDEN_SPEED : BUG_SPEED;
    const step = crawl(this.at, this.target, speed, dt);
    if (step.at.x !== this.at.x) this.g.scale.x = step.at.x > this.at.x ? 1 : -1;
    this.at = step.at;
    if (step.arrived) this.target = this.next();
    this.legClock += dt;
    if (this.legClock >= LEG_MS) {
      this.legClock = 0;
      this.frame = 1 - this.frame;
      this.draw();
    }
    this.place();
  }

  private draw(): void {
    drawBug(this.g, this.golden, this.frame, SCALE);
    this.g.hitArea = new Circle(0, -6 * SCALE, this.golden ? GOLDEN_HIT : HIT);
  }

  private place(): void {
    this.g.position.set(Math.round(this.at.x), Math.round(this.at.y));
    this.g.zIndex = this.at.y;
  }
}
