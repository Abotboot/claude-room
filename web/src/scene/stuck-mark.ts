import type { Graphics } from 'pixi.js';
import { prefersReducedMotion } from '../ui/motion';

/** The red "!" over a stuck agent's head, as pixel art (o = dark outline, x = red). */
export const STUCK_MARK: readonly string[] = [
  'ooooo',
  'oxxxo',
  'oxxxo',
  'oxxxo',
  'oxxxo',
  'oxxxo',
  'ooooo',
  '.....',
  'ooooo',
  'oxxxo',
  'ooooo',
];

const PX = 2;
const RED = 0xe5534b;
const OUTLINE = 0x1b1d24;
/** One gentle hop every BOB_MS; none with reduced motion. */
export const BOB_MS = 1_200;
const BOB_PX = 2;

/** Width and height of the mark in world pixels. */
export const STUCK_MARK_SIZE = {
  w: (STUCK_MARK[0]?.length ?? 0) * PX,
  h: STUCK_MARK.length * PX,
} as const;

export function drawStuckMark(g: Graphics): void {
  g.clear();
  for (const [char, color] of [
    ['o', OUTLINE],
    ['x', RED],
  ] as const) {
    STUCK_MARK.forEach((row, y) => {
      [...row].forEach((c, x) => {
        if (c === char) g.rect(x * PX, y * PX, PX, PX);
      });
    });
    g.fill(color);
  }
}

/** How far up the mark sits at time `t` (ms): a small hop, or still with reduced motion. */
export function stuckBob(t: number, reduced: boolean): number {
  if (reduced) return 0;
  const phase = (((t % BOB_MS) + BOB_MS) % BOB_MS) / BOB_MS;
  return phase < 0.5 ? Math.round(Math.sin(phase * 2 * Math.PI) * BOB_PX) : 0;
}

/** Top of the mark, beside the head (a helper is shorter), hopping unless motion is reduced. */
export const stuckMarkY = (drop: number, helper: boolean, t: number): number =>
  drop - (helper ? 68 : 82) - stuckBob(t, prefersReducedMotion());
