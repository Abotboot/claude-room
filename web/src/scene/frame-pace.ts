/**
 * How often the office redraws. Something moving (a walk, the camera, confetti, rain, a
 * replay, a recording, the pointer over the canvas) gets every frame the screen offers;
 * a calm room only has slow loops (typing at 8 fps, blinking LEDs), so a few redraws a
 * second look the same and leave the computer's GPU and battery alone.
 */

/** `0` means "no cap": the ticker follows the display (60, 120 Hz...). */
export const FULL_FPS = 0;
/** Calm room: twice the fastest still animation (typing, 8 fps), so loops keep their rhythm. */
export const CALM_FPS = 20;
/** Reduced motion: movement still shows, at a gentler rate. */
export const REDUCED_MOVING_FPS = 30;
export const REDUCED_CALM_FPS = 10;
/** Keep the full rate a moment after motion stops, so a short pause doesn't flip-flop. */
export const SETTLE_MS = 600;

export interface Pace {
  /** Time since anything last moved (ms). */
  readonly quietMs: number;
  /** The ticker's frame cap for this moment (`FULL_FPS` = none). */
  readonly fps: number;
}

export const startPace = (): Pace => ({ quietMs: 0, fps: FULL_FPS });

/** The cap for a given stillness, without state (also the rule the tests pin down). */
export function capFor(quietMs: number, reducedMotion: boolean): number {
  const moving = quietMs < SETTLE_MS;
  if (reducedMotion) return moving ? REDUCED_MOVING_FPS : REDUCED_CALM_FPS;
  return moving ? FULL_FPS : CALM_FPS;
}

/** One ticker frame later: a new pace, or the same object when nothing changed (no garbage). */
export function nextPace(prev: Pace, dtMs: number, moving: boolean, reducedMotion: boolean): Pace {
  // Clamped at SETTLE_MS: past that, stillness has no further meaning.
  const quietMs = moving ? 0 : Math.min(SETTLE_MS, prev.quietMs + Math.max(0, dtMs));
  const fps = capFor(quietMs, reducedMotion);
  return quietMs === prev.quietMs && fps === prev.fps ? prev : { quietMs, fps };
}
