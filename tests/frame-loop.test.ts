import { describe, expect, it } from 'vitest';
import { FrameLoop, MAX_STEP_MS, type FrameClock } from '../web/src/games/frame-loop';

/** A clock the test drives by hand: frame(t) runs the waiting callback. */
function fakeClock() {
  let next: ((t: number) => void) | null = null;
  let ids = 0;
  let cancelled = 0;
  const clock: FrameClock = {
    request: (cb) => {
      next = cb;
      return ++ids;
    },
    cancel: () => {
      next = null;
      cancelled += 1;
    },
  };
  const frame = (t: number) => {
    const cb = next;
    next = null;
    cb?.(t);
  };
  return { clock, frame, pending: () => next !== null, cancelled: () => cancelled };
}

describe('FrameLoop (Bug Hunt only runs frames while bugs are on the floor)', () => {
  it('does not run until woken, and rests once the step says it is done', () => {
    const c = fakeClock();
    const steps: number[] = [];
    let work = 2;
    const loop = new FrameLoop((dt) => {
      steps.push(dt);
      work -= 1;
      return work > 0;
    }, c.clock);
    expect(loop.running).toBe(false);
    expect(c.pending()).toBe(false);
    loop.wake();
    expect(loop.running).toBe(true);
    c.frame(1000);
    c.frame(1016);
    expect(steps).toEqual([0, 16]);
    expect(loop.running).toBe(false);
    expect(c.pending()).toBe(false);
  });

  it('wakes again from a fresh start, caps long gaps, and wakes only once', () => {
    const c = fakeClock();
    const steps: number[] = [];
    let keep = false;
    const loop = new FrameLoop((dt) => (steps.push(dt), keep), c.clock);
    loop.wake();
    c.frame(10);
    keep = true;
    loop.wake();
    loop.wake();
    c.frame(5000);
    c.frame(9000);
    expect(steps).toEqual([0, 0, MAX_STEP_MS]);
  });

  it('stop cancels the waiting frame and wake does nothing after it', () => {
    const c = fakeClock();
    const loop = new FrameLoop(() => true, c.clock);
    loop.wake();
    loop.stop();
    expect(c.cancelled()).toBe(1);
    expect(loop.running).toBe(false);
    loop.wake();
    expect(c.pending()).toBe(false);
  });
});
