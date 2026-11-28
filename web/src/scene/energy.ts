/** Pure rules for the energy bar (context window left) and tired animations. */
import { energyLevel, type EnergyLevel } from '../../../src/shared/models';
import { C } from './palette';
import type { AnimName } from './sprites';
import type { Pose } from './targets';

/** Track size in world px; drawn inside a dark frame with `pad` px on every side. */
export const ENERGY_BAR = { w: 40, h: 6, pad: 2, frame: C.ink } as const;

const COLORS: Readonly<Record<EnergyLevel, number>> = { ok: C.ok, warn: C.warn, low: C.error };

export const energyColor = (left: number): number => COLORS[energyLevel(left)];

/** Filled width in px; a sliver stays visible until the window is truly full. */
export function barFill(left: number): number {
  const clamped = Math.min(1, Math.max(0, left));
  if (clamped === 0) return 0;
  return Math.max(1, Math.round(ENERGY_BAR.w * clamped));
}

/** A low-energy agent naps for `napMs` once every `cycleMs` (calm, not constant). */
export const TIRED = { cycleMs: 18_000, napMs: 3_500 } as const;

const NEVER_TIRED: ReadonlySet<Pose> = new Set<Pose>(['ask', 'error', 'leave']);
const DOZE_POSES: ReadonlySet<Pose> = new Set<Pose>(['rest', 'coffee']);

/**
 * Animation to show instead of the pose's own when the context is nearly full,
 * or null. `t` is the character's own clock (offset per character so they don't sync).
 */
export function tiredAnim(
  left: number | null,
  pose: Pose,
  seated: boolean,
  t: number,
): AnimName | null {
  if (left === null || energyLevel(left) !== 'low' || NEVER_TIRED.has(pose)) return null;
  if (t % TIRED.cycleMs >= TIRED.napMs) return null;
  return seated || DOZE_POSES.has(pose) ? 'sleeping' : 'foot_tap';
}
