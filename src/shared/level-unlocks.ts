/**
 * What each office level unlocks: open desks, decor and the drawn worlds. Classic is always
 * there, a world the viewer already picked is never taken away, and "Everything unlocked"
 * opens it all. Pure.
 */
import { MAX_LEVEL } from './levels';

export type LevelDecor = 'boxes' | 'plants' | 'pet' | 'coffee-bar' | 'plant-wall' | 'jukebox';

export interface LevelUnlock {
  readonly level: number;
  /** Plain words for the level card and the level-up note ("a coffee bar"). */
  readonly label: string;
}

/** Decor that comes with a level (boxes are the garage's own and go at level 2). */
export const DECOR_LEVEL: Readonly<Record<Exclude<LevelDecor, 'boxes'>, LevelUnlock>> = {
  plants: { level: 2, label: 'two new plants' },
  pet: { level: 3, label: 'an office dog' },
  'coffee-bar': { level: 4, label: 'a coffee bar' },
  'plant-wall': { level: 5, label: 'a plant wall' },
  jukebox: { level: 6, label: 'a jukebox' },
};

/** Drawn worlds and the level that opens each; any other world (Classic too) is always open. */
export const WORLD_LEVEL: Readonly<Record<string, number>> = {
  'cozy-cabin': 3,
  'space-station': 4,
  'cyberpunk-loft': 5,
};

/** Desks the office has: 3 in the garage, one more each level up to all 6. */
export const DESKS_TOTAL = 6;
export const desksOpen = (level: number): number => Math.min(DESKS_TOTAL, Math.max(3, 2 + level));

/** The level the page draws: everything when the viewer unlocked it all, or no level known. */
export const shownLevel = (level: number | null, unlockAll: boolean): number =>
  unlockAll || level === null ? MAX_LEVEL : level;

/** Decor in the office at this level. */
export function decorAt(level: number): LevelDecor[] {
  const earned = (Object.keys(DECOR_LEVEL) as Exclude<LevelDecor, 'boxes'>[]).filter(
    (d) => DECOR_LEVEL[d].level <= level,
  );
  return level <= 1 ? ['boxes', ...earned] : earned;
}

/**
 * Desks under a dust sheet: closed at this level and nobody sitting there. An agent always
 * gets its desk; the sheet comes off while it works.
 */
export function coveredDesks(level: number, occupied: ReadonlySet<number>): number[] {
  const open = desksOpen(level);
  const out: number[] = [];
  for (let i = open; i < DESKS_TOTAL; i++) if (!occupied.has(i)) out.push(i);
  return out;
}

/**
 * Whether a world can be picked: open at this level, everything unlocked, or kept (picked in
 * this browser before, or on screen now). A kept world stays open after switching away.
 */
export function worldOpen(
  id: string,
  level: number | null,
  unlockAll: boolean,
  kept: ReadonlySet<string>,
): boolean {
  return kept.has(id) || (WORLD_LEVEL[id] ?? 1) <= shownLevel(level, unlockAll);
}

/** What reaching this level adds, in plain words. */
export function unlocksAt(level: number, worldName: (id: string) => string): string[] {
  const out: string[] = [];
  if (level > 1 && desksOpen(level) > desksOpen(level - 1)) out.push('one more desk');
  for (const d of Object.values(DECOR_LEVEL)) if (d.level === level) out.push(d.label);
  for (const [id, l] of Object.entries(WORLD_LEVEL))
    if (l === level) out.push(`the ${worldName(id)} world`);
  return out;
}

/** "a coffee bar and the Space station world" */
export function joinUnlocks(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
