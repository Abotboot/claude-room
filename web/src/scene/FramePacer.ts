import type { Ticker } from 'pixi.js';
import { nextPace, startPace, type Pace } from './frame-pace';

/** Lowest rate the ticker may fall to after a long frame (Pixi's own default). */
const MIN_FPS = 10;

const reducedMotionQuery = (): MediaQueryList | null => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)');
  } catch {
    return null;
  }
};

/**
 * Sets the ticker's frame cap from what is happening (see frame-pace.ts): every frame while
 * something moves or the pointer is over the office, a few a second while the room is calm.
 */
export class FramePacer {
  private pace: Pace = startPace();
  private poked = false;
  private reduced: boolean;

  constructor(
    private readonly ticker: Ticker,
    target: HTMLElement,
    private readonly moving: () => boolean,
  ) {
    const query = reducedMotionQuery();
    this.reduced = query?.matches ?? false;
    query?.addEventListener('change', (e) => (this.reduced = e.matches));
    // Hover outlines and bubbles answer the pointer at once, not on the next calm frame.
    const poke = () => this.poke();
    for (const type of ['pointermove', 'pointerdown', 'wheel'] as const)
      target.addEventListener(type, poke, { passive: true });
    this.apply(this.pace.fps);
  }

  /** Something changed that should look smooth right now (a pointer move, a resize). */
  poke(): void {
    this.poked = true;
  }

  /** The current cap (0 = every frame), for the end-to-end tests. */
  get fps(): number {
    return this.pace.fps;
  }

  /** Call once per ticker frame, after the scene updated. */
  frame(dtMs: number): void {
    const next = nextPace(this.pace, dtMs, this.poked || this.moving(), this.reduced);
    this.poked = false;
    if (next.fps !== this.pace.fps) this.apply(next.fps);
    this.pace = next;
  }

  private apply(fps: number): void {
    this.ticker.maxFPS = fps;
    // Lowering the cap can pull minFPS down with it; keep long-frame steps as before.
    this.ticker.minFPS = MIN_FPS;
  }
}
