/** Pure helpers for the per-project room decor (bunting, wall plate, rug tint). */

export interface Flag {
  readonly x: number;
  readonly y: number;
  readonly dark: boolean;
}

/** Flags from x0 to x1 (inclusive), every `spacing` px, on the line at y. */
export function buntingFlags(x0: number, x1: number, y: number, spacing: number): Flag[] {
  if (x1 - x0 < spacing) return [];
  const n = Math.floor((x1 - x0) / spacing) + 1;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * spacing, y, dark: i % 2 === 1 }));
}

const channel = (c: number, shift: number) => (c >> shift) & 0xff;

/** Linear mix of two RGB colours; t = 0 gives `from`, t = 1 gives `to`. */
export function tintToward(from: number, to: number, t: number): number {
  const mix = (shift: number) =>
    Math.round(channel(from, shift) + (channel(to, shift) - channel(from, shift)) * t);
  return (mix(16) << 16) | (mix(8) << 8) | mix(0);
}

export const PLATE_MAX = 12;

export const plateLabel = (name: string): string =>
  name.length <= PLATE_MAX ? name : `${name.slice(0, PLATE_MAX - 1)}…`;
