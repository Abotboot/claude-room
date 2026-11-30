/**
 * A frame loop that runs only while it has work. wake() starts it; it stops by itself when a
 * step says there is nothing left to move, so an empty floor costs no frame callbacks.
 */

/** A frame step never jumps further than this (a background tab coming back). */
export const MAX_STEP_MS = 100;

export interface FrameClock {
  readonly request: (cb: (t: number) => void) => number;
  readonly cancel: (id: number) => void;
}

const browserClock = (): FrameClock => ({
  request: (cb) => requestAnimationFrame(cb),
  cancel: (id) => cancelAnimationFrame(id),
});

export class FrameLoop {
  private frame = 0;
  private last = 0;
  private stopped = false;

  /** step gets the time since the last frame (0 on the first); it returns true to keep going. */
  constructor(
    private readonly step: (dt: number) => boolean,
    private readonly clock: FrameClock = browserClock(),
  ) {}

  get running(): boolean {
    return this.frame !== 0;
  }

  /** Starts the loop when it is not running (no-op after stop). */
  wake(): void {
    if (this.stopped || this.running) return;
    this.last = 0;
    this.frame = this.clock.request((t) => this.tick(t));
  }

  stop(): void {
    this.stopped = true;
    if (this.running) this.clock.cancel(this.frame);
    this.frame = 0;
  }

  private tick(t: number): void {
    this.frame = 0;
    if (this.stopped) return;
    const dt = this.last === 0 ? 0 : Math.min(MAX_STEP_MS, t - this.last);
    this.last = t;
    if (!this.step(dt)) return;
    this.frame = this.clock.request((n) => this.tick(n));
  }
}
