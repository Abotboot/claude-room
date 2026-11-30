/**
 * Bug Squash on screen: bugs come down a carpet towards a row of desks. Click or tap them, or
 * steer the yellow ring with the arrow keys and press Space.
 */
import { CREAM, fill, INK, timeLeft, type PlayableGame } from './game';
import {
  DESK_LINE,
  hitSquash,
  LIVES,
  newSquash,
  SQUASH_H,
  SQUASH_W,
  stepSquash,
  WAVES,
  type Crawler,
  type SquashState,
} from './squash-rules';
import { ROUND_MS, type Control, type Rand, type Sound, type Step } from './types';

/** How fast the keyboard ring moves, pixels a second. */
const RING_SPEED = 260;
const SPLAT_MS = 400;

interface Splat {
  readonly x: number;
  readonly y: number;
  readonly until: number;
}

function drawBug(ctx: CanvasRenderingContext2D, b: Crawler): void {
  const x = Math.round(b.x);
  const y = Math.round(b.y);
  for (const dy of [-4, 0, 4]) {
    fill(ctx, x - 10, y + dy, 4, 2, INK);
    fill(ctx, x + 6, y + dy, 4, 2, INK);
  }
  fill(ctx, x - 7, y - 8, 14, 16, INK);
  fill(ctx, x - 5, y - 6, 10, 12, '#e0644a');
  fill(ctx, x - 1, y - 6, 2, 12, INK);
  fill(ctx, x - 4, y + 6, 8, 4, INK);
}

function drawFloor(ctx: CanvasRenderingContext2D): void {
  fill(ctx, 0, 0, SQUASH_W, SQUASH_H, '#9a6a3e');
  for (let y = 0; y < DESK_LINE; y += 16)
    for (let x = (y / 16) % 2 ? 0 : 24; x < SQUASH_W; x += 48) fill(ctx, x, y, 2, 16, '#86592f');
  fill(ctx, 0, DESK_LINE, SQUASH_W, SQUASH_H - DESK_LINE, INK);
  for (let x = 8; x < SQUASH_W; x += 96) {
    fill(ctx, x, DESK_LINE + 4, 80, 40, '#c99a5e');
    fill(ctx, x + 26, DESK_LINE - 18, 28, 20, INK);
    fill(ctx, x + 28, DESK_LINE - 16, 24, 14, '#5b9be0');
  }
}

export class SquashGame implements PlayableGame {
  readonly id = 'squash' as const;
  readonly width = SQUASH_W;
  readonly height = SQUASH_H;
  readonly help =
    'Click or tap the bugs before they reach the desks. Or move the ring with the arrows and press Space.';
  readonly buttons = [] as const;
  private s: SquashState = newSquash();
  private ring = { x: SQUASH_W / 2, y: DESK_LINE / 2 };
  private readonly held = new Set<Control>();
  private splats: readonly Splat[] = [];

  constructor(
    private readonly calm: boolean,
    private readonly rand: Rand = Math.random,
  ) {}

  get score(): number {
    return this.s.score;
  }

  get over(): boolean {
    return this.s.over;
  }

  hud(): string {
    const combo = this.s.combo > 1 ? ` · Combo ×${this.s.combo}` : '';
    return `Score ${this.s.score} · Wave ${this.s.wave}/${WAVES} · Lives ${this.s.lives}/${LIVES}${combo} · ${timeLeft(this.s.elapsed, ROUND_MS)}`;
  }

  step(dt: number): readonly Sound[] {
    this.moveRing(dt);
    this.splats = this.splats.filter((p) => p.until > this.s.elapsed);
    return this.take(stepSquash(this.s, dt, this.calm, this.rand));
  }

  control(c: Control, down: boolean): readonly Sound[] {
    if (c === 'action') return down ? this.hit(this.ring.x, this.ring.y) : [];
    if (down) this.held.add(c);
    else this.held.delete(c);
    return [];
  }

  pointer(x: number, y: number): readonly Sound[] {
    return this.hit(x, y);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    drawFloor(ctx);
    for (const p of this.splats) {
      fill(ctx, p.x - 8, p.y - 4, 16, 8, '#6f8f3a');
      fill(ctx, p.x - 4, p.y - 8, 8, 16, '#6f8f3a');
    }
    for (const b of this.s.bugs) drawBug(ctx, b);
    const { x, y } = this.ring;
    ctx.strokeStyle = '#f2c232';
    ctx.lineWidth = 3;
    ctx.strokeRect(Math.round(x) - 14, Math.round(y) - 14, 28, 28);
    fill(ctx, x - 1, y - 1, 3, 3, CREAM);
  }

  private take(step: Step<SquashState>): readonly Sound[] {
    this.s = step.s;
    return step.sounds;
  }

  private hit(x: number, y: number): readonly Sound[] {
    const before = this.s.squashed;
    const sounds = this.take(hitSquash(this.s, x, y));
    if (this.s.squashed > before)
      this.splats = [...this.splats, { x, y, until: this.s.elapsed + SPLAT_MS }];
    return sounds;
  }

  private moveRing(dt: number): void {
    const d = (RING_SPEED * dt) / 1000;
    const dx = (this.held.has('right') ? d : 0) - (this.held.has('left') ? d : 0);
    const dy = (this.held.has('down') ? d : 0) - (this.held.has('up') ? d : 0);
    this.ring = {
      x: Math.min(SQUASH_W - 8, Math.max(8, this.ring.x + dx)),
      y: Math.min(DESK_LINE, Math.max(8, this.ring.y + dy)),
    };
  }
}
