/**
 * Merge Conflict on screen: the board of coloured code lines, the falling piece, the next one.
 * Each colour also has its own line pattern, so colours are told apart without colour too.
 */
import { CREAM, fill, INK, timeLeft, type PlayableGame } from './game';
import {
  COLS,
  fall,
  levelFor,
  newMerge,
  PIECE,
  ROWS,
  shift,
  stepMerge,
  turn,
  type MergeState,
} from './merge-rules';
import { ROUND_MS, type Control, type Rand, type Sound, type Step } from './types';

const W = 480;
const H = 320;
const CELL = 24;
const BOARD_X = (W - COLS * CELL) / 2;
const BOARD_Y = (H - ROWS * CELL) / 2;
const LINE_COLOURS = ['#e0644a', '#f2c232', '#62b86f', '#5b9be0'] as const;
/** Code line widths per colour (in quarters of a cell), so each looks different. */
const PATTERNS: readonly (readonly number[])[] = [
  [4, 2],
  [3, 3],
  [2, 4],
  [1, 3, 2],
];

function drawLine(ctx: CanvasRenderingContext2D, x: number, y: number, v: number): void {
  fill(ctx, x, y, CELL, CELL, INK);
  fill(ctx, x + 2, y + 2, CELL - 4, CELL - 4, LINE_COLOURS[v] ?? CREAM);
  const pattern = PATTERNS[v] ?? [];
  let cx = x + 4;
  for (const [i, part] of pattern.entries()) {
    const w = (part * (CELL - 8)) / 8;
    fill(ctx, cx, y + 8 + (i % 2) * 6, w, 3, INK);
    cx += w + 2;
  }
}

export class MergeGame implements PlayableGame {
  readonly id = 'merge' as const;
  readonly width = W;
  readonly height = H;
  readonly help = 'Left and right move. Up turns the colours. Down drops faster.';
  readonly buttons = [
    { control: 'left', label: 'Left' },
    { control: 'up', label: 'Turn' },
    { control: 'right', label: 'Right' },
    { control: 'down', label: 'Drop' },
  ] as const;
  private s: MergeState;

  constructor(
    private readonly calm: boolean,
    private readonly rand: Rand = Math.random,
  ) {
    this.s = newMerge(rand);
  }

  get score(): number {
    return this.s.score;
  }

  get over(): boolean {
    return this.s.over;
  }

  hud(): string {
    return `Score ${this.s.score} · Level ${levelFor(this.s.cleared)} · ${timeLeft(this.s.elapsed, ROUND_MS)}`;
  }

  private take(step: Step<MergeState>): readonly Sound[] {
    this.s = step.s;
    return step.sounds;
  }

  step(dt: number): readonly Sound[] {
    return this.take(stepMerge(this.s, dt, this.calm, this.rand));
  }

  control(c: Control, down: boolean): readonly Sound[] {
    if (!down) return [];
    if (c === 'left' || c === 'right') return this.take(shift(this.s, c === 'left' ? -1 : 1));
    if (c === 'down') return this.take(fall(this.s, this.rand));
    return this.take(turn(this.s));
  }

  pointer(x: number): readonly Sound[] {
    if (x < BOARD_X) return this.control('left', true);
    if (x > BOARD_X + COLS * CELL) return this.control('right', true);
    return this.control('up', true);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    fill(ctx, 0, 0, W, H, '#1d1826');
    for (let x = 0; x < W; x += 16) fill(ctx, x, 0, 1, H, '#241e30');
    fill(ctx, BOARD_X - 4, BOARD_Y - 4, COLS * CELL + 8, ROWS * CELL + 8, '#4a3d5c');
    fill(ctx, BOARD_X, BOARD_Y, COLS * CELL, ROWS * CELL, '#120f18');
    this.s.grid.forEach((row, r) =>
      row.forEach((v, c) => {
        if (v !== null) drawLine(ctx, BOARD_X + c * CELL, BOARD_Y + r * CELL, v);
      }),
    );
    const { col, row, cells } = this.s.piece;
    for (let i = 0; i < PIECE; i++)
      if (row + i >= 0)
        drawLine(ctx, BOARD_X + col * CELL, BOARD_Y + (row + i) * CELL, cells[i] ?? 0);
    this.drawNext(ctx);
  }

  private drawNext(ctx: CanvasRenderingContext2D): void {
    const x = BOARD_X + COLS * CELL + 28;
    ctx.fillStyle = CREAM;
    ctx.font = '12px "Pixelify Sans", monospace';
    ctx.fillText('NEXT', x, BOARD_Y + 12);
    this.s.next.forEach((v, i) => drawLine(ctx, x, BOARD_Y + 20 + i * CELL, v));
  }
}
