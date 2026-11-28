/** Pure playback clock for replay mode. All updates return a new clock. */

export const SPEEDS = [1, 10, 60] as const;
export type Speed = (typeof SPEEDS)[number];

export interface ReplayClock {
  readonly from: number;
  readonly to: number;
  readonly at: number;
  readonly playing: boolean;
  readonly speed: Speed;
}

export const createClock = (from: number, to: number): ReplayClock => ({
  from,
  to,
  at: from,
  playing: false,
  speed: 1,
});

const clamp = (c: ReplayClock, t: number) => Math.min(c.to, Math.max(c.from, t));

export function advanceClock(c: ReplayClock, dtMs: number): ReplayClock {
  if (!c.playing) return c;
  const at = clamp(c, c.at + dtMs * c.speed);
  return { ...c, at, playing: at < c.to };
}

export const seekClock = (c: ReplayClock, t: number): ReplayClock => ({ ...c, at: clamp(c, t) });

export function togglePlay(c: ReplayClock): ReplayClock {
  if (c.playing) return { ...c, playing: false };
  return { ...c, playing: true, at: c.at >= c.to ? c.from : c.at };
}

export const setSpeed = (c: ReplayClock, speed: number): ReplayClock =>
  (SPEEDS as readonly number[]).includes(speed) ? { ...c, speed: speed as Speed } : c;

/** Position of t on the timeline, 0..1. */
export function fraction(c: ReplayClock, t: number): number {
  const span = c.to - c.from;
  if (span <= 0) return 0;
  return Math.min(1, Math.max(0, (t - c.from) / span));
}

const pad = (n: number) => String(n).padStart(2, '0');

export function formatClock(t: number): string {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
