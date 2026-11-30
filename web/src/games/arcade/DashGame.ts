/**
 * Deploy Dash on screen: racks of servers scroll by, a little deployer runs along the floor,
 * bugs crawl, cables hang and green checks float.
 */
import {
  DASH_H,
  DASH_W,
  dashScore,
  GROUND,
  newDash,
  runnerBox,
  stepDash,
  type DashState,
  type Thing,
} from './dash-rules';
import { CREAM, fill, INK, timeLeft, type PlayableGame } from './game';
import { ROUND_MS, type Control, type Rand, type Sound } from './types';

const RACK_GAP = 96;

function drawRoom(ctx: CanvasRenderingContext2D, distance: number): void {
  fill(ctx, 0, 0, DASH_W, DASH_H, '#1b2130');
  // Racks slide by at half speed, so the room has depth.
  const off = (distance / 2) % RACK_GAP;
  for (let x = -off; x < DASH_W; x += RACK_GAP) {
    fill(ctx, x + 8, 40, 64, GROUND - 40, '#2b3346');
    for (let y = 52; y < GROUND - 16; y += 18) {
      fill(ctx, x + 14, y, 52, 10, '#3a4560');
      fill(
        ctx,
        x + 18,
        y + 4,
        4,
        2,
        (Math.floor(y / 18) + Math.floor(x)) % 3 ? '#62b86f' : '#f2c232',
      );
    }
  }
  fill(ctx, 0, GROUND, DASH_W, DASH_H - GROUND, '#4a3d5c');
  const tile = distance % 32;
  for (let x = -tile; x < DASH_W; x += 32) fill(ctx, x, GROUND, 2, DASH_H - GROUND, '#3a2f49');
}

/** A beetle seen from the side, head to the left (towards the runner), in its 24×18 box. */
function drawBug(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const legs = Math.floor(x / 6) % 2;
  for (const lx of [8, 13, 18]) fill(ctx, x + lx + legs, y + 14, 2, 4, INK);
  fill(ctx, x + 1, y + 1, 2, 2, INK);
  fill(ctx, x + 3, y + 2, 2, 5, INK);
  fill(ctx, x + 6, y + 3, 16, 12, INK);
  fill(ctx, x + 4, y + 5, 20, 8, INK);
  fill(ctx, x + 8, y + 4, 13, 9, '#e0644a');
  fill(ctx, x + 14, y + 4, 1, 9, INK);
  fill(ctx, x + 10, y + 6, 2, 2, INK);
  fill(ctx, x + 17, y + 8, 2, 2, INK);
  fill(ctx, x, y + 6, 7, 7, INK);
  fill(ctx, x + 2, y + 8, 2, 2, CREAM);
}

/** A loose loop of cable hanging from the ceiling, its plug at the bottom of the box. */
function drawCable(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const wire = '#f2c232';
  const bottom = y + h - 10;
  for (const wx of [x + 4, x + w - 9]) {
    fill(ctx, wx, 0, 5, bottom + 4, INK);
    fill(ctx, wx + 1, 0, 3, bottom + 3, wire);
  }
  fill(ctx, x + 4, bottom - 1, w - 8, 5, INK);
  fill(ctx, x + 5, bottom, w - 10, 3, wire);
  const px = x + w / 2 - 6;
  fill(ctx, px, bottom + 2, 12, 8, INK);
  fill(ctx, px + 2, bottom + 3, 8, 5, '#9aa3b5');
  fill(ctx, px + 3, y + h - 2, 2, 2, INK);
  fill(ctx, px + 7, y + h - 2, 2, 2, INK);
}

function drawThing(ctx: CanvasRenderingContext2D, t: Thing): void {
  const { x, y, w, h } = t.box;
  if (t.kind === 'bug') {
    drawBug(ctx, x, y);
    return;
  }
  if (t.kind === 'cable') {
    drawCable(ctx, x, y, w, h);
    return;
  }
  fill(ctx, x, y, w, h, '#62b86f');
  fill(ctx, x + 3, y + 8, 3, 3, CREAM);
  fill(ctx, x + 6, y + 10, 3, 3, CREAM);
  fill(ctx, x + 9, y + 4, 3, 6, CREAM);
}

function drawRunner(ctx: CanvasRenderingContext2D, s: DashState): void {
  const b = runnerBox(s);
  const legs = s.lift === 0 && Math.floor(s.distance / 24) % 2 === 0;
  fill(ctx, b.x + 4, b.y, 12, 10, '#f0c8a0');
  fill(ctx, b.x + 2, b.y, 16, 4, '#6b4a2f');
  fill(ctx, b.x + 12, b.y + 4, 2, 2, INK);
  fill(ctx, b.x + 2, b.y + 10, 16, b.h - 16, '#5b9be0');
  fill(ctx, b.x + (legs ? 2 : 6), b.y + b.h - 6, 6, 6, INK);
  fill(ctx, b.x + (legs ? 12 : 8), b.y + b.h - 6, 6, 6, INK);
}

export class DashGame implements PlayableGame {
  readonly id = 'dash' as const;
  readonly width = DASH_W;
  readonly height = DASH_H;
  readonly help = 'Up or Space jumps over bugs. Hold Down to duck under cables. Grab the checks.';
  readonly buttons = [
    { control: 'up', label: 'Jump' },
    { control: 'down', label: 'Duck', hold: true },
  ] as const;
  private s: DashState = newDash();
  private jump = false;
  private duck = false;

  constructor(
    private readonly calm: boolean,
    private readonly rand: Rand = Math.random,
  ) {}

  get score(): number {
    return dashScore(this.s);
  }

  get over(): boolean {
    return this.s.over;
  }

  hud(): string {
    return `Score ${this.score} · Checks ${this.s.checks} · ${timeLeft(this.s.elapsed, ROUND_MS)}`;
  }

  step(dt: number): readonly Sound[] {
    const r = stepDash(this.s, dt, { jump: this.jump, duck: this.duck }, this.calm, this.rand);
    this.jump = false;
    this.s = r.s;
    return r.sounds;
  }

  control(c: Control, down: boolean): readonly Sound[] {
    if (c === 'down') this.duck = down;
    else if ((c === 'up' || c === 'action') && down) this.jump = true;
    return [];
  }

  pointer(): readonly Sound[] {
    this.jump = true;
    return [];
  }

  draw(ctx: CanvasRenderingContext2D): void {
    drawRoom(ctx, this.s.distance);
    for (const t of this.s.things) drawThing(ctx, t);
    drawRunner(ctx, this.s);
  }
}
