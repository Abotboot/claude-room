import { describe, expect, it } from 'vitest';
import {
  CALM_FPS,
  FULL_FPS,
  REDUCED_CALM_FPS,
  REDUCED_MOVING_FPS,
  SETTLE_MS,
  capFor,
  nextPace,
  startPace,
  type Pace,
} from '../web/src/scene/frame-pace';

/** Runs `frames` ticker frames of `dtMs` each and returns the last pace. */
const run = (from: Pace, frames: number, dtMs: number, moving: boolean, reduced = false): Pace =>
  Array.from({ length: frames }).reduce<Pace>((p) => nextPace(p, dtMs, moving, reduced), from);

describe('frame pacing', () => {
  it('starts at the full rate, so the first frames are never held back', () => {
    expect(startPace()).toEqual({ quietMs: 0, fps: FULL_FPS });
  });

  it('keeps every frame while something moves', () => {
    expect(run(startPace(), 600, 16, true).fps).toBe(FULL_FPS);
  });

  it('drops to the calm rate once the room has been still for the settle time', () => {
    const almost = run(startPace(), Math.floor((SETTLE_MS - 1) / 16), 16, false);
    expect(almost.fps).toBe(FULL_FPS);
    expect(run(almost, 2, 16, false).fps).toBe(CALM_FPS);
  });

  it('goes back to every frame on the very first moving frame', () => {
    const calm = run(startPace(), 100, 50, false);
    expect(calm.fps).toBe(CALM_FPS);
    expect(nextPace(calm, 50, true, false).fps).toBe(FULL_FPS);
  });

  it('is gentler with reduced motion, moving or not', () => {
    expect(run(startPace(), 10, 16, true, true).fps).toBe(REDUCED_MOVING_FPS);
    expect(run(startPace(), 100, 50, false, true).fps).toBe(REDUCED_CALM_FPS);
  });

  it('a calm rate still shows the fastest still loop (typing, 8 fps) smoothly', () => {
    expect(CALM_FPS).toBeGreaterThanOrEqual(16);
    expect(REDUCED_CALM_FPS).toBeLessThan(CALM_FPS);
  });

  it('returns the same object when nothing changes, so a calm room allocates nothing', () => {
    const calm = run(startPace(), 100, 50, false);
    expect(nextPace(calm, 50, false, false)).toBe(calm);
    const moving = nextPace(startPace(), 16, true, false);
    expect(nextPace(moving, 16, true, false)).toBe(moving);
  });

  it('ignores negative or zero frame times', () => {
    expect(nextPace(startPace(), -500, false, false).quietMs).toBe(0);
  });

  it('maps stillness to a cap without state', () => {
    expect(capFor(0, false)).toBe(FULL_FPS);
    expect(capFor(SETTLE_MS, false)).toBe(CALM_FPS);
    expect(capFor(0, true)).toBe(REDUCED_MOVING_FPS);
    expect(capFor(SETTLE_MS, true)).toBe(REDUCED_CALM_FPS);
  });
});
