import { Graphics } from 'pixi.js';
import { LAYOUT } from './layout';
import { prefersReducedMotion } from '../ui/motion';

/** Darkness levels over time for one flicker: [alpha, ms]. */
const STEPS: readonly (readonly [number, number])[] = [
  [0.65, 90],
  [0, 110],
  [0.75, 70],
  [0.3, 120],
  [0.6, 60],
  [0, 0],
];

/** A short power flicker: the room goes dark and back a few times. */
export class Flicker extends Graphics {
  private step = -1;
  private t = 0;

  constructor() {
    super();
    this.rect(0, 0, LAYOUT.width, LAYOUT.height).fill(0x05070c);
    this.alpha = 0;
    this.eventMode = 'none';
  }

  start(): void {
    // A full-room flash several times a second: never when the system asks for less motion.
    if (prefersReducedMotion()) return;
    this.step = 0;
    this.t = 0;
  }

  get active(): boolean {
    return this.step >= 0;
  }

  update(dtMs: number): void {
    if (this.step < 0) return;
    this.t += dtMs;
    while (this.step < STEPS.length && this.t >= (STEPS[this.step]?.[1] ?? 0)) {
      this.t -= STEPS[this.step]?.[1] ?? 0;
      this.step++;
      if (this.step >= STEPS.length - 1) {
        this.step = -1;
        this.alpha = 0;
        return;
      }
    }
    this.alpha = STEPS[this.step]?.[0] ?? 0;
  }
}
