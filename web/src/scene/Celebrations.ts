import { Container, Graphics } from 'pixi.js';
import type { Point } from './layout';
import {
  ICONS,
  burst,
  iconPixels,
  iconPop,
  particleAlpha,
  rocketAt,
  stepParticles,
  type Particle,
  type PixelIcon,
} from './fx';

/** Pixel size of icon pixels at full scale (icons are 8×8, so 24px on screen). */
const ICON_PX = 3;
const ROCKET_PX = 2;
const TRAIL_STEPS = 4;
const TRAIL_GAP_MS = 70;
/** How far above the head an icon pops. */
const POP_ABOVE = 28;

interface Pop {
  readonly icon: PixelIcon;
  readonly at: Point;
  readonly age: number;
}

/**
 * Short-lived celebration visuals drawn on one Graphics: confetti, smoke, popping icons and the
 * push rocket. All motion comes from the pure functions in fx.ts.
 */
export class Celebrations extends Container {
  private readonly g = new Graphics();
  private particles: readonly Particle[] = [];
  private pops: readonly Pop[] = [];
  private rockets: readonly number[] = [];

  constructor() {
    super();
    this.g.roundPixels = true;
    this.addChild(this.g);
  }

  confetti(head: Point): void {
    this.particles = [...this.particles, ...burst('confetti', head)];
  }

  smoke(head: Point): void {
    this.particles = [...this.particles, ...burst('smoke', head)];
  }

  pop(icon: 'bell' | 'thumb' | 'trophy', head: Point): void {
    this.pops = [...this.pops, { icon: ICONS[icon], at: head, age: 0 }];
  }

  rocket(): void {
    this.rockets = [...this.rockets, 0];
  }

  clear(): void {
    this.particles = [];
    this.pops = [];
    this.rockets = [];
    this.g.clear();
  }

  /** Anything on screen right now (confetti, smoke, a pop or the rocket). */
  get active(): boolean {
    return this.particles.length + this.pops.length + this.rockets.length > 0;
  }

  update(dtMs: number): void {
    // Nothing to show: skip the clear, so an empty layer costs no geometry rebuild per frame.
    if (!this.active) return;
    this.particles = stepParticles(this.particles, dtMs);
    this.pops = this.pops
      .map((p) => ({ ...p, age: p.age + dtMs }))
      .filter((p) => iconPop(p.age) !== null);
    this.rockets = this.rockets.map((a) => a + dtMs).filter((a) => rocketAt(a) !== null);
    this.draw();
  }

  private draw(): void {
    const g = this.g.clear();
    for (const p of this.particles) {
      const s = Math.max(1, Math.round(p.size));
      g.rect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s).fill({
        color: p.color,
        alpha: particleAlpha(p),
      });
    }
    for (const p of this.pops) {
      const pop = iconPop(p.age);
      if (!pop) continue;
      const px = Math.max(1, Math.round(ICON_PX * pop.scale));
      this.drawIcon(p.icon, p.at.x, p.at.y - POP_ABOVE - pop.lift, px, pop.alpha);
    }
    for (const age of this.rockets) this.drawRocket(age);
  }

  private drawRocket(age: number): void {
    const head = rocketAt(age);
    if (!head) return;
    for (let i = TRAIL_STEPS; i >= 1; i--) {
      const t = rocketAt(age - i * TRAIL_GAP_MS);
      if (!t) continue;
      const s = 2 + (TRAIL_STEPS - i);
      this.g.rect(t.x - s / 2, t.y + 10, s, s).fill({
        color: ICONS.rocket.colors.f as number,
        alpha: head.alpha * (0.2 + 0.15 * (TRAIL_STEPS - i)),
      });
    }
    this.drawIcon(ICONS.rocket, head.x, head.y, ROCKET_PX, head.alpha);
  }

  /** Draw an icon centered on (cx, cy). */
  private drawIcon(icon: PixelIcon, cx: number, cy: number, px: number, alpha: number): void {
    const w = (icon.rows[0]?.length ?? 0) * px;
    const h = icon.rows.length * px;
    const x0 = Math.round(cx - w / 2);
    const y0 = Math.round(cy - h / 2);
    for (const { x, y, key } of iconPixels(icon)) {
      const color = icon.colors[key];
      if (color === undefined) continue;
      this.g.rect(x0 + x * px, y0 + y * px, px, px).fill({ color, alpha });
    }
  }
}
